import * as THREE from 'three';

// People built from nothing but numbers. Each part is a field ("how far is this point from the
// surface?") made of tapered rods and egg shapes that melt into one another. The field is turned
// into a seamless mesh, tied to a skeleton by how near each bone's shapes are and shaded in its
// creases. No model or texture files. This half is plain arithmetic, so that it can run in a
// worker; human.js paints and rigs what comes out.
//
// A figure stands at the origin facing +z, feet on y = 0, arms a little out from its sides.
// s = -1 is the side at -x throughout.

export const ARM_JOINTS = [[0.183, 1.425, -0.015], [0.2916, 1.156, -0.012], [0.389, 0.915, 0.004]];
export const LEG_JOINTS = [[0.092, 0.925, 0], [0.098, 0.5, 0.006], [0.102, 0.085, -0.004], [0.104, 0.025, 0.115]];

/** [name, parent, x, y, z]: the middle of the body, then each arm, each leg, and what hangs from the waist. */
export const BONES = [
  ['hips', -1, 0, 0.955, 0], ['spine', 0, 0, 1.07, -0.008], ['chest', 1, 0, 1.23, -0.012], ['neck', 2, 0, 1.475, -0.012], ['head', 3, 0, 1.575, -0.004],
  ...[-1, 1].flatMap((s, i) => ARM_JOINTS.map(([x, y, z], n) => [['upper', 'fore', 'hand'][n] + i, n ? 4 + i * 3 + n : 2, s * x, y, z])),
  ...[-1, 1].flatMap((s, i) => LEG_JOINTS.map(([x, y, z], n) => [['thigh', 'shin', 'foot', 'toe'][n] + i, n ? 10 + i * 4 + n : 0, s * x, y, z])),
  // the front and the back of a sari's skirt or a long shirt: as far as the knee, then below it
  ['lapFront', 0, 0, 0.925, 0], ['lapBack', 0, 0, 0.925, 0], ['hemFront', 0, 0, 0.5, 0], ['hemBack', 0, 0, 0.5, 0],
];
export const ARM = (i) => 5 + i * 3; // upper arm, then forearm and hand
export const LEG = (i) => 11 + i * 4; // thigh, then shin, foot and toes
export const CLOTH = 19; // front and back above the knee, then front and back below it

/** What a vertex is, so that the paint knows what to put on it. */
export const KIND = { skin: 1, hair: 2, shirt: 3, trousers: 4, shoe: 5, eye: 6, knit: 7, cotton: 8, tunic: 9, farSkin: 10, drape: 11 };

/** Three men and three women: a shirt, a top, a tee, a sari, a kurta and a salwar kameez. */
export const BODIES = {
  mJacket: { woman: false, top: 'shirt', legs: 'trousers', hair: 'short', shoes: 'sneaker' },
  wTop: { woman: true, top: 'top', legs: 'trousers', hair: 'long', shoes: 'sneaker' },
  mTee: { woman: false, top: 'tee', legs: 'trousers', hair: 'buzz', shoes: 'sneaker', bulk: 1.12 },
  wSkirt: { woman: true, top: 'blouse', legs: 'sari', hair: 'bun', shoes: 'sandal' },
  mCoat: { woman: false, top: 'tunic', legs: 'loose', hair: 'tousled', shoes: 'sandal' },
  wCoat: { woman: true, top: 'tunic', legs: 'loose', hair: 'plait', shoes: 'sandal' },
  wHat: { woman: true, top: 'top', legs: 'trousers', hair: 'plait', shoes: 'sneaker' }, // under a helmet: long loose hair hung out of it in strips
};

const SHORT_SLEEVE = 0.6; // of the way from shoulder to elbow
export const ARM_LINE = SHORT_SLEEVE + 0.015;
/** Where the sleeves end: 1 is the elbow, 2 the wrist. */
const SLEEVES = { shirt: 0.74, top: 0.8, tee: SHORT_SLEEVE, blouse: SHORT_SLEEVE, tunic: 2 };
const sleeve = (spec) => (spec.top === 'tunic' && spec.woman ? 1.45 : SLEEVES[spec.top]);
/** The line the paint draws there, just past where the cloth is cut; 0 for sleeves to the wrist. */
export const sleeveLine = (spec) => (sleeve(spec) < 2 ? sleeve(spec) + ARM_LINE - SHORT_SLEEVE : 0);
/** What the upper half is made of. */
export const topKind = (spec) => KIND[spec.top === 'shirt' || spec.top === 'tunic' ? spec.top : 'knit'];

/**
 * Where garments meet: [height, what is above, what is below, how far either side to look].
 * Two meshed pieces meet in a zigzag; the paint goes by height instead, which is a clean line.
 * A reach below zero only paints downward: a shoe keeps its own shape above the line.
 */
export function seams(spec) {
  if (spec.legs === 'sari') return [];
  const legs = spec.legs === 'loose' ? KIND.cotton : KIND.trousers, feet = [0.079, legs, KIND.shoe, -0.03];
  return spec.top === 'tunic' ? [feet] : [[0.972, topKind(spec), legs, 0.04], feet];
}

// Cloth drawn across the chest: the paint and the shape both go by these lines, seen from the front.
// A sari's end passes under the right arm (at -x) and up over the left shoulder, between an upper and
// a lower edge [height at x = -0.15, rise per metre]; behind, it comes round from the left hip.
export const PALLU = { upper: [1.27, 1.0], lower: [0.99, 0.93], behind: [1.27, -0.8], outer: 0.17, knot: [0.105, 1.47] };
// a dupatta hangs in a curve from shoulder to shoulder: [lowest point, how it rises, half its width]
export const DUPATTA = [1.318, 6, 0.05];
export const BLOUSE = 1.142; // how far down a sari's blouse comes

const run = ([y, rise], x) => y + (x + 0.15) * rise;
/** How far inside that cloth a point of the chest or the back is; below zero, outside it. */
function wrapped(spec, x, y, z) {
  if (spec.top === 'blouse') {
    if (z < -0.01) return (run(PALLU.behind, x) - y) / 1.28;
    return Math.min((run(PALLU.upper, x) - y) / 1.41, (y - run(PALLU.lower, x)) / 1.37, PALLU.outer - x);
  }
  if (z < 0) return -1;
  const [low, rise, half] = DUPATTA;
  return half - Math.abs(y - low - rise * x * x) / Math.hypot(1, 2 * rise * x);
}

/** Grid sizes in metres: for a face close to, for a few steps off, and for across the square. */
export const LEVELS = {
  full: { body: 0.013, head: 0.0044, hands: 0.0044, cloth: 2 },
  mid: { body: 0.024, head: 0.0068, hands: 0.0075, cloth: 1 },
  far: { body: 0.04, head: 0.0125, hands: 0.012, cloth: 0, simple: true },
};

// ------------------------------------------------------------ shapes

const boxed = (f, min, max) => Object.assign(f, { min, max });
const clamp = THREE.MathUtils.clamp;
const soft = (t) => { const k = clamp(t, 0, 1); return k * k * (3 - 2 * k); };
const near = (v, mid, half) => Math.max(0, 1 - Math.abs(v - mid) / half);
const between = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

/** A rod from a to b, ra thick at one end and rb at the other, with rounded ends. */
function rod(a, b, ra, rb = ra) {
  const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2];
  const l2 = bx * bx + by * by + bz * bz, rr = ra - rb, a2 = l2 - rr * rr, il2 = 1 / l2, side = Math.sign(rr) * rr * rr, r = Math.max(ra, rb);
  return boxed((x, y, z) => {
    const px = x - a[0], py = y - a[1], pz = z - a[2], t = px * bx + py * by + pz * bz, u = t - l2;
    const wx = px * l2 - bx * t, wy = py * l2 - by * t, wz = pz * l2 - bz * t;
    const x2 = wx * wx + wy * wy + wz * wz, y2 = t * t * l2, z2 = u * u * l2, k = side * x2;
    if (Math.sign(u) * a2 * z2 > k) return Math.sqrt(x2 + z2) * il2 - rb;
    if (Math.sign(t) * a2 * y2 < k) return Math.sqrt(x2 + y2) * il2 - ra;
    return (Math.sqrt(x2 * a2 * il2) + t * rr) * il2 - ra;
  }, a.map((v, i) => Math.min(v, b[i]) - r), a.map((v, i) => Math.max(v, b[i]) + r));
}

/** An egg shape of the three half widths r about c. */
function egg(c, r) {
  return boxed((x, y, z) => {
    const px = (x - c[0]) / r[0], py = (y - c[1]) / r[1], pz = (z - c[2]) / r[2];
    const k0 = Math.sqrt(px * px + py * py + pz * pz), qx = px / r[0], qy = py / r[1], qz = pz / r[2];
    const k1 = Math.sqrt(qx * qx + qy * qy + qz * qz);
    return k1 > 1e-9 ? (k0 * (k0 - 1)) / k1 : -Math.min(...r);
  }, c.map((v, i) => v - r[i]), c.map((v, i) => v + r[i]));
}

/** A box with rounded edges, lying along the three axes given. */
function slab(c, axes, half, round) {
  const q = [0, 0, 0], reach = [0, 1, 2].map((i) => axes.reduce((sum, a, n) => sum + Math.abs(a[i]) * half[n], 0));
  return boxed((x, y, z) => {
    const px = x - c[0], py = y - c[1], pz = z - c[2];
    for (let n = 0; n < 3; n++) q[n] = Math.abs(px * axes[n][0] + py * axes[n][1] + pz * axes[n][2]) - half[n] + round;
    return Math.hypot(Math.max(q[0], 0), Math.max(q[1], 0), Math.max(q[2], 0)) + Math.min(Math.max(q[0], q[1], q[2]), 0) - round;
  }, c.map((v, i) => v - reach[i]), c.map((v, i) => v + reach[i]));
}

/** A collar: a ring about c, tipped so that it sits lower at the front. */
function ring(c, big, thick, tip) {
  const low = thick + Math.abs(tip) * big;
  return boxed((x, y, z) => {
    const dz = z - c[2];
    return Math.hypot(Math.hypot(x - c[0], dz) - big, y - (c[1] - tip * dz)) - thick;
  }, [c[0] - big - thick, c[1] - low, c[2] - big - thick], [c[0] + big + thick, c[1] + low, c[2] + big + thick]);
}

/** A bell from height y1 down to y0, its half widths [x, z] changing from `top` to `bottom`. */
function bell(cz, y1, y0, top, bottom) {
  const rx = Math.max(top[0], bottom[0]), rz = Math.max(top[1], bottom[1]);
  return boxed((x, y, z) => {
    const t = clamp((y1 - y) / (y1 - y0), 0, 1);
    const a = top[0] + (bottom[0] - top[0]) * t, b = top[1] + (bottom[1] - top[1]) * t;
    return Math.max((Math.hypot(x / a, (z - cz) / b) - 1) * Math.min(a, b), y - y1, y0 - y);
  }, [-rx, y0, cz - rz], [rx, y1, cz + rz]);
}

const smin = (a, b, k) => {
  if (k <= 0) return Math.min(a, b);
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
};
const smax = (a, b, k) => -smin(-a, -b, k);

/** A shape in a lump: the bone it follows, how softly it joins, and whether it is cut out. */
const add = (f, bone, k = 0.012) => ({ f, bone, k, cut: false });
const cut = (f, k = 0.008) => ({ f, bone: 0, k, cut: true });

/** How far outside a box a point is (never more than how far it is from what is in the box). */
function outside(box, x, y, z) {
  const { min, max } = box;
  let g = min[0] - x, v = x - max[0];
  if (v > g) g = v;
  if ((v = min[1] - y) > g) g = v;
  if ((v = y - max[1]) > g) g = v;
  if ((v = min[2] - z) > g) g = v;
  if ((v = z - max[2]) > g) g = v;
  return g;
}

function lumpAt(lump, x, y, z) {
  let d = 1;
  for (const p of lump.parts) {
    const gap = outside(p.f, x, y, z);
    if (p.cut) { if (gap < p.k - d) d = smax(d, -p.f(x, y, z), p.k); }
    else if (gap < d + p.k) d = smin(d, p.f(x, y, z), p.k);
  }
  if (lump.fold) d += lump.fold(x, y, z);
  return lump.clip ? Math.max(d, lump.clip(x, y, z)) : d;
}

const FAR = 0.05; // beyond this from a lump's box, the distance to the box is near enough

function formAt(form, x, y, z) {
  let d = 1;
  for (const lump of form.lumps) {
    const gap = outside(lump, x, y, z);
    if (gap > FAR) { if (gap < d) d = gap; }
    else if (gap < d + form.meld) d = smin(d, lumpAt(lump, x, y, z), form.meld);
  }
  return d;
}

/** The box round everything in a list of boxed things. */
const around = (list) => ({ min: [0, 1, 2].map((i) => Math.min(...list.map((o) => o.min[i]))), max: [0, 1, 2].map((i) => Math.max(...list.map((o) => o.max[i]))) });

function form(kind, lumps, meld = 0.012) {
  for (const lump of lumps) Object.assign(lump, around(lump.parts.filter((p) => !p.cut).map((p) => p.f)));
  return { kind: KIND[kind], lumps, meld, ...around(lumps) };
}

function fieldOf(forms, x, y, z) {
  let d = 1;
  for (const f of forms) {
    const gap = outside(f, x, y, z);
    if (gap > FAR) { if (gap < d) d = gap; }
    else if (gap < d) d = Math.min(d, formAt(f, x, y, z));
  }
  return d;
}

// ------------------------------------------------------------ clothes

const SIDES = [-1, 1];

const torsoParts = (W) => (W ? [
  add(egg([0, 1.29, -0.012], [0.132, 0.162, 0.089]), 2, 0.03),
  add(rod([-0.116, 1.394, -0.02], [0.116, 1.394, -0.02], 0.05), 2, 0.035),
  ...SIDES.map((s) => add(rod([0, 1.48, -0.022], [s * 0.14, 1.406, -0.022], 0.042, 0.038), 2, 0.035)),
  ...SIDES.map((s) => add(egg([s * 0.05, 1.3, 0.042], [0.056, 0.056, 0.05]), 2, 0.035)),
  add(egg([0, 1.3, -0.044], [0.115, 0.12, 0.056]), 2, 0.03),
  add(egg([0, 1.17, -0.002], [0.12, 0.14, 0.087]), 1, 0.05),
  add(egg([0, 1.02, -0.004], [0.152, 0.11, 0.108]), 0, 0.05),
] : [
  add(egg([0, 1.29, -0.012], [0.155, 0.17, 0.103]), 2, 0.03),
  add(rod([-0.132, 1.402, -0.02], [0.132, 1.402, -0.02], 0.06), 2, 0.035),
  ...SIDES.map((s) => add(rod([0, 1.492, -0.022], [s * 0.15, 1.412, -0.022], 0.05, 0.042), 2, 0.035)),
  ...SIDES.map((s) => add(egg([s * 0.062, 1.335, 0.022], [0.082, 0.07, 0.052]), 2, 0.045)),
  add(egg([0, 1.21, 0.0], [0.135, 0.13, 0.087]), 1, 0.05),
  ...SIDES.map((s) => add(rod([s * 0.07, 1.32, -0.014], [s * 0.074, 1.07, -0.006], 0.082), 1, 0.05)),
  add(egg([0, 1.3, -0.052], [0.138, 0.13, 0.062]), 2, 0.03),
  add(egg([0, 1.13, -0.004], [0.149, 0.14, 0.1]), 1, 0.05),
  add(egg([0, 1.02, -0.002], [0.152, 0.11, 0.107]), 0, 0.04),
]);

/** Everything above the waist, sleeves included. */
function top(spec) {
  const W = spec.woman, style = spec.top, bulk = spec.bulk || 1, tunic = style === 'tunic', draped = style === 'blouse' || (tunic && W);
  const end = sleeve(spec), grow = tunic ? 0.004 : style === 'shirt' ? 0.003 : 0;
  const thick = (W ? 0.93 : 1) * bulk, loose = tunic && !W ? 1.1 : 1;
  const lumps = [{
    parts: torsoParts(W),
    fold: (x, y, z) => (tunic ? 0.0006 : 0.0024) * Math.sin(y * 105 + Math.sin(x * 31 + z * 19) * 2.4) * near(y, 1.11, 0.1) - grow - (bulk - 1) * 0.04
      - (draped ? 0.009 * soft((wrapped(spec, x, y, z) + 0.003) / 0.012) : 0),
    clip: (x, y) => 0.978 - y,
  }];
  const bare = [];
  SIDES.forEach((s, i) => {
    const [sh, el, wr] = ARM_JOINTS.map(([x, y, z]) => [s * x, y, z]);
    const shoulder = [add(egg([s * 0.172, 1.39, -0.016], [0.049 * thick + grow, 0.058 * thick + grow, 0.053 * thick + grow]), ARM(i), 0.035)];
    if (end > 1) { // past the elbow
      const reach = Math.min(0.98, end - 1), cuff = between(el, wr, reach - 0.11), stop = between(el, wr, reach), tail = between(el, wr, Math.min(1, reach + 0.1));
      const dx = wr[0] - el[0], dy = wr[1] - el[1], long2 = Math.hypot(dx, dy);
      lumps.push({
        parts: [
          ...shoulder,
          add(rod([s * 0.176, 1.404, -0.016], el, 0.048 * thick * loose + grow, 0.041 * thick * loose + grow), ARM(i), 0.02),
          add(rod(el, cuff, 0.043 * thick * loose + grow, 0.036 * thick * loose + grow), ARM(i) + 1, 0.02),
          add(rod(cuff, end < 2 ? tail : stop, 0.036 * thick * loose + 0.001 + grow, 0.034 * thick * loose + 0.001 + grow), ARM(i) + 1, 0.003),
        ],
        fold: (x, y, z) => 0.003 * Math.sin(y * 150 + z * 70 + x * 40) * near(y, el[1], 0.085),
        clip: end < 2 ? (x, y) => ((x - el[0]) * dx + (y - el[1]) * dy) / long2 - (end - 1) * long2 : undefined,
      });
      if (end < 2) bare.push({ parts: [add(rod(between(el, wr, 0.25), wr, 0.034 * thick, 0.0225), ARM(i) + 1, 0.015)] });
    } else { // a short sleeve, and the arm showing below it
      const dx = el[0] - sh[0], dy = el[1] - sh[1], long2 = Math.hypot(dx, dy), wide = style === 'shirt' ? 1.1 : 1;
      lumps.push({
        parts: [...shoulder, add(rod([s * 0.176, 1.404, -0.016], between(sh, el, end + 0.1), 0.05 * thick, 0.044 * thick * wide), ARM(i), 0.02)],
        clip: (x, y) => ((x - sh[0]) * dx + (y - sh[1]) * dy) / long2 - end * long2,
      });
      bare.push({
        parts: [
          add(rod(between(sh, el, 0.35), el, 0.038 * thick, 0.031 * thick), ARM(i), 0.015),
          add(rod(el, between(el, wr, 0.3), 0.032 * thick, 0.034 * thick), ARM(i) + 1, 0.015),
          add(rod(between(el, wr, 0.3), wr, 0.034 * thick, 0.0225), ARM(i) + 1, 0.015),
        ],
      });
    }
  });

  const narrow = W ? 0.006 : 0;
  if (style === 'shirt') lumps.push({ parts: [add(ring([0, 1.495, -0.014], 0.054, 0.0105, 0.42), 2, 0)], clip: (x, y, z) => (z > 0.005 ? 0.02 - Math.abs(x) : -1) }); // nothing across the throat
  if (tunic && !W) lumps.push({ parts: [add(ring([0, 1.496, -0.014], 0.052, 0.0085, 0.36), 2, 0)] }); // a band standing round the neck
  if (style === 'top') lumps.push({ parts: [add(ring([0, 1.49, -0.014], 0.05 - narrow, 0.0065, 0.4), 2, 0)] });
  if (style === 'tee') lumps.push({ parts: [add(ring([0, 1.49, -0.014], 0.053, 0.0065, 0.4), 2, 0)] });

  const forms = [{ ...form('knit', lumps, 0.014), kind: topKind(spec) }];
  if (bare.length) forms.push(form('skin', bare, 0.012));
  return forms;
}

/** Trousers; loose cotton ones from where a long shirt hides them; or only the ankles, under a sari. */
function bottom(spec) {
  const W = spec.woman, bulk = spec.bulk || 1, loose = spec.legs === 'loose', sari = spec.legs === 'sari';
  const stub = (from) => form('skin', SIDES.map((s, i) => ({
    parts: [add(rod([s * 0.1, from, -0.002], [s * 0.102, 0.075, -0.006], W ? 0.032 : 0.036, W ? 0.028 : 0.032), LEG(i) + 1, 0.01)],
    clip: (x, y) => Math.max(y - from, 0.05 - y),
  })), 0);
  if (sari) return [stub(0.24)];
  const thick = (W ? 1.02 : 1) * (1 + (bulk - 1) * 0.5), hem = loose ? 0.088 : 0.074, high = loose ? 0.74 : 1.0;
  const hips = {
    parts: [
      add(egg([0, 0.945, -0.006], W ? [0.15, 0.11, 0.098] : [0.143, 0.105, 0.096]), 0, 0.03),
      ...SIDES.map((s) => add(egg([s * 0.062, 0.905, -0.044], W ? [0.076, 0.092, 0.072] : [0.072, 0.086, 0.067]), 0, 0.035)),
    ],
    clip: (x, y) => y - 1.0,
  };
  const knees = loose ? (W ? 0.071 : 0.069) : 0.055 * thick, ankle = loose ? (W ? 0.044 : 0.061) : 0.05 * thick; // a salwar is gathered in at the ankle
  const legs = SIDES.map((s, i) => {
    const [hip, knee] = LEG_JOINTS.map(([x, y, z]) => [s * x, y, z]);
    return {
      parts: [
        add(rod(hip, knee, 0.082 * thick, knees), LEG(i), 0.025),
        add(egg([s * 0.096, 0.755, 0.014], [0.062 * thick, 0.15, 0.062 * thick]), LEG(i), 0.035),
        add(egg([s * 0.098, 0.505, 0.01], [knees, 0.062, knees]), LEG(i) + 1, 0.025),
        add(rod(knee, [s * 0.102, 0.1, -0.004], knees, ankle), LEG(i) + 1, 0.02),
        add(egg([s * 0.1, 0.375, -0.016], [0.054 * thick, 0.115, 0.055 * thick]), LEG(i) + 1, 0.035),
      ],
      // behind the knee, and stacked over the shoe
      fold: (x, y, z) => 0.0028 * Math.sin(y * 140 + x * 60) * near(y, 0.5, 0.07) * (z < 0 ? 1 : 0.5) + (loose ? 0.0045 : 0.0034) * Math.sin(y * (loose ? 120 : 165) + z * 45) * near(y, loose ? 0.17 : 0.125, loose ? 0.09 : 0.06),
      clip: (x, y) => Math.max(y - high, hem - y),
    };
  });
  return loose ? [form('cotton', legs, 0.016), stub(0.16)] : [form('trousers', [hips, ...legs], 0.016)];
}

function footwear(spec) {
  const open = spec.shoes === 'sandal';
  const lumps = [];
  SIDES.forEach((s, i) => {
    const x = s * 0.103, k = !open ? 1 : spec.woman ? 0.84 : 0.94;
    lumps.push({
      parts: [
        add(egg([x, 0.056 * k, -0.034], [0.047 * k, 0.044 * k, 0.05 * k]), LEG(i) + 2, 0.015),
        add(rod([x, 0.052 * k, -0.008], [x, 0.042 * k, 0.086], 0.045 * k, 0.039 * k), LEG(i) + 2, 0.02),
        add(egg([x, 0.037 * k, 0.124], [0.046 * k, 0.03 * k, 0.056]), LEG(i) + 3, 0.022),
        ...(open ? [] : [add(rod([x, 0.07, -0.022], [x, 0.102, -0.01], 0.042, 0.04), LEG(i) + 2, 0.012)]),
      ],
      clip: (px, y) => 0.022 - y,
    });
    lumps.push({
      parts: [add(rod([x, 0.014, -0.038], [x, 0.014, 0.05], 0.049 * k, 0.05 * k), LEG(i) + 2, 0.02), add(rod([x, 0.014, 0.05], [x, 0.014, 0.126], 0.05 * k, 0.047 * k), LEG(i) + 3, 0.02)],
      clip: (px, y) => Math.max(y - 0.029, -y),
    });
  });
  return form('shoe', lumps, 0);
}

// ------------------------------------------------------------ head and hair

const PI = Math.PI;
/** How far down the hair comes, by the angle from the face. */
const HAIRLINES = {
  short: [[0, 1.733], [0.45, 1.737], [0.8, 1.72], [1.02, 1.66], [1.2, 1.652], [1.36, 1.686], [1.72, 1.682], [2.0, 1.632], [2.4, 1.6], [PI, 1.592]],
  buzz: [[0, 1.727], [0.28, 1.727], [0.55, 1.729], [0.8, 1.718], [0.98, 1.694], [1.1, 1.674], [1.36, 1.694], [1.72, 1.69], [2.0, 1.642], [2.4, 1.615], [PI, 1.606]],
  tousled: [[0, 1.728], [0.5, 1.73], [0.85, 1.708], [1.05, 1.648], [1.3, 1.644], [1.5, 1.664], [1.75, 1.642], [2.1, 1.6], [2.6, 1.57], [PI, 1.562]],
  long: [[0, 1.736], [0.45, 1.732], [0.75, 1.71], [0.95, 1.66], [1.1, 1.52], [1.4, 1.43], [1.9, 1.38], [PI, 1.37]],
  bun: [[0, 1.736], [0.45, 1.736], [0.8, 1.716], [1.0, 1.664], [1.2, 1.646], [1.36, 1.682], [1.72, 1.676], [2.0, 1.63], [2.4, 1.6], [PI, 1.595]],
};
HAIRLINES.plait = HAIRLINES.bun;

function lineAt(table, a) {
  let i = 0;
  while (i < table.length - 2 && table[i + 1][0] < a) i++;
  const [a0, y0] = table[i], [a1, y1] = table[i + 1];
  return y0 + (y1 - y0) * clamp((a - a0) / (a1 - a0), 0, 1);
}
const angle = (x, z) => Math.abs(Math.atan2(x, z + 0.008));

/** How far above the start of the hair a point of the head is: what the paint fades hair in by. */
function aboveHair(style, kind, x, y, z) {
  const a = angle(x, z);
  if (a < 1.1) return y - lineAt(HAIRLINES[style], a);
  return kind === KIND.hair ? 1 : y - lineAt(HAIRLINES.bun, a);
}

function hairForm(style) {
  const cap = (grow) => [
    add(egg([0, 1.689, -0.014], [0.0815 + grow, 0.094 + grow, 0.101 + grow]), 4, 0.01),
    add(egg([0, 1.66, -0.037], [0.0715 + grow, 0.077 + grow, 0.072 + grow]), 4, 0.015),
  ];
  const parts = {
    short: () => [...cap(0.002), add(egg([0.006, 1.748, 0.022], [0.06, 0.035, 0.068]), 4, 0.03)], // brushed up and over at the front
    buzz: () => cap(-0.0015),
    tousled: () => [...cap(0.006), add(egg([-0.006, 1.754, 0.014], [0.068, 0.04, 0.074]), 4, 0.03)],
    long: () => [
      ...cap(0.004),
      add(egg([0, 1.57, -0.066], [0.084, 0.13, 0.046]), 4, 0.03), add(egg([0, 1.46, -0.084], [0.102, 0.1, 0.038]), 2, 0.035),
      ...SIDES.flatMap((s) => [
        add(rod([s * 0.072, 1.69, -0.006], [s * 0.086, 1.55, -0.016], 0.022, 0.024), 4, 0.02),
        add(rod([s * 0.086, 1.55, -0.016], [s * 0.092, 1.43, 0.008], 0.024, 0.012), 2, 0.02),
      ]),
    ],
    bun: () => [...cap(0.001), add(egg([0, 1.652, -0.124], [0.048, 0.044, 0.04]), 4, 0.01)],
    plait: () => [...cap(0.001), add(egg([0, 1.632, -0.1], [0.04, 0.036, 0.03]), 4, 0.02)], // gathered at the nape; braid() makes the rest
  }[style]();
  const table = HAIRLINES[style];
  const waves = {
    short: (x, y, z) => 0.0021 * Math.sin(x * 330 + Math.sin(z * 55) * 2 + y * 60) * near(y, 1.77, 0.07) + 0.0014 * Math.sin(z * 340 + y * 120) * near(y, 1.67, 0.08),
    buzz: () => 0,
    tousled: (x, y, z) => 0.0042 * Math.sin(x * 170 + Math.sin(y * 90)) * Math.sin(y * 150 + z * 40) * Math.sin(z * 160 + x * 30),
    long: (x, y, z) => 0.0022 * Math.sin(Math.atan2(x, z) * 36 + y * 24 + Math.sin(y * 40)),
    bun: (x, y, z) => 0.0013 * Math.sin(x * 320 + y * 90),
    plait: (x, y, z) => 0.0015 * Math.sin(x * 320 + y * 90),
  }[style];
  return form('hair', [{
    parts,
    // thinning into the skin at the hairline, so that there is no step there
    fold: (x, y, z) => waves(x, y, z) + 0.012 * clamp((lineAt(table, angle(x, z)) + 0.02 - y) / 0.02, 0, 1),
    clip: (x, y, z) => lineAt(table, angle(x, z)) - 0.006 - y,
  }]);
}

function head(spec, simple) {
  const W = spec.woman, both = (make) => SIDES.flatMap(make);
  const nose = W ? 0.86 : 1, lip = W ? 1.16 : 1, chin = W ? 1.583 : 1.579;
  const parts = [
    add(egg([0, 1.685, -0.012], [0.076, 0.089, 0.095]), 4, 0.02),
    add(egg([0, 1.662, -0.034], [0.068, 0.075, 0.068]), 4, 0.02),
    add(egg([0, 1.64, 0.016], [W ? 0.061 : 0.063, 0.082, 0.066]), 4, 0.025),
    ...SIDES.map((s) => add(rod([s * (W ? 0.048 : 0.054), 1.622, -0.004], [s * (W ? 0.014 : 0.019), chin, 0.056], W ? 0.0155 : 0.018, W ? 0.012 : 0.015), 4, 0.022)),
    add(egg([0, chin, 0.062], W ? [0.019, 0.016, 0.017] : [0.026, 0.019, 0.019]), 4, 0.016),
    ...SIDES.map((s) => add(egg([s * 0.043, W ? 1.643 : 1.641, 0.044], [0.022, 0.018, 0.02]), 4, 0.02)),
    ...SIDES.map((s) => add(rod([s * 0.047, 1.681, 0.057], [0, 1.683, 0.07], W ? 0.0078 : 0.0095, W ? 0.009 : 0.011), 4, 0.018)),
    add(egg([0, 1.603, 0.061], [0.028, 0.025, 0.022]), 4, 0.018),
    // nose
    add(rod([0, 1.669, 0.072], [0, 1.634, 0.093 - (W ? 0.002 : 0)], 0.0062 * nose, 0.0088 * nose), 4, 0.01),
    add(egg([0, 1.63, 0.094 - (W ? 0.002 : 0)], [0.0106 * nose, 0.0098 * nose, 0.0102 * nose]), 4, 0.008),
    ...SIDES.map((s) => add(egg([s * 0.0103 * nose, 1.6265, 0.0862], [0.0074 * nose, 0.0066 * nose, 0.008 * nose]), 4, 0.007)),
    // ears
    ...SIDES.map((s) => add(egg([s * 0.076, 1.649, -0.012], [0.0088, W ? 0.025 : 0.027, 0.0168]), 4, 0.007)),
  ];
  if (!simple) {
    parts.push(
      // eyes: hollows first, then the lids that close over the balls set in them
      ...SIDES.map((s) => cut(egg([s * 0.031, 1.6636, 0.0892], [0.018, 0.0112, 0.0155]), 0.012)),
      ...both((s) => [
        add(rod([s * 0.0175, 1.6632, 0.0724], [s * 0.031, 1.6704, 0.0752], 0.003, 0.0036), 4, 0.004),
        add(rod([s * 0.031, 1.6704, 0.0752], [s * 0.0455, 1.6638, 0.0686], 0.0036, 0.003), 4, 0.004),
        add(rod([s * 0.0175, 1.6602, 0.0724], [s * 0.031, 1.6546, 0.0738], 0.0024, 0.0027), 4, 0.008),
        add(rod([s * 0.031, 1.6546, 0.0738], [s * 0.0455, 1.6608, 0.0682], 0.0027, 0.0024), 4, 0.008),
      ]),
      ...SIDES.map((s) => cut(egg([s * 0.031, 1.662, 0.0805], [0.0128, W ? 0.0046 : 0.0042, 0.012]), 0.0022)),
      ...SIDES.map((s) => cut(egg([s * 0.0066 * nose, 1.6205, 0.0925 - (W ? 0.002 : 0)], [0.0042 * nose, 0.0028 * nose, 0.0052 * nose]), 0.0025)),
      // lips and the line between them
      ...both((s) => [
        add(rod([s * 0.0225, 1.6043, 0.0722], [s * 0.0065, 1.6058, 0.0822], 0.0024 * lip, 0.0036 * lip), 4, 0.007),
        add(rod([s * 0.0195, 1.5996, 0.0726], [0, 1.5944, 0.0816], 0.0028 * lip, 0.0046 * lip), 4, 0.007),
      ]),
      add(egg([0, 1.6042, 0.0828], [0.0072, 0.0042, 0.004]), 4, 0.004),
      // turned up at the ends: a face at rest, but a friendly one
      ...SIDES.map((s) => cut(rod([0, 1.5994, 0.0868], [s * 0.019, 1.6012, 0.0815], 0.0007), 0.0025)),
      ...SIDES.map((s) => cut(egg([s * 0.0845, 1.652, -0.008], [0.005, 0.016, 0.009]), 0.004)),
    );
  }
  const neck = { parts: [add(rod([0, 1.45, -0.018], [0, 1.6, -0.01], W ? 0.044 : 0.052, W ? 0.041 : 0.047), 3, 0.01)] };
  return [form(simple ? 'farSkin' : 'skin', [{ parts }, neck], 0.022), hairForm(spec.hair)];
}

/** One relaxed hand hanging by the thigh: a palm, a thumb and four fingers a little curled. */
function hand(i, spec, simple) {
  const s = i ? 1 : -1, small = spec.woman ? 0.9 : 1;
  const wrist = new THREE.Vector3(...ARM_JOINTS[2]).multiply(new THREE.Vector3(s, 1, 1));
  const down = new THREE.Vector3(s * 0.36, -0.93, 0.04).normalize();
  const palm = new THREE.Vector3(-s, 0, 0).addScaledVector(down, s * down.x).normalize(); // out of the palm
  const front = new THREE.Vector3(0, 0, 1).addScaledVector(down, -down.z).addScaledVector(palm, -palm.z).normalize(); // to the thumb
  const at = (d, f, p) => wrist.clone().addScaledVector(down, d * small).addScaledVector(front, f * small).addScaledVector(palm, p * small).toArray();
  const bone = ARM(i) + 2, axes = [down.toArray(), front.toArray(), palm.toArray()];
  const parts = [add(rod(at(-0.03, 0, 0), at(0.02, 0, 0), 0.025 * small, 0.024 * small), ARM(i) + 1, 0.012)];
  if (simple) { // too small to count fingers: a paddle and a thumb
    parts.push(add(slab(at(0.08, -0.002, 0.004), axes, [0.078 * small, 0.037 * small, 0.014 * small], 0.012), bone, 0.016));
    parts.push(add(rod(at(0.022, 0.022, 0.002), at(0.08, 0.052, 0.01), 0.016 * small, 0.01 * small), bone, 0.012));
  } else {
    parts.push(
      add(slab(at(0.05, -0.001, 0), axes, [0.045 * small, 0.04 * small, 0.0135 * small], 0.012 * small), bone, 0.016),
      add(rod(at(0.022, 0.022, 0.002), at(0.058, 0.047, 0.006), 0.0165 * small, 0.012 * small), bone, 0.012),
      add(rod(at(0.058, 0.047, 0.006), at(0.086, 0.054, 0.012), 0.012 * small, 0.0088 * small), bone, 0.003),
    );
    const fingers = [[0.0325, 0.072, 0.0095], [0.0108, 0.08, 0.0096], [-0.0108, 0.075, 0.0092], [-0.0318, 0.06, 0.0084]];
    for (const [off, long, thick] of fingers) {
      let d = 0.084, p = 0, bend = 0.08, from = at(d, off, 0), r = thick * small;
      [0.46, 0.31, 0.23].forEach((share, n) => {
        bend += [0.1, 0.24, 0.22][n];
        d += Math.cos(bend) * long * share;
        p += Math.sin(bend) * long * share;
        const to = at(d, off * (1 + n * 0.05), p), tip = r * 0.91;
        parts.push(add(rod(from, to, r, tip), bone, n ? 0.0025 : 0.006));
        from = to;
        r = tip;
      });
    }
  }
  const middle = at(0.075, 0.004, 0);
  return { forms: [form('skin', [{ parts }])], lo: [middle[0] - 0.085, middle[1] - 0.115, middle[2] - 0.075], hi: [middle[0] + 0.085, middle[1] + 0.13, middle[2] + 0.075] };
}

// ------------------------------------------------------------ field to mesh

/** Surface nets: a vertex in every cell the surface crosses, a face across every edge it passes. */
function netted(field, lo, hi, h) {
  const n = [0, 1, 2].map((i) => Math.ceil((hi[i] - lo[i]) / h) + 1), [nx, ny, nz] = n;
  const val = new Float32Array(nx * ny * nz), B = 5;
  for (let bk = 0; bk < nz; bk += B) {
    for (let bj = 0; bj < ny; bj += B) {
      for (let bi = 0; bi < nx; bi += B) {
        // blocks well away from the surface are not looked at point by point
        const d = field(lo[0] + (bi + 2) * h, lo[1] + (bj + 2) * h, lo[2] + (bk + 2) * h), close = Math.abs(d) < B * h * 0.9 + 0.004;
        for (let k = bk; k < Math.min(nz, bk + B); k++) {
          for (let j = bj; j < Math.min(ny, bj + B); j++) {
            for (let i = bi; i < Math.min(nx, bi + B); i++) val[i + nx * (j + ny * k)] = close ? field(lo[0] + i * h, lo[1] + j * h, lo[2] + k * h) : d;
          }
        }
      }
    }
  }
  const points = [], index = [], cell = new Int32Array(nx * ny * nz).fill(-1), corner = new Float64Array(8);
  const edges = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  for (let k = 0; k + 1 < nz; k++) {
    for (let j = 0; j + 1 < ny; j++) {
      for (let i = 0; i + 1 < nx; i++) {
        let inside = 0;
        for (let c = 0; c < 8; c++) {
          corner[c] = val[i + (c & 1) + nx * (j + ((c >> 1) & 1) + ny * (k + (c >> 2)))];
          if (corner[c] < 0) inside++;
        }
        if (inside === 0 || inside === 8) continue;
        let x = 0, y = 0, z = 0, count = 0;
        for (const [a, b] of edges) {
          if (corner[a] < 0 === corner[b] < 0) continue;
          const t = corner[a] / (corner[a] - corner[b]);
          x += (a & 1) + t * ((b & 1) - (a & 1));
          y += ((a >> 1) & 1) + t * (((b >> 1) & 1) - ((a >> 1) & 1));
          z += (a >> 2) + t * ((b >> 2) - (a >> 2));
          count++;
        }
        cell[i + nx * (j + ny * k)] = points.length;
        points.push([lo[0] + (i + x / count) * h, lo[1] + (j + y / count) * h, lo[2] + (k + z / count) * h]);
      }
    }
  }
  const step = [1, nx, nx * ny];
  const gap = (a, b) => Math.hypot(points[a][0] - points[b][0], points[a][1] - points[b][1], points[a][2] - points[b][2]);
  for (let k = 0; k < nz; k++) {
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        const at = i + nx * (j + ny * k), here = val[at] < 0;
        for (let axis = 0; axis < 3; axis++) {
          const u = (axis + 1) % 3, v = (axis + 2) % 3, p = [i, j, k];
          if (p[axis] + 1 >= n[axis] || !p[u] || !p[v] || p[u] + 1 >= n[u] || p[v] + 1 >= n[v]) continue;
          if (here === val[at + step[axis]] < 0) continue;
          const q = [cell[at - step[u] - step[v]], cell[at - step[v]], cell[at], cell[at - step[u]]];
          if (q.includes(-1)) continue;
          if (!here) q.reverse();
          const [a, b, c, d] = q;
          if (gap(a, c) <= gap(b, d)) index.push(a, b, c, a, c, d);
          else index.push(a, b, d, b, c, d);
        }
      }
    }
  }
  return { points, index };
}

/** How much each bone moves a point, by how near that bone's shapes are. */
function weigh(own, x, y, z, blend, weights) {
  const found = [];
  let least = Infinity;
  weights.fill(0);
  for (const lump of own.lumps) {
    for (const part of lump.parts) {
      if (part.cut) continue;
      const d = part.f(x, y, z);
      found.push([d, part.bone]);
      if (d < least) least = d;
    }
  }
  for (const [d, bone] of found) {
    const w = Math.max(0, 1 - (d - least) / blend);
    weights[bone] = Math.max(weights[bone], w * w);
  }
  return weights;
}

/** The four bones that matter most to a point, their shares adding up to one. */
function follow(out, weights) {
  const top4 = [...weights.keys()].filter((i) => weights[i] > 0).sort((i, j) => weights[j] - weights[i]).slice(0, 4);
  const sum = top4.reduce((t, i) => t + weights[i], 0);
  for (let i = 0; i < 4; i++) {
    out.skinIndex.push(top4[i] ?? 0);
    out.skinWeight.push(i < top4.length ? weights[top4[i]] / sum : 0);
  }
}

/** Meshes some forms together and hands each vertex its normal, shade, paint and bones. */
function sculpt(out, forms, lo, hi, h, blend, creased = 0.62, style = null) {
  const field = (x, y, z) => fieldOf(forms, x, y, z);
  const { points, index } = netted(field, lo, hi, h);
  const first = out.position.length / 3, e = h * 0.3, weights = new Float32Array(BONES.length);
  for (const p of points) {
    let [x, y, z] = p;
    // the slope, read at four corners, and one step along it onto the surface
    const a = field(x + e, y - e, z - e), b = field(x - e, y - e, z + e), c = field(x - e, y + e, z - e), g = field(x + e, y + e, z + e);
    let nx = a - b - c + g, ny = -a - b + c + g, nz = -a + b - c + g;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    const off = clamp((a + b + c + g) / 4, -h, h);
    x -= nx * off; y -= ny * off; z -= nz * off;
    let own = forms[0], best = Infinity;
    for (const f of forms) {
      if (outside(f, x, y, z) > 0.012) continue;
      const d = formAt(f, x, y, z);
      if (d < best) { best = d; own = f; }
    }
    let shut = 0; // how much the surface round about closes it in: armpits, creases, between fingers
    for (const [out2, w] of [[0.006, 0.25], [0.018, 0.35], [0.042, 0.4]]) shut += w * clamp((out2 - field(x + nx * out2, y + ny * out2, z + nz * out2)) / out2, 0, 1);
    const shade = 1 - creased * shut;

    follow(out, weigh(own, x, y, z, blend, weights));
    out.position.push(x, y, z);
    out.normal.push(nx, ny, nz);
    out.color.push(shade, shade, shade);
    out.kind.push(own.kind);
    out.line.push(style ? aboveHair(style, own.kind, x, y, z) : -1);
  }
  for (const i of index) out.index.push(first + i);
}

// ------------------------------------------------------------ cloth too thin to sculpt

/**
 * A surface laid out point by point. Rows run downwards and each goes from the front round towards +x,
 * which faces it outwards; `round` joins the ends of a row up. weights(x, y, z) says which bones a
 * point follows, shade(r, c) darkens folds and line(r, c) is what the paint measures borders by.
 * From row `lined` on, the wrong side of the cloth is there as well.
 */
function lay(out, kind, rows, { round = false, weights, shade = () => 1, line = () => 1, lined = Infinity }) {
  const R = rows.length, C = rows[0].length, faces = round ? C : C - 1, normals = new Float32Array(R * C * 3);
  const quad = (r, c) => [r * C + c, (r + 1) * C + c, (r + 1) * C + ((c + 1) % C), r * C + ((c + 1) % C)];
  for (let r = 0; r + 1 < R; r++) {
    for (let c = 0; c < faces; c++) {
      const d = (c + 1) % C, a = rows[r][c], b = rows[r + 1][c], e = rows[r + 1][d], f = rows[r][d];
      const u = [0, 1, 2].map((i) => e[i] - a[i]), v = [0, 1, 2].map((i) => f[i] - b[i]);
      const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      for (const k of quad(r, c)) for (let i = 0; i < 3; i++) normals[k * 3 + i] += n[i];
    }
  }
  for (const side of lined < R ? [1, -1] : [1]) {
    const from = side < 0 ? lined : 0, first = out.position.length / 3 - from * C;
    for (let r = from; r < R; r++) {
      for (let c = 0; c < C; c++) {
        const k = (r * C + c) * 3, l = (Math.hypot(normals[k], normals[k + 1], normals[k + 2]) || 1) * side, [x, y, z] = rows[r][c], tone = shade(r, c) * (side < 0 ? 0.62 : 1);
        out.position.push(x, y, z);
        out.normal.push(normals[k] / l, normals[k + 1] / l, normals[k + 2] / l);
        out.color.push(tone, tone, tone);
        out.kind.push(kind);
        out.line.push(line(r, c));
        follow(out, weights(x, y, z));
      }
    }
    for (let r = from; r + 1 < R; r++) {
      for (let c = 0; c < faces; c++) {
        const [i, j, k, l] = quad(r, c).map((v) => first + v);
        if (side > 0) out.index.push(i, j, k, i, k, l); else out.index.push(i, k, j, i, l, k);
      }
    }
  }
}

/** What hangs from the waist: height, half its width, how far it reaches forward and back. */
const HANGS = {
  sari: [[1.05, 0.14, 0.108, 0.108], [1.0, 0.156, 0.118, 0.122], [0.93, 0.17, 0.126, 0.138], [0.85, 0.175, 0.13, 0.141], [0.7, 0.172, 0.134, 0.136], [0.5, 0.168, 0.138, 0.134], [0.3, 0.174, 0.15, 0.142], [0.066, 0.19, 0.17, 0.158]],
  kurta: [[1.1, 0.158, 0.116, 0.114], [1.0, 0.17, 0.124, 0.124], [0.9, 0.18, 0.13, 0.138], [0.75, 0.186, 0.136, 0.141], [0.555, 0.194, 0.146, 0.148]],
  kameez: [[1.1, 0.126, 0.098, 0.098], [1.0, 0.16, 0.116, 0.12], [0.9, 0.18, 0.131, 0.14], [0.75, 0.192, 0.141, 0.146], [0.55, 0.21, 0.158, 0.16]],
};
const ROWS = {
  sari: [[1.054, 1.046, 0.98, 0.87, 0.68, 0.55, 0.45, 0.26, 0.066], [1.054, 1.046, 0.99, 0.93, 0.86, 0.76, 0.65, 0.56, 0.5, 0.44, 0.34, 0.2, 0.066],
    [1.054, 1.047, 1.03, 1.0, 0.96, 0.92, 0.87, 0.81, 0.74, 0.67, 0.61, 0.56, 0.53, 0.5, 0.47, 0.44, 0.39, 0.32, 0.24, 0.16, 0.11, 0.066]],
  tunic: [[1.1, 1.05, 0.97, 0.85, 0.555], [1.1, 1.07, 1.02, 0.97, 0.92, 0.86, 0.77, 0.66, 0.555], [1.1, 1.08, 1.05, 1.02, 0.99, 0.96, 0.92, 0.88, 0.83, 0.77, 0.71, 0.65, 0.6, 0.555]],
};
const ellipse = (table, y) => {
  let i = 0;
  while (i + 2 < table.length && table[i + 1][0] > y) i++;
  const a = table[i], b = table[i + 1], k = soft((a[0] - y) / (a[0] - b[0])) * 0.3 + clamp((a[0] - y) / (a[0] - b[0]), 0, 1) * 0.7;
  return a.slice(1).map((v, n) => v + (b[n + 1] - v) * k);
};

/** Sari, kurta or kameez: everything that hangs free of the body, laid over the figure `forms` make. */
function clothes(out, spec, forms, detail) {
  const sari = spec.legs === 'sari', name = sari ? 'sari' : spec.woman ? 'kameez' : 'kurta', table = HANGS[name], body = forms[0], trunk = body.lumps[0];
  const spare = new Float32Array(BONES.length);
  // like the body as far as the hips, then swung by the front and back cloth bones
  const weights = (x, y, z) => {
    const w = weigh(body, x, y, z, 0.038, spare), low = soft((1.0 - y) / 0.17), ahead = low * soft(0.5 + (z + 0.004) / 0.17), behind = low - ahead, knee = soft((0.58 - y) / 0.16);
    for (let i = 0; i < CLOTH; i++) w[i] *= 1 - low;
    w[CLOTH] = ahead * (1 - knee); w[CLOTH + 1] = behind * (1 - knee); w[CLOTH + 2] = ahead * knee; w[CLOTH + 3] = behind * knee;
    return w;
  };

  // the skirt, pleated in front where a sari is tucked in, or the long shirt
  const angles = [];
  const [pleats, others] = sari ? [[4, 12], [10, 16], [18, 26]][detail] : [[0, 12], [0, 22], [0, 36]][detail], fan = sari ? 0.62 : 0;
  for (let i = 0; i < pleats; i++) angles.push(-fan + (2 * fan * i) / pleats);
  for (let i = 0; i < others; i++) angles.push(fan + ((Math.PI * 2 - 2 * fan) * (i + (pleats ? 0 : 0.5)) / others));
  const heights = ROWS[sari ? 'sari' : 'tunic'][detail], deep = [];
  const rows = heights.map((y, r) => {
    const [rx, fore, aft] = ellipse(table, y);
    return angles.map((a, c) => {
      const s = Math.sin(a), k = Math.cos(a), hang = clamp((1.02 - y) / 0.5, 0, 1);
      let far = 1 / Math.hypot(s / rx, k / (k > 0 ? fore : aft));
      if (y > 0.985) { // against the body: the first row just under its surface, the rest a little off it
        let d = 0.3;
        for (let n = 0; n < 24; n++) d -= lumpAt(trunk, s * d, y, k * d - 0.006);
        const snug = d + (r ? (sari ? 0.009 : 0.004) : -0.004);
        far = r ? Math.max(snug, snug + (far - snug) * soft(((sari ? 1.05 : 1.09) - y) / 0.1)) : snug;
      }
      const pleat = c < pleats && detail ? (c % 2 ? 1 : -1) * Math.min(1, (1.05 - y) / 0.08) : 0;
      const fold = pleat || detail === 0 ? 0 : hang * Math.sin(a * (sari ? 9 : 7) + (sari ? y * 7 : Math.sin(y * 5)) + 0.6);
      (deep[r] ??= [])[c] = pleat || fold;
      far += pleat * (0.004 + 0.004 * hang) + fold * (sari ? 0.0045 : 0.006);
      return [s * far, y, k * far - 0.006];
    });
  });
  const kind = sari ? KIND.cotton : KIND.tunic, last = rows[rows.length - 1];
  lay(out, kind, rows, { round: true, weights, shade: (r, c) => (r ? 0.9 : 0.8) + 0.1 * (deep[r][c] || 0) });
  // closed at the bottom, in the dark, so that nobody sees through it from below
  lay(out, kind, [last, last.map(([x, y, z]) => [x * 0.05, y + 0.015, z * 0.05])], { round: true, weights, shade: () => 0.32 });

  if (!spec.woman) return;
  // the end of the sari over the left shoulder, or the two ends of a dupatta, falling down the back
  const [cols, from] = [[3, 2], [5, 4], [9, 5]][detail];
  const tops = [[0.03, -0.045], [0.03, -0.01, -0.05], [0.035, 0.015, -0.01, -0.035, -0.06]][detail]; // over the shoulder, front to back
  const falls = (end) => [[1.36, 1.2, 1.0, 0.8], [1.39, 1.3, 1.18, 1.06, 0.95, 0.82, 0.7], [1.405, 1.36, 1.3, 1.23, 1.16, 1.09, 1.02, 0.96, 0.9, 0.83, 0.76, 0.69]][detail].filter((y) => y > end + 0.1).concat(end + 0.07, end);
  const solid = (x, y, z) => formAt(body, x, y, z);
  const sheet = (edges, end) => {
    const hung = [], ys = falls(end), count = tops.length + ys.length, side = (c) => { const u = c / (cols - 1); return cols > 3 ? (u < 0.5 ? u ** 1.35 * 1.275 : 1 - (1 - u) ** 1.35 * 1.275) : u; };
    const lines = [];
    for (let r = 0; r < count; r++) {
      const over = r < tops.length, y = over ? 1.44 : ys[r - tops.length], [x1, x0] = edges(y), row = [];
      for (let c = 0; c < cols; c++) {
        const x = x1 + (x0 - x1) * side(c), lift = r ? 0.0075 + 0.011 * soft((1.12 - y) / 0.08) : 0.001, // clear of the waistband
           ripple = detail ? 0.0045 * Math.sin(side(c) * 15 + 1) * Math.min(1, 0.4 + r * 0.12) : 0;
        if (over) {
          let h = 1.6;
          for (let n = 0; n < 24; n++) h -= solid(x, h, tops[r]) - lift - ripple - (r ? 0.004 : 0);
          row.push([x, h, tops[r]]);
        } else {
          let z = -0.34;
          for (let n = 0; n < 24 && z < -0.03; n++) z += solid(x, Math.max(y, 0.99), z) - lift;
          if (y < 1.05) { const [rx, , aft] = ellipse(table, y); z = Math.min(z, -0.006 - aft * Math.sqrt(Math.max(0, 1 - (x / rx) ** 2)) - 0.017); }
          row.push([x, y, z - ripple - 0.004]);
        }
        (lines[r] ??= [])[c] = Math.min(Math.abs(x1 - x), Math.abs(x - x0), over ? 1 : (y - end) * 0.36);
      }
      // past the side of the body the cloth stays level with what lies on it, and it hangs from the shoulder blades
      if (!over) for (let c = cols - 1; c >= 0; c--) {
        if (row[c][2] > -0.05 && c + 1 < cols) row[c][2] = row[c + 1][2];
        if (r > tops.length) row[c][2] = Math.min(row[c][2], hung[r - 1][c][2] + 0.12 * (hung[r - 1][c][1] - row[c][1]));
      }
      hung.push(row);
    }
    lay(out, KIND.drape, hung, { weights, line: (r, c) => lines[r][c], shade: (r, c) => (detail ? 0.93 + 0.07 * Math.sin(side(c) * 15 + 1) : 0.95), lined: from });
  };
  const wide = (at) => (y) => at.reduce((e, [h, a, b], i) => { if (!i || y >= at[i - 1][0]) return e; const [h0, a0, b0] = at[i - 1], k = clamp((h0 - y) / (h0 - h), 0, 1); return [a0 + (a - a0) * k, b0 + (b - b0) * k]; }, at[0].slice(1));
  if (sari) sheet(wide([[1.44, 0.17, 0.046], [1.3, 0.17, 0.015], [1.05, 0.165, -0.04], [0.62, 0.18, -0.06]]), 0.62);
  else {
    sheet(wide([[1.44, 0.172, 0.098], [1.2, 0.16, 0.066], [0.84, 0.17, 0.065]]), 0.84);
    sheet(wide([[1.44, -0.098, -0.172], [1.2, -0.066, -0.16], [0.78, -0.065, -0.17]]), 0.78);
  }
}

/** The plait of someone with long hair tied back, lying down the spine. */
function braid(out, forms, detail) {
  const [seg, turns] = [[4, 6], [6, 12], [8, 22]][detail], spare = new Float32Array(BONES.length), rows = [];
  for (let r = 0; r <= turns; r++) {
    const t = r / turns, y = 1.655 - 0.475 * t, twist = Math.sin(t * 34), size = (0.021 - 0.009 * t) * (r === turns ? 0.25 : 1) * (detail ? 1 + 0.16 * Math.abs(twist) : 1);
    let z = -0.3;
    for (let n = 0; n < 24 && z < -0.05; n++) z += formAt(forms[0], 0, y, z) - 0.004;
    z = Math.min(z, -0.092 - 0.02 * soft((y - 1.54) / 0.1)) - size * 0.9;
    rows.push(Array.from({ length: seg }, (_, c) => { const a = (c / seg) * Math.PI * 2; return [Math.sin(a) * size * 1.25 + (detail ? 0.004 * twist : 0), y, z + Math.cos(a) * size]; }));
  }
  const weights = (x, y) => { const head = soft((y - 1.4) / 0.2); spare.fill(0); spare[4] = head; spare[2] = 1 - head; return spare; };
  lay(out, KIND.hair, rows, { round: true, weights, shade: (r) => (detail ? 0.72 + 0.28 * Math.abs(Math.sin((r / turns) * 34)) : 0.9) });
}

/** Eyeballs: the coloured ring and the dark centre are rows of the ball itself, so their edges are clean. */
function eyes(out) {
  for (const s of SIDES) {
    const g = new THREE.SphereGeometry(0.012, 16, 22).rotateX(Math.PI / 2);
    const p = g.attributes.position, n = g.attributes.normal, first = out.position.length / 3;
    for (let i = 0; i < p.count; i++) {
      const off = Math.acos(clamp(n.getZ(i), -1, 1));
      const colour = off < 0.19 ? [0.004, 0.003, 0.003] : off < 0.5 ? [0.075, 0.037, 0.016] : off < 0.58 ? [0.03, 0.018, 0.012] : [0.34, 0.3, 0.28];
      out.position.push(p.getX(i) + s * 0.031, p.getY(i) + 1.662, p.getZ(i) + 0.065);
      out.normal.push(n.getX(i), n.getY(i), n.getZ(i));
      out.color.push(...colour);
      out.kind.push(KIND.eye);
      out.line.push(-1);
      out.skinIndex.push(4, 0, 0, 0);
      out.skinWeight.push(1, 0, 0, 0);
    }
    for (const i of g.index.array) out.index.push(first + i);
    g.dispose();
  }
}

function level(spec, grid) {
  const out = { position: [], normal: [], color: [], kind: [], line: [], skinIndex: [], skinWeight: [], index: [] };
  const upper = top(spec);
  sculpt(out, [...upper, ...bottom(spec), footwear(spec)], [-0.48, -0.015, -0.19], [0.48, 1.56, 0.21], grid.body, 0.038);
  if (spec.legs !== 'trousers') clothes(out, spec, upper, grid.cloth);
  if (spec.hair === 'plait') braid(out, upper, grid.cloth);
  sculpt(out, head(spec, grid.simple), [-0.13, spec.hair === 'long' ? 1.35 : 1.43, -0.18], [0.13, 1.815, 0.125], grid.head, 0.028, 0.45, spec.hair);
  for (let i = 0; i < 2; i++) {
    const h = hand(i, spec, grid.simple);
    sculpt(out, h.forms, h.lo, h.hi, grid.hands, 0.012);
  }
  if (!grid.simple) eyes(out);
  return {
    position: new Float32Array(out.position), normal: new Float32Array(out.normal), color: new Float32Array(out.color),
    kind: new Float32Array(out.kind), line: new Float32Array(out.line),
    skinIndex: new Uint16Array(out.skinIndex), skinWeight: new Float32Array(out.skinWeight), index: new Uint32Array(out.index),
  };
}

/** One body at the levels of detail asked for, as plain arrays. */
export function buildBody(name, keys = Object.keys(LEVELS)) {
  return Object.fromEntries(keys.map((key) => [key, level(BODIES[name], LEVELS[key])]));
}
