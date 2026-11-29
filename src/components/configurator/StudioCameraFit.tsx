'use client'

import { useEffect } from 'react'
import * as THREE from 'three'
import { useThree } from '@react-three/fiber'
import { useConfiguratorStore } from '@/lib/store/configurator'
import { HERO_PAD_BOTTOM as PAD_BOTTOM, HERO_PAD_TOP as PAD_TOP, HERO_SHIFT_X, TILT } from '@/components/home/HeroWireframeScene'
import { STUDIO_LAMP_MAX, STUDIO_LAMP_R, STUDIO_ROOM } from './StudioRoom'

// Ortografik kameranın hedefe uzaklığı (OrbitControls en fazla 4000'e izin verir).
const CAMERA_DISTANCE = 3500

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
export function StudioCameraFit() {
  const fitRequest = useConfiguratorStore((s) => s.cameraFitRequestId)
  const { camera, controls, size } = useThree()

  useEffect(() => {
    if (size.width <= 0 || size.height <= 0) return
    const b = BOUNDS
    const zoom = Math.min(
      Math.max(1, size.height - PAD_TOP - PAD_BOTTOM) / (b.maxY - b.minY),
      (size.width * 1.1) / (b.maxX - b.minX)
    )
    const cx = (b.minX + b.maxX) / 2 - (HERO_SHIFT_X * size.width) / zoom
    const cy = b.maxY - (size.height / 2 - PAD_TOP) / zoom

    // Ekranın ortası (cx, cy); bakış ekseni boyunca lamba ekseninin ortasına
    // en yakın nokta hedef olur — kullanıcı çevirince sahne lamba etrafında döner.
    const onScreen = new THREE.Vector3().addScaledVector(RIGHT, cx).addScaledVector(UP, cy)
    const lampMid = new THREE.Vector3(0, STUDIO_LAMP_MAX / 2, 0)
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
  }, [fitRequest, camera, controls, size.width, size.height])

  return null
}
