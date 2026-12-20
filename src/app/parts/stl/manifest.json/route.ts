// Mobil uygulamanın STL manifest'i — Sanity'den canlı üretilir (bkz. src/lib/partsCatalog.server.ts).
// Eskiden public/parts/stl/manifest.json'du; adres aynı kaldı.
import { buildManifest } from '@/lib/partsCatalog.server'

export const revalidate = 300

export async function GET() {
  const manifest = await buildManifest()
  return Response.json(manifest, {
    headers: { 'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=3600' },
  })
}
