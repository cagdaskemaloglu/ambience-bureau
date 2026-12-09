'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { useSTLGeometry, useGLTFGeometry, isGLTFUrl } from '@/lib/hooks/useModelGeometry'

export interface PartDimensions {
  width: number
  height: number
  depth: number
  // Model, kendi yerel orijinine göre X/Z eksenlerinde ille de ortalanmış
  // olmayabilir — toplam model bounding box'ını (LampModel.tsx'te) doğru
  // hesaplayabilmek için ham min/max değerleri de taşıyoruz.
  minX: number
  maxX: number
  minZ: number
  maxZ: number
  /** Dikey sınırlar — "Blender konumu" yerleşiminde modeli zemine oturtmak/asmak için. */
  minY: number
  maxY: number
}

interface ModelMeshProps {
  url: string
  color: string
  roughness: number
  metalness: number
  position?: [number, number, number]
  /** Radyan. Sadece "Blender konumu" yerleşiminde Sanity'deki rotasyon düzeltmesi için. */
  rotation?: [number, number, number]
  /** false: geometri merkeze taşınmaz, dosyadaki (Blender) konum korunur. Varsayılan true. */
  centered?: boolean
  onDimensionsCalculated?: (dimensions: PartDimensions) => void
  /**
   * Yarı saydam filament malzemeleri için (bkz. material.ts'teki
   * isTranslucent/opacity alanları). Verilmezse (opak malzeme) tamamen
   * dolgun render edilir.
   */
  opacity?: number
  /**
   * Bu parçanın kendi ışık mekanizmasını barındırdığını (başlık/head)
   * belirtir — verilirse malzeme, hedef yoğunluğa doğru yumuşakça
   * (useFrame damp ile) parlayıp sönen bir "emissive" kazanır. Mesafeye
   * bağlı gerçek ışık (LightSimulator) fiziksel olarak çok zayıf kaldığı
   * için, "ışığın görünür etkisi" burada garanti ediliyor — ayrı bir
   * obje eklemeden, parçanın kendi malzemesi parlıyor.
   */
  glowColor?: string
  targetGlowIntensity?: number
  /** Verilirse parça tıklanabilir (stüdyoda renk menüsünde o parçayı açar). */
  onSelect?: () => void
  /** Her değişimde parçanın kenarları tel kafes çizgisiyle belirip söner
   *  (renk menüsünde düzenlenen parçayı gösterir). 0/undefined: yok. */
  outlineTick?: number
  /** Kalıcı kenar çizgisi (0–1): sahnede seçili parça 1, fare üstündeki ~0.45. */
  outlineLevel?: number
  /** Fare parçanın üstüne gelince / ayrılınca. */
  onHover?: (on: boolean) => void
}

const OUTLINE_HOLD_MS = 900
const OUTLINE_FADE_MS = 700

/**
 * Seçili parçanın kenar çizgileri (sitenin tel kafes diliyle): parça
 * seçilince ya da rengi değişince belirir, kısa süre kalır, yumuşakça söner.
 * Derinlik testi kapalı — parça başka parçaların arkasında kalsa da görünür.
 */
function PartOutline({ geometry, tick, level = 0 }: { geometry: THREE.BufferGeometry; tick?: number; level?: number }) {
  const edges = useMemo(() => new THREE.EdgesGeometry(geometry, 28), [geometry])
  useEffect(() => () => edges.dispose(), [edges])
  const mat = useRef<THREE.LineBasicMaterial>(null)
  const startedAt = useRef<number | null>(null)
  useEffect(() => {
    if (tick) startedAt.current = performance.now()
  }, [tick])
  useFrame(() => {
    const m = mat.current
    if (!m) return
    const t0 = startedAt.current
    let pulse = 0
    if (t0 !== null) {
      const t = performance.now() - t0
      pulse = t < OUTLINE_HOLD_MS ? 0.95 : Math.max(0, 0.95 * (1 - (t - OUTLINE_HOLD_MS) / OUTLINE_FADE_MS))
      if (pulse <= 0) startedAt.current = null
    }
    m.opacity = Math.max(pulse, level * 0.95)
  })
  if (!tick && !level) return null
  return (
    <lineSegments geometry={edges} renderOrder={5}>
      <lineBasicMaterial ref={mat} color="#d6e4ff" transparent opacity={0} depthTest={false} depthWrite={false} toneMapped={false} />
    </lineSegments>
  )
}

/** Bu kadar pikselden fazla sürüklenen tıklama sahneyi çevirmektir, seçim değil. */
const CLICK_DRAG_PX = 6

/** Tıklanabilir parça: imleç el olur, tıklama arkadaki parçalara geçmez. */
function selectHandlers(onSelect?: () => void, onHover?: (on: boolean) => void) {
  if (!onSelect) return {}
  return {
    onClick: (e: { stopPropagation: () => void; delta: number }) => {
      e.stopPropagation()
      if (e.delta > CLICK_DRAG_PX) return
      onSelect()
    },
    onPointerOver: (e: { stopPropagation: () => void; pointerType?: string }) => {
      e.stopPropagation()
      document.body.style.cursor = 'pointer'
      if (e.pointerType !== 'touch') onHover?.(true)
    },
    onPointerOut: () => {
      document.body.style.cursor = ''
      onHover?.(false)
    },
  }
}

function useReportDimensions(
  geometry: THREE.BufferGeometry,
  onDimensionsCalculated?: (dimensions: PartDimensions) => void
) {
  useEffect(() => {
    if (!onDimensionsCalculated) return
    if (!geometry.boundingBox) geometry.computeBoundingBox()
    const box = geometry.boundingBox
    if (!box) return
    onDimensionsCalculated({
      width: box.max.x - box.min.x,
      height: box.max.y - box.min.y,
      depth: box.max.z - box.min.z,
      minX: box.min.x,
      maxX: box.max.x,
      minZ: box.min.z,
      maxZ: box.max.z,
      minY: box.min.y,
      maxY: box.max.y,
    })
  }, [geometry, onDimensionsCalculated])
}

function useGlowMaterial(
  materialRef: React.RefObject<THREE.MeshStandardMaterial | null>,
  glowColor: string | undefined,
  targetGlowIntensity: number | undefined
) {
  const currentIntensity = useRef(0)

  useFrame((_, delta) => {
    const material = materialRef.current
    if (!material) return
    const target = targetGlowIntensity ?? 0
    currentIntensity.current = THREE.MathUtils.damp(currentIntensity.current, target, 6, delta)
    material.emissiveIntensity = currentIntensity.current
    if (glowColor) material.emissive.set(glowColor)
  })
}

function STLMesh({ url, color, roughness, metalness, position = [0, 0, 0], rotation, centered = true, onDimensionsCalculated, opacity, glowColor, targetGlowIntensity, onSelect, outlineTick, outlineLevel, onHover }: ModelMeshProps) {
  const geometry = useSTLGeometry(url, centered)
  useReportDimensions(geometry, onDimensionsCalculated)
  const materialRef = useRef<THREE.MeshStandardMaterial>(null)
  useGlowMaterial(materialRef, glowColor, targetGlowIntensity)

  return (
    <mesh geometry={geometry} position={position} rotation={rotation} castShadow receiveShadow {...selectHandlers(onSelect, onHover)}>
      <meshStandardMaterial
        ref={materialRef}
        color={color}
        roughness={roughness}
        metalness={metalness}
        emissive="#000000"
        emissiveIntensity={0}
        opacity={opacity ?? 1}
        transparent={opacity !== undefined && opacity < 1}
      />
      <PartOutline geometry={geometry} tick={outlineTick} level={outlineLevel} />
    </mesh>
  )
}

function GLTFMesh({ url, color, roughness, metalness, position = [0, 0, 0], rotation, centered = true, onDimensionsCalculated, opacity, glowColor, targetGlowIntensity, onSelect, outlineTick, outlineLevel, onHover }: ModelMeshProps) {
  const geometry = useGLTFGeometry(url, centered)
  useReportDimensions(geometry, onDimensionsCalculated)
  const materialRef = useRef<THREE.MeshStandardMaterial>(null)
  useGlowMaterial(materialRef, glowColor, targetGlowIntensity)

  return (
    <mesh geometry={geometry} position={position} rotation={rotation} castShadow receiveShadow {...selectHandlers(onSelect, onHover)}>
      <meshStandardMaterial
        ref={materialRef}
        color={color}
        roughness={roughness}
        metalness={metalness}
        emissive="#000000"
        emissiveIntensity={0}
        opacity={opacity ?? 1}
        transparent={opacity !== undefined && opacity < 1}
      />
      <PartOutline geometry={geometry} tick={outlineTick} level={outlineLevel} />
    </mesh>
  )
}

export function ModelMesh(props: ModelMeshProps) {
  return isGLTFUrl(props.url) ? <GLTFMesh {...props} /> : <STLMesh {...props} />
}