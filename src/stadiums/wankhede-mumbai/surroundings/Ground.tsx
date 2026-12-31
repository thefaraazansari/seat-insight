import { useMemo } from 'react'
import { A, B } from '../../current'
import { Pitch, stripes, turfGrain } from '../../shared/Pitch'

/** Boundary rope sits a few metres inside the edge of the grass (fraction of the field radius). */
export const ROPE = 0.955

export function Ground() {
  const grass = useMemo(() => stripes(16), []) // mowing stripes
  return (
    <group>
      <mesh rotation-x={-Math.PI / 2} scale={[A, B, 1]}>
        <circleGeometry args={[1, 96]} />
        <meshStandardMaterial map={grass} roughness={0.95} ref={turfGrain} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position-y={0.03} scale={[A, B, 1]}>
        <ringGeometry args={[ROPE, ROPE + 0.0038, 192]} />
        <meshBasicMaterial color="#ffffff" />
      </mesh>
      <Pitch />
    </group>
  )
}
