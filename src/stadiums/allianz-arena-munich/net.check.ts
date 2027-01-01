// node --experimental-strip-types src/stadiums/allianz-arena-munich/net.check.ts
import { DEEP, GOAL_H, GOAL_W, makeNet, stepNet } from './net.ts'
import { ball, KICK, striker } from './play.ts'

function assert(ok: boolean, why: string) {
  if (!ok) throw new Error(why)
}

const net = makeNet()
const start = net.pos.slice()
for (let f = 0; f < 600; f++) stepNet(net, 1 / 60, null, f < 300 ? 1 : -1)
let moved = 0
for (let i = 0; i < net.pinned.length; i++) {
  const [x, y, d] = net.pos.subarray(3 * i, 3 * i + 3)
  const far = Math.hypot(x - start[3 * i], y - start[3 * i + 1], d - start[3 * i + 2])
  if (net.pinned[i]) assert(far === 0, `a tied knot moved: ${i}`)
  else moved = Math.max(moved, far)
  assert(Math.abs(x) < GOAL_W / 2 + 0.6 && y >= 0 && y < GOAL_H + 0.3, `knot ${i} flew off`)
  assert(d > -0.8 && d < DEEP + 0.8, `knot ${i} blew away`)
}
assert(moved > 0.05, 'the net hangs and sways')

const calm = net.pos.slice()
const hit: [number, number, number] = [0, 0.9, 1.7]
for (let f = 0; f < 30; f++) stepNet(net, 1 / 60, hit)
assert(
  net.pos.some((v, k) => Math.abs(v - calm[k]) > 0.1),
  'the ball pushes the net',
)
// the real shot must move the net: the same run with and without the ball
for (const end of [-1, 1]) {
  const attempt = { at: 0, end, shooter: striker(end, 0) }
  const hitNet = makeNet()
  const still = makeNet()
  let most = 0
  for (let f = 0; f < 480; f++) {
    const [x, y, z] = ball(f / 60, attempt)
    const d = end * z - 52.5 // in the goal at world z = -end * 52.5, as Ground.tsx sees it
    stepNet(hitNet, 1 / 60, f / 60 > KICK && d > -0.5 ? [-x, y, d] : null, -end)
    stepNet(still, 1 / 60, null, -end)
    for (let k = 0; k < still.pos.length; k++)
      most = Math.max(most, Math.abs(hitNet.pos[k] - still.pos[k]))
  }
  assert(most > 0.15, `the shot at goal ${end} only moves the net ${most.toFixed(2)} m`)
}
console.log('net ok')
