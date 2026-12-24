import * as THREE from 'three'
import { dock, type Rig } from '../three/armour'
import type { AvailableSuit, SequenceId } from '../suits/types'
import { disposeTree, ease, span, type SequenceFactory, type Shot } from './types'
import { airdrop } from './sequences/airdrop'
import { encase } from './sequences/encase'
import { unpack } from './sequences/unpack'
import { sweep } from './sequences/sweep'
import { helix } from './sequences/helix'
import { weightless } from './sequences/weightless'
import { volley } from './sequences/volley'
import { wardrobe } from './sequences/wardrobe'
import { spread } from './sequences/spread'
import { armature } from './sequences/armature'
import { platform } from './sequences/platform'
import { rack } from './sequences/rack'
import { freefall } from './sequences/freefall'
import { zip } from './sequences/zip'
import { blueprint } from './sequences/blueprint'
import { layers } from './sequences/layers'
import { swarm } from './sequences/swarm'
import { press } from './sequences/press'
import { createPuppet } from './puppet'
import { lengthOf } from './puppet'
import { moveOf } from './moves'
import { homing } from './sequences/homing'

const SEQUENCES: Record<SequenceId, SequenceFactory> = { homing, airdrop, encase, unpack, sweep, helix, weightless, volley, wardrobe, spread, armature, platform, rack, freefall, zip, blueprint, layers, swarm, press }
export type Phase = 'arrival' | 'assembly' | 'core' | 'eyes' | 'stance' | 'move' | 'complete'
const INTRO = 3.2, CORE = 1.7, EYES = 1.2, STANCE = 1.8
export const totalTime = (s: AvailableSuit) => INTRO + s.assemblyDuration + CORE + EYES + STANCE + lengthOf(moveOf(s.suitId))
export const phaseAt = (s: AvailableSuit, t: number): Phase => {
  if (t >= totalTime(s) - 1e-4) return 'complete' // the clock stops at totalTime; adding phases up again can round just past it
  const a = t - INTRO - s.assemblyDuration
  return t < INTRO ? 'arrival' : a < 0 ? 'assembly' : a < CORE ? 'core' : a < CORE + EYES ? 'eyes' : a < CORE + EYES + STANCE ? 'stance' : 'move'
}

/** Runs any suit. Knows nothing about how a particular suit assembles: that lives in its sequence. */
export function createDeployment(suit: AvailableSuit, rig: Rig) {
  const seq = SEQUENCES[suit.assemblySequence](rig, suit.assemblyDuration), end = INTRO + suit.assemblyDuration
  const centre = new Map(rig.parts.map(p => [p, new THREE.Vector3(p.home.x, 0, p.home.z)]))
  const G = suit.giant ?? 1, move = moveOf(suit.suitId), begin = CORE + EYES + STANCE, length = lengthOf(move)
  const shots: Shot[] = [
    { t: 0, az: -0.35, el: 0.1, dist: 5.6 * G, y: 1.0 }, ...seq.shots.map(s => ({ ...s, t: s.t + INTRO })),
    { t: end + 1.2, az: nearest(seq.shots.at(-1)!.az, suit.focus.find(f => f.label === 'Power core')!.az), el: 0.08, dist: 1.7 * G, y: 1.38 * G },
    { t: end + CORE + 0.9, az: nearest(suit.focus.find(f => f.label === 'Power core')!.az, 0.12), el: 0.0, dist: 1.35 * G, y: 1.66 * G },
    { t: end + CORE + EYES + STANCE, az: nearest(0.12, 0.42), el: 0.0, dist: 4.5 * G, y: 0.98 * G },
    { t: end + begin + length, az: 0.42, el: 0, dist: 4.5 * G, y: 0.98 * G },
  ]
  for (let i = 1; i < shots.length; i++) shots[i].az = nearest(shots[i - 1].az, shots[i].az)
  const q = new THREE.Quaternion(), v = new THREE.Vector3()
  seq.update(suit.assemblyDuration); rig.parts.forEach(dock); const puppet = createPuppet(rig, move, G), props = new THREE.Group(); props.add(seq.props, puppet.props)
  return {
    props,
    caption: (t: number) => seq.captions.filter(c => c[0] <= t - INTRO).at(-1)?.[1] ?? '',
    update(t: number) {
      const a = t - end
      if (a < 0) seq.update(Math.max(0, t - INTRO)); else seq.update(suit.assemblyDuration)
      if (a >= 0) { rig.parts.forEach(dock); rig.root.position.y = 0 }
      const c = span(a, 0.35, CORE), flick = c > 0 && c < 0.55 ? 0.35 + 0.65 * +(Math.sin(c * 90) > -0.2) : 1
      rig.mats.core.emissiveIntensity = rig.mats.coreMax * ease.inOut(c) * flick * (1 + 0.8 * Math.sin(Math.PI * c))
      const e = span(a, CORE + 0.15, CORE + EYES * 0.8); rig.mats.eyes.emissiveIntensity = rig.mats.eyeMax * ease.out(e) * (1 + 1.2 * Math.sin(Math.PI * e))
      const s = ease.inOut(span(a, CORE + EYES, CORE + EYES + STANCE)); if (a >= 0) rig.root.position.y = -rig.hover * s; if (!suit.bakedPose) for (const k in rig.bones) for (const b of rig.bones[k]) b.quaternion.copy(q.slerpQuaternions(rig.rest[k], rig.pose[k], s))
      puppet.pose(a - begin)
    },
    /** pulls the finished suit apart so its construction can be inspected (0..1) */
    explode(k: number) {
      if (rig.mats.liquid) { rig.mats.liquid.uFront.value = k > 0.001 ? 2.05 - 1.95 * k : 9; return }
      for (const p of rig.parts) { dock(p); if (k < 0.001) continue; v.copy(centre.get(p)!); if (v.length() < 0.02) v.z = 0.1; v.normalize().multiplyScalar(k * (0.1 + (p.meta.layer ?? 0) * 0.13)).setY((p.home.y - 1.05) * 0.16 * k); p.mesh.position.add(v.applyQuaternion(p.boneQInv)) }
    },
    camera(t: number) {
      let i = 0; while (i < shots.length - 2 && shots[i + 1].t < t) i++
      const a = shots[i], b = shots[i + 1], k = ease.inOut(span(t, a.t, b.t)), l = (x: number, y: number) => x + (y - x) * k
      const base = { az: l(a.az, b.az), el: l(a.el, b.el), dist: l(a.dist, b.dist), y: l(a.y, b.y) }, s = puppet.camera(t - end - begin); if (!s) return base
      const m = (x: number, y: number) => x + (y - x) * s.blend; return { az: m(base.az, nearest(base.az, 0) + s.az), el: m(base.el, s.el), dist: m(base.dist, s.dist), y: m(base.y, s.y) }
    },
    dispose: () => { seq.dispose(); disposeTree(props) },
  }
}
export type Deployment = ReturnType<typeof createDeployment>
const nearest = (from: number, to: number) => to + Math.round((from - to) / (Math.PI * 2)) * Math.PI * 2
