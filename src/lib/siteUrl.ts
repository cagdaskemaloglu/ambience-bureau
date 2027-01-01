import type { Metadata } from 'next'

/**
 * Sitenin dışarıya verilen kök adresi, sonunda eğik çizgi OLMADAN. Vercel'deki
 * NEXT_PUBLIC_APP_URL "/" ile bitiyor; düz birleştirince site haritasında ve
 * belgelerin QR kodunda "ambiencebureau.com//tr/…" çıkıyordu.
 */
export const SITE_URL = (process.env.NEXT_PUBLIC_APP_URL || 'https://www.ambiencebureau.com').trim().replace(/\/+$/, '')

/** Sayfanın arama sonucundaki başlığı, açıklaması ve TR/EN karşılıkları. `path` dil öneksizdir. */
export function pageMeta(locale: string, path: string, title: string, description?: string): Metadata {
  return {
    title,
    description,
    alternates: {
      canonical: `/${locale}${path}`,
      languages: { tr: `/tr${path}`, en: `/en${path}` },
    },
  }
}
