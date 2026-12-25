import * as THREE from 'three';
import { ARM, LEG, ARM_JOINTS, LEG_JOINTS, BONES, BODIES, seams } from './humanShape.js';
import { makeRig, makePaint, toGeometry, blankGeometry } from './human.js';
import { Walk, STRIDE } from './walk.js';

// The nearest people in the street. people.js still decides who does what and says it as the
// angles of a simple jointed figure; here those angles are turned onto a full skeleton, walkers
// are given a proper walk, and the body is picked and painted to match the person. Bodies are
// built in workers after the game starts; until one is ready its wearer is drawn the old way.

const WALKS = new Set(['walk', 'shop', 'dog', 'cross']);
const SEAT = 0.55; // how high the hip joint rests on a chair or a bench
const PHONE_ARM = [ARM(1), ARM(1) + 1, ARM(1) + 2];
const clamp = THREE.MathUtils.clamp;
const _e = new THREE.Euler();
const _q = new THREE.Quaternion(), _hips = new THREE.Quaternion(), _body = new THREE.Quaternion(), _thigh = new THREE.Quaternion(), _shin = new THREE.Quaternion(), _arm = new THREE.Quaternion();
const _s = new THREE.Vector3();
const W = BONES.map(() => new THREE.Quaternion()); // where each bone ought to face, seen from the figure

const turn = (out, x, y, z) => out.setFromEuler(_e.set(x, y, z));

// The new figure's arms and legs are not straight when at rest; these take that out.
const DOWN = new THREE.Vector3(0, -1, 0);
const REST = [-1, 1].map((s) => {
  const along = (a, b) => new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(s * (b[0] - a[0]), b[1] - a[1], b[2] - a[2]).normalize(), DOWN);
  return { upper: along(ARM_JOINTS[0], ARM_JOINTS[1]), fore: along(ARM_JOINTS[1], ARM_JOINTS[2]), thigh: along(LEG_JOINTS[0], LEG_JOINTS[1]), shin: along(LEG_JOINTS[1], LEG_JOINTS[2]) };
});

/**
 * The old figure's pose as a turn for every bone, each measured from the bone above it, into `out`.
 * `sat`, where given, is how far the thighs of someone sitting are raised.
 */
function retarget(pose, out, sat) {
  turn(_hips, 0, 0, pose.roll);
  turn(_body, pose.lean, pose.twist, pose.sway);
  W[0].copy(_hips);
  W[1].copy(_hips).slerp(_body, 0.5);
  W[2].copy(_body);
  W[4].copy(_body).multiply(turn(_q, pose.nod, pose.turn, pose.tilt));
  W[3].copy(_body).slerp(W[4], 0.5);
  for (let j = 0; j < 2; j++) {
    const s = j ? 1 : -1, leg = LEG(j), arm = ARM(j), rest = REST[j];
    const splay = s * pose.splay[j] - pose.shift / 0.9 - pose.roll;
    const hip = sat ? -sat : pose.hip[j], knee = sat ? sat : pose.knee[j];
    _thigh.copy(_hips).multiply(turn(_q, hip, 0, splay));
    _shin.copy(_thigh).multiply(turn(_q, knee, 0, 0));
    W[leg].copy(_thigh).multiply(rest.thigh);
    W[leg + 1].copy(_shin).multiply(rest.shin);
    W[leg + 2].copy(_shin).multiply(turn(_q, -(hip + knee) * pose.flat, s * pose.toe, -(splay + pose.roll)));
    W[leg + 3].copy(W[leg + 2]);
    _arm.copy(_body).multiply(turn(_q, pose.arm[j], 0, s * pose.out[j]));
    W[arm].copy(_arm).multiply(rest.upper);
    _arm.multiply(turn(_q, pose.elbow[j], 0, -s * pose.cross[j]));
    W[arm + 1].copy(_arm).multiply(rest.fore);
    W[arm + 2].copy(W[arm + 1]);
  }
  for (let k = 0; k < BONES.length; k++) {
    const parent = BONES[k][1];
    if (parent < 0) out[k].copy(W[k]);
    else out[k].copy(W[parent]).invert().multiply(W[k]);
  }
}

/** How much to darken a skin colour so that the strong sun does not burn it out: pale skin most. */
const tone = (c) => 1 - 0.55 * THREE.MathUtils.smoothstep(0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b, 0.06, 0.5);
const chance = (P, k) => { const x = Math.sin(P.phase * 91.3 + P.offset * 17.9 + k * 53.1) * 43758.5453; return x - Math.floor(x); };

/** Which of the six bodies suits a person: long hair goes with a woman's, as it does from across the street. */
function bodyFor(P, L) {
  const hair = L.hairdo, woman = hair === 'long' || hair === 'tail' || hair === 'bun' || (hair === 'curly' && (L.style & 1) === 1);
  const up = P.act !== 'sit' && P.act !== 'ride'; // nothing with tails for anyone sitting down
  if (woman) return up && L.skirt ? 'wSkirt' : up && L.coat ? 'wCoat' : 'wTop';
  return up && L.coat ? 'mCoat' : L.short && !P.hat && !P.vest ? 'mTee' : 'mJacket';
}

/** Hats, glasses, packs and phones, sized for these bodies and placed as on the standing figure. */
function accessories() {
  const dome = (rx, ry, rz, y, z, reach = 0.5) => new THREE.SphereGeometry(1, 18, 9, 0, Math.PI * 2, 0, Math.PI * reach).scale(rx, ry, rz).translate(0, y, z);
  const peak = new THREE.CircleGeometry(0.075, 12, Math.PI, Math.PI).rotateX(-Math.PI / 2).scale(1.05, 1, 1.15).translate(0, 1.728, 0.075);
  const brim = new THREE.CylinderGeometry(0.112, 0.128, 0.012, 22, 1, true).scale(1, 1, 1.14).translate(0, 1.722, -0.01);
  const rim = (x) => new THREE.TorusGeometry(0.019, 0.0016, 6, 20).scale(1.15, 0.85, 1).translate(x, 1.662, 0.096);
  const temple = (x) => new THREE.BoxGeometry(0.0028, 0.0028, 0.1).rotateY(x * 0.3).translate(x * 0.069, 1.665, 0.046);
  const join = (list) => {
    const position = [], normal = [], index = [];
    let first = 0;
    for (const g of list) {
      position.push(...g.attributes.position.array);
      normal.push(...g.attributes.normal.array);
      for (const i of g.index.array) index.push(first + i);
      first += g.attributes.position.count;
      g.dispose();
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    out.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
    out.setIndex(index);
    return out;
  };
  return {
    cap: join([dome(0.092, 0.076, 0.112, 1.718, -0.012), peak]),
    helmet: join([dome(0.109, 0.098, 0.13, 1.722, -0.012), brim]),
    crash: dome(0.114, 0.118, 0.138, 1.7, -0.016, 0.62),
    glasses: join([rim(-0.031), rim(0.031), new THREE.BoxGeometry(0.02, 0.0025, 0.0025).translate(0, 1.668, 0.097), temple(-1), temple(1)]),
    pack: join([new THREE.SphereGeometry(1, 16, 12).scale(0.125, 0.175, 0.07).translate(0, 1.23, -0.168), new THREE.SphereGeometry(1, 12, 8).scale(0.095, 0.085, 0.04).translate(0, 1.17, -0.228)]),
    phone: new THREE.BoxGeometry(0.009, 0.135, 0.068),
  };
}

export class Bodies {
  constructor(group, slots) {
    this.built = {}; // name -> the body at each level of detail
    this.onReady = null;
    const blank = blankGeometry(), props = accessories();
    const shadowOnly = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
    this.actors = Array.from({ length: slots }, () => this.actor(group, blank, props, shadowOnly));
    this.count = { full: 0, mid: 0 };
    this.build();
  }

  actor(group, blank, props, shadowOnly) {
    const { material, uniforms } = makePaint();
    const rig = makeRig(blank, material);
    rig.root.matrixAutoUpdate = false;
    rig.root.visible = false;
    group.add(rig.root);
    // close to, the shadow is thrown by the lightest body instead of the detailed one
    const shade = new THREE.SkinnedMesh(blank, shadowOnly);
    shade.bind(rig.mesh.skeleton, rig.mesh.bindMatrix);
    shade.boundingSphere = rig.mesh.boundingSphere;
    shade.castShadow = true;
    rig.root.add(shade);

    const worn = (name, bone, colour, rough, extra) => {
      const mesh = new THREE.Mesh(props[name], new THREE.MeshStandardMaterial({ color: colour, roughness: rough, ...extra }));
      if (name !== 'phone') mesh.position.set(-BONES[bone][2], -BONES[bone][3], -BONES[bone][4]);
      mesh.visible = false;
      rig.bones[bone].add(mesh);
      return mesh;
    };
    const both = { side: THREE.DoubleSide };
    const items = {
      cap: worn('cap', 4, 0xffffff, 0.8, both), helmet: worn('helmet', 4, 0xffffff, 0.45, both), crash: worn('crash', 4, 0xffffff, 0.2, both),
      glasses: worn('glasses', 4, 0x141416, 0.3), pack: worn('pack', 2, 0xffffff, 0.85), phone: worn('phone', ARM(1) + 2, 0x111318, 0.25),
    };
    items.phone.position.set(-0.012, -0.07, 0.022);

    return { ...rig, shade, uniforms, items, walk: new Walk(rig), target: BONES.map(() => new THREE.Quaternion()), who: null, level: null, geo: null, w: 0, phase: 0, x: 0, z: 0 };
  }

  build() {
    // the lighter versions of all six first, so that people change over soon; then the detail
    const names = Object.keys(BODIES);
    const queue = [...names.map((name) => ({ name, keys: ['mid', 'far'] })), ...names.map((name) => ({ name, keys: ['full'] }))];
    const hands = clamp((navigator.hardwareConcurrency || 4) - 2, 1, 2);
    for (let i = 0; i < hands; i++) {
      const worker = new Worker(new URL('./humanWorker.js', import.meta.url), { type: 'module' });
      const next = () => { const job = queue.shift(); if (job) worker.postMessage(job); else worker.terminate(); };
      worker.onmessage = ({ data }) => {
        const body = this.built[data.name] ??= {};
        for (const [key, arrays] of Object.entries(data.levels)) body[key] = toGeometry(arrays);
        this.onReady?.();
        next();
      };
      worker.onerror = (e) => { console.error('Could not build a person:', e.message); worker.terminate(); };
      next();
    }
  }

  /** Puts person P into place i. False if their body is not built yet. */
  dress(i, P, L, onPhone) {
    const name = bodyFor(P, L), geo = this.built[name];
    if (!geo?.mid) return false;
    const A = this.actors[i], spec = BODIES[name], U = A.uniforms, woman = spec.woman, skirt = name === 'wSkirt';
    if (A.who !== P) { A.who = P; A.fresh = true; }
    A.geo = geo;
    A.level = null;
    A.woman = woman;

    U.uSkin.value.copy(P.skin).multiplyScalar(tone(P.skin));
    U.uHair.value.copy(P.hair);
    U.uTop.value.copy(L.top);
    U.uBottom.value.copy(skirt && L.bare ? L.top : P.pants);
    if (L.shirt) U.uShirt.value.copy(L.shirt).multiplyScalar(0.6);
    else U.uShirt.value.copy(L.top).multiplyScalar(1.15);
    U.uShoe.value.copy(L.shoes);
    U.uApron.value.copy(L.apron || P.pants);
    U.uWear.value.set(woman ? 0 : L.beard ? 1 : chance(P, 1) < 0.5 ? 0.35 : 0, P.vest ? 1 : 0, P.apron ? 1 : 0, skirt && !L.bare ? 1 : 0);
    U.uCut.value.set(skirt ? 1 : 0, spec.shoes === 'sneaker' ? 1 : 0);
    U.uWoman.value = woman ? 1 : 0;
    const joins = seams(spec);
    U.uSeam.value.forEach((v, k) => v.fromArray(joins[k] || [0, 0, 0, 0]));
    U.uShort.value = spec.top === 'tee' || spec.top === 'blouse' ? 1 : 0;
    A.bones[4].scale.set(L.head[0], L.head[1], L.head[0]);

    const { items } = A, riding = P.act === 'ride';
    items.helmet.visible = !!P.hat && !riding;
    items.crash.visible = !!P.hat && riding;
    items.cap.visible = !P.hat && L.hairdo === 'cap';
    items.glasses.visible = L.glasses;
    items.pack.visible = L.pack && !riding && P.act !== 'sit';
    items.phone.visible = !!onPhone;
    if (P.hat) { items.helmet.material.color.copy(L.hat); items.crash.material.color.copy(L.hat); }
    items.cap.material.color.copy(L.cap);
    items.pack.material.color.copy(L.cap).multiplyScalar(0.8);
    return true;
  }

  release(i) {
    const A = this.actors[i];
    A.root.visible = false;
    A.who = null;
  }

  /** Called once a frame before anyone is posed: only a few may have the detailed bodies. */
  begin() {
    this.count.full = this.count.mid = 0;
  }

  /**
   * pose is what people.js worked out, matrix where the old figure would have stood (with its
   * turn, lean when knocked over, and size).
   */
  pose(i, P, pose, matrix, dt, camera) {
    const A = this.actors[i];
    const stepped = A.fresh ? 0 : Math.hypot(pose.x - A.x, pose.z - A.z), speed = dt > 0 ? stepped / dt : 0;
    A.x = pose.x;
    A.z = pose.z;
    const walker = WALKS.has(P.act) && !P.flee && !P.meet && !P.down;
    if (A.fresh) { // already under way when first seen, or not at all
      A.fresh = false;
      A.w = walker && (P.act === 'walk' || P.act === 'dog') ? 1 : 0;
      A.phase = P.phase / (Math.PI * 2);
    } else if (dt > 0) {
      A.w += clamp((walker && speed > 0.3 && speed < 2.3 ? 1 : 0) - A.w, -dt * 4, dt * 4);
    }

    const M = A.root.matrix.copy(matrix), e = M.elements;
    if (A.woman) M.scale(_s.set(0.975, 0.965, 0.975));
    if (A.w > 0 && !P.down) e[13] += ((P.floor || 0) - e[13]) * A.w; // the walk has its own rise and fall
    // a seat is where it is, whatever the size of who sits on it: hips on it, feet on the ground
    let sat = 0;
    if (P.act === 'sit' && pose.y < -0.3 && !P.down) {
      const tall = Math.hypot(e[4], e[5], e[6]);
      e[13] = (P.floor || 0) + SEAT - 0.925 * tall;
      sat = Math.acos(clamp((SEAT - 0.5 * tall) / (0.425 * tall), 0, 0.6));
    }
    A.root.matrixWorldNeedsUpdate = true;
    A.root.visible = true;

    retarget(pose, A.target, sat);
    const { bones } = A, hips = bones[0];
    if (A.w > 0.001) {
      if (stepped < 1) A.phase += stepped / (STRIDE * Math.hypot(e[8], e[9], e[10])); // the feet keep pace with the ground
      A.walk.pose(dt, A.phase, 1, 0);
      const keep = 1 - A.w;
      hips.position.set(hips.position.x + (pose.shift - hips.position.x) * keep, hips.position.y + (0.955 - hips.position.y) * keep, 0);
      for (let k = 0; k < bones.length; k++) bones[k].quaternion.slerp(A.target[k], keep);
      if (A.items.phone.visible) for (const k of PHONE_ARM) bones[k].quaternion.copy(A.target[k]);
    } else {
      hips.position.set(pose.shift, 0.955, 0);
      for (let k = 0; k < bones.length; k++) bones[k].quaternion.copy(A.target[k]);
    }

    // how much body this one gets, by how near the eye it is
    const far = camera ? Math.hypot(e[12] - camera.position.x, e[13] + 1 - camera.position.y, e[14] - camera.position.z) : 99;
    let level = far < 7 && this.count.full < 3 && A.geo.full ? 'full' : far < 14 && this.count.mid < 6 ? 'mid' : 'far';
    if (level !== 'far') this.count[level]++;
    if (level !== A.level) {
      A.level = level;
      A.mesh.geometry = A.geo[level];
      A.mesh.castShadow = level === 'far';
      A.shade.geometry = A.geo.far;
      A.shade.visible = level !== 'far';
    }
  }

  /** Where the hand on side j has got to, for a bag or a lead. */
  grip(i, j, out) {
    const hand = this.actors[i].bones[ARM(j) + 2];
    hand.updateWorldMatrix(true, false);
    return out.set(j ? 0.028 : -0.028, -0.072, 0.004).applyMatrix4(hand.matrixWorld);
  }
}
