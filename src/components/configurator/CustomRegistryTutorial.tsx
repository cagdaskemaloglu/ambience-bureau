'use client'

import { useEffect, useMemo, useRef, useState, useCallback } from 'react'
import { useConfiguratorStore } from '@/lib/store/configurator'

interface TutorialStep {
  selector: string | null // null = son adım: belirli bir hedef yok, ekrana herhangi bir tıklama biter
  /** Bu adım ancak koleksiyonda bu slot varsa gösterilir (ör. sarkıtta taban yok). */
  requires?: 'base' | 'body' | 'head'
  titleTr: string
  titleEn: string
  descTr: string
  descEn: string
}

const STEPS: TutorialStep[] = [
  {
    selector: 'picker-base',
    requires: 'base',
    titleTr: 'Taban',
    titleEn: 'Base',
    descTr: 'Başlamak için bir TABAN modeli seçin.',
    descEn: 'Select a BASE model to begin.',
  },
  {
    selector: 'material-base',
    requires: 'base',
    titleTr: 'Renk',
    titleEn: 'Color',
    descTr: 'Şimdi bu taban için bir renk/malzeme seçin.',
    descEn: 'Now choose a color/material for this base.',
  },
  {
    selector: 'continue-to-body',
    requires: 'base',
    titleTr: 'Devam',
    titleEn: 'Continue',
    descTr: 'Farklı renkleri rahatça deneyin. Hazır olduğunuzda bir sonraki adıma geçmek için bu butona tıklayın.',
    descEn: 'Try as many colors as you like. When you\u2019re ready, click this button to move to the next step.',
  },
  {
    selector: 'picker-body',
    requires: 'body',
    titleTr: 'Gövde',
    titleEn: 'Body',
    descTr: 'Bir GÖVDE modeli ekleyin. İstediğiniz kadar (en az 2 önerilir) ekleyerek tasarımınızın boyunu ayarlayabilirsiniz.',
    descEn: 'Add a BODY model. Add as many as you like (2+ recommended) to adjust the height of your design.',
  },
  {
    selector: 'remove-body-0',
    requires: 'body',
    titleTr: 'Kaldırma',
    titleEn: 'Removal',
    descTr: 'Şimdi de eklediğiniz bir gövde modelini tasarımdan çıkarmayı deneyin.',
    descEn: 'Now try removing a body model you just added.',
  },
  {
    selector: 'continue-to-head',
    requires: 'body',
    titleTr: 'Devam',
    titleEn: 'Continue',
    descTr: 'Gövde eklemeyi tamamladığınızda Başlık adımına geçmek için bu butona tıklayın.',
    descEn: 'When you\u2019re done adding bodies, click this button to continue to the Head step.',
  },
  {
    selector: 'picker-head',
    requires: 'head',
    titleTr: 'Başlık',
    titleEn: 'Head',
    descTr: 'Bir BAŞLIK modeli ekleyerek tasarımınızı tamamlayın.',
    descEn: 'Add a HEAD model to complete your design.',
  },
  {
    selector: null,
    titleTr: 'Tamamlandı',
    titleEn: 'Complete',
    descTr: 'Tasarımınız tamamlandı. Turu bitirmek ve modeli temizlemek için ekranın herhangi bir yerine tıklayın ya da aşağıdaki "Bitir" butonuna basın.',
    descEn: 'Your design is complete. Click anywhere on the screen, or press the "Finish" button below, to end the tour and clear the model.',
  },
]

const SCOPE_ID_DESKTOP = 'tutorial-scope'
const SCOPE_ID_MOBILE = 'tutorial-scope-mobile'
const PAD = 6 // hedefin etrafındaki spot ışığı boşluğu (px)

interface Rect {
  top: number
  left: number
  width: number
  height: number
}

function MouseClickIcon() {
  return (
    <svg width="22" height="30" viewBox="0 0 22 30" fill="none" className="flex-shrink-0">
      <rect x="1" y="1" width="20" height="28" rx="10" stroke="currentColor" strokeWidth="1.6" />
      <line x1="11" y1="1" x2="11" y2="12" stroke="currentColor" strokeWidth="1.6" />
      <path d="M1 11 A10 10 0 0 1 11 1 V11 Z" fill="currentColor" fillOpacity="0.85" />
    </svg>
  )
}

function TapIcon() {
  return (
    <svg width="26" height="30" viewBox="0 0 26 30" fill="none" className="flex-shrink-0">
      <circle cx="13" cy="14" r="7" stroke="currentColor" strokeWidth="1.6" />
      <circle cx="13" cy="14" r="2.2" fill="currentColor" />
      <path d="M13 24 L13 29 M8 27 L18 27" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  )
}

export function CustomRegistryTutorial({
  locale,
  active,
}: {
  locale: 'tr' | 'en'
  active: boolean
}) {
  const collectionKey = useConfiguratorStore((s) => s.collectionKey)
  const [stepIndex, setStepIndex] = useState(0)
  // Koleksiyonda olmayan slotların adımlarını atla (ör. sarkıt: sadece başlık;
  // masa lambası: gövde yok). Sabit parçalar zaten seçim listesinde değil.
  const availableParts = useConfiguratorStore((st) => st.availableParts)
  const bodyMax = useConfiguratorStore((st) => st.bodyLimits.max)
  const modelMode = useConfiguratorStore((st) => st.layoutMode === 'model')
  const steps = useMemo(
    () =>
      STEPS.filter((st) => {
        // Montajlı modelde tur yok: taban/gövde/başlık adımları uymuyor,
        // panel zaten tek ekran (model + parça renkleri).
        if (modelMode) return false
        if (!st.requires) return true
        if (st.requires === 'body' && bodyMax <= 0) return false
        return availableParts.some((p) => p.slotType === st.requires)
      }),
    [availableParts, bodyMax, modelMode]
  )
  const [dismissed, setDismissed] = useState(false)
  const [isDesktop, setIsDesktop] = useState(true)
  const [rect, setRect] = useState<Rect | null>(null)
  const rafRef = useRef<number | null>(null)
  const attachedElRef = useRef<Element | null>(null)

  // Tutorial açıkça mouse/sol-tık etkileşimi içeriyor — sadece masaüstü
  // (lg breakpoint) düzeninde çalışır; mobilde her iki panel de (gizli
  // olsa da) DOM'da bulunduğu için hedef seçimi çakışabilir.
  useEffect(() => {
    function check() {
      setIsDesktop(window.innerWidth >= 1024)
    }
    check()
    window.addEventListener('resize', check)
    return () => window.removeEventListener('resize', check)
  }, [])

  const findTarget = useCallback((selector: string): HTMLElement | null => {
    const scope = document.getElementById(isDesktop ? SCOPE_ID_DESKTOP : SCOPE_ID_MOBILE)
    if (!scope) return null
    const el = scope.querySelector<HTMLElement>(`[data-tutorial="${selector}"]`)
    if (!el) return null
    // display:none / henüz DOM'a girmemiş elemanları ele
    if (el.offsetParent === null && el.getClientRects().length === 0) return null
    return el
  }, [isDesktop])

  const advance = useCallback(() => {
    setStepIndex((i) => {
      const next = i + 1
      if (next >= steps.length) {
        setDismissed(true)
        return i
      }
      return next
    })
  }, [steps.length])

  // Tutorial'dan çıkış — "Atla" veya son adımın tamamlanması. İkisinde de
  // kullanıcının pratik amaçlı yaptığı taban/gövde/başlık seçimlerini
  // sıfırlıyoruz (koleksiyon seçili kalır) ki gerçek tasarımına temiz bir
  // sayfadan başlasın.
  const handleDismiss = useCallback(() => {
    useConfiguratorStore.getState().reset()
    setDismissed(true)
  }, [])

  // Aktif adımın hedefini bul, boyutunu takip et, tıklayınca ilerlet.
  useEffect(() => {
    if (!active || dismissed || !collectionKey || steps.length === 0) return

    const step = steps[stepIndex]
    let cancelled = false

    // Son adım: belirli bir hedef yok — spot ışığı kapanır. Ekranın/
    // sayfanın (mobilde dokunma, masaüstünde tıklama) HERHANGİ bir
    // yerine yapılan tıklama, bilgi çubuğundaki "Bitir" butonuna
    // basılmış gibi algılanır (handleDismiss — tasarımı sıfırlar ve
    // turu kapatır). BİLİNEREK böyle: kullanıcı son adımda tasarımı
    // değiştirmeye devam etmek isterse (ör. başlığın rengini
    // değiştirmek), yapacağı İLK tıklama turu bitirip tasarımı
    // sıfırlayacaktır — bu artık istenen davranış.
    if (step.selector === null) {
      setRect(null)
      const handleAnyClick = () => handleDismiss()
      document.addEventListener('click', handleAnyClick)
      return () => document.removeEventListener('click', handleAnyClick)
    }

    function poll() {
      if (cancelled) return
      const el = findTarget(step.selector as string)
      if (el) {
        const r = el.getBoundingClientRect()
        setRect({ top: r.top, left: r.left, width: r.width, height: r.height })
        if (attachedElRef.current !== el) {
          attachedElRef.current = el
          el.addEventListener('click', advance, { once: true })
        }
      } else {
        setRect(null)
      }
      rafRef.current = requestAnimationFrame(poll)
    }
    poll()

    return () => {
      cancelled = true
      if (rafRef.current) cancelAnimationFrame(rafRef.current)
      if (attachedElRef.current) {
        attachedElRef.current.removeEventListener('click', advance)
        attachedElRef.current = null
      }
    }
  }, [active, dismissed, collectionKey, stepIndex, steps, findTarget, advance, handleDismiss])

  if (!active || dismissed || !collectionKey || steps.length === 0) return null

  const step = steps[stepIndex]
  const isFinalStep = step.selector === null
  const title = `${locale === 'tr' ? 'Adım' : 'Step'} ${stepIndex + 1} — ${locale === 'tr' ? step.titleTr : step.titleEn}`
  const desc = locale === 'tr' ? step.descTr : step.descEn

  const holeTop = rect ? rect.top - PAD : 0
  const holeLeft = rect ? rect.left - PAD : 0
  const holeWidth = rect ? rect.width + PAD * 2 : 0
  const holeHeight = rect ? rect.height + PAD * 2 : 0

  return (
    <>
      {rect && (
        <>
          {/* Spot ışığının etrafındaki 4 karartma paneli — mobilde sadece
              görsel (scroll/dokunmayı engellemez); masaüstünde tıklamayı
              hedefe yönlendirmek için engelleyici kalır. */}
          <div style={{ position: 'fixed', zIndex: 9998, top: 0, left: 0, right: 0, height: Math.max(holeTop, 0), background: 'rgba(0,0,0,0.55)', pointerEvents: isDesktop ? 'auto' : 'none' }} />
          <div style={{ position: 'fixed', zIndex: 9998, top: holeTop + holeHeight, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.55)', pointerEvents: isDesktop ? 'auto' : 'none' }} />
          <div style={{ position: 'fixed', zIndex: 9998, top: holeTop, left: 0, width: Math.max(holeLeft, 0), height: holeHeight, background: 'rgba(0,0,0,0.55)', pointerEvents: isDesktop ? 'auto' : 'none' }} />
          <div style={{ position: 'fixed', zIndex: 9998, top: holeTop, left: holeLeft + holeWidth, right: 0, height: holeHeight, background: 'rgba(0,0,0,0.55)', pointerEvents: isDesktop ? 'auto' : 'none' }} />

          {/* Hedefi çerçeveleyen amber halka */}
          <div
            style={{
              position: 'fixed',
              zIndex: 9999,
              top: holeTop,
              left: holeLeft,
              width: holeWidth,
              height: holeHeight,
              border: '2px solid #E6792E',
              borderRadius: 4,
              boxShadow: '0 0 0 4px rgba(230,121,46,0.25)',
              pointerEvents: 'none',
            }}
          />
        </>
      )}

      {/* Bilgi çubuğu — hem masaüstünde hem mobilde ÜST (model/canvas
          görünümünü kapatmasın, hedef alan zaten daha aşağıda) */}
      <div
        style={{ position: 'fixed', zIndex: 9999 }}
        className="top-4 left-1/2 w-[min(92vw,480px)] -translate-x-1/2 surface-space-blue border border-bureau-black shadow-lg dark:border-bureau-dark-line-blue dark:bg-bureau-dark-line-blue"
      >
        <div className="flex items-center justify-between border-b border-bureau-rule bg-bureau-black px-4 py-2 dark:border-white/20 dark:bg-black/30">
          <span className="font-mono text-[9px] uppercase tracking-[0.2em] text-white/70">
            FORM 300 // {locale === 'tr' ? 'OPERATÖR EĞİTİMİ' : 'OPERATOR TRAINING'}
          </span>
          <span className="font-mono text-[9px] uppercase tracking-[0.2em] text-bureau-amber">
            {stepIndex + 1} / {steps.length}
          </span>
        </div>

        <div className="px-4 py-3.5">
          <p className="mb-1 font-mono text-[9.5px] uppercase tracking-wide text-bureau-amber dark:text-white">{title}</p>
          <p className="mb-3 text-[13px] leading-snug text-bureau-black dark:text-white">{desc}</p>

          <div className="flex items-center justify-between">
            {isFinalStep ? (
              <div className="flex items-center gap-2 text-bureau-muted dark:text-white/70">
                {isDesktop ? <MouseClickIcon /> : <TapIcon />}
                <span className="font-mono text-[9.5px] uppercase tracking-wide">
                  {isDesktop
                    ? (locale === 'tr' ? 'Devam etmek için ekrana tıklayın' : 'Click anywhere to continue')
                    : (locale === 'tr' ? 'Devam etmek için ekrana dokunun' : 'Tap anywhere to continue')}
                </span>
              </div>
            ) : (
              <div className="flex items-center gap-2 text-bureau-muted dark:text-white/70">
                {isDesktop ? <MouseClickIcon /> : <TapIcon />}
                <span className="font-mono text-[9.5px] uppercase tracking-wide">
                  {isDesktop
                    ? (locale === 'tr' ? 'İşaretli alana tıklayın' : 'Click the highlighted area')
                    : (locale === 'tr' ? 'İşaretli alana dokunun' : 'Tap the highlighted area')}
                </span>
              </div>
            )}
            <button
              onClick={handleDismiss}
              className={
                isFinalStep
                  ? 'btn-bureau-amber text-[10px]'
                  : 'font-mono text-[9.5px] uppercase tracking-wider text-bureau-subtle hover:text-bureau-black dark:text-white/70 dark:hover:text-white'
              }
            >
              {isFinalStep
                ? (locale === 'tr' ? 'Bitir' : 'Finish')
                : (locale === 'tr' ? 'Atla ✕' : 'Skip ✕')}
            </button>
          </div>
        </div>
      </div>
    </>
  )
}