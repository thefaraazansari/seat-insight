import { Canvas } from '@react-three/fiber'
import { useState } from 'react'
import { STANDS } from './data/layout'
import { BlockPickers, StandLabels } from '../shared/Blocks'
import { City } from './surroundings/City'
import { CameraRig } from '../shared/CameraRig'
import { Effects, SlowGuard } from '../shared/Effects'
import { Environment } from '../shared/Environment'
import { Fence } from './surroundings/Fence'
import { Ground } from './surroundings/Ground'
import { Players } from '../shared/Players'
import { StandView } from '../shared/Stand'

export default function Scene() {
  const [slow, setSlow] = useState(false)
  return (
    <Canvas
      shadows="percentage"
      dpr={slow ? 1 : [1, 1.5]}
      camera={{ fov: 50, near: 0.1, far: 6000, position: [0, 320, 380] }}
      gl={{ antialias: true }}
    >
      <Environment />
      <Ground />
      <Players />
      <Fence />
      <City />
      {STANDS.map((s) => (
        <StandView key={s.id} i={s.id} />
      ))}
      <BlockPickers />
      <StandLabels />
      <CameraRig />
      <Effects />
      <SlowGuard onSlow={() => setSlow(true)} />
    </Canvas>
  )
}
