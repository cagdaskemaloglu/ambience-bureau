'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Image from 'next/image'
import { useLocale } from 'next-intl'
import { useConfiguratorStore } from '@/lib/store/configurator'
import { fittingsFor, modulesOf } from '@/lib/modular'
import { getLocalizedValue, formatPrice } from '@/lib/sanity'
import { friendlyPartName, Swatches } from './ModelPanel'
import type { LampModuleDef, LampPart, ModuleKind } from '@/types'

type Tab = 'base' | 'body' | 'head'

/** 3B dosyayı tarayıcı önbelleğine indirir (sahne sonra oradan okur). */
const fetched = new Map<string, Promise<void>>()
function warm(url: string, low = false): Promise<void> {
  let p = fetched.get(url)
  if (!p) {
    p = fetch(url, { priority: low ? 'low' : 'auto' } as RequestInit)
      .then((r) => r.arrayBuffer())
      .then(() => undefined)
      .catch(() => void fetched.delete(url))
    fetched.set(url, p)
  }
  return p
}
const warmParts = (parts: LampPart[], low = false) => Promise.all(parts.map((p) => warm(p.modelUrl, low)))

/**
 * Seçim kartı için Sanity'den küçültülmüş görsel (asıl fotoğraf 1800 px).
 * Başlık modüllerinde yakın plan fotoğraf durur; dikey karede başlık ortadadır,
 * tam genişlikte 4:3'lük orta bölüm alınır (üstü altı kesilmez).
 */
function cardImage(url: string) {
  const size = /-(\d+)x(\d+)\./.exec(url)
  const [w, h] = size ? [Number(size[1]), Number(size[2])] : [0, 0]
  const rect = h > w * 1.2 ? `rect=${[0, h * 0.49 - w * 0.375, w, w * 0.75].map(Math.round).join(',')}&` : ''
  return `${url}?${rect}w=360&h=270&fit=crop&auto=format`
}

/**
 * "Modüler" koleksiyonların (ör. Lysa Form) seçim paneli:
 *   Taban   → taban modeli + parça renkleri
 *   Gövde   → boru boyu + rakor (alternatifi varsa) + rakorun rengi
 *   Başlık  → başlık modeli + parça renkleri
 * Üstteki "Hazır modeller" tek dokunuşla tasarımcının birleşimini yükler.
 * Renk denemeleri serbest: adım kendiliğinden değişmez.
 */
export function ModularPanel({ compact = false }: { compact?: boolean }) {
  const locale = useLocale()
  const tr = locale === 'tr'
  const modular = useConfiguratorStore((s) => s.modular)
  const models = useConfiguratorStore((s) => s.models)
  const modelId = useConfiguratorStore((s) => s.modelId)
  const body = useConfiguratorStore((s) => s.body)
  const availableParts = useConfiguratorStore((s) => s.availableParts)
  const activePart = useConfiguratorStore((s) => s.activePart)
  const focus = useConfiguratorStore((s) => s.focus)
  const setActivePart = useConfiguratorStore((s) => s.setActivePart)
  const selectModel = useConfiguratorStore((s) => s.selectModel)
  const selectModule = useConfiguratorStore((s) => s.selectModule)
  const selectMaterial = useConfiguratorStore((s) => s.selectMaterial)
  const [tab, setTabState] = useState<Tab>('base')
  const setViewZone = useConfiguratorStore((s) => s.setViewZone)
  // Telefonda sahne küçük: adım seçilince kamera o bölgeye yaklaşır (boru
  // adımında lambanın tamamı). İlk açılışta lambanın tamamı görünür.
  const setTab = useCallback(
    (t: Tab) => {
      setTabState(t)
      if (compact) setViewZone(t === 'body' ? 'all' : t)
    },
    [compact, setViewZone]
  )
  useEffect(() => () => setViewZone('all'), [setViewZone])

  // Seçilen modülün dosyaları inene kadar mevcut lamba sahnede kalır: müşteri
  // yarım bir lamba görmez. Arada başka bir seçim yapılırsa son seçim geçer.
  const [pending, setPending] = useState<string | null>(null)
  const token = useRef(0)
  const choose = useCallback((id: string, parts: LampPart[], commit: () => void) => {
    const t = ++token.current
    setPending(id)
    void warmParts(parts).then(() => {
      if (t !== token.current) return
      setPending(null)
      commit()
    })
  }, [])
  useEffect(() => () => void token.current++, [])

  // Küçük parçalar (taban, boru, rakor) boşta iken önden iner.
  const allModules = modular?.modules
  useEffect(() => {
    if (!allModules) return
    const t = window.setTimeout(() => void warmParts(allModules.filter((m) => m.kind !== 'head').flatMap((m) => m.parts), true), 4000)
    return () => window.clearTimeout(t)
  }, [allModules])

  // Sahnede bir parçaya tıklanınca panel o parçanın adımına geçer (masaüstü;
  // telefonda parça kartı açılır, form yerinde kalır).
  useEffect(() => {
    if (!focus || !window.matchMedia('(min-width: 1024px)').matches) return
    const s = useConfiguratorStore.getState()
    const part = [...s.availableParts, ...s.fixedParts].find((p) => p.partId === focus.partId)
    if (part?.modelGroup) setTab(part.modelGroup)
  }, [focus, setTab])

  if (!modular) return null
  const { modules, sel } = modular
  const currency = tr ? 'TRY' : 'USD'
  const intl = tr ? 'tr-TR' : 'en-US'
  const nameOf = (m: { name: LampModuleDef['name'] }, fallback: string) => getLocalizedValue(m.name, locale, fallback) ?? fallback
  const priceOf = (m: LampModuleDef) => m.parts.reduce((a, p) => a + ((tr ? p.basePriceTRY : p.basePriceUSD) ?? 0), 0)

  const rows = body
    .map((slot, idx) => ({ slot, idx, part: availableParts.find((p) => p.partId === slot.partId) }))
    .filter((r): r is { slot: (typeof body)[number]; idx: number; part: LampPart } => !!r.part && r.part.modelGroup === tab)
  const activeRow = rows.find((r) => r.idx === activePart) ?? rows[0]

  const pipes = modulesOf(modules, 'pipe')
  const pipeWidth = pipes[0]?.parts[0]?.dimensions?.width
  const fittings = fittingsFor(modules, sel.head)

  const TABS: Array<{ key: Tab; label: string }> = [
    { key: 'base', label: tr ? 'Taban' : 'Base' },
    { key: 'body', label: tr ? 'Gövde' : 'Body' },
    { key: 'head', label: tr ? 'Başlık' : 'Head' },
  ]
  const next = TABS[TABS.findIndex((t) => t.key === tab) + 1]

  const heading = (text: string, aside?: string) => (
    <div className="flex items-baseline justify-between gap-3">
      <span className="font-mono text-[10.5px] uppercase tracking-wide text-bureau-muted">{text}</span>
      {aside && <span className="font-mono text-[9.5px] uppercase tabular-nums tracking-wider text-bureau-subtle">{aside}</span>}
    </div>
  )

  const headParts = (id: string) => [
    ...(modules.find((m) => m.moduleId === id)?.parts ?? []),
    ...(fittingsFor(modules, id)[0]?.parts ?? []),
  ]
  const pickModule = (kind: ModuleKind, m: LampModuleDef) =>
    choose(m.moduleId, kind === 'head' ? headParts(m.moduleId) : m.parts, () => selectModule(kind, m.moduleId))
  const loading = <span className="animate-pulse text-bureau-amber">{tr ? 'Yükleniyor…' : 'Loading…'}</span>

  const moduleCards = (kind: ModuleKind, list: LampModuleDef[], label: string) => (
    // Telefonda çok seçenek tek sırada yana kayar; form alçak kalır, sahne büyür.
    <div
      className={compact && list.length > 3 ? '-mx-4 flex gap-1.5 overflow-x-auto px-4 [scrollbar-width:none]' : 'grid grid-cols-3 gap-1.5'}
      role="radiogroup"
      aria-label={label}
    >
      {list.map((m) => {
        const on = sel[kind] === m.moduleId
        const img = m.images?.[0] && cardImage(m.images[0])
        return (
          <button
            key={m.moduleId}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => pickModule(kind, m)}
            onPointerEnter={() => void warmParts(kind === 'head' ? headParts(m.moduleId) : m.parts, true)}
            aria-busy={pending === m.moduleId}
            className={`focus-bureau flex flex-col border text-left transition-colors ${compact && list.length > 3 ? 'w-[96px] flex-shrink-0' : ''} ${
              on ? 'border-bureau-amber bg-bureau-amber/[0.06]' : 'border-bureau-rule hover:border-bureau-black'
            }`}
          >
            {img && (
              <span className={`block w-full overflow-hidden bg-bureau-surface ${compact ? 'h-[64px] [@media(max-height:600px)]:h-[42px]' : 'h-[80px]'}`}>
                <Image src={img} alt="" width={160} height={120} className="h-full w-full object-cover" />
              </span>
            )}
            <span className="flex flex-1 flex-col justify-between gap-0.5 px-2 py-1.5">
              <span className={`text-[12px] font-semibold leading-tight ${on ? 'text-bureau-amber' : 'text-bureau-black'}`}>{nameOf(m, m.moduleId)}</span>
              <span className="font-mono text-[9.5px] tabular-nums text-bureau-subtle">{pending === m.moduleId ? loading : formatPrice(priceOf(m), currency, intl)}</span>
            </span>
          </button>
        )
      })}
    </div>
  )

  // Telefonda yalnızca ilk adımda: Başlık adımındaki kartlar aynı adları taşıyor.
  const readyMade = models.length > 0 && (
    <div className="space-y-1.5">
      {!compact && heading(tr ? 'Hazır modeller' : 'Ready-made', models.some((m) => m.modelId === modelId) ? undefined : tr ? 'Kendi birleşiminiz' : 'Your own mix')}
      <div
        className={`flex gap-1.5 overflow-x-auto [scrollbar-width:none] ${compact ? '-mx-4 px-4' : 'pb-1'}`}
        role="group"
        aria-label={tr ? 'Hazır modeller' : 'Ready-made models'}
      >
        {compact && (
            <span className="self-center whitespace-nowrap pr-0.5 font-mono text-[10px] uppercase tracking-wide text-bureau-muted">{tr ? 'Hazır' : 'Ready'}</span>
          )}
          {models.map((m) => {
          const on = m.modelId === modelId
          return (
            <button
              key={m.modelId}
              type="button"
              aria-pressed={on}
              onClick={() => choose(m.modelId, m.parts, () => {
                selectModel(m.modelId)
                if (compact) setViewZone('all')
              })}
              onPointerEnter={() => void warmParts(m.parts, true)}
              aria-busy={pending === m.modelId}
              className={`focus-bureau flex-shrink-0 rounded-full border px-3 py-1 text-[11.5px] transition-colors ${pending === m.modelId ? 'animate-pulse' : ''} ${
                on ? 'border-bureau-amber text-bureau-amber' : 'border-bureau-rule text-bureau-black hover:border-bureau-black'
              }`}
            >
              {nameOf(m, m.modelId)}
            </button>
          )
        })}
      </div>
    </div>
  )

  return (
    <div className={compact ? 'space-y-2.5' : 'space-y-4'}>
      {!compact && readyMade}

      <ol className="grid grid-cols-3 border border-bureau-black">
        {TABS.map((t, i) => {
          const on = t.key === tab
          return (
            <li key={t.key} className="border-r border-bureau-black last:border-r-0">
              <button
                type="button"
                onClick={() => setTab(t.key)}
                aria-current={on ? 'step' : undefined}
                className={`focus-bureau flex w-full items-center gap-2 px-2.5 py-2 text-left transition-colors ${
                  on ? 'bg-bureau-black text-bureau-white' : 'text-bureau-black hover:bg-bureau-surface'
                }`}
              >
                <span className={`font-mono text-[9.5px] ${on ? 'text-bureau-white/70' : 'text-bureau-subtle'}`}>{String(i + 1).padStart(2, '0')}</span>
                <span className="truncate font-mono text-[10.5px] uppercase tracking-wider">{t.label}</span>
              </button>
            </li>
          )
        })}
      </ol>

      <section className={compact ? 'space-y-2.5' : 'space-y-3'}>
        {tab === 'base' && (
          <>
            {compact && readyMade}
            {!compact && heading(tr ? 'Taban modeli' : 'Base model')}
            {moduleCards('base', modulesOf(modules, 'base'), tr ? 'Taban modeli' : 'Base model')}
          </>
        )}

        {tab === 'body' && (
          <>
            {!compact && heading(tr ? 'Boru boyu' : 'Pipe length', pipeWidth ? `Ø ${pipeWidth} mm` : undefined)}
            <div className="grid grid-cols-3 gap-1.5" role="radiogroup" aria-label={tr ? 'Boru boyu' : 'Pipe length'}>
              {pipes.map((m) => {
                const on = sel.pipe === m.moduleId
                return (
                  <button
                    key={m.moduleId}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => pickModule('pipe', m)}
                    className={`focus-bureau flex flex-col items-start border px-2.5 py-2 transition-colors ${
                      on ? 'border-bureau-amber bg-bureau-amber/[0.06]' : 'border-bureau-rule hover:border-bureau-black'
                    }`}
                  >
                    <span className={`text-[14px] font-semibold tabular-nums ${on ? 'text-bureau-amber' : 'text-bureau-black'}`}>
                      {Math.round((m.lengthMm ?? 0) / 10)} cm
                    </span>
                    <span className="font-mono text-[9.5px] tabular-nums text-bureau-subtle">{formatPrice(priceOf(m), currency, intl)}</span>
                  </button>
                )
              })}
            </div>
            {fittings.length > 1 && (
              <>
                {heading(tr ? 'Rakor modeli' : 'Fitting model')}
                {moduleCards('fitting', fittings, tr ? 'Rakor modeli' : 'Fitting model')}
              </>
            )}
            {fittings.length === 0 && (
              <p className="text-[11.5px] leading-relaxed text-bureau-muted">
                {tr ? 'Bu başlık boruya rakorsuz takılır.' : 'This head mounts on the pipe without a fitting.'}
              </p>
            )}
          </>
        )}

        {tab === 'head' && (
          <>
            {!compact && heading(tr ? 'Başlık modeli' : 'Head model')}
            {moduleCards('head', modulesOf(modules, 'head'), tr ? 'Başlık modeli' : 'Head model')}
          </>
        )}

        {rows.length > 0 && !compact && heading(tr ? 'Parça renkleri' : 'Part colours', String(rows.length).padStart(2, '0'))}
        {/* Parçalar çip olarak durur; altında yalnızca açık parçanın renkleri. */}
        {rows.length > 0 && (
          <div
            className={compact ? '-mx-4 flex gap-1.5 overflow-x-auto px-4 [scrollbar-width:none]' : 'flex flex-wrap gap-1.5'}
            role="tablist"
            aria-label={tr ? 'Parçalar' : 'Parts'}
          >
            {rows.map(({ slot, idx, part }) => {
              const open = idx === activeRow?.idx
              const mat = part.materials.find((x) => x.materialId === slot.materialId)
              return (
                <button
                  key={part.partId}
                  type="button"
                  role="tab"
                  aria-selected={open}
                  onClick={() => setActivePart(idx)}
                  className={`focus-bureau flex flex-shrink-0 items-center gap-1.5 border px-2 py-1.5 text-[11.5px] ${
                    open ? 'border-bureau-amber text-bureau-amber' : 'border-bureau-rule text-bureau-black hover:border-bureau-black'
                  }`}
                >
                  <span aria-hidden="true" className="h-3.5 w-3.5 rounded-full border border-bureau-black/30" style={{ backgroundColor: mat?.color }} />
                  {friendlyPartName(getLocalizedValue(part.name, locale, part.partId) ?? part.partId)}
                </button>
              )
            })}
          </div>
        )}
        {activeRow && (
          <Swatches
            materials={activeRow.part.materials}
            selected={activeRow.slot.materialId}
            onSelect={(m) => selectMaterial('body', m, activeRow.idx)}
            locale={locale}
            row={compact}
          />
        )}

        {next && !compact && (
          <button type="button" onClick={() => setTab(next.key)} className="btn-bureau w-full text-[10px]">
            {tr ? `Devam Et: ${next.label} →` : `Continue: ${next.label} →`}
          </button>
        )}
      </section>
    </div>
  )
}
