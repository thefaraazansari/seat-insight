import { CameraControls } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import CC from 'camera-controls'
import { useEffect, useRef } from 'react'
import { type PerspectiveCamera, Spherical } from 'three'
import { blockView, seatEye, stadium, standView } from '../current'
import { useStadium } from '../../store/useStadium'
import { setMix, startAmbience } from '../../sound/engine'
import { mix } from '../../sound/mix'
import { CityTour } from './CityTour'

const { ACTION } = CC

/**
 * On wide screens the picture is pushed up by a fixed number of pixels so the stadium sits clear of the bottom card.
 * A view offset (not a focal offset) keeps the point you zoom into and orbit around exactly on the pitch at any zoom.
 */
const SHIFT_PX = { overview: 90, stand: 45, seat: 0 }
let shift = 0
let shiftRaf = 0
const applyShift = (c: CC) => {
  const cam = c.camera as PerspectiveCamera
  const w = window.innerWidth
  const h = window.innerHeight
  if (Math.abs(shift) < 0.5) cam.clearViewOffset()
  else cam.setViewOffset(w, h, 0, shift, w, h)
}
function moveShift(c: CC, to: number, animate: boolean) {
  cancelAnimationFrame(shiftRaf)
  const from = shift
  const t0 = performance.now()
  const step = () => {
    const k = animate ? Math.min(1, (performance.now() - t0) / 600) : 1
    shift = from + (to - from) * (1 - (1 - k) ** 3)
    applyShift(c)
    if (k < 1) shiftRaf = requestAnimationFrame(step)
  }
  step()
}
/** The room for the bottom card: only wide screens make it, and a seat view does not. */
const cardShift = () => (window.innerWidth >= 768 ? SHIFT_PX[useStadium.getState().mode] : 0)
/** The drone tour shows the pitch dead centre, so it takes the card's room away and hands it back as it lands. */
const setTourShift = (c: CC, share: number) => moveShift(c, cardShift() * share, false)
let ctrl: CC | null = null
let introDone = false
/** how much closer the resting overview sits than the base (0, 320, 380) view */
const OVERVIEW_ZOOM = stadium.cameraZoom
const OV_Y = 320 / OVERVIEW_ZOOM
const OV_Z = 380 / OVERVIEW_ZOOM
/** the way the resting overview faces */
const HEADING = ((stadium.heading ?? 0) * Math.PI) / 180

/** Multiplies how close the view is (above 1 is closer): dolly normally, lens zoom in first-person seat view. */
function scaleZoom(c: CC, factor: number) {
  // start from where the camera is heading, not where it is, so quick clicks and pinches add up
  if (useStadium.getState().mode === 'seat') {
    const zoom = (JSON.parse(c.toJSON()) as { zoom: number }).zoom
    void c.zoomTo(Math.min(c.maxZoom, Math.max(c.minZoom, zoom * factor)), true)
  } else {
    const distance = c.getSpherical(new Spherical(), true).radius / factor
    void c.dollyTo(Math.min(c.maxDistance, Math.max(c.minDistance, distance)), true)
  }
}

/** Zoom in (+1) or out (-1) from the on-screen buttons. */
export function zoomBy(dir: 1 | -1) {
  if (ctrl) scaleZoom(ctrl, dir > 0 ? 1.8 : 1 / 1.8)
}

function setLimits(c: CC, kind: 'overview' | 'stand' | 'seat') {
  const seat = kind === 'seat'
  c.minDistance = seat ? 0.001 : kind === 'stand' ? 12 : 60
  c.maxDistance = seat ? 1000 : kind === 'stand' ? 190 : 900
  c.camera.near = kind === 'overview' ? 3 : kind === 'stand' ? 1 : 1
  c.camera.updateProjectionMatrix()
  c.minPolarAngle = seat ? 0 : 0.12
  c.maxPolarAngle = seat ? Math.PI : 1.5
  c.azimuthRotateSpeed = c.polarRotateSpeed = seat ? -0.45 : 1
  c.dollySpeed = 1.1 // wheel, trackpad and pinch zoom 10% faster than the library default
  c.mouseButtons.wheel = seat ? ACTION.ZOOM : ACTION.DOLLY
  c.mouseButtons.right = seat ? ACTION.NONE : ACTION.TRUCK
  c.touches.two = seat ? ACTION.TOUCH_ZOOM : ACTION.TOUCH_DOLLY_TRUCK
  c.minZoom = 0.8
  c.maxZoom = 3.5
  if (!seat) void c.zoomTo(1, true)
}

export function CameraRig() {
  const ref = useRef<CC>(null)
  const mode = useStadium((s) => s.mode)
  const active = useStadium((s) => s.activeStand)
  const tier = useStadium((s) => s.activeTier)
  const block = useStadium((s) => s.activeBlock)
  const first = useRef(true)

  useEffect(() => startAmbience(stadium.flag), [])
  const heard = useRef(Number.NaN)
  useFrame(({ camera }) => {
    const s = useStadium.getState()
    if (!s.ready) return
    // during the tour only the drone's position counts, not the view it took off from
    const levels = mix(
      camera.position.length(),
      !s.touring && s.mode !== 'overview',
      Math.hypot(OV_Y, OV_Z),
    )
    // picking a stand or a block is quiet: the crowd is heard from the whole-ground and seat views only
    if (s.mode === 'stand') levels.crowd = 0
    const loud = levels.crowd - levels.city
    if (Math.abs(loud - heard.current) < 0.02) return // NaN at first, so the first level is sent
    heard.current = loud
    setMix(levels)
  })

  // a tour that was cut short still has to hand the card's room back
  const touring = useStadium((s) => s.touring)
  useEffect(() => {
    if (ref.current && !touring) moveShift(ref.current, cardShift(), true)
  }, [touring])

  useEffect(() => {
    const c = ref.current
    if (!c) return
    ctrl = c
    if (import.meta.env.DEV) (window as unknown as { __cc: CC }).__cc = c
    c.smoothTime = 0.55
    // A trackpad pinch arrives as a wheel event with ctrlKey set, which the library always treats as a small
    // lens zoom. Take it over, so it moves the camera as far as scrolling and the buttons do.
    const onPinch = (e: WheelEvent) => {
      const view = document.querySelector('canvas')?.parentElement?.parentElement
      if (!e.ctrlKey || !view?.contains(e.target as Node)) return
      e.preventDefault()
      e.stopPropagation()
      // capped, as Ctrl with a mouse wheel reports far bigger steps than a pinch
      scaleZoom(c, Math.exp(-Math.max(-25, Math.min(25, e.deltaY)) * 0.015))
    }
    window.addEventListener('wheel', onPinch, { capture: true, passive: false })
    // the card's room depends on the width, so work it out again (the tour looks after its own)
    const onResize = () => {
      if (!useStadium.getState().touring) moveShift(c, cardShift(), false)
    }
    window.addEventListener('resize', onResize)
    const animate = !first.current
    first.current = false
    let stale = false
    let cancelIntro: (() => void) | null = null

    // keep the focus clear of the left-hand panel on wide screens
    moveShift(c, cardShift(), animate)
    if (mode !== 'overview') {
      introDone = true
      useStadium.getState().setArrived()
    }
    if (mode === 'overview') {
      setLimits(c, 'overview')
      if (introDone)
        void c.setLookAt(OV_Z * Math.sin(HEADING), OV_Y, OV_Z * Math.cos(HEADING), 0, 0, 0, animate)
      else {
        // opening shot: a spin from the farthest zoom that ends exactly on the usual overview
        const endD = Math.hypot(OV_Y, OV_Z)
        const endP = Math.atan2(OV_Z, OV_Y)
        const from = { az: (135 * Math.PI) / 180, polar: 1.18, d: 900 }
        let t0 = 0
        const DUR = 7000
        const place = (az: number, polar: number, d: number) =>
          c.setLookAt(
            d * Math.sin(polar) * Math.sin(az),
            d * Math.cos(polar),
            d * Math.sin(polar) * Math.cos(az),
            0,
            0,
            0,
            false,
          )
        place(from.az, from.polar, from.d)
        let raf = 0
        // Zooming during the spin must not end it. Each frame, whatever moved the camera nearer or farther since
        // the last one (buttons, pinch, scroll) is kept as a ratio on top of the spin's own distance.
        let wanted = 1
        let shown = 1
        let placed = from.d
        const step = () => {
          if (!useStadium.getState().ready) {
            raf = requestAnimationFrame(step)
            return
          }
          // dragging to turn or move the view takes over from the spin
          if (c.currentAction & (ACTION.ROTATE | ACTION.TOUCH_ROTATE | ACTION.TRUCK)) {
            off()
            return
          }
          if (!t0) t0 = performance.now()
          const k = Math.min(1, (performance.now() - t0) / DUR)
          const e = 1 - (1 - k) ** 4 // ease out: fast spin at first, settling slowly
          wanted *= c.getSpherical(new Spherical(), true).radius / placed
          shown += (wanted - shown) * 0.12
          const d = (from.d + (endD - from.d) * e) * shown
          placed = Math.min(c.maxDistance, Math.max(c.minDistance, d))
          void place(from.az * (1 - e) + HEADING * e, from.polar + (endP - from.polar) * e, placed)
          if (k < 1 || Math.abs(wanted - shown) > 0.005) raf = requestAnimationFrame(step)
          else off()
        }
        const stop = () => cancelAnimationFrame(raf)
        const off = () => {
          introDone = true
          useStadium.getState().setArrived()
          stop()
        }
        raf = requestAnimationFrame(step)
        cancelIntro = stop
      }
    } else if (mode === 'stand' && active !== null) {
      setLimits(c, 'stand')
      if (block) c.minDistance = 6
      const { pos, target } = block
        ? blockView(active, block.tier, block.block)
        : standView(active, tier)
      void c.setLookAt(...pos, ...target, animate)
    } else if (mode === 'seat') {
      const sel = useStadium.getState().selectedSeat
      if (!sel) return
      setLimits(c, 'seat')
      const eye = seatEye(sel.stand, sel.index)
      const dir = [-eye[0], 1 - eye[1], -eye[2]]
      const len = Math.hypot(...dir)
      const look = eye.map((e, i) => e + (dir[i] / len) * 0.1) as [number, number, number]
      c.setLookAt(...eye, ...look, true).then(() => {
        if (stale) return
        c.camera.near = 0.1
        c.camera.updateProjectionMatrix()
        c.minPolarAngle = Math.max(0.1, c.polarAngle - 0.8)
        c.maxPolarAngle = Math.min(Math.PI - 0.1, c.polarAngle + 0.9)
      })
    }
    return () => {
      window.removeEventListener('resize', onResize)
      window.removeEventListener('wheel', onPinch, { capture: true })
      cancelIntro?.()
      cancelIntro = null
      stale = true
    }
  }, [mode, active, tier, block?.tier, block?.block])

  return (
    <>
      <CameraControls ref={ref} makeDefault />
      <CityTour controls={ref} setShift={setTourShift} />
    </>
  )
}
