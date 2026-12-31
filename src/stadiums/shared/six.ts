import { useStadium } from '../../store/useStadium'
import { seatEye } from '../current'

/**
 * A six on request. The match in the middle runs on its own clock: asking for one jumps that clock to the next
 * ball's release and sends that ball to the seat.
 */
export const six = {
  offset: 0,
  /** number of the delivery that is the requested six */
  loop: -1,
  /** the seat the ball is heading for, while the request has not been picked up */
  asked: null as [number, number, number] | null,
  to: [0, 0, 0] as [number, number, number],
}

export function watchSix(stand: number, index: number) {
  six.asked = seatEye(stand, index)
  useStadium.setState({ watching: true })
}
