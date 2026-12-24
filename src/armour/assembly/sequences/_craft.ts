// Small helpers for sequence authors. Every sequence keeps its own motion, props, camera and timing.
import * as THREE from 'three'
import { dock, place, type Part, type Rig } from '../../three/armour'
import { mulberry, surfaceUniforms, type SurfaceUniforms } from '../../three/materials'
import { clamp, disposeTree, ease, span, type Sequence, type Shot } from '../types'
export { surfaceUniforms, THREE, dock, place, mulberry, clamp, ease, span }
export type { Part, Rig }

export interface Cue { p: Part; at: number; len: number; r: number; r2: number; dir: THREE.Vector3; i: number }
/** the thin base layer: already on the wearer when a sequence starts, never flown in */
export const worn = (p: Part) => p.name.endsWith('-under') || /-under[LR.]*$/.test(p.name)
/** Order parts by a rank and spread their arrivals across [from, to]. */
export function cues(rig: Rig, rank: (p: Part, r: number) => number, from: number, to: number, len: number, pick: (p: Part) => boolean = () => true): Cue[] {
  const rnd = mulberry(rig.parts.length), list = rig.parts.filter(p => pick(p) && !worn(p)).map(p => ({ p, r: rnd(), r2: rnd() }))
  const ranked = list.map(x => ({ ...x, k: rank(x.p, x.r) })), lo = Math.min(...ranked.map(x => x.k)), hi = Math.max(...ranked.map(x => x.k))
  return ranked.sort((a, b) => a.k - b.k).map((x, i) => { const dir = new THREE.Vector3(x.p.home.x, 0, x.p.home.z); if (dir.length() < 0.03) dir.set(0, 0, 1); return { p: x.p, r: x.r, r2: x.r2, i, dir: dir.normalize(), len, at: from + (to - len - from) * ((x.k - lo) / Math.max(1e-6, hi - lo)) } })
}
/** Drive each cue through `fly` until it docks. `fly` writes position/rotation and returns scale. */
export function perform(list: Cue[], t: number, fly: (c: Cue, k: number, pos: THREE.Vector3, q: THREE.Quaternion) => number | void, before = false) {
  for (const c of list) {
    const k = span(t, c.at, c.at + c.len); if (k >= 1) { dock(c.p); continue } if (k <= 0 && !before) { c.p.mesh.visible = false; continue }
    pos.copy(c.p.home); q.identity(); const s = fly(c, k, pos, q); place(c.p, pos, q, s ?? 1)
  }
}
const pos = new THREE.Vector3(), q = new THREE.Quaternion()
export const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1)
export const metal = (c: string, r = 0.4) => new THREE.MeshStandardMaterial({ color: c, metalness: 0.9, roughness: r })
export const matte = (c: string, r = 0.8) => new THREE.MeshStandardMaterial({ color: c, roughness: r })
export const lit = (c: string, i = 3) => new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(i), toneMapped: false })
export function mesh(g: THREE.BufferGeometry, m: THREE.Material, parent: THREE.Object3D, p: [number, number, number] = [0, 0, 0]) { const o = new THREE.Mesh(g, m); o.position.set(...p); o.castShadow = o.receiveShadow = true; parent.add(o); return o }
/** n line segments rewritten every frame: ropes, cords, rain */
export function lines(n: number, color: string, parent: THREE.Object3D, opacity = 1) {
  const g = new THREE.BufferGeometry(), a = new Float32Array(n * 6); g.setAttribute('position', new THREE.BufferAttribute(a, 3)); const o = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color, transparent: opacity < 1, opacity })); o.frustumCulled = false; parent.add(o)
  return { o, set(i: number, x: THREE.Vector3 | null, y?: THREE.Vector3) { if (x && y) { x.toArray(a, i * 6); y.toArray(a, i * 6 + 3) } else a.fill(0, i * 6, i * 6 + 6) }, done() { g.attributes.position.needsUpdate = true } }
}
export function motes(n: number, size: number, color: string, i: number, parent: THREE.Object3D, opacity = 1) {
  const g = new THREE.BufferGeometry(), a = new Float32Array(n * 3); g.setAttribute('position', new THREE.BufferAttribute(a, 3))
  const o = new THREE.Points(g, new THREE.PointsMaterial({ color: new THREE.Color(color).multiplyScalar(i), size, transparent: true, opacity, depthWrite: false, map: soft() })); o.frustumCulled = false; parent.add(o)
  return { o, a, done() { g.attributes.position.needsUpdate = true } }
}
let dot: THREE.Texture | undefined
function soft() { if (dot) return dot; const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d')!, g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, '#fff'); g.addColorStop(0.4, 'rgba(255,255,255,.5)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return (dot = new THREE.CanvasTexture(c)) }
/** the shader controls of every surface on the suit, by slot */
export function surfaces(rig: Rig) { const m = new Map<string, SurfaceUniforms>(); for (const p of rig.parts) { const u = surfaceUniforms(p.mesh.material as THREE.Material); if (u) m.set(p.meta.slot, u) } return m }
export function resetSurfaces(rig: Rig) { surfaces(rig).forEach(u => { u.uMode.value = 0; u.uHeat.value = 0 }); rig.parts.forEach(p => { p.mesh.castShadow = true }) }
export const build = (props: THREE.Object3D, shots: Shot[], captions: [number, string][], update: (t: number) => void, end?: () => void): Sequence => ({ props, shots, captions, update, dispose() { end?.(); disposeTree(props) } })
/** baked suits seat the wearer above thick soles; this stands them on the floor (0) and lifts them into the boots (1) */
export function stander(rig: Rig) {
  const box = new THREE.Box3(); for (const b of ['footL', 'footR']) if (rig.wearer[b]) box.expandByObject(rig.wearer[b], true)
  const gap = box.isEmpty() ? 0 : Math.max(0, box.min.y), hips = rig.bones.hips ?? [], rest = hips.map(h => h.position.y)
  return (k: number) => hips.forEach((h, i) => { h.position.y = rest[i] - gap * (1 - k) })
}
/** plates that close over the face, always last on the imported model */
export const face = (p: Part) => /mask|notch|eye[LR]/.test(p.name)
/** stands the wearer in the boots and hides each limb once every plate over it is shut */
export function dresser(rig: Rig, list: Cue[], boots: [number, number]) {
  const stand = stander(rig), done = new Map<string, number>()
  for (const c of list) { const b = c.p.meta.bone!; done.set(b, Math.max(done.get(b) ?? 0, c.at + c.len)) }
  rig.parts.forEach(p => { if (p.meta.layer === 0 || p.meta.slot === 'glow') p.mesh.castShadow = false }) // inner metal sits in the plates' own shadow
  return { show(t: number) { stand(ease.inOut(span(t, ...boots))); for (const b in rig.wearer) rig.wearer[b].visible = t < (done.get(b) ?? 1e9) }, end() { stand(1); for (const b in rig.wearer) rig.wearer[b].visible = true } }
}
/** travel around the wearer rather than through them; returns the angle still to turn */
export function around(from: THREE.Vector3, to: THREE.Vector3, e: number, bulge: number, out: THREE.Vector3) {
  const a = Math.atan2(from.x, from.z), b = Math.atan2(to.x, to.z), turn = Math.atan2(Math.sin(a - b), Math.cos(a - b)) * (1 - e), r = Math.hypot(from.x, from.z) * (1 - e) + Math.hypot(to.x, to.z) * e + bulge * Math.sin(Math.PI * e)
  out.set(Math.sin(b + turn) * r, from.y * (1 - e) + to.y * e, Math.cos(b + turn) * r); return turn
}
/** stretch a unit-high rod between two points */
export function rod(o: THREE.Object3D, a: THREE.Vector3, b: THREE.Vector3) { along.copy(b).sub(a); const l = along.length(); o.position.copy(a).addScaledVector(along, 0.5); o.scale.y = Math.max(l, 1e-4); if (l > 1e-4) o.quaternion.setFromUnitVectors(Y, along.divideScalar(l)) }
const along = new THREE.Vector3()
/** height with the helmet counted above everything else */
export const tall = (p: Part) => (p.meta.bone === 'head' ? 1.85 : p.home.y)
/** the usual last beat: the face plates swing down from the crown */
export function visor(rig: Rig) {
  const crown = Math.max(...rig.parts.filter(face).map(p => p.home.y)) + 0.11
  return (h: THREE.Vector3, open: number, pos: THREE.Vector3, q: THREE.Quaternion) => { q.setFromAxisAngle(X, -1.75 * open); pos.copy(h); pos.y -= crown; pos.z -= 0.02; pos.applyQuaternion(q); pos.y += crown; pos.z += 0.02 }
}
export const heart = new THREE.Vector3(0, 1.32, 0)
