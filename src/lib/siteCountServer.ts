import { STEPS } from './siteCount'

export type StatRow = { m: string; k: string }

// (?<!cu): Cubot bir telefon markasıdır.
const BOT = /(?<!cu)bot|crawl|spider|slurp|preview|headless|lighthouse|electron|phantom|python|curl|wget|scrapy|externalhit|monitor|uptime/i

// Sıra önemli: mağazalar "google"/"apple"dan önce gelir. Liste KAPALI: bilinmeyen
// kaynak "diger" olur, dışarıdan gelen metin veritabanına hiç yazılmaz.
const SOURCES: Array<[string, RegExp]> = [
  ['magaza', /^(play\.google\.com|apps\.apple\.com)$/],
  ['uygulama', /^(app|uygulama|ambience-app)$/],
  ['instagram', /instagram|^ig$/],
  ['facebook', /facebook|^fb(\.|$)|messenger/],
  ['tiktok', /tiktok/],
  ['pinterest', /pinterest|^pin\.it$/],
  ['youtube', /youtube|^youtu\.be$/],
  ['x', /twitter|^(x|x\.com|t\.co)$/],
  ['linkedin', /linkedin|^lnkd\.in$/],
  ['reddit', /reddit/],
  ['whatsapp', /whatsapp|^wa\.me$/],
  ['yapay_zeka', /chatgpt|openai|perplexity|claude\.ai|gemini\.google|copilot/],
  ['eposta', /e-?posta|mail|newsletter|android\.gm$/],
  ['qr', /^qr/],
  ['google', /google/],
  ['yandex', /yandex|^ya\.ru$/],
  ['bing', /bing/],
  ['arama_diger', /duckduckgo|yahoo|ecosia|brave/],
]

/** utm_source varsa o, yoksa gelinen site. İkisi de yoksa "dogrudan". */
export function sourceOf(utm: string, referrer: string): string {
  const s = (utm || referrer).trim().toLowerCase()
  if (!s) return 'dogrudan'
  return SOURCES.find(([, re]) => re.test(s))?.[0] ?? 'diger'
}

/** Uygulama içi tarayıcılar çoğu zaman kaynak bildirmez; kendilerini adlarından tanırız. */
function inAppSource(ua: string) {
  if (/instagram/i.test(ua)) return 'instagram'
  if (/FBAN|FBAV/.test(ua)) return 'facebook'
  if (/tiktok|musical_ly|bytedance/i.test(ua)) return 'tiktok'
  if (/pinterest/i.test(ua)) return 'pinterest'
  return 'dogrudan'
}

export const isBot = (ua: string) => !ua || BOT.test(ua)

export const deviceOf = (ua: string) =>
  /ipad|tablet/i.test(ua) || (/android/i.test(ua) && !/mobi/i.test(ua)) ? 'tablet' : /mobi|iphone|android/i.test(ua) ? 'telefon' : 'bilgisayar'

/** Gelen isteği sayaç satırlarına çevirir; geçersizse boş döner. */
export function statRows(raw: string, h: { ua: string; country: string }, productSlugs: string[]): StatRow[] {
  if (raw.length > 400 || isBot(h.ua)) return []
  let b: any
  try {
    b = JSON.parse(raw)
  } catch {
    return []
  }
  const str = (v: unknown) => (typeof v === 'string' ? v : '')
  if (b?.e === 'ziyaret') {
    const source = sourceOf(str(b.u), str(b.r))
    return [
      { m: 'ziyaret', k: '' },
      { m: 'kaynak', k: source === 'dogrudan' ? inAppSource(h.ua) : source },
      { m: 'cihaz', k: deviceOf(h.ua) },
      { m: 'ulke', k: /^[A-Z]{2}$/.test(h.country) ? h.country : '' },
      { m: 'dil', k: b.l === 'en' ? 'en' : 'tr' },
    ]
  }
  if (b?.e === 'adim') {
    return [
      ...((STEPS as readonly string[]).includes(str(b.s)) ? [{ m: 'adim', k: str(b.s) }] : []),
      ...(productSlugs.includes(str(b.p)) ? [{ m: 'urun', k: str(b.p) }] : []),
    ]
  }
  return []
}
