import { NextResponse } from 'next/server'
import { createSupabaseAdminClient } from '@/lib/supabase/server'
import { autoStage, stageFromOrder, stageStart, stageToOrder } from '@/lib/orderStages'
import { transitionOrder } from '@/lib/orders/transition'
import { SMART_ITEMS_SELECT, smartByOrder } from '@/lib/orders/smart'

export const dynamic = 'force-dynamic'
// Belge üretimi (Puppeteer) birkaç sipariş için uzun sürebilir.
export const maxDuration = 60

/**
 * Süresi dolan siparişleri bir sonraki atölye istasyonuna geçirir
 * (Kayıt 4 sa → Baskı 28 sa → Yazılım 4 sa → Montaj 4 sa → Test 4 sa →
 * Paketleme; akıllı olmayan siparişte yazılım atlanır). Paketlemede durur:
 * "Kargoda" ve "Teslim Edildi" yalnızca elle verilir. Yalnızca auto_advance
 * açık siparişler; admin elle değiştirince süre o andan yeniden başlar.
 *
 * Supabase pg_cron her 15 dakikada bir çağırır (bkz.
 * supabase/migrations/20261206_order_workshop.sql). Yetki: x-cron-secret
 * ya da Authorization: Bearer — CRON_SECRET (yoksa ADMIN_API_SECRET).
 */
async function handle(request: Request) {
  const secret = process.env.CRON_SECRET || process.env.ADMIN_API_SECRET
  const given = request.headers.get('x-cron-secret') ?? request.headers.get('authorization')?.replace(/^Bearer\s+/i, '')
  if (!secret || given !== secret) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const admin = createSupabaseAdminClient() as any
  const { data: orders, error } = await admin
    .from('orders')
    .select(`*, ${SMART_ITEMS_SELECT}`)
    .eq('auto_advance', true)
    .in('status', ['received', 'processing'])
    .limit(200)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  const smart = await smartByOrder(orders ?? [])
  const now = new Date()
  const moved: Array<{ order: string; from: string; to: string }> = []
  for (const order of orders ?? []) {
    const from = stageFromOrder(order.status, order.production_step)
    const start = stageStart(order)
    if (!from || !start) continue
    const due = autoStage(from, start, now, smart.get(order.id) ?? true)
    if (due.stage === from) continue
    const { status, step } = stageToOrder(due.stage)
    const { error: err } = await transitionOrder(admin, order, { status, step, startedAt: due.startedAt }, 'cron/advance-orders')
    if (err) {
      console.error('[cron/advance-orders]', order.order_number, err.message)
      continue
    }
    moved.push({ order: order.order_number, from, to: due.stage })
  }

  return NextResponse.json({ checked: orders?.length ?? 0, moved })
}

export const GET = handle
export const POST = handle
