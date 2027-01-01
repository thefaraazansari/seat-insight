// Where the ball and the players are at any time. A pure function of the clock; checked by play.check.ts.

export type V = [number, number, number]
type Spot = [number, number]

// Both sides are spread over the whole pitch, mixed with each other as in open play, not lined up in their halves.
// Red (0-10) keeps goal at +z and White (11-21) at -z.
const RED: Spot[] = [
  [0, 49],
  [-25, 24],
  [-6, 33],
  [12, 14],
  [24, -8],
  [-18, -2],
  [2, 2],
  [20, 30],
  [-24, -27],
  [4, -31],
  [17, -22],
]
const WHITE: Spot[] = [
  [0, -49],
  [22, -30],
  [7, -18],
  [-11, -36],
  [-26, -12],
  [16, -2],
  [-4, -8],
  [-19, 15],
  [26, 19],
  [-2, 25],
  [-13, 5],
]
/** 0-10 one side, 11-21 the other, 22 the referee. */
const HOMES: Spot[] = [...RED, ...WHITE, [7, 4]]

/** Who has the ball, touch after touch; the last passes back to the first. Shots end with the other keeper. */
const TOUCHES = [
  9,
  6,
  2,
  1,
  5,
  8,
  10,
  7,
  9,
  11, // one side moves up and the striker shoots
  13,
  14,
  17,
  19,
  21,
  20,
  0, // the other replies
  3,
  4,
  7,
  10,
  5,
  6,
  8,
  9,
  11,
  12,
  16,
  18,
  15,
  17,
  20,
  21,
  0,
  2,
  3,
  6,
]
const PASS = 2.4 // seconds from one touch to the next
const FLY = 0.7 // share of that the ball spends travelling; the rest it is at the receiver's feet

export const KICK = 3 // seconds from asking for a goal until the shot
export const ATTEMPT = 8 // seconds until play goes on
export interface Attempt {
  /** when it was asked for, or -1 */
  at: number
  /** which goal: z = end * 52.5 */
  end: number
  shooter: number
}

/** The goal on request, shared by the match and the nets. */
export const attempt: Attempt = { at: -1, end: 1, shooter: 9 }

const smooth = (u: number) => u * u * (3 - 2 * u)
const clamp = (v: number, r: number) => Math.max(-r, Math.min(r, v))
const FLIGHT = 1 // seconds from boot to net

function touch(t: number) {
  const n = TOUCHES.length
  const k = Math.floor(t / PASS)
  return { from: TOUCHES[k % n], to: TOUCHES[(k + 1) % n], start: k * PASS, u: t / PASS - k }
}

/** Where player i stands in open play: his place, moved with the play, plus a little wandering. */
function openPlay(i: number, t: number): Spot {
  const { from, to, u } = touch(t)
  const e = smooth(u)
  const fx = HOMES[from][0] + (HOMES[to][0] - HOMES[from][0]) * e
  const fz = HOMES[from][1] + (HOMES[to][1] - HOMES[from][1]) * e
  const keeper = i === 0 || i === 11
  const [x, z] = HOMES[i]
  // outfield players also make long slow runs, so who is where keeps changing
  const roamX = keeper ? 0 : Math.sin(t * 0.11 + i * 2.7) * 7
  const roamZ = keeper ? 0 : Math.sin(t * 0.083 + i * 1.9) * 14
  return [
    clamp(
      x + roamX + fx * (keeper ? 0.1 : 0.15) + Math.sin(t * 0.7 + i * 2.1) * (keeper ? 0.6 : 2.2),
      32,
    ),
    clamp(
      z + roamZ + fz * (keeper ? 0.06 : 0.15) + Math.cos(t * 0.55 + i * 1.3) * (keeper ? 0.4 : 2.6),
      50,
    ),
  ]
}

/** Who takes the shot at goal `end`: that side's outfield player nearest to shooting range. */
export function striker(end: number, t: number) {
  const first = end < 0 ? 1 : 12
  const far = (i: number) => {
    const [x, z] = openPlay(i, t)
    return Math.hypot(x, z - end * 30)
  }
  return Array.from({ length: 10 }, (_, k) => first + k).reduce((a, b) => (far(b) < far(a) ? b : a))
}

/** Where the ball is set down for the shot: near the shooter, 16 to 28 m out. */
export function kickSpot(a: Attempt): Spot {
  const [x, z] = openPlay(a.shooter, a.at)
  return [clamp(x, 14), a.end * Math.min(36, Math.max(24, a.end * z))]
}

/** The shooter's curved run: from where he stands, round behind the ball, then straight at it. */
function runUp(a: Attempt, since: number): Spot {
  const u = smooth(Math.min(1, since / KICK))
  const [sx, sz] = openPlay(a.shooter, a.at)
  const [bx, bz] = kickSpot(a)
  const mix = (from: number, behind: number, to: number) =>
    (1 - u) * (1 - u) * from + 2 * u * (1 - u) * behind + u * u * to
  return [mix(sx, bx, bx), mix(sz, bz - a.end * 8, bz - a.end * 0.7)]
}

/** 0 before `from`, 1 after `to`, eased between. */
const ramp = (v: number, from: number, to: number) =>
  smooth(Math.min(1, Math.max(0, (v - from) / (to - from))))

const DIVE = 1 // metres the keeper's hips travel towards the corner

/**
 * What the keeper of the goal under attack is doing, each 0..1: `ready` crouched, `leap` out towards the
 * corner, `down` fallen to the grass. Null for everyone else. The shot beats him by a hand.
 */
export function dive(i: number, t: number, a: Attempt) {
  const since = t - a.at
  if (a.at < 0 || since < 0 || since > ATTEMPT || i !== (a.end > 0 ? 0 : 11)) return null
  const up = ramp(since, KICK + 2.4, KICK + 3.6)
  return {
    ready: ramp(since, 1.2, 2.2) * (1 - ramp(since, KICK + 0.05, KICK + 0.35)),
    leap: ramp(since, KICK + 0.1, KICK + 0.85) * (1 - up),
    down: ramp(since, KICK + 0.55, KICK + 1.25) * (1 - up),
  }
}

export function playerAt(i: number, t: number, a: Attempt): Spot {
  const open = openPlay(i, t)
  const since = t - a.at
  if (a.at < 0 || since < 0 || since > ATTEMPT) return open
  if (i === (a.end > 0 ? 0 : 11)) {
    // back to the middle of his goal, across to where he dives, then into play again
    const w = ramp(since, 0, 1.5) * (1 - ramp(since, ATTEMPT - 1.2, ATTEMPT))
    const across = DIVE * ramp(since, KICK + 0.1, KICK + 0.85)
    return [open[0] + (across - open[0]) * w, open[1] + (a.end * 51.6 - open[1]) * w]
  }
  if (i !== a.shooter) return open
  const [x, z] = runUp(a, since)
  // walks back into play at the end
  const w = smooth(Math.min(1, (ATTEMPT - since) / 3.5))
  return [open[0] + (x - open[0]) * w, open[1] + (z - open[1]) * w]
}

export function ball(t: number, a: Attempt): V {
  const since = t - a.at
  if (a.at >= 0 && since >= 0 && since <= ATTEMPT) {
    const [x, z] = kickSpot(a)
    if (since < KICK) return [x, 0.17, z]
    // into the corner of the net
    const hit: V = [2.9, 0.9, a.end * 54.4]
    const u = (since - KICK) / FLIGHT
    if (u < 1)
      return [
        x + (hit[0] - x) * u,
        0.17 + (hit[1] - 0.17) * u + 1.6 * 4 * u * (1 - u),
        z + (hit[2] - z) * u,
      ]
    // the net takes the pace off it: it drops, bounces twice and rolls a little way back
    const after = since - KICK - FLIGHT
    const drop = Math.sqrt((hit[1] - 0.17) / 4.9)
    let y = hit[1] - 4.9 * after * after
    if (after > drop) {
      let left = after - drop
      let up = 9.8 * drop * 0.45 // speed off the grass
      while (up > 0.3 && left > (2 * up) / 9.8) {
        left -= (2 * up) / 9.8
        up *= 0.45
      }
      y = 0.17 + (up > 0.3 ? up * left - 4.9 * left * left : 0)
    }
    const roll = 1 - Math.exp(-after * 2)
    return [hit[0] + 0.15 * roll, y, hit[2] - a.end * 0.7 * roll]
  }
  const { from, to, start, u } = touch(t)
  const p = openPlay(from, start)
  const q = openPlay(to, start + PASS * FLY)
  if (u > FLY) {
    const [x, z] = openPlay(to, t)
    return [x, 0.17, z]
  }
  const s = u / FLY
  // long balls and shots leave the ground
  const loft = Math.max(0, Math.hypot(q[0] - p[0], q[1] - p[1]) - 18) * 0.12
  return [p[0] + (q[0] - p[0]) * s, 0.17 + loft * 4 * s * (1 - s), p[1] + (q[1] - p[1]) * s]
}
