'use client'

import { useCallback, useRef } from 'react'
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
  paused?: boolean
  /** Tel kafes yanıp sönmez / nefes almaz (sabit opaklık). */
  steadyWire?: boolean
  /** Stüdyo: kamera ürüne yavaşça yaklaşır (anasayfa döngüsünde kapalı). */
  approach?: boolean
  interactive?: boolean
  /** Kadraj payları (px); telefonda footer yok, daha küçük. */
  framePad?: { top: number; bottom: number }
}

export function ConfiguratorCanvas({ onScreenshotReady, showHud = true, reveal, annotations = true, zoomable = true, paused = false, steadyWire = false, approach = false, interactive = true, framePad }: ConfiguratorCanvasProps) {
  return (
    <div className="relative h-full w-full">
      {showHud && (
        <>
          <CombinationCountBadge />
          <CameraFitButton />
        </>
      )}
      <StudioViewContext.Provider value={!!reveal}>
      <Scene grid={!reveal} orthographic={!!reveal} zoomable={zoomable} paused={paused} interactive={interactive}>
        <LampModel />
        <LightSimulator />
        {/* Gömülü stüdyoda kamera header'ın tel kafes açısıyla odayı kadrajlar. */}
        {reveal ? <StudioCameraFit approach={approach} pad={framePad} /> : <CameraFit />}
        <SpinCaptureHook />
        {annotations && <DimensionAnnotations />}
        {reveal && <WireReveal phase={reveal} steady={steadyWire} />}
        {reveal && <StudioRoom />}
        {onScreenshotReady && (
          <ScreenshotCapture onReady={onScreenshotReady} />
        )}
      </Scene>
      </StudioViewContext.Provider>
    </div>
  )
}