'use client'

import { useEffect, useState } from 'react'
import { formatPrice } from '@/lib/sanity'

type Stats = {
  ready: boolean
  startedAt: string | null
  days: Array<{ day: string; n: number }>
  totals: Record<string, Record<string, number>>
  orders: { started: number; paid: number; revenue: Record<string, number> }
  productNames: Record<string, { tr: string; en: string }>
}

const RANGES = [7, 30, 90] as const

const SOURCE_LABELS: Record<string, { tr: string; en: string }> = {
  dogrudan: { tr: 'Doğrudan giriş', en: 'Direct' },
  google: { tr: 'Google', en: 'Google' },
  instagram: { tr: 'Instagram', en: 'Instagram' },
  facebook: { tr: 'Facebook', en: 'Facebook' },
  tiktok: { tr: 'TikTok', en: 'TikTok' },
  pinterest: { tr: 'Pinterest', en: 'Pinterest' },
  youtube: { tr: 'YouTube', en: 'YouTube' },
  x: { tr: 'X (Twitter)', en: 'X (Twitter)' },
  linkedin: { tr: 'LinkedIn', en: 'LinkedIn' },
  reddit: { tr: 'Reddit', en: 'Reddit' },
  whatsapp: { tr: 'WhatsApp', en: 'WhatsApp' },
  yapay_zeka: { tr: 'Yapay zekâ sohbetleri', en: 'AI assistants' },
  eposta: { tr: 'E-posta', en: 'Email' },
  qr: { tr: 'Karekod', en: 'QR code' },
  yandex: { tr: 'Yandex', en: 'Yandex' },
  bing: { tr: 'Bing', en: 'Bing' },
  arama_diger: { tr: 'Diğer arama motorları', en: 'Other search engines' },
  magaza: { tr: 'Uygulama mağazası', en: 'App stores' },
  uygulama: { tr: 'Mobil uygulama', en: 'Mobile app' },
  diger: { tr: 'Diğer siteler', en: 'Other sites' },
}
const DEVICE_LABELS: Record<string, { tr: string; en: string }> = {
  telefon: { tr: 'Telefon', en: 'Phone' },
  bilgisayar: { tr: 'Bilgisayar', en: 'Computer' },
  tablet: { tr: 'Tablet', en: 'Tablet' },
}

/** Çerezsiz sayacın özeti (api/admin/stats). Tek seri, tek renk; sayılar her zaman yazıyla da görünür. */
export function StatsTab({ secret, locale }: { secret: string; locale: 'tr' | 'en' }) {
  const tr = locale === 'tr'
  const [range, setRange] = useState<(typeof RANGES)[number]>(30)
  const [stats, setStats] = useState<Stats | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let stale = false
    setFailed(false)
    fetch(`/api/admin/stats?days=${range}`, { headers: { 'x-admin-secret': secret } })
      .then(async (r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((data) => !stale && setStats(data))
      .catch(() => !stale && setFailed(true))
    return () => {
      stale = true
    }
  }, [range, secret])

  const nf = new Intl.NumberFormat(tr ? 'tr-TR' : 'en-US')
  const date = (day: string, long = false) =>
    new Date(`${day}T12:00:00Z`).toLocaleDateString(tr ? 'tr-TR' : 'en-US', {
      day: 'numeric',
      month: long ? 'long' : 'short',
      timeZone: 'UTC',
    })

  if (failed) {
    return <p className="text-[13px] text-red-400">{tr ? 'Ölçüm okunamadı. Sayfayı yenileyip yeniden deneyin.' : 'Could not load statistics. Please reload.'}</p>
  }
  if (!stats) return <p className="text-[13px] text-bureau-muted">{tr ? 'Yükleniyor…' : 'Loading…'}</p>
  if (!stats.ready) {
    return (
      <p className="max-w-xl text-[13px] leading-relaxed text-bureau-muted">
        {tr
          ? 'Sayaç tablosu henüz yok. Supabase → SQL Editor’de supabase/migrations/20270101_site_stats.sql dosyasını bir kez çalıştırın.'
          : 'The counter table does not exist yet. Run supabase/migrations/20270101_site_stats.sql once in Supabase → SQL Editor.'}
      </p>
    )
  }

  const visits = stats.totals.ziyaret?.[''] ?? 0
  const step = (k: string) => stats.totals.adim?.[k] ?? 0
  const funnel = [
    { label: tr ? 'Siteye girdi' : 'Visited', n: visits },
    { label: tr ? 'Ürün sayfası açtı' : 'Opened a product', n: step('urun') },
    { label: tr ? 'Tasarım ekranını kullandı' : 'Used the designer', n: step('tasarim') },
    { label: tr ? 'Sepete ekledi' : 'Added to cart', n: step('sepet') },
    { label: tr ? 'Ödeme formunu açtı' : 'Opened checkout', n: step('odeme_formu') },
    { label: tr ? 'Kart ekranına geçti' : 'Reached payment', n: stats.orders.started },
    { label: tr ? 'Ödedi' : 'Paid', n: stats.orders.paid },
  ]
  const countryName = (code: string) => {
    if (!code) return tr ? 'Bilinmiyor' : 'Unknown'
    try {
      return new Intl.DisplayNames([locale], { type: 'region' }).of(code) ?? code
    } catch {
      return code
    }
  }
  const rows = (metric: string, label: (k: string) => string, max = 8) =>
    Object.entries(stats.totals[metric] ?? {})
      .map(([k, n]) => ({ label: label(k), n }))
      .sort((a, b) => b.n - a.n)
      .slice(0, max)

  return (
    <div>
      <div className="mb-8 flex flex-wrap items-center justify-between gap-3">
        <p className="text-[12.5px] text-bureau-muted">
          {stats.startedAt
            ? `${date(stats.days[0].day, true)} – ${date(stats.days[stats.days.length - 1].day, true)}`
            : tr
              ? 'Henüz ziyaret sayılmadı.'
              : 'No visits counted yet.'}
        </p>
        <div className="flex gap-2" role="group" aria-label={tr ? 'Dönem' : 'Period'}>
          {RANGES.map((d) => (
            <button
              key={d}
              onClick={() => setRange(d)}
              aria-pressed={range === d}
              className={`border px-3 py-1.5 text-[12px] transition-colors ${
                range === d ? 'border-bureau-amber text-bureau-black' : 'border-bureau-rule text-bureau-muted hover:border-bureau-muted'
              }`}
            >
              {d} {tr ? 'gün' : 'days'}
            </button>
          ))}
        </div>
      </div>

      <dl className="mb-10 grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-4">
        <Figure label={tr ? 'Ziyaret' : 'Visits'} value={nf.format(visits)} />
        <Figure label={tr ? 'Sepete ekleyen' : 'Added to cart'} value={nf.format(step('sepet'))} />
        <Figure label={tr ? 'Ödenen sipariş' : 'Paid orders'} value={nf.format(stats.orders.paid)} />
        <Figure
          label={tr ? 'Tahsilat' : 'Revenue'}
          value={
            Object.entries(stats.orders.revenue)
              .map(([c, minor]) => formatPrice(minor / 100, c as 'TRY' | 'USD', tr ? 'tr-TR' : 'en-US'))
              .join(' + ') || formatPrice(0, 'TRY', tr ? 'tr-TR' : 'en-US')
          }
        />
      </dl>

      <Block
        title={tr ? 'Nerede vazgeçiyorlar?' : 'Where do they drop off?'}
        note={
          tr
            ? 'Yüzdeler ziyaret sayısına göre. Son iki satır sipariş kayıtlarından gelir; test ödemeleri dahil değildir.'
            : 'Percentages are of visits. The last two rows come from order records, excluding test payments.'
        }
      >
        <Bars rows={funnel} nf={nf} base={visits} max={Math.max(...funnel.map((f) => f.n))} empty="" />
      </Block>

      <Block title={tr ? 'Günlük ziyaret' : 'Daily visits'}>
        <DailyColumns days={stats.days} nf={nf} date={date} tr={tr} />
      </Block>

      <div className="grid gap-x-12 lg:grid-cols-2">
        <Block title={tr ? 'Nereden geldiler?' : 'Where did they come from?'}>
          <Bars rows={rows('kaynak', (k) => SOURCE_LABELS[k]?.[locale] ?? k)} nf={nf} empty={tr ? 'Veri yok.' : 'No data.'} />
        </Block>
        <Block title={tr ? 'En çok bakılan ürünler' : 'Most viewed products'}>
          <Bars rows={rows('urun', (k) => stats.productNames[k]?.[locale] ?? k)} nf={nf} empty={tr ? 'Veri yok.' : 'No data.'} />
        </Block>
        <Block title={tr ? 'Cihaz' : 'Device'}>
          <Bars rows={rows('cihaz', (k) => DEVICE_LABELS[k]?.[locale] ?? k)} nf={nf} empty={tr ? 'Veri yok.' : 'No data.'} />
        </Block>
        <Block title={tr ? 'Ülke' : 'Country'}>
          <Bars rows={rows('ulke', countryName)} nf={nf} empty={tr ? 'Veri yok.' : 'No data.'} />
        </Block>
      </div>

      <p className="max-w-2xl text-[12px] leading-relaxed text-bureau-subtle">
        {tr
          ? 'Ziyaret: siteye dışarıdan bir giriş. Aynı kişi iki kez girerse iki sayılır. “Doğrudan giriş” adresi yazanlar ve kaynağı bilinmeyenlerdir. Bu panele giriş yaptığınız tarayıcılar sayılmaz; telefonunuzdan da bir kez girin.'
          : 'A visit is one entry from outside the site; the same person entering twice counts twice. “Direct” means a typed address or an unknown source. Browsers signed in to this panel are not counted.'}
      </p>
    </div>
  )
}

function Figure({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-[12px] text-bureau-muted">{label}</dt>
      <dd className="mt-1 text-[24px] font-semibold tracking-[-0.01em] text-bureau-black">{value}</dd>
    </div>
  )
}

function Block({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <section className="mb-10">
      <h2 className="mb-4 text-[15px] font-medium text-bureau-black">{title}</h2>
      {children}
      {note && <p className="mt-3 text-[12px] text-bureau-subtle">{note}</p>}
    </section>
  )
}

/** Yatay çubuklar: ad, çubuk, sayı; `base` verilirse yüzde sütunu. */
function Bars({
  rows,
  nf,
  base,
  max,
  empty,
}: {
  rows: Array<{ label: string; n: number }>
  nf: Intl.NumberFormat
  base?: number
  max?: number
  empty: string
}) {
  if (rows.length === 0) return <p className="text-[13px] text-bureau-subtle">{empty}</p>
  const top = Math.max(1, max ?? Math.max(...rows.map((r) => r.n)))
  const pf = new Intl.NumberFormat(nf.resolvedOptions().locale, { style: 'percent', maximumFractionDigits: 1 })
  return (
    <ul className="space-y-2.5">
      {rows.map((r) => (
        <li key={r.label} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 sm:grid-cols-[220px_minmax(0,1fr)_auto]">
          <span className="truncate text-[13px] text-bureau-muted" title={r.label}>
            {r.label}
          </span>
          <span className="order-3 col-span-2 flex h-3 sm:order-none sm:col-span-1" aria-hidden="true">
            <span className="h-full rounded-r bg-bureau-amber" style={{ width: r.n ? `max(2px, ${(r.n / top) * 100}%)` : 0 }} />
          </span>
          <span className="flex items-baseline justify-end gap-3 tabular-nums">
            <span className="min-w-[3ch] text-right text-[13px] text-bureau-black">{nf.format(r.n)}</span>
            {base !== undefined && (
              <span className="min-w-[5ch] text-right text-[12px] text-bureau-subtle">
                {base > 0 ? pf.format(r.n / base) : '—'}
              </span>
            )}
          </span>
        </li>
      ))}
    </ul>
  )
}

function DailyColumns({
  days,
  nf,
  date,
  tr,
}: {
  days: Array<{ day: string; n: number }>
  nf: Intl.NumberFormat
  date: (day: string, long?: boolean) => string
  tr: boolean
}) {
  const [active, setActive] = useState<number | null>(null)
  const top = Math.max(1, ...days.map((d) => d.n))
  const shown = active !== null ? days[active] : undefined
  return (
    <div>
      {/* Okunan gün: sabit satır, grafik zıplamaz. */}
      <p className="mb-2 h-5 text-[13px] text-bureau-muted" aria-live="polite">
        {shown ? (
          <>
            <strong className="font-semibold text-bureau-black">{nf.format(shown.n)}</strong> · {date(shown.day, true)}
          </>
        ) : tr ? (
          `En yoğun gün: ${nf.format(Math.max(0, ...days.map((d) => d.n)))} ziyaret`
        ) : (
          `Busiest day: ${nf.format(Math.max(0, ...days.map((d) => d.n)))} visits`
        )}
      </p>
      <div className="flex h-32 items-stretch gap-[2px] border-b border-bureau-rule" onPointerLeave={() => setActive(null)}>
        {days.map((d, i) => (
          <div
            key={d.day}
            className="flex min-w-0 flex-1 items-end justify-center"
            onPointerEnter={() => setActive(i)}
            onPointerDown={() => setActive(i)}
          >
            <span
              className={`w-full max-w-[24px] rounded-t bg-bureau-amber transition-opacity ${active !== null && active !== i ? 'opacity-50' : ''}`}
              style={{ height: d.n ? `max(2px, ${(d.n / top) * 100}%)` : 0 }}
            />
          </div>
        ))}
      </div>
      <div className="mt-1.5 flex justify-between text-[11.5px] text-bureau-subtle">
        <span>{date(days[0].day)}</span>
        {days.length > 1 && <span>{date(days[days.length - 1].day)}</span>}
      </div>
      <details className="mt-3 text-[12.5px] text-bureau-muted">
        <summary className="cursor-pointer hover:text-bureau-black">{tr ? 'Tablo olarak göster' : 'Show as table'}</summary>
        <table className="mt-3 w-full max-w-xs tabular-nums">
          <thead>
            <tr className="border-b border-bureau-rule text-left text-[12px]">
              <th className="py-1.5 font-normal">{tr ? 'Gün' : 'Day'}</th>
              <th className="py-1.5 text-right font-normal">{tr ? 'Ziyaret' : 'Visits'}</th>
            </tr>
          </thead>
          <tbody>
            {[...days].reverse().map((d) => (
              <tr key={d.day} className="border-b border-bureau-rule/60">
                <td className="py-1.5">{date(d.day, true)}</td>
                <td className="py-1.5 text-right text-bureau-black">{nf.format(d.n)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  )
}
