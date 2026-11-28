'use client'

import { Room, roomDims, WireToneProvider } from '@/components/home/HeroWireframeScene'
import { useConfiguratorStore } from '@/lib/store/configurator'
import { HANG_CORD, HANG_TOP } from '@/lib/three/hang'

/** Model henüz ölçülmeden odanın varsayılan yüksekliği (mm). */
const DEFAULT_HEIGHT = 420

/**
 * Stüdyo odasının ölçüleri — oda çizimi ve kamera kadrajı aynı hesabı kullanır.
 *  - Ayaklı lamba: oda lambanın boyunda (header'daki gibi).
 *  - Sarkıt: store'daki yükseklik HANG_TOP·h'dir (model tepesi orada). Tavan,
 *    modelin HANG_CORD·h üstünde; oda bu yüksekliğe göre kurulur, yani
 *    sarkıt odaya ve kordonuna göre gerçekçi bir boyda kalır.
 */
export function studioRoomSpec(height: number, width: number, depth: number, hanging = false) {
  const top = height > 0 ? height : DEFAULT_HEIGHT
  const h = hanging ? top / HANG_TOP : top
  const radius = Math.max(width, depth, h * 0.12) / 2
  // roomDims, duvar boyunu yüksekliğin 1,08 katı alır.
  const roomH = hanging ? ((HANG_TOP + HANG_CORD) * h) / 1.08 : h
  const lampTop = hanging ? top : h
  const lampBase = lampTop - h
  return { h, radius, roomH, lampTop, lampBase, ...roomDims(roomH, radius) }
}

/**
 * Anasayfaya gömülü stüdyonun odası: header'daki tel kafes sahnesinin
 * aynısı — zemin + duvar ızgarası, priz, fiş ve lambadan prize kablo
 * (sarkıtta tavan ızgarası, göbek ve kordon). Oda, modelin ölçüsüne göre
 * büyür; teknik zemin ızgarasının yerine çizilir. Işıklı sahnede sönük
 * kalmasın diye "studio" tonuyla (parlak, ton eşlemesiz) çizilir.
 */
export function StudioRoom() {
  const height = useConfiguratorStore((s) => s.stackTotalHeight)
  const width = useConfiguratorStore((s) => s.stackWidth)
  const depth = useConfiguratorStore((s) => s.stackDepth)
  const hanging = useConfiguratorStore((s) => s.layoutMode === 'model' && s.hangFromCeiling)

  const { roomH, radius, lampTop } = studioRoomSpec(height, width, depth, hanging)
  return (
    <WireToneProvider tone="studio">
      <Room height={roomH} radius={radius} hanging={hanging} lampTop={lampTop} />
    </WireToneProvider>
  )
}
