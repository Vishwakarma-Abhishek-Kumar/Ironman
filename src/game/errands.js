import * as THREE from 'three';
import { shopAt } from '../world/facade.js';
import { damp } from '../core/util.js';
import { SHOPS, STREET, USE, PERKS, PERK_TIME, describe, makeItem, makeWorn, stallGoods } from './goods.js';

// Walk up and use: order at a shop, fruit stall, paan shop or chai stall, sit on a bench or at a table,
// and say hello to passers-by. One key (E) does whichever is in front of the suit. What is bought goes into
// a bag of three, to be eaten, drunk, read, worn or rubbed on when it is wanted, on foot or in the air.

const UP = new THREE.Vector3(0, 1, 0);
const SIDE_VIEW = 1.15; // camera yaw from where the suit faces: from its right and a little behind, clear of the counter
const SIT_REACH = 1.9, HELLO_REACH = 2.6, SHOP_REACH = 2.8;
const COUNTERS = { stall: 2.6, kiosk: 2.9, cart: 2.3 };
const GREET = new Set(['walk', 'shop', 'dog', 'jog', 'chat', 'queue', 'buy', 'vendor']);
const BAG_KEYS = [['Digit8', 'Numpad8'], ['Digit9', 'Numpad9'], ['Digit0', 'Numpad0']];
const QUIET_KEYS = new Set([...BAG_KEYS.flat(), 'KeyE', 'KeyM', 'KeyN', 'KeyO', 'KeyH', 'KeyP', 'F3', 'Escape', 'ShiftLeft', 'ShiftRight', 'AltLeft', 'AltRight']);
// How long each use takes, and when in it the thing does its work: [seconds, seconds].
const TIMES = { drink: [2.4, 1.2], eat: [2.9, 1.9], read: [3.4, 2.4], wear: [2, 1.1], fit: [2.2, 1.4], head: [2.6, 1.6], wipe: [2.4, 1.5], rub: [2.6, 1.6] };
// The right arm's turns that bring what it holds to a place on the suit: shoulder x, y, z and elbow x. The left
// arm mirrors them. The big suit's arms are built otherwise, and cannot reach the forearm: it rubs its chest.
const REACHES = {
  man: { mouth: [-1.26, 0.74, 0, -1.79], crown: [-2.28, 0.34, 0.28, -1.14], visor: [-1.56, 0.85, 0.11, -1.51], up: [-2.28, 0.02, 0.23, -0.91], neck: [-0.72, 0.42, 0.02, -2.03], front: [-0.11, 0.41, 0.29, -1.51], wrist: [-0.13, 1.1, 0.16, -1.56] },
  giant: { mouth: [-0.75, 0.09, 0.8, -1.24], crown: [-1.3, 0.03, 0.85, -1.24], visor: [-0.8, 0.05, 0.85, -1.24], up: [-1.59, 0.06, 0.38, -1.38], neck: [-0.83, 0.35, -0.02, -1.75], front: [-0.79, 0, 0.51, -0.88], wrist: [-0.45, 0.1, 0.55, -1.2] },
};
const GIANT_FIST = new THREE.Vector3(0.39, 0.15, -0.04); // it sits well off its wrist joint
const HELLOS = ["Namaste! It's really you!", 'One selfie, please?', 'My daughter loves your armor.', 'Saw you fly past the metro this morning!',
  'Thanks for keeping us safe.', 'Is that real gold?', 'Wait until my cousins see this.', 'Come, have some chai with us!'];

const _v = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _face = new THREE.Quaternion();
const pick = (list) => list[Math.floor(Math.random() * list.length)];
const turnTo = (a, b, rate, dt) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * (1 - Math.exp(-rate * dt));
const blend = (joint, axis, value, weight) => { joint.rotation[axis] += (value - joint.rotation[axis]) * weight; };

/** A soft round burst of white, fading to nothing at the edge. */
function glint() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const c = canvas.getContext('2d'), fade = c.createRadialGradient(32, 32, 0, 32, 32, 32);
  fade.addColorStop(0, 'rgba(255,255,255,1)'); fade.addColorStop(0.2, 'rgba(235,245,255,0.75)'); fade.addColorStop(1, 'rgba(200,225,255,0)');
  c.fillStyle = fade; c.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(canvas);
}

export class Errands {
  constructor(game) {
    this.game = game;
    this.clock = 0;
    const $ = (id) => document.getElementById(id);
    this.el = { prompt: $('usePrompt'), text: $('useText'), menu: $('useMenu'), say: $('sayBubble'), perk: $('hudPerk'), bag: $('hudBag') };
    this.el.bag.addEventListener('click', (e) => { const b = e.target.closest('button[data-i]'); if (b) this.use(+b.dataset.i); });
    this.el.prompt.addEventListener('click', () => this.press());
    this.el.menu.addEventListener('click', (e) => { if (e.target.closest('small')) return this.end(); const b = e.target.closest('button[data-i]'); if (b) this.choose(+b.dataset.i); });
    // the flash of a passer-by's camera
    this.flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: glint(), blending: THREE.AdditiveBlending, depthWrite: false }));
    this.flash.scale.setScalar(0.8);
    this.flash.visible = false;
    game.scene.add(this.flash);
    this.reset();
  }

  reset() {
    this.drop();
    this.takeOff();
    this.bag = [null, null, null];
    this.showBag();
    this.act = this.rise = this.target = this.bubble = this.shooter = null;
    this.yawGoal = null;
    this.findT = this.flashT = this.admireAt = 0;
    this.flashes = [];
    this.w = { sit: 0, lean: 0, reach: 0, carry: 0, mouth: 0, read: 0, wave: 0, act: 0 };
    if (this.bowed) { const m = this.game.player?.model; if (m) m.joints.head.rotation.x = 0; this.bowed = false; }
    if (this.turned) { for (const a of this.game.player?.model?.joints.arms ?? []) a.sh.rotation.y = 0; this.turned = false; }
    if (this.game.player) this.game.player.perk = null;
    this.el.prompt.hidden = this.el.menu.hidden = this.el.say.hidden = true;
    this.flash.visible = false;
    this.el.perk.textContent = '';
  }

  /** While something is going on the movement keys do not move the suit. */
  get locked() { return !!(this.act || this.rise); }

  /** On foot and not in the middle of another move. */
  usable() {
    const g = this.game, P = g.player;
    return P.alive && P.grounded && !g.driving.active && !g.freezePlayer && !g.tricks.locked && !g.maneuvers.locked && !g.melee.locked && !g.melee.move
      && !g.abilities.locked && !g.abilities.carrying;
  }

  // ------------------------------------------------------------ before the player moves
  before(dt, input) {
    this.clock += dt;
    const P = this.game.player;
    if (this.act && (!this.usable() || P.lastHit !== this.hitAt)) this.end(true); // trouble comes first
    if (this.act) {
      if (this.act.type === 'menu') {
        for (let i = 0, n = this.act.T.goods.length; i < n; i++) {
          const keys = [`Digit${i + 1}`, `Numpad${i + 1}`];
          if (input.hit(...keys)) this.choose(i);
          // the number keys belong to the menu while it is open
          for (const k of keys) { input.pressed.delete(k); input.keys.delete(k); }
        }
      }
      // any new key, a click or the touch stick hands control straight back
      const stick = Math.abs(input.t.mx) + Math.abs(input.t.my) > 0.3;
      if (stick || input.fire || [...input.pressed].some((k) => !QUIET_KEYS.has(k))) this.end();
    }
    BAG_KEYS.forEach((keys, i) => { if (input.hit(...keys)) this.use(i); });
    // both keys do other things as well: they only count here when there is something to use, or to drive
    const key = this.target?.kind === 'drive' ? 'KeyF' : 'KeyE';
    // in a fight E is a fist, whatever shop he stands at
    const fight = key === 'KeyE' && !this.act && this.game.enemies.list.some((e) => e.alive && e.pos.distanceTo(P.pos) < 12);
    if (!fight && input.hit(key) && (this.act || (this.target && this.usable()))) { input.pressed.delete(key); this.press(); }
  }

  press() {
    if (this.act) return this.end();
    const T = this.target;
    if (!T || this.rise || !this.usable()) return;
    this.hitAt = this.game.player.lastHit;
    this.target = null;
    this.el.prompt.hidden = true;
    if (T.kind === 'seat') this.sit(T);
    else if (T.kind === 'person') this.hello(T.who);
    else if (T.kind === 'drive') this.game.driving.enter(T.found);
    else this.open(T);
  }

  end(hard = false) {
    const A = this.act;
    if (!A) return;
    this.act = null;
    this.el.menu.hidden = true;
    if (A.type === 'buy') this.drop(); // into the bag with it
    if (A.type === 'menu') this.bubble = null;
    if (A.type === 'sit') {
      if (hard) this.w.sit = 0;
      else this.rise = { seat: A.seat, from: A.from }; // back up and off the seat
    }
    if (A.yaw0 !== undefined) this.look(A.yaw0); // and the camera goes back where it was
  }

  // ------------------------------------------------------------ the things to do
  open(T) {
    this.act = { type: 'menu', t: 0, T, face: T.face, yaw0: this.game.player.yaw };
    const rows = T.goods.map((g, i) => `<button type="button" data-i="${i}"><kbd>${i + 1}</kbd><span>${g[0]}</span><em>${describe(g[3])}</em></button>`).join('');
    const wide = T.goods.length > 4; // a long list stands in two columns
    this.el.menu.classList.toggle('wide', wide);
    this.el.menu.innerHTML = `<b>${T.name}</b>${wide ? `<div class="cols">${rows}</div>` : rows}<small>${this.game.input.isTouch ? 'Tap here to leave' : 'E to leave'}</small>`;
    this.el.menu.hidden = false;
    this.say(T.at, T.hello, 3);
    this.look(T.face + SIDE_VIEW);
    this.admireAt = this.clock + 2.5;
  }

  choose(i) {
    const A = this.act;
    if (A?.type !== 'menu') return;
    const goods = A.T.goods[i], slot = this.bag.indexOf(null);
    if (slot < 0) { this.game.flashSub('YOUR BAG IS FULL · USE SOMETHING FIRST'); return; }
    this.bag[slot] = goods;
    this.showBag();
    this.el.menu.hidden = true;
    this.act = { type: 'buy', t: 0, face: A.face, goods, yaw0: A.yaw0 };
    this.drop();
    this.game.flashSub(`${goods[0].toUpperCase()} · ${this.game.input.isTouch ? 'TAP IT' : `PRESS ${(slot + 8) % 10}`} TO USE IT`);
    this.game.audio.pickup();
    this.say(A.T.at, 'Enjoy!', 2);
  }

  // ------------------------------------------------------------ the bag
  /** Whether he is in a state to use something. */
  get able() {
    const g = this.game, P = g.player;
    return P.alive && !g.freezePlayer && !g.driving.active && !g.net.caught;
  }

  /** Takes the thing in slot i in hand and begins to use it. It leaves the bag once it has done its work. */
  use(i) {
    const g = this.game, goods = this.bag[i];
    if (!goods || this.item || (this.act && this.act.type !== 'sit') || !this.able || g.abilities.carrying || g.abilities.locked || g.melee.move) return;
    const [, shape, , , own] = goods, use = own || USE[shape];
    this.give(goods);
    Object.assign(this.item, { use, slot: i, time: TIMES[use] });
    this.showBag();
  }

  /** The thing works: its effect, and what is worn is put on. */
  work([name, shape, color, effect]) {
    const P = this.game.player, I = this.item;
    if (effect.hp) P.heal(effect.hp);
    if (effect.energy) P.energy = Math.min(P.stats.maxEnergy, P.energy + effect.energy);
    if (effect.perk) { this.takeOff(); P.perk = { kind: effect.perk, t: PERK_TIME }; }
    this.game.flashSub(`${name.toUpperCase()} · ${describe(effect)}`);
    this.game.audio.pickup();
    if (I.use === 'wear' || I.use === 'fit') {
      const { torso, arms } = P.model.joints;
      this.worn = makeWorn(shape, color, P.def.build.scale > 1.2);
      (I.use === 'wear' ? torso : arms[0].el).add(this.worn);
      I.mesh.visible = false;
    }
  }

  /** What is worn comes off when its effect is over. */
  takeOff() {
    this.worn?.removeFromParent();
    this.worn = null;
  }

  showBag() {
    this.el.bag.innerHTML = this.bag.map((goods, i) => goods && `<button type="button" data-i="${i}"${this.item?.slot === i ? ' class="on"' : ''}><kbd>${(i + 8) % 10}</kbd><span>${goods[0]}</span><em>${describe(goods[3])}</em></button>`).filter(Boolean).join('');
  }

  give([, shape, color]) {
    const m = this.game.player.model, mesh = makeItem(shape, color), scale = this.game.player.def.build.scale;
    mesh.scale.setScalar(scale > 1.2 ? 2.6 : 1.1 * scale);
    if (scale > 1.2) mesh.position.copy(GIANT_FIST);
    else mesh.position.set(0, -0.145 * scale, 0.04);
    m.joints.arms[1].hand.add(mesh);
    this.item = { mesh, t: 0, size: mesh.scale.x };
  }

  drop() {
    if (!this.item) return;
    this.item.mesh.removeFromParent();
    this.item = null;
    if (this.bag) this.showBag();
  }

  sit(T) {
    const P = this.game.player, face = T.yaw + Math.PI; // the seat's front, as a body yaw
    this.act = { type: 'sit', t: 0, face, seat: T.seat, from: P.pos.clone(), yaw0: P.yaw };
    this.look(face + Math.PI - 0.6); // round to the front, three-quarter on
    this.admireAt = this.clock + 2.5;
    this.game.flashSub('RESTING · ARMOR RETURNING');
  }

  hello(who) {
    const P = this.game.player;
    const face = Math.atan2(P.pos.x - who.atX, P.pos.z - who.atZ);
    this.act = { type: 'greet', t: 0, face, yaw0: P.yaw };
    this.look(face + SIDE_VIEW); // to the side, so that whoever it is can be seen
    this.photo(who);
  }

  /** Someone stops, raises their phone and says something. */
  photo(who) {
    this.game.city.people.greet(who, this.game.player.pos, 6);
    who.metAt = this.clock;
    this.shooter = who;
    this.flashes = [this.clock + 1.2, this.clock + 2.4];
    this.say(who, pick(HELLOS), 4);
  }

  /** `at` is a point, or a person whose head the words follow. */
  say(at, text, seconds) {
    this.bubble = { at, text, until: this.clock + seconds };
    this.game.streetSound.bubble(at, text);
  }

  look(yaw) { this.yawGoal = yaw; this.viewT = 0; }

  // ------------------------------------------------------------ after the player has moved
  after(dt) {
    const P = this.game.player;
    if (!P?.model) return;
    if (P.perk && (P.perk.t -= dt) <= 0) { P.perk = null; this.takeOff(); }
    this.advance(dt);
    this.pose(dt);
    this.view(dt);
    this.find(dt);
    this.draw(dt);
  }

  advance(dt) {
    const P = this.game.player, A = this.act;
    if (A) A.t += dt;
    if (A?.type === 'buy') {
      if (A.t >= 0.55 && !A.given) { A.given = true; this.give(A.goods); }
      if (A.t >= 2.9) this.end();
    } else if (A?.type === 'greet' && A.t >= 3.6) this.end();
    else if (A?.type === 'sit' && this.w.sit > 0.8) P.hp = Math.min(P.stats.maxHp, P.hp + 4 * dt);
    const I = this.item;
    if (I) I.t += dt;
    if (I?.use) {
      if (!this.able) this.drop(); // back into the bag, unless it has done its work
      else if (I.t >= I.time[0]) this.drop();
      else if (!I.done && I.t >= I.time[1]) { I.done = true; const goods = this.bag[I.slot]; this.bag[I.slot] = null; this.work(goods); this.showBag(); if (I.use === 'eat') I.mesh.visible = false; }
      else if (I.use === 'eat') I.mesh.scale.setScalar(I.size * (1 - 0.28 * Math.min(3, Math.floor(I.t / 0.7 + 0.3)))); // a bite at a time
    }
    // now and then a passer-by stops for a picture of a suit taking it easy
    if (this.act && this.act.type !== 'greet' && this.clock >= this.admireAt) {
      this.admireAt = this.clock + 9 + Math.random() * 6;
      const found = this.game.city.people.near.find(({ who, x, z }) => who && this.free(who, 40) && Math.hypot(x - P.pos.x, z - P.pos.z) > 1.4);
      if (found) this.photo(found.who);
    }
  }

  /** Someone who can be stopped: up, unafraid and not met in the last `gap` seconds. */
  free(who, gap) {
    return !who.down && !who.flee && !who.meet && GREET.has(who.act) && this.clock - (who.metAt ?? -99) > gap;
  }

  pose(dt) {
    const P = this.game.player, m = P.model, A = this.act, I = this.item, w = this.w;
    const ease = (key, on, rate = 9) => (w[key] = damp(w[key], on ? 1 : 0, rate, dt));
    const using = I?.use && I.t < I.time[0] - 0.4, low = I?.use === 'eat' && I.t % 0.7 > 0.45; // between bites
    ease('sit', A?.type === 'sit', 5.5);
    ease('lean', A?.type === 'menu');
    ease('reach', A?.type === 'buy' && A.t < 0.6, 12);
    ease('carry', I && (!I.use || using));
    ease('mouth', using && (I.use === 'drink' || I.use === 'eat') && !low, 8);
    ease('read', using && I.use === 'read', 6);
    const act = using && !['drink', 'eat', 'read'].includes(I.use);
    if (act) this.how = I.use;
    ease('act', act, 8);
    ease('wave', A?.type === 'greet' && A.t < 2.6, 8);

    // sit down or get up: the suit slides between where it stood and the seat
    const slide = A?.type === 'sit' ? A : this.rise;
    if (slide) {
      P.pos.x = slide.from.x + (slide.seat.x - slide.from.x) * w.sit;
      P.pos.z = slide.from.z + (slide.seat.z - slide.from.z) * w.sit;
      P.vel.set(0, 0, 0);
      m.root.position.copy(P.pos);
      if (this.rise && w.sit < 0.03) { this.rise = null; P.pos.x = slide.from.x; P.pos.z = slide.from.z; m.root.position.copy(P.pos); }
    }
    if (A) { P.bodyYaw = turnTo(P.bodyYaw, A.face, 10, dt); m.root.rotation.y = P.bodyYaw + Math.PI; }

    const { arms, legs, torso, head } = m.joints;
    const [left, right] = arms;
    if (this.bowed) { head.rotation.x = 0; this.bowed = false; } // animate() leaves the head's tilt alone
    if (this.turned) { left.sh.rotation.y = right.sh.rotation.y = 0; this.turned = false; } // and the arms' turn

    if (w.carry > 0.01) { blend(right.sh, 'x', -0.28, w.carry); blend(right.sh, 'z', right.side * 0.07, w.carry); blend(right.el, 'x', -1.3, w.carry); }
    if (w.lean > 0.01) {
      blend(torso, 'x', 0.16, w.lean);
      blend(left.sh, 'x', -0.5, w.lean); blend(left.el, 'x', -1.15, w.lean);
    }
    if (w.sit > 0.001) {
      // measured standing, so that the soles can be put back on the ground once the legs have folded
      m.root.updateMatrixWorld(true);
      const soles = () => Math.min(...legs.map((l) => l.ankle.getWorldPosition(_v).y));
      const rest = soles();
      for (const l of legs) {
        blend(l.hip, 'x', -1.52, w.sit); blend(l.hip, 'z', l.side * 0.1, w.sit);
        blend(l.knee, 'x', 1.5, w.sit); blend(l.ankle, 'x', 0.02, w.sit);
      }
      for (const a of arms) {
        if (a === right && I) continue;
        blend(a.sh, 'x', -0.14, w.sit); blend(a.sh, 'z', a.side * 0.1, w.sit); blend(a.el, 'x', -0.7, w.sit); // hands on the thighs
      }
      blend(torso, 'x', -0.07, w.sit);
      blend(m.body, 'x', 0, w.sit);
      m.root.updateMatrixWorld(true);
      m.body.position.y += rest - soles();
    }
    if (w.reach > 0.01) {
      blend(right.sh, 'x', -1.3, w.reach); blend(right.sh, 'z', 0, w.reach); blend(right.el, 'x', -0.3, w.reach);
      blend(torso, 'x', 0.14, w.reach);
    }
    const at = REACHES[P.def.build.scale > 1.2 ? 'giant' : 'man'];
    const long = P.def.build.scale > 1.2 ? 0.7 : 1; // the giant's long forearm needs less bend
    if (w.mouth > 0.01) {
      const q = at.mouth;
      blend(right.sh, 'x', q[0], w.mouth); blend(right.sh, 'y', q[1], w.mouth); blend(right.sh, 'z', q[2], w.mouth); blend(right.el, 'x', q[3], w.mouth);
      head.rotation.x = -0.16 * w.mouth; this.bowed = this.turned = true;
    }
    if (w.read > 0.01) {
      for (const a of arms) {
        blend(a.sh, 'x', -0.5 * long, w.read); blend(a.sh, 'y', long < 1 ? 0 : -a.side * 0.5, w.read); blend(a.sh, 'z', -a.side * 0.2, w.read); blend(a.el, 'x', -1.75 * long, w.read);
      }
      head.rotation.x = 0.3 * w.read; this.bowed = this.turned = true;
    }
    if (w.act > 0.01) {
      const how = this.how, t = I?.t ?? 9, rub = Math.sin(t * 13);
      const to = (a, q, more = [0, 0, 0, 0]) => {
        const s = a === right ? 1 : -1; // the left arm mirrors the right
        blend(a.sh, 'x', q[0] + more[0], w.act); blend(a.sh, 'y', s * (q[1] + more[1]), w.act); blend(a.sh, 'z', s * (q[2] + more[2]), w.act); blend(a.el, 'x', q[3] + more[3], w.act);
      };
      if (how === 'wear') { // over the head, and down on to the chest
        const u = Math.min(1, Math.max(0, (t - 0.55) / 0.55)), q = at.up.map((v, k) => v + (at.neck[k] - v) * u * u * (3 - 2 * u));
        to(right, q); to(left, q);
        head.rotation.x = 0.3 * w.act * (1 - u);
      } else if (how === 'head') { to(right, at.crown, [0.08 * Math.cos(t * 13), 0, 0.12 * rub, 0]); head.rotation.x = 0.22 * w.act; }
      else if (how === 'wipe') to(right, at.visor, [0.05 * Math.cos(t * 6.5), 0.2 * rub, 0, 0]);
      else { to(left, at.front); to(right, at.wrist, how === 'fit' ? [0, 0, 0, 0.12 * rub] : [0.1 * rub, -0.08 * rub, 0, 0.06 * rub]); head.rotation.x = 0.28 * w.act; }
      left.jet.visible = false;
      this.bowed = this.turned = true;
    }
    if (w.wave > 0.01) {
      // upper arm out level, forearm up, and the hand rocking from side to side
      blend(right.sh, 'x', -0.25, w.wave); blend(right.sh, 'z', right.side * 1.45, w.wave);
      blend(right.el, 'x', -0.2, w.wave); blend(right.el, 'z', right.side * 1.5 + Math.sin(this.clock * 10) * 0.35, w.wave);
    }
    if (I) {
      right.jet.visible = false; // or he would cook what he holds
      // cups stay upright whatever the arm does
      m.root.updateMatrixWorld(true);
      right.hand.getWorldQuaternion(_q).invert();
      if (P.def.build.scale > 1.2) I.mesh.position.set(0, 0.23, 0).applyQuaternion(_q).add(GIANT_FIST); // held up out of that great fist
      I.mesh.quaternion.copy(_q).multiply(_face.setFromAxisAngle(UP, P.bodyYaw + Math.PI));
    }
  }

  view(dt) {
    if (this.yawGoal === null) return;
    const P = this.game.player;
    P.yaw = turnTo(P.yaw, this.yawGoal, 4.5, dt);
    P.pitch = damp(P.pitch, -0.14, 4.5, dt);
    if ((this.viewT += dt) > 1.1) this.yawGoal = null; // then the mouse has it again
  }

  // ------------------------------------------------------------ what is in front of the suit
  find(dt) {
    if ((this.findT -= dt) > 0) return;
    this.findT = 0.1;
    const P = this.game.player;
    this.target = !this.act && !this.rise && this.usable() && P.speed < 4 ? this.nearest() : null;
    this.el.prompt.hidden = !this.target;
    if (this.target && this.el.text.textContent !== this.target.label) {
      this.el.text.textContent = this.target.label;
      this.el.prompt.firstChild.textContent = this.target.kind === 'drive' ? 'F' : 'E';
    }
  }

  nearest() {
    const P = this.game.player, city = this.game.city, p = P.pos, scale = P.def.build.scale;
    if (p.y - 0.98 * scale > 1.5) return null; // everything to use is at street level
    const looks = [P.bodyYaw, P.yaw].map((y) => [-Math.sin(y), -Math.cos(y)]);
    const facing = (x, z) => {
      const dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz) || 1;
      return Math.max(...looks.map(([fx, fz]) => (fx * dx + fz * dz) / d));
    };
    const taken = (x, z) => city.people.near.some((n) => n.who?.act === 'sit' && Math.hypot(n.x - x, n.z - z) < 0.45);
    let best = null, score = Infinity;
    const offer = (s, choice) => { if (s < score) { score = s; best = choice; } };

    for (const s of city.spots.near(p.x, p.z)) {
      if (s.on && !s.on()) continue;
      if (s.kind === 'shop') {
        const shop = shopAt(s, p.x, p.z, SHOP_REACH * Math.max(1, scale * 0.8));
        if (!shop || facing(shop.x, shop.z) < 0.3) continue;
        const { goods, hello } = SHOPS[shop.trade];
        offer(shop.gap + 0.7, { kind: 'shop', label: `Order at ${shop.name}`, name: shop.name, goods, hello, face: shop.yaw, at: new THREE.Vector3(shop.x, 2.7, shop.z) });
      } else if (COUNTERS[s.kind]) {
        const d = Math.hypot(s.x - p.x, s.z - p.z);
        if (d > COUNTERS[s.kind] * Math.max(1, scale * 0.8) || facing(s.x, s.z) < 0.3) continue;
        const { name, hello } = STREET[s.kind];
        const goods = s.kind === 'stall' ? (s.menu ??= stallGoods(s.extra)) : STREET[s.kind].goods;
        const at = s.keeper ? new THREE.Vector3(s.keeper.x, 2, s.keeper.z) : new THREE.Vector3(s.x, 2.2, s.z);
        offer(d * 0.6, { kind: s.kind, label: `Order at ${name}`, name: name.replace('the ', '').toUpperCase(), goods, hello, at, face: Math.atan2(p.x - s.x, p.z - s.z) });
      } else if (scale <= 1.2) { // the giant suits are too big to sit
        const cos = Math.cos(s.yaw), sin = Math.sin(s.yaw);
        for (const off of s.kind === 'bench' ? [-0.45, 0.45] : [0]) {
          const x = s.x + cos * off + sin * 0.07, z = s.z - sin * off + cos * 0.07;
          const d = Math.hypot(x - p.x, z - p.z);
          if (d > SIT_REACH || facing(x, z) < 0 || taken(x, z)) continue;
          offer(d - 0.2, { kind: 'seat', label: s.kind === 'bench' ? 'Sit on the bench' : 'Sit at the table', seat: { x, z }, yaw: s.yaw });
        }
      }
    }
    for (const n of city.people.near) {
      if (!n.who || !this.free(n.who, 20) || Math.abs(n.y0 - (p.y - 0.98 * scale)) > 1) continue;
      const d = Math.hypot(n.x - p.x, n.z - p.z);
      if (d > HELLO_REACH || facing(n.x, n.z) < 0.7) continue;
      offer(d + 1.5, { kind: 'person', label: 'Say hello', who: n.who }); // a place to use comes before a passer-by
    }
    const ride = this.game.driving.offer();
    if (ride && (ride.d < 0.8 || facing(ride.found.x, ride.found.z) > -0.2)) offer(ride.d * 0.8 + 0.9, ride);
    return best;
  }

  // ------------------------------------------------------------ words, flashes and the perk
  draw(dt) {
    this.el.bag.hidden = this.game.driving.active; // nothing can be used at the wheel, and it would cover the pedals
    const B = this.bubble, camera = this.game.camera;
    let shown = false;
    if (B && this.clock < B.until) {
      if (B.at.isVector3) _v.copy(B.at);
      else _v.set(B.at.atX, B.at.atY + 2.05 * B.at.scale, B.at.atZ);
      _v.project(camera);
      if (_v.z < 1 && Math.abs(_v.x) < 1.1 && Math.abs(_v.y) < 1.1) {
        shown = true;
        if (this.el.say.textContent !== B.text) this.el.say.textContent = B.text;
        this.el.say.style.left = `${((_v.x + 1) * 50).toFixed(1)}%`;
        this.el.say.style.top = `${((1 - _v.y) * 50).toFixed(1)}%`;
      }
    }
    this.el.say.hidden = !shown;

    if (this.flashes.length && this.clock >= this.flashes[0]) {
      this.flashes.shift();
      const who = this.shooter;
      if (who?.meet) {
        this.flash.position.set(who.atX + Math.sin(who.meet.yaw) * 0.35, who.atY + 1.45 * who.scale, who.atZ + Math.cos(who.meet.yaw) * 0.35);
        this.flashT = 0.11;
        this.game.audio.click();
      }
    }
    this.flash.visible = (this.flashT -= dt) > 0;

    const perk = this.game.player.perk;
    const line = perk ? `${PERKS[perk.kind].name} · ${Math.ceil(perk.t)} S` : '';
    if (this.el.perk.textContent !== line) this.el.perk.textContent = line;
  }
}
