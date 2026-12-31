import { mix } from './mix.ts'

const check = (ok: boolean, what: string) => {
  if (!ok) throw new Error(what)
}
check(mix(900, false, 500).crowd === 0, 'opening shot is city only')
check(mix(100, false, 500).crowd === 1, 'zoomed in is full crowd')
check(mix(900, true, 500).crowd === 1, 'stand and seat views are full crowd')
check(mix(300, false, 500).crowd > mix(400, false, 500).crowd, 'crowd grows as you get closer')
console.log('mix ok')
