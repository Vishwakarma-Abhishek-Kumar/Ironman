// A movable skeleton for finished suits, plus the stage effects their stunts use.
// The imported models are one fixed pose, so every plate is carried rigidly by the joint of its body region. Everything is a pure function of time.
import * as THREE from 'three'
import { place, type Rig } from '../three/armour'
import { clamp, ease, span } from './types'
import { motes } from './sequences/_craft'

export type V3 = [number, number, number]
/** region → parent. Models with fewer regions (Hulkbuster) simply skip the missing ones. */
const PARENT: Record<string, string | null> = { hips: null, belly: 'hips', chest: 'belly', head: 'chest', upperArmL: 'chest', upperArmR: 'chest', foreArmL: 'upperArmL', foreArmR: 'upperArmR', handL: 'foreArmL', handR: 'foreArmR', thighL: 'hips', thighR: 'hips', shinL: 'thighL', shinR: 'thighR', footL: 'shinL', footR: 'shinR' }
/** the ends of a chain follow a moment behind, the way real limbs do (seconds) */
const LAG: Record<string, number> = { head: 0.035, foreArm: 0.03, hand: 0.055 }
const PAIR: Record<string, string> = { arm: 'upperArm', fore: 'foreArm', hand: 'hand', thigh: 'thigh', shin: 'shin', foot: 'foot' }

/**
 * One moment of a stunt. Anything left out glides on to the next key that names it.
 * Angles (radians, suit axes): x swings a limb back (+) or forward (-), z lifts it outwards, y turns it. `arm`, `fore`, `hand`, `thigh`, `shin`, `foot`
 * move both sides as mirror images; add L or R for one side. `spin` turns the whole body about the waist, `twist` along its own length.
 * On the ground (`fly` 0) the feet stay planted and the knees bend by themselves: `sink` lowers the hips, `sway` shifts them, `stepL`/`stepR` move a foot.
 * In the air (`fly` 1) the legs follow `thigh`/`shin` and `up` is the height. `at` carries everything across the floor.
 * Effects, 0 to 1: boots, palmL/R, beam (chest), bladeL/R, trailL/R (hands), trailF (feet), burst (plates fly apart), gather (energy drawn in), dome.
 */
export interface Key { t: number; [channel: string]: number | V3 }
export interface Move {
  /** shown while it plays */
  name: string; dur: number; keys: Key[]
  /** something strikes the floor: time, strength, x, z */
  hits?: [number, number, number?, number?][]
  /** slow motion: from, to, speed */
  slow?: [number, number, number][]
  /** camera: time, orbit angle, height above target, distance, target height. It also rises with the suit by `follow` */
  cam: [number, number, number, number, number][]; follow?: number
  /** where `gather` draws to, and the colour of the effects */
  focus?: 'chest' | 'hand'; tint?: string
}
const smooth = (x: number, a: number, b: number) => { const u = clamp((x - a) / (b - a)); return u * u * (3 - 2 * u) }
/** real time at every hundredth of a stunt second. Slow motion eases in and out, so the speed never jumps */
const T2 = Math.PI * 2, clocks = new WeakMap<Move, Float64Array>(), TICK = 0.01
const clock = (m: Move) => {
  let c = clocks.get(m); if (c) return c
  const speed = (x: number) => (m.slow ?? []).reduce((v, [a, b, f]) => Math.min(v, 1 - (1 - f) * smooth(x, a - 0.12, a + 0.1) * (1 - smooth(x, b - 0.1, b + 0.16))), 1)
  c = new Float64Array(Math.round(m.dur / TICK) + 1); for (let i = 1; i < c.length; i++) c[i] = c[i - 1] + TICK / speed((i - 0.5) * TICK)
  clocks.set(m, c); return c
}
/** real seconds a stunt lasts once slow motion is counted */
export const lengthOf = (m: Move) => clock(m).at(-1)!
/** real seconds → stunt time */
export function warp(m: Move, x: number) { const c = clock(m); if (x <= 0) return x; let a = 0, b = c.length - 1; if (x >= c[b]) return m.dur; while (b - a > 1) { const h = (a + b) >> 1; if (c[h] <= x) a = h; else b = h } return (a + (x - c[a]) / (c[b] - c[a])) * TICK }

type Track = { t: number[]; v: number[]; m: number[] }
/** smooth curve through the keys that never overshoots them */
export function track(t: number[], v: number[]): Track {
  const n = t.length, s = v.slice(1).map((x, i) => (x - v[i]) / (t[i + 1] - t[i])), m = v.map((_, i) => (i === 0 || i === n - 1 || s[i - 1] * s[i] <= 0 ? 0 : (2 * s[i - 1] * s[i]) / (s[i - 1] + s[i])))
  return { t, v, m }
}
export function read({ t, v, m }: Track, x: number) {
  if (x <= t[0]) return v[0]; const n = t.length; if (x >= t[n - 1]) return v[n - 1]
  let i = 0; while (x > t[i + 1]) i++
  const h = t[i + 1] - t[i], u = (x - t[i]) / h, a = u * u * (3 - 2 * u), b = u * (1 - u) * (1 - u), c = u * u * (u - 1)
  return v[i] * (1 - a) + v[i + 1] * a + h * (m[i] * b + m[i + 1] * c)
}

export function createPuppet(rig: Rig, move: Move, giant = 1) {
  // ---- channels
  const raw = new Map<string, [number, number][]>(), put = (k: string, t: number, v: number) => { if (!raw.has(k)) raw.set(k, []); raw.get(k)!.push([t, v]) }
  for (const { t, ...rest } of move.keys) for (const [k, v] of Object.entries(rest)) {
    if (typeof v === 'number') { put(k, t, v); continue }
    const both = PAIR[k], one = PAIR[k.slice(0, -1)]
    v.forEach((x, i) => { if (both) { put(`${both}L.${i}`, t, x); put(`${both}R.${i}`, t, i === 0 ? x : -x) } else put(`${one ? one + k.slice(-1) : k}.${i}`, t, x) })
  }
  const tracks = new Map<string, Track>()
  raw.forEach((p, k) => {
    p.sort((a, b) => a[0] - b[0]); const t: number[] = [], v: number[] = []; for (const [x, y] of p) if (t.at(-1) === x) v[v.length - 1] = y; else { t.push(x); v.push(y) }
    if (t[0] > 0) { t.unshift(0); v.unshift(0) }
    // the feet let go and reach for the floor only right at take-off and touchdown, never gradually through a flight
    if (k === 'fly') for (let i = t.length - 1; i > 0; i--) { const w = v[i] > v[i - 1] ? 0.16 : 0.22; if (v[i] !== v[i - 1] && t[i] - t[i - 1] > w + 0.01) { t.splice(i, 0, t[i] - w); v.splice(i, 0, v[i - 1]) } }
    // whole turns end where they began, so a spin may finish on any multiple of a full circle
    const last = v.at(-1)!, end = /^(spin|twist)/.test(k) ? Math.round(last / (Math.PI * 2)) * Math.PI * 2 : 0; if (t.at(-1)! < move.dur) { t.push(move.dur); v.push(end) }
    tracks.set(k, track(t, v))
  })
  const get = (k: string, x: number) => { const c = tracks.get(k); return c ? read(c, x) : 0 }, uses = (k: string) => tracks.has(k), G = giant

  // ---- joints: the wearer's own, or read off the plates when the suit is far bigger than its wearer
  const box: Record<string, THREE.Box3> = {}, c = new THREE.Vector3()
  for (const p of rig.parts) { const b = p.meta.bone!, a = p.mesh.geometry.attributes.position; box[b] ??= new THREE.Box3(); for (let i = 0; i < a.count; i += 5) box[b].expandByPoint(c.fromBufferAttribute(a, i).add(p.home)) }
  const names = Object.keys(PARENT).filter(n => box[n]), mid = (b: string, y: number, z = 0.5) => { const o = box[b] ?? box.chest ?? box.hips, s = o.getCenter(new THREE.Vector3()); return s.setY(o.min.y + (o.max.y - o.min.y) * y).setZ(o.min.z + (o.max.z - o.min.z) * z) }
  const joint = (b: string) => {
    if (G === 1 && b !== 'belly') { const w = rig.bones[b]?.at(-1); if (w) { const p = rig.root.worldToLocal(w.getWorldPosition(new THREE.Vector3())); if (b.startsWith('upperArm')) { p.x *= 1.12; p.y += 0.04 } return p } } // the shoulder turns inside its own plate
    const s = b.endsWith('L') ? 1 : -1
    if (b.startsWith('upperArm')) { const p = mid(b, 0.62); p.x = s * (Math.min(Math.abs(box[b].min.x), Math.abs(box[b].max.x)) + 0.1); return p }
    if (b.startsWith('foreArm')) return mid(b, 0.9); if (b.startsWith('shin')) return mid(b, 0.82, 0.4); if (b.startsWith('thigh')) return mid(b, 0.88); if (b.startsWith('foot')) return mid(b, 0.75, 0.35)
    return b === 'head' ? mid(b, 0.1) : b === 'chest' ? mid(b, 0.12) : mid(b, 0.5)
  }
  rig.root.updateMatrixWorld(true); const pivot: Record<string, THREE.Vector3> = {}; for (const n of names) pivot[n] = joint(n)
  const up = (n: string): string | null => { let p = PARENT[n]; while (p && !box[p]) p = PARENT[p]; return p }, parent = Object.fromEntries(names.map(n => [n, up(n)]))
  const quat: Record<string, THREE.Quaternion> = {}, at: Record<string, THREE.Vector3> = {}; for (const n of names) { quat[n] = new THREE.Quaternion(); at[n] = new THREE.Vector3() }
  const legs = (['L', 'R'] as const).filter(s => box['thigh' + s] && box['shin' + s] && box['foot' + s]).map(s => { const h = pivot['thigh' + s], k = pivot['shin' + s], a = pivot['foot' + s]; return { s, upper: k.clone().sub(h), lower: a.clone().sub(k), l1: k.distanceTo(h), l2: a.distanceTo(k), ankle: a } })
  const root = new THREE.Vector3(), rq = new THREE.Quaternion(), yaw = new THREE.Quaternion(), tq = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), w = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0), waist = pivot.hips.clone().setX(0), hip = new THREE.Vector3(), goal = new THREE.Vector3(), knee = new THREE.Vector3(), pole = new THREE.Vector3(), feet = new THREE.Vector3()
  /** where a point of region `n`, given in the suit's rest pose, is now */
  const carry = (n: string, p: THREE.Vector3, out: THREE.Vector3) => out.copy(p).sub(pivot[n]).applyQuaternion(quat[n]).add(at[n])
  const hang = (n: string) => { const p = parent[n]; if (p) carry(p, pivot[n], at[n]); else at[n].copy(pivot[n]).sub(waist).applyQuaternion(rq).add(root) }
  const raise: Record<string, number> = { L: 0, R: 0 }
  const pose = (x: number, lift: number) => {
    const fly = clamp(get('fly', x)), turn = get('spin.1', x); yaw.setFromAxisAngle(Y, turn)
    rq.setFromEuler(e.set(get('spin.0', x), turn, get('spin.2', x), 'YXZ')).multiply(tq.setFromAxisAngle(Y, get('twist', x)))
    feet.set(get('at.0', x) * G, 0, get('at.2', x) * G); root.copy(waist).add(feet).add(v.set(get('sway.0', x), 0, get('sway.2', x)).multiplyScalar(G * (1 - fly)).applyQuaternion(yaw)); root.y += (get('up', x) - get('sink', x) * (1 - fly)) * G + lift
    for (const n of names) { const p = parent[n]; const z = Math.max(0, x - (LAG[n.replace(/[LR]$/, '')] ?? 0)); tq.setFromEuler(e.set(get(n + '.0', z), get(n + '.1', z), get(n + '.2', z), 'YXZ')); quat[n].copy(p ? quat[p] : rq).multiply(tq); hang(n) }
    if (fly < 1) for (const L of legs) {
      // two-bone reach: hip to a planted ankle, knee pushed forwards and a little outwards
      const th = 'thigh' + L.s, sh = 'shin' + L.s, ft = 'foot' + L.s, o = L.s === 'L' ? 1 : -1; hip.copy(at[th]); goal.copy(L.ankle).add(v.set(get(`step${L.s}.0`, x), get(`step${L.s}.1`, x), get(`step${L.s}.2`, x)).multiplyScalar(G)); goal.sub(waist).applyQuaternion(yaw).add(waist).add(feet); goal.y += raise[L.s]
      v.copy(goal).sub(hip); const reach = Math.min(v.length(), (L.l1 + L.l2) * 0.9995); v.normalize(); const cos = clamp((L.l1 * L.l1 + reach * reach - L.l2 * L.l2) / (2 * L.l1 * reach), -1, 1)
      pole.set(0.28 * o, 0, 1).applyQuaternion(yaw).addScaledVector(v, -pole.dot(v)).normalize(); knee.copy(hip).addScaledVector(v, L.l1 * cos).addScaledVector(pole, L.l1 * Math.sqrt(1 - cos * cos)); goal.copy(hip).addScaledVector(v, reach)
      // swing each bone from where the body's turn alone would point it, so plates keep facing outwards
      const aimed = (rest: THREE.Vector3, to: THREE.Vector3) => { w.copy(rest).applyQuaternion(yaw).normalize(); return tq.setFromUnitVectors(w, to).multiply(yaw) }
      quat[th].slerp(aimed(L.upper, pole.copy(knee).sub(hip).normalize()), 1 - fly); hang(sh); quat[sh].slerp(aimed(L.lower, pole.copy(goal).sub(knee).normalize()), 1 - fly); hang(ft)
      quat[ft].slerp(tq.setFromEuler(e.set(get(ft + '.0', x), 0, 0)).premultiply(yaw), 1 - fly)
    }
  }

  /** outermost points of every region, enough to tell what touches the floor */
  const hull: Record<string, THREE.Vector3[]> = {}, dirs: THREE.Vector3[] = [], far: Record<string, number[]> = {}
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) if (i || j || k) dirs.push(new THREE.Vector3(i, j, k).normalize())
  for (const p of rig.parts) { const b = p.meta.bone!, a = p.mesh.geometry.attributes.position; hull[b] ??= dirs.map(() => new THREE.Vector3()); far[b] ??= dirs.map(() => -1e9); for (let i = 0; i < a.count; i += 7) { c.fromBufferAttribute(a, i).add(p.home); for (let k = 0; k < dirs.length; k++) { const m = c.dot(dirs[k]); if (m > far[b][k]) { far[b][k] = m; hull[b][k].copy(c) } } } }
  const floor = Math.min(0, ...names.flatMap(n => hull[n].map(p => p.y))), solve = (x: number) => {
    let lift = 0; raise.L = raise.R = 0; pose(x, 0); const under = (n: string) => { let y = 1e9; for (const p of hull[n]) y = Math.min(y, carry(n, p, w).y); return floor - y }
    for (let i = 0; i < 5; i++) {
      // a planted foot that tips its toe lifts at the ankle; anything else lifts the whole body
      let deep = 0, again = false; for (const n of names) { const u = under(n); if (u < 0.004) continue; again = true; if (n.startsWith('foot') && get('fly', x) < 0.5) raise[n.slice(-1)] += u; else deep = Math.max(deep, u) }
      if (!again) break; lift += deep; pose(x, lift)
    }
  }

  // ---- the whole stunt is worked out once, smoothed, and then played back: nothing can jump between two frames, and playing it costs next to nothing
  const RATE = 120, F = Math.ceil(move.dur * RATE) + 1, W = names.length, turns = new Float32Array(F * W * 4), spots = new Float32Array(F * W * 3), roots = new Float32Array(F * 3)
  {
    const rawQ = new Float32Array(F * W * 4), rawR = new Float32Array(F * 3), still = new THREE.Quaternion(), lifts = new Float32Array(F)
    for (let i = 0; i < F; i++) {
      const x = Math.min(move.dur, i / RATE), k = smooth(x, 0, 0.3) * (1 - smooth(x, move.dur - 0.35, move.dur)); solve(x)
      root.lerp(waist, 1 - k).toArray(rawR, i * 3); names.forEach((n, j) => { const o = (i * W + j) * 4; quat[n].slerp(still, 1 - k).toArray(rawQ, o); if (i && rawQ[o] * rawQ[o - W * 4] + rawQ[o + 1] * rawQ[o + 1 - W * 4] + rawQ[o + 2] * rawQ[o + 2 - W * 4] + rawQ[o + 3] * rawQ[o + 3 - W * 4] < 0) for (let c = 0; c < 4; c++) rawQ[o + c] *= -1 })
    }
    // a soft average over neighbouring moments, narrower around an impact so it still hits hard, and none at either end so the suit takes over exactly where it stood
    const blur = (from: Float32Array, size: number, i: number, o: number, out: number[]) => {
      const x = i / RATE, near = Math.min(1, ...(move.hits ?? []).map(([t]) => Math.abs(x - t) / 0.2)), sd = (0.016 + 0.024 * near) * RATE * clamp(Math.min(x, move.dur - x) / 0.12, 0.05, 1), r = Math.ceil(sd * 2.5); let sum = 0; for (let c = 0; c < size; c++) out[c] = 0
      for (let j = -r; j <= r; j++) { const g = Math.exp(-(j * j) / (2 * sd * sd)), at = clamp(i + j, 0, F - 1) * (from.length / F) + o; sum += g; for (let c = 0; c < size; c++) out[c] += from[at + c] * g }
      for (let c = 0; c < size; c++) out[c] /= sum
    }
    const m = [0, 0, 0, 0], floorOf = () => { let y = 1e9; for (const n of names) for (const p of hull[n]) y = Math.min(y, carry(n, p, w).y); return Math.max(0, floor - y) }
    for (let i = 0; i < F; i++) {
      blur(rawR, 3, i, 0, m); root.fromArray(m); names.forEach((n, j) => { blur(rawQ, 4, i, j * 4, m); quat[n].fromArray(m).normalize(); hang(n); quat[n].toArray(turns, (i * W + j) * 4); at[n].toArray(spots, (i * W + j) * 3) }); root.toArray(roots, i * 3); lifts[i] = floorOf()
    }
    // whatever still dips below the floor is raised, with the same soft hand
    const top = lifts.map((_, i) => { let k = 0; for (let j = -6; j <= 6; j++) k = Math.max(k, lifts[clamp(i + j, 0, F - 1)]); return k }), soft = top.map((_, i) => { let k = 0; for (let j = -6; j <= 6; j++) k += top[clamp(i + j, 0, F - 1)]; return k / 13 })
    for (let i = 0; i < F; i++) { soft[i] *= smooth(Math.min(i, F - 1 - i) / RATE, 0, 0.1); roots[i * 3 + 1] += soft[i]; for (let j = 0; j < W; j++) spots[(i * W + j) * 3 + 1] += soft[i] }
  }
  const qb = new THREE.Quaternion(), slot = Object.fromEntries(names.map((n, j) => [n, j]))
  /** puts one region where it is at stunt time x */
  const seek = (n: string, x: number) => { const f = clamp(x * RATE, 0, F - 1), i = Math.min(F - 2, Math.floor(f)), k = f - i, a = i * W + slot[n]; at[n].fromArray(spots, a * 3).lerp(v.fromArray(spots, (a + W) * 3), k); quat[n].fromArray(turns, a * 4).slerp(qb.fromArray(turns, (a + W) * 4), k) }
  const seekAll = (x: number) => { const f = clamp(x * RATE, 0, F - 1), i = Math.min(F - 2, Math.floor(f)); for (const n of names) seek(n, x); root.fromArray(roots, i * 3).lerp(v.fromArray(roots, (i + 1) * 3), f - i) }

  // ---- effects
  const props = new THREE.Group(), tint = move.tint ?? '#a9d4ff', sides = ['L', 'R'] as const, sc = Math.sqrt(G)
  const glow = (map: THREE.Texture | null = null) => new THREE.MeshBasicMaterial({ color: '#fff', map, transparent: true, toneMapped: false, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide })
  const heat = (o: THREE.Mesh, col: string, k: number) => { const m = o.material as THREE.MeshBasicMaterial & { uniforms?: { tone: { value: THREE.Color } } }; (m.uniforms?.tone.value ?? m.color).set(col).multiplyScalar(k); o.visible = k > 0.004 }
  const add = (g: THREE.BufferGeometry, m: THREE.Material = glow()) => { const o = new THREE.Mesh(g, m); o.visible = false; o.frustumCulled = false; props.add(o); return o }
  const rodG = new THREE.CylinderGeometry(1, 1, 1, 24, 1, true).translate(0, 0.5, 0), coneG = new THREE.ConeGeometry(1, 1, 24, 1, true).translate(0, -0.5, 0).rotateX(Math.PI), card = new THREE.PlaneGeometry(1, 1)
  const aim = (o: THREE.Mesh, from: THREE.Vector3, d: THREE.Vector3, r: number, l: number) => { o.position.copy(from); o.quaternion.setFromUnitVectors(Y, d); o.scale.set(Math.max(r, 1e-3), Math.max(l, 1e-3), Math.max(r, 1e-3)) }
  /** bright core, soft sheath, and a bloom where it meets the wall or floor */
  const makeBeam = () => ({ core: add(rodG, plasma(1.2, false)), sheath: add(rodG, plasma(3, false)), end: add(card, glow(soft())), src: add(card, glow(soft())) })
  const fire = (b: ReturnType<typeof makeBeam>, from: THREE.Vector3, d: THREE.Vector3, k: number, r: number, x: number) => {
    const A = d.x * d.x + d.z * d.z, B = from.x * d.x + from.z * d.z, C = from.x * from.x + from.z * from.z - 45; let l = A > 1e-4 ? (-B + Math.sqrt(Math.max(0, B * B - A * C))) / A : 9; if (d.y < -0.01) l = Math.min(l, from.y / -d.y); l *= clamp(k * 1.6)
    const j = 1 + 0.08 * Math.sin(x * 71) + 0.05 * Math.sin(x * 113), q = k * r * j; aim(b.core, from, d, q * 0.45, l); aim(b.sheath, from, d, q * 2.4, l); heat(b.core, '#ffffff', 2.2 * k); heat(b.sheath, tint, 0.85 * k)
    b.end.position.copy(from).addScaledVector(d, l * 0.985); b.end.lookAt(0, b.end.position.y > 0.2 ? 1.2 : 9, 0); b.end.scale.setScalar(r * 34 * j); heat(b.end, tint, 1.1 * k); b.src.position.copy(from); b.src.lookAt(w.copy(from).add(d)); b.src.scale.setScalar(r * 11 * j); heat(b.src, tint, 1.5 * k)
  }
  const palms = sides.map(s => (uses('palm' + s) ? makeBeam() : null)), chest = uses('beam') ? makeBeam() : null
  const jets = sides.map(() => (uses('boots') ? { core: add(coneG, plasma(1.5, true)), sheath: add(coneG, plasma(2.5, true)), halo: add(card, glow(soft())) } : null)), blades = sides.map(s => (uses('blade' + s) ? { core: add(coneG), sheath: add(coneG) } : null))
  const dome = uses('dome') ? add(new THREE.SphereGeometry(1, 48, 24, 0, Math.PI * 2, 0, Math.PI / 2), rimGlow()) : null, lamp = new THREE.PointLight('#ffffff', 0, 7, 1.4), stage = new THREE.Group(); stage.add(props, lamp); props.visible = false // the lamp is always there, merely dark: adding a light later would rebuild every material mid-scene
  // light trails: the last quarter second of a hand, foot or blade, drawn as a ribbon
  const S = 20, STEP = 0.013, ribbons = [...sides.map(s => ({ key: 'trail' + s, s, foot: false })), ...sides.map(s => ({ key: 'trailF', s, foot: true }))].filter(r => uses(r.key)).map(r => {
    const g = new THREE.BufferGeometry(), pos = new Float32Array(S * 6), col = new Float32Array(S * 6), idx: number[] = []; for (let i = 0; i < S - 1; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2)
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setIndex(idx); const m = glow(); m.vertexColors = true; const o = add(g, m); return { ...r, o, pos, col }
  })
  const hits = move.hits ?? [], D = 120, K = 46, dust = motes(Math.max(1, hits.length * D), 0.42, '#a89a8c', 0.5, props, 0.16), chips = motes(Math.max(1, hits.length * K), 0.02, '#ffc98a', 6, props), rnd = (i: number, k: number) => { const s = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return s - Math.floor(s) }
  const strikes = hits.map(h => ({ h, ring: add(new THREE.RingGeometry(0.86, 1, 120).rotateX(-Math.PI / 2)), crack: h[1] >= 0.8 ? add(card.clone().rotateX(-Math.PI / 2), glow(cracks())) : null }))
  const GN = uses('gather') ? 420 : 0, grains = GN ? motes(GN, 0.022, tint, 4, props) : null, smoke = uses('boots') ? motes(80, 0.5, '#9fb4cc', 0.5, props, 0.1) : null
  const from = new THREE.Vector3(), d = new THREE.Vector3(), tip = new THREE.Vector3(), handOf = (s: string) => (box['hand' + s] ? 'hand' : 'foreArm') + s, footOf = (s: string) => (box['foot' + s] ? 'foot' : 'shin') + s
  const palmAt = Object.fromEntries(sides.map(s => [s, mid(handOf(s), box['hand' + s] ? 0.3 : 0.06)])), soleAt = Object.fromEntries(sides.map(s => [s, mid(footOf(s), 0, 0.4)])), toeAt = Object.fromEntries(sides.map(s => [s, mid(footOf(s), 0.2, 1)])), coreAt = box.chest.getCenter(new THREE.Vector3()).setX(0).setZ(box.chest.max.z - 0.03).setY(G > 1 ? 2.02 : 1.43)
  /** direction the forearm points in */
  const along = (s: string, out: THREE.Vector3) => out.copy(palmAt[s]).sub(pivot['foreArm' + s] ?? pivot.chest).normalize().applyQuaternion(quat['foreArm' + s] ?? quat.chest)
  const centre = new Map(names.map(n => [n, box[n].getCenter(new THREE.Vector3())])), q = new THREE.Quaternion(), pos = new THREE.Vector3(), axis = new THREE.Vector3(), body = new THREE.Vector3()
  // ---- inner frame: dark ribbed sleeves and ball joints that keep the plates connected however far a limb swings
  const frame = (() => {
    type End = [string, THREE.Vector3]; const links: { a: End; b: End; r: number }[] = [], balls: { n: string; p: THREE.Vector3; r: number }[] = [], girth: Record<string, number> = {}, u = new THREE.Vector3()
    /** how much room there is inside the plates of a limb */
    const room = (n: string, a: THREE.Vector3, b: THREE.Vector3) => { const d = b.clone().sub(a), l = d.length(), all: number[] = []; d.divideScalar(l); for (const p of rig.parts) { if (p.meta.bone !== n) continue; const g = p.mesh.geometry.attributes.position; for (let i = 0; i < g.count; i += 11) { u.fromBufferAttribute(g, i).add(p.home).sub(a); const t = u.dot(d); if (t > l * 0.15 && t < l * 0.85) all.push(u.addScaledVector(d, -t).length()) } } all.sort((x, y) => x - y); return clamp((all[Math.floor(all.length * 0.015)] ?? 0.05 * G) * 0.85, 0.018 * G, 0.07 * G) }
    const link = (a: End, b: End, r: number) => links.push({ a, b, r }), limb = (n: string, next: string, end: THREE.Vector3) => { const r = (girth[n] = room(n, pivot[n], end)); link([n, pivot[n]], [n, end], r); balls.push({ n, p: pivot[n], r: Math.max(r * 1.12, 0.04 * G) }); if (!box[next]) balls.push({ n, p: end, r }) }
    for (const s of sides) {
      const arm = 'upperArm' + s, fore = 'foreArm' + s, hand = 'hand' + s, th = 'thigh' + s, sh = 'shin' + s, ft = 'foot' + s
      if (box[arm] && box[fore]) { limb(arm, fore, pivot[fore]); limb(fore, hand, box[hand] ? pivot[hand] : mid(fore, 0.25)); link(['chest', pivot[arm].clone().setX(pivot[arm].x * 0.45)], [arm, pivot[arm]], Math.max(girth[arm] * 1.15, 0.042 * G)) }
      if (box[th] && box[sh]) { limb(th, sh, pivot[sh]); limb(sh, ft, box[ft] ? pivot[ft] : mid(sh, 0.1)); link(['hips', pivot[th].clone().setX(pivot[th].x * 0.3).setY(pivot[th].y + 0.07 * G)], [th, pivot[th]], Math.max(girth[th] * 1.1, 0.05 * G)) }
    }
    const h = box.hips.getSize(new THREE.Vector3()), core = Math.min(h.x, h.z) * 0.34, low: End = ['hips', mid('hips', 0.55).setX(0)], high: End = ['chest', mid('chest', 0.3).setX(0)]
    if (box.belly) { const m: End = ['belly', mid('belly', 0.5).setX(0)]; link(low, m, core); link(m, high, core); balls.push({ n: 'belly', p: m[1], r: core }) } else link(low, high, core)
    balls.push({ n: low[0], p: low[1], r: core }, { n: high[0], p: high[1], r: core }); if (box.head) link(['chest', pivot.head.clone().add(new THREE.Vector3(0, -0.09 * G, 0))], ['head', pivot.head.clone().add(new THREE.Vector3(0, 0.1 * G, 0.01 * G))], 0.05 * G)
    const R = 9, rib = Array.from({ length: R * 6 + 1 }, (_, i) => new THREE.Vector2(0.95 + 0.05 * Math.cos((i / 6) * T2), i / (R * 6))), mat = new THREE.MeshStandardMaterial({ color: '#1b1d21', roughness: 0.5, metalness: 0.55 })
    // it is drawn as if it lay deeper than it does, so a plate it brushes against always hides it: it only ever shows through a real opening
    mat.onBeforeCompile = s => { s.vertexShader = s.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>\n vec4 deep = projectionMatrix * (mvPosition - vec4(0., 0., ${(0.07 * G).toFixed(3)}, 0.)); gl_Position.z = deep.z / deep.w * gl_Position.w;`) }; mat.customProgramCacheKey = () => 'frame' + G
    const tubes = new THREE.InstancedMesh(new THREE.LatheGeometry(rib, 20), mat, links.length), orbs = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 20, 14), mat, balls.length); for (const o of [tubes, orbs]) { o.name = 'frame'; o.frustumCulled = false; o.receiveShadow = true; props.add(o) }
    const M = new THREE.Matrix4(), A = new THREE.Vector3(), B = new THREE.Vector3(), Q = new THREE.Quaternion(), Z = new THREE.Vector3()
    return { show(k: number) {
      tubes.visible = orbs.visible = k > 0.02; if (k <= 0.02) return
      links.forEach((l, i) => { carry(l.a[0], l.a[1], A); carry(l.b[0], l.b[1], B); const len = B.sub(A).length(); Q.setFromUnitVectors(Y, B.divideScalar(Math.max(len, 1e-4))); tubes.setMatrixAt(i, M.compose(A, Q, Z.set(l.r * k, len, l.r * k))) })
      balls.forEach((b, i) => { carry(b.n, b.p, A); orbs.setMatrixAt(i, M.compose(A, Q.identity(), Z.setScalar(b.r * k))) }); tubes.instanceMatrix.needsUpdate = orbs.instanceMatrix.needsUpdate = true
    } }
  })()
  const real = lengthOf(move), cam = [1, 2, 3, 4].map(i => track(move.cam.map(k => k[0]), move.cam.map(k => k[i as 1])))

  return {
    props: stage, dur: real, name: move.name,
    /** stunt camera, or null outside the stunt; `blend` hands over smoothly at both ends */
    camera(sec: number) {
      if (sec <= 0 || sec >= real) return null; const x = warp(move, sec); let shake = 0; for (const [t, s] of hits) if (x > t) shake += s * Math.exp(-(x - t) * 5) * 0.05
      const lift = get('up', x) * G * (move.follow ?? 0.55)
      return { az: read(cam[0], x) + shake * 0.35 * Math.sin(sec * 47), el: read(cam[1], x), dist: read(cam[2], x) * (G > 1 ? 1.35 : 1), y: read(cam[3], x) * (G > 1 ? 1.4 : 1) + lift + shake * Math.sin(sec * 61), blend: Math.min(ease.inOut(span(sec, 0, 0.6)), 1 - ease.inOut(span(sec, real - 0.8, real))) }
    },
    /** sec: real seconds into the stunt */
    pose(sec: number) {
      const active = sec > 0 && sec < real; props.visible = active; if (!active) { lamp.intensity = 0; return }
      const x = warp(move, sec)
      // ribbons look back in time, so they are solved before the present
      if (ribbons.some(r => get(r.key, x) > 0.01)) for (let i = 0; i < S; i++) { for (const r of ribbons) {
        const h = r.foot ? footOf(r.s) : handOf(r.s), bl = get('blade' + r.s, x), k = get(r.key, x) * (1 - i / (S - 1)) ** 2.3; seek(h, x - i * STEP); if (!r.foot && quat['foreArm' + r.s]) seek('foreArm' + r.s, x - i * STEP); carry(h, r.foot ? soleAt[r.s] : palmAt[r.s], from); if (r.foot) carry(h, toeAt[r.s], tip); else tip.copy(from).addScaledVector(along(r.s, d), bl > 0.05 ? bl * 0.85 : -0.2)
        from.toArray(r.pos, i * 6); tip.toArray(r.pos, i * 6 + 3); axis.set(...new THREE.Color(tint).toArray() as V3).multiplyScalar(k * (bl > 0.05 ? 0.9 : 1.5)); axis.toArray(r.col, i * 6 + (bl > 0.05 || r.foot ? 3 : 0)); axis.multiplyScalar(bl > 0.05 ? 0.03 : 0.12).toArray(r.col, i * 6 + (bl > 0.05 || r.foot ? 0 : 3))
      } }
      for (const r of ribbons) { r.o.visible = get(r.key, x) > 0.01; r.o.geometry.attributes.position.needsUpdate = r.o.geometry.attributes.color.needsUpdate = true }
      seekAll(x); const burst = get('burst', x); frame.show((1 - smooth(burst, 0.02, 0.3)) * smooth(x, 0.05, 0.3) * (1 - smooth(x, move.dur - 0.35, move.dur - 0.1)))
      rig.parts.forEach((p, i) => {
        const n = p.meta.bone!; carry(n, p.home, pos); q.copy(quat[n])
        if (burst > 0.001) { axis.copy(pos).sub(root); const l = Math.max(0.12, axis.length()); axis.divideScalar(l); axis.x += (rnd(i, 1) - 0.5) * 0.9; axis.y += (rnd(i, 2) - 0.5) * 0.9; axis.z += (rnd(i, 3) - 0.5) * 0.9; pos.addScaledVector(axis, burst * (0.45 + 0.75 * rnd(i, 4))); q.premultiply(tq.setFromAxisAngle(axis.normalize(), burst * 5 * (rnd(i, 5) - 0.3))); pos.y = Math.max(pos.y, Math.min(p.home.y, p.size + 0.01)) }
        place(p, pos, q)
      })
      body.copy(root); let light = 0; const shine = (k: number, p: THREE.Vector3, off = 0) => { if (k > light) { light = k; lamp.position.copy(p).addScaledVector(d, off) } }; lamp.color.set(tint)
      sides.forEach((s, i) => {
        const h = handOf(s), P = palms[i], J = jets[i], B = blades[i]
        if (P) { const k = get('palm' + s, x); carry(h, palmAt[s], from); along(s, d); fire(P, from, d, k, 0.03 * sc, x); shine(k, from, 0.3) }
        if (B) { const k = get('blade' + s, x); carry(h, palmAt[s], from); along(s, d); aim(B.core, from, d, 0.016, k * 0.9); aim(B.sheath, from, d, 0.05, k * 0.95); heat(B.core, '#ffffff', 3 * k); heat(B.sheath, tint, 1.1 * k); shine(k * 0.6, from, 0.4) }
        if (J) { const f = footOf(s), k = get('boots', x), j = 1 + 0.12 * Math.sin(x * 83 + i * 2) + 0.06 * Math.sin(x * 137); carry(f, soleAt[s], from); d.set(0, -1, 0).applyQuaternion(quat[f]); aim(J.core, from, d, 0.04 * sc * k, 0.5 * k * j * sc); aim(J.sheath, from, d, 0.085 * sc * k, 0.95 * k * j * sc); heat(J.core, '#ffffff', 4 * k); heat(J.sheath, tint, 1.8 * k); J.halo.position.copy(from); J.halo.quaternion.copy(J.core.quaternion).multiply(tq.setFromAxisAngle(axis.set(1, 0, 0), Math.PI / 2)); J.halo.scale.setScalar(0.5 * k * j * sc); heat(J.halo, tint, 1.8 * k); shine(k * 0.75, from, 0.25) }
      })
      if (chest) { const k = get('beam', x); carry('chest', coreAt, from); d.set(0, 0, 1).applyQuaternion(quat.chest); fire(chest, from, d, k, 0.085 * sc, x); shine(k * 1.3, from, 0.5) }
      if (grains) { const k = get('gather', x), target = move.focus === 'hand' ? carry(handOf('R'), palmAt.R, tip) : carry('chest', coreAt, tip); for (let i = 0; i < GN; i++) { const u = (rnd(i, 1) + x * (0.7 + 0.5 * rnd(i, 2))) % 1, r = (1 - u) ** 1.7 * (0.8 + 1.4 * rnd(i, 3)), a = rnd(i, 4) * 6.283 + u * 3.4, b = (rnd(i, 5) - 0.4) * 2.4; grains.a.set(rnd(i, 6) < k ? [target.x + Math.cos(a) * Math.cos(b) * r, Math.max(0.02, target.y + Math.sin(b) * r), target.z + Math.sin(a) * Math.cos(b) * r] : [0, -9, 0], i * 3) } grains.done(); shine(k * 0.7, target) }
      if (smoke) { const k = get('boots', x) * clamp(1 - (body.y - waist.y) / 0.9); for (let i = 0; i < 80; i++) { const u = (rnd(i, 1) + x * 1.1) % 1, a = rnd(i, 2) * 6.283, r = 0.15 + u * (0.7 + rnd(i, 3) * 0.9); smoke.a.set(rnd(i, 4) < k * 1.2 ? [body.x + Math.cos(a) * r, 0.06 + u * 0.22 * rnd(i, 5), body.z + Math.sin(a) * r] : [0, -9, 0], i * 3) } smoke.done() }
      strikes.forEach(({ h: [t, s, hx = 0, hz = 0], ring, crack }, n) => {
        const age = x - t, big = s * sc, u = clamp(age / 0.75), X0 = hx * G, Z0 = hz * G; ring.position.set(X0, 0.014, Z0); ring.scale.setScalar(0.25 + 3.4 * big * (1 - (1 - u) ** 3)); heat(ring, '#ffd9b0', age > 0 ? 1.5 * s * (1 - u) ** 2 : 0)
        if (crack) { crack.position.set(X0, 0.008, Z0); crack.scale.setScalar(2.1 * big * (0.35 + 0.65 * ease.out(clamp(age / 0.22)))); crack.rotation.y = n * 2; heat(crack, '#ff8a3c', age > 0 ? 2.6 * Math.exp(-age * 0.9) * (1 - span(x, move.dur - 0.7, move.dur - 0.1)) : 0) }
        for (let i = 0; i < D; i++) { const a = rnd(i, n + 7) * 6.283, life = 0.8 + 1.1 * rnd(i, n + 8), k = age / life, r = 0.2 + (0.5 + 1.5 * rnd(i, n + 9)) * big * (1 - (1 - clamp(k)) ** 3); dust.a.set(age > 0 && k < 1 ? [X0 + Math.cos(a) * r, 0.05 + Math.sin(Math.PI * clamp(k)) * 0.55 * big * rnd(i, n + 10), Z0 + Math.sin(a) * r] : [0, -9, 0], (n * D + i) * 3) }
        for (let i = 0; i < K; i++) { const a = rnd(i, n + 11) * 6.283, sp = (0.6 + 2.2 * rnd(i, n + 12)) * big, vy = (1.4 + 2.8 * rnd(i, n + 13)) * Math.sqrt(big), y = 0.05 + vy * age - 4.9 * age * age; chips.a.set(age > 0 && y > 0 && s >= 0.5 ? [X0 + Math.cos(a) * sp * age, y, Z0 + Math.sin(a) * sp * age] : [0, -9, 0], (n * K + i) * 3) }
        if (age > 0) { d.set(0, 0, 0); shine(1.2 * s * Math.exp(-age * 5), tip.set(X0, 0.5, Z0)) }
      }); dust.done(); chips.done()
      if (dome) { const k = get('dome', x); dome.scale.setScalar(0.05 + 6.6 * ease.out(clamp(k))); dome.position.set(body.x, 0, body.z); heat(dome, tint, k > 0.001 && k < 0.999 ? 1.6 * (1 - k) ** 1.4 : 0); if (k > 0.001 && k < 0.999) { d.set(0, 0, 0); shine(1.6 * (1 - k), body) } }
      lamp.intensity = 13 * clamp(light, 0, 1.6)
    },
  }
}

/** a round column of light: soft at its silhouette, `tail` fades it out towards the far end */
const plasma = (sharp: number, tail: boolean) => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { tone: { value: new THREE.Color() } }, vertexShader: 'varying float f; varying float l; void main(){ vec4 p = modelViewMatrix * vec4(position,1.); f = abs(dot(normalize(normalMatrix * normal + vec3(1e-6)), normalize(p.xyz))); l = clamp(abs(position.y), 0., 1.); gl_Position = projectionMatrix * p; }', fragmentShader: `uniform vec3 tone; varying float f; varying float l; void main(){ gl_FragColor = vec4(tone * pow(clamp(f, .001, 1.), ${sharp.toFixed(1)}) * ${tail ? 'pow(clamp(1. - l, .001, 1.), 1.5)' : '1.'}, 1.); }` }) as unknown as THREE.MeshBasicMaterial
/** bright at the edge, clear through the middle */
const rimGlow = () => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { tone: { value: new THREE.Color() } }, vertexShader: 'varying float f; void main(){ vec4 p = modelViewMatrix * vec4(position,1.); f = 1. - abs(dot(normalize(normalMatrix * normal + vec3(1e-6)), normalize(p.xyz))); gl_Position = projectionMatrix * p; }', fragmentShader: 'uniform vec3 tone; varying float f; void main(){ gl_FragColor = vec4(tone * (pow(clamp(f, .001, 1.), 3.) * 1.4 + .05), 1.); }' }) as unknown as THREE.MeshBasicMaterial
let disc: THREE.Texture | null = null, web: THREE.Texture | null = null
const paint = (n: number, draw: (x: CanvasRenderingContext2D) => void) => { const c = document.createElement('canvas'); c.width = c.height = n; draw(c.getContext('2d')!); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t }
const soft = () => (disc ??= paint(128, x => { const g = x.createRadialGradient(64, 64, 0, 64, 64, 64); g.addColorStop(0, '#fff'); g.addColorStop(0.18, '#999'); g.addColorStop(0.5, '#222'); g.addColorStop(1, '#000'); x.fillStyle = g; x.fillRect(0, 0, 128, 128) }))
/** jagged, branching cracks around an impact */
const cracks = () => (web ??= paint(1024, x => {
  x.fillStyle = '#000'; x.fillRect(0, 0, 1024, 1024); let s = 7; const r = () => (s = (s * 16807) % 2147483647) / 2147483647
  const run = (X: number, Y: number, a: number, w: number, n: number) => { for (let i = 0; i < n && w > 0.5; i++) { const l = 14 + r() * 26, b = a + (r() - 0.5) * 1.1, U = X + Math.cos(b) * l, V = Y + Math.sin(b) * l, far = Math.hypot(U - 512, V - 512) / 500, k = Math.max(0, 1 - far); x.strokeStyle = `rgba(255,255,255,${k})`; x.lineWidth = w; x.shadowColor = '#fff'; x.shadowBlur = 10; x.beginPath(); x.moveTo(X, Y); x.lineTo(U, V); x.stroke(); X = U; Y = V; w *= 0.93; if (r() < 0.2) run(X, Y, a + (r() < 0.5 ? 1 : -1) * (0.5 + r() * 0.7), w * 0.6, n >> 1) } }
  for (let i = 0; i < 13; i++) run(512, 512, (i / 13) * 6.283 + r() * 0.3, 5 + r() * 4, 20)
}))
