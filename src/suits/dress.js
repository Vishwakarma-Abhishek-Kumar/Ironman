import * as THREE from 'three';
import { light } from '../game/arsenal.js';

// Vikrant's suit-up: he stands in the dark in the black undersuit, the core strikes his chest and lights, and
// lightning from it strikes each place where a plate slams home, while a wheel of light on the floor gains a ring
// with every blow. The helmet closes over his bowed head. The wheel goes into his core; he leaps, turning over twice in the air, opens it again up there in a
// burst of lightning, and comes down on one knee and a fist, so that the floor cracks. It opens once more behind him.
// The plates are the loose pieces of his own meshes (see tools/vikrant), so what is put together is the very suit
// that he wears.

const DRESSED = /^(plates|legs|belt|boots|collar)$/;
const CORE = new THREE.Vector3(0, 1.48, 0.12), UP = new THREE.Vector3(0, 1, 0);
const WHOLE = 600; // points: a piece bigger than that is the undersuit, the collar or a shoe, which stays on him
const FLIGHT = 0.8; // seconds from where a plate appears to where it sits
// The blows in which the suit closes: when, and how far from the core (metres) it then reaches
const BLOWS = [[1.5, 0.09], [2.3, 0.24], [2.9, 0.4], [3.45, 0.56], [4.0, 0.76], [4.6, 0.98], [5.15, 1.2], [5.7, 9]];
const CHARGED = 6.0, HELM = 6.4, CALL = 8.1, LEAP = 8.8, APEX = 9.95, BURST = 10.3, DIVE = 11.35, LAND = 11.7, RISE = 12.9, END = 15.6;
const SHUT = HELM + 1, BARES = RISE + 1.1; // when the helmet has closed over his face, and when it goes again
const HIGH = 2.2, FLOOR = 0.31; // how high he leaps, and where the platform's top is
const uniforms = { dressing: { value: 99 }, reach: { value: 9 }, surge: { value: -9 } }; // 99, 9: dressed

/** Gives every point the middle of its piece, and when that sets out. */
function sort(geometry) {
  if (geometry.attributes.piece) return;
  const p = geometry.attributes.position, index = geometry.index.array, first = new Map(), same = [], up = [];
  for (let i = 0; i < p.count; i++) { // points that a seam in the picture has split are one
    const key = [p.getX(i), p.getY(i), p.getZ(i)].map((v) => Math.round(v * 1e4)).join();
    if (!first.has(key)) first.set(key, i);
    up[i] = same[i] = first.get(key);
  }
  const top = (i) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
  for (let i = 0; i < index.length; i += 3) {
    const a = top(same[index[i]]);
    up[top(same[index[i + 1]])] = a; up[top(same[index[i + 2]])] = a;
  }
  const boxes = new Map(), v = new THREE.Vector3(), out = new Float32Array(p.count * 4);
  for (let i = 0; i < p.count; i++) {
    const t = top(same[i]);
    if (!boxes.has(t)) boxes.set(t, { box: new THREE.Box3(), n: 0, point: i });
    const b = boxes.get(t); b.box.expandByPoint(v.fromBufferAttribute(p, i)); b.n++;
  }
  geometry.userData.landings = [];
  for (const b of boxes.values()) {
    b.at = b.box.getCenter(new THREE.Vector3());
    if (b.n > WHOLE) { b.start = -9; continue; }
    const lands = BLOWS.find(([, far]) => b.at.distanceTo(CORE) < far)[0] - 0.22 * Math.random();
    b.start = lands - FLIGHT;
    geometry.userData.landings.push({ point: b.point, at: lands });
  }
  for (let i = 0; i < p.count; i++) { const b = boxes.get(top(same[i])); b.at.toArray(out, i * 4); out[i * 4 + 3] = b.start; }
  geometry.setAttribute('piece', new THREE.BufferAttribute(out, 4));
}

function fly(m) {
  if (m.userData.dressed) return;
  m.userData.dressed = true;
  const finish = m.onBeforeCompile, key = m.customProgramCacheKey();
  m.onBeforeCompile = (s) => {
    finish(s);
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = `attribute vec4 piece; uniform float dressing, reach, surge; varying float vLanded, vBare, vWave;
mat3 turn(vec3 a, float r) { float c = cos(r), s = sin(r), d = 1.0 - c; return mat3(c + a.x * a.x * d, a.x * a.y * d + a.z * s, a.x * a.z * d - a.y * s, a.x * a.y * d - a.z * s, c + a.y * a.y * d, a.y * a.z * d + a.x * s, a.x * a.z * d + a.y * s, a.y * a.z * d - a.x * s, c + a.z * a.z * d); }
` + s.vertexShader.replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
float gone = clamp((dressing - piece.w) / ${FLIGHT}, 0.0, 1.0), left = 1.0 - gone * gone * gone; // ever faster, until it hits
vLanded = piece.w < 0.0 ? 9.0 : dressing - piece.w - ${FLIGHT};
// what stays on him is plain black cloth until the core's light has passed, which shows as a wave
float ahead = reach - distance(position, vec3(${CORE.toArray().join()}));
vBare = piece.w < 0.0 ? smoothstep(0.0, 0.06, ahead) : 1.0;
vWave = (piece.w < 0.0 && reach < 3.0 ? exp(-pow((ahead + 0.03) / 0.045, 2.0)) : 0.0) + exp(-pow((position.y - surge) / 0.07, 2.0));
float any = fract(sin(dot(abs(piece.xyz), vec3(127.1, 311.7, 74.7))) * 4375.5);
mat3 spin = turn(normalize(vec3(0.3, 1.0, any - 0.5)), left * (1.5 + 3.0 * any) * (piece.x < 0.0 ? -1.0 : 1.0));
objectNormal = spin * objectNormal;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
vec3 from = normalize(vec3(piece.x + sign(piece.x) * 0.12, 0.5 * (any - 0.4), piece.z * 1.6 + 0.02));
from = turn(vec3(0.0, 1.0, 0.0), left * 0.9) * from; // in a curve round him
float recoil = vLanded > 0.0 ? 0.012 * exp(-14.0 * vLanded) * sin(45.0 * vLanded) : 0.0;
transformed = piece.xyz + spin * (transformed - piece.xyz) * smoothstep(0.0, 0.25, gone) + from * (left * (0.55 + 0.5 * any) + recoil);`);
    s.fragmentShader = 'varying float vLanded, vBare, vWave;\n' + s.fragmentShader.replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
diffuseColor.rgb = mix(vec3(0.012), diffuseColor.rgb, vBare); metalnessFactor *= vBare; roughnessFactor = mix(0.7, roughnessFactor, vBare);`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
totalEmissiveRadiance = totalEmissiveRadiance * vBare + vec3(0.06, 0.32, 1.0) * (vLanded < 0.0 ? 0.18 : 1.6 * exp(-7.0 * vLanded)) + vec3(0.12, 0.6, 2.0) * vWave;`); // hot as it lands
  };
  m.customProgramCacheKey = () => 'dress ' + key;
  m.needsUpdate = true;
}

const ease = (x) => THREE.MathUtils.smoothstep(x, 0, 1);
const lit = (t) => 0.06 + 0.94 * ease((t - 1.5) / 3); // how far the lights are up

// ---- how he stands: when, how much of it is his own quiet stance, and the joints
const RELAXED = { own: 1, sh: [0, 0], z: [0, 0], el: [0, 0], hand: [0, 0], torso: 0, head: 0.12, hip: [0, 0], knee: [0, 0], foot: [0, 0], fist: 0.4 };
const pose = (o) => ({ ...RELAXED, own: 0, ...o });
const BRACED = pose({ sh: [0.12, 0.12], z: [0.5, 0.5], el: [-0.25, -0.25], torso: -0.06, head: -0.1, hip: [0, 0], knee: [0.05, 0.05], fist: 0.1 });
const HERO = pose({ sh: [0.1, 0.1], z: [0.3, 0.3], el: [-0.5, -0.5], torso: -0.07, head: 0.1, knee: [0.05, 0.05], fist: 0.95 });
const TUCKED = pose({ sh: [-1.0, -1.0], z: [0.12, 0.12], el: [-1.5, -1.5], torso: 0.55, head: 0.35, hip: [-1.95, -1.95], knee: [2.1, 2.1], foot: [0.4, 0.4], fist: 0.95 });
const SPREAD = pose({ sh: [-0.1, -0.1], z: [1.3, 1.3], el: [-0.25, -0.25], torso: -0.24, head: -0.2, hip: [-0.6, 0.12], knee: [1.0, 0.4], foot: [0.6, 0.7], fist: 0.05 });
const KNEELING = pose({ sh: [0.95, -0.6], z: [0.55, 0.1], el: [-0.25, -0.1], torso: 0.95, head: -0.8, hip: [-2.0, 0.85], knee: [2.1, 0.8], foot: [0, 0.85], fist: 0.95 });
const POSES = [
  [0, { ...RELAXED, head: 0.42, torso: 0.08 }], [1.25, { ...RELAXED, head: 0.42, torso: 0.08 }],
  [1.75, BRACED], [4.9, BRACED], [CHARGED, HERO], [HELM + 0.15, { ...HERO, head: 0.36 }], [SHUT, { ...HERO, head: 0.36 }], [SHUT + 0.35, { ...HERO, head: -0.04 }], [CALL - 0.1, HERO],
  [LEAP - 0.12, pose({ sh: [0.75, 0.75], z: [0.35, 0.35], el: [-0.5, -0.5], torso: 0.62, head: -0.45, hip: [-1.25, -1.25], knee: [1.75, 1.75], fist: 0.95 })],
  [LEAP + 0.16, pose({ sh: [-2.9, -2.9], z: [0.15, 0.15], el: [-0.15, -0.15], torso: -0.16, head: -0.2, hip: [0.1, 0.02], knee: [0.05, 0.1], foot: [0.6, 0.6], fist: 0.95 })],
  [LEAP + 0.36, TUCKED], [APEX - 0.22, TUCKED],
  [APEX + 0.06, pose({ sh: [-0.5, -0.5], z: [0.45, 0.45], el: [-1.6, -1.6], torso: 0.22, head: 0.25, hip: [-0.75, -0.2], knee: [1.3, 0.7], foot: [0.6, 0.6], fist: 0.95 })],
  [BURST, SPREAD], [DIVE - 0.22, { ...SPREAD, torso: -0.34 }],
  [DIVE + 0.06, pose({ sh: [0.5, -2.7], z: [0.7, 0.15], el: [-0.4, -1.5], torso: -0.3, head: 0.35, hip: [-1.3, 0.25], knee: [1.6, 1.2], foot: [0.3, 0.6], fist: 0.95 })],
  [LAND, KNEELING], [RISE - 0.2, { ...KNEELING, head: -0.95 }],
  [RISE + 1, HERO], [END - 0.7, HERO], [END, RELAXED],
];
const between = (list, t) => {
  const i = Math.max(0, list.findLastIndex(([at]) => at <= t)), a = list[i], b = list[i + 1] || a;
  const x = b === a ? 0 : (t - a[0]) / (b[0] - a[0]);
  return [a, b, ease(x)];
};

const SHOTS = [ // when, from which side, how high above what it looks at, how far, and at what height that is
  [0, 0.5, -0.06, 3.3, 1.3], [1.3, 0.12, 0, 1.5, 1.5], [1.9, 0, 0.02, 1.8, 1.4], [3, -0.8, 0.08, 2.4, 1.3], [4.1, -2.9, 0.12, 2.8, 1.2],
  [5.2, -5.1, -0.06, 2.9, 0.75], [5.9, -5.9, 0.1, 3.7, 0.95], [HELM + 0.1, -5.85, -0.02, 1.7, 1.66], [SHUT + 0.4, -6.2, -0.05, 1.45, 1.7], [LEAP - 0.1, -5.5, -0.08, 3.4, 0.95], [LEAP + 0.3, -5.25, -0.16, 5.2, 1.9],
  [APEX - 0.1, -5.35, -0.24, 5.8, 2.9], [BURST + 0.1, -6.05, -0.3, 5, 3.2], [DIVE - 0.1, -6.45, -0.26, 5.4, 3], [LAND - 0.14, -6.2, -0.16, 5.6, 2.5], [LAND, -6.0, 0.04, 4.8, 1.2], [LAND + 0.35, -5.85, 0.14, 3.7, 0.8],
  [RISE, -6.0, 0.02, 2.9, 0.8], [RISE + 1.2, -6.2, -0.16, 3.7, 1.15], [END - 0.5, -6.2832, -0.1, 4.2, 1.15], [END, -6.2832, 0, 5, 1.05],
];
const CAPTIONS = [[0, 'THE CORE SLEEPS'], [1.4, 'IT WAKES'], [2.3, 'FORGED BY LIGHTNING'], [3.8, 'EVERY PLATE ANSWERS'], [5.1, 'THE WHEEL IS WHOLE'], [HELM, 'THE MASK CLOSES'], [CALL, 'THE LIGHT IS HIS'], [LEAP, 'RISE'], [BURST - 0.05, 'HEAR THE THUNDER'], [LAND, 'LET THEM COME'], [RISE + 0.6, 'I AM VIKRANT']];
const SPARKS = 700, BOLTS = 24, BENDS = 9, TAIL = 26;

/** The wheel of light, flat, its rings from the inside out: each a group, lit by the blow of its number. */
function buildWheel(core, halo) {
  const wheel = new THREE.Group(), flat = (g) => g.rotateX(-Math.PI / 2);
  for (let i = 0; i < BLOWS.length; i++) {
    const ring = new THREE.Group(), r = 0.24 + i * 0.13, n = [8, 12, 8, 24, 16, 24, 32, 48][i], add = (g, m) => ring.add(new THREE.Mesh(g, m));
    add(flat(new THREE.RingGeometry(r, r + 0.012, 96)), core);
    add(flat(new THREE.RingGeometry(r, r + 0.1, 96)), halo);
    for (let k = 0; k < n; k++) { // petals, teeth and spokes by turns
      const g = i % 3 === 0 ? new THREE.CircleGeometry(0.05, 3).scale(1, 0.5 + 8 / n, 1) : i % 3 === 1 ? new THREE.PlaneGeometry(0.075, 0.01) : new THREE.RingGeometry(0.026, 0.036, 16);
      add(flat(g.translate(r + 0.06, 0, 0).rotateZ((k / n) * Math.PI * 2)), core);
    }
    wheel.add(ring);
  }
  return wheel;
}

/** What the Hangar plays. `suit` is the one on the platform. */
export function createDressing(suit, meshes, audio) {
  const landings = [], skin = meshes.filter((m) => m.name.startsWith('skin')).map((m) => m.material);
  for (const m of meshes) {
    if (!DRESSED.test(m.name)) continue;
    sort(m.geometry); fly(m.material);
    for (const l of m.geometry.userData.landings) landings.push({ ...l, mesh: m });
  }
  landings.sort((a, b) => a.at - b.at);

  // the sparks, the trails of light behind his hands and feet, and the rings that run out from his leap, burst and landing
  const props = new THREE.Group(), glow = new THREE.Color(0x2f8dff);
  const rings = [[LEAP, 2.2, 0], [BURST, 3, HIGH + 1.1], [LAND, 4.4, 0], [LAND + 0.12, 4.4, 0], [LAND + 0.28, 4.4, 0]].map(([late, big, y]) => {
    const m = new THREE.Mesh(new THREE.RingGeometry(0.86, 1, 96).rotateX(-Math.PI / 2), light(2));
    m.material.color.copy(glow).multiplyScalar(2); m.visible = false; m.position.y = FLOOR + y; m.userData = { late, big }; return m;
  });
  const trails = [0, 1, 2, 3].map(() => {
    const g = new THREE.BufferGeometry(), index = [];
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(TAIL * 6), 3)); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(TAIL * 6), 3));
    for (let i = 0; i < TAIL - 1; i++) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3);
    g.setIndex(index);
    const m = new THREE.Mesh(g, light(1)); m.material.vertexColors = true; m.frustumCulled = false; m.userData.past = []; return m;
  });
  const line = new THREE.BufferGeometry(), place = new Float32Array(SPARKS * 6), tint = new Float32Array(SPARKS * 6);
  line.setAttribute('position', new THREE.BufferAttribute(place, 3)); line.setAttribute('color', new THREE.BufferAttribute(tint, 3));
  const streaks = new THREE.LineSegments(line, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  streaks.frustumCulled = false;
  const wheelCore = light(1.5), wheelHalo = light(0.5, 0.25), wheel = buildWheel(wheelCore, wheelHalo);
  for (const m of [wheelCore, wheelHalo]) m.color.copy(glow).multiplyScalar(m.userData.k);
  // lightning, and the cracks in the floor: both are lines made of short straight pieces
  const lines = (n) => {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 6), 3)); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 6), 3));
    const m = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); m.frustumCulled = false; return m;
  };
  const lightning = lines(BOLTS * BENDS * 2), bolts = Array.from({ length: BOLTS }, () => ({ to: new THREE.Vector3(), life: 0 })), cracks = lines(14 * 8 * 3);
  let nextBolt = 0;
  cracks.visible = false;
  props.add(streaks, wheel, lightning, cracks, ...trails, ...rings);
  /** A crooked line from a to b, as pieces from number i on; how much it strays, and how bright it is. */
  const crooked = (into, i, n, a, b, stray, bright, flat) => {
    const { position, color } = into.geometry.attributes, from = new THREE.Vector3().copy(a), to = new THREE.Vector3();
    for (let k = 1; k <= n; k++) {
      to.lerpVectors(a, b, k / n);
      if (k < n || flat) to.add(out.randomDirection().multiplyScalar(stray)); if (flat) to.y = a.y;
      const c = bright * (flat ? 1 - (k - 1) / n : 1);
      position.setXYZ((i + k - 1) * 2, from.x, from.y, from.z); position.setXYZ((i + k - 1) * 2 + 1, to.x, to.y, to.z);
      for (const e of [0, 1]) color.setXYZ((i + k - 1) * 2 + e, 0.5 * c, 1.3 * c, 3 * c);
      from.copy(to);
    }
    position.needsUpdate = color.needsUpdate = true;
  };
  const sparks = Array.from({ length: SPARKS }, () => ({ at: new THREE.Vector3(), way: new THREE.Vector3(), life: 0, hot: 0 }));
  let next = 0, last = 0, shake = 0, landed = 0;
  const spray = (at, n, speed, out) => {
    for (let i = 0; i < n; i++) {
      const s = sparks[next = (next + 1) % SPARKS];
      s.at.copy(at); s.way.randomDirection().multiplyScalar(speed * (0.3 + Math.random())); if (out) s.way.addScaledVector(out, speed * 0.7);
      s.life = 0.25 + Math.random() * 0.4; s.hot = Math.random();
    }
  };
  const { arms, legs, torso, head } = suit.joints, { body, bank } = suit, root = suit.root;
  const p = new THREE.Vector3(), out = new THREE.Vector3(), way = new THREE.Vector3(), hit = new THREE.Vector3(), inverse = new THREE.Matrix4();
  const lowest = () => { root.updateMatrixWorld(true); inverse.copy(root.matrixWorld).invert(); return Math.min(...legs.map((l) => p.setFromMatrixPosition(l.ankle.matrixWorld).applyMatrix4(inverse).y)); };

  const stand = (t) => {
    const [[, a], [, b], k] = between(POSES, t), mix = (f) => f(a) + (f(b) - f(a)) * k, own = mix((q) => q.own);
    const set = (joint, axis, f) => { joint.rotation[axis] = joint.rotation[axis] * own + mix(f); };
    bank.position.y = 0; bank.rotation.set(0, 0, 0);
    const standing = lowest();
    arms.forEach((arm, i) => {
      set(arm.sh, 'x', (q) => q.sh[i]); set(arm.sh, 'z', (q) => arm.side * q.z[i]); set(arm.sh, 'y', () => 0);
      set(arm.el, 'x', (q) => q.el[i]); set(arm.el, 'y', () => 0); set(arm.el, 'z', () => 0); set(arm.hand, 'x', (q) => q.hand[i]); arm.hand.rotation.y = arm.hand.rotation.z = 0;
      suit.grip(i, mix((q) => q.fist));
    });
    torso.rotation.x += mix((q) => q.torso); head.rotation.x = mix((q) => q.head); // which animate() leaves as it is
    legs.forEach((l, i) => {
      const hip = mix((q) => q.hip[i]), knee = mix((q) => q.knee[i]);
      l.hip.rotation.x += hip; l.knee.rotation.x += knee; l.ankle.rotation.x += mix((q) => q.foot[i]) - hip - knee;
    });
    // his feet stay on the floor, but for the leap: up, turning over backwards twice, then down hard
    const up = Math.max(0, Math.min(1, (t - LEAP) / (APEX - LEAP))), down = Math.max(0, Math.min(1, (t - DIVE) / (LAND - DIVE)));
    const air = ease((t - LEAP) / 0.15) * (1 - ease((t - LAND + 0.12) / 0.12));
    body.position.y += (standing - lowest()) * (1 - air);
    bank.position.y = HIGH * (1 - (1 - up) ** 2.2) * (1 - down ** 1.7) + 0.05 * Math.sin((t - APEX) * 4) * (up === 1 && down === 0);
    bank.rotation.x = -4 * Math.PI * ease((t - LEAP - 0.1) / (APEX - LEAP - 0.05));
    root.updateMatrixWorld(true);
  };

  const was = new THREE.Quaternion(), upper = new THREE.Vector3(), lower = new THREE.Vector3(), basis = new THREE.Matrix4();
  /** Bends an arm so that its wrist comes to `to`, the elbow towards `pole`; both in the space of the chest. */
  const reach = (arm, to, pole, w) => {
    const a = arm.el.position.length(), b = arm.hand.position.length(), far = way.subVectors(to, arm.sh.position), d = Math.min(far.length(), (a + b) * 0.995);
    far.normalize();
    const x = (a * a - b * b + d * d) / (2 * d), side = pole.addScaledVector(far, -pole.dot(far)).normalize();
    upper.copy(far).multiplyScalar(x).addScaledVector(side, Math.sqrt(Math.max(0, a * a - x * x)));
    lower.copy(far).multiplyScalar(d).sub(upper).normalize(); upper.normalize();
    const bend = upper.angleTo(lower), y = upper.clone().negate(), z = lower.clone().addScaledVector(upper, -lower.dot(upper)).normalize();
    arm.sh.quaternion.slerp(was.setFromRotationMatrix(basis.makeBasis(out.crossVectors(y, z), y, z)), w);
    arm.el.quaternion.slerp(was.setFromAxisAngle(out.set(1, 0, 0), -bend), w);
  };
  /** Puts his right fist on the floor as he lands. */
  const strike = (t) => {
    const w = ease((t - LAND + 0.1) / 0.1) * (1 - ease((t - RISE + 0.1) / 0.4)), arm = arms[1];
    if (!w) return;
    inverse.copy(torso.matrixWorld).invert();
    arm.sh.getWorldPosition(hit); hit.set(hit.x * 0.7, FLOOR + 0.1, hit.z + 0.12);
    reach(arm, p.copy(hit).applyMatrix4(inverse), new THREE.Vector3(-1, 0.2, -0.4), w);
    root.updateMatrixWorld(true);
  };

  return {
    total: END,
    props,
    /** What is on his head; null for what the player has chosen. */
    head: (t) => (t < HELM ? 'bare' : t < BARES ? 'helmet' : null),
    caption: (t) => CAPTIONS.findLast(([at]) => at <= t)[1],
    /** After the suit's own animate(). */
    update(t) {
      const dt = Math.max(0, Math.min(0.1, t - last)), passed = (at) => last < at && t >= at;
      uniforms.dressing.value = t;
      const n = BLOWS.findIndex(([at]) => at > t), now = BLOWS[n], was = BLOWS[n - 1];
      uniforms.reach.value = n < 0 ? 9 : n === 0 ? 0 : was[1] + (Math.min(1.45, now[1]) - was[1]) * ((t - was[0]) / (now[0] - was[0]));
      uniforms.surge.value = t < CHARGED ? -9 : ((t - CHARGED) / 0.55) * 2; // up from his soles
      for (const m of skin) m.emissiveIntensity = lit(t); // it shows half of its picture whatever the lamps do, but not in the dark
      stand(t);
      strike(t);

      for (; landed < landings.length && landings[landed].at <= t; landed++) {
        const l = landings[landed];
        l.mesh.getVertexPosition(l.point, p).applyMatrix4(l.mesh.matrixWorld);
        spray(p, 5, 1.1, out.set(p.x, 0, p.z).normalize());
        if (landed % 3 === 0) { const b = bolts[nextBolt = (nextBolt + 1) % BOLTS]; b.to.copy(p); b.life = 0.16; }
      }
      for (const [at] of BLOWS) if (passed(at)) { shake = Math.max(shake, 0.35); audio?.hit(); }
      if (passed(BLOWS[0][0])) { shake = 0.6; audio?.zap(); spray(suit.joints.torso.getWorldPosition(p).add(out.set(0, 0.25, 0.25)), 60, 2, null); }
      if (passed(CHARGED)) audio?.ignite();
      if (passed(SHUT)) { shake = 0.4; audio?.lock(); audio?.hit(); spray(head.getWorldPosition(p), 50, 1.6, null); }
      if (passed(CALL)) audio?.lock();

      if (passed(LEAP)) { shake = 1.2; audio?.boom(0.7); audio?.roll(); spray(p.set(0, FLOOR, 0), 140, 3, out.set(0, 0.2, 0)); }
      if (passed(LEAP + 0.45)) audio?.roll();
      if (t > LEAP && t < APEX) for (const l of legs) spray(l.ankle.getWorldPosition(p), 2, 0.7, null);
      if (passed(BURST)) { shake = 1.8; audio?.boom(1); audio?.zap(); spray(torso.getWorldPosition(p), 240, 4.5, null); }
      if (t > BURST && t < DIVE && Math.random() < dt * 34) { // from his core to the floor all round
        const b = bolts[nextBolt = (nextBolt + 1) % BOLTS], a = Math.random() * 6.283, far = 0.8 + 1.3 * Math.random();
        b.to.set(Math.cos(a) * far, FLOOR, Math.sin(a) * far); b.life = 0.16; spray(b.to, 8, 1.5, UP); if (Math.random() < 0.3) audio?.zap();
      }
      const from = torso.localToWorld(new THREE.Vector3(0, 0.16, 0.16));
      bolts.forEach((b, i) => { // struck anew in every frame, so that it flickers
        b.life -= dt;
        const k = Math.max(0, b.life / 0.16);
        crooked(lightning, i * BENDS * 2, BENDS, from, b.to, 0.035, k * 1.6);
        crooked(lightning, i * BENDS * 2 + BENDS, BENDS, from, b.to, 0.07, k * 0.5);
      });

      // the wheel lies round his feet, goes into his core as he crouches, and opens behind him: aloft, and at the end
      const sink = ease((t - CALL) / 0.6), aloft = t > BURST && t < RISE, open = aloft ? (1 - (1 - Math.min(1, (t - BURST) / 0.45)) ** 3) * (1 - ease((t - DIVE + 0.1) / 0.3)) : ease((t - RISE - 0.1) / 0.8) * (1 - ease((t - END + 0.7) / 0.6)), behind = t > BURST;
      wheel.visible = behind ? open > 0.01 : t > BLOWS[0][0] && sink < 1;
      if (behind) { wheel.position.set(0, 1.62 + bank.position.y, -0.55); wheel.rotation.set(Math.PI / 2, 0, 0); wheel.scale.setScalar((aloft ? 1.2 : 0.95) * open); }
      else { wheel.position.set(0, FLOOR, 0).lerp(from, sink); wheel.rotation.set(0, 0, 0); wheel.scale.setScalar(1.25 * (1 - 0.96 * sink)); }
      wheel.children.forEach((r, i) => { r.visible = behind || t > BLOWS[i][0]; r.rotation.y = (i % 2 ? 1 : -1) * t * (0.9 - i * 0.07) * (aloft ? 3 : 1); });
      wheelCore.opacity = behind ? 0.75 * open : 1; wheelHalo.opacity = 0.25 * (behind ? open : 1);

      // the trails, across his path: as wide as the axis that he turns about
      const flying = t > LEAP && t < LAND + 0.05;
      trails.forEach((m, i) => {
        const { past } = m.userData, { position, color } = m.geometry.attributes;
        if (!flying) past.length = Math.max(0, past.length - 3);
        if (flying) { (i < 2 ? arms[i].hand : legs[i - 2].ankle).getWorldPosition(p); past.unshift(p.clone()); if (past.length > TAIL) past.pop(); }
        m.visible = past.length > 1;
        for (let k = 0; k < TAIL && m.visible; k++) {
          const q = past[Math.min(k, past.length - 1)], c = Math.max(0, 1 - k / (past.length - 1)), w = 0.035 * c;
          position.setXYZ(k * 2, q.x - w, q.y, q.z); position.setXYZ(k * 2 + 1, q.x + w, q.y, q.z);
          for (const e of [0, 1]) color.setXYZ(k * 2 + e, 0.5 * c * c, 1.3 * c * c, 3 * c * c);
        }
        position.needsUpdate = color.needsUpdate = true;
      });

      if (passed(LAND)) {
        spray(hit, 260, 4.2, out.set(0, 0.8, 0)); shake = 2.2; audio?.boom(1.3); audio?.debris(8, 0.05, 0.7);
        const edge = new THREE.Vector3(), mid = hit.clone().setY(FLOOR + 0.005);
        for (let i = 0; i < 14; i++) for (let k = 0; k < 3; k++) { // three strands to a crack, for its width
          const a = (i / 14) * Math.PI * 2 + (k ? 0.02 * (k - 1.5) : 0) + Math.sin(i * 7) * 0.2, far = 0.6 + 0.9 * Math.abs(Math.sin(i * 3.7));
          crooked(cracks, (i * 3 + k) * 8, 8, mid, edge.set(mid.x + Math.cos(a) * far, mid.y, mid.z + Math.sin(a) * far), 0.05, 1.4, true);
        }
      }
      cracks.visible = t > LAND && t < LAND + 2.6; cracks.material.opacity = Math.max(0, 1 - (t - LAND) / 2.6) ** 0.7;
      for (const m of rings) {
        const { late, big } = m.userData, x = (t - late) / 0.75;
        m.visible = x > 0 && x < 1;
        m.scale.setScalar(0.1 + big * (1 - (1 - x) ** 2)); m.material.opacity = Math.max(0, 1 - x) ** 1.5;
      }

      sparks.forEach((s, i) => {
        s.life -= dt; s.way.y -= 5 * dt; s.at.addScaledVector(s.way, dt);
        if (s.at.y < 0.3 && s.way.y < 0) { s.at.y = 0.3; s.way.y *= -0.35; }
        const k = s.life > 0 ? Math.min(1, s.life * 4) : 0;
        s.at.toArray(place, i * 6); out.copy(s.at).addScaledVector(s.way, -0.03).toArray(place, i * 6 + 3);
        tint.set([k * (0.4 + 1.4 * s.hot), k * (1 + 0.8 * s.hot), k * 2, 0, 0, 0], i * 6);
      });
      line.attributes.position.needsUpdate = line.attributes.color.needsUpdate = true;
      shake *= Math.exp(-6 * dt);
      last = t;
    },
    /** How much of each of the Hangar's lights: the white one, the blue one behind, the warm one. */
    lights(t) {
      const after = (at, k) => (t > at ? Math.exp(-k * (t - at)) : 0), flash = 1.2 * Math.exp(-3 * Math.abs(t - CHARGED - 0.3)) + after(LEAP, 5) + 3 * after(BURST, 3) + 3 * after(LAND, 4);
      const blows = BLOWS.reduce((most, [at]) => Math.max(most, t > at ? Math.exp(-7 * (t - at)) : 0), 0);
      return [lit(t) * (1 - 0.45 * ease((t - CALL) / 0.8) * (1 - ease((t - BURST) / 0.2))), 0.7 + 1.6 * blows + flash, lit(t)];
    },
    camera(t) {
      const [a, b, k] = between(SHOTS, t), [, az, el, dist, y] = a.map((v, j) => v + (b[j] - v) * k), s = shake * 0.02;
      return { az: az + Math.sin(t * 71) * s * 0.6, el: el + Math.sin(t * 93) * s, dist, y: y + Math.sin(t * 83) * s };
    },
    dispose() {
      head.rotation.x = 0;
      bank.position.y = 0; bank.rotation.set(0, 0, 0);
      for (const a of arms) { a.sh.rotation.y = 0; a.hand.rotation.set(0, 0, 0); }
      for (const m of skin) m.emissiveIntensity = 1;
      uniforms.dressing.value = 99; uniforms.reach.value = 9; uniforms.surge.value = -9;
      props.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); });
    },
  };
}
