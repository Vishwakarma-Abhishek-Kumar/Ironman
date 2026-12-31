import * as THREE from 'three';
import { clamp, lerp, damp, angleDiff, segPointDist } from '../core/util.js';

// Close combat: the moves in the 'Close combat' group of controls.js. before() reads the keys ahead of
// the player's physics; after() carries the suit in short collided steps and poses it on top of the
// walk and flight animation, which starts afresh every frame. Only enemies are ever damaged.

const HOVER_Y = -0.35; // as in player.js
const REACH = 12;       // J closes up to this far from an enemy's surface
const KNEE_REACH = 19;  // the knee flip starts from further out
const PARRY = 0.22;     // s after pressing K in which a hit is turned aside
const BLOCK = 0.2;      // share of a hit that gets through a raised guard
const RAM_SPEED = 120 / 3.6, RAM_GAP = 2;
const FINISH = 100;     // damage of the follow-up

// at: when the blow lands, end: when the move is over (s)
const HITS = {
  jab: { at: 0.12, end: 0.28, dmg: 12 },
  cross: { at: 0.12, end: 0.28, dmg: 14 },
  haymaker: { at: 0.2, end: 0.48, dmg: 24 },
  uppercut: { at: 0.2, end: 0.5, dmg: 30 },
  knee: { at: 0.18, end: 0.18, dmg: 26 },
};

const SPARK = new THREE.Color(3, 2.2, 1), TURNED = new THREE.Color(0.8, 2.4, 3.5);
const _c = new THREE.Vector3(), _d = new THREE.Vector3(), _at = new THREE.Vector3(), _dest = new THREE.Vector3();
const _step = new THREE.Vector3(), _part = new THREE.Vector3(), _from = new THREE.Vector3(), _eye = new THREE.Vector3();
const hitInfo = { hit: false, nx: 0, ny: 0, nz: 0 };

const smooth = (v) => { const t = clamp(v, 0, 1); return t * t * (3 - 2 * t); };
const grounded = (e) => !!e.aimPos || e.type === 'crawler' || e.type === 'truck';

/** The middle of an enemy: ground machines keep their origin at their feet. */
function centre(e, out) {
  out.copy(e.aimPos || e.pos);
  if (e.type === 'crawler' || e.type === 'truck') out.y += 1.8;
  return out;
}

const turn = (joint, axis, to, w) => { joint.rotation[axis] = lerp(joint.rotation[axis], to, w); };
function poseArm(a, x, z, elbow, w) {
  turn(a.sh, 'x', x, w); turn(a.sh, 'z', z, w);
  turn(a.el, 'x', elbow, w); turn(a.el, 'y', 0, w); turn(a.el, 'z', 0, w);
}
function poseLeg(l, hip, knee, w) {
  turn(l.hip, 'x', hip, w); turn(l.knee, 'x', knee, w);
  turn(l.ankle, 'x', clamp(-(hip + knee) * 0.8, -0.8, 0.6), w);
}

export class Melee {
  constructor(game) { this.game = game; this.reset(); }

  reset() {
    this.move = null; this.focus = null; this.face = null;
    this.seen = new Set(); this.rammed = new Map();
    this.chain = 0; this.chainT = 0; this.restT = 0;
    this.guarding = false; this.guardW = 0; this.parryT = 0; this.parryCd = 0; this.sweepT = 0;
    this.safe = 0; this.time = 0; this.preSpeed = 0;
    this.holdJ = this.holdW = this.holdS = this.punchE = this.guardQ = false;
  }

  /** True while a move has the suit: the game blanks movement input. */
  get locked() {
    const P = this.game.player;
    return this.move ? this.move.hold : this.guarding && (P.grounded || P.speed < 30);
  }

  before(dt, input) {
    const g = this.game, P = g.player;
    if (!P.alive || g.freezePlayer) {
      this.move = null; this.face = null; this.guarding = false; this.parryT = this.safe = 0;
      return;
    }
    this.time += dt;
    this.parryT -= dt; this.parryCd -= dt; this.safe -= dt; this.sweepT -= dt; this.restT -= dt;
    if (!this.move) this.chainT -= dt;
    if (this.focus && (!this.focus.alive || this.focus.pos.distanceTo(P.pos) > 300)) this.focus = null;
    if (input.hit('Tab')) this.cycle();
    // another kind of move has the suit: no punching or guarding until it lets go
    if (g.tricks?.locked || g.maneuvers?.locked || g.abilities?.locked) { this.move = null; this.guarding = false; return; }
    this.preSpeed = P.speed;
    if (P.powerless) this.move = null;
    // E and Q are the easy keys, J, K and L the old ones. E is only a punch if it was not used on a shop first,
    // nor to put a car down; Q is a dodge with a direction, and otherwise the guard.
    const tapE = input.hit('KeyE') && !g.abilities.carrying, tapQ = input.hit('KeyQ');
    const lean = tapQ && (input.down('KeyA', 'ArrowLeft') !== input.down('KeyD', 'ArrowRight') || (P.grounded && input.down('KeyS', 'ArrowDown')));
    this.punchE = tapE || (this.punchE && input.down('KeyE'));
    this.guardQ = (tapQ && !lean) || (this.guardQ && input.down('KeyQ'));
    const punch = tapE || input.hit('KeyJ');
    this.holdJ = this.punchE || input.down('KeyJ');
    this.holdW = input.down('KeyW', 'ArrowUp');
    this.holdS = input.down('KeyS', 'ArrowDown');

    // guard: punches can be broken off into it, the other moves cannot
    if ((input.hit('KeyK') || (tapQ && !lean)) && (!this.move || this.move.punch)) {
      this.move = null; this.chain = 0; this.chainT = 0;
      if (this.parryCd <= 0) this.parryT = PARRY; // hammering K does not hold the window open
      this.parryCd = 0.45;
    }
    this.guarding = !this.move && (this.guardQ || input.down('KeyK') || this.parryT > 0);

    if ((lean || input.hit('KeyL')) && !this.guarding && (!this.move || this.move.punch)) this.evade(input);

    if (punch && this.move?.punch) this.move.queued = true;
    if (!this.move && !this.guarding && this.restT <= 0 && (this.holdJ || punch)) this.strike();

    const m = this.move;
    if (!m) return;
    // a direction added just after the punch began still counts
    if (!m.landed && m.kind === 'cross' && this.holdS) {
      const target = this.pick(KNEE_REACH, true);
      if (target) this.begin('knee', target);
    } else if (!m.landed && m.kind === 'haymaker' && this.holdW) {
      m.kind = 'uppercut'; m.dmg = HITS.uppercut.dmg;
    } else if (m.kind === 'flip' && !m.fired && (input.hit('Digit2') || input.altPressed)) {
      m.fired = true; m.fireT = m.t;
      input.pressed.delete('Digit2'); input.altPressed = false; // no salvo as well
      this.followup(m.target);
    } else if (m.kind === 'backroll' && m.t > m.end * 0.45 && input.down('Space')) {
      this.move = null;
      P.grounded = false; P.vel.set(0, 24, 0);
      g.audio.roll();
      return;
    }
    // a little upward speed stops the physics setting the suit straight back down as it lifts
    if (this.move.hold) P.vel.set(0, !P.grounded && this.move.up ? 2 : 0, 0);
  }

  after(dt) {
    const g = this.game, P = g.player;
    if (!P.alive || g.freezePlayer) return;
    let m = this.move;
    if (m) {
      const was = m.t;
      m.t += dt;
      this.drive(m, was, dt);
      if (HITS[m.kind] && !m.landed && m.t >= m.at) {
        m.landed = true;
        this.impact(m);
        if (m.kind === 'knee') this.flip(m.target);
      }
      if (this.move === m && m.t >= m.end) this.finish(m);
      m = this.move;
    }
    if (!this.locked && P.boosting) {
      const speed = Math.max(this.preSpeed, P.speed);
      if (speed > RAM_SPEED) this.ram(speed);
    }

    // keep the body turned to whoever is being fought, unless flying flat out
    const e = m?.target?.alive ? m.target : this.focus?.alive ? this.focus : null;
    if (e && (m?.hold || P.grounded || (P.fly < 0.4 && !P.boosting))) {
      centre(e, _c);
      this.face ??= P.bodyYaw;
      this.face += angleDiff(this.face, Math.atan2(P.pos.x - _c.x, P.pos.z - _c.z)) * (1 - Math.exp(-18 * dt));
      P.bodyYaw = this.face;
    } else this.face = null;
    P.model.root.rotation.y = P.bodyYaw + Math.PI;
    P.model.root.position.copy(P.pos);
    if (this.focus?.alive) g.lock = this.focus;

    this.pose(dt);
  }

  /** Damage that gets through to the suit. `from` is where the hit came in, or null for a crash. */
  absorb(amount, from) {
    if (!from) return amount;
    if (this.safe > 0) return 0;
    if (this.parryT > 0) { this.parry(from); return 0; }
    if (this.guarding) { this.game.fx.sparks(from, SPARK, 6); return amount * BLOCK; }
    return amount;
  }

  parry(from) {
    const { fx, audio, enemies, player: P } = this.game;
    this.sweepT = 0.22;
    fx.sparks(from, TURNED, 24);
    audio.hit();
    // anyone close enough to have struck gets it straight back
    for (const e of enemies.list) {
      if (e.alive && centre(e, _c).distanceTo(P.pos) - e.radius < 8) { this.hurt(e, 20, _c); break; }
    }
  }

  /** Tab: the nearest enemy, then the next nearest not yet visited. */
  cycle() {
    const { enemies, player: P, audio } = this.game;
    const list = enemies.list.filter((e) => e.alive && e.pos.distanceTo(P.pos) < 200)
      .sort((a, b) => a.pos.distanceTo(P.pos) - b.pos.distanceTo(P.pos));
    if (!this.focus) this.seen.clear();
    let next = list.find((e) => e !== this.focus && !this.seen.has(e));
    if (!next) { this.seen.clear(); next = list.find((e) => e !== this.focus) || list[0]; }
    this.focus = next || null;
    this.game.lock = this.focus;
    if (next) { this.seen.add(next); audio.lock(); }
  }

  /** The focused enemy if it can be got at, or else the nearest that can. */
  pick(range, fromCentre = false) {
    const { player: P, city, enemies } = this.game;
    if (P.powerless) return null;
    _eye.copy(P.pos).y += 0.5 * P.def.build.scale;
    const gap = (e) => centre(e, _c).distanceTo(P.pos) - (fromCentre ? 0 : e.radius);
    const open = (e) => {
      if (!e.alive || gap(e) > range) return false; // gap() leaves the enemy's centre in _c
      return city.lineClear(_eye, _c, 0.8);
    };
    if (this.focus && open(this.focus)) return this.focus;
    let best = null, near = Infinity;
    for (const e of enemies.list) {
      if (!open(e)) continue;
      const d = gap(e);
      if (d < near) { near = d; best = e; }
    }
    return best;
  }

  /** The next blow of the chain. */
  strike() {
    if (this.chainT <= 0) this.chain = 0;
    this.chain = (this.chain % 3) + 1;
    let kind = ['jab', 'cross', 'haymaker'][this.chain - 1];
    if (this.chain === 3 && this.holdW) kind = 'uppercut';
    let target = null;
    if (this.chain === 2 && this.holdS) {
      target = this.pick(KNEE_REACH, true);
      if (target) kind = 'knee';
    }
    this.begin(kind, target || this.pick(REACH));
  }

  begin(kind, target) {
    const P = this.game.player;
    const m = { kind, ...HITS[kind], t: 0, target, punch: kind !== 'knee', landed: false, queued: false, up: false };
    // a punch at thin air does not stop a suit in full flight
    m.hold = !!target || P.grounded || P.speed < 30;
    if (target) { const reach = Math.min(0.22, P.pos.distanceTo(centre(target, _c)) / 90); m.at += reach; m.end += reach; }
    this.move = m;
    if (kind === 'haymaker' || kind === 'uppercut' || kind === 'knee') this.game.audio.roll();
  }

  finish(m) {
    this.move = null;
    if (!m.punch) return;
    if (this.chain >= 3) { this.chain = 0; this.chainT = 0; this.restT = 0.3; return; }
    this.chainT = 0.45;
    if (this.holdJ || m.queued) this.strike();
  }

  evade(input) {
    const P = this.game.player;
    if (P.powerless) return;
    const side = (input.down('KeyD', 'ArrowRight') ? 1 : 0) - (input.down('KeyA', 'ArrowLeft') ? 1 : 0);
    let m;
    if (P.grounded && input.down('KeyS', 'ArrowDown')) {
      m = { kind: 'backroll', end: 0.6, dist: 4, rise: 0, dir: new THREE.Vector3(Math.sin(P.bodyYaw), 0, Math.cos(P.bodyYaw)) };
    } else if (side) {
      if (!this.focus) P.bodyYaw = P.yaw;
      m = { kind: 'dodge', end: 0.32, dist: P.grounded ? 3.5 : 11, rise: 0, dir: new THREE.Vector3(Math.cos(P.yaw), 0, -Math.sin(P.yaw)).multiplyScalar(side) };
    } else return;
    this.move = Object.assign(m, { t: 0, hold: true, up: false });
    this.safe = m.kind === 'dodge' ? 0.3 : 0.4;
    this.chain = 0; this.chainT = 0;
    this.game.audio.roll();
  }

  /** Off the knee: over backwards and away from the target. */
  flip(target) {
    const P = this.game.player;
    const dir = new THREE.Vector3(Math.sin(P.bodyYaw), 0, Math.cos(P.bodyYaw));
    if (target) {
      centre(target, _c);
      _d.set(P.pos.x - _c.x, 0, P.pos.z - _c.z);
      if (_d.lengthSq() > 1e-4) dir.copy(_d).normalize();
    }
    this.move = { kind: 'flip', t: 0, end: 0.65, dist: 6, rise: 1.6, dir, target, hold: true, up: true, fired: false, fireT: 0 };
    this.chain = 0; this.chainT = 0; this.restT = 0.2;
  }

  followup(e) {
    const { player: P, city, fx, audio } = this.game;
    if (!e?.alive) return;
    const to = centre(e, new THREE.Vector3());
    if (!city.lineClear(P.pos, to, 1)) return;
    const color = new THREE.Color(P.def.colors.glow).multiplyScalar(3);
    P.model.root.updateMatrixWorld(true);
    for (const palm of P.model.palms) {
      const from = palm.getWorldPosition(new THREE.Vector3());
      for (let i = 0; i < 24; i++) {
        _at.lerpVectors(from, to, i / 24);
        fx.emit(_at.x, _at.y, _at.z, 0, 0, 0, color, 0.2, 0.9, 0);
      }
    }
    audio.missile();
    this.hurt(e, FINISH, to);
  }

  hurt(e, amount, at) {
    const { enemies, fx, player: P } = this.game;
    const point = at.clone();
    fx.sparks(point, SPARK, 14);
    P.shake = Math.max(P.shake, 0.35);
    enemies.damage(e, amount, point);
  }

  impact(m) {
    const e = m.target, P = this.game.player;
    if (!e?.alive || this.stand(e, _dest).distanceTo(P.pos) > 2.5) return; // fell short, or it got away
    centre(e, _c);
    _at.subVectors(P.pos, _c).setLength(e.radius * 0.7).add(_c);
    // flyers are stopped in their tracks, and the big blows send them away
    if (e.vel) {
      e.vel.set(0, 0, 0);
      if (m.kind !== 'jab' && m.kind !== 'cross') e.vel.set(_c.x - P.pos.x, 0, _c.z - P.pos.z).setLength(18);
      if (m.kind === 'uppercut') e.vel.y = 28;
    }
    this.hurt(e, m.dmg, _at);
  }

  ram(speed) {
    const { player: P, enemies } = this.game;
    for (const e of enemies.list) {
      if (!e.alive || this.time - (this.rammed.get(e) ?? -9) < 1) continue;
      if (segPointDist(P.prevPos, P.pos, centre(e, _c)) - e.radius > RAM_GAP) continue;
      this.rammed.set(e, this.time);
      if (e.vel) e.vel.copy(P.vel).multiplyScalar(0.6);
      this.hurt(e, Math.min(140, speed * 1.6), _c);
      P.shake = Math.max(P.shake, 0.8);
    }
  }

  /** Where the suit should be to hit `e` from the side it is on. */
  stand(e, out) {
    const { player: P, city } = this.game;
    const sc = P.def.build.scale, foot = 0.98 * sc;
    centre(e, out);
    _d.set(P.pos.x - out.x, 0, P.pos.z - out.z);
    if (_d.lengthSq() < 1e-4) _d.set(Math.sin(P.bodyYaw), 0, Math.cos(P.bodyYaw));
    out.add(_d.setLength(e.radius * 0.8 + 0.4 * sc + 0.3));
    const y = out.y - (grounded(e) ? 2 : 0.35);
    const floor = city.waterAt(out.x, out.z, y - foot) ? HOVER_Y : city.heightAt(out.x, out.z, y);
    out.y = Math.max(y, floor + foot);
    return out;
  }

  drive(m, was, dt) {
    const P = this.game.player;
    if (HITS[m.kind]) {
      if (!m.target?.alive) return;
      this.stand(m.target, _dest);
      const left = m.at - was;
      const share = m.landed ? 1 - Math.exp(-14 * dt) : left > dt ? dt / left : 1;
      _step.subVectors(_dest, P.pos).multiplyScalar(share).clampLength(0, 140 * dt);
      m.up = _dest.y - P.pos.y > 0.1;
      if (P.grounded && _dest.y - P.pos.y > 1.2) P.grounded = false;
    } else {
      const ease = (t) => { const u = clamp(t / m.end, 0, 1); return u * (2 - u); };
      const share = ease(m.t) - ease(was);
      _step.copy(m.dir).multiplyScalar(m.dist * share);
      _step.y = m.rise * share;
    }
    if (P.grounded) _step.y = 0;
    this.slide(_step);
  }

  /** Moves the suit in steps too short to pass through a wall, stopping at the first it cannot take. */
  slide(step) {
    const n = Math.max(1, Math.ceil(step.length() / 0.4));
    _part.copy(step).divideScalar(n);
    for (let i = 0; i < n; i++) if (!this.nudge(_part)) break;
  }

  nudge(delta) {
    const { player: P, city } = this.game;
    const sc = P.def.build.scale, foot = 0.98 * sc, at = P.pos;
    _from.copy(at);
    at.add(delta);
    if (P.grounded) {
      at.y += 0.25 * sc;
      city.collideSphere(at, 0.45 * sc, hitInfo);
      at.y -= 0.25 * sc;
    } else city.collideSphere(at, P.radius, hitInfo);
    city.solids.push(at, 0.4 * sc, at.y - foot + 0.3, at.y + 0.9 * sc, null);
    const wet = city.waterAt(at.x, at.z, at.y - foot);
    const floor = wet ? HOVER_Y : city.heightAt(at.x, at.z, at.y);
    // no climbing into things, and on foot no stepping onto water or off a ledge
    let ok = floor <= at.y - foot + 0.6 && !(P.grounded && (wet || floor < at.y - foot - 1.2));
    if (ok) {
      if (P.grounded || at.y < floor + foot) at.y = floor + foot;
      _eye.copy(at).y += 0.8 * sc;
      ok = !city.pointInside(at) && !city.pointInside(_eye);
    }
    if (!ok) at.copy(_from);
    return ok;
  }

  pose(dt) {
    const P = this.game.player, model = P.model, sc = P.def.build.scale;
    const { arms, legs, torso } = model.joints, body = model.body, m = this.move;
    this.guardW = damp(this.guardW, this.guarding ? 1 : 0, 25, dt);

    if (!m) {
      const w = this.guardW;
      if (w < 0.01) return;
      const out = this.sweepT > 0; // a parry throws the forearms outward
      for (const a of arms) poseArm(a, out ? -1.5 : -1.25, a.side * (out ? 0.75 : -0.32), out ? -1.1 : -2.15, w);
      turn(torso, 'x', 0.16, w);
      if (this.locked) {
        for (const l of legs) poseLeg(l, l.side > 0 ? -0.4 : 0.15, 0.5, w);
        turn(body, 'x', 0.08, w);
        body.position.y -= 0.08 * sc * w;
      }
      return;
    }

    const u = clamp(m.t / m.end, 0, 1);
    if (m.kind === 'flip' || m.kind === 'backroll') {
      const flip = m.kind === 'flip';
      body.rotation.x = -Math.PI * 2 * smooth(u);
      const tuck = Math.min(1, Math.sin(Math.PI * u) * 1.6);
      for (const l of legs) poseLeg(l, flip ? -1.7 : -2, flip ? 2.1 : 2.3, tuck);
      for (const a of arms) poseArm(a, -0.7, a.side * 0.2, -1.7, tuck);
      // palms out at the target as the follow-up goes off, whichever way up the suit is
      if (m.fired && m.t - m.fireT < 0.25) for (const a of arms) poseArm(a, -1.57 - body.rotation.x, 0, 0, 1);
      if (!flip) body.position.y -= 0.4 * sc * tuck;
      else if (P.grounded) body.position.y += Math.sin(Math.PI * u) * 1.2 * sc;
    } else if (m.kind === 'dodge') {
      const w = Math.min(1, Math.sin(Math.PI * u) * 1.5);
      const right = m.dir.x * Math.cos(P.bodyYaw) - m.dir.z * Math.sin(P.bodyYaw);
      torso.rotation.z += right * 0.45 * w;
      body.position.y -= 0.22 * sc * w;
      for (const l of legs) {
        if (l.side * right < 0) l.hip.rotation.z += l.side * 0.55 * w; // the leading leg reaches out
        else poseLeg(l, -0.6, 1.2, w);
      }
      for (const a of arms) { a.sh.rotation.z += a.side * 0.6 * w; a.el.rotation.x -= 0.6 * w; }
    } else if (m.kind === 'knee') {
      const k = smooth(m.t / m.at), w = Math.min(1, m.t / 0.06);
      for (const l of legs) poseLeg(l, l.side < 0 ? lerp(-0.2, -1.85, k) : 0.15, l.side < 0 ? lerp(0.9, 2.3, k) : 0.25, w);
      for (const a of arms) poseArm(a, -1.45, a.side * 0.3, lerp(-0.5, -1.4, k), w);
      turn(torso, 'x', -0.22 * k, w);
      turn(body, 'x', 0, w);
      body.position.y += 0.16 * sc * k;
    } else {
      const late = clamp((m.t - m.at) / (m.end - m.at), 0, 1);
      // k: how far the blow is thrown, w: how much of the pose shows
      const k = m.t < m.at ? (m.t / m.at) ** 2 : 1 - smooth((late - 0.4) / 0.6);
      const w = Math.min(1, m.t / 0.06) * (1 - smooth((late - 0.6) / 0.4));
      const side = m.kind === 'jab' ? 1 : -1; // 1 is the left fist
      const upper = m.kind === 'uppercut', wide = m.kind === 'haymaker';
      for (const a of arms) {
        if (a.side !== side) poseArm(a, -0.6, a.side * 0.15, -2.1, w);
        else if (upper) poseArm(a, lerp(0.6, -2.75, k), a.side * 0.1, lerp(-1.6, -0.8, k), w);
        else if (wide) poseArm(a, lerp(-0.5, -1.6, k), a.side * lerp(1.5, -0.35, k), lerp(-1.2, -0.45, k), w);
        else poseArm(a, lerp(0.35, -1.57, k), a.side * 0.05, lerp(-2.3, -0.05, k), w);
      }
      turn(torso, 'y', -side * lerp(-0.3, wide ? 0.85 : 0.55, k), w);
      if (!m.hold) return; // in full flight only the arms move
      for (const l of legs) poseLeg(l, l.side > 0 ? -0.45 : 0.3, l.side > 0 ? 0.5 : 0.25, w);
      turn(body, 'x', upper ? lerp(0.35, -0.25, k) : 0.05 + 0.2 * k, w);
      body.position.y += (upper ? lerp(-0.24, 0.28, k) : -0.08 * k) * sc * w;
    }
  }
}
