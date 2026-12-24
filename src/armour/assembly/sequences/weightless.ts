// Mark 39: every plate already hangs around the wearer, turning slowly as if there were no gravity. They drift home together.
import { build, cues, dresser, ease, face, motes, mulberry, perform, span, THREE } from './_craft'
import type { SequenceFactory } from '../types'

export const weightless: SequenceFactory = (rig, d) => {
  const props = new THREE.Group(), rnd = mulberry(39), list = [...cues(rig, (p, r) => Math.abs(p.home.y - 1.3) + (p.meta.layer === 0 ? -0.3 : 0) + r * 0.35, 2.4, d - 1.4, 3.4, p => !face(p)), ...cues(rig, () => 0, d - 3.2, d - 0.2, 3, face)], body = dresser(rig, list, [5, 7.4])
  const cloud = new Map(list.map(c => [c, { a: Math.atan2(c.p.home.x, c.p.home.z) + (rnd() - 0.5) * 1.5, r: 0.95 + rnd() * 0.75, y: 0.35 + rnd() * 1.9, v: 0.05 + rnd() * 0.06, spin: 0.25 + rnd() * 0.4, axis: new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize() }]))
  const N = 220, dust = motes(N, 0.012, '#dfe9ff', 2, props, 0.7), sd = Array.from({ length: N }, () => [rnd() * 6.28, 0.7 + rnd() * 1.6, rnd() * 2.4, rnd()])
  return build(props, [{ t: 0, az: -0.6, el: 0.12, dist: 5.6, y: 1.15 }, { t: 3.4, az: 0.1, el: 0.02, dist: 4.8, y: 1.1 }, { t: 7, az: 1, el: 0.08, dist: 4, y: 1.1 }, { t: d - 2.4, az: 0.6, el: 0.04, dist: 3, y: 1.35 }, { t: d, az: 0.2, el: 0, dist: 2.2, y: 1.66 }],
    [[0, 'Plates adrift'], [2.4, 'Calling them in'], [5, 'Chest and arms closing'], [7.6, 'Legs and boots closing'], [d - 3, 'Mask drifting home']], t => {
      perform(list, t, (c, k, pos, q) => {
        const f = cloud.get(c)!, e = ease.inOut(k), h = c.p.home, base = Math.atan2(h.x, h.z), a = base + (f.a - base + t * f.v) * (1 - e), r = f.r * (1 - e) + Math.hypot(h.x, h.z) * e
        pos.set(Math.sin(a) * r, (f.y + Math.sin(t * 0.5 + f.a * 3) * 0.05) * (1 - e) + h.y * e, Math.cos(a) * r); q.setFromAxisAngle(f.axis, (1 + t * f.spin) * (1 - e))
      }, true)
      body.show(t); sd.forEach(([a, r, y, s], i) => dust.a.set([Math.sin(a + t * 0.05) * r, (y + t * 0.03 * s) % 2.5, Math.cos(a + t * 0.05) * r], i * 3)); dust.done(); props.visible = t < d
    }, body.end)
}
