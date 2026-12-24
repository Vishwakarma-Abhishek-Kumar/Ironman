// Hulkbuster: the suit falls out of the dark in twelve sections, brakes on its thrusters, and closes around a wearer lifted to chest height.
import { build, clamp, dock, ease, lit, mesh, metal, motes, mulberry, place, span, THREE } from './_craft'
import type { SequenceFactory } from '../types'

const LIFT = 0.72, LEN = 2.5
// section → landing time and the side it waits on before closing in
const DROP: Record<string, [number, number, number]> = { shinL: [1, 1, 0], shinR: [1.7, -1, 0], thighL: [2.7, 1, 0], thighR: [3.3, -1, 0], hips: [4.4, 0, -1], belly: [5.5, 0, 1], chest: [6.6, 0, -1], upperArmL: [8, 1, 0], upperArmR: [8.6, -1, 0], foreArmL: [9.6, 1, 0], foreArmR: [10.1, -1, 0], head: [11.2, 0, -1] }
export const airdrop: SequenceFactory = (rig, d) => {
  const props = new THREE.Group(), rnd = mulberry(44), hips = rig.bones.hips, rest = hips.map(h => h.position.y), stretch = (d - 1.2) / 13.7
  const mods = Object.entries(DROP).map(([k, [at, x, z]]) => { const parts = rig.parts.filter(p => p.meta.bone!.replace('foot', 'shin') === k), c = new THREE.Vector3(); parts.forEach(p => c.add(p.home)); c.divideScalar(Math.max(1, parts.length)); return { k, at: at * stretch, side: new THREE.Vector3(x, 0, z), c, parts: parts.map(p => ({ p, w: p.home.clone().sub(c), late: (p.meta.layer ?? 0) * 0.1 + rnd() * 0.12 })) } })
  // inner metal sits inside the plates' own shadow, so it need not cast one
  rig.parts.forEach(p => { if (p.meta.layer === 0 || p.meta.slot === 'glow') p.mesh.castShadow = false })
  const lift = new THREE.Group(); props.add(lift); mesh(new THREE.CylinderGeometry(0.34, 0.38, 0.05, 48), metal('#34363b', 0.45), lift, [0, -0.03, 0]); const post = mesh(new THREE.CylinderGeometry(0.07, 0.07, 1, 24), metal('#6d7178', 0.3), props)
  const lamp = lit('#ffb46a', 2.4), ring = mesh(new THREE.RingGeometry(1.25, 1.275, 140).rotateX(-Math.PI / 2), lamp, props, [0, 0.006, 0]); ring.castShadow = false
  const J = 26, jets = motes(mods.length * J, 0.13, '#ffc890', 3, props, 0.5), D = 46, dust = motes(mods.length * D, 0.34, '#b8a695', 0.5, props, 0.16), sd = Array.from({ length: mods.length * Math.max(J, D) }, () => [rnd(), rnd(), rnd()]), pos = new THREE.Vector3(), off = new THREE.Vector3(), glow = new THREE.PointLight('#ffb878', 0, 5, 1.6); props.add(glow)
  // fall fast, brake hard, hang, then shut
  const state = (at: number, t: number) => { const k = (t - at) / LEN; return { k, high: (1 - ease.out(span(k, 0, 0.55))) * 6.5, out: 0.6 * (1 - ease.inOut(span(k, 0.5, 0.92))) } }
  const G = 1.58
  return build(props, [{ t: 0, az: 0.45, el: 0.14, dist: 6, y: 1.2 }, { t: 2.6, az: 0.8, el: -0.02, dist: 5, y: 1.0 }, { t: 5.6, az: -0.45, el: 0.05, dist: 5.2, y: 1.6 }, { t: 8, az: -1.1, el: 0.1, dist: 5.6, y: 1.9 }, { t: d - 3, az: 0.5, el: 0, dist: 5, y: 2.0 }, { t: d, az: 0.3, el: -0.03, dist: 2.5 * G, y: 2.2 }],
    [[0, 'Drop inbound'], [1, 'Boots down'], [2.9, 'Thighs locking, wearer rising'], [4.9, 'Closing the waist'], [7, 'Chest sealing around the wearer'], [8.7, 'Shoulders landing'], [10.4, 'Forearms closing'], [d - 2.6, 'Helmet down'], [d - 1, 'Taking the weight']], t => {
      const up = LIFT * ease.inOut(span(t, 1.6, 4)), drop = LIFT * (1 - ease.inOut(span(t, d - 2.4, d - 1.2)))
      hips.forEach((h, i) => { h.position.y = rest[i] + up }); const pad = Math.min(up, drop); lift.position.y = pad; post.scale.y = Math.max(0.01, pad); post.position.y = pad / 2 - 0.03; lift.visible = post.visible = t < d - 1.2
      const shut = (k: string) => mods.find(m => m.k === k)!.at + LEN; for (const b in rig.wearer) { const s = b.slice(-1); rig.wearer[b].visible = t < (b === 'head' ? shut('head') : b.startsWith('thigh') || b === 'hips' ? shut('belly') : b.startsWith('shin') || b.startsWith('foot') ? shut('hips') : b === 'chest' ? shut('chest') : shut('upperArm' + s)) }
      let hot = 0
      mods.forEach((m, i) => {
        const s = state(m.at, t), flying = s.k > 0 && s.k < 1, burn = flying ? Math.sin(Math.PI * clamp(span(s.k, 0.1, 0.9))) : 0
        for (const { p, w, late } of m.parts) {
          if (s.k <= 0) { p.mesh.visible = false; continue } if (s.k >= 1) { dock(p); continue }
          const open = 0.45 * (1 - ease.inOut(span(s.k, 0.55 + late, 0.99)))
          pos.copy(p.home).addScaledVector(w, open).addScaledVector(m.side, s.out).add(off.set(0, s.high, 0)); place(p, pos)
        }
        if (burn > hot) { hot = burn; glow.position.copy(m.c).addScaledVector(m.side, s.out + 0.3); glow.position.y = Math.max(0.2, m.c.y + s.high - 0.5) }
        for (let j = 0; j < J; j++) { const [a, b, c] = sd[i * J + j], q = (b + t * 2.6) % 1; if (burn < 0.05) jets.a.set([0, -9, 0], (i * J + j) * 3); else jets.a.set([m.c.x + m.side.x * s.out + (a - 0.5) * 0.34, m.c.y + s.high - 0.12 - q * 0.75 * burn, m.c.z + m.side.z * s.out + (c - 0.5) * 0.34], (i * J + j) * 3) }
        const age = t - m.at - LEN * 0.5; for (let j = 0; j < D; j++) { const [a, b, c] = sd[i * D + j], r = 0.3 + ease.out(span(age, 0, 1.8)) * (0.7 + b * 1.6); if (age < 0 || age > 1.8 || c < age / 1.8) dust.a.set([0, -9, 0], (i * D + j) * 3); else dust.a.set([m.c.x * 0.6 + Math.cos(a * 6.28) * r, 0.06 + c * 0.35 * span(age, 0, 1.8), m.c.z * 0.6 + Math.sin(a * 6.28) * r], (i * D + j) * 3) }
      })
      jets.done(); dust.done(); glow.intensity = 16 * hot; lamp.color.set('#ffb46a').multiplyScalar(2.4 * (0.6 + 0.4 * Math.sin(t * 5)) * (1 - span(t, d - 1.2, d - 0.2))); props.visible = t < d
    }, () => { hips.forEach((h, i) => { h.position.y = rest[i] }); for (const b in rig.wearer) rig.wearer[b].visible = true })
}
