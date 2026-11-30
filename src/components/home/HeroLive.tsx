'use client'

import { useEffect, useRef, useState } from 'react'
import dynamic from 'next/dynamic'
import { Link } from '@/i18n/navigation'
import { getLocalizedValue } from '@/lib/sanity'
import { getLampModelsByCollection, getLampPartsByCollection, getProductPresetDesign, type HeroWireframeData } from '@/lib/queries'
import { useConfiguratorStore } from '@/lib/store/configurator'
import type { Collection, LampPart } from '@/types'
import type { RevealPhase } from '@/components/configurator/WireReveal'

// three.js + konfigüratör sahnesi yalnızca geniş ekranda ve tarayıcıda yüklenir.
const Canvas = dynamic(() => import('@/components/configurator/ConfiguratorCanvas').then((m) => m.ConfiguratorCanvas), {
  ssr: false,
  loading: () => null,
})

/** Model tel kafes olarak bu kadar görünür (yüklendikten sonra). */
const WIRE_MS = 5500
/** Malzemeli görüntü bu kadar kalır (açılış dahil), sonra model değişir. */
const MATERIAL_MS = 2500
/** Geçiş: malzeme tepeden silinir, tel kafes söner (WireReveal 'out'). */
const OUT_MS = 650
/** Malzemeye geçmeden bu kadar önce tel kafes sabit parlaklığa geçer. */
const STEADY_MS = 1000

type Phase = 'loading' | 'wire' | 'material' | 'out'

/**
 * Anasayfa ilk ekranının CANLI 3B görüntüleyicisi — konfigüratörün sahnesi
 * (malzeme, ışık, oda, header açısı) ile aynı. Ürünler sırayla:
 *   1) yüklenir ve TEL KAFES olarak çizilir (WireReveal "hidden"),
 *   2) değişimden MATERIAL_MS önce alttan üste malzemeye açılır ("reveal"),
 *   3) sıradaki ürüne geçilir; döngü yeniden tel kafesle başlar.
 * Görüntüleyici konfigüratör store'unu kullanır. Özel Tahsis seçilince
 * (focus) döngü durur ve store'u stüdyo doldurur: bu sahne o sırada stüdyonun
 * yüklediği modeli tel kafes olarak gösterir; stüdyo hazır olunca üstte açılır.
 */
export function HeroLive({
  items: allItems,
  collections,
  locale,
  focused,
  active = true,
  onItem,
}: {
  items: HeroWireframeData[]
  collections: Collection[]
  locale: string
  /** Özel Tahsis açılıyor/açık: döngü durur, store'a stüdyo yazar. */
  focused: boolean
  /** false: üstte stüdyo açık — çizim durur. */
  active?: boolean
  onItem?: (item: HeroWireframeData) => void
}) {
  const tr = locale === 'tr'
  // Yalnızca konfigüratör koleksiyonu bilinen nesneler (malzemesi yüklenebilir).
  const items = allItems.filter((x) => x.collectionKey && collections.some((c) => c.key?.current === x.collectionKey))
  const [enabled, setEnabled] = useState(false)
  const [animate, setAnimate] = useState(true)
  const [idx, setIdx] = useState(0)
  const [phase, setPhase] = useState<Phase>('loading')
  const [steady, setSteady] = useState(false)
  const token = useRef(0)
  // "Model çiziliyor" yalnızca ilk yüklemede (geçişlerde sahne boş kalmasın diye yazı çıkmaz).
  const [shownOnce, setShownOnce] = useState(false)
  useEffect(() => {
    if (phase === 'wire') setShownOnce(true)
  }, [phase])
  const data = items[idx] ?? null

  // Geniş ekran + sayfa etkileşime hazır olunca başla.
  useEffect(() => {
    const wide = window.matchMedia('(min-width: 1024px)')
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
    setAnimate(!motion.matches)
    const start = () => setEnabled(wide.matches)
    const hasIdle = typeof window.requestIdleCallback === 'function'
    const idle = hasIdle ? window.requestIdleCallback(start, { timeout: 2000 }) : window.setTimeout(start, 1000)
    const sync = () => setEnabled(wide.matches)
    wide.addEventListener('change', sync)
    return () => {
      if (hasIdle) window.cancelIdleCallback(idle)
      else window.clearTimeout(idle)
      wide.removeEventListener('change', sync)
    }
  }, [])

  const onItemRef = useRef(onItem)
  onItemRef.current = onItem
  useEffect(() => {
    if (data && !focused) onItemRef.current?.(data)
  }, [data, focused])

  // Döngü: yükle → tel kafes → malzeme → sıradaki.
  useEffect(() => {
    if (!enabled || focused || !active || !data) return
    const my = ++token.current
    const alive = () => token.current === my
    const timers: number[] = []
    // Önceki model 'out' ile gizlendi; yenisi yüklenene dek sahnede yalnız oda.
    setPhase('loading')
    setSteady(false)
    let unsub: (() => void) | null = null

    loadItem(data, collections)
      .then(() => {
        if (!alive()) return
        // Ölçüldüğünde (model sahnede) tel kafes süresi başlar.
        const onMeasured = () => {
          setPhase('wire')
          if (items.length < 2 || !animate) return
          // Sıradakinin dosyalarını önceden ısıt (tarayıcı önbelleği).
          const next = items[(idx + 1) % items.length]
          next?.parts.forEach((p) => p.url && fetch(p.url).catch(() => {}))
          // Malzemeye geçmeden 1 sn önce tel kafes sabitlenir (nefes alma durur).
          timers.push(window.setTimeout(() => alive() && setSteady(true), Math.max(0, WIRE_MS - STEADY_MS)))
          timers.push(window.setTimeout(() => alive() && setPhase('material'), WIRE_MS))
          timers.push(window.setTimeout(() => alive() && setPhase('out'), WIRE_MS + MATERIAL_MS))
          timers.push(window.setTimeout(() => alive() && setIdx((i) => (i + 1) % items.length), WIRE_MS + MATERIAL_MS + OUT_MS))
        }
        const ready = () => {
          const s = useConfiguratorStore.getState()
          return s.collectionKey === data.collectionKey && s.stackTotalHeight > 0
        }
        if (ready()) onMeasured()
        else {
          unsub = useConfiguratorStore.subscribe(() => {
            if (!alive() || !ready()) return
            unsub?.()
            unsub = null
            onMeasured()
          })
          // Ölçü gelmezse sıradakine geç (bozuk dosya döngüyü kilitlemesin).
          timers.push(window.setTimeout(() => {
            if (alive() && !ready() && items.length > 1) setIdx((i) => (i + 1) % items.length)
          }, 15000))
        }
      })
      .catch(() => {
        if (alive() && items.length > 1) timers.push(window.setTimeout(() => setIdx((i) => (i + 1) % items.length), 1500))
      })

    return () => {
      token.current++
      timers.forEach((t) => window.clearTimeout(t))
      unsub?.()
    }
    // items/collections içerikleri sabit (sunucudan); idx ile değişim yeterli.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, focused, active, idx, animate])

  // Stüdyo açılırken: store'u stüdyo dolduruyor, sahne tel kafeste kalır.
  const reveal: RevealPhase = focused ? 'hidden' : phase === 'material' ? 'reveal' : phase === 'out' ? 'out' : 'hidden'

  if (!data) return null
  const name = getLocalizedValue(data.name, locale, '') ?? ''
  // Künye de modelle birlikte söner/belirir.
  const fade = { opacity: focused || phase === 'out' || phase === 'loading' ? 0 : 1, transition: 'opacity 400ms ease-out' }

  return (
    <div className="absolute inset-0 hidden lg:block">
      <div className="absolute inset-0" style={{ background: 'linear-gradient(to bottom, #060912, #1b2a4a)' }}>
        {enabled && <Canvas showHud={false} reveal={reveal} annotations={false} zoomable={false} paused={!active} steadyWire={steady || phase === 'material'} />}
      </div>
      <div aria-hidden="true" className="studio-vignette pointer-events-none absolute inset-0" />

      {enabled && phase === 'loading' && !focused && !shownOnce && (
        <span className="pointer-events-none absolute inset-0 flex items-center justify-center font-mono text-[10px] uppercase tracking-widest text-bureau-wire/60">
          {tr ? 'Model çiziliyor…' : 'Drafting model…'}
        </span>
      )}

      {/* Künye — sahnenin altında, footer'ın üstünde */}
      <div className="pointer-events-none absolute bottom-[94px] left-[55%] flex w-[min(560px,38%)] -translate-x-1/2 items-center justify-between gap-3 whitespace-nowrap font-mono text-[9.5px] uppercase tracking-widest text-bureau-wire/80" style={fade}>
        <span>
          {phase === 'material' ? (tr ? 'Malzeme' : 'Material') : tr ? 'Tel kafes' : 'Wireframe'}
          {data.tag ? ` · ${tr ? data.tag : data.tag.replace('SINIF', 'CLASS')}` : ''}
        </span>
        <span className="hidden tabular-nums xl:inline">
          {items.length > 1 ? `${String(idx + 1).padStart(2, '0')}/${String(items.length).padStart(2, '0')}` : ''}
        </span>
      </div>
      <div className="absolute bottom-[56px] left-[55%] z-20 flex w-[min(560px,38%)] -translate-x-1/2 items-end justify-between gap-3 whitespace-nowrap py-4" style={fade}>
        <span className="truncate font-mono text-[10px] uppercase tracking-wider text-bureau-black/85">{name}</span>
        <Link
          href={data.href}
          className="focus-bureau flex-shrink-0 font-mono text-[10px] uppercase tracking-wider text-bureau-amber no-underline hover:underline"
        >
          {data.kind === 'placed' ? (tr ? 'Tasarla →' : 'Design →') : tr ? 'Kaydı aç →' : 'Open record →'}
        </Link>
      </div>
    </div>
  )
}

/** Nesneyi konfigüratör store'una yükler: ürün → kayıtlı dizilim, model → o model. */
async function loadItem(item: HeroWireframeData, collections: Collection[]) {
  const key = item.collectionKey as string
  const col = collections.find((c) => c.key?.current === key)
  const fees = {
    baseTRY: col?.hardwareBaseFeeTRY,
    baseUSD: col?.hardwareBaseFeeUSD,
    iotTRY: col?.iotFeeTRY,
    iotUSD: col?.iotFeeUSD,
  }
  const limits = { min: col?.minBodyLayers, max: col?.maxBodyLayers }
  const store = useConfiguratorStore.getState()

  if (col?.layoutMode === 'model') {
    const models = await getLampModelsByCollection(key)
    store.setCollection(key, [], fees, limits, { mode: 'model', hangFromCeiling: col.hangFromCeiling, models })
    const id = item.slug.startsWith('model:') ? item.slug.slice(6) : models[0]?.modelId
    if (id) useConfiguratorStore.getState().selectModel(id)
    return
  }

  const parts: LampPart[] = await getLampPartsByCollection(key)
  const preset = item.slug.startsWith('model:') ? null : await getProductPresetDesign(item.slug)
  if (preset && preset.collectionKey === key) {
    store.loadPreset(key, parts, fees, preset.parts, limits, { mode: col?.layoutMode, hangFromCeiling: col?.hangFromCeiling })
  } else {
    store.setCollection(key, parts, fees, limits, { mode: col?.layoutMode, hangFromCeiling: col?.hangFromCeiling })
  }
}
