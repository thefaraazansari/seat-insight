import { useFrame, useThree } from '@react-three/fiber'
import type CC from 'camera-controls'
import { type RefObject, useEffect, useRef } from 'react'
import { CatmullRomCurve3, Vector3 } from 'three'
import { useStadium } from '../../store/useStadium'
import { clockUniform, tourShot } from './surface'

const DURATION = 28 // seconds
// how far along the way the drone meets the firework: low over the streets, looking ahead
const MEET = 0.33
// when to fire it (share of DURATION), so it has opened a second before the drone arrives;
// the first term undoes the take-off easing below
const FIRE = 0.5 - Math.sin(Math.asin(1 - 2 * MEET) / 3) - 1 / DURATION

/**
 * The drone's way round the city between leaving and coming back to where you were:
 * [degrees round from the start, metres out from the pitch, height, then the same three for the point it looks at].
 */
const ROUTE = [
  [40, 520, 300, 0, 0, 0], // lift away, turning
  [90, 620, 85, 150, 260, 0], // swoop down over the streets
  [120, 380, 125, 225, 0, 0], // skim in, turning towards the ground
  [165, 250, 160, 305, 10, 0], // start climbing while the whole ground is still in the picture
  [230, 310, 320, 310, 25, 125], // rise past the roof
  [275, 420, 395, 330, 220, 25], // climb high and twist away
  [285, 655, 245, 20, 150, 10], // the whole city
] as const

const at = (from: number, deg: number, r: number, y: number) => {
  const a = from + (deg * Math.PI) / 180
  return new Vector3(Math.sin(a) * r, y, Math.cos(a) * r)
}

/** How much of the room for the bottom card the picture keeps: all of it at both ends, none in between. */
const cardRoom = (e: number) => {
  const k = e < 0.1 ? 1 - e / 0.1 : e > 0.8 ? (e - 0.8) / 0.2 : 0
  return k * k * (3 - 2 * k)
}

/** Flies the camera round the city while `touring`, ending exactly where it began. */
export function CityTour({
  controls,
  setShift,
}: {
  controls: RefObject<CC | null>
  /** how much of the room for the bottom card to keep, 0 to 1 */
  setShift: (c: CC, share: number) => void
}) {
  const touring = useStadium((s) => s.touring)
  const camera = useThree((s) => s.camera)
  const flight = useRef<{ eye: CatmullRomCurve3; look: CatmullRomCurve3; t: number } | null>(null)

  useEffect(() => {
    const c = controls.current
    if (!touring || !c) return
    const eye = c.getPosition(new Vector3())
    const look = c.getTarget(new Vector3())
    const from = Math.atan2(eye.x - look.x, eye.z - look.z)
    flight.current = {
      // closed loops, so the last stretch leads back to the starting view
      eye: new CatmullRomCurve3([eye, ...ROUTE.map((k) => at(from, k[0], k[1], k[2]))], true),
      look: new CatmullRomCurve3([look, ...ROUTE.map((k) => at(from, k[3], k[4], k[5]))], true),
      t: 0,
    }
    const meet = flight.current.eye
    const spot = meet.getPoint(meet.getUtoTmapping(MEET, 0))
    tourShot.value.set(spot.x, spot.y, spot.z, -1)
    c.enabled = false
    // a scroll or pinch over the hidden controls must not scroll or zoom the page
    const block = (e: Event) => e.preventDefault()
    window.addEventListener('wheel', block, { passive: false })
    return () => {
      window.removeEventListener('wheel', block)
      const done = flight.current?.t === 1
      flight.current = null
      tourShot.value.w = -1
      c.enabled = true
      // hand the camera back to the controls at the start. A finished flight is already there, so put it
      // exactly; one cut short glides from where it is
      if (!done)
        void c.setLookAt(camera.position.x, camera.position.y, camera.position.z, 0, 0, 0, false)
      void c.setLookAt(eye.x, eye.y, eye.z, look.x, look.y, look.z, !done)
    }
  }, [touring, controls, camera])

  useFrame((_, dt) => {
    const f = flight.current
    if (!f) return
    // capped, so a stalled frame does not skip part of the flight
    f.t = Math.min(1, f.t + Math.min(dt, 0.1) / DURATION)
    if (f.t >= FIRE && tourShot.value.w < 0) tourShot.value.w = clockUniform.value
    const e = f.t * f.t * (3 - 2 * f.t) // gentle take-off and landing
    const u = f.eye.getUtoTmapping(e, 0) // constant speed along the path
    camera.position.copy(f.eye.getPoint(u % 1))
    camera.lookAt(f.look.getPoint(u % 1))
    // roll like a drone banking into its turns, level again at both ends
    camera.rotateZ(0.2 * Math.sin(e * Math.PI * 6) * Math.sin(e * Math.PI))
    if (controls.current) setShift(controls.current, cardRoom(e))
    if (f.t === 1) useStadium.getState().setTouring(false)
  })

  return null
}
