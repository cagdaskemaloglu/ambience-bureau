import { NextResponse } from 'next/server'
import { createSupabaseAdminClient } from '@/lib/supabase/server'
import { getLocalizedValue, sanityClient } from '@/lib/sanity'

const PAGE = 1000
const dayTR = (t: number) => new Date(t + 3 * 3_600_000).toISOString().slice(0, 10) // Türkiye hep UTC+3

/** GET ?days=7|30|90 → ziyaret toplamları + aynı dönemin siparişleri. */
export async function GET(request: Request) {
  const secret = process.env.ADMIN_API_SECRET
  if (!secret || request.headers.get('x-admin-secret') !== secret) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  const asked = Number(new URL(request.url).searchParams.get('days'))
  const days = [7, 30, 90].includes(asked) ? asked : 30
  const admin = createSupabaseAdminClient() as any

  const first = await admin.from('site_stats').select('day').order('day', { ascending: true }).limit(1)
  if (first.error) {
    // Tablo henüz yok (SQL çalıştırılmamış).
    if (['42P01', 'PGRST205'].includes(first.error.code)) return NextResponse.json({ ready: false })
    return NextResponse.json({ error: first.error.message }, { status: 500 })
  }
  const now = Date.now()
  const startedAt: string | null = first.data?.[0]?.day ?? null
  const from = dayTR(now - (days - 1) * 86_400_000)
  // Sayaçtan önceki siparişler oranları bozmasın.
  const since = startedAt && startedAt > from ? startedAt : from

  const totals: Record<string, Record<string, number>> = {}
  const perDay: Record<string, number> = {}
  for (let at = 0; ; at += PAGE) {
    const { data, error } = await admin
      .from('site_stats')
      .select('day, metric, key, n')
      .gte('day', since)
      .order('day')
      .order('metric')
      .order('key')
      .range(at, at + PAGE - 1)
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    for (const r of data ?? []) {
      const t = (totals[r.metric] ??= {})
      t[r.key] = (t[r.key] ?? 0) + Number(r.n)
      if (r.metric === 'ziyaret') perDay[r.day] = (perDay[r.day] ?? 0) + Number(r.n)
    }
    if ((data ?? []).length < PAGE) break
  }

  const { data: orders, error: orderError } = await admin
    .from('orders')
    .select('paid_at, total_amount, currency, admin_note')
    .gte('created_at', `${since}T00:00:00+03:00`)
    .limit(PAGE)
  if (orderError) return NextResponse.json({ error: orderError.message }, { status: 500 })
  const real = (orders ?? []).filter((o: any) => !String(o.admin_note ?? '').startsWith('TEST ÖDEMESİ'))
  const paid = real.filter((o: any) => o.paid_at)
  const revenue: Record<string, number> = {}
  for (const o of paid) revenue[o.currency] = (revenue[o.currency] ?? 0) + Number(o.total_amount ?? 0)

  const list: Array<{ day: string; n: number }> = []
  for (let t = Date.parse(`${since}T00:00:00Z`); t <= Date.parse(`${dayTR(now)}T00:00:00Z`); t += 86_400_000) {
    const day = new Date(t).toISOString().slice(0, 10)
    list.push({ day, n: perDay[day] ?? 0 })
  }
  // Ürün adresleri (slug) yerine adlar; Sanity yanıt vermezse adres görünür.
  const productNames: Record<string, { tr: string; en: string }> = {}
  const slugs = Object.keys(totals.urun ?? {})
  if (slugs.length > 0) {
    try {
      const products = await sanityClient.fetch(
        `*[_type == "product" && slug.current in $slugs]{ "slug": slug.current, name }`,
        { slugs }
      )
      for (const p of products ?? []) {
        productNames[p.slug] = { tr: getLocalizedValue(p.name, 'tr', p.slug) ?? p.slug, en: getLocalizedValue(p.name, 'en', p.slug) ?? p.slug }
      }
    } catch (error) {
      console.error('[admin/stats] Ürün adları okunamadı:', error)
    }
  }

  return NextResponse.json({
    ready: true,
    productNames,
    startedAt,
    days: list,
    totals,
    orders: { started: real.length, paid: paid.length, revenue },
  })
}
