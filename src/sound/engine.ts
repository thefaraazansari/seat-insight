/**
 * Crowd, applause, Mumbai traffic and sea are CC0 recordings from freesound.org (public/sounds): crowd by rupertcole
 * (575763), traffic by dafiles (221639), sea by HarmonicMess (838665),
 * applause by kyles (455659), Munich's street and tram by krakenkraft (562128)
 * and car horn by Brett+Butter (553150).
 * Melbourne's traffic is made here with Web Audio.
 * Browsers keep audio locked until a click, tap or key press on the site.
 */
import { useSyncExternalStore } from 'react'

interface Audio {
  ctx: AudioContext
  master: GainNode
  noise: AudioBuffer
  city: GainNode
  crowd: GainNode
}

let audio: Audio | null = null
let muted = false
try {
  muted = localStorage.getItem('muted') === '1'
} catch {
  // storage can be blocked; the choice then lasts for this page only
}

const listeners = new Set<() => void>()
const emit = () => {
  for (const f of listeners) f()
}
const isOn = () => !muted && audio?.ctx.state === 'running'

/** Resolves once sound is wanted, so a muted visitor downloads no recordings. */
let wanted: () => void = () => {}
const heard = new Promise<void>((resolve) => {
  wanted = resolve
})
if (!muted) wanted()

const rand = (a: number, b: number) => a + Math.random() * (b - a)

function gain(ctx: AudioContext, value: number, to: AudioNode) {
  const g = ctx.createGain()
  g.gain.value = value
  g.connect(to)
  return g
}

function filter(ctx: AudioContext, type: BiquadFilterType, hz: number, q: number, to: AudioNode) {
  const f = ctx.createBiquadFilter()
  f.type = type
  f.frequency.value = hz
  f.Q.value = q
  f.connect(to)
  return f
}

/** A looping bed of noise through one filter, its loudness slowly swelling. */
function bed(
  a: Audio,
  type: BiquadFilterType,
  hz: number,
  level: number,
  swellHz: number,
  to: AudioNode,
) {
  const { ctx } = a
  const g = gain(ctx, level, to)
  const src = ctx.createBufferSource()
  src.buffer = a.noise
  src.loop = true
  src.connect(filter(ctx, type, hz, 0.7, g))
  src.start(0, rand(0, a.noise.duration))
  const lfo = ctx.createOscillator()
  lfo.frequency.value = swellHz
  const depth = ctx.createGain()
  depth.gain.value = level * 0.6
  depth.connect(g.gain)
  lfo.connect(depth)
  lfo.start()
}

const samples = new Map<string, Promise<AudioBuffer>>()
/** Plays a recording into `out` once it has arrived, over and over if `loop`. */
function play(a: Audio, name: string, level: number, out: AudioNode, loop = false) {
  let buffer = samples.get(name)
  if (!buffer) {
    buffer = heard
      .then(() => fetch(`${import.meta.env.BASE_URL}sounds/${name}.m4a`))
      .then((r) => r.arrayBuffer())
      .then((b) => a.ctx.decodeAudioData(b))
    samples.set(name, buffer)
  }
  buffer.then(
    (b) => {
      const src = a.ctx.createBufferSource()
      src.buffer = b
      src.loop = loop
      const g = gain(a.ctx, level, out)
      src.connect(g)
      src.onended = () => g.disconnect()
      src.start()
    },
    () => samples.delete(name), // a sound that fails to load is only silence
  )
}

function engine() {
  if (audio) return audio
  const ctx = new AudioContext()
  const master = gain(ctx, muted ? 0 : 0.8, ctx.destination)
  const noise = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate)
  const d = noise.getChannelData(0)
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
  audio = { ctx, master, noise, city: gain(ctx, 0, master), crowd: gain(ctx, 0, master) }
  ctx.onstatechange = emit
  if (import.meta.env.DEV) {
    const meter = ctx.createAnalyser()
    master.connect(meter)
    ;(window as unknown as { __sound: object }).__sound = { ctx, meter, audio }
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) void ctx.suspend()
    else void ctx.resume()
  })
  // the sound button does its own unlocking, or its first click would turn the sound straight off
  const unlock = (e: Event) => {
    if (!(e.target as Element).closest?.('[data-sound]')) void ctx.resume()
  }
  addEventListener('pointerdown', unlock)
  addEventListener('keydown', unlock)
  void ctx.resume() // allowed already if the browser trusts the site
  return audio
}

/** The city (traffic, horns, the sea where there is one) and the crowd of a stadium, both silent until `setMix`. */
export function startAmbience(place: string) {
  const sea = place === 'in'
  const a = engine()
  const { ctx, city, crowd } = a
  const cityBus = gain(ctx, 1, city)
  const crowdBus = gain(ctx, 1, crowd)
  play(a, 'crowd', 0.9, crowdBus, true)
  if (sea) {
    // Mumbai: recorded street and shore
    play(a, 'traffic', 0.8, cityBus, true)
    play(a, 'sea', 0.6, cityBus, true)
  } else if (place === 'de') {
    play(a, 'munich', 0.8, cityBus, true)
  } else {
    bed(a, 'lowpass', 220, 0.3, 0.07, cityBus) // road rumble
    bed(a, 'bandpass', 900, 0.03, 0.23, cityBus) // tyres
  }

  const horn = () => {
    const t = ctx.currentTime + 0.05
    const g = gain(ctx, 0, cityBus)
    const tone = filter(ctx, 'lowpass', rand(900, 2200), 1, g)
    const pitch = rand(330, 520)
    const level = rand(0.02, 0.09) // near and far
    const beeps = Math.random() < 0.4 ? 2 : 1
    const len = rand(0.15, 0.45)
    for (let b = 0; b < beeps; b++) {
      const at = t + b * (len + 0.1)
      g.gain.setTargetAtTime(level, at, 0.01)
      g.gain.setTargetAtTime(0, at + len, 0.03)
    }
    for (const f of [pitch, pitch * 1.26]) {
      const o = ctx.createOscillator()
      o.type = 'square'
      o.frequency.value = f
      o.connect(tone)
      o.start(t)
      o.stop(t + beeps * (len + 0.1) + 0.2)
    }
  }
  let horns = 0
  const nextHorn = () => {
    if (ctx.state === 'running') horn()
    horns = window.setTimeout(nextHorn, rand(600, 2600))
  }
  if (place === 'au') nextHorn()
  // Munich: a recorded horn, some nearer than others
  const nextHonk = () => {
    if (!muted && ctx.state === 'running' && city.gain.value > 0.2)
      play(a, 'horn', rand(0.25, 0.8), cityBus)
    horns = window.setTimeout(nextHonk, rand(3000, 9000))
  }
  if (place === 'de') horns = window.setTimeout(nextHonk, rand(1000, 3000))

  let claps = 0
  const nextApplause = () => {
    if (!muted && ctx.state === 'running' && crowd.gain.value > 0.2)
      play(a, 'applause', 0.8, crowdBus)
    claps = window.setTimeout(nextApplause, rand(12000, 25000))
  }
  claps = window.setTimeout(nextApplause, rand(4000, 8000))

  return () => {
    clearTimeout(horns)
    clearTimeout(claps)
    cityBus.disconnect()
    crowdBus.disconnect()
  }
}

/** The crowd's applause, now. */
export function applaud() {
  if (isOn() && audio) play(audio, 'applause', 1, audio.master)
}

export function setMix(levels: { city: number; crowd: number }) {
  if (!audio) return
  const t = audio.ctx.currentTime
  audio.city.gain.setTargetAtTime(levels.city, t, 0.4)
  audio.crowd.gain.setTargetAtTime(levels.crowd, t, 0.4)
}

function toggle() {
  // read before engine(): a context created by this very click can already be running
  const wasOn = isOn()
  const a = engine()
  muted = wasOn
  a.master.gain.setTargetAtTime(muted ? 0 : 0.8, a.ctx.currentTime, 0.05)
  if (!muted) wanted()
  void a.ctx.resume()
  try {
    localStorage.setItem('muted', muted ? '1' : '0')
  } catch {
    // as above
  }
  emit()
}

export function useSound() {
  const on = useSyncExternalStore((f) => {
    listeners.add(f)
    return () => listeners.delete(f)
  }, isOn)
  return [on, toggle] as const
}
