import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useState } from 'react'
import {
  BufferGeometry,
  Color,
  ExtrudeGeometry,
  Float32BufferAttribute,
  MeshStandardMaterial,
  PlaneGeometry,
  ShapeGeometry,
} from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { useStadium } from '../../../store/useStadium'
import {
  buildingMaterial,
  hash1,
  LAMP_SPACING,
  lampGeometry,
  night,
  OW_W,
  ribbon,
  roadMaterial,
  StreetLamps,
  toShape,
  useCityReady,
} from '../../shared/city'
import { A, OUTER } from '../../current'
import { Birds, Fireworks, Gates } from '../../shared/Extras'
import { surface } from '../../shared/surface'
import { live } from '../../shared/Environment'
import { distToChain, coastChain, pushedOut, seawardNormals } from './coast'
import { Marine, PUSH } from './Marine'
import { makeTracks, Railway } from './Railway'
import { fillerBuildings, isInfillPark } from './fill'
import { Traffic, type Piece } from '../../shared/Traffic'

// OpenStreetMap-derived scene (see scripts/build_osm.py): buildings, roads, parks, sea.
interface Osm {
  b: { p: number[]; h: number }[]
  r: { c: string; p: number[]; o?: number }[]
  g: { p: number[] }[]
  s: number[]
  p: { p: number[]; c: [number, number]; a: number }[]
}

const ROAD_W: Record<string, number> = {
  motorway: 12,
  trunk: 14,
  primary: 13,
  secondary: 10,
  tertiary: 8,
  residential: 6,
  unclassified: 6,
  service: 3.5,
  pedestrian: 4,
  footway: 1.6,
  rail: 5,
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
  pedestrian: 0.2,
  footway: 0.1,
  rail: 0,
}
const ROAD_C: Record<string, string> = {
  rail: '#5a544d',
  footway: '#a79c88',
  service: '#8a8a90',
  pedestrian: '#8d8577',
}

/** Map features are kept out of a thin forecourt around the bowl so nothing merges into the stands. */
const FOOT = A + OUTER + 2
const CLEAR = A + OUTER + 10
const inside = (p: number[], r: number) => {
  for (let i = 0; i < p.length; i += 2) if (Math.hypot(p[i], p[i + 1]) < r) return true
  return false
}
function nearLine(p: number[], lines: [number, number][][], d: number) {
  for (let i = 0; i < p.length; i += 2) {
    for (const l of lines) {
      for (let k = 0; k < l.length - 1; k++) {
        const [ax, az] = l[k]
        const dx = l[k + 1][0] - ax
        const dz = l[k + 1][1] - az
        const q = dx * dx + dz * dz || 1
        const t = Math.max(0, Math.min(1, ((p[i] - ax) * dx + (p[i + 1] - az) * dz) / q))
        if (Math.hypot(p[i] - ax - t * dx, p[i + 1] - az - t * dz) < d) return true
      }
    }
  }
  return false
}
/** Pulls any part of a footprint that reaches into the forecourt back to its edge (so it never touches the stands). */
function trimToForecourt(p: number[], r0: number): number[] | null {
  const q = p.slice()
  for (let k = 0; k < q.length; k += 2) {
    const r = Math.hypot(q[k], q[k + 1])
    if (r < r0) {
      q[k] = (q[k] * r0) / r
      q[k + 1] = (q[k + 1] * r0) / r
    }
  }
  let area = 0
  for (let k = 0; k < q.length; k += 2) {
    const j = (k + 2) % q.length
    area += q[k] * q[j + 1] - q[j] * q[k + 1]
  }
  return Math.abs(area) / 2 < 60 ? null : q
}

export function City() {
  const [osm, setOsm] = useState<Osm | null>(null)
  useEffect(() => {
    void import('../data/osm.json').then((m) => setOsm(m.default as Osm))
  }, [])
  useCityReady(osm)

  const geo = useMemo(() => {
    if (!osm) return null
    const palette = [
      '#c9c4bb',
      '#d8d2c6',
      '#b9b4ab',
      '#e2dccf',
      '#c4bcae',
      '#a9a69f',
      '#d6cfc2',
      '#b4ada2',
    ].map((c) => new Color(c))
    const bs: BufferGeometry[] = []
    // two tracks between the stadium and the road: east of the stands, clear of both
    const railWays = osm.r
      .filter((r) => r.c === 'rail')
      .map((r) =>
        r.p.reduce<[number, number][]>(
          (a, _, i) => (i % 2 ? a : (a.push([r.p[i], r.p[i + 1]]), a)),
          [],
        ),
      )
    const tracks = makeTracks(railWays)
    const trackLines = tracks ? [tracks.south, tracks.north] : []
    const footprints = osm.b.concat(fillerBuildings(osm, (c) => ROAD_W[c] ?? 6, CLEAR))
    footprints.forEach((b, i) => {
      let foot = b.p
      if (inside(b.p, CLEAR)) {
        // a building that reaches into the forecourt is kept but trimmed back to the forecourt edge (so it becomes
        // thin where needed) instead of being dropped; the stadium's own structures at the centre are still dropped
        let cx = 0
        let cz = 0
        for (let k = 0; k < b.p.length; k += 2) {
          cx += b.p[k]
          cz += b.p[k + 1]
        }
        if (Math.hypot(cx, cz) / (b.p.length / 2) < 120) return
        foot = b.p.slice()
        const R = CLEAR + 4
        for (let k = 0; k < foot.length; k += 2) {
          const r = Math.hypot(foot[k], foot[k + 1])
          if (r < R) {
            foot[k] = (foot[k] * R) / r
            foot[k + 1] = (foot[k + 1] * R) / r
          }
        }
        let area = 0
        for (let k = 0; k < foot.length; k += 2) {
          const j = (k + 2) % foot.length
          area += foot[k] * foot[j + 1] - foot[j] * foot[k + 1]
        }
        if (Math.abs(area) / 2 < 40) return
      }
      if (nearLine(foot, trackLines, 9)) return
      try {
        const g = new ExtrudeGeometry(toShape(foot), { depth: b.h, bevelEnabled: false })
        g.rotateX(-Math.PI / 2)
        const c = palette[i % palette.length]
        g.setAttribute(
          'color',
          new Float32BufferAttribute(
            Array.from({ length: g.attributes.position.count }, () => [c.r, c.g, c.b]).flat(),
            3,
          ),
        )
        const n = g.attributes.position.count
        // per-building 'occupancy': some blocks mostly lit at night, many mostly dark
        g.setAttribute(
          'seed',
          new Float32BufferAttribute(new Array(n).fill(0.04 + 0.8 * hash1(i + 1) ** 1.5), 1),
        )
        bs.push(g.toNonIndexed())
      } catch {
        /* skip malformed footprint */
      }
    })
    const buildings = mergeGeometries(
      bs.map((g) => {
        g.deleteAttribute('normal')
        return g
      }),
      false,
    )
    buildings.computeVertexNormals()

    const pos: number[] = []
    const col: number[] = []
    const litA: number[] = []
    const sA: number[] = []
    const uA: number[] = []
    const wA: number[] = []
    const order = [
      'footway',
      'service',
      'pedestrian',
      'residential',
      'unclassified',
      'tertiary',
      'secondary',
      'primary',
      'trunk',
      'motorway',
      'rail',
    ]
    // roads are cut where they would run under the stadium / forecourt
    const coast = coastChain(osm.s)
    const pieces: Piece[] = []
    const mk = (c: string, p: number[], o?: number): Piece => {
      let near = Infinity
      if (c !== 'footway' && c !== 'service' && c !== 'residential')
        for (let i = 0; i < p.length; i += 2)
          near = Math.min(near, distToChain(p[i], p[i + 1], coast))
      const ow = !!o && c in OW_W
      return { c, p, ow, w: ow ? OW_W[c] : (ROAD_W[c] ?? 5), m: near < 90 }
    }
    for (const r of osm.r) {
      if (r.c === 'rail') continue // rails get their own renderer
      let cur: number[] = []
      for (let i = 0; i < r.p.length; i += 2) {
        if (Math.hypot(r.p[i], r.p[i + 1]) >= FOOT) cur.push(r.p[i], r.p[i + 1])
        else {
          if (cur.length >= 4) pieces.push(mk(r.c, cur, r.o))
          cur = []
        }
      }
      if (cur.length >= 4) pieces.push(mk(r.c, cur, r.o))
    }
    for (const r of pieces.sort((a, b) => order.indexOf(a.c) - order.indexOf(b.c))) {
      ribbon(
        r.p,
        r.w,
        0.06,
        new Color(ROAD_C[r.c] ?? '#74747c'),
        ROAD_LIT[r.c] ?? 0.3,
        r.ow,
        pos,
        col,
        litA,
        sA,
        uA,
        wA,
      )
    }
    const roads = new BufferGeometry()
    roads.setAttribute('position', new Float32BufferAttribute(pos, 3))
    roads.setAttribute('color', new Float32BufferAttribute(col, 3))
    roads.setAttribute('rlit', new Float32BufferAttribute(litA, 1))
    roads.setAttribute('rs', new Float32BufferAttribute(sA, 1))
    roads.setAttribute('ru', new Float32BufferAttribute(uA, 1))
    roads.setAttribute('rw', new Float32BufferAttribute(wA, 1))
    roads.computeVertexNormals()

    const parks = mergeGeometries(
      osm.g
        .filter((p) => !isInfillPark(p.p))
        .map((p) => (inside(p.p, FOOT) ? trimToForecourt(p.p, CLEAR + 4) : p.p))
        .filter((p): p is number[] => !!p)
        .map((p) => new ShapeGeometry(toShape(p)).rotateX(-Math.PI / 2))
        .map((g) => {
          g.deleteAttribute('uv')
          return g.toNonIndexed()
        }),
      false,
    )
    const fields = mergeGeometries(
      osm.p
        .filter((f) => !inside(f.p, FOOT))
        .map((f) => new ShapeGeometry(toShape(f.p)).rotateX(-Math.PI / 2))
        .map((g) => {
          g.deleteAttribute('uv')
          return g.toNonIndexed()
        }),
      false,
    )
    const strips = mergeGeometries(
      osm.p
        .filter((f) => !inside(f.p, FOOT))
        .map((f) =>
          new PlaneGeometry(3.05, 20.12)
            .rotateX(-Math.PI / 2)
            .rotateY(Math.PI / 2 - f.a)
            .translate(f.c[0], 0.06, f.c[1]),
        )
        .map((g) => {
          g.deleteAttribute('uv')
          return g.toNonIndexed()
        }),
      false,
    )
    // lamps stand closer along the sea front
    const lampGeo = lampGeometry(pieces, (r) => (r.m ? 18 : LAMP_SPACING[r.c]))
    const out = pushedOut(coast, seawardNormals(coast), PUSH)
    const seaPoly = out.flatMap((q) => q).concat(osm.s.slice(-4))
    const sea = new ShapeGeometry(toShape(seaPoly)).rotateX(-Math.PI / 2)
    return { buildings, roads, parks, sea, fields, strips, lampGeo, pieces, coast, tracks }
  }, [osm])

  const mats = useMemo(() => {
    const roadMat = roadMaterial('vec3(0.95, 0.78, 0.6)', 0.2)
    const sea = new MeshStandardMaterial({
      color: '#2d6f9f',
      emissive: '#15405f',
      emissiveIntensity: 0.35,
      roughness: 0.28,
      metalness: 0,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
    // low roughness plus drifting normals: the sky reflects in the ripples, more so at grazing angles
    surface(sea, { scale: 70, tint: 0.35, bump: 0.8, rough: 0.12, flow: -3 })
    return {
      b: buildingMaterial(),
      plaza: new MeshStandardMaterial({
        color: '#9a968a',
        roughness: 1,
        polygonOffset: true,
        polygonOffsetFactor: -5,
        polygonOffsetUnits: -5,
      }),
      r: roadMat,
      p: new MeshStandardMaterial({
        color: '#5f8f4f',
        roughness: 1,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      }),
      f: new MeshStandardMaterial({
        color: '#4f9d45',
        roughness: 1,
        polygonOffset: true,
        polygonOffsetFactor: -1.5,
        polygonOffsetUnits: -1.5,
      }),
      t: new MeshStandardMaterial({
        color: '#cdb887',
        roughness: 1,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3,
      }),
      s: sea,
    }
  }, [])

  useFrame(() => {
    const n = night()
    mats.s.emissiveIntensity = 0.38 * (1 - n * 0.8)
    const sh = mats.b.userData.sh
    if (sh) sh.uniforms.uNight.value = n
    const rsh = mats.r.userData.sh
    if (rsh) rsh.uniforms.uNight.value = n
    mats.s.color.copy(live.horizon).lerp(new Color('#1d5d8f'), 0.82)
  })

  const mode = useStadium((s) => s.mode)
  if (!geo) return null
  return (
    <group visible={mode !== 'stand'} userData={{ surroundings: true }}>
      <mesh geometry={geo.sea} material={mats.s} position-y={-0.05} renderOrder={1} />
      <mesh geometry={geo.parks} material={mats.p} position-y={0.02} renderOrder={2} />
      <mesh geometry={geo.fields} material={mats.f} position-y={0.03} renderOrder={3} />
      <mesh geometry={geo.roads} material={mats.r} renderOrder={5} />
      <Traffic pieces={geo.pieces} />
      <Marine coast={geo.coast} />
      <Railway tracks={geo.tracks} />
      <mesh geometry={geo.strips} material={mats.t} renderOrder={6} />
      <mesh rotation-x={-Math.PI / 2} position-y={0.07} material={mats.plaza} renderOrder={4}>
        <ringGeometry args={[A + OUTER - 6, A + OUTER + 6, 96]} />
      </mesh>
      <mesh geometry={geo.buildings} material={mats.b} renderOrder={7} />
      <StreetLamps lamps={geo.lampGeo} />
      <Gates />
      <Birds />
      <Fireworks />
    </group>
  )
}
