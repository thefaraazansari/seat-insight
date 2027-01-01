import { noRaycast } from './Models'
import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import {
  AdditiveBlending,
  CanvasTexture,
  SRGBColorSpace,
  Color,
  DirectionalLight,
  Fog,
  HemisphereLight,
  MeshStandardMaterial,
  PointsMaterial,
  ShaderMaterial,
  SpotLight,
  MeshBasicMaterial,
  Vector3,
  BackSide,
  MathUtils,
  ConeGeometry,
  Mesh,
  PMREMGenerator,
  Scene,
  SphereGeometry,
} from 'three'
import { A, B, TOWERS as STADIUM_TOWERS } from '../current'
import { useModel } from './Models'
import { TIMES, type TimePreset } from '../../data/times'
import { useStadium } from '../../store/useStadium'
import { clockUniform, noise, surface } from './surface'

/** Smoothly animated scene values, shared by lights, sky, ground and UI-facing highlight colour. */
const mk = (p: TimePreset) => ({
  skyTop: new Color(p.skyTop),
  horizon: new Color(p.horizon),
  sunDir: new Vector3(...p.sunDir).normalize(),
  sunColor: new Color(p.sunColor),
  sunIntensity: p.sunIntensity,
  sunGlow: p.sunGlow,
  hemiSky: new Color(p.hemiSky),
  hemiGround: new Color(p.hemiGround),
  hemiIntensity: p.hemiIntensity,
  fog: new Color(p.fog),
  ground: new Color(p.ground),
  flood: p.flood,
  stars: p.stars,
  exposure: p.exposure,
  highlight: new Color(p.highlight),
})
export const live = mk(TIMES[useStadium.getState().time])

const skyMaterial = new ShaderMaterial({
  side: BackSide,
  depthWrite: false,
  fog: false,
  uniforms: {
    uTop: { value: live.skyTop },
    uHorizon: { value: live.horizon },
    uSunDir: { value: live.sunDir },
    uSunColor: { value: live.sunColor },
    uGlow: { value: live.sunGlow },
    uNoise: { value: noise },
    uClock: clockUniform,
    uCloud: { value: 1 },
    uLit: { value: new Color() },
    uShade: { value: new Color() },
  },
  vertexShader: `varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
  fragmentShader: `
    varying vec3 vP; uniform vec3 uTop,uHorizon,uSunDir,uSunColor,uLit,uShade; uniform float uGlow,uClock,uCloud; uniform sampler2D uNoise;
    float puff(vec2 uv){ return texture2D(uNoise, uv).r * 0.56 + texture2D(uNoise, uv * 2.7).r * 0.29 + texture2D(uNoise, uv * 7.3).r * 0.15; }
    void main(){
      float h = clamp(vP.y,0.0,1.0);
      vec3 c = mix(uHorizon,uTop,pow(h,0.5));
      float s = max(dot(normalize(vP),normalize(uSunDir)),0.0);
      c += uSunColor*(pow(s,6.0)*0.35 + pow(s,48.0)*0.6 + pow(s,900.0)*2.0)*max(uGlow,0.25);
      if(vP.y>0.01 && uCloud>0.0){
        // drifting clouds on a flat layer overhead, shaded by looking a step towards the sun
        vec2 uv = vP.xz/(vP.y+0.12)*0.11 + uClock*vec2(0.0035,0.0012);
        float d = puff(uv);
        float lit = clamp(0.5 + (d - puff(uv + normalize(uSunDir.xz)*0.015))*5.0, 0.0, 1.0);
        float cover = smoothstep(0.49,0.62,d) * smoothstep(0.01,0.1,vP.y) * uCloud;
        c = mix(c, mix(uShade,uLit,lit), cover*0.9);
      }
      if(vP.y<0.0) c = mix(uHorizon,uHorizon*0.6,clamp(-vP.y*4.0,0.0,1.0));
      gl_FragColor = vec4(c,1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
})

/** Sky-based lighting: the sky of the chosen time, blurred into an environment map for reflections and fill light. */
function useSkyLight(p: TimePreset) {
  const { gl, scene } = useThree()
  useEffect(() => {
    const t = mk(p)
    const material = skyMaterial.clone()
    material.uniforms = {
      uTop: { value: t.skyTop },
      uHorizon: { value: t.horizon },
      uSunDir: { value: t.sunDir },
      uSunColor: { value: t.sunColor },
      // no bright sun disc in the map: the directional light already is the sun
      uGlow: { value: 0 },
      uCloud: { value: 0 },
    }
    const sky = new Scene()
    const ball = new Mesh(new SphereGeometry(100, 32, 16), material)
    sky.add(ball)
    const pmrem = new PMREMGenerator(gl)
    const target = pmrem.fromScene(sky, 0.02)
    scene.environment = target.texture
    scene.environmentIntensity = 0.28
    pmrem.dispose()
    material.dispose()
    ball.geometry.dispose()
    return () => target.dispose()
  }, [gl, scene, p])
}

/** How far into the night it is, 0 by day to 1 once the floodlights are up. */
export const nightness = () => Math.min(1, Math.max(0, (live.flood - 0.1) / 0.5))

const starPositions = (() => {
  const a = new Float32Array(900 * 3)
  for (let i = 0; i < 900; i++) {
    const u = Math.random()
    const v = 0.05 + Math.random() * 0.95
    const th = u * Math.PI * 2
    const r = Math.sqrt(1 - v * v)
    a.set([Math.cos(th) * r * 800, v * 800, Math.sin(th) * r * 800], i * 3)
  }
  return a
})()

export const glowTexture = (() => {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const g = c.getContext('2d')!
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64)
  grad.addColorStop(0, 'rgba(255,248,225,1)')
  grad.addColorStop(0.25, 'rgba(255,240,200,0.55)')
  grad.addColorStop(1, 'rgba(255,230,180,0)')
  g.fillStyle = grad
  g.fillRect(0, 0, 128, 128)
  return new CanvasTexture(c)
})()

/** Floodlight masts: the stadium's own list when it has one, else a ring of six towers around the bowl. */
export const TOWERS: { x: number; z: number; h: number; style?: 'white' | 'roof'; rotY: number }[] =
  (
    STADIUM_TOWERS ??
    [30, 90, 150, 210, 270, 330].map((deg) => {
      const t = (deg * Math.PI) / 180
      return {
        x: (A + 42) * Math.cos(t),
        z: (B + 42) * Math.sin(t),
        h: 46,
        style: undefined as 'white' | 'roof' | undefined,
      }
    })
  ).map((t) => ({ ...t, rotY: Math.atan2(-t.x, -t.z) }))

const lampPanelTex = (() => {
  const c = document.createElement('canvas')
  c.width = 128
  c.height = 64
  const g = c.getContext('2d')!
  g.fillStyle = '#222'
  g.fillRect(0, 0, 128, 64)
  g.fillStyle = '#fff'
  for (let x = 0; x < 8; x++)
    for (let y = 0; y < 4; y++) {
      g.beginPath()
      g.arc(10 + x * 15.5, 10 + y * 15.5, 5, 0, 7)
      g.fill()
    }
  return new CanvasTexture(c)
})()

/** The lamp bank of a tall white tower: a dark frame holding a grid of bright lamps. */
const lampGridTex = (() => {
  const c = document.createElement('canvas')
  c.width = 128
  c.height = 128
  const g = c.getContext('2d')!
  g.fillStyle = '#3a3f48'
  g.fillRect(0, 0, 128, 128)
  for (let x = 0; x < 8; x++)
    for (let y = 0; y < 9; y++) {
      g.fillStyle = '#9aa1ad'
      g.fillRect(6 + x * 14.5, 5 + y * 13, 12, 11)
      g.fillStyle = '#ffffff'
      g.beginPath()
      g.arc(12 + x * 14.5, 10.5 + y * 13, 4.2, 0, 7)
      g.fill()
    }
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  return t
})()

export function Environment() {
  const time = useStadium((s) => s.time)
  const target = useMemo(() => mk(TIMES[time]), [time])
  const { scene, gl } = useThree()
  const hemi = useRef<HemisphereLight>(null)
  const sun = useRef<DirectionalLight>(null)
  const starMat = useRef<PointsMaterial>(null)
  const fog = useMemo(() => new Fog(live.fog, 650, 2400), [])
  scene.fog = fog
  useSkyLight(TIMES[time])
  const ground = useMemo(
    () => surface(new MeshStandardMaterial({ roughness: 1 }), { scale: 60, tint: 0.25, bump: 0.1 }),
    [],
  )

  useFrame((_, dt) => {
    const k = 1 - Math.exp(-dt * 2.2)
    live.skyTop.lerp(target.skyTop, k)
    live.horizon.lerp(target.horizon, k)
    live.sunDir.lerp(target.sunDir, k).normalize()
    live.sunColor.lerp(target.sunColor, k)
    live.hemiSky.lerp(target.hemiSky, k)
    live.hemiGround.lerp(target.hemiGround, k)
    live.fog.lerp(target.fog, k)
    live.ground.lerp(target.ground, k)
    live.highlight.lerp(target.highlight, k)
    live.sunIntensity = MathUtils.lerp(live.sunIntensity, target.sunIntensity, k)
    live.sunGlow = MathUtils.lerp(live.sunGlow, target.sunGlow, k)
    live.hemiIntensity = MathUtils.lerp(live.hemiIntensity, target.hemiIntensity, k)
    live.flood = MathUtils.lerp(live.flood, target.flood, k)
    live.stars = MathUtils.lerp(live.stars, target.stars, k)
    live.exposure = MathUtils.lerp(live.exposure, target.exposure, k)

    skyMaterial.uniforms.uGlow.value = live.sunGlow
    skyMaterial.uniforms.uLit.value
      .copy(live.sunColor)
      .multiplyScalar(Math.min(0.9, live.sunIntensity * 0.4))
      .lerp(live.hemiSky, 0.3)
    skyMaterial.uniforms.uShade.value
      .copy(live.horizon)
      .lerp(live.hemiSky, 0.4)
      .multiplyScalar(0.75)
    fog.color.copy(live.fog)
    gl.toneMappingExposure = live.exposure
    if (hemi.current) {
      hemi.current.color.copy(live.hemiSky)
      hemi.current.groundColor.copy(live.hemiGround)
      // by day the sky map gives part of the fill light; the night sky is too dark to
      hemi.current.intensity = live.hemiIntensity * (0.62 + 0.48 * live.flood) // the sky map now gives part of the fill light
    }
    if (sun.current) {
      sun.current.color.copy(live.sunColor)
      sun.current.intensity = live.sunIntensity
      sun.current.position.copy(live.sunDir).multiplyScalar(400)
    }
    if (starMat.current) starMat.current.opacity = live.stars
    ground.color.copy(live.ground)
    clockUniform.value += dt
    // haze is thickest when the sun is low
    fog.near = 650 - live.sunGlow * 220
  })

  return (
    <>
      <mesh material={skyMaterial} frustumCulled={false} renderOrder={-1}>
        <sphereGeometry args={[3600, 32, 16]} />
      </mesh>
      <points frustumCulled={false} scale={4}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[starPositions, 3]} />
        </bufferGeometry>
        <pointsMaterial
          ref={starMat}
          size={2}
          sizeAttenuation={false}
          transparent
          opacity={live.stars}
          depthWrite={false}
          fog={false}
          color="#fff"
        />
      </points>
      <hemisphereLight ref={hemi} />
      <directionalLight ref={sun} />
      <mesh renderOrder={-0.9} rotation-x={-Math.PI / 2} position-y={-0.2} material={ground}>
        <circleGeometry args={[4500, 48]} />
      </mesh>
      <Floodlights />
    </>
  )
}

/** Light shafts in the hazy air: a soft see-through cone from each lamp bank, strongest at night. */
const beamMaterial = new ShaderMaterial({
  transparent: true,
  depthWrite: false,
  blending: AdditiveBlending,
  uniforms: { uPower: { value: 0 } },
  vertexShader: `varying vec3 vN; varying vec3 vV; varying float vAlong;
    void main(){
      vAlong = 1.0 - uv.y;
      vec4 mv = modelViewMatrix*vec4(position,1.0);
      vN = normalMatrix*normal; vV = -mv.xyz;
      gl_Position = projectionMatrix*mv;
    }`,
  fragmentShader: `uniform float uPower; varying vec3 vN; varying vec3 vV; varying float vAlong;
    void main(){
      float soft = pow(abs(dot(normalize(vN), normalize(vV))), 2.0); // no hard outline
      float fade = smoothstep(0.0, 0.06, vAlong) * pow(1.0 - vAlong, 1.6);
      float near = smoothstep(15.0, 90.0, length(vV)); // never a wall of light in front of the camera
      gl_FragColor = vec4(vec3(1.0, 0.93, 0.78) * soft * fade * near * uPower, 1.0);
    }`,
})

/** One beam shape per tower, apex at the lamps and opening along +z. */
const beams = TOWERS.map((t) => {
  const reach = Math.hypot(t.x, t.z)
  const length = Math.hypot(reach, t.h) * 0.75
  return {
    tilt: Math.atan2(t.h, reach),
    geometry: new ConeGeometry(length * 0.22, length, 32, 1, true)
      .translate(0, -length / 2, 0)
      .rotateX(-Math.PI / 2),
  }
})

function Floodlights() {
  const mast = useModel('mast')
  const headWhite = useModel('headWhite')
  const headBank = useModel('headBank')
  const hide = useStadium((st) => st.mode === 'stand') // towers are out of the way in the stand view; their light stays
  const lights = useRef<(SpotLight | null)[]>([])
  const glows = useRef<(MeshBasicMaterial | null)[]>([])
  // only the face looking at the stadium carries the lamps; the back and sides are plain metal
  const panel = useMemo(
    () =>
      new MeshStandardMaterial({
        color: '#cfd5e0',
        emissive: '#fff2cf',
        emissiveMap: lampPanelTex,
      }),
    [],
  )
  const lamps = useMemo(
    () =>
      new MeshStandardMaterial({
        color: '#ffffff',
        map: lampGridTex,
        emissive: '#fff2cf',
        emissiveMap: lampGridTex,
        emissiveIntensity: 0.1,
      }),
    [],
  )
  const casing = useMemo(() => new MeshStandardMaterial({ color: '#6f7683', roughness: 0.7 }), [])
  const faces = useMemo(() => [casing, casing, casing, casing, panel, casing], [casing, panel])
  useFrame(() => {
    lights.current.forEach((l) => l && (l.intensity = live.flood * 1.05))
    const glow = Math.min(1, live.flood * 1.1 + live.sunGlow * 0.08)
    glows.current.forEach((g) => g && (g.opacity = glow))
    beamMaterial.uniforms.uPower.value = Math.max(0, live.flood - 0.2) * 0.45
    panel.emissiveIntensity = 0.15 + live.flood * 4
    lamps.emissiveIntensity = 0.1 + live.flood * 3
  })
  return (
    <>
      {TOWERS.map((t, i) => (
        <group key={i} position={[t.x, 0, t.z]} rotation-y={t.rotY}>
          <group visible={t.style !== 'roof'}>
            <group scale={[1, t.h, 1]} visible={!hide}>
              {mast.map((p) => (
                <mesh key={p.uuid} geometry={p.geometry} material={p.material} />
              ))}
            </group>
            {t.style === 'white' ? (
              // tall white pole carrying one big square bank of lamps, tilted slightly down towards the ground
              <group position={[0, t.h + 5, 0]} rotation-x={0.12} visible={!hide}>
                <group position-z={0.2}>
                  {headWhite.map((p) => (
                    <mesh key={p.uuid} geometry={p.geometry} material={p.material} />
                  ))}
                </group>
                <mesh
                  position={[0, 0, 0.3]}
                  material={[casing, casing, casing, casing, lamps, casing]}
                >
                  <boxGeometry args={[13.6, 13.2, 0.6]} />
                </mesh>
              </group>
            ) : (
              <group position-y={t.h + 2} visible={!hide}>
                <group position-z={0.2}>
                  {headBank.map((p) => (
                    <mesh key={p.uuid} geometry={p.geometry} material={p.material} />
                  ))}
                </group>
                <mesh position-z={0.4} material={faces}>
                  <boxGeometry args={[11, 6, 1]} />
                </mesh>
              </group>
            )}
            {/* glow is a one-sided plane facing the stadium, so nothing shines out of the back */}
            <mesh position={[0, t.h + (t.style === 'white' ? 5 : 2), 1.6]} visible={!hide}>
              <planeGeometry args={[38, 38]} />
              <meshBasicMaterial
                ref={(m) => void (glows.current[i] = m)}
                map={glowTexture}
                blending={AdditiveBlending}
                transparent
                depthWrite={false}
                opacity={0}
                fog={false}
              />
            </mesh>
            <mesh
              position={[0, t.h + (t.style === 'white' ? 5 : 2), 1.8]}
              rotation-x={beams[i].tilt}
              geometry={beams[i].geometry}
              material={beamMaterial}
              raycast={noRaycast}
              visible={!hide}
            />
          </group>
          <spotLight
            ref={(l) => void (lights.current[i] = l)}
            position={[0, t.h + 2, 1]}
            color="#fff3d6"
            angle={0.5}
            distance={300}
            penumbra={0.8}
            decay={0}
            intensity={0}
          />
        </group>
      ))}
    </>
  )
}
