import { useGLTF } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { useLayoutEffect, useMemo, useRef } from 'react'
import { type InstancedMesh, type Mesh, type MeshStandardMaterial, Object3D } from 'three'
import { useStadium } from '../../store/useStadium'
import { PROFILE_OF, ptOnStand, stadium, STANDS } from '../current'
import { live } from './Environment'

/** Models built by scripts/blender/models.py. */
const FILE = `${import.meta.env.BASE_URL}models/stadium.glb`
useGLTF.preload(FILE, false, false)

export const noRaycast = () => null

export function useModel(name: string, file = FILE): Mesh[] {
  const { scene } = useGLTF(file, false, false)
  return useMemo(() => {
    const found: Mesh[] = []
    scene.getObjectByName(name)?.traverse((o) => {
      if ((o as Mesh).isMesh) found.push(o as Mesh)
    })
    return found
  }, [scene, name])
}

/** Draws one model many times with a single draw call per material. */
function Copies({ name, at }: { name: string; at: Object3D['matrix'][] }) {
  const parts = useModel(name)
  const refs = useRef<(InstancedMesh | null)[]>([])
  useLayoutEffect(() => {
    for (const mesh of refs.current) {
      if (!mesh) continue
      at.forEach((m, i) => mesh.setMatrixAt(i, m))
      mesh.instanceMatrix.needsUpdate = true
      mesh.computeBoundingSphere()
    }
  }, [at])
  return parts.map((p, i) => (
    <instancedMesh
      key={p.uuid}
      ref={(m) => {
        refs.current[i] = m
      }}
      args={[p.geometry, p.material, at.length]}
      raycast={noRaycast}
    />
  ))
}

/** Matrix at distance d and angle t (radians) of the bowl, its local +z pointing outward. */
function place(d: number, t: number, y: number, sx: number, sy: number, sz: number) {
  const [x, z] = ptOnStand(d, t)
  const [x1, z1] = ptOnStand(d + 1, t)
  const o = new Object3D()
  o.position.set(x, y, z)
  o.rotation.y = Math.atan2(x1 - x, z1 - z)
  o.scale.set(sx, sy, sz)
  o.updateMatrix()
  return o.matrix
}

function layout() {
  const facade: Object3D['matrix'][] = []
  const ribs: Object3D['matrix'][] = []
  STANDS.forEach((s, i) => {
    if (s.style === 'pavilion') return // the brick pavilion keeps its own heritage front
    const profile = PROFILE_OF(i)
    const outer = profile[profile.length - 1][0]
    const top = Math.max(...profile.map((p) => p[1]))
    const t0 = (s.t0 * Math.PI) / 180
    const dt = (s.t1 * Math.PI) / 180 - t0
    const [ax, az] = ptOnStand(outer, t0)
    const [mx, mz] = ptOnStand(outer, t0 + dt / 2)
    const [bx, bz] = ptOnStand(outer, t0 + dt)
    const arc = Math.hypot(mx - ax, mz - az) + Math.hypot(bx - mx, bz - mz)
    const bays = Math.max(1, Math.round(arc / 6))
    for (let k = 0; k < bays; k++)
      facade.push(place(outer + 0.05, t0 + (dt * (k + 0.5)) / bays, 0, arc / bays / 6, top / 20, 1))
    if (!s.roof) return
    const reach = s.roofReach ?? 22
    const y = top - (s.roofDrop ?? 0) + 0.5
    for (let k = 0; k <= s.blocks * 2; k++)
      ribs.push(place(outer - reach, t0 + (dt * k) / (s.blocks * 2), y, 1, 1, reach + 3))
  })
  return { facade, ribs }
}

/** Outer walls, roof ribs and screens of the whole bowl. */
export function Exterior() {
  const { facade, ribs } = useMemo(layout, [])
  const name = stadium.slug === 'wankhede-stadium' ? 'facadeWankhede' : 'facadeMcg'
  const glass = useModel(name)
    .map((m) => m.material as MeshStandardMaterial)
    .find((m) => m.name.startsWith('glass'))
  // in the stand view the other stands fade away, and their outer walls and ribs must go with them
  const standView = useStadium((s) => s.mode === 'stand')
  useFrame(() => {
    if (!glass) return
    glass.emissive.set('#ffd9a0') // lit concourses after dark
    glass.emissiveIntensity = Math.max(0, live.flood - 0.2) * 0.7
  })
  return (
    <group visible={!standView}>
      <Copies name={name} at={facade} />
      <Copies name="truss" at={ribs} />
    </group>
  )
}
