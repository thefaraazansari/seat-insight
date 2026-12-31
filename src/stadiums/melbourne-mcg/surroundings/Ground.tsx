import { useMemo } from 'react'
import { BufferGeometry, Float32BufferAttribute } from 'three'
import { ptOnStand } from '../../current'
import { Pitch, stripes, turfGrain } from '../../shared/Pitch'

/** Boundary rope: metres inside the edge of the grass (negative = towards the pitch). */
export const ROPE_D = -3

/** Closed band between two offsets from the boundary, as a flat strip following the real outline. */
function band(d0: number, d1: number, y: number) {
  const pos: number[] = []
  const N = 360
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2
    const b = ((i + 1) / N) * Math.PI * 2
    const [x0, z0] = ptOnStand(d0, a)
    const [x1, z1] = ptOnStand(d1, a)
    const [x2, z2] = ptOnStand(d0, b)
    const [x3, z3] = ptOnStand(d1, b)
    pos.push(x0, y, z0, x1, y, z1, x2, y, z2, x1, y, z1, x3, y, z3, x2, y, z2)
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(pos, 3))
  return g
}

export function Ground() {
  const grass = useMemo(() => stripes(20), []) // mowing stripes
  const { turf, rope } = useMemo(() => {
    const pos: number[] = []
    const uv: number[] = []
    const N = 180
    const P = (t: number): [number, number] => ptOnStand(0, t)
    for (let i = 0; i < N; i++) {
      const [x0, z0] = P((i / N) * Math.PI * 2)
      const [x1, z1] = P(((i + 1) / N) * Math.PI * 2)
      pos.push(0, 0, 0, x0, 0, z0, x1, 0, z1)
      for (const [x] of [[0], [x0], [x1]]) uv.push(x / 190 + 0.5, 0.5)
    }
    const turf = new BufferGeometry()
    turf.setAttribute('position', new Float32BufferAttribute(pos, 3))
    turf.setAttribute('uv', new Float32BufferAttribute(uv, 2))
    turf.computeVertexNormals()
    return { turf, rope: band(ROPE_D - 0.15, ROPE_D + 0.15, 0.03) }
  }, [])
  return (
    <group>
      <mesh geometry={turf}>
        <meshStandardMaterial map={grass} roughness={0.95} side={2} ref={turfGrain} />
      </mesh>
      <mesh geometry={rope}>
        <meshBasicMaterial color="#ffffff" side={2} />
      </mesh>
      <Pitch />
    </group>
  )
}
