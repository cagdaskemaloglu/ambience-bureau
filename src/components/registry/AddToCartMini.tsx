'use client'

import { useState } from 'react'
import { useTranslations, useLocale } from 'next-intl'
import { useCartStore } from '@/lib/store/cart'
import { getLocalizedValue, getCartPricing } from '@/lib/sanity'
import { isProductPurchasable, maxCartQuantity } from '@/lib/lightClasses'
import type { ProductCard as ProductCardType } from '@/types'


export function AddToCartMini({
  product,
  compact,
  className,
}: {
  product: ProductCardType
  compact?: boolean
  /** Verilirse varsayılan dış boşluk (mt/py) yerine bu kullanılır — dosya kartı eylem şeridi için. */
  className?: string
}) {
  const t = useTranslations('product')
  const locale = useLocale()
  const addItem = useCartStore((s) => s.addItem)
  const openDrawer = useCartStore((s) => s.openDrawer)
  const [justAdded, setJustAdded] = useState(false)

  // Hizmet dışı, sahipli (owned) veya stoğu tükenmiş ürünler satın alınamaz.
  const isDecommissioned = !isProductPurchasable(product)

  function handleAddToCart(e: React.MouseEvent) {
    // Kart tamamen bir <Link> — bu butona tıklamanın ürün detay
    // sayfasına yönlendirmeyi TETİKLEMEMESİ gerekiyor.
    e.preventDefault()
    e.stopPropagation()

    if (isDecommissioned || justAdded) return

    addItem({
      id: product._id,
      type: 'product',
      registryNo: product.registryNo,
      name: {
        tr: getLocalizedValue(product.name, 'tr', '—') ?? '—',
        en: getLocalizedValue(product.name, 'en', '—') ?? '—',
      },
      // İndirim varsa priceTRY/priceUSD ZATEN indirimli tutar olarak
      // yazılır — sepet toplamı ve checkout ayrıca indirim hesaplamaz.
      ...getCartPricing(product),
      quantity: 1,
      maxQuantity: maxCartQuantity(product),
    })

    // Sepet her ekranda header'dan açılan panelde (ayrı sayfaya gidilmez).
    openDrawer()
    setJustAdded(true)
    setTimeout(() => setJustAdded(false), 2000)
  }

  if (isDecommissioned) return null

  return (
    <button
      onClick={handleAddToCart}
      className={`w-full border border-bureau-black font-mono text-[9px] font-semibold uppercase tracking-wide text-bureau-black transition-colors hover:bg-bureau-black hover:text-bureau-white focus-bureau ${className ?? (compact ? 'mt-1 py-1' : 'mt-1.5 py-1.5')}`}
    >
      {justAdded ? '✓ ' + (locale === 'tr' ? 'Eklendi' : 'Added') : t('addToCart')}
    </button>
  )
}