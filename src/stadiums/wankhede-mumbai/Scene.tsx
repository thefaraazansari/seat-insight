import { City } from './surroundings/City'
import { Exterior } from '../shared/Models'
import { Fence } from './surroundings/Fence'
import { Ground } from './surroundings/Ground'
import { Players } from '../shared/Players'
import { SceneShell } from '../shared/SceneShell'

export default function Scene() {
  return (
    <SceneShell>
      <Ground />
      <Players />
      <Fence />
      <City />
      <Exterior />
    </SceneShell>
  )
}
