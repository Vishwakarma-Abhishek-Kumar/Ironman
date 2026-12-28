import * as THREE from 'three';

// River country boat and river ferry; fishing boat, sea ferry and container ship at sea. Modelled in code, facing +Z.

// ------------------------------------------------------------------
// Boats
// ------------------------------------------------------------------
/** A hull lofted through cross-sections [z, half width at deck, deck height]. */
function hull(sections, keel = 0.55) {
  const points = sections.map(([z, w, h]) => [[-w, h, z], [-w * keel, -0.5, z], [w * keel, -0.5, z], [w, h, z]]);
  const v = [];
  const quad = (a, b, c, d) => v.push(...a, ...b, ...c, ...a, ...c, ...d);
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i], b = points[i + 1];
    for (let k = 0; k < 4; k++) {
      const panel = [a[k], b[k], b[(k + 1) % 4], a[(k + 1) % 4]];
      // a side that narrows is skewed: both are split so that they sag inwards, and never bulge through the planking
      if (k === (b[3][0] < a[3][0] ? 0 : 2)) panel.push(panel.shift());
      quad(...panel);
    }
  }
  for (const end of [points[0], points[points.length - 1]]) quad(...end);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((v.length / 3) * 2), 2));
  g.computeVertexNormals();
  return g;
}

// Strokes on a grid one letter high, [advance, line, ...] with each line as x, y, x, y. The boats share one plain
// material without a texture, so their names are cut out as thin strips instead. Hindi hangs from its headline at y = 1.
const LETTERS = {
  R: [0.84, [0, 0, 0, 1, 0.42, 1, 0.6, 0.86, 0.6, 0.66, 0.42, 0.52, 0, 0.52], [0.32, 0.52, 0.64, 0]],
  I: [0.22, [0, 0, 0, 1]],
  V: [0.86, [0, 1, 0.32, 0, 0.64, 1]],
  E: [0.76, [0.54, 1, 0, 1, 0, 0, 0.54, 0], [0, 0.52, 0.45, 0.52]],
  F: [0.74, [0.54, 1, 0, 1, 0, 0], [0, 0.52, 0.45, 0.52]],
  Y: [0.86, [0, 1, 0.32, 0.48, 0.64, 1], [0.32, 0.48, 0.32, 0]],
  न: [0.85, [0.68, 1, 0.68, 0], [0.68, 0.6, 0.12, 0.6, 0.16, 0.46, 0.28, 0.44]],
  द: [0.82, [0.54, 1, 0.54, 0.64, 0.26, 0.62, 0.08, 0.46, 0.08, 0.26, 0.24, 0.12, 0.46, 0.14, 0.58, 0.34], [0.46, 0.14, 0.66, -0.06]],
  'ी': [0.3, [0.1, 0, 0.1, 1, 0, 1.28, -0.2, 1.42, -0.4, 1.34, -0.44, 1.14, -0.34, 1]],
  स: [1, [0.34, 1, 0.45, 0.76, 0.38, 0.56, 0.2, 0.5], [0.1, 0.62, 0.28, 0.27, 0.6, 0.02], [0.24, 0.5, 0.84, 0.5], [0.84, 1, 0.84, 0]],
  'े': [0, [-0.16, 1, -0.38, 1.34, -0.62, 1.4]],
  व: [0.74, [0.6, 1, 0.6, 0], [0.6, 0.66, 0.4, 0.74, 0.17, 0.66, 0.07, 0.45, 0.17, 0.24, 0.4, 0.16, 0.6, 0.26]],
  'ा': [0.3, [0.14, 1, 0.14, 0]],
  ज: [1.06, [0.9, 1, 0.9, 0], [0.9, 0.66, 0.44, 0.66], [0.44, 0.66, 0.68, 0.47, 0.66, 0.26, 0.48, 0.16, 0.27, 0.28, 0.1, 0.72]],
  ल: [0.9, [0.75, 1, 0.75, 0], [0.44, 0.03, 0.15, 0.22, 0.06, 0.5, 0.16, 0.73, 0.34, 0.73, 0.42, 0.5], [0.42, 0.6, 0.54, 0.74, 0.75, 0.68]],
};

// Half a roof's outline from the eave up to the crown: walls and roof in one, a hood on posts, an awning.
const VAULT = [[1, 0], [1.02, 0.38], [0.82, 0.74], [0.42, 0.95], [0, 1]], HOOD = [[1, 0], [0.8, 0.58], [0.42, 0.9], [0, 1]], AWNING = [[1, 0], [0.55, 0.72], [0, 1]];

/** Gathers painted faces into one mesh. They show on one side only, and what is never seen is left out. */
class Paintwork {
  constructor() { this.at = []; this.facing = []; this.paint = []; }

  /** A convex face turned towards `out` (or as wound), in one colour or one per corner. `soft` normals, one per corner, make it look rounded. */
  face(hex, out, corners, soft) {
    const n = new THREE.Vector3(), colors = [hex].flat().map((c) => new THREE.Color(c));
    corners.forEach(([x, y, z], i) => {
      const [u, v, w] = corners[(i + 1) % corners.length];
      n.x += (y - v) * (z + w); n.y += (z - w) * (x + u); n.z += (x - u) * (y + v);
    });
    const flip = out && n.x * out[0] + n.y * out[1] + n.z * out[2] < 0;
    n.normalize().multiplyScalar(flip ? -1 : 1);
    for (let i = 1; i < corners.length - 1; i++) {
      for (const k of flip ? [0, i + 1, i] : [0, i, i + 1]) {
        this.at.push(...corners[k]);
        this.facing.push(...(soft ? soft[k] : n));
        this.paint.push(...colors[k % colors.length]);
      }
    }
  }

  /** Cloth: the same face seen from both sides. */
  cloth(hex, corners) {
    this.face(hex, null, corners);
    this.face(hex, null, [...corners].reverse());
  }

  /** An upright panel in the plane x = at or z = at, whichever `out` looks along; u is its middle, y its foot. */
  panel(hex, out, at, u, y, w, h) {
    this.face(hex, out, [[-1, 0], [1, 0], [1, 1], [-1, 1]].map(([s, t]) => (out[0] ? [at, y + t * h, u + (s * w) / 2] : [u + (s * w) / 2, y + t * h, at])));
  }

  walls(hex, w, h, d, x, y, z) {
    for (const s of [-1, 1]) {
      this.panel(hex, [s, 0, 0], x + (s * w) / 2, z, y, d, h);
      this.panel(hex, [0, 0, s], z + (s * d) / 2, x, y, w, h);
    }
  }

  /** A box standing at height y, without its underside unless that can be seen. */
  box(hex, w, h, d, x, y, z, under) {
    this.walls(hex, w, h, d, x, y, z);
    for (const s of under ? [1, -1] : [1]) this.face(hex, [0, s, 0], [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, k]) => [x + (i * w) / 2, s > 0 ? y + h : y, z + (k * d) / 2]));
  }

  /** A round bar from a to b, three-sided but shaded round. */
  pole(hex, a, b, r, tip = r) {
    const along = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
    const u = new THREE.Vector3(0, 0, 1).cross(along);
    if (u.lengthSq() < 0.01) u.set(1, 0, 0);
    const v = along.clone().cross(u.normalize());
    const spokes = [0, 1, 2].map((k) => u.clone().multiplyScalar(Math.cos(k * 2.0944)).addScaledVector(v, Math.sin(k * 2.0944)).toArray());
    const rim = (p, size, s) => p.map((c, k) => c + s[k] * size);
    spokes.forEach((s, k) => {
      const t = spokes[(k + 1) % 3];
      this.face(hex, s.map((c, j) => c + t[j]), [rim(a, r, s), rim(a, r, t), rim(b, tip, t), rim(b, tip, s)], [s, t, t, s]);
    });
  }

  /** A lifebuoy or a tyre hung flat against a side, in alternate colours. */
  ring(hexes, side, x, y, z, r) {
    const at = (k, size) => [x, y + Math.sin((k * Math.PI) / 3) * size, z + Math.cos((k * Math.PI) / 3) * size];
    for (let k = 0; k < 6; k++) this.face(hexes[k % hexes.length], [side, 0, 0], [at(k, r), at(k + 1, r), at(k + 1, r * 0.55), at(k, r * 0.55)]);
  }

  /** A soft heap, as of nets, in folds of two colours. */
  heap(hexes, x, y, z, w, h, d) {
    const n = 8, at = (k, size, up) => [x + Math.cos((k * Math.PI) / 4) * w * size, y + up * h, z + Math.sin((k * Math.PI) / 4) * d * size];
    for (let k = 0; k < n; k++) {
      const hex = hexes[k % 2], out = [Math.cos(((k + 0.5) * Math.PI) / 4), 0.5, Math.sin(((k + 0.5) * Math.PI) / 4)];
      const up = 0.5 + (k % 2) * 0.16, next = 0.66 - (k % 2) * 0.16;
      this.face(hex, out, [at(k, 1, 0), at(k + 1, 1, 0), at(k + 1, 0.66, next), at(k, 0.66, up)]);
      this.face(hex, [0, 1, 0], [at(k, 0.66, up), at(k + 1, 0.66, next), [x, y + h, z]]);
    }
  }

  /** A net float: the upper half of a ball. */
  float(hex, x, y, z, r) {
    const at = [[1, 0, 0], [0, 0, 1], [-1, 0, 0], [0, 0, -1]], top = [0, 1, 0];
    at.forEach((a, k) => {
      const soft = [a, at[(k + 1) % 4], top];
      this.face(hex, [a[0] + soft[1][0], 1, a[2] + soft[1][2]], soft.map((s) => [x + s[0] * r, y + s[1] * r, z + s[2] * r]), soft);
    });
  }

  /** The outline of a roof w wide each side of the middle, from eave to eave: [x, y] points. */
  static bend(half, w, y, h) {
    return [...half.map(([a, b]) => [-a, b]), ...half.slice(0, -1).reverse()].map(([a, b]) => [a * w, y + b * h]);
  }

  /** A roof bent along `line` and running from z0 to z1, painted by tone(row, strip), with an inside if given its colour. */
  roof(line, z0, z1, rows, tone, inside) {
    const lean = line.map((_, i) => {
      const [a, b] = [line[Math.max(0, i - 1)], line[Math.min(line.length - 1, i + 1)]], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      return [(a[1] - b[1]) / l, (b[0] - a[0]) / l, 0];
    });
    for (let i = 0; i < line.length - 1; i++) {
      const [a, b] = [line[i], line[i + 1]], out = [lean[i][0] + lean[i + 1][0], lean[i][1] + lean[i + 1][1], 0];
      const strip = (from, to) => [[...a, from], [...b, from], [...b, to], [...a, to]];
      for (let r = 0; r < rows; r++) {
        this.face(tone(r, i), out, strip(z0 + ((z1 - z0) * r) / rows, z0 + ((z1 - z0) * (r + 1)) / rows), [lean[i], lean[i + 1], lean[i + 1], lean[i]]);
      }
      if (inside) this.face(inside, out.map((c) => -c), strip(z0, z1));
    }
  }

  /** A striped awning with a valance along both eaves. */
  awning(w, y, h, z0, z1, stripes, colours) {
    this.roof(Paintwork.bend(AWNING, w, y, h), z0, z1, stripes, (r) => colours[r % 2], 0x4d5a63);
    const d = (z1 - z0) / stripes;
    for (let r = 0; r < stripes; r++) {
      for (const s of [-1, 1]) this.cloth(colours[r % 2], [[s * w, y, z0 + r * d], [s * w, y, z0 + (r + 1) * d], [s * w, y - 0.26, z0 + (r + 0.8) * d], [s * w, y - 0.26, z0 + (r + 0.2) * d]]);
    }
  }

  /**
   * Planking just outside a hull in bands [from, to, colour], measured up from the waterline: 1 is the deck and 2 the
   * top of the bulwark, which stands `rise` above the deck at each section. A gap between bands shows the hull's own paint.
   */
  clad(sections, keel, bands, rise) {
    const end = sections.length - 1;
    const at = (i, t, s) => {
      const [z, w, h] = sections[i], deck = h + 0.05, y = t > 1 ? deck + (t - 1) * rise[i] : t * deck;
      return [s * (w * (keel + ((1 - keel) * (Math.min(y, h) + 0.5)) / (h + 0.5)) + 0.07), y, z + (i === 0 ? -0.05 : i === end ? 0.05 : 0)];
    };
    for (const [t0, t1, hex] of bands) {
      // stained by the water lower down
      const [foot, head] = [t0, t1].map((t) => new THREE.Color(hex).multiplyScalar(0.68 + 0.32 * Math.min(1, Math.max(0, t)))), tones = [foot, foot, head, head];
      const side = (i, s, a, b) => [at(i, a, s), at(i + 1, a, s), at(i + 1, b, s), at(i, b, s)], across = (i, a, b) => [at(i, a, -1), at(i, a, 1), at(i, b, 1), at(i, b, -1)];
      for (let i = 0; i < end; i++) for (const s of [-1, 1]) this.face(tones, [s, 0, 0], side(i, s, t0, Math.min(t1, 1)));
      for (const [i, out] of [[0, -1], [end, 1]]) this.face(tones, [0, 0, out], across(i, t0, Math.min(t1, 1)));
      if (t1 < 2) continue;
      // the bulwark stands upright on the flared side, seen from without and from the deck
      for (let i = 0; i < end; i++) if (rise[i] || rise[i + 1]) for (const s of [-1, 1]) for (const out of [s, -s]) this.face(hex, [out, 0, 0], side(i, s, 1, 2));
      for (const [i, out] of [[0, -1], [end, 1]]) if (rise[i]) this.face(hex, [0, 0, out], across(i, 1, 2));
    }
  }

  /** Deck planks over the top of the hull, out to the planking. */
  deck(hex, sections) {
    sections.slice(1).forEach(([z1, w1, h1], i) => {
      const [z, w, h] = sections[i], a = w + 0.07, b = w1 + 0.07, aft = i ? z : z - 0.05;
      this.face(hex, [0, 1, 0], [[-a, h + 0.05, aft], [a, h + 0.05, aft], [b, h1 + 0.05, z1], [-b, h1 + 0.05, z1]]);
    });
  }

  /** A cabin on the deck at y: painted waist, pale top with panes in front and at the sides, a door aft, a roof hanging over. */
  cabin({ w, d, y, z, waist, h, low, high, roof, front, side, door = true }) {
    this.walls(low, w, waist, d, 0, y, z);
    this.walls(high, w, h - waist, d, 0, y + waist, z);
    const tall = (h - waist) * 0.66, foot = y + waist + 0.12;
    for (let k = 0; k < front; k++) this.panel(GLASS, [0, 0, 1], z + d / 2 + 0.05, w * ((k + 0.5) / front - 0.5), foot, (w / front) * 0.8, tall);
    for (const s of [-1, 1]) for (let k = 0; k < side; k++) this.panel(GLASS, [s, 0, 0], s * (w / 2 + 0.05), z + d * ((k + 0.5) / side - 0.5), foot, (d / side) * 0.72, tall);
    if (door) this.panel(TIMBER, [0, 0, -1], z - d / 2 - 0.05, w * 0.2, y + 0.1, 0.8, h * 0.82);
    if (roof) this.box(roof, w + 0.5, 0.16, d + 0.6, 0, y + h, z, true);
  }

  /** Words painted along a side, on a board or a wall at x: Hindi and then English, the middle of the line at z. */
  sign(hex, side, x, y, z, size, words) {
    const lines = [];
    let pen = 0;
    for (const word of words) {
      const hindi = word.codePointAt(0) > 0x900, start = pen, k = hindi ? size : size * 0.92;
      for (const letter of word) {
        const [advance, ...strokes] = LETTERS[letter];
        for (const s of strokes) lines.push(Array.from({ length: s.length / 2 }, (_, i) => [pen + s[i * 2] * k, y + s[i * 2 + 1] * k]));
        pen += advance * k;
      }
      if (hindi) lines.push([[start - size * 0.05, y + size], [pen, y + size]]);
      pen += size * 0.42;
    }
    const middle = (pen - size * 0.42) / 2, thick = size * 0.07;
    for (const line of lines) {
      // each corner is mitred, so that a bent stroke stays one unbroken strip
      const edge = line.map(([u, v], i) => {
        const turn = (a, b) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(a[1] - b[1]) / l, (b[0] - a[0]) / l]; };
        const p = turn(line[Math.max(0, i - 1)], line[Math.max(1, i)]), q = turn(line[Math.min(line.length - 2, i)], line[Math.min(line.length - 1, i + 1)]);
        const m = Math.min(1.6, 2 / Math.max(0.1, (p[0] + q[0]) ** 2 + (p[1] + q[1]) ** 2)) * thick;
        return [1, -1].map((s) => [x, v + s * (p[1] + q[1]) * m, z - side * (u + s * (p[0] + q[0]) * m - middle)]);
      });
      for (let i = 0; i < edge.length - 1; i++) this.face(hex, [side, 0, 0], [edge[i][0], edge[i][1], edge[i + 1][1], edge[i + 1][0]]);
    }
  }

  geometry() {
    const g = new THREE.BufferGeometry();
    for (const [name, list] of [['position', this.at], ['normal', this.facing], ['color', this.paint]]) g.setAttribute(name, new THREE.Float32BufferAttribute(list, 3));
    return g;
  }
}

// Paint that has stood in the sun: nothing paler than old cream, or it glows.
const CREAM = 0xb9b1a0, BLUE = 0x1f5078, NAVY = 0x18324a, RED = 0x8c3428, GREEN = 0x2c6448, YELLOW = 0xa8720c, OXIDE = 0x5f2920;
const GLASS = 0x17242c, TIMBER = 0x5b3d27, PLANK = 0x84664a, TAR = 0x2b221c, IRON = 0x5d6468, DARK = 0x24262a, ORANGE = 0xa8481a, ROPE = 0x8a7350;

/** A long tarred country boat under stepped roofs of woven bamboo, with a hood on posts for the helmsman. */
function countryBoat(sections, keel) {
  const g = new Paintwork(), mats = [[0x957341, 0x7c5d32], [0x89683a, 0x71542c]], LINING = 0x4a3520;
  // mats lapped one over the next: each darkens towards the edge that lies under its neighbour
  const weave = (r, i) => { const [light, dark] = mats[(r + i) % 2]; return [light, light, dark, dark]; };
  g.clad(sections, keel, [[-0.3, 0.45, TAR], [0.45, 2, TIMBER]], [0, 0, 0, 0.1, 0.75]);
  g.deck(PLANK, sections);
  const low = Paintwork.bend(VAULT, 2.3, 1.2, 2), high = Paintwork.bend(VAULT, 2.42, 1.2, 2.4);
  g.roof(low, -6.9, -3.6, 2, weave);
  g.roof(high, -3.6, 1.2, 3, weave);
  g.roof(Paintwork.bend(HOOD, 2.25, 2.7, 1.15), 0.8, 4.7, 2, weave, LINING);
  for (let i = 0; i < low.length - 1; i++) g.face(LINING, [0, 0, -1], [[...low[i], -3.6], [...low[i + 1], -3.6], [...high[i + 1], -3.6], [...high[i], -3.6]]);
  for (const [line, z, out] of [[low, -6.9, -1], [high, 1.2, 1]]) {
    g.face(0x86683c, [0, 0, out], line.map(([x, y]) => [x, y, z]));
    g.panel(TAR, [0, 0, out], z + out * 0.05, 0, 1.25, 1.1, 1.65);
  }
  // windows, each under a mat propped open on a stick
  for (const s of [-1, 1]) for (const [z, x] of [[-5.2, 2.33], [-2.3, 2.45], [-0.2, 2.45]]) {
    g.panel(TAR, [s, 0, 0], s * (x + 0.04), z, 1.42, 1.3, 0.62);
    g.cloth(0x89683a, [[s * x, 2.12, z - 0.75], [s * x, 2.12, z + 0.75], [s * (x + 0.45), 1.86, z + 0.75], [s * (x + 0.45), 1.86, z - 0.75]]);
  }
  for (const s of [-1, 1]) g.pole(ROPE, [s * 1.98, 1.2, 4.5], [s * 1.98, 3, 4.5], 0.07);
  g.box(TIMBER, 2.6, 0.42, 0.55, 0, 1.25, 2.5); // bench
  // the stem sweeps up and back
  g.pole(TAR, [0, 1.3, 8.55], [0, 2.4, 8.68], 0.17, 0.14);
  g.pole(TAR, [0, 2.4, 8.68], [0, 3.0, 8.35], 0.14, 0.05);
  g.pole(ROPE, [0, 1.2, -7.3], [0, 3.95, -7.3], 0.05);
  g.cloth(BLUE, [[0, 3.9, -7.35], [0, 3.35, -7.35], [0, 3.6, -8.4]]);
  return g.geometry();
}

/** A wooden fishing boat in bright bands with a high prow, wheelhouse aft, nets and floats on the foredeck. */
function fishingBoat(sections, keel) {
  const g = new Paintwork(), NET = [0x24564f, 0x1a423f], TWINE = [0x35536b, 0x274056];
  g.clad(sections, keel, [[-0.3, 0.24, OXIDE], [0.24, 0.57, BLUE], [0.62, 0.8, YELLOW], [0.8, 2, GREEN]], [0.35, 0.3, 0.45, 0.8, 1.25]);
  g.deck(PLANK, sections);
  g.pole(RED, [0, 0.2, 9.3], [0, 3.85, 9.3], 0.16);
  g.cabin({ w: 2.9, d: 2.9, y: 1.35, z: -4.4, waist: 0.95, h: 2.2, low: BLUE, high: CREAM, roof: RED, front: 3, side: 2 });
  // mast, a boom with a net furled along it and another half hoisted, and the gallows at the stern
  g.pole(IRON, [0, 1.35, -2.6], [0, 5.5, -2.6], 0.08);
  g.pole(IRON, [0, 2.6, -2.6], [0, 4.5, 3.4], 0.07);
  g.pole(NET[0], [0, 2.85, -1.4], [0, 4.2, 2.9], 0.12, 0.24);
  g.pole(ROPE, [0, 4.35, 3], [0.55, 2.7, 2.6], 0.035);
  for (const s of [-1, 1]) g.pole(IRON, [s * 2.1, 1.3, -8.1], [s * 1.7, 3.7, -8.1], 0.08);
  g.pole(IRON, [-1.75, 3.65, -8.1], [1.75, 3.65, -8.1], 0.08);
  g.heap(NET, 0.55, 1.5, 2.6, 1.5, 1.25, 1.7);
  g.heap(TWINE, -1.4, 1.4, -0.3, 0.95, 0.65, 1.1);
  for (const [x, y, z, k] of [[1.4, 2, 3.6, 0], [0.1, 2.1, 3.7, 1], [1.75, 1.95, 2.1, 1], [-1.3, 1.85, 0.3, 0]]) g.float([ORANGE, YELLOW][k], x, y, z, 0.24);
  g.box(RED, 0.9, 0.5, 0.65, 1.7, 1.4, -1.3);
  g.box(BLUE, 0.9, 0.5, 0.65, 1.7, 1.4, -0.4);
  g.cloth(YELLOW, [[0, 5.45, -2.65], [0, 4.85, -2.65], [0, 5.15, -4.4]]);
  for (const s of [-1, 1]) g.ring([DARK], s, s * 2.95, 0.85, -5, 0.45); // old tyres for fenders
  return g.geometry();
}

/** The small river ferry: open sides, benches, a striped awning and its name along both waists. */
function riverFerry(sections, keel) {
  const g = new Paintwork(), z0 = -7.1, z1 = 3.9, mid = (z0 + z1) / 2;
  g.clad(sections, keel, [[-0.3, 0.3, NAVY], [0.3, 0.72, CREAM], [0.72, 2, BLUE]], [0.3, 0, 0, 0.2, 0.35]);
  g.deck(PLANK, sections);
  for (const s of [-1, 1]) {
    g.panel(BLUE, [s, 0, 0], s * 2.92, mid, 1.1, z1 - z0, 1.06);
    g.panel(CREAM, [-s, 0, 0], s * 2.9, mid, 1.1, z1 - z0, 1.06);
    g.box(CREAM, 0.12, 0.08, z1 - z0, s * 2.92, 2.14, mid);
    g.sign(CREAM, s, s * 2.97, 1.28, mid, 0.56, ['नदी', 'सेवा', 'RIVER', 'FERRY']);
    for (let k = 0; k < 6; k++) g.pole(CREAM, [s * 2.85, 2.1, z0 + 0.3 + k * 2.08], [s * 2.85, 3.2, z0 + 0.3 + k * 2.08], 0.06);
    for (const z of [-6.4, 3.2]) g.ring([ORANGE, CREAM], s, s * 2.97, 1.64, z, 0.38);
  }
  for (let k = 0; k < 6; k++) { // benches, facing forward
    g.box(PLANK, 4.6, 0.42, 0.45, 0, 1.15, z0 + 1 + k * 1.75);
    g.box(PLANK, 4.6, 0.5, 0.08, 0, 1.57, z0 + 0.8 + k * 1.75);
  }
  g.awning(3.1, 3.12, 0.55, z0 - 0.3, z1 + 0.2, 14, [BLUE, CREAM]);
  g.cabin({ w: 2.7, d: 1.7, y: 1.12, z: 5.4, waist: 1.05, h: 2.2, low: BLUE, high: CREAM, roof: NAVY, front: 3, side: 1 });
  g.pole(IRON, [0, 1.1, -7.7], [0, 3.95, -7.7], 0.05);
  g.cloth(RED, [[0, 3.9, -7.75], [0, 3.4, -7.75], [0, 3.65, -8.8]]);
  return g.geometry();
}

/** The sea ferry, in the same colours: a closed cabin below, benches under the awning on top. */
function seaFerry(sections, keel) {
  const g = new Paintwork(), z0 = -7.9, z1 = 1.7, mid = (z0 + 5.4) / 2;
  g.clad(sections, keel, [[-0.3, 0.28, NAVY], [0.28, 0.64, CREAM], [0.76, 2, BLUE]], [0.3, 0, 0, 0.35, 0.6]);
  g.deck(PLANK, sections);
  g.cabin({ w: 6, d: 12.4, y: 1.6, z: -1, waist: 0.8, h: 2.15, low: BLUE, high: CREAM, front: 4, side: 7 });
  g.box(CREAM, 6.6, 0.16, 13.6, 0, 3.75, mid, true);
  for (const s of [-1, 1]) {
    g.panel(BLUE, [s, 0, 0], s * 3.2, mid, 3.91, 13.3, 1);
    g.panel(CREAM, [-s, 0, 0], s * 3.18, mid, 3.91, 13.3, 1);
    g.sign(CREAM, s, s * 3.25, 4.1, mid, 0.55, ['जल', 'सेवा', 'FERRY']);
    for (let k = 0; k < 4; k++) g.pole(CREAM, [s * 3.1, 4.9, z0 + 0.3 + k * 3], [s * 3.1, 6.35, z0 + 0.3 + k * 3], 0.07);
    for (const z of [-6.4, 3.9]) g.ring([ORANGE, CREAM], s, s * 3.25, 4.41, z, 0.38);
  }
  g.panel(BLUE, [0, 0, -1], mid - 6.65, 0, 3.91, 6.4, 1);
  for (let k = 0; k < 4; k++) g.box(PLANK, 4.8, 0.75, 0.5, 0, 3.91, z0 + 1.2 + k * 2.2);
  g.awning(3.35, 6.3, 0.75, z0 - 0.2, z1, 12, [BLUE, CREAM]);
  g.cabin({ w: 4, d: 2.4, y: 3.91, z: 3.4, waist: 1.05, h: 2.35, low: CREAM, high: CREAM, roof: NAVY, front: 3, side: 2, door: false });
  // a mast with bunting down to the stern
  const top = [0, 9.2, 3], foot = [0, 7.1, z0], along = (t) => top.map((c, i) => c + (foot[i] - c) * t);
  g.pole(IRON, [0, 6.4, 3], [0, 9.4, 3], 0.07);
  g.pole(ROPE, top, foot, 0.025);
  for (let k = 0; k < 10; k++) {
    const a = along((k + 0.3) / 10), b = along((k + 0.8) / 10);
    g.cloth([YELLOW, RED, GREEN, BLUE][k % 4], [a, b, [0, (a[1] + b[1]) / 2 - 0.55, (a[2] + b[2]) / 2]]);
  }
  return g.geometry();
}

/** A plain coaster with boxes on deck. districts.js puts its own, finer fittings on this hull. */
function coaster(sections, keel) {
  const g = new Paintwork(), load = [0x4a5f6c, 0x74463a, 0x85704a, 0x55644c, 0x6b7077];
  g.clad(sections, keel, [[-0.3, 0.26, OXIDE], [0.26, 0.34, CREAM]], [0, 0, 0, 0, 0]);
  g.deck(IRON, sections);
  for (let i = 0; i < 4; i++) for (const x of i < 3 ? [-1, 0, 1] : [0]) { // the bow is too narrow for three
    for (let k = 0; k < 1 + ((i * 3 + x + 5) % 3); k++) g.box(load[(i * 2 + k + x + 7) % 5], 2.05, 1.2, 2.9, x * 2.2, 1.6 + k * 1.24, -2.9 + i * 3.05);
  }
  g.cabin({ w: 5, d: 2.8, y: 1.6, z: -6.6, waist: 1.4, h: 2.4, low: CREAM, high: CREAM, roof: CREAM, front: 4, side: 2 });
  g.cabin({ w: 5.4, d: 2, y: 4.16, z: -6.4, waist: 0.4, h: 1.2, low: CREAM, high: CREAM, roof: OXIDE, front: 5, side: 1, door: false });
  g.box(DARK, 1, 5.2, 0.8, 0, 1.6, -8.5);
  g.pole(IRON, [0, 2, 8], [0, 4.8, 8], 0.08);
  return g.geometry();
}

/** A small ball: hair or a cap above `brow`, skin below. */
function head(g, top, skin, x, y, z, r) {
  const ring = (k, up) => [0, 1, 2, 3, 4, 5].map((i) => [Math.cos((i * Math.PI) / 3) * k, up, Math.sin((i * Math.PI) / 3) * k]);
  const rings = [ring(0, 1), ring(0.88, 0.45), ring(0.88, -0.35), ring(0, -1.1)], at = ([a, b, c]) => [x + a * r, y + b * r, z + c * r];
  for (let j = 0; j < 3; j++) for (let i = 0; i < 6; i++) {
    const n = (i + 1) % 6, soft = [rings[j][i], rings[j][n], rings[j + 1][n], rings[j + 1][i]].filter((_, k) => (j > 0 || k !== 1) && (j < 2 || k !== 2));
    g.face(j ? skin : top, soft.reduce((sum, p) => sum.map((c, k) => c + p[k]), [0, 0, 0]), soft.map(at), soft);
  }
}

// A plank rowing boat, open on top: [z, half width, height of the side]
const SKIFF = [[-3.1, 0.34, 0.84], [-1.9, 0.72, 0.62], [0, 0.88, 0.52], [1.9, 0.68, 0.64], [3.3, 0.05, 1.05]];
function skiff(low, paint, band) {
  const g = new Paintwork(), at = (i, s, t) => { const [z, w, h] = SKIFF[i]; return [s * w * (0.62 + 0.38 * Math.max(0, t)), t < 0 ? -0.3 : h * t, z]; };
  for (let i = 0; i < 4; i++) {
    for (const s of [-1, 1]) {
      for (const [t0, t1, hex] of [[-1, 0.45, low], [0.45, 0.8, paint], [0.8, 1, band]]) g.face(hex, [s, 0, 0], [at(i, s, t0), at(i + 1, s, t0), at(i + 1, s, t1), at(i, s, t1)]);
      g.face(TIMBER, [-s, 0.1, 0], [at(i, s, 0.12), at(i + 1, s, 0.12), at(i + 1, s, 1), at(i, s, 1)]);
    }
    g.face(TIMBER, [0, 1, 0], [at(i, -1, 0.12), at(i, 1, 0.12), at(i + 1, 1, 0.12), at(i + 1, -1, 0.12)]);
  }
  for (const [t0, t1, hex, out] of [[-1, 0.45, low, -1], [0.45, 1, paint, -1], [0.12, 1, TIMBER, 1]]) g.face(hex, [0, 0, out], [at(0, -1, t0), at(0, 1, t0), at(0, 1, t1), at(0, -1, t1)]);
  g.box(PLANK, 1.35, 0.06, 0.3, 0, 0.36, -0.75);
  return g;
}

/** Small craft for the river, each in one piece: a rowing boat with its boatman, an empty one, and one with a canopy and marigolds. */
export function smallBoats() {
  const SKIN = 0x6b4530, MARIGOLD = 0xb8620c;
  const rower = skiff(OXIDE, BLUE, YELLOW), empty = skiff(TAR, GREEN, RED), decked = skiff(NAVY, RED, CREAM);
  // he sits facing the stern, as rowers do, and leans to his oars
  rower.box(CREAM, 0.42, 0.2, 0.62, 0, 0.4, -0.95);
  rower.box(RED, 0.4, 0.5, 0.24, 0, 0.56, -0.7);
  head(rower, 0x1a1512, SKIN, 0, 1.24, -0.72, 0.14);
  for (const s of [-1, 1]) {
    rower.pole(SKIN, [s * 0.22, 0.98, -0.72], [s * 0.3, 0.74, -1.2], 0.05);
    rower.pole(ROPE, [s * 0.24, 0.76, -1.22], [s * 2.05, 0.02, -0.7], 0.035);
    rower.cloth(PLANK, [[s * 1.75, 0.1, -0.7], [s * 1.75, 0.1, -0.86], [s * 2.3, -0.12, -0.72], [s * 2.3, -0.12, -0.56]]);
  }
  empty.box(PLANK, 1.35, 0.06, 0.3, 0, 0.4, 1);
  empty.pole(ROPE, [-0.3, 0.5, -1.7], [-0.15, 0.55, 1.8], 0.035);
  // canopy on four posts, with marigolds looped along its eaves and round the prow
  for (const s of [-1, 1]) {
    for (const z of [-1.5, 1.2]) decked.pole(ROPE, [s * 0.66, 0.45, z], [s * 0.72, 1.62, z], 0.035);
    for (let k = 0; k < 4; k++) decked.cloth(k % 2 ? YELLOW : MARIGOLD, [[s * 0.84, 1.62, -1.7 + k * 0.78], [s * 0.84, 1.62, -0.92 + k * 0.78], [s * 0.84, 1.36, -1.31 + k * 0.78]]);
    decked.face(MARIGOLD, [s, 0, 0.3], [[s * 0.45, 0.8, 2.45], [s * 0.08, 1.02, 3.3], [s * 0.07, 0.78, 3.31], [s * 0.42, 0.52, 2.45]]);
  }
  decked.roof(Paintwork.bend(AWNING, 0.84, 1.62, 0.4), -1.7, 1.42, 4, (r) => [CREAM, BLUE][r % 2], DARK);
  return [rower, empty, decked].map((g) => g.geometry());
}

/** River craft stay under 4.2 high and 3.4 wide so they pass beneath the bridges. */
export function boatTypes() {
  const boat = (fit, keel, sections) => ({ hull: hull(sections, keel), fittings: fit(sections, keel) });
  return {
    river: [
      boat(countryBoat, 0.55, [[-8, 2.5, 1.2], [-3, 2.9, 1.15], [3, 2.7, 1.2], [6.5, 1.6, 1.4], [8.8, 0.08, 1.6]]),
      boat(riverFerry, 0.8, [[-9, 3, 1.1], [-7, 3.2, 1.1], [6, 3.2, 1.1], [8.2, 2.4, 1.15], [9, 1.4, 1.2]]),
    ],
    sea: [
      boat(fishingBoat, 0.45, [[-8.5, 2.6, 1.3], [-2, 3.1, 1.35], [3, 2.6, 1.6], [7, 1.2, 1.9], [9.4, 0.05, 2.2]]),
      boat(seaFerry, 0.7, [[-9, 3, 1.6], [-6, 3.4, 1.6], [5, 3.4, 1.6], [7.8, 2.2, 1.8], [9.2, 0.4, 2]]),
      boat(coaster, 0.75, [[-9, 3.1, 1.6], [-7, 3.4, 1.55], [6, 3.4, 1.55], [8.3, 2.3, 2], [9.4, 0.5, 2.4]]),
    ],
  };
}

// ------------------------------------------------------------------
// Wake
// ------------------------------------------------------------------
const wakeTime = { value: 0 };

/**
 * For the flat instanced quad each boat trails (48 x 80, bow at z = 8): the dark water under the
 * hull, white water at the bow, and a tapering V of foam, dense and narrow at the stern, that breaks
 * into flecks and thin crests as it spreads.
 */
export function foamWakeMaterial() {
  const material = new THREE.MeshLambertMaterial({ transparent: true, depthWrite: false });
  material.onBeforeRender = () => { wakeTime.value = (performance.now() / 1000) % 3600; };
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = wakeTime;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vWake;\nvarying vec2 vFoam;\nvarying float vLean;')
      .replace('#include <project_vertex>', `#include <project_vertex>
vWake = vec2(position.x, 8.0 - position.z); // metres across, and astern of the bow
vFoam = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xz;
// which side of the boat the eye is on
vec3 toEye = cameraPosition - (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
vLean = sign(instanceMatrix[0][0]) * toEye.x / max(length(toEye), 1.0);`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
uniform float uTime;
varying vec2 vWake;
varying vec2 vFoam;
varying float vLean;
float foamNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  vec4 h = fract(sin(mod(vec4(0.0, 1.0, 57.0, 58.0) + dot(i, vec2(1.0, 57.0)), 289.0)) * 4375.85);
  return mix(mix(h.x, h.y, f.x), mix(h.z, h.w, f.x), f.y);
}
// a soft line of foam: 1 on the line, gone about two widths either side
float foamLine(float off, float width) {
  float t = off / width;
  return exp(-t * t);
}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
{
  bool clearDay = false; // the river is paler and greener then, as in water.js
#if defined(USE_FOG) && !defined(FOG_EXP2)
  clearDay = fogNear < 0.0;
#endif
  float s = vWake.y, x = abs(vWake.x);
  float span = length(fwidth(vFoam));
  if (s > 72.0 || x > 6.0 + max(s - 12.0, 0.0) * 0.33) discard;
  // texture that stays on the water as the boat moves on: small flecks, gathered into looser clumps
  float flecks = mix(foamNoise(vec2(dot(vFoam, vec2(3.0, 0.9)), dot(vFoam, vec2(-1.1, 1.5))) + uTime * vec2(0.4, -0.6)), 0.5, smoothstep(0.2, 0.6, span));
  float clumps = mix(foamNoise(vec2(dot(vFoam, vec2(1.1, -0.4)), dot(vFoam, vec2(0.5, 0.65))) - uTime * vec2(0.2, 0.3)), 0.5, smoothstep(0.6, 1.8, span));
  float sway = foamNoise(vec2(s * 0.3 - uTime * 0.6, vWake.x > 0.0 ? 3.5 : 9.5)) - 0.5;
  float grain = 0.62 * flecks + 0.38 * clumps;
  float beam = 3.3 * smoothstep(-2.5, 5.0, s); // half width of the hull, pointed at the bow

  // the V: its arms hug the hull, then open out astern of the stern
  float run = max(s - 15.5, 0.0);
  float arm = beam + 0.3 + run * 0.27 + sway * min(run * 0.06, 1.3);
  float fade = 1.0 - smoothstep(46.0, 70.0, s);
  // the propeller's wash between them: dense and narrow at the stern, then thinning into flecks
  float wide = 2.3 + run * 0.13 + sway * min(run * 0.1, 1.2);
  float astern = smoothstep(14.5, 17.5, s) * fade;
  float core = (1.0 - smoothstep(wide * 0.25, wide * 1.45, x)) * astern * exp(-run / 16.0);
  float strew = 0.3 * (1.0 - smoothstep(arm * 0.3, arm, x)) * astern * exp(-run / 22.0);
  // paler water where the air is still rising, spreading wider than the foam
  float slick = 0.3 * (1.0 - smoothstep(wide * 0.5, wide * 2.2, x)) * astern * exp(-run / 34.0);

  // the arms themselves: thin broken crests with a dark trough inside each
  float thick = 0.36 + run * 0.011;
  float dies = smoothstep(0.0, 3.0, s) * fade * exp(-run / 48.0);
  float dash = mix(smoothstep(-0.5, 0.8, sin((s - x * 1.6) * 1.5 + sway * 6.0)), 0.55, smoothstep(0.4, 1.5, span));
  float crest = foamLine(x - arm, thick) * dies * (0.4 + 0.6 * dash);
  float trough = foamLine(x - arm + thick * 2.2, thick * 1.5) * dies;
  // faint waves crossing between the arms, which travel with the boat
  float swell = sin((s + x * x * 0.03) * 0.95) * smoothstep(18.0, 24.0, s) * (1.0 - smoothstep(34.0, 66.0, s)) * (1.0 - smoothstep(arm * 0.6, arm, x));
  // white water thrown off the bow and sliding down the hull
  float side = foamLine(x - beam - 0.3 - sway * 0.4, 0.35) * smoothstep(-1.5, 0.5, s) * (1.0 - smoothstep(8.0, 18.0, s));

  // the thinner the foam is, the less of the noise comes through: a sheet breaks into ever smaller
  // flecks. Too far off to tell them apart, it is an even, faint tone instead.
  float dense = max(max(core, crest * 0.95), max(strew, side * 0.8));
  float edge = mix(0.76, 0.24, dense);
  float broken = mix(smoothstep(edge - 0.13, edge + 0.17, grain), dense, smoothstep(0.25, 0.8, span));
  float foam = broken * smoothstep(0.0, 0.25, dense) * (0.3 + 0.45 * dense) * (0.6 + 0.8 * flecks);
  foam = clamp(foam + 0.22 * dense * dense + 0.14 * crest, 0.0, 0.76);
  // the hull's shadow and mirror image, leaning towards the eye
  float under = (1.0 - smoothstep(beam * 0.6, beam + 2.4, abs(vWake.x - vLean * 2.2))) * smoothstep(0.0, 3.0, s) * (1.0 - smoothstep(15.0, 22.0, s));
  // laid one over another: dark water, aerated water, foam
  float dark = max(0.5 * under, 0.22 * trough + 0.14 * max(-swell, 0.0));
  float pale = max(slick, 0.1 * max(swell, 0.0));
  float water = pale + dark * (1.0 - pale);
  vec3 tone = mix(clearDay ? vec3(0.012, 0.035, 0.036) : vec3(0.004, 0.012, 0.022), clearDay ? vec3(0.14, 0.26, 0.24) : vec3(0.05, 0.14, 0.23), pale / max(water, 0.001));
  float alpha = foam + water * (1.0 - foam);
  if (alpha < 0.012) discard;
  // the foam is bluer than white so that it stays white under the warm sun
  diffuseColor.rgb = mix(tone, vec3(0.4, 0.52, 0.66), foam / alpha);
  diffuseColor.a = alpha;
}`);
  };
  return material;
}
