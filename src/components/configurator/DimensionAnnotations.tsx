'use client'

import { Line, Html } from '@react-three/drei'
import { useThree } from '@react-three/fiber'
import { useContext } from 'react'
import { StudioViewContext } from './StudioView'
import { useConfiguratorStore } from '@/lib/store/configurator'

// TechnicalGrid'in (Scene.tsx) rengiyle uyumlu, sahneyi boğmayan soluk
// mavi-gri — ölçü çizgileri dekoratif değil bilgilendirici olmalı.
const DIM_COLOR = '#5A6B8C'
const DASH_SIZE = 6 // mm
const GAP_SIZE = 4 // mm
const ARROW_SIZE = 10 // mm — ok başının uzunluğu
const ARROW_SPREAD = 4 // mm — ok başının açıklığı
const MARGIN = 40 // mm — ölçü çizgisinin modelden ne kadar dışarıda duracağı

type Vec3 = [number, number, number]

function Chevron({ points }: { points: [Vec3, Vec3, Vec3] }) {
  return <Line points={points} color={DIM_COLOR} lineWidth={1.5} />
}

function Label({ position, mm }: { position: Vec3; mm: number }) {
  // Ortografik kamerada (anasayfa stüdyosu) drei, distanceFactor'ı zoom ile
  // çarpıp etiketi dev boyutta çiziyordu; orada etiket sabit boyutta kalır.
  const ortho = useThree((s) => (s.camera as { isOrthographicCamera?: boolean }).isOrthographicCamera === true)
  return (
    <Html position={position} center distanceFactor={ortho ? undefined : 220} zIndexRange={[10, 0]}>
      <div className="whitespace-nowrap rounded-[2px] border border-bureau-fixed-black/30 bg-bureau-fixed-paper/90 px-1.5 py-0.5 font-mono text-[10px] tracking-wide text-bureau-fixed-black">
        {/* Ölçüler santimetre (Sanity'de mm girilir). */}
        {Math.round(mm / 10)} cm
      </div>
    </Html>
  )
}

/**
 * Custom Registry 3D viewer'ında, o an inşa edilen modelin GERÇEK
 * (ölçülen, mm cinsinden) toplam en/derinlik/boy değerlerini gösteren
 * kesikli ölçü çizgileri:
 *  - Modelin ÖNÜNDE (alt/zemin seviyesinde): EN (X ekseni)
 *  - Modelin SAĞINDA (alt/zemin seviyesinde): DERİNLİK (Z ekseni)
 *  - Modelin SOLUNDA (dikey): BOY (Y ekseni)
 *
 * SADECE interaktif Custom Registry'de gösterilir. Product card spin
 * kareleri üretilirken (?capture=1) HİÇ render edilmez — kamera her
 * kareyi farklı açıdan çektiği için, sahneye "yakılan" bir ölçü de
 * modelle birlikte dönüyormuş gibi görünürdü. Boy ölçüsü product
 * card'da bunun yerine sabit bir HTML rozeti olarak gösteriliyor (bkz.
 * ProductCardMedia.tsx + scripts/generate-spin-frames.ts'in ürettiği
 * meta.json) — asla dönmez.
 */
export function DimensionAnnotations() {
  const partCount = useConfiguratorStore((s) => s.stackPartCount)

  // Çizgilerin KONUMU ve UZUNLUĞU: modelin gerçek 3D geometrisinden
  // (STL/GLB ölçümü) — çizgiler her zaman modelin gerçek görünen
  // kenarlarına dokunmalı, aksi halde model ile ölçü çizgisi görsel
  // olarak uyuşmaz.
  const geomWidth = useConfiguratorStore((s) => s.stackWidth)
  const geomDepth = useConfiguratorStore((s) => s.stackDepth)
  const geomHeight = useConfiguratorStore((s) => s.stackTotalHeight)

  // Etiketlerde YAZAN mm değeri: SADECE Sanity Studio'daki parça başına
  // "Dimensions (mm)" alanından gelir (bkz. LampModel.tsx ->
  // getDisplayDimensions; alan boşsa geometriye düşer). Çizgilerin
  // konumundan KASITLI olarak bağımsız — ikisi farklı sayı gösterebilir.
  const labelWidth = useConfiguratorStore((s) => s.displayWidth)
  const labelDepth = useConfiguratorStore((s) => s.displayDepth)
  const labelHeight = useConfiguratorStore((s) => s.displayHeight)
  // Asılı (sarkıt) modelde boy çizgisi zeminden başlayıp havadaki boşluğu
  // da ölçeceği için ölçü çizgileri gösterilmez.
  const hangFromCeiling = useConfiguratorStore((s) => s.hangFromCeiling)
  // Stüdyo (sabit, geniş kadraj): ölçü çizgileri ve etiketler modelden daha
  // uzakta — 40 mm orada birkaç piksele düşüp etiketler modelin üstüne biniyordu.
  const studioView = useContext(StudioViewContext)
  const margin = studioView ? 120 : MARGIN
  const labelGap = studioView ? 45 : 0

  const isCaptureMode =
    typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('capture') === '1'

  if (hangFromCeiling || isCaptureMode || partCount === 0 || geomWidth <= 0 || geomDepth <= 0 || geomHeight <= 0) return null

  const halfW = geomWidth / 2
  const halfD = geomDepth / 2
  const height = geomHeight

  // ── EN (width) — modelin ÖNÜNDE, zemin seviyesinde, X ekseni boyunca ──
  const widthZ = halfD + margin
  const widthLine: [Vec3, Vec3] = [
    [-halfW, 0, widthZ],
    [halfW, 0, widthZ],
  ]
  const widthArrowLeft: [Vec3, Vec3, Vec3] = [
    [-halfW + ARROW_SIZE, ARROW_SPREAD, widthZ],
    [-halfW, 0, widthZ],
    [-halfW + ARROW_SIZE, -ARROW_SPREAD, widthZ],
  ]
  const widthArrowRight: [Vec3, Vec3, Vec3] = [
    [halfW - ARROW_SIZE, ARROW_SPREAD, widthZ],
    [halfW, 0, widthZ],
    [halfW - ARROW_SIZE, -ARROW_SPREAD, widthZ],
  ]

  // ── DERİNLİK (depth) — modelin SAĞINDA, zemin seviyesinde, Z ekseni boyunca ──
  const depthX = halfW + margin
  const depthLine: [Vec3, Vec3] = [
    [depthX, 0, -halfD],
    [depthX, 0, halfD],
  ]
  const depthArrowNear: [Vec3, Vec3, Vec3] = [
    [depthX + ARROW_SPREAD, 0, -halfD + ARROW_SIZE],
    [depthX, 0, -halfD],
    [depthX - ARROW_SPREAD, 0, -halfD + ARROW_SIZE],
  ]
  const depthArrowFar: [Vec3, Vec3, Vec3] = [
    [depthX + ARROW_SPREAD, 0, halfD - ARROW_SIZE],
    [depthX, 0, halfD],
    [depthX - ARROW_SPREAD, 0, halfD - ARROW_SIZE],
  ]

  // ── BOY (height) — modelin SOLUNDA, dikey, Y ekseni boyunca ──
  const heightX = -halfW - margin
  const heightLine: [Vec3, Vec3] = [
    [heightX, 0, 0],
    [heightX, height, 0],
  ]
  const heightArrowBottom: [Vec3, Vec3, Vec3] = [
    [heightX + ARROW_SPREAD, ARROW_SIZE, 0],
    [heightX, 0, 0],
    [heightX - ARROW_SPREAD, ARROW_SIZE, 0],
  ]
  const heightArrowTop: [Vec3, Vec3, Vec3] = [
    [heightX + ARROW_SPREAD, height - ARROW_SIZE, 0],
    [heightX, height, 0],
    [heightX - ARROW_SPREAD, height - ARROW_SIZE, 0],
  ]

  return (
    <group>
      {/* EN */}
      <Line points={widthLine} color={DIM_COLOR} lineWidth={1.5} dashed dashSize={DASH_SIZE} gapSize={GAP_SIZE} />
      <Chevron points={widthArrowLeft} />
      <Chevron points={widthArrowRight} />
      <Label position={[0, 0, widthZ + labelGap]} mm={labelWidth} />

      {/* DERİNLİK */}
      <Line points={depthLine} color={DIM_COLOR} lineWidth={1.5} dashed dashSize={DASH_SIZE} gapSize={GAP_SIZE} />
      <Chevron points={depthArrowNear} />
      <Chevron points={depthArrowFar} />
      <Label position={[depthX + labelGap, 0, 0]} mm={labelDepth} />

      {/* BOY */}
      <Line points={heightLine} color={DIM_COLOR} lineWidth={1.5} dashed dashSize={DASH_SIZE} gapSize={GAP_SIZE} />
      <Chevron points={heightArrowBottom} />
      <Chevron points={heightArrowTop} />
      <Label position={[heightX - labelGap, height / 2, 0]} mm={labelHeight} />
    </group>
  )
}