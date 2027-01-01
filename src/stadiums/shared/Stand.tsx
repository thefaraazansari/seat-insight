import { noRaycast } from './Models'
import { surface, clockUniform } from './surface'
import { Line, useGLTF } from '@react-three/drei'
import { useFrame, type ThreeEvent } from '@react-three/fiber'
import { useLayoutEffect, useMemo, useRef } from 'react'
import {
  BoxGeometry,
  type BufferGeometry,
  CanvasTexture,
  Color,
  CylinderGeometry,
  DoubleSide,
  ExtrudeGeometry,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  MathUtils,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  Object3D,
  RepeatWrapping,
  Shape,
  SphereGeometry,
} from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import {
  SEATS,
  STANDS,
  buildMasts,
  buildRim,
  buildRoof,
  buildStrip,
  buildTerrace,
  levelsOf,
  PROFILE,
  ptOnStand,
  stadium,
  STRIPS,
} from '../current'
import { useModel } from './Models'
import { useStadium } from '../../store/useStadium'
import { TIMES } from '../../data/times'
import { live, nightness } from './Environment'

// every seat in a stand takes that stand's colour (the dot next to its name); the selected seat is bright yellow
// (bright white for the yellow stand, so it still stands out)
const STAND_COLORS = STANDS.map((st) => new Color(st.color))
const STAND_HOVER = STAND_COLORS.map((c) =>
  c.clone().lerp(new Color('#ffffff'), 0.55).multiplyScalar(1.15),
)
const SELECTED_YELLOW = new Color('#ffd21a').multiplyScalar(1.9)
const SELECTED_WHITE = new Color('#ffffff').multiplyScalar(2.2)

/** Plain folded-plate seat, for the overview where thousands are on screen and each is a few pixels. */
function seatShape() {
  const sh = new Shape()
  sh.moveTo(-0.22, 0) //   back panel, rear face, bottom
  sh.lineTo(-0.31, 0.82) // back panel top (reclined)
  sh.lineTo(-0.25, 0.82)
  sh.lineTo(-0.19, 0.34) // where back meets seat
  sh.lineTo(0.22, 0.32) //  seat pan, top, front edge
  sh.lineTo(0.24, 0.25)
  sh.lineTo(-0.16, 0.22) // underside of the pan, open beneath
  sh.lineTo(-0.17, 0)
  sh.closePath()
  return sh
}
function seatGeometry() {
  const g = new ExtrudeGeometry(seatShape(), { depth: 0.44, bevelEnabled: false })
  g.rotateY(-Math.PI / 2) // extrusion becomes the seat's width
  g.computeBoundingBox()
  g.translate(-(g.boundingBox!.max.x + g.boundingBox!.min.x) / 2, 0, 0)
  return painted(g, 1)
}
function painted(g: BufferGeometry, shade: number) {
  const n = g.attributes.position.count * 3
  g.setAttribute('color', new Float32BufferAttribute(new Array(n).fill(shade), 3))
  return g
}
const seatLo = seatGeometry()

/** Seats and spectators built by scripts/blender/models.py, used close up. */
const CROWD = `${import.meta.env.BASE_URL}models/crowd.glb`
useGLTF.preload(CROWD, false, false)

/** A part of the seat: its shade is multiplied by the stand colour; steel parts keep their own metal. */
function part(g: BufferGeometry, shade: number, steel = false) {
  const flat = g.index ? g.toNonIndexed() : g
  flat.deleteAttribute('uv')
  const { position } = flat.attributes
  const color = new Float32Array(position.count * 3)
  for (let i = 0; i < position.count; i++) {
    // baked occlusion: the foot of a seat sits in the shade of the row around it
    const lit = steel ? 1 : 0.55 + 0.45 * Math.min(1, position.getY(i) / 0.6)
    color.fill(shade * lit, i * 3, i * 3 + 3)
  }
  flat.setAttribute('color', new Float32BufferAttribute(color, 3))
  flat.setAttribute(
    'steel',
    new Float32BufferAttribute(new Array(position.count).fill(steel ? 1 : 0), 1),
  )
  return flat
}
const block = (w: number, h: number, d: number, x: number, y: number, z: number) =>
  new BoxGeometry(w, h, d).translate(x, y, z)

let moulded: BufferGeometry | undefined
/** A moulded plastic shell on a steel frame with arm rests and a number plate. */
function useSeat() {
  const [shell] = useModel('seat', CROWD)
  moulded ??= mergeGeometries([
    part(shell.geometry.clone(), 1),
    part(block(0.38, 0.015, 0.02, 0, 0.335, -0.15), 0.12), // crease where the pan meets the back
    part(block(0.11, 0.05, 0.008, 0, 0.71, -0.325), 2.6), // number plate, on the side the row behind sees
    ...[-1, 1].flatMap((side) => [
      part(block(0.035, 0.29, 0.045, side * 0.15, 0.145, -0.08), 1, true), // leg
      part(block(0.07, 0.012, 0.16, side * 0.15, 0.006, -0.08), 1, true), // foot plate
      part(block(0.03, 0.22, 0.03, side * 0.228, 0.41, -0.14), 1, true), // arm post
      part(block(0.045, 0.028, 0.34, side * 0.228, 0.53, -0.05), 0.16), // arm rest
    ]),
    part(block(0.34, 0.035, 0.035, 0, 0.27, -0.08), 1, true), // rail under the pan
  ])
  return moulded
}

// Spectators sitting on booked seats (first-person view only).
const bodyGeo = new CylinderGeometry(0.17, 0.21, 0.5, 5, 1, true).translate(0, 0.62, -0.06)
const headGeo = new SphereGeometry(0.12, 8, 6).translate(0, 1.02, -0.06)
const bodyMat = new MeshStandardMaterial({ roughness: 0.9 })
const headMat = new MeshStandardMaterial({ roughness: 0.8 })
// a football crowd in the home colours
const HOME = ['#c8102e', '#c8102e', '#c8102e', '#a50d26', '#ffffff', '#e8e8e8', '#222a3a']
const SHIRTS = (
  stadium.flag === 'de'
    ? HOME
    : [
        '#1e56c8',
        '#1e56c8',
        '#2e6fe0',
        '#1e56c8',
        '#ffffff',
        '#e8e8e8',
        '#f2c230',
        '#d63a3a',
        '#222a3a',
        '#2a9d5c',
      ]
).map((c) => new Color(c))
const SKIN = ['#f1c27d', '#e0ac69', '#c68642', '#8d5524', '#5c3a21'].map((c) => new Color(c))
const hash = (n: number) => {
  let x = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b)
  x ^= x >>> 13
  x = Math.imul(x, 0xc2b2ae35)
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296
}

/** Row of small, well-spaced flags (the stadium's own country: India, Australia or Germany); `arc` is the strip length in metres. */
function flagTexture(arc: number) {
  const H = 256
  const STRIP_H = 2.8 // metres
  const n = Math.max(3, Math.round(arc / 7)) // one flag about every 7 m, well spaced
  // one flag per tile, tiled along the strip, at the same pixels per metre both ways so the flag is never stretched
  const W = Math.round((arc / n) * (H / STRIP_H))
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const g = c.getContext('2d')!
  g.clearRect(0, 0, W, H)
  const cell = W
  const fh = H * 0.8 // flag height ≈ 2.2 m
  const fw = fh * 1.5 // 3:2
  const sx = 1
  for (let k = 0; k < 1; k++) {
    const x = k * cell + (cell - fw) / 2
    const y = (H - fh) / 2
    if (stadium.flag === 'au') {
      // the Australian flag, 2:1, centred in the 3:2 box: Union Jack canton, Commonwealth Star and Southern Cross
      const jh = fh * 0.75
      const jy = y + (fh - jh) / 2
      g.save()
      g.beginPath()
      g.rect(x, jy, fw, jh)
      g.clip()
      g.fillStyle = '#00247d'
      g.fillRect(x, jy, fw, jh)
      const cw = fw / 2
      const ch = jh / 2
      const dg = (w: number, c: string) => {
        g.strokeStyle = c
        g.lineWidth = w
        g.beginPath()
        g.moveTo(x, jy)
        g.lineTo(x + cw, jy + ch)
        g.moveTo(x + cw, jy)
        g.lineTo(x, jy + ch)
        g.stroke()
      }
      dg(ch * 0.2, '#ffffff')
      dg(ch * 0.09, '#c8102e')
      g.fillStyle = '#ffffff'
      g.fillRect(x + cw * 0.4, jy, cw * 0.2, ch)
      g.fillRect(x, jy + ch * 0.34, cw, ch * 0.32)
      g.fillStyle = '#c8102e'
      g.fillRect(x + cw * 0.44, jy, cw * 0.12, ch)
      g.fillRect(x, jy + ch * 0.4, cw, ch * 0.2)
      g.fillStyle = '#ffffff'
      const star = (px: number, py: number, r: number, pts: number) => {
        g.beginPath()
        for (let k = 0; k < pts * 2; k++) {
          const ang = (k * Math.PI) / pts - Math.PI / 2
          const rr = k % 2 ? r * 0.4 : r
          g.lineTo(px + Math.cos(ang) * rr, py + Math.sin(ang) * rr)
        }
        g.closePath()
        g.fill()
      }
      star(x + fw * 0.25, jy + jh * 0.75, jh * 0.15, 7) // Commonwealth Star
      star(x + fw * 0.775, jy + jh * 0.87, jh * 0.09, 7) // Southern Cross
      star(x + fw * 0.65, jy + jh * 0.48, jh * 0.09, 7)
      star(x + fw * 0.775, jy + jh * 0.12, jh * 0.09, 7)
      star(x + fw * 0.9, jy + jh * 0.45, jh * 0.09, 7)
      star(x + fw * 0.84, jy + jh * 0.58, jh * 0.05, 5)
      g.restore()
    } else {
      const band = fh / 3
      g.fillStyle = '#ff9933' // India saffron, white and green
      g.fillRect(x, y, fw, band)
      g.fillStyle = '#ffffff'
      g.fillRect(x, y + band, fw, band)
      g.fillStyle = '#138808'
      g.fillRect(x, y + 2 * band, fw, band)
      // Ashoka chakra: navy wheel, 24 spokes, diameter three quarters of the white band
      const cx = x + fw / 2
      const cy = y + fh / 2
      const r = band * 0.375
      g.save()
      g.translate(cx, cy)
      g.scale(sx, 1)
      g.strokeStyle = '#000080'
      g.fillStyle = '#000080'
      g.lineWidth = r * 0.14
      g.beginPath()
      g.arc(0, 0, r, 0, Math.PI * 2)
      g.stroke()
      g.beginPath()
      g.arc(0, 0, r * 0.17, 0, Math.PI * 2)
      g.fill()
      g.lineWidth = r * 0.07
      g.lineCap = 'round'
      for (let s = 0; s < 24; s++) {
        const a = (s / 24) * Math.PI * 2
        g.beginPath()
        g.moveTo(Math.cos(a) * r * 0.17, Math.sin(a) * r * 0.17)
        g.lineTo(Math.cos(a) * r * 0.97, Math.sin(a) * r * 0.97)
        g.stroke()
        // small bead where each spoke meets the rim
        g.beginPath()
        g.arc(
          Math.cos(a + Math.PI / 24) * r * 0.9,
          Math.sin(a + Math.PI / 24) * r * 0.9,
          r * 0.045,
          0,
          Math.PI * 2,
        )
        g.fill()
      }
      g.restore()
    }
    // soft folds of cloth across the flag
    const fold = g.createLinearGradient(x, 0, x + fw, 0)
    for (let q = 0; q <= 6; q++)
      fold.addColorStop(q / 6, q % 2 ? 'rgba(0,0,0,0.10)' : 'rgba(255,255,255,0.12)')
    g.fillStyle = fold
    g.fillRect(x, y, fw, fh)
    g.strokeStyle = 'rgba(0,0,0,0.22)' // faint edge so the white band reads on light walls
    g.lineWidth = 2
    g.strokeRect(x, y, fw, fh)
  }
  const t = new CanvasTexture(c)
  t.wrapS = RepeatWrapping
  t.repeat.set(n, 1)
  t.anisotropy = 8
  return t
}

/** Stand name lettering for the lower wall strip. */
function nameTexture(name: string, accent: string, arc: number) {
  const W = 2048
  // the canvas has the strip's own proportions (2.8 m high, `arc` m long), so the lettering is never stretched
  const H = Math.min(512, Math.max(48, Math.round((W * 2.8) / arc)))
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const g = c.getContext('2d')!
  const text = name.toUpperCase().split('').join('\u200A')
  let size = H * 0.62
  g.font = `700 ${size}px system-ui, -apple-system, 'Segoe UI', sans-serif`
  const w = g.measureText(text).width
  if (w > W * 0.7) {
    size *= (W * 0.7) / w
    g.font = `700 ${size}px system-ui, -apple-system, 'Segoe UI', sans-serif`
  }
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.fillStyle = '#ffffff'
  g.fillText(text, W / 2, H / 2 + 2)
  const half = g.measureText(text).width / 2
  g.fillStyle = accent
  g.fillRect(W / 2 - half - 150, H / 2 - H * 0.05, 110, H * 0.1)
  g.fillRect(W / 2 + half + 40, H / 2 - H * 0.05, 110, H * 0.1)
  const t = new CanvasTexture(c)
  t.anisotropy = 4
  return t
}

/** Metres from your seat within which seats are drawn with their full frame; beyond it the difference cannot be seen. */
const CLOSE = 16

function TierSeats({ i, tier, mat }: { i: number; tier: number; mat: MeshStandardMaterial }) {
  const set = SEATS[i]
  const start = set.tierStart[tier]
  const count = set.tierStart[tier + 1] - start
  const ref = useRef<InstancedMesh>(null)
  const seatHi = useSeat()
  const seatMode = useStadium((s) => s.mode === 'seat')
  const visible = useStadium(
    (s) =>
      s.mode !== 'stand' ||
      (s.activeStand === i &&
        (s.activeTier === null || s.activeTier === tier) &&
        (s.activeBlock === null || s.activeBlock.tier === tier)),
  )
  // once a block is chosen only that block's seats remain (others are scaled away)
  const blockOnly = useStadium((s) =>
    s.mode === 'stand' && s.activeStand === i && s.activeBlock && s.activeBlock.tier === tier
      ? s.activeBlock.block
      : -1,
  )
  const enabled = useStadium((s) => s.mode === 'stand' && visible && s.activeBlock !== null)
  const selected = useStadium((s) =>
    s.selectedSeat?.stand === i ? s.selectedSeat.index - start : -1,
  )
  const hovered = useStadium((s) => (s.hoveredSeat?.stand === i ? s.hoveredSeat.index - start : -1))

  // The full seat is some 300 triangles, too many for every seat of a ground. It is drawn only near your own
  // seat, or for the block you have opened; those are left out of the plain mesh that draws everything else.
  const eye = useStadium((s) => (s.mode === 'seat' ? s.selectedSeat : null))
  const close = useMemo(() => {
    const out: number[] = []
    const from = eye && SEATS[eye.stand]
    for (let k = 0; k < count; k++) {
      const g = start + k
      const near =
        from &&
        Math.hypot(
          set.x[g] - from.x[eye.index],
          set.y[g] - from.y[eye.index],
          set.z[g] - from.z[eye.index],
        ) < CLOSE
      if (near || (blockOnly >= 0 && set.block[g] === blockOnly)) out.push(k)
    }
    return out
  }, [eye, blockOnly, set, start, count])
  const slot = useMemo(() => new Map(close.map((k, n) => [k, n])), [close])
  const closeRef = useRef<InstancedMesh>(null)

  const paint = (k: number, sel: number, hov: number) => {
    const c = seatMode
      ? STAND_COLORS[i]
      : k === sel
        ? i === 3
          ? SELECTED_WHITE
          : SELECTED_YELLOW
        : k === hov
          ? STAND_HOVER[i]
          : STAND_COLORS[i]
    ref.current!.setColorAt(k, c)
    const n = slot.get(k)
    if (n !== undefined) closeRef.current?.setColorAt(n, c)
  }
  const recolour = () => {
    for (const m of [ref.current, closeRef.current])
      if (m?.instanceColor) m.instanceColor.needsUpdate = true
  }

  useLayoutEffect(() => {
    const m = ref.current!
    const o = new Object3D()
    // where the seats are packed closer than a seat is wide (a big crowd on a small bowl) each is made narrower, so
    // they stay separate seats with a gap instead of merging into one long bench
    const gaps: number[] = []
    for (let k = 1; k < Math.min(count, 600); k++) {
      const a = start + k
      if (set.row[a] === set.row[a - 1] && set.block[a] === set.block[a - 1])
        gaps.push(Math.hypot(set.x[a] - set.x[a - 1], set.z[a] - set.z[a - 1]))
    }
    gaps.sort((p, q) => p - q)
    const spacing = gaps.length ? gaps[gaps.length >> 1] : 1
    const narrow = spacing >= 0.5 ? 1 : (spacing * 0.92) / 0.48
    for (let k = 0; k < count; k++) {
      const g = start + k
      o.position.set(set.x[g], set.y[g], set.z[g])
      o.rotation.y = set.rot[g]
      if (blockOnly < 0) o.scale.set(narrow, 1, 1)
      else if (set.block[g] !== blockOnly) o.scale.setScalar(0.0001)
      else o.scale.set(1.04 * narrow, 1.3, 1.2) // a bit larger in the zoomed block view; still clear of the neighbours
      o.updateMatrix()
      const n = slot.get(k)
      if (n !== undefined) {
        closeRef.current?.setMatrixAt(n, o.matrix)
        o.scale.setScalar(0.0001)
        o.updateMatrix()
      }
      m.setMatrixAt(k, o.matrix)
    }
    m.instanceMatrix.needsUpdate = true
    const c = closeRef.current
    if (c) {
      c.instanceMatrix.needsUpdate = true
      c.computeBoundingSphere()
    }
  }, [set, start, count, blockOnly, slot])

  useLayoutEffect(() => {
    for (let k = 0; k < count; k++) paint(k, selected, hovered)
    recolour()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seatMode, count, slot])

  const prev = useRef<number[]>([])
  useLayoutEffect(() => {
    for (const k of [...prev.current, selected, hovered])
      if (k >= 0 && k < count) paint(k, selected, hovered)
    prev.current = [selected, hovered]
    recolour()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected, hovered])

  if (count === 0) return null
  /** pointer handling for a mesh whose instance n is seat number at(n) of this tier */
  const pointer = (at: (n: number) => number) => ({
    raycast: enabled ? InstancedMesh.prototype.raycast : noRaycast,
    onPointerMove: (e: ThreeEvent<PointerEvent>) => {
      if (e.instanceId === undefined) return
      e.stopPropagation()
      useStadium.getState().hoverSeat({ stand: i, index: start + at(e.instanceId) })
    },
    onPointerOut: () => useStadium.getState().hoverSeat(null),
    onClick: (e: ThreeEvent<MouseEvent>) => {
      if (e.delta > 4 || e.instanceId === undefined) return
      e.stopPropagation()
      useStadium.getState().selectSeat({ stand: i, index: start + at(e.instanceId) })
      useStadium.getState().enterSeat() // straight into the spectator view
    },
  })
  return (
    <>
      <instancedMesh
        ref={ref}
        args={[seatLo, mat, count]}
        visible={visible}
        {...pointer((n) => n)}
      />
      {close.length > 0 && (
        <instancedMesh
          key={close.length}
          ref={closeRef}
          args={[seatHi, mat, close.length]}
          visible={visible}
          {...pointer((n) => close[n])}
        />
      )}
    </>
  )
}

const NEAR = 25 // metres from your seat within which spectators are drawn in full

const shirtMat = new MeshStandardMaterial({ vertexColors: true, roughness: 0.9 })

const FANS = ['fanSit', 'fanCheer', 'fanPhone']
const WAVE_EVERY = 30 // seconds from one Mexican wave to the next
const WAVE_LAP = 18 // seconds the wave takes to go round

/**
 * Makes each spectator move on their own, on the graphics card, so a whole stand costs no more than a still one.
 * The seated sway; those on their feet also jump.
 */
function lively(m: MeshStandardMaterial, jumps = false) {
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uClock = clockUniform
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uClock;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        #ifdef USE_INSTANCING
          // the same number for a body and its head, as both stand on the same spot
          float who = fract(sin(dot(instanceMatrix[3].xz, vec2(12.9898, 78.233))) * 43758.5453);
          transformed.x += sin(uClock * (1.5 + who) + who * 9.0) * 0.07 * clamp(position.y * 1.5 - 0.6, 0.0, 1.0);
          ${jumps ? 'transformed.y += abs(sin(uClock * (5.0 + who * 3.0) + who * 20.0)) * 0.3;' : ''}
          // Mexican wave: every WAVE_EVERY seconds it runs once round the ground, each person rising as it passes
          float round = atan(instanceMatrix[3].z, instanceMatrix[3].x) / 6.2831853 + 0.5;
          float behind = (mod(uClock, ${WAVE_EVERY}.0) / ${WAVE_LAP}.0 - round) / 0.1;
          float wave = behind > 0.0 && behind < 1.0 ? sin(behind * 3.14159265) : 0.0;
          // up out of the seat and stretched tall, as with both arms raised, so it reads from across the ground
          transformed.y += wave * (0.8 + max(position.y - 0.6, 0.0) * 1.4);
        #endif`,
      )
  }
  m.customProgramCacheKey = () => `lively:${jumps}`
  return m
}
const standingShirtMat = lively(shirtMat.clone(), true)
const standingSkinMat = lively(headMat.clone(), true)
for (const m of [bodyMat, headMat, shirtMat]) lively(m)

function Crowd({ i, tier }: { i: number; tier: number }) {
  const set = SEATS[i]
  // the ground is full in the stadium view and from a seat; an opened stand is left empty, to show its seats
  const shown = useStadium((s) => s.mode !== 'stand')
  const picked = useStadium((st) => (st.mode === 'seat' ? st.selectedSeat : null))
  const sit = useModel(FANS[0], CROWD)
  const cheer = useModel(FANS[1], CROWD)
  const phone = useModel(FANS[2], CROWD)
  // a goal is often along your own row: the people right beside you make way while you watch it
  const clear = useStadium((st) => st.watching && stadium.flag === 'de') ? 4 : 0
  const meshes = useRef<(InstancedMesh | null)[]>([])
  const body = useRef<InstancedMesh>(null)
  const head = useRef<InstancedMesh>(null)
  const idx = useMemo(() => {
    const out: number[] = []
    for (let g = set.tierStart[tier]; g < set.tierStart[tier + 1]; g++)
      if (hash(i * 7919 + g * 31) < 0.62) out.push(g)
    return out
  }, [set, tier])
  // neighbours get modelled people, one list per pose; everyone further off stays a simple shape
  const { near, far } = useMemo(() => {
    const near: number[][] = FANS.map(() => [])
    const far: number[] = []
    if (!shown || !picked) return { near, far: shown ? idx : far }
    const eye = SEATS[picked.stand]
    const e = picked.index
    for (const g of idx) {
      if (picked.stand === i && g === e) continue // nobody sits in your own seat
      const d = Math.hypot(set.x[g] - eye.x[e], set.y[g] - eye.y[e], set.z[g] - eye.z[e])
      if (d < clear) continue
      if (d > NEAR) far.push(g)
      else {
        const h = hash(g * 17 + i)
        near[h < 0.78 ? 0 : h < 0.9 ? 1 : 2].push(g) // most sit; some are up cheering, a few film
      }
    }
    return { near, far }
  }, [shown, picked, idx, i, set, clear])
  useLayoutEffect(() => {
    if (!shown) return
    const o = new Object3D()
    const fill = (list: number[], parts: (InstancedMesh | null)[]) => {
      list.forEach((g, k) => {
        const h = hash(i * 100003 + g)
        o.position.set(set.x[g], set.y[g], set.z[g])
        o.rotation.y = set.rot[g]
        o.scale.set(1, 0.92 + h * 0.16, 1)
        o.updateMatrix()
        for (const m of parts) m?.setMatrixAt(k, o.matrix)
        parts[0]?.setColorAt(k, SHIRTS[Math.floor(hash(g * 7 + i) * SHIRTS.length)])
        parts[1]?.setColorAt(k, SKIN[Math.floor(hash(g * 13 + i) * SKIN.length)])
      })
      for (const m of parts) {
        if (!m) continue
        m.count = list.length
        m.instanceMatrix.needsUpdate = true
        if (m.instanceColor) m.instanceColor.needsUpdate = true
        m.computeBoundingSphere()
      }
    }
    fill(far, [body.current, head.current])
    near.forEach((list, v) => fill(list, [meshes.current[v * 2], meshes.current[v * 2 + 1]]))
  }, [shown, near, far, i, set])
  if (!idx.length) return null
  const room = (n: number) => Math.max(1, n)
  return (
    <group visible={shown}>
      <instancedMesh
        key={`body${far.length}`}
        ref={body}
        args={[bodyGeo, bodyMat, room(far.length)]}
        raycast={noRaycast}
      />
      <instancedMesh
        key={`head${far.length}`}
        ref={head}
        args={[headGeo, headMat, room(far.length)]}
        raycast={noRaycast}
      />
      {[sit, cheer, phone].flatMap((parts, v) =>
        ['shirt', 'skin'].map((part, k) => {
          const mesh = parts.find((p) => p.name.endsWith(part))!
          return (
            <instancedMesh
              key={`${FANS[v]}${part}${near[v].length}`}
              ref={(m) => void (meshes.current[v * 2 + k] = m)}
              args={[
                mesh.geometry,
                // pose 1 is on their feet
                v === 1 ? (k ? standingSkinMat : standingShirtMat) : k ? headMat : shirtMat,
                room(near[v].length),
              ]}
              raycast={noRaycast}
            />
          )
        }),
      )}
    </group>
  )
}

/** Seats keep a soft self-lit glow after dark so the colours stay readable, without getting too bright. */
/** Seat plastic (a glossy moulded skin over a grained body) and, on the parts marked `steel`, metal. */
function seatMaterial() {
  const m = new MeshPhysicalMaterial({
    vertexColors: true,
    roughness: 0.42,
    metalness: 0,
    clearcoat: 0.4,
    clearcoatRoughness: 0.3,
  })
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uGlow = { value: 0 }
    sh.uniforms.uDim = { value: 1 }
    sh.uniforms.uDull = { value: 0 }
    m.userData.sh = sh
    sh.vertexShader = sh.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nattribute float steel;\nvarying float vSteel;',
      )
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSteel = steel;')
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nuniform float uGlow;\nuniform float uDim;\nuniform float uDull;\nvarying float vSteel;',
      )
      // galvanised steel keeps its own colour, whatever the stand is painted
      .replace(
        '#include <color_fragment>',
        '#include <color_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.5, 0.52, 0.55), vSteel);',
      )
      .replace(
        '#include <roughnessmap_fragment>',
        '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.3, vSteel);',
      )
      .replace(
        '#include <metalnessmap_fragment>',
        '#include <metalnessmap_fragment>\nmetalnessFactor = mix(metalnessFactor, 0.85, vSteel);',
      )
      .replace(
        '#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\nfloat lum = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));\ndiffuseColor.rgb = mix(diffuseColor.rgb, vec3(lum), uDull) * uDim;\ntotalEmissiveRadiance += diffuseColor.rgb * uGlow;',
      )
  }
  // the grain of injection-moulded plastic: uneven shine and a fine pebbled surface
  return surface(m, { scale: 0.35, tint: 0.08, rough: 0.3, bump: 0.22 })
}

/** Edge of the hovered stand, drawn over everything in the hover highlight colour. */
function HoverBorder({ i }: { i: number }) {
  const show = useStadium((s) => s.mode === 'overview' && s.hoveredStand === i)
  const color = useStadium((s) => TIMES[s.time].highlight)
  const points = useMemo(() => {
    const { t0, t1 } = STANDS[i]
    // from the front wall to the highest point at the back of the seats; straight sides, because following every
    // step stacks the see-through line caps into blobs
    const profile = PROFILE
    const front = profile[0]
    const back = profile.reduce((best, p) => (p[1] > best[1] ? p : best), front)
    const at = ([d, y]: readonly number[], deg: number): [number, number, number] => {
      const [x, z] = ptOnStand(d, (deg * Math.PI) / 180)
      return [x, y + 0.6, z]
    }
    const steps = Math.ceil(Math.abs(t1 - t0) / 4) // one segment per 4°, so long stands stay round
    const arc = (p: readonly number[], from: number, to: number) =>
      Array.from({ length: steps + 1 }, (_, q) => at(p, from + ((to - from) * q) / steps))
    return [...arc(front, t0, t1), ...arc(back, t1, t0), at(front, t0)]
  }, [i])
  if (!show) return null
  // a thin bright line over two wider faint ones reads as a glow without a bloom pass
  return [
    [7, 0.1],
    [4, 0.22],
    [1.5, 1],
  ].map(([width, opacity]) => (
    <Line
      key={width}
      points={points}
      color={color}
      lineWidth={width}
      opacity={opacity}
      depthTest={false}
      depthWrite={false}
      transparent
      renderOrder={10}
      raycast={noRaycast}
    />
  ))
}

export function StandView({ i }: { i: number }) {
  const stand = STANDS[i]
  const terrace = useMemo(() => buildTerrace(stand), [stand])
  const roof = useMemo(() => (stand.roof ? buildRoof(stand) : null), [stand])
  const rim = useMemo(() => (stand.roof ? buildRim(stand) : null), [stand])
  // the Allianz Arena has neither flags nor stand names painted round its tiers
  const strips = useMemo(
    () => (stadium.flag === 'de' ? [] : STRIPS.map((_, k) => buildStrip(stand, k))),
    [stand],
  )
  // strip 0 is the lower banner (between levels 1 and 2): the stand's name; strip 1 is the top banner: flags
  const labelMats = useMemo(() => {
    if (stadium.flag === 'de') return []
    // length in metres of banner strip k along the stand, measured on the real curve
    const stripArc = (k: number) => {
      const d = (STRIPS[k] ?? STRIPS[0]).d - 0.1
      let len = 0
      let prev = ptOnStand(d, (stand.t0 * Math.PI) / 180)
      for (let q = 1; q <= 40; q++) {
        const p = ptOnStand(d, ((stand.t0 + ((stand.t1 - stand.t0) * q) / 40) * Math.PI) / 180)
        len += Math.hypot(p[0] - prev[0], p[1] - prev[1])
        prev = p
      }
      return len
    }
    const opts = {
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    }
    return [
      new MeshBasicMaterial({ map: nameTexture(stand.name, stand.color, stripArc(0)), ...opts }),
      new MeshBasicMaterial({
        map: flagTexture(stripArc(1)),
        toneMapped: false,
        ...opts,
      }),
    ]
  }, [stand, i])
  const masts = useMemo(
    () => (stand.roof && stand.masts !== false ? buildMasts(stand) : null),
    [stand],
  )
  const mats = useMemo(
    () => ({
      terrace: surface(
        new MeshStandardMaterial({ vertexColors: true, side: DoubleSide, roughness: 0.85 }),
        {
          scale: 5,
          tint: 0.3,
          rough: 0.3,
          bump: 0.25,
        },
      ),
      seat: seatMaterial(),
      roof: surface(
        new MeshStandardMaterial({
          vertexColors: true,
          side: DoubleSide,
          transparent: true,
          roughness: 0.45,
          metalness: 0.2,
        }),
        { scale: 9, tint: 0.14, rough: 0.4, bump: 0.12 },
      ),
      rim: new MeshStandardMaterial({
        color: '#d8d4c8',
        emissive: '#ffe9b8',
        emissiveIntensity: 0,
      }),
      mast: new MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.4 }),
    }),
    [],
  )
  const group = useRef<Group>(null)
  const seats = useRef<Group>(null)
  const v = useRef({ t: 1, hl: 0 })

  useFrame((_, dt) => {
    const st = useStadium.getState()
    const dim = st.mode === 'stand' && st.activeStand !== i
    const hov = st.mode === 'overview' && st.hoveredStand === i
    const k = 1 - Math.exp(-dt * 7)
    const a = v.current
    a.t = MathUtils.lerp(a.t, dim ? 0 : 1, k)
    a.hl = MathUtils.lerp(a.hl, hov ? 1 : 0, k)
    for (const m of [mats.terrace, mats.seat]) {
      m.opacity = a.t
      m.transparent = a.t < 0.99
      m.depthWrite = a.t > 0.5
    }
    for (const m of labelMats) m.opacity = a.t
    const night = nightness()
    const sh = mats.seat.userData.sh
    if (sh) {
      // after dark the seats stay readable but softer: a little glow, slightly dimmer and duller
      sh.uniforms.uGlow.value = night * 0.2
      sh.uniforms.uDim.value = 1 - night * 0.25
      sh.uniforms.uDull.value = night * 0.3
    }
    mats.terrace.emissive.copy(live.highlight)
    mats.terrace.emissiveIntensity = a.hl * 0.17
    mats.seat.emissive.copy(live.highlight)
    mats.seat.emissiveIntensity = a.hl * 0.09
    // roofs are solid fabric; hover softens them a little, and they fade away in the stand view
    const roofTarget = st.mode === 'stand' ? 0 : hov ? 0.6 : 1 // no roof or masts while you are looking at the seats of a stand
    mats.roof.opacity = MathUtils.lerp(mats.roof.opacity, roofTarget, k)
    mats.roof.transparent = mats.roof.opacity < 0.99
    mats.roof.depthWrite = mats.roof.opacity > 0.5
    mats.roof.visible = mats.roof.opacity > 0.02
    mats.mast.visible = mats.rim.visible = st.mode !== 'stand'
    mats.rim.emissiveIntensity = 0.05 + live.flood * 3
    if (group.current) {
      group.current.visible = a.t > 0.02
      group.current.position.y = a.hl * 0.35
    }
    if (seats.current) seats.current.visible = a.t > 0.02
  })

  return (
    <>
      <group ref={group}>
        <mesh
          geometry={terrace}
          material={mats.terrace}
          onPointerOver={(e) => {
            if (useStadium.getState().mode !== 'overview') return
            e.stopPropagation()
            useStadium.getState().hoverStand(i)
          }}
          onPointerOut={() => {
            const st = useStadium.getState()
            if (st.hoveredStand === i) st.hoverStand(null)
          }}
          onClick={(e) => {
            if (useStadium.getState().mode !== 'overview' || e.delta > 4) return
            e.stopPropagation()
            useStadium.getState().focusStand(i)
          }}
        />
        {strips.map((g, k) => (
          <mesh key={k} geometry={g} material={labelMats[k]} renderOrder={3} />
        ))}
        {masts && <mesh geometry={masts} material={mats.mast} />}
        <group ref={seats}>
          {levelsOf(stand).map((t) => (
            <TierSeats key={t} i={i} tier={t} mat={mats.seat} />
          ))}
          {levelsOf(stand).map((t) => (
            <Crowd key={t} i={i} tier={t} />
          ))}
        </group>
      </group>
      <HoverBorder i={i} />
      {roof && <mesh geometry={roof} material={mats.roof} />}
      {rim && <mesh geometry={rim} material={mats.rim} />}
    </>
  )
}
