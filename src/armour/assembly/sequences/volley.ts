// Mark 42: whole sections are fired in from every side, one hit at a time. The mask comes last, upside down, and rights itself.
import { build, cues, dresser, ease, face, motes, mulberry, perform, span, THREE, Z } from './_craft'
import type { SequenceFactory } from '../types'

// section → order and bearing it arrives from
const FROM: Record<string, [number, number]> = { handR: [0, -1.2], foreArmR: [1, -1.9], handL: [2, 1.2], foreArmL: [3, 2], footL: [4, 0.7], shinL: [5, 2.6], footR: [6, -0.7], shinR: [7, -2.6], thighL: [8, 1.5], thighR: [9, -1.5], hips: [10, 3.1], chest: [11, 0.1], upperArmL: [12, 1.7], upperArmR: [13, -1.7], head: [14, 3] }
export const volley: SequenceFactory = (rig, d) => {
  const props = new THREE.Group(), rnd = mulberry(42), LEN = 1.5, step = (d - 1.7 - LEN - 0.4) / 14, list = cues(rig, () => 0, 0, 1, LEN, p => !face(p))
  for (const c of list) c.at = 0.4 + FROM[c.p.meta.bone!][0] * step + (c.p.meta.layer ?? 0) * 0.06
  list.push(...cues(rig, () => 0, d - 2, d - 0.15, 1.8, face)); const body = dresser(rig, list, [3.4, 4.6])
  const hits = Object.entries(FROM).map(([b, [n, a]]) => { const c = new THREE.Vector3(), ps = rig.parts.filter(p => p.meta.bone === b); ps.forEach(p => c.add(p.home)); c.divideScalar(Math.max(1, ps.length)); return { t: 0.4 + n * step + LEN + 0.1, a, c } })
  const E = 40, sparks = motes(hits.length * E, 0.013, '#ffe0a8', 6, props), sd = Array.from({ length: hits.length * E }, () => [(rnd() - 0.5) * 3, rnd() * 1.6, (rnd() - 0.5) * 3, 0.25 + rnd() * 0.45]), flash = new THREE.PointLight('#ffd9a0', 0, 3, 1.7); props.add(flash)
  return build(props, [{ t: 0, az: -0.9, el: 0.04, dist: 4, y: 1.05 }, { t: 3.4, az: 0.7, el: 0.06, dist: 4, y: 0.8 }, { t: 7, az: 1.5, el: 0.1, dist: 3.9, y: 0.9 }, { t: d - 3, az: -0.4, el: 0.03, dist: 3.4, y: 1.25 }, { t: d - 1.6, az: 0.1, el: 0.02, dist: 2.5, y: 1.6 }, { t: d, az: 0.2, el: 0, dist: 2.2, y: 1.66 }],
    [[0, 'Right hand out'], [2, 'Gauntlets on'], [3.6, 'Boots incoming'], [6.2, 'Thighs and waist'], [8, 'Chest plate'], [d - 3.4, 'Helmet from behind'], [d - 1.9, 'Mask, wrong way up']], t => {
      perform(list, t, (c, k, pos, q) => {
        if (face(c.p)) { const e = ease.out(k), turn = Math.PI * (1 - ease.inOut(span(k, 0.35, 0.85))); pos.y -= 1.78; pos.applyQuaternion(q.setFromAxisAngle(Z, turn)); pos.y += 1.78 + 0.18 * Math.sin(Math.PI * k); pos.z += 3.6 * (1 - e) + 0.16 * (1 - span(k, 0.85, 1)); return }
        const a = FROM[c.p.meta.bone!][1], f = 1 - ease.out(span(k, 0, 0.8)), gap = 0.1 * (1 - ease.in(span(k, 0.8, 1))); pos.addScaledVector(c.dir, gap + f * 0.12); pos.x += Math.sin(a) * f * 5.5; pos.z += Math.cos(a) * f * 5.5; pos.y += f * 0.5; q.setFromAxisAngle(Z, f * 2.4 * Math.sign(a))
      })
      body.show(t); let hot = 0
      hits.forEach((h, i) => { const age = t - h.t; if (age >= 0) { const v = Math.exp(-age * 7); if (v > hot) { hot = v; flash.position.copy(h.c); flash.position.x += Math.sin(h.a) * 0.45; flash.position.z += Math.cos(h.a) * 0.45 } } for (let j = 0; j < E; j++) { const n = i * E + j, [x, y, z, life] = sd[n]; if (age < 0 || age > life) sparks.a.set([0, -9, 0], n * 3); else sparks.a.set([h.c.x + Math.sin(h.a) * 0.15 + x * age, h.c.y + y * age - 4 * age * age, h.c.z + Math.cos(h.a) * 0.15 + z * age], n * 3) } })
      sparks.done(); flash.intensity = 7 * hot; props.visible = t < d
    }, body.end)
}
