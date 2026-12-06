'use client'

import { useEffect, useState } from 'react'
import type { Stage } from '@/lib/orderStages'

/*
 * Sipariş atölyesi — SVG (telefon). Header'daki çöp adamla aynı çizim dili:
 * ince çizgi, currentColor, turuncu vurgu. Yalnızca SİPARİŞİN BULUNDUĞU
 * istasyon büyük çizilir; çöp adam arabayı soldan iterek gelir, sonra
 * istasyonun işini döngüde yapar. Hareket azaltma tercihinde durağan.
 */

const GROUND = 172
const CART_X = 196
const MAN_X = 132
const AMBER = 'rgb(var(--bureau-amber))'

function Man({ pose }: { pose: 'walk' | Stage }) {
  const walk = pose === 'walk'
  // Omuzdan kol açıları (derece; + = ileri / sağa)
  const arms: Record<string, [string, string]> = {
    walk: ['ow-push', 'ow-push'],
    received: ['ow-stamp', 'ow-hold-60'],
    printing: ['ow-hold-20', 'ow-hold-150'],
    firmware: ['ow-type-a', 'ow-type-b'],
    assembly: ['ow-work-a', 'ow-work-b'],
    testing: ['ow-hold-80', 'ow-hold-10'],
    packing: ['ow-work-a', 'ow-work-b'],
    shipped: ['ow-wave', 'ow-hold-0'],
    delivered: ['ow-hold-160', 'ow-hold--160'],
  }
  const [a, b] = arms[pose] ?? arms.printing
  return (
    <g className={pose === 'delivered' ? 'ow-jump' : walk ? 'ow-bob' : undefined}>
      <circle cx="0" cy="-58" r="8" fill="none" stroke="currentColor" strokeWidth="1.6" />
      <line x1="0" y1="-50" x2="0" y2="-22" stroke="currentColor" strokeWidth="1.6" />
      <g transform="translate(0 -44)">
        <g className={a}>
          <line x1="0" y1="0" x2="0" y2="20" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          {(pose === 'received' || pose === 'testing') && (
            <rect x="-5" y="18" width="10" height="13" fill="none" stroke={AMBER} strokeWidth="1.2" />
          )}
        </g>
      </g>
      <g transform="translate(0 -44)" opacity="0.7">
        <g className={b}>
          <line x1="0" y1="0" x2="0" y2="20" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        </g>
      </g>
      <g transform="translate(0 -22)">
        <g className={walk ? 'ow-leg-a' : undefined}>
          <line x1="0" y1="0" x2="0" y2="22" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        </g>
      </g>
      <g transform="translate(0 -22)" opacity="0.7">
        <g className={walk ? 'ow-leg-b' : undefined}>
          <line x1="0" y1="0" x2="0" y2="22" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        </g>
      </g>
    </g>
  )
}

/** Basit lamba silueti (taban, gövde, şapka) — araba üstünde, x=0 merkez, y=0 taban. */
function Lamp({ lit, ghost }: { lit?: boolean; ghost?: boolean }) {
  return (
    <g strokeDasharray={ghost ? '3 3' : undefined} opacity={ghost ? 0.6 : 1}>
      {lit && (
        <g className="ow-glow">
          <circle cx="0" cy="-50" r="26" fill={AMBER} opacity="0.18" />
          {[-60, -30, 0, 30, 60].map((d) => (
            <line key={d} x1="0" y1="-50" x2="0" y2="-82" stroke={AMBER} strokeWidth="1.2" transform={`rotate(${d} 0 -50)`} strokeDasharray="2 4" />
          ))}
        </g>
      )}
      <rect x="-14" y="-6" width="28" height="6" fill="none" stroke="currentColor" strokeWidth="1.4" />
      <line x1="0" y1="-6" x2="0" y2="-42" stroke="currentColor" strokeWidth="1.4" />
      <path d="M -16 -42 L 16 -42 L 9 -66 L -9 -66 Z" fill={lit ? AMBER : 'none'} fillOpacity={lit ? 0.85 : 0} stroke={lit ? AMBER : 'currentColor'} strokeWidth="1.4" />
    </g>
  )
}

function Cart({ children }: { children?: React.ReactNode }) {
  return (
    <g>
      <line x1="-30" y1="-12" x2="30" y2="-12" stroke="currentColor" strokeWidth="1.6" />
      <line x1="-30" y1="-12" x2="-36" y2="-44" stroke="currentColor" strokeWidth="1.3" />
      <circle cx="-20" cy="-5" r="5" fill="none" stroke="currentColor" strokeWidth="1.3" />
      <circle cx="20" cy="-5" r="5" fill="none" stroke="currentColor" strokeWidth="1.3" />
      <g transform="translate(0 -12)">{children}</g>
    </g>
  )
}

/** İstasyonun kendi donanımı + lambanın o istasyondaki hali. */
function Station({ stage }: { stage: Stage }) {
  switch (stage) {
    case 'received':
      return (
        <g>
          {/* masa + pano */}
          <g stroke="currentColor" strokeWidth="1.3" fill="none" opacity="0.8">
            <line x1="244" y1={GROUND - 40} x2="318" y2={GROUND - 40} />
            <line x1="250" y1={GROUND - 40} x2="250" y2={GROUND} />
            <line x1="312" y1={GROUND - 40} x2="312" y2={GROUND} />
            <rect x="256" y="58" width="56" height="44" />
            {[68, 76, 84, 92].map((y) => (
              <line key={y} x1="262" y1={y} x2="306" y2={y} opacity="0.6" />
            ))}
          </g>
          <g transform={`translate(${CART_X} ${GROUND})`}>
            <Cart>
              <Lamp ghost />
              <rect x="10" y="-8" width="16" height="8" fill="none" stroke={AMBER} strokeWidth="1.2" className="ow-stamp-mark" />
            </Cart>
          </g>
        </g>
      )
    case 'printing':
      return (
        <g>
          <g stroke="currentColor" strokeWidth="1.3" fill="none" opacity="0.8">
            <rect x={CART_X - 44} y={GROUND - 120} width="88" height="120" />
            <circle cx={CART_X + 66} cy={GROUND - 128} r="12" stroke={AMBER} />
            <circle cx={CART_X + 66} cy={GROUND - 128} r="4" stroke={AMBER} />
          </g>
          <defs>
            <clipPath id="ow-print-clip">
              <rect className="ow-print-clip" x={CART_X - 40} y={GROUND - 110} width="80" height="110" />
            </clipPath>
          </defs>
          <g transform={`translate(${CART_X} ${GROUND})`}>
            <Cart>
              <Lamp ghost />
            </Cart>
          </g>
          <g clipPath="url(#ow-print-clip)">
            <g transform={`translate(${CART_X} ${GROUND})`}>
              <Cart>
                <Lamp />
              </Cart>
            </g>
          </g>
          <g className="ow-print-head">
            <line x1={CART_X - 44} y1={GROUND - 14} x2={CART_X + 44} y2={GROUND - 14} stroke={AMBER} strokeWidth="1.6" />
            <rect x={CART_X - 4} y={GROUND - 14} width="8" height="8" fill="none" stroke={AMBER} strokeWidth="1.3" />
          </g>
        </g>
      )
    case 'firmware':
      return (
        <g>
          {/* masa + dizüstü (sağda); çöp adam ona dönük yazıyor */}
          <g stroke="currentColor" strokeWidth="1.3" fill="none" opacity="0.85">
            <line x1="240" y1={GROUND - 46} x2="292" y2={GROUND - 46} />
            <line x1="246" y1={GROUND - 46} x2="246" y2={GROUND} />
            <line x1="286" y1={GROUND - 46} x2="286" y2={GROUND} />
            <line x1="246" y1={GROUND - 48} x2="274" y2={GROUND - 48} />
            <line x1="250" y1={GROUND - 48} x2="244" y2={GROUND - 76} />
            <line x1="244" y1={GROUND - 76} x2="262" y2={GROUND - 76} opacity="0.5" />
          </g>
          <rect x="246" y={GROUND - 66} width="12" height="3" fill={AMBER} className="ow-flash-bar" />
          {/* ESP32 kartı arabada + LED; kablo masaya */}
          <g transform={`translate(${CART_X} ${GROUND})`}>
            <Cart>
              <Lamp />
              <rect x="14" y="-6" width="14" height="6" fill="none" stroke={AMBER} strokeWidth="1.2" />
              <circle cx="24" cy="-9" r="1.6" fill="#7dffb0" className="ow-blink" />
            </Cart>
          </g>
          <path d={`M ${CART_X + 22} ${GROUND - 14} C ${CART_X + 40} ${GROUND - 4}, 236 ${GROUND - 2}, 250 ${GROUND - 48}`} fill="none" stroke="currentColor" strokeWidth="1.1" strokeDasharray="3 3" className="ow-data" />
        </g>
      )
    case 'assembly':
      return (
        <g>
          <g stroke="currentColor" strokeWidth="1.3" fill="none" opacity="0.8">
            <line x1="236" y1={GROUND - 48} x2="330" y2={GROUND - 48} />
            <line x1="242" y1={GROUND - 48} x2="242" y2={GROUND} />
            <line x1="324" y1={GROUND - 48} x2="324" y2={GROUND} />
            <rect x="250" y="62" width="66" height="40" opacity="0.6" />
            {[260, 274, 288, 302].map((x, k) => (
              <line key={x} x1={x} y1="68" x2={x} y2={84 + (k % 2) * 8} opacity="0.7" />
            ))}
          </g>
          <g transform={`translate(${CART_X} ${GROUND})`}>
            <Cart>
              <Lamp />
            </Cart>
          </g>
          <g stroke={AMBER} strokeWidth="1.3" strokeLinecap="round">
            {[0, 1, 2, 3, 4].map((k) => (
              <line key={k} className={`ow-spark ow-spark-${k}`} x1={CART_X - 14} y1={GROUND - 52} x2={CART_X - 14 + Math.cos(k * 1.3) * 12} y2={GROUND - 52 + Math.sin(k * 1.3) * 12} />
            ))}
          </g>
        </g>
      )
    case 'testing':
      return (
        <g>
          <g stroke="currentColor" strokeWidth="1.3" fill="none" opacity="0.8">
            <line x1="272" y1={GROUND - 74} x2="258" y2={GROUND} />
            <line x1="272" y1={GROUND - 74} x2="286" y2={GROUND} />
            <rect x="262" y={GROUND - 88} width="20" height="14" stroke={AMBER} />
          </g>
          <g transform={`translate(${CART_X} ${GROUND})`}>
            <Cart>
              <Lamp lit />
            </Cart>
          </g>
          <text x="272" y={GROUND - 96} textAnchor="middle" fontSize="9" fill={AMBER} className="ow-blink font-mono">
            ✓ LUX
          </text>
        </g>
      )
    case 'packing':
      return (
        <g>
          <g stroke="currentColor" strokeWidth="1.3" fill="none" opacity="0.7">
            <line x1="250" y1="80" x2="330" y2="80" />
            <line x1="250" y1="126" x2="330" y2="126" />
            <rect x="258" y="94" width="28" height="32" />
            <rect x="292" y="102" width="30" height="24" />
          </g>
          <g transform={`translate(${CART_X} ${GROUND})`}>
            <Cart>
              <Lamp />
              <g className="ow-box-grow">
                <rect x="-26" y="-74" width="52" height="74" fill="rgb(var(--bureau-white))" fillOpacity="0.9" stroke={AMBER} strokeWidth="1.5" />
                <line x1="-26" y1="-74" x2="26" y2="-74" stroke={AMBER} strokeWidth="3" className="ow-tape" />
              </g>
            </Cart>
          </g>
        </g>
      )
    case 'shipped':
      return (
        <g>
          <g stroke="currentColor" strokeWidth="1.3" fill="none" opacity="0.8">
            <rect x="260" y={GROUND - 120} width="80" height="120" />
          </g>
          <g className="ow-shutter" stroke="currentColor" strokeWidth="1" opacity="0.6">
            {Array.from({ length: 11 }, (_, k) => (
              <line key={k} x1="262" y1={GROUND - 112 + k * 10} x2="338" y2={GROUND - 112 + k * 10} />
            ))}
          </g>
          <g className="ow-ship">
            <g transform={`translate(${CART_X} ${GROUND})`}>
              <Cart>
                <rect x="-24" y="-54" width="48" height="54" fill="none" stroke={AMBER} strokeWidth="1.5" />
                <line x1="-24" y1="-54" x2="24" y2="-54" stroke={AMBER} strokeWidth="3" />
              </Cart>
            </g>
          </g>
        </g>
      )
    case 'delivered':
      return (
        <g>
          <g stroke="currentColor" strokeWidth="1.3" fill="none" opacity="0.85">
            <rect x="236" y={GROUND - 84} width="96" height="84" />
            <path d={`M 228 ${GROUND - 84} L 284 ${GROUND - 128} L 340 ${GROUND - 84}`} />
            <rect x="274" y={GROUND - 48} width="22" height="48" stroke={AMBER} />
            <rect x="248" y={GROUND - 66} width="16" height="16" stroke={AMBER} />
          </g>
          <g transform={`translate(${CART_X + 8} ${GROUND})`}>
            <rect x="-22" y="-44" width="44" height="44" fill="none" stroke={AMBER} strokeWidth="1.5" />
            <line x1="-22" y1="-44" x2="22" y2="-44" stroke={AMBER} strokeWidth="3" />
          </g>
        </g>
      )
  }
}

export default function OrderWorkshopSVG({ stage }: { stage: Stage }) {
  // Açılış: çöp adam arabayı soldan iterek istasyona getirir.
  const [arrived, setArrived] = useState(false)
  useEffect(() => {
    setArrived(false)
    const id = setTimeout(() => setArrived(true), 1900)
    return () => clearTimeout(id)
  }, [stage])

  const enter = !arrived && stage !== 'delivered'

  return (
    <svg viewBox="0 0 360 196" className="ow h-full w-full text-bureau-black" aria-hidden="true">
      <style>{CSS}</style>
      {/* zemin + duvar ızgarası */}
      <g stroke="currentColor" opacity="0.12" strokeWidth="1">
        {Array.from({ length: 13 }, (_, k) => (
          <line key={`v${k}`} x1={k * 30} y1="20" x2={k * 30} y2={GROUND} />
        ))}
        {Array.from({ length: 6 }, (_, k) => (
          <line key={`h${k}`} x1="0" y1={20 + k * 30} x2="360" y2={20 + k * 30} />
        ))}
      </g>
      {/* borular */}
      <g stroke="currentColor" strokeWidth="1.2" opacity="0.45">
        <line x1="0" y1="26" x2="360" y2="26" />
        <line x1="0" y1="32" x2="360" y2="32" />
        {[40, 150, 260].map((x) => (
          <rect key={x} x={x} y="23" width="5" height="12" fill="none" />
        ))}
        <line x1={CART_X} y1="32" x2={CART_X} y2="44" />
        <path d={`M ${CART_X - 10} 52 L ${CART_X + 10} 52 L ${CART_X + 5} 44 L ${CART_X - 5} 44 Z`} fill="none" stroke={AMBER} />
      </g>
      <line x1="0" y1={GROUND} x2="360" y2={GROUND} stroke="currentColor" strokeWidth="1.4" opacity="0.7" />

      <g className={enter ? 'ow-enter' : 'ow-here'}>
        <Station stage={stage} />
        {stage !== 'delivered' && stage !== 'shipped' && (
          // Yazılımda dizüstünün sağına geçip ona (sola) döner.
          <g transform={stage === 'firmware' && !enter ? `translate(306 ${GROUND}) scale(-1 1)` : `translate(${MAN_X} ${GROUND})`}>
            <Man pose={enter ? 'walk' : stage} />
          </g>
        )}
      </g>
      {(stage === 'delivered' || stage === 'shipped') && (
        <g transform={`translate(${stage === 'shipped' ? 108 : 150} ${GROUND})`}>
          <Man pose={stage} />
        </g>
      )}
    </svg>
  )
}

const CSS = `
.ow-enter { transform: translateX(-150px); animation: ow-in 1.8s ease-in-out forwards; }
.ow-here { transform: none; }
@keyframes ow-in { to { transform: translateX(0); } }
.ow-push { transform: rotate(-70deg); }
.ow-leg-a { animation: ow-leg 0.5s ease-in-out infinite alternate; }
.ow-leg-b { animation: ow-leg 0.5s ease-in-out infinite alternate-reverse; }
@keyframes ow-leg { from { transform: rotate(-24deg); } to { transform: rotate(24deg); } }
.ow-bob { animation: ow-bob 0.25s ease-in-out infinite alternate; }
@keyframes ow-bob { to { transform: translateY(-1.5px); } }
.ow-hold-0 { transform: rotate(0deg); }
.ow-hold-10 { transform: rotate(-10deg); }
.ow-hold-20 { transform: rotate(-20deg); }
.ow-hold-60 { transform: rotate(-60deg); }
.ow-hold-80 { transform: rotate(-80deg); }
.ow-hold-150 { transform: rotate(-150deg); }
.ow-hold-160 { transform: rotate(-160deg); }
.ow-hold--160 { transform: rotate(160deg); }
.ow-stamp { animation: ow-stamp 1s ease-in infinite; }
@keyframes ow-stamp { 0% { transform: rotate(-60deg); } 55% { transform: rotate(-125deg); } 70% { transform: rotate(-58deg); } 100% { transform: rotate(-60deg); } }
.ow-stamp-mark { animation: ow-mark 1s steps(1) infinite; }
@keyframes ow-mark { 0%, 68% { opacity: 0.2; } 70%, 100% { opacity: 1; } }
.ow-work-a { animation: ow-work 0.32s ease-in-out infinite alternate; }
.ow-work-b { animation: ow-work 0.32s ease-in-out infinite alternate-reverse; }
@keyframes ow-work { from { transform: rotate(-62deg); } to { transform: rotate(-82deg); } }
.ow-type-a { animation: ow-type 0.18s ease-in-out infinite alternate; }
.ow-type-b { animation: ow-type 0.18s ease-in-out infinite alternate-reverse; }
@keyframes ow-type { from { transform: rotate(-58deg); } to { transform: rotate(-66deg); } }
.ow-flash-bar { transform-box: fill-box; transform-origin: 0 50%; animation: ow-flash 3.6s linear infinite; }
@keyframes ow-flash { from { transform: scaleX(0.05); } to { transform: scaleX(1); } }
.ow-data { animation: ow-data 0.6s linear infinite; }
@keyframes ow-data { to { stroke-dashoffset: -12; } }
.ow-wave { animation: ow-wave 0.5s ease-in-out infinite alternate; }
@keyframes ow-wave { from { transform: rotate(-140deg); } to { transform: rotate(-175deg); } }
.ow-jump { animation: ow-jump 0.6s ease-out infinite alternate; }
@keyframes ow-jump { to { transform: translateY(-8px); } }
.ow-print-head { animation: ow-head 4.2s linear infinite; }
@keyframes ow-head { 0%, 20% { transform: translateY(0); } 70%, 100% { transform: translateY(-88px); } }
.ow-print-clip { transform-origin: 50% 100%; animation: ow-clip 4.2s linear infinite; }
@keyframes ow-clip { 0%, 20% { transform: scaleY(0.12); } 70%, 100% { transform: scaleY(1); } }
.ow-print-clip { transform-box: fill-box; }
.ow-spark { animation: ow-spark 0.4s steps(2) infinite; }
.ow-spark-1 { animation-delay: 0.08s; } .ow-spark-2 { animation-delay: 0.16s; } .ow-spark-3 { animation-delay: 0.24s; } .ow-spark-4 { animation-delay: 0.32s; }
@keyframes ow-spark { 0% { opacity: 1; } 100% { opacity: 0; } }
.ow-glow { animation: ow-glow 2.4s ease-in-out infinite; }
@keyframes ow-glow { 0%, 12% { opacity: 0; } 16%, 20% { opacity: 1; } 22% { opacity: 0.2; } 26%, 100% { opacity: 1; } }
.ow-blink { animation: ow-blink 1.2s steps(2) infinite; }
@keyframes ow-blink { 50% { opacity: 0.25; } }
.ow-box-grow { transform-box: fill-box; transform-origin: 50% 100%; animation: ow-box 4.4s ease-in-out infinite; }
@keyframes ow-box { 0%, 12% { transform: scaleY(0); } 45%, 92% { transform: scaleY(1); } 100% { transform: scaleY(0); } }
.ow-tape { animation: ow-tape 4.4s steps(1) infinite; }
@keyframes ow-tape { 0%, 58% { opacity: 0; } 60%, 100% { opacity: 1; } }
.ow-ship { animation: ow-ship 5s ease-in-out infinite; }
@keyframes ow-ship { 0%, 25% { transform: translateX(0); opacity: 1; } 70% { transform: translateX(104px); opacity: 1; } 80% { transform: translateX(110px); opacity: 0; } 90% { transform: translateX(0); opacity: 0; } 100% { opacity: 1; } }
.ow-shutter { transform-box: fill-box; transform-origin: 50% 0%; animation: ow-shutter 5s ease-in-out infinite; }
@keyframes ow-shutter { 0%, 15% { transform: scaleY(1); } 30%, 78% { transform: scaleY(0.12); } 92%, 100% { transform: scaleY(1); } }
@media (prefers-reduced-motion: reduce) {
  .ow * { animation: none !important; }
  .ow-enter { transform: none; animation: none; }
}
`
