/**
 * Part ID raporu (yalnızca OKUR, Sanity'ye yazmaz):
 *   node --env-file=.env.local scripts/check-part-ids.mjs
 *
 * Kurala uymayan Part ID'leri, çakışmaları ve STL olmayan dosyaları listeler.
 * Lambaların bugün kullandığı adlarla (public/parts/stl'deki eski kopyalar)
 * eşleşen parçalar için öneri o ad olur — böylece mevcut lambalar bozulmaz.
 */
import { createClient } from '@sanity/client'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'

const MAX = 17
const RE = /^[A-Za-z0-9_]+$/
const problem = (id) =>
  !id ? 'boş' : !RE.test(id) ? 'geçersiz karakter' : id.length > MAX ? `${id.length} karakter (en çok ${MAX})` : /_\d+$/.test(id) ? '"_<rakam>" ile bitiyor' : null
const TR = { ı: 'i', İ: 'I', ş: 's', Ş: 'S', ğ: 'g', Ğ: 'G', ü: 'u', Ü: 'U', ö: 'o', Ö: 'O', ç: 'c', Ç: 'C' }
const suggest = (id) =>
  id.replace(/[ıİşŞğĞüÜöÖçÇ]/g, (c) => TR[c]).replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '').replace(/_(\d+)$/, '$1').slice(0, MAX).replace(/_+$/, '')

const repo = JSON.parse(readFileSync(new URL('../src/lib/stlRepoManifest.json', import.meta.url)))
const repoKeys = Object.keys(repo.files)
const squash = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, '')

const client = createClient({
  projectId: process.env.NEXT_PUBLIC_SANITY_PROJECT_ID,
  dataset: process.env.NEXT_PUBLIC_SANITY_DATASET || 'production',
  apiVersion: '2024-01-01',
  useCdn: false,
  token: process.env.SANITY_API_TOKEN,
})
const parts = await client.fetch(`*[_type=="lampPart" && !(_id in path("drafts.**"))]{
  _id, "id": partId.current, "ext": modelFile.asset->extension, "file": modelFile.asset->originalFilename, "sha1": modelFile.asset->sha1hash,
  "cols": collections[]->key.current } | order(id asc)`)

const sha1Of = (rel) => createHash('sha1').update(readFileSync(new URL(`../public/parts/stl/${rel}`, import.meta.url))).digest('hex')
const repoSha1 = Object.fromEntries(repoKeys.map((k) => [k, sha1Of(repo.files[k])]))
const ok = [], bad = [], notStl = []
const byLower = new Map()
for (const p of parts) {
  const k = (p.id ?? '').toLowerCase()
  byLower.set(k, [...(byLower.get(k) ?? []), p.id])
  if ((p.ext ?? '').toLowerCase() !== 'stl') notStl.push(p)
  const pr = problem(p.id)
  if (!pr) { ok.push(p); continue }
  // Lambaların bugün kullandığı ad: aynı DOSYAYI (sha1) taşıyan eski kopya; birden fazlaysa
  // adı en çok benzeyen, o da yoksa en kısa ad (ör. "base01" ile "base01extruded" → "base01")
  const sameFile = repoKeys.filter((r) => p.sha1 && repoSha1[r] === p.sha1)
  const lampKey = sameFile.find((r) => squash(r) === squash(p.id ?? '')) ?? sameFile.sort((a, b) => a.length - b.length)[0]
  bad.push({ ...p, pr, sug: lampKey ?? suggest(p.id ?? ''), lampKey })
}
// önerilerin kendi aralarında ve geçerli ID'lerle çakışması
const taken = new Map(ok.map((p) => [p.id.toLowerCase(), p.id]))
for (const b of bad) {
  const k = b.sug.toLowerCase()
  b.clash = taken.get(k) ?? null
  if (!b.clash) taken.set(k, b.id)
}

console.log(`Toplam ${parts.length} parça · uygun ${ok.length} · düzeltilecek ${bad.length}\n`)
console.log('ŞU AN KULLANILAN (lambalarda / uygulamada) — öneriyi AYNEN kullanın:')
for (const b of bad.filter((x) => x.lampKey)) console.log(`  ${b.id.padEnd(22)} → ${b.sug.padEnd(15)} (dosya birebir aynı)`)
console.log('\nDİĞERLERİ:')
for (const b of bad.filter((x) => !x.lampKey))
  console.log(`  ${b.id.padEnd(22)} → ${b.sug.padEnd(18)} ${b.pr}${b.clash ? `  ⚠ çakışıyor: ${b.clash}` : ''}`)
const dups = [...byLower.values()].filter((v) => v.length > 1)
if (dups.length) console.log('\nBüyük/küçük harf dışında aynı olanlar:', dups.map((d) => d.join(' / ')).join(', '))
if (notStl.length) console.log('\nSTL olmayan (uygulamada görünmez):', notStl.map((p) => p.id).join(', '))
const sanityHashes = new Set(parts.map((p) => p.sha1))
const orphan = repoKeys.filter((r) => !sanityHashes.has(repoSha1[r]))
if (orphan.length) console.log('\nYalnızca sitedeki eski kopyalarda olan (Sanity\'de karşılığı bulunamadı):', orphan.join(', '))
