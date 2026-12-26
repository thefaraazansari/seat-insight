import { PerformanceMonitor } from '@react-three/drei'
import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useRef } from 'react'
import {
  Box3,
  type DirectionalLight,
  type Material,
  type Mesh,
  type MeshStandardMaterial,
  type Object3D,
  Vector3,
} from 'three'
import type { TimeOfDay } from '../../data/times'
import { useStadium } from '../../store/useStadium'
import { live } from './Environment'
import { surface } from './surface'

/** Colour grade per time of day, done by the browser on the finished picture. */
const GRADE: Record<TimeOfDay, string> = {
  day: 'saturate(1.1) contrast(1.05)',
  evening: 'saturate(1.12) contrast(1.07)',
  night: 'saturate(1.08) contrast(1.08)',
}

/** Half-width of the shadowed square, in metres. */
const SHADOW_REACH = 1400

const touch = window.matchMedia('(pointer: coarse)').matches

/**
 * Roads, paths, lawns and water lie on the ground: they take shadows but must not throw them,
 * or each casts a dark copy of itself just beside it. Such layers are offset or skip the depth buffer.
 */
function isFlat(m: Mesh, mat: Material | Material[]) {
  if (!Array.isArray(mat) && (mat.polygonOffset || !mat.depthWrite)) return true
  if ((m as Mesh & { isInstancedMesh?: boolean }).isInstancedMesh) return false
  if (!m.geometry.boundingBox) m.geometry.computeBoundingBox()
  const box = scratch.copy(m.geometry.boundingBox as Box3).applyMatrix4(m.matrixWorld)
  return box.max.y - box.min.y < 1
}
const scratch = new Box3()

/**
 * Sun shadows and colour grade. The shadow map is drawn only when something changes
 * (new meshes, a stand hidden, the sun moving), so it costs nothing per frame and cannot flicker.
 * Anything under `userData.moving` casts no shadow, since a still map would leave it behind.
 */
export function Effects() {
  const gl = useThree((s) => s.gl)
  const scene = useThree((s) => s.scene)
  const time = useStadium((s) => s.time)
  const lastSun = useRef(new Vector3())

  useEffect(() => {
    gl.domElement.style.transition = 'filter 1.5s'
    gl.domElement.style.filter = GRADE[time]
  }, [gl, time])

  useEffect(() => {
    gl.shadowMap.autoUpdate = false
    let drawn = 0
    const flag = (o: Object3D, seen: { casters: number }, around = false) => {
      if (!o.visible || o.userData.moving) return
      around ||= !!o.userData.surroundings
      const sun = o as DirectionalLight
      if (sun.isDirectionalLight && !sun.castShadow) {
        sun.castShadow = true
        sun.shadow.mapSize.setScalar(touch ? 2048 : 4096)
        // the box must reach past the visible city, or its square edge shows;
        // near is negative because tall things can stand behind the sun's position
        const r = SHADOW_REACH
        Object.assign(sun.shadow.camera, {
          left: -r,
          right: r,
          top: r,
          bottom: -r,
          near: -r,
          far: 400 + r,
        })
        sun.shadow.camera.updateProjectionMatrix()
        sun.shadow.bias = -0.0001
        sun.shadow.normalBias = 1
        sun.shadow.radius = 3
      }
      const m = o as Mesh
      if (m.isMesh) {
        const mat = m.material as Material & { isMeshStandardMaterial?: boolean }
        if (Array.isArray(mat) || (mat.isMeshStandardMaterial && !mat.transparent)) {
          m.receiveShadow = true
          m.castShadow = !isFlat(m, mat)
          seen.casters++
          // everything in the city gets surface grain; materials that set their own keep it
          if (around && !Array.isArray(mat) && !mat.userData.grain) {
            surface(mat as MeshStandardMaterial, {
              scale: 9,
              tint: 0.35,
              rough: 0.3,
              bump: 0.3,
            }).needsUpdate = true
          }
        }
      }
      for (const child of o.children) flag(child, seen, around)
    }
    const check = () => {
      const seen = { casters: 0 }
      flag(scene, seen)
      if (seen.casters !== drawn) gl.shadowMap.needsUpdate = true
      drawn = seen.casters
    }
    check()
    const id = setInterval(check, 500)
    return () => clearInterval(id)
  }, [gl, scene])

  useFrame(() => {
    if (lastSun.current.distanceToSquared(live.sunDir) < 1e-6) return
    lastSun.current.copy(live.sunDir)
    gl.shadowMap.needsUpdate = true
  })

  return null
}

/**
 * Calls `onSlow` when the frame rate stays under 50 for a few seconds, so the scene can drop to
 * fewer pixels. One way only: switching back and forth would blink the picture.
 */
export function SlowGuard({ onSlow }: { onSlow: () => void }) {
  // loading is slow on any machine, so start counting after it
  const ready = useStadium((s) => s.ready)
  return ready ? <PerformanceMonitor bounds={() => [50, 100]} onDecline={onSlow} /> : null
}
