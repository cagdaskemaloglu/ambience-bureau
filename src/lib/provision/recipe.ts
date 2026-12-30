/**
 * src/lib/provision/recipe.ts — Üretim reçetesi
 *
 * Ödenmiş bir siparişin her AKILLI lambası için ESP32'ye yazılacak her şeyi
 * tek nesnede toplar. Atölyedeki yazıcı (scripts/provision.mjs) bunu
 * /api/admin/provision'dan alıp lambaya yazar:
 *   parts     → /parts/update?parts=base01,body02_1,body02_2,head01
 *   materials → /parts/materials?colors=…&roughness=…&metalness=…&opacity=…
 *   hardware  → /config/leds, /config/hardware (null = karta dokunma)
 *
 * Kaynaklar: Supabase (sipariş, kalem, custom_designs.design_data) + Sanity
 * (lampPart, material, product.configuratorParts). Lambadaki anahtar =
 * Part ID; aynı parça birden çok kez varsa sırayla "_1", "_2"… soneki alır.
 * Sınırlar (parça sayısı, anahtar uzunluğu) lambanın /whoami.limits'inden
 * yazıcıda denetlenir — burada yalnızca uyarı.
 */
import { sanityAdminClient } from '@/lib/sanity'
import { createSupabaseAdminClient } from '@/lib/supabase/server'
import { canonicalPartId, partIdProblem } from '@/lib/partKey'

type Slot = 'base' | 'body' | 'head'
type DesignPart = { slotType: Slot; partId: string; materialId: string }

export type LampRecipe = {
  /** Ekranda/kayıtta kullanılan kısa ad: "TAB-2026-ABCDE · 1/2" */
  ref: string
  orderId: string | null
  orderNumber: string | null
  orderItemId: string | null
  designId: string | null
  paid: boolean
  /** Kalemdeki adet içinde kaçıncı lamba (1'den) */
  unit: number
  title: string
  collectionKey: string | null
  /** Lambaya yazılacak anahtarlar, aşağıdan yukarı (taban → gövdeler → başlık) */
  parts: string[]
  materials: {
    colors: Record<string, string>
    roughness: Record<string, number>
    metalness: Record<string, number>
    opacity: Record<string, number>
  }
  detail: Array<{ key: string; slotType: Slot; partId: string; materialId: string | null; color: string }>
  /** Müşterinin konfigüratörde seçtiği ışık rengi (bilgi amaçlı) */
  light: { color: string | null; brightness: number | null }
  /** null = siparişte bilgi yok, kartın mevcut ayarına dokunulmaz */
  hardware: { leds: number | null; mic: 'inmp441' | 'none' | null; button: number | null }
  /** Engelleyici sorunlar — varsa yazıcı yazmaz */
  problems: string[]
  warnings: string[]
}

const SLOT_RANK: Record<string, number> = { base: 0, body: 1, head: 2 }
const round2 = (n: number) => Math.round(n * 100) / 100

type SanityPart = { partId: string; isFixed?: boolean; fixedColor?: string | null }
type SanityMaterial = {
  materialId: string
  color: string
  isTranslucent?: boolean
  opacity?: number | null
  roughness?: number | null
  metalness?: number | null
}

async function loadCatalog(partIds: string[], materialIds: string[]) {
  const [parts, materials] = await Promise.all([
    sanityAdminClient.fetch<SanityPart[]>(
      `*[_type == "lampPart" && partId.current in $ids && !(_id in path("drafts.**"))]{ "partId": partId.current, isFixed, fixedColor }`,
      { ids: partIds },
    ),
    sanityAdminClient.fetch<SanityMaterial[]>(
      `*[_type == "material" && materialId.current in $ids && !(_id in path("drafts.**"))]{ "materialId": materialId.current, color, isTranslucent, opacity, roughness, metalness }`,
      { ids: materialIds },
    ),
  ])
  return {
    parts: new Map(parts.map((p) => [p.partId, p])),
    materials: new Map(materials.map((m) => [m.materialId, m])),
  }
}

/** Tek lambanın parça dizisinden reçetenin parça/materyal kısmını kurar. */
async function buildLamp(
  input: DesignPart[],
  base: Omit<LampRecipe, 'parts' | 'materials' | 'detail' | 'problems' | 'warnings'>,
): Promise<LampRecipe> {
  const problems: string[] = []
  const warnings: string[] = []

  const list = input
    .filter((p) => p?.partId)
    .map((p, i) => ({ ...p, partId: canonicalPartId(p.partId), i }))
    .sort((a, b) => (SLOT_RANK[a.slotType] ?? 1) - (SLOT_RANK[b.slotType] ?? 1) || a.i - b.i)

  if (!list.length) problems.push('Parça listesi boş (ürün Sanity\'den silinmiş ya da konfigüratör dizilimi yok).')

  const cat = await loadCatalog(
    [...new Set(list.map((p) => p.partId))],
    [...new Set(list.map((p) => p.materialId).filter(Boolean))],
  )

  const total = new Map<string, number>()
  for (const p of list) total.set(p.partId, (total.get(p.partId) ?? 0) + 1)
  const seen = new Map<string, number>()

  const recipe: LampRecipe = {
    ...base,
    parts: [],
    materials: { colors: {}, roughness: {}, metalness: {}, opacity: {} },
    detail: [],
    problems,
    warnings,
  }

  for (const p of list) {
    const idProblem = partIdProblem(p.partId)
    if (idProblem) problems.push(`"${p.partId}" lambaya yazılamaz: ${idProblem}`)
    const part = cat.parts.get(p.partId)
    if (!part) problems.push(`"${p.partId}" Sanity'de yayında bir parça değil (Part ID değişmiş olabilir).`)

    const n = (seen.get(p.partId) ?? 0) + 1
    seen.set(p.partId, n)
    const key = (total.get(p.partId) ?? 1) > 1 ? `${p.partId}_${n}` : p.partId

    let color = '#F5F5F5'
    let roughness = 0.5
    let metalness = 0
    let opacity = 1
    if (part?.isFixed && part.fixedColor) {
      color = part.fixedColor
    } else {
      const m = p.materialId ? cat.materials.get(p.materialId) : undefined
      if (!m) {
        problems.push(`"${key}" için malzeme "${p.materialId ?? '—'}" Sanity'de bulunamadı.`)
      } else {
        color = m.color
        roughness = m.roughness ?? 0.5
        metalness = m.metalness ?? 0
        opacity = m.isTranslucent ? (m.opacity ?? 0.6) : 1
      }
    }

    recipe.parts.push(key)
    recipe.materials.colors[key] = color.toUpperCase()
    recipe.materials.roughness[key] = round2(roughness)
    recipe.materials.metalness[key] = round2(metalness)
    recipe.materials.opacity[key] = round2(opacity)
    recipe.detail.push({ key, slotType: p.slotType, partId: p.partId, materialId: p.materialId ?? null, color: color.toUpperCase() })
  }

  if (!base.paid) warnings.push('Sipariş ödenmemiş.')
  if (base.hardware.leds == null && base.hardware.mic == null && base.hardware.button == null) {
    warnings.push('Siparişte LED/ses/düğme bilgisi yok — kartın mevcut donanım ayarına dokunulmaz.')
  }
  return recipe
}

const NO_HARDWARE: LampRecipe['hardware'] = { leds: null, mic: null, button: null }

/** Bir siparişin tüm akıllı lambalarının reçeteleri (adet kadar). */
export async function recipesForOrder(orderNumber: string): Promise<{ recipes: LampRecipe[]; skipped: string[] } | null> {
  const admin = createSupabaseAdminClient() as any
  const { data: order, error } = await admin
    .from('orders')
    .select('id, order_number, paid_at, order_items ( id, product_name, quantity, sanity_product_id, custom_designs ( id, collection_key, design_data ) )')
    .eq('order_number', orderNumber.trim().toUpperCase())
    .maybeSingle()
  if (error) throw new Error(error.message)
  if (!order) return null

  const recipes: LampRecipe[] = []
  const skipped: string[] = []
  const items: any[] = order.order_items ?? []
  const smartItems: Array<{ item: any; parts: DesignPart[]; collectionKey: string | null; light: LampRecipe['light']; designId: string | null }> = []

  for (const item of items) {
    const d = item.custom_designs
    if (d?.design_data) {
      if (d.design_data.iotEnabled === false) {
        skipped.push(`${item.product_name}: akıllı değil`)
        continue
      }
      smartItems.push({
        item,
        parts: d.design_data.parts ?? [],
        collectionKey: d.collection_key ?? null,
        light: { color: d.design_data.lightColor ?? null, brightness: d.design_data.lightBrightness ?? null },
        designId: d.id,
      })
    } else if (item.sanity_product_id) {
      const prod = await sanityAdminClient.fetch<any>(
        `*[_type == "product" && _id == $id][0]{ smart, isConfigurable, "collectionKey": configuratorCollection->key.current,
          "parts": configuratorParts[]{ slotType, "partId": part->partId.current, "materialId": coalesce(material->materialId.current, select(part->isFixed == true => "sabit")) } }`,
        { id: item.sanity_product_id },
      )
      if (!prod) {
        smartItems.push({ item, parts: [], collectionKey: null, light: { color: null, brightness: null }, designId: null })
        continue
      }
      if (prod.smart === false) {
        skipped.push(`${item.product_name}: akıllı değil`)
        continue
      }
      smartItems.push({
        item,
        parts: prod?.parts ?? [],
        collectionKey: prod?.collectionKey ?? null,
        light: { color: null, brightness: null },
        designId: null,
      })
    } else {
      skipped.push(`${item.product_name}: parça bilgisi yok`)
    }
  }

  const totalUnits = smartItems.reduce((n, s) => n + Math.max(1, s.item.quantity ?? 1), 0)
  let idx = 0
  for (const s of smartItems) {
    const qty = Math.max(1, s.item.quantity ?? 1)
    for (let u = 1; u <= qty; u++) {
      idx++
      recipes.push(
        await buildLamp(s.parts, {
          ref: `${order.order_number} · ${idx}/${totalUnits}`,
          orderId: order.id,
          orderNumber: order.order_number,
          orderItemId: s.item.id,
          designId: s.designId,
          paid: !!order.paid_at,
          unit: u,
          title: s.item.product_name ?? '',
          collectionKey: s.collectionKey,
          light: s.light,
          hardware: NO_HARDWARE,
        }),
      )
    }
  }
  return { recipes, skipped }
}

/** Tek bir kayıtlı tasarımın reçetesi (sipariş öncesi deneme / test için). */
export async function recipeForDesign(designId: string): Promise<LampRecipe | null> {
  const admin = createSupabaseAdminClient() as any
  const { data: d, error } = await admin
    .from('custom_designs')
    .select('id, collection_key, design_data')
    .eq('id', designId)
    .maybeSingle()
  if (error) throw new Error(error.message)
  if (!d) return null
  return buildLamp(d.design_data?.parts ?? [], {
    ref: `TASARIM ${String(d.id).slice(0, 8)}`,
    orderId: null,
    orderNumber: null,
    orderItemId: null,
    designId: d.id,
    paid: false,
    unit: 1,
    title: d.collection_key ?? '',
    collectionKey: d.collection_key ?? null,
    light: { color: d.design_data?.lightColor ?? null, brightness: d.design_data?.lightBrightness ?? null },
    hardware: NO_HARDWARE,
  })
}
