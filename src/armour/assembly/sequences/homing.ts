// Ironman: plates race in from the dark on their own curved courses, brake, square up and clamp. The mask swings shut last.
import { build, cues, dock, ease, lit, mesh, motes, mulberry, perform, place, span, stander, THREE, X, Y } from './_craft'
import type { SequenceFactory } from '../types'

const BRAKE = 0.8 // share of the flight before the final clamp
export const homing: SequenceFactory = (rig, d) => {
  const props = new THREE.Group(), mask = rig.parts.filter(p => /mask|notch|eye[LR]/.test(p.name)), shut = d - 1.1
  const list = cues(rig, (p, r) => (p.meta.bone === 'head' ? 1.75 : p.home.y) - (p.meta.layer === 0 ? 0.3 : 0) + (p.meta.layer ?? 0) * 0.07 + r * 0.16, 0.5, d - 2.4, 2.1, p => !mask.includes(p))
  const stand = stander(rig), done = new Map<string, number>(); for (const c of list) { const b = c.p.meta.bone!; done.set(b, Math.max(done.get(b) ?? 0, c.at + c.len)) } done.set('head', d)
  // inner metal sits inside the plates' own shadow, so it need not cast one
  rig.parts.forEach(p => { if (p.meta.layer === 0 || p.meta.slot === 'glow') p.mesh.castShadow = false })
  const pad = lit('#ffd9a8', 2.2), ring = mesh(new THREE.RingGeometry(0.6, 0.615, 120).rotateX(-Math.PI / 2), pad, props, [0, 0.006, 0]); ring.castShadow = false
  const flash = new THREE.PointLight('#ffd2a0', 0, 2.6, 1.8); props.add(flash)
  const T = 9, trail = motes(list.length * T, 0.03, '#ffc58a', 3.2, props, 0.75), E = 5, sparks = motes(list.length * E, 0.013, '#ffe3b8', 6, props), rnd = mulberry(19), sd = Array.from({ length: list.length * E }, () => [(rnd() - 0.5) * 2, rnd(), (rnd() - 0.5) * 2, 0.2 + rnd() * 0.3])
  const spin = new THREE.Quaternion(), axis = list.map(() => new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize()), w = new THREE.Vector3()
  // course: wide spiral in, always from outside the ring of light
  const course = (i: number, k: number, out: THREE.Vector3) => { const c = list[i], f = 1 - ease.out(span(k, 0, BRAKE)), clamp = ease.in(span(k, BRAKE, 1)); out.copy(c.p.home).addScaledVector(c.dir, f * (3.6 + c.r * 1.6) + 0.13 * (1 - clamp)); out.y += f * ((c.r2 - 0.35) * 2.6) + Math.sin(f * Math.PI) * 0.35; out.y = Math.max(out.y, 0.08); return out.applyAxisAngle(Y, f * (c.r > 0.5 ? 1.5 : -1.5)) }
  const crown = Math.max(...mask.map(p => p.home.y)) + 0.11, pivot = new THREE.Vector3(0, crown, 0.02), q = new THREE.Quaternion()
  return build(props, [{ t: 0, az: 0.5, el: 0.3, dist: 5, y: 0.8 }, { t: 2.4, az: 0.9, el: 0.04, dist: 3.4, y: 0.6 }, { t: 5.4, az: -0.5, el: 0.08, dist: 3.3, y: 1.0 }, { t: 8, az: -2.4, el: 0.1, dist: 3.3, y: 1.3 }, { t: d - 2.2, az: -5.6, el: 0.02, dist: 2.1, y: 1.65 }, { t: d, az: -5.95, el: 0, dist: 2.2, y: 1.68 }],
    [[0, 'Calling the plates'], [1.2, 'Boots closing'], [3.6, 'Leg plates locking'], [6, 'Waist and arms inbound'], [8, 'Closing the chest'], [d - 2.6, 'Helmet sealing'], [shut, 'Mask down']], t => {
      perform(list, t, (c, k, pos, rot) => { course(c.i, k, pos); const f = 1 - ease.out(span(k, 0, BRAKE)); rot.setFromAxisAngle(Y, f * (c.r > 0.5 ? 1.5 : -1.5)).multiply(spin.setFromAxisAngle(axis[c.i], f * 7)) })
      stand(ease.inOut(span(t, 0.9, 2.3))); for (const b in rig.wearer) rig.wearer[b].visible = t < (done.get(b) ?? d)
      const open = 1 - ease.inOut(span(t, shut, d - 0.25)), here = t >= shut - 1.4; q.setFromAxisAngle(X, -1.75 * open)
      for (const p of mask) { if (!here) { p.mesh.visible = false; continue } if (open <= 0) { dock(p); continue } w.copy(p.home).sub(pivot).applyQuaternion(q).add(pivot); w.y += 0.5 * (1 - ease.out(span(t, shut - 1.4, shut - 0.3))); place(p, w, q, ease.out(span(t, shut - 1.4, shut - 0.9))) }
      let near = 9
      list.forEach((c, i) => {
        const k = (t - c.at) / c.len, age = t - c.at - c.len; if (age >= 0 && age < near) { near = age; flash.position.copy(c.p.home).addScaledVector(c.dir, 0.3) }
        for (let j = 0; j < T; j++) { const b = k - 0.02 - j * 0.016; if (b <= 0 || k >= BRAKE) trail.a.set([0, -9, 0], (i * T + j) * 3); else { course(i, b, w); trail.a.set([w.x, w.y, w.z], (i * T + j) * 3) } }
        for (let j = 0; j < E; j++) { const n = i * E + j, [x, y, z, life] = sd[n]; if (age < 0 || age > life) sparks.a.set([0, -9, 0], n * 3); else sparks.a.set([c.p.home.x + c.dir.x * 0.06 + (x + c.dir.x) * age * 0.8, c.p.home.y + y * age - 3 * age * age, c.p.home.z + c.dir.z * 0.06 + (z + c.dir.z) * age * 0.8], n * 3) }
      })
      trail.done(); sparks.done(); flash.intensity = 4 * Math.exp(-near * 9); pad.color.set('#ffd9a8').multiplyScalar(2.2 * (1 - span(t, d - 1, d))); props.visible = t < d
    }, () => { stand(1); for (const b in rig.wearer) rig.wearer[b].visible = true })
}
