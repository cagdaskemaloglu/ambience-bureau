'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import dynamic from 'next/dynamic'
import Image from 'next/image'
import { useLocale } from 'next-intl'
import { useTheme } from '@/components/theme/ThemeProvider'
import { urlFor } from '@/lib/sanity'
import type { HeroWireframeData } from '@/lib/queries'
import type { SanityImage } from '@/types'

const Scene = dynamic(() => import('@/components/home/HeroWireframeScene'), { ssr: false })

/**
 * Ürün sayfasının görsel alanı. Sayfa HER temada ilk görselle açılır; 3B tel
 * kafes çizim küçük resimlerin sonundaki "3B" karesindedir ve kodu ancak o
 * kareye basılınca iner. Görseller yana kaydırılır (telefonda parmakla).
 * Parça dizilimi kayıtlı olmayan üründe 3B karesi çıkmaz.
 */
export function ProductViewer({
  images,
  fallbackAlt,
  wireframe,
}: {
  images?: SanityImage[]
  fallbackAlt: string
  wireframe: HeroWireframeData | null
}) {
  const tr = useLocale() === 'tr'
  const { theme } = useTheme()
  const shots = (images ?? []).filter((img) => img?.asset)
  const track = useRef<HTMLDivElement>(null)
  const [index, setIndex] = useState(0)
  const [wire, setWire] = useState(shots.length === 0 && !!wireframe)
  const [ready, setReady] = useState(false)
  const [animate, setAnimate] = useState(true)
  const onReady = useCallback(() => setReady(true), [])

  useEffect(() => {
    setAnimate(!window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  }, [])

  function onScroll() {
    const el = track.current
    if (!el || el.clientWidth === 0) return
    setIndex(Math.min(shots.length - 1, Math.max(0, Math.round(el.scrollLeft / el.clientWidth))))
  }

  function show(i: number) {
    const el = track.current
    // 3B'den dönerken görsel kaymadan, doğrudan yerinde açılır.
    el?.scrollTo({ left: i * el.clientWidth, behavior: animate && !wire ? 'smooth' : 'auto' })
    setWire(false)
    setIndex(i)
  }

  const thumb = (active: boolean) =>
    `focus-bureau relative aspect-[4/5] w-16 flex-none overflow-hidden border bg-bureau-surface transition-colors ${
      active ? 'border-bureau-amber' : 'border-bureau-rule hover:border-bureau-black'
    }`

  if (shots.length === 0 && !wireframe) {
    return (
      <div className="flex aspect-[4/5] items-center justify-center bg-bureau-surface">
        <span className="text-[13px] text-bureau-muted">{tr ? 'Görsel henüz eklenmedi.' : 'No image yet.'}</span>
      </div>
    )
  }

  return (
    <div className="md:mx-auto md:max-w-[480px] md:pt-9 lg:max-w-none lg:pt-0">
      {/* Oran, ürün adı (telefonda) ve küçük resimler (geniş ekranda) ilk
          ekranda görünsün diye sınırlı; 3:4 görsellerde lamba kesilmez. */}
      <div className="relative aspect-[8/9] w-full overflow-hidden bg-bureau-surface md:aspect-[4/5] lg:max-h-[calc(100dvh-312px)] lg:min-h-[400px] lg:border lg:border-bureau-rule">
        {shots.length > 0 && (
          <div
            ref={track}
            onScroll={onScroll}
            role="group"
            aria-label={tr ? 'Ürün görselleri' : 'Product images'}
            aria-hidden={wire}
            className="flex h-full snap-x snap-mandatory overflow-x-auto overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            {shots.map((img, i) => (
              <div key={img.asset._id} className="relative h-full w-full flex-none snap-center">
                <Image
                  src={urlFor(img).width(1400).fit('max').auto('format').url()}
                  alt={img.alt ?? (i === 0 ? fallbackAlt : `${fallbackAlt}, ${i + 1}`)}
                  fill
                  sizes="(min-width: 1024px) 42vw, 100vw"
                  className="object-cover"
                  placeholder={img.asset.metadata?.lqip ? 'blur' : 'empty'}
                  blurDataURL={img.asset.metadata?.lqip}
                  priority={i === 0}
                />
              </div>
            ))}
          </div>
        )}

        {wire && wireframe && (
          <div className="wire-stage absolute inset-0">
            <Scene item={wireframe} tone={theme === 'dark' ? 'night' : 'paper'} running animate={animate} onReady={onReady} />
            {!ready && (
              <span className="pointer-events-none absolute inset-0 flex items-center justify-center text-[13px] text-bureau-wire">
                {tr ? '3B çizim hazırlanıyor…' : 'Preparing the 3D drawing…'}
              </span>
            )}
          </div>
        )}
      </div>

      {shots.length + (wireframe ? 1 : 0) > 1 && (
        <div className="flex gap-2 overflow-x-auto px-5 pt-3 md:px-0">
          {shots.map((img, i) => (
            <button
              key={img.asset._id}
              type="button"
              onClick={() => show(i)}
              aria-label={tr ? `Görsel ${i + 1}, toplam ${shots.length}` : `Image ${i + 1} of ${shots.length}`}
              aria-pressed={!wire && i === index}
              className={thumb(!wire && i === index)}
            >
              <Image src={urlFor(img).width(160).fit('max').auto('format').url()} alt="" fill sizes="64px" className="object-cover" />
            </button>
          ))}
          {wireframe && (
            <button
              type="button"
              onClick={() => setWire(true)}
              aria-label={tr ? '3B çizimi göster' : 'Show the 3D drawing'}
              aria-pressed={wire}
              className={`${thumb(wire)} flex flex-col items-center justify-center gap-1 text-bureau-wire`}
            >
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" aria-hidden="true">
                <path d="M12 2.5 20.5 7v10L12 21.5 3.5 17V7L12 2.5ZM3.5 7l8.5 4.6L20.5 7M12 11.6v9.9" />
              </svg>
              <span className="text-[11px] font-medium">{tr ? '3B' : '3D'}</span>
            </button>
          )}
        </div>
      )}
    </div>
  )
}
