/**
 * src/lib/checkout/pricing.ts
 *
 * Checkout'ta sepet kalemlerinin fiyatını SUNUCUDA, Sanity'den yeniden
 * hesaplar. Tarayıcıdan gelen `priceTRY` / `priceUSD` (ve custom
 * tasarımlarda parça fiyatları) HİÇ kullanılmaz — istek değiştirilip düşük
 * fiyatla ödeme başlatılmasın diye (bkz. CURRENT_STATUS.md, eski §3).
 *
 * Kurallar konfigüratör ve kartlarla AYNIDIR:
 *   - Hazır ürün: `getCartPricing()` (geçerli indirim varsa indirimli tutar).
 *   - Custom tasarım (`configurator.ts` → `getTotalPrice`):
 *       Σ(parça taban fiyatı + malzeme fiyat farkı)
 *       + sabit parçalar (stack/assembled: koleksiyonun; model: modelin)
 *       + Donanım Tahsisi taban ücreti
 *       + (IoT açıksa) IoT ücreti
 *     Ücretler koleksiyondan, drop'ta tanımlıysa drop'tan (aynı coalesce
 *     kuralı `getAllLampCollections` ile); boşsa DEFAULT_HARDWARE_FEES.
 *     Tasarımın parçaları istemcinin sepetinden DEĞİL, Supabase'deki
 *     `custom_designs.design_data`'dan okunur.
 *
 * Saf fiyat fonksiyonları (priceProduct / priceCustomDesign) ağdan
 * bağımsızdır ve test edilebilir; `resolveCheckoutLines` Sanity'den veri
 * çekip onları çağırır. SADECE sunucu tarafında import edin.
 */
import { sanityClient, getCartPricing, getLocalizedValue } from '@/lib/sanity'
import { MATERIALS_ALL_COND } from '@/lib/queries'
import type { CartItem } from '@/types'
import type { CustomDesignData } from '@/types/supabase'

export type Currency = 'TRY' | 'USD'
type Loc = Array<{ locale: string; value: string }> | null

/** configurator.ts → DEFAULT_HARDWARE_FEES ile AYNI tutulmalı. */
export const DEFAULT_HARDWARE_FEES = { baseTRY: 1600, baseUSD: 40, iotTRY: 1200, iotUSD: 30 }
/** configurator.ts → DEFAULT_BODY_LIMITS ile AYNI tutulmalı. */
const DEFAULT_BODY_LIMITS = { min: 0, max: 5 }

const toMinor = (amount: number | null | undefined) =>
  typeof amount === 'number' && Number.isFinite(amount) ? Math.round(amount * 100) : 0

// ── Veri tipleri (Sanity'den gelen ham şekil) ────────────────

export type PricingProduct = {
  _id: string
  active?: boolean | null
  status?: string | null
  registryNo?: string | null
  priceTRY?: number | null
  priceUSD?: number | null
  discountPriceTRY?: number | null
  discountPriceUSD?: number | null
  name?: Loc
}

export type PricingPart = {
  partId: string
  slotType?: string | null
  isFixed?: boolean | null
  hasModel?: boolean | null
  basePriceTRY?: number | null
  basePriceUSD?: number | null
  materials?: Array<{ materialId: string; priceModifierTRY?: number | null; priceModifierUSD?: number | null }> | null
}

export type PricingCollection = {
  key: string
  active?: boolean | null
  layoutMode?: string | null
  hardwareBaseFeeTRY?: number | null
  hardwareBaseFeeUSD?: number | null
  iotFeeTRY?: number | null
  iotFeeUSD?: number | null
  minBodyLayers?: number | null
  maxBodyLayers?: number | null
  parts: PricingPart[]
  models: Array<{ modelId: string; name?: Loc; parts: Array<PricingPart | null> | null }>
}

export type DesignRow = { id: string; collection_key: string; design_ref?: string | null; design_data: CustomDesignData }

type Fail = { ok: false; reason: string }

// ── Saf fiyat fonksiyonları ──────────────────────────────────

export function priceProduct(
  p: PricingProduct | undefined,
  currency: Currency,
  locale: 'tr' | 'en'
): { ok: true; unitMinor: number; name: string; registryNo: string } | Fail {
  if (!p) return { ok: false, reason: 'Sepetteki bir ürün artık sicilde bulunmuyor.' }
  const reg = p.registryNo ?? 'Ürün'
  if (p.active === false || p.status === 'decommissioned' || p.status === 'owned') {
    return { ok: false, reason: `${reg} artık tahsis edilemiyor.` }
  }
  if (typeof p.priceTRY !== 'number' || typeof p.priceUSD !== 'number') {
    return { ok: false, reason: `${reg} için tanımlı bir tahsis bedeli yok.` }
  }
  const pricing = getCartPricing({
    priceTRY: p.priceTRY,
    priceUSD: p.priceUSD,
    discountPriceTRY: p.discountPriceTRY ?? undefined,
    discountPriceUSD: p.discountPriceUSD ?? undefined,
  })
  const unitMinor = toMinor(currency === 'TRY' ? pricing.priceTRY : pricing.priceUSD)
  if (unitMinor <= 0) return { ok: false, reason: `${reg} için tanımlı bir tahsis bedeli yok.` }
  return {
    ok: true,
    unitMinor,
    name: getLocalizedValue(p.name, locale, reg) ?? reg,
    registryNo: p.registryNo ?? '',
  }
}

function partMinor(part: PricingPart, currency: Currency, materialId?: string): number | null {
  let sum = toMinor(currency === 'TRY' ? part.basePriceTRY : part.basePriceUSD)
  if (materialId === undefined) return sum // sabit parça: malzeme seçimi yok
  const m = (part.materials ?? []).find((x) => x.materialId === materialId)
  if (!m) return null
  sum += toMinor(currency === 'TRY' ? m.priceModifierTRY : m.priceModifierUSD)
  return sum
}

function resolveBodyLimits(min?: number | null, max?: number | null) {
  const valid = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0
  const lo = valid(min) ? Math.floor(min) : DEFAULT_BODY_LIMITS.min
  const hi = valid(max) ? Math.floor(max) : DEFAULT_BODY_LIMITS.max
  return { min: lo, max: Math.max(lo, hi) }
}

const INVALID_DESIGN = 'Sepetteki özel tasarım güncel parça sicili ile eşleşmiyor. Tasarımı yeniden oluşturun.'

/**
 * Bir custom tasarımın birim fiyatı (kuruş/cent). Tasarım koleksiyonun güncel
 * parça/malzeme listesiyle eşleşmezse reddedilir (silinmiş parça, başka
 * koleksiyonun parçası, eksik zorunlu slot…).
 */
export function priceCustomDesign(
  design: CustomDesignData,
  col: PricingCollection | null | undefined,
  currency: Currency,
  locale: 'tr' | 'en'
): { ok: true; unitMinor: number; name: string } | Fail {
  if (!col) return { ok: false, reason: 'Özel tasarımın koleksiyonu sicilde bulunamadı.' }
  if (col.active === false) return { ok: false, reason: 'Bu koleksiyon artık satışa açık değil.' }
  const parts = Array.isArray(design?.parts) ? design.parts : []
  let total = 0
  let name = locale === 'tr' ? 'Özel Tasarım' : 'Custom Design'

  if (col.layoutMode === 'model') {
    // configurator.ts → normalizeModels: dosyası olmayan parçalar ve parçasız modeller düşer.
    const models = col.models
      .map((m) => ({ ...m, parts: (m.parts ?? []).filter((p): p is PricingPart => !!p?.partId && !!p.hasModel) }))
      .filter((m) => m.parts.length > 0)
    const wanted = parts.map((p) => p.partId).sort().join('|')
    const model = models.find(
      (m) => m.parts.filter((p) => !p.isFixed).map((p) => p.partId).sort().join('|') === wanted
    )
    if (!model || parts.length === 0) return { ok: false, reason: INVALID_DESIGN }
    for (const dp of parts) {
      const part = model.parts.find((p) => p.partId === dp.partId && !p.isFixed)!
      const minor = partMinor(part, currency, dp.materialId)
      if (minor === null) return { ok: false, reason: INVALID_DESIGN }
      total += minor
    }
    for (const fixed of model.parts.filter((p) => p.isFixed)) total += partMinor(fixed, currency) ?? 0
    name = getLocalizedValue(model.name, locale, name) ?? name
  } else {
    const selectable = col.parts.filter((p) => !p.isFixed)
    const counts = { base: 0, body: 0, head: 0 } as Record<string, number>
    for (const dp of parts) {
      const part = selectable.find((p) => p.partId === dp.partId && p.slotType === dp.slotType)
      if (!part || !(dp.slotType in counts)) return { ok: false, reason: INVALID_DESIGN }
      const minor = partMinor(part, currency, dp.materialId)
      if (minor === null) return { ok: false, reason: INVALID_DESIGN }
      counts[dp.slotType]++
      total += minor
    }
    // configurator.ts → isComplete / hasSlot: koleksiyonda seçilebilir taban/başlık varsa zorunlu, en fazla 1.
    const limits = resolveBodyLimits(col.minBodyLayers, col.maxBodyLayers)
    for (const slot of ['base', 'head'] as const) {
      const has = selectable.some((p) => p.slotType === slot)
      if (counts[slot] > 1 || (has && counts[slot] !== 1)) return { ok: false, reason: INVALID_DESIGN }
    }
    if (counts.body < limits.min || counts.body > limits.max) return { ok: false, reason: INVALID_DESIGN }
    for (const fixed of col.parts.filter((p) => p.isFixed)) total += partMinor(fixed, currency) ?? 0
  }

  const fee = (v: number | null | undefined, d: number) => (typeof v === 'number' ? v : d)
  const D = DEFAULT_HARDWARE_FEES
  total += toMinor(currency === 'TRY' ? fee(col.hardwareBaseFeeTRY, D.baseTRY) : fee(col.hardwareBaseFeeUSD, D.baseUSD))
  // Eski kayıtlarda iotEnabled yok → akıllı sayılır (atölye de öyle kabul ediyor).
  if (design.iotEnabled !== false) {
    total += toMinor(currency === 'TRY' ? fee(col.iotFeeTRY, D.iotTRY) : fee(col.iotFeeUSD, D.iotUSD))
  }
  if (total <= 0) return { ok: false, reason: INVALID_DESIGN }
  return { ok: true, unitMinor: total, name }
}

// ── Sanity'den veri çekme ────────────────────────────────────

const PRICE_PART = `
  "partId": partId.current,
  slotType,
  isFixed,
  "hasModel": defined(modelFile.asset),
  basePriceTRY,
  basePriceUSD,
  "materials": select(
    ${MATERIALS_ALL_COND} => *[_type == "material" && !(_id in coalesce(^.excludedMaterials[]._ref, []))]{ "materialId": materialId.current, priceModifierTRY, priceModifierUSD },
    materials[]->{ "materialId": materialId.current, priceModifierTRY, priceModifierUSD }
  )
`

const feeField = (f: string) =>
  `"${f}": coalesce(*[_type == "drop" && collection._ref == ^._id && defined(${f})] | order(sortOrder desc)[0].${f}, ${f})`

async function fetchCollection(key: string): Promise<PricingCollection | null> {
  const opts = { cache: 'no-store' as const }
  const [col, parts, models] = await Promise.all([
    sanityClient.fetch<Omit<PricingCollection, 'parts' | 'models' | 'key'> | null>(
      `*[_type == "collection" && key.current == $key][0]{
        active, layoutMode, minBodyLayers, maxBodyLayers,
        ${feeField('hardwareBaseFeeTRY')}, ${feeField('hardwareBaseFeeUSD')},
        ${feeField('iotFeeTRY')}, ${feeField('iotFeeUSD')}
      }`,
      { key },
      opts
    ),
    sanityClient.fetch<PricingPart[]>(
      `*[_type == "lampPart" && $key in collections[]->key.current]{${PRICE_PART}}`,
      { key },
      opts
    ),
    sanityClient.fetch<PricingCollection['models']>(
      `*[_type == "lampModel" && active != false && collection->key.current == $key] | order(sortOrder asc){
        "modelId": key.current, "name": name[]{ locale, value }, "parts": parts[]->{${PRICE_PART}}
      }`,
      { key },
      opts
    ),
  ])
  if (!col) return null
  return { ...col, key, parts: parts ?? [], models: models ?? [] }
}

export type CheckoutLine = {
  type: 'product' | 'custom'
  sanityProductId?: string
  customDesignId?: string
  collectionKey?: string
  registryNo: string
  name: string
  unitMinor: number
  quantity: number
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * Sepet kalemlerini sunucu fiyatıyla satırlara çevirir. İstemciden yalnızca
 * kimlik (id/type) ve adet alınır. `loadDesigns`, custom tasarım satırlarını
 * Supabase'den okur (route admin istemcisiyle verir; test edilebilsin diye
 * dışarıdan geçirilir).
 */
export async function resolveCheckoutLines(
  items: Array<Pick<CartItem, 'id' | 'type' | 'quantity'>>,
  currency: Currency,
  locale: 'tr' | 'en',
  loadDesigns: (ids: string[]) => Promise<DesignRow[]>
): Promise<{ ok: true; lines: CheckoutLine[] } | Fail> {
  for (const item of items) {
    if (
      !item ||
      typeof item.id !== 'string' ||
      (item.type !== 'product' && item.type !== 'custom') ||
      !Number.isInteger(item.quantity) ||
      item.quantity < 1 ||
      item.quantity > 99
    ) {
      return { ok: false, reason: 'Sepet kalemleri geçersiz.' }
    }
    if (item.type === 'custom' && !UUID.test(item.id.replace(/^custom-/, ''))) {
      return { ok: false, reason: 'Sepet kalemleri geçersiz.' }
    }
  }

  const productIds = [...new Set(items.filter((i) => i.type === 'product').map((i) => i.id))]
  const designIds = [...new Set(items.filter((i) => i.type === 'custom').map((i) => i.id.replace(/^custom-/, '')))]

  const [products, designs] = await Promise.all([
    productIds.length
      ? sanityClient.fetch<PricingProduct[]>(
          `*[_type == "product" && _id in $ids]{
            _id, active, status, registryNo, priceTRY, priceUSD, discountPriceTRY, discountPriceUSD,
            "name": name[]{ locale, value }
          }`,
          { ids: productIds },
          { cache: 'no-store' }
        )
      : Promise.resolve([] as PricingProduct[]),
    designIds.length ? loadDesigns(designIds) : Promise.resolve([] as DesignRow[]),
  ])

  const collectionKeys = [...new Set(designs.map((d) => d.collection_key))]
  const collections = new Map(
    await Promise.all(collectionKeys.map(async (k) => [k, await fetchCollection(k)] as const))
  )

  const lines: CheckoutLine[] = []
  for (const item of items) {
    if (item.type === 'product') {
      const r = priceProduct(products.find((p) => p._id === item.id), currency, locale)
      if (!r.ok) return r
      lines.push({
        type: 'product',
        sanityProductId: item.id,
        registryNo: r.registryNo,
        name: r.name,
        unitMinor: r.unitMinor,
        quantity: item.quantity,
      })
    } else {
      const id = item.id.replace(/^custom-/, '')
      const row = designs.find((d) => d.id === id)
      if (!row) return { ok: false, reason: 'Sepetteki özel tasarım kaydı bulunamadı.' }
      const r = priceCustomDesign(row.design_data, collections.get(row.collection_key), currency, locale)
      if (!r.ok) return r
      lines.push({
        type: 'custom',
        customDesignId: id,
        collectionKey: row.collection_key,
        registryNo: row.design_ref ?? '',
        name: r.name,
        unitMinor: r.unitMinor,
        quantity: item.quantity,
      })
    }
  }
  return { ok: true, lines }
}
