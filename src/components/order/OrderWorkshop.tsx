'use client'

import { useEffect, useState } from 'react'
import dynamic from 'next/dynamic'
import { STAGE_CAPTIONS, STAGE_LABELS, stagesFor, type Stage } from '@/lib/orderStages'
import { loadOrderLamp, useOrderProgress } from './useOrderProgress'
import OrderWorkshopSVG from './OrderWorkshopSVG'

// three.js sahnesi yalnızca geniş ekranda yüklenir (telefonda SVG).
const Workshop3D = dynamic(() => import('./OrderWorkshop3D'), { ssr: false, loading: () => null })

function useIsDesktop() {
  const [desk, setDesk] = useState<boolean | null>(null)
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)')
    const sync = () => setDesk(mq.matches)
    sync()
    mq.addEventListener('change', sync)
    return () => mq.removeEventListener('change', sync)
  }, [])
  return desk
}

/**
 * Siparişin atölyedeki yolculuğu: masaüstünde 3B atölye (gerçek lamba),
 * telefonda SVG. Altında istasyon şeridi ve o anki işin kısa açıklaması.
 */
export function OrderWorkshop({
  orderNumber,
  locale,
  demo,
  demoSmart,
}: {
  orderNumber: string | null
  locale: 'tr' | 'en'
  demo?: string | null
  demoSmart?: string | null
}) {
  const tr = locale === 'tr'
  const { data } = useOrderProgress(orderNumber, demo, demoSmart)
  const desktop = useIsDesktop()
  // Akıllı (ESP32) olmayan siparişte "Yazılım" istasyonu yok.
  const stages: Stage[] = data?.stages ?? stagesFor(data?.smart !== false)
  // Ödeme bildirimi gecikse de (pending) sipariş kayıt istasyonunda başlar.
  const stage: Stage = data?.stage && stages.includes(data.stage) ? data.stage : data?.stage === 'firmware' ? 'assembly' : (data?.stage ?? 'received')
  const idx = Math.max(0, stages.indexOf(stage))
  const next = idx < stages.length - 1 ? stages[idx + 1] : null

  // Masaüstü sahnesi siparişteki lambayı store'a yükler.
  const lamp = data?.lamp ?? null
  const lampKey = lamp ? JSON.stringify(lamp) : ''
  useEffect(() => {
    if (!desktop || !lamp) return
    let alive = true
    loadOrderLamp(lamp, () => alive).catch(() => {})
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [desktop, lampKey])

  const label = STAGE_LABELS[stage]
  const ref = orderNumber ?? 'TAB-0000-DEMO'

  return (
    <section aria-label={tr ? 'Sipariş atölyesi' : 'Order workshop'} className="w-full border border-bureau-black">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-bureau-black bg-bureau-surface px-4 py-2.5 font-mono text-[9px] uppercase tracking-[0.2em] text-bureau-muted sm:px-5">
        <span>{tr ? `Form 210 · İş emri · ${ref}` : `Form 210 · Work order · ${ref}`}</span>
        <span className="flex items-center gap-2 text-bureau-amber">
          <span className="relative flex h-1.5 w-1.5">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-bureau-amber opacity-60" />
            <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-bureau-amber" />
          </span>
          {tr ? 'İstasyon' : 'Station'} {String(idx + 1).padStart(2, '0')} · {(tr ? label.tr : label.en).toLocaleUpperCase(locale)}
        </span>
      </div>

      {/* Sahne */}
      <div className="relative h-[230px] overflow-hidden bg-bureau-surface sm:h-[300px] lg:h-[440px]">
        {desktop === true && <Workshop3D stage={stage} stages={stages} tr={tr} />}
        {desktop === false && (
          <div className="h-full w-full px-2 pt-2">
            <OrderWorkshopSVG stage={stage} />
          </div>
        )}
      </div>

      {/* İstasyon şeridi */}
      <ol className={`grid border-t border-bureau-black ${stages.length === 8 ? 'grid-cols-8' : 'grid-cols-7'}`}>
        {stages.map((s, i) => {
          const state = i < idx ? 'past' : i === idx ? 'active' : 'next'
          return (
            <li
              key={s}
              aria-current={state === 'active' ? 'step' : undefined}
              className={`flex flex-col items-center gap-1 border-r border-bureau-rule px-1 py-2 last:border-r-0 ${state === 'active' ? 'bg-bureau-amber/10' : ''}`}
            >
              <span
                className={`flex h-4 w-4 items-center justify-center rounded-full border font-mono text-[8px] ${
                  state === 'past'
                    ? 'border-bureau-black bg-bureau-black text-bureau-white'
                    : state === 'active'
                      ? 'border-bureau-amber bg-bureau-amber text-white'
                      : 'border-bureau-rule text-bureau-subtle'
                }`}
              >
                {state === 'past' ? '✓' : i + 1}
              </span>
              <span
                className={`text-center font-mono text-[7px] uppercase leading-tight tracking-normal sm:text-[9px] sm:tracking-wider ${
                  state === 'active' ? 'text-bureau-amber' : state === 'past' ? 'text-bureau-black' : 'text-bureau-subtle'
                }`}
              >
                {tr ? STAGE_LABELS[s].tr : STAGE_LABELS[s].en}
              </span>
            </li>
          )
        })}
      </ol>

      <p className="border-t border-bureau-rule px-4 py-3 text-[13px] leading-relaxed text-bureau-muted sm:px-5" aria-live="polite">
        {tr ? STAGE_CAPTIONS[stage].tr : STAGE_CAPTIONS[stage].en}
        {data?.nextAt && next && (
          <span className="mt-1 block font-mono text-[10px] uppercase tracking-wider text-bureau-subtle">
            {tr ? 'Sıradaki istasyon' : 'Next station'}: {tr ? STAGE_LABELS[next].tr : STAGE_LABELS[next].en} ·{' '}
            {new Date(data.nextAt).toLocaleString(tr ? 'tr-TR' : 'en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}
          </span>
        )}
        {data?.status === 'pending' && (
          <span className="ml-1 text-bureau-subtle">{tr ? '(Ödeme onayı bekleniyor.)' : '(Awaiting payment confirmation.)'}</span>
        )}
      </p>
    </section>
  )
}
