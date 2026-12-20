/**
 * src/lib/partsCatalog.server.ts
 *
 * Mobil uygulamanın (ESPTest, services/stlCache.ts) indirdiği STL kataloğu.
 * TEK KAYNAK Sanity'deki Lamp Part belgeleridir: Part ID = lambaya yazılan
 * parça anahtarı = uygulamanın aradığı STL adı. Parçayı Sanity'ye yüklemek
 * yeterli; public/parts/stl'e ayrıca kopyalamak GEREKMEZ.
 *
 *   /parts/stl/manifest.json        → { folders, files: { <id>: "catalog/<id>.stl" } }
 *   /parts/stl/catalog/<id>.stl     → 302 → Sanity CDN'deki dosya
 *
 * Kurala uymayan Part ID'ler (bkz. partKey.ts) ve STL olmayan dosyalar
 * kataloğa girmez. public/parts/stl altındaki eski kopyalar
 * (stlRepoManifest.json) Sanity'de olmayan anahtarlar için yedek kalır.
 */
import { sanityClient } from './sanity'
import { partIdProblem } from './partKey'
import repoManifest from './stlRepoManifest.json'

export const CATALOG_FOLDER = 'catalog'

export type CatalogPart = { key: string; url: string; size: number }

/** Kataloğa girebilen (geçerli ID + STL dosyası) yayınlanmış parçalar. */
export async function getCatalogParts(): Promise<CatalogPart[]> {
  const rows = await sanityClient.fetch<Array<{ key?: string; url?: string; ext?: string; size?: number }>>(
    `*[_type == "lampPart" && !(_id in path("drafts.**")) && defined(modelFile.asset)]{
      "key": partId.current,
      "url": modelFile.asset->url,
      "ext": modelFile.asset->extension,
      "size": modelFile.asset->size
    }`,
    {},
    { next: { revalidate: 300 } },
  )
  const seen = new Set<string>()
  const out: CatalogPart[] = []
  for (const r of rows ?? []) {
    if (!r.key || !r.url || partIdProblem(r.key)) continue
    if ((r.ext ?? '').toLowerCase() !== 'stl') continue
    if (seen.has(r.key)) continue // slug zaten benzersiz; yine de çift kayıt kataloğu bozmasın
    seen.add(r.key)
    out.push({ key: r.key, url: r.url, size: r.size ?? 0 })
  }
  return out
}

/** Uygulamanın okuduğu manifest: Sanity kataloğu + (Sanity'de olmayan) eski repo kopyaları. */
export async function buildManifest(): Promise<{ folders: string[]; files: Record<string, string> }> {
  const files: Record<string, string> = { ...(repoManifest.files as Record<string, string>) }
  const folders = [...repoManifest.folders]
  try {
    const parts = await getCatalogParts()
    for (const p of parts) files[p.key] = `${CATALOG_FOLDER}/${p.key}.stl` // Sanity kazanır
    folders.push(CATALOG_FOLDER)
  } catch (e) {
    // Sanity'ye ulaşılamazsa uygulama yine eski kopyaları bulsun
    console.error('[parts/stl] Sanity kataloğu alınamadı:', e)
  }
  return { folders, files }
}

export async function getCatalogPartUrl(key: string): Promise<string | null> {
  if (partIdProblem(key)) return null
  const parts = await getCatalogParts()
  return parts.find((p) => p.key === key)?.url ?? null
}
