import * as THREE from 'three';
import { clamp, lerp, rand, segPointDist } from '../core/util.js';

// Vikrant's own weapons, drawn from the core in his chest: a disc that comes back, a bow whose arrow
// splits, and a mace. abilities.js reads the keys, spends the energy and poses him; no suit has these.

const UP = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Color(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), _s = new THREE.Vector3();
const vec = () => new THREE.Vector3();

const RELEASE = 0.16;           // seconds into the throw at which the disc leaves the hand
const DISC_SPEED = 95, DISC_RANGE = 130, DISC_HITS = 4;
const DRAW = 0.7;               // seconds to a full draw of the bow
const ARROW_SPEED = 170, SPLIT = 0.14; // the arrow flies this long in one piece
export const LAND = 0.36;       // seconds into the swing at which the mace meets the ground

export const light = (k, opacity = 1) => new THREE.MeshBasicMaterial({ transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, userData: { k } });

/** The bow: limbs along z, bulging towards -y, which is where the fingers point. */
function buildBow(core, halo) {
  const bow = new THREE.Group();
  const limb = new THREE.CatmullRomCurve3([[0, 0.2, -0.78], [0, 0.03, -0.6], [0, -0.08, -0.28], [0, 0, 0], [0, -0.08, 0.28], [0, 0.03, 0.6], [0, 0.2, 0.78]].map((p) => new THREE.Vector3(...p)));
  bow.add(new THREE.Mesh(new THREE.TubeGeometry(limb, 40, 0.014, 6), core), new THREE.Mesh(new THREE.TubeGeometry(limb, 40, 0.045, 6), halo));
  for (const m of bow.children) m.frustumCulled = false;
  return bow;
}

/** The mace: the shaft along z, a ribbed head like a temple's gada. */
function buildMace(core, halo) {
  const mace = new THREE.Group(), mesh = (geometry, material, parent) => { const m = new THREE.Mesh(geometry, material); m.frustumCulled = false; parent.add(m); };
  mesh(new THREE.CylinderGeometry(0.022, 0.026, 1.25, 8).rotateX(Math.PI / 2).translate(0, 0, 0.4), core, mace);
  const head = new THREE.LatheGeometry([[0, -0.3], [0.09, -0.27], [0.24, -0.12], [0.29, 0.03], [0.23, 0.18], [0.09, 0.27], [0.05, 0.32], [0.07, 0.37], [0, 0.44]].map((p) => new THREE.Vector2(...p)), 12).rotateX(Math.PI / 2).translate(0, 0, 1.2);
  mesh(head, halo, mace);
  mesh(new THREE.TorusGeometry(0.29, 0.02, 5, 24).translate(0, 0, 1.23), core, mace);
  for (let i = 0; i < 6; i++) mesh(new THREE.TorusGeometry(0.27, 0.012, 4, 20, Math.PI).rotateZ(-Math.PI / 2).rotateY(Math.PI / 2).rotateZ((i / 6) * Math.PI * 2).translate(0, 0, 1.22), core, mace);
  return mace;
}

export class Arsenal {
  constructor(game, abilities) {
    this.game = game;
    this.abilities = abilities;
    this.group = new THREE.Group();
    game.scene.add(this.group);
    this.core = light(2.4); this.halo = light(0.9, 0.4);
    const mesh = (geometry, material, parent) => { const m = new THREE.Mesh(geometry, material); m.frustumCulled = false; parent.add(m); return m; };
    const rig = () => { const g = new THREE.Group(); g.visible = false; this.group.add(g); return g; };

    // the disc lies flat in its own XZ plane
    this.disc = rig();
    const flat = (g) => g.rotateX(Math.PI / 2);
    mesh(flat(new THREE.TorusGeometry(0.34, 0.022, 6, 40)), this.core, this.disc);
    mesh(flat(new THREE.RingGeometry(0.2, 0.44, 40)), this.halo, this.disc);
    mesh(flat(new THREE.TorusGeometry(0.1, 0.018, 6, 20)), this.core, this.disc);
    for (let i = 0; i < 12; i++) { // teeth round the rim, and spokes
      const a = (i / 12) * Math.PI * 2;
      mesh(new THREE.ConeGeometry(0.035, 0.13, 4).rotateZ(-Math.PI / 2).translate(0.41, 0, 0).rotateY(a), this.core, this.disc);
      if (i % 2) mesh(new THREE.BoxGeometry(0.24, 0.012, 0.012).translate(0.22, 0, 0).rotateY(a), this.core, this.disc);
    }
    this.ghosts = [0, 1, 2, 3, 4].map((i) => { const g = rig(); mesh(flat(new THREE.TorusGeometry(0.36 - i * 0.04, 0.03, 5, 28)), this.halo, g); return g; });
    this.past = this.ghosts.map(vec);

    this.bow = buildBow(this.core, this.halo); this.bow.visible = false; this.group.add(this.bow);
    const line = new THREE.CylinderGeometry(1, 1, 1, 5).rotateX(Math.PI / 2).translate(0, 0, 0.5);
    this.strings = [rig(), rig()]; this.strings.forEach((g) => mesh(line, this.core, g));
    const arrow = (g, k) => {
      mesh(new THREE.CylinderGeometry(0.012 * k, 0.012 * k, 0.8, 5).rotateX(Math.PI / 2).translate(0, 0, 0.4), this.core, g);
      mesh(new THREE.ConeGeometry(0.045 * k, 0.18, 4).rotateX(Math.PI / 2).translate(0, 0, 0.87), this.core, g);
      mesh(new THREE.CylinderGeometry(0.05 * k, 0.01, 0.9, 6).rotateX(Math.PI / 2).translate(0, 0, 0.45), this.halo, g);
      return g;
    };
    this.nocked = arrow(rig(), 1);
    this.pool = Array.from({ length: 24 }, () => arrow(rig(), 2.2));

    this.mace = buildMace(this.core, this.halo); this.mace.visible = false; this.group.add(this.mace);
    this.reset();
  }

  reset() {
    this.throwing = null; // { t } while the arm comes round
    this.flying = null;
    this.drawn = 0; this.drawing = false; this.loosed = 0;
    this.swing = null;
    this.arrows = [];
    this.fist = [0.2, 0.2];
    for (const g of this.group.children) g.visible = false;
  }

  cancel() { this.throwing = this.swing = null; this.drawing = false; this.drawn = 0; }

  get has() { return !!this.game.player.def?.hero; }
  /** The mace plants his feet; the others leave him free to move. */
  get locked() { return !!this.swing; }
  get pose() { return this.swing ? 'mace' : this.throwing ? 'throw' : this.drawing || this.loosed > 0 ? 'bow' : null; }

  // ---- the keys -----------------------------------------------------------------------------
  startDisc() {
    if (this.flying || this.throwing || this.drawing || !this.abilities.spend('disc')) return;
    this.throwing = { t: 0 };
    this.game.audio.roll();
  }

  startMace() {
    if (this.swing) return;
    if (!this.game.player.grounded) { this.game.flashSub('MACE NEEDS SOLID GROUND'); return; }
    if (!this.abilities.spend('mace')) return;
    this.cancel();
    this.swing = { t: 0 };
    this.game.audio.roll();
  }

  /** `held`: whether the bow's key is down and his hands are free; letting go looses the arrow. */
  holdBow(dt, held, free) {
    this.loosed -= dt;
    if (!free) { this.drawing = false; this.drawn = 0; return; }
    if (held && !this.throwing) {
      if (!this.drawing) {
        if (this.abilities.cd.bow > 0) return;
        if (this.game.player.energy < this.abilities.costOf('bow')) { this.game.flashSub('LOW POWER'); return; }
        this.drawing = true; this.drawn = 0;
        this.game.audio.lock();
      }
      const was = this.drawn;
      this.drawn = Math.min(1, this.drawn + dt / DRAW);
      if (was < 1 && this.drawn === 1) this.game.audio.lock();
    } else if (this.drawing) {
      this.drawing = false;
      if (this.abilities.spend('bow')) this.loose(Math.max(0.15, this.drawn));
      this.drawn = 0;
    }
  }

  // ---- every frame, once he has been posed ---------------------------------------------------
  update(dt) {
    const G = this.game, P = G.player, A = this.abilities;
    for (const m of [this.core, this.halo]) m.color.set(P.def.colors.glow).lerp(_c.setRGB(1, 1, 1), m === this.core ? 0.35 : 0).multiplyScalar(m.userData.k);
    const arms = P.model.joints.arms, hand = (i) => arms[i].hand.matrixWorld;
    const hold = (g, i, y, spin = 0) => { // laid across the palm
      _m.makeTranslation(0, y, 0);
      if (spin) _m.multiply(new THREE.Matrix4().makeRotationZ(spin));
      _m.premultiply(hand(i)).decompose(g.position, g.quaternion, g.scale);
      g.visible = true;
    };

    if (this.throwing) {
      this.throwing.t += dt;
      if (this.throwing.t < RELEASE) hold(this.disc, 1, -0.22, Math.PI / 2);
      else if (!this.throwing.gone) { this.throwing.gone = true; this.release(); }
      if (this.throwing.t > 0.38) this.throwing = null;
    } else if (!this.flying) this.disc.visible = false;
    if (this.flying) this.flyDisc(dt);
    this.trail();

    this.bow.visible = this.nocked.visible = false;
    this.strings.forEach((g) => { g.visible = false; });
    if (this.pose === 'bow' && P.alive) {
      hold(this.bow, 0, -0.09);
      const nock = this.drawing ? _b.set(0, -0.1, 0).applyMatrix4(hand(1)).clone() : _b.set(0, 0.2, 0).applyMatrix4(this.bow.matrixWorld.compose(this.bow.position, this.bow.quaternion, this.bow.scale)).clone();
      this.bow.updateMatrixWorld(true);
      this.strings.forEach((g, i) => this.stretch(g, _a.set(0, 0.2, i ? 0.78 : -0.78).applyMatrix4(this.bow.matrixWorld), nock, 0.005));
      if (this.drawing) {
        const grip = _a.set(0, 0, 0).applyMatrix4(this.bow.matrixWorld);
        this.nocked.position.copy(nock); this.nocked.quaternion.setFromUnitVectors(Z, _s.subVectors(grip, nock).normalize());
        this.nocked.scale.setScalar(0.7 + 0.3 * this.drawn); this.nocked.visible = true;
        if (Math.random() < this.drawn * 0.6) G.fx.sparks(grip, _c.setRGB(0.8, 2, 4), 1);
      }
    }

    this.mace.visible = false;
    if (this.swing) {
      hold(this.mace, 1, -0.1);
      this.swing.t += dt;
      if (this.swing.t >= LAND && !this.swing.landed) { this.swing.landed = true; A.fracture(true); }
      if (this.swing.t >= LAND + 0.5) this.swing = null;
    }
    this.flyArrows(dt);

    // open palms to shoot from, fists for everything he grips or strikes with
    const pose = this.pose, busy = G.melee?.move;
    const loose = P.grounded || P.fly > 0.5 ? 0.95 : 0.3, want = [pose ? 0.95 : loose, pose ? 0.95 : loose];
    if (busy || G.driving?.active) want[0] = want[1] = 0.95;
    for (const i of [0, 1]) {
      if (A.gunW > 0.3 && i === 1 && !pose) want[1] = 0;
      this.fist[i] = lerp(this.fist[i], want[i], 1 - Math.exp(-18 * dt));
      P.model.grip(i, this.fist[i]);
    }
  }

  stretch(g, from, to, width) {
    const length = _s.subVectors(to, from).length();
    g.position.copy(from); g.quaternion.setFromUnitVectors(Z, _s.divideScalar(length || 1)); g.scale.set(width, width, length); g.visible = true;
  }

  // ---- the disc ------------------------------------------------------------------------------
  release() {
    const G = this.game, from = this.disc.position.clone(), aim = this.abilities.aimPoint(vec());
    this.flying = { pos: from, dir: aim.sub(from).normalize(), t: 0, far: 0, back: false, struck: new Set(), home: new Set(), marks: this.abilities.markTargets(), spin: 0 };
    this.past.forEach((p) => p.copy(from));
    G.audio.zap();
  }

  flyDisc(dt) {
    const G = this.game, P = G.player, f = this.flying, damage = P.stats.missileDamage;
    f.t += dt; f.spin += dt * 26;
    const palm = P.model.palms[1].getWorldPosition(vec());
    let speed = DISC_SPEED;
    if (f.back) {
      speed = Math.max(110, P.speed * 1.6) + (f.t - f.turned) * 60;
      f.dir.copy(palm).sub(f.pos);
      if (f.dir.length() < speed * dt + 1 || f.t > 9) { // caught
        this.flying = null; this.disc.visible = false;
        G.fx.sparks(palm, _c.setRGB(0.8, 2.2, 4), 10); G.audio.lock();
        return;
      }
      f.dir.normalize();
    } else {
      const next = f.marks.find((e) => e.alive && !f.struck.has(e));
      if (next) f.dir.lerp(_a.subVectors(next.pos, f.pos).normalize(), Math.min(1, 14 * dt)).normalize();
      else if (f.marks.length) f.back = true;
    }
    const step = speed * dt, was = f.pos.clone();
    if (!f.back) {
      const reach = this.abilities.castRay(f.pos, f.dir, step + 0.5);
      if (reach < step + 0.4) { f.back = true; G.fx.sparks(f.pos, _c.setRGB(1, 2.4, 4), 16); G.audio.hit(); }
    }
    if (f.back && f.turned === undefined) f.turned = f.t;
    f.pos.addScaledVector(f.dir, step); f.far += step;
    const cut = f.back ? f.home : f.struck;
    for (const e of G.enemies.list) {
      if (!e.alive || cut.has(e) || segPointDist(was, f.pos, e.pos) > e.radius + 1.3) continue;
      cut.add(e);
      G.enemies.damage(e, damage * (f.back ? 0.5 : 0.95), e.pos);
      G.fx.sparks(e.pos, _c.setRGB(1, 2.6, 4.5), 18); G.audio.hit();
      P.shake = Math.max(P.shake, 0.18);
    }
    if (!f.back) {
      this.abilities.strikeBeam(was, f.pos, f.dir, 1);
      if (f.struck.size >= DISC_HITS || f.far > DISC_RANGE) f.back = true;
    }
    this.disc.visible = true; this.disc.position.copy(f.pos); this.disc.scale.setScalar(1.7);
    this.disc.quaternion.setFromAxisAngle(_a.crossVectors(UP, f.dir).normalize(), 0.18).multiply(_q.setFromAxisAngle(UP, f.spin));
  }

  trail() {
    if (this.flying) { for (let i = this.past.length - 1; i > 0; i--) this.past[i].lerp(this.past[i - 1], 0.6); this.past[0].lerp(this.flying.pos, 0.6); }
    this.ghosts.forEach((g, i) => { g.visible = !!this.flying; g.position.copy(this.past[i]); g.quaternion.copy(this.disc.quaternion); g.scale.setScalar(1.5 - i * 0.2); });
  }

  // ---- the bow -------------------------------------------------------------------------------
  loose(power) {
    const G = this.game, from = _a.set(0, -0.1, 0).applyMatrix4(G.player.model.joints.arms[0].hand.matrixWorld).clone();
    const dir = this.abilities.aimPoint(vec()).sub(from).normalize();
    this.shoot({ pos: from, dir, power, t: 0, whole: true, speed: ARROW_SPEED * (0.6 + 0.4 * power), marks: this.abilities.markTargets() });
    this.loosed = 0.22;
    G.fx.sparks(from, _c.setRGB(1, 2.6, 4.5), 12);
    G.player.shake = Math.max(G.player.shake, 0.12 + power * 0.15);
    G.audio.zap(); G.audio.roll();
  }

  shoot(arrow) {
    const mesh = this.pool.find((g) => !this.arrows.some((a) => a.mesh === g));
    if (mesh) this.arrows.push(Object.assign(arrow, { mesh }));
  }

  flyArrows(dt) {
    const G = this.game, damage = G.player.stats.missileDamage;
    for (const a of [...this.arrows]) {
      a.t += dt;
      const e = a.target?.alive ? a.target : null;
      if (e) a.dir.lerp(_a.subVectors(e.pos, a.pos).normalize(), Math.min(1, (3 + a.t * 26) * dt)).normalize();
      const was = a.pos.clone(), step = a.speed * dt, reach = this.abilities.castRay(a.pos, a.dir, step);
      a.pos.addScaledVector(a.dir, reach);
      const met = G.enemies.list.find((o) => o.alive && segPointDist(was, a.pos, o.pos) < o.radius + 1);
      if (met || reach < step - 0.01 || a.t > 2.2) {
        if (met || reach < step) {
          const share = a.whole ? 0.6 + 0.8 * a.power : 0.42;
          if (met) G.enemies.damage(met, damage * share, a.pos);
          this.abilities.hurtEnemies(a.pos, 3.5, damage * share * 0.35);
          this.abilities.harm(a.pos, 2, 1);
          G.fx.burst(a.pos, _c.setRGB(0.8, 2.2, 4.5), a.whole ? 26 : 12, 16, 0.3, 0.45);
          G.audio.from(a.pos, () => G.audio.hit(), 80);
        }
        a.mesh.visible = false;
        this.arrows.splice(this.arrows.indexOf(a), 1);
        continue;
      }
      this.abilities.strikeBeam(was, a.pos, a.dir, 0.5);
      if (a.whole && a.t >= SPLIT && a.power > 0.4) { this.split(a); continue; }
      a.mesh.visible = true; a.mesh.position.copy(a.pos); a.mesh.quaternion.setFromUnitVectors(Z, a.dir); a.mesh.scale.setScalar(a.whole ? 1.5 : 1);
    }
  }

  /** One arrow becomes a fan of up to seven, each after an enemy of its own if there are enough. */
  split(a) {
    const count = 3 + Math.round(4 * a.power), marks = a.marks.filter((e) => e.alive);
    a.mesh.visible = false;
    this.arrows.splice(this.arrows.indexOf(a), 1);
    const side = _b.crossVectors(a.dir, UP).normalize().clone(), up = _a.crossVectors(side, a.dir).clone();
    for (let i = 0; i < count; i++) {
      const turn = (i / count) * Math.PI * 2, wide = marks.length ? 0.3 : 0.05;
      const dir = a.dir.clone().addScaledVector(side, Math.cos(turn) * wide).addScaledVector(up, Math.sin(turn) * wide).normalize();
      this.shoot({ pos: a.pos.clone(), dir, power: a.power, t: 0, whole: false, speed: a.speed * rand(0.8, 1), target: marks[i % marks.length] });
    }
    this.game.fx.burst(a.pos, _c.setRGB(0.8, 2.2, 4.5), 20, 14, 0.25, 0.4);
  }

  // ---- how he stands with them: called from Abilities.applyPose --------------------------------
  strike(name, { arm, leg, mix, point }, w) {
    const P = this.game.player, { arms, torso } = P.model.joints, body = P.model.body;
    if (name === 'throw') {
      const u = clamp((this.throwing?.t ?? 1) / RELEASE, 0, 1), after = clamp(((this.throwing?.t ?? 1) - RELEASE) / 0.2, 0, 1);
      arm(1, lerp(-0.7, point(P.pitch), u), lerp(1.1, 0.05, u) - after * 0.5, lerp(-1.1, -0.05, u));
      arm(0, lerp(-0.9, 0.4, u), 0.35, -0.6);
      torso.rotation.y += lerp(-0.75, 0.45, u) * w;
    } else if (name === 'bow') {
      const d = this.drawing ? this.drawn : 0;
      torso.rotation.y -= 0.7 * w;
      arm(0, point(P.pitch), 0.7, -0.03); mix(arms[0].el.rotation, 'y', 0); mix(arms[0].hand.rotation, 'x', 0);
      arm(1, point(P.pitch) + 0.12, lerp(-0.5, 0.95, d), lerp(-0.4, -2.25, d));
    } else if (name === 'mace') {
      const t = this.swing?.t ?? LAND, up = clamp(t / 0.22, 0, 1), down = clamp((t - 0.22) / (LAND - 0.22), 0, 1) ** 2;
      for (const i of [0, 1]) {
        arm(i, lerp(lerp(-0.6, -2.9, up), -0.75, down), -0.12, lerp(-0.9 * up, -0.15, down));
        mix(arms[i].hand.rotation, 'x', lerp(-0.2, 1.15, down));
      }
      torso.rotation.x += lerp(-0.3 * up, 0.55, down) * w;
      leg(0, lerp(-0.2, -1.0, down), lerp(0.3, 1.15, down), lerp(-0.1, -0.15, down)); leg(1, lerp(0.15, 0.35, down), lerp(0.2, 0.75, down), 0.2);
      body.position.y -= 0.24 * down * w;
    }
  }
}
