import * as THREE from 'three';

const _c = new THREE.Color();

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
  }

  setScale(h) { this.material.uniforms.uScale.value = h * 0.45; }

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
    _c.setRGB(3, 1.4, 0.4);
    this.burst(p, _c, Math.round(60 * scale), 38 * scale, 0.9, 3.2 * scale);
    _c.setRGB(3, 2.6, 1.6);
    this.burst(p, _c, Math.round(30 * scale), 22 * scale, 0.45, 4.5 * scale);
    _c.setRGB(2.2, 0.9, 0.3);
    this.burst(p, _c, Math.round(50 * scale), 70 * scale, 1.2, 0.7, 25);
    const s = this.shocks[this.shockIdx]; this.shockIdx = (this.shockIdx + 1) % this.shocks.length;
    s.mesh.position.copy(p); s.t = 0; s.dur = 0.45; s.size = 9 * scale; s.mesh.visible = true;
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
      s.mesh.material.opacity = (1 - k) * 0.7;
    }
  }

  clear() {
    this.alpha.fill(0);
    this.flashI = 0;
    for (const s of this.shocks) s.mesh.visible = false;
  }
}
