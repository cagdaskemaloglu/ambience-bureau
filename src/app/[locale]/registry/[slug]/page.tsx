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
import { SpecTable } from '@/components/product/SpecTable'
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

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />

      {/* Breadcrumb / doc strip */}
      <div className="flex items-center justify-between border-b border-bureau-black px-10 py-3.5 font-mono text-[11px] text-bureau-muted">
        <Link href="/registry" className="no-underline hover:text-bureau-black">
          ← {tCommon('backToRegistry')}
        </Link>
        <div>{classLabel} · {idLabel} {product.registryNo}</div>
      </div>

      <div className="grid grid-cols-1 gap-0 lg:grid-cols-2">
        {/* Left: Gallery */}
        <div className="border-b border-bureau-black p-9 lg:border-r lg:border-b-0">
          <ProductViewer images={product.images} fallbackAlt={name} wireframe={wireframe} />
        </div>

        {/* Right: Info + Form */}
        <div className="p-9">
          <div className="mb-4 flex items-center justify-between">
            <span className="serial">{idLabel} {product.registryNo}</span>
            <span className={statusClass}>● {statusLabel}</span>
          </div>

          <h1 className="mb-3 text-[32px] font-light uppercase tracking-wide">{name}</h1>

          <div className="mb-6 flex flex-wrap items-baseline gap-2 font-mono text-[20px] font-semibold">
            {pricing.discounted !== undefined && (
              <span className="text-[15px] font-normal text-bureau-subtle line-through">
                {formatPrice(pricing.original, pricing.currency, intlLocale)}
              </span>
            )}
            <span className={pricing.discounted !== undefined ? 'text-bureau-amber' : ''}>
              {formatPrice(pricing.discounted ?? pricing.original, pricing.currency, intlLocale)}
            </span>
            {product.vatIncluded && (
              <span className="font-sans text-[11px] font-normal text-bureau-muted">
                {locale === 'tr' ? '(KDV dahil)' : '(VAT included)'}
              </span>
            )}
          </div>

          {description && description.length > 0 && (
            <div className="mb-6 space-y-3 text-[13.5px] leading-relaxed text-bureau-ink [&_p]:mb-3">
              <PortableText value={description as any} />
            </div>
          )}

          <div className="mb-6">
            <AddToCartButton product={product} />
            <CustomizeButton slug={product.slug.current} isConfigurable={product.isConfigurable} />
            {/* İngilizce sayfadaki müşteri çoğunlukla yurt dışında: sepetten önce bilsin. */}
            {locale === 'en' && <p className="mt-3 text-[12px] text-bureau-muted">We currently ship within Türkiye only.</p>}
          </div>

          <SpecTable
            specs={product.specs}
            compatibility={product.compatibility}
            photonOutput={product.photonOutput}
          />
        </div>
      </div>

      <RelatedProducts products={relatedProducts} />
    </>
  )
}