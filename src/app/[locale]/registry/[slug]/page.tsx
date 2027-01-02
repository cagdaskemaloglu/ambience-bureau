import type { Metadata } from 'next'
import { isProductPurchasable, lightClassName, resolveSaleMode, resolveStockState, type StockState } from '@/lib/lightClasses'
import { notFound } from 'next/navigation'
import { getTranslations } from 'next-intl/server'
import { PortableText } from '@portabletext/react'
import {
  getProductBySlug,
  getRelatedProducts,
  getAllProductSlugs,
  getProductWireframe,
} from '@/lib/queries'
import { getLocalizedValue, urlFor, formatPrice, getPricingForLocale } from '@/lib/sanity'
import { ProductViewer } from '@/components/product/ProductViewer'
import { ProductFacts } from '@/components/product/ProductFacts'
import { AddToCartButton } from '@/components/product/AddToCartButton'
import { CustomizeButton } from '@/components/product/CustomizeButton'
import { RelatedProducts } from '@/components/product/RelatedProducts'
import { Link } from '@/i18n/navigation'

type Props = {
  params: Promise<{ locale: string; slug: string }>
}

const STATUS_LABEL: Record<string, { tr: string; en: string }> = {
  certified: { tr: 'Numaralı', en: 'Numbered' }, // bkz. ProductCard STATUS_LABEL
  limited: { tr: 'Sınırlı Seri', en: 'Limited Series' },
  decommissioned: { tr: 'Hizmet Dışı', en: 'Decommissioned' },
  owned: { tr: 'Tahsis Edildi', en: 'Allocated' },
}

const STATUS_CLASS: Record<string, string> = {
  certified: 'status-certified',
  limited: 'status-limited',
  decommissioned: 'status-decommissioned',
  owned: 'status-limited',
}

// Daimi Envanter ürünlerinde durum = stok durumu (bkz. ProductCard.tsx).
const STOCK_LABEL: Record<StockState, { tr: string; en: string; className: string }> = {
  'in-stock': { tr: 'Stokta', en: 'In Stock', className: 'status-certified' },
  'made-to-order': { tr: 'Siparişe Üretim', en: 'Made to Order', className: 'status-limited' },
  'out-of-stock': { tr: 'Tükendi', en: 'Out of Stock', className: 'status-decommissioned' },
}

export async function generateStaticParams() {
  const slugs = await getAllProductSlugs()
  return slugs.map((item) => ({ slug: item.slug.current }))
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, slug } = await params
  const product = await getProductBySlug(slug)
  if (!product) return {}

  const name = getLocalizedValue(product.name, locale, '—')
  const description =
    getLocalizedValue(product.seo?.metaDescription, locale) ??
    getLocalizedValue(product.shortDescription, locale) ??
    ''

  const ogImageSource = product.seo?.ogImage ?? product.images?.[0]
  const ogImageUrl = ogImageSource ? urlFor(ogImageSource).width(1200).height(630).url() : undefined

  return {
    title: getLocalizedValue(product.seo?.metaTitle, locale) ?? `${name} — REG. NO. ${product.registryNo}`,
    description,
    alternates: {
      canonical: `/${locale}/registry/${slug}`,
      languages: { tr: `/tr/registry/${slug}`, en: `/en/registry/${slug}` },
    },
    openGraph: {
      title: name,
      description,
      images: ogImageUrl ? [{ url: ogImageUrl, width: 1200, height: 630 }] : undefined,
    },
  }
}

export default async function ProductDetailPage({ params }: Props) {
  const { locale, slug } = await params
  const [product, wireframe] = await Promise.all([
    getProductBySlug(slug),
    getProductWireframe(slug).catch(() => null),
  ])

  if (!product) notFound()

  const t = await getTranslations({ locale, namespace: 'product' })
  const tCommon = await getTranslations({ locale, namespace: 'common' })

  const name = getLocalizedValue(product.name, locale, '—') ?? '—'
  const description = getLocalizedValue(product.description, locale)
  const isStanding = resolveSaleMode(product.saleMode) === 'standing'
  const stock = STOCK_LABEL[resolveStockState(product.stockQuantity)]
  const statusLabel = isStanding
    ? stock[locale as 'tr' | 'en']
    : (STATUS_LABEL[product.status]?.[locale as 'tr' | 'en'] ?? product.status)
  const statusClass = isStanding ? stock.className : (STATUS_CLASS[product.status] ?? 'status-certified')
  const idLabel = isStanding ? (locale === 'tr' ? 'ENV. KODU' : 'INV. CODE') : 'REG. NO.'
  const classLabel = lightClassName(product.category, locale)

  const relatedProducts = await getRelatedProducts(product.category, slug)

  const pricing = getPricingForLocale(product, locale)
  const intlLocale = locale === 'tr' ? 'tr-TR' : 'en-US'

  // JSON-LD Product Schema — Google/arama motorlarına gösterilen fiyat,
  // gerçekten ödenecek (indirimli varsa indirimli) tutar olmalı.
  const jsonLdPrice = pricing.discounted ?? pricing.original
  const jsonLdCurrency = pricing.currency

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name,
    description: getLocalizedValue(product.shortDescription, locale) ?? '',
    sku: product.registryNo,
    image: product.images?.map((img:any) => urlFor(img).url()) ?? [],
    offers: {
      '@type': 'Offer',
      price: jsonLdPrice,
      priceCurrency: jsonLdCurrency,
      availability: !isProductPurchasable(product)
        ? 'https://schema.org/OutOfStock'
        : isStanding && resolveStockState(product.stockQuantity) === 'made-to-order'
          ? 'https://schema.org/MadeToOrder'
          : 'https://schema.org/InStock',
    },
  }

  const purchasable = isProductPurchasable(product)
  const shortDescription = getLocalizedValue(product.shortDescription, locale)
  const price = (
    <>
      {pricing.discounted !== undefined && (
        <s className="mr-2 text-[0.72em] font-normal text-bureau-subtle">{formatPrice(pricing.original, pricing.currency, intlLocale)}</s>
      )}
      <span className={pricing.discounted !== undefined ? 'text-bureau-amber' : ''}>
        {formatPrice(pricing.discounted ?? pricing.original, pricing.currency, intlLocale)}
      </span>
    </>
  )
  const priceNote = [product.vatIncluded && (locale === 'tr' ? 'KDV dahil' : 'VAT included'), locale === 'tr' ? 'kargo ücretsiz' : 'free delivery']
    .filter(Boolean)
    .join(', ')

  return (
    <div className="flex-none">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />

      {/* Belge şeridi */}
      <div className="flex items-center justify-between gap-4 border-b border-bureau-rule px-5 py-3 font-mono text-[11px] text-bureau-muted md:px-9">
        <Link href="/registry" className="focus-bureau whitespace-nowrap no-underline hover:text-bureau-black">
          ← {tCommon('backToRegistry')}
        </Link>
        <div className="truncate">{classLabel} · {idLabel} {product.registryNo}</div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        {/* Sol: görseller. Geniş ekranda, sağdaki bilgiler okunurken yerinde kalır. */}
        <div className="lg:p-9">
          <div className="lg:sticky lg:top-9">
            <ProductViewer images={product.images} fallbackAlt={name} wireframe={wireframe} />
          </div>
        </div>

        {/* Sağ: ad, fiyat, satın alma, bilgiler */}
        <div className="px-5 py-7 md:px-9 lg:border-l lg:border-bureau-rule lg:py-9">
          <div className="max-w-[620px]">
            <div className="mb-3 flex items-center justify-between">
              <span className="serial">{idLabel} {product.registryNo}</span>
              <span className={statusClass}>● {statusLabel}</span>
            </div>

            <h1 className="text-[30px] font-semibold leading-[1.1] tracking-[-0.025em] text-bureau-black md:text-[38px]">{name}</h1>
            {shortDescription && <p className="mt-3 max-w-[52ch] text-[15px] leading-relaxed text-bureau-muted">{shortDescription}</p>}

            <p className="mt-5 flex flex-wrap items-baseline gap-x-2.5 text-[26px] font-semibold tabular-nums tracking-[-0.01em] text-bureau-black">
              <span>{price}</span>
              <span className="text-[13px] font-normal tracking-normal text-bureau-muted">{priceNote}</span>
            </p>

            {/* Telefonda "Sepete Ekle" alttaki sabit çubukta; burada yinelenmez. */}
            <div className="mt-5">
              <AddToCartButton product={product} className={purchasable ? 'hidden w-full lg:inline-flex' : 'w-full'} />
              <CustomizeButton slug={product.slug.current} isConfigurable={product.isConfigurable} />
              {/* İngilizce sayfadaki müşteri çoğunlukla yurt dışında: sepetten önce bilsin. */}
              {locale === 'en' && <p className="mt-3 text-[13px] text-bureau-muted">We currently ship within Türkiye only.</p>}
            </div>

            <div className="mt-9">
              <ProductFacts product={product} locale={locale} />
            </div>

            {description && description.length > 0 && (
              <section className="mt-9">
                <h2 className="text-[17px] font-semibold tracking-[-0.01em] text-bureau-black">{locale === 'tr' ? 'Büro kaydı' : 'Bureau record'}</h2>
                <div className="mt-3 max-w-[62ch] text-[14px] leading-relaxed text-bureau-ink [&_p]:mb-3">
                  <PortableText value={description as any} />
                </div>
              </section>
            )}
          </div>
        </div>
      </div>

      <RelatedProducts products={relatedProducts} />

      {/* Telefon/tablet: fiyat ve "Sepete Ekle" hep ekranın altında. Sayfanın
          son öğesi ve sticky: içerik bitince footer'ın üstünde kalır, onu örtmez. */}
      {purchasable && (
        <div
          data-buy-bar
          className="sticky bottom-0 z-30 flex items-center justify-between gap-4 border-t border-bureau-rule bg-bureau-white px-5 pb-[calc(12px+env(safe-area-inset-bottom,0px))] pt-3 md:px-9 lg:hidden"
        >
          <div className="min-w-0 leading-tight">
            <div className="text-[18px] font-semibold tabular-nums text-bureau-black">{price}</div>
            {/* Numara, aşağıdaki benzer lambaların yanında fiyatın hangisine ait olduğunu söyler. */}
            <div className="mt-1 truncate font-mono text-[11px] text-bureau-muted">{idLabel} {product.registryNo}</div>
          </div>
          <AddToCartButton product={product} className="min-h-[46px] flex-none" />
        </div>
      )}
    </div>
  )
}
