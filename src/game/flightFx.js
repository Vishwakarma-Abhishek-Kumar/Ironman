import * as THREE from 'three';
import { clamp, rand } from '../core/util.js';

// What flying fast leaves in the air: a ribbon of light behind each thruster, streaks of air rushing by,
// sparks shed by the boost, and a ring of vapour as it lights. Two draw calls at most, and none on foot.

const STRIPS = 4, POINTS = 30;    // hands and boots, and the points kept of each
const LIFE = 0.42;                // seconds a ribbon lasts
const STREAKS = 90, BOX = 46;     // lines of rushing air, in a box this wide round the eye
const FROM = 38, FULL = 190;      // metres a second at which they begin, and are all there
const SHARE = { low: 0.4, medium: 0.7, high: 1, ultra: 1 };

const _p = new THREE.Vector3(), _q = new THREE.Vector3(), _c = new THREE.Color(), _size = new THREE.Matrix4();

export class FlightFx {
  constructor(game) {
    this.game = game;
    this.trail = this.makeTrail();
    this.air = this.makeAir();
    game.scene.add(this.trail, this.air);
    this.clear();
  }

  /** For the motion blur (rush.js): how far he goes while the shutter is open, and the box round him that stays sharp. Null when slow. */
  get motion() {
    const { player: P, driving } = this.game;
    if (this.rush < 0.05 || driving.active) return null;
    const m = (this.moving ||= { shift: new THREE.Vector3(), box: new THREE.Matrix4(), tread: 0, road: 0, flight: true }), b = P.model.body, sc = P.def.build.scale;
    m.shift.copy(P.vel).multiplyScalar(0.013 * this.rush);
    b.updateWorldMatrix(true, false);
    m.box.copy(b.matrixWorld).multiply(_size.makeScale(0.8 * sc, 1.25 * sc, 0.6 * sc)).invert();
    return m;
  }

  makeTrail() {
    const n = STRIPS * POINTS * 2, g = new THREE.BufferGeometry(), index = [];
    this.at = new Float32Array(n * 3); this.way = new Float32Array(n * 3); this.data = new Float32Array(n * 3); // side, width, strength
    for (let s = 0; s < STRIPS; s++) for (let i = 0; i < POINTS - 1; i++) {
      const v = (s * POINTS + i) * 2;
      index.push(v, v + 1, v + 2, v + 1, v + 3, v + 2);
    }
    g.setIndex(index);
    for (const [name, array] of [['position', this.at], ['way', this.way], ['data', this.data]]) g.setAttribute(name, new THREE.BufferAttribute(array, 3).setUsage(THREE.DynamicDrawUsage));
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      uniforms: { uColor: { value: new THREE.Color() } },
      vertexShader: /* glsl */`
        attribute vec3 way, data;
        varying float vSide, vA;
        void main() {
          vec3 to = position - cameraPosition;
          vec3 out_ = cross(way, to);
          float l = length(out_);
          vec3 p = position + (l > 1e-4 ? out_ / l : vec3(0.0)) * data.x * data.y;
          vSide = data.x;
          // the eye flies in the wake: what is right before it would fill the picture. End on, a ribbon is only a line
          vA = data.z * smoothstep(1.2, 5.0, length(to)) * smoothstep(0.02, 0.25, l / max(length(to), 0.01));
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: /* glsl */`
        uniform vec3 uColor;
        varying float vSide, vA;
        void main() {
          float in_ = 1.0 - abs(vSide), a = in_ * in_ * vA;
          if (a < 0.004) discard;
          gl_FragColor = vec4(mix(uColor, vec3(0.8, 0.95, 1.1), in_ * in_ * in_ * vA * 0.5), a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    const mesh = new THREE.Mesh(g, m);
    mesh.frustumCulled = false; mesh.raycast = () => {};
    this.past = Array.from({ length: STRIPS }, () => Array.from({ length: POINTS }, () => ({ p: new THREE.Vector3(), t: 0, k: 0 })));
    return mesh;
  }

  makeAir() {
    const at = new Float32Array(STREAKS * 6), end = new Float32Array(STREAKS * 2);
    for (let i = 0; i < STREAKS; i++) {
      const x = rand(0, BOX), y = rand(0, BOX), z = rand(0, BOX);
      at.set([x, y, z, x, y, z], i * 6); end.set([0, 1], i * 2);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(at, 3)); g.setAttribute('end', new THREE.BufferAttribute(end, 1));
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { uVel: { value: new THREE.Vector3() }, uAmount: { value: 0 } },
      vertexShader: /* glsl */`
        attribute float end;
        uniform vec3 uVel; uniform float uAmount;
        varying float vA;
        void main() {
          // they hang still in the world; the box of them goes along with the eye
          vec3 p = mod(position - cameraPosition, ${BOX.toFixed(1)}) - ${(BOX / 2).toFixed(1)};
          float off = length(cross(p, normalize(uVel))); // none straight ahead, over the crosshair
          vA = uAmount * smoothstep(3.0, 9.0, off) * smoothstep(${(BOX / 2).toFixed(1)}, ${(BOX / 3).toFixed(1)}, length(p)) * (1.0 - end);
          gl_Position = projectionMatrix * viewMatrix * vec4(cameraPosition + p - uVel * end * 0.022, 1.0);
        }`,
      fragmentShader: 'varying float vA; void main() { gl_FragColor = vec4(0.86, 0.92, 1.0, vA); }',
    });
    const lines = new THREE.LineSegments(g, m);
    lines.frustumCulled = false; lines.raycast = () => {};
    return lines;
  }

  clear() {
    this.trail.visible = this.air.visible = false;
    this.rush = 0; this.count = 0; this.spark = 0; this.was = false; this.head = 0;
    for (const strip of this.past) for (const o of strip) o.t = LIFE;
  }

  /** Something to draw, once, behind the loading bar. */
  prime(at) {
    this.trail.visible = this.air.visible = true;
    this.air.material.uniforms.uVel.value.set(0, 0, -100);
    this.trail.geometry.attributes.position.array.fill(at.x);
  }

  update(dt) {
    const { player: P, settings, fx, driving } = this.game, speed = P.speed;
    const flying = P.alive && !P.grounded && !P.leap && !P.powerless && !driving.active && !this.game.maneuvers.off;
    const rush = flying ? clamp((speed - FROM) / (FULL - FROM), 0, 1) : 0;

    const air = this.air.material.uniforms;
    this.rush += (rush - this.rush) * (1 - Math.exp(-5 * dt));
    air.uAmount.value += (rush * 0.6 - air.uAmount.value) * (1 - Math.exp(-5 * dt));
    this.air.visible = air.uAmount.value > 0.01 && speed > 5;
    if (this.air.visible) { air.uVel.value.copy(P.vel); this.air.geometry.setDrawRange(0, Math.round(STREAKS * (SHARE[settings.quality] ?? 1)) * 2); }

    this.ribbons(dt, flying ? clamp((speed - 24) / 60, 0, 1) * (0.35 + 0.65 * (P.boosting ? 1 : P.thrust * 0.5)) : 0);

    // the boost catching: a ring of vapour square to the way he goes
    if (P.boosting && !this.was && flying && this.game.clock - (this.ringAt ?? -9) > 0.8) {
      this.ringAt = this.game.clock;
      P.lookDir(_q);
      fx.ring(_p.copy(P.pos).addScaledVector(_q, -0.6), 7, _c.setRGB(0.5, 0.75, 1.1), 0.5, _q, P.vel);
      P.shake = Math.max(P.shake, 0.3);
    }
    this.was = P.boosting;

    if (P.boosting && flying) { // hot specks shed from the boots
      this.spark += dt * 70 * (SHARE[settings.quality] ?? 1);
      for (; this.spark > 1; this.spark--) {
        const l = P.model.joints.legs[Math.random() < 0.5 ? 0 : 1];
        l.ankle.getWorldPosition(_p).addScaledVector(P.vel, -Math.random() * dt);
        _c.setRGB(0.5, 1.3, 2.8);
        fx.emit(_p.x, _p.y, _p.z, P.vel.x * 0.85 + rand(-4, 4), P.vel.y * 0.85 + rand(-4, 4), P.vel.z * 0.85 + rand(-4, 4), _c, rand(0.18, 0.45), rand(0.08, 0.2), 1.5, 4);
      }
    } else this.spark = 0;
  }

  ribbons(dt, strength) {
    const P = this.game.player;
    if (strength <= 0 && !this.count) { this.trail.visible = false; return; }
    const { arms, legs } = P.model.joints, from = [legs[0].boot, legs[1].boot, arms[0].jet, arms[1].jet];
    this.head = (this.head + 1) % POINTS;
    this.count = 0;
    this.trail.material.uniforms.uColor.value.set(P.def.colors.glow).multiplyScalar(0.8);
    for (let s = 0; s < STRIPS; s++) {
      const strip = this.past[s], now = strip[this.head];
      from[s].getWorldPosition(now.p); now.t = 0;
      now.k = from[s].visible ? strength : 0;
      const wide = s < 2 ? 0.09 : 0.05;
      for (let i = 0; i < POINTS; i++) {
        const o = strip[(this.head - i + POINTS) % POINTS], next = strip[(this.head - Math.min(i + 1, POINTS - 1) + POINTS) % POINTS], v = (s * POINTS + i) * 2;
        if (i) o.t += dt;
        const left = Math.max(0, 1 - o.t / LIFE), k = next.t + dt < LIFE || !i ? o.k * left * left : 0;
        if (k > 0.004) this.count++;
        _q.subVectors(o.p, next.p);
        if (_q.lengthSq() > 900) _q.set(0, 0, 0); // he was put somewhere else
        for (let e = 0; e < 2; e++) {
          const j = (v + e) * 3;
          // a piece that has gone, or leads to another place, shrinks to a point
          this.at[j] = o.p.x; this.at[j + 1] = o.p.y; this.at[j + 2] = o.p.z;
          this.way[j] = _q.x; this.way[j + 1] = _q.y; this.way[j + 2] = _q.z;
          this.data[j] = e ? 1 : -1; this.data[j + 1] = wide * (1 + (1 - left) * 2.2); this.data[j + 2] = k * 0.6;
        }
      }
    }
    this.trail.visible = this.count > 0;
    const a = this.trail.geometry.attributes;
    a.position.needsUpdate = a.way.needsUpdate = a.data.needsUpdate = true;
  }
}
