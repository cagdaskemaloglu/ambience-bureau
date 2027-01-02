'use client'

import { useState } from 'react'
import { useTranslations, useLocale } from 'next-intl'
import { useCartStore } from '@/lib/store/cart'
import { getLocalizedValue, getCartPricing } from '@/lib/sanity'
import { isProductPurchasable, maxCartQuantity } from '@/lib/lightClasses'
import type { Product } from '@/types'


/** `className`: genişlik/görünürlük (kolonda tam genişlik, telefondaki alt çubukta dar). */
export function AddToCartButton({ product, className = 'w-full' }: { product: Product; className?: string }) {
  const t = useTranslations('product')
  const locale = useLocale()
  const addItem = useCartStore((s) => s.addItem)
  const openDrawer = useCartStore((s) => s.openDrawer)
  const [justAdded, setJustAdded] = useState(false)

  // Hizmet dışı, sahipli (owned) veya stoğu tükenmiş ürünler satın alınamaz.
  const isDecommissioned = !isProductPurchasable(product)

  function handleAddToCart() {
    if (isDecommissioned) return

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

  if (isDecommissioned) {
    return (
      <button disabled className={`btn-bureau-outline cursor-not-allowed opacity-40 ${className}`}>
        {product.status === 'owned' ? t('allocated') : t('outOfStock')}
      </button>
    )
  }

  return (
    <button onClick={handleAddToCart} className={`btn-bureau ${className}`}>
      {justAdded ? '✓ ' + (locale === 'tr' ? 'Sepete Eklendi' : 'Added') : t('addToCart')}
    </button>
  )
}