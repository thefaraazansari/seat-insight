import { useLayoutEffect, useMemo, useRef } from 'react'
import { Color, type InstancedMesh, MeshStandardMaterial, Object3D } from 'three'
import { sway } from './surface'
import { fractalTree } from './trees'

const hash1 = (n: number) => {
  const x = Math.sin(n * 12.9898) * 43758.5453
  return x - Math.floor(x)
}

/**
 * Fractal trees, each turned, sized and shaded on its own. Beyond `detail` metres from the ground
 * they use coarse copies of the shapes.
 */
export function Trees({
  trees,
  size = 2.3,
  detail = 350,
}: {
  trees: [number, number][]
  size?: number
  detail?: number
}) {
  const meshes = useRef<(InstancedMesh | null)[]>([])
  // three shapes in full detail for the parks by the ground, and their coarse copies further out
  const shapes = useMemo(
    () => [false, true].flatMap((far) => [11, 47, 93].map((seed) => fractalTree(seed, far))),
    [],
  )
  const groups = useMemo(() => {
    const out = shapes.map(() => [] as [number, number, number][])
    trees.forEach(([x, z], i) => {
      out[(Math.hypot(x, z) < detail ? 0 : 3) + (i % 3)].push([x, z, i])
    })
    return out
  }, [shapes, trees, detail])
  const material = useMemo(
    () => sway(new MeshStandardMaterial({ vertexColors: true, roughness: 1 }), 0.02, true),
    [],
  )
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
          raycast={() => {}}
        />
      ))}
    </group>
  )
}
