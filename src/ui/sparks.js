import * as THREE from 'three';

// Light in the air of the showroom: motes that drift all the time, and what bursts when a suit or a power comes on.

const N = 520, MOTES = 60;
const _c = new THREE.Color();

export class Sparks {
  constructor(scene) {
    this.at = new Float32Array(N * 3); this.color = new Float32Array(N * 3); this.size = new Float32Array(N);
    this.list = Array.from({ length: N }, () => ({ life: 0, full: 1, v: new THREE.Vector3(), size: 0, color: new THREE.Color(), pull: 0 }));
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.at, 3)); g.setAttribute('color', new THREE.BufferAttribute(this.color, 3)); g.setAttribute('size', new THREE.BufferAttribute(this.size, 1));
    this.points = new THREE.Points(g, new THREE.ShaderMaterial({
      vertexShader: 'attribute float size; attribute vec3 color; varying vec3 vColor; uniform float high; void main() { vColor = color; vec4 p = modelViewMatrix * vec4(position, 1.0); gl_PointSize = size * high / -p.z; gl_Position = projectionMatrix * p; }',
      fragmentShader: 'varying vec3 vColor; void main() { float d = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(vColor * pow(max(0.0, 1.0 - d), 2.0), 1.0); }',
      uniforms: { high: { value: 800 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    this.points.frustumCulled = false;
    scene.add(this.points);
    this.next = MOTES;
    this.tint = new THREE.Color(0x4fb4ff);
  }

  add(x, y, z, vx, vy, vz, color, life, size, pull = 0) {
    const i = this.next; this.next = this.next + 1 < N ? this.next + 1 : MOTES;
    const s = this.list[i]; s.life = s.full = life; s.size = size; s.pull = pull; s.v.set(vx, vy, vz); s.color.copy(color);
    this.at.set([x, y, z], i * 3);
  }

  /** A shower off the whole of him. */
  burst(color, n = 150, force = 1.6) {
    _c.set(color).multiplyScalar(1.5);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.283, r = 0.16 + Math.random() * 0.2, y = 0.35 + Math.random() * 1.75, v = force * (0.3 + Math.random());
      this.add(Math.sin(a) * r, y, Math.cos(a) * r, Math.sin(a) * v, (Math.random() - 0.3) * v * 0.8, Math.cos(a) * v, _c, 0.5 + Math.random() * 0.9, 0.02 + Math.random() * 0.035);
    }
  }

  update(dt, t, high) {
    this.points.material.uniforms.high.value = high;
    for (let i = 0; i < N; i++) {
      const s = this.list[i], k = i * 3;
      if (i < MOTES) { // dust in the lamps
        const a = i * 2.399 + t * 0.02 * (i % 2 ? 1 : -1), r = 1.1 + (i % 11) * 0.32;
        this.at[k] = Math.sin(a) * r; this.at[k + 2] = Math.cos(a) * r; this.at[k + 1] = 0.35 + ((i * 0.37 + t * 0.05 * (1 + (i % 3) * 0.4)) % 2.7);
        const on = (0.35 + 0.35 * Math.sin(t * 1.3 + i)) * 0.8;
        this.color[k] = this.tint.r * on; this.color[k + 1] = this.tint.g * on; this.color[k + 2] = this.tint.b * on; this.size[i] = 0.018;
        continue;
      }
      if (s.life <= 0) { this.size[i] = 0; continue; }
      s.life -= dt;
      const slow = Math.exp(-2.2 * dt), on = Math.max(0, s.life / s.full);
      s.v.multiplyScalar(slow);
      if (s.pull) { s.v.x -= this.at[k] * s.pull * dt; s.v.z -= this.at[k + 2] * s.pull * dt; }
      this.at[k] += s.v.x * dt; this.at[k + 1] += s.v.y * dt; this.at[k + 2] += s.v.z * dt;
      this.color[k] = s.color.r * on; this.color[k + 1] = s.color.g * on; this.color[k + 2] = s.color.b * on; this.size[i] = s.size * (0.4 + 0.6 * on);
    }
    for (const a of Object.values(this.points.geometry.attributes)) a.needsUpdate = true;
  }
}

const shell = (color, opacity) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false });
const RUN = 3.2; // seconds a showing lasts

/** Shows in the showroom what a suit's power does. */
export class PowerShow {
  constructor(scene, sparks) {
    this.sparks = sparks; this.t = -1;
    this.ball = new THREE.Mesh(new THREE.IcosahedronGeometry(1.25, 2), shell(0xffffff, 0.1));
    this.wire = new THREE.Mesh(new THREE.IcosahedronGeometry(1.27, 2), new THREE.MeshBasicMaterial({ wireframe: true, transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.wave = new THREE.Mesh(new THREE.RingGeometry(0.93, 1, 72).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ transparent: true, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.star = new THREE.Group();
    this.disk = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.012, 6, 48).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial());
    this.star.add(new THREE.Mesh(new THREE.SphereGeometry(0.16, 24, 16), new THREE.MeshBasicMaterial({ color: 0 })), this.disk);
    this.parts = [this.ball, this.wire, this.wave, this.star];
    this.ball.position.y = this.wire.position.y = 1.25; this.wave.position.y = 0.32;
    for (const o of this.parts) { o.visible = false; scene.add(o); }
  }

  start(suit) { this.stop(); this.suit = suit; this.def = suit.def; this.t = 0; }
  stop() {
    if (this.t >= 0) { this.suit.ghost(false); this.suit.root.position.x = 0; this.suit.root.visible = true; this.suit.charge = 0; }
    this.t = -1; this.burnt = false;
    for (const o of this.parts) o.visible = false;
  }

  update(dt) {
    if (this.t < 0) return;
    const was = this.t, t = (this.t += dt), { suit, sparks, ball, wire, wave, star } = this, glow = this.def.colors.glow, id = this.def.power.id;
    if (t > RUN) return this.stop();
    const once = (at) => was < at && t >= at, grow = Math.min(1, t * 5) * Math.min(1, (RUN - t) * 4);
    _c.set(glow).multiplyScalar(1.5);
    const sphere = (s, a) => { ball.visible = wire.visible = true; ball.scale.setScalar(s * grow + 0.01); wire.scale.copy(ball.scale); wire.rotation.y = t * 0.8; ball.material.color.set(glow); wire.material.color.set(glow); ball.material.opacity = a; wire.material.opacity = a * 1.8; };
    const ring = (from, far) => { const k = (t - from) / 0.9; wave.visible = k > 0 && k < 1; if (wave.visible) { wave.scale.setScalar(0.2 + far * Math.sqrt(k)); wave.material.color.set(glow); wave.material.opacity = 1 - k; } };
    if (id === 'ward') sphere(1 + 0.02 * Math.sin(t * 12), 0.1);
    else if (id === 'cloak') { if (once(0.15)) { suit.ghost(true); sparks.burst(glow, 90, 0.8); } if (once(2.7)) { suit.ghost(false); sparks.burst(glow, 90, 0.8); } }
    else if (id === 'inferno') {
      ring(0.1, 4.5); suit.charge = 1;
      for (let i = 0; i < 6 && t < 2.3; i++) { const a = Math.random() * 6.283, r = 0.3 + Math.random() * 0.25; _c.setRGB(2.2, 0.5 + Math.random() * 0.7, 0.1); sparks.add(Math.sin(a) * r, 0.35 + Math.random() * 0.9, Math.cos(a) * r, Math.sin(a) * 0.4, 1.4 + Math.random() * 1.6, Math.cos(a) * 0.4, _c, 0.6 + Math.random() * 0.4, 0.07 + Math.random() * 0.06); }
    } else if (id === 'freeze') { ring(0.1, 5); sphere(0.95, 0.12); if (once(0.1)) sparks.burst(0xbfeeff, 200, 2.4); }
    else if (id === 'blink') {
      for (const [at, x] of [[0.3, 1.05], [0.95, -1.05], [1.6, 0]]) if (once(at)) { sparks.burst(glow, 110, 1.2); suit.root.position.x = x; }
    } else if (id === 'gravity') {
      star.visible = true; star.position.set(0.75, 1.75 + 0.03 * Math.sin(t * 3), 0.55); star.scale.setScalar(grow + 0.01); this.disk.rotation.set(0.5, t * 4, 0.25); this.disk.material.color.set(glow).multiplyScalar(1.6);
      for (let i = 0; i < 4; i++) { const a = Math.random() * 6.283, r = 0.9; const x = Math.sin(a) * r, y = Math.cos(a) * r; sparks.add(0.75 + x, 1.75 + y, 0.55, -x * 3.4, -y * 3.4, 0, _c, 0.38, 0.03); }
    } else if (id === 'surge') {
      if (t < 2) { sphere(1, 0.08 + 0.05 * Math.sin(t * 16)); for (let i = 0; i < 4; i++) { const a = Math.random() * 6.283; sparks.add(Math.sin(a) * 1.6, 0.6 + Math.random() * 1.4, Math.cos(a) * 1.6, -Math.sin(a) * 3, 0, -Math.cos(a) * 3, _c, 0.45, 0.035); } } else ball.visible = wire.visible = false;
      if (once(2)) sparks.burst(glow, 260, 3.4); ring(2, 5); suit.charge = t / 2;
    } else if (id === 'overdrive') {
      if (once(0.1)) sparks.burst(0xffd27a, 220, 3); ring(0.1, 5); suit.charge = 1;
      for (let i = 0; i < 4; i++) { const a = Math.random() * 6.283; _c.setRGB(1.8, 1.3, 0.5); sparks.add(Math.sin(a) * 0.4, 0.3, Math.cos(a) * 0.4, 0, 2.6 + Math.random() * 2, 0, _c, 0.7, 0.035); }
    }
  }
}
