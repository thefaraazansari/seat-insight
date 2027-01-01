import { useMemo } from 'react'
import {
  AdditiveBlending,
  BufferGeometry,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  type Group,
  MeshBasicMaterial,
  PlaneGeometry,
  PointsMaterial,
  SphereGeometry,
} from 'three'
import { glowTexture, nightness } from './Environment'
import { noRaycast } from './Models'

const LIT_LAMP = new Color('#fff6d6')
const LAMP = new SphereGeometry(0.28, 8, 6)
// soft pool of light on the track ahead of the train (flat, fading out)
const BEAM = new PlaneGeometry(9, 34).rotateX(-Math.PI / 2).translate(0, -1.7, 17)

/** Train headlamps: two lenses, a pool of light ahead and a glow point per lamp, at night only. */
export function useHeadlamps(count: number) {
  return useMemo(() => {
    const glow = {
      map: glowTexture,
      transparent: true,
      opacity: 0,
      blending: AdditiveBlending,
      depthWrite: false,
    }
    const lamp = new MeshBasicMaterial({ color: '#7d828c' })
    const beam = new MeshBasicMaterial({ ...glow, color: '#fff1c2', side: DoubleSide })
    const points = new PointsMaterial({ ...glow, color: '#fff3c8', size: 4 })
    const geometry = new BufferGeometry()
    // unused slots stay far below the ground: at (0,0,0) they showed as a white glow in the middle of the pitch
    const position = new Float32BufferAttribute(new Float32Array(6 * count).fill(-50), 3)
    geometry.setAttribute('position', position)
    const groups: (Group | null)[] = []
    return {
      count,
      lamp,
      beam,
      points,
      geometry,
      groups,
      /** Dull lenses by day, shining at night; call once a frame. */
      light() {
        const night = nightness()
        lamp.color.set('#7d828c').lerp(LIT_LAMP, night)
        beam.opacity = night * 0.55
        points.opacity = night
        points.visible = night > 0.02
      },
      /** Puts train `slot`'s lamps at (x, z) heading (hx, hz), a unit vector; with no position, hides them. */
      place(slot: number, x?: number, z = 0, hx = 0, hz = 0) {
        const g = groups[slot]
        if (g) g.visible = x !== undefined
        if (x === undefined) position.array.set([0, -50, 0, 0, -50, 0], slot * 6)
        else {
          g?.position.set(x, 0.2, z)
          if (g) g.rotation.y = Math.atan2(hx, hz)
          const ax = x + hx * 0.4
          const az = z + hz * 0.4
          position.array.set(
            [ax - hz * 0.9, 2.1, az + hx * 0.9, ax + hz * 0.9, 2.1, az - hx * 0.9],
            slot * 6,
          )
        }
        position.needsUpdate = true
      },
    }
  }, [count])
}

export function Headlamps({ lamps }: { lamps: ReturnType<typeof useHeadlamps> }) {
  return (
    <>
      <points
        geometry={lamps.geometry}
        material={lamps.points}
        frustumCulled={false}
        raycast={noRaycast}
      />
      {Array.from({ length: lamps.count }, (_, i) => (
        <group key={i} ref={(g) => void (lamps.groups[i] = g)} visible={false}>
          <mesh geometry={LAMP} material={lamps.lamp} position={[-0.9, 1.9, 0.15]} />
          <mesh geometry={LAMP} material={lamps.lamp} position={[0.9, 1.9, 0.15]} />
          <mesh
            geometry={BEAM}
            material={lamps.beam}
            position={[0, 1.9, 0.4]}
            frustumCulled={false}
            raycast={noRaycast}
          />
        </group>
      ))}
    </>
  )
}
