'use client'

import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useLocale } from 'next-intl'
import { useConfiguratorStore } from '@/lib/store/configurator'
import { getLocalizedValue } from '@/lib/sanity'
import { MaterialPicker } from './MaterialPicker'
import { subscribePartAnchor } from './partAnchor'

const SLOT_LABEL = {
  base: { tr: 'Taban', en: 'Base' },
  body: { tr: 'Gövde', en: 'Body' },
  head: { tr: 'Başlık', en: 'Head' },
} as const

const CARD_W = 272
const GAP = 18

/** mm → "25 cm" / "2,5 cm". */
function cm(mm: number, tr: boolean) {
  const v = Math.round(mm) / 10
  return `${v.toLocaleString(tr ? 'tr-TR' : 'en-US', { maximumFractionDigits: 1 })}`
}

/**
 * Sahnede tıklanan parçanın bilgi kartı: adı, yeri, ölçüsü, renk paleti;
 * gövdede sıra değiştirme ve kaldırma. Masaüstünde parçanın yanında
 * süzülür (3B'deki konumu izler), dar ekranda görüntüleyicinin altından
 * çekmece olarak açılır. Boş alana tıklama, Esc ya da ✕ kapatır.
 */
export function PartCard({ inset }: { inset?: { left: number; right: number } }) {
  const tr = useLocale() === 'tr'
  const locale = tr ? 'tr' : 'en'
  const focus = useConfiguratorStore((s) => s.focus)
  const setFocus = useConfiguratorStore((s) => s.setFocus)
  const availableParts = useConfiguratorStore((s) => s.availableParts)
  const fixedParts = useConfiguratorStore((s) => s.fixedParts)
  const base = useConfiguratorStore((s) => s.base)
  const body = useConfiguratorStore((s) => s.body)
  const head = useConfiguratorStore((s) => s.head)
  const layoutMode = useConfiguratorStore((s) => s.layoutMode)
  const placements = useConfiguratorStore((s) => s.placements)
  const selectMaterial = useConfiguratorStore((s) => s.selectMaterial)
  const moveBodyLayer = useConfiguratorStore((s) => s.moveBodyLayer)
  const removeBodyLayer = useConfiguratorStore((s) => s.removeBodyLayer)

  const rootRef = useRef<HTMLDivElement>(null)
  const cardRef = useRef<HTMLDivElement>(null)
  const [wide, setWide] = useState(true)
  // Sayfada birden fazla görüntüleyici bağlı olabilir (gizli düzen): kart
  // yalnızca gerçekten görünen görüntüleyicide açılır.
  const [shown, setShown] = useState(false)
  useLayoutEffect(() => {
    const el = rootRef.current
    if (!el) return
    const sync = () => setShown(el.clientWidth > 0 && el.clientHeight > 0)
    sync()
    const ro = new ResizeObserver(sync)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)')
    const sync = () => setWide(mq.matches)
    sync()
    mq.addEventListener('change', sync)
    return () => mq.removeEventListener('change', sync)
  }, [])

  // Esc kapatır.
  useEffect(() => {
    if (!focus) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setFocus(null)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [focus, setFocus])

  // Masaüstü: kart parçanın sağında durur; sığmazsa soluna geçer, üst/alt
  // kenarlara taşmaz. Konum her karede 3B'den gelir (yeniden çizim yok).
  useLayoutEffect(() => {
    if (!focus || !wide || !shown) return
    return subscribePartAnchor((p) => {
      const card = cardRef.current
      const root = rootRef.current
      if (!card || !root) return
      if (!p) {
        card.style.opacity = '0'
        return
      }
      const W = root.clientWidth
      const H = root.clientHeight
      const h = card.offsetHeight
      const minX = (inset?.left ?? 0) + 12
      const maxX = W - (inset?.right ?? 0) - 12
      // Önce parçanın sağı, sonra solu (yan sütunlara girmeden). İkisi de
      // sığmazsa lambayı örtmemek için solda sabit bilgi sütununun üstüne
      // taşar (sağdaki tahsis formu hiç örtülmez).
      let x = p.x + GAP
      if (x + CARD_W > maxX) x = p.lx - GAP - CARD_W
      if (x < minX) x = Math.max(12, p.lx - GAP - CARD_W)
      const y = Math.min(Math.max(12, p.y - h / 2), Math.max(12, H - h - 12))
      card.style.transform = `translate3d(${Math.round(x)}px, ${Math.round(y)}px, 0)`
      card.style.opacity = '1'
    })
  }, [focus, wide, shown, inset?.left, inset?.right])

  const root = <div ref={rootRef} className="pointer-events-none absolute inset-0 z-20 overflow-hidden" />
  if (!focus || !shown) return root

  const sel = focus.fixed
    ? null
    : focus.slot === 'base'
      ? base
      : focus.slot === 'head'
        ? head
        : focus.index !== undefined
          ? body[focus.index]
          : null
  const part = focus.fixed
    ? fixedParts.find((p) => p.partId === focus.partId)
    : availableParts.find((p) => p.partId === (sel?.partId ?? focus.partId))
  if (!part) return root

  const isPipe = placements[part.partId]?.kind === 'pipe'
  const name = getLocalizedValue(part.name, locale, part.partId) ?? part.partId
  const desc = part.description ? getLocalizedValue(part.description, locale, '') : ''
  const group = part.modelGroup ?? focus.slot
  const stack = layoutMode !== 'model'
  const isBody = !focus.fixed && focus.slot === 'body' && focus.index !== undefined && stack
  const idx = focus.index ?? 0
  const where = focus.fixed
    ? tr ? 'Sabit parça' : 'Fixed part'
    : isBody
      ? `${SLOT_LABEL.body[locale]} ${idx + 1}/${body.length} · ${tr ? 'alttan' : 'from bottom'}`
      : SLOT_LABEL[group][locale]
  const d = part.dimensions
  const size = d && (d.width || d.height)
    ? `${cm(d.width, tr)} × ${cm(d.height, tr)}${d.depth ? ` × ${cm(d.depth, tr)}` : ''} cm`
    : null

  // Gövde dizisi alttan üste dizilir (0 = tabanın hemen üstü): karttaki
  // "Yukarı" parçayı sahnede yukarı taşır (dizide bir sonraki yere).
  const move = (dir: 'up' | 'down') => {
    const to = dir === 'up' ? idx + 1 : idx - 1
    if (to < 0 || to >= body.length) return
    moveBodyLayer(idx, dir === 'up' ? 'down' : 'up')
    setFocus({ ...focus, key: `body-${to}`, index: to })
  }

  const content = (
    <>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-mono text-[9.5px] uppercase tracking-[0.18em] text-bureau-amber">{where}</p>
          <p className="mt-0.5 truncate text-[14px] font-medium text-bureau-black">{name}</p>
          <p className="font-mono text-[10px] text-bureau-subtle">
            {part.partId.toUpperCase()}
            {size && <> · {size}</>}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setFocus(null)}
          aria-label={tr ? 'Kapat' : 'Close'}
          className="-mr-1 -mt-1 flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full text-[13px] text-bureau-muted transition-colors hover:bg-bureau-white/10 hover:text-bureau-black"
        >
          ✕
        </button>
      </div>

      {desc && wide && <p className="mt-2 line-clamp-3 text-[12px] leading-relaxed text-bureau-muted">{desc}</p>}

      <div className="mt-3 border-t border-bureau-rule pt-3">
        {focus.fixed ? (
          <div className="flex items-center gap-2 text-[12px] text-bureau-muted">
            <span className="h-4 w-4 rounded-full border border-bureau-rule" style={{ backgroundColor: part.fixedColor ?? '#1A1A1A' }} />
            {isPipe
              ? tr ? 'Rengi sabittir. Boyunu Gövde adımından seçebilirsiniz.' : 'Fixed colour. Choose its length in the Body step.'
              : tr ? 'Bu parçanın rengi sabittir.' : 'This part has a fixed colour.'}
          </div>
        ) : (
          <div className="[&>div>div:first-child]:flex-wrap [&>div>div:first-child]:gap-y-2">
          <MaterialPicker
            part={part}
            selectedMaterialId={sel?.materialId ?? null}
            onSelectMaterial={(m) => selectMaterial(focus.slot, m, focus.slot === 'body' ? focus.index : undefined)}
            compact={!wide}
          />
          </div>
        )}
      </div>

      {isBody && (
        <div className="mt-3 flex items-center gap-1.5 border-t border-bureau-rule pt-3">
          <button
            type="button"
            onClick={() => move('up')}
            disabled={idx === body.length - 1}
            className="whitespace-nowrap rounded-sm border border-bureau-rule px-2.5 py-1.5 font-mono text-[10px] uppercase tracking-wider text-bureau-muted transition-colors hover:border-bureau-muted hover:text-bureau-black disabled:pointer-events-none disabled:opacity-30"
          >
            ▲ {tr ? 'Yukarı' : 'Up'}
          </button>
          <button
            type="button"
            onClick={() => move('down')}
            disabled={idx === 0}
            className="whitespace-nowrap rounded-sm border border-bureau-rule px-2.5 py-1.5 font-mono text-[10px] uppercase tracking-wider text-bureau-muted transition-colors hover:border-bureau-muted hover:text-bureau-black disabled:pointer-events-none disabled:opacity-30"
          >
            ▼ {tr ? 'Aşağı' : 'Down'}
          </button>
          <button
            type="button"
            onClick={() => {
              removeBodyLayer(idx)
              setFocus(null)
            }}
            className="ml-auto rounded-sm px-2.5 py-1.5 font-mono text-[10px] uppercase tracking-wider text-red-400 transition-colors hover:bg-red-500/10"
          >
            {tr ? 'Kaldır' : 'Remove'}
          </button>
        </div>
      )}
    </>
  )

  // Telefon: alçak çekmece — iki satır (başlık + renkler/eylemler), lamba
  // görünür kalsın.
  const iconBtn =
    'flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-sm border border-bureau-rule text-[11px] text-bureau-muted disabled:opacity-30'
  const mobileContent = (
    <>
      <div className="flex items-center justify-between gap-3">
        <p className="min-w-0 truncate text-[13px] text-bureau-black">
          <span className="mr-1.5 font-mono text-[9.5px] uppercase tracking-[0.14em] text-bureau-amber">{where}</span>
          {name}
          {size && <span className="ml-1.5 font-mono text-[10px] text-bureau-subtle">{size}</span>}
        </p>
        <button
          type="button"
          onClick={() => setFocus(null)}
          aria-label={tr ? 'Kapat' : 'Close'}
          className="-mr-1.5 flex h-8 w-8 flex-shrink-0 items-center justify-center text-[13px] text-bureau-muted"
        >
          ✕
        </button>
      </div>
      <div className="mt-1.5 flex items-center gap-2">
        {/* Renk düğmeleri parmakla rahat basılacak boyda (24 px). */}
        <div className="min-w-0 flex-1 overflow-x-auto px-0.5 py-1 [scrollbar-width:none] [&>div>div]:gap-1.5 [&_button]:h-6 [&_button]:w-6">
          {focus.fixed ? (
            <p className="text-[11.5px] text-bureau-muted">{tr ? 'Sabit parça; rengi değişmez.' : 'Fixed part; colour is fixed.'}</p>
          ) : (
            <MaterialPicker
              part={part}
              selectedMaterialId={sel?.materialId ?? null}
              onSelectMaterial={(m) => selectMaterial(focus.slot, m, focus.slot === 'body' ? focus.index : undefined)}
              compact
              hideLabel
            />
          )}
        </div>
        {isBody && (
          <div className="flex flex-shrink-0 items-center gap-1">
            <button type="button" onClick={() => move('up')} disabled={idx === body.length - 1} aria-label={tr ? 'Yukarı taşı' : 'Move up'} className={iconBtn}>
              ▲
            </button>
            <button type="button" onClick={() => move('down')} disabled={idx === 0} aria-label={tr ? 'Aşağı taşı' : 'Move down'} className={iconBtn}>
              ▼
            </button>
            <button
              type="button"
              onClick={() => {
                removeBodyLayer(idx)
                setFocus(null)
              }}
              aria-label={tr ? 'Bu gövdeyi kaldır' : 'Remove this body'}
              className={`${iconBtn} text-red-400`}
            >
              ✕
            </button>
          </div>
        )}
      </div>
    </>
  )

  return (
    <div ref={rootRef} className="pointer-events-none absolute inset-0 z-20 overflow-hidden">
      {wide ? (
        <div
          ref={cardRef}
          role="dialog"
          aria-label={name}
          style={{ width: CARD_W, opacity: 0 }}
          className="pointer-events-auto absolute left-0 top-0 rounded-sm border border-bureau-rule bg-bureau-white/95 p-4 shadow-[0_12px_40px_rgba(0,0,0,0.45)] backdrop-blur-md transition-opacity duration-150"
        >
          {content}
        </div>
      ) : (
        <div
          role="dialog"
          aria-label={name}
          className="pointer-events-auto absolute inset-x-2 bottom-2 animate-[partcard-up_180ms_ease-out] rounded-sm border border-bureau-rule bg-bureau-white/95 px-3.5 py-2 shadow-[0_-8px_30px_rgba(0,0,0,0.4)] backdrop-blur-md"
        >
          {mobileContent}
        </div>
      )}
    </div>
  )
}

/**
 * "Parçaya tıklayın" ipucu: sahnenin altında küçük bir not; ziyaretçi bir
 * parçaya ilk kez tıklayınca kalıcı olarak kaybolur.
 * Telefonda üst köşeler ad ve düğmelerle dolu: alttaki düğmelerin üstünde durur.
 */
export function PartHint() {
  const tr = useLocale() === 'tr'
  const focus = useConfiguratorStore((s) => s.focus)
  const [seen, setSeen] = useState(true)
  const [touch, setTouch] = useState(false)
  // Montajlı modelde altta "tek renge boya" çubuğu var: ipucu onun üstünde durur.
  const raised = useConfiguratorStore((s) => s.layoutMode === 'model')
  useEffect(() => {
    setSeen(localStorage.getItem('tab-part-hint') === '1')
    setTouch(window.matchMedia('(hover: none)').matches)
  }, [])
  useEffect(() => {
    if (focus && !seen) {
      localStorage.setItem('tab-part-hint', '1')
      setSeen(true)
    }
  }, [focus, seen])
  if (seen) return null
  return (
    <div className={`pointer-events-none absolute bottom-[56px] left-1/2 z-10 ${raised ? 'lg:bottom-[128px]' : 'lg:bottom-[84px]'} -translate-x-1/2 whitespace-nowrap rounded-full border border-bureau-rule bg-bureau-white/80 px-3 py-1.5 font-mono text-[10px] uppercase tracking-wider text-bureau-muted backdrop-blur`}>
      <span className="mr-1.5 text-bureau-amber">●</span>
      {touch
        ? tr ? 'Renk ve bilgi için parçaya dokunun' : 'Tap a part for colours and details'
        : tr ? 'Renk ve bilgi için parçaya tıklayın' : 'Click a part for colours and details'}
    </div>
  )
}
