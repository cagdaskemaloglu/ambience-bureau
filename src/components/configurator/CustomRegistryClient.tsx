'use client'

import dynamic from 'next/dynamic'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useLocale } from 'next-intl'
import { useConfiguratorStore } from '@/lib/store/configurator'
import { useCartStore } from '@/lib/store/cart'
import { getOrCreateGuestSessionId } from '@/lib/supabase/auth'
import { getConfiguratorData } from '@/lib/queries'
import { FIXED_MATERIAL_ID } from '@/lib/modular'
import { CollectionPicker } from './CollectionPicker'
import { ControlPanel } from './ControlPanel'
import { MobileControlPanel } from './MobileControlPanel'
import { ConfigSummary } from './ConfigSummary'
import { CustomRegistryTutorial } from './CustomRegistryTutorial'
import { CombinationCountBadge } from './CombinationCountBadge'
import { CameraFitButton } from './CameraFitButton'
import { IotToggle } from './IotToggle'
import { OneColourBar } from './ModelPanel'
import type { RevealPhase } from './WireReveal'
import { StudioLoadBar } from './StudioLoadBar'
import { getLocalizedValue } from '@/lib/sanity'
import type { Collection, LampModelDef, LampPart, ProductConfiguratorPart } from '@/types'

const ConfiguratorCanvas = dynamic(
  () => import('./ConfiguratorCanvas').then((m) => m.ConfiguratorCanvas),
  { ssr: false }
)

/** Model anahtarını eşleştirir: birebir, olmazsa harf/rakam dışı karakterler
 *  yok sayılarak (Sanity'de "lambader-merdiven." gibi anahtarlar var; URL'ler
 *  noktasız gelebiliyor). Bulunamazsa undefined. */
function resolveModelId(models: { modelId: string }[] | null | undefined, id: string | undefined) {
  if (!id || !models?.length) return undefined
  if (models.some((m) => m.modelId === id)) return id
  const norm = (v: string) => v.toLocaleLowerCase('tr').replace(/[^\p{L}\p{N}]+/gu, '')
  return models.find((m) => norm(m.modelId) === norm(id))?.modelId
}

export function CustomRegistryClient({
  collections,
  initialCollectionKey,
  initialModelId,
  presetDesign,
  presetStatus,
  showTutorial = false,
  captureMode = false,
  embedded = false,
  embeddedLayout = 'desktop',
  onClose,
  onReady,
  reveal,
}: {
  /** embedded: tel kafesten materyale açılış evresi (bkz. WireReveal). */
  reveal?: RevealPhase
  /**
   * embedded: hangi yerleşim çizilsin. Gömülüyken diğeri HİÇ çizilmez — gizli
   * ikinci bir WebGL tuvali açılmasın, ekran görüntüsü yanlış tuvalden alınmasın.
   */
  embeddedLayout?: 'desktop' | 'mobile'
  /**
   * embedded: koleksiyon yüklenip model tuvalde ilk kez ölçülünce (çizilince)
   * bir kez çağrılır — anasayfadaki yükleme çubuğu bununla tamamlanır.
   */
  onReady?: () => void
  /**
   * Anasayfanın ilk ekranına gömülü açılış (HeroStudio). Mantık aynı; yalnızca
   * yerleşim: panel yarı saydam, "Koleksiyonu değiştir" yerine vitrine dönüş.
   */
  embedded?: boolean
  /** embedded: konfigüratörü kapatıp vitrine döner. */
  onClose?: () => void
  collections: Collection[]
  initialCollectionKey?: string
  /** Montajlı model koleksiyonunda açılışta seçilecek model (Daimi Envanter kartından gelir). */
  initialModelId?: string
  /** "Customize" butonundan gelen ürünün tam koleksiyon + parça/malzeme kombinasyonu. */
  presetDesign?: { collectionKey: string; parts: ProductConfiguratorPart[] } | null
  /** presetDesign neden null — kullanıcıya/admin'e sessizce boş ekran yerine sebep gösterilir. */
  presetStatus?: 'ok' | 'not-requested' | 'not-found' | 'not-configurable' | 'incomplete'
  /** Misafirlere ve Custom Registry'den daha önce sipariş vermemiş üyelere gösterilir. */
  showTutorial?: boolean
  /**
   * Sadece scripts/generate-spin-frames.ts tarafından kullanılır (?capture=1).
   * true olduğunda yan panel/tutorial/fiyat çubuğu YOK — sadece 3D canvas'ı
   * tam ekran render eder, böylece Puppeteer'ın ayarladığı viewport boyutu
   * birebir kare çözünürlüğü olur.
   */
  captureMode?: boolean
}) {
  const locale = useLocale()
  const [isLoadingParts, setIsLoadingParts] = useState(false)
  // Bu açılışta koleksiyon verisi hazır mı (yükleme bitti ya da gerekmedi).
  const [dataReady, setDataReady] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null)
  const screenshotFnRef = useRef<(() => string) | null>(null)

  const handleScreenshotReady = useCallback((fn: () => string) => {
    screenshotFnRef.current = fn
  }, [])

  const collectionKey = useConfiguratorStore((s) => s.collectionKey)
  // Tasarım sırasında sahnedeki parçalar tıklanabilir (bilgi kartı); ayrılınca kapanır.
  const setPickable = useConfiguratorStore((s) => s.setPickable)
  useEffect(() => {
    setPickable(!!collectionKey && !captureMode)
    return () => setPickable(false)
  }, [collectionKey, captureMode, setPickable])
  const setCollection = useConfiguratorStore((s) => s.setCollection)
  const loadPreset = useConfiguratorStore((s) => s.loadPreset)
  const clearCollection = useConfiguratorStore((s) => s.clearCollection)
  const base = useConfiguratorStore((s) => s.base)
  const body = useConfiguratorStore((s) => s.body)
  const head = useConfiguratorStore((s) => s.head)
  const lightColor = useConfiguratorStore((s) => s.lightColor)
  const lightBrightness = useConfiguratorStore((s) => s.lightBrightness)
  const getTotalPrice = useConfiguratorStore((s) => s.getTotalPrice)
  const getSelectedPart = useConfiguratorStore((s) => s.getSelectedPart)
  const getSelectedMaterial = useConfiguratorStore((s) => s.getSelectedMaterial)
  const addCartItem = useCartStore((s) => s.addItem)
  const openDrawer = useCartStore((s) => s.openDrawer)

  // presetStatus 'ok' değilse (ve preset gerçekten istenmişse) bunun NEDENİNİ
  // kullanıcıya/admin'e göster — sessizce boş koleksiyon seçim ekranına
  // düşmek, "Customize" butonunun neden çalışmadığını anlaşılmaz kılıyordu.
  const presetNotice =
    presetStatus === 'not-found'
      ? locale === 'tr'
        ? 'Bu ürün bulunamadı.'
        : 'This product could not be found.'
      : presetStatus === 'not-configurable'
        ? locale === 'tr'
          ? 'Bu ürün özelleştirmeye açık değil (Sanity: isConfigurable kapalı).'
          : 'This product is not configurable (Sanity: isConfigurable is off).'
        : presetStatus === 'incomplete'
          ? locale === 'tr'
            ? 'Bu ürün için Customize verisi eksik. Sanity\'de ürünün "Configurator Collection" ve "Configurator Preset Parça/Malzeme Kombinasyonu" alanlarını doldurup kaydedin.'
            : 'Customize data is missing for this product. Fill in and save the product\'s "Configurator Collection" and "Configurator Preset Parts" fields in Sanity.'
          : null

  // "Customize" butonundan gelen tam ürün preset'i varsa öncelikli olarak
  // onu yükle (Custom Registry'de düz koleksiyon seçiminden önce gelir).
  // Yoksa URL'den gelen düz koleksiyon key'i varsa otomatik seç.
  useEffect(() => {
    if (presetDesign) {
      handleLoadPresetDesign(presetDesign)
    } else if (initialCollectionKey && (initialCollectionKey !== collectionKey || embedded)) {
      // Anasayfaya gömülüyken her açılışta koleksiyon yeniden yüklenir: store
      // önceki ziyaretten aynı koleksiyonu taşısa da modelleri yüklü
      // olmayabilir; o zaman URL'deki model seçilemiyor, sahne boş kalıyordu.
      handleSelectCollection(initialCollectionKey, initialModelId)
    } else if (initialModelId && initialCollectionKey === collectionKey) {
      const st = useConfiguratorStore.getState()
      st.selectModel(resolveModelId(st.models, initialModelId) ?? initialModelId)
      setDataReady(true)
    } else {
      setDataReady(true)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [presetDesign, initialCollectionKey, initialModelId])

  /**
   * Koleksiyonun parçaları ve (Montajlı model yerleşiminde) modelleri.
   * demoParts/demoModels: sadece local demo koleksiyonlarında dolu (lib/bulletinDemo.ts).
   */
  async function fetchCollectionData(key: string) {
    const selected = collections.find((c) => c.key?.current === key) as
      | (Collection & { demoParts?: LampPart[]; demoModels?: LampModelDef[] })
      | undefined
    if (selected?.demoModels || selected?.demoParts) {
      return { selected, parts: selected.demoParts ?? [], models: selected.demoModels ?? null, modules: null }
    }
    return { selected, ...(await getConfiguratorData(key, selected?.layoutMode)) }
  }

  async function handleSelectCollection(key: string, modelId?: string) {
    setIsLoadingParts(true)
    try {
      const { selected: selectedCollection, parts, models, modules } = await fetchCollectionData(key)
      setCollection(key, parts, {
        baseTRY: selectedCollection?.hardwareBaseFeeTRY,
        baseUSD: selectedCollection?.hardwareBaseFeeUSD,
        iotTRY: selectedCollection?.iotFeeTRY,
        iotUSD: selectedCollection?.iotFeeUSD,
      }, {
        min: selectedCollection?.minBodyLayers,
        max: selectedCollection?.maxBodyLayers,
      }, {
        mode: selectedCollection?.layoutMode,
        hangFromCeiling: selectedCollection?.hangFromCeiling,
        models,
        modules,
      })
      // Anasayfaya gömülüyken model seçilmemişse ilk model açılır: tel kafes
      // sahnesinin yerinde hemen bir lamba durur, akış boş ekranla kesilmez.
      const startModel = resolveModelId(models, modelId) ?? (embedded && models?.length ? models[0].modelId : undefined)
      if (startModel) useConfiguratorStore.getState().selectModel(startModel)
    } catch (err) {
      console.error('Parçalar yüklenemedi:', err)
    } finally {
      setIsLoadingParts(false)
      setDataReady(true)
    }
  }

  async function handleLoadPresetDesign(design: { collectionKey: string; parts: ProductConfiguratorPart[] }) {
    setIsLoadingParts(true)
    try {
      const { selected: selectedCollection, parts, models, modules } = await fetchCollectionData(design.collectionKey)
      loadPreset(
        design.collectionKey,
        parts,
        {
          baseTRY: selectedCollection?.hardwareBaseFeeTRY,
          baseUSD: selectedCollection?.hardwareBaseFeeUSD,
          iotTRY: selectedCollection?.iotFeeTRY,
          iotUSD: selectedCollection?.iotFeeUSD,
        },
        design.parts,
        { min: selectedCollection?.minBodyLayers, max: selectedCollection?.maxBodyLayers },
        { mode: selectedCollection?.layoutMode, hangFromCeiling: selectedCollection?.hangFromCeiling, models, modules }
      )
    } catch (err) {
      console.error('Ürün kombinasyonu yüklenemedi:', err)
    } finally {
      setIsLoadingParts(false)
      setDataReady(true)
    }
  }

  async function handleRegisterDesign() {
    if (!collectionKey) return
    setIsSaving(true)
    setSaveError(null)

    try {
      // 1. Screenshot al
      let snapshotUrl: string | undefined
      if (screenshotFnRef.current) {
        try {
          const dataUrl = screenshotFnRef.current()
          const uploadRes = await fetch('/api/upload-snapshot', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ dataUrl, designRef: `snap-${Date.now()}` }),
          })
          if (uploadRes.ok) {
            const { url } = await uploadRes.json()
            snapshotUrl = url
          }
        } catch (snapErr) {
          console.warn('Screenshot alınamadı:', snapErr)
        }
      }

      const designCurrency: 'TRY' | 'USD' = locale === 'tr' ? 'TRY' : 'USD'

      const parts: Array<{
        slotType: 'base' | 'body' | 'head'
        partId: string
        materialId: string
        price: number
      }> = []

      const cartParts: Array<{
        slotType: 'base' | 'body' | 'head'
        partId: string
        materialId: string
        priceTRY: number
        priceUSD: number
      }> = []

      function pushSlot(slotType: 'base' | 'body' | 'head', bodyIndex?: number) {
        const part = getSelectedPart(slotType, bodyIndex)
        const material = getSelectedMaterial(slotType, bodyIndex)
        if (!part || !material) return
        const priceTRY = part.basePriceTRY + material.priceModifierTRY
        const priceUSD = part.basePriceUSD + material.priceModifierUSD
        parts.push({ slotType, partId: part.partId, materialId: material.materialId, price: locale === 'tr' ? priceTRY : priceUSD })
        cartParts.push({ slotType, partId: part.partId, materialId: material.materialId, priceTRY, priceUSD })
      }

      pushSlot('base')
      body.forEach((_, idx) => pushSlot('body', idx))
      pushSlot('head')

      // Boru rengi sabittir ama BOYU müşterinin seçimidir: üretim doğru boyu
      // kessin diye o da parça olarak kaydedilir.
      const { modular, fixedParts } = useConfiguratorStore.getState()
      const pipe = modular?.modules.find((m) => m.kind === 'pipe' && m.moduleId === modular.sel.pipe)
      for (const part of fixedParts.filter((p) => pipe?.parts.some((x) => x.partId === p.partId))) {
        const row = { slotType: 'body' as const, partId: part.partId, materialId: FIXED_MATERIAL_ID }
        parts.push({ ...row, price: locale === 'tr' ? part.basePriceTRY : part.basePriceUSD })
        cartParts.push({ ...row, priceTRY: part.basePriceTRY, priceUSD: part.basePriceUSD })
      }

      const guestSessionId = getOrCreateGuestSessionId()
      const totalPrice = getTotalPrice(locale as 'tr' | 'en')
      const totalPriceTRY = getTotalPrice('tr')
      const totalPriceUSD = getTotalPrice('en')

      const res = await fetch('/api/custom-design', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          collectionKey,
          // iotEnabled: akıllı (ESP32) değilse atölyede yazılım istasyonu atlanır.
          designData: { currency: designCurrency, parts, lightColor, lightBrightness, iotEnabled: useConfiguratorStore.getState().iotEnabled },
          totalPrice,
          guestSessionId,
          snapshotUrl,
        }),
      })

      if (!res.ok) {
        const data = await res.json()
        throw new Error(data.error ?? 'Bilinmeyen hata')
      }

      const { design } = await res.json()

      addCartItem({
        id: `custom-${design.id}`,
        type: 'custom',
        registryNo: design.design_ref,
        name: { tr: 'Özel Tasarım', en: 'Custom Design' },
        priceTRY: totalPriceTRY,
        priceUSD: totalPriceUSD,
        quantity: 1,
        customDesign: { collectionKey, parts: cartParts },
      })

      setSaveSuccess(design.design_ref)

      // Sepet her ekranda header'dan açılan panelde: konfigüratörden çıkılmaz.
      openDrawer()
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Tasarım kaydedilemedi.')
    } finally {
      setIsSaving(false)
    }
  }

  // Hazır sinyali: veri geldi + model tuvalde ölçüldü (stackTotalHeight > 0),
  // ardından iki kare (tuval boyansın). Parçasız/boş açılışta 2,5 sn sonra.
  const stackTotalHeight = useConfiguratorStore((s) => s.stackTotalHeight)
  const readyFired = useRef(false)
  const onReadyRef = useRef(onReady)
  onReadyRef.current = onReady
  useEffect(() => {
    if (!onReady || readyFired.current || !dataReady || isLoadingParts) return
    // Bayrak, çağrı GERÇEKTEN planlandığında konur; ölçü hemen yeniden
    // değişse bile (yedek yükseklik → gerçek yükseklik) planlanan kare iptal
    // edilmez — iptal edilirse sinyal hiç gelmiyordu.
    const fire = () => {
      if (readyFired.current) return
      readyFired.current = true
      requestAnimationFrame(() => requestAnimationFrame(() => onReadyRef.current?.()))
    }
    if (stackTotalHeight > 0) {
      fire()
      return
    }
    const t = setTimeout(fire, 2500)
    return () => clearTimeout(t)
  }, [onReady, dataReady, isLoadingParts, stackTotalHeight])

  // ── Gömülü stüdyoda MODEL DEĞİŞİMİ: açılıştakiyle aynı akış — yükleme
  // çubuğu (%60 → %100, en az 1 sn), yeni model önce tel kafes olarak
  // çizilir, sonra alttan üste materyalle açılır.
  const modelId = useConfiguratorStore((s) => s.modelId)
  const [swapStage, setSwapStage] = useState<'idle' | 'loading' | 'done'>('idle')
  const [swapHidden, setSwapHidden] = useState(false)
  // Telefon: form gizlenip sahne büyür.
  const [expanded, setExpanded] = useState(false)
  const prevModel = useRef<string | null>(null)
  const swapAt = useRef(0)
  const swapTimers = useRef<number[]>([])
  useEffect(() => {
    const prev = prevModel.current
    prevModel.current = modelId
    if (!embedded || reveal !== 'reveal' || !prev || !modelId || prev === modelId) return
    // Modülerde yalnızca taban/boru/başlık değişir; lamba yerinde kalır,
    // her denemede baştan açılış animasyonu oynatılmaz.
    if (useConfiguratorStore.getState().modular) return
    swapTimers.current.forEach((t) => window.clearTimeout(t))
    swapTimers.current = []
    swapAt.current = performance.now()
    setSwapHidden(true)
    setSwapStage('loading')
  }, [modelId, embedded, reveal])
  useEffect(() => {
    if (swapStage !== 'loading' || stackTotalHeight <= 0) return
    const wait = Math.max(0, swapAt.current + 850 - performance.now())
    swapTimers.current.push(
      window.setTimeout(() => {
        setSwapStage('done')
        swapTimers.current.push(window.setTimeout(() => setSwapHidden(false), 150))
        swapTimers.current.push(window.setTimeout(() => setSwapStage('idle'), 400))
      }, wait)
    )
  }, [swapStage, stackTotalHeight])
  useEffect(() => () => swapTimers.current.forEach((t) => window.clearTimeout(t)), [])
  const effectiveReveal: RevealPhase | undefined = reveal && (reveal === 'hidden' || swapHidden ? 'hidden' : 'reveal')

  useEffect(() => {
    if (!saveSuccess) return
    const timeout = setTimeout(() => setSaveSuccess(null), 5000)
    return () => clearTimeout(timeout)
  }, [saveSuccess])

  // Gömülüyken "Koleksiyonu değiştir" konfigüratörü kapatır (seçim anasayfada).
  const changeCollection = () => {
    clearCollection()
    if (embedded) onClose?.()
  }
  const changeLabel = embedded
    ? locale === 'tr' ? 'Vitrine dön' : 'Back to showcase'
    : locale === 'tr' ? 'Koleksiyonu Değiştir' : 'Change Collection'

  // Capture modu: tüm hook'lar çağrıldıktan SONRA erken dönüş — sadece
  // 3D canvas'ı tam ekran render eder, hiçbir yan panel/tutorial/fiyat
  // çubuğu yok (bkz. scripts/generate-spin-frames.ts).
  if (captureMode) {
    return (
      <div className="h-full w-full">
        <ConfiguratorCanvas onScreenshotReady={handleScreenshotReady} />
      </div>
    )
  }

  // Fiyat özeti + Kaydet — scroll'un DIŞINDA, tek satır, panelin hemen altında
  const summaryBlock = (
  collectionKey && !isLoadingParts && (
    <div className="flex-shrink-0 border-t border-bureau-black bg-bureau-white p-3 dark:border-bureau-dark-line-blue">
      <ConfigSummary onRegister={handleRegisterDesign} compact />
      {isSaving && (
        <p className="mt-2 text-center font-mono text-[11px] uppercase text-bureau-muted">
          {locale === 'tr' ? 'Kaydediliyor...' : 'Saving...'}
        </p>
      )}
      {saveError && <p className="mt-2 text-center text-[12px] text-red-600">{saveError}</p>}
      {saveSuccess && (
        <div className="mt-2 border border-bureau-amber bg-bureau-amber/5 p-3 text-center">
          <p className="font-mono text-[11px] uppercase tracking-wide text-bureau-amber">
            {locale === 'tr' ? 'Kayıt Onaylandı' : 'Registration Confirmed'}
          </p>
          <p className="mt-1 text-[12px]">{saveSuccess}</p>
          <button onClick={() => openDrawer()} className="btn-bureau-outline mt-3 w-full">
            {locale === 'tr' ? 'Sepete Git' : 'Go to Cart'}
          </button>
        </div>
      )}
    </div>
  )
  )

  // Gömülü (masaüstü) özet: çerçevesiz form altında, zemin rengi yok.
  const embeddedSummary = collectionKey && !isLoadingParts && (
    <div className="flex-shrink-0 pt-3">
      <ConfigSummary onRegister={handleRegisterDesign} compact />
      {isSaving && (
        <p className="mt-2 text-center font-mono text-[11px] uppercase text-bureau-muted">{locale === 'tr' ? 'Kaydediliyor...' : 'Saving...'}</p>
      )}
      {saveError && <p className="mt-2 text-center text-[12px] text-red-600">{saveError}</p>}
      {saveSuccess && (
        <div className="mt-2 border border-bureau-amber bg-bureau-amber/5 p-3 text-center">
          <p className="font-mono text-[11px] uppercase tracking-wide text-bureau-amber">{locale === 'tr' ? 'Kayıt Onaylandı' : 'Registration Confirmed'}</p>
          <p className="mt-1 text-[12px]">{saveSuccess}</p>
          <button onClick={() => openDrawer()} className="btn-bureau-outline mt-3 w-full">{locale === 'tr' ? 'Sepete Git' : 'Go to Cart'}</button>
        </div>
      )}
    </div>
  )

  const activeCollection = collections.find((c) => c.key?.current === collectionKey) ?? null

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden lg:flex-row">
      <CustomRegistryTutorial locale={locale as 'tr' | 'en'} active={showTutorial} />

      {/* ── DESKTOP, ANASAYFAYA GÖMÜLÜ: ilk ekranın yerleşimi birebir korunur.
          Tuval tel kafes sahnesinin yerinde (tüm ilk ekran, model ortada);
          solda koleksiyon künyesi (seçim listesinin yerinde), sağda parça/
          model menüsü (Büro Bülteni + vitrin kartının yerinde). ── */}
      {embedded && embeddedLayout === 'desktop' && (
        <div className="relative min-h-0 flex-1">
          <div className="absolute inset-0">
            <ConfiguratorCanvas
              onScreenshotReady={handleScreenshotReady}
              showHud={false}
              reveal={effectiveReveal}
              approach
              // Kart, sahnenin üstündeki sol künye ve sağ tahsis formunun altına girmesin.
              cardInset={{ left: 420, right: 430 }}
            />
          </div>
          <div aria-hidden="true" className="studio-vignette pointer-events-none absolute inset-0" />
          {swapStage !== 'idle' && (
            <StudioLoadBar stage={swapStage} tr={locale === 'tr'} className="absolute left-1/2 top-6 z-30 w-[min(360px,28%)] -translate-x-1/2" />
          )}
          <div className="pointer-events-none relative z-10 grid h-full grid-cols-[minmax(280px,370px)_minmax(0,1fr)_minmax(300px,380px)] gap-8 px-9 pb-[72px] pt-8">
            <div className="pointer-events-auto relative flex min-h-0 min-w-0 flex-col justify-center">
              {/* Geri + yol: sol üstte, pusulanın sağında. */}
              <div className="absolute left-[64px] top-0">
                <StudioCrumbs collection={activeCollection} locale={locale} onBack={changeCollection} />
              </div>
              <StudioCollectionInfo collection={activeCollection} locale={locale} onBack={changeCollection} />
            </div>
            <div className="relative min-w-0">
              {/* Rozet sağda, "Sığdır"ın altında: sol üstteki geri/yol ile çakışmasın. */}
              <CombinationCountBadge position="right-3 top-[52px]" />
              <CameraFitButton />
              {/* "Tek renk": sahnenin altında, formdan ayrı sade bir çubuk. */}
              <div className="pointer-events-none absolute inset-x-0 bottom-2 flex justify-center">
                <OneColourBar />
              </div>
            </div>
            {/* Tahsis formu: çerçevesiz, doğrudan sahnenin zemininde. */}
            <div className="pointer-events-auto flex min-h-0 min-w-0 flex-col overflow-hidden">
              <div className="flex min-h-0 flex-1 flex-col overflow-y-auto" id="tutorial-scope">
                {!collectionKey || isLoadingParts ? (
                  <div className="flex h-40 items-center justify-center">
                    <span className="font-mono text-[11px] uppercase text-bureau-muted">
                      {locale === 'tr' ? 'Yükleniyor...' : 'Loading...'}
                    </span>
                  </div>
                ) : (
                  <ControlPanel hideIot fill />
                )}
              </div>
              {embeddedSummary}
            </div>
          </div>
        </div>
      )}

      {/* ── DESKTOP: yan yana; fiyat/kaydet çubuğu panelin kendi altında ── */}
      {!embedded && (
      <div className="hidden min-h-0 flex-1 lg:flex">
        <div className="flex min-h-0 flex-1 border-r border-bureau-black">
          <ConfiguratorCanvas onScreenshotReady={handleScreenshotReady} />
        </div>
        <div
          className={`flex flex-shrink-0 flex-col overflow-hidden ${
            embedded ? 'w-[400px] bg-bureau-white/90 backdrop-blur-[6px]' : 'w-[460px]'
          }`}
        >
          <div className="flex-1 overflow-y-auto p-4" id="tutorial-scope">
            {!collectionKey ? (
              <div>
                {presetNotice && (
                  <div className="mb-3 border border-red-600 bg-red-50 p-3 text-[12px] leading-relaxed text-red-700">
                    {presetNotice}
                  </div>
                )}
                <h2 className="mb-3 font-mono text-[11px] uppercase tracking-wide text-bureau-muted">
                  {locale === 'tr' ? 'Bir Koleksiyon Seçin' : 'Select a Collection'}
                </h2>
                <CollectionPicker collections={collections} activeKey={collectionKey} onSelect={handleSelectCollection} />
              </div>
            ) : isLoadingParts ? (
              <div className="flex h-40 items-center justify-center">
                <span className="font-mono text-[11px] uppercase text-bureau-muted">
                  {locale === 'tr' ? 'Yükleniyor...' : 'Loading...'}
                </span>
              </div>
            ) : (
              <div className="space-y-5">
                <button onClick={changeCollection} className="font-mono text-[10.5px] uppercase tracking-wide text-bureau-muted hover:text-bureau-amber">
                  ← {changeLabel}
                </button>
                <ControlPanel />
              </div>
            )}
          </div>

          {summaryBlock}
        </div>
      </div>

      )}

      {/* ── TELEFON/TABLET, ANASAYFAYA GÖMÜLÜ (uygulama görünümü): üstte canlı
          3B görüntüleyici (tel kafes oda, tek renk çubuğu), altında başlık +
          IoT + model kaydırıcısı / renk menüsü (masaüstüyle aynı işlevler),
          en altta sabit fiyat + kaydet. ── */}
      {embedded && embeddedLayout === 'mobile' && (
        <div className="flex min-h-0 flex-1 flex-col">
          {/* Görüntüleyici kalan alanı doldurur; form altta sığar — sayfa kaymaz. */}
          <div className="relative min-h-[170px] flex-1 overflow-hidden">
            <ConfiguratorCanvas
              onScreenshotReady={handleScreenshotReady}
              showHud={false}
              reveal={effectiveReveal}
              approach
              // Küçük sahne: pusula ve ölçü etiketleri lambayı örtmesin (ölçü
              // köşede yazar); lamba alanı doldurur, iki parmakla yaklaşılır.
              gizmo={false}
              bloom={0.3}
              annotations={false}
              framePad={{ top: 44, bottom: 52 }}
              frameFill={0.94}
            />
            <div aria-hidden="true" className="studio-vignette pointer-events-none absolute inset-0" />
            {swapStage !== 'idle' && (
              <StudioLoadBar stage={swapStage} tr={locale === 'tr'} className="absolute inset-x-4 top-3 z-10" />
            )}
            <StudioMobileHead collection={activeCollection} locale={locale} expanded={expanded} onExpand={() => setExpanded((v) => !v)} />
          </div>
          {/* Formun boyu sabit: adım değişince sahne küçülüp büyümez. */}
          <div
            className={`flex-shrink-0 overflow-y-auto px-4 pb-2 pt-2.5 [scrollbar-width:none] ${expanded ? 'hidden' : 'h-[min(262px,39.5svh)]'}`}
            id="tutorial-scope-mobile"
          >
            {!collectionKey || isLoadingParts ? (
              <div className="flex h-24 items-center justify-center">
                <span className="font-mono text-[11px] uppercase text-bureau-muted">{locale === 'tr' ? 'Yükleniyor...' : 'Loading...'}</span>
              </div>
            ) : (
              <ControlPanel hideIot modelSlider />
            )}
          </div>
          <div className="flex-shrink-0 border-t border-bureau-rule px-4 pb-3">{embeddedSummary}</div>
        </div>
      )}

      {/* ── MOBİL (ayrı konfigüratör sayfası): viewer üstte, panel altta ── */}
      {!embedded && (
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden lg:hidden">
        {!collectionKey ? (
          <div className="flex-1 overflow-y-auto p-4">
            {presetNotice && (
              <div className="mb-3 border border-red-600 bg-red-50 p-3 text-[12px] leading-relaxed text-red-700">
                {presetNotice}
              </div>
            )}
            <h2 className="mb-3 font-mono text-[11px] uppercase tracking-wide text-bureau-muted">
              {locale === 'tr' ? 'Bir Koleksiyon Seçin' : 'Select a Collection'}
            </h2>
            <CollectionPicker collections={collections} activeKey={collectionKey} onSelect={handleSelectCollection} />
          </div>
        ) : (
          <>
            {/* 3D Viewer — üst %50 (önceden %60'tı; seçim paneline daha
                fazla yer açmak için %10 küçültüldü, kalan alan bu). */}
            <div className="relative min-h-0 flex-1 overflow-hidden border-b border-bureau-black">
              {embedded && swapStage !== 'idle' && (
                <StudioLoadBar stage={swapStage} tr={locale === 'tr'} className="absolute inset-x-4 top-3 z-10" />
              )}
              <ConfiguratorCanvas onScreenshotReady={handleScreenshotReady} reveal={embedded ? effectiveReveal : undefined} approach={embedded} />
            </div>

            {/* Parts paneli — alt %50 (önceden %40'tı, %10 büyütüldü) */}
            <div className="min-h-0 flex-1 overflow-y-auto" id="tutorial-scope-mobile">
              {isLoadingParts ? (
                <div className="flex h-full items-center justify-center">
                  <span className="font-mono text-[11px] uppercase text-bureau-muted">
                    {locale === 'tr' ? 'Yükleniyor...' : 'Loading...'}
                  </span>
                </div>
              ) : (
                <MobileControlPanel
                  onClearCollection={changeCollection}
                  clearLabel={embedded ? (locale === 'tr' ? 'Vitrin' : 'Showcase') : undefined}
                  onRegister={handleRegisterDesign}
                  isSaving={isSaving}
                  saveError={saveError}
                  saveSuccess={saveSuccess}
                  onGoCart={() => openDrawer()}
                />
              )}
            </div>
          </>
        )}
      </div>
      )}
    </div>
  )
}

/**
 * Gömülü stüdyonun sol sütunu: seçilen koleksiyonun künyesi. Koleksiyon
 * listesinin durduğu yerde açılır — ziyaretçinin gözü aynı noktada kalır.
 */
function StudioCollectionInfo({
  collection,
  locale,
  onBack,
}: {
  collection: Collection | null
  locale: string
  onBack: () => void
}) {
  const tr = locale === 'tr'
  const models = useConfiguratorStore((s) => s.models)
  const parts = useConfiguratorStore((s) => s.availableParts)
  const layoutMode = useConfiguratorStore((s) => s.layoutMode)
  const modular = useConfiguratorStore((s) => s.modular)
  const bodyLimits = useConfiguratorStore((s) => s.bodyLimits)
  const modelId = useConfiguratorStore((s) => s.modelId)
  const key = collection?.key.current ?? ''
  const name = (collection && getLocalizedValue(collection.name, locale, key)) || key
  // Büyük başlık ürünün (modelin) adı; seri/koleksiyon adı üstte küçük.
  const model = models.find((m) => m.modelId === modelId)
  const title = (model && getLocalizedValue(model.name, locale, model.modelId)) || name
  const desc = collection ? getLocalizedValue(collection.description, locale, '') : ''
  const pad = (n: number) => String(n).padStart(2, '0')
  const count = (kind: 'base' | 'pipe' | 'head') => pad(modular?.modules.filter((m) => m.kind === kind).length ?? 0)
  const facts: Array<[string, string]> = modular
    ? [
        [tr ? 'Taban' : 'Bases', count('base')],
        [tr ? 'Boru boyu' : 'Pipe lengths', count('pipe')],
        [tr ? 'Başlık' : 'Heads', count('head')],
        [tr ? 'Renk' : 'Colour', tr ? 'Her parça ayrı' : 'Per part'],
      ]
    : layoutMode === 'model'
      ? [
          [tr ? 'Yerleşim' : 'Layout', tr ? 'Montajlı model' : 'Assembled model'],
          [tr ? 'Model' : 'Models', pad(models.length)],
          [tr ? 'Renk' : 'Colour', tr ? 'Her parça ayrı' : 'Per part'],
        ]
      : [
          [tr ? 'Yerleşim' : 'Layout', tr ? 'Üst üste dizilim' : 'Stacked'],
          [tr ? 'Parça' : 'Parts', pad(parts.length)],
          [tr ? 'Gövde katmanı' : 'Body layers', `${bodyLimits.min}–${bodyLimits.max}`],
          [tr ? 'Renk' : 'Colour', tr ? 'Her parça ayrı' : 'Per part'],
        ]
  return (
    <div className="animate-drawer-in">
      <div className="mb-6">
        <IotToggle size="lg" />
      </div>
      <p className="font-mono text-[10px] uppercase tracking-widest text-bureau-muted">
        {tr ? 'Form 104-B · Özel Tahsis' : 'Form 104-B · Custom Allocation'}
      </p>
      {title !== name && <p className="mt-2 text-[15px] font-semibold tracking-[-0.01em] text-bureau-muted">{name}</p>}
      <h1 className="mt-0.5 text-[30px] font-semibold leading-[0.95] tracking-[-0.04em] text-bureau-black sm:text-[36px] lg:text-[40px]">
        {title}
        <span className="text-bureau-amber">.</span>
      </h1>
      {desc && <p className="mt-2 max-w-[52ch] text-[13px] leading-relaxed text-bureau-muted">{desc}</p>}
      <dl className="mt-5 border-t border-bureau-rule">
        {facts.map(([k, v]) => (
          <div key={k} className="flex items-baseline justify-between gap-4 border-b border-bureau-rule py-2 font-mono text-[10.5px] uppercase tracking-wider">
            <dt className="text-bureau-muted">{k}</dt>
            <dd className="tabular-nums text-bureau-black">{v}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 max-w-[46ch] text-[12px] leading-relaxed text-bureau-subtle">
        {tr
          ? 'Sahneyi sürükleyerek çevirin, tekerlekle yaklaşın. Seçimler sağdaki tahsis formunda.'
          : 'Drag to orbit, scroll to zoom. Choices live in the allocation form on the right.'}
      </p>
    </div>
  )
}

/**
 * Telefon stüdyosunun sahne üstü katmanı: ad + ölçü (sol üst), kadraj ve
 * tam ekran (sağ üst), tek renk ve akıllı cihaz (alt köşeler). Forma değil
 * sahneye yerleşir ki form alçak, görüntüleyici büyük kalsın.
 */
function StudioMobileHead({
  collection,
  locale,
  expanded,
  onExpand,
}: {
  collection: Collection | null
  locale: string
  expanded: boolean
  onExpand: () => void
}) {
  const tr = locale === 'tr'
  const models = useConfiguratorStore((s) => s.models)
  const modelId = useConfiguratorStore((s) => s.modelId)
  const modular = useConfiguratorStore((s) => !!s.modular)
  const iot = useConfiguratorStore((s) => s.iotEnabled)
  const toggleIot = useConfiguratorStore((s) => s.toggleIot)
  const fit = useConfiguratorStore((s) => s.requestCameraFit)
  const w = useConfiguratorStore((s) => s.displayWidth)
  const d = useConfiguratorStore((s) => s.displayDepth)
  const h = useConfiguratorStore((s) => s.displayHeight)
  const hanging = useConfiguratorStore((s) => s.hangFromCeiling)
  const key = collection?.key.current ?? ''
  const name = (collection && getLocalizedValue(collection.name, locale, key)) || key
  const model = models.find((m) => m.modelId === modelId)
  const title = (model && getLocalizedValue(model.name, locale, model.modelId)) || (modular ? (tr ? 'Kendi birleşiminiz' : 'Your own mix') : name)
  const cm = (mm: number) => Math.round(mm / 10)
  const iconBtn =
    'focus-bureau pointer-events-auto flex h-10 w-10 items-center justify-center rounded-full border border-bureau-rule bg-bureau-white/80 text-bureau-black backdrop-blur-[6px]'
  return (
    <div className="pointer-events-none absolute inset-0 z-10">
      <div className="absolute left-4 right-[108px] top-3">
        <h2 className="truncate text-[16px] font-semibold leading-tight tracking-[-0.02em] text-bureau-black">
          {title}
          <span className="text-bureau-amber">.</span>
        </h2>
        {!hanging && h > 0 && (
          <p className="mt-0.5 font-mono text-[10px] tabular-nums text-bureau-muted">
            {tr ? 'Boy' : 'H'} {cm(h)} · {cm(w)} × {cm(d)} cm
          </p>
        )}
      </div>
      <div className="absolute right-3 top-2.5 flex gap-1.5">
        <button type="button" onClick={fit} aria-label={tr ? 'Lambanın tamamını göster' : 'Show the whole lamp'} className={iconBtn}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M12 3v18M8 7l4-4 4 4M8 17l4 4 4-4" />
          </svg>
        </button>
        <button
          type="button"
          onClick={onExpand}
          aria-pressed={expanded}
          aria-label={expanded ? (tr ? 'Formu geri aç' : 'Show the form') : tr ? 'Sahneyi büyüt' : 'Enlarge the view'}
          className={iconBtn}
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d={expanded ? 'M9 3v6H3M15 21v-6h6M15 3v6h6M9 21v-6H3' : 'M3 9V3h6M21 15v6h-6M21 9V3h-6M3 15v6h6'} />
          </svg>
        </button>
      </div>
      <div className="absolute inset-x-3 bottom-2.5 flex items-center justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex">
            <OneColourBar compact />
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={iot}
          onClick={toggleIot}
          className="focus-bureau pointer-events-auto flex h-9 flex-shrink-0 items-center gap-2 rounded-full border border-bureau-rule bg-bureau-white/80 pl-3 pr-1.5 font-mono text-[10px] uppercase tracking-wider text-bureau-black backdrop-blur-[6px]"
        >
          {tr ? 'Akıllı' : 'Smart'}
          <span aria-hidden="true" className={`relative h-5 w-9 rounded-full transition-colors ${iot ? 'bg-bureau-amber' : 'bg-bureau-rule'}`}>
            <span className={`absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-white transition-transform ${iot ? 'translate-x-4' : ''}`} />
          </span>
        </button>
      </div>
    </div>
  )
}

/**
 * Stüdyonun sol üstü: geri düğmesi + bulunulan yer (Koleksiyonlar / seri).
 * Pusulanın sağında durur.
 */
function StudioCrumbs({ collection, locale, onBack }: { collection: Collection | null; locale: string; onBack: () => void }) {
  const tr = locale === 'tr'
  const key = collection?.key.current ?? ''
  const name = (collection && getLocalizedValue(collection.name, locale, key)) || key
  return (
    <nav aria-label={tr ? 'Konum' : 'Location'} className="pointer-events-auto flex items-center gap-3 whitespace-nowrap font-mono text-[11px] uppercase tracking-wider">
      <button
        type="button"
        onClick={onBack}
        className="focus-bureau flex items-center gap-1.5 border border-bureau-black px-2.5 py-1 font-semibold text-bureau-black transition-colors hover:border-bureau-amber hover:text-bureau-amber"
      >
        ← {tr ? 'Geri' : 'Back'}
      </button>
      <span className="flex items-center gap-1.5 text-bureau-muted">
        <button type="button" onClick={onBack} className="focus-bureau hover:text-bureau-amber">
          {tr ? 'Koleksiyonlar' : 'Collections'}
        </button>
        <span aria-hidden="true" className="text-bureau-subtle">/</span>
        <span className="text-bureau-black">{name}</span>
      </span>
    </nav>
  )
}
