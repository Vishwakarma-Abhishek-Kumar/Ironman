import * as THREE from 'three';
import { bodied } from './glow.js';
import { clamp, rand } from '../core/util.js';

// The power each suit brings, in the place the ward field has in Vikrant's own (abilities.js pays for it and keeps
// its wait). What they do to enemies is kept on the enemy itself: `frozen` and `burning`, seconds left.

const UP = new THREE.Vector3(0, 1, 0), FLIES = /^(drone|heavy)$/;
const CLOAK = 6, SHOWN = 0.9;             // seconds unseen, and seen again after a shot
const FIRE = 55, BURN = 4;                // metres, seconds
const COLD = 70, FROZEN = 5;
const JUMP = 60, JOLT = 12;               // metres, and how far off his arrival is felt
const STAR = 4, PULL = 55, MOUTH = 14;    // seconds, metres, and within which shots are swallowed
const DRINK = 5;
const DRIVE = 8;
const MOST = 32;                          // blocks of ice at once
const _v = new THREE.Vector3(), _d = new THREE.Vector3(), _c = new THREE.Color(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3();

export class SuitPower {
  constructor(game, abilities) {
    this.game = game; this.abilities = abilities;
    const group = (this.group = new THREE.Group());
    game.scene.add(group);
    const add = (mesh) => { mesh.visible = false; mesh.frustumCulled = false; group.add(mesh); return mesh; };
    const glow = (opacity) => new THREE.MeshBasicMaterial({ transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false });
    this.shellMat = bodied(glow(0.5), 'shell', 2.2);
    this.shell = add(new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), this.shellMat));
    this.iceMat = bodied(new THREE.MeshBasicMaterial({ color: new THREE.Color(0.12, 0.62, 1.5), transparent: true, opacity: 0.8, depthWrite: false }), 'shell', 0.8);
    this.ice = add(new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), this.iceMat, MOST));
    this.star = add(new THREE.Group());
    this.holeMat = new THREE.MeshBasicMaterial({ color: 0x000000 });
    this.diskMat = glow(0.9); this.haloMat = bodied(glow(0.8), 'shell', 1.6);
    this.disk = new THREE.Mesh(new THREE.TorusGeometry(1.9, 0.09, 6, 64).rotateX(Math.PI / 2), this.diskMat);
    this.disk2 = new THREE.Mesh(new THREE.TorusGeometry(2.5, 0.04, 6, 64).rotateX(Math.PI / 2), this.diskMat);
    this.star.add(new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), this.holeMat), new THREE.Mesh(new THREE.SphereGeometry(1.35, 24, 16), this.haloMat), this.disk, this.disk2);
    this.reset();
  }

  get name() { return this.game.player.def?.power?.id || 'ward'; }

  /** What lasts, and how much of it is left, 1 to 0: for the display. */
  get lasting() {
    return Math.max(0, this.cloakT / CLOAK, this.starT / STAR, this.drinkT / DRINK, this.driveT / DRIVE);
  }

  reset() {
    const P = this.game.player;
    if (this.cloakT > 0) P.model?.ghost(false);
    this.cloakT = this.shownT = this.starT = this.drinkT = this.drunk = this.driveT = this.popT = this.tick = 0;
    if (P) { P.hidden = false; P.drive = 1; P.free = false; }
    if (this.game.enemies) this.game.enemies.boost = 1;
    for (const o of this.group.children) o.visible = false;
  }

  /** Runs the suit's power, its cost being paid. */
  start() {
    const G = this.game, P = G.player, glow = _c.set(P.def.colors.glow);
    G.stats.powers = (G.stats.powers || 0) + 1;
    switch (this.name) {
      case 'cloak':
        this.cloakT = CLOAK; this.shownT = 0;
        P.lastSeen = (P.lastSeen || new THREE.Vector3()).copy(P.pos);
        G.fx.burst(P.pos, glow.multiplyScalar(1.6), 40, 7, 0.7, 0.8);
        G.audio.chime();
        break;
      case 'inferno': this.inferno(); break;
      case 'freeze': this.freeze(); break;
      case 'blink': this.blink(); break;
      case 'gravity': {
        const at = this.abilities.aimPoint(_v);
        _d.subVectors(at, P.pos);
        let far = clamp(_d.length() - 3, 12, 45), best = 0.9;
        _d.normalize();
        for (const e of G.enemies.list) { // beside the enemy nearest his aim, if there is one
          if (!e.alive) continue;
          const d = e.pos.distanceTo(P.pos), near = d < 130 ? _s.subVectors(e.pos, P.pos).dot(_d) / (d || 1) : 0;
          if (near > best) { best = near; far = Math.max(12, d); }
        }
        this.star.position.copy(P.pos).addScaledVector(_d, far);
        this.star.position.y = Math.max(this.star.position.y, G.city.heightAt(this.star.position.x, this.star.position.z, this.star.position.y) + 6);
        this.starT = STAR; this.tick = 0;
        G.audio.charge(0.6);
        break;
      }
      case 'surge': this.drinkT = DRINK; this.drunk = 0; G.audio.chime(); break;
      case 'overdrive':
        this.driveT = DRIVE;
        this.abilities.shock(P.pos.clone(), 16, glow.set(0xffa62e).multiplyScalar(1.1));
        G.fx.burst(P.pos, _c, 60, 30, 0.5, 0.45);
        P.shake = Math.max(P.shake, 0.7);
        G.audio.charge(0.4); G.audio.boom(0.8);
        break;
    }
  }

  /** Damage on its way to him; what is left of it. Celestial's drinks it. */
  absorb(amount) {
    if (this.drinkT <= 0) return amount;
    const P = this.game.player;
    this.drunk += amount; this.popT = 1;
    P.energy = Math.min(P.stats.maxEnergy, P.energy + amount * 1.5);
    this.game.audio.lock();
    return 0;
  }

  inferno() {
    const G = this.game, P = G.player, at = P.pos.clone();
    this.abilities.shock(at, FIRE, _c.setRGB(1.5, 0.42, 0.05));
    for (let i = 0; i < 90; i++) { // tongues of it, out and up
      const a = rand(0, Math.PI * 2), v = rand(30, 95), up = rand(-4, 14);
      _c.setRGB(rand(0.7, 1.3), rand(0.1, 0.34), 0.015);
      G.fx.emit(at.x, at.y, at.z, Math.cos(a) * v, up, Math.sin(a) * v, _c, rand(0.5, 1.1), rand(1.2, 3), 2.2, -5);
    }
    this.abilities.hurtEnemies(at, FIRE, P.stats.missileDamage * 1.15);
    for (const e of G.enemies.list) if (e.alive && e.pos.distanceTo(at) < FIRE + e.radius) e.burning = BURN;
    this.abilities.harm(at, 16);
    this.abilities.burstT = 0.35;
    P.shake = Math.max(P.shake, 0.9);
    G.audio.boom(1.7);
  }

  freeze() {
    const G = this.game, P = G.player, at = P.pos.clone();
    this.abilities.shock(at, COLD, _c.setRGB(0.7, 1.7, 2.6));
    for (let i = 0; i < 70; i++) {
      const a = rand(0, Math.PI * 2), v = rand(20, 75);
      _c.setRGB(1, 1.8, 2.4);
      G.fx.emit(at.x, at.y, at.z, Math.cos(a) * v, rand(-3, 10), Math.sin(a) * v, _c, rand(0.5, 1.1), rand(0.4, 1.4), 1.8, 6);
    }
    for (const e of G.enemies.list) if (e.alive && e.pos.distanceTo(at) < COLD + e.radius) { e.frozen = e.type === 'carrier' ? FROZEN / 2 : FROZEN; e.vel.set(0, 0, 0); }
    this.abilities.burstT = 0.35;
    P.shake = Math.max(P.shake, 0.4);
    G.audio.chime(); G.audio.boom(0.7);
  }

  blink() {
    const G = this.game, P = G.player, from = P.pos.clone(), A = this.abilities;
    G.camera.getWorldDirection(_d);
    _d.subVectors(A.aimPoint(_v), from).normalize();
    if (P.grounded && _d.y < 0.05) { _d.y = 0.02; _d.normalize(); } // along the street, not into it
    let far = Math.max(0, A.castRay(from, _d, JUMP) - P.radius * 2.2);
    // never to where he would not fit
    while (far > 2 && G.city.pointInside(_v.copy(from).addScaledVector(_d, far), true)) far -= 2;
    const to = from.clone().addScaledVector(_d, far), foot = 0.98 * P.def.build.scale, floor = A.floorAt(to, foot);
    to.y = Math.max(to.y, floor.y + foot + (floor.wet ? 1 : 0));
    const glow = _c.set(P.def.colors.glow).multiplyScalar(2);
    for (let i = 0; i < 26; i++) { _v.lerpVectors(from, to, i / 25); G.fx.emit(_v.x + rand(-0.4, 0.4), _v.y + rand(-0.8, 0.8), _v.z + rand(-0.4, 0.4), 0, 0, 0, glow, 0.25 + i * 0.012, 1.3, 0); }
    G.fx.burst(from, glow, 30, 10, 0.5, 0.9);
    P.pos.copy(to); // prevPos stays behind, so that rings and shards on the way still count
    G.fx.burst(to, glow, 45, 20, 0.5, 0.9);
    G.fx.ring(to, JOLT, glow, 0.4);
    A.hurtEnemies(to, JOLT, P.stats.missileDamage * 0.8);
    P.shake = Math.max(P.shake, 0.35);
    G.audio.zap(); G.audio.roll();
  }

  update(dt) {
    const G = this.game, P = G.player, glow = P.def.colors.glow;
    this.popT = Math.max(0, this.popT - dt * 4);
    if (!P.alive && this.lasting) this.reset();

    if (this.cloakT > 0) {
      this.cloakT -= dt;
      const A = this.abilities, busy = G.input.fire || A.beamsOn || A.core || A.sweeping || A.queue || G.melee.move || A.arsenal.locked;
      this.shownT = busy ? SHOWN : this.shownT - dt;
      const unseen = this.cloakT > 0 && this.shownT <= 0;
      if (unseen !== P.hidden) P.model.ghost(unseen);
      P.hidden = unseen;
      if (!unseen) P.lastSeen.copy(P.pos);
      if (this.cloakT <= 0) { G.fx.burst(P.pos, _c.set(glow).multiplyScalar(1.6), 24, 6, 0.5, 0.7); G.audio.chime(); }
    }

    if (this.starT > 0) this.pull(dt);

    if (this.drinkT > 0) {
      this.drinkT -= dt;
      if (this.drinkT <= 0 && P.alive) {
        const at = P.pos.clone(), reach = 85;
        this.abilities.shock(at, reach, _c.set(glow).multiplyScalar(2.4));
        G.fx.burst(at, _c, 90, 48, 0.6, 1);
        this.abilities.hurtEnemies(at, reach, P.stats.missileDamage * 0.6 + Math.min(260, this.drunk * 3));
        P.heal(Math.min(P.stats.maxHp * 0.3, this.drunk * 0.5));
        P.shake = Math.max(P.shake, 0.7);
        G.audio.boom(1.3);
      }
    }
    if (this.driveT > 0) {
      this.driveT -= dt;
      if (Math.random() < dt * 40) G.fx.emit(P.pos.x + rand(-0.5, 0.5), P.pos.y + rand(-0.9, 0.9), P.pos.z + rand(-0.5, 0.5), 0, rand(1, 4), 0, _c.set(0xffd27a).multiplyScalar(2), 0.45, 0.45, 1);
      P.model.charge = 1;
    }
    const on = this.driveT > 0;
    P.drive = on ? 1.3 : 1; P.free = on; G.enemies.boost = on ? 1.6 : 1;

    const about = this.drinkT > 0 || on;
    this.shell.visible = about && P.alive;
    if (this.shell.visible) {
      this.shell.position.copy(P.pos);
      this.shell.scale.setScalar(on ? 1.35 + Math.sin(this.driveT * 20) * 0.03 : 1.5 + Math.sin(this.drinkT * 9) * 0.05 + this.popT * 0.25);
      this.shellMat.color.set(on ? 0xffd27a : glow).multiplyScalar(1.5);
      this.shellMat.opacity = (on ? 0.22 : 0.42) + this.popT * 0.5;
    }

    // what goes on happening to them
    let n = 0;
    for (const e of G.enemies.list) {
      if (!e.alive) continue;
      if (e.burning > 0) {
        e.burning -= dt;
        if (Math.random() < dt * 30) G.fx.emit(e.pos.x + rand(-1, 1) * e.radius * 0.6, e.pos.y + rand(0, 1) * e.radius * 0.5, e.pos.z + rand(-1, 1) * e.radius * 0.6, 0, rand(3, 7), 0, _c.setRGB(3, rand(0.7, 1.4), 0.15), 0.5, rand(1, 2.2), 1);
        e.scorch = (e.scorch || 0) - dt;
        if (e.scorch <= 0) { e.scorch = 0.5; G.enemies.damage(e, P.stats.missileDamage * 0.12, e.pos); }
      }
      if (e.alive && e.frozen > 0 && n < MOST) {
        _q.setFromAxisAngle(UP, e.seed);
        this.ice.setMatrixAt(n++, _m.compose(_v.copy(e.pos).addScaledVector(UP, FLIES.test(e.type) || e.type === 'carrier' ? 0 : e.radius * 0.5), _q, _s.setScalar(e.radius * 1.25 * Math.min(1, e.frozen * 4))));
      }
    }
    this.ice.count = n; this.ice.visible = n > 0;
    if (n) this.ice.instanceMatrix.needsUpdate = true;
  }

  pull(dt) {
    const G = this.game, at = this.star.position, grown = Math.min(1, (STAR - this.starT) * 3) * Math.min(1, this.starT * 5);
    this.starT -= dt;
    this.star.visible = this.starT > 0;
    this.star.scale.setScalar(0.01 + 3.2 * grown);
    this.disk.rotation.set(0.45, this.starT * 5, 0.2); this.disk2.rotation.set(-0.3, -this.starT * 3, 0.5);
    this.diskMat.color.set(G.player.def.colors.glow).multiplyScalar(2); this.haloMat.color.copy(this.diskMat.color);
    for (let i = 0; i < 2; i++) { // light falls in
      _d.set(rand(-1, 1), rand(-1, 1), rand(-1, 1)).normalize(); const r = rand(10, 24);
      G.fx.emit(at.x + _d.x * r, at.y + _d.y * r, at.z + _d.z * r, -_d.x * r * 2.2, -_d.y * r * 2.2, -_d.z * r * 2.2, this.diskMat.color, 0.42, 0.7, 0);
    }
    this.tick -= dt;
    const bite = this.tick <= 0;
    if (bite) this.tick = 0.25;
    for (const e of G.enemies.list) {
      if (!e.alive) continue;
      const d = e.pos.distanceTo(at);
      if (d > PULL + e.radius) continue;
      if (FLIES.test(e.type) && d > 4) {
        const speed = Math.min(d / dt * 0.5, 55 * (1 - d / (PULL * 1.3)) + 12);
        e.vel.subVectors(at, e.pos).multiplyScalar(speed / d);
        e.pos.addScaledVector(e.vel, dt);
      }
      if (bite) G.enemies.damage(e, G.player.stats.missileDamage * (d < 16 ? 0.16 : 0.07), e.pos);
    }
    for (const p of G.proj.list) if (p.owner === 'enemy' && p.pos.distanceTo(at) < MOUTH) p.life = 0;
    if (this.starT <= 0) {
      this.abilities.shock(at.clone(), 24, _c.set(G.player.def.colors.glow).multiplyScalar(2.4));
      G.fx.explosion(at, 1.5);
      this.abilities.hurtEnemies(at, 24, G.player.stats.missileDamage * 1.2);
      G.audio.from(at, () => G.audio.boom(1.8), 120);
    }
  }
}
