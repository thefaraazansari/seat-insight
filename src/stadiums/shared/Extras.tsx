import { noRaycast } from './Models'
import { useModel } from './Models'
import { useFrame } from '@react-three/fiber'
import { useLayoutEffect, useMemo, useRef } from 'react'
import {
  AdditiveBlending,
  type BufferGeometry,
  BufferGeometry as Geometry,
  CanvasTexture,
  Float32BufferAttribute,
  InstancedBufferAttribute,
  type Group,
  type InstancedMesh,
  MeshBasicMaterial,
  Object3D,
  ShaderMaterial,
  SRGBColorSpace,
  Vector3,
} from 'three'
import { outerRadiusAt, stadium } from '../current'
import { live } from './Environment'
import { clockUniform, tourShot } from './surface'

/** Posts and lamp heads under the street lamp glows. `lamps` holds one point per lamp head. */
export function LampPosts({ lamps }: { lamps: BufferGeometry }) {
  const posts = useRef<InstancedMesh>(null)
  const heads = useRef<InstancedMesh>(null)
  const count = lamps.attributes.position.count
  useLayoutEffect(() => {
    const p = lamps.attributes.position
    const o = new Object3D()
    for (let i = 0; i < count; i++) {
      o.position.set(p.getX(i), p.getY(i) / 2, p.getZ(i))
      o.scale.set(1, p.getY(i), 1)
      o.updateMatrix()
      posts.current!.setMatrixAt(i, o.matrix)
      o.position.y = p.getY(i)
      o.scale.set(1, 1, 1)
      o.updateMatrix()
      heads.current!.setMatrixAt(i, o.matrix)
    }
    posts.current!.instanceMatrix.needsUpdate = heads.current!.instanceMatrix.needsUpdate = true
  }, [lamps, count])
  return (
    <group>
      <instancedMesh
        ref={posts}
        args={[undefined, undefined, count]}
        frustumCulled={false}
        raycast={noRaycast}
      >
        <cylinderGeometry args={[0.12, 0.18, 1, 5]} />
        <meshStandardMaterial color="#5a626e" roughness={0.6} metalness={0.3} />
      </instancedMesh>
      <instancedMesh
        ref={heads}
        args={[undefined, undefined, count]}
        frustumCulled={false}
        raycast={noRaycast}
      >
        <boxGeometry args={[0.9, 0.35, 0.9]} />
        <meshStandardMaterial color="#d9dde3" roughness={0.5} />
      </instancedMesh>
    </group>
  )
}

function signTexture(text: string) {
  const c = document.createElement('canvas')
  c.width = 1024
  c.height = 128
  const g = c.getContext('2d')!
  g.fillStyle = '#10366b'
  g.fillRect(0, 0, 1024, 128)
  g.fillStyle = '#fff'
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.font = '700 60px Montserrat, sans-serif'
  g.fillText(text.toUpperCase(), 512, 68, 980)
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  return t
}

/** Four named entrance arches on the concourse. */
export function Gates() {
  const arch = useModel('gate')
  const signs = useMemo(
    () =>
      [1, 2, 3, 4].map(
        (n) => new MeshBasicMaterial({ map: signTexture(`${stadium.name} · Gate ${n}`) }),
      ),
    [],
  )
  return (
    <group>
      {[45, 135, 225, 315].map((deg, i) => {
        const t = (deg * Math.PI) / 180
        const r = outerRadiusAt(t) + 7
        const x = r * Math.cos(t)
        const z = r * Math.sin(t)
        return (
          <group key={deg} position={[x, 0, z]} rotation-y={Math.atan2(x, z)}>
            {arch.map((p) => (
              <mesh key={p.uuid} geometry={p.geometry} material={p.material} raycast={noRaycast} />
            ))}
            <mesh position={[0, 8, 0.42]} material={signs[i]} raycast={noRaycast}>
              <planeGeometry args={[17.4, 2.1]} />
            </mesh>
          </group>
        )
      })}
    </group>
  )
}

/** A looping path that never visibly repeats: two waves of random reach, speed and start. */
function wander(reach: number) {
  const [a, b] = [0, 1].map((i) => ({
    size: reach * (i ? 0.35 : 0.65) * (0.6 + Math.random() * 0.4),
    speed: (0.08 + Math.random() * 0.1) * (i ? 2.3 : 1) * (Math.random() < 0.5 ? -1 : 1),
    phase: Math.random() * Math.PI * 2,
  }))
  return (t: number) =>
    a.size * Math.sin(t * a.speed + a.phase) + b.size * Math.sin(t * b.speed + b.phase)
}

/** A bird seen from above, nose towards +z: body, tail and two wings of two joints each. */
function birdParts(count: number) {
  // prettier-ignore
  const half = [
    // body and tail
    0, 0, 0.75, 0.16, 0, 0.1, 0, 0, -0.45, 0, 0, -0.45, 0.28, 0, -0.85, 0, 0, -0.7,
    // inner wing, out to the wrist at x = 0.9
    0.1, 0, 0.3, 0.9, 0, 0.2, 0.9, 0, -0.25, 0.1, 0, 0.3, 0.9, 0, -0.25, 0.1, 0, -0.2,
    // outer wing, swept back to the tip
    0.9, 0, 0.2, 1.8, 0, -0.35, 0.9, 0, -0.25,
  ]
  const points = [...half, ...half.map((v, i) => (i % 3 === 0 ? -v : v))]
  const wing = new Geometry().setAttribute('position', new Float32BufferAttribute(points, 3))
  // each bird's own place in the wing beat, and how fast it beats
  const beat = Array.from({ length: count }, () => [Math.random() * 6.3, 7 + Math.random() * 4])
  wing.setAttribute('flap', new InstancedBufferAttribute(new Float32Array(beat.flat()), 2))
  const time = { value: 0 }
  const material = new MeshBasicMaterial({ color: '#2b2f38', side: 2 })
  material.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = time
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 flap;\nuniform float uTime;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float s = abs(position.x);
        float at = uTime * flap.y + flap.x;
        // beat for a while, then glide
        float work = smoothstep(-0.5, 0.2, sin(uTime * 0.6 + flap.x * 3.0));
        float up = 0.14 + 0.75 * work * sin(at);
        float bend = 0.55 * work * cos(at); // the tip trails the arm
        transformed.y += min(s, 0.9) * sin(up) + max(s - 0.9, 0.0) * sin(up + bend);
        transformed.x = sign(position.x) * (min(s, 0.9) * cos(up) + max(s - 0.9, 0.0) * cos(up + bend));`,
      )
  }
  return { wing, material, time }
}

/** Small flocks roaming over the ground by day, each on its own random course. */
export function Birds({ count = 32, flocks = 5 }) {
  const mesh = useRef<InstancedMesh>(null)
  const dummy = useMemo(() => new Object3D(), [])
  const { wing, material, time } = useMemo(() => birdParts(count), [count])
  const { paths, birds } = useMemo(() => {
    const spread = (n: number) => (Math.random() - 0.5) * n
    return {
      paths: Array.from({ length: flocks }, () => ({
        x: wander(260),
        z: wander(260),
        y: wander(25),
        height: 75 + Math.random() * 45,
      })),
      birds: Array.from({ length: count }, (_, i) => ({
        flock: i % flocks,
        x: spread(34),
        y: spread(10),
        z: spread(34),
        lag: Math.random() * 1.5,
      })),
    }
  }, [count, flocks])
  useFrame(({ clock }) => {
    const m = mesh.current
    if (!m) return
    m.visible = live.flood < 0.6
    if (!m.visible) return
    time.value = clock.elapsedTime
    birds.forEach((bird, i) => {
      const path = paths[bird.flock]
      const t = clock.elapsedTime - bird.lag
      const x = path.x(t)
      const z = path.z(t)
      // drift about within the flock, and face the way the flock is heading
      dummy.position.set(
        x + bird.x + Math.sin(t * 1.6 + i) * 11,
        path.height + path.y(t) + bird.y + Math.sin(t * 1.3 + i * 3) * 6,
        z + bird.z + Math.cos(t * 1.4 + i * 2) * 11,
      )
      dummy.rotation.set(0, Math.atan2(path.x(t + 0.1) - x, path.z(t + 0.1) - z), 0)
      dummy.updateMatrix()
      m.setMatrixAt(i, dummy.matrix)
    })
    m.instanceMatrix.needsUpdate = true
  })
  return (
    <group userData={{ moving: true }}>
      <instancedMesh
        ref={mesh}
        args={[wing, material, count]}
        frustumCulled={false}
        raycast={noRaycast}
      />
    </group>
  )
}

const BURSTS = 8
const SPARKS = 140
const SHOT_SPARKS = 600

/**
 * Night fireworks around the ground: every shot picks its own place, height, size, colour and
 * timing. The whole motion runs on the graphics card.
 */
export function Fireworks() {
  const group = useRef<Group>(null)
  const { geometry, material } = useMemo(() => {
    const dir: number[] = []
    const burst: number[] = []
    for (let b = 0; b < BURSTS; b++) {
      for (let k = 0; k < SPARKS; k++) {
        const y = Math.random() * 2 - 1
        const th = Math.random() * Math.PI * 2
        const s = (0.55 + Math.random() * 0.45) * Math.sqrt(1 - y * y)
        dir.push(s * Math.cos(th), y * 0.9, s * Math.sin(th))
        burst.push(b)
      }
    }
    // one more, much fuller burst, numbered BURSTS: only the drone tour fires it
    for (let k = 0; k < SHOT_SPARKS; k++) {
      const v = new Vector3().randomDirection().multiplyScalar(0.55 + Math.random() * 0.45)
      dir.push(v.x, v.y, v.z)
      burst.push(BURSTS)
    }
    const geometry = new Geometry()
    // every spark is placed by the shader; `position` only sets how many there are
    for (const [name, data, size] of [
      ['position', new Array(dir.length).fill(0), 3],
      ['dir', dir, 3],
      ['burst', burst, 1],
    ] as const)
      geometry.setAttribute(name, new Float32BufferAttribute(data, size))
    const material = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      uniforms: { uClock: clockUniform, uShot: tourShot },
      vertexShader: `attribute vec3 dir; attribute float burst; uniform float uClock; uniform vec4 uShot; varying vec4 vC;
        float h(float n){ return fract(sin(n * 12.9898) * 43758.5453); }
        void main(){
          float period = 2.6 + h(burst + 0.5) * 3.5;
          float turn = uClock / period + h(burst + 7.0);
          float seed = floor(turn) * 17.0 + burst * 101.0; // new for every shot
          float t = clamp(fract(turn) * period / 2.2, 0.0, 1.0);
          float a = h(seed + 1.0) * 6.2832;
          float r = 110.0 + h(seed + 2.0) * 150.0;
          vec3 at = vec3(r * cos(a), 70.0 + h(seed + 3.0) * 90.0, r * sin(a));
          float spin = h(seed + 4.0) * 6.2832;
          vec3 d = vec3(cos(spin) * dir.x - sin(spin) * dir.z, dir.y, sin(spin) * dir.x + cos(spin) * dir.z);
          vec3 p = at + d * (18.0 + h(seed + 5.0) * 32.0) * (1.0 - pow(1.0 - t, 3.0)) - vec3(0.0, 16.0 * t * t, 0.0);
          vec3 tone = 0.62 + 0.38 * cos(6.2832 * (h(seed + 6.0) + vec3(0.0, 0.33, 0.67)));
          float fired = step(0.2, h(seed + 8.0)); // some turns stay dark, so the gaps vary too
          float big = 7.0;
          if (burst > ${BURSTS - 0.5}) {
            t = clamp((uClock - uShot.w) / 3.0, 0.0, 1.0);
            p = uShot.xyz + dir * 60.0 * (1.0 - pow(1.0 - t, 3.0)) - vec3(0.0, 16.0 * t * t, 0.0);
            tone = mix(vec3(1.0, 0.75, 0.25), vec3(1.0, 0.95, 0.8), h(dir.x));
            fired = step(0.0, uShot.w);
            big = 14.0; // the drone passes right between these
          }
          vC = vec4(tone, (1.0 - t * t) * fired);
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_PointSize = clamp(1400.0 / -mv.z, 1.5, big);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `varying vec4 vC;
        void main(){
          float d = length(gl_PointCoord - 0.5);
          gl_FragColor = vec4(vC.rgb, vC.a * smoothstep(0.5, 0.1, d));
        }`,
    })
    return { geometry, material }
  }, [])
  useFrame(() => {
    if (group.current) group.current.visible = live.flood > 0.8
  })
  return (
    <group ref={group}>
      <points geometry={geometry} material={material} frustumCulled={false} raycast={noRaycast} />
    </group>
  )
}
