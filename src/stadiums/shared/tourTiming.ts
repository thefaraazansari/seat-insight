// Speed of the City view flight. Checked by tourTiming.check.ts.
import type { CatmullRomCurve3 } from 'three'

// share of the flight spent getting up to speed (short, so the drop starts briskly) and slowing to land
export const RISE = 0.045
export const LAND = 0.14
export const CRUISE = 1 / (1 - (RISE + LAND) / 2)
/** Time (0 to 1) to distance flown (0 to 1): a soft start, a steady cruise and a long soft landing. */
export const ease = (t: number) => {
  const ramp = (length: number, q: number) => CRUISE * length * (q ** 3 - q ** 4 / 2)
  if (t < RISE) return ramp(RISE, t / RISE)
  if (t > 1 - LAND) return 1 - ramp(LAND, (1 - t) / LAND)
  return CRUISE * (t - RISE / 2)
}

/** Share of the flight time to share of the path's length: the same, except where PACE speeds or slows it. */
export function pacing(path: CatmullRomCurve3, windowsAt: number[][]) {
  if (!windowsAt.length) return (t: number) => t
  const PER = 50 // length samples between two waypoints
  const lengths = path.getLengths((path.points.length - 1) * PER)
  const share = (i: number) => lengths[i * PER] / lengths[lengths.length - 1]
  const windows = windowsAt.map(([a, b, extra]) => [share(a), share(b), extra])
  const soft = (x: number) => {
    const k = Math.min(1, Math.max(0, x / 0.06 + 0.5))
    return k * k * (3 - 2 * k)
  }
  const times = [0]
  for (let i = 1; i <= 500; i++) {
    const at = (i - 0.5) / 500
    const cost = windows.reduce((c, [a, b, extra]) => c + extra * soft(at - a) * soft(b - at), 1)
    times.push(times[i - 1] + cost)
  }
  return (t: number) => {
    const want = t * times[500]
    const i = Math.max(
      1,
      times.findIndex((v) => v >= want),
    )
    return Math.min(1, (i - 1 + (want - times[i - 1]) / (times[i] - times[i - 1])) / 500)
  }
}
