// Mark 85: it starts as one light on the chest. Plates grow out of their neighbours and run down the limbs from there.
import { build, cues, dresser, ease, face, motes, mulberry, perform, span, THREE } from './_craft'
import type { SequenceFactory } from '../types'

export const spread: SequenceFactory = (rig, d) => {
  const props = new THREE.Group(), rnd = mulberry(85), core = new THREE.Vector3(0, 1.38, 0.12), LEN = 1.1, w = new THREE.Vector3()
  const list = [...cues(rig, (p, r) => p.home.distanceTo(core) + (p.meta.layer ?? 0) * 0.07 + r * 0.05 + (p.meta.bone === 'head' ? 0.75 : 0), 0.9, d - 1.5, LEN, p => !face(p)), ...cues(rig, () => 0, d - 1.7, d - 0.2, 1.5, face)], body = dresser(rig, list, [d - 5, d - 3.2])
  const E = 14, grains = motes(list.length * E, 0.009, '#9fdcff', 5, props), sd = Array.from({ length: list.length * E }, () => [(rnd() - 0.5), (rnd() - 0.5), (rnd() - 0.5), rnd()]), seed = mots(), lamp = new THREE.PointLight('#9fdcff', 0, 2.4, 1.6); props.add(lamp)
  function mots() { const o = new THREE.Mesh(new THREE.CircleGeometry(0.045, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color('#9fdcff').multiplyScalar(4), toneMapped: false })); o.position.copy(core); o.position.z += 0.02; props.add(o); return o }
  return build(props, [{ t: 0, az: 0.15, el: 0.02, dist: 1.8, y: 1.4 }, { t: 2.6, az: 0.5, el: 0.03, dist: 2.7, y: 1.3 }, { t: 5.6, az: -0.6, el: 0.06, dist: 3.5, y: 1.0 }, { t: d - 3, az: -0.3, el: 0.04, dist: 3.2, y: 1.0 }, { t: d - 1.4, az: 0.2, el: 0, dist: 2.2, y: 1.6 }, { t: d, az: 0.25, el: 0, dist: 2.1, y: 1.66 }],
    [[0, 'One light'], [1, 'Chest plates growing'], [3, 'Down the arms and waist'], [5.6, 'Down the legs'], [d - 2.8, 'Up the neck'], [d - 1.7, 'Closing over the face']], t => {
      let hot = 0; lamp.position.copy(core)
      perform(list, t, (c, k, pos) => { const e = ease.out(k); w.copy(core).sub(c.p.home).setLength(Math.min(0.16, c.p.home.distanceTo(core))); pos.addScaledVector(w, 1 - e).addScaledVector(c.dir, 0.035 * Math.sin(Math.PI * k)); const v = Math.sin(Math.PI * k) * c.p.size; if (v > hot) { hot = v; lamp.position.copy(c.p.home).addScaledVector(c.dir, 0.3) } return 0.04 + 0.96 * ease.inOut(k) })
      list.forEach((c, i) => { const k = (t - c.at) / c.len; for (let j = 0; j < E; j++) { const n = i * E + j, [x, y, z, s] = sd[n], b = (k + 0.1 - s * 0.4) / 0.8; if (b <= 0 || b >= 1) { grains.a.set([0, -9, 0], n * 3); continue } w.copy(core).sub(c.p.home).setLength(Math.min(0.3, c.p.home.distanceTo(core))).multiplyScalar(1 - b).add(c.p.home).addScaledVector(c.dir, 0.05); const R = c.p.size * 1.3; grains.a.set([w.x + x * R, w.y + y * R, w.z + z * R], n * 3) } })
      grains.done(); body.show(t); seed.visible = t < 2.4; seed.scale.setScalar(0.6 + 0.4 * ease.inOut(span(t, 0, 1)) + 0.08 * Math.sin(t * 5)); lamp.intensity = 4 * Math.min(1, hot * 6 + (1 - span(t, 1, 2))); props.visible = t < d
    }, body.end)
}
