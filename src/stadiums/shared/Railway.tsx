import { noRaycast } from './Models'
import { useFrame } from '@react-three/fiber'
import { useLayoutEffect, useMemo, useRef } from 'react'
import { Color, InstancedMesh, MeshBasicMaterial, MeshStandardMaterial, Object3D } from 'three'
import { nightness } from './Environment'
import { Headlamps, useHeadlamps } from './headlamps'
import { useModel } from './Models'

const LIT_WINDOW = new Color('#ffd9a0')
const NIGHT_BODY = new Color('#5a6270')

type Pt = [number, number]
interface Line {
  pts: Pt[]
  cum: number[]
  len: number
}
const TRAINS = `${import.meta.env.BASE_URL}models/vehicles.glb`
const CAR_L = 20
const GAP = 1
/** half the distance between a car's bogies */
const BOGIE = CAR_L * 0.34
const CARS = 6
const TRAIN_L = CARS * (CAR_L + GAP)
/** empty track between one pass of a train and the next */
const GAP_LEN = 500

const toLine = (p: Pt[]): Line => {
  const cum = [0]
  for (let i = 1; i < p.length; i++)
    cum.push(cum[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]))
  return { pts: p, cum, len: cum[cum.length - 1] }
}

/** Position and heading at distance s along a line; past either end the line is extended straight on. */
function at(l: Line, s: number) {
  const n = l.pts.length
  let i = 0
  if (s > 0) {
    i = n - 2
    for (let k = 0; k < n - 1; k++)
      if (l.cum[k + 1] >= s) {
        i = k
        break
      }
  }
  const [x0, z0] = l.pts[i]
  const [x1, z1] = l.pts[i + 1]
  const sl = l.cum[i + 1] - l.cum[i] || 1
  const hx = (x1 - x0) / sl
  const hz = (z1 - z0) / sl
  const d = s - l.cum[i]
  return { x: x0 + hx * d, z: z0 + hz * d, hx, hz }
}

/** Metro trains running along the real railway lines near the ground, always the same way. */
export function Railway({ rails, perLine = 2 }: { rails: Pt[][]; perLine?: number }) {
  const lines = useMemo(() => rails.map(toLine), [rails])
  // neighbouring lines alternate the way the trains face, and they start at different points
  const trains = useMemo(
    () =>
      lines.flatMap((l, li) =>
        Array.from({ length: perLine }, (_, k) => ({
          l,
          flip: li % 2 === 1,
          speed: (28 + (li % 3) * 3) * 1.1,
          // evenly spaced round the cycle
          phase: (li * 0.37 + 0.2 + k / perLine) * (l.len + TRAIN_L + GAP_LEN),
        })),
      ),
    [lines, perLine],
  )
  // a tunnel portal at both ends of every track: trains drive into it and come out of it, never fade in the open
  const portals = useMemo(
    () =>
      lines.flatMap((l) => {
        const n = l.pts.length
        const mk = (end: Pt, prev: Pt) => {
          const dx = end[0] - prev[0]
          const dz = end[1] - prev[1]
          const len = Math.hypot(dx, dz) || 1
          return { x: end[0], z: end[1], hx: dx / len, hz: dz / len }
        }
        return [mk(l.pts[0], l.pts[1]), mk(l.pts[n - 1], l.pts[n - 2])]
      }),
    [lines],
  )
  const N = trains.length * CARS
  const body = useRef<InstancedMesh>(null)
  const win = useRef<InstancedMesh>(null)
  const geo = {
    b: useModel('metro', TRAINS)[0].geometry,
    w: useModel('metroWin', TRAINS)[0].geometry,
  }
  const mats = useMemo(
    () => ({
      b: new MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.2 }),
      w: new MeshBasicMaterial({ color: '#2b3340' }),
    }),
    [],
  )
  const lamps = useHeadlamps(trains.length)
  useLayoutEffect(() => {
    const c = new Color('#e6ebf1')
    for (let i = 0; i < N; i++) body.current?.setColorAt(i, c)
  }, [N])
  const o = useMemo(() => new Object3D(), [])
  useFrame(({ clock }) => {
    const t = clock.elapsedTime
    const night = nightness()
    mats.w.color.set('#2b3340').lerp(LIT_WINDOW, night)
    mats.b.color.set('#e6ebf1').lerp(NIGHT_BODY, night * 0.6)
    lamps.light()
    trains.forEach((tr, ti) => {
      // each train keeps going one way along its track, then comes round again after a long gap (so they are rare)
      const head = (tr.phase + tr.speed * t) % (tr.l.len + TRAIN_L + GAP_LEN)
      for (let k = 0; k < CARS; k++) {
        const along = head - k * (CAR_L + GAP) - CAR_L / 2
        const s = tr.flip ? tr.l.len - along : along
        // each car rides on two bogies, so it eases round a bend instead of snapping to each segment's heading
        const f = at(tr.l, s + BOGIE)
        const r = at(tr.l, s - BOGIE)
        o.position.set((f.x + r.x) / 2, 0.15, (f.z + r.z) / 2)
        o.rotation.set(0, Math.atan2(f.x - r.x, f.z - r.z) + (tr.flip ? Math.PI : 0), 0)
        // a car is only hidden once it is wholly inside the tunnel portal at the end of the track
        o.scale.setScalar(along < -(CAR_L + 3) || along > tr.l.len + CAR_L + 3 ? 0 : 1)
        o.updateMatrix()
        body.current?.setMatrixAt(ti * CARS + k, o.matrix)
        win.current?.setMatrixAt(ti * CARS + k, o.matrix)
      }
      // headlamps on the front of the leading car, only while the train is on its track
      if (head > 2 && head < tr.l.len - 2) {
        const p = at(tr.l, tr.flip ? tr.l.len - head : head)
        const way = tr.flip ? -1 : 1
        lamps.place(ti, p.x, p.z, way * p.hx, way * p.hz)
      } else lamps.place(ti)
    })
    if (body.current) body.current.instanceMatrix.needsUpdate = true
    if (win.current) win.current.instanceMatrix.needsUpdate = true
  })
  if (!N) return null
  return (
    <group userData={{ moving: true }}>
      <instancedMesh
        ref={body}
        args={[geo.b, mats.b, N]}
        frustumCulled={false}
        raycast={noRaycast}
      />
      <instancedMesh
        ref={win}
        args={[geo.w, mats.w, N]}
        frustumCulled={false}
        raycast={noRaycast}
      />
      <Headlamps lamps={lamps} />
      {portals.map((p, i) => (
        <group key={`p${i}`} position={[p.x, 0, p.z]} rotation-y={Math.atan2(p.hx, p.hz)}>
          {[-1, 1].map((s) => (
            <mesh key={s} position={[s * 3.9, 3.9, 14]}>
              <boxGeometry args={[1.8, 7.8, 28]} />
              <meshStandardMaterial color="#8b8982" roughness={1} />
            </mesh>
          ))}
          <mesh position={[0, 7.1, 14]}>
            <boxGeometry args={[9.6, 1.6, 28]} />
            <meshStandardMaterial color="#a19f98" roughness={1} />
          </mesh>
          {/* the dark inside of the tunnel, 12 m in: trains disappear behind it */}
          <mesh position={[0, 3.2, 12]} rotation-y={Math.PI}>
            <planeGeometry args={[6.2, 6.4]} />
            <meshBasicMaterial color="#07080c" />
          </mesh>
        </group>
      ))}
    </group>
  )
}
