'use client'

import { useEffect } from 'react'
import * as THREE from 'three'
import { useThree } from '@react-three/fiber'
import { useConfiguratorStore } from '@/lib/store/configurator'
import { projectedBounds, TILT } from '@/components/home/HeroWireframeScene'
import { studioRoomSpec } from './StudioRoom'

// HeroWireframeScene'deki kadraj payları ile AYNI: üstte küçük bir pay,
// altta künye satırları için yer; yatayda kenarlar biraz taşabilir.
const PAD_TOP = 10
const PAD_BOTTOM = 64
// Ortografik kameranın hedefe uzaklığı (OrbitControls en fazla 4000'e izin verir).
const CAMERA_DISTANCE = 3500

/**
 * Header sahnesi kendini TILT açısıyla döndürür; aynı görüntü için kamera,
 * sahneyi döndürmek yerine bu dönüşün tersi yönünden bakar.
 */
const TILT_INV = new THREE.Quaternion().setFromEuler(new THREE.Euler(...TILT)).invert()
const VIEW_DIR = new THREE.Vector3(0, 0, 1).applyQuaternion(TILT_INV)
const RIGHT = new THREE.Vector3(1, 0, 0).applyQuaternion(TILT_INV)
const UP = new THREE.Vector3(0, 1, 0).applyQuaternion(TILT_INV)

/** Sarkıt kadrajı: lambanın biraz altından tavana kadar, lambanın çevresi. */
function hangingBounds(spec: ReturnType<typeof studioRoomSpec>) {
  const { h, radius, lampBase, wallH } = spec
  const w = Math.max(radius * 2.2, h * 0.9)
  const e = new THREE.Euler(...TILT)
  const xs: number[] = []
  const ys: number[] = []
  for (const y of [Math.max(0, lampBase - h * 0.45), wallH])
    for (const x of [-w, w])
      for (const z of [-w, w]) {
        const p = new THREE.Vector3(x, y, z).applyEuler(e)
        xs.push(p.x)
        ys.push(p.y)
      }
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) }
}

/**
 * Anasayfaya gömülü stüdyonun kamerası (ortografik): header'daki tel kafes
 * sahnesiyle BİREBİR aynı açı, ölçek ve konum — oda ve lamba ekranda aynı
 * yere düşer, tel kafesten stüdyoya geçişte sahne kaymaz. Model değişip
 * ölçüldüğünde ya da "Sığdır"a basılınca yeniden kurulur; arada kullanıcı
 * serbestçe çevirir/yakınlaşır.
 */
export function StudioCameraFit() {
  const height = useConfiguratorStore((s) => s.stackTotalHeight)
  const width = useConfiguratorStore((s) => s.stackWidth)
  const depth = useConfiguratorStore((s) => s.stackDepth)
  const hanging = useConfiguratorStore((s) => s.layoutMode === 'model' && s.hangFromCeiling)
  const fitRequest = useConfiguratorStore((s) => s.cameraFitRequestId)
  const { camera, controls, size } = useThree()

  useEffect(() => {
    if (size.width <= 0 || size.height <= 0) return
    const spec = studioRoomSpec(height, width, depth, hanging)
    const { h, radius } = spec
    // Ayaklı lamba: header ile aynı hesap (döndürülmüş odanın ekran sınırları).
    // Sarkıt: kamera yaklaşır — kadrajda lamba, kordonu ve tavan; zeminin
    // ve duvarın geri kalanı kadrajdan taşar.
    const b = hanging ? hangingBounds(spec) : projectedBounds(h, radius, 0, h, hanging)
    const zoom = Math.min(
      Math.max(1, size.height - PAD_TOP - PAD_BOTTOM) / (b.maxY - b.minY),
      (size.width * 1.1) / (b.maxX - b.minX)
    )
    const cx = (b.minX + b.maxX) / 2
    const cy = b.maxY - (size.height / 2 - PAD_TOP) / zoom

    // Ekranın ortası (cx, cy); bakış ekseni boyunca lambanın ortasına en
    // yakın nokta hedef olur — kullanıcı çevirince sahne lamba etrafında döner.
    const onScreen = new THREE.Vector3().addScaledVector(RIGHT, cx).addScaledVector(UP, cy)
    const lampMid = new THREE.Vector3(0, (spec.lampBase + spec.lampTop) / 2, 0)
    const target = onScreen.clone().addScaledVector(VIEW_DIR, lampMid.clone().sub(onScreen).dot(VIEW_DIR))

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
    // size bilerek bağımlılık değil: pencere boyutu değişince kullanıcının
    // çevirdiği kamera sıfırlanmasın ("Sığdır" yeniden hesaplar).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [height, width, depth, hanging, fitRequest, camera, controls, size.width > 0])

  return null
}
