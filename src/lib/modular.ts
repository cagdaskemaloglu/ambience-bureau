/**
 * src/lib/modular.ts — "Modüler" yerleşim (ör. Lysa Form lambader)
 *
 * Müşteri bir TABAN, bir BORU BOYU, bir RAKOR ve bir BAŞLIK seçer. Her biri
 * birden çok parçadan oluşabilen bir modüldür (Sanity `lampModule`); modülün
 * parçaları ayrı ayrı renklendirilir.
 *
 * Modüller farklı Blender dosyalarında, farklı orijinlerle çizilmiş olabilir.
 * Hepsini birleştiren şey BORUDUR: her modülün `joint` noktası, kendi
 * dosyasında boru ekseninin o modüle değdiği yerdir (tabanda borunun alt ucu,
 * başlık ve rakorda üst ucu). Sahnede borunun alt ucu orijindedir; başlık
 * borunun boyu kadar yukarı yerleşir.
 *
 * Store'da bu yerleşim bir "Montajlı model" gibi davranır (layoutMode
 * 'model'): seçilen modüllerin parçaları tek bir parça listesine dönüşür;
 * fiyat, özet, sepet, sipariş ve atölye sahnesi aynı kodla çalışır.
 */
import type { LampModelDef, LampModuleDef, LampPart, ModularPreset, ModuleKind, SlotType } from '@/types'

/** Hazır modellerden farklılaşmış (müşterinin karıştırdığı) tasarımın model kimliği. */
export const CUSTOM_MIX_ID = 'ozel-karisim'

/** Rengi sabit olan ama seçim taşıyan parçanın (boru boyu) siparişteki malzeme kodu. */
export const FIXED_MATERIAL_ID = 'sabit'

export interface ModularSelection {
  base: string | null
  pipe: string | null
  fitting: string | null
  head: string | null
}

/** Parçanın sahnedeki yeri. `pipe`: ölçülen geometri bu boya (mm) uzatılır. */
export type PartPlacement =
  | { kind: 'rigid'; joint: [number, number, number]; y: number; yawDeg: number }
  | { kind: 'pipe'; lengthMm: number }
  /** Alt ucu tabanda sabit, üst ucu boru boyuna uzar (ör. dıştan inen kablo). */
  | { kind: 'run'; joint: [number, number, number]; lengthMm: number; yawDeg: number }

const GROUP: Record<ModuleKind, SlotType> = { base: 'base', pipe: 'body', fitting: 'body', head: 'head' }
const ORDER: ModuleKind[] = ['base', 'pipe', 'fitting', 'head']

/** Eksik/bozuk kayıtları ayıklar; parçaları store'un "body" akışına uydurur. */
export function normalizeModules(modules: LampModuleDef[] | null | undefined): LampModuleDef[] {
  return (modules ?? [])
    .map((m) => ({
      ...m,
      parts: (m.parts ?? [])
        .filter((p): p is LampPart => !!p && !!p.partId && !!p.modelUrl)
        .map((p) => ({ ...p, slotType: 'body' as const, modelGroup: GROUP[m.kind], materials: p.materials ?? [] })),
    }))
    .filter((m) => m.parts.length > 0 && (m.kind !== 'pipe' || (m.lengthMm ?? 0) > 0))
}

export const modulesOf = (modules: LampModuleDef[], kind: ModuleKind) => modules.filter((m) => m.kind === kind)

/** Başlığın kabul ettiği rakorlar (ilki varsayılan; boş = rakorsuz takılır). */
export function fittingsFor(modules: LampModuleDef[], headId: string | null): LampModuleDef[] {
  const head = modules.find((m) => m.kind === 'head' && m.moduleId === headId)
  return (head?.fittings ?? [])
    .map((id) => modules.find((m) => m.kind === 'fitting' && m.moduleId === id))
    .filter((m): m is LampModuleDef => !!m)
}

/** Seçimi geçerli hale getirir: olmayan modül yerine ilki, başlığa uymayan rakor yerine varsayılanı. */
export function resolveSelection(modules: LampModuleDef[], want: Partial<ModularSelection>): ModularSelection {
  const pick = (kind: ModuleKind, id?: string | null) => {
    const list = modulesOf(modules, kind)
    return (list.find((m) => m.moduleId === id) ?? list[0])?.moduleId ?? null
  }
  const head = pick('head', want.head)
  const fits = fittingsFor(modules, head)
  return {
    base: pick('base', want.base),
    pipe: pick('pipe', want.pipe),
    head,
    fitting: (fits.find((f) => f.moduleId === want.fitting) ?? fits[0])?.moduleId ?? null,
  }
}

/** Seçilen modüllerin parçaları (alttan üste) ve sahnedeki yerleri. */
export function composeModules(modules: LampModuleDef[], sel: ModularSelection) {
  const parts: LampPart[] = []
  const placements: Record<string, PartPlacement> = {}
  const length = modules.find((m) => m.kind === 'pipe' && m.moduleId === sel.pipe)?.lengthMm ?? 0
  for (const kind of ORDER) {
    const mod = modules.find((m) => m.kind === kind && m.moduleId === sel[kind])
    if (!mod) continue
    const joint: [number, number, number] = [mod.joint?.x ?? 0, mod.joint?.y ?? 0, mod.joint?.z ?? 0]
    for (const part of mod.parts) {
      if (placements[part.partId]) continue // aynı parça iki modülde: tek kez çizilir
      parts.push(part)
      placements[part.partId] =
        kind === 'pipe'
          ? { kind: 'pipe', lengthMm: length }
          : kind === 'base' && part.stretchWithPipe
            ? { kind: 'run', joint, lengthMm: length, yawDeg: mod.yawDeg ?? 0 }
            : { kind: 'rigid', joint, y: kind === 'base' ? 0 : length, yawDeg: mod.yawDeg ?? 0 }
    }
  }
  return { parts, placements }
}

/** Hazır modeller: her birinin parça listesi kendi modül seçiminden kurulur. */
export function composePresets(models: LampModelDef[] | null | undefined, modules: LampModuleDef[]): LampModelDef[] {
  return (models ?? [])
    .filter((m) => !!m.preset?.head)
    .map((m) => ({ ...m, parts: composeModules(modules, resolveSelection(modules, m.preset ?? {})).parts }))
    .filter((m) => m.parts.length > 0)
}

/** Seçim bir hazır modelle birebir aynıysa onun kimliği, değilse CUSTOM_MIX_ID. */
export function matchPreset(models: LampModelDef[], modules: LampModuleDef[], sel: ModularSelection): string {
  const same = (p: ModularPreset) => {
    const r = resolveSelection(modules, p)
    return r.base === sel.base && r.pipe === sel.pipe && r.fitting === sel.fitting && r.head === sel.head
  }
  return models.find((m) => m.preset && same(m.preset))?.modelId ?? CUSTOM_MIX_ID
}

/** Kayıtlı tasarımın parça kodlarından modül seçimini geri bulur. */
export function selectionFromParts(modules: LampModuleDef[], partIds: Iterable<string>): ModularSelection {
  const ids = new Set(partIds)
  const best = (kind: ModuleKind) => {
    let top: LampModuleDef | undefined
    let score = 0
    for (const m of modulesOf(modules, kind)) {
      const s = m.parts.filter((p) => ids.has(p.partId)).length
      if (s > score) [top, score] = [m, s]
    }
    return top?.moduleId ?? null
  }
  const pipes = modulesOf(modules, 'pipe')
  // Boru boyu kaydedilmemiş eski tasarımlar 1 m boruyla üretildi.
  const pipe = best('pipe') ?? pipes.find((p) => p.lengthMm === 1000)?.moduleId ?? null
  return resolveSelection(modules, { base: best('base'), pipe, fitting: best('fitting'), head: best('head') })
}
