import { NextResponse } from 'next/server'
import { canonicalPartId } from '@/lib/partKey'
import { createSupabaseAdminClient } from '@/lib/supabase/server'
import { sanityClient } from '@/lib/sanity'
import { STAGES, STAGE_HOURS, autoStage, stageFromOrder, stageStart, stagesFor, type Stage } from '@/lib/orderStages'
import { smartByOrder } from '@/lib/orders/smart'

const isStage = (v: string): v is Stage => (STAGES as readonly string[]).includes(v)

export const dynamic = 'force-dynamic'

type LampPreset = {
  collectionKey: string
  parts: Array<{ slotType: 'base' | 'body' | 'head'; partId: string; materialId: string }>
  lightColor?: string | null
}

/**
 * Onay sayfasındaki atölye animasyonu için siparişin ilerleyişi.
 * KİŞİSEL VERİ DÖNDÜRMEZ (ad, adres, e-posta, tutar yok): yalnızca durum,
 * atölye adımı ve sahnede çizilecek lambanın parça/malzeme dizilimi.
 */
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams
  const orderNumber = params.get('order')?.trim() ?? ''

  // Yerel önizleme: /checkout/confirmation?status=success&demo=testing —
  // gerçek sipariş olmadan atölye sahnesi (üretimde kapalı).
  const demo = params.get('demo')
  if (demo && process.env.NODE_ENV !== 'production' && !orderNumber) {
    const smart = params.get('smart') !== '0'
    const stage = isStage(demo) && (smart || demo !== 'firmware') ? demo : 'received'
    const hours = STAGE_HOURS[stage]
    const row = await sanityClient
      .fetch<{ collectionKey: string; parts: LampPreset['parts'] } | null>(
        `*[_type == "product" && active != false && defined(configuratorCollection) && count(configuratorParts) > 0][0]{
          "collectionKey": configuratorCollection->key.current,
          "parts": configuratorParts[]{ slotType, "partId": part->partId.current, "materialId": coalesce(material->materialId.current, select(part->isFixed == true => "sabit")) }
        }`
      )
      .catch(() => null)
    return NextResponse.json({
      status: stage === 'received' ? 'received' : stage === 'shipped' || stage === 'delivered' ? stage : 'processing',
      productionStep: null,
      stage,
      nextAt: hours === undefined ? null : new Date(Date.now() + hours * 3600 * 1000).toISOString(),
      smart,
      stages: stagesFor(smart),
      itemCount: 1,
      lamp: row?.collectionKey ? { collectionKey: row.collectionKey, parts: row.parts.filter((p) => p?.partId && p?.materialId) } : null,
    })
  }
  if (!/^TAB-\d{4}-[A-Z0-9]{4,12}$/i.test(orderNumber)) {
    return NextResponse.json({ error: 'invalid' }, { status: 400 })
  }

  const admin = createSupabaseAdminClient() as any
  const { data: order } = await admin
    .from('orders')
    .select('*, order_items ( item_type, sanity_product_id, quantity, custom_designs ( collection_key, design_data ) )')
    .eq('order_number', orderNumber.toUpperCase())
    .maybeSingle()

  if (!order) return NextResponse.json({ error: 'not_found' }, { status: 404 })

  const items: any[] = order.order_items ?? []
  let lamp: LampPreset | null = null

  // Sahnedeki lamba: ilk özel tasarım; yoksa ilk ürünün konfigüratör dizilimi.
  const custom = items.find((i) => i.custom_designs?.collection_key && i.custom_designs?.design_data?.parts?.length)
  if (custom) {
    const d = custom.custom_designs
    lamp = {
      collectionKey: d.collection_key,
      parts: (d.design_data.parts as any[])
        .filter((p) => p?.partId && p?.materialId)
        .map((p) => ({ slotType: p.slotType, partId: canonicalPartId(p.partId), materialId: p.materialId })),
      lightColor: d.design_data.lightColor ?? null,
    }
  } else {
    const product = items.find((i) => i.sanity_product_id)
    if (product) {
      const row = await sanityClient
        .fetch<{ collectionKey: string | null; parts: LampPreset['parts'] | null } | null>(
          `*[_type == "product" && _id == $id][0]{
            "collectionKey": configuratorCollection->key.current,
            "parts": configuratorParts[]{ slotType, "partId": part->partId.current, "materialId": coalesce(material->materialId.current, select(part->isFixed == true => "sabit")) }
          }`,
          { id: product.sanity_product_id }
        )
        .catch(() => null)
      const parts = (row?.parts ?? []).filter((p) => p?.partId && p?.materialId)
      if (row?.collectionKey && parts.length) lamp = { collectionKey: row.collectionKey, parts }
    }
  }

  // Otomatik ilerleyen siparişte zamanlayıcı henüz çalışmamış olsa da
  // müşteri süreye göre olması gereken istasyonu görür.
  const smart = (await smartByOrder([order])).get(order.id) ?? true
  let stage = stageFromOrder(order.status, order.production_step)
  if (stage === 'firmware' && !smart) stage = 'assembly'
  let nextAt: string | null = null
  const start = stageStart(order)
  if (stage && start && order.auto_advance === true && order.status !== 'pending') {
    const due = autoStage(stage, start, new Date(), smart)
    stage = due.stage
    nextAt = due.nextAt?.toISOString() ?? null
  }

  return NextResponse.json(
    {
      status: order.status,
      productionStep: order.production_step ?? null,
      stage,
      nextAt,
      smart,
      stages: stagesFor(smart),
      itemCount: items.reduce((n, i) => n + (i.quantity ?? 1), 0),
      lamp,
    },
    { headers: { 'Cache-Control': 'no-store' } }
  )
}
