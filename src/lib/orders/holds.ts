/**
 * src/lib/orders/holds.ts
 *
 * Ödeme adımında bekleyen siparişlerin tuttuğu adetler. Numaralı ürün
 * (001/010) tek adettir: biri ödeme ekranındayken ikinci kişinin de ödemeye
 * geçmesi aynı numaranın iki kez satılması demektir.
 *
 * Ayrı bir rezervasyon tablosu YOK: son HOLD_MINUTES dakikada açılmış
 * siparişler rezervasyon sayılır. Süre PayTR'nin ödeme süresinden
 * (paytr/client.ts → timeout_limit, 30 dk) uzun olmalı.
 */
export const HOLD_MINUTES = 35

export type HeldLine = {
  id: string
  createdAt: string
  orderId: string
  status: string
  userId: string | null
  guestEmail: string | null
  productId: string | null
  collectionKey: string | null
  quantity: number
}

/** `admin`: service role istemcisi. */
export async function fetchHeldLines(admin: any, now = Date.now()): Promise<HeldLine[]> {
  const { data, error } = await admin
    .from('orders')
    .select(
      'id, status, user_id, guest_email, order_items(id, created_at, quantity, sanity_product_id, custom_designs(collection_key))'
    )
    .in('status', ['pending', 'received', 'processing'])
    .gte('created_at', new Date(now - HOLD_MINUTES * 60_000).toISOString())
  if (error) throw new Error(`Bekleyen siparişler okunamadı: ${error.message}`)

  return (data ?? []).flatMap((o: any) =>
    (o.order_items ?? []).map((i: any) => ({
      id: i.id,
      createdAt: i.created_at,
      orderId: o.id,
      status: o.status,
      userId: o.user_id,
      guestEmail: o.guest_email,
      productId: i.sanity_product_id,
      collectionKey: i.custom_designs?.collection_key ?? null,
      quantity: Number(i.quantity ?? 1),
    }))
  )
}

const sameMail = (a?: string | null, b?: string | null) => !!a && !!b && a.trim().toLowerCase() === b.trim().toLowerCase()

/**
 * Sipariş açılmadan ÖNCE: başkalarının tuttuğu satırlar. Müşterinin kendi
 * yarım kalan denemesi sayılmaz; yoksa geri dönüp yeniden deneyemezdi.
 */
export function heldByOthers(lines: HeldLine[], who: { userId: string | null; guestEmail?: string | null }): HeldLine[] {
  return lines.filter(
    (l) => !(l.status === 'pending' && ((who.userId && l.userId === who.userId) || sameMail(l.guestEmail, who.guestEmail)))
  )
}

/**
 * Sipariş açıldıktan SONRA: bizden önce yazılmış satırlar. İki kişi aynı anda
 * ödemeye geçerse satırı önce yazılan kazanır, diğeri iptal edilir.
 */
export function heldBefore(lines: HeldLine[], orderId: string): HeldLine[] {
  const mine = lines.filter((l) => l.orderId === orderId)
  if (mine.length === 0) return []
  // Postgres zamanları aynı biçimde (UTC) gelir; metin sırası = zaman sırası.
  const key = (l: HeldLine) => `${l.createdAt}|${l.id}`
  const first = mine.map(key).sort()[0]
  return lines.filter((l) => l.orderId !== orderId && key(l) < first)
}

/**
 * Ürün başına tutulan adet. Numaralı üründe yeni ödenmişler de sayılır ("satıldı"
 * yazılana kadarki aralık); stoklu üründe sayılmaz, stok zaten düşmüştür.
 */
export const heldProductCount = (lines: HeldLine[], productId: string, pendingOnly: boolean) =>
  lines
    .filter((l) => l.productId === productId && (!pendingOnly || l.status === 'pending'))
    .reduce((n, l) => n + l.quantity, 0)

/** Koleksiyon başına ödeme bekleyen özel tasarım. Ödenmişler zaten Drop'taki ürün sayısında. */
export const heldDesignCount = (lines: HeldLine[], collectionKey: string) =>
  lines.filter((l) => l.status === 'pending' && l.collectionKey === collectionKey).reduce((n, l) => n + l.quantity, 0)
