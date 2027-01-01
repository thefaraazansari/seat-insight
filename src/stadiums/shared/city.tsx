// What both cities are built from. Each City.tsx keeps its own map rules, colours and layout.
import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  AdditiveBlending,
  BufferGeometry,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  type Group,
  MeshStandardMaterial,
  type MeshStandardMaterialParameters,
  PointsMaterial,
  Shape,
} from 'three'
import { useStadium } from '../../store/useStadium'
import { glowTexture, nightness } from './Environment'
import { LampPosts } from './Extras'
import { surface } from './surface'
import type { Piece } from './Traffic'

/** width of a single one-way carriageway (OSM draws dual carriageways as two one-way ways) */
export const OW_W: Record<string, number> = {
  motorway: 12,
  trunk: 11,
  primary: 11,
  secondary: 8.5,
  tertiary: 7,
  residential: 5,
  unclassified: 5,
  service: 3.5,
}
export const hash1 = (n: number) => {
  const x = Math.sin(n * 12.9898) * 43758.5453
  return x - Math.floor(x)
}

export const toShape = (p: number[]) => {
  const sh = new Shape()
  for (let i = 0; i < p.length; i += 2) (i ? sh.lineTo : sh.moveTo).call(sh, p[i], -p[i + 1])
  return sh
}
/** The mesh of everything `ribbon` has laid into these lists, for `roadMaterial`. */
export function roadGeometry(
  ...lists: [number[], number[], number[], number[], number[], number[]]
) {
  const g = new BufferGeometry()
  for (const [i, name] of ['position', 'color', 'rlit', 'rs', 'ru', 'rw'].entries())
    g.setAttribute(name, new Float32BufferAttribute(lists[i], i < 2 ? 3 : 1))
  g.computeVertexNormals()
  return g
}

export function ribbon(
  p: number[],
  w: number,
  y: number,
  c: Color,
  lit: number,
  ow: boolean,
  pos: number[],
  col: number[],
  litA: number[],
  sA: number[],
  uA: number[],
  wA: number[],
  ys?: number[],
) {
  const pts: [number, number][] = []
  for (let i = 0; i < p.length; i += 2) pts.push([p[i], p[i + 1]])
  const left: [number, number][] = []
  const right: [number, number][] = []
  pts.forEach((q, i) => {
    const a = pts[Math.max(0, i - 1)]
    const b = pts[Math.min(pts.length - 1, i + 1)]
    const dx = b[0] - a[0]
    const dz = b[1] - a[1]
    const l = Math.hypot(dx, dz) || 1
    const nx = (-dz / l) * (w / 2)
    const nz = (dx / l) * (w / 2)
    left.push([q[0] + nx, q[1] + nz])
    right.push([q[0] - nx, q[1] - nz])
  })
  const cum = [0]
  for (let i = 1; i < pts.length; i++)
    cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]))
  const v = (q: [number, number], i: number, u: number) => {
    pos.push(q[0], ys ? ys[i] : y, q[1])
    col.push(c.r, c.g, c.b)
    litA.push(lit)
    sA.push(cum[i])
    uA.push(u)
    wA.push(ow ? -w : w)
  }
  for (let i = 0; i < pts.length - 1; i++) {
    v(left[i], i, 0)
    v(right[i], i, 1)
    v(left[i + 1], i + 1, 0)
    v(right[i], i, 1)
    v(right[i + 1], i + 1, 1)
    v(left[i + 1], i + 1, 0)
  }
}

/** Tells the app the city is ready: a few frames to build and compile before the cover lifts, so everything shows up together. */
/** The ground's map data, fetched once; the loading veil lifts a few frames after it has been built. */
export function useOsm<T>(load: () => Promise<{ default: unknown }>) {
  const [osm, setOsm] = useState<T | null>(null)
  // biome-ignore lint/correctness/useExhaustiveDependencies: each ground loads its own file, once
  useEffect(() => {
    void load().then((m) => setOsm(m.default as T))
  }, [])
  useEffect(() => {
    if (!osm) return
    let n = 0
    let id = 0
    const tick = () =>
      ++n < 4 ? (id = requestAnimationFrame(tick)) : useStadium.getState().setReady()
    id = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(id)
  }, [osm])
  return osm
}

/** Buildings: windows glow only on walls (never roofs/terraces); each building has its own share of lit windows. */
export function buildingMaterial() {
  const b = new MeshStandardMaterial({ vertexColors: true, roughness: 0.9 })
  b.onBeforeCompile = (sh) => {
    sh.uniforms.uNight = { value: 0 }
    b.userData.sh = sh
    sh.vertexShader = sh.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nattribute float seed;\nvarying float vSeed;\nvarying vec3 vWP;\nvarying vec3 vWN;',
      )
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvSeed = seed; vWP = (modelMatrix * vec4(position, 1.0)).xyz; vWN = normalize(mat3(modelMatrix) * normal);',
      )
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nuniform float uNight; varying float vSeed; varying vec3 vWP; varying vec3 vWN;\nfloat h21(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }',
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        if (abs(vWN.y) < 0.3 && uNight > 0.0) {
          float along = abs(vWN.x) > abs(vWN.z) ? vWP.z : vWP.x;
          vec2 g = vec2(along / 3.4, vWP.y / 3.3);
          vec2 id = floor(g); vec2 f = fract(g);
          float win = step(0.18, f.x) * step(f.x, 0.82) * step(0.22, f.y) * step(f.y, 0.78);
          float lit = step(h21(id + vSeed * 91.0), vSeed * 0.5);
          vec3 warm = mix(vec3(1.0, 0.78, 0.45), vec3(0.8, 0.9, 1.0), step(0.82, h21(id * 1.7 + vSeed * 13.0)));
          totalEmissiveRadiance += warm * win * lit * uNight * (0.6 + 0.8 * h21(id + 3.0));
        }`,
      )
  }
  return surface(b, { scale: 11, tint: 0.28, rough: 0.3, bump: 0.18, facade: true })
}

/** Roads glow warm under streetlights: whole carriageway lit, brighter in pools around each lamp. */
export function roadMaterial(
  glow: string,
  strength: number,
  extra?: MeshStandardMaterialParameters,
) {
  const roadMat = new MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.85,
    side: DoubleSide,
    depthWrite: false,
    ...extra,
  })
  roadMat.onBeforeCompile = (sh) => {
    sh.uniforms.uNight = { value: 0 }
    roadMat.userData.sh = sh
    sh.vertexShader = sh.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nattribute float rlit;\nattribute float rs;\nattribute float ru;\nattribute float rw;\nvarying float vLit;\nvarying float vS;\nvarying float vU;\nvarying float vW;',
      )
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvLit = rlit; vS = rs; vU = ru; vW = rw;',
      )
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nuniform float uNight; varying float vLit; varying float vS; varying float vU; varying float vW;',
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        {
          // lane markings on the wider roads: edge lines, centre line (two-way) and dashed lane dividers
          float w = abs(vW);
          if (w >= 7.0) {
            bool oneway = vW < 0.0;
            float lat = (vU - 0.5) * w;
            float fade = 1.0 - smoothstep(0.35, 1.2, fwidth(vU * w));
            float edge = step(abs(abs(lat) - (w * 0.5 - 0.45)), 0.1);
            float centre = oneway ? 0.0 : step(abs(lat), 0.1);
            float lanes = max(1.0, floor((oneway ? w : w * 0.5) / 3.5 + 0.5));
            float lw = (oneway ? w : w * 0.5) / lanes;
            float off = oneway ? lat + w * 0.5 : abs(lat);
            float kk = floor(off / lw + 0.5);
            float dk = abs(off - kk * lw);
            float dash = step(1.0, kk) * step(kk, lanes - 1.0) * step(dk, 0.08) * step(fract(vS / 9.0), 0.5);
            float mark = clamp(edge + centre + dash, 0.0, 1.0) * fade;
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.85), mark * 0.85);
          }
        }`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        float aa = 1.0 - smoothstep(1.5, 6.0, fwidth(vS));
        float pool = 0.8 + 0.2 * aa * cos(vS * 6.2832 / 34.0);
        totalEmissiveRadiance += ${glow} * vLit * uNight * pool * ${strength};`,
      )
  }
  return surface(roadMat, { scale: 14, tint: 0.5, rough: 0.35, bump: 0.12 })
}

/** Street lamps along the larger roads, alternating sides. `spacingOf` returns 0 for a road without lamps. */
export function lampGeometry(pieces: Piece[], spacingOf: (r: Piece) => number | undefined) {
  const lamps: number[] = []
  for (const r of pieces) {
    const sp = spacingOf(r)
    if (!sp) continue
    let acc = sp / 2
    let side = 1
    for (let i = 0; i < r.p.length - 2 && lamps.length < 9000; i += 2) {
      const dx = r.p[i + 2] - r.p[i]
      const dz = r.p[i + 3] - r.p[i + 1]
      const len = Math.hypot(dx, dz)
      if (!len) continue
      for (; acc < len; acc += sp, side = -side) {
        const f = acc / len
        const off = (r.w / 2 + 1.2) * side
        lamps.push(r.p[i] + dx * f + (-dz / len) * off, 6.5, r.p[i + 1] + dz * f + (dx / len) * off)
      }
      acc -= len
    }
  }
  const geo = new BufferGeometry()
  geo.setAttribute('position', new Float32BufferAttribute(lamps, 3))
  return geo
}

export const LAMP_SPACING: Record<string, number> = {
  motorway: 36,
  trunk: 36,
  primary: 32,
  secondary: 34,
  tertiary: 40,
  residential: 52,
}

/** The lamp glows (night only) and the posts under them. */
export function StreetLamps({ lamps }: { lamps: BufferGeometry }) {
  const lampMats = useMemo(
    () => ({
      head: new PointsMaterial({
        map: glowTexture,
        color: '#ffb560',
        size: 5,
        transparent: true,
        opacity: 0,
        blending: AdditiveBlending,
        depthWrite: false,
      }),
    }),
    [],
  )
  const lampRef = useRef<Group>(null)
  useFrame(() => {
    const n = nightness()
    lampMats.head.opacity = n * 0.7
    if (lampRef.current) lampRef.current.visible = n > 0.02
  })
  return (
    <>
      <group ref={lampRef}>
        <points geometry={lamps} material={lampMats.head} frustumCulled={false} />
      </group>
      <LampPosts lamps={lamps} />
    </>
  )
}
