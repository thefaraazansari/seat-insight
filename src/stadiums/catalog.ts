import type { StadiumData } from './createLayout'
import all from './stadiums.json'

/**
 * Which stadiums the landing page lists: set one to false and it leaves that page, though its address still opens it.
 * Keep at least one true.
 */
const VISIBLE: Record<keyof typeof all, boolean> = {
  'wankhede-stadium': true,
  'melbourne-cricket-ground': false,
  'allianz-arena-munich': true,
}

/** Every stadium of stadiums.json (plain data, no 3D code), for choosing which to load. */
export const stadiums = all as unknown as Record<string, StadiumData>
export const stadiumSlugs = Object.keys(stadiums)
/** The ones the landing page shows. */
export const listedStadiums = stadiumSlugs
  .filter((slug) => VISIBLE[slug as keyof typeof all])
  .map((slug) => stadiums[slug])

/** A stadium with a page of its own, named by the last part of the address (/seat-insight/allianz-arena-munich). */
const last = location.pathname.split('/').filter(Boolean).pop() ?? ''
export const pathSlug = last in stadiums ? last : ''

/** The stadium named by that page or by the `stadium` URL parameter, else the first listed one. */
const wanted = pathSlug || (new URLSearchParams(location.search).get('stadium') ?? '')
export const stadiumSlug = wanted in stadiums ? wanted : listedStadiums[0].slug
