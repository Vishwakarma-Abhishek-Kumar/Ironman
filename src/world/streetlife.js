import * as THREE from 'three';
import { LEAN, ranged } from './lean.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mulberry32 } from '../core/util.js';
import { blobShadow } from './people.js';
import { cartWares, makeWareMaterial } from './wares.js';
import { canvasTexture } from './facade.js';

// The part of the crowd that follows the player. Blocks are peopled as they come near, from
// their position alone, and emptied once left behind: passers-by wherever the designed city
// ends, and everywhere the people at work (tea stalls, road crews, bus queues) and a
// pool of delivery riders on the roads round about.

const REACH = 300;      // blocks closer than this are peopled (inside the crowd's own range)
const DROP = 370;       // and emptied beyond this
const PER_FRAME = 3;    // new blocks a frame
const RIDERS = 40, LOCALS = 36, CYCLES = 4; // most of them keep to the player's own two roads; one in so many is on a bicycle
const STALL_RANGE = 115; // the many people round the fruit carts and stalls are not drawn beyond this
const WORK_RANGE = 170;  // nor whoever works, waits or sits about in the street beyond this
// where who sells there stands: across, ahead, up and which way turned. At a stall that is beside the
// counter, since the shelf of jars at the back would hide them
const COUNTERS = { stall: [1.7, 0.02, 0, 0.45 - Math.PI / 2], kiosk: [-0.1, 0.87, 0.15, 0] };
const WARES_FAR = 30;  // beyond this a cart's goods are only lumps of colour
const WARES_GONE = 110; // and beyond this not drawn at all
const RIDE_REACH = 260; // a rider further off than this is sent round to a road nearby
const LOCAL_REACH = 150; // or than this, for those who keep to the player's own roads
const TRACKS = [5.6, 6.4, 7.2], CYCLE_LANE = 7.9; // metres from the middle of the road, between traffic and parked cars: scooters go up to three abreast

const PI = Math.PI;
// the seats of a tea cart, metres along from its middle: a table, a bench on the far side of it and
// stools at [x, z], the first of them drawn up to the table. All as high as people sit (people.js).
const SEAT = 0.475, TABLE = 2.15, BENCH = 0.72, STOOLS = [[TABLE - 0.74, 0], [-1.32, -0.34], [-1.66, 0.2]];
// ground shadows of the props: [along the kerb, across, and how far from the middle]; the tea cart's
// seats have one of their own
const FOOTPRINT = { cart: [[2.6, 1.9, 0], [2.3, 1.3, 2.2]], cone: [[0.8, 0.8, 0]], jack: [[0.6, 0.6, 0]] };
const BROLLIES = 3; // kinds of umbrella
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _one = new THREE.Vector3(1, 1, 1);
const _size = new THREE.Vector3();
const _spot = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

const colors = (list) => list.map((c) => new THREE.Color(c));
// cotton in the sun: white, cream and sky blue among reds, oranges and pinks (none too pale, or it glows)
const TOPS = colors([0xc6c0b4, 0x8fb1c6, 0xbfb397, 0x8d9297, 0x7a282b, 0xc2bdb3, 0x6a90b2, 0xa8adb0, 0xa98238, 0x47708c, 0xbdb49f, 0x96332a, 0x3c7068]);
const PANTS = colors([0x26272b, 0x2b3850, 0x6c5e45, 0x2a2725, 0x3d3f44, 0x3f4f69, 0x4d4135]);
const SKIN = colors([0xb8835c, 0x8f5c3c, 0xa6734d, 0x71452c, 0xc49068, 0x99663f, 0x5c3824]);
const HAIR = colors([0x100c0a, 0x1a120d, 0x0d0c0d, 0x2a1b12, 0x15100d, 0x35302c, 0x1f1510, 0x5f5a55]);
const APRONS = colors([0x8c2f26, 0x2f6a4a, 0x2c5480, 0xa8761c]);
const HIVIS = colors([0xff7a12, 0xcfee1f]);
const HARDHATS = colors([0xf5c518, 0xf2f2ee, 0xff7a12]);
const SHIRTS = colors([0xb8412f, 0x23795a, 0xc4842a, 0x33609f, 0xd8d2c4, 0x7a2f58, 0x4f7f9a]);
const HELMETS = colors([0x17181c, 0xd2d0ca, 0x8f1c1c, 0x1c3f7a, 0x17181c]);
const SCOOTERS = colors([0xb3271e, 0x1f5fa8, 0xd9d9d4, 0x25272c, 0x2f8f9d, 0xc99a1c]);

// Everything lettered or painted on the street pieces, on one sheet: name: [left, top, width, height]
// in pixels. Its bottom left corner is white, and there every plain surface takes its colour from.
const SHEET = 1024, BLANK = 6 / SHEET;
const PRINTS = {
  side: [0, 0, 768, 212], menu: [776, 0, 248, 330], poster: [0, 220, 320, 505], route: [328, 220, 264, 412], flag: [600, 220, 168, 168],
  wet: [600, 396, 128, 84], dry: [736, 396, 128, 84], fascia: [0, 738, 1008, 64], works: [0, 812, 448, 176], bands: [512, 812, 448, 60],
};
const FACE = '"Nirmala UI", "Kohinoor Devanagari", "Noto Sans Devanagari", Arial, sans-serif';

function drawPrints(g) {
  const cream = '#c4b48c', ink = '#1c1614', yellow = '#b67c08', maroon = '#6d1c16';
  const fill = (c, x, y, w, h) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
  const shape = (c, points) => { g.fillStyle = c; g.beginPath(); points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.fill(); };
  const oval = (c, x, y, rx, ry) => { g.fillStyle = c; g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, PI * 2); g.fill(); };
  const text = (words, x, y, size, c, most, align = 'center') => {
    g.font = `bold ${size}px ${FACE}`; g.textAlign = align; g.textBaseline = 'middle'; g.fillStyle = c; g.fillText(words, x, y, most);
  };
  const line = (c, thick, x, y, w, h) => { g.strokeStyle = c; g.lineWidth = thick; g.strokeRect(x, y, w, h); };
  fill('#5a5048', 0, 0, SHEET, SHEET);
  // the barrier's boards first, as their slanting ends run over
  fill(yellow, 512, 812, 448, 60);
  for (let x = 500; x < 980; x += 84) shape('#17171a', [[x, 812], [x + 42, 812], [x + 2, 872], [x - 40, 872]]);
  fill('#5a5048', 440, 800, 72, 80); fill('#5a5048', 960, 800, 64, 80);

  { // the tea cart's side: painted planks, a border of diamonds, and what it sells
    fill(maroon, 0, 0, 768, 212);
    for (const y of [70, 141]) fill('#4c120e', 0, y, 768, 3);
    for (let k = 0; k < 90; k++) fill(k % 2 ? 'rgba(20,6,4,0.16)' : 'rgba(190,110,70,0.10)', (k * 97) % 768, (k * 53) % 212, 30 + ((k * 31) % 90), 2); // brush and wear
    line(yellow, 5, 9, 9, 750, 194);
    for (let x = 34; x < 768; x += 35) shape('#1f6157', [[x, 13], [x + 9, 22], [x, 31], [x - 9, 22]]);
    text('चाय', 232, 100, 106, '#160605', 330); text('चाय', 228, 96, 106, yellow, 330);
    text('CHAI', 532, 98, 100, '#160605', 330); text('CHAI', 528, 94, 100, cream, 330);
    text('मसाला · अदरक · इलायची', 384, 176, 34, cream, 330); // between the wheels
  }
  { // the board hung on its post, with the prices
    fill('#123f3a', 776, 0, 248, 330); line(cream, 4, 785, 9, 230, 312);
    text('चाय', 900, 62, 84, yellow, 210); text('CHAI', 900, 128, 54, cream, 200);
    fill(cream, 800, 160, 200, 3);
    [['कटिंग', '₹10'], ['मसाला', '₹15'], ['कॉफ़ी', '₹20']].forEach(([what, price], i) => {
      text(what, 800, 190 + i * 46, 33, cream, 118, 'left'); text(price, 1000, 190 + i * 46, 33, yellow, 76, 'right');
    });
  }
  { // the bus shelter's poster: filter coffee in a steel tumbler, stood in its bowl
    fill('#7a2c1c', 0, 220, 320, 505); fill('#8f3a22', 14, 234, 292, 477);
    oval('#a5522c', 160, 505, 132, 132);
    text('फ़िल्टर कॉफ़ी', 160, 282, 56, cream, 276); text('FILTER COFFEE', 160, 336, 36, yellow, 270);
    g.strokeStyle = '#c9a98a'; g.lineWidth = 5;
    for (const x of [130, 160, 190]) { g.beginPath(); g.moveTo(x, 418); g.quadraticCurveTo(x - 14, 402, x, 388); g.quadraticCurveTo(x + 14, 374, x, 360); g.stroke(); }
    const steel = ['#5b6064', '#8b9093', '#b4b6b4', '#999d9f', '#6d7276', '#4d5256'];
    // the bowl behind, the tumbler, then the bowl's near side over its foot
    oval('#3f4347', 160, 592, 104, 20);
    steel.forEach((c, i) => {
      const a = i / 6, b = (i + 1) / 6, at = (k, top, foot, y0, y1) => [160 + (k - 0.5) * 2 * top, y0, 160 + (k - 0.5) * 2 * foot, y1];
      const [x0, y0, x1, y1] = at(a, 60, 46, 436, 610), [x2, , x3] = at(b, 60, 46, 436, 610);
      shape(c, [[x0, y0], [x2, y0], [x3, y1], [x1, y1]]);
    });
    oval('#a2a5a5', 160, 436, 66, 15); oval('#5a2d14', 160, 437, 57, 11); oval('#a57a4a', 152, 436, 40, 7);
    steel.forEach((c, i) => {
      const u = (k) => 160 - Math.cos((k / 6) * PI) * 104, v = (k) => 592 + Math.sin((k / 6) * PI) * 19, w = (k) => 160 - Math.cos((k / 6) * PI) * 70;
      shape(c, [[u(i), v(i)], [u(i + 1), v(i + 1)], [w(i + 1), 642 + Math.sin(((i + 1) / 6) * PI) * 9], [w(i), 642 + Math.sin((i / 6) * PI) * 9]]);
    });
    fill(yellow, 14, 664, 292, 47); text('ताज़ा · गरम · ₹20', 160, 689, 33, '#4a130e', 270);
  }
  { // the bus stop's list of routes
    fill('#aca797', 328, 220, 264, 412); fill('#173f6e', 328, 220, 264, 78);
    text('बस स्टॉप', 460, 250, 34, cream, 240); text('BUS STOP', 460, 282, 25, cream, 240);
    [['335E', 'सिटी मार्केट', 'CITY MARKET'], ['500D', 'रिंग रोड', 'RING ROAD'], ['201A', 'रेलवे स्टेशन', 'RAILWAY STN'], ['G4', 'झील पार्क', 'LAKE PARK'], ['45', 'पुराना शहर', 'OLD TOWN']].forEach(([no, hindi, name], i) => {
      const y = 306 + i * 64;
      fill('#8e1f1a', 336, y, 86, 54); text(no, 379, y + 29, 33, cream, 76);
      text(hindi, 430, y + 15, 27, ink, 154, 'left'); text(name, 430, y + 41, 20, ink, 154, 'left');
    });
  }
  { // its flag, a round one: a bus seen from the front
    fill('#173f6e', 600, 220, 168, 168);
    g.strokeStyle = cream; g.lineWidth = 6; g.beginPath(); g.arc(684, 304, 76, 0, PI * 2); g.stroke();
    fill(cream, 646, 250, 76, 66); fill(cream, 640, 262, 6, 22); fill(cream, 722, 262, 6, 22); fill('#173f6e', 653, 262, 62, 28);
    for (const x of [652, 704]) { fill('#173f6e', x, 298, 12, 9); fill(cream, x - 1, 316, 14, 9); }
    text('बस BUS', 684, 346, 27, cream, 104);
  }
  for (const [x, c, hindi, name] of [[600, '#1f5a34', 'गीला', 'WET'], [736, '#1d4778', 'सूखा', 'DRY']]) { // the two bins' labels
    fill('#b3ae9f', x, 396, 128, 84); text(hindi, x + 64, 423, 35, c, 116); text(name, x + 64, 460, 28, c, 116);
  }
  fill('#173f6e', 0, 738, 1008, 64); fill(yellow, 0, 794, 1008, 8); // along the shelter's roof
  for (const x of [252, 756]) { text('बस स्टॉप', x - 96, 771, 39, cream, 190); text('BUS STOP', x + 112, 768, 40, cream, 210); }
  { // men at work: the triangle everybody knows, and the words
    fill(yellow, 0, 812, 448, 176); line(ink, 7, 8, 820, 432, 160);
    shape('#a3211a', [[84, 830], [152, 954], [16, 954]]); shape('#b9b3a4', [[84, 856], [131, 943], [37, 943]]);
    oval(ink, 78, 888, 7, 7); shape(ink, [[74, 896], [86, 898], [90, 916], [98, 936], [90, 938], [80, 920], [72, 938], [62, 938], [72, 914]]);
    shape(ink, [[84, 899], [104, 916], [101, 920], [82, 906]]); shape(ink, [[88, 922], [112, 912], [113, 915], [90, 926]]); shape(ink, [[104, 938], [112, 922], [124, 938]]);
    text('काम चालू है', 296, 876, 60, ink, 260); text('MEN AT WORK', 296, 936, 42, ink, 264);
  }
  fill('#ffffff', 0, SHEET - 16, 16, 16);
}

let painted;
/** The painted metal and wood of the street's pieces, shared by all of them. */
export const streetMaterial = () => (painted ??= new THREE.MeshStandardMaterial({ vertexColors: true, map: canvasTexture(SHEET, SHEET, drawPrints), roughness: 0.65, metalness: 0.15 }));

export const tint = (g, hex) => {
  const geo = g.index ? g.toNonIndexed() : g;
  const c = new THREE.Color(hex), n = geo.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(a, i * 3);
  geo.setAttribute('color', new THREE.BufferAttribute(a, 3));
  geo.attributes.uv.array.fill(BLANK);
  return geo;
};
/** A flat piece facing +z with one of the prints across it, darkened a little by its own colour. */
export const printed = (g, name, hex = 0xe6e2da) => {
  const geo = g.index ? g.toNonIndexed() : g, own = geo.attributes.uv.array.slice(), [x, y, w, h] = PRINTS[name];
  tint(geo, hex);
  geo.attributes.uv.array.forEach((_, i, uv) => { uv[i] = (i % 2 ? SHEET - y - h + own[i] * h : x + own[i] * w) / SHEET; });
  return geo;
};
/** The same print on both sides of a board `thick` deep, upright either way. */
const bothSides = (name, w, h, x, y, z, thick, turn = 0) => [0, PI].map((side) =>
  printed(new THREE.PlaneGeometry(w, h), name).translate(0, 0, thick / 2 + 0.002).rotateY(side + turn).translate(x, y, z));
const box = (w, h, d, x, y, z, hex) => tint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), hex);
const rod = (r, h, x, y, z, hex) => tint(new THREE.CylinderGeometry(r, r, h, 8).translate(x, y, z), hex);
const soft = (w, h, d, r, x, y, z, hex) => tint(new RoundedBoxGeometry(w, h, d, 2, r).translate(x, y, z), hex);
const ball = (r, x, y, z, hex) => tint(new THREE.IcosahedronGeometry(r, 0).translate(x, y, z), hex);
/** A straight tube from point a to point b. */
const strut = (r, a, b, hex) => {
  const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), length = d.length();
  const g = new THREE.CylinderGeometry(r, r, length, 6).translate(0, length / 2, 0);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, d.divideScalar(length)));
  return tint(g.translate(...a), hex);
};

// a steady number from 0 to 1 for each k and s
const jag = (k, s) => { const v = Math.sin(k * 12.9898 + s * 78.233) * 43758.5453; return v - Math.floor(v); };
const CUT = 0.012;   // the cut in the road lies just proud of it
const DEEP = 0.46;   // and looks this far down
const HX = 1.06, HZ = 0.52, PIPE_Z = -0.15, PIPE_R = 0.085;

/** A broken piece of road: a flat block with its corners knocked out of true. */
function rubble(w, h, d, x, y, z, yaw, tilt, hex, seed) {
  const g = new THREE.BoxGeometry(w, h, d), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const k = seed + (p.getX(i) > 0) + 2 * (p.getY(i) > 0) + 4 * (p.getZ(i) > 0);
    p.setXYZ(i, p.getX(i) * (0.6 + jag(k, 1) * 0.7), p.getY(i), p.getZ(i) * (0.6 + jag(k, 2) * 0.7));
  }
  g.computeVertexNormals();
  return tint(g.rotateZ(tilt).rotateY(yaw).translate(x, y, z), hex);
}

/**
 * The cut in the road. The ground itself is not opened: a ragged patch lies flat on it, shaded
 * as the inside of a box sunk below as seen from wherever the camera is (cutMaterial), with a
 * low fringe of broken asphalt round it. Returns the fringe and the patch.
 */
function trench() {
  // round a rectangle, clockwise seen from above, which turns the faces upwards: [x, z, outwards x, outwards z]
  const round = [];
  for (const [x0, z0, x1, z1, n] of [[-HX, -HZ, HX, -HZ, 11], [HX, -HZ, HX, HZ, 5], [HX, HZ, -HX, HZ, 11], [-HX, HZ, -HX, -HZ, 5]]) {
    const cx = Math.sign(x0), cz = Math.sign(z0), knock = jag(round.length, 0) * 0.09;
    round.push([x0 - cx * knock, z0 - cz * knock, cx, cz]); // a corner, each knocked in differently
    for (let i = 1; i < n; i++) {
      const t = (i + (jag(round.length, 1) - 0.5) * 0.6) / n;
      round.push([x0 + (x1 - x0) * t, z0 + (z1 - z0) * t, Math.sign(z1 - z0), -Math.sign(x1 - x0)]);
    }
  }
  const lip = round.map(([x, z, ox, oz], k) => {
    const edge = (jag(k, 2) - 0.5) * 0.11; // the broken line, in and out
    return [x + ox * edge, CUT + 0.006, z + oz * edge];
  });
  const foot = lip.map(([x, , z], k) => {
    const width = 0.03 + jag(k, 3) ** 2 * 0.11; // mostly thin, here and there a wider piece
    return [x + round[k][2] * width, 0.004, z + round[k][3] * width];
  });
  const flat = (pos, col) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.computeVertexNormals();
    return g;
  };
  const edges = [], tones = [], fill = [], blank = [];
  const put = (p, hex, light) => { const c = new THREE.Color(hex).multiplyScalar(light); edges.push(...p); tones.push(c.r, c.g, c.b); };
  lip.forEach((a, i) => {
    const j = (i + 1) % lip.length, b = lip[j], shade = 0.8 + jag(i, 4) * 0.45;
    put(foot[i], 0x514a4a, 1); put(a, 0x746b66, shade); put(b, 0x746b66, shade);
    put(foot[i], 0x514a4a, 1); put(b, 0x746b66, shade); put(foot[j], 0x514a4a, 1);
    for (const p of [a, [0, CUT, 0], b]) { fill.push(p[0], CUT, p[2]); blank.push(0, 0, 0); }
  });
  return [flat(edges, tones), flat(fill, blank)];
}

/**
 * The material of the road works: that of the other street pieces, but where a vertex is marked
 * `pit` each pixel follows the eye's line down into a box under the road, to its walls (asphalt,
 * gravel, earth), its floor or the pipe lying there.
 */
function cutMaterial(base) {
  const material = base.clone();
  const rgb = (hex) => { const c = new THREE.Color(hex); return `vec3(${c.r.toFixed(4)}, ${c.g.toFixed(4)}, ${c.b.toFixed(4)})`; };
  const num = (v) => v.toFixed(4);
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float pit;\nvarying float vPit;\nvarying vec3 vCutAt;\nvarying vec3 vCutRay;')
      .replace('#include <begin_vertex>', /* glsl */`#include <begin_vertex>
        vPit = pit;
        vCutAt = position;
        mat4 placed = modelMatrix;
        #ifdef USE_INSTANCING
          placed = modelMatrix * instanceMatrix;
        #endif
        // the camera as this patch sees it: it is only turned and moved, so undoing that is cheap
        vCutRay = position - transpose(mat3(placed)) * (cameraPosition - placed[3].xyz);`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', /* glsl */`#include <common>
        varying float vPit;
        varying vec3 vCutAt;
        varying vec3 vCutRay;
        float grit(vec2 p) { return fract(sin(dot(floor(p), vec2(12.9898, 78.233))) * 43758.5453); }
        vec3 intoCut() {
          vec3 d = normalize(vCutRay), a = max(abs(d), vec3(1e-4));
          float tx = (${num(HX + 0.07)} - sign(d.x) * vCutAt.x) / a.x;
          float tz = (${num(HZ + 0.07)} - sign(d.z) * vCutAt.z) / a.z;
          float ty = ${num(DEEP)} / a.y;
          float t = max(min(min(tx, tz), ty), 0.0);
          // the pipe, a round bar along the floor
          vec2 o = vec2(vCutAt.y - ${num(CUT - DEEP + PIPE_R)}, vCutAt.z - (${num(PIPE_Z)})), v = d.yz;
          float qa = dot(v, v), qb = dot(o, v), disc = qb * qb - qa * (dot(o, o) - ${num(PIPE_R * PIPE_R)});
          if (disc > 0.0) {
            float tp = (-qb - sqrt(disc)) / qa;
            if (tp > 0.0 && tp < t) return ${rgb(0x3d7fc4)} * (0.2 + 0.9 * max(0.0, (o.x + v.x * tp) / ${num(PIPE_R)}));
          }
          vec3 hit = vCutAt + d * t;
          float down = -d.y * t, speck = grit(vec2(hit.x + hit.z, hit.y + hit.z) * 26.0), lump = grit(vec2(hit.x - hit.z, hit.y) * 9.0);
          if (t >= ty) return ${rgb(0x3a2a1d)} * (0.6 + 0.5 * lump + 0.4 * speck);
          vec3 wall = down < 0.018 ? ${rgb(0x807872)} : down < 0.075 ? ${rgb(0x2b2a2d)} * (0.8 + 0.6 * speck)
            : down < 0.13 ? ${rgb(0x8d7c68)} * (0.55 + 0.8 * speck) : ${rgb(0x80583a)} * (0.65 + 0.4 * lump + 0.3 * speck);
          float face = tz < tx ? (d.z > 0.0 ? 0.62 : 1.05) : 0.8; // each side catches the light its own way
          return wall * face * mix(1.0, 0.3, smoothstep(0.1, ${num(DEEP)}, down));
        }`)
      .replace('#include <color_fragment>', '#include <color_fragment>\nif (vPit > 0.5) diffuseColor.rgb = intoCut();')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nif (vPit > 0.5) roughnessFactor = 1.0;')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nif (vPit > 0.5) metalnessFactor = 0.0;');
  };
  material.customProgramCacheKey = () => 'works-cut';
  return material;
}

/**
 * The big round umbrella over a cart: twelve panels drooping from a knob to a scalloped edge, the
 * underside a shade darker. `paints` go round it, `trims` along the hanging edge.
 */
function brolly(paints, trims) {
  const pos = [], tones = [], ribs = 12, c = new THREE.Color();
  // a point `k` half panels round: the edge dips between the ribs
  const at = (k, r, y, dip = 0) => { const a = (k * PI) / ribs, odd = k % 2, out = r * (odd ? 0.965 : 1); return [Math.sin(a) * out, y - odd * dip, Math.cos(a) * out]; };
  const face = (points, hex) => {
    for (const [order, light] of [[[0, 1, 2], 1], [[0, 2, 1], 0.72]]) {
      c.set(hex).multiplyScalar(light);
      for (const i of order) { pos.push(...points[i]); tones.push(c.r, c.g, c.b); }
    }
  };
  for (let k = 0; k < ribs * 2; k++) {
    const hex = paints[(k >> 1) % paints.length], hem = trims[(k >> 1) % trims.length];
    const a = at(k, 0.68, 2.83, 0.01), b = at(k + 1, 0.68, 2.83, 0.01), d = at(k, 1.36, 2.46, 0.025), e = at(k + 1, 1.36, 2.46, 0.025);
    face([[0, 2.99, 0], a, b], hex); face([a, d, e], hex); face([a, e, b], hex);
    const f = at(k, 1.38, 2.32, 0.045), h = at(k + 1, 1.38, 2.32, 0.045);
    face([d, f, h], hem); face([d, h, e], hem);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(tones, 3));
  g.computeVertexNormals();
  return [g, tint(new THREE.OctahedronGeometry(0.05).translate(0, 3.02, 0), 0x8a3a22)];
}

/** Street pieces, x along the kerb and z towards the road, except the scooter, which faces +z. */
function pieces() {
  const timber = 0x6e4526, plank = 0x855831, black = 0x141518;
  // a big spoked wheel in the x-y plane, facing the pavement and the road
  const spoked = (r, x, z) => [
    tint(new THREE.TorusGeometry(r - 0.028, 0.028, 4, 16).translate(x, r, z), black),
    tint(new THREE.CylinderGeometry(0.05, 0.05, 0.09, 6).rotateX(PI / 2).translate(x, r, z), 0x7d8287),
    ...[0, 1, 2, 3, 4].map((i) => tint(new THREE.BoxGeometry(2 * r - 0.08, 0.02, 0.02).rotateZ((i * PI) / 5).translate(x, r, z), 0x8a8f94)),
  ];
  // a moulded plastic stool, its legs splayed
  const stool = (x, z, hex) => [
    box(0.31, 0.05, 0.31, x, SEAT - 0.025, z, hex), box(0.27, 0.06, 0.27, x, SEAT - 0.08, z, hex),
    ...[[-1, -1], [-1, 1], [1, -1], [1, 1]].map(([u, v]) => {
      const leg = new THREE.BoxGeometry(0.055, SEAT - 0.04, 0.055), p = leg.attributes.position;
      for (let i = 0; i < p.count; i++) if (p.getY(i) < 0) p.setXYZ(i, p.getX(i) + u * 0.035, p.getY(i), p.getZ(i) + v * 0.035);
      return tint(leg.translate(x + u * 0.12, (SEAT - 0.04) / 2, z + v * 0.12), hex);
    }),
  ];
  // a small glass of tea
  const tumbler = (x, y, z) => [
    tint(new THREE.CylinderGeometry(0.031, 0.024, 0.062, 6, 1).translate(x, y + 0.031, z), 0x8a4d22),
    tint(new THREE.CylinderGeometry(0.034, 0.031, 0.022, 6, 1, true).translate(x, y + 0.073, z), 0x9c9a90),
  ];
  const cart = [
    // a wooden box on two axles, its long sides painted; what is sold lies on the top (wares.js)
    tint(new RoundedBoxGeometry(1.74, 0.07, 0.84, 1, 0.02).translate(0, 1.0, 0), 0x966a3e),
    box(1.6, 0.45, 0.66, 0, 0.735, 0, plank),
    ...bothSides('side', 1.6, 0.442, 0, 0.737, 0, 0.67),
    ...[-0.81, 0.81].flatMap((x) => [-0.34, 0.34].map((z) => box(0.06, 0.5, 0.06, x, 0.725, z, timber))),
    ...[-0.32, 0.32].map((z) => box(1.76, 0.07, 0.06, 0, 0.49, z, timber)),
    ...[-0.6, 0.6].flatMap((x) => [strut(0.022, [x, 0.35, -0.44], [x, 0.35, 0.44], 0x3b3f46), box(0.07, 0.14, 0.6, x, 0.41, 0, timber),
      ...spoked(0.35, x, 0.42), ...spoked(0.35, x, -0.42)]),
    // a shelf slung underneath, with the gas bottle for the stove and a can of water
    box(0.8, 0.03, 0.5, 0, 0.2, 0, plank),
    tint(new THREE.CylinderGeometry(0.13, 0.13, 0.2, 8, 1, true).translate(-0.12, 0.315, 0), 0x8f2318), tint(new THREE.CylinderGeometry(0.05, 0.13, 0.05, 8, 1).translate(-0.12, 0.44, 0), 0x8f2318),
    box(0.17, 0.2, 0.26, 0.2, 0.315, 0, 0x2c5480),
    // shafts to push it by
    ...[-0.28, 0.28].map((z) => strut(0.022, [-0.78, 0.86, z], [-1.14, 1.0, z], timber)), strut(0.026, [-1.14, 1.0, -0.31], [-1.14, 1.0, 0.31], timber),
    // four posts carry the umbrella
    ...[-0.8, 0.8].flatMap((x) => [-0.36, 0.36].map((z) => strut(0.02, [x, 1.0, z], [x, 2.66, z], 0x3a2a20))),
    ...[-0.36, 0.36].map((z) => strut(0.016, [-0.8, 2.56, z], [0.8, 2.56, z], 0x3a2a20)), strut(0.016, [0, 2.56, -0.36], [0, 2.56, 0.36], 0x3a2a20), strut(0.02, [0, 2.56, 0], [0, 2.97, 0], 0x3a2a20),
    // a bulb on its wire
    box(0.008, 0.36, 0.008, 0, 2.38, -0.15, black), box(0.034, 0.05, 0.034, 0, 2.19, -0.15, black), tint(new THREE.OctahedronGeometry(0.042, 1).scale(1, 1.2, 1).translate(0, 2.125, -0.15), 0xc4a566),
    // the tea board, hung out from a post at head height for road and pavement alike
    box(0.46, 0.6, 0.03, 1.09, 1.72, 0.36, 0x3a2a20), ...bothSides('menu', 0.44, 0.58, 1.09, 1.72, 0.36, 0.032), box(0.56, 0.03, 0.03, 1.05, 2.04, 0.36, 0x3a2a20),
    // somewhere to sit: a table with glasses on it, a bench, and plastic stools
    box(0.62, 0.035, 0.5, TABLE, 0.7, 0, 0x7d5230), box(0.52, 0.05, 0.4, TABLE, 0.658, 0, timber),
    ...[-0.24, 0.24].flatMap((x) => [-0.18, 0.18].map((z) => box(0.045, 0.64, 0.045, TABLE + x, 0.32, z, timber))),
    ...tumbler(TABLE - 0.18, 0.718, -0.1), ...tumbler(TABLE + 0.17, 0.718, 0.11), ...tumbler(TABLE + 0.03, 0.718, -0.02),
    ...[-0.075, 0.075].map((x) => box(0.135, 0.035, 1.0, TABLE + BENCH + x, SEAT - 0.018, 0, 0x7d5230)),
    ...[-0.38, 0.38].flatMap((z) => [box(0.27, 0.05, 0.05, TABLE + BENCH, SEAT - 0.06, z, timber), ...[-0.1, 0.1].map((x) => box(0.045, SEAT - 0.05, 0.05, TABLE + BENCH + x, (SEAT - 0.05) / 2, z, timber))]),
    ...STOOLS.flatMap(([x, z], i) => stool(x, z, i ? 0x1f5590 : 0x9c2a20)),
  ];
  const steel = 0x7a8086, frame = 0x24505a; // painted steel
  const [fringe, patch] = trench();
  const shelter = [
    ...[-1.95, -0.65, 0.65, 1.95].map((x) => rod(0.04, 2.45, x, 1.225, -0.56, frame)),
    ...[-1.95, 1.95].map((x) => rod(0.04, 2.45, x, 1.225, 0.5, frame)),
    // a roof of bent sheet, the stop's name along both edges of it
    ...Array.from({ length: 6 }, (_, i) => {
      const u = (i - 2.5) / 3, drop = 0.17 * u * u;
      return tint(new THREE.BoxGeometry(4.25, 0.035, 0.275).rotateX(Math.atan(0.45 * u)).translate(0, 2.765 - drop, -0.02 + u * 0.78), i % 2 ? 0x2c6470 : 0x2a5f6a);
    }),
    ...[-0.76, 0.72].map((z) => box(4.25, 0.27, 0.03, 0, 2.43, z, frame)), ...bothSides('fascia', 4.2, 0.26, 0, 2.43, -0.02, 1.512),
    ...[-1.95, 1.95].map((x) => box(0.05, 0.05, 1.46, x, 2.54, -0.02, frame)),
    ...[1.99, 0.35].map((y) => box(3.9, 0.06, 0.07, 0, y, -0.56, frame)),
    ...[-1.95, 1.95].flatMap((x) => [1.99, 0.35].map((y) => box(0.06, 0.06, 1.06, x, y, -0.03, frame))),
    // a bench of steel slats with a backrest
    ...[-0.42, -0.31, -0.2].map((z) => box(2.3, 0.04, 0.09, -0.3, 0.48, z, steel)),
    ...[0.68, 0.82].map((y) => box(2.3, 0.09, 0.035, -0.3, y, -0.5, steel)),
    ...[-1.35, 0.75].flatMap((x) => [box(0.06, 0.46, 0.28, x, 0.23, -0.3, frame), box(0.05, 0.4, 0.04, x, 0.66, -0.53, frame)]),
    // a poster, the same on both sides
    box(0.95, 1.45, 0.08, 1.35, 1.22, -0.52, 0x23262b), ...bothSides('poster', 0.86, 1.357, 1.35, 1.22, -0.52, 0.084),
    // the stop's flag, a disc with a bus on it, and under that its routes, both to be read from either side
    rod(0.035, 2.56, 2.35, 1.28, 0.6, steel),
    tint(new THREE.CylinderGeometry(0.29, 0.29, 0.05, 16).rotateX(PI / 2).translate(2.35, 2.82, 0.6), 0x173f6e),
    ...[0, PI].map((side) => printed(new THREE.CircleGeometry(0.285, 20), 'flag').translate(0, 0, 0.027).rotateY(side).translate(2.35, 2.82, 0.6)),
    box(0.48, 0.74, 0.03, 2.35, 1.86, 0.6, 0x23262b), ...bothSides('route', 0.46, 0.718, 2.35, 1.86, 0.6, 0.074),
    // litter bin
    rod(0.2, 0.7, -2.4, 0.4, -0.3, 0x2f5d46), rod(0.22, 0.06, -2.4, 0.78, -0.3, 0x23262b),
  ];
  // the panes are a mesh of their own, so they can be seen through
  const glass = [
    box(3.86, 1.58, 0.02, 0, 1.17, -0.56, 0x9fc4d8),
    ...[-1.95, 1.95].map((x) => box(0.02, 1.58, 1.02, x, 1.17, -0.03, 0x9fc4d8)),
  ];
  const works = [
    // a barrier across the start of the patch: yellow and black boards on splayed legs, the sign over
    // them and a lamp at each end
    ...[-0.6, 0.6].flatMap((z) => [
      strut(0.025, [2.82, 0, z], [3, 1.05, z], steel), strut(0.025, [3.18, 0, z], [3, 1.05, z], steel), strut(0.022, [3, 1.0, z], [3, 1.62, z], steel),
      ball(0.07, 3, 1.68, z, 0xb8720f),
    ]),
    ...[0.9, 0.52].flatMap((y) => [box(0.04, 0.2, 1.5, 3, y, 0, 0x17171a), ...bothSides('bands', 1.5, 0.2, 3, y, 0, 0.04, PI / 2)]),
    box(0.04, 0.54, 1.34, 3, 1.32, 0, 0x17171a), ...bothSides('works', 1.3, 0.51, 3, 1.32, 0, 0.044, PI / 2),
    // the broken edge of the cut in the road (the cut itself is added last, below)
    fringe,
    // loose slabs beside it, lying flat, and two big ones lifted out and stacked
    rubble(0.34, 0.045, 0.2, -0.74, 0.022, 0.68, 0.4, 0.04, 0x524b4b, 1), rubble(0.2, 0.035, 0.15, 0.36, 0.018, 0.74, -0.7, -0.03, 0x48423f, 11),
    rubble(0.44, 0.05, 0.24, 0.8, 0.024, -0.72, 0.15, -0.05, 0x4e4747, 21), rubble(0.16, 0.035, 0.12, -0.18, 0.018, -0.72, 1.1, 0.04, 0x48423f, 31),
    rubble(0.28, 0.045, 0.19, 1.28, 0.022, 0.34, 1.9, -0.04, 0x524b4b, 41),
    rubble(0.62, 0.08, 0.46, 1.78, 0.04, -0.35, 0.3, 0, 0x5a5252, 51), rubble(0.52, 0.07, 0.38, 1.75, 0.12, -0.33, 0.8, 0.14, 0x4e4747, 61),
    // clods and chips of all sizes round the edge
    ...[[-1.22, 0.4, 0.085], [-1.21, -0.36, 0.115], [-1.3, 0.06, 0.055], [-0.9, -0.69, 0.045], [-0.52, -0.67, 0.095], [0.24, -0.71, 0.038], [0.42, -0.66, 0.065],
      [1.19, -0.52, 0.05], [1.25, -0.04, 0.09], [0.74, 0.68, 0.042], [0.08, 0.67, 0.065], [-1.0, 0.66, 0.035], [-0.06, 0.8, 0.028]]
      .map(([x, z, r], i) => tint(new THREE.IcosahedronGeometry(r, 0).scale(1.25, 0.65, 0.9).rotateY(i * 2.1).translate(x, r * 0.4, z), [0x6b4e34, 0x4a4442, 0x8a6a48][i % 3])),
    // the spoil heap, lumpy, with a spare shovel stuck in it
    tint(new THREE.ConeGeometry(0.72, 0.5, 11, 2).translate(-1.9, 0.25, -0.1), 0x5a4230),
    ...Array.from({ length: 16 }, (_, i) => {
      const a = i * 2.4, r = 0.2 + (i % 5) * 0.13;
      return ball(0.06 + (i % 3) * 0.025, -1.9 + Math.sin(a) * r, Math.max(0.04, 0.48 - r * 0.68), -0.1 + Math.cos(a) * r, i % 3 ? 0x66503a : 0x8a7a62);
    }),
    strut(0.022, [-1.82, 0.5, -0.1], [-1.6, 1.4, -0.1], 0x9a6a3c), strut(0.02, [-1.69, 1.42, -0.1], [-1.51, 1.38, -0.1], 0x23262b),
    tint(new THREE.BoxGeometry(0.22, 0.3, 0.025).rotateZ(-0.24).translate(-1.86, 0.36, -0.1), 0x6e7178),
  ];
  // the jackhammer, its grips out towards whoever is holding it
  const jack = [
    // a pointed steel chisel from a collar under the body down to the road, chips round its point
    tint(new THREE.CylinderGeometry(0.03, 0.004, 0.11, 8).translate(0, 0.055, 0.01), 0xaeb4ba),
    rod(0.03, 0.22, 0, 0.22, 0.01, 0xaeb4ba),
    rod(0.058, 0.06, 0, 0.31, 0.01, 0x3b3f46),
    ball(0.045, 0.08, 0.02, 0.04, 0x6a6c72), ball(0.035, -0.07, 0.015, -0.03, 0x4a4c50), ball(0.03, -0.02, 0.012, 0.09, 0x6a6c72),
    soft(0.17, 0.46, 0.17, 0.05, 0, 0.56, 0.01, 0xe8a81f),
    rod(0.05, 0.2, 0, 0.88, 0.01, 0x3b3f46),
    strut(0.022, [-0.27, 0.99, -0.02], [0.27, 0.99, -0.02], 0x3b3f46),
    ...[-0.24, 0.24].map((x) => strut(0.033, [x - 0.06, 0.99, -0.02], [x + 0.06, 0.99, -0.02], 0x141518)),
  ];
  const cone = [
    soft(0.38, 0.05, 0.38, 0.015, 0, 0.025, 0, 0x1f1f22),
    tint(new THREE.CylinderGeometry(0.032, 0.14, 0.66, 12).translate(0, 0.38, 0), 0xc9501a),
    tint(new THREE.CylinderGeometry(0.072, 0.092, 0.12, 12, 1, true).translate(0, 0.45, 0), 0xc0bbae),
    tint(new THREE.CylinderGeometry(0.108, 0.12, 0.07, 12, 1, true).translate(0, 0.2, 0), 0xc0bbae),
  ];
  // a panel skinned over rings, each [y, z, half width, half depth, lean, sweep]: lean 0 stands the ring
  // across the way it faces, a quarter turn lays it flat; sweep carries its sides back from its middle
  const panel = (rings, n, hex, square = 2.6) => {
    const pos = [], index = [], m = rings.length, last = m * n, bend = (v) => Math.sign(v) * Math.abs(v) ** (2 / square);
    for (const [y, z, wide, deep, lean = 0, sweep = 0] of rings) for (let k = 0; k < n; k++) {
      const a = (k / n) * PI * 2, x = wide * bend(Math.cos(a)), v = deep * bend(Math.sin(a)) - sweep * x * x;
      pos.push(x, y + v * Math.cos(lean), z + v * Math.sin(lean));
    }
    for (const [y, z] of [rings[0], rings[m - 1]]) pos.push(0, y, z);
    for (let k = 0; k < n; k++) {
      const j = (k + 1) % n;
      for (let r = 0; r < last - n; r += n) index.push(r + k, r + j, r + n + j, r + k, r + n + j, r + n + k);
      index.push(last, j, k, last + 1, last - n + k, last - n + j);
    }
    // rings that run back or up come out inside out: turn those round
    const lean = rings[1][4] || 0, along = (rings[m - 1][1] - rings[0][1]) * Math.cos(lean) - (rings[m - 1][0] - rings[0][0]) * Math.sin(lean);
    if (along < 0) index.reverse();
    const g = new THREE.BufferGeometry().setIndex(index);
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
    g.computeVertexNormals();
    return tint(g, hex);
  };
  const orb = (r, sx, sy, sz, x, y, z, hex, n = 10, rows = 6) => tint(new THREE.SphereGeometry(r, n, rows).scale(sx, sy, sz).translate(x, y, z), hex);
  const guard = (z, from, to, wide, hex) => panel([0, 1, 2, 3, 4, 5, 6].map((i) => { // follows the wheel round, its sides turned down
    const a = from + ((to - from) * i) / 6;
    return [0.265 + 0.3 * Math.sin(a), z + 0.3 * Math.cos(a), wide * (0.55 + 0.45 * Math.sin((PI * (i + 0.6)) / 7)), 0.016, PI / 2 - a, 6];
  }), 10, hex);
  // Panels are white, to take each rider's own colour. That colour goes over everything, so what is
  // not painted is near black: a pale grey would come out blue or red.
  const paint = 0xffffff, dark = 0x1b1c1f, rubber = 0x101113;
  const scooter = [
    ...[0.68, -0.62].flatMap((z) => [
      tint(new THREE.TorusGeometry(0.19, 0.075, 7, 18).rotateY(PI / 2).translate(0, 0.265, z), rubber),
      tint(new THREE.CylinderGeometry(0.13, 0.13, 0.09, 12).rotateZ(PI / 2).translate(0, 0.265, z), 0x3a3c40),
      tint(new THREE.CylinderGeometry(0.045, 0.045, 0.13, 6).rotateZ(PI / 2).translate(0, 0.265, z), dark),
    ]),
    guard(0.68, 0.25, 2.5, 0.092, paint), guard(-0.62, 1.7, 3.5, 0.085, dark),
    // the rear body: full at the sides, drawn in to the tail lamp
    panel([[0.5, -0.03, 0.1, 0.16], [0.52, -0.08, 0.145, 0.19], [0.532, -0.28, 0.182, 0.188], [0.56, -0.5, 0.188, 0.168], [0.605, -0.7, 0.17, 0.14], [0.655, -0.88, 0.13, 0.098], [0.69, -0.99, 0.085, 0.06], [0.695, -1.02, 0.05, 0.035]], 18, paint),
    // one long seat let into the top of it, a step up for whoever rides behind
    panel([[0.733, 0.02, 0.07, 0.02], [0.732, -0.02, 0.115, 0.042], [0.734, -0.16, 0.14, 0.052], [0.736, -0.42, 0.153, 0.052], [0.758, -0.54, 0.15, 0.062], [0.778, -0.68, 0.142, 0.06], [0.782, -0.86, 0.118, 0.05], [0.776, -0.94, 0.08, 0.032]], 16, 0x15120f),
    // footboard, with its mat, running into the body behind and the leg shield in front
    panel([[0.335, -0.2, 0.13, 0.028], [0.33, 0, 0.16, 0.032], [0.33, 0.24, 0.165, 0.032], [0.345, 0.38, 0.13, 0.03]], 12, paint), box(0.25, 0.012, 0.36, 0, 0.363, 0.13, rubber),
    panel([[0.31, 0.33, 0.13, 0.03, PI / 2, 1], [0.4, 0.4, 0.175, 0.03, PI / 2, 1.6], [0.54, 0.455, 0.19, 0.03, PI / 2, 1.8], [0.7, 0.485, 0.185, 0.03, PI / 2, 1.8], [0.84, 0.497, 0.155, 0.034, PI / 2, 1.6], [0.93, 0.5, 0.1, 0.045, PI / 2, 1], [0.98, 0.5, 0.06, 0.045, PI / 2]], 16, paint),
    // the nose down the middle of the shield, over the steering
    panel([[0.5, 0.53, 0.045, 0.035, PI / 2], [0.58, 0.54, 0.085, 0.07, PI / 2], [0.74, 0.535, 0.1, 0.075, PI / 2], [0.9, 0.525, 0.085, 0.065, PI / 2], [0.99, 0.515, 0.06, 0.05, PI / 2]], 12, paint, 2),
    // handlebar cowl and headlamp, its lens dark enough that full sun does not set the glow pass off
    panel([[1.005, 0.42, 0.07, 0.03], [1.01, 0.46, 0.125, 0.06], [1.005, 0.54, 0.135, 0.078], [1, 0.61, 0.11, 0.074], [0.998, 0.64, 0.08, 0.066]], 16, paint, 2.3),
    orb(0.5, 0.4, 0.075, 0.09, 0, 1.035, 0.495, paint, 12),
    tint(new THREE.CylinderGeometry(0.064, 0.064, 0.02, 16).rotateX(PI / 2).translate(0, 0.998, 0.64), dark), orb(0.054, 1, 1, 0.4, 0, 0.998, 0.645, 0xa49d8a, 10, 5),
    ...[-1, 1].flatMap((s) => [
      strut(0.019, [s * 0.085, 0.5, 0.6], [s * 0.1, 0.265, 0.68], dark),
      strut(0.018, [s * 0.15, 1.04, 0.5], [s * 0.22, 1.04, 0.5], dark), strut(0.026, [s * 0.21, 1.04, 0.5], [s * 0.34, 1.04, 0.5], rubber),
      strut(0.008, [s * 0.18, 1.05, 0.51], [s * 0.29, 1.21, 0.5], dark),
      orb(0.5, 0.14, 0.095, 0.045, s * 0.3, 1.24, 0.5, dark), tint(new THREE.CircleGeometry(0.5, 10).scale(0.115, 0.075, 1).rotateY(PI).translate(s * 0.3, 1.24, 0.4765), 0x55585c),
      orb(0.03, 1.2, 0.8, 0.8, s * 0.125, 0.84, 0.485, 0x9a4a10, 6, 4), // indicators
    ]),
    // silencer on one side, the engine's casing on the other
    panel([[0.3, -0.22, 0.02, 0.02], [0.3, -0.4, 0.036, 0.04], [0.32, -0.76, 0.045, 0.05], [0.33, -0.86, 0.03, 0.034]], 10, dark, 2).translate(0.155, 0, 0),
    orb(0.5, 0.09, 0.2, 0.52, -0.12, 0.31, -0.45, dark),
    // a rail round the back of the seat to hold on to
    tint(new THREE.TorusGeometry(0.135, 0.012, 5, 12, PI).rotateX(-PI / 2).translate(0, 0.79, -0.89), dark),
    orb(0.5, 0.13, 0.07, 0.05, 0, 0.7, -1.015, 0xd8342a), box(0.17, 0.1, 0.012, 0, 0.55, -0.985, 0xd9d6cc), strut(0.014, [0, 0.66, -0.94], [0, 0.55, -0.975], dark),
  ];
  // an upright roadster, its saddle and grips where the scooter's are; a crate rides on the carrier
  const bicycle = [
    ...[0.56, -0.52].flatMap((z) => [
      tint(new THREE.TorusGeometry(0.315, 0.02, 4, 18).rotateY(PI / 2).translate(0, 0.335, z), rubber),
      ...[0, 1, 2, 3].map((k) => tint(new THREE.BoxGeometry(0.006, 0.61, 0.006).rotateX((k * PI) / 4).translate(0, 0.335, z), 0x8a8f94)),
    ]),
    strut(0.018, [0, 0.3, 0.06], [0, 0.8, -0.1], dark), strut(0.018, [0, 0.3, 0.06], [0, 0.7, 0.42], dark), strut(0.016, [0, 0.76, -0.09], [0, 0.8, 0.4], dark),
    strut(0.018, [0, 0.66, 0.43], [0, 1.0, 0.36], dark), box(0.13, 0.05, 0.26, 0, 0.82, -0.1, 0x3a2215),
    ...[-1, 1].flatMap((s) => [
      strut(0.012, [s * 0.05, 0.335, -0.52], [0, 0.3, 0.06], dark), strut(0.01, [s * 0.05, 0.335, -0.52], [0, 0.76, -0.1], dark), strut(0.014, [s * 0.05, 0.335, 0.56], [s * 0.03, 0.68, 0.44], dark),
      strut(0.012, [0, 1.0, 0.36], [s * 0.2, 1.04, 0.47], 0x8a8f94), strut(0.02, [s * 0.19, 1.04, 0.47], [s * 0.31, 1.04, 0.47], rubber),
      strut(0.009, [s * 0.09, 0.335, -0.54], [s * 0.09, 0.7, -0.5], dark),
    ]),
    tint(new THREE.CylinderGeometry(0.09, 0.09, 0.02, 10).rotateZ(PI / 2).translate(0.06, 0.3, 0.06), 0x8a8f94), box(0.22, 0.02, 0.42, 0, 0.7, -0.45, dark), box(0.34, 0.2, 0.36, 0, 0.81, -0.48, 0x7a5530), box(0.3, 0.05, 0.32, 0, 0.92, -0.48, 0x4c6a2c),
  ];
  const merge = (list) => mergeGeometries(list.map((g) => (g.index ? g.toNonIndexed() : g)), false);
  // the works end with the patch that is shaded as a hole, its vertices marked for their material
  const dug = merge([...works, patch]), mark = new Float32Array(dug.attributes.position.count);
  mark.fill(1, mark.length - patch.attributes.position.count);
  dug.setAttribute('pit', new THREE.BufferAttribute(mark, 1));
  const umbrellas = [
    [[0xb07a10, 0x5c7a2c, 0xb07a10, 0xa8541a, 0x3f7a4e, 0xa8541a], [0xa8541a, 0x9c2c20, 0x2b6a70, 0x2b6a70, 0xb07a10, 0x9c2c20]],
    [[0x9c2a22, 0xb5ac9c], [0xb5ac9c, 0x9c2a22]],
    [[0xb07a10, 0xb8ae98], [0xa8541a, 0xb07a10]],
  ].map(([paints, trims], k) => [`brolly${k}`, merge(brolly(paints, trims))]);
  return { ...Object.fromEntries(umbrellas), cart: merge(cart), shelter: merge(shelter), glass: merge(glass), works: dug, jack: merge(jack), cone: merge(cone), scooter: merge(scooter), bike: merge(bicycle) };
}

export class StreetLife {
  /**
   * opts: { PITCH, ROAD, HALF, kind(x, z), deck(x, z), dry(x, z), solids }. kind says what
   * stands on the block centred there: 'town', 'park', 'country', null for nothing at all,
   * or undefined while it has not been built yet.
   */
  constructor(group, opts) {
    this.o = opts;
    this.blocks = new Map();
    this.riders = [];
    this.people = [];
    this.stale = false;
    this.rng = mulberry32(41);
    this.geo = pieces();
    this.scooter = this.geo.scooter; this.bike = this.geo.bike;
    const material = streetMaterial();
    this.material = material;
    const capacity = { cart: 40, brolly0: 20, brolly1: 20, brolly2: 20, shelter: 30, glass: 30, works: 24, jack: 24, cone: 140, shadow: 244 };
    const [blob, shade] = blobShadow();
    const glazing = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.08, metalness: 0.4, transparent: true, opacity: 0.32, depthWrite: false });
    const digging = cutMaterial(material);
    this.meshes = Object.fromEntries(Object.entries(capacity).map(([name, n]) => {
      const flat = name === 'shadow';
      const m = new THREE.InstancedMesh(flat ? blob : this.geo[name], flat ? shade : name === 'glass' ? glazing : name === 'works' ? digging : material, n);
      m.count = 0;
      m.frustumCulled = false;
      m.castShadow = name !== 'glass' && !flat;
      m.receiveShadow = !flat;
      group.add(m);
      return [name, m];
    }));
    // what lies on the tea carts, shown cart by cart so that only those near and in view cost much
    this.wares = cartWares();
    this.wareSkin = makeWareMaterial();
    this.shelves = new THREE.Group();
    group.add(this.shelves);
  }

  /** One cart's goods: the full shapes close to, lumps of colour further off. */
  shelf() {
    const lod = new THREE.LOD();
    [this.wares.near, this.wares.far].forEach((geometry, level) => {
      const mesh = new THREE.Mesh(geometry, this.wareSkin);
      mesh.receiveShadow = true;
      lod.addLevel(mesh, level * WARES_FAR, 0.05);
    });
    lod.addLevel(new THREE.Object3D(), WARES_GONE);
    this.shelves.add(lod);
    return ranged(lod);
  }

  person(rng, act, props) {
    return {
      act, phase: rng() * 6.28, scale: 0.92 + rng() * 0.14, offset: rng() * 40, dir: rng() < 0.5 ? 1 : -1,
      top: TOPS[Math.floor(rng() * TOPS.length)], pants: PANTS[Math.floor(rng() * PANTS.length)],
      skin: SKIN[Math.floor(rng() * SKIN.length)], hair: HAIR[Math.floor(rng() * HAIR.length)], ...props,
    };
  }

  /** Whether there is room to stand at (x, z), clear of everything solid by r. */
  clear(x, z, r) {
    if (this.blocked?.(x, z)) return false; // the crowd tells it what is built where
    this.o.solids.push(_spot.set(x, 0, z), r, 0, 1.8);
    return _spot.x === x && _spot.z === z;
  }

  /** Everyone and everything on the block at grid position i, j. */
  make(i, j, kind) {
    const { PITCH, ROAD, HALF, solids } = this.o;
    const cx = -HALF + PITCH / 2 + i * PITCH, cz = -HALF + PITCH / 2 + j * PITCH;
    const edge = (PITCH - ROAD) / 2;
    const rng = mulberry32((i * 92821) ^ (j * 68917) ^ 1301);
    const block = { x: cx, z: cz, people: [], props: [], solids: [], spots: [] };
    if (!kind) return block;
    // numbered along the block, so that people standing together never look alike
    const number = ((i * 7 + j * 13) % 60 + 60) % 60;
    const add = (act, props) => {
      const v = number + block.people.length;
      block.people.push(this.person(rng, act, {
        variant: v, top: TOPS[(v * 4) % TOPS.length], pants: PANTS[(v * 2) % PANTS.length],
        skin: SKIN[(v * 3 + 1) % SKIN.length], hair: HAIR[(v * 3) % HAIR.length],
        bag: (act === 'queue' || act === 'buy') && v % 3 === 1 ? APRONS[v % APRONS.length] : undefined, range: props.half ? undefined : WORK_RANGE, ...props,
      }));
    };
    const outside = Math.abs(cx) > HALF || Math.abs(cz) > HALF;
    // the designed city already has its own strollers
    if (outside) {
      const lap = (act, half, speed, extra) => add(act, { cx, cz, half, speed, s: rng() * half * 8, ...extra });
      const walkers = kind === 'country' ? (rng() < 0.3 ? 1 : 0) : 4 + Math.floor(rng() * 4);
      for (let k = 0; k < walkers; k++) lap('walk', edge - 1.8 - rng() * 1.2, 1.1 + rng() * 0.6);
      if (rng() < 0.3) lap('jog', edge - 7 - rng() * 2, 2.8 + rng() * 1.2);
      if (kind !== 'country' && rng() < 0.25) lap('dog', edge - 3, 1 + rng() * 0.4, { coat: PANTS[3] });
    }
    if (kind === 'country') return block;

    // three to five standing in a ring, talking
    const group = (x, z, range) => {
      const n = 3 + Math.floor(rng() * 2.6), turn = rng() * 6.28, r = 0.47 + n * 0.055;
      const ring = Array.from({ length: n }, (_, k) => {
        const a = turn + ((k + rng() * 0.25) / n) * PI * 2;
        return { x: x + Math.sin(a) * r, z: z + Math.cos(a) * r, yaw: a + PI, turnTaking: k, group: n, range };
      });
      if (ring.every((p) => this.clear(p.x, p.z, 0.25))) for (const p of ring) add('chat', p);
    };
    // the further from the player, the fewer of them are drawn
    const far = () => 130 + rng() ** 2 * 70;
    // on the corners, out of the way of those walking past and those coming off the crossings
    const corners = () => {
      const share = outside || cx > 720 ? 0.25 : Math.hypot(cx, cz + 260) < 160 ? 0.9 : 0.6, d = edge - 0.72;
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) if (rng() < share) group(cx + sx * d, cz + sz * d, far());
    };

    // each job takes a stretch of one side that the lamps, benches and parked cars leave free
    const sides = [[0, 1], [1, 0], [0, -1], [-1, 0]];
    const first = Math.floor(rng() * 4);
    const frame = (k) => {
      const [nx, nz] = sides[(first + k) % 4];
      const face = Math.atan2(nx, nz);
      // t = along the kerb, o = out from the kerb (negative = on the pavement)
      const at = (t, o) => ({ x: cx + nx * (edge + o) - nz * t, z: cz + nz * (edge + o) + nx * t });
      return { face, along: Math.atan2(-nz, nx), at };
    };
    const prop = (name, p, yaw) => block.props.push({ name, x: p.x, z: p.z, yaw });
    const solid = (p, yaw, hw, hl, h) => block.solids.push(solids.block(p.x, p.z, yaw, hw, hl, h));

    if (rng() < 0.3) { // a tea cart, and whoever has stopped for a glass
      const { face, along, at } = frame(0);
      const by = (x, z) => at(-31 - x, z - 1); // as the cart's own shape is laid out
      const cart = by(0, 0);
      prop('cart', cart, face);
      prop(`brolly${number % BROLLIES}`, cart, face);
      solid(cart, face, 0.9, 0.42, 1.1);
      solid(by(TABLE, 0), face, 0.31, 0.25, 0.75);
      solid(by(TABLE + BENCH, 0), face, 0.15, 0.5, SEAT);
      for (const [x, z] of STOOLS) { const p = by(x, z); block.solids.push(solids.post(p.x, p.z, 0.18, SEAT)); }
      block.spots.push(this.o.spots.add({ kind: 'cart', x: cart.x, z: cart.z, yaw: face, keeper: at(-31, -0.25) }));
      add('vendor', { ...at(-31, -0.25), yaw: face + PI, apron: APRONS[Math.floor(rng() * APRONS.length)] });
      // the first sits down with it on the bench, the next is still at the counter, a third has the
      // stool across the table: people sit a hand's breadth forward of the middle of their seat
      const guests = 1 + Math.floor(rng() * 3);
      for (let k = 0; k < guests; k++) {
        const turn = (rng() - 0.5) * 0.4;
        if (k === 1) add('buy', { ...at(-30.8, -2.1), yaw: face + turn });
        else add('sit', { ...(k ? by(STOOLS[0][0] + 0.05, 0) : by(TABLE + BENCH - 0.05, 0.08)), yaw: along + (k ? PI : 0) + turn * 0.5, cafe: true });
      }
    }
    // who sells from the fruit carts, and who is choosing
    const carts = () => {
      for (const c of this.o.stalls?.(cx, cz) || []) {
        const stand = (o, t) => ({ x: c.x - c.nx * o - c.nz * t, z: c.z - c.nz * o + c.nx * t }), out = Math.atan2(c.nx, c.nz);
        const apron = APRONS[c.n % APRONS.length];
        add('vendor', { ...stand(-0.92, 0.1), yaw: out + PI, apron, range: STALL_RANGE });
        for (let k = 0; k < [1, 0, 2, 0, 0][c.n % 5]; k++) add('buy', { ...stand(1.15 + rng() * 0.35, k * 0.8 - 0.5 + rng() * 0.3), yaw: out + (rng() - 0.5) * 0.6, range: STALL_RANGE });
      }
    };
    if (kind === 'park') {
      carts();
      // the stalls and paan shops of the squares: who sells there, and at some a customer or two
      const counters = new Set();
      for (let x = -36; x <= 36; x += 12) for (let z = -36; z <= 36; z += 12) {
        for (const s of this.o.spots.near?.(cx + x, cz + z) || []) if (COUNTERS[s.kind] && Math.abs(s.x - cx) < edge && Math.abs(s.z - cz) < edge) counters.add(s);
      }
      let n = 0;
      for (const s of counters) {
        const [across, ahead, up, turn] = COUNTERS[s.kind], c = Math.cos(s.yaw), v = Math.sin(s.yaw);
        const by = (x, z) => ({ x: s.x + x * c + z * v, z: s.z - x * v + z * c });
        s.keeper = by(across, ahead); // who answers when the player orders
        add('vendor', { ...s.keeper, yaw: s.yaw + turn, up, apron: APRONS[n % APRONS.length], range: STALL_RANGE });
        const front = s.kind === 'kiosk' ? 1.95 : 1.4;
        for (let k = 0; k < [1, 0, 2, 0, 1][n % 5]; k++) add('buy', { ...by((k ? -0.75 : 0.6) + rng() * 0.2, front + rng() * 0.3), yaw: s.yaw + PI + (rng() - 0.5) * 0.6, range: STALL_RANGE });
        n++;
      }
      // people standing about, wherever there is room
      for (let tries = 0, left = n ? 6 : 4; tries < 24 && left; tries++) {
        const was = block.people.length, x = (rng() - 0.5) * 60, z = (rng() - 0.5) * 60;
        if (Math.max(Math.abs(x), Math.abs(z)) < (this.middle?.(cx, cz) || 0) + 1) continue;
        group(cx + x, cz + z, far());
        if (block.people.length > was) left--;
      }
      corners();
      return block;
    }
    carts();
    if (rng() < 0.13) { // a road crew in the parking lane
      const { face, along, at } = frame(1);
      const patch = at(33, 1.7);
      prop('works', patch, face);
      solid(at(30, 1.7), face, 0.08, 0.7, 1);
      solid(at(34.9, 1.6), face, 0.6, 0.6, 0.55);
      for (const t of [29.6, 30.8, 34.6, 35.7, 36.8]) prop('cone', at(t, 3.1), 0); // none by the jackhammer
      prop('cone', at(36.8, 1.4), 0);
      const hat = () => HARDHATS[Math.floor(rng() * HARDHATS.length)];
      const vest = () => HIVIS[Math.floor(rng() * HIVIS.length)];
      add('dig', { ...at(32.2, 0.65), yaw: face, top: vest(), hat: hat(), vest: true });
      // on the road beside the trench, facing back towards the barrier so that the tool is in plain view
      const driller = at(33.9, 2.7), facing = along + PI;
      add('drill', { ...driller, yaw: facing, top: vest(), hat: hat(), vest: true });
      prop('jack', { x: driller.x + Math.sin(facing) * 0.5, z: driller.z + Math.cos(facing) * 0.5 }, facing);
      if (rng() < 0.7) add('chat', { ...at(31, 0.5), yaw: along, top: vest(), hat: hat(), vest: true, turnTaking: 0, group: 2 });
    }
    if (rng() < 0.22) { // a bus stop and its queue
      const { face, along, at } = frame(2);
      const stop = at(27, -0.85);
      prop('shelter', stop, face);
      prop('glass', stop, face);
      solid(at(27, -1.41), face, 1.95, 0.08, 2.4);
      const waiting = 2 + Math.floor(rng() * 4);
      // an arm's length and more apart, and not in a ruled line
      for (let k = 0; k < waiting; k++) add('queue', { ...at(28.5 - k * 1.2, -0.65 + (rng() - 0.5) * 0.26), yaw: along + (rng() - 0.5) * 0.3 });
    }
    corners();
    return block;
  }

  drop(block) {
    for (const s of block.solids) this.o.solids.remove(s);
    for (const s of block.spots) this.o.spots.remove(s);
  }

  /** Puts a delivery rider on a road near the player, out past `from` metres. */
  place(R, focus, from) {
    const { PITCH, HALF, ROAD } = this.o, rng = this.rng, reach = (R.local ? LOCAL_REACH - 5 : RIDE_REACH - 20) - from;
    for (let tries = 0; tries < 12; tries++) {
      const axis = rng() < 0.5 ? 'x' : 'z', way = rng() < 0.5 ? 1 : -1;
      const dir = R.local && from > 60 ? -way : rng() < 0.5 ? 1 : -1; // far down the player's own road: on the way here
      const across = axis === 'x' ? focus.z : focus.x, ahead = axis === 'x' ? focus.x : focus.z;
      const road = -HALF + (Math.round((across + HALF) / PITCH) + (R.local ? 0 : Math.floor(rng() * 3) - 1)) * PITCH;
      const track = Math.floor(rng() * TRACKS.length), line = road + dir * (axis === 'x' ? -1 : 1) * (R.bike ? CYCLE_LANE : TRACKS[track]);
      const s = ahead + way * (from + rng() * reach);
      if (Math.abs(s + HALF - Math.round((s + HALF) / PITCH) * PITCH) < 18) continue; // not on a crossing
      if (this.riders.some((o) => o !== R && !o.idle && o.line === line && o.axis === axis && Math.abs(o.s - s) < 4)) continue;
      // a road exists only where a built block stands beside it
      const bx = axis === 'x' ? s : road + ROAD, bz = axis === 'x' ? road + ROAD : s;
      const snap = (v) => -HALF + (Math.floor((v + HALF) / PITCH) + 0.5) * PITCH;
      const kind = this.o.kind(snap(bx), snap(bz));
      if (kind !== 'town' && kind !== 'park') continue;
      Object.assign(R, { axis, dir, line, track, s, x: axis === 'x' ? s : line, z: axis === 'x' ? line : s, down: null, idle: false });
      return;
    }
    R.idle = true;
  }

  /** Coming up behind another, a scooter pulls out into the track beside it if that is free; people.js steers it across. */
  overtake(R) {
    const { PITCH, HALF } = this.o, middle = (v) => Math.round((v + HALF) / PITCH) * PITCH - HALF;
    if (R.bike || R.skew || R.down || R.off || Math.abs(R.s - middle(R.s)) < 24) return; // nor so near a junction that it might have to stop half way over
    const any = (line, from, to) => this.riders.some((o) => o !== R && !o.idle && o.line === line && o.axis === R.axis && (o.s - R.s) * R.dir > from && (o.s - R.s) * R.dir < to);
    if (!any(R.line, 0, 9) || any(R.line, 0, 4.5)) return;
    for (const track of [R.track - 1, R.track + 1]) {
      const line = middle(R.line) + R.dir * (R.axis === 'x' ? -1 : 1) * TRACKS[track];
      if (!TRACKS[track] || any(line, -5, 9)) continue;
      R.skew = R.line - line; R.line = line; R.track = track;
      return;
    }
  }

  update(focus) {
    if (!focus) return;
    const { PITCH, HALF } = this.o;
    const at = (v) => Math.floor((v + HALF) / PITCH);
    const centre = (i) => -HALF + (i + 0.5) * PITCH;
    for (const [key, block] of this.blocks) {
      if (Math.hypot(block.x - focus.x, block.z - focus.z) < DROP * LEAN.reach) continue;
      this.drop(block);
      this.blocks.delete(key);
      this.stale = true;
    }
    const n = Math.ceil((REACH * LEAN.reach) / PITCH), missing = [];
    for (let i = at(focus.x) - n; i <= at(focus.x) + n; i++) {
      for (let j = at(focus.z) - n; j <= at(focus.z) + n; j++) {
        const d = Math.hypot(centre(i) - focus.x, centre(j) - focus.z);
        if (d < REACH * LEAN.reach && !this.blocks.has(`${i},${j}`)) missing.push([d, i, j]);
      }
    }
    missing.sort((a, b) => a[0] - b[0]);
    // the first time round, or after a jump across town, fill the streets at once
    let budget = this.blocks.size ? PER_FRAME : Infinity;
    for (const [, i, j] of missing) {
      if (budget <= 0) break;
      const kind = this.o.kind(centre(i), centre(j));
      if (kind === undefined) continue;
      this.blocks.set(`${i},${j}`, this.make(i, j, kind));
      this.stale = true;
      budget--;
    }

    while (this.riders.length < RIDERS) {
      const k = this.riders.length, bike = k % CYCLES === 1;
      const R = this.person(this.rng, 'ride', {
        local: k < LOCALS, top: SHIRTS[Math.floor(this.rng() * SHIRTS.length)], hat: HELMETS[Math.floor(this.rng() * HELMETS.length)],
        paint: SCOOTERS[Math.floor(this.rng() * SCOOTERS.length)],
        speed: 5.5 + this.rng() * 4.5, hl: 1.1 + this.rng() * 1.2, // as traffic counts lengths: they do not all stop on one line
      });
      if (bike) Object.assign(R, { bike, hat: null, paint: null, speed: R.speed * 0.55 });
      this.place(R, focus, 20);
      this.riders.push(R);
      this.stale = true;
    }
    for (const R of this.riders) {
      const wet = !R.idle && !this.o.dry(R.x, R.z);
      const off = Math.hypot(R.x - focus.x, R.z - focus.z), reach = R.local ? LOCAL_REACH : RIDE_REACH;
      if (!R.idle && !wet && off < reach) { this.overtake(R); continue; }
      const was = R.idle;
      this.place(R, focus, off > reach + 60 ? 20 : 120); // after a jump across town, anywhere
      if (R.idle !== was) this.stale = true;
    }

    if (this.stale) this.refresh();
  }

  refresh() {
    this.stale = false;
    this.people.length = 0;
    const counts = Object.fromEntries(Object.keys(this.meshes).map((k) => [k, 0]));
    for (const block of this.blocks.values()) {
      this.people.push(...block.people);
      for (const p of block.props) {
        const mesh = this.meshes[p.name];
        if (counts[p.name] >= mesh.instanceMatrix.count) continue;
        _q.setFromAxisAngle(UP, p.yaw);
        if (p.name === 'cart') {
          const shelf = this.shelves.children[counts.cart] ?? this.shelf();
          shelf.position.set(p.x, 0, p.z);
          shelf.rotation.y = p.yaw;
          shelf.visible = true;
        }
        mesh.setMatrixAt(counts[p.name]++, _m.compose(_p.set(p.x, 0, p.z), _q, _one));
        for (const [w, d, aside] of FOOTPRINT[p.name] || []) {
          if (counts.shadow >= this.meshes.shadow.instanceMatrix.count) break;
          this.meshes.shadow.setMatrixAt(counts.shadow++, _m.compose(_p.set(p.x + Math.cos(p.yaw) * aside, 0.045, p.z - Math.sin(p.yaw) * aside), _q, _size.set(w, 1, d)));
        }
      }
    }
    for (const R of this.riders) if (!R.idle) this.people.push(R);
    for (const [name, mesh] of Object.entries(this.meshes)) {
      mesh.count = counts[name];
      mesh.instanceMatrix.needsUpdate = true;
    }
    for (const shelf of this.shelves.children.slice(counts.cart)) shelf.visible = false;
  }

  setVisible(on) {
    for (const m of Object.values(this.meshes)) m.visible = on;
    this.shelves.visible = on;
  }
}
