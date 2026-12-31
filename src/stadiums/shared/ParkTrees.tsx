import { noRaycast } from './Models'
import { hash1 } from './city'
import { useGLTF } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { useLayoutEffect, useMemo, useRef } from 'react'
import {
  type BufferGeometry,
  Color,
  type InstancedMesh,
  type Mesh,
  MeshStandardMaterial,
  Object3D,
  Vector3,
} from 'three'
import { live } from './Environment'
import { sway } from './surface'

/** Fractal trees built by scripts/blender/models.py: three shapes, each with a coarse copy. */
const FILE = `${import.meta.env.BASE_URL}models/trees.glb`
useGLTF.preload(FILE, false, false)
const NAMES = ['tree0', 'tree1', 'tree2', 'tree0far', 'tree1far', 'tree2far']
const CROWN = new Vector3(0, 0.55, 0)

/** Leaf normals point out from the middle of the crown, so light falls across the canopy as on one soft mass. */
function softCrown(g: BufferGeometry) {
  if (g.userData.soft) return g
  const { position, normal, color } = g.attributes
  const v = new Vector3()
  for (let i = 0; i < position.count; i++) {
    if (color.getY(i) <= color.getX(i)) continue // bark
    v.fromBufferAttribute(position, i).sub(CROWN).normalize()
    normal.setXYZ(i, v.x, v.y, v.z)
  }
  g.userData.soft = true
  return g
}

/**
 * Fractal trees, each turned, sized and shaded on its own. Beyond `detail` metres from the ground
 * they use coarse copies of the shapes.
 */
export function Trees({
  trees,
  size = 2.3,
  detail = 350,
  glow = 0,
}: {
  trees: [number, number][]
  size?: number
  detail?: number
  /** how much green they keep at night, as under lamps, instead of going black */
  glow?: number
}) {
  const meshes = useRef<(InstancedMesh | null)[]>([])
  // three shapes in full detail for the parks by the ground, and their coarse copies further out
  const { scene } = useGLTF(FILE, false, false)
  const shapes = useMemo(
    () => NAMES.map((n) => softCrown((scene.getObjectByName(n) as Mesh).geometry)),
    [scene],
  )
  const groups = useMemo(() => {
    const out = shapes.map(() => [] as [number, number, number][])
    trees.forEach(([x, z], i) => {
      out[(Math.hypot(x, z) < detail ? 0 : 3) + (i % 3)].push([x, z, i])
    })
    return out
  }, [shapes, trees, detail])
  const material = useMemo(
    () =>
      sway(
        new MeshStandardMaterial({
          vertexColors: true,
          roughness: 1,
          emissive: '#2f4a26',
          emissiveIntensity: 0,
        }),
        0.02,
        true,
      ),
    [],
  )
  useFrame(() => {
    material.emissiveIntensity = glow * Math.min(1, Math.max(0, (live.flood - 0.1) / 0.5))
  })
  useLayoutEffect(() => {
    const o = new Object3D()
    groups.forEach((group, k) => {
      const m = meshes.current[k]
      if (!m) return
      group.forEach(([x, z, n], i) => {
        const s = size * (3.2 + 3.4 * hash1(n + 5))
        o.position.set(x, 0, z)
        o.rotation.set(0, hash1(n + 9) * 6.28, 0)
        o.scale.setScalar(s)
        o.updateMatrix()
        m.setMatrixAt(i, o.matrix)
        m.setColorAt(i, new Color().setHSL(0.2, 0.25, 0.78 + 0.22 * hash1(n + 7)))
      })
      m.instanceMatrix.needsUpdate = true
      if (m.instanceColor) m.instanceColor.needsUpdate = true
    })
  }, [groups, size])
  return (
    <group>
      {shapes.map((shape, k) => (
        <instancedMesh
          key={k}
          ref={(m) => void (meshes.current[k] = m)}
          args={[shape, material, groups[k].length]}
          frustumCulled={false}
          raycast={noRaycast}
        />
      ))}
    </group>
  )
}
