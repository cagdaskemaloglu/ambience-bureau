'use client'

import { useEffect, useRef, useState } from 'react'
import dynamic from 'next/dynamic'
import { Link } from '@/i18n/navigation'
import { getLocalizedValue } from '@/lib/sanity'
import { getConfiguratorData, getLampPartsByCollection, getProductPresetDesign, type HeroWireframeData } from '@/lib/queries'
import { useConfiguratorStore } from '@/lib/store/configurator'
import type { Collection, LampPart } from '@/types'
import type { RevealPhase } from '@/components/configurator/WireReveal'
import { StudioLoadBar } from '@/components/configurator/StudioLoadBar'

// three.js + konfigüratör sahnesi yalnızca geniş ekranda ve tarayıcıda yüklenir.
const Canvas = dynamic(() => import('@/components/configurator/ConfiguratorCanvas').then((m) => m.ConfiguratorCanvas), {
  ssr: false,
  loading: () => null,
})

/** Model tel kafes olarak bu kadar görünür (yüklendikten sonra). */
const WIRE_MS = 4500
/** Malzemeli görüntü bu kadar kalır (açılış dahil), sonra model değişir. */
const MATERIAL_MS = 2500
/** Geçiş: malzeme tepeden silinir, tel kafes söner (WireReveal 'out'). */
const OUT_MS = 650
/** Malzemeye geçmeden bu kadar önce tel kafes sabit parlaklığa geçer. */
const STEADY_MS = 1000
/** Önizlemede tel kafes süresi (hızlı geri bildirim). */
const WIRE_PREVIEW_MS = 1250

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
  away = false,
  onItem,
  onDesign,
  onScene,
  variant = 'desktop',
  preview = null,
}: {
  items: HeroWireframeData[]
  collections: Collection[]
  locale: string
  /** Özel Tahsis açılıyor/açık: döngü durur, store'a stüdyo yazar. */
  focused: boolean
  /** false: üstte stüdyo açık — çizim durur. */
  active?: boolean
  /** Sayfa ilk ekranın altına kaydırıldı: sahne durur ve gizlenir; geri
   *  dönülünce yükleme çubuğuyla yeniden başlar (kaydırma takılmasın). */
  away?: boolean
  onItem?: (item: HeroWireframeData) => void
  /** "Tasarla": nesneyi stüdyoda aç (ürün → kayıtlı dizilimi, model → o model). */
  onDesign?: (item: HeroWireframeData) => void
  /** Bir nesne sahnede çizildi (telefonda açılış fotoğrafı bunun üzerine söner). */
  onScene?: () => void
  /** desktop: ilk ekranın tamamı (mutlak); mobile: akış içindeki kutu (uygulama görünümü). */
  variant?: 'desktop' | 'mobile'
  /** Özel Tahsis listesinde üzerine gelinen koleksiyon: onun (önbellekteki)
   *  rastgele bir ürünü gösterilir ve döngü onda durur. */
  preview?: string | null
}) {
  const tr = locale === 'tr'
  // Yalnızca konfigüratör koleksiyonu bilinen nesneler (malzemesi yüklenebilir).
  const items = allItems.filter((x) => x.collectionKey && collections.some((c) => c.key?.current === x.collectionKey))
  const [enabled, setEnabled] = useState(false)
  const [animate, setAnimate] = useState(true)
  const [idx, setIdx] = useState(0)
  const [phase, setPhase] = useState<Phase>('loading')
  const [steady, setSteady] = useState(false)
  // Sahne çalışıyor mu (stüdyo kapalı ve ilk ekran görünür).
  const running = active && !away
  // Yükleme çubuğu: ilk açılışta ve ilk ekrana geri dönünce (döngü içi
  // geçişlerde değil). 'done' kısa süre görünüp söner.
  const [bar, setBar] = useState<'idle' | 'loading' | 'done'>('idle')
  const barPending = useRef(true)
  useEffect(() => {
    if (!running) barPending.current = true
  }, [running])
  const token = useRef(0)
  const data = items[idx] ?? null
  // Önizlenen koleksiyonun bir ürünü sahnedeyse döngü orada bekler.
  const holding = !!preview && data?.collectionKey === preview
  useEffect(() => {
    if (!preview) return
    const pool = items.map((x, i) => ({ x, i })).filter(({ x }) => x.collectionKey === preview)
    if (pool.length === 0) return
    if (items[idx]?.collectionKey === preview) return
    const next = pool[Math.floor(Math.random() * pool.length)].i
    // Önce mevcut ürün normal geçişle söner ('out'), sonra yenisi gelir —
    // eski ürünün tel kafesi bir an geri belirmesin.
    token.current++
    setPhase('out')
    const t = window.setTimeout(() => setIdx(next), OUT_MS)
    return () => window.clearTimeout(t)
    // items sunucudan sabit; yalnızca önizleme değişince.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preview])

  // Sayfa etkileşime hazır olunca başla (masaüstünde ve telefonda).
  const mobile = variant === 'mobile'
  useEffect(() => {
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
    setAnimate(!motion.matches)
    const start = () => setEnabled(true)
    const hasIdle = typeof window.requestIdleCallback === 'function'
    const idle = hasIdle ? window.requestIdleCallback(start, { timeout: 2000 }) : window.setTimeout(start, 1000)
    return () => {
      if (hasIdle) window.cancelIdleCallback(idle)
      else window.clearTimeout(idle)
    }
  }, [])

  const onItemRef = useRef(onItem)
  onItemRef.current = onItem
  useEffect(() => {
    if (data && !focused) onItemRef.current?.(data)
  }, [data, focused])

  const onSceneRef = useRef(onScene)
  onSceneRef.current = onScene

  // Döngü: yükle → tel kafes → malzeme → sıradaki.
  useEffect(() => {
    if (!enabled || focused || !running || !data) return
    if (barPending.current) setBar('loading')
    const my = ++token.current
    const alive = () => token.current === my
    const timers: number[] = []
    // Önceki model 'out' ile gizlendi; yenisi yüklenene dek sahnede yalnız oda.
    setPhase('loading')
    setSteady(false)
    let unsub: (() => void) | null = null

    loadItem(data, collections, alive)
      .then(() => {
        if (!alive()) return
        // Ölçüldüğünde (model sahnede) tel kafes süresi başlar.
        const onMeasured = () => {
          setPhase('wire')
          onSceneRef.current?.()
          if (barPending.current) {
            barPending.current = false
            setBar('done')
            timers.push(window.setTimeout(() => alive() && setBar('idle'), 450))
          }
          // Önizleme (koleksiyon listesinde üzerine gelindi): kısa tel kafes,
          // sonra malzemede KALIR — döngü ilerlemez.
          if (holding) {
            timers.push(window.setTimeout(() => alive() && setSteady(true), Math.max(0, WIRE_PREVIEW_MS - STEADY_MS)))
            timers.push(window.setTimeout(() => alive() && setPhase('material'), WIRE_PREVIEW_MS))
            return
          }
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
          const wantModel = data.slug.startsWith('model:') ? data.slug.slice(6) : null
          return s.collectionKey === data.collectionKey && (!wantModel || s.modelId === wantModel) && s.stackTotalHeight > 0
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
  }, [enabled, focused, running, idx, animate, holding])

  // Stüdyo açılırken: store'u stüdyo dolduruyor, sahne tel kafeste kalır.
  const reveal: RevealPhase = focused ? 'hidden' : phase === 'material' ? 'reveal' : phase === 'out' ? 'out' : 'hidden'

  if (!data) return null
  const name = getLocalizedValue(data.name, locale, '') ?? ''
  // Künye de modelle birlikte söner/belirir.
  const fade = { opacity: focused || phase === 'out' || phase === 'loading' ? 0 : 1, transition: 'opacity 400ms ease-out' }

  return (
    <div className={mobile ? 'relative h-full w-full overflow-hidden' : 'absolute inset-0'}>
      <div className="absolute inset-0" style={{ background: 'linear-gradient(to bottom, #060912, #1b2a4a)' }}>
        {/* Uzaktayken sahne çizilmez ve gizlenir; dönüşte yükleme çubuğuyla gelir. */}
        <div className="absolute inset-0 transition-opacity duration-300 ease-out" style={{ opacity: away ? 0 : 1 }}>
          {enabled && (
            <Canvas
              showHud={false}
              reveal={reveal}
              annotations={false}
              // Vitrin sahnesi: parça kartı stüdyonun kendi sahnesinde açılır.
              partCard={false}
              // Masaüstünde tekerlekle yakınlaşma açık (kılavuzda gösterilir).
              zoomable={!mobile}
              paused={!running}
              steadyWire={steady || phase === 'material'}
              // Telefonda dokunuş sayfayı kaydırsın; kadraj kutuya göre.
              interactive={!mobile}
              framePad={mobile ? { top: 14, bottom: 52 } : undefined}
            />
          )}
        </div>
      </div>
      <div aria-hidden="true" className="studio-vignette pointer-events-none absolute inset-0" />

      {enabled && !focused && bar !== 'idle' && (
        <StudioLoadBar stage={bar} tr={tr} className={mobile ? 'absolute inset-x-4 top-3 z-30' : 'absolute left-1/2 top-6 z-30 w-[min(360px,28%)] -translate-x-1/2'} />
      )}

      {/* Künye — sahnenin altında, footer'ın üstünde. Tek blok, geniş: solda
          künye + ad alt alta, sağda sayaç + "Tasarla" yan yana (üst üste binmez). */}
      <div
        className={
          mobile
            ? 'absolute inset-x-4 bottom-2 z-20 flex items-end justify-between gap-3 whitespace-nowrap py-2'
            : 'absolute bottom-[64px] left-1/2 z-20 flex w-[min(1280px,86%)] -translate-x-1/2 items-end justify-between gap-8 whitespace-nowrap'
        }
        style={fade}
      >
        <span className="flex min-w-0 flex-col gap-1.5">
          {!mobile && (
            <span className="truncate font-mono text-[9.5px] uppercase tracking-widest text-bureau-wire/80">
              {phase === 'material' ? (tr ? 'Malzeme' : 'Material') : tr ? 'Tel kafes' : 'Wireframe'}
              {data.tag ? ` · ${tr ? data.tag : data.tag.replace('SINIF', 'CLASS')}` : ''}
            </span>
          )}
          <span className="truncate font-mono text-[11px] uppercase tracking-wider text-bureau-black/85">{name}</span>
        </span>
        <span className="flex flex-shrink-0 items-center gap-4">
          {!mobile && items.length > 1 && (
            <span className="font-mono text-[9.5px] tabular-nums tracking-widest text-bureau-wire/80">
              {String(idx + 1).padStart(2, '0')}/{String(items.length).padStart(2, '0')}
            </span>
          )}
          {/* Her ürün için: aynı sayfada stüdyoyu açar (ayrı kayıt sayfasına gitmez). */}
          {onDesign ? (
            <button
              type="button"
              onClick={() => onDesign(data)}
              // Telefonda ikinci amber dolgu yok: birincil eylem hemen alttaki "Kendi lambanı tasarla".
              className={
                mobile
                  ? 'focus-bureau -my-2 py-2 font-mono text-[12px] font-semibold uppercase tracking-wider text-bureau-amber'
                  : 'focus-bureau bg-bureau-amber px-4 py-2 font-mono text-[12px] font-semibold uppercase tracking-[0.14em] text-white shadow-[0_0_18px_rgb(var(--bureau-amber)/0.45)] transition-[filter,box-shadow] hover:shadow-[0_0_26px_rgb(var(--bureau-amber)/0.7)] hover:brightness-110'
              }
            >
              {tr ? 'Tasarla →' : 'Design →'}
            </button>
          ) : (
            <Link href={data.href} className="focus-bureau font-mono text-[11.5px] font-semibold uppercase tracking-wider text-bureau-amber no-underline hover:underline">
              {tr ? 'Tasarla →' : 'Design →'}
            </Link>
          )}
        </span>
      </div>
    </div>
  )
}

/**
 * Nesneyi konfigüratör store'una yükler: ürün → kayıtlı dizilim, model → o model.
 * alive(): bu yükleme hâlâ geçerli mi — hızlı gezinmede (koleksiyon listesinde
 * üzerine gelme) geç dönen eski bir istek, yenisinin yerine store'a yazmasın;
 * yazarsa sahnede iki ürünün parçaları karışıyordu.
 */
async function loadItem(item: HeroWireframeData, collections: Collection[], alive: () => boolean) {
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

  if (col?.layoutMode === 'model' || col?.layoutMode === 'modular') {
    const { models, modules } = await getConfiguratorData(key, col.layoutMode)
    if (!alive()) return
    store.setCollection(key, [], fees, limits, { mode: col.layoutMode, hangFromCeiling: col.hangFromCeiling, models, modules })
    const id = item.slug.startsWith('model:') ? item.slug.slice(6) : models?.[0]?.modelId
    if (id) useConfiguratorStore.getState().selectModel(id)
    return
  }

  const parts: LampPart[] = await getLampPartsByCollection(key)
  const preset = item.slug.startsWith('model:') ? null : await getProductPresetDesign(item.slug)
  if (!alive()) return
  if (preset && preset.collectionKey === key) {
    store.loadPreset(key, parts, fees, preset.parts, limits, { mode: col?.layoutMode, hangFromCeiling: col?.hangFromCeiling })
  } else {
    store.setCollection(key, parts, fees, limits, { mode: col?.layoutMode, hangFromCeiling: col?.hangFromCeiling })
  }
}
