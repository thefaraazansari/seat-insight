// A goal net as cloth: knots joined by cords that can go slack, pulled by gravity and wind, pushed by the ball.
// Goal coordinates: x along the goal line, y up, d back from the line. Checked by net.check.ts.

export const GOAL_W = 7.32
export const GOAL_H = 2.44
export const DEEP = 2
/** Side view of the frame behind a post, as [d, y]: crossbar, rear stanchion, ground. */
export const PROFILE: [number, number][] = [
  [0, GOAL_H],
  [1, 2.3],
  [DEEP, 0],
]

const DOWN = 12 // cords from the crossbar to the ground
const KNEE = 4 // the row that sits on the stanchion
const ACROSS = 30
const SIDE = 6
const SLACK = 1.03
const STEP = 1 / 60

export function makeNet() {
  const pos: number[] = []
  const pinned: boolean[] = []
  const ids = new Map<string, number>()
  const uv: number[] = []
  const nodeOf: number[] = [] // drawn vertex -> knot
  const index: number[] = []
  const links = new Map<string, [number, number, number]>()

  const node = (x: number, y: number, d: number, pin: boolean) => {
    const key = `${x.toFixed(3)},${y.toFixed(3)},${d.toFixed(3)}`
    let i = ids.get(key)
    if (i === undefined) {
      i = pos.length / 3
      ids.set(key, i)
      pos.push(x, y, d)
      pinned.push(pin)
    } else if (pin) pinned[i] = true
    return i
  }
  const link = (a: number, b: number) => {
    if (a === b) return
    const len = Math.hypot(
      pos[3 * a] - pos[3 * b],
      pos[3 * a + 1] - pos[3 * b + 1],
      pos[3 * a + 2] - pos[3 * b + 2],
    )
    links.set(a < b ? `${a},${b}` : `${b},${a}`, [a, b, len * SLACK])
  }
  const sheet = (cols: number, vertex: (c: number, r: number) => [number, number, number]) => {
    const first = nodeOf.length
    for (let r = 0; r <= DOWN; r++)
      for (let c = 0; c <= cols; c++) {
        const [i, u, v] = vertex(c, r)
        nodeOf.push(i)
        uv.push(u, v)
      }
    const at = (c: number, r: number) => first + r * (cols + 1) + c
    for (let r = 0; r <= DOWN; r++)
      for (let c = 0; c <= cols; c++) {
        if (c < cols) link(nodeOf[at(c, r)], nodeOf[at(c + 1, r)])
        if (r < DOWN) link(nodeOf[at(c, r)], nodeOf[at(c, r + 1)])
        if (c < cols && r < DOWN)
          index.push(
            at(c, r),
            at(c + 1, r),
            at(c + 1, r + 1),
            at(c, r),
            at(c + 1, r + 1),
            at(c, r + 1),
          )
      }
  }
  /** Point r of the side view, and how far along it that is. */
  const profile = (r: number) => {
    const upper = r <= KNEE
    const [d0, y0] = PROFILE[upper ? 0 : 1]
    const [d1, y1] = PROFILE[upper ? 1 : 2]
    const k = upper ? r / KNEE : (r - KNEE) / (DOWN - KNEE)
    const before = upper ? 0 : Math.hypot(PROFILE[1][0], GOAL_H - PROFILE[1][1])
    return {
      d: d0 + (d1 - d0) * k,
      y: y0 + (y1 - y0) * k,
      s: before + Math.hypot(d1 - d0, y1 - y0) * k,
    }
  }

  // the back and roof in one piece, held along the crossbar, the ground and the two stanchion knees
  sheet(ACROSS, (c, r) => {
    const { d, y, s } = profile(r)
    const x = (c / ACROSS - 0.5) * GOAL_W
    const edge = c === 0 || c === ACROSS
    return [node(x, y, d, r === 0 || r === DOWN || (edge && r === KNEE)), x, s]
  })
  for (const side of [-1, 1])
    sheet(SIDE, (c, r) => {
      const { d, y } = profile(r)
      const back = (d * c) / SIDE
      const pin = c === 0 || r === 0 || r === DOWN || (c === SIDE && r === KNEE)
      return [node((side * GOAL_W) / 2, y, back, pin), back, y]
    })

  return {
    pos: new Float32Array(pos),
    old: new Float32Array(pos),
    pinned,
    links: [...links.values()],
    uv,
    nodeOf,
    index,
    time: 0,
    clock: 0,
  }
}
export type Net = ReturnType<typeof makeNet>

/** Gusting wind at time t, in metres per second squared along x and d. */
export function wind(t: number): [number, number] {
  const gust =
    0.6 + 0.3 * Math.sin(t * 0.7) + 0.25 * Math.sin(t * 1.9 + 1) + 0.15 * Math.sin(t * 4.3)
  return [2.5 * gust * Math.cos(t * 0.13), 5 * gust]
}

/** Advance by dt seconds. `ball` is in goal coordinates; `toward` is +1 or -1, which way the wind meets this goal. */
export function stepNet(net: Net, dt: number, ball: [number, number, number] | null, toward = 1) {
  const { pos, old, pinned, links } = net
  // fixed steps; a long stall is dropped rather than caught up
  net.time += Math.min(dt, 0.05)
  while (net.time >= STEP) {
    net.time -= STEP
    const t = (net.clock += STEP)
    const [wx, wd] = wind(t)
    for (let i = 0; i < pinned.length; i++) {
      if (pinned[i]) continue
      const k = 3 * i
      // a ripple travels across the cords, so the net does not move as one board
      const ripple = Math.sin(t * 5 + pos[k] * 1.7 + pos[k + 1] * 2.9)
      const force = [wx, -9.8 + 0.8 * ripple, (wd + 2 * ripple) * toward]
      for (let a = 0; a < 3; a++) {
        const now = pos[k + a]
        pos[k + a] += (now - old[k + a]) * 0.97 + force[a] * STEP * STEP
        old[k + a] = now
      }
    }
    for (let n = 0; n < 6; n++) {
      for (const [a, b, rest] of links) {
        const i = 3 * a
        const j = 3 * b
        const dx = pos[j] - pos[i]
        const dy = pos[j + 1] - pos[i + 1]
        const dz = pos[j + 2] - pos[i + 2]
        const len = Math.hypot(dx, dy, dz)
        const wa = pinned[a] ? 0 : 1
        const wb = pinned[b] ? 0 : 1
        if (len <= rest || wa + wb === 0) continue // a cord only pulls
        const f = (len - rest) / len / (wa + wb)
        pos[i] += dx * f * wa
        pos[i + 1] += dy * f * wa
        pos[i + 2] += dz * f * wa
        pos[j] -= dx * f * wb
        pos[j + 1] -= dy * f * wb
        pos[j + 2] -= dz * f * wb
      }
    }
    for (let i = 0; i < pinned.length; i++) {
      if (pinned[i]) continue
      const k = 3 * i
      if (ball) {
        const dx = pos[k] - ball[0]
        const dy = pos[k + 1] - ball[1]
        const dz = pos[k + 2] - ball[2]
        const len = Math.hypot(dx, dy, dz)
        if (len < 0.35 && len > 0.001) {
          const f = 0.35 / len - 1
          pos[k] += dx * f
          pos[k + 1] += dy * f
          pos[k + 2] += dz * f
        }
      }
      pos[k + 1] = Math.max(pos[k + 1], 0.01)
    }
  }
}
