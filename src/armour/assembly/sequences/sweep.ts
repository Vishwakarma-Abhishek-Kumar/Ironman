// Mark 15: a blade of light crosses the wearer twice. The dark plates are only there once it has passed: front, then back.
import { build, cues, dresser, ease, face, lit, mesh, perform, span, THREE } from './_craft'
import type { SequenceFactory } from '../types'

export const sweep: SequenceFactory = (rig, d) => {
  const props = new THREE.Group(), W = 0.78, A: [number, number] = [1.2, (d - 1.6) / 2], B: [number, number] = [A[1] + 0.7, d - 2.4], LEN = 0.9
  const list = cues(rig, () => 0, 0, 1, LEN, p => !face(p)); for (const c of list) { const front = c.p.home.z > -0.02, [a, b] = front ? A : B, k = (c.p.home.x + W) / (2 * W); c.at = a + (b - a) * (front ? k : 1 - k) }
  list.push(...cues(rig, () => 0, d - 1.7, d - 0.3, 1.4, face)); const body = dresser(rig, list, A)
  const beam = lit('#ff9a4a', 5), bar = mesh(new THREE.BoxGeometry(0.006, 2.3, 0.006), beam, props), foot = mesh(new THREE.BoxGeometry(0.004, 0.004, 2.2), beam, props); bar.castShadow = foot.castShadow = false
  const sheet = mesh(new THREE.PlaneGeometry(1.5, 2.3).rotateY(Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ff9a4a', transparent: true, opacity: 0.05, side: THREE.DoubleSide, depthWrite: false }), props); sheet.castShadow = sheet.receiveShadow = false
  const lamp = new THREE.PointLight('#ff9a4a', 0, 2.6, 1.5); props.add(lamp)
  return build(props, [{ t: 0, az: 0.2, el: 0.02, dist: 4.4, y: 1 }, { t: A[1], az: 0.7, el: 0.04, dist: 3.6, y: 1.05 }, { t: B[0] + 1, az: 2.7, el: 0.06, dist: 3.6, y: 1.05 }, { t: B[1], az: 3.6, el: 0.06, dist: 3.2, y: 1.2 }, { t: d, az: 6.0, el: 0, dist: 2.2, y: 1.66 }],
    [[0, 'Lights down'], [1, 'First pass, front plates'], [B[0] - 0.3, 'Second pass, back plates'], [d - 2, 'Mask closing']], t => {
      perform(list, t, (c, k, pos) => { const e = ease.out(k); if (face(c.p)) { pos.z += 0.5 * (1 - e); pos.y += 0.12 * (1 - e) } else pos.z += (c.p.home.z > -0.02 ? 1 : -1) * 0.2 * (1 - e); return ease.out(span(k, 0, 0.35)) })
      body.show(t); const one = t < A[1] + 0.35, k = one ? span(t, ...A) : 1 - span(t, ...B), side = one ? 1 : -1, x = (k * 2 - 1) * (W + 0.1), on = one ? span(t, 0.4, 1.2) : 1 - span(t, B[1], B[1] + 0.5)
      bar.position.set(x, 1.15, side * 0.5); foot.position.set(x, 0.008, 0); sheet.position.set(x, 1.15, 0); (sheet.material as THREE.MeshBasicMaterial).opacity = 0.05 * on; beam.color.set('#ff9a4a').multiplyScalar(5 * on + 0.001); lamp.position.set(x, 1.1, side * 0.7); lamp.intensity = 6 * on; props.visible = t < d && on > 0
    }, body.end)
}
