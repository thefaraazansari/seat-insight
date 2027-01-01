import { MeshPhysicalMaterial, MeshStandardMaterial, type Object3D } from 'three'

/** What the cricketers and footballers share: the model of scripts/blender/models.py, its cloth and its joints. */
export const THIGH = 0.46
export const SHIN = 0.42

const mats: Record<string, MeshStandardMaterial> = {}
export const mat = (c: string) =>
  (mats[c] ??= new MeshStandardMaterial({ color: c, roughness: 0.6, vertexColors: true }))

// shirts, shorts and socks: woven polyester, with the soft edge sheen of cloth
const cloths: Record<string, MeshPhysicalMaterial> = {}
export const cloth = (c: string) =>
  (cloths[c] ??= new MeshPhysicalMaterial({
    color: c,
    roughness: 0.85,
    sheen: 0.6,
    sheenRoughness: 0.5,
    sheenColor: '#ffffff',
    vertexColors: true,
  }))

/** The bones a pose turns, `legs` and `arms` left (L) first. */
export const jointsOf = (joint: (name: string) => Object3D) => ({
  hips: joint('hips'),
  torso: joint('torso'),
  head: joint('head'),
  legs: (['L', 'R'] as const).map((s) => [
    joint(`thigh${s}`),
    joint(`shin${s}`),
    joint(`foot${s}`),
  ]),
  arms: (['L', 'R'] as const).map((s) => [joint(`arm${s}`), joint(`fore${s}`)]),
})
