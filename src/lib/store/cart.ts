import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { CartItem } from '@/types'
import { countStep } from '@/lib/siteCount'

interface CartStore {
  items: CartItem[]
  isDrawerOpen: boolean
  openDrawer: () => void
  closeDrawer: () => void
  creditsToUse: number
  setCreditsToUse: (amount: number) => void
  addItem: (item: CartItem) => void
  removeItem: (id: string) => void
  updateQuantity: (id: string, quantity: number) => void
  /** Sunucunun bildirdiği güncel fiyatları sepete yazar (ödeme 409 dönünce). */
  updatePrices: (prices: Array<Pick<CartItem, 'id' | 'priceTRY' | 'priceUSD' | 'originalPriceTRY' | 'originalPriceUSD'>>) => void
  clearCart: () => void
  // Türetilmiş değerler
  getTotal: (locale: 'tr' | 'en') => number
  getCount: () => number
}

/** Adedi ürünün üst sınırına indirir (numaralı ürün tek adettir). */
const capped = ({ maxQuantity }: Pick<CartItem, 'maxQuantity'>, quantity: number) => ({
  quantity: Math.min(quantity, maxQuantity ?? Infinity),
  maxQuantity,
})

export const useCartStore = create<CartStore>()(
  persist(
    (set, get) => ({
      items: [],
      isDrawerOpen: false,
      openDrawer: () => set({ isDrawerOpen: true }),
      closeDrawer: () => set({ isDrawerOpen: false }),
      creditsToUse: 0,
      setCreditsToUse: (amount) => set({ creditsToUse: amount }),

      addItem: (item) => {
        countStep('sepet') // çerezsiz sayaç; tüm "sepete ekle" yolları buradan geçer
        set((state) => {
          const existing = state.items.find((i) => i.id === item.id)
          if (existing) {
            // Aynı ürün zaten sepette — adedi artır
            return {
              items: state.items.map((i) =>
                i.id === item.id ? { ...i, ...capped(item, i.quantity + item.quantity) } : i
              ),
            }
          }
          return { items: [...state.items, item] }
        })
      },

      removeItem: (id) =>
        set((state) => ({ items: state.items.filter((i) => i.id !== id) })),

      updateQuantity: (id, quantity) =>
        set((state) => ({
          items:
            quantity <= 0
              ? state.items.filter((i) => i.id !== id)
              : state.items.map((i) => (i.id === id ? { ...i, ...capped(i, quantity) } : i)),
        })),

      updatePrices: (prices) =>
        set((state) => ({
          items: state.items.map((i) => {
            const now = prices.find((p) => p.id === i.id)
            // İndirim bittiyse üstü çizili eski fiyat da silinmeli.
            return now ? { ...i, originalPriceTRY: undefined, originalPriceUSD: undefined, ...now } : i
          }),
        })),

      clearCart: () => set({ items: [], creditsToUse: 0 }),

      getTotal: (locale) => {
        return get().items.reduce((sum, item) => {
          const price = locale === 'tr' ? item.priceTRY : item.priceUSD
          return sum + price * item.quantity
        }, 0)
      },

      getCount: () => {
        return get().items.reduce((sum, item) => sum + item.quantity, 0)
      },
    }),
    {
      name: 'tab-cart-storage',
      partialize: (state) => ({
        items: state.items,
        creditsToUse: state.creditsToUse,
      }),
    }
  )
)