import { useMemo, useState } from 'react'
import { seatEye, stadium } from '../stadiums/current'
import { watchSix } from '../stadiums/shared/six'
import type { SeatRef } from '../store/useStadium'
import { seatSummary } from './Booking'
import { seatFacts } from './seatFacts'
import { PRIMARY, TINTED } from './styles'

async function share(text: string) {
  const data = { title: 'SeatInsight', text, url: location.href }
  // the phone's share sheet where there is one, otherwise the clipboard
  if (navigator.share && matchMedia('(pointer: coarse)').matches) {
    await navigator.share(data).catch((e) => {
      if (e.name !== 'AbortError') throw e // closing the share sheet is not a failure
    })
    return ''
  }
  await navigator.clipboard.writeText(data.url)
  return 'Link copied'
}

/** Facts about the chosen seat, sharing a link to it, and a six (or a goal) to watch from it. */
export function SeatExtras({ seat }: { seat: SeatRef }) {
  const [copied, setCopied] = useState('')
  const facts = useMemo(
    () => seatFacts(...seatEye(seat.stand, seat.index)),
    [seat.stand, seat.index],
  )
  const rows = [
    ['Elevation', `${facts.height} m`],
    ['Distance from pitch', `${facts.distance} m`],
    ['Angle', `${facts.down}° Down`],
  ]
  return (
    <>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 px-1.5 text-sm md:w-56">
        {rows.map(([name, value]) => (
          <div key={name} className="contents">
            <dt className="text-mute">{name}</dt>
            <dd className="text-right font-semibold">{value}</dd>
          </div>
        ))}
      </dl>
      <div className="grid grid-cols-2 gap-2 md:w-36 md:grid-cols-1">
        <button type="button" className={PRIMARY} onClick={() => watchSix(seat.stand, seat.index)}>
          {stadium.flag === 'de' ? 'Watch a goal' : 'Watch a six'}
        </button>
        <button
          type="button"
          className={TINTED}
          onClick={() =>
            share(seatSummary(seat)).then(setCopied, () => setCopied('Copy the address bar'))
          }
        >
          {copied || 'Share seat'}
        </button>
      </div>
    </>
  )
}
