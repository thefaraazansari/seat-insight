// node --experimental-strip-types src/stadiums/allianz-arena-munich/play.check.ts
import { ATTEMPT, ball, dive, KICK, kickSpot, playerAt, striker } from './play.ts'

function assert(ok: boolean, why: string) {
  if (!ok) throw new Error(why)
}

const none = { at: -1, end: 1, shooter: 9 }
for (let t = 0; t < 200; t += 0.05) {
  const [x, y, z] = ball(t, none)
  assert(Math.abs(x) <= 34 && Math.abs(z) <= 52.5 && y >= 0 && y < 12, `ball off the pitch at ${t}`)
  const next = ball(t + 0.05, none)
  assert(Math.hypot(next[0] - x, next[2] - z) < 6, `ball jumps at ${t}`)
  for (let i = 0; i < 23; i++) {
    const [px, pz] = playerAt(i, t, none)
    assert(Math.abs(px) <= 34 && Math.abs(pz) <= 52.5, `player ${i} off the pitch at ${t}`)
  }
}
for (const end of [-1, 1]) {
  const a = { at: 10, end, shooter: striker(end, 10) }
  assert(a.shooter > 0 && a.shooter < 22 && a.shooter !== 11, 'an outfield player shoots')
  // he arrives just behind the ball, without jumping, and the ball stays put until then
  const [bx, bz] = kickSpot(a)
  const [px, pz] = playerAt(a.shooter, 10 + KICK, a)
  assert(Math.hypot(px - bx, pz - bz) < 1 && (bz - pz) * end > 0, 'behind the ball at the kick')
  for (let s = 0; s < ATTEMPT; s += 0.05) {
    const [x0, z0] = playerAt(a.shooter, 10 + s, a)
    const [x1, z1] = playerAt(a.shooter, 10 + s + 0.05, a)
    assert(Math.hypot(x1 - x0, z1 - z0) < 1, `shooter jumps at ${s}`)
  }
  const keeper = end > 0 ? 0 : 11
  const full = dive(keeper, 10 + KICK + 1.3, a)
  assert(full?.leap === 1 && full.down === 1, 'keeper is full length on the grass')
  assert(dive(keeper, 10 + ATTEMPT - 0.1, a)?.leap === 0, 'keeper is back up')
  assert(dive(11 - keeper, 10 + KICK + 1, a) === null, 'the other keeper stays up')
  for (let s = 0; s < ATTEMPT; s += 0.05) {
    const [x0, z0] = playerAt(keeper, 10 + s, a)
    const [x1, z1] = playerAt(keeper, 10 + s + 0.05, a)
    assert(Math.hypot(x1 - x0, z1 - z0) < 0.5, `keeper jumps at ${s}`)
  }
  assert(ball(10 + KICK + 1.1, a)[1] < 0.9, 'falls once in the net')
  const [x, y, z] = ball(10 + ATTEMPT - 0.5, a)
  assert(y === 0.17, 'lies on the grass')
  assert(
    Math.abs(x) < 3.66 && y < 2.44 && z * end > 52.5,
    'the requested shot ends inside the goal',
  )
  assert(
    String(ball(10 + ATTEMPT + 1, a)) === String(ball(10 + ATTEMPT + 1, none)),
    'play goes on after the goal',
  )
}
console.log('play ok')
