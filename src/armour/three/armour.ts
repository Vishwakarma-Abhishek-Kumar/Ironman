import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { armourMaterials, clayMaterial, personMaterials, type ArmourMaterials } from './materials'
import type { PinId, Stats } from './scan'
import type { AvailableSuit, Euler, Slot } from '../suits/types'

export interface PartMeta { slot: Slot; bone: string | null; layer?: number; eye?: boolean; core?: boolean; pack?: boolean; feather?: boolean; liquid?: boolean; /** replaces the wearer's own hand, foot… on this bone */ hides?: boolean }
const loader = new GLTFLoader(), files = new Map<string, Promise<THREE.Group>>()
const load = (path: string) => {
  if (!files.has(path)) {
    const p = loader.loadAsync(import.meta.env.BASE_URL + path.slice(1)).then(g => {
      g.scene.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh && m.geometry.attributes.color) { m.geometry.setAttribute('aSurf', m.geometry.attributes.color); m.geometry.deleteAttribute('color') } })
      return g.scene
    })
    p.catch(() => files.delete(path)); files.set(path, p)
  }
  return files.get(path)!
}
/** gives plates the finish slot their suit asks for; clones share userData by copy, so the cached file is untouched */
function repaint(shell: THREE.Object3D, suit: AvailableSuit) {
  if (suit.repaint) shell.traverse(o => { if (isMesh(o)) for (const s in suit.repaint) if (suit.repaint[s as Slot]!.test(o.name)) { o.userData = { ...o.userData, slot: s }; break } })
}
export const isMesh = (o: THREE.Object3D): o is THREE.Mesh => (o as THREE.Mesh).isMesh
const bonesOf = (root: THREE.Object3D) => { const b: Record<string, THREE.Object3D> = {}; root.traverse(o => { if (!isMesh(o) && o.name) b[o.name] = o }); return b }
const applyPose = (root: THREE.Object3D, pose: Record<string, Euler>) => { const b = bonesOf(root); for (const k in pose) b[k]?.rotation.set(...pose[k]) }

// ---- display version: posed once and merged to a handful of draw calls ------------------------
export interface Statue { group: THREE.Group; ground?: boolean; mats?: ArmourMaterials; stats?: Stats }
const KEEP = 8 // the gallery mounts five at once
const statues = new Map<string, Promise<Statue>>()
function fuse(roots: THREE.Object3D[], pick: (m: PartMeta) => THREE.Material, size = 1) {
  const by = new Map<THREE.Material, THREE.BufferGeometry[]>()
  for (const r of roots) { r.updateMatrixWorld(true); r.traverse(o => { if (!isMesh(o)) return; const mat = pick(o.userData as PartMeta); by.set(mat, [...(by.get(mat) ?? []), o.geometry.clone().applyMatrix4(o.matrixWorld)]) }) }
  const g = new THREE.Group()
  by.forEach((list, mat) => { const m = new THREE.Mesh(mergeGeometries(list).scale(size, size, size), mat); m.castShadow = m.receiveShadow = true; g.add(m); list.forEach(x => x.dispose()) })
  return g
}
/** counts and measures the suit's own parts; size is the scale it is shown at */
function survey(shell: THREE.Object3D, size: number): Stats {
  shell.updateMatrixWorld(true); const all = new THREE.Box3(), areas = {} as Record<PinId, { box: THREE.Box3; parts: number }>; let parts = 0, triangles = 0; const levels: number[] = []
  shell.traverse(o => {
    if (!isMesh(o)) return; const m = o.userData as PartMeta, g = o.geometry, b = new THREE.Box3().setFromObject(o); parts++; triangles += (g.index?.count ?? g.attributes.position.count) / 3; all.union(b); levels.push((b.min.y + b.max.y) / 2)
    const id: PinId | null = m.core ? 'core' : /^(handR|foreArmR)$/.test(m.bone ?? '') ? 'gauntlet' : /^(footR|shinR)$/.test(m.bone ?? '') ? 'boots' : m.bone === 'head' ? 'helmet' : null
    if (id) { const a = (areas[id] ??= { box: new THREE.Box3(), parts: 0 }); a.box.union(b); a.parts++ }
  })
  const pin = (id: PinId) => { const a = areas[id] ?? { box: all, parts: 0 }, at = a.box.getCenter(new THREE.Vector3()); at.z = a.box.max.z; if (id === 'gauntlet') at.x = a.box.min.x + (a.box.max.x - a.box.min.x) * 0.3; return { at: at.multiplyScalar(size), parts: a.parts } }
  return { parts, triangles, levels: levels.map(y => y - all.min.y), height: all.max.y - all.min.y, top: (all.max.y - all.min.y) * size, half: Math.max(all.max.x, -all.min.x) * size, pins: { helmet: pin('helmet'), core: pin('core'), gauntlet: pin('gauntlet'), boots: pin('boots') } }
}
/** how far the soles hover above (or sink below) the floor once posed; only small errors are corrected */
const settle = (o: THREE.Object3D) => { const y = new THREE.Box3().setFromObject(o).min.y; return Math.abs(y) < 0.04 ? y : 0 }
export function loadStatue(suit: AvailableSuit | null): Promise<Statue> {
  const id = suit?.suitId ?? 'clay'
  if (!statues.has(id)) {
    const p = (async (): Promise<Statue> => {
      if (!suit) { const body = (await load('/models/body.glb')).clone(true), c = clayMaterial(); return { group: fuse([body], () => c) } }
      const mats = armourMaterials(suit), shell = (await load(suit.modelPath)).clone(true); repaint(shell, suit)
      const body = suit.bakedPose ? null : (await load('/models/body.glb')).clone(true); if (body) { applyPose(shell, suit.finalPose); applyPose(body, suit.finalPose) }
      // a sealed suit hides its wearer completely
      const gone = new Set<string>(); shell.traverse(o => { if (o.userData.hides) gone.add(o.userData.bone) }); if (body && gone.size) { const drop: THREE.Object3D[] = []; body.traverse(o => { if (isMesh(o) && gone.has(o.userData.bone)) drop.push(o) }); drop.forEach(o => o.removeFromParent()) }
      const size = suit.giant ? 0.9 / suit.giant : 1
      return { group: fuse(body ? [shell, body] : [shell], m => mats.get(m.slot, m.eye), size), mats, ground: true, stats: survey(shell, size) }
    })()
    const set = p.then(s => { if (s.ground) { const y = settle(s.group); s.group.children.forEach(c => { c.position.y = -y }) } return s })
    set.catch(() => statues.delete(id)); statues.set(id, set)
  }
  // keep the most recent few; older ones give their memory back and are rebuilt if visited again
  const hit = statues.get(id)!; statues.delete(id); statues.set(id, hit)
  for (const [old, p] of statues) { if (statues.size <= KEEP) break; statues.delete(old); p.then(s => s.group.traverse(o => { if (isMesh(o)) o.geometry.dispose() }), () => {}) }
  return hit
}

// ---- assembly version: every part stays independent -------------------------------------------
export interface Part {
  mesh: THREE.Mesh; meta: PartMeta; name: string
  /** rest transform in suit space, and the bone frame needed to write world-ish transforms back */
  home: THREE.Vector3; homeQ: THREE.Quaternion; local: THREE.Vector3; boneInv: THREE.Matrix4; boneQInv: THREE.Quaternion; size: number
}
export interface Rig { root: THREE.Group; parts: Part[]; bones: Record<string, THREE.Object3D[]>; rest: Record<string, THREE.Quaternion>; pose: Record<string, THREE.Quaternion>; mats: ArmourMaterials; /** the wearer's own body, by bone */ wearer: Record<string, THREE.Mesh>; /** hover of the soles in the final pose */ hover: number }

export async function loadRig(suit: AvailableSuit): Promise<Rig> {
  const [bodySrc, shellSrc, skin] = await Promise.all([load(suit.wearerPath), load(suit.modelPath), personMaterials()])
  const root = new THREE.Group(), body = bodySrc.clone(true), shell = shellSrc.clone(true), mats = armourMaterials(suit)
  if (suit.bakedPose) applyPose(body, suit.finalPose)
  repaint(shell, suit); root.add(body, shell); root.updateMatrixWorld(true)
  const wearer: Rig['wearer'] = {}
  const limbs: THREE.Mesh[] = []; body.traverse(o => { if (isMesh(o)) limbs.push(o) })
  for (const o of limbs) { o.material = skin[o.userData.skin as string]; o.castShadow = o.receiveShadow = true; const b = o.userData.bone as string; if (wearer[b]) wearer[b].add(o); else wearer[b] = o } // hair hangs off the head, so both hide together
  const parts: Part[] = []
  shell.traverse(o => {
    if (!isMesh(o)) return
    const meta = o.userData as PartMeta; o.material = mats.get(meta.slot, meta.eye); o.castShadow = o.receiveShadow = true
    if (meta.liquid && mats.liquidDepth) o.customDepthMaterial = mats.liquidDepth
    o.geometry.computeBoundingSphere()
    parts.push({ mesh: o, meta, name: o.name, home: o.getWorldPosition(new THREE.Vector3()), homeQ: o.getWorldQuaternion(new THREE.Quaternion()), local: o.position.clone(), boneInv: o.parent!.matrixWorld.clone().invert(), boneQInv: o.parent!.getWorldQuaternion(new THREE.Quaternion()).invert(), size: o.geometry.boundingSphere!.radius })
  })
  const a = bonesOf(shell), b = bonesOf(body), bones: Rig['bones'] = {}, rest: Rig['rest'] = {}, pose: Rig['pose'] = {}
  for (const k in b) { bones[k] = [a[k], b[k]].filter(Boolean); rest[k] = b[k].quaternion.clone(); const e = suit.finalPose[k]; pose[k] = e ? new THREE.Quaternion().setFromEuler(new THREE.Euler(...e)) : rest[k].clone() }
  const turn = (to: Rig['rest']) => { for (const k in bones) for (const x of bones[k]) x.quaternion.copy(to[k]) }
  turn(pose); root.updateMatrixWorld(true); const feet = new THREE.Box3(); for (const p of parts) if (p.meta.bone?.startsWith('foot')) feet.expandByObject(p.mesh, true)
  const hover = !suit.bakedPose && Math.abs(feet.min.y) < 0.04 ? feet.min.y : 0; turn(rest); root.updateMatrixWorld(true)
  return { root, parts, bones, rest, pose, mats, wearer, hover }
}
const _m = new THREE.Vector3()
/** Put a part at a suit-space transform while its bone is in the rest pose. */
export function place(p: Part, pos: THREE.Vector3, q?: THREE.Quaternion, s = 1) {
  p.mesh.position.copy(_m.copy(pos).applyMatrix4(p.boneInv))
  if (q) p.mesh.quaternion.copy(p.boneQInv).multiply(q).multiply(p.homeQ); else p.mesh.quaternion.identity()
  p.mesh.scale.setScalar(Math.max(s, 1e-4)); p.mesh.visible = s > 0.002
}
export function dock(p: Part) { p.mesh.position.copy(p.local); p.mesh.quaternion.identity(); p.mesh.scale.setScalar(1); p.mesh.visible = true }
