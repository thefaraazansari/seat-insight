import { stadiums, stadiumSlug } from './catalog'
import { createLayout } from './createLayout'

/**
 * The stadium the app shows, picked by the `stadium` URL parameter (a key of stadiums.json). Each stadium keeps its
 * code in its own folder (Scene.tsx, surroundings/, scripts/), named by `folder` in the JSON.
 * Layout is built here, once, so the rest of the app can use these exports as plain values.
 */
export { stadiumSlug }
export const stadium = stadiums[stadiumSlug]

const scenes = import.meta.glob('./*/Scene.tsx') as Record<
  string,
  () => Promise<typeof import('./wankhede-mumbai/Scene')>
>
const maps = import.meta.glob('./*/data/osm.json')
export type { RowInfo, SeatSet, Stand } from './createLayout'
export const {
  SLUG,
  A,
  B,
  STANDS,
  TIER_NAMES,
  levelsOf,
  PROFILE,
  STRIPS,
  ROWS,
  OUTER,
  TOP,
  buildStrip,
  buildTerrace,
  buildRoof,
  buildRim,
  buildMasts,
  SEATS,
  seatLabel,
  seatEye,
  standView,
  buildBlockPatch,
  blockView,
  blockSurface,
  levelAnchor,
  blockName,
  PITCH_BEARING,
  ptOnStand,
  outerRadiusAt,
  TOWERS,
} = createLayout(stadium)
export const loadScene = scenes[`./${stadium.folder}/Scene.tsx`]
export const preloadStadium = () => void maps[`./${stadium.folder}/data/osm.json`]?.()
