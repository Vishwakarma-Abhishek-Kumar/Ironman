import * as THREE from 'three';

export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const damp = (a, b, lambda, dt) => lerp(a, b, 1 - Math.exp(-lambda * dt));
export const rand = (a = 0, b = 1) => a + Math.random() * (b - a);
export const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Shortest signed angle difference. */
export function angleDiff(a, b) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

const _ab = new THREE.Vector3();
const _ap = new THREE.Vector3();
/** Distance from point p to segment a-b. */
export function segPointDist(a, b, p) {
  _ab.subVectors(b, a);
  _ap.subVectors(p, a);
  const len2 = _ab.lengthSq();
  const t = len2 > 0 ? clamp(_ap.dot(_ab) / len2, 0, 1) : 0;
  return _ap.addScaledVector(_ab, -t).length();
}

export function fmtTime(s) {
  s = Math.max(0, s);
  const m = Math.floor(s / 60);
  const sec = Math.floor(s % 60);
  const cs = Math.floor((s * 100) % 100);
  return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}

/**
 * After refilling an instanced mesh: send only the instances in use. Without a range the whole
 * buffer goes to the graphics card again, which for the crowd was megabytes a frame.
 */
export function uploadUsed({ count, instanceMatrix, instanceColor }) {
  if (!count) return; // nothing is drawn, and an empty range would mean "everything"
  for (const [a, length] of [[instanceMatrix, count * 16], [instanceColor, count * 3]]) {
    if (!a) continue;
    a.clearUpdateRanges();
    a.addUpdateRange(0, length);
    a.needsUpdate = true;
  }
}

export function glowColor(hex, boost = 2.2) {
  return new THREE.Color(hex).multiplyScalar(boost);
}
