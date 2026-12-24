// Mark 7: the wearer is falling. A pod catches up from behind, wraps round from the back, and the finished suit lands.
import { around, build, cues, dresser, ease, face, motes, mulberry, perform, rod, span, THREE, visor } from './_craft'
import type { SequenceFactory } from '../types'

export const freefall: SequenceFactory = (rig, d) => {
  const props = new THREE.Group(), pod = new THREE.Vector3(), from = new THREE.Vector3(), hips = rig.bones.hips, land = d - 1.2, rnd = mulberry(7)
  const list = [...cues(rig, (p, r) => p.home.z * 2.4 + Math.abs(p.home.y - 1.25) * 0.55 + r * 0.12 - (p.meta.layer === 0 ? 0.2 : 0), 2.6, d - 3, 1.5, p => !face(p)), ...cues(rig, () => 0, d - 3, d - 1.6, 1.4, face)], body = dresser(rig, list, [4, 5.4]), swing = visor(rig)
  const N = 260, streaks = motes(N, 0.02, '#cfe0ff', 1.6, props, 0.6), dust = motes(120, 0.3, '#b8a99a', 0.5, props, 0.18), sd = Array.from({ length: N }, () => [rnd() * 6.28, 0.7 + rnd() * 2.4, rnd() * 5, 0.7 + rnd() * 0.6]), jet = new THREE.PointLight('#ffb070', 0, 4, 1.5); props.add(jet)
  const flames = [-0.13, 0.13].map(x => { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.004, 1, 16, 1, true), new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffc48a').multiplyScalar(3), transparent: true, opacity: 0.8, toneMapped: false, depthWrite: false })); props.add(m); return { m, x, a: new THREE.Vector3(), b: new THREE.Vector3() } })
  const soles = ['L', 'R'].map(s => { const b = new THREE.Vector3(), ps = rig.parts.filter(p => p.meta.bone === 'foot' + s); ps.forEach(p => b.add(p.home)); return b.divideScalar(Math.max(1, ps.length)).setY(0) })
  return build(props, [{ t: 0, az: 0.5, el: -0.06, dist: 5.4, y: 1.7 }, { t: 2.6, az: 1.9, el: 0.02, dist: 4.6, y: 1.8 }, { t: 5.6, az: 2.7, el: 0.1, dist: 4, y: 1.8 }, { t: d - 3, az: 5.9, el: 0, dist: 3.6, y: 1.8 }, { t: land, az: 6.4, el: 0.02, dist: 4, y: 1.1 }, { t: d, az: 6.5, el: 0, dist: 2.4, y: 1.6 }],
    [[0, 'Falling'], [1.2, 'Pod catching up'], [2.8, 'Locked on from behind'], [4.6, 'Wrapping round'], [d - 3, 'Mask down'], [d - 2, 'Boots firing'], [land, 'Landed']], t => {
      const air = 0.85 * (1 - ease.in(span(t, d - 2.2, land))) + 0.03 * Math.sin(t * 2.3) * (1 - span(t, d - 2.4, d - 2)), come = ease.out(span(t, 0.8, 2.6)); pod.set(0, 1.25 + 2.6 * (1 - come), -0.62 - 1.6 * (1 - come))
      perform(list, t, (c, k, pos, q) => {
        if (face(c.p)) { swing(c.p.home, 1 - ease.inOut(k), pos, q); return ease.out(span(k, 0, 0.2)) }
        const e = ease.inOut(k); from.copy(pod); from.x += (c.r - 0.5) * 0.4; from.y += (c.r2 - 0.5) * 0.62; from.z += (c.r * c.r2 - 0.25) * 0.24; around(from, c.p.home, e, 0.2, pos); return 0.42 + 0.58 * ease.inOut(span(k, 0.1, 0.9))
      }, true)
      for (const c of list) if (face(c.p) ? t < c.at : t < 0.7) c.p.mesh.visible = false
      body.show(t); if (t < d) { for (const p of rig.parts) p.mesh.position.y += air; for (const h of hips) h.position.y += air }
      const speed = 1 - span(t, d - 2, land); sd.forEach(([a, r, y, v], i) => streaks.a.set(speed > 0.02 ? [Math.sin(a) * r, (y + t * 5 * v) % 5, Math.cos(a) * r] : [0, -9, 0], i * 3)); streaks.done()
      const burn = ease.inOut(span(t, d - 2.3, d - 1.9)) * (1 - span(t, land - 0.1, land + 0.15)); flames.forEach((f, i) => { f.a.copy(soles[i]).setY(air); f.b.copy(f.a); f.b.y -= 0.45 * burn * (0.85 + 0.15 * Math.sin(t * 60 + i)); rod(f.m, f.b, f.a); f.m.visible = burn > 0.02 }); jet.position.set(0, Math.max(0.1, air - 0.2), 0.2); jet.intensity = 14 * burn
      const age = t - land + 0.25; for (let i = 0; i < 120; i++) { const [a, , y, v] = sd[i], r = 0.25 + ease.out(span(age, 0, 1.4)) * v * 1.8; dust.a.set(age < 0 || y / 5 < age / 1.45 ? [0, -9, 0] : [Math.sin(a) * r, 0.05 + y * 0.05 * span(age, 0, 1), Math.cos(a) * r], i * 3) } dust.done(); props.visible = t < d
    }, body.end)
}
