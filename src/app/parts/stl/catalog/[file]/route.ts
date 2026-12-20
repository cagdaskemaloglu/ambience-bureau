// /parts/stl/catalog/<partId>.stl → Sanity CDN'deki STL'e yönlendirir.
// Mobil uygulama (expo-file-system downloadAsync) yönlendirmeyi izler.
import { getCatalogPartUrl } from '@/lib/partsCatalog.server'

export const revalidate = 300

export async function GET(_req: Request, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params
  const key = file.endsWith('.stl') ? file.slice(0, -4) : ''
  const url = key ? await getCatalogPartUrl(key) : null
  if (!url) return new Response('not found', { status: 404, headers: { 'Content-Type': 'text/plain' } })
  return new Response(null, {
    status: 302,
    headers: { Location: url, 'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=3600' },
  })
}
