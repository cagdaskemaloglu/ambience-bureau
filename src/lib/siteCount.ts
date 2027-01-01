/**
 * Çerezsiz ziyaret sayacı (tarayıcı tarafı). Ziyaretçinin cihazına HİÇBİR ŞEY
 * yazmaz, kimlik üretmez; sunucuda yalnızca günlük toplamlar tutulur
 * (api/sayac + supabase/migrations/20270101_site_stats.sql).
 *
 * "Ziyaret" = siteye dışarıdan giriş: yenileme, geri tuşu ve site içinden
 * gelen sayfa açılışları sayılmaz. Her adım açık sayfa boyunca bir kez sayılır
 * (bellekteki küme). Yenilemede bellek silinir; yenilenen sayfanın kendisi
 * yeniden sayılmaz, sonraki adımlar sayılabilir.
 */
export const STEPS = ['urun', 'tasarim', 'sepet', 'odeme_formu'] as const
export type Step = (typeof STEPS)[number]

/** Yönetici paneline giren tarayıcıya yazılır: kurucunun gezmesi sayılmaz. */
export const NO_COUNT_KEY = 'tab-sayma'

const seen = new Set<string>()
const once = (k: string) => !seen.has(k) && !!seen.add(k)

const landing = typeof window === 'undefined' ? '' : location.pathname
/** Sayfa yenileme ya da geri tuşuyla mı açıldı? */
function isRevisit() {
  const nav = performance.getEntriesByType?.('navigation')[0] as PerformanceNavigationTiming | undefined
  return nav?.type === 'reload' || nav?.type === 'back_forward'
}

function send(payload: Record<string, string>) {
  if (navigator.webdriver) return
  try {
    if (localStorage.getItem(NO_COUNT_KEY) || localStorage.getItem('admin_secret')) return
  } catch {
    // Depolama kapalı tarayıcı da sayılır.
  }
  const body = JSON.stringify(payload)
  try {
    if (!navigator.sendBeacon?.('/api/sayac', body)) {
      void fetch('/api/sayac', { method: 'POST', body, keepalive: true }).catch(() => {})
    }
  } catch {
    // Sayaç hiçbir zaman siteyi bozmaz.
  }
}

const bare = (host: string) => host.replace(/^www\./, '')
// Giriş e-postası, Google girişi ve PayTR dönüşü yeni ziyaret değildir.
const NOT_ENTRY = /^\/(tr|en)\/(admin|auth|account|checkout|preview)(\/|$)/

export function countVisit() {
  if (isRevisit() || NOT_ENTRY.test(location.pathname)) return
  let ref = ''
  try {
    ref = document.referrer ? bare(new URL(document.referrer).hostname) : ''
  } catch {
    // Okunamayan kaynak "doğrudan" sayılır.
  }
  if (ref === bare(location.hostname) || !once('ziyaret')) return
  send({
    e: 'ziyaret',
    r: ref.slice(0, 80),
    u: (new URLSearchParams(location.search).get('utm_source') ?? '').slice(0, 40),
    l: location.pathname.startsWith('/en') ? 'en' : 'tr',
  })
}

/** `product`: ürün sayfasının adresi (slug). */
export function countStep(step: Step, product?: string) {
  if (typeof window === 'undefined') return
  const first = once(step)
  const newProduct = !!product && once(`urun:${product}`)
  if (!first && !newProduct) return
  const pageView = step === 'urun' || step === 'odeme_formu'
  if (pageView && location.pathname === landing && isRevisit()) return
  send({ e: 'adim', ...(first && { s: step }), ...(newProduct && { p: product.slice(0, 100) }) })
}
