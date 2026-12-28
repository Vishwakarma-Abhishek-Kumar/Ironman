import * as THREE from 'three';

// What cannot be seen is not drawn. three.js leaves out a mesh whose whole bounds lie outside the
// picture, but it knows nothing of single instances, nor of what stands hidden behind houses.
//  - sees() tells whether a thing lies in the camera's view, with some to spare on every side.
//  - Skyline is what the nearer buildings hide: for every direction round the eye, how high up they
//    reach. A block of scenery that stays wholly under that line, all along its width, is out of sight.
// Both only ever err towards drawing: nothing may pop up.

const planes = new THREE.Frustum(), wide = new THREE.PerspectiveCamera(), _m = new THREE.Matrix4(), _s = new THREE.Sphere();
const SPARE = 14; // degrees seen past each edge of the picture
const TURN = Math.cos(THREE.MathUtils.degToRad(6));

export const SIGHT = {
  on: false, turn: 0, way: new THREE.Vector3(), eye: new THREE.Vector3(), fov: 0,

  /** Before the world is updated: where this frame is seen from. */
  look(camera) {
    camera.updateMatrixWorld();
    const e = camera.matrixWorld.elements;
    this.eye.set(e[12], e[13], e[14]);
    const half = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    wide.fov = Math.min(150, camera.fov + SPARE * 2);
    const across = Math.min(Math.atan(half * camera.aspect) + THREE.MathUtils.degToRad(SPARE), 1.45);
    wide.aspect = Math.tan(across) / Math.tan(THREE.MathUtils.degToRad(wide.fov / 2));
    wide.near = 0.1; wide.far = 6000;
    wide.updateProjectionMatrix();
    planes.setFromProjectionMatrix(_m.multiplyMatrices(wide.projectionMatrix, camera.matrixWorldInverse));
    // what is only filled now and then is filled afresh once the view has turned (well inside what is spared)
    if (!this.on || -e[8] * this.way.x - e[9] * this.way.y - e[10] * this.way.z < TURN || Math.abs(camera.fov - this.fov) > 6) {
      this.way.set(-e[8], -e[9], -e[10]);
      this.fov = camera.fov;
      this.turn++;
    }
    this.on = true;
  },

  sees(x, y, z, r) {
    if (!this.on) return true;
    _s.center.set(x, y, z); _s.radius = r + 9; // the eye may have moved a little since
    return planes.intersectsSphere(_s);
  },
};

const BINS = 1024, STEP = (Math.PI * 2) / BINS;
const RINGS = [40, 70, 110, 160, 220, 300, 400]; // out to each: what the buildings nearer than that hide

export class Skyline {
  constructor(city) {
    this.city = city;
    this.eye = new THREE.Vector3(1e9, 0, 0);
    this.lines = RINGS.map(() => new Float32Array(BINS));
    this.round = 0;
    this.spare = 3; // metres the eye may go from there with every answer still right
  }

  /** Works it out as seen from `eye`, to hold for `spare` metres round it. */
  update(eye, spare = 3) {
    this.eye.copy(eye);
    this.spare = spare;
    for (const l of this.lines) l.fill(-Infinity);
    const { city, lines } = this, round = ++this.round, far = RINGS[RINGS.length - 1];
    const i0 = city.cellOf(eye.x - far), i1 = city.cellOf(eye.x + far), j0 = city.cellOf(eye.z - far), j1 = city.cellOf(eye.z + far);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const list = city.grid.get(city.key(i, j));
      if (list) for (const b of list) if (b.opaque && b.round !== round) { b.round = round; this.stand(b); }
    }
    for (let r = 1; r < lines.length; r++) for (let k = 0; k < BINS; k++) if (lines[r - 1][k] > lines[r][k]) lines[r][k] = lines[r - 1][k];
  }

  stand(b) {
    const { eye, lines, spare: MOVE } = this;
    const x0 = b.minX + 0.6 - eye.x, x1 = b.maxX - 0.6 - eye.x, z0 = b.minZ + 0.6 - eye.z, z1 = b.maxZ - 0.6 - eye.z;
    const near = Math.hypot(Math.max(x0, 0, -x1), Math.max(z0, 0, -z1)), far = Math.hypot(Math.max(-x0, x1), Math.max(-z0, z1));
    if (near < MOVE + 1 || far > RINGS[RINGS.length - 1]) return;
    const high = b.opaque - eye.y - MOVE;
    const slope = high > 0 ? high / (far + MOVE) : high / Math.max(near - MOVE, 0.5);
    // the directions it takes up, less what a step aside would open
    const mid = Math.atan2((z0 + z1) / 2, (x0 + x1) / 2);
    let lo = Infinity, hi = -Infinity;
    for (let k = 0; k < 4; k++) {
      let a = Math.atan2(k & 1 ? z1 : z0, k & 2 ? x1 : x0) - mid;
      if (a > Math.PI) a -= Math.PI * 2; else if (a < -Math.PI) a += Math.PI * 2;
      if (a < lo) lo = a; if (a > hi) hi = a;
    }
    const less = Math.asin(Math.min(1, MOVE / near));
    const from = Math.ceil((mid + lo + less) / STEP), to = Math.floor((mid + hi - less) / STEP) - 1; // bins wholly inside
    if (to < from) return;
    let r = 0;
    while (RINGS[r] < far) r++;
    const line = lines[r];
    for (let k = from; k <= to; k++) { const n = k & (BINS - 1); if (line[n] < slope) line[n] = slope; }
  }

  /** Whether all of a box (standing on the ground, `top` high) is behind nearer buildings. */
  hides(b) {
    const { eye, spare: MOVE } = this;
    const x0 = b.min.x - eye.x, x1 = b.max.x - eye.x, z0 = b.min.z - eye.z, z1 = b.max.z - eye.z;
    const near = Math.hypot(Math.max(x0, 0, -x1), Math.max(z0, 0, -z1)) - MOVE;
    if (near < RINGS[0]) return false;
    const far = Math.hypot(Math.max(-x0, x1), Math.max(-z0, z1)) + MOVE;
    const high = b.max.y - eye.y + MOVE, slope = high > 0 ? high / near : high / far;
    let r = 0;
    while (r + 1 < RINGS.length && RINGS[r + 1] <= near) r++;
    const line = this.lines[r], mid = Math.atan2((z0 + z1) / 2, (x0 + x1) / 2);
    let lo = 0, hi = 0;
    for (let k = 0; k < 4; k++) {
      let a = Math.atan2(k & 1 ? z1 : z0, k & 2 ? x1 : x0) - mid;
      if (a > Math.PI) a -= Math.PI * 2; else if (a < -Math.PI) a += Math.PI * 2;
      if (a < lo) lo = a; if (a > hi) hi = a;
    }
    const more = Math.asin(Math.min(1, MOVE / near)), from = Math.floor((mid + lo - more) / STEP), to = Math.floor((mid + hi + more) / STEP);
    for (let k = from; k <= to; k++) if (line[k & (BINS - 1)] <= slope) return false;
    return true;
  }
}

/** Marks the box of a building as one that hides what is behind it: it stands on the ground and is no mere shed. */
export function opaque(b) {
  if (b.minY <= 0.1 && b.maxX - b.minX > 5 && b.maxZ - b.minZ > 5) b.opaque = (b.slope?.base ?? b.maxY) - 0.6;
  return b;
}

/** Whether a box may throw its shadow into the ground lit round p, `half` metres to each side. */
const _c = new THREE.Vector3();
export function shades(b, p, sunDir, half) {
  b.getCenter(_c).sub(p);
  const r = Math.hypot(b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z) / 2;
  return _c.addScaledVector(sunDir, -_c.dot(sunDir)).length() < half * 1.42 + r + 20;
}

const _b = new THREE.Box3(), _i = new THREE.Matrix4();
/** The box round some placed copies of a shape. */
export function boundsOf(geometry, matrices, out = new THREE.Box3()) {
  if (!geometry.boundingBox) geometry.computeBoundingBox();
  for (const m of matrices) out.union(_b.copy(geometry.boundingBox).applyMatrix4(m));
  return out;
}
export function boundsOfGroup(group) {
  const out = new THREE.Box3();
  group.updateWorldMatrix(true, true);
  group.traverse((o) => {
    if (!o.isMesh) return;
    if (!o.isInstancedMesh) { boundsOf(o.geometry, [o.matrixWorld], out); return; }
    for (let k = 0; k < o.count; k++) { o.getMatrixAt(k, _i); boundsOf(o.geometry, [_i.premultiply(o.matrixWorld)], out); }
  });
  return out;
}
