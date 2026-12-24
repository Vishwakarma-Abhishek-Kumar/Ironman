import * as THREE from 'three';
import { rand } from '../core/util.js';

const _c = new THREE.Color();
const _v = new THREE.Vector3();
const _w = new THREE.Vector3();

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

/** Puffs that swell and fade. Blended over the scene, so unlike the sparks they can be darker than it. */
class Smoke {
  constructor(scene, N = 2600, near = [1.5, 6]) {
    this.N = N; this.cursor = 0;
    const array = (k) => new Float32Array(N * k);
    this.pos = array(3); this.vel = array(3); this.tint = array(3); this.lift = array(1); this.size = array(1); this.alpha = array(1); this.spin = array(1);
    this.age = array(1); this.life = array(1); this.from = array(1); this.to = array(1); this.opacity = array(1);
    const geo = new THREE.BufferGeometry();
    for (const [name, k] of [['position', 3], ['tint', 3], ['size', 1], ['alpha', 1], ['spin', 1]]) {
      geo.setAttribute(name, new THREE.BufferAttribute(name === 'position' ? this.pos : this[name], k).setUsage(THREE.DynamicDrawUsage));
    }
    this.material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { uScale: { value: 400 }, uMap: { value: puffTexture() }, uNear: { value: new THREE.Vector2(...near) } },
      vertexShader: /* glsl */`
        attribute float size; attribute float alpha; attribute vec3 tint; attribute float spin;
        uniform float uScale; uniform vec2 uNear;
        varying vec3 vTint; varying float vA; varying float vSpin;
        void main(){
          vTint = tint; vA = alpha; vSpin = spin;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          // fade out rather than fill the screen when the camera is right inside a puff
          vA *= smoothstep(uNear.x, uNear.y, -mv.z);
          gl_PointSize = alpha > 0.0 ? size * uScale / max(1.0, -mv.z) : 0.0;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */`
        uniform sampler2D uMap;
        varying vec3 vTint; varying float vA; varying float vSpin;
        void main(){
          vec2 c = gl_PointCoord - 0.5;
          float s = sin(vSpin), k = cos(vSpin);
          float a = texture2D(uMap, mat2(k, -s, s, k) * c + 0.5).a * vA;
          if (a < 0.01) discard;
          gl_FragColor = vec4(vTint, a);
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
  puff(p, vx, vy, vz, tint, life, from, to, opacity = 0.5, lift = 0.8) {
    const i = this.cursor; this.cursor = (this.cursor + 1) % this.N;
    this.pos.set([p.x, p.y, p.z], i * 3);
    this.vel[i * 3] = vx; this.vel[i * 3 + 1] = vy; this.vel[i * 3 + 2] = vz;
    if (typeof tint === 'number') this.tint.fill(tint, i * 3, i * 3 + 3); else this.tint.set([tint.r, tint.g, tint.b], i * 3);
    this.lift[i] = lift; this.life[i] = life; this.age[i] = 0; this.from[i] = from; this.to[i] = to;
    this.opacity[i] = opacity; this.spin[i] = Math.random() * 6.28; this.size[i] = from; this.alpha[i] = opacity;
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
    }
    this.active = alive;
    const a = this.points.geometry.attributes;
    for (const n of ['position', 'tint', 'size', 'alpha', 'spin']) a[n].needsUpdate = true;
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
          vCol = color; vA = alpha;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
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
      const m = new THREE.Mesh(sg, new THREE.MeshBasicMaterial({ color: 0xffb066, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
      m.visible = false;
      scene.add(m);
      this.shocks.push({ mesh: m, t: 1, dur: 0.5, size: 10 });
    }
    this.shockIdx = 0;

    this.smoke = new Smoke(scene);
    // flat rings that race outwards when a blast touches the ground
    this.rings = [];
    const rg = new THREE.RingGeometry(0.78, 1, 40).rotateX(-Math.PI / 2);
    for (let i = 0; i < 4; i++) {
      const m = new THREE.Mesh(rg, new THREE.MeshBasicMaterial({ color: 0xffc58a, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
      m.visible = false;
      scene.add(m);
      this.rings.push({ mesh: m, t: 1, size: 10 });
    }
    this.ringIdx = 0;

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
    _c.setRGB(3.2, 1.25, 0.25);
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
      const r = this.rings[this.ringIdx]; this.ringIdx = (this.ringIdx + 1) % this.rings.length;
      r.mesh.position.set(p.x, p.y + 0.15, p.z); r.t = 0; r.size = 13 * scale; r.mesh.visible = true;
    }
    this.flash.position.copy(p);
    this.flashI = Math.max(this.flashI, 60 * scale);
  }

  update(dt) {
    const N = this.N;
    for (let i = 0; i < N; i++) {
      if (this.alpha[i] <= 0) continue;
      this.life[i] -= dt;
      if (this.life[i] <= 0) { this.alpha[i] = 0; continue; }
      const i3 = i * 3;
      const k = Math.exp(-this.drag[i] * dt);
      this.vel[i3] *= k; this.vel[i3 + 1] = this.vel[i3 + 1] * k - this.grav[i] * dt; this.vel[i3 + 2] *= k;
      this.pos[i3] += this.vel[i3] * dt; this.pos[i3 + 1] += this.vel[i3 + 1] * dt; this.pos[i3 + 2] += this.vel[i3 + 2] * dt;
      this.alpha[i] = this.life[i] / this.max[i];
    }
    const a = this.points.geometry.attributes;
    a.position.needsUpdate = true; a.color.needsUpdate = true; a.size.needsUpdate = true; a.alpha.needsUpdate = true;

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
      const k = r.t / 0.45;
      if (k >= 1) { r.mesh.visible = false; continue; }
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
    this.smoke.clear();
    this.gore.clear();
    for (const pool of this.pools) pool.mesh.visible = false;
  }
}
