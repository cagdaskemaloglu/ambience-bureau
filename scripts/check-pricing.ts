/**
 * scripts/check-pricing.ts — `npm run check:pricing`
 *
 * Sunucunun ödeme fiyatı (lib/serverPricing.ts) ile müşterinin gördüğü fiyat
 * (konfigüratör, kartlar, ürünler) canlı katalogda aynı mı? Ayrıca kurcalanmış
 * sepetlerin yakalandığını dener. YALNIZCA OKUR; hiçbir yere yazmaz.
 */
import { FIXED_MATERIAL_ID, modulesOf } from '../src/lib/modular'
import { getAllCollections, getConfiguratorData, getModelStandingCards } from '../src/lib/queries'
import { getCartPricing, sanityClient } from '../src/lib/sanity'
import { isValidCart, loadPriceBook, priceCart, priceDesign } from '../src/lib/serverPricing'
import { useConfiguratorStore } from '../src/lib/store/configurator'
import type { CartItem, Collection } from '../src/types'

let ok = 0
const bad: string[] = []
const check = (what: string, pass: boolean) => (pass ? ok++ : bad.push(what))
const store = useConfiguratorStore.getState
const pick = <T,>(list: T[], i: number) => list[i % list.length]

/** Store'daki tasarımın kayda giden satırları (CustomRegistryClient ile aynı kural). */
function rowsFromStore() {
  const s = store()
  const rows = [
    { slotType: 'base', ...s.base },
    ...s.body.map((b) => ({ slotType: 'body', ...b })),
    { slotType: 'head', ...s.head },
  ].filter((r) => r.partId)
  const pipe = s.modular?.modules.find((m) => m.kind === 'pipe' && m.moduleId === s.modular?.sel.pipe)
  for (const p of s.fixedParts.filter((f) => pipe?.parts.some((x) => x.partId === f.partId))) {
    rows.push({ slotType: 'body', partId: p.partId, materialId: FIXED_MATERIAL_ID })
  }
  return rows
}

async function main() {
  // Ağ istekleri baştan ve birlikte; fiyat karşılaştırması bellekte.
  const collections: Collection[] = (await getAllCollections()).filter((c: Collection) => c.key?.current)
  const [loaded, cards] = await Promise.all([
    Promise.all(collections.map((c) => Promise.all([getConfiguratorData(c.key.current, c.layoutMode), loadPriceBook(c.key.current)]))),
    getModelStandingCards(),
  ])
  const books = new Map(collections.map((c, i) => [c.key.current, loaded[i][1]]))
  for (const [i, col] of collections.entries()) {
    const key = col.key.current
    const [data, book] = loaded[i]
    if (!book || (!data.parts.length && !data.models?.length)) continue
    const before = ok + bad.length

    const compare = (label: string) => {
      for (const iotEnabled of [true, false]) {
        useConfiguratorStore.setState({ iotEnabled })
        const price = priceDesign(book, { parts: rowsFromStore(), iotEnabled })
        const [tr, en] = [store().getTotalPrice('tr'), store().getTotalPrice('en')]
        check(`${key} ${label} iot=${iotEnabled}: ekran ${tr}/${en}, sunucu ${price?.priceTRY}/${price?.priceUSD}`, price?.priceTRY === tr && price?.priceUSD === en)
      }
    }
    const recolor = (n: number) =>
      useConfiguratorStore.setState((s) => ({
        body: s.body.map((b, i) => {
          const mats = s.availableParts.find((p) => p.partId === b.partId)?.materials ?? []
          return mats.length ? { ...b, materialId: pick(mats, n + i).materialId } : b
        }),
      }))

    const fees = {
      baseTRY: col.hardwareBaseFeeTRY, baseUSD: col.hardwareBaseFeeUSD, iotTRY: col.iotFeeTRY, iotUSD: col.iotFeeUSD,
    } as Parameters<ReturnType<typeof store>['setCollection']>[2]
    const limits = { min: col.minBodyLayers, max: col.maxBodyLayers }
    store().setCollection(key, data.parts, fees, limits, { mode: col.layoutMode, models: data.models, modules: data.modules })

    if (store().modular) {
      const mods = store().modular!.modules
      for (const kind of ['base', 'pipe', 'head'] as const) {
        for (const m of modulesOf(mods, kind)) for (const other of modulesOf(mods, 'head')) {
          store().selectModule('head', other.moduleId)
          store().selectModule(kind, m.moduleId)
          recolor(ok)
          compare(`${kind}=${m.moduleId} head=${other.moduleId}`)
        }
      }
    } else if (store().layoutMode === 'model') {
      for (const m of store().models) for (const n of [0, 3]) {
        store().selectModel(m.modelId)
        recolor(n)
        compare(m.modelId)
      }
    } else {
      const of = (slot: string) => store().availableParts.filter((p) => p.slotType === slot)
      const sel = (list: ReturnType<typeof of>, i: number) =>
        list.length ? { partId: pick(list, i).partId, materialId: pick(pick(list, i).materials, i).materialId } : { partId: null, materialId: null }
      const { min, max } = store().bodyLimits
      for (let n = min; n <= max; n++) for (let i = 0; i < 4; i++) {
        useConfiguratorStore.setState((s) => ({
          base: { ...s.base, ...sel(of('base'), i) },
          head: { ...s.head, ...sel(of('head'), i + 1) },
          body: of('body').length ? Array.from({ length: n }, (_, k) => ({ ...s.base, ...sel(of('body'), i + k) })) : [],
        }))
        if (store().isComplete()) compare(`${n} gövde #${i}`)
      }
      const rows = rowsFromStore()
      check(`${key}: eksik tasarım kabul edildi`, !of('head').length || priceDesign(book, { parts: rows.filter((r) => r.slotType !== 'head') }) === null)
      check(`${key}: uydurma renk kabul edildi`, priceDesign(book, { parts: [{ ...rows[0], materialId: 'yok' }, ...rows.slice(1)] }) === null)
    }
    // Aynı renkli parçalar + farklı sabit parça = birden çok geçerli fiyat olur mu?
    const seen = new Map<string, number>()
    for (const m of book.models?.length && col.layoutMode === 'model' ? book.models : []) {
      const parts = (m.parts ?? []).filter((p) => p?.partId && p.modelUrl)
      const id = parts.filter((p) => !p!.isFixed).map((p) => p!.partId).sort().join('|')
      const fixed = parts.filter((p) => p!.isFixed).reduce((a, p) => a + (p!.basePriceTRY ?? 0), 0)
      check(`${key}: aynı parçalı iki model farklı fiyatta (${id})`, (seen.get(id) ?? fixed) === fixed)
      seen.set(id, fixed)
    }
    console.log(`${key} (${col.layoutMode ?? 'stack'}): ${ok + bad.length - before} kontrol`)
  }

  for (const c of cards) {
    if (!c.modelDefault || !c.modelLink) continue
    const book = books.get(c.modelLink.collectionKey)
    const price = book && priceDesign(book, { parts: c.modelDefault.parts.map((p) => ({ slotType: 'body', ...p })), iotEnabled: false })
    check(`kart ${c.modelLink.modelId}: ${c.priceTRY}/${c.priceUSD} ≠ ${price?.priceTRY}/${price?.priceUSD}`, price?.priceTRY === c.priceTRY && price?.priceUSD === c.priceUSD)
    check(`kart ${c.modelLink.modelId}: model adı bulunamadı`, !!price?.modelName)
  }
  console.log(`model kartları: ${cards.length}`)

  const products = await sanityClient.fetch(`*[_type == "product" && active != false && priceTRY > 0 && !(_id in path("drafts.**"))]{ _id, registryNo, priceTRY, priceUSD, discountPriceTRY, discountPriceUSD }`)
  await Promise.all(products.map(async (p: Parameters<typeof getCartPricing>[0] & { _id: string; registryNo: string }) => {
    const item = { id: p._id, type: 'product', quantity: 1, registryNo: 'SAHTE', name: { tr: 'Sahte ad', en: 'Fake' }, ...getCartPricing(p) } as CartItem
    const [real, cheap, usd] = await Promise.all([priceCart([item], 'TRY'), priceCart([{ ...item, priceTRY: 1 }], 'TRY'), priceCart([item], 'USD')])
    check(`ürün ${p.registryNo}: gerçek fiyat reddedildi`, real.status === 'ok' && real.lines[0].priceTRY === getCartPricing(p).priceTRY && usd.status === 'ok')
    check(`ürün ${p.registryNo}: istekteki ad siparişe geçti`, real.status === 'ok' && real.lines[0].name.tr !== 'Sahte ad' && real.lines[0].registryNo === p.registryNo)
    check(`ürün ${p.registryNo}: 1 ₺ kabul edildi`, cheap.status === 'changed' && cheap.prices[0].priceTRY === getCartPricing(p).priceTRY)
  }))
  console.log(`ürünler: ${products.length}`)

  const it = { id: 'x', type: 'product', quantity: 1 }
  for (const [label, cart] of Object.entries({
    'eksi adet': [{ ...it, quantity: -1 }], 'kesirli adet': [{ ...it, quantity: 0.01 }], 'metin adet': [{ ...it, quantity: '1' }],
    '100 adet': [{ ...it, quantity: 100 }], 'aynı ürün iki satır': [it, it], 'bilinmeyen tür': [{ ...it, type: 'hediye' }], 'dizi değil': { 0: it, length: 1 },
  })) check(`${label} kabul edildi`, !isValidCart(cart))
  check('olmayan ürün kabul edildi', (await priceCart([{ ...it, id: 'yok' } as CartItem], 'TRY')).status === 'unavailable')

  console.log(`\n${ok} kontrol geçti, ${bad.length} hata`)
  bad.slice(0, 20).forEach((b) => console.log(' ✗', b))
  process.exit(bad.length ? 1 : 0)
}
main().catch((e) => { console.error(e); process.exit(1) })
