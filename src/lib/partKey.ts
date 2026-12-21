/**
 * src/lib/partKey.ts
 *
 * Lamp Part "Part ID" kuralı. Part ID aynı zamanda akıllı lambaya yazılan
 * parça anahtarı ve mobil uygulamanın indirdiği STL'in adıdır:
 *   lamba  → /parts/update?parts=<id>,<id>_2,...   (ESP32 firmware)
 *   uygulama → https://www.ambiencebureau.com/parts/stl/catalog/<id>.stl
 *
 * Firmware'in kabul ettiği karakterler: A–Z a–z 0–9 _ (tire, nokta, boşluk,
 * Türkçe harf YOK). Anahtar en çok 20 karakter ve aynı parçanın birden fazla
 * örneği "_2", "_10" gibi sonekle yazıldığı için Part ID en çok 17 karakter.
 * Uygulama sondaki "_<rakam>" kısmını örnek soneki sayıp kırptığı için Part ID
 * "_<rakam>" ile BİTEMEZ (ör. "kanat_1" → uygulama "kanat"ı arar).
 *
 * Sınırlar firmware'de MAX_PARTS / MAX_PART_KEY_LEN (lamba /whoami.limits'te
 * bildirir); burada değişirse ESPTest/arduino/.../ESP32_Light.ino ile birlikte.
 */

export const PART_ID_MAX_LEN = 17
export const PART_ID_RE = /^[A-Za-z0-9_]+$/

/** Geçerliyse null, değilse kullanıcıya gösterilecek açıklama döner. */
export function partIdProblem(id: string | undefined | null): string | null {
  if (!id) return 'Part ID boş.'
  if (!PART_ID_RE.test(id)) {
    return 'Yalnızca harf (Türkçe karakter olmadan), rakam ve alt çizgi (_) kullanılabilir — tire, nokta, boşluk olmaz.'
  }
  if (id.length > PART_ID_MAX_LEN) return `En çok ${PART_ID_MAX_LEN} karakter olabilir (şu an ${id.length}).`
  if (/_\d+$/.test(id)) return 'Alt çizgi + rakam ile bitemez (ör. "_1"): bu sonek aynı parçanın tekrarları için ayrılmış.'
  return null
}

const TR_MAP: Record<string, string> = {
  ı: 'i', İ: 'I', ş: 's', Ş: 'S', ğ: 'g', Ğ: 'G', ü: 'u', Ü: 'U', ö: 'o', Ö: 'O', ç: 'c', Ç: 'C',
}

/** Geçersiz bir ID için öneri (yalnızca öneri — mevcut lambaların kullandığı adı korumak esastır). */
export function suggestPartId(id: string): string {
  let s = id.replace(/[ıİşŞğĞüÜöÖçÇ]/g, (c) => TR_MAP[c] ?? c)
  s = s.replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '')
  s = s.replace(/_(\d+)$/, '$1') // "_1" ile bitmesin: "kanat_1" → "kanat1"
  return s.slice(0, PART_ID_MAX_LEN).replace(/_+$/, '')
}

/**
 * Yeniden adlandırılmış Part ID'ler (eski → yeni). Kayıtlı tasarımlar
 * (custom_designs.design_data.parts[].partId) ve sepetler eski ID'yi metin
 * olarak tutar; okurken canonicalPartId() ile yeni ada çevrilir.
 * 20 Ara 2026: extruded conduit parçaları lamba anahtarına göre adlandırıldı.
 */
export const LEGACY_PART_IDS: Record<string, string> = {
  'taban-01': 'base01',
  'govde-01': 'body02',
  'head-01': 'head01',
}

export function canonicalPartId(id: string): string {
  return LEGACY_PART_IDS[id] ?? id
}
