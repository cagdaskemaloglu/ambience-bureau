/**
 * Sipariş atölyesi aşamaları — onay sayfasındaki animasyon (3B masaüstü,
 * SVG mobil), admin paneli ve durum e-postaları aynı listeyi kullanır.
 *
 * Sipariş durumu (orders.status) kaba adımı verir; 'processing' sırasında
 * bir ALT ADIM izlenir (orders.production_step): baskı → yazılım (ESP32) →
 * montaj → test → paketleme. Adımlar süre dolunca paketlemeye kadar
 * kendiliğinden ilerler (bkz. STAGE_HOURS); kargo ve teslim elle verilir.
 * Admin istediği an elle değiştirebilir.
 */

export const PRODUCTION_STEPS = ['printing', 'firmware', 'assembly', 'testing', 'packing'] as const
export type ProductionStep = (typeof PRODUCTION_STEPS)[number]

export function isProductionStep(v: unknown): v is ProductionStep {
  return typeof v === 'string' && (PRODUCTION_STEPS as readonly string[]).includes(v)
}

/** Atölye istasyonları (soldan sağa). */
export const STAGES = ['received', 'printing', 'firmware', 'assembly', 'testing', 'packing', 'shipped', 'delivered'] as const
export type Stage = (typeof STAGES)[number]

export const STAGE_LABELS: Record<Stage, { tr: string; en: string; code: string }> = {
  received: { tr: 'Kayıt', en: 'Registry', code: 'KYT' },
  printing: { tr: 'Baskı', en: 'Printing', code: 'BSK' },
  firmware: { tr: 'Yazılım', en: 'Firmware', code: 'YZL' },
  assembly: { tr: 'Montaj', en: 'Assembly', code: 'MNT' },
  testing: { tr: 'Test', en: 'Testing', code: 'TST' },
  packing: { tr: 'Paketleme', en: 'Packing', code: 'PKT' },
  shipped: { tr: 'Kargo', en: 'Shipping', code: 'KRG' },
  delivered: { tr: 'Teslim', en: 'Delivered', code: 'TSL' },
}

/** İstasyonda olan biten — kısa cümle (sahne altı yazısı). */
export const STAGE_CAPTIONS: Record<Stage, { tr: string; en: string }> = {
  received: { tr: 'Siparişiniz kayda geçirildi, iş emri hazırlanıyor.', en: 'Your order is registered; the work order is being drawn up.' },
  printing: { tr: 'Parçalarınız katman katman basılıyor.', en: 'Your parts are being printed layer by layer.' },
  firmware: { tr: 'Lambanızın ESP32 kartına yazılımı yükleniyor.', en: 'Firmware is being flashed onto your lamp’s ESP32 board.' },
  assembly: { tr: 'Parçalar birleştiriliyor, kablolama yapılıyor.', en: 'Parts are being assembled and wired.' },
  testing: { tr: 'Lambanız yakılıp ışık testinden geçiriliyor.', en: 'Your lamp is lit and put through a light test.' },
  packing: { tr: 'Belgeleriyle birlikte paketleniyor.', en: 'Packed together with its documents.' },
  shipped: { tr: 'Kargoya teslim edildi, yolda.', en: 'Handed to the carrier and on its way.' },
  delivered: { tr: 'Teslim edildi.', en: 'Delivered.' },
}

/**
 * Sipariş durumu + alt adım → istasyon. 'pending' (ödeme doğrulanıyor) ilk
 * istasyonda gösterilir; iptal/iade için null.
 */
export function stageFromOrder(status: string | null | undefined, step: string | null | undefined): Stage | null {
  switch (status) {
    case 'pending':
    case 'received':
      return 'received'
    case 'processing':
      return isProductionStep(step) ? step : 'printing'
    case 'shipped':
      return 'shipped'
    case 'delivered':
      return 'delivered'
    default:
      return null
  }
}

export function stageIndex(stage: Stage): number {
  return STAGES.indexOf(stage)
}

/**
 * Siparişin geçeceği istasyonlar. Akıllı olmayan (ESP32'siz) siparişte
 * "Yazılım" istasyonu yoktur: baskıdan doğrudan montaja geçilir.
 */
export function stagesFor(smart: boolean): Stage[] {
  return smart ? [...STAGES] : STAGES.filter((s) => s !== 'firmware')
}

/** Sıradaki istasyon (son istasyonda null). */
export function nextStage(stage: Stage, smart = true): Stage | null {
  const list = stagesFor(smart)
  const i = list.indexOf(stage)
  // Akıllı olmayan siparişte yanlışlıkla yazılımda kalmışsa montaja geçer.
  if (i < 0) return stage === 'firmware' ? 'assembly' : null
  return list[i + 1] ?? null
}

// ── Otomatik ilerleme ─────────────────────────────────────────────

/**
 * Her istasyonun süresi (saat). Süre dolunca sipariş bir sonraki istasyona
 * kendiliğinden geçer (bkz. /api/cron/advance-orders). Baskı 28 saat
 * (yazılım ayrı istasyon olduğu için 32 − 4). Akıllı olmayan siparişte
 * yazılım atlanır.
 *
 * Süresi olmayan istasyondan otomatik ÇIKILMAZ: paketlenen sipariş, paket
 * gerçekten kargoya verilip admin "Kargoda" yapana kadar bekler (müşteriye
 * "kargoya verildi" e-postası gider); teslimi müşteri ya da admin onaylar.
 */
export const STAGE_HOURS: Partial<Record<Stage, number>> = {
  received: 4,
  printing: 28,
  firmware: 4,
  assembly: 4,
  testing: 4,
}

const HOUR = 3600 * 1000

/** İstasyon → sipariş durumu + alt adım. */
export function stageToOrder(stage: Stage): { status: 'received' | 'processing' | 'shipped' | 'delivered'; step: ProductionStep | null } {
  if (stage === 'received' || stage === 'shipped' || stage === 'delivered') return { status: stage, step: null }
  return { status: 'processing', step: stage }
}

/**
 * Süreye göre siparişin bugün olması gereken istasyon. `startedAt`: mevcut
 * istasyona giriş anı. Atlanan istasyonların süreleri art arda eklenir; yeni
 * istasyonun başlangıcı "planlanan" an olur (şimdi değil), takvim kaymaz.
 */
export function autoStage(
  stage: Stage,
  startedAt: Date,
  now = new Date(),
  smart = true
): { stage: Stage; startedAt: Date; nextAt: Date | null } {
  let s = stage
  let t = startedAt.getTime()
  for (let hours = STAGE_HOURS[s]; hours !== undefined; hours = STAGE_HOURS[s]) {
    const end = t + hours * HOUR
    if (end > now.getTime()) return { stage: s, startedAt: new Date(t), nextAt: new Date(end) }
    const next = nextStage(s, smart)
    if (!next) break
    s = next
    t = end
  }
  return { stage: s, startedAt: new Date(t), nextAt: null }
}

/** Siparişin mevcut istasyonuna giriş anı (eski kayıtlarda ödeme/güncelleme zamanı). */
export function stageStart(order: { stage_started_at?: string | null; paid_at?: string | null; created_at?: string | null }): Date | null {
  const v = order.stage_started_at ?? order.paid_at ?? order.created_at
  return v ? new Date(v) : null
}
