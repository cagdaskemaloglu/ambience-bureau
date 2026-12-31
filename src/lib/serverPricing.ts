/**
 * src/lib/serverPricing.ts
 *
 * Sepet kalemlerinin birim fiyatını, adını ve sicil numarasını SUNUCUDA
 * yeniden kurar. İstekten yalnızca id / type / quantity alınır; gelen
 * priceTRY/priceUSD "müşterinin ekranda gördüğü fiyat"tır: güncel fiyatla
 * karşılaştırılır, tahsilatta ASLA kullanılmaz. Ad ve sicil no da istekten
 * alınmaz: yoksa ucuz ürünün parasıyla siparişe pahalı ürünün adı yazılabilir.
 *
 *  - type 'product': Sanity'deki fiyat + geçerli indirim (getCartPricing).
 *  - type 'custom' : Supabase'deki kayıtlı tasarımın parçaları, Sanity'deki
 *    güncel parça/malzeme/donanım fiyatlarıyla. Konfigüratördeki
 *    getTotalPrice (lib/store/configurator.ts) ile AYNI sonucu vermeli;
 *    oradaki fiyat kuralı değişirse priceDesign da değişmeli. Montajlı model
 *    kartlarının "Nesne Talep Et" düğmesi de (ModelRequestMini) bu türdendir.
 *
 * SADECE sunucuda (API route) import edilmeli.
 */
import { composePresets, normalizeModules } from '@/lib/modular'
import { getAllCollections, getConfiguratorData } from '@/lib/queries'
import { getCartPricing, getLocalizedValue, sanityClient } from '@/lib/sanity'
import { DEFAULT_HARDWARE_FEES, resolveBodyLimits } from '@/lib/store/configurator'
import { createSupabaseAdminClient } from '@/lib/supabase/server'
import type { CartItem, Collection, LampPart, LocalizedString } from '@/types'

type Currency = 'TRY' | 'USD'
type Money = { priceTRY: number; priceUSD: number }

export type PricedPart = Pick<LampPart, 'partId' | 'isFixed' | 'modelUrl'> & {
  slotType?: string | null
  basePriceTRY?: number | null
  basePriceUSD?: number | null
  materials?: Array<{ materialId: string; priceModifierTRY?: number | null; priceModifierUSD?: number | null }> | null
}

/** 'modular' yerleşimin bir modülü (Sanity lampModule): taban, boru, rakor ya da başlık. */
export type PricedModule = {
  moduleId: string
  kind: string
  lengthMm?: number | null
  fittings?: string[] | null
  parts?: Array<PricedPart | null> | null
}

/** Bir koleksiyonun fiyat hesabı için gereken her şey. */
export type PriceBook = {
  layoutMode?: string | null
  fees: { baseTRY?: number | null; baseUSD?: number | null; iotTRY?: number | null; iotUSD?: number | null }
  /** stack / assembled: koleksiyonun tüm parçaları. */
  parts?: PricedPart[]
  /** model: her modelin parça listesi. */
  models?: Array<{ name?: LocalizedString[] | null; parts?: Array<PricedPart | null> | null }>
  /** modular: koleksiyonun modülleri ve hazır birleşimleri (yalnızca ad için). */
  modules?: PricedModule[]
  presets?: Array<{ name?: LocalizedString[] | null; parts: PricedPart[] }>
  /** stack / assembled: gövde katmanı sınırları (boş → konfigüratörün varsayılanı). */
  bodyLimits?: { min?: number | null; max?: number | null }
}

export type DesignInput = {
  parts?: Array<{ slotType?: unknown; partId?: unknown; materialId?: unknown }> | null
  iotEnabled?: boolean
}

export type DesignPrice = Money & {
  /** Tasarımın satırlarıyla aynı sırada, satır başına parça + malzeme fiyatı. */
  parts: Money[]
  /** Tasarım hazır bir modelle aynıysa onun adı. */
  modelName?: LocalizedString[] | null
}

/** Bir araya gelebilen parçalar. `mustList`: tasarımda satırı olması ZORUNLU sabit parçalar. */
type Assembly = { parts: PricedPart[]; mustList: string[]; name?: LocalizedString[] | null }

const add = (a: Money, b: Money): Money => ({ priceTRY: a.priceTRY + b.priceTRY, priceUSD: a.priceUSD + b.priceUSD })
const basePrice = (p: PricedPart): Money => ({ priceTRY: p.basePriceTRY ?? 0, priceUSD: p.basePriceUSD ?? 0 })
const toMinor = (amount: number) => Math.round(amount * 100)
const amountIn = (m: Money, currency: Currency) => (currency === 'TRY' ? m.priceTRY : m.priceUSD)

// Store'daki normalizeModels ile aynı eleme: dosyası olmayan parça tasarıma girmez.
const usable = (parts: Array<PricedPart | null> | null | undefined) =>
  (parts ?? []).filter((p): p is PricedPart => !!p?.partId && !!p.modelUrl)

/** Modüllerin geçerli tüm birleşimleri (başlık yalnızca kendi rakorlarıyla). */
function modularAssemblies(modules: PricedModule[], presets: NonNullable<PriceBook['presets']>): Assembly[] {
  const all = modules
    .map((m) => ({ ...m, parts: usable(m.parts) }))
    .filter((m) => m.parts.length > 0 && (m.kind !== 'pipe' || (m.lengthMm ?? 0) > 0))
  const of = (kind: string) => all.filter((m) => m.kind === kind)
  const orNone = <T,>(list: T[]): Array<T | null> => (list.length > 0 ? list : [null])

  const out: Assembly[] = []
  for (const head of orNone(of('head'))) {
    const fits = of('fitting').filter((f) => head?.fittings?.includes(f.moduleId))
    for (const fitting of orNone(fits)) {
      for (const pipe of orNone(of('pipe'))) {
        for (const base of orNone(of('base'))) {
          // Aynı parça iki modülde geçiyorsa bir kez sayılır.
          const parts = new Map<string, PricedPart>()
          for (const m of [base, pipe, fitting, head]) {
            for (const p of m?.parts ?? []) if (!parts.has(p.partId)) parts.set(p.partId, p)
          }
          const ids = [...parts.keys()]
          out.push({
            parts: [...parts.values()],
            name: presets.find((m) => sameIds(m.parts.map((p) => p.partId), ids))?.name,
            // Boru boyu müşterinin seçimidir: rengi sabit olsa da tasarımda yazmalı.
            mustList: (pipe?.parts ?? []).filter((p) => p.isFixed).map((p) => p.partId),
          })
        }
      }
    }
  }
  return out
}

/** Aynı parça kodları, aynı adetlerle mi? */
function sameIds(a: string[], b: string[]) {
  return a.length === b.length && [...a].sort().join('\n') === [...b].sort().join('\n')
}

/** Üst üste dizilen tasarım tamam mı? (konfigüratördeki isComplete ile aynı kural) */
function validSlots(book: PriceBook, rows: NonNullable<DesignInput['parts']>): boolean {
  const selectable = (book.parts ?? []).filter((p) => !p.isFixed)
  const slotOf = (x: { slotType?: unknown } | null) => String(x?.slotType ?? '').toLowerCase()
  if (!rows.every((r) => selectable.some((p) => p.partId === r?.partId && slotOf(p) === slotOf(r)))) return false
  const count = (slot: string) => rows.filter((r) => slotOf(r) === slot).length
  for (const slot of ['base', 'head']) {
    if (count(slot) !== (selectable.some((p) => slotOf(p) === slot) ? 1 : 0)) return false
  }
  const { min, max } = resolveBodyLimits(book.bodyLimits)
  return count('body') >= min && count('body') <= max
}

/**
 * Tasarımın fiyatı. Tasarım koleksiyonda artık kurulamıyorsa (parça, renk ya
 * da model kaldırılmış / uydurulmuş) null.
 *
 * Sabit parçalar (kablo, boru…) her zaman BİRLEŞİMDEN toplanır; tasarımda
 * kendi satırı olan sabit parça (seçilen boru boyu, malzeme 'sabit') bu yüzden
 * ikinci kez eklenmez.
 *
 * Kayıt model kimliğini taşımaz. Aynı renkli parçalara sahip iki model yalnızca
 * sabit parçalarıyla ayrışıyorsa birden çok geçerli fiyat çıkar; o durumda
 * `quoted` ile eşleşen seçilir.
 */
export function priceDesign(
  book: PriceBook,
  design: DesignInput,
  quoted?: { currency: Currency; amount: number }
): DesignPrice | null {
  const rows = Array.isArray(design.parts) ? design.parts : []
  if (rows.length === 0) return null

  const slots = book.layoutMode !== 'model' && book.layoutMode !== 'modular'
  if (slots && !validSlots(book, rows)) return null
  const assemblies: Assembly[] = slots
    ? [{ parts: book.parts ?? [], mustList: [] }]
    : book.layoutMode === 'model'
      ? (book.models ?? []).map((m) => ({ parts: usable(m.parts), mustList: [], name: m.name }))
      : modularAssemblies(book.modules ?? [], book.presets ?? [])

  // Boş ücret alanı → konfigüratörün varsayılanı. IoT bilgisi olmayan eski
  // kayıtlar atölyede akıllı sayılır (lib/orders/smart.ts), ücreti de öyle.
  const fee = (k: keyof typeof DEFAULT_HARDWARE_FEES) => {
    const v = book.fees[k]
    return typeof v === 'number' ? v : DEFAULT_HARDWARE_FEES[k]
  }
  let hardware: Money = { priceTRY: fee('baseTRY'), priceUSD: fee('baseUSD') }
  if (design.iotEnabled !== false) hardware = add(hardware, { priceTRY: fee('iotTRY'), priceUSD: fee('iotUSD') })

  const options: DesignPrice[] = []
  for (const { parts, mustList, name } of assemblies) {
    const priced = rows.map((row) => {
      const part = parts.find((p) => p.partId === row?.partId)
      if (!part) return null
      if (part.isFixed) return { part, price: basePrice(part) }
      const material = part.materials?.find((m) => m.materialId === row.materialId)
      if (!material) return null
      return {
        part,
        price: add(basePrice(part), {
          priceTRY: material.priceModifierTRY ?? 0,
          priceUSD: material.priceModifierUSD ?? 0,
        }),
      }
    })
    if (!priced.every((r) => r !== null)) continue

    const chosen = priced.filter((r) => !r.part.isFixed)
    const listedFixed = priced.filter((r) => r.part.isFixed).map((r) => r.part.partId)
    if (chosen.length === 0 || !mustList.every((id) => listedFixed.includes(id))) continue
    // Montajlı/modüler tasarım, modelin renkli parçalarının TAMAMINI içerir.
    const selectable = parts.filter((p) => !p.isFixed).map((p) => p.partId)
    if (!slots && !sameIds(selectable, chosen.map((r) => r.part.partId))) continue

    const total = [...chosen.map((r) => r.price), ...parts.filter((p) => p.isFixed).map(basePrice)].reduce(add, hardware)
    options.push({ ...total, parts: priced.map((r) => r.price), modelName: name })
  }

  const match = quoted && options.find((o) => toMinor(amountIn(o, quoted.currency)) === toMinor(quoted.amount))
  return match ?? options[0] ?? null
}

/** Koleksiyonun güncel fiyatları — konfigüratörün okuduğu sorguların aynısı. */
export async function loadPriceBook(collectionKey: string): Promise<PriceBook | null> {
  const collections: Collection[] = await getAllCollections()
  const collection = collections.find((c) => c.key?.current === collectionKey)
  if (!collection) return null

  const layoutMode = collection.layoutMode ?? null
  const { parts, models, modules } = await getConfiguratorData(collectionKey, layoutMode)
  return {
    layoutMode,
    fees: {
      baseTRY: collection.hardwareBaseFeeTRY,
      baseUSD: collection.hardwareBaseFeeUSD,
      iotTRY: collection.iotFeeTRY,
      iotUSD: collection.iotFeeUSD,
    },
    bodyLimits: { min: collection.minBodyLayers, max: collection.maxBodyLayers },
    parts,
    models: models ?? [],
    modules: modules ?? [],
    presets: modules ? composePresets(models, normalizeModules(modules)) : [],
  }
}

// ── Sepet ────────────────────────────────────────────────

/** Kalemin güncel fiyatı; sepetteki satırın üzerine aynen yazılabilir. */
export type CurrentPrice = Pick<CartItem, 'id' | 'priceTRY' | 'priceUSD' | 'originalPriceTRY' | 'originalPriceUSD'>

/** Siparişe yazılacak satır: tamamı sunucudaki kayıtlardan. */
export type CartLine = {
  type: CartItem['type']
  /** Ürünün Sanity kimliği ya da tasarımın Supabase kimliği. */
  refId: string
  /** Yalnızca özel tasarımda: kaydın koleksiyonu. */
  collectionKey?: string
  registryNo: string
  name: { tr: string; en: string }
  priceTRY: number
  priceUSD: number
  quantity: number
}

export type CartPricingResult =
  /** İstekteki kalemlerle aynı sırada, sunucunun kurduğu satırlar. */
  | { status: 'ok'; lines: CartLine[] }
  /** Müşterinin gördüğü fiyat eski (ya da değiştirilmiş). */
  | { status: 'changed'; prices: CurrentPrice[] }
  /** Kalem artık bu haliyle satılmıyor. */
  | { status: 'unavailable'; item: CartItem }

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i

/** Kalemlerin biçimi: tanınan tür, tekrarsız metin kimlik, 1–99 tam sayı adet, en çok 50 kalem. */
export function isValidCart(items: unknown): items is CartItem[] {
  return (
    Array.isArray(items) &&
    items.length <= 50 &&
    // Aynı ürün iki satıra bölünürse stok sınırı satır satır aşılabilir.
    new Set(items.map((i) => String(i?.id).toLowerCase())).size === items.length &&
    items.every(
      (i) =>
        (i?.type === 'product' || i?.type === 'custom') &&
        typeof i.id === 'string' &&
        Number.isSafeInteger(i.quantity) &&
        i.quantity > 0 &&
        i.quantity <= 99
    )
  )
}

export async function priceCart(items: CartItem[], currency: Currency): Promise<CartPricingResult> {
  const products = await loadProducts(items.filter((i) => i.type === 'product').map((i) => i.id))
  const designs = await loadDesigns(items.filter((i) => i.type === 'custom').map(designIdOf))
  const books = new Map<string, PriceBook | null>()
  for (const { collection_key: key } of designs) {
    if (!books.has(key)) books.set(key, await loadPriceBook(key))
  }

  const prices: CurrentPrice[] = []
  const lines: CartLine[] = []
  for (const item of items) {
    let price: Omit<CurrentPrice, 'id'> | null = null
    let known: Pick<CartLine, 'refId' | 'collectionKey' | 'registryNo' | 'name'> | null = null
    if (item.type === 'product') {
      const product = products.find((p) => p._id === item.id)
      if (product) {
        price = getCartPricing(product)
        const registryNo = product.registryNo ?? ''
        known = { refId: product._id, registryNo, name: bothNames(product.name, registryNo || '—', registryNo || '—') }
      }
    } else {
      const design = designs.find((d) => d.id === designIdOf(item))
      const book = design && books.get(design.collection_key)
      const priced = book && priceDesign(book, design.design_data ?? {}, { currency, amount: amountIn(item, currency) })
      if (priced) {
        price = { priceTRY: priced.priceTRY, priceUSD: priced.priceUSD }
        known = {
          refId: design.id,
          collectionKey: design.collection_key,
          registryNo: design.design_ref ?? '',
          name: bothNames(priced.modelName, 'Özel Tasarım', 'Custom Design'),
        }
      }
    }
    // Fiyatı girilmemiş (boş) ürün 0'a satılmasın.
    if (!price || !known || !(amountIn(price, currency) > 0)) return { status: 'unavailable', item }
    prices.push({ id: item.id, ...price })
    lines.push({ ...known, type: item.type, priceTRY: price.priceTRY, priceUSD: price.priceUSD, quantity: item.quantity })
  }

  const same = items.every((item, i) => toMinor(amountIn(item, currency)) === toMinor(amountIn(prices[i], currency)))
  return same ? { status: 'ok', lines } : { status: 'changed', prices }
}

const bothNames = (name: LocalizedString[] | null | undefined, tr: string, en: string) => ({
  tr: getLocalizedValue(name ?? undefined, 'tr', tr) ?? tr,
  en: getLocalizedValue(name ?? undefined, 'en', en) ?? en,
})

const designIdOf = (item: CartItem) => item.id.replace('custom-', '').toLowerCase()

type ProductPriceRow = { _id: string; registryNo?: string | null; name?: LocalizedString[] | null } & Parameters<
  typeof getCartPricing
>[0]

async function loadProducts(ids: string[]): Promise<ProductPriceRow[]> {
  if (ids.length === 0) return []
  return sanityClient.fetch(
    `*[_type == "product" && active != false && _id in $ids]{
      _id, registryNo, priceTRY, priceUSD, discountPriceTRY, discountPriceUSD, "name": name[]{ locale, value }
    }`,
    { ids },
    { cache: 'no-store' }
  )
}

type DesignRow = { id: string; collection_key: string; design_ref: string | null; design_data: DesignInput | null }

async function loadDesigns(ids: string[]): Promise<DesignRow[]> {
  // Biçimsiz kimlik Postgres'te hata verir; bulunamamış sayılır.
  const valid = ids.filter((id) => UUID.test(id))
  if (valid.length === 0) return []
  const { data, error } = await (createSupabaseAdminClient() as any)
    .from('custom_designs')
    .select('id, collection_key, design_ref, design_data')
    .in('id', valid)
  if (error) throw new Error(`Tasarımlar okunamadı: ${error.message}`)
  return data ?? []
}
