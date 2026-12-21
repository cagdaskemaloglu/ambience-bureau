#!/usr/bin/env node
/**
 * scripts/provision.mjs — Atölye yazıcısı: siparişin reçetesini akıllı lambaya yazar.
 *
 *   npm run provision -- TAB-2026-XXXXX --ip 192.168.1.50
 *
 * Akış: reçeteyi siteden al (/api/admin/provision) → lambanın /whoami'sini oku
 * (seri no, firmware, sınırlar) → parçaları + malzemeleri yaz → (istenirse)
 * LED/ses/düğme ayarı → /whoami ile doğrula → lamp_units'e kaydet →
 * (--finish ile) fabrika sıfırlaması: Wi-Fi silinir, lamba müşteriye kurulum
 * modunda gider. Parça kaydı sıfırlamada SİLİNMEZ.
 *
 * Seçenekler:
 *   --ip <adres>        Lambanın atölye ağındaki adresi (zorunlu; 192.168.4.1 = kurulum AP'si)
 *   --item <n>          Siparişte birden çok akıllı lamba varsa kaçıncısı (1'den)
 *   --design <uuid>     Sipariş yerine kayıtlı bir tasarımı yaz (deneme)
 *   --pin <pin>         Lambada PIN varsa
 *   --leds <n>          Kanal 0'ın LED sayısı (lamba yeniden başlar)
 *   --mic inmp441|none  Ses kartı      --button <gpio>|-1  Fiziksel düğme (lamba yeniden başlar)
 *   --dry-run           Hiçbir şey yazma, yalnızca reçeteyi ve denetimi göster
 *   --allow-unpaid      Ödenmemiş siparişe de yaz
 *   --finish            Bitince fabrika sıfırlaması (Wi-Fi silinir)
 *   --site <url>        Varsayılan https://www.ambiencebureau.com (yerelde http://localhost:3000)
 *
 * Ortam: ADMIN_API_SECRET (.env.local) — node --env-file=.env.local ile çalıştırın.
 */
import { mkdirSync, writeFileSync } from 'node:fs'

const DEFAULT_LIMITS = { parts: 10, partKeyLen: 20, materialJson: 900 }

// ── argümanlar ──────────────────────────────────────────────────────────────
const argv = process.argv.slice(2)
const opts = {}
const pos = []
for (let i = 0; i < argv.length; i++) {
  const a = argv[i]
  if (!a.startsWith('--')) { pos.push(a); continue }
  const k = a.slice(2)
  if (['dry-run', 'allow-unpaid', 'finish'].includes(k)) opts[k] = true
  else opts[k] = argv[++i]
}
const orderNo = pos[0]
const site = (opts.site ?? process.env.PROVISION_SITE ?? 'https://www.ambiencebureau.com').replace(/\/$/, '')
const secret = process.env.ADMIN_API_SECRET

function die(msg) {
  console.error(`\n✗ ${msg}`)
  process.exit(1)
}
if (!orderNo && !opts.design) die('Kullanım: npm run provision -- TAB-2026-XXXXX --ip 192.168.1.50   (ya da --design <uuid>)')
if (!opts.ip) die('--ip gerekli (lambanın atölye ağındaki adresi).')
if (!/^[0-9]{1,3}(\.[0-9]{1,3}){3}$/.test(opts.ip)) die('--ip geçerli bir IPv4 adresi olmalı.')
if (!secret) die('ADMIN_API_SECRET yok — node --env-file=.env.local scripts/provision.mjs … ile çalıştırın.')

// ── yardımcılar ─────────────────────────────────────────────────────────────
const lampBase = `http://${opts.ip}`
async function lamp(path, params = {}, timeoutMs = 6000) {
  const q = new URLSearchParams(params)
  if (opts.pin) q.set('pin', opts.pin)
  const url = `${lampBase}${path}${q.size ? '?' + q : ''}`
  const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) })
  const text = await res.text()
  let json = null
  try { json = JSON.parse(text) } catch {}
  if (res.status === 403) die('Lamba PIN istiyor — --pin ile verin.')
  if (!res.ok) throw new Error(`${path} → HTTP ${res.status} ${text.slice(0, 200)}`)
  return json ?? text
}
const whoami = () => lamp('/whoami', {}, 4000)

async function waitForLamp(serial, maxMs = 40000) {
  const until = Date.now() + maxMs
  await new Promise((r) => setTimeout(r, 3000))
  while (Date.now() < until) {
    try {
      const w = await whoami()
      if (w?.serial === serial) return w
    } catch {}
    await new Promise((r) => setTimeout(r, 1500))
  }
  die('Lamba yeniden başladıktan sonra geri dönmedi (IP değişmiş olabilir).')
}

function verCmp(a, b) {
  const pa = String(a).split('.').map(Number), pb = String(b).split('.').map(Number)
  for (let i = 0; i < 3; i++) if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pa[i] ?? 0) - (pb[i] ?? 0)
  return 0
}
const sameNum = (a, b) => Math.abs(Number(a) - Number(b)) < 0.006

// ── 1) reçete ───────────────────────────────────────────────────────────────
const query = opts.design ? `design=${encodeURIComponent(opts.design)}` : `order=${encodeURIComponent(orderNo)}`
const res = await fetch(`${site}/api/admin/provision?${query}`, { headers: { 'x-admin-secret': secret } }).catch((e) => die(`Siteye ulaşılamadı: ${e.message}`))
const body = await res.json().catch(() => ({}))
if (!res.ok) die(`Reçete alınamadı: ${body.error ?? res.status}`)
const { recipes, skipped } = body
for (const s of skipped ?? []) console.log(`  (atlandı: ${s})`)
if (!recipes?.length) die('Bu siparişte akıllı lamba yok.')

let recipe = recipes[0]
if (recipes.length > 1) {
  const n = Number(opts.item)
  if (!n || n < 1 || n > recipes.length) {
    console.log(`\nSiparişte ${recipes.length} akıllı lamba var — --item ile seçin:`)
    recipes.forEach((r, i) => console.log(`  --item ${i + 1}   ${r.title}   ${r.parts.join(', ')}`))
    process.exit(1)
  }
  recipe = recipes[n - 1]
}

const hardware = { ...recipe.hardware }
if (opts.leds != null) hardware.leds = Number(opts.leds)
if (opts.mic != null) hardware.mic = opts.mic
if (opts.button != null) hardware.button = Number(opts.button)

console.log(`\n■ ${recipe.ref}   ${recipe.title}   [${recipe.collectionKey ?? '—'}]`)
for (const d of recipe.detail) console.log(`  ${d.key.padEnd(20)} ${d.color}  ${d.materialId ?? ''}`)
console.log(`  donanım: LED ${hardware.leds ?? 'dokunma'} · ses ${hardware.mic ?? 'dokunma'} · düğme ${hardware.button ?? 'dokunma'}`)
for (const w of recipe.warnings) console.log(`  ⚠ ${w}`)
if (recipe.problems.length) {
  for (const p of recipe.problems) console.log(`  ✗ ${p}`)
  die('Reçetede sorun var — Sanity\'de düzeltip tekrar deneyin.')
}
if (!recipe.paid && !opts.design && !opts['allow-unpaid']) die('Sipariş ödenmemiş (bilerek yazmak için --allow-unpaid).')
if (hardware.mic != null && !['inmp441', 'none'].includes(hardware.mic)) die('--mic inmp441 ya da none olmalı.')

// ── 2) lamba ────────────────────────────────────────────────────────────────
let who
try { who = await whoami() } catch (e) { die(`Lambaya ulaşılamadı (${lampBase}): ${e.message}`) }
const serial = who.serial
const limits = { ...DEFAULT_LIMITS, ...(who.limits ?? {}) }
console.log(`\n■ Lamba ${serial}  firmware ${who.firmware}  (${who.channels?.length ?? 1} kanal)`)
console.log(`  şu an: ${(who.parts ?? []).join(', ') || '—'}`)

if (verCmp(who.firmware, '1.3.7') < 0) die('Firmware 1.3.7+ gerekli (/parts/materials). Önce güncelleyin.')
if (recipe.parts.length > limits.parts) die(`Bu lamba en çok ${limits.parts} parça alır; reçetede ${recipe.parts.length}.`)
const longKey = recipe.parts.find((k) => k.length > limits.partKeyLen)
if (longKey) die(`"${longKey}" bu lamba için çok uzun (en çok ${limits.partKeyLen}).`)
const matParams = Object.fromEntries(Object.entries(recipe.materials).map(([k, v]) => [k, JSON.stringify(v)]))
for (const [k, v] of Object.entries(matParams)) if (v.length > limits.materialJson) die(`${k} JSON'u lamba sınırını aşıyor (${v.length} > ${limits.materialJson}).`)
if ((hardware.mic != null || hardware.button != null) && verCmp(who.firmware, '1.5.0') < 0) die('Ses/düğme ayarı firmware 1.5.0+ ister.')

if (opts['dry-run']) {
  console.log('\n(--dry-run: hiçbir şey yazılmadı)')
  process.exit(0)
}

// ── 3) yaz ──────────────────────────────────────────────────────────────────
await lamp('/parts/update', { parts: recipe.parts.join(',') })
await lamp('/parts/materials', matParams)
console.log('  ✓ parçalar ve malzemeler yazıldı')

if (hardware.leds != null && hardware.leds !== (who.channels?.[0]?.leds ?? who.leds)) {
  await lamp('/config/leds', { count: String(hardware.leds) })
  console.log(`  ✓ LED sayısı ${hardware.leds} — lamba yeniden başlıyor…`)
  who = await waitForLamp(serial)
}
const hw = {}
if (hardware.mic != null && hardware.mic !== who.hardware?.mic) hw.mic = hardware.mic
if (hardware.button != null && hardware.button !== who.hardware?.button) hw.button = String(hardware.button)
if (Object.keys(hw).length) {
  await lamp('/config/hardware', hw)
  console.log('  ✓ donanım ayarı — lamba yeniden başlıyor…')
  who = await waitForLamp(serial)
}

// ── 4) doğrula ──────────────────────────────────────────────────────────────
who = await whoami()
const bad = []
if ((who.parts ?? []).join(',') !== recipe.parts.join(',')) bad.push(`parçalar: ${(who.parts ?? []).join(',')}`)
for (const k of recipe.parts) {
  if (String(who.partColors?.[k] ?? '').toUpperCase() !== recipe.materials.colors[k]) bad.push(`${k} renk ${who.partColors?.[k]}`)
  if (!sameNum(who.partRoughness?.[k], recipe.materials.roughness[k])) bad.push(`${k} roughness`)
  if (!sameNum(who.partMetalness?.[k], recipe.materials.metalness[k])) bad.push(`${k} metalness`)
  if (who.partOpacity && !sameNum(who.partOpacity[k], recipe.materials.opacity[k])) bad.push(`${k} opacity`)
}
if (bad.length) die(`Doğrulama başarısız:\n    ${bad.join('\n    ')}`)
console.log('  ✓ /whoami doğrulandı')

// ── 5) kaydet ───────────────────────────────────────────────────────────────
const record = { serial, firmware: who.firmware, recipe: { ...recipe, hardware } }
mkdirSync('provisioned', { recursive: true })
const file = `provisioned/${serial}-${new Date().toISOString().replace(/[:.]/g, '-')}.json`
writeFileSync(file, JSON.stringify(record, null, 2))
const save = await fetch(`${site}/api/admin/provision`, {
  method: 'POST',
  headers: { 'x-admin-secret': secret, 'content-type': 'application/json' },
  body: JSON.stringify(record),
}).catch((e) => ({ ok: false, json: async () => ({ error: e.message }) }))
const saved = await save.json().catch(() => ({}))
if (save.ok) console.log(`  ✓ kayıt: lamp_units ${saved.id}`)
else console.log(`  ⚠ siteye kaydedilemedi (${saved.error ?? save.status}) — yerel kopya: ${file}`)

// ── 6) bitir ────────────────────────────────────────────────────────────────
if (opts.finish) {
  await lamp('/factory-reset').catch(() => {})
  console.log('  ✓ fabrika sıfırlaması: Wi-Fi silindi, lamba kurulum modunda (parça kaydı duruyor)')
} else {
  console.log('\nLamba hâlâ atölye ağında. Paketlemeden önce --finish ile (ya da uygulamadan) sıfırlayın.')
}
console.log(`\n✓ ${recipe.ref} → ${serial}`)
