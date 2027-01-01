import { City } from './surroundings/City'
import { Exterior } from '../shared/Models'
import { Ground } from './surroundings/Ground'
import { Players } from '../shared/Players'
import { SceneShell } from '../shared/SceneShell'

export default function Scene() {
  return (
    <SceneShell>
      <Ground />
      <Players />
      <City />
      <Exterior />
    </SceneShell>
  )
}
