/**
 * Sahnede seçili parçanın ekran konumu (tuvale göre px). 3B tarafı
 * (FocusAnchor, her karede) yazar; DOM'daki bilgi kartı abone olup
 * kendini parçanın yanına taşır — React yeniden çizimi olmadan.
 */
/** x: parçanın sağ kenarı, lx: sol kenarı, y: ortası. */
export type AnchorPoint = { x: number; lx: number; y: number }

let current: AnchorPoint | null = null
const listeners = new Set<(p: AnchorPoint | null) => void>()

export function setPartAnchor(p: AnchorPoint | null) {
  if (p && current && Math.abs(p.x - current.x) < 0.5 && Math.abs(p.lx - current.lx) < 0.5 && Math.abs(p.y - current.y) < 0.5) return
  if (!p && !current) return
  current = p
  listeners.forEach((l) => l(p))
}

export function subscribePartAnchor(l: (p: AnchorPoint | null) => void) {
  listeners.add(l)
  l(current)
  return () => {
    listeners.delete(l)
  }
}
