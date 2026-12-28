import * as THREE from 'three';
import { carKit, CARS } from '../world/vehicles.js';
import { Bodywork, ROWS, SCOOTER_KIND, BIKE_KIND } from '../world/driven.js';
import { SCOOTER, MOTORBIKE } from '../world/wreckage.js';
import { LEAN, within } from '../world/lean.js';
import { TOUGH, SCOOTER_TOUGH, yawOf } from './wrecks.js';

// The vehicles he can take: which one is in reach, taking it off the street in exactly its place, and
// those he has left standing about, which can be got into again, shot and blown up.

const KEEP = 6;        // left standing at once
const FULL = 70;       // metres: from here on a plain shape stands in for each
const SHOWN = 340;     // and from here on nothing, as with those at the kerb
const SETTLE = 1.5;    // seconds in which a door can still swing to before it all stands still
const UP = new THREE.Vector3(0, 1, 0);
const _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1), _v = new THREE.Vector3();
const _c = new THREE.Color();
const LEVEL = { steer: 0, spin: [0, 0, 0, 0], drop: [0, 0, 0, 0], door: 0 };
const still = () => {};

const kindOf = (type) => (type === SCOOTER ? SCOOTER_KIND : type === MOTORBIKE ? BIKE_KIND : type);
const typeOf = (kind) => (kind === SCOOTER_KIND ? SCOOTER : kind === BIKE_KIND ? MOTORBIKE : kind);
const nameOf = (type) => (type === SCOOTER ? 'scooter' : type === MOTORBIKE ? 'motorbike' : type === 2 ? 'van' : 'car');
const tiltOf = (type) => (type === MOTORBIKE ? ROWS[7].tilt : type === SCOOTER ? ROWS[6].tilt : 0);
// as in the kits of driven.js, which are too much work to build for merely walking past
const TWO = { [SCOOTER]: { hl: 1, hw: 0.37, h: 1.15 }, [MOTORBIKE]: { hl: 1.02, hw: 0.38, h: 1.12 } };
const sizeOf = (type) => TWO[type] || carKit().size[type];
const steps = Object.values(CARS).map((def) => (def.seams[1] + Math.min(def.seams[0], def.wheels[1] - def.r - 0.07)) / 2 - 0.05);

const plain = {};
/** One scooter or motorbike as it looks from across the street, cut out of the row of them. */
function farShape(type) {
  if (!TWO[type]) return carKit().far[type];
  if (plain[type]) return plain[type];
  const row = type === SCOOTER ? 6 : 7, { list, tilt } = ROWS[row], [z, yaw] = list[0];
  const back = new THREE.Matrix4().compose(_p.set(0, 0, z), _q.setFromEuler(new THREE.Euler(0, yaw, -tilt, 'YXZ')), _s.set(1, 1, 1)).invert();
  const from = carKit().far[row].clone().applyMatrix4(back), P = from.attributes.position, keep = [];
  for (let i = 0; i < P.count; i += 3) if (Math.abs(P.getX(i) + P.getX(i + 1) + P.getX(i + 2)) / 3 < 0.39) keep.push(i, i + 1, i + 2);
  const geometry = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'color']) {
    const was = from.attributes[name], now = new Float32Array(keep.length * 3);
    keep.forEach((i, k) => now.set([was.getX(i), was.getY(i), was.getZ(i)], k * 3));
    geometry.setAttribute(name, new THREE.BufferAttribute(now, 3));
  }
  from.dispose();
  return (plain[type] = geometry);
}

export class Garage {
  constructor(game) {
    this.game = game;
    this.group = new THREE.Group();
    game.scene.add(this.group);
    this.left = [];      // standing where he left them, oldest first
    this.driven = null;  // the one he is in
    this.targets = [];   // all of these, for what can be shot
    this.solids = [];    // the left ones, to walk and drive into
    this.boxes = [];     // the left ones, for the traffic
    this.clock = 0;
    this.found = { kind: 0, type: 0, name: '', source: '', ref: null, index: 0, x: 0, y: 0, z: 0, yaw: 0, color: new THREE.Color(), side: { x: 0, z: 0 }, d: 0 };
    this.best = 0;
    game.city.solids.movers.push(() => this.solids);
  }

  // ------------------------------------------------------------ in reach
  /** The nearest vehicle he could take within `reach` metres of its side, or null. Always the same object: use it at once. */
  nearest(pos, reach = 3) {
    const { parked, outskirts, traffic, people } = this.game.city, far = reach + 3.2;
    this.best = Infinity;
    for (const c of parked.shown) if (Math.abs(c.x - pos.x) < far && Math.abs(c.z - pos.z) < far) this.offer('parked', c, pos, reach);
    for (const c of outskirts.parked) if (Math.abs(c.x - pos.x) < far && Math.abs(c.z - pos.z) < far) this.offer('outer', c, pos, reach);
    for (const c of this.left) if (Math.abs(c.x - pos.x) < far && Math.abs(c.z - pos.z) < far) this.offer('left', c, pos, reach);
    // and those with somebody at the wheel or in the saddle
    for (const c of traffic.shown) if (Math.abs(c.x - pos.x) < far && Math.abs(c.z - pos.z) < far) this.offer('traffic', c, pos, reach);
    for (const r of people.life.riders) if (!r.down && !r.idle && !r.doomed && !r.bike && Math.abs(r.x - pos.x) < far && Math.abs(r.z - pos.z) < far) this.weigh('rider', r, 0, SCOOTER, r.x, r.z, yawOf(r), _c.set(r.paint), pos, reach);
    if (this.best === Infinity) return null;
    this.beside(pos);
    return this.found;
  }

  offer(source, c, pos, reach) {
    if (c.doomed || c.gone || c.hidden) return;
    const row = ROWS[c.type];
    if (!row) { if (c.type < carKit().civil || TWO[c.type]) this.weigh(source, c, 0, c.type, c.x, c.z, c.yaw, c.color, pos, reach); return; }
    const type = typeOf(row.kind), sin = Math.sin(c.yaw), cos = Math.cos(c.yaw);
    for (let i = 0; i < row.list.length; i++) {
      const [z, yaw, hex] = row.list[i];
      this.weigh(source, c, i, type, c.x + sin * z, c.z + cos * z, c.yaw + yaw, hex === null ? c.color : _c.set(hex), pos, reach);
    }
  }

  weigh(source, ref, index, type, x, z, yaw, color, pos, reach) {
    const { hw, hl, h } = sizeOf(type), y = ref.y ?? (ref.floor || 0), feet = pos.y - 1 - y;
    if (feet < -1.6 || feet > h + 1) return;
    const dx = pos.x - x, dz = pos.z - z, c = Math.cos(yaw), s = Math.sin(yaw);
    const d = Math.hypot(Math.max(0, Math.abs(dx * c - dz * s) - hw), Math.max(0, Math.abs(dx * s + dz * c) - hl));
    const score = d + Math.hypot(dx, dz) * 0.05; // of two he stands against, the one he is more in the middle of
    if (d > reach || score >= this.best) return;
    this.best = score;
    const f = this.found;
    f.kind = kindOf(type); f.type = type; f.name = nameOf(type); f.source = source; f.ref = ref; f.index = index;
    f.x = x; f.y = y; f.z = z; f.yaw = yaw; f.d = d;
    f.color.copy(color);
  }

  /** Where to stand to get in: at the driver's door, or on the freer and nearer side of a two-wheeler. */
  beside(pos) {
    const f = this.found, c = Math.cos(f.yaw), s = Math.sin(f.yaw), two = !!TWO[f.type];
    const out = two ? 0.75 : sizeOf(f.type).hw + 0.55, along = two ? -0.15 : steps[f.type], row = ROWS[f.ref.type];
    let least = Infinity;
    for (let way = -1; way <= (two ? 1 : -1); way += 2) {
      const x = f.x + c * out * way + s * along, z = f.z - s * out * way + c * along;
      let cost = Math.hypot(x - pos.x, z - pos.z);
      if (row) for (let i = 0; i < row.list.length; i++) { // not where the next one in the row stands
        const at = row.list[i][0];
        if (i !== f.index && Math.hypot(f.ref.x + Math.sin(f.ref.yaw) * at - x, f.ref.z + Math.cos(f.ref.yaw) * at - z) < 0.6) cost += 3;
      }
      if (cost < least) { least = cost; f.side.x = x; f.side.z = z; }
    }
  }

  // ------------------------------------------------------------ taking and leaving
  /** Off the street and into his hands: the item that stands for it from now on, or null if it can no longer be had. */
  take(found) {
    const { city, wrecks } = this.game, { ref, source, index } = found || {};
    if (this.driven || !ref || ref.doomed || ref.gone || ref.hidden || ref.down) return null;
    let item;
    if (source === 'left') {
      item = ref;
      this.left.splice(this.left.indexOf(item), 1);
      this.show(item, 'full');
      delete item.body.root.updateMatrixWorld;
      this.measure(item, false);
    } else if (source === 'rider') {
      item = this.make(SCOOTER, ref.x, ref.floor || 0, ref.z, yawOf(ref), _c.set(ref.paint), 0);
      city.people.fell(ref, this.game.player.pos); // off he goes, and up again in a while on another
      ref.down.bare = true;
    } else {
      const row = ROWS[ref.type], share = (ref.harm || 0) / TOUGH;
      if (row) row.list.forEach(([z, yaw, hex], i) => {
        const one = this.make(typeOf(row.kind), ref.x + Math.sin(ref.yaw) * z, ref.y, ref.z + Math.cos(ref.yaw) * z, ref.yaw + yaw, hex === null ? ref.color : _c.set(hex), share * SCOOTER_TOUGH);
        if (i === index) item = one; else { one.row = ref; this.left.push(one); }
      });
      else item = this.make(ref.type, ref.x, ref.y, ref.z, ref.yaw, ref.color, ref.harm || 0);
      city.clearCar(source, ref, true);
      const at = source === 'outer' ? city.outskirts.near.indexOf(ref.solid) : -1;
      if (at >= 0) city.outskirts.near.splice(at, 1); // its list is only made again when the streets next are
      wrecks?.away.push({ kind: source, ref, t: 0, taken: true });
    }
    item.row = null;
    this.driven = item;
    item.body.stand(false);
    this.lamps(item.body, true);
    this.prune();
    this.refresh();
    return item;
  }

  /** Puts down the one he was in, where it has come to rest. `harm` in palm bolts, as wrecks.js counts it. */
  leave(body, ride, harm) {
    let item = this.driven;
    if (item?.body === body) this.driven = null;
    else { item = this.item(typeOf(body.kit.type), body); this.group.add(body.root); }
    const { root, sprung } = body;
    if (ride) {
      item.x = ride.x; item.y = ride.h; item.z = ride.z; item.yaw = ride.yaw;
      root.position.set(ride.x, ride.h, ride.z);
      root.rotation.y = ride.yaw;
    }
    if (harm !== undefined) item.harm = harm;
    item.ride = item.onHarm = item.onGone = null;
    item.vx = item.vz = 0;
    if (TWO[item.type] && !ride?.fallen) { sprung.rotation.z = -tiltOf(item.type); body.stand(true); }
    this.lamps(body, false);
    body.brake(false);
    this.measure(item, !!ride?.fallen);
    this.stand(item);
    this.left.push(item);
    if (item.harm) this.game.wrecks?.smoke(item);
    this.prune(item);
    this.refresh();
    return item;
  }

  make(type, x, y, z, yaw, color, harm) {
    // full gloss where the machine can afford it
    const fine = /high|ultra/.test(this.game.settings.quality);
    const body = new Bodywork(kindOf(type), color, { fine }), item = this.item(type, body);
    Object.assign(item, { x, y, z, yaw, harm });
    body.root.position.set(x, y, z);
    body.root.rotation.y = yaw;
    body.sprung.rotation.z = -tiltOf(type);
    body.stand(true);
    body.pose(LEVEL);
    this.lamps(body, false);
    this.group.add(body.root);
    this.measure(item, false);
    this.stand(item);
    if (harm) this.game.wrecks?.smoke(item);
    return item;
  }

  item(type, body) {
    const item = {
      body, type, kind: kindOf(type), name: nameOf(type), color: body.color, x: 0, y: 0, z: 0, yaw: 0, hw: 0, hl: 0, h: 0, vx: 0, vz: 0, harm: 0,
      doomed: false, gone: false, row: null, ride: null, onHarm: null, onGone: null, lying: false, wait: SETTLE, look: 'full', far: null,
      solid: { x: 0, z: 0, yaw: 0, hw: 0, hl: 0, y0: 0, y1: 0, own: true }, box: { x: 0, z: 0, hx: 0, hz: 0 },
    };
    item.solid.item = item;
    return item;
  }

  /** How much room it takes up, upright or down on its side. */
  measure(item, lying) {
    const { hw, hl, h } = sizeOf(item.type);
    item.lying = lying;
    item.hw = lying ? h / 2 : hw; item.hl = hl; item.h = lying ? hw * 2 : h;
    this.trace(item);
  }

  /** Its solid and its box, from where it is. */
  trace({ solid, box, x, y, z, yaw, hw, hl, h }) {
    const c = Math.abs(Math.cos(yaw)), s = Math.abs(Math.sin(yaw));
    solid.x = box.x = x; solid.z = box.z = z;
    solid.yaw = yaw; solid.hw = hw; solid.hl = hl; solid.y0 = y; solid.y1 = y + h;
    box.hx = hw * c + hl * s; box.hz = hw * s + hl * c;
  }

  stand(item) {
    item.wait = SETTLE;
    delete item.body.root.updateMatrixWorld;
  }

  lamps({ shell, head }, on) {
    const { lamps, lampsOff } = carKit().materials;
    for (const set of [shell, head]) if (set?.lamps) set.lamps.material = on ? lamps : lampsOff;
  }

  refresh() {
    this.targets.length = this.solids.length = this.boxes.length = 0;
    for (const item of this.left) { this.targets.push(item); this.solids.push(item.solid); this.boxes.push(item.box); }
    if (this.driven) this.targets.push(this.driven);
  }

  /** Down to as many as are kept: the farthest that nobody is looking at goes first, or else the oldest. */
  prune(newest) {
    while (this.left.length > KEEP) {
      const at = this.game.player.pos;
      let out = null, most = -1;
      for (const item of this.left) {
        const d = Math.hypot(item.x - at.x, item.z - at.z);
        if (item !== newest && !item.doomed && d > most && !this.sees(item.x, item.z)) { most = d; out = item; }
      }
      this.discard(out || this.left.find((item) => item !== newest && !item.doomed) || this.left[0]);
    }
  }

  discard(item) {
    item.gone = true;
    const at = this.left.indexOf(item);
    if (at >= 0) this.left.splice(at, 1);
    if (this.driven === item) this.driven = null;
    this.game.wrecks?.hurt.delete(item);
    item.body.dispose();
    if (item.far) {
      item.far.removeFromParent();
      item.far.children[0].dispose();
      item.far = null;
    }
  }

  // ------------------------------------------------------------ for wrecks.js
  /** It has been blown up. */
  lost(item) {
    item.onGone?.();
    this.discard(item);
    this.refresh();
  }

  /** Blows up the one he is in (or another), going along `dir`; `lift` as in Wrecks.launch(). */
  explode(item = this.driven, dir = null, lift = undefined) {
    if (!item || item.doomed || item.gone) return;
    item.lift = lift;
    this.game.wrecks.doom(this.game.wrecks.own(item), dir);
  }

  /** Whether something of his stands where `ref` would come back to. The untouched rest of its own row does not count. */
  holds(ref, x, z) {
    for (const item of this.targets) if (item.row !== ref && Math.abs(item.x - x) < 7 && Math.abs(item.z - z) < 7) return true;
    return false;
  }

  /** `ref` is about to come back whole: away with what was left of its row. */
  release(ref) {
    for (let i = this.left.length - 1; i >= 0; i--) if (this.left[i].row === ref) this.discard(this.left[i]);
    this.refresh();
  }

  /** Whether the camera is turned towards what stands at (x, z), near enough to show it. */
  sees(x, z) {
    const { camera } = this.game, dx = x - camera.position.x, dz = z - camera.position.z, dy = -camera.position.y, d = Math.hypot(dx, dy, dz);
    if (d > SHOWN + 20) return false;
    camera.getWorldDirection(_v);
    return d < 8 || dx * _v.x + dy * _v.y + dz * _v.z > d * 0.35;
  }

  // ------------------------------------------------------------ each frame
  update(dt, focus) {
    this.clock += dt;
    const own = this.driven;
    if (own?.ride) {
      const r = own.ride;
      own.x = r.x; own.y = r.h; own.z = r.z; own.yaw = r.yaw; own.vx = r.vx; own.vz = r.vz;
    }
    if (own) this.trace(own);
    const full = FULL * LEAN.reach, shown = within(SHOWN * LEAN.reach);
    for (const item of this.left) {
      if (item.wait > 0 && (item.wait -= dt) <= 0) {
        item.body.root.updateMatrixWorld(true);
        item.body.root.updateMatrixWorld = still; // some thirty parts that need no more working out
      }
      const d = Math.hypot(item.x - focus.x, item.y - focus.y, item.z - focus.z);
      this.show(item, d < full ? 'full' : d < shown ? 'far' : 'none');
    }
  }

  /** In full, as the plain shape, or not at all. */
  show(item, look) {
    if (item.look === look) return;
    item.look = look;
    const { root, sprung } = item.body;
    root.visible = look === 'full';
    if (look === 'far') {
      if (!item.far) this.sketch(item);
      root.updateWorldMatrix(true, true);
      item.far.children[0].matrix.copy(sprung.matrixWorld);
      item.far.children[1].matrix.copy(root.matrixWorld).scale(_s.set(item.hw, 1, item.hl));
      for (const mesh of item.far.children) mesh.matrixWorldNeedsUpdate = true;
    }
    if (item.far) item.far.visible = look === 'far';
  }

  sketch(item) {
    const { materials, shadow } = carKit(), mesh = new THREE.InstancedMesh(farShape(item.type), materials.farOff, 1);
    mesh.setMatrixAt(0, new THREE.Matrix4());
    mesh.setColorAt(0, item.color);
    item.far = new THREE.Group().add(mesh, new THREE.Mesh(shadow.geometry, shadow.material));
    for (const part of item.far.children) part.matrixAutoUpdate = false;
    this.group.add(item.far);
  }

  /** Everything of his is gone; Wrecks.reset() puts the street back. */
  reset() {
    if (this.driven) this.discard(this.driven);
    while (this.left.length) this.discard(this.left[0]);
    this.refresh();
  }
}
