/**
 * Tavandan asılı (sarkıt) modellerin oranları — model yüksekliği h'ye göre.
 *  - HANG_TOP: modelin tepesi zeminden HANG_TOP·h yükseklikte durur
 *    (altında ~1,4h boşluk: sarkıt odada gerçekçi bir yükseklikte asılı).
 *  - HANG_CORD: tavandan modelin tepesine inen kordonun boyu (·h).
 * LampModel (yerleşim), CameraFit (kadraj), StudioRoom (oda) birlikte kullanır.
 */
export const HANG_TOP = 2.4
export const HANG_CORD = 0.6
