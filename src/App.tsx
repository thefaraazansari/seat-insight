import { lazy, Suspense, useEffect } from 'react'
import { linkedSeat, syncSeatUrl } from './stadiums/seatLink'
import { loadScene, preloadStadium, seatLabel, STANDS } from './stadiums/current'
import { zoomBy } from './stadiums/shared/CameraRig'
import { SoundButton } from './sound/SoundButton'
import { useStadium } from './store/useStadium'
import { BookingLinks } from './ui/Booking'
import { Collapse } from './ui/Collapse'
import { PanelToggle } from './ui/PanelToggle'
import { SceneError } from './ui/SceneError'
import { SeatExtras } from './ui/SeatExtras'
import { SidePanel } from './ui/SidePanel'
import { PRIMARY } from './ui/styles'
import { Cover } from './ui/Cover'
import { Loading } from './ui/Loading'
import { TimeToggle } from './ui/TimeToggle'
import { Tooltip } from './ui/Tooltip'

linkedSeat()
useStadium.subscribe(syncSeatUrl)
preloadStadium() // start fetching the city data in parallel with the scene code
const Scene = lazy(loadScene)

function ZoomButtons() {
  const btn =
    'grid size-11 cursor-pointer place-items-center text-xl leading-none transition active:scale-90 active:bg-ink/10'
  return (
    <div className="mr-2 flex shrink-0 flex-col gap-2 md:mr-0">
      <SoundButton className="glass pointer-events-auto text-ink" />
      <div className="glass pointer-events-auto flex flex-col overflow-hidden rounded-full">
        <button aria-label="Zoom in" onClick={() => zoomBy(1)} className={btn}>
          +
        </button>
        <button aria-label="Zoom out" onClick={() => zoomBy(-1)} className={btn}>
          −
        </button>
      </div>
    </div>
  )
}

function SeatOverlay() {
  const sel = useStadium((s) => s.selectedSeat)
  const open = useStadium((s) => s.panelOpen)
  const { backToBlock } = useStadium.getState()
  if (!sel) return null
  const i = seatLabel(sel.stand, sel.index)
  return (
    <div className="glass materialize pointer-events-auto mx-auto flex w-full max-w-6xl min-w-0 flex-col rounded-[28px] p-3">
      <Collapse
        open={open}
        draggable
        header={
          <div className="flex items-center justify-between gap-3 px-1.5">
            <div className="text-sm">
              <div className="font-semibold">{STANDS[sel.stand].name}</div>
              <div className="text-mute">
                {i.tier} · Block {i.block} · Row {i.row} · Seat {i.num}
              </div>
            </div>
            <PanelToggle flip />
          </div>
        }
      >
        <div className="flex flex-col gap-3 pt-3 md:flex-row md:items-center">
          <SeatExtras key={`${sel.stand}-${sel.index}`} seat={sel} />
          <div className="md:flex-1">
            <BookingLinks />
          </div>
          <div className="md:w-52">
            <button onClick={backToBlock} className={PRIMARY}>
              Choose different seat
            </button>
            <div className="mt-2 text-center text-xs text-mute">
              Scroll or pinch to zoom
              <br />
              Drag to look around
            </div>
          </div>
        </div>
      </Collapse>
    </div>
  )
}

export default function App() {
  const time = useStadium((s) => s.time)
  useEffect(() => {
    document.documentElement.dataset.time = time
  }, [time])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      const s = useStadium.getState()
      if (s.touring) s.setTouring(false)
      else s.back()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  const mode = useStadium((s) => s.mode)
  const touring = useStadium((s) => s.touring)
  const watching = useStadium((s) => s.watching)
  const hidden = touring || watching
  const canTour = useStadium((s) => s.ready && s.arrived && s.mode === 'overview')

  return (
    <div className="relative h-full w-full overflow-hidden">
      <SceneError>
        <Suspense fallback={<Loading />}>
          <Scene />
        </Suspense>
      </SceneError>
      {/* during the city tour every control is hidden; a tap anywhere ends it (Escape does too) */}
      {touring && (
        <div
          aria-hidden
          className="absolute inset-0 touch-none"
          onClick={() => useStadium.getState().setTouring(false)}
        />
      )}
      <div
        inert={hidden}
        className={`pointer-events-none absolute inset-0 transition-[visibility] duration-[1600ms] ${hidden ? 'faded invisible' : ''}`}
      >
        <header className="absolute inset-x-0 top-0 flex items-center justify-between p-3 md:p-4">
          <a
            href={import.meta.env.BASE_URL}
            title="Choose another stadium"
            className="glass pointer-events-auto rounded-full px-4 py-2 text-sm font-semibold tracking-tight text-ink no-underline active:scale-[.97]"
          >
            Sight<span className="text-accent">Screen</span>
          </a>
          <div className="pointer-events-auto flex items-center gap-1 sm:gap-2">
            {canTour && (
              <button
                onClick={() => useStadium.getState().setTouring(true)}
                aria-label="City view"
                className="glass flex cursor-pointer items-center gap-1.5 self-stretch whitespace-nowrap rounded-full !bg-accent px-3 py-2 text-sm font-semibold !text-accent-ink hover:brightness-110 active:scale-[.97] sm:px-4"
              >
                <svg
                  aria-hidden
                  viewBox="0 0 24 24"
                  className="size-4"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M3 7h12v10H3zM15 10.5 21 7v10l-6-3.5" />
                </svg>
                <span className="hidden sm:inline">City View</span>
              </button>
            )}
            <TimeToggle />
          </div>
        </header>
        {/* the card, then the sound and zoom buttons: beside it on wide screens, above it on phones */}
        <div className="absolute inset-x-2 bottom-2 flex flex-col-reverse items-end gap-2 md:right-6 md:bottom-4 md:left-4 md:flex-row md:justify-end md:gap-6">
          <SidePanel />
          {mode === 'seat' && <SeatOverlay />}
          <ZoomButtons />
        </div>
      </div>
      <Tooltip />
      <Cover />
    </div>
  )
}
