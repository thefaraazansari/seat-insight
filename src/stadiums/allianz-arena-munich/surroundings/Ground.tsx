import { useFrame } from '@react-three/fiber'
import { useMemo } from 'react'
import {
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  DoubleSide,
  Float32BufferAttribute,
  Quaternion,
  RepeatWrapping,
  Shape,
  ShapeGeometry,
  Sphere,
  SRGBColorSpace,
  Vector3,
} from 'three'
import { noRaycast } from '../../shared/Models'
import { turfGrain } from '../../shared/Pitch'
import { six } from '../../shared/six'
import { ptOnStand } from '../../current'
import { DEEP, GOAL_H, GOAL_W, makeNet, PROFILE, stepNet } from '../net'
import { attempt, ball } from '../play'

// a 68 x 105 m pitch, long axis on z, with a strip of grass beyond the lines
const HALF_W = 34
const HALF_L = 52.5
const MARGIN = 3
const PX = 10 // canvas pixels per metre

function pitchTexture() {
  const c = document.createElement('canvas')
  c.width = (HALF_W + MARGIN) * 2 * PX
  c.height = (HALF_L + MARGIN) * 2 * PX
  const g = c.getContext('2d')!
  const STRIPES = 18
  for (let i = 0; i < STRIPES; i++) {
    g.fillStyle = i % 2 ? '#2d8a39' : '#3fa04a'
    g.fillRect(0, (i * c.height) / STRIPES, c.width, c.height / STRIPES + 1)
  }
  g.translate(c.width / 2, c.height / 2)
  g.scale(PX, PX)
  g.strokeStyle = g.fillStyle = '#f4f6f0'
  g.lineWidth = 0.18
  g.strokeRect(-HALF_W, -HALF_L, HALF_W * 2, HALF_L * 2)
  const circle = (x: number, y: number, r: number, a0 = 0, a1 = Math.PI * 2) => {
    g.beginPath()
    g.arc(x, y, r, a0, a1)
    g.stroke()
  }
  const dot = (y: number) => {
    g.beginPath()
    g.arc(0, y, 0.25, 0, Math.PI * 2)
    g.fill()
  }
  g.beginPath()
  g.moveTo(-HALF_W, 0)
  g.lineTo(HALF_W, 0)
  g.stroke()
  circle(0, 0, 9.15)
  dot(0)
  const D = Math.acos(5.5 / 9.15) // where the penalty arc leaves the box
  for (const e of [-1, 1]) {
    const goal = e * HALF_L
    g.strokeRect(-20.16, Math.min(goal, goal - e * 16.5), 40.32, 16.5)
    g.strokeRect(-9.16, Math.min(goal, goal - e * 5.5), 18.32, 5.5)
    dot(goal - e * 11)
    const mid = (-e * Math.PI) / 2
    circle(0, goal - e * 11, 9.15, mid - D, mid + D)
    for (const x of [-HALF_W, HALF_W]) {
      const a = Math.atan2(-e, -Math.sign(x))
      circle(x, goal, 1, a - Math.PI / 4, a + Math.PI / 4)
    }
  }
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  t.anisotropy = 8
  return t
}

/** One 12 cm square of net: nylon cord along two edges and a knot where they meet. */
function netTexture() {
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const g = c.getContext('2d')!
  g.fillStyle = '#f2f4f7'
  g.fillRect(0, 0, 64, 7)
  g.fillRect(0, 0, 7, 64)
  g.beginPath()
  g.arc(4, 4, 7, 0, Math.PI * 2)
  g.fill()
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  t.wrapS = t.wrapT = RepeatWrapping
  t.repeat.set(1 / 0.12, 1 / 0.12)
  t.anisotropy = 8
  return t
}

/** The net, moved every frame by the cloth simulation in ../net.ts. */
function GoalNet({ e }: { e: number }) {
  const { net, geometry, cord } = useMemo(() => {
    const net = makeNet()
    const geometry = new BufferGeometry()
    geometry.setAttribute(
      'position',
      new BufferAttribute(new Float32Array(net.nodeOf.length * 3), 3),
    )
    geometry.setAttribute('uv', new Float32BufferAttribute(net.uv, 2))
    geometry.setIndex(net.index)
    geometry.boundingSphere = new Sphere(new Vector3(0, 1, 1), 5)
    return { net, geometry, cord: netTexture() }
  }, [])
  useFrame((_, dt) => {
    // the match is turned half round, and this goal lies d metres behind its own line
    const [x, y, z] = ball(six.offset, attempt)
    const d = e * -z - HALF_L
    stepNet(net, dt, d > -0.5 && d < DEEP + 1 ? [-x, y, d] : null, e)
    const p = geometry.attributes.position as BufferAttribute
    for (let i = 0; i < net.nodeOf.length; i++) {
      const k = 3 * net.nodeOf[i]
      p.setXYZ(i, net.pos[k], net.pos[k + 1], net.pos[k + 2])
    }
    p.needsUpdate = true
    geometry.computeVertexNormals()
  })
  return (
    <mesh geometry={geometry} scale-z={e} raycast={noRaycast}>
      <meshStandardMaterial
        map={cord}
        roughness={0.7}
        transparent
        side={DoubleSide}
        depthWrite={false}
      />
    </mesh>
  )
}

/** A white painted tube from one point to another. */
function Tube({ a, b, r }: { a: Vector3; b: Vector3; r: number }) {
  const dir = b.clone().sub(a)
  return (
    <mesh
      position={a.clone().add(b).multiplyScalar(0.5)}
      quaternion={new Quaternion().setFromUnitVectors(
        new Vector3(0, 1, 0),
        dir.clone().normalize(),
      )}
      raycast={noRaycast}
    >
      <cylinderGeometry args={[r, r, dir.length(), 10]} />
      <meshStandardMaterial color="#ffffff" roughness={0.25} metalness={0.4} />
    </mesh>
  )
}

/** Posts, crossbar, rear stanchions and net of one goal; `e` is the end of the pitch (-1 or 1). */
function Goal({ e }: { e: number }) {
  return (
    <group position-z={e * HALF_L}>
      {[-1, 1].map((s) => {
        const x = (s * GOAL_W) / 2
        const [top, knee, foot] = PROFILE.map(([d, y]) => new Vector3(x, y, e * d))
        return (
          <group key={s}>
            <Tube a={new Vector3(x, 0, 0)} b={top} r={0.07} />
            <Tube a={top} b={knee} r={0.025} />
            <Tube a={knee} b={foot} r={0.025} />
          </group>
        )
      })}
      <Tube
        a={new Vector3(-GOAL_W / 2, GOAL_H, 0)}
        b={new Vector3(GOAL_W / 2, GOAL_H, 0)}
        r={0.07}
      />
      <GoalNet e={e} />
    </group>
  )
}

export function Ground() {
  const pitch = useMemo(pitchTexture, [])
  // the run-off between the pitch and the front wall of the stands
  const apron = useMemo(() => {
    const ring = Array.from({ length: 144 }, (_, i) => ptOnStand(1.6, (i / 144) * Math.PI * 2))
    const s = new Shape()
    ring.forEach(([x, z], i) => (i ? s.lineTo(x, -z) : s.moveTo(x, -z)))
    return new ShapeGeometry(s).rotateX(-Math.PI / 2)
  }, [])
  return (
    <>
      <mesh geometry={apron} position-y={0.01} raycast={noRaycast}>
        <meshStandardMaterial ref={turfGrain} color="#2a7033" roughness={1} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position-y={0.03} raycast={noRaycast}>
        <planeGeometry args={[(HALF_W + MARGIN) * 2, (HALF_L + MARGIN) * 2]} />
        <meshStandardMaterial ref={turfGrain} map={pitch} roughness={1} />
      </mesh>
      <Goal e={-1} />
      <Goal e={1} />
    </>
  )
}
