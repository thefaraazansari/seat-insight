import { Canvas } from '@react-three/fiber'
import type { ReactNode } from 'react'
import { STANDS } from '../current'
import { BlockPickers, StandLabels } from './Blocks'
import { CameraRig } from './CameraRig'
import { Effects } from './Effects'
import { Environment } from './Environment'
import { StandView } from './Stand'

/** The canvas every ground is drawn on: its own ground and surroundings go between the sky and the stands. */
export function SceneShell({ children }: { children: ReactNode }) {
  return (
    <Canvas
      shadows="percentage"
      dpr={[1, 1.5]}
      camera={{ fov: 50, near: 0.1, far: 6000, position: [0, 320, 380] }}
      gl={{ antialias: true }}
    >
      <Environment />
      {children}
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
