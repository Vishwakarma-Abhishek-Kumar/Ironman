import * as THREE from 'three';

/**
 * What the Low graphics setting leaves out. Everything that is only drawn within some distance
 * multiplies that distance by `reach`, which is 1 on Medium and High: there nothing changes.
 */
export const LEAN = { on: false, reach: 1, people: 1 };

/**
 * How much of what is far off is drawn, on any setting: less while the game runs slowly (core/pace.js).
 * Up to `clear` metres nothing ever changes; every distance beyond counts as longer, so that things out
 * there go to their plainer shapes, and then go, sooner.
 */
export const EASE = { far: 1, clear: 45 };
/** A distance as it counts now. */
export const counted = (d) => (d <= EASE.clear ? d : EASE.clear + (d - EASE.clear) / EASE.far);
/** How far a limit reaches now. */
export const within = (limit) => (limit <= EASE.clear ? limit : EASE.clear + (limit - EASE.clear) * EASE.far);

const lods = new Set(); // { lod, full: its own distances }

/** A THREE.LOD whose levels also change nearer by on Low. Returns it. */
export function ranged(lod) {
  const it = { lod, full: lod.levels.map((l) => l.distance) };
  lods.add(it);
  fit(it);
  return lod;
}

function fit({ lod, full }) {
  lod.levels.forEach((l, i) => { l.distance = full[i] * LEAN.reach; });
}

export function setLean(on) {
  LEAN.on = on;
  LEAN.reach = on ? 0.55 : 1;
  LEAN.people = on ? 0.4 : 1;
  for (const it of lods) fit(it);
}

const PIXELS = 260; // something a metre across is about four pixels wide at so many metres
const LEAST = 130;  // and nothing nearer than this is ever left out
const _m = new THREE.Matrix4(), _s = new THREE.Vector3(), _size = new THREE.Vector3(), _box = new THREE.Box3();

/**
 * Standing things that are always drawn, however far off: railings, boulders, rows of containers.
 * On Low each goes once it is only a few pixels across. They are taken off the camera's layer rather
 * than made invisible, so whoever else shows and hides them is not disturbed.
 */
export class Distant {
  constructor(roots) {
    this.things = [];
    const visit = (o) => {
      if (o.isLOD) return; // sees to itself
      if (o.isMesh && !o.material.isMeshBasicMaterial) this.add(o); // what glows is seen from afar
      o.children.forEach(visit);
    };
    roots.forEach(visit);
    this.last = new THREE.Vector3(1e9, 0, 0);
  }

  add(mesh) {
    const g = mesh.geometry;
    if (!g.boundingBox) g.computeBoundingBox();
    g.boundingBox.getSize(_size);
    mesh.updateWorldMatrix(true, false);
    const box = new THREE.Box3();
    let across = 0;
    for (let i = 0; i < (mesh.isInstancedMesh ? mesh.count : 1); i++) {
      if (mesh.isInstancedMesh) mesh.getMatrixAt(i, _m).premultiply(mesh.matrixWorld); else _m.copy(mesh.matrixWorld);
      _s.setFromMatrixScale(_m);
      const [a, b] = [_size.x * _s.x, _size.y * _s.y, _size.z * _s.z].sort((p, q) => q - p); // its length, and then its width
      across = Math.max(across, Math.min(b, a));
      box.union(_box.copy(g.boundingBox).applyMatrix4(_m));
    }
    const limit = Math.max(LEAST, across * PIXELS);
    if (limit < 2500) this.things.push({ mesh, box, limit, mask: mesh.layers.mask });
  }

  update(focus) {
    if (!LEAN.on || this.last.distanceToSquared(focus) < 64) return;
    this.last.copy(focus);
    for (const t of this.things) t.mesh.layers.mask = t.box.distanceToPoint(focus) < t.limit ? t.mask : 0;
  }

  refresh() {
    this.last.x = 1e9;
    if (!LEAN.on) for (const t of this.things) t.mesh.layers.mask = t.mask;
  }
}
