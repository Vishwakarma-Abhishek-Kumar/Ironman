// Mark 50: a storm of fine grains rises round the wearer and tightens to their shape. Plates set solid wherever it settles.
import { build, cues, dresser, ease, face, motes, mulberry, perform, span, tall, THREE } from './_craft'
import type { SequenceFactory } from '../types'

export const swarm: SequenceFactory = (rig, d) => {
  const props = new THREE.Group(), rnd = mulberry(50), list = [...cues(rig, (p, r) => -Math.abs(tall(p) - 1.0) * -1 + r * 0.25 + (p.meta.layer === 0 ? -0.25 : 0), 2.2, d - 1.4, 1.3, p => !face(p)), ...cues(rig, () => 0, d - 1.7, d - 0.2, 1.5, face)], body = dresser(rig, list, [d - 4.6, d - 2.8])
  const N = 3600, red = motes(N, 0.011, '#ff5a4a', 1.5, props, 0.9), gold = motes(N / 3, 0.012, '#ffd08a', 2.4, props, 0.9), heavy = list.flatMap(c => Array.from({ length: 1 + Math.round(c.p.size * 12) }, () => c))
  const grain = (n: number) => Array.from({ length: n }, () => { const c = heavy[Math.floor(rnd() * heavy.length)], R = c.p.size * 1.1, h = c.p.home; return { c, x: h.x + (rnd() - 0.5) * R, y: h.y + (rnd() - 0.5) * R, z: h.z + (rnd() - 0.5) * R, a: rnd() * 6.28, r: 0.75 + rnd() * 0.7, h: rnd() * 2.2, v: 1.1 + rnd() * 0.9, s: rnd() * 0.5 } }), sets = [{ o: red, g: grain(N) }, { o: gold, g: grain(N / 3) }], lamp = new THREE.PointLight('#ff8a6a', 0, 4, 1.4); props.add(lamp)
  return build(props, [{ t: 0, az: 0, el: 0.16, dist: 5, y: 0.8 }, { t: 2.6, az: 0.8, el: 0.05, dist: 4.4, y: 1 }, { t: 6, az: 2, el: 0.05, dist: 3.8, y: 1.05 }, { t: d - 2.6, az: 5.2, el: 0.04, dist: 3.2, y: 1.3 }, { t: d, az: 6.5, el: 0, dist: 2.2, y: 1.66 }],
    [[0, 'Grains rising'], [2, 'Tightening'], [3.4, 'Waist setting first'], [5.6, 'Chest, arms and thighs'], [7.8, 'Boots and helmet'], [d - 1.7, 'Closing over the face']], t => {
      perform(list, t, (c, k, pos) => { const e = ease.out(k); pos.addScaledVector(c.dir, 0.05 * (1 - e)); return 0.03 + 0.97 * ease.inOut(k) }); body.show(t)
      const rise = ease.out(span(t, 0, 1.8))
      for (const { o, g } of sets) { g.forEach((p, i) => { const k = span(t, p.c.at - 1.5 - p.s, p.c.at + 0.25), e = ease.inOut(k); if (t > p.c.at + p.c.len * 0.75) { o.a.set([0, -9, 0], i * 3); return } const a0 = Math.atan2(p.x, p.z), a = p.a + t * p.v, da = Math.atan2(Math.sin(a - a0), Math.cos(a - a0)) * (1 - e), r = p.r * (1 - e) + Math.hypot(p.x, p.z) * e + 0.03 * e, y = (0.03 + p.h * rise * (0.92 + 0.08 * Math.sin(t * 2 + p.a))) * (1 - e) + p.y * e; o.a.set([Math.sin(a0 + da) * r, y, Math.cos(a0 + da) * r], i * 3) }); o.done() }
      lamp.position.set(Math.sin(t * 1.5) * 0.9, 1.1, Math.cos(t * 1.5) * 0.9); lamp.intensity = 4 * rise * (1 - span(t, d - 2.4, d - 1)); props.visible = t < d
    }, body.end)
}
