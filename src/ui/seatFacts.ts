/** How far a seat at (x, height y, z), in metres from the middle, is from the pitch and how high it sits. */
export function seatFacts(x: number, y: number, z: number) {
  const flat = Math.hypot(x, z)
  return {
    distance: Math.round(flat),
    height: Math.round(y),
    down: Math.round((Math.atan2(y, flat) * 180) / Math.PI),
  }
}
