import { useEffect, useState } from 'react'
import { stadium } from '../stadiums/current'

const MESSAGES = [
  'Rolling the pitch',
  'Marking the crease',
  'Polishing the ball',
  'Setting the field',
  'Counting the over',
  'Raising the floodlights',
  'Filling the stands',
  'Waiting for the toss',
]

const FOOTBALL = [
  'Mowing the pitch',
  'Chalking the lines',
  'Pumping up the ball',
  'Hanging the nets',
  'Inflating the cushions',
  'Switching on the lights',
  'Filling the stands',
  'Waiting for kick-off',
]
const LINES = stadium.flag === 'de' ? FOOTBALL : MESSAGES

const START = Math.floor(Math.random() * LINES.length)

/** A line about the ground's game whose dots grow . .. ... every 0.4s; the line changes every 4 ticks. */
export function CricketLine() {
  const [t, setT] = useState(0)
  useEffect(() => {
    const id = setInterval(() => setT((n) => n + 1), 400)
    return () => clearInterval(id)
  }, [])
  return (
    <>
      {LINES[(START + Math.floor(t / 4)) % LINES.length]}{' '}
      <span className="inline-block w-[1.1em] text-left">{'.'.repeat((t % 3) + 1)}</span>
    </>
  )
}
