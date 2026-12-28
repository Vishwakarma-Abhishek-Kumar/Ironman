import * as THREE from 'three';

const LEAST = 900; // corners: a plate with fewer is left as it is
const known = new WeakMap(); // geometry -> a promise of the same with fewer triangles, or of itself
const waiting = new Map();
let worker = null, sent = 0;

function ask(message, buffers) {
  if (!worker) {
    worker = new Worker(new URL('./lighter.worker.js', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }) => { waiting.get(data.id)?.(data.fewer); waiting.delete(data.id); };
    worker.onerror = () => { for (const done of waiting.values()) done(null); waiting.clear(); };
  }
  return new Promise((done) => {
    waiting.set(++sent, done);
    worker.postMessage({ ...message, id: sent }, buffers);
  });
}

const plain = (a) => { // a copy to give away
  const out = new Float32Array(a.count * 3);
  for (let i = 0; i < a.count; i++) { out[i * 3] = a.getX(i); out[i * 3 + 1] = a.getY(i); out[i * 3 + 2] = a.getZ(i); }
  return out;
};

async function lighter(geometry, scale) {
  const { index, attributes } = geometry, position = plain(attributes.position), normal = plain(attributes.normal), corners = new Uint32Array(index.array);
  const fewer = await ask({ index: corners, position, normal, scale }, [corners.buffer, position.buffer, normal.buffer]);
  if (!fewer || fewer.length > index.count * 0.8) return geometry;
  const made = new THREE.BufferGeometry(); // the corners themselves are shared
  for (const name in attributes) made.setAttribute(name, attributes[name]);
  made.setIndex(new THREE.BufferAttribute(fewer, 1));
  if (!geometry.boundingBox) geometry.computeBoundingBox();
  if (!geometry.boundingSphere) geometry.computeBoundingSphere();
  made.boundingBox = geometry.boundingBox; made.boundingSphere = geometry.boundingSphere;
  return made;
}

/**
 * The suit with about a third of its triangles, for a device that is short of breath: every surface
 * lies and faces as before, as near as can be seen from where the camera follows. It is worked out the
 * first time it is asked for, one plate after another. Call `show(on)` every frame.
 */
export function lightSuit(root) {
  let plates = null, done = 0, shown = false, gone = false;
  const size = new THREE.Vector3();
  async function prepare() {
    for (const p of plates) {
      if (gone) return;
      let made = known.get(p.full);
      if (!made) known.set(p.full, (made = lighter(p.full, p.scale)));
      p.light = await made;
      done++;
      if (shown && !gone) p.mesh.geometry = p.light;
    }
  }
  return {
    show(on) {
      if (on && !plates) {
        plates = [];
        root.updateWorldMatrix(true, true);
        root.traverse((o) => {
          const g = o.geometry;
          if (!o.isMesh || o.isSkinnedMesh || !g.index || !g.attributes.normal || g.groups.length || g.index.count < LEAST) return;
          plates.push({ mesh: o, full: g, light: null, scale: size.setFromMatrixScale(o.matrixWorld).length() / Math.sqrt(3) });
        });
        if (typeof Worker === 'function') prepare().catch(() => {});
      }
      if (!plates || on === shown) return;
      shown = on;
      for (const p of plates) p.mesh.geometry = on && p.light ? p.light : p.full;
    },
    dispose() { this.show(false); gone = true; },
    get counts() { return plates && [plates.reduce((n, p) => n + p.full.index.count / 3, 0), plates.reduce((n, p) => n + (p.light || p.full).index.count / 3, 0), done, plates.length]; },
  };
}
