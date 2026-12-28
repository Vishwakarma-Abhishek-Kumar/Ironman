import * as THREE from 'three';
import { clamp } from '../core/util.js';
// city.js imports this file back, so these may only be read inside functions
import { SHORE, RIVER_X, BLOCK } from './city.js';
import { makeWaterMaterial, seaPlaces } from './water.js';

// Real waves, worked out on the graphics card: a square of water that goes along with him, cut into
// small cells that each hold a height and how fast it is rising. Sixty times a second every cell is
// pulled towards its neighbours, so whatever pushes the surface sends waves out from there; they
// cross, and turn back at banks, bridge piers and piles. water.js draws the result.

export const WATER_Y = -1.2;
const SIZE = 76;                 // metres across the square
const STEP = 1 / 60;
const SPEED = 3.2;               // metres a second that a wave travels
const CELLS = { ultra: 384, high: 384, medium: 288, low: 192 }, MESH = { ultra: 128, high: 128, medium: 96, low: 64 };
const PUSHES = 20, HULLS = 6;    // most things pushing at once, and most boats
const LOW = 46;                  // no waves are kept up under him from higher than this

const FRAGMENT = /* glsl */`
uniform sampler2D uPrev;
uniform ivec2 uShift;            // cells the square has moved since the last step
uniform vec2 uOrigin;            // its corner, in the world
uniform float uCell;
uniform int uSide, uPushes, uHulls;
uniform vec4 uPath[${PUSHES}];   // from xz to zw
uniform vec4 uPush[${PUSHES}];   // radius, push, foam
uniform vec4 uHull[${HULLS}];    // middle, half width, half length
uniform float uSail[${HULLS}];   // metres a second along z
const float DT = ${STEP.toFixed(6)};

vec4 was(ivec2 c) {
  c += uShift;
  return any(lessThan(c, ivec2(0))) || any(greaterThanEqual(c, ivec2(uSide))) ? vec4(0.0) : texelFetch(uPrev, c, 0);
}
float box(vec2 q, vec2 b) { return step(max(abs(q.x) - b.x, abs(q.y) - b.y), 0.0); }
// 1 where something stands in the water: the same banks, piers and piles as in water.js
float solid(vec2 p) {
  float u = p.x - SEA_RIVER, x = p.x - SEA_SHORE;
  if (abs(u) < SEA_WIDE) {
    float s = step(SEA_WIDE - 0.3, abs(u)), line = floor((p.y + SEA_HALF) / SEA_PITCH + 0.5);
    if (line >= 0.0 && line <= SEA_N) {
      float a = abs(u), z = p.y + SEA_HALF - line * SEA_PITCH;
      s = max(s, box(vec2(a - (a < 9.0 ? 0.0 : (a < 24.5 ? 18.0 : 31.0)), z), vec2(2.1, 10.5)));
      if (abs(mod(line, 6.0) - 3.0) < 0.5) s = max(s, box(vec2(a - 32.0, abs(z) - 12.8), vec2(2.3, 1.7)));
    }
    return s;
  }
  if (x < 3.5) return 1.0;
  if (x < 342.0) {
    if (abs(p.y) < 20.0) return step(length(vec2(mod(x - 4.0, 8.0) - 4.0, abs(p.y) - 14.0)), 0.45);
    return box(vec2(x - 165.0, p.y - 640.0), vec2(165.0, 6.8));
  }
  return 0.0;
}
// a hull seen from above, 1 inside it
float hull(vec2 d) { return 1.0 - smoothstep(0.55, 1.25, d.x * d.x + d.y * d.y); }

void main() {
  ivec2 c = ivec2(gl_FragCoord.xy);
  vec2 p = uOrigin + gl_FragCoord.xy * uCell;
  vec4 me = was(c), l = was(c - ivec2(1, 0)), r = was(c + ivec2(1, 0)), b = was(c - ivec2(0, 1)), t = was(c + ivec2(0, 1));
  vec4 open = 1.0 - vec4(l.b, r.b, b.b, t.b), high = vec4(l.r, r.r, b.r, t.r);
  if (solid(p) > 0.5) { // level with the water beside it, so that no step shows at the wall
    gl_FragColor = vec4(dot(open, high) / max(dot(open, vec4(1.0)), 1.0), 0.0, 1.0, 0.0);
    return;
  }
  float h = me.r, v = me.g, foam = me.a;
  // a wall gives back this cell's own height, which is what turns a wave round
  v += dot(mix(vec4(h), high, open) - h, vec4(1.0)) * ${(SPEED * SPEED * STEP).toFixed(6)} / (uCell * uCell);
  v += dot(mix(vec4(0.0), vec4(l.g, r.g, b.g, t.g) - v, open), vec4(1.0)) * 0.0005 / (uCell * uCell); // the finest ones die first
  v -= 0.5 * h * DT;
  v *= 1.0 - 0.42 * DT;

  for (int i = 0; i < ${PUSHES}; i++) {
    if (i >= uPushes) break;
    vec2 a = uPath[i].xy, ab = uPath[i].zw - a, ap = p - a;
    ap -= ab * clamp(dot(ap, ab) / max(dot(ab, ab), 1e-6), 0.0, 1.0);
    float q = dot(ap, ap) / (uPush[i].x * uPush[i].x);
    if (q > 9.0) continue;
    v += uPush[i].y * (1.0 - q) * exp(-q); // what is pushed down in the middle comes up round it
    foam += uPush[i].z * exp(-q * 1.4) * (1.0 - foam);
  }
  for (int i = 0; i < ${HULLS}; i++) {
    if (i >= uHulls) break;
    vec2 d = (p - uHull[i].xy) / uHull[i].zw;
    if (max(abs(d.x), abs(d.y)) > 1.4) continue;
    // water heaps up where the hull arrives and falls in where it has just left
    float inside = hull(d), e = 0.4 / uHull[i].w;
    h -= 0.2 * uSail[i] * DT * (hull(d + vec2(0.0, e)) - hull(d - vec2(0.0, e))) / 0.8;
    h *= 1.0 - 0.05 * inside;
    v *= 1.0 - 0.2 * inside;
  }
  h = clamp(h + v * DT, -0.75, 0.75);
  float steep = length(vec2(r.r - l.r, t.r - b.r)) / (2.0 * uCell);
  foam = clamp(foam * (1.0 - 0.5 * DT) + smoothstep(0.55, 1.1, steep) * 2.0 * DT, 0.0, 1.0);
  // let waves run out at the edge of the square, and among the boulders under the sea wall
  vec2 uv = gl_FragCoord.xy / float(uSide), edge = min(uv, 1.0 - uv);
  float calm = smoothstep(0.0, 0.1, min(edge.x, edge.y));
  if (p.x > SEA_SHORE) calm = min(calm, smoothstep(2.0, 9.0, p.x - SEA_SHORE) * 0.3 + 0.7);
  v *= mix(0.84, 1.0, calm);
  h *= mix(0.94, 1.0, calm);
  gl_FragColor = vec4(h, v, 0.0, foam * mix(0.9, 1.0, calm));
}`;

export class Waves {
  constructor(parent) {
    this.view = { // what the water is drawn with
      uWaves: { value: null },
      uWin: { value: new THREE.Vector4(0, 0, 1 / SIZE, 0) }, // its corner, 1 / its size, and whether there is one
      uWaveCell: { value: 1 },
      uRain: { value: 0 }, // drops are smaller than a cell, so water.js draws their rings by itself
    };
    this.material = makeWaterMaterial(this.view, true);
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), this.material);
    this.mesh.position.y = WATER_Y;
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    parent.add(this.mesh);

    const list = (n) => Array.from({ length: n }, () => new THREE.Vector4());
    this.uniforms = {
      uPrev: { value: null }, uShift: { value: new THREE.Vector2() }, uOrigin: { value: new THREE.Vector2() },
      uCell: { value: 1 }, uSide: { value: 1 }, uPushes: { value: 0 }, uHulls: { value: 0 },
      uPath: { value: list(PUSHES) }, uPush: { value: list(PUSHES) }, uHull: { value: list(HULLS) }, uSail: { value: new Array(HULLS).fill(0) },
    };
    const triangle = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    const quad = new THREE.Mesh(triangle, new THREE.ShaderMaterial({
      uniforms: this.uniforms, depthTest: false, depthWrite: false, blending: THREE.NoBlending,
      vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: `${seaPlaces()}\n${FRAGMENT}`,
    }));
    quad.frustumCulled = false;
    this.scene = new THREE.Scene().add(quad);
    this.camera = new THREE.Camera();

    this.corner = { x: 0, z: 0 }; // in cells
    this.hits = [];      // still sending out rings
    this.held = [];      // pressing on the water for this frame only
    this.last = new THREE.Vector3();
    this.owed = this.tick = this.away = 0;
    this.fresh = true;   // nothing in the square is worth keeping
    this.far = null;     // where something last struck the water out of his reach
  }

  setQuality(renderer, quality) {
    // half floats to draw into are there on nearly every machine; without them the water stays as it was
    const gl = renderer.extensions;
    this.able = gl.has('EXT_color_buffer_float') || gl.has('EXT_color_buffer_half_float');
    const side = CELLS[quality] || CELLS.medium;
    if (!this.able || this.side === side) return;
    this.side = side;
    this.cell = SIZE / side;
    this.targets?.forEach((t) => t.dispose());
    this.targets = [0, 1].map(() => new THREE.WebGLRenderTarget(side, side, { type: THREE.HalfFloatType, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter, depthBuffer: false }));
    this.uniforms.uCell.value = this.view.uWaveCell.value = this.cell;
    this.uniforms.uSide.value = side;
    this.mesh.geometry.dispose();
    this.mesh.geometry = new THREE.PlaneGeometry(SIZE, SIZE, MESH[quality] || MESH.medium, MESH[quality] || MESH.medium).rotateX(-Math.PI / 2);
    this.fresh = true;
  }

  clear() {
    this.hits.length = this.held.length = 0;
    this.far = null;
    this.fresh = true;
    this.hide();
  }

  hide() { this.mesh.visible = false; this.view.uWin.value.w = 0; }

  // ------------------------------------------------------------
  // What pushes it
  // ------------------------------------------------------------
  /** Something strikes the water: 0.1 is a bolt, 1 a missile. */
  hit(x, z, power) {
    const r = 0.36 + 2.1 * power, turn = (Math.PI * 2 * SPEED) / (r * 2.1); // rings as far apart as it is wide
    if (this.hits.length > 13) this.hits.splice(this.hits.reduce((low, h, i, all) => (h.power * h.left < all[low].power * all[low].left ? i : low), 0), 1);
    this.hits.push({ x, z, r, turn, power, t: 0, left: 1, push: turn * turn * STEP * (0.36 + 0.76 * power), foam: Math.min(0.3, power * 0.4) });
    if (!this.within(x, z, 6)) this.far = { x, z, t: 7 };
  }

  /** Something keeps pressing on it from a to b, for this frame: `deep` metres at its hardest, `rate` times a second. */
  press(ax, az, bx, bz, r, deep, rate, foam = 0) { this.held.push({ ax, az, bx, bz, r, deep, rate, foam }); }

  within(x, z, margin = 0) {
    const w = this.view.uWin.value;
    return w.w > 0 && x > w.x + margin && z > w.y + margin && x < w.x + SIZE - margin && z < w.y + SIZE - margin;
  }

  /** His jets, bearing down on the water below; a wake when he skims along it. */
  jets(P, city) {
    const foot = 0.98 * (P.def?.build.scale || 1), up = P.pos.y - foot - WATER_Y;
    if (P.alive && !P.grounded && up < 13 && city.waterAt(P.pos.x, P.pos.z, P.pos.y - foot)) {
      const near = (1 - up / 13) ** 2, pace = Math.hypot(P.vel.x, P.vel.z);
      if (this.away > 0.2 || this.last.distanceToSquared(P.pos) > 900) this.last.copy(P.pos);
      const hard = near * (0.3 + Math.min(0.3, pace * 0.012)), wide = 0.62 + up * 0.11;
      this.press(this.last.x, this.last.z, P.pos.x, P.pos.z, wide, hard, pace > 9 ? 0 : 1.7, near * (pace > 9 ? 0.32 : 0.005));
      this.away = 0;
    }
    this.last.copy(P.pos);
  }

  // ------------------------------------------------------------
  // Each frame
  // ------------------------------------------------------------
  /** The middle of the square, or null when there is no water about worth the work. */
  focus(P, camera) {
    if (this.far) {
      // he is not at the water himself, but a shot of his has struck it further off
      const { x, z } = this.far;
      if (!P.overWater || P.pos.y > LOW) { if (Math.hypot(x - P.pos.x, z - P.pos.z) < 420) return { x, z }; }
    }
    if (P.pos.y > LOW) return null;
    const e = camera.matrixWorld.elements, flat = Math.hypot(e[8], e[10]) || 1; // a little ahead, where he is looking
    const x = P.pos.x - (e[8] / flat) * 9, z = P.pos.z - (e[10] / flat) * 9, half = SIZE / 2;
    return Math.abs(x - RIVER_X) < BLOCK / 2 + half - 6 || x > SHORE - half + 8 ? { x, z } : null;
  }

  update(dt, { player: P, camera, city, renderer, rain }) {
    this.away += dt;
    this.view.uRain.value = rain ? 1 : 0;
    if (this.far && (this.far.t -= dt) < 0) this.far = null;
    if (!this.able) return;
    this.jets(P, city);
    for (const h of this.held) h.dt ??= dt;
    const at = this.focus(P, camera);
    if (!at) {
      if (this.view.uWin.value.w) { this.hide(); this.fresh = true; }
      this.hits.length = this.held.length = 0;
      return;
    }
    this.owed = Math.min(this.owed + dt, STEP * 3);
    const steps = Math.floor(this.owed / STEP + 1e-6);
    if (!steps) return; // what is pressing waits for the next one
    this.owed -= steps * STEP;
    this.place(at);
    this.boats(city.boats.boats);
    const before = renderer.getRenderTarget();
    // on a fast screen several frames press during one step, and share it
    for (const h of this.held) h.deep *= Math.min(1, h.dt / (steps * STEP));
    for (let i = 0; i < steps; i++) this.step(renderer, i / steps, (i + 1) / steps);
    renderer.setRenderTarget(before);
    this.held.length = 0;
  }

  /** Moves the square over `at`, in whole cells so that nothing in it is smeared. */
  place(at) {
    const { cell, side, corner, uniforms: u } = this;
    // half a dozen metres of slack, so that looking about does not drag it round
    let x = Math.round(at.x / cell - side / 2), z = Math.round(at.z / cell - side / 2);
    const slack = Math.round(5 / cell), dx = x - corner.x, dz = z - corner.z;
    if (!this.fresh) {
      x = corner.x + Math.sign(dx) * Math.max(0, Math.abs(dx) - slack);
      z = corner.z + Math.sign(dz) * Math.max(0, Math.abs(dz) - slack);
    }
    u.uShift.value.set(this.fresh ? side * 2 : x - corner.x, z - corner.z);
    this.fresh = false;
    corner.x = x; corner.z = z;
    u.uOrigin.value.set(x * cell, z * cell);
    this.view.uWin.value.set(x * cell, z * cell, 1 / SIZE, 1);
    this.mesh.position.set((x + side / 2) * cell, WATER_Y, (z + side / 2) * cell);
    this.mesh.visible = true;
  }

  boats(all) {
    const { uHull, uSail, uHulls } = this.uniforms;
    let n = 0;
    for (const b of all) {
      if (n === HULLS || !b.hw || !this.within(b.x, b.z, -b.hl)) continue;
      uHull.value[n].set(b.x, b.z, b.hw, b.hl);
      uSail.value[n++] = b.speed;
    }
    uHulls.value = n;
  }

  step(renderer, from, to) {
    const { uniforms: u } = this, { uPath, uPush } = u;
    let n = 0;
    this.tick = (this.tick + 1) % 216000;
    for (const { ax, az, bx, bz, r, deep, rate, foam } of this.held) {
      if (n >= PUSHES - 14) break;
      uPath.value[n].set(ax + (bx - ax) * from, az + (bz - az) * from, ax + (bx - ax) * to, az + (bz - az) * to);
      // held still it throbs and sends out rings; carried along it leaves a wake by itself
      const turn = Math.PI * 2 * (rate || 1.6), beat = rate ? Math.sin(this.tick * STEP * turn) + 0.4 * Math.sin(this.tick * STEP * turn * 1.73) : 1;
      uPush.value[n++].set(r, -deep * turn * turn * STEP * beat, foam, 0);
    }
    for (let i = this.hits.length - 1; i >= 0; i--) {
      const h = this.hits[i], phase = h.t * h.turn;
      h.left = Math.exp(-phase / 5);
      uPath.value[n].set(h.x, h.z, h.x, h.z);
      uPush.value[n++].set(h.r, -h.push * Math.cos(phase) * h.left, h.t < 0.12 ? h.foam : 0, 0);
      h.t += STEP;
      if (h.left < 0.04) this.hits.splice(i, 1);
    }
    u.uPushes.value = n;
    const [old, next] = this.targets;
    u.uPrev.value = old.texture;
    renderer.setRenderTarget(next);
    renderer.render(this.scene, this.camera);
    this.targets.reverse();
    this.view.uWaves.value = next.texture;
    u.uShift.value.set(0, 0);
  }

  /** Drawn once behind the loading bar, wherever he is: see Game.warmUp. */
  prime(renderer, at) {
    if (!this.able) return;
    this.place(at);
    this.step(renderer, 0, 1);
    renderer.setRenderTarget(null);
  }
}
