'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { Scene } from './Scene'
import { LampModel } from './LampModel'
import { LightSimulator } from './LightSimulator'
import { CameraFit } from './CameraFit'
import { CameraFitButton } from './CameraFitButton'
import { SpinCaptureHook } from './SpinCaptureHook'
import { DimensionAnnotations } from './DimensionAnnotations'
import { ScreenshotCapture } from './ScreenshotCapture'
import { CombinationCountBadge } from './CombinationCountBadge'
import { WireReveal, type RevealPhase } from './WireReveal'
import { StudioRoom } from './StudioRoom'
import { StudioCameraFit } from './StudioCameraFit'
import { StudioViewContext } from './StudioView'
import { ControlsSign3D } from './ControlsSign3D'
import { useLocale } from 'next-intl'
import { useConfiguratorStore } from '@/lib/store/configurator'
import { PartCard, PartHint } from './PartCard'

interface ConfiguratorCanvasProps {
  onScreenshotReady?: (fn: () => string) => void
  /**
   * Kombinasyon rozeti + kadraj düğmesi tuvalin köşelerinde. Anasayfaya gömülü
   * stüdyoda tuval tüm ilk ekrana yayılır; rozetler orta sütunda ayrıca çizilir.
   */
  showHud?: boolean
  /** Anasayfadaki gömülü açılış: tel kafesten alttan üste materyale geçiş. */
  reveal?: RevealPhase
  /** Ölçü etiketleri (anasayfa vitrininde kapalı). */
  annotations?: boolean
  zoomable?: boolean
  gizmo?: boolean
  bloom?: number
  paused?: boolean
  /** Tel kafes yanıp sönmez / nefes almaz (sabit opaklık). */
  steadyWire?: boolean
  /** Stüdyo: kamera ürüne yavaşça yaklaşır (anasayfa döngüsünde kapalı). */
  approach?: boolean
  interactive?: boolean
  /** Kadraj payları (px); telefonda footer yok, daha küçük. */
  framePad?: { top: number; bottom: number }
  /** Telefon: lamba, kullanılabilir yüksekliğin bu oranını doldurur (oda kenarlardan taşar). */
  frameFill?: number
  /** Sahnede tıklanan parçanın bilgi kartı (vitrin sahnesinde kapalı). */
  partCard?: boolean
  /** Kartın girmeyeceği kenar payları (px): sahnenin üstündeki yan sütunlar. */
  cardInset?: { left: number; right: number }
}

export function ConfiguratorCanvas({ onScreenshotReady, showHud = true, reveal, annotations = true, zoomable = true, gizmo = true, bloom, paused = false, steadyWire = false, approach = false, interactive = true, framePad, frameFill, partCard = true, cardInset }: ConfiguratorCanvasProps) {
  const tr = useLocale() === 'tr'
  // Kılavuz yalnızca geniş ekranda (telefonda dokunmatik).
  const [wide, setWide] = useState(false)
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)')
    const sync = () => setWide(mq.matches)
    sync()
    mq.addEventListener('change', sync)
    return () => mq.removeEventListener('change', sync)
  }, [])
  // Parça seçimi: sahne çevirmek için sürüklemek boş alana "tıklama"
  // sayılmasın — basılan yer ile bırakılan yer yakınsa kart kapanır.
  const pickable = useConfiguratorStore((s) => s.pickable)
  const downAt = useRef<{ x: number; y: number } | null>(null)
  const handleMissed = useCallback((e: MouseEvent) => {
    const d = downAt.current
    if (d && Math.hypot(e.clientX - d.x, e.clientY - d.y) > 6) return
    const st = useConfiguratorStore.getState()
    if (st.focus) st.setFocus(null)
  }, [])
  return (
    <div
      className="relative h-full w-full"
      onPointerDownCapture={(e) => {
        downAt.current = { x: e.clientX, y: e.clientY }
      }}
    >
      {pickable && interactive && partCard && (
        <>
          <PartCard inset={cardInset} />
          <PartHint />
        </>
      )}
      {showHud && (
        <>
          <CombinationCountBadge />
          <CameraFitButton />
        </>
      )}
      <StudioViewContext.Provider value={!!reveal}>
      <Scene grid={!reveal} orthographic={!!reveal} zoomable={zoomable} gizmo={gizmo} bloom={bloom} paused={paused} interactive={interactive} onPointerMissed={pickable && partCard ? handleMissed : undefined}>
        <LampModel />
        <LightSimulator />
        {/* Gömülü stüdyoda kamera header'ın tel kafes açısıyla odayı kadrajlar. */}
        {reveal ? <StudioCameraFit approach={approach} pad={framePad} fill={frameFill} /> : <CameraFit />}
        <SpinCaptureHook />
        {annotations && <DimensionAnnotations />}
        {reveal && <WireReveal phase={reveal} steady={steadyWire} />}
        {reveal && <StudioRoom />}
        {/* Fare kılavuzu: arka duvarın sol ucunda 3B tabela (masaüstü, etkileşimli sahne). */}
        {reveal && interactive && wide && <ControlsSign3D tr={tr} zoom={zoomable} />}
        {onScreenshotReady && (
          <ScreenshotCapture onReady={onScreenshotReady} />
        )}
      </Scene>
      </StudioViewContext.Provider>
    </div>
  )
}