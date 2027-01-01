import type { MetadataRoute } from 'next'
import { getAllPostSlugs, getAllProductSlugs } from '@/lib/queries'
import { SITE_URL } from '@/lib/siteUrl'

const LOCALES = ['tr', 'en'] as const

function entriesFor(
  path: string,
  lastModified?: Date,
  priority = 0.7
): MetadataRoute.Sitemap {
  const languages = Object.fromEntries(LOCALES.map((l) => [l, `${SITE_URL}/${l}${path}`]))
  return LOCALES.map((locale) => ({
    url: `${SITE_URL}/${locale}${path}`,
    lastModified,
    changeFrequency: priority >= 0.9 ? 'daily' : priority >= 0.6 ? 'weekly' : 'monthly',
    priority,
    alternates: { languages },
  }))
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  // Yalnızca gerçek sayfalar: /custom-registry anasayfaya yönlendirdiği için yok.
  const staticPaths: Array<{ path: string; priority: number }> = [
    { path: '', priority: 1 },
    { path: '/registry', priority: 0.9 },
    { path: '/bureau', priority: 0.5 },
    { path: '/control-protocol', priority: 0.3 },
    { path: '/become-bureau-hub', priority: 0.3 },
    { path: '/become-bureau-creator', priority: 0.3 },
    { path: '/legal', priority: 0.3 },
    { path: '/shipping-returns', priority: 0.3 },
    { path: '/distance-sales-agreement', priority: 0.3 },
    { path: '/privacy-policy', priority: 0.3 },
    { path: '/terms-of-use', priority: 0.3 },
  ]

  const entries: MetadataRoute.Sitemap = staticPaths.flatMap((p) =>
    entriesFor(p.path, undefined, p.priority)
  )

  // Ürün detay sayfaları — Sanity'den dinamik olarak çekiliyor.
  // Bu sorgu zaten queries.ts'te vardı (getAllProductSlugs), sadece
  // hiçbir yerden çağrılmıyordu.
  try {
    const products = await getAllProductSlugs()
    for (const p of products ?? []) {
      if (!p.slug?.current) continue
      entries.push(
        ...entriesFor(
          `/registry/${p.slug.current}`,
          p._updatedAt ? new Date(p._updatedAt) : undefined,
          0.8
        )
      )
    }
  } catch (err) {
    console.error('[sitemap] Ürün slug\'ları alınamadı:', err)
  }

  // Arşiv, içinde yazı varken listelenir; boş sayfa Google'a gönderilmez.
  try {
    const posts = (await getAllPostSlugs())?.filter((p) => p.slug?.current) ?? []
    if (posts.length) entries.push(...entriesFor('/archive', undefined, 0.5))
    for (const p of posts) {
      entries.push(...entriesFor(`/archive/${p.slug.current}`, new Date(p._updatedAt), 0.5))
    }
  } catch (err) {
    console.error('[sitemap] Arşiv yazıları alınamadı:', err)
  }

  return entries
}