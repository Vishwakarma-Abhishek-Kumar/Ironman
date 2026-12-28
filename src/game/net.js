import * as THREE from 'three';
import { clamp, damp, rand, segPointDist } from '../core/util.js';

// How S.H.I.E.L.D. catches him. One of their trucks or drones marks a spot with a red ring and a
// beam, and about a second later fires a net at it. Out of the ring, or rolling, and it misses. Under
// the net he drops to the ground: tapping Space tears it, and if he is too slow he is arrested and
// put back at the plaza, no longer wanted.

const AIM = 1.25, LOCK = 0.8;   // seconds of warning, and how far into it the ring stops following
const SPEED = 82;               // metres a second
const SPREAD = 2.4;             // radius of the open net, and of the ring
const REACH = [12, 100];        // how near and far they fire from
const EVERY = [0, 8, 6.5, 5.5]; // seconds between nets at each wanted level
const GRIP = [0, 0.1, 0.085, 0.072]; // how much of the net one tap tears
const MEND = 0.12;              // and how much of that is lost again each second
const HOLD = 7;                 // seconds on the ground before they have him
const ARREST = 2.6;             // seconds the arrest takes, black in the middle
const CORDS = 7, WEIGHTS = 8;

const Z = new THREE.Vector3(0, 0, 1), UP = new THREE.Vector3(0, 1, 0);
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _s = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _m = new THREE.Matrix4();
const _c = new THREE.Color();
const TAU = Math.PI * 2;
const lean = (joint, axis, to, w) => { joint.rotation[axis] += (to - joint.rotation[axis]) * w; };

/** Dark cord with charge running along it. `wrap` is the net drawn round him, otherwise in flight. */
function netMaterial(wrap) {
  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: { uTime: { value: 0 }, uTear: { value: 0 }, uPull: { value: 0 }, uOpen: { value: 1 } },
    vertexShader: /* glsl */`
      uniform float uTime, uPull, uOpen;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec3 p = position;
        ${wrap ? /* glsl */`
        // pulled tight in some places and slack in others, straining outwards when he heaves at it
        float a = uv.x * 6.2832;
        float fold = sin(a * 5.0 + uv.y * 9.0) * 0.5 + sin(a * 3.0 - uv.y * 14.0) * 0.5;
        float strain = uPull * (0.5 + 0.5 * sin(a * 2.0 + uTime * 31.0));
        p.xz *= 1.0 + 0.055 * fold + 0.2 * strain;
        p.y += 0.02 * sin(a * 7.0) + 0.03 * uPull * sin(uTime * 40.0 + a);` : /* glsl */`
        // the middle trails behind the weights, and flutters
        float r = length(p.xy);
        p.z -= (1.0 - r * r * 0.17) * 0.9 * uOpen;
        p.z += sin(p.x * 3.0 + uTime * 27.0) * sin(p.y * 2.6 - uTime * 23.0) * 0.12;
        p.xy *= mix(0.16, 1.0, uOpen);`}
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: /* glsl */`
      uniform float uTime, uTear;
      varying vec2 vUv;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      void main() {
        ${wrap ? 'vec2 g = vec2(vUv.x * 22.0 + vUv.y * 13.0, vUv.x * 22.0 - vUv.y * 13.0); float thick = 0.085;'
      : 'vec2 g = vUv * 15.0; float thick = 0.1; vec2 c = abs(vUv - 0.5) * 2.0; if (max(max(c.x, c.y), (c.x + c.y) * 0.72) > 1.0) discard;'}
        vec2 cell = floor(g), f = abs(fract(g) - 0.5);
        vec2 px = fwidth(g);
        // never thinner than a pixel, so that it does not break up from further away
        vec2 cord = smoothstep(vec2(0.5) - max(vec2(thick), px * 0.9), vec2(0.5) - max(vec2(thick), px * 0.9) + px, f);
        float rope = max(cord.x, cord.y), knot = cord.x * cord.y;
        // whole meshes give way as it tears, and their edges glow
        vec2 near = f.x > f.y ? vec2(floor(g.x + 0.5), cell.y) : vec2(cell.x, floor(g.y + 0.5));
        float strength = hash(near) * 0.95 + 0.05;
        if (rope < 0.5 || strength < uTear) discard;
        float run = fract((g.x + g.y) * 0.09 - uTime * 1.6 + hash(near) * 0.2);
        float charge = smoothstep(0.75, 1.0, run);
        vec3 rgb = mix(vec3(0.055, 0.06, 0.07), vec3(0.22, 0.24, 0.27), knot);
        rgb += vec3(0.25, 1.3, 2.6) * charge;
        rgb += vec3(3.2, 0.9, 0.15) * (1.0 - smoothstep(0.0, 0.14, strength - uTear)) * step(0.02, uTear);
        gl_FragColor = vec4(rgb, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

export class Net {
  constructor(game) {
    this.game = game;
    this.group = new THREE.Group();
    game.scene.add(this.group);
    const add = (mesh, to = this.group) => { mesh.visible = false; mesh.frustumCulled = false; to.add(mesh); return mesh; };
    const red = (opacity) => new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5, 0.012, 0.02), transparent: true, opacity, depthWrite: false, fog: false });

    // the beam from whoever is aiming, and the ring round the spot they are aiming at
    const tube = new THREE.CylinderGeometry(1, 1, 1, 8, 1, true).rotateX(Math.PI / 2).translate(0, 0, 0.5);
    this.beam = add(new THREE.Mesh(tube, red(0.8)));
    this.ring = add(new THREE.Group());
    this.ringMat = red(0.9);
    this.ring.add(new THREE.Mesh(new THREE.TorusGeometry(SPREAD, 0.055, 6, 56), this.ringMat));
    this.disc = new THREE.Mesh(new THREE.CircleGeometry(SPREAD, 40), red(0.14)); // tints what is inside
    this.disc.material.side = THREE.DoubleSide;
    this.ring.add(this.disc);
    for (let i = 0; i < 4; i++) this.ring.add(new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.09, 0.09).translate(SPREAD - 0.1, 0, 0).rotateZ((i * Math.PI) / 2), this.ringMat));

    this.sheetMat = netMaterial(false);
    this.sheet = add(new THREE.Group());
    this.sheet.add(new THREE.Mesh(new THREE.PlaneGeometry(SPREAD * 2, SPREAD * 2, 16, 16), this.sheetMat));
    const steel = this.steel = new THREE.MeshStandardMaterial({ color: 0x3a4048, roughness: 0.35, metalness: 0.8 });
    this.weights = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.13, 1), steel, WEIGHTS);
    this.weights.frustumCulled = false;
    this.sheet.add(this.weights);

    // round him, from the feet up: a sack drawn in at the ankles and over the head
    this.wrapMat = netMaterial(true);
    const outline = [[0.4, -0.97], [0.43, -0.8], [0.4, -0.45], [0.44, -0.12], [0.45, 0.1], [0.52, 0.32], [0.53, 0.5], [0.4, 0.64], [0.25, 0.76], [0.21, 0.88], [0.13, 1], [0.01, 1.04]];
    const curve = new THREE.CatmullRomCurve3(outline.map(([x, y]) => new THREE.Vector3(x, y, 0))).getPoints(26).map((p) => new THREE.Vector2(Math.max(0.01, p.x), p.y));
    this.wrap = add(new THREE.Mesh(new THREE.LatheGeometry(curve, 30).scale(1.16, 1, 0.94), this.wrapMat));
    this.cords = add(new THREE.InstancedMesh(tube, steel, CORDS * 2)); // each with a peg at its end

    const $ = (id) => document.getElementById(id);
    this.el = { touch: $('touch'), tear: $('netTear'), warn: $('netWarn'), hold: $('netHold'), fill: $('netFill'), time: $('netTime'), arrest: $('arrest'), arrestTitle: $('arrestTitle'), arrestText: $('arrestText') };
    for (const el of [this.el.hold, this.el.tear]) el.addEventListener('pointerdown', (e) => { e.preventDefault(); this.tug(); });
    this.mark = new THREE.Vector3();
    this.pos = new THREE.Vector3();
    this.dir = new THREE.Vector3();
    this.reset();
  }

  reset() {
    this.letGo();
    this.phase = 'idle';
    this.t = 0;
    this.wait = 3.5;
    this.source = null;
    this.hideFlight();
    this.show({ warn: false, hold: false });
    this.el.arrest.classList.remove('on');
  }

  /** Under the net, or on the way to a cell: nothing but tearing at it does anything. */
  get caught() { return this.phase === 'held' || this.phase === 'arrest'; }

  /** Where the net is coming from, for the pointer on the HUD. */
  get threat() { return this.phase === 'aim' ? this.muzzle(this.source, _a) : this.phase === 'fly' ? this.pos : null; }

  show(on) {
    if ('hold' in on) this.el.touch.classList.toggle('netted', on.hold); // the touch buttons make way for TEAR
    for (const [name, visible] of Object.entries(on)) if (this.el[name].hidden === visible) this.el[name].hidden = !visible;
  }

  hideFlight() { this.beam.visible = this.ring.visible = this.sheet.visible = false; }

  // ------------------------------------------------------------
  // Aiming and firing
  // ------------------------------------------------------------
  muzzle(e, out) { return out.copy(e.pos).setY(e.pos.y + (e.type === 'truck' ? 3.2 : 0)); }

  /** Whoever has a clear shot: a truck for preference, then whichever drone is nearest. */
  launcher() {
    const { shield, player: P, city } = this.game;
    const able = shield.units.filter((e) => {
      if (!e.alive || e.type === 'carrier') return false;
      const d = e.pos.distanceTo(P.pos);
      return d > REACH[0] && d < REACH[1] && city.lineClear(this.muzzle(e, _b), P.pos, 4);
    });
    const rank = (e) => e.pos.distanceTo(P.pos) - (e.type === 'truck' ? 60 : 0);
    return able.sort((a, b) => rank(a) - rank(b))[0] || null;
  }

  /** Where he will be when a net fired `delay` seconds from now gets there. */
  lead(delay) {
    const P = this.game.player, from = this.muzzle(this.source, _b);
    this.mark.copy(P.pos);
    for (let i = 0; i < 2; i++) this.mark.copy(P.pos).addScaledVector(P.vel, delay + from.distanceTo(this.mark) / SPEED);
    const floor = this.game.city.heightAt(this.mark.x, this.mark.z, P.pos.y);
    this.mark.y = Math.max(this.mark.y, floor + 0.98 * P.def.build.scale);
    this.floor = floor;
  }

  update(dt) {
    const { player: P, shield: S, audio, city, fx } = this.game;
    this.t += dt;
    this.sheetMat.uniforms.uTime.value = this.wrapMat.uniforms.uTime.value = this.game.clock;
    if (this.phase === 'arrest') { this.arresting(); return; }
    if (!P.alive || (!S.level && this.phase !== 'held')) {
      if (this.phase !== 'idle') this.reset();
      return;
    }
    if (this.phase === 'idle') {
      if (S.spotted && !this.game.freezePlayer) this.wait -= dt;
      if (this.wait > 0) return;
      this.source = this.launcher();
      if (!this.source) { this.wait = 0.6; return; }
      this.phase = 'aim'; this.t = 0; this.beeps = 0;
      this.show({ warn: true });
    }
    if (this.phase === 'aim') {
      if (!this.source.alive) { // shot down before it could fire
        this.miss('NET LAUNCHER DOWN');
        return;
      }
      if (this.t < LOCK) this.lead(AIM - this.t);
      const beats = [0, 0.3, 0.55, 0.75, 0.9, 1.02, 1.13];
      while (this.beeps < beats.length && this.t >= beats[this.beeps]) audio.netAim(this.beeps++);
      this.drawAim();
      if (this.t >= AIM) {
        this.muzzle(this.source, this.pos);
        this.dir.subVectors(this.mark, this.pos).normalize();
        this.pos.addScaledVector(this.dir, 2.5);
        this.range = this.pos.distanceTo(this.mark);
        this.gone = 0;
        this.phase = 'fly'; this.t = 0;
        this.beam.visible = false;
        this.sheet.visible = true;
        audio.netFire();
        for (let i = 0; i < 8; i++) fx.smoke.puff(this.pos, this.dir.x * rand(4, 14) + rand(-2, 2), rand(-1, 2), this.dir.z * rand(4, 14) + rand(-2, 2), 0.7, rand(0.3, 0.7), 0.4, 1.8, 0.4);
      }
      return;
    }
    if (this.phase === 'fly') this.fly(dt);
    else if (this.phase === 'held') this.holding(dt);
  }

  drawAim() {
    const from = this.muzzle(this.source, _a), locked = this.t >= LOCK;
    const flicker = locked ? 1 : 0.55 + 0.45 * Math.sin(this.t * 30);
    this.beam.visible = this.ring.visible = true;
    this.beam.position.copy(from);
    _b.subVectors(this.mark, from);
    const d = _b.length();
    this.beam.quaternion.setFromUnitVectors(Z, _b.divideScalar(d));
    this.beam.scale.set(locked ? 0.05 : 0.025, locked ? 0.05 : 0.025, d);
    this.beam.material.opacity = 0.35 + 0.5 * flicker;
    this.ring.position.copy(this.mark);
    if (this.mark.y - this.floor < 3) { // on the ground round his feet, or in the air facing the net
      this.ring.position.y = this.floor + 0.09;
      this.ring.quaternion.setFromUnitVectors(Z, UP);
    } else this.ring.quaternion.copy(this.beam.quaternion);
    this.ring.rotateZ(this.t * (locked ? 0.4 : 2.2));
    this.ring.scale.setScalar(1 + Math.max(0, 1 - this.t / LOCK) * 1.6); // closing in as they take aim
    this.ringMat.opacity = 0.45 + 0.5 * flicker;
    this.disc.material.opacity = locked ? 0.3 : 0.12;
  }

  fly(dt) {
    const { player: P, city, fx, abilities } = this.game;
    const prev = _s.copy(this.pos), step = SPEED * dt;
    this.gone += step;
    if (this.gone > this.range + 4) this.dir.y -= 1.6 * dt; // its aim is spent, and it droops
    this.pos.addScaledVector(this.dir, step);
    this.sheetMat.uniforms.uOpen.value = clamp(this.gone / Math.max(8, this.range * 0.45), 0.05, 1);
    this.sheet.position.copy(this.pos);
    this.sheet.quaternion.setFromUnitVectors(Z, _b.copy(this.dir).normalize());
    this.sheet.rotateZ(this.t * 3.5);
    const open = this.sheetMat.uniforms.uOpen.value, r = SPREAD * (0.16 + 0.84 * open);
    for (let i = 0; i < WEIGHTS; i++) {
      const a = (i / WEIGHTS) * TAU + TAU / 16;
      this.weights.setMatrixAt(i, _m.makeTranslation(Math.cos(a) * r * 1.03, Math.sin(a) * r * 1.03, 0.1));
    }
    this.weights.instanceMatrix.needsUpdate = true;
    if (this.gone > this.range) this.ring.visible = false;

    const near = segPointDist(prev, this.pos, P.pos);
    if (near < SPREAD * open + 0.35 * P.radius && !(P.rollT > 0)) {
      if (abilities.absorb(1) === 0) { // the ward burns it up
        fx.burst(this.pos, _c.setRGB(0.6, 2, 3.4), 40, 14, 0.5, 0.5);
        this.miss('NET BURNED UP');
      } else if (this.game.driving.netted()) this.miss('NET SLID OFF THE CAR');
      else this.snare();
      return;
    }
    if (this.gone > this.range + 45 || city.pointInside(this.pos, true)) {
      if (!(this.pos.y < -0.5 && city.splash(this.pos.setY(-1.2), 0.35))) fx.sparks(this.pos.addScaledVector(this.dir, -1), _c.setRGB(0.6, 2, 3.4), 16);
      this.miss(prev.distanceTo(P.pos) < 60 ? 'NET DODGED' : '');
    }
  }

  miss(text) {
    this.phase = 'idle';
    this.source = null;
    this.wait = EVERY[this.game.shield.level] || 8;
    this.hideFlight();
    this.show({ warn: false });
    if (text) this.game.flashSub(text);
  }

  // ------------------------------------------------------------
  // Under it
  // ------------------------------------------------------------
  snare() {
    const G = this.game, P = G.player;
    this.phase = 'held';
    this.t = 0; this.torn = 0; this.left = HOLD; this.jolt = 1; this.w = 0; this.side = 1; this.taps = 0;
    this.hideFlight();
    this.show({ warn: false, hold: true });
    // whatever he was in the middle of is over
    G.errands.end(true); G.maneuvers.cancel(); G.abilities.cancel();
    G.tricks.move = null; G.melee.move = null; G.melee.guarding = false;
    P.netted = true;
    P.vel.multiplyScalar(0.25);
    P.shake = Math.max(P.shake, 0.7);
    P.model.body.add(this.wrap);
    this.wrap.scale.setScalar(P.def.build.scale);
    this.wrap.visible = true;
    this.wrapMat.uniforms.uTear.value = 0;
    this.pegs = Array.from({ length: CORDS }, (_, i) => { const a = (i / CORDS) * TAU + rand(-0.25, 0.25); return { a, d: rand(1.7, 2.3), h: rand(-0.55, 0.45) }; });
    for (const e of G.shield.units) if (e.orbitR) { e.freeR ??= e.orbitR; e.freeH ??= e.orbitH; e.orbitR = rand(13, 20); e.orbitH = rand(5, 9); } // they close in
    G.audio.netCatch();
    if (G.hud) G.hud.damageFlash();
  }

  /** One tap of Space, or of TEAR on a touch screen. */
  tug() {
    if (this.phase !== 'held') return;
    const G = this.game;
    this.torn += GRIP[Math.max(1, G.shield.level)];
    this.jolt = 1;
    this.side = -this.side;
    this.taps++;
    G.audio.netTug(this.torn);
    G.player.shake = Math.max(G.player.shake, 0.18);
    if (this.torn >= 1) this.breakFree();
  }

  holding(dt) {
    const { player: P, shield: S } = this.game;
    this.torn = Math.max(0, this.torn - MEND * dt);
    this.jolt = Math.max(0, this.jolt - dt * 5);
    S.unseen = 0; // they are standing over him
    if (P.grounded) this.left -= dt; // the way down is free
    this.wrapMat.uniforms.uTear.value = this.torn * 0.72;
    this.wrapMat.uniforms.uPull.value = this.jolt;
    const fill = `${(this.torn * 100).toFixed(0)}%`, time = `${Math.max(0, (this.left / HOLD) * 100).toFixed(0)}%`;
    if (this.fillWas !== fill) this.el.fill.style.width = this.fillWas = fill;
    if (this.timeWas !== time) this.el.time.style.width = this.timeWas = time;
    this.drawCords(P);
    if (this.left <= 0) this.arrest();
  }

  /** Stakes the net to the ground all round him once he is down. */
  drawCords(P) {
    this.cords.visible = P.grounded;
    if (!P.grounded) return;
    const k = P.def.build.scale, foot = P.pos.y - 0.98 * k;
    this.pegs.forEach(({ a, d, h }, i) => {
      const c = Math.cos(a), s = Math.sin(a), pull = 1 + this.jolt * 0.15 * Math.sin(this.game.clock * 40 + i * 2);
      _a.set(P.pos.x + c * 0.5 * k * pull, P.pos.y + h * k, P.pos.z + s * 0.46 * k * pull);
      _b.set(P.pos.x + c * d * k, foot + 0.12, P.pos.z + s * d * k);
      const end = _s.copy(_b), long = _b.sub(_a).length();
      _q.setFromUnitVectors(Z, _b.divideScalar(long));
      this.cords.setMatrixAt(i * 2, _m.compose(_a, _q, _b.set(0.014, 0.014, long)));
      _q.setFromUnitVectors(Z, _b.set(-c * 0.35, 1, -s * 0.35).normalize());
      this.cords.setMatrixAt(i * 2 + 1, _m.compose(end.setY(foot - 0.06), _q, _b.set(0.045, 0.045, 0.3)));
    });
    this.cords.instanceMatrix.needsUpdate = true;
  }

  /** Off him, whether torn or taken away. */
  letGo() {
    const P = this.game.player;
    if (P) P.netted = false;
    this.wrap.visible = this.cords.visible = false;
    this.wrap.removeFromParent();
    for (const e of this.game.shield?.units || []) if (e.freeR) { e.orbitR = e.freeR; e.orbitH = e.freeH; e.freeR = e.freeH = undefined; }
  }

  breakFree() {
    const G = this.game, P = G.player;
    this.letGo();
    this.phase = 'idle';
    this.wait = (EVERY[G.shield.level] || 8) + 2.5; // time to get away
    this.show({ hold: false });
    G.abilities.shock(P.pos.clone(), 7, _c.setRGB(0.15, 0.7, 1.3));
    G.fx.burst(P.pos, _c, 70, 20, 0.7, 0.45, 8);
    for (let i = 0; i < 26; i++) { // cut cord, falling round him
      const a = rand(0, TAU), v = rand(3, 9);
      G.fx.smoke.puff(_a.copy(P.pos).addScaledVector(UP, rand(-0.6, 0.8)), Math.cos(a) * v, rand(1, 6), Math.sin(a) * v, 0.06, rand(0.6, 1.1), 0.16, 0.12, 1, -14);
    }
    P.shake = Math.max(P.shake, 0.8);
    G.audio.netRip();
    G.flashSub('YOU TORE FREE');
  }

  arrest() {
    this.phase = 'arrest';
    this.t = 0;
    this.moved = false;
    this.show({ hold: false });
    this.el.arrestTitle.textContent = 'ARRESTED';
    this.el.arrestText.textContent = 'S.H.I.E.L.D. has taken you in';
    this.el.arrest.classList.add('on');
    this.game.audio.lose();
  }

  /** Behind the black: back at the plaza, whole, with a clean record. The score and the mission stand. */
  arresting() {
    const G = this.game, P = G.player;
    P.vel.set(0, 0, 0);
    if (!this.moved && this.t > ARREST * 0.55) {
      this.moved = true;
      for (const move of G.moves) move.reset();
      this.letGo();
      G.shield.standDown(false);
      G.proj.clear();
      const plaza = G.city.plaza || { x: 0, z: 0 }, { time, distance, topSpeed } = P;
      P.reset(_a.set(plaza.x, 1.5 * P.def.build.scale, plaza.z + 10), Math.PI * 0.25);
      Object.assign(P, { time, distance, topSpeed, lastHit: time - 10 });
      G.snapCamera = true;
      this.el.arrestTitle.textContent = 'RELEASED';
      this.el.arrestText.textContent = 'Back at the plaza, no longer wanted';
    }
    if (this.t > ARREST) this.reset();
  }

  // ------------------------------------------------------------
  // Around the player's own update
  // ------------------------------------------------------------
  before(input) {
    const up = input.t.up && !this.wasUp;
    this.wasUp = input.t.up;
    if (this.phase === 'held' && (input.hit('Space') || up)) this.tug();
  }

  /** Doubled up under the cords, heaving from side to side. */
  after(dt) {
    if (!this.caught || !this.wrap.visible) return;
    const m = this.game.player.model, { arms, legs, torso, head } = m.joints;
    const w = this.w = damp(this.w || 0, 1, 9, dt), heave = this.jolt * this.side, t = this.game.clock;
    lean(torso, 'x', 0.3 - this.jolt * 0.22, w);
    lean(torso, 'z', heave * 0.2 + Math.sin(t * 5) * 0.03, w);
    lean(torso, 'y', heave * 0.24, w);
    head.rotation.y += (heave * -0.3 - head.rotation.y) * w;
    for (const a of arms) { // forearms up in front, pushing the net off
      lean(a.sh, 'x', -0.5 - this.jolt * 0.35, w);
      lean(a.sh, 'z', a.side * (0.04 + this.jolt * 0.22), w);
      lean(a.el, 'x', -1.55 + this.jolt * 0.5, w);
      lean(a.el, 'y', a.side * -0.45, w);
    }
    for (const l of legs) {
      lean(l.hip, 'x', -0.42, w);
      lean(l.hip, 'z', l.side * 0.09, w);
      lean(l.knee, 'x', 0.8, w);
      lean(l.ankle, 'x', -0.38, w);
    }
    m.body.position.y -= 0.095 * w * this.game.player.def.build.scale;
  }

  /** Everything in view once, for the loading screen to draw: see Game.warmUp. */
  prime() {
    const P = this.game.player;
    P.model.body.add(this.wrap);
    for (const mesh of [this.beam, this.ring, this.sheet, this.wrap, this.cords]) mesh.visible = true;
    this.beam.position.copy(P.pos); this.ring.position.copy(P.pos); this.sheet.position.copy(P.pos);
  }
}
