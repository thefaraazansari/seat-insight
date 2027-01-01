type Pt = [number, number]

const same = (a: Pt, b: Pt) => a[0] === b[0] && a[1] === b[1]
const key = (a: Pt, b: Pt) => [a.join(), b.join()].sort().join('|')

/** Follows the track on from the end of `pts`, taking the straightest way at each set of points. */
function grow(pts: Pt[], ways: Pt[][]) {
  const out = [...pts]
  const seen = new Set(out.map((p) => p.join()))
  for (;;) {
    const a = out[out.length - 2]
    const b = out[out.length - 1]
    let best: Pt[] | null = null
    let turn = 0.6 // radians: a sharper bend is not a way a train can go
    for (const w of ways) {
      const i = w.findIndex((p) => same(p, b))
      if (i < 0) continue
      for (const part of [w.slice(i + 1), w.slice(0, i).reverse()]) {
        if (!part.length || seen.has(part[0].join())) continue
        const d =
          Math.atan2(part[0][1] - b[1], part[0][0] - b[0]) - Math.atan2(b[1] - a[1], b[0] - a[0])
        const t = Math.abs(Math.atan2(Math.sin(d), Math.cos(d)))
        if (t < turn) {
          turn = t
          best = part
        }
      }
    }
    if (!best) return out
    for (const p of best) {
      out.push(p)
      seen.add(p.join())
    }
  }
}

/** Distance from the pitch centre to the nearest point of a route. */
const nearest = (pts: Pt[]) =>
  Math.min(
    ...pts.slice(1).map(([x, z], i) => {
      const [ax, az] = pts[i]
      const dx = x - ax
      const dz = z - az
      const t = Math.max(0, Math.min(1, -(ax * dx + az * dz) / (dx * dx + dz * dz || 1)))
      return Math.hypot(ax + t * dx, az + t * dz)
    }),
  )

const length = (pts: Pt[]) =>
  pts.slice(1).reduce((sum, p, i) => sum + Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]), 0)

/**
 * The map cuts the track into short ways. Returns up to `count` through routes for the trains, the ones that
 * come closest to the stadium first, no two sharing a stretch of track.
 */
export function nearRoutes(ways: Pt[][], count: number, min = 600) {
  let left = ways
  const out: Pt[][] = []
  while (out.length < count) {
    let best: Pt[] | null = null
    let near = Infinity
    for (const w of left) {
      const route = grow(grow(w, left).reverse(), left)
      const d = nearest(route)
      if (d < near && length(route) > min) {
        near = d
        best = route
      }
    }
    if (!best) break
    out.push(best)
    const used = new Set(best.slice(1).map((p, i) => key(best[i], p)))
    left = left.filter((w) => !w.slice(1).some((p, i) => used.has(key(w[i], p))))
  }
  return out
}
