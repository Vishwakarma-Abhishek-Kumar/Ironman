// Mark 6: the plates hang in rows on two tall racks. The racks roll in and hand them over, row by row.
import { build, cues, dresser, ease, face, lit, mesh, metal, perform, span, tall, THREE, visor, Y } from './_craft'
import type { SequenceFactory } from '../types'

export const rack: SequenceFactory = (rig, d) => {
  const props = new THREE.Group(), X0 = 1.15, list = [...cues(rig, (p, r) => tall(p) + r * 0.08 - (p.meta.layer === 0 ? 0.25 : 0), 3, d - 1.7, 1.5, p => !face(p)), ...cues(rig, () => 0, d - 1.8, d - 0.2, 1.6, face)], body = dresser(rig, list, [3, 4.4]), swing = visor(rig)
  const steel = metal('#5a5f67', 0.38), glow = lit('#cfe2ff', 2), racks = [-1, 1].map(s => { const g = new THREE.Group(); props.add(g); for (const z of [-0.62, 0.62]) mesh(new THREE.BoxGeometry(0.05, 2.15, 0.05), steel, g, [0, 1.08, z]); for (let i = 0; i < 6; i++) { mesh(new THREE.BoxGeometry(0.03, 0.025, 1.2), steel, g, [0, 0.15 + i * 0.38, 0]); mesh(new THREE.BoxGeometry(0.006, 0.006, 1.16), glow, g, [-s * 0.02, 0.17 + i * 0.38, 0]).castShadow = false } mesh(new THREE.BoxGeometry(0.34, 0.06, 1.3), steel, g, [0, 0.03, 0]); return { g, s } })
  // each plate has a hook: level with its own height, spread along the rack by how far front or back it belongs
  const hook = new Map(list.map(c => [c, { s: c.p.home.x > 0.01 ? 1 : c.p.home.x < -0.01 ? -1 : c.r > 0.5 ? 1 : -1, z: Math.max(-0.5, Math.min(0.5, c.p.home.z * 1.6 + (c.r2 - 0.5) * 0.6)) }]))
  return build(props, [{ t: 0, az: 0, el: 0.1, dist: 5.6, y: 1.05 }, { t: 3, az: 0.35, el: 0.05, dist: 4.6, y: 0.9 }, { t: 6.4, az: -0.5, el: 0.05, dist: 3.9, y: 1 }, { t: d - 2.4, az: -0.2, el: 0.04, dist: 3.2, y: 1.35 }, { t: d, az: 0.2, el: 0, dist: 2.2, y: 1.66 }],
    [[0, 'Racks rolling in'], [2.8, 'Bottom row'], [4.8, 'Thighs and hips'], [6.6, 'Chest row'], [8.4, 'Top row'], [d - 1.8, 'Mask down']], t => {
      const x = X0 + 2.6 * (1 - ease.out(span(t, 0, 2.6))) + 3 * ease.in(span(t, d - 2.4, d - 0.5))
      perform(list, t, (c, k, pos, q) => {
        if (face(c.p)) { swing(c.p.home, 1 - ease.inOut(k), pos, q); return ease.out(span(k, 0, 0.2)) }
        const o = hook.get(c)!, e = ease.inOut(span(k, 0.1, 1)), h = c.p.home, lift = Math.sin(Math.PI * e) * 0.08; pos.set(o.s * x * (1 - e) + h.x * e, h.y + lift, o.z * (1 - e) + h.z * e); pos.x += o.s * Math.sin(Math.PI * e) * 0.1; q.setFromAxisAngle(Y, o.s * 1.57 * (1 - e) * (h.z < 0 ? -1 : 1))
      }, true)
      for (const c of list) if (face(c.p) && t < c.at) c.p.mesh.visible = false
      body.show(t); racks.forEach(({ g, s }) => { g.position.x = s * (x + 0.06) }); props.visible = t < d - 0.4
    }, body.end)
}
