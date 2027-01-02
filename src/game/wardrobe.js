import * as THREE from 'three';
import { rand, clamp } from '../core/util.js';

// A change of suit in the middle of a game: the pieces of the old one fly off, the colours go over and the new one
// closes on him, with a breath of its own element. He is flown, shot at and heard all the while. The long suit-ups
// (suits/elements.js) belong to the gallery.

const OFF = 0.28, ON = 0.95;  // seconds
const PATIENCE = 1.5;         // how long a change waits for a move to end
const WORN = { vikrant: 'light', shadow: 'smoke', firestorm: 'fire', frost: 'ice', quantum: 'jitter', void: 'infall', celestial: 'light', omega: 'fire' };
const UP = new THREE.Vector3(0, 1, 0);
const _p = new THREE.Vector3(), _c = new THREE.Color(), _v = new THREE.Vector4();

export class Wardrobe {
  constructor(game) {
    this.game = game;
    this.owned = () => [];      // the suits he may change into, and what he has on his head in each: see main.js
    this.headOf = () => 'bare';
    this.onWear = null;
    this.ready = new Map();     // by suit: a promise, until it can be drawn without a wait
    this.drawn = new Set();
    this.want = this.step = null;
  }

  /** Why he cannot change just now, or nothing. */
  get barred() {
    const G = this.game, P = G.player;
    if (!P.alive || G.ended || G.freezePlayer) return ' ';
    if (G.driving.active) return 'NO SUIT CHANGE WHILE DRIVING';
    if (G.net.caught || P.netted) return 'NO SUIT CHANGE IN A NET';
    return '';
  }

  /** In the middle of a move that holds the suit, or with something in his hands. */
  get busy() {
    const G = this.game;
    return G.moves.some((m) => m.locked) || G.abilities.carrying || !!G.errands.item || !!G.melee.move;
  }

  /** On to the next of his suits, or the one before. Pressed again before the change has begun, it goes one further. */
  next(by) {
    const G = this.game, all = this.owned(), now = this.want?.def || this.step?.def || G.player.def, { barred } = this;
    if (barred) { if (barred !== ' ') G.flashSub(barred); return; }
    if (all.length < 2) { G.flashSub('NO OTHER SUIT UNLOCKED YET'); return; }
    const def = all[(all.findIndex((s) => s.id === now.id) + by + all.length) % all.length];
    G.audio.hover();
    G.flashSub(this.drawn.has(def.id) ? def.name : `${def.name} · GETTING READY`);
    if (!this.step && def.id === G.player.def.id) { this.want = null; return; } // round to the one he has on
    this.want = { def, t: 0 };
    this.prepare(def);
  }

  /** Has a suit's shaders built and drawn once, out of sight, so that it can appear in play without holding up the picture. */
  prepare(def) {
    if (!this.ready.has(def.id)) this.ready.set(def.id, this.make(def).catch((err) => { console.error('Suit not ready', def.id, err); this.ready.delete(def.id); if (this.want?.def.id === def.id) this.want = null; }));
    return this.ready.get(def.id);
  }

  async make(def) {
    const { renderer: r, scene, camera, player } = this.game, model = player.fetch(def), { root } = model;
    await model.ready;
    if (player.model !== model) {
      const all = [], seen = new Set();
      root.traverse((o) => { if (o.isMesh) all.push(o); });
      for (const o of all) { // one at a time, with room for the picture to go on between them
        if (seen.has(o.material)) continue;
        seen.add(o.material);
        await r.compileAsync(o, camera, scene);
        await new Promise((next) => setTimeout(next, 16));
      }
      if (player.model !== model) this.drawOnce(root, all);
    }
    this.drawn.add(def.id);
  }

  /** In a corner, two pixels wide, with nothing else of the world: only then are its shaders and pictures really there. */
  drawOnce(root, all) {
    const { renderer: r, scene, camera } = this.game, was = [], set = (x, key, to) => { was.push([x, key, x[key]]); x[key] = to; }, port = r.getViewport(_v).clone();
    for (const o of scene.children) if (!o.isLight) o.traverse((x) => { if (x.isMesh || x.isPoints || x.isLine || x.isSprite) set(x, 'visible', false); }); // the lamps stay: a shader is made for so many of them
    for (const o of all) { set(o, 'visible', true); set(o, 'frustumCulled', false); }
    set(root, 'visible', true); set(scene, 'background', null); set(r, 'autoClear', false); set(r.shadowMap, 'autoUpdate', false); set(r.shadowMap, 'needsUpdate', false);
    scene.add(root); r.setViewport(0, 0, 2, 2);
    try { r.render(scene, camera); } finally {
      r.setViewport(port); scene.remove(root);
      for (const [x, key, to] of was.reverse()) x[key] = to;
    }
  }

  /** All that he owns, those next to the one he has on first; only while `may()`. */
  async prepareAll(may) {
    if (this.preparing) return;
    this.preparing = true;
    try {
      const all = this.owned(), at = all.findIndex((s) => s.id === this.game.player.def.id), far = (s) => { const d = Math.abs(all.indexOf(s) - at); return Math.min(d, all.length - d); };
      for (const def of [...all].sort((a, b) => far(a) - far(b))) {
        if (this.drawn.has(def.id)) continue;
        while (!may()) await new Promise((next) => setTimeout(next, 200));
        await this.prepare(def);
      }
    } finally { this.preparing = false; }
  }

  update(dt, input) {
    const by = input.hit('BracketRight') - input.hit('BracketLeft');
    if (by) this.next(by);
    if (this.step) this.change(dt);
    else if (this.want) {
      const { want } = this;
      if (this.barred) { this.want = null; return; }
      if (!this.drawn.has(want.def.id)) return;
      if (!this.busy) this.begin(want.def);
      else if ((want.t += dt) > PATIENCE) { this.want = null; this.game.flashSub('FINISH THE MOVE FIRST'); }
    }
  }

  begin(def) {
    const { player: P, audio } = this.game;
    this.want = null;
    this.step = { def, from: P.def, t: 0, on: false };
    P.model.setHead('bare', false, 3);
    audio.roll();
  }

  change(dt) {
    const s = this.step, G = this.game, P = G.player;
    s.t += dt;
    if (!s.on) {
      P.model.assemble(Math.max(0, 1 - s.t / OFF));
      if (s.t < OFF) return;
      this.putOn(s);
      s.on = true; s.t = 0;
      _c.set(s.def.colors.glow).multiplyScalar(1.8);
      G.fx.ring(P.pos, 4.5, _c, 0.45, UP, P.vel);
      G.audio.chime();
      return;
    }
    const k = clamp(s.t / ON, 0, 1);
    P.model.assemble(k);
    P.model.paint(s.from, Math.min(1, k * 1.6));
    this.breathe(WORN[s.def.id] || 'light', s.def.colors.glow, k, dt);
    if (k < 1) return;
    this.step = null;
    P.model.paint();
    G.audio.lock();
  }

  /** The new suit takes the place of the old one between two frames, in the same place and pose. */
  putOn({ def, from }) {
    const G = this.game, P = G.player, hp = P.hp / P.stats.maxHp, energy = P.energy / P.stats.maxEnergy, flames = P.model.joints.legs[0].boot.visible;
    G.abilities.changeSuit(); // what the old suit was doing ends with it
    const old = P.model, head = this.headOf(def);
    P.setHead(head);
    P.setSuit(def);
    P.hp = hp * P.stats.maxHp; P.energy = energy * P.stats.maxEnergy; // as hurt, and as tired, as he was
    const { model } = P;
    for (const key of ['root', 'bank', 'body']) { model[key].position.copy(old[key].position); model[key].rotation.copy(old[key].rotation); } // the angles themselves: the moves set them one by one
    model.setFlamesVisible(flames);
    model.assemble(0); model.paint(from, 0);
    model.setHead('bare', true); model.setHead(head, false, 1.5);
    G.hud?.set('suit', G.hud.el.suit, def.name);
    G.flashSub(def.name);
    this.onWear?.(def);
  }

  /** Its element, for as long as it takes: it goes along with him, however fast he is. */
  breathe(kind, glow, k, dt) {
    const { fx, player: P } = this.game, V = P.vel, n = Math.min(6, Math.round(130 * dt + Math.random() * 0.5));
    for (let i = 0; i < n; i++) {
      const a = k * 11 + i * 2.1 + rand(-0.3, 0.3), r = 1.15 - k * 0.45, y = -1 + 2 * ((k * 1.2 + i / n) % 1);
      const c = Math.cos(a), s = Math.sin(a);
      _p.set(P.pos.x + c * r, P.pos.y + y, P.pos.z + s * r);
      _c.set(glow);
      if (kind === 'fire') { _c.multiplyScalar(rand(0.7, 1.2)); fx.emit(_p.x, _p.y, _p.z, V.x - s * 2, V.y + rand(1.5, 3.5), V.z + c * 2, _c, rand(0.2, 0.4), rand(0.1, 0.22), 0, 0); }
      else if (kind === 'ice') { _c.lerp(WHITE, 0.3); fx.emit(_p.x, _p.y, _p.z, V.x - c * 2.4, V.y, V.z - s * 2.4, _c, 0.32, rand(0.05, 0.13), 0, 0); }
      else if (kind === 'smoke') { _c.multiplyScalar(0.3); fx.emit(_p.x, _p.y, _p.z, V.x - s * 3, V.y + 0.6, V.z + c * 3, _c, 0.4, rand(0.15, 0.3), 0, 0); }
      else if (kind === 'jitter') { _c.multiplyScalar(1.4); fx.emit(P.pos.x + rand(-0.8, 0.8), P.pos.y + rand(-1, 1), P.pos.z + rand(-0.8, 0.8), V.x, V.y, V.z, _c, 0.14, rand(0.08, 0.16), 0, 0); }
      else if (kind === 'infall') { fx.emit(P.pos.x + c * 2.2, _p.y, P.pos.z + s * 2.2, V.x - c * 5.5, V.y - y * 1.5, V.z - s * 5.5, _c, 0.36, rand(0.07, 0.15), 0, 0); }
      else { _c.multiplyScalar(1.2); fx.emit(_p.x, _p.y, _p.z, V.x - s * 1.5, V.y + 1.5, V.z + c * 1.5, _c, 0.35, rand(0.06, 0.14), 0, 0); }
    }
  }

  /** A change half done is done at once: the game starts over, or ends. */
  reset() {
    const { step } = this, P = this.game.player;
    this.want = this.step = null;
    if (!step || !P.model) return;
    if (!step.on) P.model.setHead(P.head, true);
    P.model.assemble(1); P.model.paint();
  }
}

const WHITE = new THREE.Color(0xffffff);
