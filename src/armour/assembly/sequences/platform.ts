// Mark 4: a round floor opens, and the plates come up through it in a ring, already in order.
import { build, cues, dresser, ease, face, lit, mesh, metal, perform, span, tall, THREE, visor, Y } from './_craft'
import type { SequenceFactory } from '../types'

export const platform: SequenceFactory = (rig, d) => {
  const props = new THREE.Group(), list = [...cues(rig, (p, r) => -tall(p) + r * 0.1 + (p.meta.layer === 0 ? -0.3 : 0), 1.4, d - 1.7, 2.6, p => !face(p)), ...cues(rig, () => 0, d - 1.8, d - 0.2, 1.6, face)], body = dresser(rig, list, [d - 4.6, d - 2.4]), swing = visor(rig)
  const steel = metal('#4b4f57', 0.4), glow = lit('#ffe2b8', 2.6), rings = [[0.5, 0.66], [0.7, 0.86], [0.9, 1.06]].map(([a, b], i) => { const g = new THREE.Group(); props.add(g); for (let j = 0; j < 6; j++) { const s = new THREE.Shape(), o = (j * Math.PI) / 3, w = Math.PI / 3 - 0.05; s.absarc(0, 0, b, o, o + w, false); s.absarc(0, 0, a, o + w, o, true); mesh(new THREE.ExtrudeGeometry(s, { depth: 0.02, bevelEnabled: false, curveSegments: 20 }).rotateX(-Math.PI / 2), steel, g) } return { g, dir: i % 2 ? -1 : 1 } })
  const slot = mesh(new THREE.RingGeometry(0.48, 1.08, 120).rotateX(-Math.PI / 2), glow, props, [0, 0.003, 0]); slot.castShadow = slot.receiveShadow = false; const lamp = new THREE.PointLight('#ffe2b8', 0, 3.4, 1.4); lamp.position.set(0, 0.25, 0.75); props.add(lamp)
  return build(props, [{ t: 0, az: 0.1, el: 0.42, dist: 4.6, y: 0.5 }, { t: 2.4, az: 0.6, el: 0.2, dist: 4.4, y: 0.8 }, { t: 6, az: 1.3, el: 0.06, dist: 3.8, y: 1.1 }, { t: d - 2.6, az: 0.7, el: 0.04, dist: 3.2, y: 1.1 }, { t: d, az: 0.2, el: 0, dist: 2.2, y: 1.66 }],
    [[0, 'Floor opening'], [1.6, 'Shoulders rising first'], [4, 'Chest and arms'], [6.2, 'Waist and legs'], [d - 3.4, 'Boots'], [d - 1.8, 'Mask down']], t => {
      perform(list, t, (c, k, pos, q) => {
        if (face(c.p)) { swing(c.p.home, 1 - ease.inOut(k), pos, q); return ease.out(span(k, 0, 0.2)) }
        const h = c.p.home, up = ease.out(span(k, 0, 0.72)), e = ease.inOut(span(k, 0.6, 1)), a = Math.atan2(h.x, h.z), r = 0.78 * (1 - e) + Math.hypot(h.x, h.z) * e, turn = (1 - up) * 0.9
        pos.set(Math.sin(a + turn) * r, -0.3 + (h.y + 0.3) * up, Math.cos(a + turn) * r); q.setFromAxisAngle(Y, turn)
      })
      body.show(t); const open = ease.inOut(span(t, 0.2, 1.5)) * (1 - ease.inOut(span(t, d - 2, d - 0.8))); rings.forEach(({ g, dir }, i) => { g.position.y = -0.012 + open * 0.035 * (i + 1); g.rotation.y = dir * (open * 0.52 + t * 0.12 * open) }); glow.color.set('#ffe2b8').multiplyScalar(2.6 * open + 0.001); slot.visible = open > 0.01; lamp.intensity = 7 * open; props.visible = t < d - 0.8 || open > 0
    }, body.end)
}
