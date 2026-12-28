import * as THREE from 'three';
import { clamp, rand } from '../core/util.js';
import { PITCH, ROAD, HALF, BLOCK, deckAt } from '../world/city.js';
import { WATER_Y } from '../world/waves.js';
import { CARS } from '../world/vehicles.js';

// All that flies off the vehicle he drives, or is left on the road behind it: tyre marks, smoke, dust,
// spray, exhaust, sparks and broken glass, the fire when it has had enough, and its lamps at night.
// The puffs and sparks are the game's own (fx.js). The marks are one mesh however many there are, and
// the lamps are light painted on the road, not lights.

const SEGMENTS = 400;          // lengths of tyre mark at once, for all the wheels together
const WHEELS = 4;
const LIFE = 45;               // seconds a mark takes to fade
const DARK = 0.88;             // a full mark, at its blackest
const ROWS = 14, COLUMNS = 5;  // of the patch of light on the road
const SHEETS = 8, HIGH = 1.25; // and of the upright ones that light what stands on it: how many, and how high
const FAR = 28;                // metres it reaches
const BEAM = 22, STREET = 26;   // light close ahead, and under a street lamp, against the bare night's
const CONE = 0.05, REAR = 0.24; // display brightness: he does not like glare
const LIT = { day: 1, dusk: 0.55, night: 0.2 }; // how light a puff looks, as nothing lights them
const LAMPS = { day: 0, dusk: 0.35, night: 1 };
const NONE = {}, WHITE = new THREE.Color(1, 1, 1);

const _p = new THREE.Vector3(), _c = new THREE.Color(), _size = new THREE.Vector2(), _m = new THREE.Matrix4(), _e = new THREE.Euler();
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

const DUST = { grass: new THREE.Color(0.3, 0.25, 0.16), earth: new THREE.Color(0.42, 0.25, 0.15) };

/** What the wheels are on at (x, z), `y` being the height of the road there: road, paved, grass or earth. */
export function groundKind(city, x, z, y) {
  if (deckAt(x, z) > 0.05 && y > 0.05) return 'road';
  if (y > 0.3 && city.hillAt(x, z) > 0.3) return 'earth';
  // from the middle of the nearest road each way
  const ax = Math.abs(x + HALF - Math.round((x + HALF) / PITCH) * PITCH), az = Math.abs(z + HALF - Math.round((z + HALF) / PITCH) * PITCH);
  const out = Math.min(ax, az);
  if (Math.abs(x) > HALF || Math.abs(z) > HALF) {
    if (city.outskirts?.kindAt(x, z) === 'country') return out < 3.4 ? 'earth' : 'grass'; // red lanes between the fields
  }
  if (out <= ROAD / 2) return 'road';
  for (const p of city.parks) {
    if (Math.abs(p.x - x) < BLOCK / 2 - 3 && Math.abs(p.z - z) < BLOCK / 2 - 3) return p.plaza || p.square ? 'paved' : 'grass';
  }
  return 'paved';
}

/** The tyre marks: strips of four-cornered pieces, the oldest used again when they run out. */
export class Marks {
  constructor(n = SEGMENTS) {
    this.n = n;
    this.head = 0;               // pieces laid so far
    this.until = -1;             // when the last will have gone
    this.lo = Infinity; this.hi = -1; // pieces changed since they were last sent to the card
    const geometry = (this.geometry = new THREE.BufferGeometry());
    this.at = new Float32Array(n * 12);
    this.data = new Float32Array(n * 16); // when it was laid, how dark, its number, metres along
    const side = new Float32Array(n * 4), index = new Uint16Array(n * 6);
    for (let i = 0; i < n; i++) {
      side.set([-1, 1, -1, 1], i * 4);
      const v = i * 4;
      index.set([v, v + 1, v + 2, v + 1, v + 3, v + 2], i * 6);
    }
    this.sent = [[this.at, 'position', 3], [this.data, 'mark', 4]].map(([array, name, k]) => {
      const attribute = new THREE.BufferAttribute(array, k).setUsage(THREE.DynamicDrawUsage);
      geometry.setAttribute(name, attribute);
      return { attribute, each: k * 4, range: { start: 0, count: 0 } };
    });
    geometry.setAttribute('side', new THREE.BufferAttribute(side, 1));
    geometry.setIndex(new THREE.BufferAttribute(index, 1));
    geometry.setDrawRange(0, 0);
    this.material = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8,
      uniforms: { uNow: { value: 0 }, uHead: { value: 0 }, uLife: { value: LIFE } },
      vertexShader: /* glsl */`
        attribute vec4 mark; attribute float side;
        uniform float uNow, uHead, uLife;
        varying float vDark, vSide, vRun;
        void main() {
          vec4 p = viewMatrix * vec4(position, 1.0);
          float age = (uNow - mark.x) / uLife, turn = (uHead - mark.z) / ${n.toFixed(1)}; // those about to be used again go first
          vDark = mark.y * (1.0 - smoothstep(0.35, 1.0, age)) * (1.0 - smoothstep(0.8, 0.98, turn)) * (1.0 - smoothstep(60.0, 130.0, -p.z));
          vSide = side; vRun = mark.w;
          gl_Position = projectionMatrix * p;
        }`,
      fragmentShader: /* glsl */`
        varying float vDark, vSide, vRun;
        void main() {
          float across = abs(vSide), a = vDark * (1.0 - smoothstep(0.78, 1.0, across));
          a *= 0.9 + 0.1 * cos(across * 9.0 + 2.6);                                   // darker under the shoulders of the tread
          a *= 0.93 + 0.07 * sin(vRun * 2.3 + sin(vRun * 0.9) * 2.0);
          if (a < 0.004) discard;
          gl_FragColor = vec4(0.012, 0.011, 0.011, a * ${DARK.toFixed(2)});
        }`,
    });
    const mesh = (this.mesh = new THREE.Mesh(geometry, this.material));
    mesh.frustumCulled = false;
    mesh.matrixAutoUpdate = false;
    mesh.renderOrder = -3; // under the smoke
    mesh.visible = false;
    // each wheel: whether it is laying, its piece (-1: none yet), and the edge the piece starts from
    this.on = new Uint8Array(WHEELS);
    this.piece = new Int32Array(WHEELS).fill(-1);
    this.last = new Int32Array(WHEELS).fill(-1);
    this.edge = new Float64Array(WHEELS * 6);
    this.from = new Float64Array(WHEELS * 8); // x, z, way x, way z, darkness, metres along, last x, last z
  }

  /** Wheel i is at (x, z). yl and yr: the ground at its left and right edges; dark: 0 to 1, 0 lifts it. */
  lay(i, x, z, yl, yr, wide, dark, now, step) {
    const F = this.from, E = this.edge, f = i * 8, e = i * 6;
    if (!(dark > 0.05) || !Number.isFinite(x + z + yl + yr + now)) { this.lift(i); return; }
    if (this.on[i] && Math.hypot(x - F[f + 6], z - F[f + 7]) > 6) this.lift(i); // put somewhere else
    if (!this.on[i]) {
      this.on[i] = 1; this.piece[i] = this.last[i] = -1;
      F[f] = F[f + 6] = x; F[f + 1] = F[f + 7] = z; F[f + 2] = F[f + 3] = F[f + 4] = F[f + 5] = 0;
      E[e + 1] = yl; E[e + 4] = yr;
      return;
    }
    F[f + 6] = x; F[f + 7] = z;
    const dx = x - F[f], dz = z - F[f + 1], d = Math.hypot(dx, dz);
    if (d < 0.06) return;
    const wx = dx / d, wz = dz / d, fresh = !F[f + 2] && !F[f + 3];
    if (!fresh && wx * F[f + 2] + wz * F[f + 3] < 0.1) { // doubled back: a new strip, or this one would fold over
      this.lift(i);
      this.lay(i, x, z, yl, yr, wide, dark, now, step);
      return;
    }
    const nx = (wz * wide) / 2, nz = (-wx * wide) / 2; // to its left
    if (fresh) { E[e] = F[f] + nx; E[e + 2] = F[f + 1] + nz; E[e + 3] = F[f] - nx; E[e + 5] = F[f + 1] - nz; }
    if (this.piece[i] < 0) { this.piece[i] = this.head % this.n; this.head++; }
    const k = this.last[i] = this.piece[i], P = this.at, D = this.data, run = F[f + 5] + d;
    let p = k * 12, q = k * 16;
    for (let j = 0; j < 6; j++) P[p + j] = E[e + j];
    P[p + 6] = x + nx; P[p + 7] = yl; P[p + 8] = z + nz;
    P[p + 9] = x - nx; P[p + 10] = yr; P[p + 11] = z - nz;
    for (let j = 0; j < 4; j++, q += 4) {
      D[q] = now; D[q + 1] = j < 2 ? F[f + 4] : dark; D[q + 2] = this.head; D[q + 3] = j < 2 ? F[f + 5] : run;
    }
    this.touch(k);
    this.until = now + this.material.uniforms.uLife.value;
    if (d < step) return;
    for (let j = 0; j < 6; j++) E[e + j] = P[p + 6 + j];
    F[f] = x; F[f + 1] = z; F[f + 2] = wx; F[f + 3] = wz; F[f + 4] = dark; F[f + 5] = run;
    this.piece[i] = -1;
  }

  /** The wheel stops marking: its strip fades out to nothing at its end, or, where the wheel has come to a stand, just ends. */
  lift(i, stood = false) {
    if (!this.on[i]) return;
    this.on[i] = 0;
    const k = this.last[i];
    this.piece[i] = -1;
    if (k < 0 || stood) return;
    this.data[k * 16 + 9] = this.data[k * 16 + 13] = 0;
    this.touch(k);
  }

  touch(k) { if (k < this.lo) this.lo = k; if (k > this.hi) this.hi = k; }

  /** Once a frame, after the wheels: only what has changed goes to the card. */
  send(now) {
    if (this.hi < 0) return;
    this.mesh.visible = true;
    this.geometry.setDrawRange(0, Math.min(this.head, this.n) * 6);
    this.material.uniforms.uHead.value = this.head;
    this.material.uniforms.uNow.value = now;
    for (const { attribute, each, range } of this.sent) {
      const { updateRanges } = attribute;
      let from = this.lo * each, to = (this.hi + 1) * each;
      if (updateRanges.length) { from = Math.min(from, range.start); to = Math.max(to, range.start + range.count); } // not drawn since
      else updateRanges.push(range);
      range.start = from; range.count = to - from;
      attribute.needsUpdate = true;
    }
    this.lo = Infinity; this.hi = -1;
  }

  clear() {
    this.on.fill(0); this.piece.fill(-1); this.last.fill(-1);
    this.head = 0; this.until = -1;
    this.lo = Infinity; this.hi = -1;
    this.geometry.setDrawRange(0, 0);
    this.mesh.visible = false;
  }
}

/**
 * Four billows of smoke side by side, each a heap of round lumps: which way its surface faces (red, green),
 * how deep in a crease it lies (blue), and how thick it is (alpha).
 */
export function billowTexture() {
  const half = 128, data = new Uint8Array(half * half * 16), high = new Float32Array(half * half);
  let seed = 11;
  const next = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const at = (h, u, v) => h[clamp(v, 0, half - 1) * half + clamp(u, 0, half - 1)];
  /** The mean over 2 * by + 1 each way: a sum that slides along each row, then down each column. */
  const slide = (h, by, along, over) => {
    const out = new Float32Array(h.length);
    for (let j = 0; j < half; j++) for (let i = 0, sum = 0; i < half + by; i++) {
      if (i < half) sum += h[j * over + i * along];
      if (i > 2 * by) sum -= h[j * over + (i - 2 * by - 1) * along];
      if (i >= by) out[j * over + (i - by) * along] = sum / (2 * by + 1);
    }
    return out;
  };
  const blur = (h, by) => slide(slide(h, by, 1, half), by, half, 1);
  for (let tile = 0; tile < 4; tile++) {
    high.fill(0);
    for (let i = 0; i < 42; i++) { // big lumps in the middle, smaller ones all over them and out to the edge
      const big = i < 9, a = next() * 6.283, d = big ? next() * 24 : 8 + 40 * Math.sqrt(next()), R = big ? 20 + next() * 10 : Math.min(9 + next() * 10, 60 - d);
      const x = 64 + Math.cos(a) * d, y = 64 + Math.sin(a) * d, base = big ? 0 : 26 * Math.sqrt(Math.max(0, 1 - (d / 52) ** 2));
      for (let v = Math.max(1, Math.floor(y - R)); v < Math.min(half - 1, y + R); v++) for (let u = Math.max(1, Math.floor(x - R)); u < Math.min(half - 1, x + R); u++) {
        const q = R * R - (u - x) ** 2 - (v - y) ** 2;
        if (q > 0) high[v * half + u] = Math.max(high[v * half + u], base + Math.sqrt(q));
      }
    }
    // blurred a little, so that the lumps are smoke and not stones, and a lot, to tell the creases by
    const soft = blur(blur(high, 2), 2), wide = blur(high, 7);
    for (let v = 0; v < half; v++) for (let u = 0; u < half; u++) {
      const nx = at(soft, u - 1, v) - at(soft, u + 1, v), ny = at(soft, u, v - 1) - at(soft, u, v + 1), l = Math.hypot(nx, ny, 2.4), h = soft[v * half + u];
      const o = ((v + (tile >> 1) * half) * half * 2 + u + (tile & 1) * half) * 4, rim = 1 - smooth(22, 60, Math.hypot(u - 63.5, v - 63.5));
      data[o] = 127.5 + (127 * nx) / l; data[o + 1] = 127.5 + (127 * ny) / l;
      data[o + 2] = 255 * clamp(0.6 + (h - wide[v * half + u]) * 0.05, 0, 1);
      data[o + 3] = 255 * rim * smooth(4, 34, h);
    }
  }
  const map = new THREE.DataTexture(data, half * 2, half * 2);
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  return map;
}

/**
 * Smoke, dust and spray from the vehicle. The game's own puffs are cut off in a straight line by whatever they
 * rise from; these are drawn a little nearer than they are and melt away towards the road and the bodywork they
 * pass behind, and the sun lights one side of them. Where each is at any moment is worked out on the card:
 * only a new one is sent to it.
 */
export class Plume {
  constructor(n = 256) {
    this.n = n; this.next = 0; this.until = -1;
    const geometry = new THREE.BufferGeometry(), array = (name, k) => {
      const a = new THREE.BufferAttribute(new Float32Array(n * k), k).setUsage(THREE.DynamicDrawUsage);
      geometry.setAttribute(name, a);
      return a;
    };
    this.from = array('position', 3); this.way = array('way', 3);
    this.when = array('span', 4);  // when it was made, how long it lasts, the height of the road under it, how it rises
    this.look = array('look', 3);  // size at first and at last, how thick
    this.tint = array('tint', 3);
    this.uniforms = {
      uMap: { value: billowTexture() }, uNow: { value: 0 }, uScale: { value: 400 }, uCar: { value: new THREE.Matrix4() }, uBase: { value: 0 },
      uCabin: { value: new THREE.Vector4() }, uBody: { value: new THREE.Vector3(1, 0.95, 2.3) }, uSun: { value: new THREE.Vector3(0, 1, 0) }, uGlow: { value: new THREE.Color(1, 1, 1) },
    };
    const mesh = (this.mesh = new THREE.Points(geometry, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: this.uniforms,
      vertexShader: /* glsl */`
        attribute vec3 way, look, tint; attribute vec4 span;
        uniform float uNow, uScale, uBase;
        varying vec3 vAt, vTint, vPull; varying vec4 vPuff; varying vec2 vTurn, vTile;
        void main() {
          float age = uNow - span.x, t = age / max(span.y, 0.01);
          if (t < 0.0 || t >= 1.0) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); gl_PointSize = 1.0; return; }
          float run = (1.0 - exp(-1.3 * age)) / 1.3; // the air slows it, and then its heat carries it
          vec4 p = viewMatrix * vec4(position + way * run + vec3(0.0, span.w * (age - run), 0.0), 1.0);
          float size = mix(look.x, look.y, pow(t, 0.75)), own = fract(span.x * 7.31 + position.x * 3.7 + position.z * 5.3);
          float spin = own * 6.283 + age * (own > 0.5 ? 0.45 : -0.45);
          vAt = p.xyz; vTint = tint;
          vTurn = vec2(cos(spin), sin(spin));
          vTile = floor(vec2(fract(own * 13.0), fract(own * 29.0)) * 2.0) * 0.5;
          vPull = vec3(1.0, 0.0, 1.0);
          if (span.z > -50.0) { // what the wheels throw up is drawn out the way it goes, as far as that is seen from the side
            vec2 pull = (viewMatrix * vec4(way.x, 0.0, way.z, 0.0)).xy;
            float l = length(pull);
            if (l > 0.01) vPull = vec3(pull.x / l, -pull.y / l, 1.0 + min(l * 0.25, 0.9));
          }
          size *= vPull.z;
          vPuff = vec4(size, look.z * smoothstep(0.0, 0.05, t) * pow(1.0 - t, 0.9) * smoothstep(0.8, 3.2, -p.z), t, span.z - uBase);
          gl_PointSize = size * uScale / max(-p.z, 0.5);
          gl_Position = projectionMatrix * p;
          vec4 fore = projectionMatrix * vec4(p.xy, min(p.z + 0.3 + size / vPull.z * 0.45, -0.5), 1.0);
          gl_Position.z = fore.z / fore.w * gl_Position.w;
        }`,
      fragmentShader: /* glsl */`
        uniform sampler2D uMap; uniform mat4 uCar; uniform vec4 uCabin; // half its width, its height, and two places along it
        uniform vec3 uBody, uSun, uGlow;                                // half its width, its height, half its length; the way to the sun; its light
        varying vec3 vAt, vTint, vPull; varying vec4 vPuff; varying vec2 vTurn, vTile; // vPull: which way it is drawn out, how far; vPuff: size, how thick, age, height of the road
        // how far the line of sight passes from the cabin at z, if that is in front of the puff
        float clear(vec3 eye, vec3 to, float z) {
          float k = (z - eye.z) / (abs(to.z) < 1e-4 ? 1e-4 : to.z);
          if (k <= 0.0 || k >= 1.0) return 1.0;
          vec2 p = eye.xy + to.xy * k;
          return smoothstep(0.0, 0.32, length(max(vec2(abs(p.x) - uCabin.x, p.y - uCabin.y), 0.0)));
        }
        // the same for the whole body, from any side: homes in on where the line passes nearest to it
        float past(vec3 eye, vec3 to) {
          float l = dot(to, to), k = clamp(-dot(eye, to) / l, 0.0, 1.0);
          vec3 q = vec3(0.0);
          for (int i = 0; i < 3; i++) {
            q = clamp(eye + to * k, vec3(-uBody.x, 0.0, -uBody.z), uBody);
            k = clamp(dot(q - eye, to) / l, 0.0, 1.0);
          }
          float gap = smoothstep(0.0, 0.4, length(eye + to * k - q));
          return mix(1.0, gap, smoothstep(0.0, 0.5, (1.0 - k) * sqrt(l)));
        }
        void main() {
          vec2 c = gl_PointCoord - 0.5, q = c + vec2(-vPull.y, vPull.x) * dot(c, vec2(-vPull.y, vPull.x)) * (vPull.z - 1.0);
          vec2 u = vec2(q.x * vTurn.x + q.y * vTurn.y, q.y * vTurn.x - q.x * vTurn.y);
          if (dot(q, q) > 0.245) discard;
          bool haze = vPuff.w > -50.0; // from the wheels: soft and round, with only a hint of the lumps
          vec4 lump = texture2D(uMap, vTile + (u + 0.5) * 0.5);
          float a = vPuff.y * smoothstep(vPuff.z * 0.3, 0.75 + vPuff.z * 0.3, lump.a), ball = 1.0 - smoothstep(0.0, 0.49, length(q)); // it comes apart as it gets old
          if (haze) { a = vPuff.y * ball * mix(1.0, lump.a, 0.35); lump = mix(vec4(0.5, 0.5, 0.62, 1.0), lump, 0.3); }
          if (a < 0.004) discard;
          vec3 eye = uCar[3].xyz, to = (uCar * vec4(vAt.x + c.x * vPuff.x, vAt.y - c.y * vPuff.x, vAt.z, 1.0)).xyz - eye;
          a *= min(clear(eye, to, uCabin.z), clear(eye, to, uCabin.w));
          if (haze) a *= smoothstep(-0.2, 0.32, eye.y + to.y - vPuff.w) * past(eye, to); // off the tyres
          if (a < 0.004) discard;
          vec2 n = lump.rg * 2.0 - 1.0;
          n = vec2(n.x * vTurn.x - n.y * vTurn.y, n.y * vTurn.x + n.x * vTurn.y) + q * 0.7; // the lump's own, on a round puff
          float sun = clamp(dot(normalize(vec3(n.x, -n.y, 0.75)), uSun) * 0.62 + 0.38, 0.0, 1.0);
          vec3 light = mix(vec3(0.42, 0.45, 0.5), uGlow * 1.75, sun * sun * 0.9) * (0.35 + 0.9 * lump.b);
          gl_FragColor = vec4(vTint * light, a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    })));
    mesh.frustumCulled = false;
    mesh.matrixAutoUpdate = false;
    mesh.renderOrder = 3; // over the car's glass
    mesh.visible = false;
    this.place = new THREE.Matrix4(); // from the world to the car's own axes, but upright
    this.clear();
  }

  /** `floor`: the height of the road it melts into, or -100 for smoke from the engine, which only the cabin hides. */
  add(p, vx, vy, vz, now, life, small, large, thick, r, g, b, floor = -100, lift = 0.8) {
    const i = this.next; this.next = (i + 1) % this.n;
    this.from.setXYZ(i, p.x, p.y, p.z); this.way.setXYZ(i, vx, vy, vz);
    this.when.setXYZW(i, now, life, floor, lift); this.look.setXYZ(i, small, large, thick); this.tint.setXYZ(i, r, g, b);
    this.from.needsUpdate = this.way.needsUpdate = this.when.needsUpdate = this.look.needsUpdate = this.tint.needsUpdate = true;
    this.until = Math.max(this.until, now + life);
    this.mesh.visible = true;
  }

  clear() { this.when.array.fill(-1); this.when.needsUpdate = true; this.until = -1; this.mesh.visible = false; }
}

/** What a hard knock leaves lying about: glass, lamp plastic and flakes of paint. They fly, hop, lie flat and shrink away. */
export class Bits {
  constructor(n = 64) {
    this.n = n; this.next = 0; this.alive = 0;
    const shard = new THREE.CylinderGeometry(0.5, 0.44, 0.09, 5), P = shard.attributes.position;
    for (let i = 0; i < P.count; i++) { // no two sides alike
      const a = Math.atan2(P.getZ(i), P.getX(i)), k = 0.72 + 0.28 * Math.sin(a * 2 + 0.7);
      P.setX(i, P.getX(i) * k); P.setZ(i, P.getZ(i) * k * 0.7);
    }
    const mesh = (this.mesh = new THREE.InstancedMesh(shard, new THREE.MeshStandardMaterial({ roughness: 0.28, metalness: 0.1, flatShading: true }), n));
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.setColorAt(0, _c.setRGB(1, 1, 1));
    mesh.frustumCulled = false;
    mesh.matrixAutoUpdate = false;
    mesh.receiveShadow = true;
    mesh.visible = false;
    mesh.instanceMatrix.array.fill(0);
    this.at = new Float32Array(n * 3); this.vel = new Float32Array(n * 3); this.turn = new Float32Array(n * 3); this.spin = new Float32Array(n * 3);
    this.size = new Float32Array(n); this.life = new Float32Array(n);
    this.still = new Uint8Array(n);
  }

  add(x, y, z, vx, vy, vz, size, r, g, b) {
    const i = this.next, k = i * 3; this.next = (i + 1) % this.n;
    this.at[k] = x; this.at[k + 1] = y; this.at[k + 2] = z;
    this.vel[k] = vx; this.vel[k + 1] = vy; this.vel[k + 2] = vz;
    for (let j = 0; j < 3; j++) { this.turn[k + j] = rand(0, 6.28); this.spin[k + j] = rand(-14, 14); }
    this.size[i] = size; this.life[i] = rand(18, 22); this.still[i] = 0;
    const C = this.mesh.instanceColor;
    C.array[k] = r; C.array[k + 1] = g; C.array[k + 2] = b;
    C.needsUpdate = true;
    this.mesh.visible = true;
  }

  update(dt, city) {
    if (!this.mesh.visible) return;
    const { at, vel, turn, spin, life } = this;
    let alive = 0, moved = false;
    for (let i = 0; i < this.n; i++) {
      if (life[i] <= 0) continue;
      life[i] -= dt;
      const k = i * 3, going = life[i] < 1;
      if (life[i] > 0) alive++;
      if (this.still[i] && !going) continue;
      moved = true;
      if (!this.still[i]) {
        vel[k + 1] -= 16 * dt;
        for (let j = 0; j < 3; j++) { at[k + j] += vel[k + j] * dt; turn[k + j] += spin[k + j] * dt; }
        const floor = Math.max(deckAt(at[k], at[k + 2]), city.hillAt(at[k], at[k + 2])) + 0.05; // over the lawns, which lie on the street
        if (at[k + 1] < floor) {
          at[k + 1] = floor;
          if (vel[k + 1] > -1.6) { this.still[i] = 1; turn[k] = turn[k + 2] = 0; }
          vel[k + 1] *= -0.36; vel[k] *= 0.55; vel[k + 2] *= 0.55;
          for (let j = 0; j < 3; j++) spin[k + j] *= 0.6;
        }
      }
      _m.makeRotationFromEuler(_e.set(turn[k], turn[k + 1], turn[k + 2])).scale(_p.setScalar(this.size[i] * clamp(life[i], 0, 1)));
      _m.setPosition(at[k], at[k + 1], at[k + 2]).toArray(this.mesh.instanceMatrix.array, i * 16);
    }
    if (moved) this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.visible = alive > 0;
  }

  clear() { this.life.fill(0); this.mesh.instanceMatrix.array.fill(0); this.mesh.instanceMatrix.needsUpdate = true; this.mesh.visible = false; }
}

/** Half as wide as the light is `d` metres ahead. */
const spread = (d) => 2.6 + 0.4 * d;
/** How far ahead each upright sheet stands. */
const sheetAt = (k) => 3 + k * 2;

// Dipped beams, seen from above: x metres to the left, d ahead of the lamps. The left one reaches further, as for driving on the left.
const DIPPED = /* glsl */`
  uniform float uPower, uReach, uApart, uPair; uniform sampler2D uStreet;
  varying vec2 vMap;
  varying vec4 vAt; varying float vLit; // x, d, height, half as wide as it is there
  float lobe(float side, float reach) {
    float off = (vAt.x - side * (uApart + 0.03 * vAt.y)) / (0.8 + 0.2 * vAt.y), d = vAt.y / uReach;
    return exp(-off * off) / (1.0 + d * d / (reach * reach));
  }
  float dipped() {
    float sum = uPair > 0.5 ? lobe(1.0, 26.0) + lobe(-1.0, 20.0) : lobe(0.0, 22.0) * 1.2;
    return (1.0 - exp(-1.5 * sum)) * smoothstep(-0.3, 2.2, vAt.y) * (1.0 - smoothstep(0.5, 0.98, vAt.y / (${FAR.toFixed(1)} * min(uReach, 1.0))))
      * (1.0 - smoothstep(0.6, 0.98, abs(vAt.x) / vAt.w)) * vLit * uPower;
  }
  // how many times brighter than it was, less one, on the screen: a lot on a dark road, next to nothing under a street lamp
  float gain() {
    float old = 1.0 + ${STREET.toFixed(1)} * max(texture2D(uStreet, vMap).z, 0.0);
    return pow(1.0 + dipped() / old, 0.4545) - 1.0;
  }`;

/** Light laid over the picture in display colours, as the street lamps' halos are. */
const glow = (options) => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, ...options });

export class RideFx {
  constructor(game) {
    this.game = game;
    this.group = new THREE.Group();
    game.scene.add(this.group);
    this.marks = new Marks();
    this.bits = new Bits();
    this.paint = new THREE.Color(0.4, 0.4, 0.4);
    this.nextBits = 0;
    this.plume = new Plume();
    this.plume.mesh.onBeforeRender = (renderer, _scene, camera) => {
      const { uniforms: u, place, until, mesh } = this.plume;
      u.uNow.value = this.now;
      u.uScale.value = renderer.getDrawingBufferSize(_size).y * 0.5 * camera.projectionMatrix.elements[5];
      u.uCar.value.multiplyMatrices(place, camera.matrixWorld);
      const { sunDir, sun } = this.game;
      if (sunDir) u.uSun.value.copy(sunDir).transformDirection(camera.matrixWorldInverse);
      if (sun) u.uGlow.value.copy(sun.color).lerp(WHITE, 0.45);
      if (this.now > until) mesh.visible = false;
    };
    this.group.add(this.marks.mesh, this.bits.mesh, this.plume.mesh);
    // they fade by the game's own clock, whether or not anyone is driving, and then are not drawn at all
    this.marks.mesh.onBeforeRender = () => {
      const now = this.now;
      this.marks.material.uniforms.uNow.value = now;
      if (now > this.marks.until) this.marks.mesh.visible = false;
    };
    this.dark = new Float32Array(WHEELS); // how hard each wheel is marking, which dies away a little after the slide does
    this.far = new Float32Array(WHEELS); // how far each has gone since its last puff
    this.due = new Float32Array(16); // puffs owed, by what gives them off
    this.kit = null;
    this.running = 0;
    this.kindT = 0; this.kind = 'road';
    this.makeLamps();
  }

  get now() { const t = this.game.clock; return Number.isFinite(t) ? t : 0; }

  makeLamps() {
    // The light ahead: a patch whose rows are laid on the ground each frame, and upright sheets across it, each of
    // which brightens a little whatever is behind it. It is drawn twice. First it makes what is in the picture
    // brighter, as light does, so that paint shows up more than tar; that can no more than double it, so what is left over is added.
    const patch = new THREE.BufferGeometry(), n = (ROWS + SHEETS * 2) * COLUMNS, spot = new Float32Array(n * 4), index = [];
    this.patchAt = new Float32Array(n * 3); this.patchLit = new Float32Array(n);
    for (let r = 0; r < ROWS + SHEETS * 2; r++) {
      const sheet = r < ROWS ? -1 : (r - ROWS) >> 1, top = sheet < 0 ? 0 : (r - ROWS) & 1, d = sheet < 0 ? (r / (ROWS - 1)) * FAR : sheetAt(sheet);
      for (let c = 0; c < COLUMNS; c++) {
        const v = r * COLUMNS + c;
        spot.set([(c / (COLUMNS - 1) * 2 - 1) * spread(d), d, top * HIGH, spread(d)], v * 4);
        if (c < COLUMNS - 1 && (sheet < 0 ? r < ROWS - 1 : !top)) index.push(v, v + 1, v + COLUMNS, v + 1, v + COLUMNS + 1, v + COLUMNS);
      }
    }
    patch.setAttribute('position', new THREE.BufferAttribute(this.patchAt, 3).setUsage(THREE.DynamicDrawUsage));
    patch.setAttribute('lit', new THREE.BufferAttribute(this.patchLit, 1).setUsage(THREE.DynamicDrawUsage));
    patch.setAttribute('spot', new THREE.BufferAttribute(spot, 4));
    patch.setIndex(index);
    this.beam = { uPower: { value: 0 }, uReach: { value: 1 }, uApart: { value: 0.65 }, uPair: { value: 1 }, uFore: { value: new THREE.Vector3(0, 0, 1) }, uStreet: { value: null }, uMap: { value: new THREE.Matrix4() } };
    const road = (ROWS - 1) * (COLUMNS - 1) * 6, part = (options) => {
      const m = new THREE.Mesh(patch, glow({ uniforms: this.beam, ...options }));
      m.matrixAutoUpdate = false;
      return m;
    };
    // drawn a little nearer than it is, so that kerbs and the feet of things do not cut it off
    const pull = 'vec4 fore = projectionMatrix * vec4(p.xy, min(p.z + 0.05 + 0.65 * smoothstep(1.0, 5.0, spot.y), -0.1), 1.0); gl_Position.z = fore.z / fore.w * gl_Position.w;';
    this.boost = part({
      blending: THREE.CustomBlending, blendSrc: THREE.DstColorFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
      vertexShader: /* glsl */`
        attribute vec4 spot; attribute float lit; uniform vec3 uFore; uniform mat4 uMap; varying vec2 vMap; varying vec4 vAt; varying float vLit, vSheet;
        void main() {
          vSheet = gl_VertexID < ${ROWS * COLUMNS} ? 0.0 : 1.0;
          vec4 p = viewMatrix * vec4(position, 1.0);
          vAt = spot; vLit = lit; vMap = (uMap * vec4(position, 1.0)).xy;
          gl_Position = projectionMatrix * p;
          if (vSheet < 0.5) { ${pull} }
          else vLit *= smoothstep(1.0, 5.0, dot(position - cameraPosition, uFore)); // sheets are only for looking along the beam
        }`,
      fragmentShader: `varying float vSheet; ${DIPPED}
        void main() {
          float a = min(gain(), 1.0);
          if (vSheet > 0.5) a *= 0.075 * smoothstep(0.0, 0.45, vAt.z) * (1.0 - smoothstep(0.55, ${HIGH}, vAt.z)); // and no edge above or below
          gl_FragColor = vec4(vec3(1.0, 0.93, 0.8) * a, 1.0);
        }`,
    });
    this.patch = part({
      vertexShader: `attribute vec4 spot; attribute float lit; uniform mat4 uMap; varying vec2 vMap; varying vec4 vAt; varying float vLit;
        void main() { vec4 p = viewMatrix * vec4(position, 1.0); vAt = spot; vLit = lit; vMap = (uMap * vec4(position, 1.0)).xy; gl_Position = projectionMatrix * p; ${pull} }`,
      fragmentShader: `${DIPPED} void main() { gl_FragColor = vec4(vec3(1.0, 0.87, 0.66) * max(gain() - 0.8, 0.0) * 0.13, 1.0); }`,
    });
    patch.addGroup(0, road, 0); // the second time, the road alone
    this.patch.material = [this.patch.material];

    // the red on the road behind
    this.rear = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), glow({
      polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -10,
      uniforms: { uPower: { value: 0 } },
      vertexShader: 'varying vec2 vAt; void main() { vAt = position.xz * 2.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform float uPower; varying vec2 vAt; void main() { float r = max(1.0 - length(vAt), 0.0); gl_FragColor = vec4(vec3(1.0, 0.07, 0.03) * r * r * uPower, 1.0); }',
    }));
    this.rear.rotation.order = 'YXZ';

    // what moves with the body: the beams in the air, and a halo at each lamp
    this.body = new THREE.Group();
    this.body.rotation.order = 'YXZ';
    const at = [], normal = [], hand = [], along = [], tri = [], ROUND = 14, LONG = 5.5;
    for (const s of [-1, 1]) {
      const first = at.length / 3;
      for (let e = 0; e < 2; e++) for (let k = 0; k <= ROUND; k++) {
        const a = (k / ROUND) * Math.PI * 2, r = e ? 0.95 : 0.07;
        at.push(Math.cos(a) * r, Math.sin(a) * r * 0.6 - e * 0.35, e * LONG);
        normal.push(Math.cos(a), Math.sin(a), 0); hand.push(s); along.push(e);
        if (!e && k < ROUND) { const v = first + k, o = v + ROUND + 1; tri.push(v, v + 1, o, v + 1, o + 1, o); }
      }
    }
    const cone = new THREE.BufferGeometry();
    cone.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
    cone.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
    cone.setAttribute('hand', new THREE.Float32BufferAttribute(hand, 1));
    cone.setAttribute('along', new THREE.Float32BufferAttribute(along, 1));
    cone.setIndex(tri);
    this.lampAt = { value: new THREE.Vector3(0.6, 0.6, 1.9) };
    this.cone = new THREE.Mesh(cone, glow({
      uniforms: { uLamp: this.lampAt, uPower: { value: 0 } },
      vertexShader: /* glsl */`
        attribute float hand, along; uniform vec3 uLamp;
        varying float vAlong; varying vec3 vN, vP;
        void main() {
          vec4 p = modelViewMatrix * vec4(position + vec3(uLamp.x * hand, uLamp.yz), 1.0);
          vAlong = along; vN = normalMatrix * normal; vP = p.xyz;
          gl_Position = projectionMatrix * p;
        }`,
      fragmentShader: /* glsl */`
        uniform float uPower; varying float vAlong; varying vec3 vN, vP;
        void main() {
          float thick = abs(dot(normalize(vN), normalize(vP))), left = 1.0 - vAlong; // no edge to it, seen from any side
          gl_FragColor = vec4(vec3(1.0, 0.92, 0.76) * thick * thick * left * left * smoothstep(0.6, 3.0, -vP.z) * uPower, 1.0);
        }`,
    }));
    this.cone.renderOrder = 4;

    const dots = new THREE.BufferGeometry();
    this.dotAt = new THREE.BufferAttribute(new Float32Array(12), 3);
    dots.setAttribute('position', this.dotAt);
    dots.setAttribute('ahead', new THREE.Float32BufferAttribute([1, -1, 1, -1], 1)); // lamp in front, lamp behind, and the other pair
    this.dots = new THREE.Points(dots, glow({
      uniforms: { uScale: { value: 400 }, uHead: { value: 0 }, uTail: { value: 0 } },
      vertexShader: /* glsl */`
        attribute float ahead; uniform float uScale, uHead, uTail;
        varying vec3 vTone;
        void main() {
          vec4 p = modelViewMatrix * vec4(position, 1.0);
          float seen = smoothstep(0.05, 0.75, dot(normalize(-p.xyz), normalize(mat3(modelViewMatrix) * vec3(0.0, 0.0, ahead))));
          float far = max(length(p.xyz), 0.1);
          p.xyz *= 1.0 - min(0.4 / far, 0.3); // clear of the lamp's glass and the curve of the nose
          gl_Position = projectionMatrix * p;
          gl_PointSize = clamp((ahead > 0.0 ? 0.85 : 0.6) * uScale / max(-p.z, 0.1), 1.0, 160.0);
          vTone = (ahead > 0.0 ? vec3(1.0, 0.9, 0.7) * uHead : vec3(1.0, 0.08, 0.04) * uTail) * seen;
        }`,
      fragmentShader: 'varying vec3 vTone; void main() { float r = max(1.0 - length(gl_PointCoord - 0.5) * 2.0, 0.0); gl_FragColor = vec4(vTone * r * r, 1.0); }',
    }));
    this.dots.renderOrder = 5;
    this.dots.onBeforeRender = (renderer, _scene, camera) => {
      this.dots.material.uniforms.uScale.value = renderer.getDrawingBufferSize(_size).y * 0.5 * camera.projectionMatrix.elements[5];
    };
    this.body.add(this.cone, this.dots);
    this.lamps = [this.boost, this.patch, this.rear, this.cone, this.dots];
    for (const m of this.lamps) { m.frustumCulled = false; m.visible = false; }
    this.boost.renderOrder = -3; this.patch.renderOrder = this.rear.renderOrder = -2; // over the marks, under the smoke
    this.group.add(this.boost, this.patch, this.rear, this.body);
  }

  /** He has got into something. */
  start(kit) {
    if (this.kit) this.stop();
    this.kit = kit;
    this.running = 0; this.kindT = 0; this.kind = 'road';
    this.due.fill(0); this.dark.fill(0); this.far.fill(0);
    const { size } = kit, def = CARS[kit.kind], pair = !!kit.car;
    this.pair = pair;
    this.lamp = pair ? { x: size.hw * 0.68, y: def?.head ?? 0.65, z: size.hl - 0.06, tail: def?.tail ?? 0.75, tx: size.hw * 0.78, tz: -size.hl - 0.02 } : { x: 0, y: 0.95, z: 0.7, tail: 0.76, tx: 0, tz: -size.hl };
    const L = this.lamp;
    this.lampAt.value.set(L.x, L.y, L.z);
    this.beam.uApart.value = L.x; this.beam.uPair.value = pair ? 1 : 0;
    for (let k = 0; k < 2; k++) {
      const s = k ? 1 : -1;
      this.dotAt.setXYZ(k * 2, s * L.x, L.y, L.z + 0.03);
      this.dotAt.setXYZ(k * 2 + 1, s * L.tx, L.tail, L.tz);
    }
    this.dotAt.needsUpdate = true;
    this.dots.geometry.setDrawRange(0, pair ? 4 : 2);
    this.cone.geometry.setDrawRange(0, pair ? Infinity : this.cone.geometry.index.count / 2);
    // where the engine is, where its smoke comes out, and how wide the tyres are
    this.engine = pair ? { x: 0, y: kit.bonnet[1] + 0.02, z: kit.bonnet[2], wide: size.hw * 0.5 } : { x: 0, y: 0.55, z: 0.1, wide: 0.1 };
    this.plume.uniforms.uBody.value.set(size.hw, pair ? kit.beltY : 0.7, size.hl);
    // the cabin, which hides smoke from behind; on two wheels, the rider
    const roof = def?.glass.roof;
    if (pair && roof) this.plume.uniforms.uCabin.value.set(size.hw * 0.66, Math.max(...roof.map((p) => p[1])) - 0.02, roof[roof.length - 1][0], (roof[0][0] + roof[roof.length - 1][0]) / 2);
    else this.plume.uniforms.uCabin.value.set(0.25, 1.55, -0.1, -0.3);
    this.pipe = pair ? { x: -size.hw * 0.55, y: 0.26, z: -size.hl - 0.05 } : { x: -0.16, y: 0.34, z: -size.hl + 0.1 };
    this.tread = pair ? kit.r * 0.575 : 0.1;
  }

  /**
   * Once a frame, with no ride when he has none. ride: ride.js; body: for the colour of its paint; harm: 0 to 1.
   * opts: { lights (true or false; else as the hour asks), brake (else as the ride's own), off: engine stopped, nobody in it }
   */
  update(dt, ride, body, harm = 0, opts = NONE) {
    if (dt > 0) this.bits.update(Math.min(dt, 0.1), this.game.city);
    if (!ride) { if (this.kit) this.stop(); return; }
    if (!(dt > 0)) return;
    if (!Number.isFinite(ride.x + ride.z + ride.h + ride.yaw + ride.pitch + ride.roll + ride.lean + ride.vx + ride.vz)) { this.quiet(); return; }
    if (this.kit !== ride.kit) this.start(ride.kit);
    dt = Math.min(dt, 0.1);
    opts ||= NONE;
    if (body?.color) this.paint.copy(body.color);
    harm = clamp(harm || 0, 0, 1);
    const { settings } = this.game;
    this.low = settings.quality === 'low';
    this.share = this.low ? 0.45 : settings.quality === 'medium' ? 0.8 : 1;
    this.lit = (LIT[settings.time] ?? 0.55) * (settings.weather === 'rain' ? 0.8 : 1);
    this.sin = Math.sin(ride.yaw); this.cos = Math.cos(ride.yaw);
    this.running += dt;
    if ((this.kindT -= dt) <= 0) { this.kindT = 0.15; this.kind = groundKind(this.game.city, ride.x, ride.z, ride.h); }
    this.plume.uniforms.uBase.value = ride.h;
    this.plume.place.makeRotationY(ride.yaw).setPosition(ride.x, ride.h, ride.z).invert();
    this.plume.mesh.renderOrder = harm >= 1 ? -2 : 3; // under the flames, or over the car's glass
    this.tyres(dt, ride);
    if (!opts.off && !ride.dead && harm < 1) this.exhaust(dt, ride);
    if (harm > 0.45) this.wounds(dt, ride, harm);
    if (ride.fallen && ride.skid > 0.15) this.scrape(dt, ride);
    this.lights(ride, harm, opts);
  }

  /** How many are owed by now at `rate` a second. */
  count(k, rate, dt) {
    const n = Math.min(4, Math.floor(this.due[k] += rate * dt));
    this.due[k] = Math.min(1, this.due[k] - n);
    return n;
  }

  /** The puff just made thins out towards the height y, where the road or the bodywork would cut it off in a straight line. */
  soften(y) {
    const { smoke } = this.game.fx;
    smoke.floor[(smoke.cursor + smoke.N - 1) % smoke.N] = y;
  }

  /** A point of the vehicle's own, leaning and tipped as it is, into _p. */
  spot(ride, x, y, z) {
    if (ride.lean) { const c = Math.cos(ride.lean), s = Math.sin(ride.lean), flat = x * c + y * s; y = y * c - x * s; x = flat; }
    const up = y + z * ride.pitch + x * ride.roll;
    return _p.set(ride.x + x * this.cos + z * this.sin, ride.h + Math.max(0.05, up), ride.z - x * this.sin + z * this.cos);
  }

  // ------------------------------------------------------------ where the tyres meet the road
  /** How hard wheel w is sliding, 0 to 1. */
  sliding(ride, w) {
    const S = ride.spec, v = ride.speed;
    if (!(w.load > 0) || ride.air || ride.fallen) return 0;
    if (ride.hand && !w.front) return v > 0.25 ? 1 : 0;
    let s = v > 1.2 ? clamp((Math.abs(w.slide) - 1.7 / S.stiff) * 5, 0, 1) : 0;
    const driven = w.front ? S.drive > 0 : S.drive < 1;
    if (driven && ride.wheelspin > 0.12) s = Math.max(s, clamp(ride.wheelspin * 1.3, 0, 1));
    if (ride.stop > 0.85 && v > 6) s = Math.max(s, 0.5 * clamp((ride.stop - 0.85) * 8, 0, 1)); // stood on the brakes
    return s || 0;
  }

  /** How many puffs wheel `i` is due, one every so far along its way, and not one every so often: that leaves no gaps. */
  along(i, pace, gap, dt) {
    if (!(pace * dt > 0)) return 0;
    const far = this.far[i] + pace * dt, n = Math.floor(far / gap);
    this.far[i] = far - n * gap;
    return Math.min(n, 4);
  }

  tyres(dt, ride) {
    const { city } = this.game, { plume, marks, lit, share, kind } = this, now = this.now, v = ride.speed;
    const soft = kind === 'grass' || kind === 'earth', step = clamp(v * 0.035, 0.2, 0.6) * (this.low ? 1.5 : 1), ebb = Math.exp(-7 * dt), sin = this.sin, cos = this.cos;
    const wide = 1 / Math.sqrt(share); // fewer of them, so each is bigger
    marks.material.uniforms.uLife.value = this.low ? LIFE * 0.55 : LIFE;
    for (let i = 0; i < ride.w.length && i < WHEELS; i++) {
      const w = ride.w[i], x = ride.x + w.x * cos + w.z * sin, z = ride.z - w.x * sin + w.z * cos, y = w.ground, s = this.sliding(ride, w);
      // ---- marks: dry roads only, faint where the ground is soft
      const fresh = ride.wet || !(w.load > 0) || ride.fallen ? 0 : s < 0.25 ? 0 : clamp(s * 1.3, 0, 1) * clamp((w.load / (w.rest || w.load)) * 1.1, 0.7, 1) * (soft ? 0.45 : 1);
      let dark = (this.dark[i] = ride.wet || !(w.load > 0) || ride.fallen ? 0 : Math.max(fresh, this.dark[i] * ebb));
      if (dark < 0.12 || v < 0.25) dark = 0;
      if (dark) {
        let yl = y, yr = y;
        const rise = 0.045; // over the lawns and fields, which lie on the street
        if (y > 0.3 && kind === 'earth') { // across the slope of a hill
          const nx = cos * this.tread / 2, nz = -sin * this.tread / 2, a = city.hillAt(x + nx, z + nz), b = city.hillAt(x - nx, z - nz);
          if (Math.abs(a - y) < 0.3 && Math.abs(b - y) < 0.3) { yl = a + 0.03; yr = b + 0.03; }
          if (ride.vx * sin + ride.vz * cos < 0) { const t = yl; yl = yr; yr = t; } // backwards
        }
        marks.lay(i, x, z, yl + rise, yr + rise, this.tread, dark, now, step);
      } else marks.lift(i, v < 1.5 && w.load > 0);

      if (!(w.load > 0) || ride.fallen) continue;
      const side = w.x > 0.1 ? 1 : w.x < -0.1 ? -1 : rand(-0.5, 0.5);
      const ox = this.pair ? side * 0.3 : 0, px = x + cos * ox - sin * w.r * 0.7, pz = z - sin * ox - cos * w.r * 0.7; // beside the wheel and behind it, clear of the arch
      // each is put where the wheel was when it was due, and is as old as that makes it
      if (ride.wet) { // water thrown up behind, low, and gone at once
        const thick = clamp((v - 3) / 9, 0, 1) * (w.front ? 0.16 : 0.42), gap = Math.max(0.45, v / 26) / share;
        for (let n = thick > 0 ? this.along(i, v, gap, dt) : 0; n > 0; n--) {
          const ago = (this.far[i] + (n - 1) * gap) / v, out = side * rand(0.3, 0.9) * (0.6 + v * 0.03), tone = rand(0.68, 0.76) * lit;
          plume.add(_p.set(px - ride.vx * ago, y + 0.2, pz - ride.vz * ago), ride.vx * 0.4 + cos * out, rand(1.1, 1.6) + v * 0.035, ride.vz * 0.4 - sin * out, now - ago, rand(0.6, 0.8), 0.7 * wide, rand(1.9, 2.4) * wide, thick, tone, tone, tone * 1.04, y, -4);
        }
        continue;
      }
      if (soft) {
        const much = clamp(clamp((v - 4) / 14, 0, 1) * (w.front ? 0.35 : 1) + s * clamp(v / 6 + ride.wheelspin - 0.4, 0, 1), 0, 1), dust = DUST[kind];
        const pace = Math.max(v, s * 5), gap = Math.max(0.45, pace / 22) / share;
        for (let n = much > 0.03 ? this.along(i, pace, gap, dt) : 0; n > 0; n--) {
          const ago = (this.far[i] + (n - 1) * gap) / pace, tone = lit * rand(0.94, 1.06), out = side * rand(0.3, 0.9);
          plume.add(_p.set(px - ride.vx * ago, y + 0.3, pz - ride.vz * ago), ride.vx * 0.25 + cos * out, rand(0.5, 0.8), ride.vz * 0.25 - sin * out, now - ago, rand(1.3, 1.7), 0.75 * wide, rand(2.2, 2.9) * wide, 0.14 + 0.34 * much, dust.r * tone, dust.g * tone, dust.b * tone, y, 0.3);
        }
        continue;
      }
      // only rubber really dragged over the road smokes, not a tyre working in a slow bend: how fast it is dragged
      const drag = ride.hand && !w.front ? v : s > 0.3 ? Math.max(v * Math.abs(Math.sin(w.slide)), (ride.wheelspin - 0.75) * 24, ride.stop > 0.85 ? v * 0.22 : 0) : 0;
      const hot = clamp((drag - 3) / 2.6, 0, 1), pace = Math.max(v, Math.min(drag, 8) * 0.7), gap = Math.max(0.4, pace / 26) / share;
      for (let n = hot > 0 ? this.along(i, pace, gap, dt) : 0; n > 0; n--) {
        const ago = (this.far[i] + (n - 1) * gap) / pace, tone = rand(0.68, 0.74) * lit, out = side * rand(0.3, 0.9);
        plume.add(_p.set(px - ride.vx * ago, y + 0.34, pz - ride.vz * ago), ride.vx * 0.28 + cos * out, rand(0.4, 0.7), ride.vz * 0.28 - sin * out, now - ago, rand(1.5, 1.9), 0.75 * wide, rand(2.3, 3) * wide, 0.16 + 0.36 * hot, tone, tone, tone, y, 0.8);
      }
    }
    marks.send(now);
  }

  /** A breath from the pipe: seen while it is cold, and when it pulls away. */
  exhaust(dt, ride) {
    const v = ride.speed;
    if (v > 7) return;
    const cold = clamp(1 - this.running / 40, 0, 1), rate = (1.5 + 5 * cold + 6 * ride.gas) * (1 - v / 7) * this.share;
    for (let n = this.count(8, rate, dt); n > 0; n--) {
      const back = rand(0.5, 1.1) + ride.gas * 1.2;
      this.spot(ride, this.pipe.x, this.pipe.y, this.pipe.z);
      this.game.fx.smoke.puff(_p, ride.vx * 0.5 - this.sin * back, rand(0.1, 0.35), ride.vz * 0.5 - this.cos * back, rand(0.5, 0.62) * this.lit, rand(0.6, 1.1), 0.12, rand(0.4, 0.65), 0.1 + 0.08 * cold, 0.45);
    }
  }

  /** Smoke from the engine, thin and pale at first, then black and thick; at the last, all of it alight. */
  wounds(dt, ride, harm) {
    const { fx } = this.game, { engine: E, share } = this, v = ride.speed, car = this.pair, size = car ? 1 : 0.6;
    const bad = clamp((harm - 0.45) / 0.35, 0, 1), gone = harm >= 1, top = ride.h + E.y;
    const { plume, now } = this, quick = clamp(v / 20, 0, 1), keep = 0.72 + 0.16 * clamp(v / 8, 0, 1);
    // on the move it streams up and off to the sides, thinner, so that the road ahead can still be seen
    for (let n = this.count(9, (6 + 9 * bad) * (1 + 0.3 * quick) * (0.4 + 0.6 * share), dt); n > 0; n--) {
      const s = Math.random() < 0.5 ? -1 : 1, out = s * (rand(0, 0.45) + v * rand(0.03, 0.09)), grey = (0.55 - 0.38 * bad) * rand(0.8, 1.2) * this.lit;
      this.spot(ride, s * E.wide * rand(0, 0.85), E.y - 0.04, E.z + rand(-0.1, 0.35) * size);
      plume.add(_p, ride.vx * keep + this.cos * out, rand(1.3, 2.1) + v * 0.07, ride.vz * keep - this.sin * out, now,
        rand(1.6, 2.4) * (1 - 0.4 * quick), 0.62 * size, rand(2.4, 3.4) * (0.7 + 0.3 * bad) * size, (0.42 + 0.56 * bad) * (1 - 0.2 * quick), grey, grey, grey);
    }
    if (harm > 0.7) for (let n = this.count(12, 9 * share, dt); n > 0; n--) { // it spits
      this.spot(ride, rand(-0.6, 0.6) * E.wide, E.y + 0.02, E.z + rand(0, 0.35) * size);
      for (let k = 0; k < 3; k++) {
        _c.setRGB(3, rand(0.7, 1.3), 0.12);
        fx.emit(_p.x, _p.y, _p.z, ride.vx * 0.9 + rand(-2.4, 2.4), rand(1, 3), ride.vz * 0.9 + rand(-2.4, 2.4), _c, rand(0.35, 0.7), rand(0.12, 0.22), 0.7, 9);
      }
    }
    if (!gone) return;
    for (let n = this.count(10, 46 * share, dt); n > 0; n--) {
      const tongue = rand(0.6, 1.1) * size;
      this.spot(ride, rand(-1.3, 1.3) * E.wide, E.y + 0.1, E.z + (car ? rand(-1.3, 0.4) : rand(-0.2, 0.3)));
      fx.smoke.puff(_p, ride.vx * 0.85 + rand(-0.3, 0.3), rand(0.7, 1.7), ride.vz * 0.85 + rand(-0.3, 0.3), 0.025, rand(0.3, 0.6), tongue, tongue * 0.5, 0.85, 3.5, rand(0.6, 0.95), 0.95);
      this.soften(top - 0.35);
    }
    this.spot(ride, 0, E.y + 0.7, E.z);
    fx.glowAt(_p, 0.7 * (0.85 + 0.15 * Math.sin(this.running * 31)));
  }

  /** A two-wheeler sliding along on its side. */
  scrape(dt, ride) {
    const n = this.count(11, 34 * ride.skid * this.share * (ride.wet ? 0.4 : 1), dt);
    if (!n) return;
    const way = ride.fallen.way || 1;
    for (let k = 0; k < n; k++) {
      this.spot(ride, 0, 0.45, rand(-0.6, 0.6));
      _c.setRGB(3.4, rand(1.2, 2), 0.35);
      const back = rand(0.1, 0.6);
      this.game.fx.emit(_p.x + this.cos * way * 0.1, ride.h + 0.05, _p.z - this.sin * way * 0.1, ride.vx * back + rand(-1.5, 1.5), rand(0.5, 2.6), ride.vz * back + rand(-1.5, 1.5), _c, rand(0.2, 0.55), rand(0.05, 0.1), 0.8, 12);
    }
  }

  // ------------------------------------------------------------ once
  /** Metal on something hard at (x, y, z), which pushes back along (nx, nz), at `speed` metres a second. */
  sparks(x, y, z, nx, nz, speed) {
    if (!Number.isFinite(x + y + z + nx + nz + speed) || speed < 1.5) return;
    const { fx, settings } = this.game, n = Math.round(clamp(speed * 1.6, 3, 26) * (settings.quality === 'low' ? 0.5 : 1)), fast = clamp(speed, 3, 16);
    for (let k = 0; k < n; k++) {
      const out = rand(0.1, 0.6) * fast, along = rand(-0.7, 0.7) * fast;
      _c.setRGB(3.6, rand(1.3, 2.4), rand(0.3, 0.8));
      fx.emit(x, y, z, nx * out - nz * along, rand(0.05, 0.45) * fast, nz * out + nx * along, _c, rand(0.18, 0.55), rand(0.05, 0.12), 1.2, 14);
    }
    if (speed <= 8 || this.now < this.nextBits) return; // scraping along a wall asks for this every frame
    this.nextBits = this.now + 0.3;
    this.scatter(x, y, z, nx, nz, clamp(speed, 10, 20), fast, false);
  }

  /** Pieces off it, thrown back from what it hit. */
  scatter(x, y, z, nx, nz, count, fast, glass) {
    const { bits, paint } = this;
    for (let k = Math.round(count * (this.game.settings.quality === 'low' ? 0.5 : 1)); k > 0; k--) {
      const out = rand(0.05, 0.4) * fast, along = rand(-0.35, 0.35) * fast, sort = glass ? 0 : Math.random();
      const vx = nx * out - nz * along + rand(-0.6, 0.6), vz = nz * out + nx * along + rand(-0.6, 0.6), up = rand(0.8, 3.6);
      const px = x + rand(-0.25, 0.25), py = y + rand(-0.15, 0.2), pz = z + rand(-0.25, 0.25);
      if (sort < 0.35) bits.add(px, py, pz, vx, up, vz, rand(0.05, 0.11), 0.5, 0.66, 0.64);       // glass
      else if (sort < 0.5) bits.add(px, py, pz, vx, up, vz, rand(0.06, 0.13), 0.55, 0.02, 0.012); // tail lamp
      else if (sort < 0.6) bits.add(px, py, pz, vx, up, vz, rand(0.06, 0.12), 0.8, 0.25, 0.02);   // indicator
      else if (sort < 0.75) bits.add(px, py, pz, vx, up, vz, rand(0.08, 0.2), 0.02, 0.02, 0.022); // bumper
      else bits.add(px, py, pz, vx, up, vz, rand(0.08, 0.2), paint.r, paint.g, paint.b);
    }
  }

  /** A window or a lamp goes. */
  glass(x, y, z) {
    if (!Number.isFinite(x + y + z)) return;
    const { fx, settings } = this.game, low = settings.quality === 'low', lit = LIT[settings.time] ?? 0.55;
    this.scatter(x, y, z, 0, 0, 12, 0, true);
    for (let k = low ? 9 : 22; k > 0; k--) {
      const a = Math.random() * 6.283, v = rand(0.5, 3.2);
      _p.set(x + rand(-0.2, 0.2), y + rand(-0.1, 0.1), z + rand(-0.2, 0.2));
      fx.smoke.puff(_p, Math.cos(a) * v, rand(0.3, 2.6), Math.sin(a) * v, rand(0.55, 0.85) * lit, rand(0.4, 0.75), rand(0.03, 0.07), 0.03, 0.9, -11);
    }
    for (let k = low ? 2 : 6; k > 0; k--) { // a few catch the light
      const a = Math.random() * 6.283, v = rand(0.5, 3);
      _c.setRGB(0.9 * lit, 1.05 * lit, 1.15 * lit);
      fx.emit(x, y, z, Math.cos(a) * v, rand(0.5, 2.5), Math.sin(a) * v, _c, rand(0.25, 0.6), rand(0.04, 0.08), 0.8, 11);
    }
  }

  /** Into the river or the sea at (x, z); on land, a puddle. */
  splash(x, z) {
    if (!Number.isFinite(x + z)) return;
    const { city, fx, settings } = this.game;
    if (city.splash(_p.set(x, WATER_Y, z), 0.8)) return;
    const y = deckAt(x, z), lit = LIT[settings.time] ?? 0.55;
    for (let k = settings.quality === 'low' ? 6 : 14; k > 0; k--) {
      const a = Math.random() * 6.283, v = rand(1, 3);
      _p.set(x + Math.cos(a) * 0.4, y + 0.15, z + Math.sin(a) * 0.4);
      fx.smoke.puff(_p, Math.cos(a) * v, rand(1.2, 3), Math.sin(a) * v, rand(0.65, 0.8) * lit, rand(0.35, 0.6), 0.15, rand(0.4, 0.8), 0.32, -9);
    }
  }

  // ------------------------------------------------------------ lamps
  lights(ride, harm, opts) {
    const { settings } = this.game, dull = settings.weather === 'clear' ? 0 : 1;
    let power = LAMPS[settings.time] ?? 0.35;
    if (opts.lights === true) power = Math.max(power, 0.35); else if (opts.lights === false || opts.off || harm >= 1) power = 0;
    const on = power > 0, brake = opts.brake ?? (ride.stop > 0.08 || ride.hand), flat = !!ride.fallen;
    this.dots.visible = on;
    this.cone.visible = on && !this.low && !flat && settings.time !== 'day';
    this.boost.visible = this.patch.visible = this.rear.visible = on && !flat;
    if (!on) return;
    this.body.position.set(ride.x, ride.h, ride.z);
    this.body.rotation.set(-ride.pitch, ride.yaw, ride.spec.two ? -ride.lean : ride.roll);
    const u = this.dots.material.uniforms;
    u.uHead.value = 0.55 * power;
    u.uTail.value = (brake ? 0.75 : 0.28) * power;
    if (this.cone.visible) this.cone.material.uniforms.uPower.value = CONE * power * (dull ? 1.8 : 1);
    if (this.patch.visible) {
      const { beam } = this;
      const { lights } = this.game.city; // the street lamps' own map of how bright the ground is
      beam.uPower.value = BEAM * power * (settings.time === 'night' ? 1 : 0.2) * (ride.wet ? 1.5 : 1); // little in what is left of the day; a wet road shines
      beam.uStreet.value = lights?.on ? lights.target.texture : null;
      if (lights) beam.uMap.value = lights.light.shadow.matrix;
      beam.uReach.value = clamp(1 + ride.pitch * 5, 0.7, 1.15); // nose down under the brakes, it falls short
      this.boost.geometry.setDrawRange(0, this.low ? (ROWS - 1) * (COLUMNS - 1) * 6 : Infinity);
      this.layPatch(ride);
    }
    if (!this.rear.visible) return;
    // flat on the road, which is not how the body stands when it brakes
    let front = 0, back = 0, nf = 0, nb = 0;
    for (const w of ride.w) if (w.front) { front += w.ground; nf++; } else { back += w.ground; nb++; }
    front /= nf || 1; back /= nb || 1;
    const slope = (front - back) / (ride.base || 2.5), off = -this.kit.size.hl - 0.75;
    this.rear.position.set(ride.x + this.sin * off, back + slope * -0.9 + 0.06, ride.z + this.cos * off);
    this.rear.rotation.set(-Math.atan(slope), ride.yaw, 0);
    this.rear.scale.set(this.pair ? 4 : 2.2, 1, this.pair ? 3.4 : 2.6);
    this.rear.material.uniforms.uPower.value = REAR * power * (brake ? 1 : 0.35);
  }

  /** The patch of light goes up and down with the road, and stops at a wall. */
  layPatch(ride) {
    const { city } = this.game, at = this.patchAt, lit = this.patchLit, from = this.lamp.z;
    const turn = ride.yaw + clamp(ride.steer || 0, -0.5, 0.5) * 0.3, sin = Math.sin(turn), cos = Math.cos(turn); // it looks a little into the bend
    const x0 = ride.x + this.sin * from, z0 = ride.z + this.cos * from;
    this.beam.uFore.value.set(sin, 0, cos);
    // a post or a corner crossing the beam dims it over a moment instead of cutting it
    const ease = this.now - this.litAt < 0.5 ? 1 - Math.exp(-(this.now - this.litAt) * 14) : 1, seen = this.rowLit ??= new Float32Array(ROWS);
    this.litAt = this.now;
    let level = 0, hilly = false, open = 1, sheet = 0, shown = 1;
    for (const w of ride.w) if (w.front) level = w.ground;
    for (let r = 0; r < ROWS; r++) {
      const d = (r / (ROWS - 1)) * FAR, x = x0 + sin * d, z = z0 + cos * d, half = spread(d), was = level, before = shown;
      if (open) {
        const h = Math.max(deckAt(x, z), city.hillAt(x, z));
        if (!(Math.abs(h - level) < 1.3) || city.heightAt(x, z, level + 1.3) > h + 1) open = 0; else level = h;
      }
      shown = seen[r] += (open - seen[r]) * ease;
      hilly = open && level > 0.05 && city.hillAt(x, z) > 0.05;
      let left = level, right = level;
      if (hilly) {
        const a = city.hillAt(x + cos * half, z - sin * half), b = city.hillAt(x - cos * half, z + sin * half);
        left = clamp(a, level - 3, level + 3); right = clamp(b, level - 3, level + 3);
      }
      for (let c = 0; c < COLUMNS; c++) {
        const k = c / (COLUMNS - 1) * 2 - 1, i = r * COLUMNS + c; // -1 right, 1 left
        at[i * 3] = x + cos * k * half;
        at[i * 3 + 1] = level + (k > 0 ? (left - level) * k : (right - level) * -k) + (hilly ? 0.12 : 0.06);
        at[i * 3 + 2] = z - sin * k * half;
        lit[i] = shown;
      }
      // the sheets between this row and the last; one that a wall stops the beam before is still lit, for the wall
      for (; sheet < SHEETS && sheetAt(sheet) <= d; sheet++) {
        const e = sheetAt(sheet), wide = spread(e), y = was + (level - was) * (1 - (d - e) / (FAR / (ROWS - 1)));
        for (let c = 0; c < COLUMNS * 2; c++) {
          const k = (c % COLUMNS) / (COLUMNS - 1) * 2 - 1, i = (ROWS + sheet * 2) * COLUMNS + c;
          at[i * 3] = x0 + sin * e + cos * k * wide; at[i * 3 + 1] = y + (c < COLUMNS ? 0 : HIGH); at[i * 3 + 2] = z0 + cos * e - sin * k * wide;
          lit[i] = before;
        }
      }
    }
    const A = this.patch.geometry.attributes;
    A.position.needsUpdate = A.lit.needsUpdate = true;
  }

  // ------------------------------------------------------------ away again
  /** Lamps out and wheels off the road; what is lying there stays. */
  quiet() {
    for (const m of this.lamps) m.visible = false;
    for (let i = 0; i < WHEELS; i++) this.marks.lift(i);
    this.marks.send(this.now);
  }

  /** He has got out. The marks stay until they have faded. */
  stop() { this.quiet(); this.kit = null; }

  /** Nothing left of it at all: a new game. */
  reset() { this.stop(); this.marks.clear(); this.bits.clear(); this.plume.clear(); this.nextBits = 0; }

  /** One of everything on the road in front of the camera, for the loading screen to draw. Call reset() afterwards. */
  prime() {
    const { player } = this.game, x = player?.pos.x ?? 0, z = (player?.pos.z ?? 0) - 14, now = this.now;
    for (let k = 0; k < 4; k++) this.marks.lay(0, x + k * 0.6, z, 0.03, 0.03, 0.2, 1, now, 0.3);
    this.marks.send(now);
    this.bits.add(x, 0.5, z, 0, 0, 0, 0.1, 1, 1, 1);
    this.plume.add(_p.set(x, 1, z), 0, 0, 0, now - 0.5, 9, 0.5, 1, 0.5, 0.2, 0.2, 0.2, 0);
    this.body.position.set(x, 0, z);
    this.rear.position.set(x, 0.06, z);
    this.patchLit.fill(1);
    for (let i = 0; i < this.patchLit.length; i++) { this.patchAt[i * 3] = x + (i % COLUMNS) - 2; this.patchAt[i * 3 + 1] = 0.05; this.patchAt[i * 3 + 2] = z - Math.floor(i / COLUMNS); }
    this.patch.geometry.attributes.position.needsUpdate = this.patch.geometry.attributes.lit.needsUpdate = true;
    for (const m of this.lamps) m.visible = true;
  }
}
