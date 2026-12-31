import * as THREE from 'three';
import { rand } from '../core/util.js';
import { bodied } from './glow.js';

const _c = new THREE.Color();
const _v = new THREE.Vector3();
const _w = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
const CHUNKS = 90; // pieces of road and wall in the air or lying about at once
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3();

/** A lumpy round puff, so smoke does not look like a row of discs. */
function puffTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  let seed = 7;
  const next = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 26; i++) {
    const a = next() * Math.PI * 2, d = next() * 30, r = 14 + next() * 22;
    const x = 64 + Math.cos(a) * d, y = 64 + Math.sin(a) * d;
    const blob = g.createRadialGradient(x, y, 0, x, y, r);
    blob.addColorStop(0, 'rgba(255,255,255,0.42)');
    blob.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = blob;
    g.fillRect(0, 0, 128, 128);
  }
  return new THREE.CanvasTexture(c);
}

/**
 * Puffs that swell and fade. Blended over the scene, so unlike the sparks they can be darker than it.
 * One given `heat` starts as fire, from white-hot (1) through orange to a dull red, and cools to its tint.
 */
class Smoke {
  constructor(scene, N = 2600, near = [1.5, 6]) {
    this.N = N; this.cursor = 0;
    const array = (k) => new Float32Array(N * k);
    this.pos = array(3); this.vel = array(3); this.tint = array(3); this.lift = array(1); this.size = array(1); this.alpha = array(1); this.spin = array(1);
    this.age = array(1); this.life = array(1); this.from = array(1); this.to = array(1); this.opacity = array(1);
    this.heat = array(1); this.hot = array(1); this.cool = array(1); this.floor = array(1);
    const geo = new THREE.BufferGeometry();
    for (const [name, k] of [['position', 3], ['tint', 3], ['size', 1], ['alpha', 1], ['spin', 1], ['heat', 1], ['floor', 1]]) {
      geo.setAttribute(name, new THREE.BufferAttribute(name === 'position' ? this.pos : this[name], k).setUsage(THREE.DynamicDrawUsage));
    }
    this.material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { uScale: { value: 400 }, uMap: { value: puffTexture() }, uNear: { value: new THREE.Vector2(...near) } },
      vertexShader: /* glsl */`
        attribute float size; attribute float alpha; attribute vec3 tint; attribute float spin; attribute float heat; attribute float floor;
        uniform float uScale; uniform vec2 uNear;
        varying vec3 vTint; varying float vA; varying float vSpin; varying float vHeat; varying vec2 vFoot;
        void main(){
          vTint = tint; vA = alpha; vSpin = spin; vHeat = heat;
          // how high its middle is over the road or water and how much of that one step down the puff
          // loses, to thin it out there: the ground would cut it off in a straight line
          vFoot = vec2(position.y - floor, size * viewMatrix[1][1]);
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          // fade out rather than fill the screen when the camera is right inside a puff
          vA *= smoothstep(uNear.x, uNear.y, -mv.z);
          gl_PointSize = alpha > 0.0 ? size * uScale / max(1.0, -mv.z) : 0.0;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */`
        uniform sampler2D uMap;
        varying vec3 vTint; varying float vA; varying float vSpin; varying float vHeat; varying vec2 vFoot;
        void main(){
          vec2 c = gl_PointCoord - 0.5;
          float s = sin(vSpin), k = cos(vSpin);
          float lump = texture2D(uMap, mat2(k, -s, s, k) * c + 0.5).a, a = lump * vA * smoothstep(0.0, max(0.7, 0.34 * vFoot.y), vFoot.x - c.y * vFoot.y);
          if (a < 0.01) discard;
          vec3 rgb = vTint;
          if (vHeat > 0.0) {
            // hottest where the puff is thickest, so that it cools from its ragged edge inwards
            float h = clamp(vHeat * (0.55 + 0.75 * lump), 0.0, 1.0);
            vec3 fire = mix(vec3(0.3, 0.022, 0.002), mix(vec3(1.35, 0.25, 0.016), vec3(2.7, 1.05, 0.16), smoothstep(0.55, 1.0, h)), smoothstep(0.16, 0.62, h));
            rgb = mix(vTint, fire, smoothstep(0.05, 0.3, h));
          }
          gl_FragColor = vec4(rgb, a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.points = new THREE.Points(geo, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = -1; // drawn first, so fire and sparks glow through it
    scene.add(this.points);
    this.active = false;
  }

  /** `tint` is a grey level or a colour; `lift` is how fast it rises (negative falls). */
  puff(p, vx, vy, vz, tint, life, from, to, opacity = 0.5, lift = 0.8, heat = 0, cool = 1.6) {
    const i = this.cursor; this.cursor = (this.cursor + 1) % this.N;
    this.pos.set([p.x, p.y, p.z], i * 3);
    this.vel[i * 3] = vx; this.vel[i * 3 + 1] = vy; this.vel[i * 3 + 2] = vz;
    if (typeof tint === 'number') this.tint.fill(tint, i * 3, i * 3 + 3); else this.tint.set([tint.r, tint.g, tint.b], i * 3);
    this.lift[i] = lift; this.life[i] = life; this.age[i] = 0; this.from[i] = from; this.to[i] = to;
    this.opacity[i] = opacity; this.spin[i] = Math.random() * 6.28; this.size[i] = from; this.alpha[i] = opacity;
    this.heat[i] = this.hot[i] = heat; this.cool[i] = cool;
    this.floor[i] = p.y < -0.3 ? -1.2 : 0; // only over water does anything start so low
    this.active = true;
  }

  update(dt) {
    if (!this.active) return;
    let alive = false;
    const k = Math.exp(-1.6 * dt);
    for (let i = 0; i < this.N; i++) {
      if (this.alpha[i] <= 0) continue;
      this.age[i] += dt;
      const t = this.age[i] / this.life[i];
      if (t >= 1) { this.alpha[i] = 0; continue; }
      alive = true;
      const i3 = i * 3;
      this.vel[i3] *= k; this.vel[i3 + 1] = this.vel[i3 + 1] * k + this.lift[i] * dt; this.vel[i3 + 2] *= k;
      this.pos[i3] += this.vel[i3] * dt; this.pos[i3 + 1] += this.vel[i3 + 1] * dt; this.pos[i3 + 2] += this.vel[i3 + 2] * dt;
      this.size[i] = this.from[i] + (this.to[i] - this.from[i]) * Math.sqrt(t);
      this.alpha[i] = this.opacity[i] * Math.min(1, (1 - t) * 1.6);
      if (this.hot[i]) this.heat[i] = Math.max(0, this.hot[i] * (1 - t * this.cool[i]));
    }
    this.active = alive;
    const a = this.points.geometry.attributes;
    for (const n of ['position', 'tint', 'size', 'alpha', 'spin', 'heat', 'floor']) a[n].needsUpdate = true;
  }

  clear() {
    this.alpha.fill(0);
    this.points.geometry.attributes.alpha.needsUpdate = true;
  }
}

/** Pooled additive particle system plus explosion flashes. */
export class FX {
  constructor(scene) {
    this.scene = scene;
    const N = (this.N = 6000);
    this.pos = new Float32Array(N * 3);
    this.vel = new Float32Array(N * 3);
    this.col = new Float32Array(N * 3);
    this.life = new Float32Array(N);
    this.max = new Float32Array(N).fill(1);
    this.size = new Float32Array(N);
    this.alpha = new Float32Array(N);
    this.drag = new Float32Array(N);
    this.grav = new Float32Array(N);
    this.cursor = 0;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    geo.setAttribute('size', new THREE.BufferAttribute(this.size, 1));
    geo.setAttribute('alpha', new THREE.BufferAttribute(this.alpha, 1));
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uScale: { value: 400 } },
      vertexShader: /* glsl */`
        attribute float size; attribute float alpha; attribute vec3 color;
        uniform float uScale;
        varying vec3 vCol; varying float vA;
        void main(){
          vCol = color;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vA = alpha * smoothstep(0.8, 3.0, -mv.z); // one that drifts past the eye would be a great white ball
          gl_PointSize = alpha > 0.0 ? size * uScale / max(1.0, -mv.z) : 0.0;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */`
        varying vec3 vCol; varying float vA;
        void main(){
          vec2 c = gl_PointCoord - 0.5;
          float d = dot(c, c) * 4.0;
          float a = smoothstep(1.0, 0.0, d) * vA;
          if (a < 0.01) discard;
          gl_FragColor = vec4(vCol * a, a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.material = mat;
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    scene.add(this.points);

    this.flash = new THREE.PointLight(0xffaa55, 0, 160, 1.6);
    scene.add(this.flash);
    this.flashI = 0;

    this.shocks = [];
    const sg = new THREE.SphereGeometry(1, 16, 12);
    for (let i = 0; i < 10; i++) {
      const m = new THREE.Mesh(sg, bodied(new THREE.MeshBasicMaterial({ color: 0xffb066, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }), 'shell', 1.6));
      m.visible = false;
      scene.add(m);
      this.shocks.push({ mesh: m, t: 1, dur: 0.5, size: 10 });
    }
    this.shockIdx = 0;

    this.smoke = new Smoke(scene, 3600);
    // flat rings that race outwards when a blast touches the ground, or as he breaks into a boost
    this.rings = [];
    const rg = new THREE.RingGeometry(0.62, 1, 48, 3).rotateX(-Math.PI / 2);
    const tone = rg.attributes.position, shade = new Float32Array(tone.count * 3); // soft inside, sharp at the front
    for (let i = 0; i < tone.count; i++) shade.fill([0, 0.22, 1, 0][Math.round((Math.hypot(tone.getX(i), tone.getZ(i)) - 0.62) / 0.1267)], i * 3, i * 3 + 3);
    rg.setAttribute('color', new THREE.BufferAttribute(shade, 3));
    for (let i = 0; i < 6; i++) {
      const m = new THREE.Mesh(rg, new THREE.MeshBasicMaterial({ color: 0xffc58a, vertexColors: true, side: THREE.DoubleSide, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
      m.visible = false;
      scene.add(m);
      this.rings.push({ mesh: m, t: 1, size: 10, dur: 0.45, drift: new THREE.Vector3() });
    }
    this.ringIdx = 0;

    // broken road and wall, thrown up by what hits hard: they fall, bounce and shrink away
    this.chunks = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(0.5, 0), new THREE.MeshStandardMaterial({ color: 0x4a4540, roughness: 1, flatShading: true }), CHUNKS);
    this.chunks.frustumCulled = false; this.chunks.visible = false;
    scene.add(this.chunks);
    this.rubbles = Array.from({ length: CHUNKS }, () => ({ t: 1, life: 0, p: new THREE.Vector3(), v: new THREE.Vector3(), turn: new THREE.Vector3(), size: 0, floor: 0 }));
    this.chunkIdx = 0;

    // blood: its own puffs (they show even right in front of the camera) and pools that spread on the ground
    this.gore = new Smoke(scene, 900, [0.3, 1]);
    this.pools = [];
    const disc = new THREE.CircleGeometry(1, 26);
    const edge = disc.attributes.position;
    for (let i = 1; i < edge.count; i++) {
      const wobble = 0.75 + 0.25 * Math.abs(Math.sin(i * 2.7) * Math.cos(i * 1.3));
      edge.setXY(i, edge.getX(i) * wobble, edge.getY(i) * wobble);
    }
    disc.rotateX(-Math.PI / 2);
    for (let i = 0; i < 40; i++) {
      const m = new THREE.Mesh(disc, new THREE.MeshStandardMaterial({ color: 0x3d0204, roughness: 0.22, transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 }));
      m.visible = false;
      scene.add(m);
      this.pools.push({ mesh: m, t: 0, size: 1 });
    }
    this.poolIdx = 0;
  }

  /** A burst of blood from p, thrown the way the shot was going, and a pool where the body will lie. */
  blood(p, dir, ground = 0) {
    const dark = _c.setRGB(0.2, 0.002, 0.002);
    for (let i = 0; i < 7; i++) {
      this.gore.puff(p, dir.x * rand(0.5, 3) + rand(-1, 1), rand(-0.4, 1.4), dir.z * rand(0.5, 3) + rand(-1, 1), dark, rand(0.35, 0.65), 0.15, rand(0.55, 0.95), 0.85, -2);
    }
    dark.setRGB(0.28, 0, 0);
    for (let i = 0; i < 30; i++) {
      this.gore.puff(p, dir.x * rand(1, 7) + rand(-2, 2), rand(-0.5, 4.5), dir.z * rand(1, 7) + rand(-2, 2), dark, rand(0.5, 0.9), rand(0.08, 0.17), 0.12, 1, -13);
    }
    const pool = this.pools[this.poolIdx]; this.poolIdx = (this.poolIdx + 1) % this.pools.length;
    // a little way behind where they stood: that is where they fall
    pool.mesh.position.set(p.x + dir.x * 0.7, ground + 0.03, p.z + dir.z * 0.7);
    pool.mesh.rotation.y = Math.random() * 6.28;
    pool.t = 0; pool.size = rand(0.6, 0.95); pool.mesh.visible = true;
  }

  setScale(h) {
    this.material.uniforms.uScale.value = h * 0.45;
    this.smoke.material.uniforms.uScale.value = this.gore.material.uniforms.uScale.value = h * 0.9;
  }

  emit(x, y, z, vx, vy, vz, color, life, size, drag = 1, grav = 0) {
    const i = this.cursor; this.cursor = (this.cursor + 1) % this.N;
    const i3 = i * 3;
    this.pos[i3] = x; this.pos[i3 + 1] = y; this.pos[i3 + 2] = z;
    this.vel[i3] = vx; this.vel[i3 + 1] = vy; this.vel[i3 + 2] = vz;
    this.col[i3] = color.r; this.col[i3 + 1] = color.g; this.col[i3 + 2] = color.b;
    this.life[i] = life; this.max[i] = life; this.size[i] = size; this.drag[i] = drag; this.grav[i] = grav;
    this.alpha[i] = 1;
    this.active = this.fresh = true;
  }

  /** A ring racing outwards from p, lying square to `axis`, and carried along with `drift`. */
  ring(p, size, color, dur = 0.45, axis = UP, drift = null) {
    const r = this.rings[this.ringIdx]; this.ringIdx = (this.ringIdx + 1) % this.rings.length;
    r.mesh.position.copy(p); r.mesh.quaternion.setFromUnitVectors(UP, axis);
    r.mesh.material.color.copy(color);
    if (drift) r.drift.copy(drift).multiplyScalar(0.55); else r.drift.set(0, 0, 0);
    r.t = 0; r.size = size; r.dur = dur; r.mesh.visible = true;
  }

  /** `n` pieces broken out of the ground at p, which lies at p.y, and flung up at up to `speed`. */
  rubble(p, n, speed, size = 0.5) {
    for (let i = 0; i < n; i++) {
      const c = this.rubbles[this.chunkIdx]; this.chunkIdx = (this.chunkIdx + 1) % CHUNKS;
      const a = Math.random() * 6.283, out = rand(0.2, 0.75) * speed;
      c.p.set(p.x + Math.cos(a) * rand(0.3, 1.6), p.y + 0.1, p.z + Math.sin(a) * rand(0.3, 1.6));
      c.v.set(Math.cos(a) * out, rand(0.45, 1) * speed, Math.sin(a) * out);
      c.turn.set(rand(-9, 9), rand(-9, 9), rand(-9, 9));
      c.size = size * rand(0.25, 1); c.floor = p.y; c.t = 0; c.life = rand(1.6, 2.8);
    }
    this.chunks.visible = true;
  }

  dropRubble(dt) {
    if (!this.chunks.visible) return;
    let n = 0;
    for (const c of this.rubbles) {
      c.t += dt;
      if (c.t >= c.life) continue;
      c.v.y -= 24 * dt;
      c.p.addScaledVector(c.v, dt);
      const low = c.floor + c.size * 0.3;
      if (c.p.y < low && c.v.y < 0) { c.p.y = low; c.v.y *= -0.32; c.v.x *= 0.55; c.v.z *= 0.55; c.turn.multiplyScalar(0.45); if (c.v.y < 1) c.v.y = 0; }
      _q.setFromEuler(_e.set(c.turn.x * c.t, c.turn.y * c.t, c.turn.z * c.t));
      this.chunks.setMatrixAt(n++, _m.compose(c.p, _q, _s.set(1, 0.7, 0.85).multiplyScalar(c.size * Math.min(1, (c.life - c.t) * 3))));
    }
    this.chunks.count = n;
    this.chunks.visible = n > 0;
    this.chunks.instanceMatrix.needsUpdate = true;
  }

  burst(p, color, count, speed, life, size, grav = 0) {
    for (let k = 0; k < count; k++) {
      const u = Math.random() * 2 - 1, th = Math.random() * Math.PI * 2, r = Math.sqrt(1 - u * u);
      const s = speed * (0.3 + Math.random() * 0.7);
      this.emit(p.x, p.y, p.z, r * Math.cos(th) * s, u * s, r * Math.sin(th) * s, color, life * (0.5 + Math.random() * 0.5), size * (0.6 + Math.random() * 0.6), 2.5, grav);
    }
  }

  sparks(p, color, n = 10) {
    this.burst(p, color, n, 30, 0.35, 0.5, 20);
  }

  explosion(p, scale = 1) {
    // white-hot heart, then a fireball that rolls outwards
    _c.setRGB(7, 5.5, 3.5);
    this.emit(p.x, p.y, p.z, 0, 0, 0, _c, 0.14, 13 * scale, 0);
    _c.setRGB(2.4, 0.75, 0.12);
    this.burst(p, _c, Math.round(40 * scale), 15 * scale, 0.85, 4.8 * scale);
    _c.setRGB(3, 2.4, 1.2);
    this.burst(p, _c, Math.round(20 * scale), 9 * scale, 0.45, 3.6 * scale);
    // flung embers that fall
    _c.setRGB(3, 1.3, 0.35);
    this.burst(p, _c, Math.round(55 * scale), 62 * scale, 1.3, 0.55, 26);
    // dark smoke that keeps rising after the fire has gone
    for (let i = 0; i < Math.round(16 * scale); i++) {
      _v.set(Math.random() - 0.5, Math.random() - 0.3, Math.random() - 0.5);
      this.smoke.puff(_w.copy(p).addScaledVector(_v, 2.5 * scale), _v.x * 14 * scale, _v.y * 9 * scale + 2.5, _v.z * 14 * scale,
        0.03 + Math.random() * 0.14, 1.6 + Math.random() * 1.6, 2 * scale, (5 + Math.random() * 4) * scale, 0.65);
    }
    const s = this.shocks[this.shockIdx]; this.shockIdx = (this.shockIdx + 1) % this.shocks.length;
    s.mesh.position.copy(p); s.t = 0; s.dur = 0.28; s.size = 6 * scale; s.mesh.visible = true;
    if (p.y < 4 * scale) {
      this.ring(_w.set(p.x, p.y + 0.15, p.z), 13 * scale, _c.set(0xffc58a));
      if (p.y > 0 && p.y < 2.5 && !this.wet?.(p)) this.rubble(_w.set(p.x, 0, p.z), Math.round(7 * scale), 13);
    }
    this.flash.position.copy(p);
    this.flashI = Math.max(this.flashI, 60 * scale);
  }

  /** Water thrown up from (x, z): 0.1 for a bolt, 1 for a missile, which sends up a white column. */
  splash(x, z, power) {
    const s = Math.sqrt(power);
    for (let i = 0, n = Math.round(6 + 80 * power); i < n; i++) { // the crown: drops flung out that fall back
      const a = Math.random() * 6.283, out = rand(0.6, 5) * s, up = rand(3, 13) * s;
      _w.set(x + Math.cos(a) * 0.9 * power, -1.15, z + Math.sin(a) * 0.9 * power);
      this.smoke.puff(_w, Math.cos(a) * out, up, Math.sin(a) * out, rand(0.8, 1), 0.3 + 1.1 * s * Math.random(), 0.05 + 0.07 * s, 0.1 + 0.3 * s, 0.7, -13);
    }
    for (let i = 0, n = Math.round(26 * power); i < n; i++) { // the column, and the mist that hangs after it
      const a = Math.random() * 6.283, r = Math.random() * 0.9 * s, up = rand(8, 34) * s;
      _w.set(x + Math.cos(a) * r, -1.1, z + Math.sin(a) * r);
      this.smoke.puff(_w, Math.cos(a) * r * 1.4, up, Math.sin(a) * r * 1.4, rand(0.82, 1), rand(1, 2) * s, 0.8 * s, rand(1.8, 3.8) * s, 0.55, -11);
    }
  }

  /** Burning fuel: lumps of fire that roll outwards and up, darken, and climb away as smoke. `dense` thins it out. */
  fireball(p, scale = 1, dense = 1) {
    _c.setRGB(3.4, 2.1, 1);
    this.emit(p.x, p.y + 0.5, p.z, 0, 0, 0, _c, 0.09, 9 * scale, 0);
    const n = Math.round(48 * dense);
    for (let i = 0; i < n; i++) {
      // the first are the ball itself, the rest a skirt thrown out low along the ground
      const a = Math.random() * 6.283, low = i % 4 === 0, v = (low ? rand(5, 10) : rand(0.5, 5)) * scale;
      const up = low ? rand(0.3, 2) : rand(2, 12) * scale;
      _w.set(p.x + Math.cos(a) * 0.9 * scale, p.y + rand(-0.2, 1.4) * scale, p.z + Math.sin(a) * 0.9 * scale);
      this.smoke.puff(_w, Math.cos(a) * v, up, Math.sin(a) * v, rand(0.012, 0.035), rand(0.8, 1.7), rand(1, 1.7) * scale, rand(3.4, 5.4) * scale, 0.95, rand(2, 6), rand(0.8, 1.1), rand(1.3, 2.2));
    }
    // thick black smoke that hangs about once the flash is over
    for (let i = 0; i < Math.round(12 * dense); i++) {
      const a = Math.random() * 6.283, v = rand(1, 6) * scale;
      this.smoke.puff(p, Math.cos(a) * v, rand(4, 12) * scale, Math.sin(a) * v, rand(0.02, 0.07), rand(2.2, 3.8), 1.2 * scale, rand(4.5, 7.5) * scale, 0.6, rand(1.5, 3));
    }
    // white-hot scraps flung far enough to streak
    for (let i = 0; i < Math.round(60 * dense); i++) {
      const a = Math.random() * 6.283, up = rand(0.1, 1), v = rand(14, 44) * scale;
      _c.setRGB(2.6, rand(0.5, 1.1), 0.08);
      this.emit(p.x, p.y + 0.4, p.z, Math.cos(a) * v * (1 - up * 0.5), up * v * 0.8, Math.sin(a) * v * (1 - up * 0.5), _c, rand(0.5, 1.5), rand(0.1, 0.26), 1.1, 24);
    }
    const s = this.shocks[this.shockIdx]; this.shockIdx = (this.shockIdx + 1) % this.shocks.length;
    s.mesh.position.copy(p); s.t = 0.05; s.dur = 0.2; s.size = 5 * scale; s.mesh.visible = true;
    // dust driven out along the road
    for (let i = 0; i < Math.round(20 * dense); i++) {
      const a = (i / 20 / dense) * 6.283, v = rand(13, 20) * scale;
      _w.set(p.x + Math.cos(a) * 1.5 * scale, p.y - 0.4, p.z + Math.sin(a) * 1.5 * scale);
      this.smoke.puff(_w, Math.cos(a) * v, rand(0.2, 1.2), Math.sin(a) * v, rand(0.16, 0.3), rand(0.6, 1.1), 0.8 * scale, rand(2.4, 3.6) * scale, 0.32, 0.4);
    }
    this.flash.position.copy(p); this.flash.position.y += 2.5;
    this.flashI = Math.max(this.flashI, 26 * scale);
  }

  /** A small steady light where something burns. The one lamp is shared, so a blast takes it over. */
  glowAt(p, strength) {
    if (this.flashI > strength) return;
    this.flash.position.copy(p);
    this.flashI = strength;
  }

  /** Moves the sparks. With none about there is nothing to work out, send or draw. */
  drift(dt) {
    let alive = false;
    for (let i = 0; i < this.N; i++) {
      if (this.alpha[i] <= 0) continue;
      this.life[i] -= dt;
      if (this.life[i] <= 0) { this.alpha[i] = 0; continue; }
      alive = true;
      const i3 = i * 3;
      const k = Math.exp(-this.drag[i] * dt);
      this.vel[i3] *= k; this.vel[i3 + 1] = this.vel[i3 + 1] * k - this.grav[i] * dt; this.vel[i3 + 2] *= k;
      this.pos[i3] += this.vel[i3] * dt; this.pos[i3 + 1] += this.vel[i3 + 1] * dt; this.pos[i3 + 2] += this.vel[i3 + 2] * dt;
      this.alpha[i] = this.life[i] / this.max[i];
    }
    const a = this.points.geometry.attributes;
    a.position.needsUpdate = a.alpha.needsUpdate = true;
    if (this.fresh) a.color.needsUpdate = a.size.needsUpdate = true; // these only change with a new one
    this.fresh = false;
    this.active = this.points.visible = alive;
  }

  update(dt) {
    if (this.active) this.drift(dt);
    this.dropRubble(dt);

    this.flashI *= Math.exp(-dt * 7);
    this.flash.intensity = this.flashI * 40;
    for (const s of this.shocks) {
      if (!s.mesh.visible) continue;
      s.t += dt;
      const k = s.t / s.dur;
      if (k >= 1) { s.mesh.visible = false; continue; }
      s.mesh.scale.setScalar(s.size * (0.3 + k));
      s.mesh.material.opacity = (1 - k) * 0.55;
    }
    for (const r of this.rings) {
      if (!r.mesh.visible) continue;
      r.t += dt;
      const k = r.t / r.dur;
      if (k >= 1) { r.mesh.visible = false; continue; }
      r.mesh.position.addScaledVector(r.drift, dt);
      r.mesh.scale.setScalar(r.size * Math.sqrt(k));
      r.mesh.material.opacity = (1 - k) * 0.8;
    }
    this.smoke.update(dt);
    this.gore.update(dt);
    for (const pool of this.pools) {
      if (!pool.mesh.visible) continue;
      pool.t += dt;
      if (pool.t > 45) { pool.mesh.visible = false; continue; }
      pool.mesh.scale.setScalar(pool.size * (0.2 + 0.8 * Math.min(1, pool.t / 3)));
      pool.mesh.material.opacity = 0.9 * Math.min(1, pool.t * 4, (45 - pool.t) / 8);
    }
  }

  clear() {
    this.alpha.fill(0);
    this.flashI = 0;
    for (const s of this.shocks) s.mesh.visible = false;
    for (const r of this.rings) r.mesh.visible = false;
    for (const c of this.rubbles) c.t = c.life;
    this.chunks.visible = false;
    this.points.geometry.attributes.alpha.needsUpdate = true;
    this.smoke.clear();
    this.gore.clear();
    for (const pool of this.pools) pool.mesh.visible = false;
  }
}
