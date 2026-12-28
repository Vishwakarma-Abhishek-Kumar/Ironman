import * as THREE from 'three';
import { clamp, damp, lerp, angleDiff } from '../core/util.js';

// How he sits in what he drives: hands on the wheel or the bars and going round with them, feet on the
// pedals or the pegs, and the way in and out. All of it is worked out in the vehicle's own space (his
// left is +x, forward is +z) from where the hands and feet have to be, so it fits whatever suit he wears.

const PI = Math.PI;
const FIST = { x: 0.005, y: -0.041, z: 0.08 };  // middle of what a closed fist holds, from the wrist joint; x towards the palm
const THUMB = new THREE.Vector3(0, 0.287, 0.958); // along what it holds, out past the thumb
const REST = 0.97;        // where on the rim each hand lives: about ten and two
const LOW = 0.2, HIGH = 1.9; // how far round it a hand goes before it lets go and takes a new hold
const HELM = 5.5;         // turns of the wheel to one of the road wheels (Bodywork.pose)
const SWING = 1.12;       // how far the door opens, radians (Bodywork.pose)
const SOLE = 0.108;       // ankle to the sole, and to the ball of the foot and the heel
const BALL = 0.12, HEEL = 0.08;
const GAS = -0.09, BRAKE = 0.03; // the pedals, from the middle of the seat

const smooth = (a, b, t) => { const k = clamp((t - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };
const X = new THREE.Vector3(1, 0, 0);
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _d = new THREE.Vector3(), _e = new THREE.Vector3(), _p = new THREE.Vector3();
const _u = new THREE.Vector3(), _v = new THREE.Vector3(), _w = new THREE.Vector3(), _n = new THREE.Vector3();
const _at = new THREE.Vector3(), _along = new THREE.Vector3(), _pole = new THREE.Vector3(), _goal = new THREE.Vector3(), _joint = new THREE.Vector3();
const _q = new THREE.Quaternion(), _r = new THREE.Quaternion(), _s = new THREE.Quaternion(), _t = new THREE.Quaternion();
const _hold = new THREE.Quaternion(), _upper = new THREE.Quaternion(), _lower = new THREE.Quaternion(), _end = new THREE.Quaternion(), _trunk = new THREE.Quaternion(), _back = new THREE.Quaternion();
const _m = new THREE.Matrix4(), _o = new THREE.Matrix4();
const _euler = new THREE.Euler(), _yawed = new THREE.Euler(0, 0, 0, 'YXZ');

/** The turn that takes the pair u, v to the pair u2, v2 (each pair at right angles, length one). */
function carry(u, v, u2, v2, out) {
  _m.makeBasis(u, v, _w.crossVectors(u, v));
  _o.makeBasis(u2, v2, _w.crossVectors(u2, v2));
  return out.setFromRotationMatrix(_o.multiply(_m.transpose()));
}

/**
 * Two bones and a hinge: turns `upper` and `lower` so that the end of b reaches `to`, all in the space the
 * first joint sits in, with the middle joint pushed towards `pole`. `way` 1 bends as an elbow does, -1 as a knee.
 */
function reach(a, b, to, pole, way, upper, lower) {
  const la = a.length(), lb = b.length();
  if (la < 1e-3 || lb < 1e-3) return false; // the plates have not arrived
  const far = Math.max(1e-4, to.length()), d = clamp(far, Math.abs(la - lb) + 0.02, (la + lb) * 0.999);
  _d.copy(to).divideScalar(far);
  _p.copy(pole).addScaledVector(_d, -pole.dot(_d));
  if (_p.lengthSq() < 1e-6) _p.set(0, 0, -way).addScaledVector(_d, way * _d.z);
  _p.normalize();
  const c = clamp((la * la + d * d - lb * lb) / (2 * la * d), -1, 1);
  _e.copy(_d).multiplyScalar(la * c).addScaledVector(_p, la * Math.sqrt(1 - c * c));
  _n.crossVectors(_d, _p).multiplyScalar(way);
  // the hinge of either bone is its own x, squared up to the line of the bone
  _a.copy(a).divideScalar(la); _u.copy(X).addScaledVector(_a, -_a.x).normalize();
  carry(_a, _u, _v.copy(_e).divideScalar(la), _n, upper);
  _c.copy(_d).multiplyScalar(d).sub(_e).applyQuaternion(_q.copy(upper).invert()).normalize();
  _b.copy(b).divideScalar(lb); _v.copy(X).addScaledVector(_b, -_b.x).normalize();
  carry(_b, _v, _c, _u, lower);
  return true;
}

/** Eases a joint from the pose it was given this frame to `to`. `y` is that turn of it where animate() sets one; null: from where it already is. */
function settle(joint, to, w, y = 0) {
  if (w >= 1) { joint.quaternion.copy(to); return; }
  if (y === null) { joint.quaternion.slerp(to, w); return; }
  _t.setFromEuler(_euler.set(joint.rotation.x, y, joint.rotation.z));
  joint.quaternion.copy(_t.slerp(to, w));
}

/** The sleeve inside a wrist runs on past the fist, which shows once the hand is round something. */
function stub(hand, on) { for (const mesh of hand.children) if (mesh.name === 'frame') mesh.visible = on; }

/** The box round a joint's own plates, in its own space. */
function extent(group) {
  const box = new THREE.Box3(), one = new THREE.Box3();
  for (const mesh of group.children) {
    if (!mesh.isMesh || mesh.name === 'frame' || mesh.material.depthWrite === false) continue;
    mesh.updateMatrix();
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
    box.union(one.copy(mesh.geometry.boundingBox).applyMatrix4(mesh.matrix));
  }
  return box;
}

/** What is straight above (way 1) or below (-1) a point inside a vehicle: its height, or null. */
function surface(kit, x, y, z, way) {
  let best = null;
  for (const g of [kit.body.body, kit.body.trim]) {
    if (!g) continue;
    const p = g.attributes.position, order = g.index, n = (order || p).count;
    for (let i = 0; i < n; i += 3) {
      const a = order ? order.getX(i) : i, b = order ? order.getX(i + 1) : i + 1, c = order ? order.getX(i + 2) : i + 2;
      const ax = p.getX(a) - x, az = p.getZ(a) - z, bx = p.getX(b) - x, bz = p.getZ(b) - z, cx = p.getX(c) - x, cz = p.getZ(c) - z;
      const u = bx * cz - cx * bz, v = cx * az - ax * cz, w = ax * bz - bx * az, sum = u + v + w;
      if (Math.abs(sum) < 1e-9 || u * sum < 0 || v * sum < 0 || w * sum < 0) continue;
      const h = (u * p.getY(a) + v * p.getY(b) + w * p.getY(c)) / sum;
      if ((h - y) * way > 0 && (best === null || (best - h) * way > 0)) best = h;
    }
  }
  return best;
}

export class Rider {
  constructor(player) {
    this.player = player;
    this.kit = null;
    this.fits = new Map();
    this.offset = new THREE.Vector3();
    this.given = new THREE.Vector3();
    this.root = new THREE.Vector3(); // where his hips are this frame, in the vehicle's space
    this.hold = [0, 1].map(() => ({ at: 0, from: 0, to: 0, t: 1 }));
    this.feet = [0, 1].map(() => ({ at: new THREE.Vector3(), pitch: 0, roll: 0, yaw: 0 }));
    this.out = 0; // 0 to 1: how far his right arm is out of his own window, so how far down that has to be
    this.neck = new THREE.Vector3();
    this.tilt = 0; // how far his chest leans forward, radians, for whoever aims from it
    this.calm();
  }

  calm() {
    this.short = this.strain = this.sway = this.dip = this.look = this.nod = this.pedal = this.press = 0;
    this.wheel = this.from = 0;
    this.hold.forEach((h, i) => { h.at = (i ? -1 : 1) * REST; h.t = 1; });
  }

  mount(kit) {
    this.kit = kit;
    this.calm();
    this.hips(kit, this.root);
  }

  /** Where his hips belong in the vehicle's own space. */
  hips(kit, out) {
    this.given.copy(this.fit(kit).hips);
    return out.copy(this.given);
  }

  /** Where he stands to get in or out, on his own side: x and z in the vehicle's space. */
  stand(kit) { return this.fit(kit).stand; }

  /** How this suit sits in this vehicle. Measured once for each. */
  fit(kit) {
    const { model } = this.player, old = this.fits.get(kit);
    const { arms, legs, torso, head } = model.joints, ready = arms[0].el.position.lengthSq() > 1e-4;
    if (old && old.model === model && old.ready === ready) return old;
    const k = this.player.def.build.scale, seat = kit.seat;
    const under = ready ? Math.max(0.05, -legs[0].hip.position.y - extent(legs[0].hip).min.z) : 0.13 * k;
    const top = ready ? extent(head).max.y : 0.33 * k, neck = ready ? this.neck.y : 0.42 * k, waist = ready ? torso.position.y : 0.185 * k;
    const F = { model, ready, hips: new THREE.Vector3(seat.x, 0, seat.z), pitch: 0, lean: seat.lean, duck: 0, floor: 0, roof: Infinity, clear: Infinity, edge: 0, forth: 0, slide: 0, stand: { x: kit.step.x, z: kit.step.z } };
    if (ready && this.neckOf !== model) { this.neckOf = model; this.neck.copy(head.position); }
    const pad = surface(kit, seat.x, seat.y + 0.08, seat.z, -1) ?? seat.y - 0.09;
    if (kit.car) {
      // he waits behind the edge of the door, out of the way of its swing
      const leaf = kit.door.body;
      if (!leaf.boundingBox) leaf.computeBoundingBox();
      F.edge = -leaf.boundingBox.min.z;
      F.forth = clamp((F.edge - 0.62) * 1.25, 0.05, 0.4); // to lean out of his window he first has to come level with it
      F.slide = 0.22 - (0.95 + kit.hinge[0]) * 0.45;
      F.stand.x = -(kit.size.hw + 0.42 * k); F.stand.z = kit.hinge[2] - F.edge - 0.27 * k;
      F.floor = surface(kit, seat.x + GAS, kit.feet[1] - 0.02, kit.feet[0] - 0.05, -1) ?? kit.feet[1] - 0.05;
      for (const back of [0.15, 0.3]) for (const u of [-0.08, 0.08]) F.roof = Math.min(F.roof, surface(kit, seat.x + u, seat.y + 0.78, seat.z - back, 1) ?? kit.size.h - 0.1);
      // slides down and lies back in the seat until the helmet is under the lining
      for (let t = 0; t <= 1.401; t += 0.05) {
        F.lean = (seat.lean - 0.14 * t) * 0.72; F.pitch = (seat.lean - 0.14 * t) * 0.28;
        F.hips.y = pad + under - 0.03 - 0.05 * Math.min(1, t); F.hips.z = seat.z + 0.02 + 0.05 * t;
        F.clear = F.roof - (F.hips.y + waist * Math.cos(F.pitch) + neck * Math.cos(F.pitch + F.lean) + top);
        if (F.clear > 0.045) break;
      }
      if (F.clear < 0.008) F.duck = Math.min(0.3, (0.008 - F.clear) * 6);
    } else {
      F.floor = surface(kit, kit.pegs.x, kit.pegs.y + 0.03, kit.pegs.z, -1) ?? kit.pegs.y - 0.03;
      F.hips.y = pad + under - 0.02;
      // forward on the saddle and over the bars until the arms reach with a bend left in them
      const sh = arms[0].sh.position, arm = arms[0].el.position.length() + arms[0].hand.position.length();
      for (let t = 0; t <= 1.6; t += 0.05) {
        const all = seat.lean + 0.34 * t;
        F.pitch = all * 0.4; F.lean = all * 0.6; F.hips.z = seat.z + 0.1 * Math.min(1, t);
        const y = F.hips.y + waist * Math.cos(F.pitch) + sh.y * Math.cos(all), z = F.hips.z + waist * Math.sin(F.pitch) + sh.y * Math.sin(all);
        if (!ready || Math.hypot(kit.grips.x - sh.x, kit.grips.y - y, kit.grips.z - z) < arm * 0.96) break;
      }
    }
    this.fits.set(kit, F);
    return F;
  }

  /**
   * Every frame, after the suit's own animate(). s: steer, lean, gas, brake, speed, foot (weight of the foot on
   * the ground, on his `side`), shoot, inn, door, side. Gives how far his hips are from hips() while he climbs in.
   */
  pose(dt, s) {
    const P = this.player, m = P.model, { kit } = this, { arms, legs, torso, head, hips } = m.joints;
    if (!kit) return this.offset.set(0, 0, 0);
    const F = this.fit(kit), k = P.def.build.scale, inn = clamp(s.inn ?? 1, 0, 1), side = Math.sign(s.side || kit.step.x || -1), shoot = clamp(s.shoot || 0, 0, 1);
    this.k = k;

    // what the drive does to his body, eased so that nothing snaps
    const v = Math.abs(s.speed || 0), bend = kit.car ? clamp((v * v * s.steer) / 26, -1, 1) * 0.07 : clamp(s.lean, -0.9, 0.9) * 0.12;
    this.sway = damp(this.sway, bend, 6, dt);
    this.dip = damp(this.dip, (s.brake * 0.09 - s.gas * 0.02) * Math.min(1, v / 5), 7, dt);
    const turn = angleDiff(P.bodyYaw, P.yaw);
    this.look = damp(this.look, clamp(turn, -1.25, 1.25), 9, dt);
    this.nod = damp(this.nod, clamp(P.pitch || 0, -0.5, 0.45), 9, dt);

    const path = kit.car ? this.climbIn(F, inn, side, k, clamp(s.door || 0, 0, 1)) : this.swingOver(F, inn, side, k);
    this.out = kit.car ? shoot * smooth(0.95, 1, inn) : 0;
    this.root.copy(F.hips).add(path);
    this.root.x -= F.slide * this.out; this.root.y -= (0.22 - F.slide) * 0.35 * this.out; this.root.z += 0.06 * this.out; // up against his own door, so that his elbow clears the sill
    this.offset.copy(this.root).sub(this.given);

    // ---- trunk
    const { sat, yaw, stoop } = this;
    m.bank.rotation.z = 0;
    hips.rotation.set(0, 0, 0);
    m.body.position.set(0, 0, 0);
    m.body.quaternion.setFromEuler(_yawed.set(F.pitch * sat + stoop * 0.45, yaw, 0));
    // one shoulder follows the bars round, and he leans to what his arms would not quite reach
    this.strain = damp(this.strain, this.short, 14, dt);
    this.short = 0;
    const chest = ((kit.car ? 0.42 : clamp(this.look, -0.5, 0.5)) * shoot + s.steer * (kit.car ? 0.12 : 0.5) * (1 - shoot)) * sat;
    torso.quaternion.setFromEuler(_yawed.set(lerp(torso.rotation.x, F.lean, sat) + stoop * 0.55 + (this.dip + this.strain) * sat + F.forth * this.out, chest, -this.sway * sat + 0.12 * this.out));
    this.tilt = F.pitch * sat + stoop + (F.lean + this.dip + this.strain) * sat + F.forth * this.out;
    _trunk.copy(m.body.quaternion).multiply(torso.quaternion);
    _back.copy(_trunk).invert();

    // his head tips in under the roof while he leans out of the window; otherwise
    // the head stays level in a bend and looks where he looks, as far as a neck goes
    const free = clamp(this.look * (inn < 1 ? sat : 1), -1.25, 1.25);
    _q.setFromEuler(_yawed.set(-this.nod * sat + F.duck + stoop * 0.35, yaw + free, kit.car ? -0.36 * this.out : clamp(s.lean, -0.6, 0.6) * 0.7 * sat));
    head.quaternion.copy(_back).multiply(_q);
    // over the bars he cranes his neck, or the helmet sinks between the shoulders
    if (F.ready) { head.position.copy(this.neck); if (!kit.car) { head.position.y += 0.026 * k * sat; head.position.z += 0.012 * k * sat; } }

    // ---- arms
    if (kit.car) this.turnWheel(dt, s.steer);
    for (let i = 0; i < 2; i++) {
      const a = arms[i], w = this.grip * (i ? 1 - shoot : 1);
      if (kit.car) this.onRim(i, a.side); else this.onBar(a.side, s.steer);
      this.arm(m, a, w);
      const busy = kit.car && (inn < 1 || s.door > 0) ? this.byDoor(m, a, i, F, inn, clamp(s.door || 0, 0, 1)) : 0;
      a.jet.visible = false;
      stub(a.hand, this.grip < 0.5 && busy < 0.3);
    }

    // ---- legs
    this.plant(F, s, dt, inn, side, k);
    for (let i = 0; i < 2; i++) this.leg(m, legs[i], this.feet[i], this.step);
    legs[0].boot.visible = legs[1].boot.visible = false;
    return this.offset;
  }

  // ------------------------------------------------------------ hands
  /** Each hand goes round with the rim, and past the end of its reach lets go and takes a new hold. */
  turnWheel(dt, steer) {
    const by = (steer - this.wheel) * HELM;
    this.wheel = steer;
    for (let i = 0; i < 2; i++) {
      const h = this.hold[i], side = i ? -1 : 1;
      if (h.t < 1) {
        h.t = Math.min(1, h.t + dt / 0.2);
        h.at = lerp(h.from, h.to, smooth(0, 1, h.t));
        continue;
      }
      // with the wheel about straight they drift back to where they rest
      const calm = Math.max(0, 1 - Math.abs(steer) * 9) * Math.max(0, 1 - Math.abs(by) / Math.max(dt, 1e-3) / 1.5);
      h.at = lerp(h.at + by, side * REST, 1 - Math.exp(-5 * calm * dt));
      const on = h.at * side;
      if (on >= LOW && on <= HIGH) continue;
      h.at = side * clamp(on, LOW, HIGH); // the rim slips through his hand until the other has hold of it
      if (this.hold[1 - i].t < 1 || Math.abs(by) < 1e-4) continue;
      h.from = h.at; h.to = side * (on < LOW ? HIGH - 0.5 : LOW + 0.3); h.t = 0;
    }
  }

  onRim(i, side) {
    const { helm } = this.kit, h = this.hold[i], s = Math.sin(h.at), c = Math.cos(h.at), off = Math.sin(PI * h.t) * (h.t < 1 ? 0.05 : 0);
    _q.setFromAxisAngle(X, helm.tilt);
    _at.set(s * (helm.r + off * 0.5), c * (helm.r + off * 0.5), -off).applyQuaternion(_q);
    _at.x += helm.at[0]; _at.y += helm.at[1]; _at.z += helm.at[2];
    _along.set(-side * c, side * s, 0).applyQuaternion(_q);
    _pole.set(side * (i ? 0.3 : 0.5), -1, -0.2);
  }

  onBar(side, steer) {
    const { grips, pivot, rake } = this.kit;
    _q.setFromAxisAngle(_u.set(0, Math.cos(rake), -Math.sin(rake)), steer);
    _at.set(side * grips.x - pivot[0], grips.y - pivot[1], grips.z - pivot[2]).applyQuaternion(_q);
    _at.x += pivot[0]; _at.y += pivot[1]; _at.z += pivot[2];
    _along.set(-side * 0.982, 0.025, 0.19).applyQuaternion(_q);
    _pole.set(side * 0.4, -1, -0.3);
  }

  /** A point of the open door: how far from the hinge, how high, and how far in from its skin. */
  onDoor(d, y, deep, door, upright) {
    const { hinge } = this.kit, s = Math.sin(door * SWING), c = Math.cos(door * SWING);
    _at.set(hinge[0] + deep * c - d * s, y, hinge[2] - deep * s - d * c);
    if (upright) _along.set(0, 1, 0); else _along.set(s, 0, c);
  }

  /** The door is pulled open by the edge of its window, held while he lowers himself in, and pulled to behind him. */
  byDoor(m, a, i, F, inn, door) {
    const { kit } = this;
    let w;
    if (!i) {
      w = smooth(0.02, 0.16, door) * (1 - smooth(0.5, 0.85, door)) * (1 - smooth(0.04, 0.16, inn));
      if (w > 0) { this.onDoor(F.edge - 0.03, kit.beltY + 0.1, 0.065, door, true); _pole.set(0.7, -1, -0.3); w = this.arm(m, a, w, true); }
      const hold = smooth(0.2, 0.36, inn) * (1 - smooth(0.52, 0.68, inn));
      if (hold > 0) { this.onDoor(F.edge * 0.45, kit.beltY - 0.14, 0.25, door, false); _pole.set(0.5, -0.6, -1); w = Math.max(w, this.arm(m, a, hold, true)); }
      return w;
    }
    w = smooth(0.45, 0.85, door) * (1 - smooth(0.28, 0.42, inn));
    if (w > 0) { this.onDoor(F.edge - 0.03, kit.beltY + 0.24, 0.115, door, true); _pole.set(-0.6, -1, -0.3); w = this.arm(m, a, w, true); }
    const knee = smooth(0.34, 0.48, inn) * (1 - smooth(0.54, 0.7, inn));
    if (knee > 0) { // a hand on his own thigh as he goes down
      _q.setFromEuler(_yawed.set(0, this.yaw, 0));
      _at.set(-0.2, 0.13, 0.27).multiplyScalar(this.k).applyQuaternion(_q).add(this.root);
      _along.set(1, 0, 0.35).normalize().applyQuaternion(_q);
      _pole.set(-0.3, -0.5, -1).applyQuaternion(_q);
      w = Math.max(w, this.arm(m, a, knee, true));
    }
    const shut = smooth(0.9, 1, inn) * smooth(0.04, 0.22, door);
    if (shut > 0) { this.onDoor(F.edge * 0.55, kit.beltY - 0.17, 0.2, door, false); _pole.set(-0.2, -1, -0.4); w = Math.max(w, this.arm(m, a, shut, true)); }
    return w;
  }

  /**
   * A closed hand round what is at _at and runs along _along, the wrist as straight as that allows. `over`: on
   * top of the pose it has, and only as far as it can reach. Gives the weight it was done with.
   */
  arm(m, a, w, over = false) {
    if (w <= 0) { if (!over) a.sh.rotation.y = a.hand.rotation.y = a.hand.rotation.z = 0; return 0; }
    const { torso } = m.joints, k = this.k;
    // the shoulder, and from it everything in the chest's own space
    _joint.copy(torso.position).applyQuaternion(m.body.quaternion).add(this.root);
    _at.sub(_joint).applyQuaternion(_back).sub(a.sh.position);
    _along.applyQuaternion(_back);
    if (over) w *= 1 - smooth(1.02, 1.3, _at.length() / (a.el.position.length() + a.hand.position.length() + 1e-6));
    if (w <= 0) return 0;
    _pole.applyQuaternion(_back);
    _u.set(0, 1, 0).addScaledVector(THUMB, -THUMB.y).normalize();
    _s.identity();
    _goal.copy(_at).multiplyScalar(-1);
    let ok = false;
    for (let turn = 0; turn < 4; turn++) {
      _v.copy(_goal).addScaledVector(_along, -_goal.dot(_along)).normalize();
      _u.set(0, 1, 0).addScaledVector(THUMB, -THUMB.y).normalize();
      carry(THUMB, _u, _along, _v, _hold);
      _goal.set(-a.side * FIST.x * k, FIST.y * k, FIST.z * k).applyQuaternion(_hold);
      _joint.copy(_at).sub(_goal);
      ok = reach(a.el.position, a.hand.position, _joint, _pole, 1, _upper, _lower);
      if (!ok) return 0;
      _goal.copy(a.el.position).applyQuaternion(_upper).sub(_joint); // wrist to elbow
    }
    // (what is asked for next frame is on top of what the lean has already won)
    if (!over) this.short = Math.min(0.3, Math.max(this.short, this.strain + (_joint.length() / this.k - 0.545) * 2.2));
    // the turn of the wrist along the forearm is the forearm's, the rest is the hand's
    _end.copy(_upper).multiply(_lower).invert().multiply(_hold);
    _b.copy(a.hand.position).normalize();
    let twist = 2 * Math.atan2(_end.x * _b.x + _end.y * _b.y + _end.z * _b.z, _end.w);
    if (twist > PI) twist -= 2 * PI; else if (twist < -PI) twist += 2 * PI;
    _r.setFromAxisAngle(_b, clamp(twist, -1.7, 1.7));
    _lower.multiply(_r);
    _end.premultiply(_r.invert());
    const y = over ? null : a.el.rotation.y, o = over ? null : 0;
    settle(a.sh, _upper, w, o); settle(a.el, _lower, w, y); settle(a.hand, _end, w, o);
    return w;
  }

  /** Points the right arm where he looks, by weight w, whatever the seat has done to his chest. After pose(). */
  aim(w, kick = 0) {
    const P = this.player, a = P.model.joints.arms[1], turn = angleDiff(P.bodyYaw, P.yaw), up = P.pitch || 0;
    if (this.kit?.car) { this.aimOut(a, turn, up, w, kick); return; }
    // straight from the shoulder, and a hair high and wide of the line, or from behind his own back hides it
    const yaw = turn - 0.045, rise = up + 0.055 + kick * 0.03;
    _back.copy(P.model.body.quaternion).multiply(P.model.joints.torso.quaternion).invert();
    _d.set(Math.sin(yaw) * Math.cos(rise), Math.sin(rise), Math.cos(yaw) * Math.cos(rise)).applyQuaternion(_back);
    _goal.copy(_d).multiplyScalar((a.el.position.length() + a.hand.position.length()) * (0.998 - kick * 0.004));
    _pole.set(-0.4, -1, 0).applyQuaternion(_back);
    if (!reach(a.el.position, a.hand.position, _goal, _pole, 1, _upper, _lower)) return;
    a.sh.quaternion.slerp(_upper, w);
    a.el.quaternion.slerp(_lower, w);
    a.hand.quaternion.slerp(_r.setFromEuler(_euler.set(-1.3, 0, 0)), w);
    a.jet.visible = false;
  }

  /** Out of his own window: the elbow over the sill, the forearm along the line of aim, the palm to the target. */
  aimOut(a, turn, up, w, kick) {
    const { torso } = this.player.model.joints, { body } = this.player.model, la = a.el.position.length();
    if (la < 1e-3) return;
    _trunk.copy(body.quaternion).multiply(torso.quaternion);
    _back.copy(_trunk).invert();
    _joint.copy(torso.position).applyQuaternion(body.quaternion).add(this.root).add(_v.copy(a.sh.position).applyQuaternion(_trunk));
    // he cannot point back through the cabin: what is on the other side he aims for as near as the window lets him
    const yaw = clamp(turn - 0.06, -1.9, 0.06), rise = clamp(up, -0.2, 0.7) + kick * 0.05, wide = clamp(yaw, -1.5, -1.42);
    const lift = clamp((Math.max(_joint.y - 0.03, this.kit.beltY + 0.19) - _joint.y) / la, -0.4, 0.9), level = Math.sqrt(1 - lift * lift);
    _e.set(Math.sin(wide) * level, lift, Math.cos(wide) * level).applyQuaternion(_back);
    _d.set(Math.sin(yaw) * Math.cos(rise), Math.sin(rise), Math.cos(yaw) * Math.cos(rise)).applyQuaternion(_back);
    _n.set(0, -1, 0).applyQuaternion(_back); // the same way up whichever way it bends, or its plates turn over into the door
    _n.addScaledVector(_e, -_n.dot(_e)).normalize();
    _a.copy(a.el.position).divideScalar(la); _u.copy(X).addScaledVector(_a, -_a.x).normalize();
    carry(_a, _u, _e, _n, _upper);
    _q.copy(_upper).invert();
    _n.crossVectors(_n, _d).negate(); // the forearm turned over, so that the wrist bends up and shows the palm
    _d.applyQuaternion(_q);
    _n.applyQuaternion(_q).addScaledVector(_d, -_n.dot(_d)).normalize();
    _b.copy(a.hand.position).normalize(); _v.copy(X).addScaledVector(_b, -_b.x).normalize();
    carry(_b, _v, _d, _n, _lower);
    a.sh.quaternion.slerp(_upper, w);
    a.el.quaternion.slerp(_lower, w);
    a.hand.quaternion.slerp(_r.setFromEuler(_euler.set(-1.3, 0, 0)), w);
    a.jet.visible = false;
  }

  // ------------------------------------------------------------ feet
  leg(m, l, foot, w) {
    if (w <= 0) { l.hip.rotation.y = l.knee.rotation.y = l.knee.rotation.z = l.ankle.rotation.z = 0; return; }
    _q.copy(m.body.quaternion).invert();
    _at.copy(foot.at).sub(this.root).applyQuaternion(_q).sub(l.hip.position);
    _pole.copy(foot.pole).applyQuaternion(_q);
    _hold.setFromEuler(_yawed.set(-foot.pitch, foot.yaw, foot.roll)).premultiply(_q);
    if (!reach(l.knee.position, l.ankle.position, _at, _pole, -1, _upper, _lower)) return;
    _end.copy(_upper).multiply(_lower).invert().multiply(_hold);
    const y = l.ankle.rotation.y;
    settle(l.hip, _upper, w); settle(l.knee, _lower, w); settle(l.ankle, _end, w, y);
  }

  /** Where each foot is and how it lies, all the way from the road to the pedals. */
  plant(F, s, dt, inn, side, k) {
    const { kit, feet } = this;
    this.pedal = damp(this.pedal, s.brake > 0.03 ? 1 : 0, 16, dt);
    this.press = damp(this.press, this.pedal > 0.5 ? s.brake : s.gas, 14, dt);
    for (let i = 0; i < 2; i++) {
      const f = feet[i], own = i ? -1 : 1;
      f.pole ??= new THREE.Vector3();
      if (kit.car) {
        // heel on the floor, the ball of the foot on the plate; lifted across from one pedal to the other
        const plate = kit.feet[1] + 0.012, on = i ? 1 : 0;
        const rest = clamp(Math.asin(clamp((plate - F.floor) / ((BALL + HEEL) * k), 0.1, 0.8)), 0.2, 0.75), pitch = i ? rest + 0.1 - 0.1 * this.press : rest * 0.8;
        const lift = on * Math.sin(PI * clamp(this.pedal, 0, 1)) * 0.035;
        f.pitch = pitch; f.yaw = i ? 0 : 0.08; f.roll = 0;
        f.at.set(kit.seat.x + (i ? lerp(GAS, BRAKE, this.pedal) : Math.min(0.17, 0.02 - kit.seat.x - 0.2)), F.floor + (SOLE * Math.cos(pitch) + HEEL * Math.sin(pitch)) * k + lift, kit.feet[0] + 0.1 - (BALL * Math.cos(rest) + SOLE * Math.sin(rest)) * k);
        f.pole.set(own * 0.42, 1, 0.1);
      } else {
        const bike = kit.pegs.x > 0.15;
        f.pitch = 0; f.yaw = own * (bike ? 0.12 : 0.05); f.roll = 0;
        f.at.set(own * (kit.pegs.x + (bike ? 0.035 : 0.05)), F.floor + SOLE * k, kit.pegs.z - (bike ? 0.05 : 0.02));
        f.pole.set(own * (bike ? 0.12 : 0.22), 0.75, 0.7);
      }
    }
    if (!kit.car) { // the near foot on the road when it stands; the road is not square to a machine that leans
      const f = feet[side > 0 ? 0 : 1], w = smooth(0, 1, clamp(s.foot || 0, 0, 1)), x = side * 0.34, t = Math.tan(clamp(s.lean || 0, -0.5, 0.5));
      if (w > 0) {
        f.at.lerp(_v.set(x, x * t + SOLE * k, F.hips.z + 0.13), w);
        f.at.x += side * 0.1 * Math.sin(PI * w); // round the outside of the peg
        f.pitch *= 1 - w; f.roll = (s.lean || 0) * w; f.yaw = side * lerp(0.1, 0.2, w);
        f.pole.lerp(_v.set(side * 0.35, 0.2, 1), w);
      }
    }
    if (inn >= 1) return;
    for (let i = 0; i < 2; i++) (kit.car ? this.legsIn : this.legOver).call(this, F, feet[i], i, inn, side, k);
  }

  // ------------------------------------------------------------ in and out
  /** Backs up to the seat, sits down sideways with his feet still on the road, then turns in. */
  climbIn(F, inn, side, k, door) {
    const { kit } = this, H = F.hips, round = smooth(0.46, 0.96, inn);
    this.sat = smooth(0.2, 0.95, inn);
    this.yaw = side * 1.35 * (smooth(0.02, 0.32, inn) - round);
    this.stoop = 0.74 * smooth(0, 0.27, inn) * (1 - smooth(0.84, 1, inn)); // kept down until his head is in under the roof
    this.grip = smooth(0.66, 0.97, inn);
    this.step = smooth(0, 0.08, inn);
    const { stand } = F, x = H.x + side * 0.3, z = kit.hinge[2] - F.edge * 0.6 - 0.12 * k, y = H.y + 0.05;
    this.from = stand.z + 0.31 * F.edge * smooth(0.3, 1, door); // he goes with the door as it opens
    _p.set(lerp(lerp(stand.x, x, smooth(0.14, 0.5, inn)), H.x, round), lerp(lerp(0.98 * k, y, smooth(0.14, 0.52, inn)), H.y, round), lerp(lerp(this.from, z, smooth(0.04, 0.4, inn)), H.z, round));
    _p.y -= 0.075 * smooth(0.46, 0.7, inn) * (1 - smooth(0.88, 1, inn)); // the cushion gives as he swings round
    return _p.sub(H);
  }

  legsIn(F, f, i, inn, side, k) {
    const { kit } = this, own = i ? -1 : 1, first = own * side < 0; // the leg nearer the front goes in first
    const { stand } = F, out = side * (kit.size.hw + 0.14), z = kit.hinge[2] - F.edge * 0.6 - 0.12 * k;
    // a step round, so as to face away from it
    const step = smooth(first ? 0.03 : 0.16, first ? 0.2 : 0.34, inn), swing = first ? smooth(0.46, 0.84, inn) : smooth(0.6, 0.99, inn);
    _v.set(lerp(stand.x + own * 0.13, out, step), SOLE * k + 0.07 * Math.sin(PI * step), lerp(this.from, z - side * own * 0.13, step));
    const sill = F.floor + 0.3 * k, over = Math.sin(PI * swing);
    f.at.lerpVectors(_v, f.at, swing);
    f.at.y = Math.max(f.at.y, lerp(f.at.y, sill, Math.min(1, over * 1.25)));
    f.pitch = lerp(0, f.pitch, swing) - 0.25 * over;
    f.yaw = lerp(side * 1.35 * step, f.yaw, swing);
    f.pole.lerpVectors(_v.set(side * 0.9 * step, 0.55, 1 - 0.9 * step), f.pole, smooth(0.2, 1, swing));
  }

  /** Takes the bars, stands on the near foot and brings the other leg over the back of the saddle. */
  swingOver(F, inn, side, k) {
    const { kit } = this, H = F.hips, across = smooth(0.05, 0.78, inn), sit = smooth(0.62, 1, inn);
    this.sat = smooth(0.35, 1, inn);
    this.yaw = -side * 0.3 * Math.sin(PI * smooth(0, 0.9, inn));
    this.stoop = 0.5 * Math.sin(PI * smooth(0.02, 0.98, inn));
    this.grip = smooth(0.08, 0.36, inn);
    this.step = smooth(0, 0.08, inn);
    _p.set(lerp(side * Math.abs(kit.step.x), H.x, across), lerp(0.98 * k, H.y, sit), lerp(kit.step.z, H.z, across));
    _p.y += 0.03 * Math.sin(PI * across);
    return _p.sub(H);
  }

  legOver(F, f, i, inn, side, k) {
    const { kit } = this, own = i ? -1 : 1, near = own === side, sx = side * Math.abs(kit.step.x);
    if (near) {
      const step = smooth(0.02, 0.22, inn), up = smooth(0.8, 1, inn);
      _v.set(lerp(sx + own * 0.13, side * 0.34, step), SOLE * k + 0.06 * Math.sin(PI * step), lerp(kit.step.z, F.hips.z + 0.13, step));
      f.at.lerpVectors(_v, f.at, up);
      f.pitch *= up; f.roll *= up;
      f.pole.lerpVectors(_v.set(side * 0.3, 0.1, 1), f.pole, up);
      return;
    }
    // up behind him, across over the tail, and down to the far side
    const t = smooth(0.14, 1, inn), a = (1 - t) * (1 - t), b = 2 * t * (1 - t), c = t * t, over = Math.sin(PI * t);
    const y = kit.seat.y + 0.85, z = -1.35;
    f.at.set(a * (sx + own * 0.13) + b * -side * 0.02 + c * f.at.x, a * SOLE * k + b * y + c * f.at.y, a * kit.step.z + b * z + c * f.at.z);
    f.pitch = lerp(0, f.pitch, t) - 0.9 * over;
    f.yaw = lerp(0, f.yaw, t) - own * 0.3 * over;
    f.pole.lerpVectors(_v.set(own * 0.2, 0.05, 1), f.pole, smooth(0.35, 1, t));
    f.pole.x += own * 2 * over; f.pole.y += 0.8 * over;
  }

  /** Every joint back to how animate() expects to find it. */
  leave() {
    const m = this.player.model;
    this.kit = null;
    this.tilt = this.out = 0;
    this.offset.set(0, 0, 0);
    this.calm();
    if (!m) return;
    const { arms, legs, torso, head, hips } = m.joints;
    m.bank.rotation.set(0, 0, 0);
    m.body.rotation.set(0, 0, 0); m.body.position.set(0, 0, 0);
    torso.rotation.set(0, 0, 0); head.rotation.set(0, 0, 0); hips.rotation.set(0, 0, 0);
    if (this.neckOf === m) head.position.copy(this.neck);
    for (const a of arms) { a.sh.rotation.set(0, 0, 0); a.el.rotation.set(0, 0, 0); a.hand.rotation.set(0, 0, 0); a.jet.visible = true; stub(a.hand, true); }
    for (const l of legs) { l.hip.rotation.set(0, 0, 0); l.knee.rotation.set(0, 0, 0); l.ankle.rotation.set(0, 0, 0); l.boot.visible = true; }
  }
}
