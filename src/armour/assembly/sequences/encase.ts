// Mark 2: the suit waits as an open front and back shell, rolls in on floor rails, and closes plate by plate from the boots up.
import { build, dock, ease, lit, mesh, metal, motes, mulberry, place, span, stander, THREE, X } from './_craft'
import type { SequenceFactory } from '../types'

const GAP = 0.62, LEN = 1.5
export const encase: SequenceFactory = (rig, d) => {
  const props = new THREE.Group(), rnd = mulberry(2), mask = rig.parts.filter(p => /mask|notch|eye[LR]/.test(p.name)), shut = d - 1.9, first = 4.2, last = shut - LEN - 0.5
  // metal inside the plates sits in their shadow already
  rig.parts.forEach(p => { if (p.meta.layer === 0 || p.meta.slot === 'glow') p.mesh.castShadow = false })
  const list = rig.parts.filter(p => !mask.includes(p)).map(p => {
    const y = p.meta.bone === 'head' ? 1.8 : p.home.y
    return { p, side: p.home.z > -0.02 ? 1 : -1, at: first + (last - first) * (y / 1.8) + (p.meta.layer === 0 ? -0.15 : 0.12 * rnd()), out: new THREE.Vector3(p.home.x * 0.55, 0, 0) }
  })
  const done = new Map<string, number>(), stand = stander(rig)
  for (const c of list) { const b = c.p.meta.bone!; done.set(b, Math.max(done.get(b) ?? 0, c.at + LEN)) }
  done.set('head', d - 0.4)

  const steel = metal('#43484f', 0.4), rails = new THREE.Group(); props.add(rails)
  for (const x of [-0.3, 0.3]) mesh(new THREE.BoxGeometry(0.05, 0.025, 6.4), steel, rails, [x, 0.008, 0])
  const sleds = [1, -1].map(() => { const g = new THREE.Group(); mesh(new THREE.BoxGeometry(0.86, 0.035, 0.3), steel, g, [0, 0.035, 0]); props.add(g); return g })
  const hoop = mesh(new THREE.TorusGeometry(0.98, 0.008, 8, 140).rotateX(Math.PI / 2), lit('#bcd6ff', 2.6), props); hoop.castShadow = false
  const glow = new THREE.PointLight('#cfe2ff', 0, 3, 1.5); props.add(glow)
  const E = 4, sp = motes(list.length * E, 0.012, '#dfeaff', 6, props), sd = Array.from({ length: list.length * E }, () => [(rnd() - 0.5) * 2, rnd(), 0.2 + rnd() * 0.25])
  const pos = new THREE.Vector3(), q = new THREE.Quaternion(), w = new THREE.Vector3(), pivot = new THREE.Vector3(0, Math.max(...mask.map(p => p.home.y)) + 0.11, 0.02)

  return build(props,
    [{ t: 0, az: 1.25, el: 0.14, dist: 5.6, y: 1.0 }, { t: 3.6, az: 1.45, el: 0.04, dist: 4.4, y: 0.95 }, { t: 6.2, az: 0.85, el: 0.02, dist: 3.4, y: 0.8 }, { t: 8.4, az: 0.3, el: 0.06, dist: 3.2, y: 1.35 }, { t: d - 1.6, az: 0.5, el: 0.02, dist: 2.1, y: 1.68 }, { t: d, az: 0.2, el: 0, dist: 2.3, y: 1.66 }],
    [[0, 'Shells on the rails'], [1.4, 'Rolling in'], [first - 0.4, 'Boots closing'], [first + 1.8, 'Legs and waist closing'], [first + 3.2, 'Chest and arms closing'], [shut - 0.6, 'Helmet closed'], [shut + 0.4, 'Mask down']],
    t => {
      const roll = 2.5 * (1 - ease.inOut(span(t, 0.7, 3.8)))
      list.forEach((c, i) => {
        const k = span(t, c.at, c.at + LEN), age = t - c.at - LEN
        if (k >= 1) dock(c.p)
        else { const e = ease.inOut(k); place(c.p, pos.copy(c.p.home).addScaledVector(c.out, 1 - e).add(w.set(0, 0, c.side * (GAP + roll) * (1 - e)))) }
        for (let j = 0; j < E; j++) {
          const n = i * E + j, [x, y, life] = sd[n]
          if (age < 0 || age > life) sp.a.set([0, -9, 0], n * 3)
          else sp.a.set([c.p.home.x * 1.1 + x * age, c.p.home.y + y * age - 3 * age * age, c.p.home.z + c.side * (0.05 + age * 0.7)], n * 3)
        }
      })
      sp.done(); stand(ease.inOut(span(t, first + 0.2, first + LEN)))
      for (const b in rig.wearer) rig.wearer[b].visible = t < (done.get(b) ?? shut)
      // the open mask rides in with the front shell and swings down at the very end
      const e = ease.inOut(span(t, last, last + LEN)), open = 1 - ease.inOut(span(t, shut + 0.3, d - 0.35)); q.setFromAxisAngle(X, -1.75 * open)
      for (const p of mask) {
        if (open <= 0) { dock(p); continue }
        w.copy(p.home).sub(pivot).applyQuaternion(q).add(pivot); w.z += (GAP + roll) * (1 - e); place(p, w, q)
      }
      const away = ease.inOut(span(t, first + 1, first + 2.4)); sleds.forEach((s, i) => { s.position.z = (i ? -1 : 1) * (GAP + roll + away * 2.2); s.visible = away < 1 }); rails.position.y = -0.05 * ease.in(span(t, first + 2, first + 3.2))
      const scan = span(t, first, last + LEN), h = 1.95 * scan; hoop.position.y = 0.02 + h; hoop.visible = scan > 0 && scan < 1; glow.position.set(0.5, 0.1 + h, 1.1); glow.intensity = 5 * Math.sin(Math.PI * scan); props.visible = t < d
    }, () => { stand(1); for (const b in rig.wearer) rig.wearer[b].visible = true })
}
