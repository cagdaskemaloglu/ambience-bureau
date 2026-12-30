/**
 * Lysa Form'u "Modüler lambader" düzenine geçirir (taban + boru boyu + rakor + başlık).
 *
 *   node scripts/lysa-modular.mjs              → planı yazdırır, HİÇBİR ŞEY yazmaz
 *   node scripts/lysa-modular.mjs --preview    → yerel önizleme dosyaları (public/lysa-preview)
 *   node --env-file=.env.local scripts/lysa-modular.mjs --write
 *        → Sanity'ye YAZAR: yeni parçalar + modüller + modellerin hazır
 *          kombinasyonu. Koleksiyonun yerleşimini DEĞİŞTİRMEZ; site aynı kalır.
 *   ... --write --activate
 *        → ayrıca koleksiyonu "modular" yapar (site yeni düzene geçer).
 *          Geri almak için Studio'da 3D Yerleşim → "Montajlı model".
 *
 * Mevcut parça ve modellerin dosyaları, renkleri, fiyatları değişmez. Belge
 * kimlikleri sabittir; betik tekrar çalıştırılırsa kopya oluşturmaz, var olan
 * modül ve parçalara dokunmaz (Studio'daki düzenlemeler korunur).
 */
import { createClient } from '@sanity/client'
import { mkdirSync, writeFileSync } from 'node:fs'

const args = new Set(process.argv.slice(2))
const WRITE = args.has('--write')
const COLLECTION = 'lysa-form'
const PROJECT = process.env.NEXT_PUBLIC_SANITY_PROJECT_ID || 'e4qfq59r'
const DATASET = process.env.NEXT_PUBLIC_SANITY_DATASET || 'production'
if (WRITE && !process.env.SANITY_API_TOKEN) throw new Error('SANITY_API_TOKEN yok (--env-file=.env.local ile çalıştırın).')

const client = createClient({
  projectId: PROJECT,
  dataset: DATASET,
  apiVersion: '2024-01-01',
  useCdn: false,
  token: WRITE ? process.env.SANITY_API_TOKEN : undefined,
})

// ── Tanımlar ─────────────────────────────────────────────────────────

/** GEÇİCİ boy ve fiyatlar — satış öncesi Studio'da (Lamp Part) güncellenecek. */
const PIPES = [
  { mm: 800, priceTRY: 80, priceUSD: 8 },
  { mm: 1000, priceTRY: 100, priceUSD: 10 },
  { mm: 1200, priceTRY: 120, priceUSD: 12 },
]

/** from: hangi modelin dosyalarından alındığı. new: betiğin ürettiği parça. */
const BASES = [
  { key: 'oval', tr: 'Oval döküm', en: 'Oval cast', from: 'lambader-kanat', parts: ['oval-dokum-taban'] },
  {
    key: 'damla', tr: 'Damlalı taş', en: 'Drip stone', from: 'lambader-kırık',
    parts: ['b04-alt-taban', 'b04-ust-taban', 'b02-alt-adaptor', 'k01-tas-dokum', 'lysa_kablo_damla', 'lysa_kablo_boru'],
  },
  { key: 'tas', tr: 'Yuvarlak taş', en: 'Round stone', from: 'lambader-cakıll', parts: ['b04-taban-cercevesi', 'b02-tas-taban', 'lysa_kablo_tas'] },
]

const HEADS = [
  {
    key: 'kanat', tr: 'Kanat', en: 'Wing', from: 'lambader-kanat', base: 'oval', fitting: 'b02-boru-adaptoru',
    parts: ['alt-tasiyici', 'ust-tasiyici', 'h00-opal', ...Array.from({ length: 10 }, (_, i) => `h01-kanat${String(i + 1).padStart(2, '0')}`)],
  },
  {
    key: 'pervaz', tr: 'Pervaz', en: 'Cornice', from: 'lambader-pervaz', base: 'damla', fitting: null,
    parts: ['h01-tasiyici', 'h02-pervaz-ust', 'h02-pervaz-alt', 'h02-opal', 'h02-servis-kapagi', 'd02-arka-drippy', 'lysa_duy_pervaz'],
  },
  {
    key: 'merdiven', tr: 'Merdiven', en: 'Ladder', from: 'lambader-merdiven', base: 'damla', fitting: 'ust-boru-adaptoru',
    parts: ['cerceve', 'lamel-1', 'lamel-2', 'lamel-3', 'lamel-4', 'arka-servis-kapagi', 'opal-surgulu', 'ray-sag', 'ray-sol'],
  },
  {
    // Bu modelin dosyasında taban borunun arkasında (−z) çizilmiş: 180° döner.
    key: 'dugum', tr: 'Düğüm', en: 'Knot', from: 'lambader-dügüm', base: 'damla', fitting: 'h05_boru_adaptoru', yaw: 180,
    parts: ['h02-tasiyici', 'h02a-on-sol', 'h02b-sag-ust', 'h03_opal'],
  },
  {
    key: 'kirik', tr: 'Kırık', en: 'Fracture', from: 'lambader-kırık', base: 'damla', fitting: 'h02-boru-adaptoru',
    parts: ['h01-sasi', 'h05_ust_kabuk', 'h04-opal', 'h03-alt-kabuk', 'lysa_duy_kirik'],
  },
  {
    key: 'cakil', tr: 'Çakıl', en: 'Pebble', from: 'lambader-cakıll', base: 'tas', fitting: 'h06-boru-adaptoru',
    parts: ['h01-kabuk', 'h02-duy-tablası', 'h03-opal', 'lysa_duy_cakil'],
  },
]

// ── STL yardımcıları (ikili STL, metre) ──────────────────────────────

const readStl = async (url) => {
  const b = Buffer.from(await (await fetch(url)).arrayBuffer())
  const n = b.readUInt32LE(80)
  if (b.length !== 84 + n * 50) throw new Error(`İkili STL değil: ${url}`)
  return Array.from({ length: n }, (_, i) => Array.from({ length: 9 }, (_, j) => b.readFloatLE(84 + i * 50 + 12 + j * 4)))
}
const writeStl = (tris) => {
  const b = Buffer.alloc(84 + tris.length * 50)
  b.write('Ambience Bureau - Lysa Form')
  b.writeUInt32LE(tris.length, 80)
  tris.forEach((t, i) => t.forEach((v, j) => b.writeFloatLE(v, 84 + i * 50 + 12 + j * 4))) // normal 0: okuyucu hesaplar
  return b
}
const bounds = (tris) => {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]
  for (const t of tris) for (let j = 0; j < 9; j++) { lo[j % 3] = Math.min(lo[j % 3], t[j]); hi[j % 3] = Math.max(hi[j % 3], t[j]) }
  return { lo, hi }
}
/** Birbirine değen üçgen grupları. */
const components = (tris) => {
  const parent = new Map()
  const find = (x) => { while (parent.get(x) !== x) { parent.set(x, parent.get(parent.get(x))); x = parent.get(x) } return x }
  const id = (t, k) => `${Math.round(t[k] * 1e5)},${Math.round(t[k + 1] * 1e5)},${Math.round(t[k + 2] * 1e5)}`
  const keys = tris.map((t) => [id(t, 0), id(t, 3), id(t, 6)])
  for (const k of keys) { for (const q of k) if (!parent.has(q)) parent.set(q, q); const a = find(k[0]); parent.set(find(k[1]), a); parent.set(find(k[2]), a) }
  const groups = new Map()
  keys.forEach((k, i) => { const r = find(k[0]); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(tris[i]) })
  return [...groups.values()]
}

// ── Plan ─────────────────────────────────────────────────────────────

const models = await client.fetch(
  `*[_type == "lampModel" && collection->key.current == $c && !(_id in path("drafts.**"))]{
    _id, "key": key.current, "cover": images[defined(asset)][0].asset._ref, "image": images[defined(asset)][1]{ asset }, "imageUrl": images[defined(asset)][1].asset->url, // 2. kare: başlığın yakın planı
    "parts": parts[]->{ _id, "id": partId.current, isFixed, "url": modelFile.asset->url } }`,
  { c: COLLECTION }
)
const collection = await client.fetch(`*[_type == "collection" && key.current == $c && !(_id in path("drafts.**"))][0]{ _id, layoutMode }`, { c: COLLECTION })
const modelOf = (key) => models.find((m) => m.key === key) ?? (() => { throw new Error(`Model yok: ${key}`) })()
const byId = new Map(models.flatMap((m) => m.parts.map((p) => [p.id, p])))
const stlOf = new Map()
const stl = (id) => stlOf.get(id) ?? stlOf.set(id, readStl(byId.get(id).url)).get(id)
const isPipe = (id) => /(^|[-_])boru$/i.test(id)
const pipeOf = async (key) => bounds(await stl(modelOf(key).parts.find((p) => isPipe(p.id)).id))
const mm = (v) => Math.round(v * 10000) / 10
const joint = (b, end) => ({ x: mm((b.lo[0] + b.hi[0]) / 2), y: mm(end === 'top' ? b.hi[1] : b.lo[1]), z: mm((b.lo[2] + b.hi[2]) / 2) })

/**
 * Duy + kablo tek dosyada ve 1 m boruya göre. Duy başlığa; tabandan çıkan
 * kablo ucu (ve borudaki klips) tabana gider. Damlalı tabanda kablo borunun
 * ARKASINDAN dıştan iner: düz kısmı ayrı parçadır, boru boyuyla uzar.
 * Çakıl'da kablo borunun içindedir, düz kısmı görünmez.
 */
const socketOf = async (partId, modelKey) => {
  const pipeTop = (await pipeOf(modelKey)).hi[1]
  return components(await stl(partId)).filter((c) => { const b = bounds(c); return b.hi[1] > pipeTop && b.hi[1] - b.lo[1] < 0.5 }).flat()
}
const tailOf = async (partId, modelKey, baseParts) => {
  const tops = await Promise.all(baseParts.map(async (id) => bounds(await stl(id)).hi[1]))
  const cut = Math.max(...tops) + 0.11
  const { hi: [, pipeTop] } = await pipeOf(modelKey)
  return components(await stl(partId)).flatMap((c) => {
    const b = bounds(c)
    if (b.hi[1] < pipeTop - 0.05 && b.hi[1] - b.lo[1] < 0.1) return c // fiş ucu, klips
    return c.filter((t) => t[1] < cut && t[4] < cut && t[7] < cut)
  })
}
/** Kablonun düz kısmı: yarım metreden uzun üçgenler. */
const runOf = async (partId) => (await stl(partId)).filter((t) => Math.max(t[1], t[4], t[7]) - Math.min(t[1], t[4], t[7]) > 0.5)
const pipeAt = async (len) => {
  const src = await stl('B01-alimunyum-boru')
  const { lo, hi } = bounds(src)
  const k = len / 1000 / (hi[1] - lo[1])
  return src.map((t) => t.map((v, j) => (j % 3 === 1 ? (v - lo[1]) * k : v)))
}

const pipeId = (len) => `lysa_boru${len / 10}`
const newParts = [
  ...(await Promise.all(PIPES.map(async (p) => ({
    id: pipeId(p.mm), tr: `Alüminyum boru ${p.mm / 10} cm`, en: `Aluminium pipe ${p.mm / 10} cm`, color: '#a5a8a6', slot: 'body',
    priceTRY: p.priceTRY, priceUSD: p.priceUSD, dims: { width: 20, height: p.mm, depth: 20 }, tris: await pipeAt(p.mm),
  })))),
  { id: 'lysa_duy_pervaz', tr: 'E27 duy', en: 'E27 socket', color: '#1A1A1A', slot: 'head', priceTRY: 300, priceUSD: 10, tris: await socketOf('e27-duy-', 'lambader-pervaz') },
  { id: 'lysa_duy_kirik', tr: 'E27 duy', en: 'E27 socket', color: '#1A1A1A', slot: 'head', priceTRY: 300, priceUSD: 10, tris: await socketOf('e27-duy', 'lambader-kırık') },
  { id: 'lysa_duy_cakil', tr: 'E27 duy', en: 'E27 socket', color: '#1A1A1A', slot: 'head', priceTRY: 300, priceUSD: 10, tris: await socketOf('e27-kablo', 'lambader-cakıll') },
  { id: 'lysa_kablo_damla', tr: 'Kablo', en: 'Cable', color: '#1A1A1A', slot: 'base', priceTRY: 0, priceUSD: 0, tris: await tailOf('e27-duy', 'lambader-kırık', ['b04-alt-taban', 'b04-ust-taban']) },
  { id: 'lysa_kablo_boru', tr: 'Kablo (boru boyunca)', en: 'Cable (along pipe)', color: '#1A1A1A', slot: 'base', priceTRY: 0, priceUSD: 0, stretch: true, tris: await runOf('e27-duy') },
  { id: 'lysa_kablo_tas', tr: 'Kablo', en: 'Cable', color: '#1A1A1A', slot: 'base', priceTRY: 0, priceUSD: 0, tris: await tailOf('e27-kablo', 'lambader-cakıll', ['b02-tas-taban']) },
]
for (const p of newParts) if (!p.tris.length) throw new Error(`Boş geometri: ${p.id}`)

const modules = [
  ...(await Promise.all(BASES.map(async (b, i) => ({
    key: `lysa-taban-${b.key}`, kind: 'base', tr: b.tr, en: b.en, parts: b.parts, joint: joint(await pipeOf(b.from), 'bottom'), sort: i,
  })))),
  ...PIPES.map((p, i) => ({ key: `lysa-boru-${p.mm / 10}`, kind: 'pipe', tr: `${p.mm / 10} cm`, en: `${p.mm / 10} cm`, parts: [pipeId(p.mm)], lengthMm: p.mm, sort: i })),
  ...(await Promise.all(HEADS.filter((h) => h.fitting).map(async (h, i) => ({
    key: `lysa-rakor-${h.key}`, kind: 'fitting', tr: `${h.tr} rakoru`, en: `${h.en} fitting`, parts: [h.fitting],
    joint: joint(await pipeOf(h.from), 'top'), yaw: h.yaw, sort: i,
  })))),
  ...(await Promise.all(HEADS.map(async (h, i) => ({
    key: `lysa-baslik-${h.key}`, kind: 'head', tr: h.tr, en: h.en, parts: h.parts, joint: joint(await pipeOf(h.from), 'top'), yaw: h.yaw,
    fittings: h.fitting ? [`lysa-rakor-${h.key}`] : [], image: modelOf(h.from).image, cover: modelOf(h.from).cover, imageUrl: modelOf(h.from).imageUrl, sort: i,
  })))),
]
const presets = HEADS.map((h) => ({ model: modelOf(h.from), base: `lysa-taban-${h.base}`, pipe: 'lysa-boru-100', head: `lysa-baslik-${h.key}` }))

const known = new Set([...byId.keys(), ...newParts.map((p) => p.id)])
for (const m of modules) for (const id of m.parts) if (!known.has(id)) throw new Error(`${m.key}: parça yok: ${id}`)

console.log(`Koleksiyon ${COLLECTION}: şu an "${collection.layoutMode}"`)
console.log(`\nYeni parçalar (${newParts.length}):`)
for (const p of newParts) { const b = bounds(p.tris); console.log(`  ${p.id.padEnd(17)} ₺${String(p.priceTRY).padEnd(4)} ${p.tris.length} üçgen, ${[0, 1, 2].map((a) => mm(b.hi[a] - b.lo[a])).join('×')} mm`) }
console.log(`\nModüller (${modules.length}):`)
for (const m of modules) console.log(`  [${m.kind}] ${m.key.padEnd(20)} "${m.tr}" · ${m.parts.length} parça${m.joint ? ` · boru noktası ${m.joint.x}, ${m.joint.y}, ${m.joint.z}` : ''}${m.yaw ? ` · ${m.yaw}°` : ''}`)
console.log(`\nHazır kombinasyonlar (${presets.length}):`)
for (const p of presets) console.log(`  ${p.model.key} → ${p.base} + ${p.pipe} + ${p.head}`)

// ── Yerel önizleme ───────────────────────────────────────────────────

if (args.has('--preview')) {
  const dir = new URL('../public/lysa-preview/', import.meta.url)
  mkdirSync(dir, { recursive: true })
  for (const p of newParts) writeFileSync(new URL(`${p.id}.stl`, dir), writeStl(p.tris))
  writeFileSync(new URL('modules.json', dir), JSON.stringify({
    parts: newParts.map(({ tris, ...p }) => p),
    modules: modules.map(({ image, ...m }) => m),
    presets: Object.fromEntries(presets.map((p) => [p.model.key, { base: p.base, pipe: p.pipe, head: p.head }])),
  }, null, 1))
  console.log('\nÖnizleme dosyaları: public/lysa-preview/')
}

// ── Sanity'ye yazma ──────────────────────────────────────────────────

if (WRITE) {
  const name = (tr, en) => [{ _key: 'tr', locale: 'tr', value: tr }, { _key: 'en', locale: 'en', value: en }]
  const slug = (current) => ({ _type: 'slug', current })
  const ref = (_ref, _key) => ({ _type: 'reference', _ref, ...(_key ? { _key } : {}) })
  const partDoc = (id) => `lampPart-${id}`
  const moduleDoc = (key) => `lampModule-${key}`
  const existing = new Set(await client.fetch('*[_id in $ids]._id', { ids: newParts.map((p) => partDoc(p.id)) }))
  const tx = client.transaction()
  for (const p of newParts) {
    if (existing.has(partDoc(p.id))) continue
    const asset = await client.assets.upload('file', writeStl(p.tris), { filename: `${p.id}.stl` })
    tx.createIfNotExists({
      _id: partDoc(p.id), _type: 'lampPart', partId: slug(p.id), name: name(p.tr, p.en), slotType: p.slot, isFixed: true, fixedColor: p.color,
      emitsLight: false, ...(p.stretch ? { stretchWithPipe: true } : {}), collections: [ref(collection._id, 'lysa')], modelFile: { _type: 'file', asset: ref(asset._id) }, materialMode: 'all',
      basePriceTRY: p.priceTRY, basePriceUSD: p.priceUSD, sortOrder: 0, ...(p.dims ? { dimensions: p.dims } : {}),
    })
  }
  const refOf = (id) => byId.get(id)?._id ?? partDoc(id)
  for (const m of modules) tx.createIfNotExists({
    _id: moduleDoc(m.key), _type: 'lampModule', active: true, kind: m.kind, key: slug(m.key), name: name(m.tr, m.en), collection: ref(collection._id),
    parts: m.parts.map((id, i) => ref(refOf(id), `p${i}`)), sortOrder: m.sort,
    ...(m.joint ? { joint: m.joint } : {}), ...(m.yaw ? { yawDeg: m.yaw } : {}), ...(m.lengthMm ? { lengthMm: m.lengthMm } : {}),
    ...(m.fittings ? { fittings: m.fittings.map((k, i) => ref(moduleDoc(k), `f${i}`)) } : {}),
    ...(m.image ? { images: [{ _type: 'image', _key: 'i0', asset: m.image.asset }] } : {}),
  })
  // Daha önce tam boy kapak fotoğrafıyla yazılan başlıklar yakın plana geçer;
  // Studio'da sonradan değiştirilmiş fotoğrafa dokunulmaz.
  const now = new Map((await client.fetch('*[_id in $ids]{ _id, "asset": images[0].asset._ref }', { ids: modules.map((m) => moduleDoc(m.key)) })).map((d) => [d._id, d.asset]))
  for (const m of modules) {
    if (!m.image || now.get(moduleDoc(m.key)) !== m.cover || m.cover === m.image.asset._ref) continue
    tx.patch(moduleDoc(m.key), (d) => d.set({ images: [{ _type: 'image', _key: 'i0', asset: m.image.asset }] }))
    console.log(`  fotoğraf yakın plana geçiyor: ${m.key}`)
  }
  for (const p of presets) tx.patch(p.model._id, (d) => d.set({ preset: { base: ref(moduleDoc(p.base)), pipe: ref(moduleDoc(p.pipe)), head: ref(moduleDoc(p.head)) } }))
  if (args.has('--activate')) tx.patch(collection._id, (d) => d.set({ layoutMode: 'modular' }))
  await tx.commit()
  console.log(`\nSanity'ye yazıldı${args.has('--activate') ? '; koleksiyon "modular" yapıldı' : '; koleksiyonun yerleşimi değişmedi'}.`)
}
