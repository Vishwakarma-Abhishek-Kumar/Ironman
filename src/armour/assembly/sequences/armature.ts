// Mark 3: four workshop arms rise from the floor and fit the plates by hand, boots first.
import { around, build, cues, dresser, ease, face, lit, mesh, metal, perform, rod, span, tall, THREE, visor, Y } from './_craft'
import type { SequenceFactory } from '../types'

export const armature: SequenceFactory = (rig, d) => {
  const props = new THREE.Group(), list = [...cues(rig, (p, r) => tall(p) - (p.meta.layer === 0 ? 0.25 : 0) + r * 0.12, 1.6, d - 1.7, 1.7, p => !face(p)), ...cues(rig, () => 0, d - 1.8, d - 0.2, 1.6, face)], body = dresser(rig, list, [1.8, 3.2]), swing = visor(rig)
  const steel = metal('#5b6068', 0.35), dark = metal('#2a2d32', 0.5), from = new THREE.Vector3(), w = new THREE.Vector3()
  const arms = [0.75, 2.4, -2.4, -0.75].map(a => {
    const base = new THREE.Vector3(Math.sin(a) * 1.35, 0, Math.cos(a) * 1.35), foot = mesh(new THREE.CylinderGeometry(0.13, 0.17, 0.12, 32), dark, props, [base.x, 0.06, base.z]), rods = [0.05, 0.036].map(r => mesh(new THREE.CylinderGeometry(r, r * 1.15, 1, 20), steel, props)), joints = [0.075, 0.055, 0.045].map(r => mesh(new THREE.SphereGeometry(r, 24, 16), dark, props))
    const tip = lit('#ffb46a', 0.001), lamp = mesh(new THREE.TorusGeometry(0.05, 0.006, 8, 32), tip, props); lamp.castShadow = false
    return { a, base, foot, rods, joints, tip, lamp, aim: new THREE.Vector3(), sum: 0, elbow: new THREE.Vector3(), root: new THREE.Vector3(), rest: new THREE.Vector3(base.x * 0.86, 1.1, base.z * 0.86) }
  })
  const arm = list.map(c => { const a = Math.atan2(c.dir.x, c.dir.z); return arms.reduce((m, x) => (Math.cos(x.a - a) > Math.cos(m.a - a) ? x : m)) }), spark = new THREE.PointLight('#ffb46a', 0, 2.2, 1.7); props.add(spark)
  return build(props, [{ t: 0, az: 0.3, el: 0.25, dist: 5, y: 0.8 }, { t: 3, az: 1, el: 0.08, dist: 3.8, y: 0.7 }, { t: 6.5, az: -0.4, el: 0.06, dist: 3.8, y: 1.05 }, { t: d - 2.4, az: -0.9, el: 0.06, dist: 3.1, y: 1.35 }, { t: d, az: 0.2, el: 0, dist: 2.2, y: 1.66 }],
    [[0, 'Workshop arms rising'], [1.6, 'Fitting the boots'], [4, 'Leg plates'], [6, 'Waist and gauntlets'], [8, 'Chest and shoulders'], [d - 1.9, 'Mask down']], t => {
      const up = ease.inOut(span(t, 0, 1.4)) * (1 - ease.inOut(span(t, d - 1.7, d - 0.5))); for (const a of arms) { a.aim.set(0, 0, 0); a.sum = 0 }
      perform(list, t, (c, k, pos, q) => {
        if (face(c.p)) { swing(c.p.home, 1 - ease.inOut(k), pos, q); return ease.out(span(k, 0, 0.2)) }
        const a = arm[list.indexOf(c)], e = ease.inOut(k); from.set(a.base.x * 0.92, 0.35, a.base.z * 0.92); q.setFromAxisAngle(Y, around(from, c.p.home, e, 0.28, pos)); pos.y += Math.sin(Math.PI * k) * 0.2
        const v = Math.sin(Math.PI * k) ** 2 * c.p.size; a.aim.addScaledVector(pos, v); a.sum += v; return 0.3 + 0.7 * ease.out(span(k, 0, 0.5))
      })
      body.show(t); let hot = 0
      for (const a of arms) {
        const grip = Math.min(1, a.sum * 8); if (a.sum > 0) a.aim.divideScalar(a.sum); w.copy(a.aim).setY(0).normalize().multiplyScalar(0.12); a.aim.add(w).lerp(a.rest, 1 - grip); a.aim.y *= up; a.root.set(a.base.x, 0.55 * up, a.base.z)
        a.elbow.copy(a.root).lerp(a.aim, 0.45); a.elbow.y += 0.38 * up; a.elbow.addScaledVector(a.base, 0.12); rod(a.rods[0], a.root, a.elbow); rod(a.rods[1], a.elbow, a.aim)
        a.joints[0].position.copy(a.root); a.joints[1].position.copy(a.elbow); a.joints[2].position.copy(a.aim); a.lamp.position.copy(a.aim); a.lamp.lookAt(0, a.aim.y, 0); a.tip.color.set('#ffb46a').multiplyScalar(0.3 + 3 * grip); a.foot.position.y = 0.06 - 0.16 * (1 - up); if (grip > hot) { hot = grip; spark.position.copy(a.aim) }
        for (const o of [...a.rods, ...a.joints, a.lamp]) o.visible = up > 0.02
      }
      spark.intensity = 3 * hot * up; props.visible = t < d - 0.4
    }, body.end)
}
