import { sanityClient } from '@/lib/sanity'

/**
 * Siparişler akıllı (ESP32) mı? — atölyenin "Yazılım" istasyonu yalnızca
 * akıllı siparişlerde vardır. Bir kalem akıllıysa sipariş akıllıdır.
 *  - Özel tasarım: design_data.iotEnabled (eski kayıtlarda yok → akıllı).
 *  - Hazır ürün: Sanity'deki "Akıllı cihaz (ESP32)" alanı (boşsa → akıllı).
 * Kalemlerin `custom_designs(design_data)` ve `sanity_product_id` alanları
 * seçilmiş olmalı; bilgi yoksa akıllı sayılır (eski davranış).
 */
export async function smartByOrder(orders: any[]): Promise<Map<string, boolean>> {
  const ids = new Set<string>()
  for (const o of orders) for (const i of o.order_items ?? []) if (!i.custom_designs && i.sanity_product_id) ids.add(i.sanity_product_id)

  const productSmart = new Map<string, boolean>()
  if (ids.size) {
    const rows = await sanityClient
      .fetch<Array<{ _id: string; smart: boolean | null }>>(`*[_type == "product" && _id in $ids]{ _id, smart }`, { ids: [...ids] })
      .catch(() => [])
    for (const r of rows ?? []) productSmart.set(r._id, r.smart !== false)
  }

  const out = new Map<string, boolean>()
  for (const o of orders) {
    const items: any[] = o.order_items ?? []
    if (!items.length) {
      out.set(o.id, true)
      continue
    }
    const smart = items.some((i) => {
      const d = i.custom_designs?.design_data
      if (d) return d.iotEnabled !== false
      if (i.sanity_product_id) return productSmart.get(i.sanity_product_id) ?? true
      return true
    })
    out.set(o.id, smart)
  }
  return out
}

/** Sipariş kalemleri için gereken seçim (Supabase select). */
export const SMART_ITEMS_SELECT = 'order_items ( sanity_product_id, custom_designs ( design_data ) )'
