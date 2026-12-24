// Mark 46: three shells hang one inside the other. On each beat the innermost closes: joints, then frame, then plate.
import { build, cues, dresser, ease, face, lit, mesh, perform, span, THREE, visor } from './_craft'
import type { SequenceFactory } from '../types'

export const layers: SequenceFactory = (rig, d) => {
  const props = new THREE.Group(), BEAT = [2, 4.6, 7.2], LEN = 1.9, list = cues(rig, () => 0, 0, 1, LEN, p => !face(p)), swing = visor(rig), mid = new THREE.Vector3(0, 1, 0), w = new THREE.Vector3()
  const lay = (c: (typeof list)[number]) => Math.min(2, c.p.meta.layer ?? 2); for (const c of list) c.at = BEAT[lay(c)] + Math.abs(c.p.home.y - 1) * 0.55 + c.r * 0.15
  list.push(...cues(rig, () => 0, d - 1.8, d - 0.2, 1.6, face)); const body = dresser(rig, list, [2.6, 4.4]), beam = lit('#ff8f7a', 2.4)
  const hoops = [0, 1, 2].map(() => { const m = mesh(new THREE.TorusGeometry(1, 0.004, 8, 160).rotateX(Math.PI / 2), beam, props); m.castShadow = false; return m }), lamp = new THREE.PointLight('#ff9f8a', 0, 4, 1.4); lamp.position.set(0.6, 1.3, 1); props.add(lamp)
  return build(props, [{ t: 0, az: -0.5, el: 0.1, dist: 6, y: 1.05 }, { t: 3, az: 0.4, el: 0.05, dist: 4.8, y: 1.05 }, { t: 6, az: 1.1, el: 0.06, dist: 4.4, y: 1.05 }, { t: d - 2.4, az: 0.6, el: 0.04, dist: 3.3, y: 1.2 }, { t: d, az: 0.2, el: 0, dist: 2.2, y: 1.66 }],
    [[0, 'Three shells standing by'], [BEAT[0], 'First shell, joints'], [BEAT[1], 'Second shell, frame'], [BEAT[2], 'Third shell, plate'], [d - 1.8, 'Mask down']], t => {
      perform(list, t, (c, k, pos, q) => {
        if (face(c.p)) { swing(c.p.home, 1 - ease.inOut(k), pos, q); return ease.out(span(k, 0, 0.2)) }
        const n = lay(c), e = ease.in(k) * 0.6 + ease.inOut(k) * 0.4, breath = 1 + 0.02 * Math.sin(t * 1.6 + n), out = (0.5 + n * 0.42) * breath; w.copy(c.p.home).sub(mid); pos.addScaledVector(c.dir, out * (1 - e)); pos.y += w.y * (0.12 + n * 0.1) * (1 - e); return ease.out(span(t, 0.1 + n * 0.3, 1 + n * 0.3)) || 0.001
      }, true)
      for (const c of list) if (face(c.p) && t < c.at) c.p.mesh.visible = false
      body.show(t); let hot = 0; hoops.forEach((h, i) => { const a = t - BEAT[i], on = a > 0 && a < 1.6; h.visible = on; if (on) { const r = (1 + i * 0.4) * (1 - ease.inOut(a / 1.6)) + 0.45; h.scale.set(r, 1, r); h.position.y = 1; hot = Math.max(hot, Math.sin((Math.PI * a) / 1.6)) } }); lamp.intensity = 5 * hot; props.visible = t < d
    }, body.end)
}
