import {
  BufferGeometry,
  Color,
  CylinderGeometry,
  Float32BufferAttribute,
  OctahedronGeometry,
  Quaternion,
  Vector3,
} from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

const UP = new Vector3(0, 1, 0)
const CROWN = new Vector3(0, 0.55, 0)

/** Repeatable random numbers, so each tree shape is the same on every visit. */
function seeded(seed: number) {
  let s = seed
  return () => {
    s = (s * 16807) % 2147483647
    return s / 2147483647
  }
}

/** One part, ready to merge: unindexed, painted, without the unused uv. */
function paint(g: BufferGeometry, color: Color) {
  const out = g.index ? g.toNonIndexed() : g
  out.deleteAttribute('uv')
  const n = out.attributes.position.count
  out.setAttribute(
    'color',
    new Float32BufferAttribute(Array.from({ length: n }, () => color.toArray()).flat(), 3),
  )
  return out
}

/**
 * A lumpy ball of leaves. Its normals point out from the middle of the crown, so light falls
 * across the whole canopy as on one soft mass, and leaves low inside the crown are darker.
 */
function leaves(at: Vector3, detail: BufferGeometry, color: Color) {
  const p = detail.attributes.position
  const v = new Vector3()
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i)
    // ragged outline; corners shared by several faces move together
    v.multiplyScalar(1 + 0.45 * Math.sin(v.x * 71 + v.y * 137 + v.z * 193 + at.x * 50))
    p.setXYZ(i, v.x + at.x, v.y * 0.8 + at.y, v.z + at.z)
  }
  const out = paint(
    detail,
    color.multiplyScalar(0.55 + 0.6 * Math.min(1, Math.max(0, at.y - 0.4) / 0.5)),
  )
  const q = out.attributes.position
  const normals: number[] = []
  for (let i = 0; i < q.count; i++)
    normals.push(...v.fromBufferAttribute(q, i).sub(CROWN).normalize().toArray())
  out.setAttribute('normal', new Float32BufferAttribute(normals, 3))
  return out
}

/**
 * A fractal tree one unit tall: every branch splits into smaller, tilted copies of itself,
 * with leaf clumps at the ends. `far` stops one split early, for trees seen only from a distance.
 */
export function fractalTree(seed: number, far = false) {
  const rnd = seeded(seed)
  const parts: BufferGeometry[] = []
  const bark = new Color('#5d4a38')
  const leaf = () => new Color().setHSL(0.22 + rnd() * 0.08, 0.42, 0.22 + rnd() * 0.1)
  const grow = (base: Vector3, dir: Vector3, length: number, radius: number, depth: number) => {
    const end = base.clone().addScaledVector(dir, length)
    if (depth === (far ? 1 : 0)) {
      const clump = far ? new OctahedronGeometry(0.2) : new OctahedronGeometry(0.16)
      parts.push(leaves(base.clone().lerp(end, 0.4), clump, leaf()))
      return
    }
    // from far away only the trunk shows under the leaves
    const limb = new CylinderGeometry(radius * 0.65, radius, length, 3, 1, true).translate(
      0,
      length / 2,
      0,
    )
    limb
      .applyQuaternion(new Quaternion().setFromUnitVectors(UP, dir))
      .translate(base.x, base.y, base.z)
    if (!far || depth === 3) parts.push(paint(limb, bark))
    const forks = depth > 1 ? 3 : 2
    const turn = rnd() * 6.28
    // any direction at right angles to the branch, to tilt the forks around
    const side = new Vector3(1, 0, 0).cross(dir)
    if (side.lengthSq() < 0.01) side.set(0, 0, 1)
    side.normalize()
    for (let k = 0; k < forks; k++) {
      const axis = side.clone().applyAxisAngle(dir, turn + (k / forks) * 6.28)
      const next = dir.clone().applyAxisAngle(axis, 0.55 + rnd() * 0.45)
      next.y += 0.2 // branches reach for the light
      grow(end, next.normalize(), length * (0.68 + rnd() * 0.12), radius * 0.6, depth - 1)
    }
  }
  grow(new Vector3(), UP.clone(), 0.34, 0.055, 3)
  return mergeGeometries(parts)
}
