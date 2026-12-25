import * as THREE from 'three';
import { BONES, ARM, LEG } from './humanShape.js';

// How a person from humanShape.js walks. A foot on the ground stays where it was put: the path of each
// ankle is laid out first and the knee is then bent to reach it. Hips, shoulders, arms and head
// ride on top of that.

export const STRIDE = 1.27; // metres in two steps, for a figure of its own size
const STANCE = 0.6;         // the share of that a foot spends on the ground
const AHEAD = 0.31;                               // how far in front of the hips the foot comes down

const at = (i) => new THREE.Vector3(BONES[i][2], BONES[i][3], BONES[i][4]);
const THIGH = at(LEG(0) + 1).sub(at(LEG(0))), SHIN = at(LEG(0) + 2).sub(at(LEG(0) + 1));
const A = THIGH.length(), B = SHIN.length();
const X = new THREE.Vector3(1, 0, 0);
const _q = new THREE.Quaternion(), _inv = new THREE.Quaternion(), _thigh = new THREE.Quaternion(), _shin = new THREE.Quaternion(), _e = new THREE.Euler();
const _hip = new THREE.Vector3(), _knee = new THREE.Vector3(), _end = new THREE.Vector3(), _u = new THREE.Vector3(), _pole = new THREE.Vector3(), _d = new THREE.Vector3();
const lerp = THREE.MathUtils.lerp, clamp = THREE.MathUtils.clamp;
const ease = (t) => { const k = clamp(t, 0, 1); return k * k * (3 - 2 * k); };

/** Where an ankle is with the foot down: z is where it would be flat, pitch is toe-down. */
function planted(z, pitch, out) {
  out.pitch = pitch;
  out.toe = -Math.max(0, pitch); // the toes stay on the ground as the heel lifts
  const c = Math.cos(pitch), s = Math.sin(pitch);
  if (pitch < 0) { // rocking on the heel
    out.y = 0.085 * c - 0.05 * s;
    out.z = z - 0.05 + 0.085 * s + 0.05 * c;
  } else { // rolling over the ball of the foot
    out.y = 0.025 + 0.06 * c + 0.12 * s;
    out.z = z + 0.12 + 0.06 * s - 0.12 * c;
  }
  return out;
}
const LIFT = planted(AHEAD - STRIDE * STANCE, 0.75, {}), LAND = planted(AHEAD, -0.35, {});

/** An ankle's place at u, 0 to 1 round one stride, from the moment its heel strikes. */
function step(u, out) {
  if (u < STANCE) return planted(AHEAD - STRIDE * u, u < 0.1 ? lerp(-0.35, 0, u / 0.1) : 0.75 * ease((u - 0.38) / (STANCE - 0.38)), out);
  const s = (u - STANCE) / (1 - STANCE), s2 = s * s, s3 = s2 * s, m = -STRIDE * (1 - STANCE); // leaves and lands at ground speed
  out.z = (2 * s3 - 3 * s2 + 1) * LIFT.z + (s3 - 2 * s2 + s) * m + (-2 * s3 + 3 * s2) * LAND.z + (s3 - s2) * m;
  out.y = lerp(LIFT.y, LAND.y, ease(s)) + 0.05 * Math.sin(Math.PI * s);
  out.pitch = s < 0.5 ? lerp(0.75, 0.1, ease(s * 2)) : lerp(0.1, -0.35, ease(s * 2 - 1));
  out.toe = -0.75 * Math.max(0, 1 - s * 3);
  return out;
}

export class Walk {
  constructor(person) {
    this.p = person;
    this.foot = [{}, {}];
    this.turn = 0; // where the head is turned
    this.t = 0;
  }

  /** phase counts strides, w is how much of a walk this is (0 standing), look is where the head wants to be. */
  pose(dt, phase, w, look = 0) {
    const { bones } = this.p, t = (this.t += dt), u = phase - Math.floor(phase), round = Math.PI * 2 * u, still = 1 - w;
    const sway = Math.sin(t * 0.43) * 0.022 * still; // weight from one leg to the other while standing
    const yaw = 0.085 * Math.cos(round) * w;
    const roll = -0.038 * Math.sin(round) * w - sway * 1.6;
    const hips = bones[0];
    _q.setFromEuler(_e.set(0, yaw, roll, 'YXZ'));
    hips.quaternion.copy(_q);

    // where each ankle should be
    for (let i = 0; i < 2; i++) {
      const s = i ? 1 : -1, f = step((u + i * 0.5) % 1, this.foot[i]);
      f.x = s * lerp(0.108, 0.082, w);
      f.y = lerp(0.085, f.y, w);
      f.z = lerp(i ? 0.035 : -0.03, f.z, w);
      f.pitch *= w;
      f.toe *= w;
    }
    // the hips ride as high as the stride asks, but never further than a leg can reach
    let high = lerp(0.95, 0.94 + 0.018 * Math.cos(Math.PI * 4 * (u - 0.3)), w);
    const side = -0.02 * Math.sin(round) * w + sway;
    for (let i = 0; i < 2; i++) {
      const f = this.foot[i], s = i ? 1 : -1;
      _hip.set(s * 0.092, -0.03, 0).applyQuaternion(_q);
      const dx = f.x - side - _hip.x, dz = f.z - _hip.z, reach = (A + B) * 0.997;
      const limit = f.y - _hip.y + Math.sqrt(Math.max(0.01, reach * reach - dx * dx - dz * dz));
      high = 0.5 * (high + limit - Math.sqrt((high - limit) ** 2 + 0.00006)); // the lower of the two, rounded off
    }
    hips.position.set(side, high, 0);

    for (let i = 0; i < 2; i++) {
      const f = this.foot[i], s = i ? 1 : -1, leg = LEG(i);
      _hip.set(s * 0.092, -0.03, 0).applyQuaternion(_q).add(hips.position);
      _u.set(f.x, f.y, f.z).sub(_hip);
      const long = Math.min(_u.length(), (A + B) * 0.9995);
      _u.normalize();
      const cos = clamp((A * A + long * long - B * B) / (2 * A * long), -1, 1);
      _pole.set(s * 0.05, 0, 1).applyAxisAngle(THREE.Object3D.DEFAULT_UP, yaw); // knees go forward
      _pole.addScaledVector(_u, -_pole.dot(_u)).normalize();
      _knee.copy(_hip).addScaledVector(_u, A * cos).addScaledVector(_pole, A * Math.sqrt(1 - cos * cos));
      _end.copy(_hip).addScaledVector(_u, long);
      _thigh.setFromUnitVectors(_d.copy(at(leg + 1)).sub(at(leg)).normalize(), _knee.clone().sub(_hip).normalize());
      _shin.setFromUnitVectors(_d.copy(at(leg + 2)).sub(at(leg + 1)).normalize(), _end.sub(_knee).normalize());
      bones[leg].quaternion.copy(_inv.copy(_q).invert()).multiply(_thigh);
      bones[leg + 1].quaternion.copy(_inv.copy(_thigh).invert()).multiply(_shin);
      bones[leg + 2].quaternion.copy(_inv.copy(_shin).invert()).multiply(_thigh.setFromAxisAngle(X, f.pitch));
      bones[leg + 3].quaternion.setFromAxisAngle(X, f.toe);
    }

    // the back turns against the hips, so that the shoulders swing the other way
    const breath = Math.sin(t * 1.55) * still;
    bones[1].rotation.set(0.025 * w + 0.004 * breath, -yaw * 1.05, -roll * 0.65);
    bones[2].rotation.set(0.012 * w + 0.011 * breath, -yaw * 0.95, -roll * 0.35);
    this.turn += (look - this.turn) * Math.min(1, dt * 4);
    bones[3].rotation.set(-0.012 * w - 0.006 * breath, yaw * 0.6 + this.turn * 0.4, 0);
    bones[4].rotation.set(0.02 - 0.025 * w + 0.012 * Math.cos(Math.PI * 4 * u) * w, yaw * 0.4 + this.turn * 0.6, roll * 0.2);

    for (let i = 0; i < 2; i++) {
      const s = i ? 1 : -1, arm = ARM(i);
      const swing = (i ? -1 : 1) * Math.cos(round - 0.25) * w; // back with the leg on the same side
      bones[arm].rotation.set(swing * 0.36 - 0.03 * w, 0, -s * (0.262 - 0.012 * breath));
      bones[arm + 1].rotation.set(-(0.2 + 0.1 * w + 0.3 * Math.max(0, -swing)), 0, s * 0.05);
      bones[arm + 2].rotation.set(-0.06 - 0.1 * Math.max(0, -swing), 0, 0);
    }
  }
}
