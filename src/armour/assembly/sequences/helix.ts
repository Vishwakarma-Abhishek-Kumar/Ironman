// Mark 33: plates climb two turning ramps like a double staircase and step off at their own height.
import { build, cues, dresser, ease, face, lit, mesh, metal, perform, span, THREE, Y } from './_craft'
import type { SequenceFactory } from '../types'

const R = 1.05, TURN = Math.PI * 2.5
export const helix: SequenceFactory = (rig, d) => {
  const props = new THREE.Group(), list = [...cues(rig, (p, r) => (p.meta.bone === 'head' ? 1.8 : p.home.y) - (p.meta.layer === 0 ? 0.25 : 0) + r * 0.12, 0.9, d - 1.9, 3, p => !face(p)), ...cues(rig, () => 0, d - 3, d - 0.2, 2.8, face)], body = dresser(rig, list, [2, 3.8])
  class Ramp extends THREE.Curve<THREE.Vector3> { constructor(readonly o: number) { super() } getPoint(k: number, v = new THREE.Vector3()) { const a = this.o + k * TURN; return v.set(Math.sin(a) * R, 0.02 + k * 1.95, Math.cos(a) * R) } }
  const steel = metal('#8d939b', 0.25), glow = lit('#ff6a5a', 2.6), ramps = new THREE.Group(); props.add(ramps)
  for (const o of [0, Math.PI]) { mesh(new THREE.TubeGeometry(new Ramp(o), 240, 0.009, 8), steel, ramps); mesh(new THREE.TubeGeometry(new Ramp(o + 0.05), 240, 0.003, 6), glow, ramps).castShadow = false }
  const lamp = new THREE.PointLight('#ff8a78', 0, 3, 1.6); props.add(lamp)
  return build(props, [{ t: 0, az: 0.3, el: 0.3, dist: 5, y: 0.9 }, { t: 3, az: 1, el: 0.05, dist: 4, y: 0.7 }, { t: 6.4, az: 2.4, el: 0.12, dist: 3.9, y: 1.1 }, { t: d - 2.4, az: 5.2, el: 0.08, dist: 3.3, y: 1.4 }, { t: d, az: 6.5, el: 0, dist: 2.2, y: 1.66 }],
    [[0, 'Ramps rising'], [1.4, 'Boots climbing'], [4, 'Legs stepping off'], [6.4, 'Chest and arms'], [d - 3, 'Helmet arriving'], [d - 1.2, 'Mask down']], t => {
      perform(list, t, (c, k, pos, q) => {
        // climb the ramp to its own height, then step inwards
        const up = ease.inOut(span(k, 0, 0.75)), e = ease.inOut(span(k, 0.6, 1)), h = c.p.home, r0 = Math.hypot(h.x, h.z), a = Math.atan2(h.x, h.z) - (1 - up) * TURN * Math.min(1, h.y / 1.95 + 0.25), r = R * (1 - e) + r0 * e
        pos.set(Math.sin(a) * r, 0.05 + (h.y - 0.05) * up, Math.cos(a) * r); q.setFromAxisAngle(Y, a - Math.atan2(h.x, h.z)); return ease.out(span(k, 0, 0.12))
      })
      body.show(t); const g = ease.inOut(span(t, 0, 1.2)) * (1 - ease.inOut(span(t, d - 1.6, d - 0.5))); ramps.scale.y = Math.max(0.001, g); ramps.rotation.y = t * 0.25; lamp.position.set(Math.sin(t * 1.4) * 0.8, 0.3 + 1.5 * span(t, 1, d - 2), Math.cos(t * 1.4) * 0.8); lamp.intensity = 4 * g; props.visible = t < d && g > 0
    }, body.end)
}
