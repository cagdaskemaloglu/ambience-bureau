'use client'

import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { STUDIO_ROOM } from './StudioRoom'

/** Tabelanın dünya ölçüsü (mm): duvarın sol ucunda, duvar yüksekliğine sığar. */
const W = 560
const H = 64
/** Doku çözünürlüğü (px / mm). */
const PX = 3

type Item = { btn: 'left' | 'right' | 'wheel'; label: string }

/** Fare simgesi: kullanılan tuş/tekerlek turuncu. */
function drawMouse(ctx: CanvasRenderingContext2D, x: number, y: number, h: number, active: Item['btn'], line: string, amber: string) {
  const w = h * 0.62
  const r = w / 2
  const mid = y + h * 0.42
  ctx.save()
  ctx.lineWidth = Math.max(1.5, h * 0.06)
  ctx.strokeStyle = line
  // Etkin tuş dolgusu
  ctx.fillStyle = amber
  if (active === 'left' || active === 'right') {
    ctx.beginPath()
    const cx = x + r
    if (active === 'left') {
      ctx.moveTo(cx, y)
      ctx.arc(cx, y + r, r, -Math.PI / 2, Math.PI, true)
      ctx.lineTo(x, mid)
      ctx.lineTo(cx, mid)
    } else {
      ctx.moveTo(cx, y)
      ctx.arc(cx, y + r, r, -Math.PI / 2, 0)
      ctx.lineTo(x + w, mid)
      ctx.lineTo(cx, mid)
    }
    ctx.closePath()
    ctx.fill()
  }
  // Gövde
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, r)
  ctx.stroke()
  // Ayraçlar
  ctx.beginPath()
  ctx.moveTo(x, mid)
  ctx.lineTo(x + w, mid)
  ctx.moveTo(x + r, y)
  ctx.lineTo(x + r, mid)
  ctx.stroke()
  // Tekerlek
  const ww = w * 0.22
  ctx.beginPath()
  ctx.roundRect(x + r - ww / 2, y + h * 0.12, ww, h * 0.2, ww / 2)
  if (active === 'wheel') {
    ctx.fillStyle = amber
    ctx.fill()
  }
  ctx.stroke()
  ctx.restore()
}

/**
 * Fare kontrolleri kılavuzu, 3B sahnenin İÇİNDE gerçek bir yüzey olarak:
 * arka duvarın sol ucunda, duvara yapışık bir tabela (doku kaplı düzlem).
 * Malzemeli lamba önündeyse onu derinlikle örter; tel kafes çizgileri
 * tabelanın ÜSTÜNE çizilir (öncelik tel kafeste).
 */
export function ControlsSign3D({ tr, zoom }: { tr: boolean; zoom: boolean }) {
  const { half, wallZ, wallH } = STUDIO_ROOM
  const texture = useMemo(() => {
    const items: Item[] = [
      { btn: 'left', label: tr ? 'ÇEVİR' : 'ORBIT' },
      { btn: 'right', label: tr ? 'KAYDIR' : 'PAN' },
      ...(zoom ? [{ btn: 'wheel' as const, label: tr ? 'YAKINLAŞ' : 'ZOOM' }] : []),
    ]
    const c = document.createElement('canvas')
    c.width = W * PX
    c.height = H * PX
    const ctx = c.getContext('2d')!
    const line = '#9fb3d9'
    const amber = '#e07b39'
    // Zemin + çerçeve
    ctx.fillStyle = 'rgba(8, 14, 30, 0.72)'
    ctx.fillRect(0, 0, c.width, c.height)
    ctx.strokeStyle = 'rgba(111, 156, 255, 0.55)'
    ctx.lineWidth = 3
    ctx.strokeRect(1.5, 1.5, c.width - 3, c.height - 3)
    // Öğeler
    const fontPx = Math.round(H * PX * 0.3)
    ctx.font = `500 ${fontPx}px "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace`
    ctx.textBaseline = 'middle'
    const iconH = H * PX * 0.52
    const gapIcon = fontPx * 0.5
    const gapItem = fontPx * 1.6
    const widths = items.map((it) => iconH * 0.62 + gapIcon + ctx.measureText(it.label).width + it.label.length * fontPx * 0.12)
    const total = widths.reduce((a, b) => a + b, 0) + gapItem * (items.length - 1)
    let x = (c.width - total) / 2
    const cy = c.height / 2
    items.forEach((it, i) => {
      drawMouse(ctx, x, cy - iconH / 2, iconH, it.btn, line, amber)
      let tx = x + iconH * 0.62 + gapIcon
      ctx.fillStyle = '#c3cfe8'
      // Harf aralığı (mono etiket görünümü)
      for (const ch of it.label) {
        ctx.fillText(ch, tx, cy)
        tx += ctx.measureText(ch).width + fontPx * 0.12
      }
      x += widths[i] + gapItem
    })
    const tex = new THREE.CanvasTexture(c)
    tex.colorSpace = THREE.SRGBColorSpace
    tex.anisotropy = 8
    return tex
  }, [tr, zoom])
  useEffect(() => () => texture.dispose(), [texture])

  return (
    // Duvarın sol ucundan biraz içeride, duvar yüksekliğinin ortasında,
    // duvar yüzeyinin hemen önünde (z-fighting olmasın).
    <mesh position={[-half + 30 + W / 2, wallH / 2, wallZ + 1.5]} renderOrder={1}>
      <planeGeometry args={[W, H]} />
      <meshBasicMaterial map={texture} transparent toneMapped={false} depthWrite />
    </mesh>
  )
}
