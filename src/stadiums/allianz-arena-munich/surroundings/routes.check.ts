// run: node --experimental-strip-types src/stadiums/allianz-arena-munich/surroundings/routes.check.ts
import { nearRoutes } from './routes.ts'

// a straight line cut in two, a branch off it at a sharp angle, and a second line further out
const got = nearRoutes(
  [
    [
      [100, -400],
      [100, 0],
    ],
    [
      [100, 400],
      [100, 0],
    ],
    [
      [100, 0],
      [500, 0],
    ],
    [
      [300, -400],
      [300, 400],
    ],
  ],
  2,
)
const ends = got.map((r) =>
  [r[0], r[r.length - 1]]
    .map((p) => p.join())
    .sort()
    .join(' '),
)
if (ends.join(';') !== '100,-400 100,400;300,-400 300,400')
  throw new Error(`routes ${ends.join(';')}`)
console.log('routes ok')
