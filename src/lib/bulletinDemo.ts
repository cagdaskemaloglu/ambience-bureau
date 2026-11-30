/**
 * src/lib/bulletinDemo.ts
 *
 * SADECE LOCAL ÖNİZLEME İÇİN örnek içerik (yer tutucu envanter ve demo
 * koleksiyonlar). Sunucu ortam değişkeni `BULLETIN_DEMO=1` AYARLANMADIKÇA
 * hiçbir şey yapmaz — üretimde (Vercel) bu değişken tanımlı değil.
 */
import type { Collection, LampModelDef, LampPart, ProductCard } from '@/types'

export const DEMO_ENABLED = process.env.BULLETIN_DEMO === '1'

// ── Daimi Envanter yer tutucuları (SADECE local önizleme) ─────────────
// Gerçek Daimi Envanter ürünü yoksa, sarkıt ve masa lambası sınıflarına
// "(örnek)" etiketli yer tutucular koyar. Görseller mevcut ürünlerden
// ödünç alınır; linkleri gerçek ürün sayfasına gider.

export function withDemoStanding(real: ProductCard[], source: ProductCard[]): ProductCard[] {
  if (!DEMO_ENABLED || real.length > 0 || source.length === 0) return real
  const pick = (i: number) => source[i % source.length]
  const make = (
    i: number,
    category: ProductCard['category'],
    code: string,
    tr: string,
    en: string,
    priceTRY: number,
    stock: number | null
  ): ProductCard => ({
    ...pick(i),
    _id: `demo-standing-${code}`,
    saleMode: 'standing',
    status: 'certified',
    category,
    registryNo: code,
    stockQuantity: stock,
    dropNo: null,
    isConfigurable: false,
    priceTRY,
    priceUSD: Math.round(priceTRY / 40),
    discountPriceTRY: undefined,
    discountPriceUSD: undefined,
    name: [
      { locale: 'tr', value: `${tr} (örnek)` },
      { locale: 'en', value: `${en} (sample)` },
    ],
  })
  return [
    make(0, 'pendant', 'ENV-G-001', 'Sarkıt P-01', 'Pendant P-01', 3890, 12),
    make(1, 'pendant', 'ENV-G-002', 'Sarkıt P-02', 'Pendant P-02', 4290, 2),
    make(2, 'desk', 'ENV-F-001', 'Masa Lambası D-01', 'Table Lamp D-01', 2490, null),
    make(3, 'desk', 'ENV-F-002', 'Masa Lambası D-02', 'Table Lamp D-02', 2790, 0),
  ]
}

// ── Konfigüratör: "Blender konumu" örnek koleksiyonları (SADECE local) ──
// Sanity'de henüz masa lambası/sarkıt koleksiyonu yokken yeni yerleşimi
// denemek için: mevcut bir koleksiyonun parça modelleri ödünç alınır.
// Parçalar ortak orijinle aktarılmadığı için konumlar ofsetle taklit edilir.

export type DemoCollection = Collection & { demoParts?: LampPart[]; demoModels?: LampModelDef[] }

export function buildDemoCollections(source: LampPart[]): DemoCollection[] {
  if (!DEMO_ENABLED || source.length === 0) return []
  const bases = source.filter((p) => p.slotType === 'base')
  const bodies = source.filter((p) => p.slotType === 'body')
  const heads = source.filter((p) => p.slotType === 'head')
  if (heads.length === 0 || bodies.length === 0) return []

  const name = (tr: string, en: string): Collection['name'] => [
    { locale: 'tr', value: tr },
    { locale: 'en', value: en },
  ]

  // Örnek Sarkıt: sabit "kablo" (bir gövde modeli, koyu renk, yukarıda) +
  // seçilebilir başlıklar. Taban/gövde sekmesi yok, model tavandan asılı.
  const cable: LampPart = {
    ...bodies[0],
    _id: 'demo-cable',
    partId: 'demo-cable',
    name: name('Kablo (sabit)', 'Cable (fixed)'),
    isFixed: true,
    fixedColor: '#1A1A1A',
    basePriceTRY: 0,
    basePriceUSD: 0,
    offsetMm: { x: 0, y: 140, z: 0 },
  }
  const pendant: DemoCollection = {
    _id: 'demo-pendant',
    key: { current: 'demo-pendant' },
    name: name('Örnek Sarkıt (demo)', 'Sample Pendant (demo)'),
    minBodyLayers: 0,
    maxBodyLayers: 0,
    layoutMode: 'assembled',
    hangFromCeiling: true,
    demoParts: [cable, ...heads.map((h) => ({ ...h, offsetMm: { x: 0, y: 0, z: 0 } }))],
  }

  // Örnek Masa Lambası: taban + başlık, başlık ofsetle tabanın üstünde.
  const table: DemoCollection = {
    _id: 'demo-table',
    key: { current: 'demo-table' },
    name: name('Örnek Masa Lambası (demo)', 'Sample Table Lamp (demo)'),
    minBodyLayers: 0,
    maxBodyLayers: 0,
    layoutMode: 'assembled',
    hangFromCeiling: false,
    demoParts: [
      ...(bases.length > 0 ? bases : bodies.slice(0, 1).map((b) => ({ ...b, slotType: 'base' as const }))),
      ...heads.map((h) => ({ ...h, offsetMm: { x: 0, y: 120, z: 0 } })),
    ],
  }
  // Örnek Montajlı Model koleksiyonu: parça sayısı modelden modele değişen
  // sarkıtlar — her renkli parça ayrı renklendirilir, kablo sabit.
  const piece = (src: LampPart, id: string, tr: string, en: string, y: number, emits = false): LampPart => ({
    ...src,
    _id: id,
    partId: id,
    slotType: 'body',
    name: name(tr, en),
    isFixed: false,
    emitsLight: emits,
    offsetMm: { x: 0, y, z: 0 },
  })
  const cableFor = (id: string): LampPart => ({ ...cable, _id: id, partId: id, offsetMm: { x: 0, y: 260, z: 0 } })
  const b0 = bodies[0]
  const b1 = bodies[1] ?? bodies[0]
  const h0 = heads[0]
  const models: LampModelDef[] = [
    {
      _id: 'demo-s01',
      modelId: 'demo-s01',
      name: name('S-01 · Tek parça', 'S-01 · One piece'),
      parts: [cableFor('demo-s01-kablo'), piece(h0, 'demo-s01-abajur', 'Abajur', 'Shade', 0, true)],
    },
    {
      _id: 'demo-s02',
      modelId: 'demo-s02',
      name: name('S-02 · İki parça', 'S-02 · Two pieces'),
      parts: [
        cableFor('demo-s02-kablo'),
        piece(b0, 'demo-s02-govde', 'Gövde', 'Body', 90),
        piece(h0, 'demo-s02-abajur', 'Abajur', 'Shade', 0, true),
      ],
    },
    {
      _id: 'demo-s03',
      modelId: 'demo-s03',
      name: name('S-03 · Üç parça', 'S-03 · Three pieces'),
      // Galeri denemesi için yerel örnek görseller (gerçekte: Studio > Model Görselleri)
      images: ['/app-showcase/tr/feature-groups.png', '/app-showcase/tr/feature-stats.png', '/app-showcase/tr/onboarding-1.png'],
      parts: [
        cableFor('demo-s03-kablo'),
        piece(b1, 'demo-s03-halka', 'Üst halka', 'Top ring', 180),
        piece(b0, 'demo-s03-govde', 'Gövde', 'Body', 90),
        piece(h0, 'demo-s03-abajur', 'Abajur', 'Shade', 0, true),
      ],
    },
  ]
  const modelCollection: DemoCollection = {
    _id: 'demo-models',
    key: { current: 'demo-models' },
    name: name('Örnek Sarkıt Modelleri (demo)', 'Sample Pendant Models (demo)'),
    layoutMode: 'model',
    hangFromCeiling: true,
    demoModels: models,
  }
  return [pendant, table, modelCollection]
}
