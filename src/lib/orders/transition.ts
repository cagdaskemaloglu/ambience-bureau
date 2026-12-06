import { resolveOrderRecipientEmail } from '@/lib/supabase/queries'
import { generateOrderDocuments } from '@/lib/documents/generateOrderDocuments'
import { sendOrderProcessingEmail, sendOrderShippedEmail, sendOrderStepEmail } from '@/lib/email/sendOrderStatusUpdate'

type Admin = any

export type TransitionInput = {
  status: string
  /** Atölye alt adımı; verilmezse 'processing'e ilk geçişte 'printing'. */
  step?: string | null
  /** Yeni istasyona giriş anı (otomatik ilerlemede planlanan an). */
  startedAt?: Date
  trackingNumber?: string | null
  adminNote?: string | null
  /** Otomatik ilerlemeyi aç/kapat (admin). */
  autoAdvance?: boolean
}

/**
 * Siparişi yeni duruma / atölye adımına geçirir: kaydı günceller, ilk
 * 'processing' geçişinde belgeleri üretir, müşteriye durum e-postası atar.
 * Admin paneli (elle) ve /api/cron/advance-orders (süre dolunca) aynı yolu
 * kullanır. `existing`: güncelleme ÖNCESİ kayıt.
 */
export async function transitionOrder(admin: Admin, existing: any, input: TransitionInput, tag = 'orders') {
  const { status } = input
  const prevStep: string | null = existing?.production_step ?? null
  const nextStep: string | null =
    input.step ?? (status === 'processing' && existing?.status !== 'processing' ? 'printing' : prevStep)
  const stepChanged = status === 'processing' && nextStep !== prevStep
  const stageChanged = status !== existing?.status || stepChanged

  const base: Record<string, unknown> = {
    status,
    ...(input.trackingNumber && { tracking_number: input.trackingNumber }),
    ...(input.adminNote && { admin_note: input.adminNote }),
    updated_at: new Date().toISOString(),
  }
  // Yeni sütunlar (bkz. supabase/migrations/20261206_order_workshop.sql).
  const extra: Record<string, unknown> = {
    ...(stepChanged && { production_step: nextStep }),
    ...(stageChanged && { stage_started_at: (input.startedAt ?? new Date()).toISOString() }),
    ...(typeof input.autoAdvance === 'boolean' && { auto_advance: input.autoAdvance }),
  }
  const run = (fields: Record<string, unknown>) =>
    admin.from('orders').update(fields).eq('id', existing.id).select('*, order_items(*)').single()

  let { data, error } = await run({ ...base, ...extra })
  // Sütunlar henüz eklenmediyse durum güncellemesi yine yapılsın.
  let stepSaved = stepChanged
  if (error && Object.keys(extra).length && /production_step|stage_started_at|auto_advance/.test(error.message ?? '')) {
    ;({ data, error } = await run(base))
    stepSaved = false
  }
  if (error) return { data: null, error }

  // Sertifika / Ürün Kartı / Garanti Belgesi — yalnızca 'processing'e İLK geçişte.
  const alreadyProcessed = ['processing', 'shipped', 'delivered'].includes(existing?.status)
  if (status === 'processing' && !alreadyProcessed) {
    try {
      await generateOrderDocuments(data, data.locale ?? 'tr')
    } catch (docError) {
      console.error(`[${tag}] Belge üretim hatası:`, docError)
    }
  }

  // Durum e-postaları (dil ödeme para biriminden). Hata akışı durdurmaz.
  const alreadyShipped = ['shipped', 'delivered'].includes(existing?.status)
  try {
    const to = await resolveOrderRecipientEmail(data)
    if (to) {
      const common = { to, orderNumber: data.order_number, customerName: data.shipping_name ?? '', currency: data.currency }
      if (status === 'processing' && !alreadyProcessed) {
        await sendOrderProcessingEmail(common)
      } else if (
        status === 'processing' &&
        stepSaved &&
        (nextStep === 'firmware' || nextStep === 'assembly' || nextStep === 'testing' || nextStep === 'packing')
      ) {
        await sendOrderStepEmail({ ...common, step: nextStep })
      } else if (status === 'shipped' && !alreadyShipped) {
        await sendOrderShippedEmail({ ...common, trackingNumber: data.tracking_number ?? input.trackingNumber ?? null })
      }
    }
  } catch (emailError) {
    console.error(`[${tag}] Durum e-postası gönderilemedi:`, emailError)
  }

  return { data, error: null }
}
