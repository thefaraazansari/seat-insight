/** Loudness of the city and the crowd (0..1) for a camera `distance` from the middle of the ground. */
export function mix(distance: number, inside: boolean, rest: number) {
  const near = 150
  const far = rest * 0.95
  const t = inside ? 1 : Math.min(1, Math.max(0, (far - distance) / (far - near)))
  const crowd = t * t * (3 - 2 * t)
  return { city: 1 - 0.9 * crowd, crowd }
}
