import { noRaycast } from './Models'
import { useFrame } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import {
  CanvasTexture,
  type InstancedMesh,
  type Material,
  Object3D,
  PlaneGeometry,
  Vector3,
} from 'three'
import { PITCH_BEARING } from '../current'
import { live, TOWERS } from './Environment'

const HEIGHT = 2.3 // metres, a player as drawn
const WIDTH = 1.2
const MAX_PEOPLE = 24
const UP = new Vector3(0, 1, 0)
/** How far the players' group is turned from the world. */
const TURN = Math.PI - (PITCH_BEARING * Math.PI) / 180

/** A soft standing figure, feet at the bottom edge; blur in texture pixels. */
// shortcut: one fixed shape, not the player's pose; draw the real models flattened if poses must show
function silhouette(blur: number) {
  const c = document.createElement('canvas')
  c.width = 64
  c.height = 128
  const g = c.getContext('2d')!
  // Safari ignores canvas `filter`: draw the figure off the canvas and keep only its blurred shadow
  g.shadowColor = '#000'
  g.shadowBlur = blur * 2 // twice the radius that filter's blur() takes
  g.shadowOffsetX = c.width * 2
  g.translate(-c.width * 2, 0)
  g.beginPath()
  g.arc(32, 18, 10, 0, 7) // head
  g.roundRect(17, 29, 30, 48, 11) // body and arms
  g.roundRect(20, 70, 10, 50, 5) // legs
  g.roundRect(34, 70, 10, 50, 5)
  g.fill()
  return new CanvasTexture(c)
}
const SHARP = silhouette(2)
const SOFT = silhouette(9) // floodlights are wide banks of lamps, so their shadows are softer

/** Flat shadows under the players: one from the sun, and one from each floodlight tower once they are on. */
export function PlayerShadows() {
  const sun = useRef<InstancedMesh>(null)
  const flood = useRef<InstancedMesh>(null)
  const plane = useMemo(
    () => new PlaneGeometry(1, 1).translate(0, 0.5, 0).rotateX(-Math.PI / 2),
    [],
  )
  const towers = useMemo(
    () => TOWERS.map((t) => ({ at: new Vector3(t.x, 0, t.z).applyAxisAngle(UP, -TURN), h: t.h })),
    [],
  )
  const tmp = useMemo(() => ({ o: new Object3D(), d: new Vector3() }), [])

  useFrame(() => {
    const s = sun.current
    const f = flood.current
    if (!s?.parent || !f) return
    const people = s.parent.children.filter((c) => c.userData.person).slice(0, MAX_PEOPLE)
    const { o, d } = tmp
    /** Lays one shadow from the feet at p, running along (x, z). */
    const lay = (mesh: InstancedMesh, i: number, p: Vector3, x: number, z: number, len: number) => {
      o.position.set(p.x, 0.06, p.z)
      o.rotation.y = Math.atan2(-x, -z)
      o.scale.set(WIDTH, 1, len)
      o.updateMatrix()
      mesh.setMatrixAt(i, o.matrix)
    }
    d.copy(live.sunDir).applyAxisAngle(UP, -TURN)
    const flat = Math.hypot(d.x, d.z)
    const sunLength = HEIGHT * Math.min(5, flat / Math.max(d.y, 0.01))
    let n = 0
    for (const [i, { position: p }] of people.entries()) {
      lay(s, i, p, -d.x, -d.z, sunLength)
      for (const t of towers) {
        const x = p.x - t.at.x
        const z = p.z - t.at.z
        const length = HEIGHT * Math.min(2.4, Math.max(0.7, Math.hypot(x, z) / t.h))
        lay(f, n++, p, x, z, length)
      }
    }
    s.count = people.length
    f.count = n
    s.instanceMatrix.needsUpdate = true
    f.instanceMatrix.needsUpdate = true
    ;(s.material as Material).opacity = 0.42 * (1 - live.flood)
    ;(f.material as Material).opacity = 0.18 * live.flood
  })

  const material = (map: CanvasTexture) => (
    <meshBasicMaterial
      color="#000000"
      map={map}
      transparent
      depthWrite={false}
      polygonOffset
      polygonOffsetFactor={-2}
    />
  )
  return (
    <>
      <instancedMesh
        ref={sun}
        args={[plane, undefined, MAX_PEOPLE]}
        frustumCulled={false}
        raycast={noRaycast}
      >
        {material(SHARP)}
      </instancedMesh>
      <instancedMesh
        ref={flood}
        args={[plane, undefined, MAX_PEOPLE * towers.length]}
        frustumCulled={false}
        raycast={noRaycast}
      >
        {material(SOFT)}
      </instancedMesh>
    </>
  )
}
