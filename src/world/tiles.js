import * as THREE from 'three';
import { LEAN, counted } from './lean.js';
import { boundsOf } from './sight.js';

/**
 * Instanced scenery split into square tiles, so that tiles behind the camera are culled and
 * distant ones drop to a cheaper shape or disappear.
 *
 * items: [{ x, z, matrix, color? }]
 * levels: [{ geometry, material, from = 0, to = Infinity, shadow, join }]
 * `join`: that level is drawn in groups of join x join tiles, for shapes so small and far off that
 * a batch for every tile costs more than the shapes themselves.
 */
export class Tiled {
  constructor(parent, items, levels, size = 416) {
    this.group = new THREE.Group();
    parent.add(this.group);
    this.tiles = [];
    this.joined = new Map();
    const byTile = new Map();
    for (const it of items) {
      const key = `${Math.floor(it.x / size)},${Math.floor(it.z / size)}`;
      if (!byTile.has(key)) byTile.set(key, []);
      byTile.get(key).push(it);
    }
    for (const [key, list] of byTile) {
      const [i, j] = key.split(',').map(Number);
      const meshes = levels.map((level, n) => {
        if (level.join) return { join: this.joinTile(level, `${n},${Math.floor(i / level.join)},${Math.floor(j / level.join)}`, list), list, on: false, from: level.from || 0, to: level.to ?? Infinity };
        const mesh = new THREE.InstancedMesh(level.geometry, level.material, list.length);
        list.forEach((it, k) => {
          mesh.setMatrixAt(k, it.matrix);
          if (it.color) mesh.setColorAt(k, it.color);
        });
        mesh.castShadow = !!level.shadow;
        mesh.receiveShadow = !!level.shadow;
        mesh.computeBoundingSphere();
        this.group.add(mesh);
        return { mesh, from: level.from || 0, to: level.to ?? Infinity };
      });
      for (const m of meshes) if (m.join) m.join.parts.push(m);
      this.tiles.push({ x: (i + 0.5) * size, z: (j + 0.5) * size, half: size / 2, meshes, seen: Infinity, hid: false, box: null, list });
    }
    this.shapes = levels.map((l) => l.geometry);
    this.casts = levels.some((l) => l.shadow);
    // scenery never moves: placed once here, and left out when three.js looks for what has, every frame
    this.group.updateWorldMatrix(true, true);
    this.group.updateMatrixWorld = () => {};
  }

  /** Adds a tile's items to the group of tiles that they are drawn with. */
  joinTile(level, key, list) {
    if (!this.joined.has(key)) this.joined.set(key, { level, all: [], parts: [], mesh: null, stale: false });
    const g = this.joined.get(key);
    g.all.push(...list);
    return g;
  }

  /** Fills a group with the items of those of its tiles that show this level now. */
  refill(g) {
    g.stale = false;
    if (!g.mesh) {
      const { geometry, material, shadow } = g.level;
      g.mesh = new THREE.InstancedMesh(geometry, material, g.all.length);
      g.all.forEach((it, k) => { g.mesh.setMatrixAt(k, it.matrix); if (it.color) g.mesh.setColorAt(k, it.color); });
      g.mesh.castShadow = g.mesh.receiveShadow = !!shadow;
      g.mesh.computeBoundingSphere(); // round all of them, whichever show
      this.group.add(g.mesh);
      g.mesh.updateWorldMatrix(false, false);
    }
    let k = 0;
    for (const part of g.parts) if (part.on) for (const it of part.list) { g.mesh.setMatrixAt(k, it.matrix); if (it.color) g.mesh.setColorAt(k, it.color); k++; }
    g.mesh.count = k;
    g.mesh.visible = k > 0;
    g.mesh.instanceMatrix.needsUpdate = true;
    if (g.mesh.instanceColor) g.mesh.instanceColor.needsUpdate = true;
  }

  /** Leaves out the tiles that `hides(box, casts)` finds out of sight; those drawn in groups stay. */
  conceal(hides) {
    for (const t of this.tiles) {
      if (!t.meshes.some((m) => m.mesh && m.on)) { t.hid = false; continue; } // judged once there is something to see
      if (!t.box) { t.box = new THREE.Box3(); for (const g of this.shapes) boundsOf(g, t.list.map((it) => it.matrix), t.box); t.list = null; }
      const hid = hides(t.box, this.casts);
      if (hid === t.hid) continue;
      t.hid = hid;
      for (const m of t.meshes) if (m.mesh) m.mesh.visible = m.on && !hid;
    }
  }

  /** Judges every tile afresh at the next update. */
  refresh() { for (const t of this.tiles) t.seen = Infinity; }

  /**
   * Shows the level that suits each tile's distance from the focus, height included. A tile holds on to
   * the distance it was last judged by until that is 6 m out, so that hovering on a limit does not blink.
   */
  update(focus) {
    for (const t of this.tiles) {
      const d = 1 / LEAN.reach * counted(Math.hypot(Math.max(0, Math.abs(focus.x - t.x) - t.half), Math.max(0, Math.abs(focus.z - t.z) - t.half), Math.max(0, (focus.y || 0) - 40)));
      if (Math.abs(d - t.seen) < 6) continue;
      t.seen = d;
      for (const m of t.meshes) {
        const on = d >= m.from && d < m.to;
        if (m.mesh) { m.on = on; m.mesh.visible = on && !t.hid; } else if (m.on !== on) { m.on = on; m.join.stale = true; }
      }
    }
    for (const g of this.joined.values()) if (g.stale) this.refill(g);
  }
}
