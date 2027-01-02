import * as THREE from 'three';

// How he stands in a suit-up: key poses in time, and what lies between them. Vikrant's show (dress.js) and those of
// the other suits (born.js) both use it, after the suit's own animate().

export const ease = (x) => THREE.MathUtils.smoothstep(x, 0, 1);

/** `own`: how much of it is his own quiet stance; then the joints, [left, right]. `hands`: where a wrist is to be, as on a man standing upright (metres, from between his soles), or null. `roll`: a hand turned about its arm. */
export const RELAXED = { own: 1, sh: [0, 0], z: [0, 0], el: [0, 0], hand: [0, 0], torso: 0, head: 0.12, hip: [0, 0], knee: [0, 0], foot: [0, 0], fist: 0.4 };
export const pose = (o) => ({ ...RELAXED, own: 0, ...o });

/** The keys of a list on either side of `t`, and how far it is from the one to the other. */
export const between = (list, t) => {
  const i = Math.max(0, list.findLastIndex(([at]) => at <= t)), a = list[i], b = list[i + 1] || a;
  const x = b === a ? 0 : (t - a[0]) / (b[0] - a[0]);
  return [a, b, ease(x)];
};

/** Two clocks from a list of [seconds, where the story is then]: story(seconds) and back, clock(story). It never jumps in speed, nor goes back. */
export function tempo(list) {
  const n = list.length - 1, rate = list.slice(1).map(([x, y], i) => (y - list[i][1]) / (x - list[i][0]));
  const slope = list.map((_, i) => (i === 0 ? rate[0] : i === n ? rate[n - 1] : 2 / (1 / rate[i - 1] + 1 / rate[i]))), total = list[n][0], end = list[n][1];
  const story = (now) => {
    if (now <= 0) return 0;
    if (now >= total) return end + now - total;
    const i = list.findLastIndex(([x]) => x <= now), [x, y] = list[i], [x2, y2] = list[i + 1], w = x2 - x, k = (now - x) / w, k2 = k * k, k3 = k2 * k;
    return y * (2 * k3 - 3 * k2 + 1) + w * slope[i] * (k3 - 2 * k2 + k) + y2 * (3 * k2 - 2 * k3) + w * slope[i + 1] * (k3 - k2);
  };
  const clock = (at) => {
    if (at <= 0) return 0;
    if (at >= end) return total + at - end;
    let a = 0, b = total;
    for (let i = 0; i < 40; i++) { const m = (a + b) / 2; if (story(m) < at) a = m; else b = m; }
    return b;
  };
  return { story, clock, total };
}

/** Returns stand(t, poses, air): `air` from 0, his feet held to the floor, to 1. And reach(), which bends an arm to a place. */
export function stander(suit) {
  const { arms, legs, torso, head } = suit.joints, { body, bank, root } = suit;
  const p = new THREE.Vector3(), inverse = new THREE.Matrix4();
  const lowest = () => { root.updateMatrixWorld(true); inverse.copy(root.matrixWorld).invert(); return Math.min(...legs.map((l) => p.setFromMatrixPosition(l.ankle.matrixWorld).applyMatrix4(inverse).y)); };

  const was = new THREE.Quaternion(), upper = new THREE.Vector3(), lower = new THREE.Vector3(), basis = new THREE.Matrix4(), way = new THREE.Vector3(), out = new THREE.Vector3();
  /** Bends an arm so that its wrist comes to `to`, the elbow towards `pole`; both in the space of the chest. */
  const reach = (arm, to, pole, w) => {
    const a = arm.el.position.length(), b = arm.hand.position.length(), far = way.subVectors(to, arm.sh.position), d = Math.min(far.length(), (a + b) * 0.995);
    far.normalize();
    const x = (a * a - b * b + d * d) / (2 * d), side = pole.addScaledVector(far, -pole.dot(far)).normalize();
    upper.copy(far).multiplyScalar(x).addScaledVector(side, Math.sqrt(Math.max(0, a * a - x * x)));
    lower.copy(far).multiplyScalar(d).sub(upper).normalize(); upper.normalize();
    const bend = upper.angleTo(lower), y = upper.clone().negate(), z = lower.clone().addScaledVector(upper, -lower.dot(upper)).normalize();
    arm.sh.quaternion.slerp(was.setFromRotationMatrix(basis.makeBasis(out.crossVectors(y, z), y, z)), w);
    arm.el.quaternion.slerp(was.setFromAxisAngle(out.set(1, 0, 0), -bend), w);
  };

  const to = new THREE.Vector3(), from = new THREE.Vector3(), chest = new THREE.Vector3(), pole = new THREE.Vector3();
  const stand = (t, poses, air = 0) => {
    const [[, a], [, b], k] = between(poses, t), mix = (f) => f(a) + (f(b) - f(a)) * k, own = mix((q) => q.own);
    const set = (joint, axis, f) => { joint.rotation[axis] = joint.rotation[axis] * own + mix(f); };
    bank.position.y = 0; bank.rotation.set(0, 0, 0);
    const standing = lowest();
    arms.forEach((arm, i) => {
      set(arm.sh, 'x', (q) => q.sh[i]); set(arm.sh, 'z', (q) => arm.side * q.z[i]); set(arm.sh, 'y', () => 0);
      set(arm.el, 'x', (q) => q.el[i]); set(arm.el, 'y', () => 0); set(arm.el, 'z', () => 0); set(arm.hand, 'x', (q) => q.hand[i]); arm.hand.rotation.y = arm.side * mix((q) => q.roll?.[i] || 0); arm.hand.rotation.z = 0;
      suit.grip(i, mix((q) => (Array.isArray(q.fist) ? q.fist[i] : q.fist)));
      const one = a.hands?.[i], two = b.hands?.[i];
      if (!one && !two) return;
      to.fromArray(two || one); from.fromArray(one || two);
      to.lerpVectors(from, to, k).sub(chest.copy(torso.position).setY(torso.position.y + 0.98 * suit.def.build.scale));
      reach(arm, to, pole.set(arm.side * 0.8, -0.7, -0.35), (one ? 1 - k : 0) + (two ? k : 0));
    });
    torso.rotation.x += mix((q) => q.torso); torso.rotation.y += mix((q) => q.twist || 0); head.rotation.x = mix((q) => q.head); // which animate() leaves as it is
    legs.forEach((l, i) => {
      const hip = mix((q) => q.hip[i]), knee = mix((q) => q.knee[i]);
      l.hip.rotation.x += hip; l.knee.rotation.x += knee; l.ankle.rotation.x += mix((q) => q.foot[i]) - hip - knee;
      const wide = l.side * 0.6 * mix((q) => q.wide || 0);
      l.hip.rotation.z += wide; l.ankle.rotation.z -= wide;
    });
    body.position.y += (standing - lowest()) * (1 - air);
    root.updateMatrixWorld(true);
  };
  /** Back to what animate() expects. */
  const rest = () => {
    head.rotation.x = 0;
    bank.position.y = 0; bank.rotation.set(0, 0, 0);
    for (const a of arms) { a.sh.rotation.y = 0; a.hand.rotation.set(0, 0, 0); }
  };
  return { stand, reach, rest };
}
