// run: node --experimental-strip-types src/ui/seatFacts.check.ts
import { seatFacts } from './seatFacts.ts'

const f = seatFacts(36, 60, 48)
if (f.distance !== 60 || f.height !== 60 || f.down !== 45) throw new Error(JSON.stringify(f))
console.log('seat facts ok')
