// Mark 45: every plate hangs flat in the air like a drawing of itself, front and back. The drawing folds round the wearer.
import { build, cues, dresser, ease, face, lines, perform, span, THREE, Y } from './_craft'
import type { SequenceFactory } from '../types'

export const blueprint: SequenceFactory = (rig, d) => {
  const props = new THREE.Group(), list = [...cues(rig, (p, r) => -Math.abs(p.home.x) * 1.2 + Math.abs(p.home.y - 1) * 0.5 + r * 0.15 - (p.meta.layer === 0 ? 0.3 : 0), 3.2, d - 1.3, 2, p => !face(p)), ...cues(rig, () => 0, d - 2, d - 0.2, 1.8, face)], body = dresser(rig, list, [5.4, 7])
  const FRONT = 0.95, sheet = (c: (typeof list)[number], out: THREE.Vector3) => { const h = c.p.home, s = h.z > -0.02 ? 1 : -1; return out.set(h.x * 1.75 + (c.r - 0.5) * 0.06, 0.12 + h.y * 1.12, s * FRONT) }
  // drawing lines tie each plate to where it belongs
  const net = lines(list.length, '#7fc4ff', props, 0.35), a = new THREE.Vector3(), grid = new THREE.GridHelper(3.2, 16, '#5fa8e8', '#2c567c'); (grid.material as THREE.Material).transparent = true; props.add(grid)
  return build(props, [{ t: 0, az: 0, el: 0.02, dist: 5.8, y: 1.1 }, { t: 3, az: 0.75, el: 0.08, dist: 5, y: 1.1 }, { t: 6.4, az: 1.35, el: 0.08, dist: 4.4, y: 1.05 }, { t: d - 2.6, az: 0.6, el: 0.04, dist: 3.2, y: 1.3 }, { t: d, az: 0.2, el: 0, dist: 2.2, y: 1.66 }],
    [[0, 'Drawing the suit'], [1.8, 'Every plate in its place'], [3.4, 'Folding in'], [6, 'Chest and legs closing'], [d - 2, 'Mask closing']], t => {
      perform(list, t, (c, k, pos, q) => { const e = ease.inOut(k), s = c.p.home.z > -0.02 ? 1 : -1, bow = Math.sin(Math.PI * e) * 0.16; sheet(c, a); pos.lerpVectors(a, c.p.home, e); pos.x += Math.sign(c.p.home.x) * bow; q.setFromAxisAngle(Y, -s * Math.sign(c.p.home.x) * Math.min(0.9, Math.abs(c.p.home.x) * 2.4) * (1 - e)); const w = (c.p.home.y + 0.1) / 2; return Math.max(0.001, ease.out(span(t, 0.3 + w * 1.6, 0.9 + w * 1.6))) }, true)
      body.show(t); const ink = ease.inOut(span(t, 0.8, 2.4)); list.forEach((c, i) => { const k = span(t, c.at, c.at + c.len); if (k >= 1 || ink <= 0) { net.set(i, null); return } a.lerpVectors(c.p.mesh.position, c.p.home, ink); net.set(i, c.p.mesh.position, a) }); net.done()
      ;(grid.material as THREE.Material).opacity = 0.5 * span(t, 0, 0.8) * (1 - span(t, d - 2, d - 0.8)); grid.position.y = 0.004; props.visible = t < d
    }, body.end)
}
