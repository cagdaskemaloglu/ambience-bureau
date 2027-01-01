import { createSupabaseAdminClient } from '@/lib/supabase/server'
import { getAllProductSlugs } from '@/lib/queries'
import { statRows } from '@/lib/siteCountServer'

/**
 * Çerezsiz ziyaret sayacı. Yalnızca günlük toplamları artırır; IP, tarayıcı
 * bilgisi ya da kimlik KAYDEDİLMEZ (ülke ve cihaz türü başlıktan okunup toplama
 * eklenir). Yanıt her zaman 204: sayaç bozulsa da site etkilenmez.
 */
export async function POST(request: Request) {
  const done = new Response(null, { status: 204 })
  // Önizleme dağıtımları canlı sayıları kirletmesin.
  if (process.env.VERCEL_ENV && process.env.VERCEL_ENV !== 'production') return done
  try {
    const origin = request.headers.get('origin')
    if (!origin || new URL(origin).host !== request.headers.get('host')) return done
    const raw = await request.text()
    const slugs = raw.includes('"p"') ? (await getAllProductSlugs()).map((p) => p.slug.current) : []
    const rows = statRows(
      raw,
      { ua: request.headers.get('user-agent') ?? '', country: request.headers.get('x-vercel-ip-country') ?? '' },
      slugs
    )
    if (rows.length === 0) return done
    const { error } = await (createSupabaseAdminClient() as any).rpc('count_site', { p_rows: rows })
    if (error) console.error('[sayac]', error.message)
  } catch (error) {
    console.error('[sayac]', error)
  }
  return done
}
