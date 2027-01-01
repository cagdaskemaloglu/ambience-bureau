'use client'

import { useEffect } from 'react'
import { usePathname } from 'next/navigation'
import { countStep, countVisit } from '@/lib/siteCount'

/** Çerezsiz ziyaret sayacı; ekranda bir şey çizmez (bkz. lib/siteCount.ts). */
export function VisitCounter() {
  const pathname = usePathname()

  useEffect(() => {
    // Tarayıcı sayfayı önden yüklediyse (prerender) gerçekten açılınca say.
    const doc = document as Document & { prerendering?: boolean }
    if (!doc.prerendering) return countVisit()
    doc.addEventListener('prerenderingchange', countVisit, { once: true })
    return () => doc.removeEventListener('prerenderingchange', countVisit)
  }, [])

  useEffect(() => {
    const slug = /^\/(?:tr|en)\/registry\/([^/]+)$/.exec(pathname)?.[1]
    if (slug) countStep('urun', decodeURIComponent(slug))
  }, [pathname])

  return null
}
