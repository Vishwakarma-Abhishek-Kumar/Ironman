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

/** [name, parent, x, y, z]: the middle of the body, then each arm, then each leg. */
export const BONES = [
  ['hips', -1, 0, 0.955, 0], ['spine', 0, 0, 1.07, -0.008], ['chest', 1, 0, 1.23, -0.012], ['neck', 2, 0, 1.475, -0.012], ['head', 3, 0, 1.575, -0.004],
  ...[-1, 1].flatMap((s, i) => ARM_JOINTS.map(([x, y, z], n) => [['upper', 'fore', 'hand'][n] + i, n ? 4 + i * 3 + n : 2, s * x, y, z])),
  ...[-1, 1].flatMap((s, i) => LEG_JOINTS.map(([x, y, z], n) => [['thigh', 'shin', 'foot', 'toe'][n] + i, n ? 10 + i * 4 + n : 0, s * x, y, z])),
];
export const ARM = (i) => 5 + i * 3; // upper arm, then forearm and hand
export const LEG = (i) => 11 + i * 4; // thigh, then shin, foot and toes

/** What a vertex is, so that the paint knows what to put on it. */
export const KIND = { skin: 1, hair: 2, jacket: 3, trousers: 4, shoe: 5, eye: 6, knit: 7, skirt: 8, coat: 9, farSkin: 10 };

/** Three men and three women. */
export const BODIES = {
  mJacket: { woman: false, top: 'jacket', legs: 'trousers', hair: 'short', shoes: 'sneaker' },
  wTop: { woman: true, top: 'sweater', legs: 'trousers', hair: 'long', shoes: 'sneaker' },
  mTee: { woman: false, top: 'tee', legs: 'trousers', hair: 'buzz', shoes: 'sneaker', bulk: 1.12 },
  wSkirt: { woman: true, top: 'blouse', legs: 'skirt', hair: 'bun', shoes: 'flat' },
  mCoat: { woman: false, top: 'coat', legs: 'trousers', hair: 'tousled', shoes: 'boot' },
  wCoat: { woman: true, top: 'coat', legs: 'trousers', hair: 'tail', shoes: 'boot' },
};

const TAILS = { true: 0.6, false: 0.64 }; // how far down a coat comes, on a woman and on a man
const SHORT_SLEEVE = 0.6; // of the way from shoulder to elbow
export const ARM_LINE = SHORT_SLEEVE + 0.015;

/**
 * Where garments meet: [height, what is above, what is below, how far either side to look].
 * Two meshed pieces meet in a zigzag; the paint goes by height instead, which is a clean line.
 * A reach below zero only paints downward: a shoe keeps its own shape above the line.
 */
export function seams(spec) {
  const top = KIND[spec.top === 'jacket' ? 'jacket' : spec.top === 'coat' ? 'coat' : 'knit'];
  if (spec.legs === 'skirt') return [[1.0, top, KIND.skirt, 0.06], [0.544, KIND.skirt, KIND.skin, 0.03], [0.074, KIND.skin, KIND.shoe, 0.03]];
  const feet = spec.shoes === 'boot' ? [0.204, KIND.trousers, KIND.shoe, -0.14] : [0.079, KIND.trousers, KIND.shoe, -0.03];
  const waist = spec.top === 'coat' ? [TAILS[spec.woman] - 0.006, KIND.coat, KIND.trousers, 0.035] : [0.972, top, KIND.trousers, 0.04];
  return [waist, feet];
}

/** Grid sizes in metres: for a face close to, for a few steps off, and for across the square. */
export const LEVELS = {
  full: { body: 0.013, head: 0.0044, hands: 0.0044 },
  mid: { body: 0.024, head: 0.0068, hands: 0.0075 },
  far: { body: 0.04, head: 0.0125, hands: 0.012, simple: true },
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

/** `bind`, where given, says which bones a point follows instead of going by the nearest shapes. */
function form(kind, lumps, meld = 0.012, bind = null) {
  for (const lump of lumps) Object.assign(lump, around(lump.parts.filter((p) => !p.cut).map((p) => p.f)));
  return { kind: KIND[kind], lumps, meld, bind, ...around(lumps) };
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

/** Cloth that hangs from the hips and is pushed about by the thighs, the more so the lower down. */
const drape = (top, length) => (x, y) => {
  const t = soft((top - y) / length) * 0.85, right = soft((x + 0.06) / 0.12);
  return [[0, 1 - t], [LEG(0), t * (1 - right)], [LEG(1), t * right]];
};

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
  const W = spec.woman, style = spec.top, bulk = spec.bulk || 1, coat = style === 'coat';
  const long = style !== 'tee' && style !== 'blouse', grow = coat ? 0.007 : 0;
  const thick = (W ? 0.93 : 1) * bulk;
  const creases = style === 'jacket' || coat ? 0.0034 : 0.002;
  const lumps = [{
    parts: torsoParts(W),
    fold: (x, y, z) => creases * Math.sin(y * 105 + Math.sin(x * 31 + z * 19) * 2.4) * near(y, 1.11, 0.1) - grow - (bulk - 1) * 0.04,
    clip: (x, y) => (coat ? 0.95 : 0.978) - y,
  }];
  const bare = [];
  SIDES.forEach((s, i) => {
    const [sh, el, wr] = ARM_JOINTS.map(([x, y, z]) => [s * x, y, z]);
    const shoulder = [add(egg([s * 0.172, 1.39, -0.016], [0.049 * thick + grow, 0.058 * thick + grow, 0.053 * thick + grow]), ARM(i), 0.035)];
    if (long) {
      const cuff = between(wr, el, 0.13);
      lumps.push({
        parts: [
          ...shoulder,
          add(rod([s * 0.176, 1.404, -0.016], el, 0.048 * thick + grow, 0.04 * thick + grow), ARM(i), 0.02),
          add(rod(el, cuff, 0.043 * thick + grow, 0.033 * thick + grow), ARM(i) + 1, 0.02),
          add(rod(cuff, between(wr, el, 0.02), 0.032 * thick + 0.002 + grow, 0.031 * thick + 0.002 + grow), ARM(i) + 1, 0.003),
        ],
        fold: (x, y, z) => 0.003 * Math.sin(y * 150 + z * 70 + x * 40) * near(y, el[1], 0.085),
      });
    } else { // a short sleeve, and the arm showing below it
      const dx = el[0] - sh[0], dy = el[1] - sh[1], long2 = Math.hypot(dx, dy);
      lumps.push({
        parts: [...shoulder, add(rod([s * 0.176, 1.404, -0.016], between(sh, el, SHORT_SLEEVE + 0.1), 0.05 * thick, 0.044 * thick), ARM(i), 0.02)],
        clip: (x, y) => ((x - sh[0]) * dx + (y - sh[1]) * dy) / long2 - SHORT_SLEEVE * long2,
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
  const open = (x, y, z) => (z > 0.005 ? 0.05 - Math.abs(x) : -1); // nothing across the throat
  if (style === 'jacket') lumps.push({ parts: [add(ring([0, 1.497, -0.014], 0.054 - narrow, 0.012, 0.42), 2, 0)], clip: open });
  if (coat) lumps.push({ parts: [add(ring([0, 1.497, -0.014], 0.058 - narrow, 0.016, 0.45), 2, 0)], clip: open });
  if (style === 'sweater') lumps.push({ parts: [add(ring([0, 1.49, -0.014], 0.05 - narrow, 0.009, 0.3), 2, 0)] });
  if (style === 'tee') lumps.push({ parts: [add(ring([0, 1.49, -0.014], 0.053, 0.0065, 0.4), 2, 0)] });

  if (coat) { // the tails, down to the knee
    const tail = W ? bell(-0.006, 1.06, TAILS.true, [0.174, 0.122], [0.212, 0.152]) : bell(-0.006, 1.06, TAILS.false, [0.176, 0.124], [0.198, 0.144]);
    lumps.push({ parts: [add(tail, 0, 0)], fold: (x, y, z) => 0.004 * Math.sin(Math.atan2(x, z) * 11) * near(y, 0.68, 0.3) });
  }
  const kind = style === 'jacket' ? 'jacket' : coat ? 'coat' : 'knit';
  const hang = drape(1.02, 0.45);
  const forms = [form(kind, lumps, 0.014, coat ? (x, y) => (y < 1.0 && Math.abs(x) < 0.24 ? hang(x, y) : null) : null)];
  if (bare.length) forms.push(form('skin', bare, 0.012));
  return forms;
}

/** Trousers, or a skirt with the legs below it. */
function bottom(spec) {
  const W = spec.woman, bulk = spec.bulk || 1, thick = (W ? 1.02 : 1) * (1 + (bulk - 1) * 0.5);
  if (spec.legs === 'skirt') {
    const cloth = form('skirt', [{
      parts: [add(bell(-0.004, 1.04, 0.55, [0.138, 0.1], [0.19, 0.15]), 0, 0)],
      fold: (x, y, z) => 0.0045 * Math.sin(Math.atan2(x, z) * 15) * clamp((0.95 - y) / 0.3, 0, 1),
    }], 0.012, drape(1.0, 0.42));
    const legs = SIDES.map((s, i) => {
      const [, knee] = LEG_JOINTS.map(([x, y, z]) => [s * x, y, z]);
      return {
        parts: [
          add(rod([s * 0.095, 0.68, 0.002], knee, 0.053, 0.044), LEG(i), 0.02),
          add(egg([s * 0.098, 0.505, 0.008], [0.044, 0.052, 0.045]), LEG(i) + 1, 0.022),
          add(rod(knee, [s * 0.102, 0.085, -0.004], 0.042, 0.027), LEG(i) + 1, 0.018),
          add(egg([s * 0.1, 0.38, -0.018], [0.045, 0.11, 0.047]), LEG(i) + 1, 0.035),
        ],
        clip: (x, y) => 0.06 - y,
      };
    });
    return [cloth, form('skin', legs, 0.012)];
  }
  const hips = {
    parts: [
      add(egg([0, 0.945, -0.006], W ? [0.15, 0.11, 0.098] : [0.143, 0.105, 0.096]), 0, 0.03),
      ...SIDES.map((s) => add(egg([s * 0.062, 0.905, -0.044], W ? [0.076, 0.092, 0.072] : [0.072, 0.086, 0.067]), 0, 0.035)),
    ],
    clip: (x, y) => y - 1.0,
  };
  const legs = SIDES.map((s, i) => {
    const [hip, knee] = LEG_JOINTS.map(([x, y, z]) => [s * x, y, z]);
    return {
      parts: [
        add(rod(hip, knee, 0.082 * thick, 0.055 * thick), LEG(i), 0.025),
        add(egg([s * 0.096, 0.755, 0.014], [0.062 * thick, 0.15, 0.062 * thick]), LEG(i), 0.035),
        add(egg([s * 0.098, 0.505, 0.01], [0.055 * thick, 0.062, 0.055 * thick]), LEG(i) + 1, 0.025),
        add(rod(knee, [s * 0.102, 0.1, -0.004], 0.055 * thick, 0.05 * thick), LEG(i) + 1, 0.02),
        add(egg([s * 0.1, 0.375, -0.016], [0.054 * thick, 0.115, 0.055 * thick]), LEG(i) + 1, 0.035),
      ],
      // behind the knee, and stacked over the shoe
      fold: (x, y, z) => 0.0028 * Math.sin(y * 140 + x * 60) * near(y, 0.5, 0.07) * (z < 0 ? 1 : 0.5) + 0.0034 * Math.sin(y * 165 + z * 45) * near(y, 0.125, 0.06),
      clip: (x, y) => Math.max(y - 1.0, 0.074 - y),
    };
  });
  return [form('trousers', [hips, ...legs], 0.016)];
}

function footwear(spec) {
  const flat = spec.shoes === 'flat', boot = spec.shoes === 'boot';
  const lumps = [];
  SIDES.forEach((s, i) => {
    const x = s * 0.103, k = flat ? 0.82 : 1;
    lumps.push({
      parts: [
        add(egg([x, 0.056 * k, -0.034], [0.047 * k, 0.044 * k, 0.05 * k]), LEG(i) + 2, 0.015),
        add(rod([x, 0.052 * k, -0.008], [x, 0.042 * k, 0.086], 0.045 * k, 0.039 * k), LEG(i) + 2, 0.02),
        add(egg([x, 0.037 * k, 0.124], [0.046 * k, 0.03 * k, 0.056]), LEG(i) + 3, 0.022),
        ...(flat ? [] : [add(rod([x, 0.07, -0.022], [x, 0.102, -0.01], 0.042, 0.04), LEG(i) + 2, 0.012)]),
        ...(boot ? [add(rod([x, 0.08, -0.012], [x, 0.19, -0.006], 0.053, 0.057), LEG(i) + 1, 0.014)] : []),
      ],
      clip: (px, y) => Math.max(0.022 - y, boot ? y - 0.2 : -1),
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
  buzz: [[0, 1.742], [0.55, 1.747], [0.9, 1.722], [1.1, 1.682], [1.36, 1.694], [1.72, 1.69], [2.0, 1.642], [2.4, 1.615], [PI, 1.606]],
  tousled: [[0, 1.728], [0.5, 1.73], [0.85, 1.708], [1.05, 1.648], [1.3, 1.644], [1.5, 1.664], [1.75, 1.642], [2.1, 1.6], [2.6, 1.57], [PI, 1.562]],
  long: [[0, 1.736], [0.45, 1.732], [0.75, 1.71], [0.95, 1.66], [1.1, 1.52], [1.4, 1.43], [1.9, 1.38], [PI, 1.37]],
  bun: [[0, 1.736], [0.45, 1.736], [0.8, 1.716], [1.0, 1.664], [1.2, 1.646], [1.36, 1.682], [1.72, 1.676], [2.0, 1.63], [2.4, 1.6], [PI, 1.595]],
};
HAIRLINES.tail = HAIRLINES.bun;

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
    tail: () => [...cap(0.001), add(rod([0, 1.715, -0.1], [0, 1.635, -0.14], 0.024, 0.033), 4, 0.014), add(rod([0, 1.635, -0.14], [0, 1.47, -0.128], 0.033, 0.01), 4, 0.02)],
  }[style]();
  const table = HAIRLINES[style];
  const waves = {
    short: (x, y, z) => 0.0021 * Math.sin(x * 330 + Math.sin(z * 55) * 2 + y * 60) * near(y, 1.77, 0.07) + 0.0014 * Math.sin(z * 340 + y * 120) * near(y, 1.67, 0.08),
    buzz: () => 0,
    tousled: (x, y, z) => 0.0042 * Math.sin(x * 170 + Math.sin(y * 90)) * Math.sin(y * 150 + z * 40) * Math.sin(z * 160 + x * 30),
    long: (x, y, z) => 0.0022 * Math.sin(Math.atan2(x, z) * 36 + y * 24 + Math.sin(y * 40)),
    bun: (x, y, z) => 0.0013 * Math.sin(x * 320 + y * 90),
    tail: (x, y, z) => 0.0015 * Math.sin(x * 320 + y * 90),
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
    ...SIDES.map((s) => add(rod([s * 0.047, 1.676, 0.059], [0, 1.679, 0.072], W ? 0.0082 : 0.01, W ? 0.0095 : 0.0115), 4, 0.016)),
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
      ...SIDES.map((s) => cut(egg([s * 0.031, 1.6632, 0.0872], [0.0176, 0.0112, 0.017]), 0.01)),
      ...both((s) => [
        add(rod([s * 0.0175, 1.6632, 0.0724], [s * 0.031, 1.6704, 0.0752], 0.003, 0.0036), 4, 0.004),
        add(rod([s * 0.031, 1.6704, 0.0752], [s * 0.0455, 1.6638, 0.0686], 0.0036, 0.003), 4, 0.004),
        add(rod([s * 0.0175, 1.6602, 0.0724], [s * 0.031, 1.6544, 0.0742], 0.0028, 0.0031), 4, 0.004),
        add(rod([s * 0.031, 1.6544, 0.0742], [s * 0.0455, 1.6608, 0.0684], 0.0031, 0.0028), 4, 0.004),
      ]),
      ...SIDES.map((s) => cut(egg([s * 0.031, 1.662, 0.0805], [0.0128, W ? 0.0046 : 0.0042, 0.012]), 0.0022)),
      ...SIDES.map((s) => cut(egg([s * 0.0066 * nose, 1.6205, 0.0925 - (W ? 0.002 : 0)], [0.0042 * nose, 0.0028 * nose, 0.0052 * nose]), 0.0025)),
      // lips and the line between them
      ...both((s) => [
        add(rod([s * 0.022, 1.6008, 0.0732], [s * 0.0065, 1.6052, 0.0828], 0.0028 * lip, 0.0042 * lip), 4, 0.006),
        add(rod([s * 0.019, 1.5975, 0.0736], [0, 1.5938, 0.0822], 0.0032 * lip, 0.0052 * lip), 4, 0.006),
      ]),
      add(egg([0, 1.6035, 0.0835], [0.0072, 0.0046, 0.0043]), 4, 0.004),
      cut(rod([-0.022, 1.5995, 0.086], [0.022, 1.5995, 0.086], 0.0013), 0.0025),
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

    weights.fill(0);
    const bound = own.bind?.(x, y, z);
    if (bound) {
      for (const [bone, w] of bound) weights[bone] = w;
    } else {
      const found = [];
      let least = Infinity;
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
    }
    const top4 = [...weights.keys()].filter((i) => weights[i] > 0).sort((i, j) => weights[j] - weights[i]).slice(0, 4);
    const sum = top4.reduce((t, i) => t + weights[i], 0);
    out.position.push(x, y, z);
    out.normal.push(nx, ny, nz);
    out.color.push(shade, shade, shade);
    out.kind.push(own.kind);
    out.line.push(style ? aboveHair(style, own.kind, x, y, z) : -1);
    for (let i = 0; i < 4; i++) {
      out.skinIndex.push(top4[i] ?? 0);
      out.skinWeight.push(i < top4.length ? weights[top4[i]] / sum : 0);
    }
  }
  for (const i of index) out.index.push(first + i);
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
  sculpt(out, [...top(spec), ...bottom(spec), footwear(spec)], [-0.48, -0.015, -0.19], [0.48, 1.56, 0.21], grid.body, 0.038);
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
