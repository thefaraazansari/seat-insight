import {
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  type MeshStandardMaterial,
  RepeatWrapping,
  Vector4,
} from 'three'

/** Seconds, shared by every flowing surface. Environment advances it. */
export const clockUniform = { value: 0 }

/** The rocket the drone tour flies through: where it bursts, and the clock time it was fired (-1: not fired). */
export const tourShot = { value: new Vector4(0, 0, 0, -1) }

/** Tileable noise: R = height, G and B = its slope across and down (0.5 is flat). */
export const noise = (() => {
  const N = 256
  const h = new Float32Array(N * N)
  for (let cells = 8, amp = 0.5; cells <= 64; cells *= 2, amp /= 2) {
    const grid = Array.from({ length: cells * cells }, Math.random)
    const at = (x: number, y: number) => grid[(y % cells) * cells + (x % cells)]
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        const gx = (x / N) * cells
        const gy = (y / N) * cells
        const x0 = Math.floor(gx)
        const y0 = Math.floor(gy)
        const sx = (gx - x0) ** 2 * (3 - 2 * (gx - x0))
        const sy = (gy - y0) ** 2 * (3 - 2 * (gy - y0))
        const top = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * sx
        const low = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * sx
        h[y * N + x] += (top + (low - top) * sy) * amp
      }
  }
  const data = new Uint8Array(N * N * 4)
  const wrap = (x: number, y: number) => h[((y + N) % N) * N + ((x + N) % N)]
  const byte = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255)))
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++)
      data.set(
        [
          byte(wrap(x, y)),
          byte(0.5 + (wrap(x + 1, y) - wrap(x - 1, y)) * 6),
          byte(0.5 + (wrap(x, y + 1) - wrap(x, y - 1)) * 6),
          255,
        ],
        (y * N + x) * 4,
      )
  const t = new DataTexture(data, N, N)
  t.wrapS = t.wrapT = RepeatWrapping
  t.magFilter = LinearFilter
  t.minFilter = LinearMipmapLinearFilter // distant detail averages out instead of shimmering
  t.generateMipmaps = true
  t.anisotropy = 4
  t.needsUpdate = true
  return t
})()

interface Surface {
  /** metres covered by one repeat of the noise */
  scale: number
  /** colour variation, roughness variation and bump strength */
  tint?: number
  rough?: number
  bump?: number
  /** metres per second the detail drifts, for water; positive (a river, with streaks) moves towards -x, negative (open sea) towards +x */
  flow?: number
  /** walls of the merged city buildings (needs the `vSeed` varying of their own shader patch) */
  facade?: boolean
}

/**
 * Adds PBR grain (colour, roughness and normal variation) to a material, laid out in world space
 * so no UVs are needed. Keeps any shader patch the material already has.
 */
/** Per-building wall colour, daytime glass in the windows that light up at night, and weathering: grime at the foot, rain streaks, roof stains. */
const FACADE = `
        float pick = fract(vSeed * 7.31);
        diffuseColor.rgb *= pick < 0.25 ? vec3(1.08, 0.95, 0.82) : pick < 0.45 ? vec3(0.84, 0.93, 1.08) : pick < 0.62 ? vec3(1.07, 0.86, 0.76) : vec3(1.0);
        if (an.y < 0.3) {
          float along = dot(vSP, axisU);
          // the same grid and the same choice of windows as the ones that light up at night
          vec2 cell = vec2(along / 3.4, vSP.y / 3.3);
          vec2 id = floor(cell); vec2 f = fract(cell);
          float lit = step(h21(id + vSeed * 91.0), vSeed * 0.5);
          // windows fade to their average tone with distance, so they never shimmer
          float sharp = 1.0 - smoothstep(0.25, 0.6, max(fwidth(cell.x), fwidth(cell.y)));
          float win = step(0.18, f.x) * step(f.x, 0.82) * step(0.22, f.y) * step(f.y, 0.78);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.34, 0.46, 0.6), mix(0.36 * vSeed * 0.5, win * lit, sharp) * 0.75);
          float streak = texture2D(uGrain, vec2(along / 22.0, vSP.y / 110.0)).r;
          diffuseColor.rgb *= 1.0 - (1.0 - smoothstep(0.0, 7.0, vSP.y)) * 0.28 - smoothstep(0.52, 0.7, streak) * 0.22;
        } else {
          diffuseColor.rgb *= 1.0 - smoothstep(0.52, 0.68, ga.r) * 0.3;
        }`

export function surface(
  m: MeshStandardMaterial,
  { scale, tint = 0, rough = 0, bump = 0, flow = 0, facade = false }: Surface,
) {
  if (m.userData.grain) return m
  m.userData.grain = true
  const before = m.onBeforeCompile
  m.onBeforeCompile = (sh, renderer) => {
    before.call(m, sh, renderer)
    Object.assign(sh.uniforms, {
      uGrain: { value: noise },
      uGrainP: { value: [scale, tint, rough, bump] },
      uFlow: { value: flow / scale },
      uClock: clockUniform,
    })
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSP; varying vec3 vSN;')
      .replace(
        '#include <fog_vertex>',
        `#include <fog_vertex>
        vec4 sp = vec4(transformed, 1.0); vec3 sn = objectNormal;
        #ifdef USE_INSTANCING
          sp = instanceMatrix * sp; sn = mat3(instanceMatrix) * sn;
        #endif
        vSP = (modelMatrix * sp).xyz; vSN = mat3(modelMatrix) * sn;`,
      )
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nuniform sampler2D uGrain; uniform float uGrainP[4]; uniform float uFlow, uClock; varying vec3 vSP; varying vec3 vSN;',
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec3 an = abs(normalize(vSN));
        vec3 axisU = an.y > 0.5 || an.z >= an.x ? vec3(1,0,0) : vec3(0,0,1);
        vec3 axisV = an.y > 0.5 ? vec3(0,0,1) : vec3(0,1,0);
        vec2 guv = vec2(dot(vSP, axisU), dot(vSP, axisV)) / uGrainP[0];
        float drift = uClock * uFlow;
        vec3 ga = texture2D(uGrain, guv + vec2(drift, drift * 0.4)).rgb;
        vec3 gb = texture2D(uGrain, guv * 0.27 + vec2(drift * 0.3, -drift * 0.2)).rgb;
        if (uFlow != 0.0) {
          // open water must not show the noise repeating or lining up: bend the lookup with a much
          // larger, slower noise, and turn each layer to its own angle
          vec2 warp = texture2D(uGrain, mat2(0.80, 0.60, -0.60, 0.80) * guv * 0.13 + drift * 0.05).gb - 0.5;
          vec2 wuv = guv + warp * 2.4;
          ga = texture2D(uGrain, mat2(0.36, 0.93, -0.93, 0.36) * wuv * 1.31 + vec2(drift, drift * 0.4)).rgb;
          gb = texture2D(uGrain, mat2(-0.74, 0.67, -0.67, -0.74) * wuv * 0.43 + vec2(drift * 0.3, -drift * 0.2)).rgb;
          // a third, finer chop crossing the other two, and broad patches that are darker or calmer
          gb = mix(gb, texture2D(uGrain, mat2(0.97, -0.26, 0.26, 0.97) * wuv * 2.9 - vec2(drift * 0.7, drift * 1.1)).rgb, 0.35);
          float patchy = texture2D(uGrain, mat2(0.54, 0.84, -0.84, 0.54) * wuv * 0.07 - drift * 0.04).r;
          diffuseColor.rgb *= 0.78 + 0.44 * patchy;
        }
        vec3 grain = (ga + gb) * 0.5;
        diffuseColor.rgb *= 1.0 + (grain.r - 0.5) * uGrainP[1];
        if (uFlow != 0.0) { // water
          // refraction: follow the view ray as it bends into the rippled water, down to a bed 6 m below.
          // shortcut: the bed is drawn here, nothing real is under the water; a transmission pass if there ever is
          vec3 view = normalize(vSP - cameraPosition);
          vec2 wave = (ga.gb + gb.gb - 1.0) * 0.9;
          vec3 ripple = normalize(vec3(-wave.x, 1.0, -wave.y));
          vec3 bent = refract(view, ripple, 0.75);
          vec2 bed = vSP.xz + bent.xz * (6.0 / max(-bent.y, 0.2));
          // rock and sand in patches of no particular shape
          bed += (texture2D(uGrain, bed / 97.0).gb - 0.5) * 30.0;
          float rock = texture2D(uGrain, mat2(0.80, 0.60, -0.60, 0.80) * bed / 61.0).r;
          float pebble = texture2D(uGrain, mat2(0.28, 0.96, -0.96, 0.28) * bed / 17.0).r;
          vec3 floorTone = mix(vec3(0.05, 0.13, 0.12), vec3(0.3, 0.33, 0.26), smoothstep(0.35, 0.68, rock * 0.7 + pebble * 0.3));
          // looking straight down you see into the water; at a glancing angle the surface mirrors the sky
          float mirror = 0.02 + 0.98 * pow(1.0 - clamp(dot(-view, ripple), 0.0, 1.0), 5.0);
          diffuseColor.rgb = mix(diffuseColor.rgb, floorTone, (1.0 - mirror) * 0.65);
          // light streaks along a river's current, so the movement reads from far above; the sea has none
          if (uFlow > 0.0) {
            float s1 = texture2D(uGrain, guv * vec2(0.6, 2.4) + vec2(drift * 1.6, drift * 0.2)).r;
            float s2 = texture2D(uGrain, guv * vec2(0.33, 1.32) + vec2(drift * 0.8, -drift * 0.3)).r;
            float streak = smoothstep(0.53, 0.7, s1) * smoothstep(0.42, 0.62, s2);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.72, 0.86, 0.95), streak * 0.35);
          }
        }${facade ? FACADE : ''}`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        roughnessFactor = clamp(roughnessFactor + (grain.r - 0.5) * uGrainP[2], 0.05, 1.0);`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        vec2 slope = (grain.gb - 0.5) * uGrainP[3];
        normal = normalize(normal - mat3(viewMatrix) * (axisU * slope.x + axisV * slope.y));`,
      )
  }
  // every wrapped material has the same function text, so the program cache needs the inner patch too
  const key = `surface:${facade}:${before.toString()}`
  m.customProgramCacheKey = () => key
  return m
}

/** Wind: leaf clumps drift to and fro, each tree on its own beat. */
export function sway(m: MeshStandardMaterial, amount: number, rooted = false) {
  m.userData.grain = true // world-space grain would crawl over moving leaves
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uClock = clockUniform
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uClock;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float give = ${rooted ? 'smoothstep(0.25, 0.9, position.y)' : '1.0'}; // trunks stand firm
        float beat = uClock * 1.7 + instanceMatrix[3].x * 0.13 + instanceMatrix[3].z * 0.11;
        transformed.x += (sin(beat) + 0.4 * sin(beat * 2.7 + position.y * 3.0)) * ${amount.toFixed(3)} * give;
        transformed.z += cos(beat * 0.8) * ${(amount * 0.6).toFixed(3)} * give;`,
      )
  }
  m.customProgramCacheKey = () => `sway:${amount}:${rooted}`
  return m
}
