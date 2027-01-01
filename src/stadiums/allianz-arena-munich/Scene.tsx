import { Match } from './Match'
import { City } from './surroundings/City'
import { Facade } from './surroundings/Facade'
import { Ground } from './surroundings/Ground'
import { SceneShell } from '../shared/SceneShell'

export default function Scene() {
  return (
    <SceneShell>
      <Ground />
      <Match />
      <City />
      <Facade />
    </SceneShell>
  )
}
