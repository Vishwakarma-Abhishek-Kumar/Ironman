import type * as THREE from 'three'
import type { Rig } from '../three/armour'
/** az: orbit angle, el: height above target, y: target height */
export interface Shot { t: number; az: number; el: number; dist: number; y: number }
/**
 * A suit's own assembly. `update` is a pure function of local time, so a sequence can be
 * scrubbed, replayed or captured at any moment.
 */
export interface Sequence { props: THREE.Object3D; shots: Shot[]; captions: [number, string][]; update(t: number): void; dispose(): void }
export type SequenceFactory = (rig: Rig, duration: number) => Sequence
export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v))
export const span = (t: number, a: number, b: number) => clamp((t - a) / (b - a))
export const ease = { inOut: (t: number) => t * t * t * (t * (t * 6 - 15) + 10), out: (t: number) => 1 - (1 - t) ** 4, in: (t: number) => t ** 4 }
export function disposeTree(o: THREE.Object3D) { o.traverse(c => { const m = c as THREE.Mesh; m.geometry?.dispose(); (Array.isArray(m.material) ? m.material : [m.material]).forEach(x => x?.dispose()) }); o.removeFromParent() }
