'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { useFrame, useThree } from '@react-three/fiber'
import { Scene } from '@/components/configurator/Scene'
import { LampModel } from '@/components/configurator/LampModel'
import { LightSimulator } from '@/components/configurator/LightSimulator'
import { WireReveal, type RevealPhase } from '@/components/configurator/WireReveal'
import { StudioViewContext } from '@/components/configurator/StudioView'
import { TILT } from '@/components/home/HeroWireframeScene'
import { useConfiguratorStore } from '@/lib/store/configurator'
import { STAGES, STAGE_LABELS, type Stage } from '@/lib/orderStages'

/*
 * Sipariş atölyesi — 3B (masaüstü). Stüdyodaki odanın dili: gece mavisi
 * zemin, tel kafes ızgara, header açısı (TILT), ortografik kamera. Uzun bir
 * atölye bandında soldan sağa 7 istasyon; siparişteki GERÇEK lamba (LampModel,
 * gerçek ölçü) bir taşıma arabasının üstünde istasyondan istasyona gider,
 * çöp adam arabayı iter ve her istasyonda işini yapar. Ölçüler mm.
 */

const SP = 2200 // istasyon aralığı
const WALL_Z = -1300
const FRONT_Z = 900
const WALL_H = 2600
const GRID = 200
const PALLET_H = 140 // araba tablası
const MAN_DX = -720 // çöp adam arabanın solunda
const MAN_Z = -120
const ROLL_MS = 2600 // istasyonlar arası yolculuk
const X0 = -1400
const hallEnd = (count: number) => (count - 1) * SP + 1400

const C = { edge: '#c4d9ff', room: '#9dbcff', amber: '#f2a35e', dim: '#5d7bb8' }
const K = 2.2 // stüdyo tonu: ton eşlemesiz, parlak

const stationX = (i: number) => i * SP

// ── Çizgi yardımcıları ────────────────────────────────────────────

function segGeo(pts: number[]) {
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3))
  return g
}

function boxGeo(w: number, h: number, d: number, x = 0, y = 0, z = 0) {
  const g = new THREE.EdgesGeometry(new THREE.BoxGeometry(w, h, d))
  g.translate(x, y + h / 2, z)
  return g
}

function ringGeo(r: number, n = 28, axis: 'z' | 'y' = 'z') {
  const pts: number[] = []
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * Math.PI * 2
    const a1 = ((i + 1) / n) * Math.PI * 2
    if (axis === 'z') pts.push(Math.cos(a0) * r, Math.sin(a0) * r, 0, Math.cos(a1) * r, Math.sin(a1) * r, 0)
    else pts.push(Math.cos(a0) * r, 0, Math.sin(a0) * r, Math.cos(a1) * r, 0, Math.sin(a1) * r)
  }
  return segGeo(pts)
}

function useMat(color: string, opacity: number) {
  const mat = useMemo(
    () =>
      new THREE.LineBasicMaterial({
        color,
        transparent: true,
        opacity: Math.min(1, opacity * K),
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
      }),
    [color, opacity]
  )
  useEffect(() => () => mat.dispose(), [mat])
  return mat
}

function W({ g, color = C.edge, o = 0.35 }: { g: THREE.BufferGeometry; color?: string; o?: number }) {
  const mat = useMat(color, o)
  useEffect(() => () => g.dispose(), [g])
  return <lineSegments geometry={g} material={mat} />
}

// ── Oda: zemin + arka duvar + tavan boruları ─────────────────────

function Hall({ count }: { count: number }) {
  const geo = useMemo(() => {
    const X1 = hallEnd(count)
    const floor: number[] = []
    for (let x = X0; x <= X1 + 1; x += GRID) floor.push(x, 0, WALL_Z, x, 0, FRONT_Z)
    for (let z = WALL_Z; z <= FRONT_Z + 1; z += GRID) floor.push(X0, 0, z, X1, 0, z)
    const wall: number[] = []
    for (let x = X0; x <= X1 + 1; x += GRID) wall.push(x, 0, WALL_Z, x, WALL_H, WALL_Z)
    for (let y = 0; y <= WALL_H + 1; y += GRID) wall.push(X0, y, WALL_Z, X1, y, WALL_Z)
    const edges = [X0, 0, WALL_Z, X1, 0, WALL_Z, X0, WALL_H, WALL_Z, X1, WALL_H, WALL_Z]
    // Borular: duvar boyunca iki hat, bilezikler; her istasyona inen kol ve
    // atölye lambası.
    const pipes: number[] = []
    const pz = WALL_Z + 90
    for (const y of [2380, 2460]) pipes.push(X0, y, pz, X1, y, pz)
    for (let x = X0 + 500; x < X1; x += 1100) pipes.push(x, 2350, pz, x, 2490, pz)
    return { floor: segGeo(floor), wall: segGeo(wall), edges: segGeo(edges), pipes: segGeo(pipes) }
  }, [count])
  return (
    <group>
      <W g={geo.floor} color={C.room} o={0.16} />
      <W g={geo.wall} color={C.room} o={0.1} />
      <W g={geo.edges} color={C.room} o={0.45} />
      <W g={geo.pipes} color={C.edge} o={0.4} />
    </group>
  )
}

/** İstasyonun üstündeki atölye lambası: borudan inen kol + konik şapka. */
function HangingLight({ x, on }: { x: number; on: boolean }) {
  const geo = useMemo(() => {
    const pz = WALL_Z + 90
    const arm = segGeo([x, 2380, pz, x, 2380, -350, x, 2380, -350, x, 2120, -350])
    const shade: number[] = []
    const n = 16
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2
      const b = ((i + 1) / n) * Math.PI * 2
      shade.push(x + Math.cos(a) * 180, 1980, -350 + Math.sin(a) * 180, x + Math.cos(b) * 180, 1980, -350 + Math.sin(b) * 180)
      if (i % 4 === 0) shade.push(x + Math.cos(a) * 180, 1980, -350 + Math.sin(a) * 180, x + Math.cos(a) * 40, 2120, -350 + Math.sin(a) * 40)
    }
    return { arm, shade: segGeo(shade) }
  }, [x])
  return (
    <group>
      <W g={geo.arm} o={0.4} />
      <W g={geo.shade} color={on ? C.amber : C.edge} o={on ? 0.7 : 0.3} />
    </group>
  )
}

/** Duvardaki istasyon tabelası (doku kaplı düzlem). */
function Plaque({ i, stage, state, tr }: { i: number; stage: Stage; state: 'past' | 'active' | 'next'; tr: boolean }) {
  const tex = useMemo(() => {
    const c = document.createElement('canvas')
    c.width = 1100
    c.height = 200
    const ctx = c.getContext('2d')!
    const col = state === 'active' ? '#f2a35e' : state === 'past' ? '#9dbcff' : '#4a5f8c'
    ctx.fillStyle = state === 'active' ? 'rgba(40, 22, 8, 0.75)' : 'rgba(8, 14, 30, 0.7)'
    ctx.fillRect(0, 0, c.width, c.height)
    ctx.strokeStyle = col
    ctx.lineWidth = 4
    ctx.strokeRect(2, 2, c.width - 4, c.height - 4)
    ctx.fillStyle = col
    ctx.textBaseline = 'middle'
    ctx.font = '500 64px "JetBrains Mono", ui-monospace, Menlo, monospace'
    ctx.fillText(String(i + 1).padStart(2, '0'), 44, 104)
    ctx.font = '600 84px "JetBrains Mono", ui-monospace, Menlo, monospace'
    const label = (tr ? STAGE_LABELS[stage].tr : STAGE_LABELS[stage].en).toLocaleUpperCase(tr ? 'tr' : 'en')
    ctx.fillText(label, 190, 106)
    if (state === 'past') ctx.fillText('✓', c.width - 110, 106)
    const t = new THREE.CanvasTexture(c)
    t.colorSpace = THREE.SRGBColorSpace
    t.anisotropy = 8
    return t
  }, [stage, state, tr, i])
  useEffect(() => () => tex.dispose(), [tex])
  return (
    <mesh position={[stationX(i), 1720, WALL_Z + 2]}>
      <planeGeometry args={[1100, 200]} />
      <meshBasicMaterial map={tex} transparent toneMapped={false} />
    </mesh>
  )
}

// ── İstasyon donanımları (araba hattının arkasında) ───────────────

function Table({ x, z, w, d, h = 760, o = 0.4 }: { x: number; z: number; w: number; d: number; h?: number; o?: number }) {
  const g = useMemo(() => {
    const top = boxGeo(w, 40, d, x, h - 40, z)
    const legs: number[] = []
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) legs.push(x + sx * (w / 2 - 40), 0, z + sz * (d / 2 - 40), x + sx * (w / 2 - 40), h - 40, z + sz * (d / 2 - 40))
    return { top, legs: segGeo(legs) }
  }, [x, z, w, d, h])
  return (
    <>
      <W g={g.top} o={o} />
      <W g={g.legs} o={o * 0.8} />
    </>
  )
}

function Received({ x }: { x: number }) {
  // Kayıt masası, dosya dolabı, panoda iş emri kâğıtları.
  const g = useMemo(() => {
    const cab = boxGeo(500, 1300, 500, x + 700, 0, -900)
    const drawers: number[] = []
    for (const y of [430, 860]) drawers.push(x + 450, y, -650, x + 950, y, -650)
    const board = boxGeo(700, 500, 10, x - 200, 1020, WALL_Z + 6)
    const papers: number[] = []
    for (let k = 0; k < 3; k++) {
      const px = x - 470 + k * 190
      papers.push(px, 1440, WALL_Z + 12, px + 150, 1440, WALL_Z + 12, px + 150, 1440, WALL_Z + 12, px + 150, 1100, WALL_Z + 12)
      papers.push(px + 150, 1100, WALL_Z + 12, px, 1100, WALL_Z + 12, px, 1100, WALL_Z + 12, px, 1440, WALL_Z + 12)
      for (let l = 0; l < 4; l++) papers.push(px + 20, 1390 - l * 60, WALL_Z + 12, px + 130, 1390 - l * 60, WALL_Z + 12)
    }
    return { cab, drawers: segGeo(drawers), board, papers: segGeo(papers) }
  }, [x])
  return (
    <group>
      <Table x={x - 150} z={-800} w={1100} d={560} />
      <W g={g.cab} o={0.4} />
      <W g={g.drawers} o={0.3} />
      <W g={g.board} o={0.35} />
      <W g={g.papers} o={0.3} />
    </group>
  )
}

/** Baskı: arabayı çevreleyen yazıcı çerçevesi; tabla kafası lamba boyunca iner/çıkar. */
function Printer({ x, lampH, active }: { x: number; lampH: number; active: boolean }) {
  const H = Math.max(900, lampH + PALLET_H + 360)
  const frame = useMemo(() => {
    const pts: number[] = []
    const w = 760
    const d = 760
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) pts.push(x + (sx * w) / 2, 0, (sz * d) / 2, x + (sx * w) / 2, H, (sz * d) / 2)
    for (const y of [H]) {
      pts.push(x - w / 2, y, -d / 2, x + w / 2, y, -d / 2, x + w / 2, y, -d / 2, x + w / 2, y, d / 2)
      pts.push(x + w / 2, y, d / 2, x - w / 2, y, d / 2, x - w / 2, y, d / 2, x - w / 2, y, -d / 2)
    }
    // Filament makarası (çerçeve üstünde)
    return segGeo(pts)
  }, [x, H])
  const spool = useMemo(() => {
    const g = ringGeo(180, 28, 'z')
    g.translate(x, H + 220, -380)
    const hub = ringGeo(60, 16, 'z')
    hub.translate(x, H + 220, -380)
    return { g, hub }
  }, [x, H])
  const head = useRef<THREE.Group>(null)
  const gantry = useMemo(() => segGeo([x - 380, 0, 0, x + 380, 0, 0, x, 0, -380, x, 0, 380]), [x])
  const nozzle = useMemo(() => boxGeo(90, 110, 90, x, -110, 0), [x])
  useFrame(() => {
    if (!head.current) return
    // Baskı döngüsüyle aynı ritim (PRINT_CYCLE): alttan üste çıkar.
    const t = active ? ((performance.now() - printT0) % PRINT_CYCLE) / PRINT_CYCLE : 0
    const sweep = Math.min(1, Math.max(0, (t - PRINT_WIRE / PRINT_CYCLE) / (PRINT_SWEEP / PRINT_CYCLE)))
    head.current.position.y = PALLET_H + 120 + sweep * (lampH + 40)
    head.current.position.x = Math.sin(performance.now() / 90) * 60 * (active && sweep > 0 && sweep < 1 ? 1 : 0)
  })
  return (
    <group>
      <W g={frame} o={0.45} />
      <W g={spool.g} color={C.amber} o={0.4} />
      <W g={spool.hub} color={C.amber} o={0.4} />
      <group ref={head}>
        <W g={gantry} color={C.amber} o={0.55} />
        <W g={nozzle} color={C.amber} o={0.6} />
      </group>
    </group>
  )
}

/**
 * Yazılım (ESP32): masada dizüstü bilgisayar; ekranda yükleme çubuğu dolar.
 * USB kablosu arabadaki lambanın tabanına iner, kart üstünde LED yanıp söner.
 */
/** Yazılım masası: çöp adamın solunda (o istasyonda sola döner). */
const LAPTOP_X = (x: number) => x + MAN_DX - 560

function Firmware({ x, active }: { x: number; active: boolean }) {
  const deskZ = MAN_Z
  const deskH = 900
  const g = useMemo(() => {
    // Dizüstü: menteşe çöp adama bakan (sağ) kenarda, ekran sola eğik.
    const lx = LAPTOP_X(x)
    const base = boxGeo(300, 24, 420, lx, deskH, deskZ)
    const lid = segGeo([
      lx - 150, deskH + 24, deskZ - 210, lx - 150, deskH + 24, deskZ + 210,
      lx - 150, deskH + 24, deskZ - 210, lx - 190, deskH + 300, deskZ - 210,
      lx - 150, deskH + 24, deskZ + 210, lx - 190, deskH + 300, deskZ + 210,
      lx - 190, deskH + 300, deskZ - 210, lx - 190, deskH + 300, deskZ + 210,
    ])
    // Kart: arabanın kenarında küçük devre kartı + pinler
    const board = boxGeo(180, 16, 110, x + 300, PALLET_H, 200)
    const pins: number[] = []
    for (let k = 0; k < 8; k++) pins.push(x + 225 + k * 20, PALLET_H + 16, 150, x + 225 + k * 20, PALLET_H + 40, 150)
    // USB kablosu: bilgisayardan masadan aşağı, zeminden karta
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(lx + 150, deskH + 30, deskZ + 100),
      new THREE.Vector3(lx + 260, deskH - 80, deskZ + 160),
      new THREE.Vector3(lx + 360, 4, deskZ + 300),
      new THREE.Vector3(x + 120, 4, 330),
      new THREE.Vector3(x + 300, PALLET_H + 8, 255),
    ])
    const cable = new THREE.BufferGeometry().setFromPoints(curve.getPoints(60))
    const pts = cable.getAttribute('position')
    const segs: number[] = []
    for (let i = 0; i < pts.count - 1; i++) segs.push(pts.getX(i), pts.getY(i), pts.getZ(i), pts.getX(i + 1), pts.getY(i + 1), pts.getZ(i + 1))
    cable.dispose()
    // Duvarda devre şeması panosu
    const sch = boxGeo(900, 520, 10, x, 920, WALL_Z + 6)
    const traces: number[] = []
    for (let k = 0; k < 5; k++) {
      const y = 1000 + k * 80
      traces.push(x - 380, y, WALL_Z + 12, x - 80 + (k % 2) * 120, y, WALL_Z + 12, x - 80 + (k % 2) * 120, y, WALL_Z + 12, x - 80 + (k % 2) * 120, y + 40, WALL_Z + 12)
    }
    const chip = boxGeo(160, 160, 4, x + 220, 1060, WALL_Z + 12)
    return { base, lid, board, pins: segGeo(pins), cable: segGeo(segs), sch, traces: segGeo(traces), chip }
  }, [x])
  const bar = useRef<THREE.Mesh>(null)
  const led = useRef<THREE.Mesh>(null)
  useFrame(() => {
    const now = performance.now()
    if (bar.current) {
      const p = active ? (now % 3600) / 3600 : 0
      bar.current.scale.x = Math.max(0.001, p)
      bar.current.position.z = deskZ + 170 - (340 * p) / 2
    }
    if (led.current) led.current.visible = active && Math.floor(now / 220) % 2 === 0
  })
  return (
    <group>
      <Table x={LAPTOP_X(x)} z={deskZ} w={520} d={600} h={deskH} />
      <W g={g.base} o={0.5} />
      <W g={g.lid} o={0.55} />
      {/* Ekrandaki yükleme çubuğu (ekran düzleminde, hafif eğik) */}
      <mesh ref={bar} position={[LAPTOP_X(x) - 168, deskH + 150, deskZ]} rotation={[0, Math.PI / 2, 0]}>
        <planeGeometry args={[340, 30]} />
        <meshBasicMaterial color={C.amber} toneMapped={false} transparent opacity={0.85} />
      </mesh>
      <W g={g.board} color={C.amber} o={0.6} />
      <W g={g.pins} color={C.amber} o={0.5} />
      <mesh ref={led} position={[x + 360, PALLET_H + 26, 200]}>
        <sphereGeometry args={[14, 10, 8]} />
        <meshBasicMaterial color="#7dffb0" toneMapped={false} />
      </mesh>
      <W g={g.cable} o={0.6} />
      <W g={g.sch} o={0.3} />
      <W g={g.traces} color={C.amber} o={0.35} />
      <W g={g.chip} o={0.4} />
    </group>
  )
}

function Assembly({ x }: { x: number }) {
  const g = useMemo(() => {
    // Duvarda alet panosu
    const board = boxGeo(1000, 600, 10, x, 900, WALL_Z + 6)
    const tools: number[] = []
    for (let k = 0; k < 6; k++) {
      const tx = x - 400 + k * 160
      tools.push(tx, 1400, WALL_Z + 12, tx, 1180 - (k % 3) * 60, WALL_Z + 12)
      tools.push(tx - 30, 1180 - (k % 3) * 60, WALL_Z + 12, tx + 30, 1180 - (k % 3) * 60, WALL_Z + 12)
    }
    return { board, tools: segGeo(tools) }
  }, [x])
  return (
    <group>
      <Table x={x + 50} z={-820} w={1300} d={560} h={880} />
      <W g={g.board} o={0.35} />
      <W g={g.tools} o={0.35} />
    </group>
  )
}

function Testing({ x, lampH }: { x: number; lampH: number }) {
  const g = useMemo(() => {
    // Işık ölçer sehpası + karartma paravanı
    const tri: number[] = []
    const mx = x + 650
    const mz = 250
    for (const a of [0, 2.1, 4.2]) tri.push(mx, 1100, mz, mx + Math.cos(a) * 220, 0, mz + Math.sin(a) * 220)
    const meter = boxGeo(160, 120, 120, mx, 1100, mz)
    const screen = boxGeo(1400, Math.max(1500, lampH + 600), 20, x, 0, -700)
    const ruler: number[] = []
    for (let y = 0; y <= 1500; y += 100) ruler.push(x - 680, y, -688, x - 680 + (y % 500 === 0 ? 80 : 40), y, -688)
    return { tri: segGeo(tri), meter, screen, ruler: segGeo(ruler) }
  }, [x, lampH])
  return (
    <group>
      <W g={g.tri} o={0.4} />
      <W g={g.meter} color={C.amber} o={0.5} />
      <W g={g.screen} o={0.25} />
      <W g={g.ruler} o={0.4} />
    </group>
  )
}

function Packing({ x }: { x: number }) {
  const g = useMemo(() => {
    // Raf: katlanmış kutular, bant makarası
    const shelf: number[] = []
    for (const y of [400, 900, 1400]) shelf.push(x - 600, y, -1150, x + 600, y, -1150, x - 600, y, -850, x + 600, y, -850)
    for (const sx of [-600, 600]) for (const sz of [-1150, -850]) shelf.push(x + sx, 0, sz, x + sx, 1500, sz)
    const boxes = [boxGeo(380, 300, 260, x - 300, 400, -1000), boxGeo(380, 300, 260, x + 200, 400, -1000), boxGeo(500, 380, 260, x - 100, 900, -1000)]
    return { shelf: segGeo(shelf), boxes }
  }, [x])
  return (
    <group>
      <W g={g.shelf} o={0.35} />
      {g.boxes.map((b, k) => (
        <W key={k} g={b} o={0.35} />
      ))}
    </group>
  )
}

/** Kargo kapısı: duvarda kepenk (çıtalar aktifken açılıp kapanır). */
function Dock({ x, active }: { x: number; active: boolean }) {
  const frame = useMemo(() => boxGeo(1500, 2000, 60, x + 300, 0, WALL_Z + 30), [x])
  const slats = useRef<THREE.Group>(null)
  const slatGeo = useMemo(() => {
    const pts: number[] = []
    for (let y = 100; y < 2000; y += 100) pts.push(x - 440, y, WALL_Z + 70, x + 1040, y, WALL_Z + 70)
    return segGeo(pts)
  }, [x])
  useFrame(() => {
    if (!slats.current) return
    const t = active ? ((performance.now() - shipT0) % SHIP_CYCLE) / SHIP_CYCLE : 0
    // kepenk: 0–0.15 açılır, 0.75–0.9 kapanır
    const open = t < 0.15 ? t / 0.15 : t < 0.75 ? 1 : t < 0.9 ? 1 - (t - 0.75) / 0.15 : 0
    slats.current.scale.y = 1 - open * 0.92
    slats.current.position.y = open * 0.92 * 2000
  })
  return (
    <group>
      <W g={frame} o={0.45} />
      <group ref={slats}>
        <group position={[0, 0, 0]}>
          <W g={slatGeo} o={0.3} />
        </group>
      </group>
    </group>
  )
}

function House({ x }: { x: number }) {
  const g = useMemo(() => {
    const hx = x + 200
    const hz = -800
    const body = boxGeo(1300, 1300, 700, hx, 0, hz)
    const roof = segGeo([
      hx - 650, 1300, hz + 350, hx, 1950, hz + 350, hx, 1950, hz + 350, hx + 650, 1300, hz + 350,
      hx - 650, 1300, hz - 350, hx, 1950, hz - 350, hx, 1950, hz - 350, hx + 650, 1300, hz - 350,
      hx, 1950, hz - 350, hx, 1950, hz + 350,
    ])
    const door = segGeo([hx - 180, 0, hz + 352, hx - 180, 800, hz + 352, hx - 180, 800, hz + 352, hx + 180, 800, hz + 352, hx + 180, 800, hz + 352, hx + 180, 0, hz + 352])
    const win = boxGeo(260, 260, 4, hx + 380, 700, hz + 352)
    return { body, roof, door, win }
  }, [x])
  return (
    <group>
      <W g={g.body} o={0.4} />
      <W g={g.roof} o={0.45} />
      <W g={g.door} color={C.amber} o={0.6} />
      <W g={g.win} color={C.amber} o={0.5} />
    </group>
  )
}

// ── Döngü ritimleri ───────────────────────────────────────────────
const printT0 = typeof performance !== 'undefined' ? performance.now() : 0
const PRINT_WIRE = 1300
const PRINT_SWEEP = 1100
const PRINT_HOLD = 1800
const PRINT_OUT = 650
const PRINT_CYCLE = PRINT_WIRE + PRINT_SWEEP + PRINT_HOLD + PRINT_OUT
const shipT0 = printT0
const SHIP_CYCLE = 6500
const PACK_CYCLE = 5200

/** Baskı istasyonunda WireReveal döngüsü: tel kafes → alttan üste basılır → bekler → silinir. */
function usePrintPhase(on: boolean): RevealPhase | null {
  const [phase, setPhase] = useState<RevealPhase>('hidden')
  useEffect(() => {
    if (!on) return
    const id = setInterval(() => {
      const t = (performance.now() - printT0) % PRINT_CYCLE
      setPhase(t < PRINT_WIRE ? 'hidden' : t < PRINT_WIRE + PRINT_SWEEP + PRINT_HOLD ? 'reveal' : 'out')
    }, 60)
    return () => clearInterval(id)
  }, [on])
  return on ? phase : null
}

// ── Çöp adam ──────────────────────────────────────────────────────

type Pose = 'walk' | Stage

const HEAD_Y = 1620
const SHOULDER_Y = 1420
const HIP_Y = 940
const ARM = 640
const LEG = 940

function Stickman({ pose, cartX }: { pose: Pose; cartX: React.MutableRefObject<number> }) {
  const root = useRef<THREE.Group>(null)
  const body = useRef<THREE.Group>(null)
  const armA = useRef<THREE.Group>(null)
  const armB = useRef<THREE.Group>(null)
  const legA = useRef<THREE.Group>(null)
  const legB = useRef<THREE.Group>(null)
  const prop = useRef<THREE.Group>(null)

  // Header'daki çöp adamın 3B karşılığı: ince çizgi yerine tüp (ekranda
  // okunur kalınlık), ton eşlemesiz açık mavi.
  const R = 26
  const mats = useMemo(
    () => ({
      front: new THREE.MeshBasicMaterial({ color: C.edge, toneMapped: false }),
      back: new THREE.MeshBasicMaterial({ color: C.dim, toneMapped: false }),
      prop: new THREE.MeshBasicMaterial({ color: C.amber, toneMapped: false }),
    }),
    []
  )
  const g = useMemo(() => {
    const head = new THREE.TorusGeometry(115, R, 10, 32)
    const torso = new THREE.CylinderGeometry(R, R, HEAD_Y - 115 - HIP_Y, 10)
    torso.translate(0, (HEAD_Y - 115 + HIP_Y) / 2, 0)
    const arm = new THREE.CylinderGeometry(R, R, ARM, 10)
    arm.translate(0, -ARM / 2, 0)
    const leg = new THREE.CylinderGeometry(R, R, LEG, 10)
    leg.translate(0, -LEG / 2, 0)
    const joint = new THREE.SphereGeometry(R, 10, 8)
    const clip = new THREE.BoxGeometry(220, 300, 24)
    clip.translate(0, -ARM - 120, 40)
    return { head, torso, arm, leg, joint, clip }
  }, [])
  useEffect(
    () => () => {
      Object.values(g).forEach((x) => x.dispose())
      Object.values(mats).forEach((m) => m.dispose())
    },
    [g, mats]
  )

  useFrame(() => {
    const t = performance.now() / 1000
    const r = root.current
    if (!r || !armA.current || !armB.current || !legA.current || !legB.current || !body.current) return
    r.position.x = cartX.current + MAN_DX
    // Yazılımda dizüstüne (sola) döner.
    r.scale.x = pose === 'firmware' ? -1 : 1
    let aA = 0.15
    let aB = -0.1
    let lA = 0
    let lB = 0
    let bob = 0
    let showProp = false
    switch (pose) {
      case 'walk': {
        const s = Math.sin(t * 7)
        lA = s * 0.42
        lB = -s * 0.42
        aA = 1.25 + s * 0.05 // arabayı iter
        aB = 1.2 - s * 0.05
        bob = Math.abs(Math.cos(t * 7)) * 30
        break
      }
      case 'received': {
        // damga: kol kalkar, sertçe iner
        const p = (t * 1.1) % 1
        aA = p < 0.6 ? 1.0 + p * 1.6 : 1.96 - (p - 0.6) * 4.2
        aB = 0.9
        showProp = true
        break
      }
      case 'firmware':
        // klavyede yazar
        aA = 1.15 + Math.sin(t * 14) * 0.06
        aB = 1.05 + Math.sin(t * 14 + 2) * 0.06
        break
      case 'printing':
        aA = 0.35 + Math.sin(t * 1.3) * 0.08
        aB = 2.6 // eli çenesinde, baskıyı izler
        break
      case 'assembly':
        aA = 1.35 + Math.sin(t * 9) * 0.12
        aB = 1.15 + Math.sin(t * 9 + 1.6) * 0.12
        break
      case 'testing':
        aA = 1.5 + Math.sin(t * 2) * 0.05
        aB = 0.25
        showProp = true
        break
      case 'packing': {
        const p = (performance.now() % PACK_CYCLE) / PACK_CYCLE
        aA = p > 0.55 ? 1.4 + Math.sin(t * 6) * 0.25 : 1.1
        aB = p > 0.55 ? 1.6 - Math.sin(t * 6) * 0.25 : 1.0
        break
      }
      case 'shipped':
        aA = 2.3 + Math.sin(t * 6) * 0.3 // el sallar
        aB = -0.1
        break
      case 'delivered': {
        aA = 2.7
        aB = -2.7
        bob = Math.max(0, Math.sin(t * 4)) * 90
        break
      }
    }
    armA.current.rotation.z = aA
    armB.current.rotation.z = aB
    legA.current.rotation.z = lA
    legB.current.rotation.z = lB
    body.current.position.y = bob
    if (prop.current) prop.current.visible = showProp
  })

  return (
    <group ref={root} position={[0, 0, MAN_Z]}>
      <group ref={body}>
        <mesh geometry={g.head} material={mats.front} position={[0, HEAD_Y, 0]} />
        <mesh geometry={g.torso} material={mats.front} />
        <group ref={armA} position={[0, SHOULDER_Y, 40]}>
          <mesh geometry={g.joint} material={mats.front} />
          <mesh geometry={g.arm} material={mats.front} />
          <group ref={prop}>
            <mesh geometry={g.clip} material={mats.prop} />
          </group>
        </group>
        <group ref={armB} position={[0, SHOULDER_Y, -40]}>
          <mesh geometry={g.arm} material={mats.back} />
        </group>
        <group ref={legA} position={[0, HIP_Y, 40]}>
          <mesh geometry={g.joint} material={mats.front} />
          <mesh geometry={g.leg} material={mats.front} />
        </group>
        <group ref={legB} position={[0, HIP_Y, -40]}>
          <mesh geometry={g.leg} material={mats.back} />
        </group>
      </group>
    </group>
  )
}

// ── Araba + lamba ─────────────────────────────────────────────────

function Cart({ cartX, hanging, lampTop }: { cartX: React.MutableRefObject<number>; hanging: boolean; lampTop: number }) {
  const ref = useRef<THREE.Group>(null)
  const g = useMemo(() => {
    const deck = boxGeo(820, 50, 620, 0, PALLET_H - 50, 0)
    const wheels: THREE.BufferGeometry[] = []
    for (const sx of [-320, 320]) for (const sz of [-240, 240]) {
      const w = ringGeo(45, 14, 'z')
      w.translate(sx, 45, sz)
      wheels.push(w)
    }
    const legs = segGeo([-320, 90, -240, -320, PALLET_H - 50, -240, 320, 90, -240, 320, PALLET_H - 50, -240, -320, 90, 240, -320, PALLET_H - 50, 240, 320, 90, 240, 320, PALLET_H - 50, 240])
    // Arka tutamak (çöp adam iter)
    const handle = segGeo([-410, PALLET_H, -260, -410, 1000, -260, -410, PALLET_H, 260, -410, 1000, 260, -410, 1000, -260, -410, 1000, 260])
    // Sarkıt: arabaya takılı askı direği
    const top = lampTop + PALLET_H + 80
    const gantry = hanging ? segGeo([300, PALLET_H, 0, 300, top, 0, 300, top, 0, 0, top, 0, 0, top, 0, 0, top - 80, 0]) : null
    return { deck, wheels, legs, handle, gantry }
  }, [hanging, lampTop])
  useFrame(() => {
    if (ref.current) ref.current.position.x = cartX.current
  })
  return (
    <group ref={ref}>
      <W g={g.deck} o={0.55} />
      <W g={g.legs} o={0.45} />
      <W g={g.handle} o={0.5} />
      {g.wheels.map((w, k) => (
        <W key={k} g={w} o={0.5} />
      ))}
      {g.gantry && <W g={g.gantry} o={0.5} />}
    </group>
  )
}

/** Paket kutusu: paketlemede lambanın çevresinde yükselir; kargo/teslimde kapalı kutu. */
function Parcel({ cartX, size, mode }: { cartX: React.MutableRefObject<number>; size: THREE.Vector3; mode: 'grow' | 'closed' | 'ship' | 'door' }) {
  const ref = useRef<THREE.Group>(null)
  const walls = useRef<THREE.Group>(null)
  const flaps = useRef<THREE.Group>(null)
  const w = size.x + 160
  const h = size.y + 120
  const d = size.z + 160
  const g = useMemo(() => {
    const box = boxGeo(w, h, d, 0, 0, 0)
    const tape = segGeo([-w / 2, h + 1, 0, w / 2, h + 1, 0, -w / 2, h, 0, -w / 2, h * 0.7, 0, w / 2, h, 0, w / 2, h * 0.7, 0])
    const label = boxGeo(w * 0.35, h * 0.18, 2, w * 0.15, h * 0.45, d / 2 + 2)
    return { box, tape, label }
  }, [w, h, d])
  useFrame(() => {
    const r = ref.current
    if (!r || !walls.current || !flaps.current) return
    const now = performance.now()
    r.position.x = cartX.current
    r.position.y = PALLET_H
    let k = 1
    let tapeOn = true
    if (mode === 'grow') {
      const p = ((now - printT0) % PACK_CYCLE) / PACK_CYCLE
      k = p < 0.15 ? 0 : p < 0.5 ? (p - 0.15) / 0.35 : 1
      tapeOn = p > 0.62
      r.visible = p < 0.95
    } else if (mode === 'door') {
      r.position.x = cartX.current + 150
      r.position.y = 0
      r.visible = true
    } else {
      r.visible = true
    }
    walls.current.scale.y = Math.max(0.001, k)
    flaps.current.visible = tapeOn
  })
  return (
    <group ref={ref}>
      <group ref={walls}>
        <W g={g.box} color={C.amber} o={0.55} />
        <W g={g.label} color={C.amber} o={0.6} />
      </group>
      <group ref={flaps}>
        <W g={g.tape} color={C.amber} o={0.8} />
      </group>
    </group>
  )
}

/** Montajda kıvılcımlar / testte ışık ölçüm halkaları. */
function Sparks({ cartX, lampH, on }: { cartX: React.MutableRefObject<number>; lampH: number; on: boolean }) {
  const ref = useRef<THREE.Points>(null)
  const N = 24
  const geo = useMemo(() => {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(N * 3), 3))
    return g
  }, [])
  const seeds = useMemo(() => Array.from({ length: N }, () => [Math.random(), Math.random(), Math.random(), Math.random()]), [])
  useFrame(() => {
    if (!ref.current) return
    ref.current.visible = on
    if (!on) return
    const t = performance.now() / 1000
    const pos = geo.attributes.position as THREE.BufferAttribute
    const hy = PALLET_H + lampH * (0.35 + 0.3 * Math.sin(t * 0.7))
    for (let i = 0; i < N; i++) {
      const [a, b, c, s] = seeds[i]
      const life = (t * (1.6 + s) + a) % 1
      const ang = b * Math.PI * 2
      const rad = 40 + life * 260
      pos.setXYZ(i, cartX.current - 180 + Math.cos(ang) * rad, hy + life * 180 - life * life * 420 + c * 30, Math.sin(ang) * rad)
    }
    pos.needsUpdate = true
  })
  return (
    <points ref={ref} geometry={geo}>
      <pointsMaterial color={C.amber} size={4} sizeAttenuation={false} transparent opacity={0.9} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
    </points>
  )
}

// ── Kamera ────────────────────────────────────────────────────────

const TILT_E = new THREE.Euler(...TILT)
const TILT_INV = new THREE.Quaternion().setFromEuler(TILT_E).invert()
const VIEW_DIR = new THREE.Vector3(0, 0, 1).applyQuaternion(TILT_INV)

function FollowCamera({ cartX }: { cartX: React.MutableRefObject<number> }) {
  const { camera, size, controls } = useThree()
  const camX = useRef<number | null>(null)
  useFrame((_, dt) => {
    if (camX.current === null) camX.current = cartX.current
    camX.current += (cartX.current - camX.current) * Math.min(1, dt * 2.4)
    const target = new THREE.Vector3(camX.current + 150, 1000, -200)
    camera.up.set(0, 1, 0)
    camera.position.copy(target).addScaledVector(VIEW_DIR, 6000)
    camera.lookAt(target)
    if (camera instanceof THREE.OrthographicCamera) {
      const z = Math.min(size.height / 3300, size.width / 5600)
      if (Math.abs(camera.zoom - z) > 1e-4) {
        camera.zoom = z
        camera.updateProjectionMatrix()
      }
    }
    const c = controls as unknown as { target?: THREE.Vector3 } | null
    c?.target?.copy(target)
  })
  return null
}

// ── Sahne ─────────────────────────────────────────────────────────

function Workshop({ stage, stages, tr }: { stage: Stage; stages: Stage[]; tr: boolean }) {
  // Siparişin istasyonları (akıllı değilse yazılım yok); konumlar bu sıraya göre.
  const target = Math.max(0, stages.indexOf(stage))
  const at = (s: Stage) => stationX(stages.indexOf(s))
  const cartX = useRef(stationX(Math.max(0, target - 1)))
  const roll = useRef<{ from: number; to: number; t0: number } | null>(null)
  const [moving, setMoving] = useState(target > 0)
  const { scene } = useThree()

  // Lambanın ölçüleri (kutu ve yazıcı boyu için).
  const height = useConfiguratorStore((s) => s.stackTotalHeight)
  const modelH = useConfiguratorStore((s) => s.displayHeight)
  const hanging = useConfiguratorStore((s) => s.layoutMode === 'model' && s.hangFromCeiling)
  const lampH = Math.max(200, hanging ? modelH : height) || 400
  const [lampBox, setLampBox] = useState(() => new THREE.Vector3(400, 500, 400))
  useEffect(() => {
    const id = setInterval(() => {
      const g = scene.getObjectByName('lamp-model')
      if (!g) return
      const b = new THREE.Box3().setFromObject(g)
      if (b.isEmpty()) return
      const s = b.getSize(new THREE.Vector3())
      setLampBox((prev) => (prev.distanceTo(s) > 5 ? s : prev))
    }, 500)
    return () => clearInterval(id)
  }, [scene])

  // Hedef istasyon değişince araba oraya yuvarlanır (ilk açılışta bir
  // önceki istasyondan gelir: "işte buraya geldi" anı).
  useEffect(() => {
    const from = cartX.current
    const to = stationX(target)
    if (Math.abs(from - to) < 1) {
      setMoving(false)
      return
    }
    const delay = setTimeout(() => {
      roll.current = { from, to, t0: performance.now() }
      setMoving(true)
    }, 700)
    return () => clearTimeout(delay)
  }, [target])

  useFrame(() => {
    const r = roll.current
    if (!r) return
    const dur = ROLL_MS * Math.max(1, Math.abs(r.to - r.from) / SP) ** 0.5
    const t = Math.min(1, (performance.now() - r.t0) / dur)
    const e = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2
    cartX.current = r.from + (r.to - r.from) * e
    if (t >= 1) {
      roll.current = null
      setMoving(false)
    }
  })

  const arrived = !moving
  const working: Stage = arrived ? stage : stages[Math.max(0, target - 1)]
  const lampVisible = !(stage === 'shipped' || stage === 'delivered') || (moving && target === stages.indexOf('shipped'))
  const printPhase = usePrintPhase(arrived && stage === 'printing')
  const lightOn = arrived && stage === 'testing'

  // Testte lamba yanar; diğer istasyonlarda sönük. Lamba yüklenince store
  // ışığı varsayılana (açık) döndürdüğü için her karede uygulanır.
  useFrame(() => {
    const s = useConfiguratorStore.getState()
    if (s.lightEnabled !== lightOn) s.toggleLight()
  })

  // Lambanın sahnedeki yeri: arabanın tablası.
  const lampGroup = useRef<THREE.Group>(null)
  useFrame(() => {
    if (lampGroup.current) lampGroup.current.position.x = cartX.current
  })

  const reveal: RevealPhase | null = stage === 'received' && arrived ? 'hidden' : printPhase
  const parcelMode = stage === 'packing' && arrived ? 'grow' : stage === 'delivered' && arrived ? 'door' : stage === 'shipped' || stage === 'delivered' ? 'closed' : null

  return (
    <>
      <Hall count={stages.length} />
      {stages.map((s, i) => (
        <group key={s}>
          <HangingLight x={stationX(i)} on={i === target} />
          <Plaque i={i} stage={s} state={i < target ? 'past' : i === target ? 'active' : 'next'} tr={tr} />
        </group>
      ))}
      <Received x={at('received')} />
      <Printer x={at('printing')} lampH={lampH} active={stage === 'printing' && arrived} />
      {stages.includes('firmware') && <Firmware x={at('firmware')} active={stage === 'firmware' && arrived} />}
      <Assembly x={at('assembly')} />
      <Testing x={at('testing')} lampH={lampH} />
      <Packing x={at('packing')} />
      <Dock x={at('shipped')} active={stage === 'shipped' && arrived} />
      <House x={at('delivered')} />

      <Cart cartX={cartX} hanging={hanging} lampTop={lampH} />
      <group ref={lampGroup} position={[cartX.current, PALLET_H, 0]} visible={lampVisible}>
        <LampModel />
      </group>
      {parcelMode && <Parcel cartX={cartX} size={lampBox} mode={parcelMode} />}
      <Sparks cartX={cartX} lampH={lampH} on={arrived && stage === 'assembly'} />
      <Stickman pose={moving ? 'walk' : working} cartX={cartX} />

      {lightOn && <LightSimulator />}
      {reveal && <WireReveal phase={reveal} steady />}
      <FollowCamera cartX={cartX} />
    </>
  )
}

export default function OrderWorkshop3D({ stage, stages = [...STAGES], tr }: { stage: Stage; stages?: Stage[]; tr: boolean }) {
  return (
    <StudioViewContext.Provider value>
      <Scene grid={false} orthographic zoomable={false} interactive={false}>
        <Workshop stage={stage} stages={stages} tr={tr} />
      </Scene>
    </StudioViewContext.Provider>
  )
}
