'use client'

import { useEffect, useRef, useState } from 'react'
import Image from 'next/image'
import { useLocale } from 'next-intl'
import { useConfiguratorStore } from '@/lib/store/configurator'
import { getLocalizedValue, formatPrice } from '@/lib/sanity'
import type { LampModelDef, LampPart } from '@/types'

type Group = 'base' | 'body' | 'head'
type Step = 'model' | 'colors'

/**
 * "Montajlı model" koleksiyonlarının seçim paneli (lambader, sarkıt, aplik,
 * masa lambası). İki ayrı adım — aynı sayfada değil, çünkü parça listesi
 * uzun ve model şeridiyle birlikte takibi zorlaşıyordu:
 *   01 Model: model kartları + görseller. Bir modele tıklayınca seçilir ve
 *      renk adımına geçilir.
 *   02 Renkler: parçalar Taban / Gövde / Başlık sekmelerinde gruplanır
 *      (Sanity'deki Slot Type; boşsa parça kodundan tahmin). Her parçanın
 *      rengi ayrı seçilir; "Tek renk" hepsine birden uygular.
 * Sabit parçalar (kablo vb.) listelenmez; 3D'de otomatik görünür.
 */
export function ModelPanel({ mobile = false, fill = false, slider = false }: { mobile?: boolean; fill?: boolean; slider?: boolean }) {
  const locale = useLocale()
  const tr = locale === 'tr'
  const models = useConfiguratorStore((s) => s.models)
  const modelId = useConfiguratorStore((s) => s.modelId)
  const body = useConfiguratorStore((s) => s.body)
  const availableParts = useConfiguratorStore((s) => s.availableParts)
  const selectModel = useConfiguratorStore((s) => s.selectModel)
  const selectMaterial = useConfiguratorStore((s) => s.selectMaterial)
  const [step, setStep] = useState<Step>('model')
  // Açık (düzenlenen) parça store'da: menüden ya da 3B'de parçaya tıklayınca değişir.
  const activePart = useConfiguratorStore((s) => s.activePart)
  const setActivePart = useConfiguratorStore((s) => s.setActivePart)
  const selectedModel = models.find((x) => x.modelId === modelId)

  const currency = tr ? 'TRY' : 'USD'
  const intlLocale = tr ? 'tr-TR' : 'en-US'

  if (models.length === 0) {
    return (
      <div className="border border-dashed border-bureau-rule p-3 text-center">
        <span className="font-mono text-[10.5px] uppercase text-bureau-subtle">
          {tr ? 'Bu koleksiyonda henüz model yok.' : 'No models in this collection yet.'}
        </span>
      </div>
    )
  }

  // Seçili modelin renkli parçaları, gruplarına göre (body dizisindeki sırası korunur).
  const rows = body
    .map((slot, idx) => ({ slot, idx, part: availableParts.find((p) => p.partId === slot.partId) }))
    .filter((r): r is { slot: (typeof body)[number]; idx: number; part: LampPart } => !!r.part)
  const GROUPS: Array<{ key: Group; label: string }> = [
    { key: 'base', label: tr ? 'Taban' : 'Base' },
    { key: 'body', label: tr ? 'Gövde' : 'Body' },
    { key: 'head', label: tr ? 'Başlık' : 'Head' },
  ]
  const groups = GROUPS.map((g) => ({ ...g, rows: rows.filter((r) => (r.part.modelGroup ?? 'body') === g.key) })).filter(
    (g) => g.rows.length > 0
  )
  // Sekme, açık parçanın grubunu izler.
  const activeRow = rows.find((r) => r.idx === activePart) ?? rows[0]
  const current = groups.find((g) => g.rows.some((r) => r.idx === activeRow?.idx)) ?? groups[0]
  // Sıradaki parça: önce aynı gruptaki, sonra sıradaki gruptaki ilk parça.
  const ordered = groups.flatMap((g) => g.rows)
  const pos = ordered.findIndex((r) => r.idx === activeRow?.idx)
  const nextRow = pos >= 0 ? ordered[pos + 1] : undefined
  const onColors = step === 'colors' && !!modelId

  const pickModel = (id: string) => {
    selectModel(id)
    setStep('colors')
  }

  const STEPS: Array<{ key: Step; label: string; done: boolean }> = [
    { key: 'model', label: tr ? 'Model' : 'Model', done: !!modelId },
    { key: 'colors', label: tr ? 'Parça renkleri' : 'Part colours', done: false },
  ]

  // fill (anasayfa stüdyosu, masaüstü): model ızgarası panelin kalan
  // yüksekliğine sığar — kaydırma gerekmez; sütun sayısı model sayısına göre.
  const fitGrid = fill && !mobile && !onColors
  // Telefon stüdyosu (uygulama görünümü): her adım tek ekrana sığar.
  const compact = slider && !fill
  const cols = models.length <= 4 ? 2 : models.length <= 9 ? 3 : 4
  const gridRows = Math.ceil(models.length / cols)

  return (
    <div className={fitGrid ? 'flex min-h-0 flex-1 flex-col gap-4' : 'space-y-4'}>
      {/* Adımlar: 01 Model → 02 Parça renkleri (model seçilmeden 2. adım kapalı). */}
      <ol className="grid grid-cols-2 border border-bureau-black">
        {STEPS.map((st, i) => {
          const on = (st.key === 'colors') === onColors
          const disabled = st.key === 'colors' && !modelId
          return (
            <li key={st.key} className="border-r border-bureau-black last:border-r-0">
              <button
                type="button"
                disabled={disabled}
                onClick={() => setStep(st.key)}
                aria-current={on ? 'step' : undefined}
                className={`focus-bureau flex w-full items-center gap-2 px-2.5 py-2 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                  on ? 'bg-bureau-black text-bureau-white' : 'text-bureau-black hover:bg-bureau-surface'
                }`}
              >
                <span
                  className={`flex h-5 w-5 flex-shrink-0 items-center justify-center font-mono text-[9.5px] ${
                    st.done && !on ? 'bg-bureau-amber text-white' : on ? 'border border-bureau-white/60' : 'border border-bureau-rule text-bureau-muted'
                  }`}
                >
                  {st.done && !on ? '✓' : String(i + 1).padStart(2, '0')}
                </span>
                <span className="truncate font-mono text-[10.5px] uppercase tracking-wider">{st.label}</span>
              </button>
            </li>
          )
        })}
      </ol>

      {!onColors ? (
        /* ── 01 MODEL ───────────────────────────────────────────── */
        <section className={fitGrid ? 'flex min-h-0 flex-1 flex-col gap-3' : 'space-y-3'}>
          <div className={compact ? 'hidden' : 'flex items-center justify-between'}>
            <span className="font-mono text-[10.5px] uppercase tracking-wide text-bureau-muted">
              {tr ? 'Bir model seçin' : 'Choose a model'}
            </span>
            <span className="font-mono text-[9.5px] uppercase tabular-nums tracking-wider text-bureau-subtle">
              {String(models.length).padStart(2, '0')} {tr ? 'model' : models.length === 1 ? 'model' : 'models'}
            </span>
          </div>
          {/* Akış: önce model, sonra parçalar — devam düğmesi listenin ÜSTÜNDE,
              her zaman görünür (kaydırıcıda gezinirken de). */}
          {modelId && !compact && (
            <button
              type="button"
              onClick={() => setStep('colors')}
              className="btn-file btn-file-amber focus-bureau w-full flex-shrink-0 justify-center"
            >
              {tr ? 'Parça renklerine geç →' : 'Continue to part colours →'}
            </button>
          )}
          {compact ? (
            <ModelRow models={models} modelId={modelId} locale={locale} onPick={selectModel} />
          ) : fitGrid || slider ? (
            // Masaüstü stüdyo: oklu kaydırıcı — ortadaki kart seçili model;
            // oklarla gezmek modeli sahnede hemen değiştirir.
            <ModelSlider
              models={models}
              modelId={modelId}
              locale={locale}
              onPick={(id) => selectModel(id)}
              single={slider && !fitGrid}
            />
          ) : (
          <div
            className={`grid gap-2 ${mobile ? 'grid-cols-3' : fitGrid ? 'min-h-0 flex-1' : 'grid-cols-2'}`}
            style={fitGrid ? { gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gridTemplateRows: `repeat(${gridRows}, minmax(0, 1fr))` } : undefined}
            role="radiogroup"
            aria-label={tr ? 'Model seçimi' : 'Model selection'}
          >
            {models.map((m) => {
              const name = getLocalizedValue(m.name, locale, m.modelId) ?? m.modelId
              const active = m.modelId === modelId
              const img = m.images?.[0] ?? m.thumbnail
              return (
                <button
                  key={m.modelId}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => pickModel(m.modelId)}
                  title={name}
                  className={`focus-bureau group relative flex min-h-0 flex-col border text-left transition-colors ${
                    active ? 'border-bureau-amber bg-bureau-amber/5' : 'border-bureau-rule hover:border-bureau-black'
                  }`}
                >
                  <span className={`flex w-full items-center justify-center overflow-hidden bg-bureau-surface ${mobile ? 'h-16' : fitGrid ? 'min-h-0 flex-1' : 'h-[92px]'}`}>
                    {img ? (
                      <Image src={img} alt="" width={180} height={92} className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105" />
                    ) : (
                      <span className="font-mono text-[8.5px] uppercase text-bureau-subtle">
                        {m.parts.filter((p) => !p.isFixed).length} {tr ? 'renkli parça' : 'color parts'}
                      </span>
                    )}
                  </span>
                  <span className={`${fitGrid ? 'truncate py-1 text-[9px]' : 'line-clamp-2 py-1.5 text-[10px]'} px-2 font-mono uppercase leading-tight tracking-wide ${active ? 'text-bureau-amber' : 'text-bureau-black'}`}>
                    {name}
                  </span>
                  {active && (
                    <span aria-hidden="true" className="absolute right-1 top-1 flex h-4 w-4 items-center justify-center bg-bureau-amber font-mono text-[9px] text-white">
                      ✓
                    </span>
                  )}
                </button>
              )
            })}
          </div>
          )}

          {selectedModel && !fitGrid && (() => {
            const imgs = selectedModel.images?.length ? selectedModel.images : selectedModel.thumbnail ? [selectedModel.thumbnail] : []
            return imgs.length > 0 ? (
              <ModelGallery images={imgs} name={getLocalizedValue(selectedModel.name, locale, selectedModel.modelId) ?? selectedModel.modelId} tr={tr} small={compact} />
            ) : null
          })()}

        </section>
      ) : (
        /* ── 02 PARÇA RENKLERİ ──────────────────────────────────── */
        <section className="space-y-3">
          <div className="flex items-center gap-2 border border-bureau-rule px-2.5 py-1.5">
            <span className="font-mono text-[9.5px] uppercase tracking-wide text-bureau-muted">{tr ? 'Model' : 'Model'}</span>
            <span className="min-w-0 flex-1 truncate font-mono text-[10.5px] uppercase tracking-wide text-bureau-black">
              {selectedModel ? getLocalizedValue(selectedModel.name, locale, selectedModel.modelId) : ''}
            </span>
            <button
              type="button"
              onClick={() => setStep('model')}
              className="focus-bureau flex-shrink-0 font-mono text-[9.5px] uppercase tracking-wide text-bureau-amber hover:underline"
            >
              {tr ? 'Değiştir' : 'Change'}
            </button>
          </div>

          {/* Taban / Gövde / Başlık sekmeleri — sekmeye geçmek o grubun ilk parçasını açar. */}
          {groups.length > 1 && (
            <div className="grid border border-bureau-black" style={{ gridTemplateColumns: `repeat(${groups.length}, minmax(0, 1fr))` }} role="tablist">
              {groups.map((g) => {
                const on = g.key === current?.key
                return (
                  <button
                    key={g.key}
                    type="button"
                    role="tab"
                    aria-selected={on}
                    onClick={() => g.rows[0] && setActivePart(g.rows[0].idx)}
                    className={`focus-bureau flex items-center justify-between gap-2 border-r border-bureau-black px-2.5 py-2 last:border-r-0 transition-colors ${
                      on ? 'bg-bureau-black text-bureau-white' : 'text-bureau-black hover:bg-bureau-surface'
                    }`}
                  >
                    <span className="truncate font-mono text-[10.5px] uppercase tracking-wider">{g.label}</span>
                    <span className={`font-mono text-[9.5px] tabular-nums ${on ? 'text-bureau-white/70' : 'text-bureau-subtle'}`}>
                      {String(g.rows.length).padStart(2, '0')}
                    </span>
                  </button>
                )
              })}
            </div>
          )}

          {compact ? (
            // Telefon: tek ekrana sığsın — parçalar yatay çipler, altında
            // YALNIZCA açık parçanın renk paleti.
            <div className="space-y-2.5">
              <div className="-mx-4 flex gap-1.5 overflow-x-auto px-4 [scrollbar-width:none]" role="tablist" aria-label={tr ? 'Parçalar' : 'Parts'}>
                {(current?.rows ?? []).map(({ slot, idx, part }) => {
                  const open = idx === activeRow?.idx
                  const mat = part.materials.find((x) => x.materialId === slot.materialId)
                  const partName = friendlyPartName(getLocalizedValue(part.name, locale, part.partId) ?? part.partId)
                  return (
                    <button
                      key={`${modelId}-${idx}`}
                      type="button"
                      role="tab"
                      aria-selected={open}
                      onClick={() => setActivePart(idx)}
                      className={`focus-bureau flex flex-shrink-0 items-center gap-1.5 border px-2.5 py-1.5 text-[12px] font-semibold ${
                        open ? 'border-bureau-amber text-bureau-amber' : 'border-bureau-rule text-bureau-black'
                      }`}
                    >
                      <span aria-hidden="true" className="h-3.5 w-3.5 rounded-full border border-bureau-black/30" style={{ backgroundColor: mat?.color }} />
                      {partName}
                    </button>
                  )
                })}
              </div>
              {activeRow && (() => {
                const { slot, idx, part } = activeRow
                const mat = part.materials.find((x) => x.materialId === slot.materialId)
                const matName = mat ? getLocalizedValue(mat.label, locale, mat.materialId) : ''
                return (
                  <div>
                    <div className="mb-1.5 flex items-center justify-between font-mono text-[10px] uppercase tracking-wider">
                      <span className="text-bureau-muted">{matName}</span>
                      {nextRow && (
                        <button type="button" onClick={() => setActivePart(nextRow.idx)} className="focus-bureau text-bureau-amber">
                          {tr ? 'Sonraki parça →' : 'Next part →'}
                        </button>
                      )}
                    </div>
                    <Swatches materials={part.materials} selected={slot.materialId} onSelect={(materialId) => selectMaterial('body', materialId, idx)} locale={locale} row />
                  </div>
                )
              })()}
            </div>
          ) : (
            <>
          <p className="font-mono text-[9.5px] uppercase tracking-wider text-bureau-subtle">
            {tr ? 'Bir parça seçin — sahnede parlar. Parçaya sahnede de tıklayabilirsiniz.' : 'Pick a part — it glows in the scene. You can also click parts in the scene.'}
          </p>

          {/* Parçalar: aynı anda YALNIZCA açık parçanın renkleri görünür. */}
          <ol className="space-y-1">
            {(current?.rows ?? []).map(({ slot, idx, part }) => {
              const open = idx === activeRow?.idx
              const partName = friendlyPartName(getLocalizedValue(part.name, locale, part.partId) ?? part.partId)
              const mat = part.materials.find((x) => x.materialId === slot.materialId)
              const matName = mat ? getLocalizedValue(mat.label, locale, mat.materialId) : ''
              const mod = mat ? (tr ? mat.priceModifierTRY : mat.priceModifierUSD) : 0
              return (
                <li
                  key={`${modelId}-${idx}`}
                  className={`border transition-colors ${open ? 'border-bureau-amber bg-bureau-amber/[0.06]' : 'border-bureau-rule hover:border-bureau-black'}`}
                >
                  <button
                    type="button"
                    aria-expanded={open}
                    onClick={() => setActivePart(idx)}
                    className="focus-bureau flex w-full items-center gap-2.5 px-2.5 py-2 text-left"
                  >
                    <span aria-hidden="true" className="h-5 w-5 flex-shrink-0 rounded-full border border-bureau-black/30" style={{ backgroundColor: mat?.color }} />
                    <span className="min-w-0 flex-1">
                      <span className={`block truncate text-[13px] font-semibold tracking-[-0.01em] ${open ? 'text-bureau-amber' : 'text-bureau-black'}`}>{partName}</span>
                      <span className="block truncate font-mono text-[9.5px] uppercase tracking-wide text-bureau-muted">
                        {matName}
                        {mod > 0 && <> · +{formatPrice(mod, currency, intlLocale)}</>}
                      </span>
                    </span>
                    <span aria-hidden="true" className={`font-mono text-[11px] transition-transform ${open ? 'rotate-90 text-bureau-amber' : 'text-bureau-subtle'}`}>›</span>
                  </button>
                  {open && (
                    <div className="px-2.5 pb-2.5">
                      <Swatches materials={part.materials} selected={slot.materialId} onSelect={(materialId) => selectMaterial('body', materialId, idx)} locale={locale} />
                      {nextRow && (
                        <button
                          type="button"
                          onClick={() => setActivePart(nextRow.idx)}
                          className="focus-bureau mt-2.5 font-mono text-[10px] uppercase tracking-wider text-bureau-amber hover:underline"
                        >
                          {tr ? 'Sonraki parça →' : 'Next part →'}
                        </button>
                      )}
                    </div>
                  )}
                </li>
              )
            })}
          </ol>
            </>
          )}
        </section>
      )}
    </div>
  )
}

/**
 * Telefon: modeller tek sırada yana kayan dikey kartlar. Fotoğraflar 3:4
 * olduğu için ürün kesilmeden sığar; sahneye daha çok yer kalır.
 */
function ModelRow({
  models,
  modelId,
  locale,
  onPick,
}: {
  models: LampModelDef[]
  modelId: string | null
  locale: string
  onPick: (id: string) => void
}) {
  const active = useRef<HTMLButtonElement>(null)
  // Seçili kart görünür kalsın (ör. üründen "Tasarla" ile gelince ortadaki model).
  useEffect(() => {
    const el = active.current
    const row = el?.parentElement
    if (el && row) row.scrollTo({ left: el.offsetLeft - (row.clientWidth - el.clientWidth) / 2, behavior: 'smooth' })
  }, [modelId])
  return (
    <div className="relative -mx-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none]" role="radiogroup" aria-label={locale === 'tr' ? 'Model seçimi' : 'Model selection'}>
      {models.map((m) => {
        const on = m.modelId === modelId
        const name = getLocalizedValue(m.name, locale, m.modelId) ?? m.modelId
        const img = m.images?.[0] ?? m.thumbnail
        return (
          <button
            key={m.modelId}
            ref={on ? active : undefined}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => !on && onPick(m.modelId)}
            className={`focus-bureau flex w-[98px] flex-shrink-0 flex-col border text-left ${on ? 'border-bureau-amber bg-bureau-amber/[0.06]' : 'border-bureau-rule'}`}
          >
            <span className="relative block h-[98px] w-full overflow-hidden bg-bureau-surface">
              {img && <Image src={`${img}${img.includes('?') ? '&' : '?'}w=294&h=294&fit=crop&auto=format`} alt="" fill sizes="98px" className="object-cover" />}
            </span>
            <span className={`w-full truncate px-2 py-1.5 text-[11.5px] font-semibold ${on ? 'text-bureau-amber' : 'text-bureau-black'}`}>{name}</span>
          </button>
        )
      })}
    </div>
  )
}

/**
 * Model kaydırıcısı (coverflow): ortadaki kart seçili model, yanlardakiler
 * perspektifle geride. Oklar / yandaki karta tıklama / ← → tuşları.
 */
function ModelSlider({
  models,
  modelId,
  locale,
  onPick,
  single = false,
}: {
  models: LampModelDef[]
  modelId: string | null
  locale: string
  onPick: (id: string) => void
  /** Telefonda: yalnızca ortadaki kart (yanlardakiler gizli). */
  single?: boolean
}) {
  const tr = locale === 'tr'
  const n = models.length
  const index = Math.max(0, models.findIndex((m) => m.modelId === modelId))
  const go = (d: number) => onPick(models[(((index + d) % n) + n) % n].modelId)

  return (
    <div
      className="flex min-h-0 flex-1 flex-col"
      role="region"
      aria-roledescription={tr ? 'kaydırıcı' : 'carousel'}
      aria-label={tr ? 'Model seçimi' : 'Model selection'}
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight') {
          e.preventDefault()
          go(1)
        } else if (e.key === 'ArrowLeft') {
          e.preventDefault()
          go(-1)
        }
      }}
    >
      <div className={`relative overflow-hidden [perspective:1100px] ${single ? 'h-[clamp(150px,24vh,220px)]' : 'min-h-[260px] flex-1'}`}>
        {models.map((m, k) => {
          let d = k - index
          if (d > n / 2) d -= n
          if (d < -n / 2) d += n
          const ad = Math.abs(d)
          const visible = single ? ad === 0 : ad <= 2
          const name = getLocalizedValue(m.name, locale, m.modelId) ?? m.modelId
          const img = m.images?.[0] ?? m.thumbnail
          return (
            <button
              key={m.modelId}
              type="button"
              tabIndex={d === 0 ? 0 : -1}
              aria-hidden={d !== 0}
              aria-label={name}
              onClick={() => (d === 0 ? undefined : go(d))}
              className="focus-bureau absolute left-1/2 top-1/2 flex h-[88%] w-[58%] flex-col border bg-bureau-white text-left shadow-[0_12px_30px_rgba(0,0,0,0.35)] transition-[transform,opacity] duration-500 ease-[cubic-bezier(0.2,0.7,0.1,1)] motion-reduce:transition-none"
              style={{
                transform: `translate(-50%, -50%) translateX(${d * 64}%) translateZ(${-ad * 140}px) rotateY(${-d * 38}deg)`,
                opacity: !visible ? 0 : ad === 2 ? 0.35 : ad === 1 ? 0.8 : 1,
                zIndex: 10 - ad,
                pointerEvents: visible ? 'auto' : 'none',
                borderColor: d === 0 ? 'rgb(var(--bureau-amber))' : 'rgb(var(--bureau-black))',
              }}
            >
              <span className="relative min-h-0 flex-1 overflow-hidden bg-bureau-surface">
                {img ? (
                  <Image src={img} alt="" fill sizes="240px" className="object-cover" />
                ) : (
                  <span className="absolute inset-0 flex items-center justify-center font-mono text-[9px] uppercase text-bureau-subtle">
                    {m.parts.filter((p) => !p.isFixed).length} {tr ? 'renkli parça' : 'color parts'}
                  </span>
                )}
              </span>
              <span className={`truncate border-t border-bureau-black px-3 py-2 text-[13px] font-semibold tracking-[-0.01em] ${d === 0 ? 'text-bureau-amber' : 'text-bureau-black'}`}>
                {name}
              </span>
            </button>
          )
        })}
        {n > 1 && (
          <>
            <button
              type="button"
              onClick={() => go(-1)}
              aria-label={tr ? 'Önceki model' : 'Previous model'}
              className="focus-bureau absolute left-1 top-1/2 z-20 flex h-9 w-9 -translate-y-1/2 items-center justify-center border border-bureau-black bg-bureau-white/90 font-mono text-[18px] text-bureau-black transition-colors hover:bg-bureau-black hover:text-bureau-white"
            >
              ‹
            </button>
            <button
              type="button"
              onClick={() => go(1)}
              aria-label={tr ? 'Sonraki model' : 'Next model'}
              className="focus-bureau absolute right-1 top-1/2 z-20 flex h-9 w-9 -translate-y-1/2 items-center justify-center border border-bureau-black bg-bureau-white/90 font-mono text-[18px] text-bureau-black transition-colors hover:bg-bureau-black hover:text-bureau-white"
            >
              ›
            </button>
          </>
        )}
      </div>
      <div className="mt-1 text-right font-mono text-[10px] tabular-nums text-bureau-muted" aria-live="polite">
        {String(index + 1).padStart(2, '0')}/{String(n).padStart(2, '0')}
      </div>
    </div>
  )
}

/**
 * Seçili modelin görselleri: küçük resim şeridi + tıklanınca tam ekran
 * görüntüleyici (ok tuşları / Esc, arka plana tıklayınca kapanır).
 */
function ModelGallery({ images, name, tr, small = false }: { images: string[]; name: string; tr: boolean; small?: boolean }) {
  const [open, setOpen] = useState<number | null>(null)

  useEffect(() => {
    if (open === null) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(null)
      if (e.key === 'ArrowRight') setOpen((i) => (i === null ? i : (i + 1) % images.length))
      if (e.key === 'ArrowLeft') setOpen((i) => (i === null ? i : (i - 1 + images.length) % images.length))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, images.length])

  return (
    <div>
      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {images.map((src, i) => (
          <button
            key={src + i}
            type="button"
            onClick={() => setOpen(i)}
            aria-label={`${name} — ${tr ? 'görsel' : 'image'} ${i + 1}`}
            className={`focus-bureau ${small ? 'h-12 w-12' : 'h-16 w-16'} flex-shrink-0 overflow-hidden border border-bureau-rule bg-bureau-surface transition-colors hover:border-bureau-amber`}
          >
            <Image src={src} alt="" width={64} height={64} className="h-full w-full object-cover" />
          </button>
        ))}
      </div>

      {open !== null && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={name}
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/85 p-4"
          onClick={() => setOpen(null)}
        >
          <div className="relative h-full max-h-[85vh] w-full max-w-[1100px]" onClick={(e) => e.stopPropagation()}>
            <Image src={images[open]} alt={`${name} ${open + 1}`} fill sizes="100vw" className="object-contain" />
          </div>
          <span className="absolute left-4 top-4 font-mono text-[11px] uppercase tracking-widest text-white/80">
            {name} · {String(open + 1).padStart(2, '0')}/{String(images.length).padStart(2, '0')}
          </span>
          <button
            type="button"
            onClick={() => setOpen(null)}
            aria-label={tr ? 'Kapat' : 'Close'}
            className="absolute right-4 top-3 px-2 py-1 font-mono text-[20px] text-white/80 hover:text-white"
          >
            ✕
          </button>
          {images.length > 1 && (
            <>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation()
                  setOpen((open - 1 + images.length) % images.length)
                }}
                aria-label={tr ? 'Önceki' : 'Previous'}
                className="absolute left-3 top-1/2 -translate-y-1/2 px-3 py-2 font-mono text-[24px] text-white/80 hover:text-white"
              >
                ‹
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation()
                  setOpen((open + 1) % images.length)
                }}
                aria-label={tr ? 'Sonraki' : 'Next'}
                className="absolute right-3 top-1/2 -translate-y-1/2 px-3 py-2 font-mono text-[24px] text-white/80 hover:text-white"
              >
                ›
              </button>
            </>
          )}
        </div>
      )}
    </div>
  )
}

/** Numaralı adım başlığı: "01  Model ............ 02 model". */
function StepHead({ n, title, aside }: { n: number | null; title: string; aside?: string }) {
  return (
    <div className="mb-2.5 flex items-center gap-2.5">
      {n !== null && (
        <span className="flex h-6 w-6 flex-shrink-0 items-center justify-center bg-bureau-black font-mono text-[10px] text-bureau-white">
          {String(n).padStart(2, '0')}
        </span>
      )}
      <span className="text-[14px] font-semibold tracking-[-0.01em] text-bureau-black">{title}</span>
      <span aria-hidden="true" className="h-px flex-1 bg-bureau-rule" />
      {aside && <span className="font-mono text-[9.5px] uppercase tabular-nums tracking-wider text-bureau-subtle">{aside}</span>}
    </div>
  )
}

type Mat = LampPart['materials'][number]

/**
 * Teknik parça adını okunur yapar: "h01-kanat01" → "Kanat 01",
 * "b04-ust-taban" → "Ust taban". Ad zaten okunur ise aynen kalır.
 */
export function friendlyPartName(raw: string) {
  let s = raw.trim().replace(/^[a-z]\d{1,2}[-_ ]+/i, '')
  s = s.replace(/[-_]+/g, ' ').replace(/([a-zçğıöşü])(\d)/gi, '$1 $2').replace(/\s+/g, ' ').trim()
  if (!s) return raw
  return s.charAt(0).toLocaleUpperCase('tr') + s.slice(1)
}

/** Büyük renk daireleri; seçili olanda halka + onay işareti. */
export function Swatches({
  materials,
  selected,
  onSelect,
  locale,
  row = false,
}: {
  materials: Mat[]
  selected: string | null
  onSelect: (materialId: string) => void
  locale: string
  /** Telefon: tek sırada yana kayar, daireler parmakla basılacak boyda. */
  row?: boolean
}) {
  return (
    <div className={row ? '-mx-4 flex gap-2.5 overflow-x-auto px-4 py-1 [scrollbar-width:none]' : 'flex flex-wrap gap-1.5'} role="radiogroup">
      {materials.map((m) => {
        const on = m.materialId === selected
        const label = getLocalizedValue(m.label, locale, m.materialId) ?? m.materialId
        return (
          <button
            key={m.materialId}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onSelect(m.materialId)}
            title={label}
            aria-label={label}
            className={`focus-bureau relative flex flex-shrink-0 items-center justify-center rounded-full border-2 transition-transform hover:scale-110 ${row ? 'h-8 w-8' : 'h-6 w-6'} ${
              on ? 'border-bureau-amber ring-2 ring-bureau-amber/30' : 'border-bureau-rule hover:border-bureau-black'
            }`}
            style={{ backgroundColor: m.color }}
          >
            {on && (
              <span aria-hidden="true" className="font-mono text-[9px] font-bold leading-none text-white [text-shadow:0_0_3px_rgba(0,0,0,0.8)]">
                ✓
              </span>
            )}
          </button>
        )
      })}
    </div>
  )
}

/**
 * "Tek renk" çubuğu (3B görüntüleyicinin altında): seçilen rengi o rengi
 * sunan TÜM parçalara tek tıkla uygular (hex'e göre) ve hepsi sahnede kısa
 * süre parlar. Varsayılan kapalı, tek bir küçük düğme; açılınca renkler.
 */
export function OneColourBar({ compact = false }: { compact?: boolean } = {}) {
  const locale = useLocale()
  const tr = locale === 'tr'
  const body = useConfiguratorStore((s) => s.body)
  const availableParts = useConfiguratorStore((s) => s.availableParts)
  const selectMaterial = useConfiguratorStore((s) => s.selectMaterial)
  const flashAll = useConfiguratorStore((s) => s.flashAll)
  const modelMode = useConfiguratorStore((s) => s.layoutMode === 'model' && !!s.modelId)
  const [open, setOpen] = useState(false)

  const parts = body.map((slot) => availableParts.find((p) => p.partId === slot.partId))
  if (!modelMode || parts.filter(Boolean).length < 2) return null
  const byColor = new Map<string, Mat>()
  for (const p of parts) for (const m of p?.materials ?? []) {
    const k = m.color.toLowerCase()
    if (!byColor.has(k)) byColor.set(k, m)
  }
  const colors = [...byColor.entries()]
  if (colors.length < 2) return null

  const apply = (hex: string) => {
    body.forEach((_, i) => {
      const match = parts[i]?.materials.find((x) => x.color.toLowerCase() === hex)
      if (match) selectMaterial('body', match.materialId, i)
    })
    flashAll()
  }

  return (
    <div className="pointer-events-auto flex max-w-full items-center gap-2 rounded-full border border-bureau-rule bg-bureau-white/80 px-2 py-1.5 shadow-[0_8px_24px_rgba(0,0,0,0.35)] backdrop-blur-[6px]">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label={tr ? 'Tümünü tek renge boya' : 'Paint it all one colour'}
        className="focus-bureau flex flex-shrink-0 items-center gap-2 rounded-full px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider text-bureau-black hover:text-bureau-amber"
      >
        <span aria-hidden="true" className="h-3.5 w-3.5 rounded-full bg-[conic-gradient(#f2a35e,#e23b3b,#3b6ee2,#3bd28f,#f2e35e,#f2a35e)]" />
        {!compact ? (tr ? 'Tümünü tek renge boya' : 'Paint it all one colour') : open ? null : tr ? 'Tek renk' : 'One colour'}
      </button>
      {open && (
        <div className={`flex min-w-0 items-center border-l border-bureau-rule pl-2 ${compact ? 'gap-2 overflow-x-auto py-0.5 [scrollbar-width:none]' : 'gap-1'}`}>
          {colors.map(([hex, m]) => {
            const label = getLocalizedValue(m.label, locale, m.materialId) ?? hex
            return (
              <button
                key={hex}
                type="button"
                title={label}
                aria-label={`${label} — ${tr ? 'tüm parçalara uygula' : 'apply to all parts'}`}
                onClick={() => apply(hex)}
                className={`focus-bureau flex-shrink-0 rounded-full border border-bureau-black/30 transition-transform hover:scale-125 ${compact ? 'h-7 w-7' : 'h-5 w-5'}`}
                style={{ backgroundColor: m.color }}
              />
            )
          })}
        </div>
      )}
    </div>
  )
}
