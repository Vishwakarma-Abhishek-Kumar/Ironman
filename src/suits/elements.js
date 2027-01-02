import * as THREE from 'three';
import { createStage, SMOKE, HEX, FLAKE, TOP } from './born.js';
import { ease, pose, between, stander, tempo, RELAXED } from './stance.js';

// The suit-ups of the suits he unlocks: each is born of its own element, and when it is on he does one thing with it.
// A show is when things happen (`born`, `helm`), what is said, how he stands, where one looks from, and `step`, which
// moves what is round him. All of these are in the story's own time. `pace` says how fast that goes: [seconds on the
// clock, where the story is then], slow while he is made and before a blow, quick as it lands. To make a show longer or
// shorter, change `pace` alone. The picture ends where the gallery's own begins.

const { PI, sin, cos, random, min, max, hypot, floor } = Math, TAU = PI * 2;
const clamp = (x) => max(0, min(1, x)), from = (t, at, long) => clamp((t - at) / long), around = () => random() * TAU;
const BOWED = { ...RELAXED, head: 0.42, torso: 0.08 }, V = (...a) => new THREE.Vector3(...a);
const HERO = pose({ sh: [0.1, 0.1], z: [0.3, 0.3], el: [-0.5, -0.5], torso: -0.07, head: 0.06, knee: [0.05, 0.05], wide: 0.08, fist: 0.95 });
const OPEN = pose({ sh: [0.12, 0.12], z: [0.45, 0.45], el: [-0.25, -0.25], torso: -0.05, head: -0.08, knee: [0.05, 0.05], wide: 0.06, fist: 0.15 });
const HOME = (end) => [[end - 0.7, 0, -0.04, 4.3, 1.12], [end, 0, 0, 5, 1.05]];

const SHOWS = {
  // smoke climbs him and sets; then he is gone, and when one turns round he stands there
  shadow: {
    born: [0.7, 2.5], helm: 2.5,
    pace: [[0, 0], [1, 0.7], [4.6, 2.5], [5.6, 3.1], [6.6, 3.9], [6.75, 4.05], [7.75, 4.6], [8.35, 5.05], [10.1, 6.25], [10.6, 6.65], [12.2, 8.2]],
    says: [[0, 'THE LIGHTS GO LOW'], [0.8, 'SMOKE TAKES HIS SHAPE'], [2.5, 'THE HOOD FALLS'], [4.0, 'WHERE DID HE GO?'], [5.05, 'BEHIND YOU'], [6.9, 'I AM SHADOW']],
    poses: [[0, BOWED], [0.8, BOWED], [1.6, { ...OPEN, head: 0.3 }], [2.9, { ...OPEN, head: 0.3 }], [3.5, pose({ sh: [-0.35, -0.35], z: [0.2, 0.2], el: [-0.9, -0.9], torso: 0.18, head: 0.1, hip: [-0.3, -0.3], knee: [0.55, 0.55], wide: 0.1, fist: 0.5 })], [4.0, pose({ sh: [-0.5, -0.5], z: [0.1, 0.1], el: [-1.3, -1.3], torso: 0.3, head: 0.15, hip: [-0.5, -0.5], knee: [0.9, 0.9], wide: 0.1, fist: 0.9 })],
      [4.1, { ...HERO, head: 0.5, torso: 0.06 }], [5.15, { ...HERO, head: 0.5, torso: 0.06 }], [5.7, { ...HERO, head: 0.02 }], [6.3, { ...HERO, head: 0.02 }], [7.5, HERO], [8.2, RELAXED]],
    shots: [[0, 0.5, -0.05, 3.7, 1.15], [0.9, 0.35, -0.08, 3.5, 1.05], [2.3, -0.35, -0.04, 2.7, 1.3], [2.9, -0.2, 0, 1.7, 1.62], [3.6, 0, 0, 3.6, 1.2], [4.6, 0, 0, 3.9, 1.2], [6.6, 0, 0, 3.9, 1.2], ...HOME(8.2)],
    light: (t) => 0.5 + 0.35 * from(t, 6.8, 0.8),
    /** One turns round to find him, and back. */
    view: (t) => { if (t < 4.1 || t > 6.85) return null; const a = PI * (ease(from(t, 4.65, 0.42)) + ease(from(t, 6.3, 0.42))), eye = V(0, 1.5 - 0.06 * from(t, 4.1, 1), 3.9 + 0.35 * ease(from(t, 5.1, 1.1))); return { eye, at: V(eye.x + sin(a), eye.y + (t > 4.9 && t < 6.5 ? 0.02 : -0.02), eye.z - cos(a)) }; },
    make: () => ({ gone: false }),
    step(t, dt, { dust, once, sfx, suit, root, shake, front }) {
      const smoke = (x, y, z, n, v = 0.25, size = 0.3) => { for (let i = 0; i < n; i++) { const a = around(); dust.add(x + sin(a) * 0.12, y + random() * 0.1, z + cos(a) * 0.12, sin(a) * v, 0.15 + random() * 0.4, cos(a) * v, random() < 0.35 ? 0x6a2cb8 : 0x1a0d30, { kind: SMOKE, cover: 0.7, life: 0.45 + random() * 0.55, size: size * (0.5 + random() * 0.6), grow: 0.4, drag: 1.2, up: 0.3, bright: 0.6 }); } };
      if (t < 3.1 && random() < dt * 60) { const a = around(), r = 0.75 - 0.3 * from(t, 0, 1.5); dust.add(sin(a) * r, TOP + 0.08, cos(a) * r, cos(a) * 0.7 - sin(a) * 0.4, 0.1 + random() * 0.3, -sin(a) * 0.7 - cos(a) * 0.4, random() < 0.35 ? 0x6a2cb8 : 0x1a0d30, { kind: SMOKE, cover: 0.65, life: 1.3, size: 0.34, grow: 0.25, up: 0.25, bright: 0.55 }); }
      if (front > 0 && front < 1.1) for (let i = 0; i < 3; i++) { const a = around(), y = TOP + front * 1.75, r = 0.2 + random() * 0.14; dust.add(sin(a) * r, y + (random() - 0.5) * 0.25, cos(a) * r, cos(a) * 1.1, 0.3, -sin(a) * 1.1, random() < 0.35 ? 0x7a34cc : 0x1a0d30, { kind: SMOKE, cover: 0.65, life: 0.55, size: 0.2, grow: 0.3, up: 0.5, bright: 0.6 }); if (i === 0) dust.add(sin(a) * 0.3, y, cos(a) * 0.3, 0, 0.5, 0, 0xb455ff, { life: 0.6, size: 0.04, bright: 1.4 }); }
      if (once(0.3)) sfx.breath(1.8); if (once(1.6)) sfx.breath(1.2);
      if (once(4.02)) { for (let y = 0.1; y < 1.8; y += 0.12) smoke(0, TOP + y, 0, 7, 0.9); sfx.whoosh(0.5); sfx.low(0.4); }
      const away = t >= 4.05 && t < 6.62; // he stands where one's back was
      root.visible = !(t >= 4.05 && t < 4.6) && !(t >= 6.3 && t < 6.62);
      root.position.x = 0; root.position.z = away ? 6.15 : 0; if (away) { root.position.y -= TOP; root.rotation.y = PI; }
      if (away && root.visible) { suit.glowing(true); if (random() < dt * 40) smoke((random() - 0.5) * 0.9, 0.05 + random() * 0.5, 6.35 + random() * 0.3, 1, 0.2, 0.5); }
      if (once(5.05)) { sfx.low(0.9); shake(0.5); } if (once(6.3)) { for (let y = 0.1; y < 1.8; y += 0.12) smoke(0, y, 6.15, 6, 0.9, 0.36); sfx.whoosh(0.5); }
      if (once(6.62)) { for (let y = 0.1; y < 1.8; y += 0.12) smoke(0, TOP + y, 0, 6, 1.1, 0.34); sfx.low(0.6); }
    },
  },

  // he burns from the soles up and the armour is what is left, glowing; he claps, and a ring of fire runs out
  firestorm: {
    born: [0.6, 2.7], helm: 2.55,
    pace: [[0, 0], [0.8, 0.6], [4.6, 2.6], [5.6, 3.2], [7, 3.9], [7.45, 4.28], [9.9, 5.5], [10.6, 6.1], [12, 7.2]],
    says: [[0, 'ONE SPARK'], [0.7, 'LET IT BURN'], [2.6, 'FORGED, NOT MADE'], [3.9, 'FEEL THE HEAT'], [4.35, 'INFERNO'], [6.1, 'I AM FIRESTORM']],
    poses: [[0, BOWED], [0.6, BOWED], [1.2, { ...OPEN, head: 0.25 }], [2.6, { ...OPEN, z: [0.6, 0.6], head: -0.25, torso: -0.12 }], [3.3, HERO], [3.95, pose({ sh: [0.25, 0.25], z: [1.45, 1.45], el: [-0.35, -0.35], torso: -0.2, head: -0.1, hip: [-0.1, -0.1], knee: [0.2, 0.2], wide: 0.14, fist: 0, hands: [[0.62, 1.42, 0.12], [-0.62, 1.42, 0.12]] })],
      [4.28, pose({ torso: 0.2, head: -0.05, hip: [-0.35, -0.35], knee: [0.6, 0.6], wide: 0.16, fist: 0, hand: [-0.3, -0.3], hands: [[0.045, 1.36, 0.42], [-0.045, 1.36, 0.42]] })], [4.75, pose({ torso: 0.14, head: -0.08, hip: [-0.3, -0.3], knee: [0.5, 0.5], wide: 0.16, fist: 0, hand: [-0.3, -0.3], hands: [[0.05, 1.36, 0.42], [-0.05, 1.36, 0.42]] })],
      [5.4, pose({ sh: [0.1, 0.1], z: [0.8, 0.8], el: [-0.5, -0.5], torso: -0.12, head: -0.05, knee: [0.1, 0.1], wide: 0.12, fist: 0.3 })], [6.3, HERO], [7.2, RELAXED]],
    shots: [[0, 0.5, -0.05, 3.7, 1.05], [0.8, 0.4, -0.08, 3.6, 0.98], [2.2, -0.3, -0.08, 3.1, 1.25], [2.9, -0.35, -0.04, 1.9, 1.55], [3.7, 0.1, -0.06, 3.4, 1.2], [4.26, 0.05, -0.05, 3.0, 1.25], [4.5, 0.1, 0.16, 5.2, 1.05], [5.6, 0.25, 0.14, 5.4, 1.05], ...HOME(7.2)],
    light: (t) => 0.3 + 0.7 * ease(from(t, 1.2, 1.8)), flash: [[4.3, 3]], burns: (t) => (t > 0.5 && t < 3 ? 1.6 + 0.5 * sin(t * 31) * sin(t * 17) : 0),
    make: (s) => ({ skirt: s.fire(1.5), ring: s.fire(5), waves: [s.wave(4.3, 5.2, { color: 0xff7a1e, k: 1.6, last: 0.9 }), s.wave(4.42, 4.2, { color: 0xffb04a, k: 1.2, last: 0.9 })] }),
    step(t, dt, { dust, once, sfx, shake, front, made, hand }) {
      const on = from(t, 0.4, 0.4) * (1 - from(t, 2.7, 0.5));
      made.skirt.burn(0.40 - 0.07 * clamp(front), 0.5 + 1.75 * clamp(front) * (1 - 0.35 * from(t, 2.5, 0.6)), on);
      const ember = (x, y, z, vx, vy, vz, size = 0.05, life = 0.9) => dust.add(x, y, z, vx, vy, vz, random() < 0.5 ? 0xff7a1a : 0xffb040, { life, size, up: 1.2, bright: 1.6 });
      if (on > 0) for (let i = 0; i < 4; i++) { const a = around(), y = TOP + random() * 1.8 * clamp(front); ember(sin(a) * 0.35, y, cos(a) * 0.35, sin(a) * 0.5, 0.8 + random() * 1.6, cos(a) * 0.5, 0.02 + random() * 0.035); }
      if (once(0.35)) sfx.ignite(); if (once(0.8)) sfx.fire(2.2); if (once(2.6)) sfx.hit();
      if (t > 3.3 && t < 4.3) for (const i of [0, 1]) { const p = hand(i); ember(p.x, p.y, p.z, (random() - 0.5) * 0.5, 0.5, (random() - 0.5) * 0.5, 0.09, 0.45); ember(p.x, p.y, p.z, (random() - 0.5) * 0.9, 0.9, (random() - 0.5) * 0.9, 0.04, 0.6); }
      if (once(4.28)) { const p = hand(0).add(hand(1)).multiplyScalar(0.5); for (let i = 0; i < 260; i++) { const a = around(), v = 2 + random() * 5; ember(p.x, p.y + (random() - 0.5) * 0.2, p.z, sin(a) * v, (random() - 0.35) * 1.8, cos(a) * v, 0.03 + random() * 0.07, 0.6 + random() * 0.9); } shake(2); sfx.boom(1.3); sfx.fire(1.6); }
      const k = from(t, 4.3, 1.25); made.ring.burn(0.3 + 4.4 * (1 - (1 - k) ** 2), 1.7 * (1 - 0.55 * k), t > 4.3 ? 1 - from(t, 5.05, 0.5) : 0);
    },
  },

  // ice grows out of the stone in his chest until he is a statue, and breaks; he stamps, and it comes out of the ground
  frost: {
    born: [0.5, 2.3], helm: 1.5,
    pace: [[0, 0], [0.8, 0.6], [4, 2.4], [5.6, 3.4], [5.75, 3.5], [7, 4.4], [7.7, 4.95], [7.9, 5.15], [9.9, 6.5], [10.6, 7], [12, 8]],
    says: [[0, 'THE AIR GOES STILL'], [0.6, 'WINTER CLOSES IN'], [2.4, 'FROZEN'], [3.45, 'NOT FOR LONG'], [4.7, 'STAND BACK'], [5.25, 'THE WINTER WALL'], [6.9, 'I AM FROST GUARD']],
    poses: [[0, BOWED], [0.6, BOWED], [1.3, pose({ sh: [-0.1, -0.1], z: [0.3, 0.3], el: [-0.5, -0.5], torso: 0.05, head: 0.2, wide: 0.06, fist: 0.6 })], [3.4, pose({ sh: [-0.1, -0.1], z: [0.3, 0.3], el: [-0.5, -0.5], torso: 0.05, head: 0.2, wide: 0.06, fist: 0.6 })], [3.62, pose({ sh: [0.3, 0.3], z: [0.85, 0.85], el: [-0.7, -0.7], torso: -0.2, head: -0.2, knee: [0.1, 0.1], wide: 0.1, fist: 0.95 })], [4.3, HERO],
      [4.95, pose({ sh: [-0.5, 0.3], z: [0.5, 0.6], el: [-1.1, -0.9], torso: -0.02, head: 0.15, hip: [0, -1.35], knee: [0.08, 1.45], foot: [0, 0.1], wide: 0.06, fist: 0.95 })], [5.15, pose({ sh: [0.2, 0.2], z: [0.55, 0.55], el: [-0.6, -0.6], torso: 0.22, head: 0.0, hip: [-0.25, -0.5], knee: [0.5, 0.75], wide: 0.18, fist: 0.95 })], [6.1, pose({ sh: [0.2, 0.2], z: [0.5, 0.5], el: [-0.6, -0.6], torso: 0.05, head: -0.02, hip: [-0.15, -0.3], knee: [0.3, 0.45], wide: 0.18, fist: 0.95 })], [7.0, HERO], [8.0, RELAXED]],
    shots: [[0, -0.5, 0, 3.0, 1.3], [0.7, -0.3, 0, 1.9, 1.45], [2.0, 0.4, 0, 2.7, 1.2], [3.1, 0.3, -0.04, 2.3, 1.35], [3.6, 0.1, -0.05, 3.1, 1.2], [4.6, -0.3, -0.06, 3.9, 1.12], [5.1, -0.35, -0.02, 3.9, 1.0], [5.45, -0.3, 0.08, 5.4, 0.95], [6.6, 0.05, 0.05, 5.2, 1.0], ...HOME(8.0)],
    light: (t) => 0.55 + 0.45 * ease(from(t, 3.4, 0.6)), flash: [[3.5, 2], [5.15, 1.6]],
    shell: (t) => [t < 3.5 ? 1 : 1 - from(t, 3.5, 0.35), from(t, 2.7, 0.8) * (0.7 + 0.3 * sin(t * 40))],
    make: (s) => {
      const ice = () => new THREE.MeshStandardMaterial({ color: 0x8fd0f5, roughness: 0.16, metalness: 0.1, flatShading: true, emissive: 0x1d6ea8, emissiveIntensity: 0.55, transparent: true, opacity: 0.9 });
      const spikes = s.chips(46, new THREE.ConeGeometry(1, 1, 5, 1).translate(0, 0.5, 0), ice()), lumps = s.chips(110, new THREE.IcosahedronGeometry(1, 0), ice());
      spikes.list.forEach((c, i) => { const ring = i % 2, a = (i / 46) * TAU + 0.1 * sin(i * 5), r = ring ? 1.02 + 0.1 * sin(i * 7) : 1.42 + 0.14 * sin(i * 3), ahead = max(0, cos(a)); c.a = a; c.r = r; c.at.set(sin(a) * r, ring ? 0.23 : 0.18, cos(a) * r); c.turn.set(0.42 * cos(a), i, -0.42 * sin(a), 'XZY'); c.tall = (ring ? 0.62 : 1.15) * (0.7 + 0.5 * Math.abs(sin(i * 11.3))) * (1 - 0.55 * ahead); });
      return { spikes, lumps, wave: s.wave(5.15, 4.6, { color: 0x9fe4ff, k: 1.5 }), still: s.wave(2.4, 1.1, { color: 0x58c8ff, last: 0.9 }) };
    },
    step(t, dt, { dust, once, sfx, shake, made, front, body }) {
      const snow = (x, y, z, vx, vy, vz, size = 0.03, life = 1.2) => dust.add(x, y, z, vx, vy, vz, random() < 0.5 ? 0xcfefff : 0x7fd0ff, { kind: random() < 0.5 ? FLAKE : 0, life, size, up: -0.5, bright: 1.3 });
      if (t < 2.6) for (let i = 0; i < 3; i++) { const a = around(), r = 0.9 + random() * 0.5, y = TOP + random() * 2; dust.add(sin(a) * r, y, cos(a) * r, cos(a) * 0.8, 0, -sin(a) * 0.8, 0x9fdcff, { kind: random() < 0.5 ? FLAKE : 0, life: 1.1, size: 0.03, pull: 2.6, to: V(0, TOP + 1.45, 0.15), bright: 1.1 }); }
      if (t < 7 && random() < dt * 26) { const a = around(), r = random() * 0.8; dust.add(sin(a) * r, TOP + 0.06, cos(a) * r, sin(a) * 0.25, 0.04, cos(a) * 0.25, 0x6d93b0, { kind: SMOKE, cover: 0.25, life: 1.8, size: 0.5, grow: 0.3, bright: 0.28 }); }
      if (once(0.5)) sfx.freeze(1.8); if (once(2.4)) sfx.low(0.35); if (once(2.75) || once(3.1) || once(3.3)) { sfx.crack(); shake(0.25); }
      if (once(3.5)) { // the lumps leave from where they sat on him
        made.lumps.list.forEach((c) => { const p = body(); c.at.copy(p); c.v.set(p.x, 0, p.z).normalize().multiplyScalar(1.4 + random() * 2.6); c.v.y = random() * 2.4; c.size.set(0.03 + random() * 0.05, 0.02 + random() * 0.03, 0.03 + random() * 0.04); c.k = 1; });
        for (let i = 0; i < 160; i++) { const p = body(), v = 1.5 + random() * 2.5, n = hypot(p.x, p.z) || 1; snow(p.x, p.y, p.z, p.x / n * v, random() * 1.5, p.z / n * v, 0.02 + random() * 0.04); }
        shake(1.3); sfx.shatter();
      }
      made.lumps.fall(dt); if (t > 4.3) for (const c of made.lumps.list) c.k = max(0, c.k - dt * 1.2);
      if (once(5.15)) { shake(2); sfx.boom(1.1); sfx.shatter(); for (let i = 0; i < 150; i++) { const a = around(), v = 1 + random() * 3; snow(sin(a) * 0.4, TOP + 0.05, cos(a) * 0.4, sin(a) * v, random() * 1.8, cos(a) * v); } }
      for (const c of made.spikes.list) { // out of the ground, those nearest first, and at the end they break down into it
        const up = from(t, 5.17 + (c.r - 1) * 0.35 + 0.05 * sin(c.a * 9), 0.2), over = 1 + 0.14 * sin(up * PI), down = from(t, 6.55 + 0.25 * Math.abs(sin(c.a * 3)), 0.4);
        c.k = up > 0 && down < 1 ? 1 : 0; c.size.set(0.085 + c.tall * 0.07, c.tall * up * over * (1 - down), 0.085 + c.tall * 0.07);
        if (down > 0 && down < 1 && random() < 0.25) snow(c.at.x, c.at.y + random() * c.tall * 0.7, c.at.z, (random() - 0.5) * 0.6, 0.4, (random() - 0.5) * 0.6);
      }
      if (once(6.6)) sfx.crack();
    },
  },

  // copies of him that flicker until they are one; then he is in three places, and back
  quantum: {
    born: [0.7, 2.4], helm: 2.45,
    pace: [[0, 0], [0.9, 0.6], [4.4, 2.5], [5.6, 3.2], [6.3, 3.7], [7.2, 4.22], [8.1, 4.72], [9.1, 5.25], [9.2, 5.32], [10.4, 6.1], [11.7, 7]],
    says: [[0, 'WHICH ONE IS HE?'], [0.9, 'ALL OF THEM'], [2.5, 'NOW THERE IS ONE'], [3.75, 'HERE'], [4.25, 'THERE'], [4.75, 'EVERYWHERE'], [6.0, 'I AM QUANTUM']],
    poses: [[0, BOWED], [0.5, BOWED], [1.3, { ...OPEN, z: [0.35, 0.35] }], [2.5, { ...OPEN, head: 0.1 }], [3.2, HERO], [3.7, pose({ sh: [0.3, 0.3], z: [0.25, 0.25], el: [-1.0, -1.0], torso: 0.22, head: -0.1, hip: [-0.5, -0.5], knee: [0.85, 0.85], wide: 0.1, fist: 0.9 })],
      [3.76, pose({ sh: [-0.2, 0.5], z: [0.5, 0.5], el: [-1.2, -0.8], torso: 0.3, twist: 0.35, head: -0.25, hip: [-0.95, -0.1], knee: [1.1, 0.7], wide: 0.15, fist: 0.95 })], [4.22, pose({ sh: [-0.2, 0.5], z: [0.5, 0.5], el: [-1.2, -0.8], torso: 0.34, twist: 0.35, head: -0.25, hip: [-1.0, -0.1], knee: [1.15, 0.7], wide: 0.15, fist: 0.95 })],
      [4.25, pose({ sh: [0.4, -1.45], z: [0.4, 0.15], el: [-1.0, -0.15], torso: 0.05, twist: 0.3, head: -0.05, hip: [-0.5, 0.15], knee: [0.6, 0.15], wide: 0.15, fist: [0.95, 0.1] })], [4.72, pose({ sh: [0.4, -1.5], z: [0.4, 0.1], el: [-1.0, -0.05], torso: 0.08, twist: 0.35, head: -0.05, hip: [-0.55, 0.15], knee: [0.65, 0.15], wide: 0.15, fist: [0.95, 0.05] })],
      [4.75, pose({ torso: 0.05, head: 0.08, knee: [0.1, 0.1], wide: 0.14, fist: 0.95, hands: [[-0.12, 1.3, 0.28], [0.12, 1.24, 0.24]] })], [5.25, pose({ torso: 0.0, head: 0.02, knee: [0.08, 0.08], wide: 0.14, fist: 0.95, hands: [[-0.12, 1.34, 0.28], [0.12, 1.28, 0.24]] })], [5.32, HERO], [6.3, HERO], [7.0, RELAXED]],
    shots: [[0, 0, 0, 4.6, 1.15], [1.0, 0.25, 0, 4.2, 1.15], [2.3, -0.1, 0, 2.8, 1.3], [2.9, -0.2, 0, 1.9, 1.55], [3.6, 0, 0.02, 4.4, 1.1], [5.3, 0.08, 0.02, 4.6, 1.1], ...HOME(7.0)],
    light: (t) => 0.45 + 0.55 * ease(from(t, 1, 1.5)), flash: [[3.74, 1], [4.24, 1], [4.74, 1], [5.3, 2]],
    make: (s) => ({ copies: s.copies(4), rings: [[3.74, 0], [4.24, -1.02], [4.74, 1.02], [5.3, 0]].map(([at, x]) => { const w = s.wave(at, 1.1, { last: 0.5, tilt: PI / 2, y: 1.45 }); w.position.x = x; return w; }), left: [] }),
    step(t, dt, { dust, once, sfx, shake, made, root }) {
      const SPOTS = [[3.74, -1.02, 0.1], [4.24, 1.02, 0.1], [4.74, 0, 1.0], [5.3, 0, 0]], here = SPOTS.findLast(([at]) => t >= at) || [0, 0, 0];
      const hexes = (x, z, n, v) => { for (let i = 0; i < n; i++) { const a = around(), r = 0.1 + random() * 0.35; dust.add(x + sin(a) * r, TOP + random() * 1.8, z + cos(a) * r, sin(a) * v, (random() - 0.5) * 0.6, cos(a) * v, random() < 0.5 ? 0xb45cff : 0x7f8cff, { kind: random() < 0.6 ? HEX : 0, life: 0.4 + random() * 0.6, size: 0.03 + random() * 0.06, bright: 1.4 }); } };
      for (const [i, [at, x, z]] of SPOTS.entries()) if (once(at)) { const was = SPOTS[i - 1] || [0, 0, 0]; hexes(was[1], was[2], 50, 0.9); hexes(x, z, 70, 1.6); made.left.push({ i, x: was[1], z: was[2], at: t }); sfx.blink(i); shake(0.5); }
      root.position.x = here[1]; root.position.z = here[2]; if (here[1]) root.position.y -= 0.05; else if (here[2]) root.position.y -= 0.05;
      made.copies.forEach((c, i) => {
        if (t < 2.75) { // round him, and nearer, each there only some of the time
          const out = (1 - ease(from(t, 0.9, 1.7))) * (i < 2 ? 0.75 : 1.5), side = i % 2 ? 1 : -1, tick = floor(t * 15), there = sin(tick * (3.7 + i) + i * 9) > -0.35;
          c.shift.set(side * out + 0.05 * sin(tick * 7 + i), 0, (i < 2 ? 0.1 : -0.35) * out); c.much = there ? min(1, t * 3) * (1 - from(t, 2.45, 0.3)) : 0;
          if (there && random() < dt * 14) hexes(c.shift.x, c.shift.z, 1, 0.3);
        } else { const g = made.left.find((l) => l.i === i); if (!g) c.much = 0; else { c.shift.set(g.x - root.position.x, 0, g.z - root.position.z); c.much = max(0, 1.3 - (t - g.at) * (i === 3 ? 2.2 : 0.75)) * (t > 5.3 ? 1 - from(t, 5.3, 0.35) : 1); } }
      });
      if (once(0.1)) sfx.glitch(2.4); if (once(2.5)) { sfx.lock(); hexes(0, 0, 90, 1.4); shake(0.6); }
    },
  },

  // black splinters fall in on him and hold; then a dark star over his palm, and his fist closes on it
  void: {
    born: [0.4, 2.5], helm: 2.6,
    pace: [[0, 0], [0.8, 0.5], [4.6, 2.9], [5.5, 3.5], [6.2, 4], [8.8, 5.2], [9, 5.38], [9.9, 6.1], [10.6, 6.7], [12, 7.8]],
    says: [[0, 'NOTHING IS HERE'], [0.7, 'IT ALL FALLS IN'], [3.0, 'THE DARK HOLDS'], [4.0, 'A STAR DIES'], [5.35, 'IN HIS HAND'], [6.6, 'I AM VOID']],
    poses: [[0, BOWED], [0.7, BOWED], [1.5, pose({ sh: [0.1, 0.1], z: [0.75, 0.75], el: [-0.2, -0.2], torso: -0.1, head: -0.3, wide: 0.05, fist: 0.05 })], [2.9, pose({ sh: [0.1, 0.1], z: [0.65, 0.65], el: [-0.25, -0.25], torso: -0.08, head: -0.1, wide: 0.05, fist: 0.1 })], [3.5, HERO],
      ...[[4.1, 0], [5.2, 0], [5.38, 1], [5.9, 1]].map(([at, shut]) => [at, pose({ sh: [0.12, 0], z: [0.3, 0], el: [-0.5, 0], torso: shut ? 0.05 : -0.04, twist: 0.12, head: shut ? 0.12 : 0.02, knee: [0.1, 0.1], wide: 0.1, fist: [0.95, shut], hand: [0, shut ? 0 : 0.35], roll: [0, shut ? 1.2 : 2.5], hands: [null, [-0.36, shut ? 1.42 : 1.36, 0.38]] })]), [6.7, HERO], [7.8, RELAXED]],
    shots: [[0, 0.4, 0.02, 4.4, 1.15], [1.2, 0.2, 0.05, 4.2, 1.15], [2.7, -0.4, -0.04, 2.9, 1.25], [3.3, -0.3, -0.02, 1.9, 1.55], [4.2, -0.5, 0, 2.3, 1.45], [5.2, -0.35, 0.02, 1.9, 1.5], [5.42, -0.3, 0.02, 1.95, 1.5], [5.8, -0.15, 0.04, 4.6, 1.15], ...HOME(7.8)],
    light: (t) => 0.4 + 0.6 * ease(from(t, 1.5, 1.5)) - 0.4 * from(t, 4.0, 0.9) * (1 - from(t, 5.35, 0.1)), flash: [[5.36, 3]],
    make: (s) => {
      const star = s.add(new THREE.Group()), ring = new THREE.Mesh(s.glowing(new THREE.RingGeometry(1.15, 2.6, 64, 6), (r) => ((2.6 - r) / 1.45) ** 2).rotateX(-PI / 2), s.shine(0xa060ff, 1.3, { vertexColors: true, toneMapped: false })), thin = new THREE.Mesh(new THREE.TorusGeometry(1.12, 0.05, 8, 64), s.shine(0xd9b8ff, 1.8)); // the thin one always faces whoever looks
      star.add(new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20), new THREE.MeshBasicMaterial({ color: 0 })), ring, thin); star.visible = false;
      thin.onBeforeRender = (r, sc, cam) => { thin.quaternion.copy(cam.quaternion); };
      const shards = s.chips(120, new THREE.OctahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ color: 0x0b0912, roughness: 0.25, metalness: 0.6, flatShading: true, emissive: 0x2a0d66, emissiveIntensity: 0.6 }));
      shards.list.forEach((c, i) => { c.a = i * 2.4; c.r = 1.6 + 1.5 * ((i * 0.618) % 1); c.y = TOP + 0.15 + 1.8 * ((i * 0.377) % 1); c.late = 0.2 + 2.1 * (i / 120); c.size.set(0.022, 0.05 + 0.07 * ((i * 0.73) % 1), 0.014); });
      return { star, ring, shards, bubble: s.dome(0x7c30ff), waves: [s.wave(5.36, 4.6, { k: 1.7 }), s.wave(5.44, 2.2, { y: 1.65, tilt: PI / 2, last: 0.5 })] };
    },
    step(t, dt, { dust, once, sfx, shake, made, hand }) {
      for (const c of made.shards.list) { // in, faster and faster
        const k = from(t, c.late, 1.15), r = c.r * (1 - k * k) + 0.12, a = c.a + 2.2 * t * 0.35 + 4.5 * k * k;
        c.at.set(sin(a) * r, c.y + (1.3 - c.y + TOP) * k * k * 0.3, cos(a) * r); c.turn.x += dt * 2; c.turn.y += dt * 3; c.k = k >= 1 ? 0 : min(1, t * 2);
      }
      if (t < 2.9 && random() < dt * 90) { const a = around(), r = 1.3 + random(); dust.add(sin(a) * r, TOP + random() * 2, cos(a) * r, cos(a) * 1.3, 0, -sin(a) * 1.3, 0x7c30ff, { life: 1, size: 0.035, pull: 7, spin: 2, to: V(0, TOP + 1.3, 0), bright: 1.3 }); }
      if (once(0.2)) sfx.fall(2.7); for (const at of [1.2, 1.7, 2.2, 2.6]) if (once(at)) { sfx.hit(); shake(0.25); } if (once(3.02)) { sfx.low(0.8); shake(0.8); }
      const at = hand(1); at.y += 0.17; at.z += 0.05;
      const grow = ease(from(t, 4.0, 1.0)), crush = from(t, 5.22, 0.13), size = 0.095 * grow * (1 - crush);
      made.star.visible = size > 0.001; made.star.position.copy(at); made.star.scale.setScalar(max(size, 0.0001)); made.ring.rotation.set(0.45, t * 3, 0.3);
      made.bubble.mesh.position.copy(at); made.bubble.set(size * 3.2, grow * (1 - crush) * 0.4);
      if (t > 3.9 && t < 5.2) for (let i = 0; i < 3; i++) { const q = V().randomDirection().multiplyScalar(0.35 + random() * 0.5); dust.add(at.x + q.x, at.y + q.y, at.z + q.z, -q.z * 1.8, 0, q.x * 1.8, random() < 0.3 ? 0xe2c8ff : 0x8a45ff, { life: 0.6, size: 0.025, pull: 9, spin: 3, to: at, bright: 1.4 }); }
      if (once(4.0)) sfx.fall(1.3);
      if (once(5.36)) { for (let i = 0; i < 220; i++) { const q = V().randomDirection(), v = 1 + random() * 4; dust.add(at.x, at.y, at.z, q.x * v, q.y * v, q.z * v, random() < 0.3 ? 0xffffff : 0x8a45ff, { life: 0.4 + random() * 0.8, size: 0.02 + random() * 0.05, drag: 2.5, bright: 1.6 }); } shake(2.2); sfx.boom(1.4); }
    },
  },

  // light comes down on him and the halo sets last; he rises from the floor with his wings open
  celestial: {
    born: [0.8, 2.3], helm: 0.75,
    pace: [[0, 0], [0.9, 0.7], [3.8, 2.4], [4.9, 3.05], [6.1, 3.95], [8, 5.05], [9.7, 6.1], [10.8, 6.95], [12, 8]],
    says: [[0, 'LOOK UP'], [0.9, 'DAWN FINDS HIM'], [3.1, 'THE HALO SETS'], [4.0, 'AND HE RISES'], [5.0, 'LIGHT FOR EVERYONE'], [6.9, 'I AM CELESTIAL']],
    poses: [[0, BOWED], [0.6, { ...OPEN, head: -0.35 }], [2.6, { ...OPEN, z: [0.6, 0.6], head: -0.35, torso: -0.14 }], [3.5, { ...OPEN, head: 0.05 }], [4.1, pose({ sh: [-0.05, -0.05], z: [0.35, 0.35], el: [-0.3, -0.3], torso: 0.06, head: 0.2, hip: [-0.15, -0.1], knee: [0.3, 0.2], fist: 0.1 })],
      [5.0, pose({ sh: [0.1, 0.1], z: [1.05, 1.05], el: [-0.25, -0.25], torso: -0.14, head: -0.12, hip: [-0.25, 0.05], knee: [0.5, 0.15], foot: [0.55, 0.6], fist: 0.05 })], [6.0, pose({ sh: [0.1, 0.1], z: [1.1, 1.1], el: [-0.2, -0.2], torso: -0.16, head: -0.06, hip: [-0.28, 0.05], knee: [0.55, 0.15], foot: [0.55, 0.6], fist: 0.05 })], [6.75, pose({ sh: [0.1, 0.1], z: [0.5, 0.5], el: [-0.35, -0.35], torso: 0.08, head: 0.1, hip: [-0.3, -0.2], knee: [0.5, 0.4], fist: 0.3 })], [7.3, HERO], [8.0, RELAXED]],
    shots: [[0, -0.3, -0.12, 3.2, 1.5], [0.8, -0.2, -0.08, 2.4, 1.6], [2.3, 0.35, -0.04, 3.1, 1.15], [3.1, 0.2, 0.0, 1.9, 1.7], [3.9, 0, -0.08, 3.8, 1.15], [5.0, 0, -0.12, 5.1, 1.55], [6.1, 0, -0.1, 5.3, 1.55], ...HOME(8.0)],
    light: (t) => 0.4 + 0.6 * ease(from(t, 0.8, 1.8)), flash: [[3.05, 1.2], [4.9, 1.4]],
    lift: (t) => 0.5 * ease(from(t, 4.0, 1.1)) * (1 - ease(from(t, 6.1, 0.75))) + 0.025 * sin(t * 2.4) * from(t, 4.8, 0.4) * (1 - from(t, 5.9, 0.3)),
    shines: (t) => t > 4.2,
    make: (s) => {
      // feathers of light: eight to a side, the long ones uppermost
      const feather = new THREE.PlaneGeometry(0.26, 1, 3, 10).translate(0, 0.5, 0), wings = s.add(new THREE.Group()), u = { on: { value: 0 }, color: { value: new THREE.Color(0xffd98a) }, uTime: s.time };
      const m = new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
        vertexShader: 'varying vec2 vU; void main() { vU = uv; vec3 p = position; p.z -= 0.28 * uv.y * uv.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }',
        fragmentShader: 'uniform float on, uTime; uniform vec3 color; varying vec2 vU; void main() { float y = vU.y, w = 0.46 * pow(sin(3.14159 * pow(clamp(y, 0.0, 1.0), 0.75)), 0.55), x = abs(vU.x - 0.5), e = (w - x) / max(w, 0.01); if (e < 0.0) discard; float line = smoothstep(0.24, 0.0, e), quill = smoothstep(0.022, 0.0, x), barb = 0.5 + 0.5 * sin((y * 1.4 + x * 1.6) * 80.0); gl_FragColor = vec4(color * on * (0.10 + 0.07 * barb + 0.55 * line + 0.6 * quill * (1.0 - y)) * (1.05 - 0.5 * y) * (0.92 + 0.08 * sin(uTime * 3.0 - y * 5.0)), 1.0); }' });
      const all = []; for (const side of [1, -1]) for (const row of [0, 1]) for (let i = 0; i < 10 - row * 2; i++) { const f = new THREE.Mesh(feather, m); f.userData = { side, i, row }; wings.add(f); all.push(f); }
      wings.visible = false;
      return { wings, all, u, beam: s.beam(0xffe2a8, 0.72), waves: [s.wave(3.05, 1.4, { y: TOP + 1.95, color: 0xffe2a0, last: 0.8, wide: 0.1 }), s.wave(4.1, 2.6, { color: 0xffc96a }), s.wave(4.95, 4.4, { color: 0xffc96a, last: 1 })] };
    },
    step(t, dt, { dust, once, sfx, shake, made, chest, front }) {
      made.beam.set(0.55 * from(t, 0.15, 0.4) * (1 - 0.72 * from(t, 2.6, 0.8)) * (1 - from(t, 6.6, 0.8)), 1 - ease(from(t, 0.1, 0.7)));
      if (t < 6.4) for (let i = 0; i < 2; i++) { const a = around(), r = 0.25 + random() * 0.45; if (t < 3.2) dust.add(sin(a) * r, TOP + 2.6, cos(a) * r, 0, -1.3 - random(), 0, 0xffe2a0, { life: 1.3, size: 0.03, drag: 0.1, bright: 1.1 }); else dust.add(sin(a) * r, TOP + 0.1, cos(a) * r, 0, 0.6 + random(), 0, 0xffcf78, { life: 1.5, size: 0.035, drag: 0.2, bright: 1.1 }); }
      if (front > 0 && front < 1.05) for (let i = 0; i < 2; i++) { const a = around(); dust.add(sin(a) * 0.3, TOP + 1.85 * (1 - front), cos(a) * 0.3, sin(a) * 0.7, 0.2, cos(a) * 0.7, 0xfff0c8, { life: 0.7, size: 0.05, bright: 1.3 }); }
      if (once(0.15)) sfx.choir(2.8); if (once(3.05)) sfx.chime(); if (once(4.0)) sfx.choir(2.6, 1.5); if (once(4.9)) { sfx.low(0.5); shake(0.4); }
      const open = ease(from(t, 4.1, 0.9)) * (1 - ease(from(t, 6.2, 0.75))), beat = 0.07 * sin((t - 4.9) * 3.2) * from(t, 4.9, 0.3), p = chest();
      made.wings.visible = open > 0.01; made.u.on.value = open * 1.15; made.wings.position.set(p.x, p.y + 0.16, p.z - 0.17);
      for (const f of made.all) { // the bone goes up and out from his shoulder; from its tip the long feathers, down to short ones at his back
        const { side, i, row } = f.userData, k = i / (row ? 7 : 9), far = k * open, lift = beat * k * 2;
        f.position.set(side * (0.09 + 0.74 * far), 0.05 + 0.5 * Math.sin(far * 1.7) + lift, -0.05 - 0.1 * k + row * 0.015);
        f.rotation.set(0, -side * 0.25, -side * (2.75 - (1.95 - row * 0.15) * k ** 1.25 * open - lift));
        f.scale.set(0.8 + 0.25 * k, (row ? 0.34 + 0.22 * k : 0.62 + 0.55 * k) * (0.4 + 0.6 * open), 1);
      }
      if (open > 0.6 && random() < dt * 30) { const s = random() < 0.5 ? 1 : -1; dust.add(p.x + s * (0.3 + random()), p.y + random() * 0.8, p.z - 0.25, s * 0.1, -0.25, 0, 0xffe7b0, { life: 1.4, size: 0.03, up: -0.1, bright: 1.2 }); }
    },
  },

  // three layers of plate slam shut, one over the other; he crosses his arms, throws them wide, and the room feels it
  omega: {
    born: [0.5, 2.0], helm: 2.95,
    pace: [[0, 0], [1.5, 0.95], [1.7, 1.1], [3, 1.75], [3.2, 1.9], [4.5, 2.55], [4.7, 2.7], [6.1, 3.6], [6.6, 3.95], [8.3, 5], [8.42, 5.1], [10, 6.2], [10.8, 6.9], [12.2, 8]],
    says: [[0, 'THE LAST SUIT'], [0.7, 'ONE'], [1.4, 'TWO'], [2.2, 'THREE'], [2.95, 'CROWNED'], [4.2, 'ALL OF IT'], [5.1, 'THE LAST WORD'], [6.8, 'I AM OMEGA']],
    poses: [[0, BOWED], [0.9, { ...OPEN, head: 0.2, z: [0.5, 0.5] }], [1.15, { ...OPEN, z: [0.55, 0.55], head: 0.2 }], [1.3, { ...OPEN, z: [0.45, 0.45], head: 0.3, torso: 0.1, hip: [-0.12, -0.12], knee: [0.25, 0.25] }], [1.86, { ...OPEN, z: [0.55, 0.55], head: 0.15 }], [2.06, { ...OPEN, z: [0.45, 0.45], head: 0.25, torso: 0.1, hip: [-0.12, -0.12], knee: [0.25, 0.25] }], [2.66, { ...OPEN, z: [0.55, 0.55], head: 0.1 }], [2.86, { ...HERO, head: 0.35, torso: 0.1 }], [3.95, HERO],
      [4.4, pose({ torso: 0.16, head: 0.3, hip: [-0.3, -0.3], knee: [0.5, 0.5], wide: 0.16, fist: 0.98, hands: [[-0.13, 1.36, 0.27], [0.13, 1.30, 0.23]] })], [5.02, pose({ torso: 0.24, head: 0.36, hip: [-0.42, -0.42], knee: [0.72, 0.72], wide: 0.18, fist: 0.98, hands: [[-0.14, 1.32, 0.26], [0.14, 1.26, 0.22]] })],
      [5.2, pose({ sh: [0.45, 0.45], z: [1.15, 1.15], el: [-0.35, -0.35], torso: -0.26, head: -0.25, hip: [-0.05, -0.05], knee: [0.15, 0.15], wide: 0.2, fist: 0.95 })], [6.1, pose({ sh: [0.4, 0.4], z: [1.0, 1.0], el: [-0.4, -0.4], torso: -0.2, head: -0.18, hip: [-0.05, -0.05], knee: [0.12, 0.12], wide: 0.2, fist: 0.95 })], [7.0, HERO], [8.0, RELAXED]],
    shots: [[0, 0.45, -0.1, 3.9, 1.0], [1.05, 0.4, -0.1, 3.7, 1.05], [1.2, 0.38, -0.1, 3.7, 1.05], [1.8, -0.35, -0.08, 3.5, 1.15], [2.0, -0.37, -0.08, 3.5, 1.15], [2.65, 0.1, -0.06, 3.1, 1.3], [3.4, 0.1, -0.04, 1.8, 1.62], [4.3, 0, -0.1, 3.3, 1.15], [5.05, 0, -0.1, 2.9, 1.2], [5.3, 0, -0.08, 5.6, 1.2], [6.4, 0, -0.06, 5.5, 1.15], ...HOME(8.0)],
    light: (t) => 0.35 + 0.65 * ease(from(t, 1, 2.2)) - 0.45 * from(t, 4.2, 0.8) * (1 - from(t, 5.08, 0.1)), flash: [[1.1, 1.2], [1.9, 1.2], [2.7, 1.5], [5.1, 4]],
    shines: (t) => t > 4.2, slams: [1.1, 1.9, 2.7],
    make(s) { return { waves: [...this.slams.map((at, i) => s.wave(at, 1.5 + i * 0.5, { k: 1.3, last: 0.5 })), s.wave(5.1, 5.6, { k: 2.2, last: 0.9 }), s.wave(5.22, 5.6, { k: 1.6, last: 1 }), s.wave(5.4, 5.6, { k: 1.2, last: 1.1 })], dome: s.dome(0xffb63a) }; },
    step(t, dt, { dust, once, sfx, shake, made, chest, body }) {
      const gold = (x, y, z, vx, vy, vz, o) => dust.add(x, y, z, vx, vy, vz, random() < 0.3 ? 0xfff0c0 : 0xffb02a, { life: 0.5 + random() * 0.6, size: 0.02 + random() * 0.04, bright: 1.6, up: -2, ...o });
      this.slams.forEach((at, i) => { if (once(at)) { for (let n = 0; n < 90; n++) { const p = body(), v = 1 + random() * 2.2, r = hypot(p.x, p.z) || 1; gold(p.x, p.y, p.z, p.x / r * v, random() * 1.2, p.z / r * v); } shake(1 + i * 0.35); sfx.slam(i); } });
      if (once(3.9)) sfx.charge(1.15);
      const p = chest(); p.y += 0.15; p.z += 0.2;
      if (t > 4.2 && t < 5) for (let i = 0; i < 5; i++) { const a = around(), r = 1.1 + random() * 0.8; gold(sin(a) * r, TOP + random() * 1.9, cos(a) * r, 0, 0, 0, { life: 0.7, pull: 9, spin: 1.5, to: p, up: 0 }); }
      if (once(5.1)) { for (let i = 0; i < 380; i++) { const q = V().randomDirection(), v = 2 + random() * 5; gold(p.x, p.y, p.z, q.x * v, q.y * v + 0.6, q.z * v, { size: 0.03 + random() * 0.05, life: 0.7 + random() * 1.1, drag: 1.6 }); } shake(4.5); sfx.boom(1.7); sfx.slam(2); }
      const k = from(t, 5.1, 0.85); made.dome.mesh.position.set(0, 1.3, 0); made.dome.set(0.3 + 4.6 * (1 - (1 - k) ** 2), t > 5.1 ? (1 - k) * 1.3 : 0);
      if (t > 5.1 && t < 6.6) { if (random() < dt * 60) { const a = around(), r = 1 + random() * 3; gold(sin(a) * r, 0.05, cos(a) * r, 0, 1.2 + random() * 1.5, 0, { life: 1.1, up: 0, size: 0.03 }); } if (random() < dt * 14) shake(0.5); } // and it goes on trembling
    },
  },
};

/** The sounds that last as long as something in the story does: the first thing they are told is for how long. */
const LASTING = ['breath', 'fire', 'freeze', 'glitch', 'fall', 'choir', 'charge'];

/** What is heard, made from what the game has. */
const sounds = (audio) => ({
  hit: () => audio?.hit(), lock: () => audio?.lock(), chime: () => audio?.chime(), boom: (k) => audio?.boom(k), ignite: () => audio?.ignite(), charge: (s) => audio?.charge(s),
  low: (k) => audio?.tone('sine', 78, 30, 0.7 + 0.5 * k, 0.24 * k),
  whoosh: (k) => audio?.burst({ type: 'bandpass', f0: 1900, f1: 260, q: 0.9, vol: 0.3 * k, a: 0.03, d: 0.5 }),
  breath: (s) => { audio?.burst({ type: 'bandpass', f0: 240, f1: 760, q: 1.6, vol: 0.13, a: s * 0.6, d: s * 0.5 }); audio?.tone('sine', 62, 46, s * 1.2, 0.1); },
  fire: (s) => { audio?.burst({ f0: 340, f1: 900, vol: 0.34, a: s * 0.35, d: s * 0.8, brown: true }); for (let i = 0; i < s * 12; i++) audio?.burst({ type: 'bandpass', f0: 1400 + random() * 2600, q: 4, vol: 0.05, a: 0.001, d: 0.03, when: random() * s }); },
  freeze: (s) => { for (let i = 0; i < 16; i++) { const f = 1500 + random() * 2600, w = s * (i / 16) ** 0.8; audio?.tone('sine', f, f * 1.02, 0.25, 0.018, audio.sfx, w); audio?.burst({ type: 'bandpass', f0: 2600 + random() * 3000, q: 5, vol: 0.05, a: 0.001, d: 0.05, when: w }); } },
  crack: () => audio?.debris(7, 0.1, 0.12),
  shatter: () => { audio?.burst({ type: 'highpass', f0: 2600, f1: 5200, vol: 0.2, a: 0.002, d: 0.3 }); audio?.debris(26, 0.09, 0.7); audio?.hit(); },
  glitch: (s) => { for (let i = 0; i < s * 9; i++) { const f = [330, 440, 660, 880, 1320][floor(random() * 5)]; audio?.tone('square', f, f, 0.03, 0.018, audio.sfx, random() * s); } audio?.tone('triangle', 180, 720, s, 0.05); },
  blink: (i) => { audio?.tone('sine', 1500 - i * 180, 180, 0.22, 0.12); audio?.burst({ type: 'bandpass', f0: 3200, f1: 500, q: 1.2, vol: 0.2, a: 0.004, d: 0.18 }); },
  fall: (s) => { audio?.tone('sine', 130, 34, s, 0.17); audio?.burst({ type: 'bandpass', f0: 200, f1: 1500, q: 1.4, vol: 0.12, a: s * 0.85, d: 0.12 }); },
  choir: (s, k = 1) => { for (const [i, f] of [261.6, 329.6, 392, 523.3].entries()) { audio?.tone('triangle', f * k, f * k, s * (0.7 + 0.1 * i), 0.03, audio.sfx, i * 0.16); audio?.tone('sine', f * k * 1.004, f * k * 1.004, s, 0.03, audio.sfx, i * 0.16); } },
  slam: (i) => { audio?.crash(); audio?.tone('sine', 92 - i * 12, 30, 0.45, 0.24); audio?.tone('triangle', 420 - i * 60, 400 - i * 60, 0.5, 0.04); },
});

export const hasBirth = (id) => id in SHOWS;

/** What the Hangar plays for a suit he has unlocked; the same to it as Vikrant's own (dress.js). `born`: its cradle. */
export function createBirth(suit, born, audio) {
  const id = suit.def.id, show = SHOWS[id], { story, clock, total } = tempo(show.pace), stage = createStage(suit, suit.def.colors.glow), { stand, rest } = stander(suit), { root, bank } = suit, { arms, torso, legs, head } = suit.joints;
  const made = show.make({ ...stage, wave: (at, ...how) => stage.wave(clock(at), ...how) }), sfx = sounds(audio), flashes = (show.flash || []).map(([at, k]) => [clock(at), k]), joints = [torso, torso, torso, head, ...arms.flatMap((a) => [a.sh, a.el]), ...legs.flatMap((l) => [l.hip, l.knee])];
  let last = 0, before = 0, jolt = 0; // on the clock, and in the story
  for (const name of LASTING) { const play = sfx[name]; sfx[name] = (s, ...how) => play(clock(ctx.t + s) - clock(ctx.t), ...how); }
  const ctx = {
    suit, root, made, sfx, dust: stage.dust, front: 0,
    once: (at) => before < at && ctx.t >= at, shake: (k) => { jolt = max(jolt, k); },
    hand: (i) => arms[i].hand.localToWorld(V(0, -0.07, 0)), chest: () => torso.getWorldPosition(V()),
    /** Somewhere on him. */
    body: () => joints[floor(random() * joints.length)].getWorldPosition(V()).add(V(random() - 0.5, (random() - 0.5) * 1.6, random() - 0.5).multiplyScalar(0.3)),
  };
  born.held = true; born.set(0); born.u.bornShell.value = 0;
  return {
    total, props: stage.props,
    head: (now) => (story(now) < show.helm ? 'bare' : null),
    caption: (now) => { const t = story(now); return show.says.findLast(([at]) => at <= t)[1]; },
    shines: (now) => !!show.shines?.(story(now)),
    update(now) {
      const t = story(now), dt = max(0, min(0.1, now - last)), [at, long] = show.born;
      ctx.t = t; ctx.front = (t - at) / long;
      const front = ctx.front * (show.slams ? 1 : 1.25) * 1.0;
      born.u.bornAt.value = front < 0 ? -0.001 : front > 3 ? 9 : front;
      const [shell, crack] = show.shell?.(t) || [0, 0]; born.u.bornShell.value = shell; born.u.bornCrack.value = crack;
      stand(t, show.poses, show.lift?.(t) ? 1 : 0);
      bank.position.y = show.lift?.(t) || 0;
      root.updateMatrixWorld(true);
      show.step(t, dt, ctx);
      root.updateMatrixWorld(true);
      stage.update(now, dt, innerHeight * (globalThis.devicePixelRatio || 1));
      jolt *= Math.exp(-5 * dt); last = now; before = t;
    },
    lights(now) {
      const t = story(now), flash = flashes.reduce((n, [at, k]) => n + (now > at ? k * Math.exp(-4.5 * (now - at)) : 0), 0), up = show.light(t);
      return [up, 0.8 + 0.5 * up + flash + (show.burns?.(t) || 0), up + (show.burns?.(t) || 0) * 0.5];
    },
    camera(now) {
      const t = story(now), [a, b, k] = between(show.shots, t), [, az, el, dist, y] = a.map((v, j) => v + (b[j] - v) * k), s = jolt * 0.02;
      return { az: az + sin(now * 71) * s * 0.6, el: el + sin(now * 93) * s, dist, y: y + sin(now * 83) * s, view: show.view?.(t) };
    },
    dispose(keep) { rest(); root.position.x = root.position.z = 0; root.visible = true; born.held = false; born.done(); stage.dispose(keep); },
  };
}
