import * as THREE from 'three';
import { FIRE } from './plates.js';

// How a suit comes out of its element: fire, ice, smoke and so on. `cradle()` gives the materials of a suit a front that
// passes over him, with the armour behind it and plain black cloth ahead of it; `createStage()` has what the shows in
// elements.js are made of: particles, chips, rings, a curtain of fire, a light to stand in.

// For each element: `when` the front reaches a point of him (0 to 1), what is seen just behind it (`s`, how long it has
// passed), and how the armour is out of place until then. `flies`: whole pieces come, each at its own time, for this long.
const BORN = {
  shadow: { when: 'clamp(p.y * 0.48 + 0.09 * sin(atan(p.x, p.z) + p.y * 7.0) + 0.24 * (bCloud(p * 11.0) - 0.5), 0.0, 1.0)',
    move: 'transformed += normal * 0.045 * step(0.0, s) * exp(-max(s, 0.0) / 0.07) * bCloud(position * 30.0);',
    look: 'outgoingLight = mix(outgoingLight, vec3(0.012, 0.004, 0.03), exp(-s / 0.16) * 0.9) + bornGlow * (1.5 * exp(-s / 0.018) + 0.22 * exp(-s / 0.15) * bCloud(vRest * 24.0 - vec3(0.0, bornTime * 2.0, 0.0)));' },
  firestorm: { when: 'clamp(p.y * 0.5 + 0.2 * (bCloud(vec3(p.x * 16.0, p.y * 6.0, p.z * 16.0)) - 0.4), 0.0, 1.0)',
    look: `float heat = exp(-s / 0.2), coal = bCloud(vRest * 42.0 + vec3(0.0, bornTime * -0.7, 0.0));
outgoingLight = mix(outgoingLight, vec3(0.05, 0.008, 0.0), heat * 0.6) + vec3(1.3, 0.19, 0.01) * heat * (0.12 + 1.1 * coal * coal) + vec3(3.0, 1.5, 0.45) * exp(-s / 0.022);` },
  // the ice grows out from the stone in his chest, holds him, and breaks off in lumps as bornShell goes from 1 to 0
  frost: { when: 'clamp(distance(p, vec3(0.0, 1.47, 0.12)) * 0.62 + 0.2 * (bCloud(p * 15.0) - 0.45), 0.0, 1.0)',
    move: 'transformed += normal * 0.014 * bornShell * smoothstep(0.0, 0.08, s);',
    look: `if (bornShell > 0.0) {
  vec3 cell = bCell(vRest * 11.0); float fine = bCloud(vRest * 34.0);
  float on = step(1.001 - bornShell, cell.z) * smoothstep(0.0, 0.03, s), edge = smoothstep(0.10, 0.0, cell.y), hair = smoothstep(0.05, 0.0, abs(fine - 0.5)) * 0.5, facet = fract(cell.z * 7.0 + floor(fine * 4.0) * 0.27);
  vec3 ice = mix(vec3(0.015, 0.09, 0.26), vec3(0.22, 0.52, 0.82), facet * 0.5 + 0.5 * smoothstep(-0.3, 0.9, normal.y)) + vec3(0.5, 0.8, 1.0) * (edge * (0.10 + bornCrack) + hair * 0.22);
  ice += vec3(0.45, 0.75, 1.0) * pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 2.5);
  outgoingLight = mix(outgoingLight, ice, on * (0.72 + 0.2 * facet));
}
outgoingLight += vec3(0.5, 1.2, 1.9) * exp(-s / 0.03);` },
  // in slices, out of order, that jump about until they agree
  quantum: { when: 'clamp(bHash(vec3(floor(p.y * 44.0), floor(atan(p.x, p.z) * 1.6), 1.0)) * 0.55 + 0.42 * abs(p.y - 1.2), 0.0, 1.0)',
    move: 'transformed.x += (bHash(vec3(floor(position.y * 24.0), floor(bornTime * 20.0), 2.0)) - 0.5) * 0.2 * step(0.0, s) * exp(-max(s, 0.0) / 0.1); transformed.z += (bHash(vec3(floor(position.y * 24.0), floor(bornTime * 20.0), 5.0)) - 0.5) * 0.12 * step(0.0, s) * exp(-max(s, 0.0) / 0.1);',
    cut: 's < 0.22 && bHash(vec3(floor(vRest.y * 70.0), floor(bornTime * 26.0), 3.0)) > 0.25 + s / 0.25',
    look: 'outgoingLight += bornGlow * (1.5 * exp(-s / 0.05) + 0.5 * exp(-s / 0.3) * step(0.5, fract(vRest.y * 60.0 - bornTime * 3.0)));' },
  // splinters that fall in on him, round and round
  void: { flies: 0.42, when: 'clamp(p.y * 0.5, 0.0, 1.0)', from: 'piece.y * 0.68',
    move: 'float far = (1.0 - k) * (1.0 - k), turned = far * 4.6 * (piece.x > 0.5 ? 1.0 : 0.8), c = cos(turned), n = sin(turned); transformed.xz = mat2(c, n, -n, c) * (transformed.xz * (1.0 - 0.3 * far) + vec2(sin(piece.x * 6.28318), cos(piece.x * 6.28318)) * far * 2.3); transformed.y += far * 1.3 * sin(piece.x * 40.0);',
    look: 'outgoingLight = mix(outgoingLight, vec3(0.006, 0.004, 0.012), exp(-max(s, 0.0) / 0.1) * 0.8) + bornGlow * (s < 0.0 ? 0.012 + 0.16 * pow(1.0 - abs(dot(normal, normalize(vViewPosition))), 2.0) : (0.14 + 0.9 * pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 2.0)) * exp(-s / 0.07));' },
  // light that comes down over him
  celestial: { when: 'clamp(1.0 - p.y * 0.53 + 0.05 * sin(p.x * 30.0 + p.z * 22.0) * bCloud(p * 8.0), 0.0, 1.0)',
    look: 'outgoingLight = mix(outgoingLight, vec3(1.25, 0.98, 0.62), exp(-s / 0.14) * 0.85) + vec3(1.6, 1.2, 0.6) * exp(-s / 0.03);' },
  // three layers of plate, each of which hangs about him for a moment and slams shut
  omega: { flies: 0.3, when: 'clamp(p.y * 0.5, 0.0, 1.0)', from: '(piece.y < LOW ? 0.0 : piece.y < HIGH ? 0.4 : 0.8)',
    move: 'float way = piece.x * 6.28318, hung = smoothstep(0.0, 0.3, k), shut = smoothstep(0.62, 1.0, k); shut *= shut; transformed += vec3(sin(way), 0.12, cos(way)) * (1.0 - shut) * (0.30 + 0.22 * (1.0 - hung));',
    look: 'outgoingLight += bornGlow * (s < 0.0 ? 0.10 * smoothstep(-0.3, 0.0, s) + 0.7 * smoothstep(-0.2, -0.3, s) : (0.2 + 1.2 * pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 2.0)) * exp(-s / 0.07));' },
};

const TOOLS = /* glsl */`
uniform float bornAt, bornTime, bornShell, bornCrack; uniform vec3 bornGlow; varying vec3 vRest; varying float vSince;
float bHash(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float bCloud(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); vec2 o = vec2(0.0, 1.0);
  return mix(mix(mix(bHash(i), bHash(i + o.yxx), f.x), mix(bHash(i + o.xyx), bHash(i + o.yyx), f.x), f.y), mix(mix(bHash(i + o.xxy), bHash(i + o.yxy), f.x), mix(bHash(i + o.xyy), bHash(i + o.yyy), f.x), f.y), f.z); }
`;
const LUMPS = /* glsl */`// how far the nearest lump's middle is, how near the edge to the next one, and the lump's own number
vec3 bCell(vec3 p) { vec3 i = floor(p), f = fract(p); float a = 9.0, b = 9.0, who = 0.0;
  for (int x = -1; x < 2; x++) for (int y = -1; y < 2; y++) for (int z = -1; z < 2; z++) { vec3 o = vec3(x, y, z), c = i + o; float d = length(o + vec3(bHash(c), bHash(c + 17.0), bHash(c + 31.0)) - f); if (d < a) { b = a; a = d; who = bHash(c + 5.0); } else if (d < b) b = d; }
  return vec3(a, b - a, who); }
`;
const DONE = 9, THROUGH = 1.25;

/** Gives the materials of a suit its front. `set(k)`: 0 nothing on him yet, 1 all of it; then it cools by itself. */
export function cradle(id, meshes, glow) {
  const born = BORN[id];
  if (!born) return null;
  const u = { bornAt: { value: DONE }, bornTime: { value: 0 }, bornShell: { value: 0 }, bornCrack: { value: 0 }, bornGlow: { value: new THREE.Color(glow) } };
  // his layers by thirds of the pieces that there are
  let [low, high] = [0.33, 0.66];
  const order = meshes.flatMap((m) => (m.name === 'suit plate' ? [...new Set(Array.from({ length: m.geometry.attributes.piece.count }, (_, i) => m.geometry.attributes.piece.getY(i)))] : [])).sort((a, b) => a - b);
  if (order.length > 3) [low, high] = [order[Math.floor(order.length / 3)], order[Math.floor(order.length * 2 / 3)]];
  for (const m of meshes) {
    const part = m.userData.part, role = part === 'suit' ? 'plate' : /^armour/.test(m.material.name) && !/helmet|visor|cowl/.test(part) ? 'body' : /^(helmet|visor)$/.test(part) ? 'head' : null, kind = m.name.replace(/^suit |_light$/g, '');
    const metal = m.userData.real || m.material;
    if (!role || metal.userData.born) continue;
    metal.userData.born = true;
    const late = /^float/.test(kind), fire = kind === 'fire', flies = born.flies && role === 'plate';
    const own = metal.onBeforeCompile, key = metal.customProgramCacheKey();
    metal.onBeforeCompile = (s) => {
      own(s);
      Object.assign(s.uniforms, u);
      const front = `${TOOLS}float bWhen(vec3 p) { return ${born.when}; }\n`, from = late ? '0.98' : flies ? born.from.replace('LOW', low.toFixed(4)).replace('HIGH', high.toFixed(4)) : 'bWhen(position)';
      // what flies counts from when it has landed; before that it is less than nothing
      const since = flies ? `float gone = bornAt - ${from}, k = clamp(gone / ${born.flies}, 0.0, 1.0), s = gone - ${born.flies};` : `float s = bornAt - ${from};`;
      s.vertexShader = front + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\nvRest = position; { ${since} vSince = s; ${role !== 'head' && (flies || !born.flies) && !late ? `if (bornAt < ${DONE - 1}.0) { ${(born.move || '')} }` : role === 'head' && id === 'frost' ? 'transformed += normal * 0.008 * bornShell;' : ''} }`);
      const since2 = role === 'head' ? '9.0' : flies || late ? 'vSince' : 'bornAt - bWhen(vRest)';
      const cut = role === 'plate' ? `if (bornAt < ${DONE - 1}.0) { float s = ${since2}; if (s < ${flies ? (-born.flies + 0.004).toFixed(3) : '0.0'}${born.cut ? ` || (${born.cut})` : ''}) discard; }` : '';
      const look = fire ? '' : role === 'body' ? `float s = ${since2}; if (s < 0.0) outgoingLight = vec3(dot(outgoingLight, vec3(0.3, 0.5, 0.2))) * 0.22; else { ${born.flies ? '' : born.look} }` : role === 'head' && id !== 'frost' ? '' : `float s = ${since2}; ${born.look}`;
      const basic = metal.isMeshBasicMaterial; // it has neither a normal nor a place as it is seen: `look` may ask for them
      s.fragmentShader = (id === 'frost' ? front + LUMPS : front) + s.fragmentShader
        .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\n${cut}`)
        .replace('#include <opaque_fragment>', `${look && `if (bornAt < ${DONE - 1}.0) { ${basic ? 'vec3 normal = vec3(0.0, 0.0, 1.0), vViewPosition = vec3(0.0, 0.0, 1.0);' : ''} ${look} }`}\n#include <opaque_fragment>`);
    };
    metal.customProgramCacheKey = () => `born ${id}${role}${+late}${+flies} ${key}`;
    metal.needsUpdate = true;
  }
  return {
    u, held: false,
    get on() { return Math.min(1, u.bornAt.value / THROUGH); },
    set(k) { u.bornAt.value = k >= 1 && u.bornAt.value >= THROUGH ? u.bornAt.value : k * (born.flies ? 1.2 : THROUGH); },
    done() { u.bornAt.value = DONE; u.bornShell.value = 0; u.bornCrack.value = 0; },
    tick(dt) { u.bornTime.value = (u.bornTime.value + dt) % 100; const at = u.bornAt; if (!this.held && at.value >= 1.19 && at.value < DONE) { at.value += dt * 1.1; if (at.value > 3) this.done(); } },
  };
}

// ---------------- the stage
const DUST = 1500;
export const GLOW = 0, SMOKE = 1, HEX = 2, FLAKE = 3;

/** Particles of every kind in one draw: light is added, smoke covers what is behind it. */
class Dust {
  constructor() {
    this.at = new Float32Array(DUST * 3); this.tint = new Float32Array(DUST * 4); this.kind = new Float32Array(DUST * 3); this.next = 0;
    this.list = Array.from({ length: DUST }, () => ({ life: 0, v: new THREE.Vector3(), color: new THREE.Color(), to: new THREE.Vector3() }));
    const g = new THREE.BufferGeometry(), add = (name, a, n) => g.setAttribute(name, new THREE.BufferAttribute(a, n).setUsage(THREE.DynamicDrawUsage));
    add('position', this.at, 3); add('tint', this.tint, 4); add('kind', this.kind, 3);
    this.points = new THREE.Points(g, new THREE.ShaderMaterial({
      uniforms: { high: { value: 800 } }, transparent: true, depthWrite: false, toneMapped: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: 'attribute vec4 tint; attribute vec3 kind; uniform float high; varying vec4 vTint; varying vec2 vKind; void main() { vTint = tint; vKind = kind.yz; vec4 p = modelViewMatrix * vec4(position, 1.0); gl_PointSize = kind.x > 0.0 ? min(kind.x * high / max(0.2, -p.z), high * 0.6) : 0.0; gl_Position = projectionMatrix * p; if (kind.x <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); }',
      fragmentShader: `varying vec4 vTint; varying vec2 vKind;
float h(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
float c(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + 1.0), f.x), f.y); }
void main() {
  vec2 q = gl_PointCoord * 2.0 - 1.0; float d = length(q), a;
  if (vKind.x < 0.5) a = pow(max(0.0, 1.0 - d), 2.0);
  else if (vKind.x < 1.5) { float n = c(q * 1.8 + vKind.y * 31.0) * 0.65 + c(q * 4.3 + vKind.y * 17.0) * 0.35; a = smoothstep(1.0, 0.15, d + (n - 0.5) * 0.9); a *= 0.55 + 0.45 * n; }
  else if (vKind.x < 2.5) { vec2 e = abs(q); float x = max(e.x * 0.866 + e.y * 0.5, e.y); a = smoothstep(0.16, 0.05, abs(x - 0.78)); }
  else { float r = vKind.y * 6.28; vec2 w = mat2(cos(r), sin(r), -sin(r), cos(r)) * q; a = smoothstep(1.0, 0.8, abs(w.x) * 2.6 + abs(w.y)); }
  if (a < 0.004) discard;
  gl_FragColor = vTint * a;
}` }));
    this.points.frustumCulled = false; this.points.renderOrder = 3;
  }

  /** `cover`: 0 pure light, 1 hides what is behind. `pull`: how hard it is drawn to `to`. `up`: what lifts it (or lets it fall). */
  add(x, y, z, vx, vy, vz, color, { life = 0.8, size = 0.05, grow = 0, cover = 0, kind = GLOW, drag = 1.5, up = 0, pull = 0, to = null, bright = 1, spin = 0 } = {}) {
    const i = this.next; this.next = (i + 1) % DUST;
    const s = this.list[i]; Object.assign(s, { life, full: life, size, grow, cover, drag, up, pull, bright, spin });
    s.v.set(vx, vy, vz); s.color.set(color); if (to) s.to.copy(to);
    this.at[i * 3] = x; this.at[i * 3 + 1] = y; this.at[i * 3 + 2] = z; this.kind[i * 3 + 1] = kind; this.kind[i * 3 + 2] = Math.random();
  }

  update(dt, high) {
    this.points.material.uniforms.high.value = high;
    for (let i = 0; i < DUST; i++) {
      const s = this.list[i], k = i * 3, { at, tint, kind } = this;
      if (s.life <= 0) { kind[k] = 0; continue; }
      s.life -= dt; s.v.multiplyScalar(Math.exp(-s.drag * dt)); s.v.y += s.up * dt;
      if (s.pull) {
        const x = s.to.x - at[k], y = s.to.y - at[k + 1], z = s.to.z - at[k + 2], n = Math.hypot(x, y, z) || 1;
        s.v.x += (x / n * s.pull + z / n * s.spin) * dt; s.v.y += y / n * s.pull * dt; s.v.z += (z / n * s.pull - x / n * s.spin) * dt;
        if (n < 0.07) s.life = 0;
      }
      at[k] += s.v.x * dt; at[k + 1] += s.v.y * dt; at[k + 2] += s.v.z * dt;
      if (at[k + 1] < 0.31 && s.v.y < 0 && Math.hypot(at[k], at[k + 2]) < 0.85) { at[k + 1] = 0.31; s.v.y *= -0.3; }
      const old = 1 - Math.max(0, s.life) / s.full, a = Math.min(1, old * 8) * (1 - old) ** (s.cover ? 0.8 : 1.2) * s.bright;
      kind[k] = s.size + s.grow * old * s.full;
      tint[i * 4] = s.color.r * a; tint[i * 4 + 1] = s.color.g * a; tint[i * 4 + 2] = s.color.b * a; tint[i * 4 + 3] = s.cover * a;
    }
    for (const a of Object.values(this.points.geometry.attributes)) a.needsUpdate = true;
  }
}

/** Lumps of stuff that fly: `n` of them, drawn in one go. A show moves `list` itself, or has them fall. */
function chips(n, geometry, material) {
  const mesh = new THREE.InstancedMesh(geometry, material, n), o = new THREE.Object3D();
  mesh.frustumCulled = false;
  const list = Array.from({ length: n }, () => ({ at: new THREE.Vector3(), v: new THREE.Vector3(), turn: new THREE.Euler(Math.random() * 6, Math.random() * 6, Math.random() * 6), spin: new THREE.Vector3().randomDirection().multiplyScalar(4 + Math.random() * 6), size: new THREE.Vector3(), k: 0 }));
  return {
    mesh, list,
    fall(dt) { for (const c of list) if (c.k > 0) { c.v.y -= 6.5 * dt; c.at.addScaledVector(c.v, dt); c.turn.x += c.spin.x * dt; c.turn.y += c.spin.y * dt; const floor = Math.hypot(c.at.x, c.at.z) < 0.85 ? 0.3 : 0.02; if (c.at.y < floor) { c.at.y = floor; c.v.multiplyScalar(0.4); c.v.y = Math.abs(c.v.y) * 0.5; c.spin.multiplyScalar(0.5); } } },
    draw() { mesh.visible = false; list.forEach((c, i) => { o.position.copy(c.at); o.rotation.copy(c.turn); o.scale.copy(c.size).multiplyScalar(Math.max(c.k, 1e-4)); o.updateMatrix(); mesh.setMatrixAt(i, o.matrix); if (c.k > 0) mesh.visible = true; }); mesh.instanceMatrix.needsUpdate = true; },
  };
}

const shine = (color, k = 1, more) => new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k), transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, ...more });
export const TOP = 0.29; // the platform's: his soles are on it

/** What a show has to work with. */
export function createStage(suit, glow) {
  const props = new THREE.Group(), dust = new Dust(), add = (o) => { props.add(o); return o; };
  add(dust.points);
  const time = { value: 0 }, lists = [], waves = [];
  return {
    props, dust, time, add, shine,
    chips(n, geometry, material) { const c = chips(n, geometry, material); add(c.mesh); lists.push(c); return c; },
    /** A flat ring, as bright at each distance from its middle as `how` says. */
    glowing(g, how) { const p = g.attributes.position, c = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) c.fill(how(Math.hypot(p.getX(i), p.getY(i))), i * 3, i * 3 + 3); return g.setAttribute('color', new THREE.BufferAttribute(c, 3)); },
    /** A ring that runs out over the floor, or stands in the air, from the moment `late`. */
    wave(late, big, { y = TOP + 0.02, color = glow, k = 1.8, last = 0.75, wide = 0.16, tilt = 0 } = {}) {
      const g = this.glowing(new THREE.RingGeometry(1 - wide, 1, 96, 6), (r) => { const d = (r - 1 + wide) / wide; return d > 0.95 ? 0 : d ** 4 * 2; }); // brightest just within its edge
      const m = add(new THREE.Mesh(g.rotateX(-Math.PI / 2 + tilt), shine(color, k, { vertexColors: true, toneMapped: false }))); m.visible = false; m.position.y = y; waves.push({ m, late, big, last }); return m; },
    /** Fire standing in a ring round him: turned with `burn(radius, height, on)`. */
    fire(tongues = 1) {
      const u = { uTime: time, on: { value: 0 } }, g = new THREE.CylinderGeometry(1, 1, 1, 64, 1, true).translate(0, 0.5, 0);
      const m = add(new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false, side: THREE.DoubleSide,
        vertexShader: `varying vec3 vFire; void main() { vFire = vec3(uv.x * ${tongues.toFixed(2)}, uv.y, 0.37); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: `uniform float uTime, on; varying vec3 vFire;\n${FIRE}\nvoid main() { vec4 c = flames(vFire, uTime, on); c.a *= smoothstep(0.0, 0.10, vFire.y); c.rgb *= 0.5 + 0.5 * smoothstep(0.0, 0.3, vFire.y); if (c.a < 0.01) discard; gl_FragColor = c;\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}` })));
      m.visible = false; m.position.y = TOP; m.renderOrder = 2; m.frustumCulled = false;
      return { mesh: m, burn(r, high, on) { m.visible = on > 0.01; m.scale.set(r, high, r); u.on.value = on; } };
    },
    /** A column of light from above. */
    beam(color, r) {
      const u = { on: { value: 0 }, low: { value: 0 }, color: { value: new THREE.Color(color) }, uTime: time };
      const m = add(new THREE.Mesh(new THREE.CylinderGeometry(r * 0.8, r, 6, 48, 1, true).translate(0, 3, 0), new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
        vertexShader: 'varying vec3 vN, vP; varying vec2 vU; void main() { vU = uv; vec4 p = modelViewMatrix * vec4(position, 1.0); vP = p.xyz; vN = normalMatrix * normal; gl_Position = projectionMatrix * p; }',
        fragmentShader: 'uniform vec3 color; uniform float on, low, uTime; varying vec3 vN, vP; varying vec2 vU; void main() { float n = abs(dot(normalize(vN), normalize(vP))), ray = 0.6 + 0.4 * sin(vU.x * 90.0 + uTime * 0.7) * sin(vU.x * 37.0 - uTime * 0.4); gl_FragColor = vec4(color * on * ray * smoothstep(0.0, 0.9, n) * smoothstep(low, low + 0.06, vU.y) * (1.0 - 0.75 * vU.y), 1.0); }' })));
      m.visible = false; m.position.y = TOP; m.frustumCulled = false;
      return { set(on, low = 0) { m.visible = on > 0.005; u.on.value = on; u.low.value = low; } };
    },
    /** A bubble of light, bright along its outline. */
    dome(color) {
      const u = { on: { value: 0 }, color: { value: new THREE.Color(color) } };
      const m = add(new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
        vertexShader: 'varying vec3 vN, vP; void main() { vec4 p = modelViewMatrix * vec4(position, 1.0); vP = p.xyz; vN = normalMatrix * normal; gl_Position = projectionMatrix * p; }',
        fragmentShader: 'uniform vec3 color; uniform float on; varying vec3 vN, vP; void main() { float e = 1.0 - abs(dot(normalize(vN), normalize(vP))); gl_FragColor = vec4(color * on * (pow(e, 4.0) * 1.3 + 0.05), 1.0); }' })));
      m.visible = false; m.frustumCulled = false;
      return { mesh: m, set(r, on) { m.visible = on > 0.005; m.scale.setScalar(Math.max(r, 0.001)); u.on.value = on; } };
    },
    /** Ghosts of him, `n` of them, each with `shift` from where he is (metres) and how `much` it shows. */
    copies(n) {
      const meshes = []; suit.root.traverse((o) => { if (o.isSkinnedMesh && !/^(hair|skin|hood|cowl)/.test(o.name) && (/_light$/.test(o.name) || o.name.startsWith('helmet')) && !(o.name.startsWith('plates'))) meshes.push(o); });
      const list = Array.from({ length: n }, () => {
        const u = { color: { value: new THREE.Color(glow) }, much: { value: 0 }, shift: { value: new THREE.Vector3() }, uTime: time };
        const material = new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
          vertexShader: `uniform vec3 shift; varying float vRim, vY;
#include <common>
#include <skinning_pars_vertex>
void main() {
#include <beginnormal_vertex>
#include <skinbase_vertex>
#include <skinnormal_vertex>
#include <begin_vertex>
#include <skinning_vertex>
vec4 at = modelViewMatrix * vec4(transformed, 1.0) + viewMatrix * vec4(shift, 0.0); vY = position.y;
vRim = pow(1.0 - abs(dot(normalize(normalMatrix * objectNormal), normalize(-at.xyz))), 1.8);
gl_Position = projectionMatrix * at;
}`,
          fragmentShader: 'uniform vec3 color; uniform float much, uTime; varying float vRim, vY; void main() { gl_FragColor = vec4(color * (vRim * 0.75 + 0.05) * (0.55 + 0.45 * step(0.35, fract(vY * 46.0 - uTime * 2.0))) * much, 1.0); }' });
        const own = meshes.map((m) => { const c = new THREE.SkinnedMesh(m.geometry, material); c.bind(m.skeleton, m.bindMatrix); c.frustumCulled = false; c.visible = false; m.parent.add(c); return c; });
        return { shift: u.shift.value, set much(v) { u.much.value = v; for (const c of own) c.visible = v > 0.01; }, drop(keep) { for (const c of own) c.removeFromParent(); if (!keep) material.dispose(); }, root: own };
      });
      lists.push({ drop: (keep) => list.forEach((c) => c.drop(keep)) });
      return list;
    },
    update(t, dt, high) {
      time.value = t;
      dust.update(dt, high);
      for (const l of lists) l.draw?.();
      for (const { m, late, big, last } of waves) { const x = (t - late) / last; m.visible = x > 0 && x < 1; m.scale.setScalar(0.1 + big * (1 - (1 - x) ** 2)); m.material.opacity = Math.max(0, 1 - x) ** 1.4; }
    },
    /** `keep`: the materials are let go without being disposed of, so that their shaders stay with the graphics card for the next time. */
    dispose(keep) { for (const l of lists) l.drop?.(keep); props.traverse((o) => { o.geometry?.dispose(); if (!keep) o.material?.dispose(); o.dispose?.(); }); },
  };
}
