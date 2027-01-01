import { useFrame, useThree } from '@react-three/fiber'
import type CC from 'camera-controls'
import { type RefObject, useEffect, useRef } from 'react'
import { CatmullRomCurve3, Vector3 } from 'three'
import { useStadium } from '../../store/useStadium'
import { stadium } from '../current'
import { clockUniform, tourShot } from './surface'
import { CRUISE, ease, pacing, RISE } from './tourTiming'

const DURATION = stadium.flag === 'au' ? 42 : stadium.flag === 'de' ? 33 : 35 // seconds
// how far along the way the drone meets the firework: over the roof at the MCG, on the last climb at Wankhede,
// as on the low runs the burst would be on the ground
const MEET = stadium.flag === 'au' ? 0.62 : stadium.flag === 'de' ? 0.55 : 0.88
// when to fire it (share of DURATION), so it has opened a second before the drone arrives; MEET is in the
// cruising part, so the first two terms undo the easing
const FIRE = MEET / CRUISE + RISE / 2 - 1 / DURATION

/**
 * MCG: drop down, run along the road, glide over the park trees, pass just above the roof, come back low past
 * the buildings and the rail yards, then climb to the start. [drone x, height, z, then the point it looks at]; the pitch is at 0, 0, 0.
 */
const MCG_ROUTE = [
  [55, 130, 305, 55, 0, 60], // drop down and to the right, moving forward
  [105, 40, 250, 108, 5, 110], // the road, close up
  [180, 34, 202, 200, 8, 55], // one wide curve to the right, into the park
  [222, 30, 120, 236, 10, -35], // over the trees, looking far ahead so the view hardly turns
  [232, 30, 30, 232, 10, -120],
  [222, 30, -60, 196, 10, -205],
  [190, 50, -138, 90, 15, -205], // out of the trees and up
  [100, 105, -165, 10, 20, -60], // a short pass just above the roof
  [-40, 118, -175, -20, 20, 0],
  [-150, 95, -140, -130, 20, -40],
  [-222, 54, -104, -150, 15, 10], // low past the buildings
  [-233, 34, 33, -170, 8, 140], // and beside the rail yards
  [-185, 34, 145, -70, 10, 190],
  [-122, 110, 274, 0, 0, 20], // climb back
] as const

/**
 * Wankhede: drop down, follow the railway, circle close round the stadium, run along Marine Drive and climb back,
 * in fixed places because the railway and the coast are fixed. [drone x, height, z, then the point it looks at];
 * the pitch is at 0, 0, 0, the tracks run past on the +x side and the sea is at x below -200.
 */
const CITY_ROUTE = [
  [15, 115, 250, 10, 0, 0], // drop down, moving forward, still facing the ground
  [88, 52, 228, 60, 10, -10],
  [140, 36, 165, 90, 14, -30], // the railway and road
  [146, 36, 75, 80, 20, -50], // on towards the stadium
  [142, 56, -15, 40, 22, -45],
  [112, 72, -95, 0, 20, -20], // close round the stadium
  [35, 80, -142, -25, 18, 0],
  [-60, 82, -132, -55, 16, 25],
  [-145, 72, -80, -100, 12, 45], // peel off towards Marine Drive
  [-210, 50, 10, -150, 8, 120],
  [-232, 36, 120, -175, 8, 190], // low along the coast, just off the shore
  [-240, 44, 230, -140, 10, 180],
  [-225, 100, 320, -60, 12, 80], // turn to face the stadium and climb
  [-130, 190, 340, -10, 5, 10],
] as const

/**
 * Munich: one smooth loop round the arena. Drop fast on the right, looking at the motorway and the trees, then hold
 * on the arena so the view only turns as the drone does: rise to see into the bowl, dive to the trains on the west and climb back.
 * [drone x, height, z, then the point it looks at]; the pitch is at 0, 0, 0.
 */
const MUNICH_ROUTE = [
  [78, 150, 290, 200, 0, 130], // turn to the right
  [200, 60, 200, 270, 0, 40], // the road and the trees
  [228, 20, 75, 262, 4, -90], // low along the road
  [222, 20, -60, 130, 10, -150], // swing round to the arena
  [163, 90, -163, 0, 12, 0], // rise
  [35, 160, -197, 0, 8, 0], // the pitch in view
  [-85, 150, -181, 0, 8, 0],
  [-213, 80, -149, 0, 12, 0], // dive
  [-385, 38, -45, 0, 6, 0], // outside the tracks, the trains in front
  [-350, 38, 100, 0, 6, 0],
  [-237, 85, 199, 0, 12, 0], // climb back
  [-160, 180, 277, 0, 5, 0],
] as const

// [from, to, extra time per metre] between waypoints (counting the start as 0): at the MCG a quick drop, then
// quickly over the trees, easing into the turn after them; in Munich faster on both ways down
const PACE =
  stadium.flag === 'au'
    ? [
        [0, 2, -0.4],
        [3, 6, -0.5],
        [6, 8, 0.4],
      ]
    : stadium.flag === 'de'
      ? [
          [0, 3, -0.4],
          [7, 9, -0.4],
        ]
      : []

/** How much of the starting framing (the lift that clears the bottom card) is kept: all at both ends, none between. */
const cardRoom = (e: number) => {
  const k = e < 0.18 ? 1 - e / 0.18 : e > 0.82 ? (e - 0.82) / 0.18 : 0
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
  const flight = useRef<{
    eye: CatmullRomCurve3
    look: CatmullRomCurve3
    pace: (t: number) => number
    t: number
  } | null>(null)

  useEffect(() => {
    const c = controls.current
    if (!touring || !c) return
    const eye = c.getPosition(new Vector3())
    const look = c.getTarget(new Vector3())
    const route =
      stadium.flag === 'au' ? MCG_ROUTE : stadium.flag === 'de' ? MUNICH_ROUTE : CITY_ROUTE
    const way = route.map(
      (k) => [new Vector3(k[0], k[1], k[2]), new Vector3(k[3], k[4], k[5])] as const,
    )
    // open curves that start and end at the starting view: the first move heads straight for the first point,
    // with no pull from the way the flight ends
    const path = new CatmullRomCurve3([eye, ...way.map((k) => k[0]), eye])
    const pace = pacing(path, PACE)
    flight.current = {
      eye: path,
      look: new CatmullRomCurve3([look, ...way.map((k) => k[1]), look]),
      pace,
      t: 0,
    }
    const spot = path.getPoint(path.getUtoTmapping(pace(MEET), 0))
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
    const e = ease(f.t)
    const u = f.eye.getUtoTmapping(f.pace(e), 0) // by distance, so the waypoints' spacing sets no speed
    camera.position.copy(f.eye.getPoint(u))
    camera.lookAt(f.look.getPoint(u))
    // roll like a drone banking into its turns, level again at both ends
    // not in Munich, where the view is held steady
    if (stadium.flag !== 'de')
      camera.rotateZ(0.07 * Math.sin(e * Math.PI * 6) * Math.sin(e * Math.PI))
    if (controls.current) setShift(controls.current, cardRoom(e))
    if (f.t === 1) useStadium.getState().setTouring(false)
  })

  return null
}
