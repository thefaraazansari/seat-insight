import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import {
  AddEquation,
  BufferGeometry,
  Color,
  CustomBlending,
  DoubleSide,
  InstancedBufferGeometry,
  type Group,
  type Material,
  Mesh,
  MeshBasicMaterial,
  type Object3D,
  OneFactor,
  OrthographicCamera,
  Scene,
  ShaderMaterial,
  SkinnedMesh,
  Vector3,
  Vector4,
  WebGLRenderTarget,
} from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { live, TOWERS } from './Environment'
import { noRaycast } from './Models'

const HALF = 80 // metres each way from the middle that shadows are drawn in: any ground and its players
const SIZE = 1024 // of the shadow picture, so about 16 cm to a pixel; the blur hides the steps

const LIGHTS = 8 // the most floodlight towers drawn for

/** How to flatten a player onto the ground: one instance of the mesh for each light. */
const light = {
  uSun: { value: new Vector3() },
  uTowers: { value: Array.from({ length: LIGHTS }, () => new Vector3(0, 0, 50)) }, // x, z, height
  uFlood: { value: 0 },
}

/**
 * The player's own mesh, posed by its own bones, pressed flat along the light and drawn as a solid shape straight
 * into the top-down shadow picture.
 */
function flatMaterial() {
  const m = new MeshBasicMaterial({
    side: DoubleSide,
    depthTest: false,
    depthWrite: false,
    blending: CustomBlending,
    blendEquation: AddEquation,
    blendSrc: OneFactor,
    blendDst: OneFactor,
  })
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, light)
    const head = `uniform vec3 uSun; uniform vec3 uTowers[${LIGHTS}]; uniform float uFlood; varying vec4 vMask;`
    shader.vertexShader = `${head}\n${shader.vertexShader}`.replace(
      '#include <project_vertex>',
      `vec4 w = modelMatrix * vec4(transformed, 1.0);
      float h = max(w.y, 0.0);
      if (uFlood > 0.5) {
        vec3 tower = uTowers[gl_InstanceID];
        vec2 away = w.xz - tower.xy;
        float far = max(length(away), 0.001);
        w.xz += away / far * h * clamp(far / tower.z, 0.7, 2.4);
      } else {
        float flat_ = max(length(uSun.xz), 0.001);
        w.xz -= uSun.xz / flat_ * h * min(5.0, flat_ / max(uSun.y, 0.01));
      }
      // each light draws into its own colour channel
      // shortcut: four channels, so a fifth and sixth tower share the first two; they stand far apart
      vMask = vec4(equal(ivec4(gl_InstanceID % 4), ivec4(0, 1, 2, 3)));
      gl_Position = vec4(w.x / ${HALF}.0, w.z / ${HALF}.0, 0.0, 1.0);`,
    )
    shader.fragmentShader = `varying vec4 vMask;\n${shader.fragmentShader}`.replace(
      '#include <dithering_fragment>',
      'gl_FragColor = vMask;',
    )
  }
  return m
}

/** The parts of a shape that a shadow needs, as one, drawable once per light. */
function instanced(parts: BufferGeometry[]) {
  const names = parts[0].attributes.skinIndex
    ? ['position', 'skinIndex', 'skinWeight']
    : ['position']
  const bare = parts.map((g) => {
    const b = new BufferGeometry().setIndex(g.index)
    for (const n of names) b.setAttribute(n, g.attributes[n])
    return b
  })
  const merged = bare.length > 1 ? mergeGeometries(bare) : bare[0]
  const out = new InstancedBufferGeometry().setIndex(merged.index)
  for (const n of names) out.setAttribute(n, merged.attributes[n])
  return out
}

/** Lays the shadow picture on the grass, blurred, each light's share darkening what is left. */
function groundMaterial(map: WebGLRenderTarget) {
  return new ShaderMaterial({
    uniforms: {
      uMap: { value: map.texture },
      uOpacity: { value: new Vector4() },
      uBlur: { value: 0 },
    },
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    vertexShader: `varying vec2 vUv;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vUv = w.xz / ${2 * HALF}.0 + 0.5;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: `uniform sampler2D uMap; uniform vec4 uOpacity; uniform float uBlur;
      varying vec2 vUv;
      void main() {
        vec4 c = texture2D(uMap, vUv) * 2.0;
        float r = uBlur / ${2 * HALF}.0;
        for (int i = 0; i < 12; i++) {
          float a = float(i) * 0.5236;
          float far = i - i / 2 * 2 == 0 ? r : r * 0.5;
          c += texture2D(uMap, vUv + vec2(cos(a), sin(a)) * far);
        }
        vec4 left = 1.0 - min(c / 14.0, 1.0) * uOpacity;
        float dark = 1.0 - left.r * left.g * left.b * left.a;
        if (dark < 0.004) discard;
        gl_FragColor = vec4(0.0, 0.0, 0.0, dark);
      }`,
  })
}

/**
 * Shadows under the players that take their poses: one from the sun, or one from each floodlight tower once they
 * are on. The players are the siblings marked `userData.person`, and they are posed before this runs.
 */
export function PlayerShadows({ night = true }: { night?: boolean }) {
  const ground = useRef<Mesh>(null)
  const gl = useThree((s) => s.gl)
  const kit = useMemo(() => {
    const target = new WebGLRenderTarget(SIZE, SIZE, { depthBuffer: false, samples: 4 })
    const scene = new Scene()
    scene.matrixWorldAutoUpdate = false // each copy takes its player's matrix
    return {
      target,
      scene,
      camera: new OrthographicCamera(), // unused by the shader, but render() asks for one
      flat: flatMaterial(),
      ground: groundMaterial(target),
      copies: new Map<Object3D, { source: Mesh; copy: Mesh }>(),
      shapes: new Map<string, InstancedBufferGeometry>(), // shared by players of the same build
      clear: new Color(),
    }
  }, [])
  useEffect(
    () => () => {
      kit.target.dispose()
      kit.flat.dispose()
      kit.ground.dispose()
      for (const g of kit.shapes.values()) g.dispose()
    },
    [kit],
  )

  useFrame(() => {
    const plane = ground.current
    const group = plane?.parent as Group | null
    if (!plane || !group) return
    const { scene, copies } = kit
    // each player's skinned pieces as one shape on their own bones, and a copy of each rigid piece (bat, ball)
    const present = new Set<Object3D>()
    const add = (key: Object3D, sources: Mesh[]) => {
      present.add(key)
      let entry = copies.get(key)
      if (!entry) {
        const source = sources[0]
        const id = sources.map((m) => m.geometry.uuid).join()
        let shape = kit.shapes.get(id)
        if (!shape) {
          shape = instanced(sources.map((m) => m.geometry))
          kit.shapes.set(id, shape)
        }
        let copy: Mesh
        if ((source as SkinnedMesh).isSkinnedMesh) {
          const skin = source as SkinnedMesh
          const posed = new SkinnedMesh(shape, kit.flat)
          posed.bindMode = 'detached'
          posed.bind(skin.skeleton, skin.bindMatrix)
          copy = posed
        } else copy = new Mesh(shape, kit.flat)
        copy.frustumCulled = false
        scene.add(copy)
        entry = { source, copy }
        copies.set(key, entry)
      }
      const { source, copy } = entry
      copy.matrixWorld.copy(source.matrixWorld)
      if ((copy as SkinnedMesh).isSkinnedMesh)
        (copy as SkinnedMesh).bindMatrixInverse.copy((source as SkinnedMesh).bindMatrixInverse)
      copy.visible = source.visible
    }
    for (const person of group.children) {
      if (!person.userData.person) continue
      person.updateMatrixWorld(true)
      const skins: Mesh[] = []
      person.traverse((o) => {
        const m = o as Mesh
        // cut-out pieces (shirt numbers) lie on the body and would only add their square
        if (!m.isMesh || (m.material as Material).alphaTest) return
        if ((m as SkinnedMesh).isSkinnedMesh) skins.push(m)
        else add(m, [m])
      })
      if (skins.length) add(person, skins)
    }
    for (const [key, { copy }] of copies)
      if (!present.has(key)) {
        scene.remove(copy)
        copies.delete(key)
      }

    const flood = live.flood >= 0.5
    const u = kit.ground.uniforms
    // floodlights are wide banks of lamps, so their shadows are softer
    u.uBlur.value = flood ? 0.28 : 0.07
    const o = u.uOpacity.value as Vector4
    if (flood) o.setScalar(night ? 0.11 * live.flood : 0)
    else o.set(0.42 * (1 - live.flood), 0, 0, 0)
    plane.visible = o.x > 0.001
    if (!plane.visible) return

    const before = gl.getRenderTarget()
    const alpha = gl.getClearAlpha()
    const autoClear = gl.autoClear
    gl.getClearColor(kit.clear)
    gl.setRenderTarget(kit.target)
    gl.setClearColor(0x000000, 0)
    gl.clear(true, false, false)
    gl.autoClear = false
    light.uFlood.value = flood ? 1 : 0
    light.uSun.value.copy(live.sunDir)
    TOWERS.slice(0, LIGHTS).forEach((t, i) => light.uTowers.value[i].set(t.x, t.z, t.h))
    const lights = flood ? Math.min(TOWERS.length, LIGHTS) : 1
    for (const g of kit.shapes.values()) g.instanceCount = lights
    gl.render(scene, kit.camera)
    gl.autoClear = autoClear
    gl.setRenderTarget(before)
    gl.setClearColor(kit.clear, alpha)
  })

  return (
    <mesh
      ref={ground}
      position-y={0.06}
      rotation-x={-Math.PI / 2}
      material={kit.ground}
      raycast={noRaycast}
      frustumCulled={false}
    >
      <planeGeometry args={[2 * HALF, 2 * HALF]} />
    </mesh>
  )
}
