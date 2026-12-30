'use client'

import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { useFrame, useThree } from '@react-three/fiber'
import { useConfiguratorStore } from '@/lib/store/configurator'
import { HERO_PAD_BOTTOM, HERO_PAD_TOP, HERO_SHIFT_X, TILT } from '@/components/home/HeroWireframeScene'
import { STUDIO_LAMP_MAX, STUDIO_LAMP_R, STUDIO_ROOM } from './StudioRoom'
import { STUDIO_HANG_TOP } from './studioScale'

/** Ürüne yaklaşma süresi ve en fazla yakınlaşma (standart kadraja göre). */
const APPROACH_MS = 1800
const APPROACH_MAX = 2.4
/** Yaklaşınca lamba, kullanılabilir yüksekliğin bu oranını kaplar. */
const APPROACH_FILL = 0.6
/** Telefon (fill): adım değişince bölgeye yaklaşma daha kısa sürer. */
const ZONE_MS = 750
/** Telefon: taban adımında gösterilen yükseklik; başlıkta borunun görünen ucu (mm). */
const BASE_ZONE = 420
const HEAD_ZONE_PIPE = 110

// Ortografik kameranın hedefe uzaklığı (OrbitControls en fazla 4000'e izin verir).
const CAMERA_DISTANCE = 3500
/** Standart kadrajın yakınlığı (sol sütun daraldı, sahne ortalandı). */
const ZOOM_BOOST = 1.15

/**
 * Header sahnesi kendini TILT açısıyla döndürür; aynı görüntü için kamera,
 * sahneyi döndürmek yerine bu dönüşün tersi yönünden bakar.
 */
const TILT_E = new THREE.Euler(...TILT)
const TILT_INV = new THREE.Quaternion().setFromEuler(TILT_E).invert()
const VIEW_DIR = new THREE.Vector3(0, 0, 1).applyQuaternion(TILT_INV)
const RIGHT = new THREE.Vector3(1, 0, 0).applyQuaternion(TILT_INV)
const UP = new THREE.Vector3(0, 1, 0).applyQuaternion(TILT_INV)

/** Sabit kadrajın ekran düzlemindeki sınırları: oda + en yüksek lamba sütunu. */
function frameBounds() {
  const { half, wallZ, front, wallH } = STUDIO_ROOM
  const R = STUDIO_LAMP_R
  const raw: number[][] = [
    [-half, 0, wallZ], [half, 0, wallZ], [-half, 0, front], [half, 0, front],
    [-half, wallH, wallZ], [half, wallH, wallZ],
  ]
  for (const y of [0, STUDIO_LAMP_MAX]) raw.push([-R, y, -R], [R, y, -R], [-R, y, R], [R, y, R])
  const pts = raw.map(([x, y, z]) => new THREE.Vector3(x, y, z).applyEuler(TILT_E))
  const xs = pts.map((p) => p.x)
  const ys = pts.map((p) => p.y)
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) }
}
const BOUNDS = frameBounds()

/**
 * Anasayfa görüntüleyicisinin ve gömülü stüdyonun kamerası (ortografik):
 * header açısı, SABİT kadraj. Model değişince kamera, oda ve zemin yerinde
 * kalır — yalnızca lamba değişir. "Sığdır" ya da ekran boyutu değişince
 * aynı kadraja döner; arada kullanıcı serbestçe çevirir.
 */
export function StudioCameraFit({ approach = false, pad, fill }: { approach?: boolean; pad?: { top: number; bottom: number }; fill?: number }) {
  const PAD_TOP = pad?.top ?? HERO_PAD_TOP
  const PAD_BOTTOM = pad?.bottom ?? HERO_PAD_BOTTOM
  const fitRequest = useConfiguratorStore((s) => s.cameraFitRequestId)
  const height = useConfiguratorStore((s) => s.stackTotalHeight)
  const modelH = useConfiguratorStore((s) => s.displayHeight)
  const hanging = useConfiguratorStore((s) => s.layoutMode === 'model' && s.hangFromCeiling)
  const width = useConfiguratorStore((s) => s.stackWidth)
  const depth = useConfiguratorStore((s) => s.stackDepth)
  const zone = useConfiguratorStore((s) => s.viewZone)
  const pipeMm = useConfiguratorStore((s) => (s.modular ? (s.modular.modules.find((m) => m.moduleId === s.modular?.sel.pipe)?.lengthMm ?? 0) : 0))
  const { camera, controls, size } = useThree()
  const base = useRef<{ zoom: number; target: THREE.Vector3 } | null>(null)
  // Standart kadraj kurulunca artar: ilk açılan model ölçülmüş olsa da
  // yaklaşma o andan sonra başlasın (önceden ilk modelde hiç çalışmıyordu).
  const [baseTick, setBaseTick] = useState(0)
  const anim = useRef<{ t0: number; fromZoom: number; toZoom: number; from: THREE.Vector3; to: THREE.Vector3; ms: number } | null>(null)

  const place = (zoom: number, target: THREE.Vector3) => {
    camera.up.set(0, 1, 0)
    camera.position.copy(target).addScaledVector(VIEW_DIR, CAMERA_DISTANCE)
    camera.lookAt(target)
    if (camera instanceof THREE.OrthographicCamera) {
      camera.zoom = zoom
      camera.updateProjectionMatrix()
    }
    const c = controls as unknown as { target?: THREE.Vector3; update?: () => void } | null
    if (c?.target) {
      c.target.copy(target)
      c.update?.()
    }
  }

  // Kullanıcı sahneyi tutunca yaklaşma durur (kontrol ondadır).
  useEffect(() => {
    const c = controls as unknown as { addEventListener?: (t: string, f: () => void) => void; removeEventListener?: (t: string, f: () => void) => void } | null
    if (!c?.addEventListener) return
    const stop = () => {
      anim.current = null
    }
    c.addEventListener('start', stop)
    return () => c.removeEventListener?.('start', stop)
  }, [controls])

  // Ürüne yavaşça yaklaş: standart kadrajdan başlayıp lamba kullanılabilir
  // alanın ~%60'ını kaplayana dek (en fazla APPROACH_MAX kat). Uzun lambalarda
  // (lambader) kadraj neredeyse aynı kalır; küçüklerde kamera yaklaşır.
  useEffect(() => {
    if (!approach || !base.current || height <= 0) return
    const lampH = hanging ? modelH : height
    if (lampH <= 0) return
    // Telefonda modüler adım: yalnızca taban ya da başlık bölgesi kadrajlanır.
    const zoned = !!fill && pipeMm > 0 && zone !== 'all'
    const [y0, y1] = hanging
      ? [STUDIO_HANG_TOP - lampH, STUDIO_HANG_TOP]
      : zoned
        ? zone === 'head'
          ? [Math.min(pipeMm - HEAD_ZONE_PIPE, lampH - 150), lampH]
          : [0, Math.min(BASE_ZONE, lampH)]
        : [0, lampH]
    const span = y1 - y0
    const centerY = (y0 + y1) / 2
    // Telefonda köşelerde ad ve düğmeler durur. Boydan görünen ince lambader
    // aralarına uzanır; yakın plan başlık ise onların altında kalır.
    const slim = !!fill && !hanging && !zoned && lampH > width * 3
    // Kısa ekranda (küçük telefon) yakın plan da köşedekilerin arasına uzanır.
    const tight = slim || (zoned && size.height < 260)
    const padTop = tight ? 18 : zoned && zone === 'head' ? PAD_TOP + 8 : PAD_TOP
    const padBottom = tight ? 14 : PAD_BOTTOM
    const usable = Math.max(1, size.height - padTop - padBottom)
    const b = base.current
    const toZoom = fill
      ? // Yukarıdan bakışta derinlik de ekranda yükseklik kaplar (arkaya uzanan kablo sayılmaz).
        Math.min((fill * usable) / (span * Math.cos(TILT[0]) + Math.min(depth, 240) * Math.abs(Math.sin(TILT[0]))), (size.width * 0.72) / Math.max(1, width))
      : Math.min(b.zoom * APPROACH_MAX, Math.max(b.zoom, (APPROACH_FILL * usable) / (lampH * 0.93)))
    // Lamba, kullanılabilir alanın ortasında (sağa kaymış sahne merkezi) dursun.
    const P = new THREE.Vector3(0, centerY, 0)
    const sx = HERO_SHIFT_X * size.width
    const sy = (padBottom - padTop) / 2
    const to = P.clone().addScaledVector(RIGHT, -sx / toZoom).addScaledVector(UP, -sy / toZoom)
    const from = (controls as unknown as { target?: THREE.Vector3 } | null)?.target?.clone() ?? b.target.clone()
    const fromZoom = camera instanceof THREE.OrthographicCamera ? camera.zoom : b.zoom
    anim.current = { t0: performance.now(), fromZoom, toZoom, from, to, ms: fill && baseTick > 1 ? ZONE_MS : APPROACH_MS }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [approach, height, modelH, hanging, baseTick, fill, zone, pipeMm, width, depth])

  useFrame(() => {
    const a = anim.current
    if (!a) return
    const t = Math.min(1, (performance.now() - a.t0) / a.ms)
    const e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2
    place(a.fromZoom + (a.toZoom - a.fromZoom) * e, a.from.clone().lerp(a.to, e))
    if (t >= 1) anim.current = null
  })

  useEffect(() => {
    if (size.width <= 0 || size.height <= 0) return
    const b = BOUNDS
    // ZOOM_BOOST: sahne biraz daha yakın; üst kenar sabit kalır, zeminin
    // ön ucu footer'ın altına taşar (oda yine her modelde aynı).
    const zoom =
      Math.min(
        Math.max(1, size.height - PAD_TOP - PAD_BOTTOM) / (b.maxY - b.minY),
        (size.width * 1.1) / (b.maxX - b.minX)
      ) * ZOOM_BOOST
    const cx = (b.minX + b.maxX) / 2 - (HERO_SHIFT_X * size.width) / zoom
    const cy = b.maxY - (size.height / 2 - PAD_TOP) / zoom

    // Ekranın ortası (cx, cy); bakış ekseni boyunca lamba ekseninin ortasına
    // en yakın nokta hedef olur — kullanıcı çevirince sahne lamba etrafında döner.
    const onScreen = new THREE.Vector3().addScaledVector(RIGHT, cx).addScaledVector(UP, cy)
    const lampMid = new THREE.Vector3(0, STUDIO_LAMP_MAX / 2, 0)
    const target = onScreen.clone().addScaledVector(VIEW_DIR, lampMid.clone().sub(onScreen).dot(VIEW_DIR))

    // Standart kadraj ("Sığdır" buna döner; yaklaşma buradan başlar).
    anim.current = null
    // Telefonda form/sahne boyu değişince (tam ekran) odaya geri sıçramaz:
    // kamera bulunduğu yerden yeni kadraja kayar.
    const jump = !fill || !base.current
    base.current = { zoom, target: target.clone() }
    if (jump) place(zoom, target)
    setBaseTick((t) => t + 1)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitRequest, camera, controls, size.width, size.height, PAD_TOP, PAD_BOTTOM])

  return null
}
