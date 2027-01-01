import { nightness } from '../../shared/Environment'
import { useFrame } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import {
  BufferGeometry,
  Color,
  ExtrudeGeometry,
  Float32BufferAttribute,
  type Group,
  MeshStandardMaterial,
  Path,
  Shape,
  ShapeGeometry,
  Vector2,
} from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { useStadium } from '../../../store/useStadium'
import { OUTER, ptOnStand } from '../../current'
import { Railway } from '../../shared/Railway'
import {
  buildingMaterial,
  hash1,
  LAMP_SPACING,
  lampGeometry,
  OW_W,
  ribbon,
  roadGeometry,
  roadMaterial,
  StreetLamps,
  toShape,
  useOsm,
} from '../../shared/city'
import { Birds, Fireworks } from '../../shared/Extras'
import { noRaycast } from '../../shared/Models'
import { Trees } from '../../shared/ParkTrees'
import { turfGrain } from '../../shared/Pitch'
import { surface } from '../../shared/surface'
import { type Piece, Traffic } from '../../shared/Traffic'
import { nearRoutes } from './routes'

// OpenStreetMap-derived scene (see scripts/build_osm.py): the Fröttmaning surroundings of the arena.
interface Osm {
  b: { p: number[]; h: number }[]
  r: { c: string; p: number[]; o?: number }[]
  /** grass, woods, car parks, water */
  g: { p: number[] }[]
  w: { p: number[] }[]
  k: { p: number[] }[]
  water: { p: number[] }[]
  /** mapped single trees */
  t: [number, number][]
}

const ROAD_W: Record<string, number> = {
  motorway: 12,
  trunk: 12,
  primary: 11,
  secondary: 9,
  tertiary: 8,
  residential: 6,
  unclassified: 6,
  service: 3.5,
  pedestrian: 4,
  footway: 1.8,
}
const ROAD_LIT: Record<string, number> = {
  motorway: 1,
  trunk: 1,
  primary: 1,
  secondary: 0.9,
  tertiary: 0.75,
  residential: 0.5,
  unclassified: 0.4,
  service: 0.22,
  pedestrian: 0.25,
  footway: 0.15,
}
const ORDER = Object.keys(ROAD_W).reverse()

// what German roads mostly carry: greys, black and white, a little blue and red (repeats set the share)
/** The arena and its forecourt: nothing mapped is drawn inside. */
const underArena = (x: number, z: number) => Math.abs(x) < 116 && Math.abs(z) < 136

/** Flat areas merged into one mesh. */
function areas(list: { p: number[] }[]) {
  const parts = list.map((a) => {
    const g = new ShapeGeometry(toShape(a.p)).rotateX(-Math.PI / 2)
    g.deleteAttribute('uv')
    return g.toNonIndexed()
  })
  return mergeGeometries(parts)
}

function insideRing(x: number, z: number, p: number[]) {
  let inside = false
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2)
    if (
      p[i + 1] > z !== p[j + 1] > z &&
      x < ((p[j] - p[i]) * (z - p[i + 1])) / (p[j + 1] - p[i + 1]) + p[i]
    )
      inside = !inside
  return inside
}

/** The mapped trees, then the woods filled in on a jittered grid. */
function forest(osm: Osm) {
  const out: [number, number][] = [...osm.t]
  const STEP = 13
  for (let x = -700, n = 0; x <= 700; x += STEP)
    for (let z = -700; z <= 700; z += STEP, n++) {
      const px = x + (hash1(n) - 0.5) * STEP
      const pz = z + (hash1(n + 7000) - 0.5) * STEP
      if (!underArena(px, pz) && osm.w.some((w) => insideRing(px, pz, w.p))) out.push([px, pz])
    }
  // shortcut: at most 2200 trees (the nearest), raise if far woods look bare and the frame rate allows
  return out.sort((a, b) => Math.hypot(...a) - Math.hypot(...b)).slice(0, 2200)
}

// the two wind turbines that stand by the arena: x, z, hub height, blade length
const TURBINES = [
  [278, 605, 67, 33],
  [311, -634, 80, 69],
] as const

function Turbine({ x, z, hub, blade }: { x: number; z: number; hub: number; blade: number }) {
  const rotor = useRef<Group>(null)
  useFrame((_, dt) => {
    if (rotor.current) rotor.current.rotation.z += dt * 0.9
  })
  return (
    <group position={[x, 0, z]} rotation-y={-0.5} userData={{ moving: true }}>
      <mesh position-y={hub / 2} raycast={noRaycast}>
        <cylinderGeometry args={[1.2, 2.6, hub, 16]} />
        <meshStandardMaterial ref={turfGrain} color="#eef0f2" roughness={0.45} metalness={0.3} />
      </mesh>
      <group ref={rotor} position={[0, hub, 2.6]}>
        {[0, 1, 2].map((k) => (
          <group key={k} rotation-z={(k * Math.PI * 2) / 3}>
            <mesh position-y={blade / 2} raycast={noRaycast}>
              <boxGeometry args={[blade * 0.07, blade, 0.5]} />
              <meshStandardMaterial color="#f4f5f6" />
            </mesh>
          </group>
        ))}
        <mesh raycast={noRaycast}>
          <sphereGeometry args={[2.4, 10, 8]} />
          <meshStandardMaterial color="#eef0f2" />
        </mesh>
      </group>
    </group>
  )
}

const flat = (color: string, offset: number) =>
  surface(
    new MeshStandardMaterial({
      color,
      roughness: 1,
      polygonOffset: true,
      polygonOffsetFactor: -offset,
      polygonOffsetUnits: -offset,
    }),
    { scale: 20, tint: 0.3, bump: 0.15 },
  )

export function City() {
  const osm = useOsm<Osm>(() => import('../data/osm.json'))

  const geo = useMemo(() => {
    if (!osm) return null
    const palette = ['#d4d0c8', '#bfc3c9', '#e2ddd2', '#a9adb3', '#c9beb0'].map((c) => new Color(c))
    const blocks: BufferGeometry[] = []
    osm.b.forEach((b, i) => {
      const g = new ExtrudeGeometry(toShape(b.p), { depth: b.h, bevelEnabled: false })
      g.rotateX(-Math.PI / 2)
      g.deleteAttribute('normal')
      const n = g.attributes.position.count
      const c = palette[i % palette.length]
      g.setAttribute(
        'color',
        new Float32BufferAttribute(Array.from({ length: n }, () => [c.r, c.g, c.b]).flat(), 3),
      )
      g.setAttribute(
        'seed',
        new Float32BufferAttribute(new Array(n).fill(0.04 + 0.8 * hash1(i + 1) ** 1.5), 1),
      )
      blocks.push(g) // extrusions are already non-indexed
    })
    const buildings = mergeGeometries(blocks)
    buildings.computeVertexNormals()

    // roads are cut where they would run under the arena
    const pieces: Piece[] = []
    const add = (c: string, p: number[], o?: number) => {
      const ow = !!o && c in OW_W
      if (p.length >= 4) pieces.push({ c, p, ow, w: ow ? OW_W[c] : (ROAD_W[c] ?? 5), m: false })
    }
    const rails: [number, number][][] = []
    for (const r of osm.r) {
      let cur: number[] = []
      const end = () => {
        if (r.c === 'rail') {
          if (cur.length >= 4)
            rails.push(
              Array.from({ length: cur.length / 2 }, (_, k) => [cur[2 * k], cur[2 * k + 1]]),
            )
        } else add(r.c, cur, r.o)
        cur = []
      }
      for (let i = 0; i < r.p.length; i += 2) {
        if (underArena(r.p[i], r.p[i + 1])) end()
        else cur.push(r.p[i], r.p[i + 1])
      }
      end()
    }

    const a = { pos: [], col: [], lit: [], s: [], u: [], w: [] } as Record<string, number[]>
    for (const r of [...pieces].sort((p, q) => ORDER.indexOf(p.c) - ORDER.indexOf(q.c)))
      ribbon(
        r.p,
        r.w,
        0.06,
        new Color(r.c === 'footway' ? '#b3a993' : r.c === 'service' ? '#8a8a90' : '#6d6e76'),
        ROAD_LIT[r.c] ?? 0.3,
        r.ow,
        a.pos,
        a.col,
        a.lit,
        a.s,
        a.u,
        a.w,
      )
    for (const l of rails)
      ribbon(l.flat(), 5, 0.08, new Color('#5a544d'), 0, false, a.pos, a.col, a.lit, a.s, a.u, a.w)
    const roads = roadGeometry(a.pos, a.col, a.lit, a.s, a.u, a.w)

    // the paved esplanade round the foot of the shell
    const loop = (d: number) =>
      Array.from({ length: 144 }, (_, i) => {
        const [x, z] = ptOnStand(d, (i / 144) * Math.PI * 2)
        return new Vector2(x, -z)
      })
    const ring = new Shape(loop(OUTER + 20))
    ring.holes.push(new Path(loop(OUTER))) // the bowl and pitch stay clear of the paving
    return {
      buildings,
      roads,
      rails: nearRoutes(rails, 4),
      plaza: new ShapeGeometry(ring).rotateX(-Math.PI / 2),
      grass: areas(osm.g),
      woods: areas(osm.w),
      parking: areas(osm.k),
      water: areas(osm.water),
      lamps: lampGeometry(pieces, (r) => LAMP_SPACING[r.c]),
      trees: forest(osm),
      pieces,
    }
  }, [osm])

  const mats = useMemo(() => {
    const water = new MeshStandardMaterial({
      color: '#3a7f9c',
      emissive: '#15405f',
      roughness: 0.2,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
    surface(water, { scale: 40, tint: 0.3, bump: 0.6, rough: 0.1 })
    return {
      b: buildingMaterial(),
      // pulled further forward than any ground layer, or from far off they show through the road's edges
      r: roadMaterial('vec3(0.95, 0.82, 0.62)', 0.2, {
        polygonOffset: true,
        polygonOffsetFactor: -8,
        polygonOffsetUnits: -8,
      }),
      grass: flat('#6f9a4c', 1),
      woods: flat('#3f6b35', 1.5),
      parking: flat('#807f7d', 3),
      plaza: flat('#b7b3a8', 4),
      water,
    }
  }, [])

  useFrame(() => {
    const n = nightness()
    mats.water.emissiveIntensity = 0.38 * (1 - n * 0.8)
    const sh = mats.b.userData.sh
    if (sh) sh.uniforms.uNight.value = n
    const rsh = mats.r.userData.sh
    if (rsh) rsh.uniforms.uNight.value = n
  })

  const mode = useStadium((s) => s.mode)
  if (!geo) return null
  return (
    <group visible={mode !== 'stand'} userData={{ surroundings: true }}>
      <mesh geometry={geo.grass} material={mats.grass} position-y={0.01} renderOrder={-0.8} />
      <mesh geometry={geo.woods} material={mats.woods} position-y={0.02} renderOrder={-0.7} />
      <mesh geometry={geo.water} material={mats.water} position-y={0.025} renderOrder={-0.6} />
      <mesh geometry={geo.parking} material={mats.parking} position-y={0.03} renderOrder={-0.5} />
      <mesh geometry={geo.plaza} material={mats.plaza} position-y={0.035} renderOrder={-0.5} />
      {/* ground and roads draw first (negative order), so the cars, trains and lamps always paint over them */}
      <mesh geometry={geo.roads} material={mats.r} renderOrder={-0.4} />
      <Traffic pieces={geo.pieces} autos={false} />
      <Railway rails={geo.rails} perLine={4} />
      <mesh geometry={geo.buildings} material={mats.b} renderOrder={7} />
      <Trees trees={geo.trees} glow={0.3} />
      <StreetLamps lamps={geo.lamps} />
      {TURBINES.map(([x, z, hub, blade]) => (
        <Turbine key={hub} x={x} z={z} hub={hub} blade={blade} />
      ))}
      <Birds />
      <Fireworks />
    </group>
  )
}
