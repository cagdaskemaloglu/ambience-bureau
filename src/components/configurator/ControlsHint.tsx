'use client'

import { useLocale } from 'next-intl'

type Btn = 'left' | 'right' | 'wheel'

/** Küçük fare çizimi: kullanılan tuş/tekerlek turuncu. */
function Mouse({ active }: { active: Btn }) {
  const amber = 'rgb(var(--bureau-amber))'
  const line = 'currentColor'
  return (
    <svg width="14" height="20" viewBox="0 0 14 20" aria-hidden="true" className="flex-shrink-0">
      {/* Sol / sağ tuş yüzeyleri */}
      <path d="M7 1 H5 A4 4 0 0 0 1 5 V8 H7 Z" fill={active === 'left' ? amber : 'none'} />
      <path d="M7 1 H9 A4 4 0 0 1 13 5 V8 H7 Z" fill={active === 'right' ? amber : 'none'} />
      {/* Gövde ve ayraçlar */}
      <rect x="1" y="1" width="12" height="18" rx="5" fill="none" stroke={line} strokeWidth="1" />
      <line x1="1" y1="8" x2="13" y2="8" stroke={line} strokeWidth="1" />
      <line x1="7" y1="1" x2="7" y2="8" stroke={line} strokeWidth="1" />
      {/* Tekerlek */}
      <rect x="5.75" y="3" width="2.5" height="3.5" rx="1.25" fill={active === 'wheel' ? amber : 'none'} stroke={line} strokeWidth="0.8" />
    </svg>
  )
}

/**
 * 3B görüntüleyicinin kullanım kılavuzu (araç çubuğu edasında, masaüstü):
 * sol tık sürükle → çevir, sağ tık sürükle → kaydır, tekerlek → yakınlaş.
 */
/** next-intl bağlamı olan yerlerde: dili kendisi okur. */
export function ControlsHint({ zoom = true, className = '' }: { zoom?: boolean; className?: string }) {
  const tr = useLocale() === 'tr'
  return <ControlsHintView tr={tr} zoom={zoom} className={className} />
}

/**
 * Saf görünüm: dil dışarıdan gelir (3B sahnedeki drei Html ayrı bir React
 * kökünde çizilir ve next-intl bağlamını göremez).
 */
export function ControlsHintView({ tr, zoom = true, className = '' }: { tr: boolean; zoom?: boolean; className?: string }) {
  // Kısa etiket; hangi tuş olduğu fare çiziminde turuncu.
  const rows: Array<{ btn: Btn; label: string; full: string }> = [
    { btn: 'left', label: tr ? 'Çevir' : 'Orbit', full: tr ? 'Sol tık + sürükle: çevir' : 'Left drag: orbit' },
    { btn: 'right', label: tr ? 'Kaydır' : 'Pan', full: tr ? 'Sağ tık + sürükle: kaydır' : 'Right drag: pan' },
    ...(zoom
      ? [{ btn: 'wheel' as Btn, label: tr ? 'Yakınlaş' : 'Zoom', full: tr ? 'Tekerlek: yakınlaş / uzaklaş' : 'Scroll: zoom in / out' }]
      : []),
  ]
  return (
    <ul
      aria-label={tr ? '3B görüntüleyici kontrolleri' : '3D viewer controls'}
      className={`pointer-events-none hidden items-center gap-3 border border-bureau-rule bg-bureau-white/60 px-3 py-1.5 font-mono text-[9.5px] uppercase tracking-wider text-bureau-muted backdrop-blur-[4px] lg:flex ${className}`}
    >
      {rows.map((r) => (
        <li key={r.btn} className="flex items-center gap-1.5 whitespace-nowrap" aria-label={r.full}>
          <Mouse active={r.btn} />
          <span aria-hidden="true">{r.label}</span>
        </li>
      ))}
    </ul>
  )
}
