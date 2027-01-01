'use client'

import { useEffect, useState } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { Link } from '@/i18n/navigation'
import { formatPrice } from '@/lib/sanity'
import { useCartStore } from '@/lib/store/cart'
import { getCurrentUser } from '@/lib/supabase/auth'
import { TR_PROVINCES } from '@/lib/delivery'
import { countStep } from '@/lib/siteCount'
import { PayTRPaymentForm } from './PayTRPaymentForm'

type CheckoutMode = 'guest' | 'member' | 'checking'

export function CheckoutForm() {
  const locale = useLocale() as 'tr' | 'en'
  const t = useTranslations('checkout')
  const creditsToUse = useCartStore((s) => s.creditsToUse)
  const setCreditsToUse = useCartStore((s) => s.setCreditsToUse)
  const items = useCartStore((s) => s.items)
  const getTotal = useCartStore((s) => s.getTotal)
  const updatePrices = useCartStore((s) => s.updatePrices)

  const [mode, setMode] = useState<CheckoutMode>('checking')
  const [userEmail, setUserEmail] = useState<string | null>(null)
  const [guestEmail, setGuestEmail] = useState('')
  const [paymentToken, setPaymentToken] = useState<string | null>(null)

  const [form, setForm] = useState({
    name: '',
    phone: '',
    address1: '',
    address2: '',
    city: '',
    postal: '',
  })
  // Onay kutusu İŞARETSİZ gelir; işaretlenmeden ödeme adımına geçilmez.
  const [termsAccepted, setTermsAccepted] = useState(false)

  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Giriş yapmış kullanıcı var mı kontrol et
  useEffect(() => {
    getCurrentUser().then((user) => {
      if (user) {
        setMode('member')
        setUserEmail(user.email ?? null)
      } else {
        setMode('guest')
      }
    })
  }, [])

  const hasItems = items.length > 0
  useEffect(() => {
    if (hasItems) countStep('odeme_formu')
  }, [hasItems])

  const currency = locale === 'tr' ? 'TRY' : 'USD'
  const intlLocale = locale === 'tr' ? 'tr-TR' : 'en-US'
  // NOT: Sanity'deki ürün fiyatları (priceTRY/priceUSD) ZATEN KDV DAHİLDİR.
  // Burada ayrıca KDV hesaplayıp eklemiyoruz — bu hem müşteriye çift KDV
  // göstermiş olurdu hem de iyzico'ya gönderilen tutarla basket item
  // toplamı arasında tutarsızlık yaratıp "geçersiz imza" hatasına yol açardı.
  const total = getTotal(locale)

  function updateField(field: keyof typeof form, value: string) {
    setForm((prev) => ({ ...prev, [field]: value }))
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)

    if (mode === 'guest' && !guestEmail) {
      setError(t('errors.guestEmailRequired'))
      return
    }

    if (!form.name || !form.address1 || !form.city || !form.postal || !form.phone) {
      setError(t('errors.fieldsRequired'))
      return
    }

    if (!termsAccepted) {
      setError(t('errors.termsRequired'))
      return
    }

    setIsSubmitting(true)

    try {
      const res = await fetch('/api/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items,
          currency,
          locale,
          guestEmail: mode === 'guest' ? guestEmail : undefined,
          useCredits: creditsToUse.toFixed(2),
          shippingInfo: form,
          termsAccepted,
        }),
      })

      if (!res.ok) {
        const data = await res.json()
        // Fiyat değişmiş: sepeti güncelle ki müşteri yeni toplamı görüp yeniden deneyebilsin.
        if (Array.isArray(data.prices)) updatePrices(data.prices)
        // Kredi başka bir ödemede ayrılmış ya da değişmiş: toplam gerçek tutarı göstersin.
        if (typeof data.credits === 'number') setCreditsToUse(data.credits)
        throw new Error(data.error ?? t('errors.generic'))
      }

      const { token } = await res.json()

      if (!token) {
        throw new Error(t('errors.generic'))
      }

      // Ödeme formu hazır — sepeti BURADA temizlemiyoruz, sadece
      // ödeme başarıyla tamamlandığında (onay sayfasında) temizlenecek.
      setPaymentToken(token)
      // Kredi store'u sıfırla — PayTR'ye gönderildi
      setCreditsToUse(0)

    } catch (err) {
      setError(err instanceof Error ? err.message : t('errors.generic'))
    } finally {
      setIsSubmitting(false)
    }
  }

  // Ödeme formu hazırsa, checkout formunu değil PayTR iframe'ini göster
  if (paymentToken) {
    return <PayTRPaymentForm token={paymentToken} />
  }

  if (items.length === 0) {
    return (
      <div className="mx-auto max-w-md rounded-sm border border-bureau-rule px-8 py-12 text-center">
        <p className="text-[14px] text-bureau-muted">{locale === 'tr' ? 'Sepetiniz boş.' : 'Your cart is empty.'}</p>
        <Link href="/registry" className="mt-5 inline-block text-[13px] text-bureau-amber hover:underline">
          {locale === 'tr' ? 'Ürünlere göz atın →' : 'Browse objects →'}
        </Link>
      </div>
    )
  }

  const tr = locale === 'tr'
  const grandTotal = Math.max(0, total - creditsToUse)

  return (
    <div className="grid grid-cols-1 items-start gap-10 lg:grid-cols-[minmax(0,1fr)_380px] lg:gap-14">
      <form onSubmit={handleSubmit} noValidate className="min-w-0 space-y-10">
        {/* 01 — İletişim */}
        <Section n="01" title={tr ? 'İletişim' : 'Contact'}>
          {mode === 'member' && userEmail ? (
            <div className="flex items-center justify-between gap-4 rounded-sm border border-bureau-rule px-4 py-3">
              <div className="min-w-0">
                <p className="text-[12px] text-bureau-subtle">{tr ? 'Üye hesabıyla devam ediyorsunuz' : 'Continuing with your account'}</p>
                <p className="truncate text-[14px] text-bureau-black">{userEmail}</p>
              </div>
              <span aria-hidden="true" className="h-2 w-2 flex-shrink-0 rounded-full bg-emerald-400" />
            </div>
          ) : (
            <>
              <Field id="co-email" label={t('guestEmail.label')} hint={t('guestEmail.note')} required>
                <input
                  id="co-email"
                  type="email"
                  autoComplete="email"
                  inputMode="email"
                  required
                  value={guestEmail}
                  onChange={(e) => setGuestEmail(e.target.value)}
                  placeholder={t('guestEmail.placeholder')}
                  className={INPUT}
                />
              </Field>
              <p className="mt-3 text-[12px] text-bureau-subtle">
                {t('guestOrMember.alreadyMember')}{' '}
                <Link href="/auth/login" className="text-bureau-amber hover:underline">
                  {t('guestOrMember.loginLink')}
                </Link>
              </p>
            </>
          )}
        </Section>

        {/* 02 — Teslimat adresi */}
        <Section n="02" title={tr ? 'Teslimat adresi' : 'Shipping address'}>
          <div className="grid grid-cols-1 gap-x-4 gap-y-5 sm:grid-cols-2">
            <Field id="co-name" label={t('shipping.name')} required>
              <input id="co-name" required autoComplete="name" value={form.name} onChange={(e) => updateField('name', e.target.value)} className={INPUT} />
            </Field>
            <Field id="co-phone" label={t('shipping.phone')} required>
              <input
                id="co-phone"
                required
                type="tel"
                autoComplete="tel"
                inputMode="tel"
                placeholder={tr ? '05xx xxx xx xx' : '+90 5xx xxx xx xx'}
                value={form.phone}
                onChange={(e) => updateField('phone', e.target.value)}
                className={INPUT}
              />
            </Field>
            <Field id="co-addr1" label={tr ? 'Adres' : 'Address'} required className="sm:col-span-2">
              <input
                id="co-addr1"
                required
                autoComplete="address-line1"
                placeholder={tr ? 'Mahalle, cadde/sokak, bina no, ilçe' : 'Neighbourhood, street, building no., district'}
                value={form.address1}
                onChange={(e) => updateField('address1', e.target.value)}
                className={INPUT}
              />
            </Field>
            <Field id="co-addr2" label={tr ? 'Daire, kat vb.' : 'Apartment, suite, etc.'} optional={tr ? 'isteğe bağlı' : 'optional'} className="sm:col-span-2">
              <input id="co-addr2" autoComplete="address-line2" value={form.address2} onChange={(e) => updateField('address2', e.target.value)} className={INPUT} />
            </Field>
            <Field id="co-city" label={t('shipping.city')} required>
              <div className="relative">
                <select
                  id="co-city"
                  required
                  autoComplete="address-level1"
                  value={form.city}
                  onChange={(e) => updateField('city', e.target.value)}
                  className={`${INPUT} appearance-none pr-10`}
                >
                  <option value="" className="bg-bureau-white text-bureau-black">{t('shipping.cityPlaceholder')}</option>
                  {TR_PROVINCES.map((p) => (
                    <option key={p} value={p} className="bg-bureau-white text-bureau-black">{p}</option>
                  ))}
                </select>
                <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true" className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-bureau-muted">
                  <path d="M2 4.25 6 8l4-3.75" stroke="currentColor" strokeWidth="1.4" />
                </svg>
              </div>
            </Field>
            <Field id="co-postal" label={t('shipping.postal')} required>
              <input
                id="co-postal"
                required
                autoComplete="postal-code"
                inputMode="numeric"
                value={form.postal}
                onChange={(e) => updateField('postal', e.target.value)}
                className={INPUT}
              />
            </Field>
          </div>
          <p className="mt-5 text-[12.5px] leading-relaxed text-bureau-muted">
            <span className="text-bureau-black">{t('shipping.country')}: Türkiye.</span> {t('shipping.countryNote')}{' '}
            <a href="mailto:contact@ambiencebureau.com" className="text-bureau-amber hover:underline">contact@ambiencebureau.com</a>
          </p>
        </Section>

        <label className="flex cursor-pointer items-start gap-3 text-[13px] leading-relaxed text-bureau-muted">
          <input
            type="checkbox"
            required
            checked={termsAccepted}
            onChange={(e) => setTermsAccepted(e.target.checked)}
            className="mt-0.5 h-[18px] w-[18px] flex-shrink-0 cursor-pointer accent-bureau-amber focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bureau-amber"
          />
          <span>
            {/* Yeni sekmede açılır: doldurulan form kaybolmasın. */}
            {t.rich('terms', {
              sale: (c) => <Link href="/distance-sales-agreement" target="_blank" className="text-bureau-amber underline underline-offset-2">{c}</Link>,
              returns: (c) => <Link href="/shipping-returns" target="_blank" className="text-bureau-amber underline underline-offset-2">{c}</Link>,
            })}
          </span>
        </label>

        {error && (
          <p role="alert" className="rounded-sm border border-red-500/40 bg-red-500/10 px-4 py-3 text-[13px] text-red-300">
            {error}
          </p>
        )}

        <div>
          <button
            type="submit"
            disabled={isSubmitting || mode === 'checking'}
            className="flex w-full items-center justify-center gap-2.5 rounded-sm bg-bureau-amber px-6 py-4 text-[14px] font-medium text-white transition-colors hover:bg-bureau-amber-dim focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bureau-amber disabled:cursor-not-allowed disabled:opacity-60"
          >
            <LockIcon />
            {isSubmitting
              ? t('submitting')
              : `${tr ? 'Ödemeye geç' : 'Continue to payment'} · ${formatPrice(grandTotal, currency, intlLocale)}`}
          </button>
          <p className="mt-3 text-center text-[12px] text-bureau-subtle">
            {tr
              ? 'Kart bilgileriniz bir sonraki adımda PayTR güvenli ödeme sayfasında alınır; bizde saklanmaz.'
              : 'Card details are collected on the secure PayTR page in the next step; we never store them.'}
          </p>
        </div>
      </form>

      {/* Sipariş özeti — telefonda formun üstünde */}
      <aside className="order-first lg:sticky lg:top-6 lg:order-none">
        <div className="rounded-sm border border-bureau-rule bg-bureau-surface/40">
          <div className="flex items-baseline justify-between border-b border-bureau-rule px-5 py-4">
            <h2 className="text-[14px] font-medium text-bureau-black">{tr ? 'Sipariş özeti' : 'Order summary'}</h2>
            <span className="text-[12px] text-bureau-subtle">
              {items.reduce((n, i) => n + i.quantity, 0)} {tr ? 'ürün' : items.length === 1 ? 'item' : 'items'}
            </span>
          </div>

          <ul className="divide-y divide-bureau-rule px-5">
            {items.map((item) => {
              const unitPrice = locale === 'tr' ? item.priceTRY : item.priceUSD
              const img = item.customDesign?.snapshotUrl
              return (
                <li key={item.id} className="flex items-center gap-3 py-3.5">
                  <div className="relative h-12 w-12 flex-shrink-0 overflow-hidden rounded-sm border border-bureau-rule bg-bureau-white">
                    {img ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={img} alt="" className="h-full w-full object-cover" />
                    ) : (
                      <span className="flex h-full w-full items-center justify-center font-mono text-[9px] text-bureau-subtle">
                        {item.type === 'custom' ? 'ÖZL' : 'REG'}
                      </span>
                    )}
                    {item.quantity > 1 && (
                      <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-bureau-muted px-1 text-[10px] text-bureau-white">
                        {item.quantity}
                      </span>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13px] text-bureau-black">{item.name[locale]}</p>
                    <p className="font-mono text-[10.5px] text-bureau-subtle">{item.registryNo}</p>
                  </div>
                  <span className="font-mono text-[13px] tabular-nums text-bureau-black">
                    {formatPrice(unitPrice * item.quantity, currency, intlLocale)}
                  </span>
                </li>
              )
            })}
          </ul>

          <dl className="space-y-2 border-t border-bureau-rule px-5 py-4 text-[13px]">
            <div className="flex justify-between">
              <dt className="text-bureau-muted">{t('summary.subtotal')}</dt>
              <dd className="font-mono tabular-nums">{formatPrice(total, currency, intlLocale)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-bureau-muted">{t('summary.shipping')}</dt>
              <dd className="text-emerald-400">{t('summary.free')}</dd>
            </div>
            {creditsToUse > 0 && (
              <div className="flex justify-between">
                <dt className="text-bureau-muted">{tr ? 'Büro kredisi' : 'Bureau credits'}</dt>
                <dd className="font-mono tabular-nums text-bureau-amber">-{formatPrice(creditsToUse, currency, intlLocale)}</dd>
              </div>
            )}
          </dl>

          <div className="flex items-baseline justify-between border-t border-bureau-rule px-5 py-4">
            <span className="text-[14px] text-bureau-black">{t('summary.total')}</span>
            <span className="text-right">
              <span className="block font-mono text-[20px] font-medium tabular-nums text-bureau-black">
                {formatPrice(grandTotal, currency, intlLocale)}
              </span>
              <span className="text-[11px] text-bureau-subtle">{tr ? 'KDV dahil' : 'VAT included'}</span>
            </span>
          </div>
        </div>
      </aside>
    </div>
  )
}

/** Sakin giriş alanı: ince kenar, hafif dolgu, odakta turuncu halka. */
const INPUT =
  'w-full rounded-sm border border-bureau-rule bg-bureau-white/[0.03] px-3.5 py-2.5 text-[14px] text-bureau-black placeholder:text-bureau-subtle/70 transition-colors hover:border-bureau-muted/60 focus:border-bureau-amber focus:outline-none focus:ring-2 focus:ring-bureau-amber/25'

function Section({ n, title, children }: { n: string; title: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="mb-5 flex items-baseline gap-3 border-b border-bureau-rule pb-3">
        <span className="font-mono text-[11px] text-bureau-amber">{n}</span>
        <span className="text-[16px] font-medium text-bureau-black">{title}</span>
      </h2>
      {children}
    </section>
  )
}

function LockIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <rect x="3" y="7" width="10" height="7" rx="1.2" stroke="currentColor" strokeWidth="1.4" />
      <path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" stroke="currentColor" strokeWidth="1.4" />
    </svg>
  )
}

function Field({
  id,
  label,
  required,
  optional,
  hint,
  children,
  className = '',
}: {
  id: string
  label: string
  required?: boolean
  optional?: string
  hint?: string
  children: React.ReactNode
  className?: string
}) {
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1.5 flex items-baseline gap-1.5 text-[12.5px] text-bureau-muted">
        {label}
        {required && <span aria-hidden="true" className="text-bureau-amber">*</span>}
        {optional && <span className="text-[11.5px] text-bureau-subtle">({optional})</span>}
      </label>
      {children}
      {hint && <p className="mt-1.5 text-[12px] text-bureau-subtle">{hint}</p>}
    </div>
  )
}
