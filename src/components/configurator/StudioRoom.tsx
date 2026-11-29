'use client'

import { Room, WireToneProvider, type RoomDims } from '@/components/home/HeroWireframeScene'
import { useConfiguratorStore } from '@/lib/store/configurator'
import { STUDIO_HANG_TOP } from './studioScale'

/**
 * Anasayfa görüntüleyicisinin / stüdyonun odası — SABİT ölçüler (mm):
 * model değişince oda, zemin ızgarası, priz ve kablo hiç değişmez; yalnızca
 * lamba değişir. Arka duvar 2 ızgara birimi yüksekliğinde. Tavan yok:
 * sarkıt gerçek yüksekliğinde havada durur ve prize bağlı değildir.
 * Lambalar gerçek boylarındadır (bkz. LampModel realScale).
 */
export const STUDIO_ROOM: RoomDims = { step: 100, half: 900, wallZ: -600, front: 500, wallH: 200 }
/** Priz ve kablo yerleşimi için sabit lamba yarıçapı. */
export const STUDIO_RADIUS = 180
/** Kamera kadrajının kapsadığı en yüksek lamba (mm) ve yarıçapı. */
export const STUDIO_LAMP_MAX = 1500
export const STUDIO_LAMP_R = 260

export function StudioRoom() {
  // Sarkıt havada (tavansız) ve prize BAĞLI DEĞİL: fiş ve kablo çizilmez;
  // priz duvarda kalır, oda değişmez. Modelin üst ortasından yukarı doğru
  // taşıyıcı kablo çıkar (kadrajın üstünden dışarı).
  const hanging = useConfiguratorStore((s) => s.layoutMode === 'model' && s.hangFromCeiling)
  return (
    <WireToneProvider tone="studio">
      <Room height={STUDIO_LAMP_MAX} radius={STUDIO_RADIUS} lampTop={STUDIO_LAMP_MAX} fixed={STUDIO_ROOM} unplugged={hanging} carrierFrom={hanging ? STUDIO_HANG_TOP : undefined} />
    </WireToneProvider>
  )
}
