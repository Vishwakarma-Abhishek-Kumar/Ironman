// Mark 43: left and right half-suits slide in edge-on and are zipped shut by a spark that runs from floor to crown.
import { build, cues, dresser, ease, face, lit, mesh, metal, motes, mulberry, perform, span, tall, THREE, visor, Z } from './_craft'
import type { SequenceFactory } from '../types'

export const zip: SequenceFactory = (rig, d) => {
  const props = new THREE.Group(), rnd = mulberry(43), A = 3, B = d - 2.1, LEN = 1.1, list = [...cues(rig, p => tall(p), A, B + LEN * 0.6, LEN, p => !face(p)), ...cues(rig, () => 0, d - 1.7, d - 0.2, 1.5, face)], body = dresser(rig, list, [A, A + 1.2]), swing = visor(rig)
  const side = new Map(list.map(c => [c, c.p.home.x > 0.01 ? 1 : c.p.home.x < -0.01 ? -1 : c.r > 0.5 ? 1 : -1])), hot = lit('#ffd08a', 6), bead = mesh(new THREE.SphereGeometry(0.018, 20, 14), hot, props), seam = mesh(new THREE.BoxGeometry(0.004, 1, 0.004), lit('#ffb060', 2.5), props), lamp = new THREE.PointLight('#ffc27a', 0, 2.4, 1.5); bead.castShadow = seam.castShadow = false; props.add(lamp)
  const steel = metal('#4a4e56', 0.4), rails = mesh(new THREE.BoxGeometry(5.6, 0.02, 0.05), steel, props, [0, 0.01, -0.02]), N = 90, sp = motes(N, 0.012, '#ffe0b0', 6, props), sd = Array.from({ length: N }, () => [(rnd() - 0.5) * 1.6, rnd() * 0.9, 0.3 + rnd() * 1.1, rnd()])
  return build(props, [{ t: 0, az: 0, el: 0.08, dist: 5.6, y: 1.05 }, { t: 3, az: 0.25, el: 0.03, dist: 4, y: 0.7 }, { t: 6.5, az: -0.3, el: 0.03, dist: 3.4, y: 1.0 }, { t: d - 2.4, az: 0.3, el: 0.02, dist: 2.7, y: 1.45 }, { t: d, az: 0.15, el: 0, dist: 2.2, y: 1.66 }],
    [[0, 'Two halves inbound'], [A - 0.4, 'Zip starting at the floor'], [A + 2.2, 'Legs closed'], [A + 4.4, 'Chest closed'], [d - 1.7, 'Mask down']], t => {
      const x = 0.62 + 2.4 * (1 - ease.out(span(t, 0.2, 2.8)))
      perform(list, t, (c, k, pos, q) => { if (face(c.p)) { swing(c.p.home, 1 - ease.inOut(k), pos, q); return ease.out(span(k, 0, 0.2)) } const s = side.get(c)!, e = ease.inOut(k); pos.x += s * x * (1 - e); pos.applyAxisAngle(Z, 0); q.setFromAxisAngle(Z, -s * 0.12 * (1 - e)) }, true)
      for (const c of list) if (face(c.p) && t < c.at) c.p.mesh.visible = false
      body.show(t); const k = span(t, A + LEN * 0.5, B + LEN * 0.4), y = 0.03 + k * 1.8, on = k > 0 && k < 1; bead.visible = seam.visible = on; bead.position.set(0, y, 0.26); seam.position.set(0, y - 0.09, 0.255); seam.scale.y = 0.18; lamp.position.set(0, y, 0.6); lamp.intensity = on ? 5 : 0
      sd.forEach(([vx, vy, vz, o], i) => { const a = (t * 1.6 + o) % 1; sp.a.set(on ? [vx * a, y + vy * a - 1.8 * a * a, 0.26 + vz * a * 0.6] : [0, -9, 0], i * 3) }); sp.done(); rails.position.y = 0.01 - 0.05 * span(t, d - 3, d - 2); props.visible = t < d
    }, body.end)
}
