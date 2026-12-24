// Mark 5: a case opens on the floor. Folded plates climb out of it, hands first, and unfold around the wearer.
import { around, build, cues, dresser, ease, face, lit, mesh, metal, perform, span, THREE, X } from './_craft'
import type { SequenceFactory } from '../types'

export const unpack: SequenceFactory = (rig, d) => {
  const props = new THREE.Group(), at = new THREE.Vector3(0, 0.16, 0.95), hand = new THREE.Vector3(), from = new THREE.Vector3(), tip = new THREE.Quaternion()
  const list = [...cues(rig, (p, r) => hand.set(Math.sign(p.home.x || 1) * 0.5, 0.9, 0).distanceTo(p.home) + r * 0.1 - (p.meta.layer === 0 ? 0.12 : 0), 1.6, d - 2, 1.9, p => !face(p)), ...cues(rig, () => 0, d - 2.2, d - 0.3, 1.9, face)], body = dresser(rig, list, [3, 5])
  const red = metal('#7c1016', 0.35), steel = metal('#b9bdc2', 0.28), box = new THREE.Group(), lid = new THREE.Group(); box.position.set(0, 0, 0.95); props.add(box)
  mesh(new THREE.BoxGeometry(0.62, 0.11, 0.42), red, box, [0, 0.06, 0]); mesh(new THREE.BoxGeometry(0.64, 0.02, 0.44), steel, box, [0, 0.12, 0]); lid.position.set(0, 0.13, 0.21); box.add(lid)
  mesh(new THREE.BoxGeometry(0.62, 0.07, 0.42), red, lid, [0, 0.04, -0.21]); mesh(new THREE.TorusGeometry(0.07, 0.012, 10, 30, Math.PI).rotateX(Math.PI / 2), steel, lid, [0, 0.085, -0.25])
  const inside = lit('#cfe6ff', 3), bed = mesh(new THREE.BoxGeometry(0.54, 0.004, 0.34), inside, box, [0, 0.132, 0]); bed.castShadow = false; const lamp = new THREE.PointLight('#cfe6ff', 0, 3, 1.6); lamp.position.set(0, 0.5, 0.95); props.add(lamp)
  return build(props, [{ t: 0, az: 0.6, el: 0.2, dist: 3.4, y: 0.4 }, { t: 2.6, az: 0.85, el: 0.1, dist: 3.6, y: 0.8 }, { t: 6, az: -0.5, el: 0.05, dist: 3.4, y: 1 }, { t: d - 2.4, az: -0.8, el: 0.04, dist: 2.9, y: 1.3 }, { t: d, az: 0.25, el: 0, dist: 2.2, y: 1.66 }],
    [[0, 'Case on the floor'], [0.7, 'Case opening'], [2, 'Gauntlets first'], [4.4, 'Arms and chest unfolding'], [6.8, 'Legs closing'], [d - 2.2, 'Mask closing']], t => {
      perform(list, t, (c, k, pos, q) => { const e = ease.inOut(k); from.copy(at).add(hand.set((c.r - 0.5) * 0.4, 0, (c.r2 - 0.5) * 0.24)); q.setFromAxisAngle(X, 0).premultiply(tip.setFromAxisAngle(X, -1.5 * (1 - e))); around(from, c.p.home, e, 0.32, pos); pos.y += Math.sin(Math.PI * k) * 0.25; return 0.12 + 0.88 * ease.inOut(span(k, 0.15, 0.85)) })
      body.show(t); lid.rotation.x = 1.9 * ease.inOut(span(t, 0.6, 1.6)) * (1 - ease.inOut(span(t, d - 2.6, d - 1.8))); const on = span(t, 0.7, 1.5) * (1 - span(t, d - 2.6, d - 2)); lamp.intensity = 5 * on; bed.visible = on > 0; inside.color.set('#cfe6ff').multiplyScalar(3 * on)
      box.position.y = -0.3 * ease.in(span(t, d - 1.6, d - 0.6)); props.visible = t < d
    }, body.end)
}
