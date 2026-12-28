import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Small pieces of painted geometry, for what the metro is put together from.

export const tint = (geometry, hex) => {
  const g = geometry.index ? geometry.toNonIndexed() : geometry, c = new THREE.Color(hex), a = new Float32Array(g.attributes.position.count * 3);
  for (let i = 0; i < a.length; i += 3) c.toArray(a, i);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  g.deleteAttribute('uv');
  return g;
};
export const box = (w, h, d, x, y, z, hex) => tint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), hex);
export const merge = (list) => mergeGeometries(list, false);

/** A section [[x, y, colour of the face up to the next point], ...] drawn out along z, closed to a ring. */
export function along(section, z0, z1, caps = false) {
  const at = [], tones = [], c = new THREE.Color();
  const quad = (a, b, d, e, hex) => { for (const p of [a, b, d, a, d, e]) { at.push(...p); c.set(hex).toArray(tones, tones.length); } };
  section.forEach(([x, y, hex], i) => {
    const [u, v] = section[(i + 1) % section.length];
    if (hex !== null) quad([x, y, z1], [x, y, z0], [u, v, z0], [u, v, z1], hex);
  });
  if (caps) for (const [z, face] of [[z0, -1], [z1, 1]]) {
    for (let i = 1; i < section.length - 1; i++) {
      const [p, q, r] = [section[0], section[i], section[i + 1]].map(([x, y]) => [x, y, z]);
      for (const k of face > 0 ? [p, q, r] : [p, r, q]) { at.push(...k); c.set(caps).toArray(tones, tones.length); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(tones, 3));
  g.computeVertexNormals();
  return g;
}
/** The other half of a symmetrical section, so that only its right side has to be written. The ring runs anticlockwise. */
export const mirrored = (half) => [...half, ...half.map(([x, y], i) => [-x, y, i ? half[i - 1][2] : null]).reverse()
  .map((p, i, all) => [p[0], p[1], all[i][2]])];
