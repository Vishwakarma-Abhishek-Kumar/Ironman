import * as THREE from 'three';
import { LEAN } from './lean.js';
import { ARM, LEG, CLOTH, ARM_JOINTS, LEG_JOINTS, BONES, BODIES, seams, sleeveLine, topKind } from './humanShape.js';
import { makeRig, makePaint, toGeometry, blankGeometry } from './human.js';
import { Walk, STRIDE } from './walk.js';

// The nearest people in the street. people.js still decides who does what and says it as the
// angles of a simple jointed figure; here those angles are turned onto a full skeleton, walkers
// are given a proper walk, and the body is picked and painted to match the person. Bodies are
// built in workers after the game starts; until one is ready its wearer is drawn the old way.

const WALKS = new Set(['walk', 'shop', 'dog', 'cross']);
const SARI_STEP = 0.85; // how much of a full stride there is room for in a sari
const SEAT = 0.55; // how high the hip joint rests on a chair or a bench
const PHONE_ARM = [ARM(1), ARM(1) + 1, ARM(1) + 2];
const clamp = THREE.MathUtils.clamp;
const _e = new THREE.Euler();
const _q = new THREE.Quaternion(), _hips = new THREE.Quaternion(), _body = new THREE.Quaternion(), _thigh = new THREE.Quaternion(), _shin = new THREE.Quaternion(), _arm = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _knee = [new THREE.Vector3(), new THREE.Vector3()], _ankle = [new THREE.Vector3(), new THREE.Vector3()], _fold = new THREE.Vector3();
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
  for (let k = 0; k < CLOTH; k++) {
    const parent = BONES[k][1];
    if (parent < 0) out[k].copy(W[k]);
    else out[k].copy(W[parent]).invert().multiply(W[k]);
  }
}

const LAP = BONES[CLOTH][3] - BONES[0][3], THIGH = BONES[CLOTH][3] - BONES[CLOTH + 2][3]; // where cloth hinges, from the hip bone
/** The greater of two, rounded off where they meet, so that cloth passes from one leg to the other without a jerk. */
const most = (a, b) => { const h = Math.max(0.16 - Math.abs(a - b), 0) / 0.16; return Math.max(a, b) + h * h * 0.04; };

/**
 * Hangs a skirt or a long shirt on the legs as they now stand: its front goes with whichever is further
 * forward and its back with the other, above the knee and then below, so that no leg comes through.
 */
function drape(bones, sat) {
  for (let i = 0; i < 2; i++) {
    const thigh = bones[LEG(i)], shin = bones[LEG(i) + 1];
    _knee[i].copy(shin.position).applyQuaternion(thigh.quaternion).add(thigh.position);
    _ankle[i].copy(bones[LEG(i) + 2].position).applyQuaternion(shin.quaternion).applyQuaternion(thigh.quaternion).add(_knee[i]);
  }
  const middle = Math.atan2(_ankle[0].x + _ankle[1].x, 1.68); // both feet to one side of the hips
  const wide = ([a, b]) => clamp((Math.abs(b.x - a.x) / 2 + 0.085) / 0.187, 1, 1.5); // room for legs set apart
  for (let j = 0; j < 2; j++) {
    const s = j ? -1 : 1, lap = bones[CLOTH + j], hem = bones[CLOTH + 2 + j];
    const swing = (p, y, z) => s * Math.atan2(p.z - z, y - p.y);
    const upper = s * most(swing(_knee[0], LAP, 0), swing(_knee[1], LAP, 0));
    lap.quaternion.setFromEuler(_e.set(-upper, 0, middle, 'ZYX'));
    hem.position.copy(_fold.set(0, -THIGH, 0).applyQuaternion(lap.quaternion)); // the fold at the knee
    hem.position.y += LAP;
    const { y, z } = hem.position;
    const lower = Math.max(-0.04, most(swing(_ankle[0], y, z), swing(_ankle[1], y, z))); // no further than cloth would hang, or be lifted
    hem.quaternion.setFromEuler(_e.set(-s * Math.min(lower, j ? 0.6 : 1.2), 0, middle, 'ZYX'));
    lap.scale.set(wide(_knee), 1, sat ? (j ? 0.5 : 0.8) : 1); // pressed flat between somebody and their seat
    hem.scale.set(wide(_ankle), 1, 1);
  }
  _e.order = 'XYZ';
}

/** How much to darken a skin colour so that the strong sun does not burn it out: pale skin most. */
export const tone = (c) => 1 - 0.55 * THREE.MathUtils.smoothstep(0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b, 0.06, 0.5);
const chance = (P, k) => { const x = Math.sin(P.phase * 91.3 + P.offset * 17.9 + k * 53.1) * 43758.5453; return x - Math.floor(x); };

/** Which of the seven bodies suits a person: the clothes are those seen from across the street. */
const bodyFor = (L) => (L.woman ? (L.skirt ? 'wSkirt' : L.coat ? 'wCoat' : L.hat ? 'wHat' : 'wTop') : L.coat ? 'mCoat' : L.tee ? 'mTee' : 'mJacket');

/** A school or office bag: a full, square-cornered sack with a pocket and a handle, and its straps over both shoulders. */
function backpack() {
  const position = [], color = [], index = [];
  const add = (points, faces, tone) => { const first = position.length / 3; for (const p of points) { position.push(...p); color.push(tone, tone, tone); } for (const i of faces) index.push(first + i); };
  // a ball blown up into a box with round corners, drawn in towards the top
  const sack = (wide, high, deep, y, z, round, rows, tone) => {
    const g = new THREE.SphereGeometry(1, round, rows), p = g.attributes.position, v = new THREE.Vector3(), out = [];
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      v.divideScalar((Math.abs(v.x) ** 4 + Math.abs(v.y) ** 4 + Math.abs(v.z) ** 4) ** 0.25);
      const up = 0.5 + v.y / 2;
      out.push([v.x * wide * (1 - 0.14 * up * up), y + v.y * high, z + v.z * deep * (1 - 0.3 * up * up)]);
    }
    add(out, g.index.array, tone);
  };
  sack(0.138, 0.2, 0.082, 1.235, -0.188, 14, 10, 1);
  sack(0.104, 0.086, 0.034, 1.145, -0.262, 10, 6, 0.78);
  const loop = new THREE.TorusGeometry(0.032, 0.006, 4, 6, Math.PI).translate(0, 1.426, -0.168), lp = loop.attributes.position;
  add(Array.from({ length: lp.count }, (_, i) => [lp.getX(i), lp.getY(i), lp.getZ(i)]), loop.index.array, 0.4);
  // where a strap runs, from the top of the bag over the shoulder, down the chest and back under the arm
  const run = new THREE.CatmullRomCurve3([[0.07, 1.395, -0.112], [0.08, 1.462, -0.084], [0.087, 1.502, -0.036], [0.09, 1.493, 0.006], [0.092, 1.44, 0.05], [0.095, 1.36, 0.086], [0.102, 1.27, 0.09],
    [0.126, 1.19, 0.076], [0.163, 1.13, 0.03], [0.17, 1.105, -0.03], [0.148, 1.09, -0.08], [0.09, 1.085, -0.13]].map((p) => new THREE.Vector3(...p)));
  const steps = 12, n = new THREE.Vector3(), across = new THREE.Vector3();
  for (const s of [1, -1]) {
    const points = [], faces = [];
    for (let i = 0; i <= steps; i++) {
      const at = run.getPoint(i / steps), along = run.getTangent(i / steps);
      n.set(at.x * 0.35, Math.max(0, at.y - 1.4), at.z + 0.012).normalize(); // out of the body
      across.crossVectors(along, n).normalize();
      for (const [w, lift] of [[-0.02, -0.004], [0, 0.009], [0.02, -0.004]]) points.push([s * (at.x + across.x * w + n.x * lift), at.y + across.y * w + n.y * lift, at.z + across.z * w + n.z * lift]);
      if (i) for (const k of [i * 3, i * 3 + 1]) faces.push(...(s < 0 ? [k - 3, k, k + 1, k - 3, k + 1, k - 2] : [k - 3, k + 1, k, k - 3, k - 2, k + 1]));
    }
    add(points, faces, 0.5);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** Hats, glasses, packs and phones, sized for these bodies and placed as on the standing figure. */
function accessories() {
  const dome = (rx, ry, rz, y, z, reach = 0.5) => new THREE.SphereGeometry(1, 18, 9, 0, Math.PI * 2, 0, Math.PI * reach).scale(rx, ry, rz).translate(0, y, z);
  // a cap's crown: full at the sides and flat on top, or it looks like an egg; lower behind
  const crown = dome(1, 1, 1, 0, 0), cp = crown.attributes.position;
  for (let i = 0; i < cp.count; i++) cp.setY(i, Math.max(0, cp.getY(i)) ** 0.62);
  crown.scale(0.101, 0.108, 0.123).rotateX(-0.13).translate(0, 1.68, -0.012);
  crown.computeVertexNormals();
  // a cap's peak, from the front of the crown: bowed across, and dipping as it goes
  const peak = new THREE.PlaneGeometry(2, 1, 8, 2).rotateX(-Math.PI / 2), pp = peak.attributes.position;
  for (let i = 0; i < pp.count; i++) {
    const u = pp.getX(i), out = pp.getZ(i) + 0.5, round = Math.sqrt(1 - 0.8 * u * u), x = u * 0.074;
    pp.setXYZ(i, x, 1.702 - out * 0.016 - u * u * 0.011, -0.014 + 0.111 * Math.sqrt(1 - (x / 0.092) ** 2) + out * 0.072 * round);
  }
  peak.computeVertexNormals();
  // an open-faced crash helmet: down over the ears and the nape, its edge raised clear of the brows
  const open = new THREE.SphereGeometry(1, 18, 9, 0, Math.PI * 2, 0, Math.PI * 0.62), op = open.attributes.position, on = open.attributes.normal, size = [0.114, 0.118, 0.138];
  for (let i = 0; i < op.count; i++) {
    const from = Math.acos(clamp(op.getY(i), -1, 1)), across = Math.sin(from) || 1, x = op.getX(i) / across, z = op.getZ(i) / across, k = clamp((z - 0.2) / 0.5, 0, 1);
    const a = from * (1 - 0.23 * k * k * (3 - 2 * k)), v = [x * Math.sin(a), Math.cos(a), z * Math.sin(a)], n = v.map((q, j) => q / size[j]), l = Math.hypot(...n);
    op.setXYZ(i, v[0] * size[0], v[1] * size[1] + 1.7, v[2] * size[2] - 0.016);
    on.setXYZ(i, n[0] / l, n[1] / l, n[2] / l);
  }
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
    cap: join([crown, peak]),
    helmet: join([dome(0.109, 0.098, 0.13, 1.722, -0.012), brim]),
    crash: open,
    glasses: join([rim(-0.031), rim(0.031), new THREE.BoxGeometry(0.02, 0.0025, 0.0025).translate(0, 1.668, 0.097), temple(-1), temple(1)]),
    pack: backpack(),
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
      glasses: worn('glasses', 4, 0x141416, 0.3), pack: worn('pack', 2, 0xffffff, 0.85, { vertexColors: true }), phone: worn('phone', ARM(1) + 2, 0x111318, 0.25),
    };
    items.phone.position.set(-0.012, -0.07, 0.022);

    return { ...rig, shade, uniforms, items, walk: new Walk(rig), target: BONES.map(() => new THREE.Quaternion()), who: null, level: null, geo: null, w: 0, phase: 0, x: 0, z: 0 };
  }

  build() {
    // the lighter versions of them all first, so that people change over soon; then the detail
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
    const name = bodyFor(L), geo = this.built[name];
    if (!geo?.mid) return false;
    const A = this.actors[i], spec = BODIES[name], U = A.uniforms, woman = spec.woman, sari = name === 'wSkirt';
    if (A.who !== P) { A.who = P; A.fresh = true; }
    A.geo = geo;
    A.level = null;
    A.woman = woman;
    A.draped = L.skirt || L.coat;
    A.step = sari ? SARI_STEP : 1;

    U.uSkin.value.copy(L.skin);
    U.uHair.value.copy(P.hair);
    U.uTop.value.copy(L.top);
    U.uBottom.value.copy(L.legs);
    U.uDrape.value.copy(L.cloth || L.top);
    U.uEdge.value.copy(L.border);
    U.uShoe.value.copy(L.shoes);
    U.uApron.value.copy(L.apron || P.pants);
    if (woman) U.uWear.value.set(sari && chance(P, 2) < 0.4 ? 1 : 0, P.vest ? 1 : 0, P.apron ? 1 : 0, chance(P, 3) < (sari ? 0.6 : 0.25) ? 1 : 0);
    else U.uWear.value.set(L.beard ? 1 : chance(P, 1) < 0.5 ? 0.35 : 0, P.vest ? 1 : 0, P.apron ? 1 : 0, L.tash ? 1 : 0);
    U.uCut.value.set(sari ? 1 : 0, spec.shoes === 'sneaker' ? 1 : 0, L.print, name === 'mJacket' ? 1 : 0);
    U.uWoman.value = woman ? 1 : 0;
    const joins = seams(spec);
    U.uSeam.value.forEach((v, k) => v.fromArray(joins[k] || [0, 0, 0, 0]));
    U.uSleeve.value.set(sleeveLine(spec), topKind(spec));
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
    items.pack.scale.set(L.woman ? 0.82 : 1, 1, L.woman ? 0.87 : 1);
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
      if (stepped < 1) A.phase += stepped / (STRIDE * A.step * Math.hypot(e[8], e[9], e[10])); // the feet keep pace with the ground
      A.walk.pose(dt, A.phase, A.step, 0);
      const keep = 1 - A.w;
      hips.position.set(hips.position.x + (pose.shift - hips.position.x) * keep, hips.position.y + (0.955 - hips.position.y) * keep, 0);
      for (let k = 0; k < CLOTH; k++) bones[k].quaternion.slerp(A.target[k], keep);
      if (A.items.phone.visible || P.raised) for (const k of PHONE_ARM) bones[k].quaternion.copy(A.target[k]);
    } else {
      hips.position.set(pose.shift, 0.955, 0);
      for (let k = 0; k < CLOTH; k++) bones[k].quaternion.copy(A.target[k]);
    }
    if (A.draped) drape(bones, sat);

    // how much body this one gets, by how near the eye it is
    const far = camera ? Math.hypot(e[12] - camera.position.x, e[13] + 1 - camera.position.y, e[14] - camera.position.z) : 99;
    const most = LEAN.on ? 1 : 6;
    let level = !LEAN.on && far < 7 && this.count.full < 3 && A.geo.full ? 'full' : far < 14 * LEAN.reach && this.count.mid < most ? 'mid' : 'far';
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
