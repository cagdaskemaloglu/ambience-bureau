'use client'

import type { RefObject } from 'react'
import Image from 'next/image'
import { Link } from '@/i18n/navigation'
import { isProductPurchasable } from '@/lib/lightClasses'
import { formatPrice, getLocalizedValue, getPricingForLocale, urlFor } from '@/lib/sanity'
import type { ProductCard, SanityImage } from '@/types'

/**
 * Anasayfanın telefon/tablet bölümleri (lg altı). Masaüstünde ürünler ilk
 * ekranın sağındaki vitrinde; telefonda vitrin yok, bu yüzden ilk ekranın
 * hemen altında fotoğraf ve fiyatla listelenirler. Bkz. DESIGN.md → "Telefon
 * anasayfası".
 */

const H2 = 'text-[21px] font-semibold leading-tight tracking-[-0.02em] text-bureau-black'

function Photo({ image, alt, sizes }: { image?: SanityImage | null; alt: string; sizes: string }) {
  if (!image?.asset) return null
  return (
    <Image
      src={urlFor(image).width(900).fit('max').auto('format').url()}
      alt={alt}
      fill
      sizes={sizes}
      className="object-cover"
      placeholder={image.asset.metadata?.lqip ? 'blur' : 'empty'}
      blurDataURL={image.asset.metadata?.lqip}
    />
  )
}

export type MobileClass = {
  id: string
  title: string
  products: ProductCard[]
  fromPrice: { amount: number; currency: string } | null
}

/** İlk ekranın açılış fotoğrafı: 3B sahne hazır olunca söner. */
export function MobilePoster({ lamps, hidden }: { lamps: ProductCard[]; hidden: boolean }) {
  const lamp = lamps.find((p) => p.image?.asset)
  if (!lamp?.image) return null
  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 z-30 transition-opacity duration-700 ease-out motion-reduce:transition-none ${hidden ? 'opacity-0' : ''}`}
    >
      <Image
        src={urlFor(lamp.image).width(1080).fit('max').auto('format').url()}
        alt=""
        fill
        // Masaüstünde görünmez: orada en küçük dosya iner.
        sizes="(min-width: 1024px) 1px, 100vw"
        loading="eager"
        fetchPriority="high"
        className="object-cover object-[50%_55%]"
        placeholder={lamp.image.asset.metadata?.lqip ? 'blur' : 'empty'}
        blurDataURL={lamp.image.asset.metadata?.lqip}
      />
    </div>
  )
}

/** Numaralı lambalar (yana kayar) + sınıf kutuları. */
export function MobileLamps({
  numbered,
  planned,
  classes,
  all,
  selected,
  panelId,
  locale,
  onOpen,
  classesRef,
}: {
  numbered: ProductCard[]
  /** Drop'un toplam adedi (ör. 10); bilinmiyorsa yazılmaz. */
  planned: number | null
  classes: MobileClass[]
  /** "Tüm lambalar" kutusu. */
  all: MobileClass
  selected: string | null
  /** Seçilen sınıfın açıldığı alanın id'si. */
  panelId: string
  locale: string
  onOpen: (id: string) => void
  /** Açılan liste kapanınca buraya dönülür. */
  classesRef: RefObject<HTMLElement | null>
}) {
  const tr = locale === 'tr'
  const intl = tr ? 'tr-TR' : 'en-US'
  // Satın alınabilenler önce; sahibini bulanlar sonda, "Tahsis edildi" yazısıyla.
  const lamps = numbered
    .filter((p) => p.status !== 'decommissioned')
    .sort((a, b) => Number(isProductPurchasable(b)) - Number(isProductPurchasable(a)))
  const tiles = [...classes.filter((c) => c.products.length > 0), all]

  return (
    <div className="lg:hidden">
      {lamps.length > 0 && (
        <section aria-labelledby="numarali-lambalar" className="pb-10 pt-6">
          <div className="px-5 md:px-9">
            <h2 id="numarali-lambalar" className={H2}>
              {tr ? 'Numaralı lambalar' : 'Numbered lamps'}
            </h2>
            <p className="mt-1.5 text-[14px] leading-relaxed text-bureau-muted">
              {planned
                ? tr
                  ? `Yalnızca ${planned} adet üretiyoruz, her birinin kendi numarası var.`
                  : `We are making only ${planned}, each with its own number.`
                : tr
                  ? 'Her birinin kendi numarası var.'
                  : 'Each has its own number.'}
            </p>
          </div>
          <ul className="mt-4 flex snap-x snap-mandatory scroll-px-5 gap-3 overflow-x-auto px-5 [scrollbar-width:none] md:scroll-px-9 md:px-9 [&::-webkit-scrollbar]:hidden">
            {lamps.map((p) => {
              const name = getLocalizedValue(p.name, locale, '') ?? ''
              const pr = getPricingForLocale(p, locale)
              return (
                <li key={p._id} className="w-[66vw] max-w-[280px] flex-none snap-start">
                  <Link href={`/registry/${p.slug.current}`} className="focus-bureau block no-underline">
                    <div className="relative aspect-[4/5] overflow-hidden bg-bureau-surface">
                      <Photo image={p.image} alt={name} sizes="(min-width: 424px) 280px, 66vw" />
                    </div>
                    <p className="mt-3 text-[16px] font-semibold tracking-[-0.01em] text-bureau-black">{name}</p>
                    <p className="mt-0.5 flex items-baseline gap-2 text-[15px] tabular-nums text-bureau-black">
                      {isProductPurchasable(p) ? (
                        <>
                          {pr.discounted !== undefined && (
                            <s className="text-[13px] text-bureau-subtle">{formatPrice(pr.original, pr.currency, intl)}</s>
                          )}
                          <span className={pr.discounted !== undefined ? 'text-bureau-amber' : ''}>
                            {formatPrice(pr.discounted ?? pr.original, pr.currency, intl)}
                          </span>
                          {p.compatibility?.includes('app') && (
                            <span className="text-[13px] text-bureau-muted">{tr ? 'akıllı lambader' : 'smart floor lamp'}</span>
                          )}
                        </>
                      ) : (
                        <span className="text-bureau-muted">{tr ? 'Tahsis edildi' : 'Allocated'}</span>
                      )}
                    </p>
                  </Link>
                </li>
              )
            })}
          </ul>
        </section>
      )}

      <section ref={classesRef} aria-labelledby="modeller" className="border-t border-bureau-rule px-5 pb-10 pt-7 md:px-9">
        <h2 id="modeller" className={H2}>
          {tr ? 'Renklerini siz seçin' : 'Choose your own colours'}
        </h2>
        <p className="mt-1.5 text-[14px] leading-relaxed text-bureau-muted">
          {tr ? 'Bu modeller siparişinizden sonra, seçtiğiniz renklerle üretilir.' : 'These models are made after you order, in the colours you pick.'}
        </p>
        <ul className="mt-4 grid grid-cols-2 gap-x-3 gap-y-6 md:grid-cols-4">
          {tiles.map((c) => (
            <li key={c.id}>
              <button
                type="button"
                onClick={() => onOpen(c.id)}
                aria-expanded={selected === c.id}
                aria-controls={panelId}
                className="focus-bureau block w-full text-left"
              >
                <span className="relative block aspect-[4/5] overflow-hidden bg-bureau-surface">
                  {c.id === all.id ? (
                    // Tüm lambalar: dört farklı üründen küçük bir pano.
                    <span className="grid h-full grid-cols-2 gap-px">
                      {[...lamps.slice(0, 1), ...classes.flatMap((k) => k.products.slice(1, 3))].slice(0, 4).map((p) => (
                        <span key={p._id} className="relative block">
                          <Photo image={p.image} alt="" sizes="25vw" />
                        </span>
                      ))}
                    </span>
                  ) : (
                    <Photo image={c.products.find((p) => p.image?.asset)?.image} alt="" sizes="(min-width: 768px) 25vw, 50vw" />
                  )}
                </span>
                <span className="mt-2.5 block text-[15px] font-semibold tracking-[-0.01em] text-bureau-black">{c.title}</span>
                <span className="mt-0.5 block text-[13px] tabular-nums text-bureau-muted">
                  {c.fromPrice
                    ? tr
                      ? `${c.products.length} model, ${formatPrice(c.fromPrice.amount, c.fromPrice.currency, intl)} ve üzeri`
                      : `${c.products.length} models from ${formatPrice(c.fromPrice.amount, c.fromPrice.currency, intl)}`
                    : tr
                      ? `${c.products.length} lamba, tek listede`
                      : `${c.products.length} lamps in one list`}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}

/** Nasıl çalışır + teslimat, garanti, iade (ürün sayfasıyla ve /shipping-returns ile aynı kalmalı). */
export function MobileAnswers({ locale }: { locale: string }) {
  const tr = locale === 'tr'
  const steps = tr
    ? [
        ['Seçin ya da tasarlayın', 'Numaralı bir lamba alın ya da modeli ve renkleri kendiniz belirleyin.'],
        ['Atölyede üretelim', 'Lambanız 3D yazıcıda basılır ve monte edilir. Aşamaları sipariş sayfanızdan izlersiniz.'],
        ['Evinizde yakın', 'Akıllı lambanın rengini, parlaklığını ve uyku zamanlayıcısını telefonunuzdan ayarlarsınız. Standart lambada ampul ve anahtar var.'],
      ]
    : [
        ['Pick or design', 'Buy a numbered lamp, or choose the model and colours yourself.'],
        ['We make it', 'Your lamp is 3D printed and assembled. You can follow each stage on your order page.'],
        ['Light it at home', 'Set the colour, brightness and sleep timer of a smart lamp from your phone. A standard lamp has a bulb and a switch.'],
      ]
  const facts = tr
    ? [
        ['Teslimat', 'Türkiye’nin her yerine ücretsiz.'],
        ['Garanti', '24 ay.'],
        ['İade', 'Numaralı lambalarda 15 gün içinde. Parçalarını ve renklerini sizin seçtiğiniz lambalarda cayma hakkı yoktur.'],
      ]
    : [
        ['Delivery', 'Free, within Türkiye only.'],
        ['Warranty', '24 months.'],
        ['Returns', 'Within 15 days for numbered lamps. Lamps whose parts and colours you choose cannot be returned.'],
      ]

  return (
    <div className="lg:hidden">
      <section aria-labelledby="nasil-calisir" className="border-t border-bureau-rule px-5 pb-9 pt-7 md:px-9">
        <h2 id="nasil-calisir" className={H2}>
          {tr ? 'Nasıl çalışır?' : 'How it works'}
        </h2>
        <ol className="mt-4 grid gap-5 md:grid-cols-3 md:gap-8">
          {steps.map(([title, text], i) => (
            <li key={title} className="grid grid-cols-[22px_1fr] gap-x-2">
              <span aria-hidden="true" className="text-[15px] font-semibold tabular-nums text-bureau-amber">
                {i + 1}
              </span>
              <span>
                <span className="block text-[15px] font-semibold text-bureau-black">{title}</span>
                <span className="mt-1 block text-[14px] leading-relaxed text-bureau-muted">{text}</span>
              </span>
            </li>
          ))}
        </ol>
        <Link
          href="/control-protocol"
          className="focus-bureau mt-5 inline-block py-1 text-[14px] text-bureau-black underline decoration-bureau-rule underline-offset-4"
        >
          {tr ? 'Uygulama neler yapıyor?' : 'What does the app do?'}
        </Link>
      </section>

      <section aria-labelledby="almadan-once" className="border-t border-bureau-rule px-5 pb-10 pt-7 md:px-9">
        <h2 id="almadan-once" className={H2}>
          {tr ? 'Almadan önce' : 'Before you buy'}
        </h2>
        <dl className="mt-3">
          {facts.map(([label, value]) => (
            <div key={label} className="grid grid-cols-[88px_1fr] gap-4 border-b border-bureau-rule py-3 text-[14px] leading-relaxed">
              <dt className="text-bureau-muted">{label}</dt>
              <dd className="text-bureau-ink">{value}</dd>
            </div>
          ))}
        </dl>
        <Link
          href="/shipping-returns"
          className="focus-bureau mt-3 inline-block py-1 text-[14px] text-bureau-black underline decoration-bureau-rule underline-offset-4"
        >
          {tr ? 'Teslimat ve iade koşulları' : 'Delivery and return terms'}
        </Link>
      </section>
    </div>
  )
}
