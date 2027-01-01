import { useGLTF } from '@react-three/drei'
import { useFrame, useThree } from '@react-three/fiber'
import type CC from 'camera-controls'
import { useMemo, useRef } from 'react'
import {
  CylinderGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  type Object3D,
  Quaternion,
  SphereGeometry,
  Vector3,
} from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js'
import { applaud } from '../../sound/engine'
import { useStadium } from '../../store/useStadium'
import { A, B, PITCH_BEARING } from '../current'
import { PlayerShadows } from './PlayerShadows'
import { six } from './six'
import { cloth, jointsOf, mat, SHIN, THIGH } from './figures'

/**
 * People in the middle: the fielding side (yellow kit), two batsmen (medium blue kit), two umpires (black).
 * The skinned cricketer of scripts/blender/models.py, dressed for each role and posed here. One delivery plays in a loop: run up, bowl, hit, and
 * then the ball is fielded, caught, or goes for four or six.
 * Note: these people face +z, so the joints named L (at -x) are on their right-hand side.
 */
const SCALE = 1.3 // a little larger than life so they read from the overview camera
const YELLOW = '#f2c200'
const BLUE = '#2f6fd6'
const BLACK = '#17171a'
const FILE = `${import.meta.env.BASE_URL}models/players.glb`
useGLTF.preload(FILE, false, false)
const HAIR = ['#2b1d12', '#5a3b1c', '#15110e']
const SKIN = ['#d9a06b', '#c68a5c', '#a86f45', '#8a5636', '#e8b78e']
// the bat: a rounded blade under a wrapped handle
const BLADE = new RoundedBoxGeometry(0.11, 0.6, 0.045, 2, 0.018)
const GRIP = new CylinderGeometry(0.022, 0.019, 0.28, 10).translate(0, -0.01, 0)
const WILLOW = new MeshStandardMaterial({ color: '#e0bd7a', roughness: 0.5 })
const RUBBER = new MeshStandardMaterial({ color: '#2a2a2a', roughness: 0.8 })
const HELD = new SphereGeometry(0.063, 12, 10)
/** What each role puts on, of the pieces in the model. */
const GEAR = ['cap', 'brim', 'helmet', 'grille', 'padL', 'padR', 'gloveL', 'gloveR']
// no vertexColors: the sphere has no baked shading, and would draw black
const BALL = new MeshStandardMaterial({ color: '#f4f4f2', roughness: 0.8 })

type Role = 'fielder' | 'keeper' | 'bowler' | 'striker' | 'nonstriker' | 'umpire'
type Spot = [number, number]

const PADDED = ['padL', 'padR', 'gloveL', 'gloveR']
const WEARS: Record<Role, string[]> = {
  fielder: ['cap'],
  bowler: [],
  keeper: ['cap', ...PADDED],
  striker: ['helmet', 'grille', ...PADDED],
  nonstriker: ['helmet', 'grille', ...PADDED],
  umpire: ['cap', 'brim'],
}

/** Joint angles in radians: thighs and arms swing forward, knees and elbows bend. */
interface Pose {
  lean: number
  twist: number
  thighL: number
  thighR: number
  kneeL: number
  kneeR: number
  armL: number
  armR: number
  foreL: number
  foreR: number
  /** wrist angle of the bat */
  bat: number
  /** arms rolled inwards to bring the hands together */
  cup: number
}

const CUP = 0.24 // arms roll inwards so the hands meet

const stance = (lean: number, thigh: number, knee: number, arm: number, fore: number): Pose => ({
  lean,
  twist: 0,
  thighL: thigh,
  thighR: thigh,
  kneeL: knee,
  kneeR: knee,
  armL: arm,
  armR: arm,
  foreL: fore,
  foreR: fore,
  bat: 0,
  cup: 0,
})
const POSES: Record<Role, Pose> = {
  fielder: stance(0.2, 0.22, 0.4, 0.5, 0.7),
  keeper: stance(0.35, 1.0, 1.5, 0.9, 0.5),
  bowler: stance(0.1, 0.15, 0.3, 0.5, 0.5),
  striker: stance(0.3, 0.2, 0.36, 0.62, 0.1), // arms follow the bat, see grip()
  nonstriker: { ...stance(0.08, 0.05, 0.1, 0.12, 0.08), armR: 0.35, foreR: 0.6, bat: 0.91 },
  umpire: stance(0.03, 0.04, 0.08, 0.08, 0.1),
}

const LOOP = 8 // seconds for one delivery
const RELEASE = 3.35
/** How far the batter turns from facing the bowler. */
const SIDE_ON = -1.3
const HIT = 4.15
/** A requested six starts this long before the ball leaves the hand, while the controls fade away. */
const RUN_UP = 3

/**
 * The batter's swing: where the handle is and which way the blade points, in the space of the upper body
 * (+x is towards the bowler, +z out in front). Columns: time, grip x y z, blade x y z.
 */
const BAT = [
  [3, -0.06, 0.1, 0.3, -0.15, -1, 0.2], // stance
  [3.8, -0.28, 0.4, 0.2, -0.75, 0.65, -0.1], // backlift
  [4.15, -0.03, 0.13, 0.31, 0.1, -1, 0.3], // contact
  [4.55, 0.2, 0.55, 0.24, 0.6, 0.75, -0.2], // follow through
  [5.4, 0.2, 0.55, 0.24, 0.6, 0.75, -0.2],
  [6.3, -0.06, 0.1, 0.3, -0.15, -1, 0.2],
]
const UPPER = 0.3
const FORE = 0.29
const DOWN = new Vector3(0, -1, 0)

/** Poses the bat, then bends both arms so that each hand stays on the handle. */
function grip(t: number, bat: Object3D, arms: Object3D[][]) {
  const v = BAT[0].map((_, c) => (c ? at(t, ...BAT.map((k): Spot => [k[0], k[c]])) : 0))
  bat.position.set(v[1], v[2], v[3])
  bat.quaternion.setFromUnitVectors(DOWN, new Vector3(v[4], v[5], v[6]).normalize())
  for (const [i, [arm, fore]] of arms.entries()) {
    // a right-hander: the left hand (i = 1) on top of the handle, the right one below it
    const hand = new Vector3(0, i ? 0.08 : -0.04, 0)
      .applyQuaternion(bat.quaternion)
      .add(bat.position)
    const to = hand.sub(arm.position)
    const d = Math.min(to.length(), UPPER + FORE - 0.001)
    to.normalize()
    const bend = Math.acos((UPPER ** 2 + d ** 2 - FORE ** 2) / (2 * UPPER * d))
    // elbows point out and down
    const out = new Vector3(i ? 0.6 : -0.6, -1, -0.2)
    out.addScaledVector(to, -out.dot(to)).normalize()
    const elbow = to.clone().multiplyScalar(Math.cos(bend)).addScaledVector(out, Math.sin(bend))
    arm.quaternion.setFromUnitVectors(DOWN, elbow)
    const rest = to.multiplyScalar(d).addScaledVector(elbow, -UPPER).normalize()
    fore.quaternion.copy(arm.quaternion).invert()
    fore.quaternion.multiply(new Quaternion().setFromUnitVectors(DOWN, rest))
  }
}

/** Value at time t from [time, value] keys, easing between them and holding at both ends. */
function at(t: number, ...keys: Spot[]) {
  if (t <= keys[0][0]) return keys[0][1]
  for (let i = 1; i < keys.length; i++) {
    const [t1, v1] = keys[i]
    if (t > t1) continue
    const [t0, v0] = keys[i - 1]
    const u = (t - t0) / (t1 - t0)
    return v0 + (v1 - v0) * u * u * (3 - 2 * u)
  }
  return keys[keys.length - 1][1]
}

/** Legs and arms of someone running (amount 1) or walking (less); `ph` advances with distance. */
function run(p: Pose, ph: number, amount: number) {
  const s = Math.sin(ph)
  p.thighL = p.thighL * (1 - amount) + amount * s * 0.85
  p.thighR = p.thighR * (1 - amount) - amount * s * 0.85
  p.kneeL = p.kneeL * (1 - amount) + amount * (0.25 + Math.max(0, Math.cos(ph)) * 1.2)
  p.kneeR = p.kneeR * (1 - amount) + amount * (0.25 + Math.max(0, -Math.cos(ph)) * 1.2)
  p.armL = p.armL * (1 - amount) - amount * s
  p.armR = p.armR * (1 - amount) + amount * s
  p.foreL = p.foreR = p.foreL * (1 - amount) + amount * 1.2
}

const FIELDERS: Spot[] = [
  [3.2, 23], // first slip
  [5.4, 22], // second slip
  [26, 56], // third man
  [22, 9], // point
  [21, -12], // cover
  [9, -27], // mid-off
  [-10, -26], // mid-on
  [-24, -4], // mid-wicket
  [-18, 37], // fine leg
]
const STRIKER: Spot = [0.05, 9.1]
/** Where the bowler runs: to the left of the umpire, who stands in line with the stumps. */
const RUN_X = 1.2

type Outcome = 'field' | 'four' | 'six' | 'catch'
// one wicket in twelve balls
const OVER: Outcome[] = [
  'field',
  'four',
  'field',
  'six',
  'field',
  'four',
  'catch',
  'field',
  'six',
  'four',
  'field',
  'field',
]
const outcome = (loop: number) => (loop === six.loop ? 'six' : OVER[loop % OVER.length])
/** the pitch lies north-south and the bowling end is the opposite one; this turns it to the ground's own bearing */
const TURN = Math.PI - (PITCH_BEARING * Math.PI) / 180
const UP = new Vector3(0, 1, 0)
/** Which fielder the ball goes to, on balls that do not reach the boundary. */
const target = (loop: number) => [3, 4, 5, 6, 7][(loop * 3 + 1) % 5]

/** How a fielder ends up to take the ball: a standing catch, or bent down to gather it. */
const TAKE = {
  catch: { lean: 0.15, thigh: 0.35, knee: 0.6, arm: 1.1, fore: 0.9 },
  field: { lean: 0.8, thigh: 0.9, knee: 1.5, arm: 1.0, fore: 0.3 },
}

/** Where that fielder's hands are, in pitch space. */
function hands(i: number, how: keyof typeof TAKE): [number, number, number] {
  const k = TAKE[how]
  const [x, z] = FIELDERS[i]
  const yaw = Math.atan2(STRIKER[0] - x, STRIKER[1] - z)
  const upper = k.arm - k.lean
  const fore = k.arm + k.fore - k.lean
  const reach = Math.cos(CUP)
  const forward = 0.5 * Math.sin(k.lean) + reach * (0.3 * Math.sin(upper) + 0.29 * Math.sin(fore))
  const up =
    THIGH * Math.cos(k.thigh) +
    SHIN * Math.cos(k.thigh - k.knee) +
    0.5 * Math.cos(k.lean) -
    reach * (0.3 * Math.cos(upper) + 0.29 * Math.cos(fore))
  return [
    x + Math.sin(yaw) * forward * SCALE,
    0.11 + up * SCALE,
    z + Math.cos(yaw) * forward * SCALE,
  ]
}

/** Boundary shots: direction from the middle of the pitch (0 = behind the batter). */
const SHOTS = [1.3, -2.5, -1.4, 3.0, 2.3, -0.8]

/** The ball after the bat: [x, y, z] at u = 0..1 of its flight, and how long that flight takes. */
function flight(loop: number) {
  const kind = outcome(loop)
  const from = [0.05, 1.1, 8.5]
  let to: number[]
  let seconds = 1.3
  let loft = 0.3
  if (kind === 'catch' || kind === 'field') {
    to = hands(target(loop), kind)
    if (kind === 'catch') loft = 6
  } else {
    const a = SHOTS[loop % SHOTS.length]
    const r = kind === 'four' ? Math.min(A, B) * 0.94 : Math.min(A, B) + 9
    to = [Math.sin(a) * r, kind === 'four' ? 0.14 : 4, Math.cos(a) * r]
    seconds = kind === 'four' ? 1.7 : 2.4
    if (kind === 'six') loft = 24
  }
  if (loop === six.loop) {
    to = six.to
    seconds = 2.8
    loft = 12 // low enough to stay in sight under a stand's roof
  }
  return {
    seconds,
    at: (u: number): [number, number, number] => [
      from[0] + (to[0] - from[0]) * u,
      from[1] + (to[1] - from[1]) * u + loft * 4 * u * (1 - u),
      from[2] + (to[2] - from[2]) * u,
    ],
  }
}

/** Pose, position and heading of one player at time t of loop number `loop`. */
function act(role: Role, t: number, loop: number, home: Spot, mine: number) {
  const p = { ...POSES[role] }
  let [x, z] = home
  let turn = 0
  if (role === 'bowler') {
    z = at(t, [0, -22], [3, -10.2], [3.7, -8.6], [4.5, -8.2], [7.6, -22])
    turn = at(t, [4.4, 0], [4.9, Math.PI], [7.4, Math.PI], [7.9, 0])
    const amount = at(t, [2.7, 1], [3.1, 0], [4.7, 0], [5.1, 0.45], [7.3, 0.45], [7.7, 0], [7.9, 1])
    run(p, z * 2.4, amount)
    if (t > 2.6 && t < 4.6) {
      // the bowling arm goes back, over the top and down in front; the other one leads and pulls through
      p.armL = at(t, [2.6, p.armL], [3, 0.5], [RELEASE, -Math.PI], [3.75, -5.4], [4.6, -6])
      p.armR = at(t, [2.6, p.armR], [3.1, 2.6], [3.65, 0.2], [4.6, 0.4])
      p.foreL = at(t, [2.6, p.foreL], [3, 0.1], [4.6, 0.3])
      p.thighR = at(t, [2.9, p.thighR], [3.2, 0.7], [4.2, 0.2])
      p.kneeR = at(t, [2.9, p.kneeR], [3.2, 0.15], [4.2, 0.3])
    }
    p.lean = at(t, [3, 0.1], [3.6, 0.65], [4.6, 0.1])
  } else if (role === 'striker') {
    turn = SIDE_ON
    p.twist = at(t, [3, 0], [3.8, -0.3], [4.55, 0.5], [5.4, 0.5], [6.3, 0])
    p.thighL = at(t, [3.7, 0.2], [HIT, 0.4], [5.4, 0.4], [6.3, 0.2])
  } else if (role === 'keeper') {
    const low = at(t, [3.5, 1], [HIT, 0.5], [5.2, 0.5], [6.2, 1])
    p.thighL = p.thighR = p.thighL * low
    p.kneeL = p.kneeR = p.kneeL * low
    p.lean *= low
  } else if (role === 'nonstriker') {
    z = home[1] + at(t, [3.4, 0], [5, 2.6], [5.8, 2.6], [7.8, 0])
    const amount = at(
      t,
      [3.3, 0],
      [3.6, 0.6],
      [4.8, 0.6],
      [5.1, 0],
      [5.9, 0],
      [6.2, 0.4],
      [7.5, 0.4],
      [7.8, 0],
    )
    run(p, z * 3, amount)
    p.foreR = 0.6
  } else if (role === 'fielder' && mine === target(loop)) {
    const kind = outcome(loop)
    if (kind === 'catch' || kind === 'field') {
      // hands are in place before the ball arrives, and hold it for a moment
      const k = TAKE[kind]
      const c = at(t, [4.5, 0], [5.3, 1], [7.1, 1], [7.7, 0])
      const mix = (v: number, to: number) => v + (to - v) * c
      p.lean = mix(p.lean, k.lean)
      p.thighL = p.thighR = mix(p.thighL, k.thigh)
      p.kneeL = p.kneeR = mix(p.kneeL, k.knee)
      p.armL = p.armR = mix(p.armL, k.arm)
      p.foreL = p.foreR = mix(p.foreL, k.fore)
      p.cup = CUP * c
    }
  }
  return { p, x, z, turn }
}

function Ball() {
  const ball = useRef<Mesh>(null)
  const controls = useThree((s) => s.controls) as unknown as CC | null
  /** where the viewer was looking before following a six, and whether the crowd has applauded it */
  const follow = useRef<{ eye: Vector3; look: Vector3; cheered: boolean } | null>(null)
  useFrame(({ clock, camera }) => {
    const b = ball.current
    if (!b) return
    if (six.asked) {
      const now = clock.elapsedTime + six.offset
      six.loop = Math.floor(now / LOOP) + 1
      six.offset += six.loop * LOOP + RELEASE - RUN_UP - now
      // aimed just under the eyes; it carries on past them
      const [x, y, z] = six.asked
      const to = new Vector3(x, y - 0.1, z).applyAxisAngle(UP, -TURN)
      six.to = [to.x, to.y, to.z]
      six.asked = null
      follow.current = {
        eye: camera.position.clone(),
        look: follow.current?.look ?? controls?.getTarget(new Vector3()) ?? new Vector3(),
        cheered: false,
      }
      // face the pitch for the run-up and the shot
      const pitch = new Vector3(0, 1, 0).sub(camera.position).setLength(0.1).add(camera.position)
      void controls?.setLookAt(...camera.position.toArray(), ...pitch.toArray(), true)
    }
    const time = clock.elapsedTime + six.offset
    const loop = Math.floor(time / LOOP)
    const t = time % LOOP
    // the requested six is not stopped at its target (u = 1), it flies on a little way behind the viewer
    const wanted = loop === six.loop
    b.visible = t > RELEASE && t < (wanted ? 7.35 : 7.1)
    if (t < HIT) {
      // out of the right hand, one bounce, up to the bat
      const u = (t - RELEASE) / (HIT - RELEASE)
      const y = u < 0.6 ? 2.6 - 2.5 * (u / 0.6) ** 2 : 0.1 + 2.5 * (u - 0.6)
      const from = RUN_X - 0.28
      b.position.set(from + (0.05 - from) * u, y, -9.3 + 17.8 * u)
    } else {
      const shot = flight(loop)
      b.position.set(...shot.at(Math.min(wanted ? 1.15 : 1, (t - HIT) / shot.seconds)))
    }
    const f = follow.current
    if (!f || !controls) return
    // the viewer's eyes follow the ball, then go back to where they were
    const seated = useStadium.getState().mode === 'seat' && camera.position.distanceTo(f.eye) < 1
    if (!seated || loop !== six.loop || t > 7.4) {
      follow.current = null
      useStadium.setState({ watching: false })
      if (seated) void controls.setLookAt(...f.eye.toArray(), ...f.look.toArray(), true)
      return
    }
    if (t > HIT + 2.8 && !f.cheered) {
      f.cheered = true
      applaud()
    }
    if (t < HIT) return // the eyes leave the pitch only once the ball is hit
    const ahead = b.getWorldPosition(new Vector3()).sub(f.eye)
    // hold the gaze for the last few metres, or the view would spin round as the ball goes past
    if (ahead.length() < 8 || t > HIT + 2.6) return
    const look = ahead.setLength(0.1).add(f.eye)
    void controls.setLookAt(...f.eye.toArray(), ...look.toArray(), false)
  })
  return (
    <mesh ref={ball} material={BALL} visible={false}>
      <sphereGeometry args={[0.126, 10, 8]} />
    </mesh>
  )
}

interface PersonProps {
  /** ground position (x east, z south) */
  home: Spot
  /** point to face (x, z) */
  look: Spot
  kit: string
  /** hat colour; defaults to the kit */
  hat?: string
  trousers?: string
  role?: Role
  /** place in FIELDERS */
  index?: number
}

function Person({
  home,
  look,
  kit,
  hat = kit,
  trousers = kit,
  role = 'fielder',
  index = -1,
}: PersonProps) {
  const yaw = Math.atan2(look[0] - home[0], look[1] - home[1]) // local +z faces the look point
  const { scene } = useGLTF(FILE, false, false)
  // tells one player from the next: skin, hair and height
  const who = index >= 0 ? index : 9 + Math.abs(Math.round(home[0] + home[1]))
  const size = SCALE * (0.97 + (who % 4) * 0.02)
  const { model, joint, bat, held } = useMemo(() => {
    const model = clone(scene.getObjectByName('cricketer')!) // a copy with its own skeleton
    model.userData.person = true // PlayerShadows finds the players by this
    for (const name of GEAR)
      if (!WEARS[role].includes(name))
        model.getObjectByName(`cricketer_${name}`)?.removeFromParent()
    const skin = mat(SKIN[(who * 3) % SKIN.length])
    const wear: Record<string, MeshStandardMaterial> = {
      kit: cloth(kit),
      trousers: cloth(trousers),
      trim: cloth(role === 'umpire' ? '#f2f2f2' : kit === YELLOW ? '#0d5c3a' : '#ff9933'),
      hat: mat(hat),
      skin,
      hair: mat(HAIR[who % HAIR.length]),
      boot: mat(role === 'umpire' ? '#16161b' : '#f4f4f2'),
    }
    model.traverse((o) => {
      if (!(o as Mesh).isMesh) return
      const mesh = o as Mesh
      // the pieces are told apart by the names of their materials
      const part = (mesh.material as MeshStandardMaterial).name
      if (wear[part]) mesh.material = wear[part]
    })
    const joint = (name: string) => model.getObjectByName(`cricketer_${name}`) as Object3D
    let bat: Group | undefined
    if (role === 'striker' || role === 'nonstriker') {
      bat = new Group()
      const blade = new Mesh(BLADE, WILLOW)
      blade.position.y = -0.45
      bat.add(blade, new Mesh(GRIP, RUBBER))
      // on strike both hands hold it, so it hangs from the upper body; else it stays in one hand
      if (role === 'striker') joint('torso').add(bat)
      else {
        bat.position.set(0, -0.29, 0)
        joint('foreR').add(bat)
      }
    }
    let held: Mesh | undefined
    if (role === 'bowler') {
      // the joint named L is on the right-hand side of someone facing +z
      held = new Mesh(HELD, BALL)
      held.position.set(0, -0.35, 0.02)
      joint('foreL').add(held)
    }
    return { model, joint, bat, held }
  }, [scene, role, kit, hat, trousers, who])
  const bones = useMemo(() => jointsOf(joint), [joint])
  const seed = home[0] * 7 + home[1]
  useFrame(({ clock }) => {
    const time = clock.elapsedTime + six.offset
    const t = time % LOOP
    const { p, x, z, turn } = act(role, t, Math.floor(time / LOOP), home, index)
    model.position.set(x, 0.04 + 0.056 * size, z) // the boot's sole is 0.056 below the ankle
    model.rotation.y = yaw + turn
    let height = 0
    for (const [i, [thigh, shin, foot]] of bones.legs.entries()) {
      const [a, k] = i ? [p.thighR, p.kneeR] : [p.thighL, p.kneeL]
      thigh.rotation.x = -a
      shin.rotation.x = k
      foot.rotation.x = a - k
      height = Math.max(height, THIGH * Math.cos(a) + SHIN * Math.cos(a - k))
    }
    bones.hips.position.y = height // feet stay on the ground whatever the legs do
    bones.torso.rotation.set(p.lean + Math.sin(time * 1.6 + seed) * 0.015, p.twist, 0)
    // a side-on batter still looks at the bowler
    const gaze = role === 'striker' ? -SIDE_ON : Math.sin(time * 0.6 + seed) * 0.25
    bones.head.rotation.y = gaze - p.twist
    for (const [i, [arm, fore]] of bones.arms.entries()) {
      if (role === 'striker') break
      const side = i ? 1 : -1
      const roll = p.cup ? -side * p.cup : side * 0.1
      arm.rotation.set(-(i ? p.armR : p.armL), 0, roll)
      fore.rotation.x = -(i ? p.foreR : p.foreL)
    }
    // feet apart for the batter
    if (role === 'striker')
      for (const [i, [thigh]] of bones.legs.entries()) thigh.rotation.z = i ? 0.13 : -0.13
    if (role === 'striker') grip(t, bat!, bones.arms)
    else if (bat) bat.rotation.set(p.bat, 0, 0)
    if (held) held.visible = t < RELEASE || t > 7.1
  })
  return <primitive object={model} scale={size} />
}

export function Players() {
  return (
    <group rotation-y={TURN} userData={{ moving: true }}>
      {FIELDERS.map((p, i) => (
        <Person key={i} index={i} home={p} look={STRIKER} kit={YELLOW} />
      ))}
      <Person home={[RUN_X, -9.5]} look={STRIKER} kit={YELLOW} role="bowler" />
      <Person home={[0.3, 21.6]} look={STRIKER} kit={YELLOW} role="keeper" />
      <Person home={[STRIKER[0] - 0.6, STRIKER[1]]} look={[-0.6, -10]} kit={BLUE} role="striker" />
      <Person home={[-2.3, -9.4]} look={[0, 10]} kit={BLUE} role="nonstriker" />
      <Person
        home={[0, -12.6]}
        look={STRIKER}
        kit={BLACK}
        hat={BLACK}
        trousers={BLACK}
        role="umpire"
      />
      <Person
        home={[-14, 9.5]}
        look={[0, 9.5]}
        kit={BLACK}
        hat={BLACK}
        trousers={BLACK}
        role="umpire"
      />
      <Ball />
      <PlayerShadows />
    </group>
  )
}
