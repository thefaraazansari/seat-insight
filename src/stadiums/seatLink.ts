import { useStadium } from '../store/useStadium'
import { SEATS } from './current'

// shortcut: a link stores the seat's position in its stand's list, so it moves if the seat layout changes
type State = ReturnType<typeof useStadium.getState>

/** Opens the seat named by ?seat=<stand>-<index>, if the link has one that exists. */
export function linkedSeat() {
  const m = /^(\d+)-(\d+)$/.exec(new URLSearchParams(location.search).get('seat') ?? '')
  if (!m) return
  const [stand, index] = [Number(m[1]), Number(m[2])]
  const set = SEATS[stand]
  if (!set || index >= set.x.length) return
  const { tier } = set
  useStadium.setState({
    mode: 'seat',
    activeStand: stand,
    activeTier: tier[index],
    activeBlock: { tier: tier[index], block: set.block[index] },
    selectedSeat: { stand, index },
  })
}

/** Keeps the address bar pointing at the seat being viewed. */
export function syncSeatUrl(s: State, before: State) {
  if (s.mode === before.mode && s.selectedSeat === before.selectedSeat) return
  const q = new URLSearchParams(location.search)
  if (s.mode === 'seat' && s.selectedSeat)
    q.set('seat', `${s.selectedSeat.stand}-${s.selectedSeat.index}`)
  else q.delete('seat')
  history.replaceState(null, '', `${location.pathname}?${q}${location.hash}`)
}
