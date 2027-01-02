import { resolveDropState } from '@/lib/dropSchedule'
import { getLightClass } from '@/lib/lightClasses'
import { FIXED_MATERIAL_ID } from '@/lib/modular'
import { sanityClient } from './sanity'
import type {
  CollectionLayoutMode,
  LampModelDef,
  LampModuleDef,
  LampPart,
  LocalizedString,
  ProductCard,
  ProductConfiguratorPart,
} from '@/types'

// ── Fragment'lar (tekrar kullanılan GROQ parçaları) ───────

const IMAGE_FRAGMENT = `
  asset->{ _id, url, metadata { dimensions, lqip } },
  alt,
  hotspot,
  crop
`

const LOCALIZED_FIELD = (name: string) => `
  ${name}[]{ locale, value }
`

const PRODUCT_CARD_FRAGMENT = `
  ownerDisplayName,
  ownerCity,
  ownerUserId,
  _id,
  registryNo,
  slug,
  status,
  category,
  saleMode,
  stockQuantity,
  "dropNo": drop->dropNo,
  compatibility,
  priceTRY,
  priceUSD,
  discountPriceTRY,
  discountPriceUSD,
  photonOutput,
  isConfigurable,
  ${LOCALIZED_FIELD('name')},
  ${LOCALIZED_FIELD('shortDescription')},
  "image": images[0]{
    ${IMAGE_FRAGMENT}
  },
  "imageDark": images[1]{
    ${IMAGE_FRAGMENT}
  },
  collection->{ key, ${LOCALIZED_FIELD('name')} }
`

const PRODUCT_FULL_FRAGMENT = `
  ${PRODUCT_CARD_FRAGMENT},
  vatIncluded,
  heightCm,
  diameterCm,
  netWeightKg,
  cableLengthM,
  ${LOCALIZED_FIELD('powerAdapter')},
  ${LOCALIZED_FIELD('boxContents')},
  "configuratorCollection": configuratorCollection->key.current,
  configuratorParts[]{
    slotType,
    "partId": part->partId.current,
    "materialId": material->materialId.current
  },
  specs[]{key, value},
  compatibility,
  images[]{${IMAGE_FRAGMENT}},
  ${LOCALIZED_FIELD('description')},
  seo{
    ${LOCALIZED_FIELD('metaTitle')},
    ${LOCALIZED_FIELD('metaDescription')},
    ogImage{${IMAGE_FRAGMENT}}
  },
  publishedAt
`

const POST_CARD_FRAGMENT = `
  _id,
  slug,
  documentRef,
  category,
  publishedAt,
  author,
  ${LOCALIZED_FIELD('title')},
  ${LOCALIZED_FIELD('excerpt')},
  "coverImage": coverImage{${IMAGE_FRAGMENT}}
`

const POST_FULL_FRAGMENT = `
  ${POST_CARD_FRAGMENT},
  body[]{
    locale,
    value[]{
      ...,
      _type == "image" => {
        asset->{ _id, url, metadata { dimensions } },
        alt,
        caption
      }
    }
  },
  seo{
    ${LOCALIZED_FIELD('metaTitle')},
    ${LOCALIZED_FIELD('metaDescription')},
    ogImage{${IMAGE_FRAGMENT}}
  }
`

// ── Ürün Sorguları ────────────────────────────────────────

export async function getAllProducts(filters?: {
  category?: string
  status?: string
  photonOutput?: string
  compatibility?: string
  minPrice?: number
  maxPrice?: number
  drop?: string
  /** 'limited' = Sınırlı Tahsis (alan boş olanlar dahil), 'standing' = Daimi Envanter */
  mode?: string
}) {
  // active != false → alan boşsa (eski kayıtlar) da GÖRÜNÜR kabul edilir.
  let filter = `_type == "product" && active != false`
  const params: Record<string, string | number> = {}

  if (filters?.category) {
    filter += ` && category == $category`
    params.category = filters.category
  }
  if (filters?.status) {
    filter += ` && status == $status`
    params.status = filters.status
  }
  if (filters?.photonOutput) {
    filter += ` && photonOutput == $photonOutput`
    params.photonOutput = filters.photonOutput
  }
  if (filters?.compatibility) {
    filter += ` && $compatibility in compatibility`
    params.compatibility = filters.compatibility
  }
  if (filters?.minPrice !== undefined) {
    // Fiyat filtresi her zaman TRY üzerinden çalışır (ana kaynak para birimi)
    filter += ` && priceTRY >= $minPrice`
    params.minPrice = filters.minPrice
  }
  if (filters?.maxPrice !== undefined) {
    filter += ` && priceTRY <= $maxPrice`
    params.maxPrice = filters.maxPrice
  }
  if (filters?.drop) {
    filter += ` && drop->dropNo == $drop`
    params.drop = filters.drop
  }
  if (filters?.mode === 'standing') {
    filter += ` && saleMode == "standing"`
  } else if (filters?.mode === 'limited') {
    filter += ` && saleMode != "standing"`
  }

  const rows = await sanityClient.fetch(
    `*[${filter}] | order(coalesce(priority, 999999) asc, registryNo asc) {${PRODUCT_CARD_FRAGMENT}, "_dropActive": drop->active, "_dropScheduledAt": drop->scheduledAt, "_hasDrop": defined(drop)}`,
    params,
    { next: { tags: ['products'] } }
  )
  // Henüz yayınlanmamış ("yakında") bir Drop'a bağlı ürünler Registry
  // listesinde de görünmesin.
  const now = Date.now()
  return rows
    .filter(
      (r: { _hasDrop?: boolean; _dropActive?: boolean | null; _dropScheduledAt?: string | null }) =>
        !r._hasDrop || resolveDropState(r._dropActive, r._dropScheduledAt, now) !== 'upcoming'
    )
    .map((r: Record<string, unknown>) => {
      const { _dropActive, _dropScheduledAt, _hasDrop, ...rest } = r
      void _dropActive; void _dropScheduledAt; void _hasDrop
      return rest
    })
}

export async function getProductBySlug(slug: string) {
  return sanityClient.fetch(
    `*[_type == "product" && active != false && slug.current == $slug][0] {${PRODUCT_FULL_FRAGMENT}}`,
    { slug },
    { next: { tags: [`product-${slug}`] } }
  )
}

// Ürün kimlik sayfası (dossier) için — sipariş kaleminde saklanan
// sanity_product_id üzerinden ürünü çeker (görsel + specs + net ağırlık vb.)
export async function getProductById(id: string) {
  return sanityClient.fetch(
    `*[_type == "product" && _id == $id][0] {
      ${PRODUCT_FULL_FRAGMENT},
      firmwareVersion,
      assetSubtype,
      smart
    }`,
    { id },
    { next: { tags: [`product-id-${id}`] } }
  )
}

export async function getRelatedProducts(category: string, excludeSlug: string, limit = 4) {
  return sanityClient.fetch(
    `*[_type == "product" && active != false && category == $category && slug.current != $excludeSlug]
      | order(publishedAt desc) [0...$limit] {${PRODUCT_CARD_FRAGMENT}}`,
    { category, excludeSlug, limit },
    { next: { tags: ['products'] } }
  )
}

export async function getProductCount(): Promise<number> {
  return sanityClient.fetch(
    `count(*[_type == "product" && active != false])`,
    {},
    { next: { tags: ['products'] } }
  )
}

export async function getFeaturedProducts(limit = 4) {
  return sanityClient.fetch(
    `*[_type == "product" && active != false && status == "certified"] | order(publishedAt desc) [0...$limit] {${PRODUCT_CARD_FRAGMENT}}`,
    { limit },
    { next: { tags: ['products'] } }
  )
}

// ── Blog Sorguları ────────────────────────────────────────

export async function getAllPosts(limit?: number) {
  const limitClause = limit ? `[0...${limit}]` : ''
  return sanityClient.fetch(
    `*[_type == "post"] | order(publishedAt desc) ${limitClause} {${POST_CARD_FRAGMENT}}`,
    {},
    { next: { tags: ['posts'] } }
  )
}

export async function getPostBySlug(slug: string) {
  return sanityClient.fetch(
    `*[_type == "post" && slug.current == $slug][0] {${POST_FULL_FRAGMENT}}`,
    { slug },
    { next: { tags: [`post-${slug}`] } }
  )
}

export async function getFeaturedPosts(limit = 3) {
  return sanityClient.fetch(
    `*[_type == "post" && featured == true] | order(publishedAt desc) [0...$limit] {${POST_CARD_FRAGMENT}}`,
    { limit },
    { next: { tags: ['posts'] } }
  )
}

// ── Drop Sorguları ────────────────────────────────────────
// NOT (Donanım Tahsisi/IoT): getAllCollections / getAllLampCollections
// artık her ücret alanını `coalesce(drop override, koleksiyon değeri)`
// olarak döndürüyor — yani bir Drop kendi koleksiyonunun ücretini
// (dolu alanlar için) ezebilir; alan adları değişmediği için
// konfigüratör tarafında ek değişiklik gerekmez.

// Anasayfadaki Drop satırları için: her drop'u, ona ait ürünlerle
// (ProductCard bilgisiyle) birlikte, TEK sorguda getirir. Ürünü olmayan
// drop'lar da döner — anasayfa bileşeni bunları (boş satır göstermemek
// için) kendi filtreler.
export async function getAllDropsWithProducts() {
  const drops = await sanityClient.fetch(
    `*[_type == "drop" && (active != false || defined(scheduledAt))] | order(sortOrder asc) {
      _id,
      dropNo,
      active,
      scheduledAt,
      plannedQuantity,
      ${LOCALIZED_FIELD('name')},
      "configuratorCollectionKey": coalesce(
        collection->key.current,
        *[_type == "product" && references(^._id) && defined(configuratorCollection)][0].configuratorCollection->key.current
      ),
      // Bu Drop'tan Custom Registry ile satılmış (status: "owned") ürün
      // sayısı — "kaç adet satışta kaldı" göstergesi için (plannedQuantity
      // - soldCount). SADECE "owned" sayılıyor, Drop'a elle eklenmiş
      // standart (satışa açık) ürünler stoktan düşmüyor.
      "soldCount": count(*[_type == "product" && references(^._id) && status == "owned"]),
      "products": *[_type == "product" && active != false && references(^._id)] | order(coalesce(priority, 999999) asc, registryNo asc) {${PRODUCT_CARD_FRAGMENT}}
    }`,
    {},
    { next: { tags: ['drops', 'products'] } }
  )

  // "XXX Different Combinations" — koleksiyonun taban/gövde/başlık
  // parça+malzeme kataloğundan hesaplanıyor. VARSAYIM/BASİTLEŞTİRME:
  // gövdenin çok katmanlı istiflenebilmesi (sıra önemli, tekrar serbest)
  // yüzünden GERÇEK tüm olası tasarım sayısı matematiksel olarak
  // astronomik büyüklükte olurdu (anlamlı bir "XXX kombinasyon" rakamı
  // olmaz) — bu yüzden gövdeyi de TEK bir seçim gibi sayıyoruz:
  //   taban_varyant_sayısı × gövde_varyant_sayısı × başlık_varyant_sayısı
  // (varyant = o slottaki tüm parçaların malzeme sayılarının TOPLAMI).
  const comboCache = new Map<string, number>()
  async function getCombinationCount(collectionKey: string): Promise<number> {
    if (comboCache.has(collectionKey)) return comboCache.get(collectionKey)!
    const rows = await sanityClient.fetch<Array<{ slotType: string; materialCount: number }>>(
      `*[_type == "lampPart" && isFixed != true && $collectionKey in collections[]->key.current]{
        slotType,
        "materialCount": ${MATERIALS_COUNT}
      }`,
      { collectionKey }
    )
    const bySlot: Record<string, number> = {}
    for (const row of rows) {
      bySlot[row.slotType] = (bySlot[row.slotType] ?? 0) + (row.materialCount ?? 0)
    }
    const base = bySlot.base ?? 0
    const body = bySlot.body ?? 0
    const head = bySlot.head ?? 0
    // Herhangi bir slot boşsa (ör. henüz başlık parçası girilmemiş)
    // anlamlı bir rakam olmaz — 0 döndürüp arayüzde gizletiyoruz.
    let total = base > 0 && body > 0 && head > 0 ? base * body * head : 0
    if (total === 0) {
      // Montajlı model koleksiyonu: her modelde, sabit olmayan parçaların
      // malzeme sayılarının ÇARPIMI; modeller arasında TOPLAM.
      const models = await sanityClient.fetch<Array<{ counts: Array<{ c: number | null }> | null }>>(
        `*[_type == "lampModel" && active != false && collection->key.current == $collectionKey]{
          "counts": parts[@->isFixed != true]->{ "c": ${MATERIALS_COUNT} }
        }`,
        { collectionKey }
      )
      total = models.reduce((sum, m) => {
        const counts = (m.counts ?? []).map((x) => x?.c).filter((c): c is number => typeof c === 'number' && c > 0)
        return counts.length > 0 ? sum + counts.reduce((a, b) => a * b, 1) : sum
      }, 0)
    }
    comboCache.set(collectionKey, total)
    return total
  }

  // Zamana bağlı durum — Sanity sonucu cache'lense bile BURADA, her istekte
  // hesaplanıyor (bkz. lib/dropSchedule.ts).
  const now = Date.now()
  const withState = await Promise.all(
    drops.map(
      async (drop: {
        configuratorCollectionKey: string | null
        active?: boolean | null
        scheduledAt?: string | null
        products: unknown[]
      }) => {
        const dropState = resolveDropState(drop.active, drop.scheduledAt, now)
        return {
          ...drop,
          dropState,
          // "Yakında" Drop'un ürünleri istemciye HİÇ gönderilmez (sızmasın).
          products: dropState === 'upcoming' ? [] : drop.products,
          totalCombinations: drop.configuratorCollectionKey
            ? await getCombinationCount(drop.configuratorCollectionKey)
            : 0,
        }
      }
    )
  )
  return withState.filter((d) => d.dropState !== 'hidden')
}

// ── Daimi Envanter (sürekli satış) ────────────────────────
// Anasayfadaki dosya dolabı (sınıf indeksi) + seçili ürünler grid'i için
// TÜM aktif Daimi Envanter ürünlerini tek sorguda getirir; sınıflara
// gruplama/sayım sayfa tarafında yapılır (ürün sayısı küçük).
export async function getStandingInventory() {
  return sanityClient.fetch(
    `*[_type == "product" && active != false && saleMode == "standing"] | order(coalesce(priority, 999999) asc, registryNo asc) {${PRODUCT_CARD_FRAGMENT}}`,
    {},
    { next: { tags: ['products'] } }
  )
}

/**
 * Montajlı Modellerden OTOMATİK Daimi Envanter kartları — Studio'da her
 * model için ayrıca ürün belgesi açmak gerekmesin diye. Bir ürün belgesi
 * modele bağlıysa (product.linkedModel) o modelin kartı üretilmez.
 * Fiyat = parça taban fiyatları + koleksiyonun donanım taban ücreti
 * ("…'den başlayan"; renk farkları ve IoT hariç).
 */
// Kartın parçaları: montajlı modelde modelin kendi listesi; modüler
// koleksiyonda hazır kombinasyonun modülleri (rakor boşsa başlığın ilki).
const CARD_PARTS = `select(
  collection->layoutMode == "modular" && defined(preset.head) =>
    coalesce(preset.base->parts, []) + coalesce(preset.pipe->parts, [])
    + coalesce(preset.fitting->parts, preset.head->fittings[0]->parts, []) + coalesce(preset.head->parts, []),
  parts
)`

export async function getModelStandingCards(): Promise<ProductCard[]> {
  type Raw = ProductCard & {
    defaultParts?: Array<{
      partId: string
      basePriceTRY?: number | null
      basePriceUSD?: number | null
      m?: { materialId?: string; priceModifierTRY?: number | null; priceModifierUSD?: number | null } | null
    }> | null
    pipeParts?: Array<{ partId: string; basePriceTRY?: number | null; basePriceUSD?: number | null }> | null
    fixedTRY?: number | null
    fixedUSD?: number | null
    hwTRY?: number | null
    hwUSD?: number | null
    imageUrl?: string | null
  }
  const rows: Raw[] = await sanityClient.fetch(
    `*[_type == "lampModel" && active != false && defined(key.current)
        && collection->layoutMode in ["model", "modular"] && collection->active != false
        && count(*[_type == "product" && active != false && linkedModel._ref == ^._id]) == 0
      ] | order(collection->sortOrder asc, sortOrder asc) {
      "_id": "model-" + _id,
      "registryNo": upper(key.current),
      "slug": { "current": key.current },
      "status": "certified",
      "category": coalesce(collection->productClass, "pendant"),
      "saleMode": "standing",
      "stockQuantity": null,
      "isConfigurable": false,
      ${LOCALIZED_FIELD('name')},
      // Dosyası yüklenmemiş görsel satırları atlanır (yoksa kart çöker).
      "image": coalesce(images[defined(asset)][0], select(defined(thumbnail.asset) => thumbnail)){
        ${IMAGE_FRAGMENT}
      },
      "imageUrl": coalesce(images[defined(asset)][0].asset->url, thumbnail.asset->url),
      "collection": collection->{ key, ${LOCALIZED_FIELD('name')} },
      "modelLink": { "collectionKey": collection->key.current, "modelId": key.current },
      // Varsayılan tasarım: konfigüratörle AYNI kural — her renkli parçanın
      // ilk rengi (tüm renkler modunda sortOrder'a göre ilk malzeme).
      "defaultParts": ${CARD_PARTS}[@->isFixed != true]->{
        "partId": partId.current,
        basePriceTRY,
        basePriceUSD,
        "m": select(
          ${MATERIALS_ALL_COND} => *[_type == "material" && !(_id in coalesce(^.excludedMaterials[]._ref, []))] | order(sortOrder asc)[0],
          materials[0]->
        ){ "materialId": materialId.current, priceModifierTRY, priceModifierUSD }
      },
      // Seçilen boru boyu siparişte yazmalı (rengi sabit olsa da); fiyatı fixed* içinde.
      "pipeParts": select(collection->layoutMode == "modular" && defined(preset.head) =>
        preset.pipe->parts[@->isFixed == true]->{ "partId": partId.current, basePriceTRY, basePriceUSD }),
      "fixedTRY": math::sum(${CARD_PARTS}[@->isFixed == true]->basePriceTRY),
      "fixedUSD": math::sum(${CARD_PARTS}[@->isFixed == true]->basePriceUSD),
      "hwTRY": collection->hardwareBaseFeeTRY,
      "hwUSD": collection->hardwareBaseFeeUSD
    }`,
    {},
    { next: { tags: ['products', 'configurator-collections'] } }
  )
  // Kart fiyatı = varsayılan tasarımın fiyatı (renk farkları dahil, IoT
  // hariç) — "Sepete Ekle" ile sepete giden tutarla birebir aynı.
  return rows.map(({ defaultParts, pipeParts, fixedTRY, fixedUSD, hwTRY, hwUSD, imageUrl, ...card }) => {
    const parts = (defaultParts ?? [])
      .filter((p) => p.partId && p.m?.materialId)
      .map((p) => ({
        partId: p.partId,
        materialId: p.m!.materialId as string,
        priceTRY: (p.basePriceTRY ?? 0) + (p.m?.priceModifierTRY ?? 0),
        priceUSD: (p.basePriceUSD ?? 0) + (p.m?.priceModifierUSD ?? 0),
      }))
    const sum = (k: 'priceTRY' | 'priceUSD') => parts.reduce((a, p) => a + p[k], 0)
    const pipe = (pipeParts ?? []).map((p) => ({
      partId: p.partId,
      materialId: FIXED_MATERIAL_ID,
      priceTRY: p.basePriceTRY ?? 0,
      priceUSD: p.basePriceUSD ?? 0,
    }))
    return {
      ...card,
      priceTRY: sum('priceTRY') + (fixedTRY ?? 0) + (hwTRY ?? 0),
      priceUSD: sum('priceUSD') + (fixedUSD ?? 0) + (hwUSD ?? 0),
      modelDefault:
        parts.length > 0 && parts.length === (defaultParts ?? []).length
          ? {
              parts: [...parts, ...pipe],
              fixedTRY: fixedTRY ?? 0,
              fixedUSD: fixedUSD ?? 0,
              hardwareTRY: hwTRY ?? 0,
              hardwareUSD: hwUSD ?? 0,
              imageUrl: imageUrl ?? null,
            }
          : null,
    }
  })
}

// ── Koleksiyon Sorguları ──────────────────────────────────

export async function getAllCollections() {
  return sanityClient.fetch(
    `*[_type == "collection"] | order(sortOrder asc) {
      _id,
      key,
      ${LOCALIZED_FIELD('name')},
      ${LOCALIZED_FIELD('description')},
      "coverImage": coverImage{${IMAGE_FRAGMENT}},
      "hardwareBaseFeeTRY": coalesce(*[_type == "drop" && collection._ref == ^._id && defined(hardwareBaseFeeTRY)] | order(sortOrder desc)[0].hardwareBaseFeeTRY, hardwareBaseFeeTRY),
      "hardwareBaseFeeUSD": coalesce(*[_type == "drop" && collection._ref == ^._id && defined(hardwareBaseFeeUSD)] | order(sortOrder desc)[0].hardwareBaseFeeUSD, hardwareBaseFeeUSD),
      "iotFeeTRY": coalesce(*[_type == "drop" && collection._ref == ^._id && defined(iotFeeTRY)] | order(sortOrder desc)[0].iotFeeTRY, iotFeeTRY),
      "iotFeeUSD": coalesce(*[_type == "drop" && collection._ref == ^._id && defined(iotFeeUSD)] | order(sortOrder desc)[0].iotFeeUSD, iotFeeUSD),
      minBodyLayers,
      maxBodyLayers,
      layoutMode,
      hangFromCeiling
    }`,
    {},
    { next: { tags: ['collections'] } }
  )
}

// ── Konfigüratör Sorguları ────────────────────────────────

// Parçanın renkleri: "tüm renkler" modunda Studio'daki TÜM malzemeler
// (hariç tutulanlar dışında, yeni eklenenler otomatik), aksi halde elle
// seçilen liste. Modu boş eski parçalar: listesi boşsa "tüm renkler".
// (Studio tarafındaki karşılığı: lampPart.ts → isAllMaterialsDoc)
export const MATERIALS_ALL_COND = `(materialMode == "all" || (!defined(materialMode) && count(coalesce(materials, [])) == 0))`
const MATERIALS_COUNT = `select(${MATERIALS_ALL_COND} => count(*[_type == "material" && !(_id in coalesce(^.excludedMaterials[]._ref, []))]), count(materials))`

const MATERIAL_PROJECTION = `
  "materialId": materialId.current,
  color,
  roughness,
  metalness,
  priceModifierTRY,
  priceModifierUSD,
  isTranslucent,
  opacity,
  ${LOCALIZED_FIELD('label')},
  "thumbnail": thumbnail.asset->url
`

// Konfigüratör parçasının ortak projeksiyonu (slot parçaları ve
// Montajlı Model parçaları aynı alanları kullanır).
const LAMP_PART_PROJECTION = `
  _id,
  "partId": partId.current,
  slotType,
  basePriceTRY,
  basePriceUSD,
  dimensions,
  ${LOCALIZED_FIELD('name')},
  ${LOCALIZED_FIELD('description')},
  "modelUrl": modelFile.asset->url,
  "thumbnail": thumbnail.asset->url,
  isFixed,
  fixedColor,
  offsetMm,
  rotationDeg,
  emitsLight,
  stretchWithPipe,
  "defaultMaterialId": defaultMaterial->materialId.current,
  "materials": select(
    ${MATERIALS_ALL_COND} => *[_type == "material" && !(_id in coalesce(^.excludedMaterials[]._ref, []))] | order(sortOrder asc) {${MATERIAL_PROJECTION}},
    materials[]->{${MATERIAL_PROJECTION}}
  )
`

export async function getLampPartsByCollection(collectionKey: string) {
  return sanityClient.fetch(
    `*[_type == "lampPart" && $collectionKey in collections[]->key.current]
      | order(slotType asc, sortOrder asc) {${LAMP_PART_PROJECTION}}`,
    { collectionKey },
    { next: { tags: [`configurator-${collectionKey}`] } }
  )
}

/** "Montajlı model" koleksiyonlarının modelleri (her biri kendi parça setiyle). */
/**
 * Ürünün konfigüratör kombinasyonu ("Özelleştir" → anasayfadaki stüdyo):
 * koleksiyon + parça/malzeme dizilimi. Eksikse null.
 */
export async function getProductPresetDesign(
  slug: string
): Promise<{ collectionKey: string; parts: ProductConfiguratorPart[] } | null> {
  const row = await sanityClient.fetch<{ collectionKey: string | null; parts: ProductConfiguratorPart[] | null } | null>(
    `*[_type == "product" && active != false && slug.current == $slug][0]{
      "collectionKey": configuratorCollection->key.current,
      "parts": configuratorParts[]{ slotType, "partId": part->partId.current, "materialId": coalesce(material->materialId.current, select(part->isFixed == true => "sabit")) }
    }`,
    { slug },
    { next: { tags: [`product-${slug}`] } }
  )
  const parts = (row?.parts ?? []).filter((p) => p?.partId && p?.materialId)
  return row?.collectionKey && parts.length > 0 ? { collectionKey: row.collectionKey, parts } : null
}

export async function getLampModelsByCollection(collectionKey: string): Promise<LampModelDef[]> {
  return sanityClient.fetch(
    `*[_type == "lampModel" && active != false && collection->key.current == $collectionKey]
      | order(sortOrder asc) {
        _id,
        "modelId": key.current,
        ${LOCALIZED_FIELD('name')},
        "images": images[defined(asset)].asset->url,
        "thumbnail": coalesce(images[defined(asset)][0].asset->url, thumbnail.asset->url),
        "parts": parts[]->{${LAMP_PART_PROJECTION}},
        "preset": preset{
          "base": base->key.current,
          "pipe": pipe->key.current,
          "fitting": fitting->key.current,
          "head": head->key.current
        }
      }`,
    { collectionKey },
    { next: { tags: [`configurator-${collectionKey}`] } }
  )
}

/** "Modüler" koleksiyonun modülleri: taban, boru boyu, rakor, başlık (bkz. lib/modular.ts). */
export async function getLampModulesByCollection(collectionKey: string): Promise<LampModuleDef[]> {
  return sanityClient.fetch(
    `*[_type == "lampModule" && active != false && collection->key.current == $collectionKey]
      | order(sortOrder asc) {
        _id,
        "moduleId": key.current,
        kind,
        ${LOCALIZED_FIELD('name')},
        "images": images[defined(asset)].asset->url,
        joint,
        yawDeg,
        lengthMm,
        "fittings": fittings[]->key.current,
        "parts": parts[]->{${LAMP_PART_PROJECTION}}
      }`,
    { collectionKey },
    { next: { tags: [`configurator-${collectionKey}`] } }
  )
}

/**
 * Konfigüratörün bir koleksiyon için ihtiyaç duyduğu her şey, yerleşimine
 * göre: slot parçaları, montajlı modeller ya da (modüler) modeller + modüller.
 */
export async function getConfiguratorData(
  collectionKey: string,
  mode?: CollectionLayoutMode | null
): Promise<{ parts: LampPart[]; models: LampModelDef[] | null; modules: LampModuleDef[] | null }> {
  if (mode === 'model') return { parts: [], models: await getLampModelsByCollection(collectionKey), modules: null }
  if (mode === 'modular') {
    const [models, modules] = await Promise.all([
      getLampModelsByCollection(collectionKey),
      getLampModulesByCollection(collectionKey),
    ])
    return { parts: [], models, modules }
  }
  return { parts: await getLampPartsByCollection(collectionKey), models: null, modules: null }
}

export async function getAllLampCollections() {
  return sanityClient.fetch(
    `*[_type == "collection" && active != false && count(*[(_type == "lampPart" || (_type == "lampModel" && active != false)) && references(^._id)]) > 0]
      | order(sortOrder asc) {
        _id,
        key,
        ${LOCALIZED_FIELD('name')},
        ${LOCALIZED_FIELD('description')},
        "coverImage": coverImage{${IMAGE_FRAGMENT}},
        "hardwareBaseFeeTRY": coalesce(*[_type == "drop" && collection._ref == ^._id && defined(hardwareBaseFeeTRY)] | order(sortOrder desc)[0].hardwareBaseFeeTRY, hardwareBaseFeeTRY),
        "hardwareBaseFeeUSD": coalesce(*[_type == "drop" && collection._ref == ^._id && defined(hardwareBaseFeeUSD)] | order(sortOrder desc)[0].hardwareBaseFeeUSD, hardwareBaseFeeUSD),
        "iotFeeTRY": coalesce(*[_type == "drop" && collection._ref == ^._id && defined(iotFeeTRY)] | order(sortOrder desc)[0].iotFeeTRY, iotFeeTRY),
        "iotFeeUSD": coalesce(*[_type == "drop" && collection._ref == ^._id && defined(iotFeeUSD)] | order(sortOrder desc)[0].iotFeeUSD, iotFeeUSD),
        minBodyLayers,
        maxBodyLayers,
        layoutMode,
        hangFromCeiling
      }`,
    {},
    { next: { tags: ['configurator-collections'] } }
  )
}

// ── Sitemap Sorguları ─────────────────────────────────────

export async function getAllProductSlugs(): Promise<Array<{ slug: { current: string }; _updatedAt: string }>> {
  return sanityClient.fetch(
    `*[_type == "product" && active != false]{ slug, _updatedAt }`,
    {},
    { next: { revalidate: 3600 } }
  )
}

export async function getAllPostSlugs(): Promise<Array<{ slug: { current: string }; _updatedAt: string }>> {
  return sanityClient.fetch(
    `*[_type == "post"]{ slug, _updatedAt }`,
    {},
    { next: { revalidate: 3600 } }
  )
}
// Anasayfa masthead'indeki 3B wireframe: Extruded Conduit drop'unun
// (DROP-000) ilk yapılandırılabilir ürünü, kayıtlı parça dizilimiyle
// (taban → gövdeler → başlık). Sadece STL/GLB adresleri ve sıra döner.
export const HERO_WIREFRAME_PRODUCT_SLUG = 'extruded-conduit-1.0'
export type HeroWireframePart = {
  /** stack: taban/gövde/başlık; placed: 'part' (Blender konumundaki parça) */
  slotType: 'base' | 'body' | 'head' | 'part'
  url: string
  /** placed: Sanity'deki konum (mm) ve rotasyon (derece) düzeltmesi */
  offset?: [number, number, number]
  rot?: [number, number, number]
  /** Işık veren / başlık parçası (amber çizilir) */
  glow?: boolean
}
export interface HeroWireframeData {
  /** Benzersiz kimlik (ürün slug'ı ya da "model:<id>") */
  slug: string
  /** "Kaydı aç" bağlantısı: ürün sayfası ya da modelin konfigüratörü */
  href: string
  dropNo: string | null
  /** Künye etiketi: "DROP-000" ya da "SINIF G · MODEL" */
  tag: string
  name: LocalizedString[]
  /** stack: parçalar üst üste istiflenir; placed: Blender konumunda durur */
  kind: 'stack' | 'placed'
  /** Konfigüratör koleksiyonu — anasayfada koleksiyon seçilince sahne buna geçer */
  collectionKey: string | null
  /** placed + tavandan asılı (sarkıt) */
  hanging?: boolean
  /** Anasayfa dizinindeki grubu: 'drops' ya da ürün sınıfı (lambader, sarkıt…). */
  group?: string | null
  parts: HeroWireframePart[]
}
type WireframeRow = {
  category?: string | null
  collectionKey?: string | null
  slug: string
  dropNo: string | null
  name: LocalizedString[]
  parts: Array<{ slotType: string; url: string | null } | null> | null
}

/** Ürünün kayıtlı parça dizilimini taban → gövdeler → başlık sırasına koyar. */
function toWireframe(row: WireframeRow | null): HeroWireframeData | null {
  if (!row) return null
  const order = { base: 0, body: 1, head: 2 } as const
  const parts = (row.parts ?? [])
    .filter((p): p is { slotType: 'base' | 'body' | 'head'; url: string } => !!p?.url && p.slotType in order)
    .map((p, i) => ({ ...p, i }))
    .sort((a, b) => order[a.slotType] - order[b.slotType] || a.i - b.i)
    .map(({ slotType, url }) => ({ slotType, url }))
  return parts.length > 0
    ? {
        slug: row.slug,
        href: `/registry/${row.slug}`,
        dropNo: row.dropNo,
        tag: row.dropNo ? `DROP-${row.dropNo}` : '',
        name: row.name,
        kind: 'stack',
        collectionKey: row.collectionKey ?? null,
        group: row.dropNo ? 'drops' : (row.category ?? null),
        parts: parts.map((p) => ({ ...p, glow: p.slotType === 'head' })),
      }
    : null
}

/**
 * Montajlı Modeller (sarkıt, masa lambası…): parçalar Blender konumunda,
 * Sanity'deki ofset/rotasyon düzeltmesiyle; sabit parçalar (kablo vb.) dahil.
 */
async function getModelWireframes(): Promise<HeroWireframeData[]> {
  type Row = {
    modelId: string
    name: LocalizedString[]
    collectionKey: string | null
    hang: boolean | null
    cls: string | null
    parts: Array<{
      id: string | null
      emitsLight: boolean | null
      offsetMm: { x?: number; y?: number; z?: number } | null
      rotationDeg: { x?: number; y?: number; z?: number } | null
      url: string | null
    } | null> | null
  }
  const rows = await sanityClient.fetch<Row[]>(
    `*[_type == "lampModel" && active != false && count(parts) > 0] | order(collection->sortOrder asc, sortOrder asc) {
      "modelId": key.current,
      ${LOCALIZED_FIELD('name')},
      "collectionKey": collection->key.current,
      "hang": collection->hangFromCeiling,
      "cls": collection->productClass,
      "parts": parts[]->{ "id": partId.current, emitsLight, offsetMm, rotationDeg, "url": modelFile.asset->url }
    }`,
    {},
    { next: { tags: ['products', 'configurator-collections'] } }
  )
  return (rows ?? []).flatMap((r) => {
    const parts = (r.parts ?? []).flatMap((p) =>
      p?.url
        ? [
            {
              slotType: 'part' as const,
              url: p.url,
              offset: [p.offsetMm?.x ?? 0, p.offsetMm?.y ?? 0, p.offsetMm?.z ?? 0] as [number, number, number],
              rot: [p.rotationDeg?.x ?? 0, p.rotationDeg?.y ?? 0, p.rotationDeg?.z ?? 0] as [number, number, number],
              glow: !!p.emitsLight || /head|baslik|başlık|diffus|shade/i.test(p.id ?? ''),
            },
          ]
        : []
    )
    if (!r.modelId || !r.collectionKey || parts.length === 0) return []
    const code = getLightClass(r.cls ?? 'pendant')?.code ?? '—'
    return [
      {
        slug: `model:${r.modelId}`,
        href: `/?collection=${encodeURIComponent(r.collectionKey)}&model=${encodeURIComponent(r.modelId)}`,
        dropNo: null,
        tag: `SINIF ${code} · MODEL`,
        name: r.name,
        kind: 'placed' as const,
        collectionKey: r.collectionKey,
        hanging: !!r.hang,
        group: r.cls ?? 'pendant',
        parts,
      },
    ]
  })
}

const WIREFRAME_PROJECTION = `
  "slug": slug.current,
  category,
  "collectionKey": configuratorCollection->key.current,
  "dropNo": drop->dropNo,
  name[]{ locale, value },
  "parts": configuratorParts[]{ slotType, "url": part->modelFile.asset->url }
`

/**
 * Ürün sayfasındaki Tel kafes | Materyal düğmesi için: parça dizilimi kayıtlı
 * ve "üst üste" (stack) koleksiyondan bir ürünse dizilim, değilse null.
 */
export async function getProductWireframe(slug: string): Promise<HeroWireframeData | null> {
  const row = await sanityClient.fetch<WireframeRow | null>(
    `*[_type == "product" && slug.current == $slug && count(configuratorParts) > 0
       && coalesce(configuratorCollection->layoutMode, "stack") == "stack"][0]{${WIREFRAME_PROJECTION}}`,
    { slug },
    { next: { tags: ['products'] } }
  )
  return toWireframe(row)
}

/**
 * Tel kafes gösterimi için ürünler: önce HERO_WIREFRAME_PRODUCT_SLUG, sonra
 * parça dizilimi kayıtlı diğer "üst üste" (stack) ürünler. Masthead bunları
 * sırayla gösterir; bir sonraki arka planda yüklenir, hazır olunca girer.
 */
export async function getHeroWireframes(): Promise<HeroWireframeData[]> {
  const rows = await sanityClient.fetch<WireframeRow[]>(
    `*[_type == "product" && active != false && count(configuratorParts) > 0
       && coalesce(configuratorCollection->layoutMode, "stack") == "stack"]
      | order(drop->sortOrder asc, registryNo asc) {${WIREFRAME_PROJECTION}}`,
    {},
    { next: { tags: ['products'] } }
  )
  const list = (rows ?? []).flatMap((row) => {
    const w = toWireframe(row)
    return w ? [w] : []
  })
  const first = list.findIndex((x) => x.slug === HERO_WIREFRAME_PRODUCT_SLUG)
  if (first > 0) list.unshift(...list.splice(first, 1))
  // Drop ürünleri ve Montajlı Modeller sırayla karışık: drop, model, drop…
  const models = await getModelWireframes().catch(() => [])
  const mixed: HeroWireframeData[] = []
  for (let i = 0; i < Math.max(list.length, models.length); i++) {
    if (list[i]) mixed.push(list[i])
    if (models[i]) mixed.push(models[i])
  }
  return mixed.slice(0, 40)
}
