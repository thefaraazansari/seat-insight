// run: node --experimental-strip-types src/stadiums/shared/tourTiming.check.ts
import { CatmullRomCurve3, Vector3 } from 'three'
import { ease, pacing } from './tourTiming.ts'

/** Starts at 0, ends at 1 and never flies backwards. */
function flies(name: string, f: (t: number) => number) {
  if (Math.abs(f(0)) > 1e-3 || Math.abs(f(1) - 1) > 1e-3)
    throw new Error(`${name} ends ${f(0)} ${f(1)}`)
  for (let i = 1; i <= 2000; i++)
    if (f(i / 2000) < f((i - 1) / 2000) - 1e-9) throw new Error(`${name} goes back at ${i / 2000}`)
}

const path = new CatmullRomCurve3([0, 1, 2, 3, 4].map((i) => new Vector3(i * 10, i % 2, 0)))
flies('ease', ease)
flies('steady', pacing(path, []))
flies(
  'paced',
  pacing(path, [
    [0, 1, -0.4],
    [2, 3, 0.4],
  ]),
)
console.log('tour timing ok')
