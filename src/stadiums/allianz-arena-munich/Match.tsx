import { useGLTF } from '@react-three/drei'
import { useFrame, useThree } from '@react-three/fiber'
import type CC from 'camera-controls'
import { useMemo, useRef } from 'react'
import {
  CanvasTexture,
  CylinderGeometry,
  Mesh,
  MeshStandardMaterial,
  type Object3D,
  SRGBColorSpace,
  Vector3,
} from 'three'
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js'
import { applaud } from '../../sound/engine'
import { useStadium } from '../../store/useStadium'
import { PlayerShadows } from '../shared/PlayerShadows'
import { six } from '../shared/six'
import { ATTEMPT, attempt, ball, dive, KICK, kickSpot, playerAt, striker, type V } from './play'
import { cloth, jointsOf, mat, SHIN, THIGH } from '../shared/figures'

/**
 * Eleven a side and the referee, using the footballer of scripts/blender/models.py. The group is turned half
 * round (as PlayerShadows expects), so the positions here are the world's with x and z negated.
 */
const FILE = `${import.meta.env.BASE_URL}models/footballer.glb`
useGLTF.preload(FILE, false, false)
const SCALE = 1.3
const GRASS = 0.03 // height of the pitch
const SOLE = 0.056 // from the ankle to the bottom of the boot, as in models.py
/**
 * A ball after the 2010 World Cup's Jabulani: white, with four curved triangles set like the corners of a
 * tetrahedron, each edged in black and gold. Painted here, so there is no picture to download.
 */
function jabulani() {
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 256
  const g = canvas.getContext('2d') as CanvasRenderingContext2D
  const img = g.createImageData(canvas.width, canvas.height)
  const corners = [
    [1, 1, 1],
    [1, -1, -1],
    [-1, 1, -1],
    [-1, -1, 1],
  ].map((c) => new Vector3(...c).normalize())
  const d = new Vector3()
  const side = new Vector3()
  const up = new Vector3()
  for (let y = 0; y < canvas.height; y++)
    for (let x = 0; x < canvas.width; x++) {
      // the way this pixel faces on a sphereGeometry
      const phi = (x / canvas.width) * Math.PI * 2
      const theta = (y / canvas.height) * Math.PI
      d.set(-Math.cos(phi) * Math.sin(theta), Math.cos(theta), Math.sin(phi) * Math.sin(theta))
      const c = corners.reduce((a, b) => (d.dot(b) > d.dot(a) ? b : a))
      const a = d.angleTo(c)
      side.set(0, 1, 0).cross(c).normalize()
      up.crossVectors(c, side)
      // 1 at the triangle's edge; the angle term swirls its three points
      const turn = 3 * Math.atan2(d.dot(up), d.dot(side)) + a * 4
      const r = a / (0.68 * (1 + 0.24 * Math.cos(turn)))
      const rgb =
        r > 1 || r < 0.34
          ? [244, 244, 240]
          : r > 0.72
            ? [22, 22, 26]
            : r > 0.6
              ? [201, 160, 60]
              : r > 0.5
                ? [214, 74, 38]
                : [38, 40, 46]
      img.data.set([...rgb, 255], (y * canvas.width + x) * 4)
    }
  g.putImageData(img, 0, 0)
  const map = new CanvasTexture(canvas)
  map.colorSpace = SRGBColorSpace
  map.anisotropy = 4
  return map
}
const BALL = new MeshStandardMaterial({ map: jabulani(), roughness: 0.4 })

interface Kit {
  /** collar, cuffs, hems and the number on the back */
  trim: string
  kit: string
  trousers: string
  socks: string
}
const RED: Kit = { trim: '#ffffff', kit: '#c8102e', trousers: '#a90f28', socks: '#c8102e' }
const WHITE: Kit = { trim: '#c8102e', kit: '#eef1f6', trousers: '#eef1f6', socks: '#eef1f6' }
const KEEPERS: Kit[] = [
  { trim: '#11321d', kit: '#2fae5a', trousers: '#2fae5a', socks: '#2fae5a' },
  { trim: '#222226', kit: '#f2c200', trousers: '#f2c200', socks: '#f2c200' },
]
const REF: Kit = { trim: '#f2f2f2', kit: '#17171a', trousers: '#17171a', socks: '#17171a' }
const HAIR = ['#2b1d12', '#5a3b1c', '#15110e', '#c8a25a']
const SKIN = ['#d9a06b', '#e8b78e', '#a86f45', '#c68a5c', '#7a4a2e']
const BOOTS = ['#16161b', '#f4f4f2', '#d7ff3a', '#16161b', '#ff5a1f']

// the number on the back: a strip curved to lie on the shirt (the back is towards -z)
const ARC = 0.62
const numberGeo = new CylinderGeometry(0.1625, 0.15, 0.17, 12, 1, true, Math.PI - ARC, 2 * ARC)
  .scale(1, 1, 0.76)
  .translate(0, 0.35, 0)
const numbers: Record<string, MeshStandardMaterial> = {}
function numberMat(no: number, colour: string) {
  return (numbers[no + colour] ??= (() => {
    const c = document.createElement('canvas')
    c.width = c.height = 128
    const g = c.getContext('2d') as CanvasRenderingContext2D
    g.fillStyle = colour
    g.font = 'bold 104px Arial, sans-serif'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText(String(no), 64, 70, 120)
    const map = new CanvasTexture(c)
    map.colorSpace = SRGBColorSpace
    return new MeshStandardMaterial({ map, alphaTest: 0.5, roughness: 0.8 })
  })())
}

/** Four outfield players a side in long sleeves, drawn afresh each visit; with the keeper that makes five. */
const LONG_SLEEVES = new Set(
  [0, 11].flatMap((first) =>
    Array.from({ length: 10 }, (_, k) => first + 1 + k)
      .sort(() => Math.random() - 0.5)
      .slice(0, 4),
  ),
)

function Person({ i, kit, trousers, socks, trim }: Kit & { i: number }) {
  // no two quite the same height
  const size = SCALE * (0.96 + ((i * 7) % 5) * 0.02)
  const { scene } = useGLTF(FILE, false, false)
  const { model, joint } = useMemo(() => {
    // the two keepers have their own model, with long sleeves and gloves
    const role = i === 0 || i === 11 ? 'keeper' : LONG_SLEEVES.has(i) ? 'sleeves' : 'fielder'
    const model = clone(scene.getObjectByName(role)!) // a copy with its own skeleton
    model.userData.person = true // PlayerShadows finds the players by this
    const wear: Record<string, string> = { kit, trousers, socks, trim }
    model.traverse((o) => {
      if (!(o as Mesh).isMesh) return
      const mesh = o as Mesh
      // the pieces of the skin are told apart by the names of their materials
      const part = (mesh.material as MeshStandardMaterial).name
      if (wear[part]) mesh.material = cloth(wear[part])
      else if (part === 'hair') mesh.material = mat(HAIR[i % HAIR.length])
      else if (part === 'skin') mesh.material = mat(SKIN[(i * 3) % SKIN.length])
      else if (part === 'boot') mesh.material = mat(BOOTS[i % BOOTS.length])
    })
    const joint = (name: string) => model.getObjectByName(`${role}_${name}`) as Object3D
    // 1 to 11 in each side; the referee wears none
    if (i < 22) joint('torso').add(new Mesh(numberGeo, numberMat((i % 11) + 1, trim)))
    return { model, joint }
  }, [scene, kit, trousers, socks, trim, i])
  const bones = useMemo(() => jointsOf(joint), [joint])
  const stride = useRef({ phase: i, x: 0, z: 0, speed: 0, yaw: 0 })
  useFrame((_, dt) => {
    const t = six.offset
    const [x, z] = playerAt(i, t, attempt)
    const s = stride.current
    const dx = x - s.x
    const dz = z - s.z
    s.x = x
    s.z = z
    // a jump (the first frame, or a long stall) is not a stride
    const moved = Math.hypot(dx, dz)
    const step = moved < 3 ? moved : 0
    s.speed += (step / Math.max(dt, 0.001) - s.speed) * Math.min(1, dt * 8)
    const run = Math.min(1, s.speed / 6)
    // longer steps the faster he goes; the planted foot must travel back exactly as far as the body goes on
    const reach = Math.min(0.75, 0.2 + s.speed * 0.09)
    s.phase += (step * Math.PI) / (2 * (THIGH + SHIN) * size * Math.sin(reach))
    const amount = Math.min(1, s.speed / 0.4)
    // look where you are going; standing, watch the ball
    const [bx, bz] = ball(t, attempt)
    const since = t - attempt.at
    const shooting =
      attempt.at >= 0 && i === attempt.shooter && since > KICK - 0.6 && since < KICK + 1.5
    const keep = dive(i, t, attempt)
    const [kx, kz] = keep ? kickSpot(attempt) : [0, 0]
    const yaw = keep
      ? keep.leap > 0 || since > KICK
        ? Math.atan2(0, -attempt.end) // square to the pitch while he dives
        : Math.atan2(kx - x, kz - z)
      : shooting
        ? Math.atan2(-x, attempt.end * 52.5 - z)
        : s.speed > 0.5
          ? Math.atan2(dx, dz)
          : Math.atan2(bx - x, bz - z)
    const turn = Math.atan2(Math.sin(yaw - s.yaw), Math.cos(yaw - s.yaw))
    s.yaw += turn * Math.min(1, dt * 10)
    const floor = GRASS + SOLE * size
    model.position.set(x, floor, z)
    model.rotation.set(0, s.yaw, 0, 'YXZ')
    const kick = shooting ? (since - KICK) / 0.25 : 9 // -1 backswing, 0 contact, 1 follow-through
    let height = 0
    for (const [k, [thigh, shin, foot]] of bones.legs.entries()) {
      const p = s.phase + k * Math.PI
      const stroke = (2 / Math.PI) * Math.asin(Math.sin(p)) // even back-and-forth
      let a = Math.asin(Math.sin(reach) * stroke) * amount
      // the knee folds only while the foot swings forward through the air
      let bend = 0.05 + Math.max(0, Math.cos(p)) * (0.5 + run) * amount
      if (k === 0 && kick > -2 && kick < 2) {
        a = Math.max(-0.8, Math.min(1.1, kick))
        bend = kick < 0 ? 1.4 : 0.15
      }
      thigh.rotation.x = -a
      shin.rotation.x = bend
      foot.rotation.x = a - bend
      // the kicking leg is off the ground, so it does not set the hip height
      if (k === 1 || kick <= -2 || kick >= 2)
        height = Math.max(height, THIGH * Math.cos(a) + SHIN * Math.cos(a - bend))
    }
    const swing = Math.sin(s.phase) * reach * amount
    bones.hips.position.y = height
    bones.torso.rotation.x = 0.04 + run * 0.2
    for (const [k, [arm, fore]] of bones.arms.entries()) {
      arm.rotation.set(k ? -swing : swing, 0, k ? 0.12 : -0.12)
      fore.rotation.x = -(0.2 + run)
    }
    if (!keep) return
    const { ready, leap, down } = keep
    // the ball goes to local +x, which is this side of the model as it faces the pitch
    const side = attempt.end > 0 ? -1 : 1
    const tilt = 1.35 * leap
    const stand = height * size
    // the hips fly out and fall; the body turns about them, so place the feet from where the hips are
    const hips =
      stand * (1 - 0.18 * ready) * (1 - down) + 0.28 * down + 0.3 * Math.sin(Math.PI * down) * leap
    model.position.set(x - Math.sin(tilt) * stand, floor + hips - Math.cos(tilt) * stand, z)
    model.rotation.z = -side * tilt
    for (const [k, [thigh, shin, foot]] of bones.legs.entries()) {
      // set low with bent knees; in the air one leg trails bent
      const bent = ready * 0.7 + leap * (k ? 0.15 : 0.9)
      thigh.rotation.x = -bent * 0.5
      shin.rotation.x = bent
      foot.rotation.x = -bent * 0.5
    }
    for (const [k, [arm, fore]] of bones.arms.entries()) {
      // hands out and ready, then both stretched past the head for the ball
      const out = (k ? 1 : -1) * (0.12 + ready * 0.5 + leap * 2.75)
      arm.rotation.set(-0.5 * ready, 0, out)
      fore.rotation.x = -(0.2 + ready * 0.8) * (1 - leap)
    }
  })
  return <primitive object={model} scale={size} />
}

function Ball() {
  const mesh = useRef<Mesh>(null)
  const controls = useThree((s) => s.controls) as unknown as CC | null
  const follow = useRef<{ eye: Vector3; look: Vector3; cheered: boolean } | null>(null)
  // runs before the players (mounted first), so they all read the same time in a frame
  useFrame(({ clock, camera }) => {
    const t = clock.elapsedTime
    six.offset = t
    const b = mesh.current
    if (!b) return
    if (six.asked) {
      // a goal at the end nearer the seat, scored by that side's striker
      const [, , z] = six.asked
      const end = z > 0 ? -1 : 1 // local z is the world's negated
      attempt.at = t
      attempt.end = end
      attempt.shooter = striker(end, t)
      six.asked = null
      follow.current = {
        eye: camera.position.clone(),
        look: follow.current?.look ?? controls?.getTarget(new Vector3()) ?? new Vector3(),
        cheered: false,
      }
    }
    b.position.set(...(ball(t, attempt) as V))
    b.rotation.x = t * 7
    const f = follow.current
    if (!f || !controls) return
    const since = t - attempt.at
    const seated = useStadium.getState().mode === 'seat' && camera.position.distanceTo(f.eye) < 1
    if (!seated || since > ATTEMPT) {
      follow.current = null
      attempt.at = -1
      useStadium.setState({ watching: false })
      if (seated) void controls.setLookAt(...f.eye.toArray(), ...f.look.toArray(), true)
      return
    }
    if (since > KICK + 1.3 && !f.cheered) {
      f.cheered = true
      applaud()
    }
    // the eyes follow the ball
    const look = b.getWorldPosition(new Vector3()).sub(f.eye).setLength(0.1).add(f.eye)
    void controls.setLookAt(...f.eye.toArray(), ...look.toArray(), true)
  })
  return (
    <mesh ref={mesh} material={BALL}>
      {/* a real ball at the players’ scale, resting on the grass */}
      <sphereGeometry args={[0.11 * SCALE, 32, 20]} />
    </mesh>
  )
}

export function Match() {
  return (
    <group rotation-y={Math.PI} userData={{ moving: true }}>
      <Ball />
      {Array.from({ length: 23 }, (_, i) => {
        const kit =
          i === 22 ? REF : i === 0 ? KEEPERS[0] : i === 11 ? KEEPERS[1] : i < 11 ? RED : WHITE
        return <Person key={i} i={i} {...kit} />
      })}
      <PlayerShadows night={false} />
    </group>
  )
}
