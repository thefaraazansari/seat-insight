import { useFrame } from '@react-three/fiber'
import { useMemo } from 'react'
import {
  BufferGeometry,
  CanvasTexture,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  TextureLoader,
  RepeatWrapping,
  SRGBColorSpace,
} from 'three'
import wordmark from '../data/wordmark.svg'
import { useStadium } from '../../../store/useStadium'
import { OUTER, ptOnStand, TOP } from '../../current'
import { nightness } from '../../shared/Environment'
import { noRaycast } from '../../shared/Models'

/** The outline of one cushion: a diamond reaching r from its middle. */
function diamondPath(g: CanvasRenderingContext2D, x: number, y: number, r: number) {
  g.beginPath()
  g.moveTo(x, y - r)
  g.lineTo(x + r, y)
  g.lineTo(x, y + r)
  g.lineTo(x - r, y)
  g.closePath()
}

/** One diamond of the shell: a puffed ETFE air cushion with its seams. The tile repeats in both directions. */
function cushionTexture() {
  const S = 128
  const c = document.createElement('canvas')
  c.width = c.height = S
  const g = c.getContext('2d')!
  const diamond = (x: number, y: number) => {
    const puff = g.createRadialGradient(x - 10, y - 14, 4, x, y, S / 2)
    puff.addColorStop(0, '#ffffff')
    puff.addColorStop(0.7, '#dfe4ea')
    puff.addColorStop(1, '#aab2bd')
    g.fillStyle = puff
    diamondPath(g, x, y, S / 2)
    g.fill()
    g.strokeStyle = '#7d858f'
    g.lineWidth = 3
    g.stroke()
  }
  diamond(S / 2, S / 2)
  for (const x of [0, S]) for (const y of [0, S]) diamond(x, y)
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  t.wrapS = t.wrapT = RepeatWrapping
  t.anisotropy = 8
  return t
}

/** How far each cushion swells, as a height map: high in the middle, low along the seams. */
function puffTexture() {
  const S = 128
  const c = document.createElement('canvas')
  c.width = c.height = S
  const g = c.getContext('2d')!
  for (const [x, y] of [
    [S / 2, S / 2],
    [0, 0],
    [S, 0],
    [0, S],
    [S, S],
  ]) {
    const puff = g.createRadialGradient(x, y, 0, x, y, S / 2)
    puff.addColorStop(0, '#ffffff')
    puff.addColorStop(0.7, '#b0b0b0')
    puff.addColorStop(1, '#202020')
    g.fillStyle = puff
    diamondPath(g, x, y, S / 2)
    g.fill()
  }
  const t = new CanvasTexture(c)
  t.wrapS = t.wrapT = RepeatWrapping
  return t
}

/** The bulging outer shell, from above the entrance level up to the back of the roof: [distance out, height]. */
const PROFILE: [number, number][] = [
  [OUTER + 1, 5],
  [OUTER + 6, 10],
  [OUTER + 10, 19],
  [OUTER + 11.5, 29],
  [OUTER + 10, 39],
  [OUTER + 6.5, TOP + 5],
  [OUTER + 3, TOP + 8.2],
]

/** Sweeps a (distance, height) profile all the way round the bowl; u counts diamonds round it, v diamonds up it. */
function ring(profile: [number, number][], around: number) {
  const N = around * 4
  const pos: number[] = []
  const uv: number[] = []
  const up = [0]
  for (let i = 1; i < profile.length; i++)
    up.push(
      up[i - 1] + Math.hypot(profile[i][0] - profile[i - 1][0], profile[i][1] - profile[i - 1][1]),
    )
  const push = (j: number, i: number) => {
    const [x, z] = ptOnStand(profile[i][0], (j / N) * Math.PI * 2)
    pos.push(x, profile[i][1], z)
    uv.push((j / N) * around, up[i] / 8)
  }
  for (let i = 0; i < profile.length - 1; i++)
    for (let j = 0; j < N; j++) {
      push(j, i)
      push(j + 1, i)
      push(j + 1, i + 1)
      push(j, i)
      push(j + 1, i + 1)
      push(j, i + 1)
    }
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2))
  g.computeVertexNormals()
  return g
}

const DAY = new Color('#000000')
const RED = new Color('#ff1030') // the shell glows red on Bayern's nights

// the real wordmark at its own proportions: logo between the words, sized up to read from afar
const SIGN_L = 72
const SIGN_H = 11.43
const SIGN_Y = 25.6

function nameTexture() {
  const t = new TextureLoader().load(wordmark)
  t.anisotropy = 8
  return t
}

/** Distance out to the shell's surface at height y. */
function shellAt(y: number) {
  const i = PROFILE.findIndex((p) => p[1] >= y)
  const [d0, y0] = PROFILE[i - 1]
  const [d1, y1] = PROFILE[i]
  return d0 + ((d1 - d0) * (y - y0)) / (y1 - y0)
}

/** The name wrapped on the shell, centred on angle `mid`, reading left to right from outside. */
function sign(mid: number) {
  const STEPS = 48
  const ROWS = 8 // enough to follow the bulge of the shell
  const out = 1 // proud of the cushions
  // the bowl is a rounded rectangle, so equal angles are not equal metres: walk the surface
  const d = shellAt(SIGN_Y + SIGN_H / 2) + out
  const angleAt = (metres: number) => {
    const step = Math.sign(metres) * 0.0005
    let t = mid
    let [px, pz] = ptOnStand(d, t)
    for (let left = Math.abs(metres); left > 0; ) {
      t += step
      const [x, z] = ptOnStand(d, t)
      left -= Math.hypot(x - px, z - pz)
      px = x
      pz = z
    }
    return t
  }
  // seen from outside, the left-hand end is at the larger angle
  const angles = Array.from({ length: STEPS + 1 }, (_, j) => angleAt(SIGN_L * (0.5 - j / STEPS)))
  const pos: number[] = []
  const uv: number[] = []
  const push = (j: number, k: number) => {
    const y = SIGN_Y + (SIGN_H * k) / ROWS
    const [x, z] = ptOnStand(shellAt(y) + out, angles[j])
    pos.push(x, y, z)
    uv.push(j / STEPS, k / ROWS)
  }
  for (let j = 0; j < STEPS; j++)
    for (let k = 0; k < ROWS; k++) {
      push(j, k)
      push(j + 1, k)
      push(j + 1, k + 1)
      push(j, k)
      push(j + 1, k + 1)
      push(j, k + 1)
    }
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2))
  g.computeVertexNormals()
  return g
}

const BLUE = new Color('#003087')
const LIT = new Color('#ffffff')

/** The Allianz Arena's cushion shell and the glazed entrance level under it. */
export function Facade() {
  const shell = useMemo(() => ring(PROFILE, 96), [])
  const base = useMemo(
    () =>
      ring(
        [
          [OUTER + 0.5, 0],
          [OUTER + 1, 5],
        ],
        96,
      ),
    [],
  )
  // one on each of the four sides
  const signs = useMemo(() => [0, 1, 2, 3].map((k) => sign((k * Math.PI) / 2)), [])
  const mats = useMemo(() => {
    const map = cushionTexture()
    const letters = nameTexture()
    return {
      name: new MeshStandardMaterial({
        map: letters,
        emissiveMap: letters,
        emissive: '#ffffff',
        emissiveIntensity: 0,
        roughness: 0.4,
        metalness: 0.2,
        transparent: true,
        alphaTest: 0.05,
        side: DoubleSide,
      }),
      // glossy plastic film over air: a clear coat on top, each cushion swelling in the light
      shell: new MeshPhysicalMaterial({
        map,
        emissiveMap: map,
        emissive: '#000000',
        bumpMap: puffTexture(),
        bumpScale: 4,
        roughness: 0.32,
        clearcoat: 1,
        clearcoatRoughness: 0.15,
        side: DoubleSide,
      }),
      base: new MeshStandardMaterial({
        color: '#39424f',
        emissive: '#ffd9a0',
        emissiveIntensity: 0,
        roughness: 0.15,
        metalness: 0.6,
        side: DoubleSide,
      }),
    }
  }, [])
  useFrame(() => {
    const night = nightness()
    mats.shell.emissive.copy(DAY).lerp(RED, night)
    mats.shell.emissiveIntensity = 0.95
    mats.base.emissiveIntensity = night * 0.5
    // Allianz blue by day, lit white after dark
    mats.name.color.copy(BLUE).lerp(LIT, night)
    mats.name.emissiveIntensity = night * 1.4
  })
  // in the stand view the other stands fade away, and the shell must go with them
  const standView = useStadium((s) => s.mode === 'stand')
  return (
    <group visible={!standView}>
      <mesh geometry={shell} material={mats.shell} raycast={noRaycast} />
      <mesh geometry={base} material={mats.base} raycast={noRaycast} />
      {signs.map((g) => (
        <mesh key={g.uuid} geometry={g} material={mats.name} raycast={noRaycast} />
      ))}
    </group>
  )
}
