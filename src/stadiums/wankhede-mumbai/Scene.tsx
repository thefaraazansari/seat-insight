import { Canvas } from '@react-three/fiber'
import { STANDS } from './data/layout'
import { BlockPickers, StandLabels } from '../shared/Blocks'
import { City } from './surroundings/City'
import { CameraRig } from '../shared/CameraRig'
import { Effects } from '../shared/Effects'
import { Environment } from '../shared/Environment'
import { Exterior } from '../shared/Models'
import { Fence } from './surroundings/Fence'
import { Ground } from './surroundings/Ground'
import { Players } from '../shared/Players'
import { StandView } from '../shared/Stand'

export default function Scene() {
  return (
    <Canvas
      shadows="percentage"
      dpr={[1, 1.5]}
      camera={{ fov: 50, near: 0.1, far: 6000, position: [0, 320, 380] }}
      gl={{ antialias: true }}
    >
      <Environment />
      <Ground />
      <Players />
      <Fence />
      <City />
      <Exterior />
      {STANDS.map((s) => (
        <StandView key={s.id} i={s.id} />
      ))}
      <BlockPickers />
      <StandLabels />
      <CameraRig />
      <Effects />
    </Canvas>
  )
}
