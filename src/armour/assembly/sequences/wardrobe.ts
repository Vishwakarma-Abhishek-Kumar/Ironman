// Mark 47: the finished suit is already standing behind the wearer. Its front swings open like doors, it steps forward, and shuts.
import { build, cues, dresser, ease, face, lit, mesh, perform, span, THREE, X, Y } from './_craft'
import type { SequenceFactory } from '../types'

export const wardrobe: SequenceFactory = (rig, d) => {
  const props = new THREE.Group(), BACK = 1.5, pivot = new THREE.Vector3(), glide: [number, number] = [3.6, 6.2], front = (h: THREE.Vector3) => h.z > 0.01
  // every plate is on stage from the first frame; a cue marks when its own door shuts
  const list = [...cues(rig, (p, r) => (p.meta.bone === 'head' ? 1.8 : p.home.y) + r * 0.1, glide[1], d - 1.7, 1.5, p => !face(p)), ...cues(rig, () => 0, d - 1.8, d - 0.2, 1.6, face)], body = dresser(rig, list, [glide[0], glide[1]])
  const crown = Math.max(...rig.parts.filter(face).map(p => p.home.y)) + 0.11, line = lit('#8fd0ff', 2.4), track = mesh(new THREE.BoxGeometry(0.012, 0.004, BACK), line, props, [0, 0.006, -BACK / 2]), ring = mesh(new THREE.RingGeometry(0.62, 0.632, 120).rotateX(-Math.PI / 2), line, props, [0, 0.006, 0]); track.castShadow = ring.castShadow = false
  const lamp = new THREE.PointLight('#bfe0ff', 0, 3.4, 1.5); props.add(lamp)
  return build(props, [{ t: 0, az: 0.35, el: 0.06, dist: 5, y: 1.05 }, { t: 2.6, az: 0.9, el: 0.05, dist: 4.6, y: 1.05 }, { t: 5.4, az: 1.5, el: 0.04, dist: 4.2, y: 1 }, { t: 8.4, az: 0.5, el: 0.04, dist: 3.3, y: 1.1 }, { t: d, az: 0.2, el: 0, dist: 2.2, y: 1.66 }],
    [[0, 'Suit standing by'], [1.4, 'Doors opening'], [glide[0], 'Stepping in'], [glide[1], 'Boots and legs shut'], [glide[1] + 2.2, 'Chest and arms shut'], [d - 1.8, 'Mask down']], t => {
      const away = -BACK * (1 - ease.inOut(span(t, ...glide)))
      perform(list, t, (c, k, pos, q) => {
        const h = c.p.home, open = ease.inOut(span(t, 1.2 + c.r * 0.5, 2.9 + c.r * 0.5)) * (1 - ease.inOut(k))
        if (face(c.p)) { q.setFromAxisAngle(X, -1.75 * open); pivot.set(0, crown, 0.02) }
        else if (front(h)) { const s = h.x < 0 ? -1 : 1; q.setFromAxisAngle(Y, s * 1.95 * open); pivot.set(s * (Math.abs(h.x) + 0.13), 0, -0.02) } else { pos.z -= 0.1 * open; pivot.copy(pos) }
        pos.sub(pivot).applyQuaternion(q).add(pivot); pos.z += away
      }, true)
      body.show(t); const on = 1 - ease.in(span(t, d - 1.6, d - 0.4)); line.color.set('#8fd0ff').multiplyScalar(2.4 * on * (0.7 + 0.3 * Math.sin(t * 3))); lamp.position.set(0.7, 1.2, away + 0.9); lamp.intensity = 3.5 * on * span(t, 0, 1); props.visible = t < d
    }, body.end)
}
