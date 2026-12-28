import * as THREE from 'three';
import { matrix } from './districts.js';
import { LEAN } from './lean.js';
import { tint, box, merge, along, mirrored } from './pieces.js';
import { RAIL, CAR, carriage, plainCarriage, trainSigns, insideMaterial, steelMaterial } from './train.js';

// The elevated metro: a concrete viaduct on pillars down the middle of the street at x = 0, running
// north and south for ever, with white and blue trains both ways and a station every eight blocks.
// Only what lies around the player is drawn or solid.

const SPAN = 104 / 3;      // metres from pillar to pillar: three to a block
const FIRST = SPAN / 2;    // and the first of them this far from the middle of a junction, clear of its crossings
const NEAR = 420, FAR = 2300; // full detail within the first, a plain shape out to the second
const SOLID = 700;         // solid this far out, so that shots and enemies meet it too
const STOPS = 832, STOP = -260; // a station every so many metres, one of them here
const DECK = 8.9;          // and of the underside of the deck
const TRACK = 2.05;        // each track from the middle
const GAP = 0.6, CARS = 3;
const DETAIL = 120;        // trains are seen into this far off
const WIRES = 5;           // and wires hang over this many spans either way
const REST = 14, RUN = 44; // seconds a train stands, and takes to the next station

const BLUE = 0x274a86;
const PI = Math.PI;

// ------------------------------------------------------------------
// Viaduct
// ------------------------------------------------------------------
const CONCRETE = 0xa89f8f, PALE = 0xb9b0a0, UNDER = 0x8d8578, BED = 0x4d4842;
const deckSection = () => mirrored([[0, DECK, UNDER], [2.2, DECK, UNDER], [3.1, 9.5, UNDER], [4.7, 9.85, PALE], [4.7, 10.72, CONCRETE], [4.76, 10.78, PALE], [4.76, 11.25, PALE], [4.45, 11.25, CONCRETE], [4.45, 10.18, BED], [0, 10.18, BED]]);

function deck() {
  const rails = [-1, 1].flatMap((s) => [-0.72, 0.72].map((x) => box(0.09, 0.17, SPAN, s * TRACK + x, RAIL - 0.09, 0, 0x6f6a66)));
  // each rail on a concrete strip of its own, held down every 70 cm
  const strips = [-1, 1].flatMap((s) => [-0.72, 0.72].map((x) => box(0.62, 0.09, SPAN, s * TRACK + x, 10.205, 0, 0x8b8376)));
  const n = 50, clips = [-1, 1].flatMap((s) => [-0.72, 0.72].flatMap((x) => Array.from({ length: n }, (_, i) => tint(new THREE.PlaneGeometry(0.4, 0.2).rotateX(-PI / 2).translate(s * TRACK + x, 10.272, ((i + 0.5) / n - 0.5) * SPAN), 0x36322e))));
  return merge([along(deckSection(), -SPAN / 2, SPAN / 2), ...rails, ...strips, ...clips,
    ...[-1, 1].map((s) => box(0.03, 1.36, 0.08, s * 4.72, 10.56, SPAN / 2, 0x3a3733))]); // the joint between two spans
}

/** The pillar without its painted shaft: a striped plinth and a head that opens out under the deck. */
function pillar() {
  const list = [];
  for (let i = 0; i < 4; i++) list.push(box(2.5, 0.22, 2.5, 0, 0.11 + i * 0.22, 0, i % 2 ? 0x191a1c : 0xc79a1e));
  list.push(box(2.5, 0.12, 2.5, 0, 0.94, 0, CONCRETE));
  // [height, half width across the street, half depth]
  const rings = [[6.4, 0.95, 0.95], [7.2, 1.15, 0.97], [7.9, 1.75, 1.02], [8.45, 2.7, 1.1], [DECK, 3.6, 1.15]];
  const at = [], v = (k, sx, sz) => [sx * rings[k][1], rings[k][0], sz * rings[k][2]];
  const turn = [[1, 1], [1, -1], [-1, -1], [-1, 1]];
  for (let k = 0; k + 1 < rings.length; k++) turn.forEach((a, i) => {
    const b = turn[(i + 1) % 4], q = [v(k, ...a), v(k, ...b), v(k + 1, ...b), v(k + 1, ...a)];
    for (const p of [q[0], q[1], q[2], q[0], q[2], q[3]]) at.push(...p);
  });
  const head = new THREE.BufferGeometry();
  head.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  head.computeVertexNormals();
  return merge([...list, tint(head, CONCRETE)]);
}

/** Four paintings, one to each side of a pillar's shaft: a lotus, an elephant, peacock feathers and the sun. */
function murals() {
  const W = 256, H = 736, c = document.createElement('canvas');
  c.width = W * 4; c.height = H;
  const g = c.getContext('2d');
  const oval = (x, y, rx, ry, fill, turn = 0) => { g.fillStyle = fill; g.beginPath(); g.ellipse(x, y, rx, ry, turn, 0, PI * 2); g.fill(); };
  const petals = (x, y, n, r, long, wide, fill, turn = 0) => { for (let i = 0; i < n; i++) { const a = turn + (i / n) * PI * 2; oval(x + Math.cos(a) * r, y + Math.sin(a) * r, long, wide, fill, a); } };
  const flower = (x, y, r, a, b, heart) => { petals(x, y, 12, r * 0.62, r * 0.4, r * 0.17, a); petals(x, y, 12, r * 0.4, r * 0.3, r * 0.13, b, 0.26); oval(x, y, r * 0.2, r * 0.2, heart); };
  const border = (a, b) => { for (const y of [0, H - 46]) { g.fillStyle = a; g.fillRect(0, y, W, 46); for (let x = 16; x < W; x += 32) { oval(x, y + 23, 12, 16, b); oval(x, y + 23, 5, 8, a); } } };
  const grounds = ['#0e7c78', '#d8701a', '#a32262', '#23398c'];
  grounds.forEach((ground, k) => {
    g.save(); g.translate(k * W, 0); g.beginPath(); g.rect(0, 0, W, H); g.clip();
    g.fillStyle = ground; g.fillRect(0, 0, W, H);
    if (k === 0) { // lotuses on their stems
      g.strokeStyle = '#8fc65a'; g.lineWidth = 9;
      for (const [x, y] of [[84, 190], [176, 360], [92, 520]]) { g.beginPath(); g.moveTo(128, H); g.quadraticCurveTo(x < 128 ? 40 : 216, y + 160, x, y); g.stroke(); }
      for (const [x, y, r] of [[84, 190, 88], [176, 360, 78], [92, 520, 72]]) flower(x, y, r, '#e95a93', '#ffd0dd', '#f6c544');
      for (const [x, y, t] of [[196, 196, 0.5], [54, 366, -0.5], [198, 560, 0.4]]) { oval(x, y, 46, 20, '#5da447', t); oval(x, y, 34, 5, '#a5d36a', t); }
    } else if (k === 1) { // an elephant in its finery
      const grey = '#4a5568';
      oval(128, 410, 92, 70, grey); oval(58, 372, 46, 50, grey);
      for (const x of [70, 112, 158, 196]) { g.fillStyle = grey; g.fillRect(x - 15, 440, 30, 96); g.fillStyle = '#f3c843'; g.fillRect(x - 15, 512, 30, 9); }
      g.strokeStyle = grey; g.lineWidth = 24; g.lineCap = 'round'; g.beginPath(); g.moveTo(34, 390); g.quadraticCurveTo(6, 470, 32, 500); g.stroke();
      oval(80, 374, 26, 40, '#66718a'); oval(44, 360, 5, 5, '#fff');
      g.fillStyle = '#b3173f'; g.beginPath(); g.moveTo(84, 350); g.lineTo(186, 350); g.lineTo(202, 440); g.lineTo(76, 440); g.fill();
      for (let i = 0; i < 6; i++) oval(88 + i * 21, 438, 8, 8, '#f6d04d');
      flower(136, 394, 32, '#f6d04d', '#fff2c4', '#b3173f');
      flower(128, 170, 92, '#f7d24a', '#b3173f', '#fff2c4'); flower(52, 620, 34, '#f7d24a', '#fff', '#b3173f'); flower(198, 620, 34, '#f7d24a', '#fff', '#b3173f');
    } else if (k === 2) { // peacock feathers
      for (const [x, y, t] of [[66, 160, -0.2], [186, 210, 0.2], [126, 330, 0], [56, 440, -0.2], [196, 480, 0.2], [122, 600, 0]]) {
        oval(x, y, 48, 72, '#1c8f5e', t); oval(x, y + 6, 36, 54, '#d8b43a', t); oval(x, y + 12, 27, 38, '#1fa7b5', t); oval(x, y + 20, 15, 20, '#14235e', t);
      }
    } else { // the sun over the waves
      petals(128, 230, 16, 104, 32, 10, '#f39a24'); petals(128, 230, 16, 90, 20, 8, '#fbd34e', 0.2);
      oval(128, 230, 76, 76, '#f6b52c'); oval(104, 218, 8, 11, '#6d2b0c'); oval(152, 218, 8, 11, '#6d2b0c');
      g.strokeStyle = '#6d2b0c'; g.lineWidth = 6; g.beginPath(); g.arc(128, 236, 34, 0.3, PI - 0.3); g.stroke();
      for (let r = 0; r < 6; r++) for (let x = -20; x < W + 40; x += 48) { g.strokeStyle = r % 2 ? '#58c1d6' : '#e9f4f0'; g.lineWidth = 9; g.beginPath(); g.arc(x + (r % 2) * 24, 470 + r * 36, 24, PI, 0); g.stroke(); }
    }
    border(['#f0b429', '#7a1640', '#f0b429', '#d8502a'][k], ['#a32262', '#f6d04d', '#0e7c78', '#f8e3a0'][k]);
    g.restore();
  });
  // some years of rain and exhaust on all of it
  for (let i = 0; i < 240; i++) { const x = (i * 97.3) % (W * 4); g.fillStyle = `rgba(60,48,38,${0.03 + (i % 7) * 0.012})`; g.fillRect(x, 0, 2 + (i % 5) * 2, 40 + (i * 53) % 420); }
  const low = g.createLinearGradient(0, H - 190, 0, H);
  low.addColorStop(0, 'rgba(84,62,44,0)'); low.addColorStop(1, 'rgba(84,62,44,0.55)');
  g.fillStyle = low; g.fillRect(0, H - 190, W * 4, 190);
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  return map;
}
const post = () => box(1.9, 5.5, 1.9, 0, 3.7, 0, CONCRETE);
function shaft() {
  const g = new THREE.BoxGeometry(1.9, 5.5, 1.9).toNonIndexed(), uv = g.attributes.uv;
  const side = [0, 1, 0, 0, 2, 3]; // three.js lists a box's faces as +x -x +y -y +z -z
  for (let i = 0; i < uv.count; i++) uv.setX(i, (uv.getX(i) + side[Math.floor(i / 6)]) / 4);
  return g.translate(0, 3.7, 0);
}

/** One span in a few dozen triangles. */
function plainSpan() {
  return merge([along(mirrored([[0, DECK, UNDER], [3.1, 9.3, UNDER], [4.7, 9.85, PALE], [4.7, 11.25, PALE], [4.45, 11.25, CONCRETE], [4.45, 10.2, 0x57514b], [0, 10.2, 0x57514b]]), -SPAN / 2, SPAN / 2),
    ...[-1, 1].map((s) => box(1.5, 0.12, SPAN, s * TRACK, RAIL - 0.09, 0, 0x6b655e)), // the rails and what lies between them, run together
    box(1.9, 7.4, 1.9, 0, 3.7, 0, 0x8a7566), box(5, 1.4, 2.1, 0, 8.2, 0, CONCRETE)]);
}

// ------------------------------------------------------------------
// Station
// ------------------------------------------------------------------
const HALL = 36;   // half its length
const LIFT = 22;   // the lifts down to each side of the street stand this far from its middle, clear of parked cars
const EAVES = 14.3, RISE = 3.3, WIDE = 9.6; // the vault over it
const ARC = (WIDE * WIDE + RISE * RISE) / (2 * RISE);
const vault = (x) => EAVES + RISE - ARC + Math.sqrt(ARC * ARC - x * x);
function station() {
  const list = [], glass = [], steel = 0x767d86;
  const steps = Array.from({ length: 13 }, (_, i) => WIDE * Math.cos((i / 12) * PI)); // more of them where it is steep
  list.push(along([...steps.map((x, i) => [x, vault(x), i < 12 ? (i % 4 === 1 ? 0x8fa3b4 : 0x5f7a93) : 0x4c5a68]),
    ...[...steps].reverse().map((x) => [x, vault(x) - 0.14, 0x8d9296])], -HALL - 2, HALL + 2, 0x5f7a93));
  for (let z = -HALL; z <= HALL; z += 9) { // its ribs, and the posts they stand on
    for (let i = 0; i < 12; i++) {
      const u = steps[i], v = steps[i + 1], h = vault(u) - 0.3, k = vault(v) - 0.3;
      list.push(tint(new THREE.BoxGeometry(Math.hypot(u - v, h - k) + 0.05, 0.26, 0.2).rotateZ(Math.atan2(h - k, u - v)).translate((u + v) / 2, (h + k) / 2, z), steel));
    }
    for (const s of [-1, 1]) list.push(box(0.24, 4.2, 0.24, s * 8.7, 12.7, z, steel));
  }
  for (const s of [-1, 1]) {
    // the platform, the wall behind it and what holds them up
    list.push(box(4, 1.05, HALL * 2, s * 6.7, RAIL + 0.47, 0, 0x968d80), box(1.2, 0.2, HALL * 2, s * 4.2, RAIL + 0.89, 0, 0x968d80), // its edge reaches out to the doors
      box(0.35, 0.03, HALL * 2, s * 4.1, RAIL + 1.0, 0, 0x7d5a10));
    list.push(box(0.12, 0.9, HALL * 2, s * 8.66, RAIL + 1.45, 0, BLUE), box(0.16, 0.08, HALL * 2, s * 8.66, RAIL + 2.6, 0, steel));
    list.push(box(0.2, 0.3, HALL * 2 + 4, s * WIDE, EAVES - 0.1, 0, 0x4c5a68));
    for (const z of [-SPAN, 0, SPAN]) {
      const arm = new THREE.BoxGeometry(5.2, 1.5, 1.6), p = arm.attributes.position;
      for (let i = 0; i < p.count; i++) if (p.getX(i) * s > 0 && p.getY(i) < 0) p.setY(i, 0.45); // tapering outwards
      arm.computeVertexNormals();
      list.push(tint(arm.translate(s * 6, RAIL - 1, z), CONCRETE));
    }
    for (const z of [-18, -6, 6, 18]) list.push(box(0.5, 0.08, 2.2, s * 7.7, RAIL + 1.45, z, 0x8c9097), box(0.4, 0.4, 0.1, s * 7.7, RAIL + 1.2, z, 0x5b5f66)); // benches
    // a lift down to the edge of the road
    const z = s * LIFT, x = s * 10.35;
    list.push(box(2.9, 0.25, 2.9, x, 0.12, z, CONCRETE), box(3.1, 0.5, 3.1, x, 14, z, CONCRETE), box(2.9, 13.8, 0.3, x, 6.95, z - 1.35, CONCRETE), box(2.9, 13.8, 0.3, x, 6.95, z + 1.35, CONCRETE));
    for (const y of [3.2, 7, 10.8]) list.push(box(2.8, 0.3, 2.8, x, y, z, CONCRETE));
    for (const e of [-1.35, 1.35]) { // its walls: the line's blue band, the joints between the floors, a plinth
      list.push(box(2.94, 1.1, 0.34, x, 12.7, z + e, BLUE), box(2.94, 0.6, 0.34, x, 0.5, z + e, 0x5f594f));
      for (const y of [3.9, 7.1, 10.3]) list.push(box(2.93, 0.1, 0.33, x, y, z + e, 0x6b645a));
    }
    list.push(box(0.08, 2.3, 1.5, x + s * 1.3, 1.4, z, 0x8c9097), box(0.12, 0.7, 2.3, x + s * 1.36, 3.2, z, BLUE));
    glass.push(box(2.5, 13.6, 2.3, x, 6.95, z, 0x9fc4d8));
  }
  return { frame: merge(list), glass: merge(glass) };
}
function signs() {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#1f3d72'; g.fillRect(0, 0, 1024, 128);
  g.fillStyle = '#d9d4c6'; g.beginPath(); g.arc(66, 64, 44, 0, PI * 2); g.fill();
  g.fillStyle = '#1f3d72'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = 'bold 66px Arial, sans-serif'; g.fillText('M', 66, 68);
  g.fillStyle = '#d9d4c6'; g.font = 'bold 62px "Nirmala UI", "Kohinoor Devanagari", "Noto Sans Devanagari", Arial, sans-serif';
  g.fillText('नगर चौक', 320, 68, 380); g.fillText('NAGAR CHOWK METRO', 760, 68, 480);
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  const board = (x, z, turn) => new THREE.PlaneGeometry(14, 1.75).rotateY(turn).translate(x, RAIL + 2.3, z);
  const geometry = merge([-1, 1].flatMap((s) => [-20, 4].map((z) => board(s * 8.86, z, s * PI / 2)))
    .concat([-1, 1].flatMap((s) => [new THREE.PlaneGeometry(6, 0.75).rotateY(s > 0 ? 0 : PI).translate(0, 16.35, s * (HALL + 1.7))])));
  return { geometry, material: new THREE.MeshStandardMaterial({ map, roughness: 0.6 }) };
}

// ------------------------------------------------------------------
// Overhead line
// ------------------------------------------------------------------
const WIRE = RAIL + 4.75; // what the trains draw their power from
const STEEL = 0x7b8188;
/** A mast between the tracks, over the pillar, with an arm out to each. */
function mast() {
  const list = [box(0.2, 5.6, 0.2, 0, RAIL + 2.7, 0, STEEL), box(0.5, 0.12, 0.5, 0, RAIL - 0.1, 0, CONCRETE)];
  for (const s of [-1, 1]) {
    const arm = (x0, y0, x1, y1, w) => list.push(tint(new THREE.BoxGeometry(Math.hypot(x1 - x0, y1 - y0), w, w).rotateZ(Math.atan2(y1 - y0, x1 - x0)).translate((x0 + x1) / 2, (y0 + y1) / 2, 0), STEEL));
    arm(0, RAIL + 5.35, s * TRACK, RAIL + 5.42, 0.06);
    arm(0, RAIL + 4.5, s * TRACK, RAIL + 5.36, 0.06);
    arm(s * 0.9, RAIL + 4.9, s * TRACK, WIRE + 0.04, 0.045);
    for (const y of [5.35, 4.5]) list.push(tint(new THREE.CylinderGeometry(0.075, 0.075, 0.3, 7).rotateZ(PI / 2).translate(s * 0.28, RAIL + y + (y < 5 ? 0.12 : 0), 0), 0x6e3b26)); // insulators
  }
  return merge(list);
}
/** One span of the wires: the upper sags from mast to mast and holds the lower one level. */
function wires() {
  const list = [], hang = (z) => RAIL + 5.4 - 0.42 * (1 - (1 - Math.abs(z) / (SPAN / 2)) ** 2), n = 10;
  for (const s of [-1, 1]) {
    list.push(box(0.028, 0.028, SPAN, s * TRACK, WIRE, 0, 0x3a3532));
    for (let i = 0; i < n; i++) {
      const a = (i / n - 0.5) * SPAN, b = ((i + 1) / n - 0.5) * SPAN, y = hang(a), v = hang(b);
      list.push(tint(new THREE.BoxGeometry(0.028, 0.028, Math.hypot(b - a, v - y)).rotateX(-Math.atan2(v - y, b - a)).translate(s * TRACK, (y + v) / 2, (a + b) / 2), 0x3a3532));
      if (i) list.push(box(0.016, y - WIRE, 0.016, s * TRACK, (y + WIRE) / 2, a, 0x3a3532));
    }
  }
  return merge(list);
}

const AHEAD = new THREE.Color(1.5, 1.45, 1.3), BEHIND = new THREE.Color(1.1, 0.04, 0.02);
const ease = (t) => t * t * (3 - 2 * t);

export class Metro {
  /** city: for its boxes, solids and the hour of day. */
  constructor(group, city) {
    this.city = city;
    this.clock = 20;
    this.tiles = new Map(); // span number -> its collision boxes
    this.at = 1e9;
    const concrete = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 });
    concrete.surface = 4;
    concrete.onBeforeCompile = (shader) => { // rain marks down the parapets and the pillars
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vStain;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvStain = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xyz;');
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>
        varying vec3 vStain;
        float metroHash(float n) { return fract(sin(n * 91.3458) * 47453.5453); }
        float metroRun(float n) { float i = floor(n), f = fract(n); return mix(metroHash(i), metroHash(i + 1.0), f * f * (3.0 - 2.0 * f)); }`)
        .replace('#include <color_fragment>', `#include <color_fragment>
        float upright = 1.0 - smoothstep(0.3, 0.7, abs(normalize(cross(dFdx(vStain), dFdy(vStain))).y));
        float run = vStain.z + vStain.x, wet = metroRun(run * 1.7) * metroRun(run * 0.45);
        diffuseColor.rgb *= 1.0 - 0.2 * smoothstep(0.2, 0.75, wet) * upright * step(1.0, vStain.y);
        diffuseColor.rgb *= 0.9 + 0.14 * metroRun(vStain.z * 0.31) * metroRun(vStain.x * 0.4 + 9.0);`);
    };
    concrete.customProgramCacheKey = () => 'metro-concrete';
    const body = steelMaterial(), inside = insideMaterial(city.uniforms.uNight);
    const tinted = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.06, metalness: 0.5, transparent: true, opacity: 0.34, depthWrite: false });
    const lamp = new THREE.MeshBasicMaterial({ vertexColors: true });
    const pane = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.08, metalness: 0.4, transparent: true, opacity: 0.6, depthWrite: false });
    const make = (geometry, material, n, shadow = false) => {
      const m = new THREE.InstancedMesh(geometry, material, n);
      m.count = 0;
      m.frustumCulled = false;
      m.castShadow = shadow;
      m.receiveShadow = true;
      group.add(m);
      return m;
    };
    const close = Math.ceil((NEAR * 2) / SPAN) + 2, hall = station(), names = signs(), lead = carriage(true), mid = carriage(false), far = [plainCarriage(true), plainCarriage(false)], boards = trainSigns();
    this.near = [make(deck(), concrete, close, true), make(pillar(), concrete, close, true), make(mast(), concrete, close)];
    this.wires = make(wires(), concrete, WIRES * 2 + 1);
    this.posts = make(post(), concrete, close, true);
    this.shafts = make(shaft(), new THREE.MeshStandardMaterial({ map: murals(), roughness: 0.85 }), close, true);
    this.far = make(plainSpan(), concrete, Math.ceil((FAR * 2) / SPAN) + 2);
    const halls = Math.ceil((FAR * 2) / STOPS) + 1;
    this.halls = [make(hall.frame, concrete, halls, true), make(names.geometry, names.material, halls), make(hall.glass, pane, halls)];
    const sets = halls * 2 + 2;
    // [seen into, from further off] for the cars at the ends and those between
    const parts = (car, n) => [make(car.paint, body, n, true), make(car.inside, inside, n), make(car.signs, boards, n), make(car.glass, tinted, n)];
    this.leads = [parts(lead, 12), [make(far[0].paint, body, sets * 2)]];
    this.mids = [parts(mid, 6 * (CARS - 2)), [make(far[1].paint, body, sets * (CARS - 2))]];
    this.lamps = make(lead.lamps, lamp, sets * 2);
    this.lamps.receiveShadow = false;
    this.trains = []; // solid, as they stand this frame
    this.passing = []; // those near enough to hear: { x, z, half, v }, v in metres a second
    this.came = [0, 0];
    city.solids.movers.push(() => this.trains);
  }

  /** Lays the track, the stations and what is solid of them round z. */
  lay(z) {
    const span = Math.round((z - FIRST) / SPAN);
    if (span === this.at) return;
    this.at = span;
    const reach = Math.ceil(FAR / SPAN), close = Math.floor(NEAR * LEAN.reach / SPAN);
    let n = 0, f = 0, bare = 0, art = 0;
    for (let k = span - reach; k <= span + reach; k++) {
      const m = matrix(0, 0, FIRST + k * SPAN);
      if (Math.abs(k - span) > close) { this.far.setMatrixAt(f++, m); continue; }
      for (const mesh of this.near) mesh.setMatrixAt(n, m);
      n++;
      if (k % 3) this.posts.setMatrixAt(bare++, m);
      else this.shafts.setMatrixAt(art++, matrix(0, 0, FIRST + k * SPAN, 1, 1, 1, ((k / 3) & 3) * PI / 2)); // one in three is painted
    }
    this.far.count = f;
    for (const mesh of this.near) mesh.count = n;
    this.posts.count = bare;
    this.shafts.count = art;
    let h = 0;
    for (let k = Math.ceil((z - FAR - STOP) / STOPS); STOP + k * STOPS <= z + FAR; k++) {
      for (const mesh of this.halls) mesh.setMatrixAt(h, matrix(0, 0, STOP + k * STOPS));
      h++;
    }
    for (const mesh of this.halls) mesh.count = h;
    for (let k = -WIRES; k <= WIRES; k++) this.wires.setMatrixAt(k + WIRES, matrix(0, 0, FIRST + (span + k) * SPAN));
    this.wires.count = WIRES * 2 + 1;
    for (const mesh of [this.far, this.wires, ...this.near, this.posts, this.shafts, ...this.halls]) mesh.instanceMatrix.needsUpdate = true;

    const wide = Math.ceil(SOLID / SPAN);
    for (const [k, boxes] of this.tiles) {
      if (Math.abs(k - span) <= wide) continue;
      for (const b of boxes) this.city.removeBox(b);
      this.tiles.delete(k);
    }
    for (let k = span - wide; k <= span + wide; k++) if (!this.tiles.has(k)) this.tiles.set(k, this.solid(k));
  }

  /** The boxes of span k, and of the station if one has its middle there. */
  solid(k) {
    const z = FIRST + k * SPAN, a = z - SPAN / 2, b = z + SPAN / 2, list = [];
    // `over`: there is a way underneath, for those who are lower
    const put = (x0, x1, z0, z1, y0, y1, slope = null) => { const it = this.city.addBox(x0, x1, z0, z1, y0, y1, false, slope); it.over = y0 > 0; list.push(it); };
    put(-1, 1, z - 1, z + 1, 0, DECK);
    put(-2.4, 2.4, z - 1.05, z + 1.05, 7.9, DECK);
    put(-4.7, 4.7, a, b, DECK + 0.2, RAIL - 0.1);
    put(-0.12, 0.12, z - 0.12, z + 0.12, RAIL - 0.1, RAIL + 5.5); // the mast
    for (const s of [-1, 1]) put(Math.min(s * 4.4, s * 4.75), Math.max(s * 4.4, s * 4.75), a, b, RAIL - 0.2, 11.25);
    const hall = STOP + Math.round((z - STOP) / STOPS) * STOPS;
    if (Math.abs(hall - z) > 1) return list; // one pillar stands under the middle of each
    for (const s of [-1, 1]) {
      const side = (x0, x1) => [Math.min(s * x0, s * x1), Math.max(s * x0, s * x1)], lift = hall + s * LIFT;
      put(...side(4.7, 8.75), hall - HALL, hall + HALL, RAIL - 0.3, RAIL + 1);
      put(...side(3.6, 4.7), hall - HALL, hall + HALL, RAIL + 0.8, RAIL + 1);
      put(...side(8.6, 8.8), hall - HALL, hall + HALL, RAIL + 0.9, RAIL + 2.65);
      put(...side(8.9, 11.8), lift - 1.5, lift + 1.5, 0, 14.25);
    }
    const strip = WIDE / 12;
    for (let i = -12; i < 12; i++) {
      const x = i * strip, top = vault(x + strip / 2);
      put(x, x + strip, hall - HALL - 2, hall + HALL + 2, top - 0.5, top);
    }
    return list;
  }

  /** How far a train has come since it last left the station at `STOP`, for either way. */
  progress(clock) {
    const t = clock % (REST + RUN);
    return STOPS * ease(Math.max(0, t - REST) / RUN);
  }

  update(dt, focus) {
    this.clock += dt;
    this.lay(focus.z);
    const lead = [0, 0], mid = [0, 0];
    let lamps = 0;
    this.trains.length = this.passing.length = 0;
    for (const dir of [1, -1]) {
      // they keep to the left, and one way runs half a turn behind the other
      const x = dir * TRACK, gone = dir * this.progress(this.clock + (dir < 0 ? (REST + RUN) / 2 : 0));
      const way = dir > 0 ? 0 : 1, moved = Math.abs(gone - this.came[way]), v = dt > 0 && moved < 50 ? moved / dt : 0;
      this.came[way] = gone;
      for (let k = Math.ceil((focus.z - FAR + 200 - STOP - gone) / STOPS); STOP + k * STOPS + gone < focus.z + FAR - 200; k++) {
        const middle = STOP + k * STOPS + gone;
        for (let i = 0; i < CARS; i++) {
          const z = middle + (i - (CARS - 1) / 2) * (CAR + GAP), end = i === 0 || i === CARS - 1;
          const m = matrix(x, 0, z, 1, 1, 1, end && i === 0 ? PI : 0);
          const cars = end ? this.leads : this.mids, count = end ? lead : mid, off = Math.abs(z - focus.z) > DETAIL * LEAN.reach || count[0] === cars[0][0].instanceMatrix.count ? 1 : 0;
          for (const mesh of cars[off]) mesh.setMatrixAt(count[off], m);
          count[off]++;
          if (end) { // white lamps in front, red behind
            this.lamps.setMatrixAt(lamps, m);
            this.lamps.setColorAt(lamps++, (i === 0) === (dir < 0) ? AHEAD : BEHIND);
          }
        }
        if (Math.abs(middle - focus.z) < 260) this.passing.push({ x, z: middle, half: (CAR * CARS) / 2, v });
        if (Math.abs(middle - focus.z) < 60) this.trains.push({ x, z: middle, yaw: 0, hw: 1.45, hl: (CAR * CARS + GAP * (CARS - 1)) / 2, y0: RAIL, y1: RAIL + 3.9 });
      }
    }
    for (const [cars, count] of [[this.leads, lead], [this.mids, mid]]) cars.forEach((list, off) => {
      for (const mesh of list) { mesh.count = count[off]; mesh.instanceMatrix.needsUpdate = true; }
    });
    this.lamps.count = lamps;
    this.lamps.instanceMatrix.needsUpdate = this.lamps.instanceColor.needsUpdate = true;
  }
}
