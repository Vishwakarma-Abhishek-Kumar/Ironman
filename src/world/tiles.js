import * as THREE from 'three';

/**
 * Instanced scenery split into square tiles, so that tiles behind the camera are culled and
 * distant ones drop to a cheaper shape or disappear.
 *
 * items: [{ x, z, matrix, color? }]
 * levels: [{ geometry, material, from = 0, to = Infinity, shadow }]
 */
export class Tiled {
  constructor(parent, items, levels, size = 416) {
    this.group = new THREE.Group();
    parent.add(this.group);
    this.tiles = [];
    const byTile = new Map();
    for (const it of items) {
      const key = `${Math.floor(it.x / size)},${Math.floor(it.z / size)}`;
      if (!byTile.has(key)) byTile.set(key, []);
      byTile.get(key).push(it);
    }
    for (const [key, list] of byTile) {
      const [i, j] = key.split(',').map(Number);
      const meshes = levels.map((level) => {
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
      this.tiles.push({ x: (i + 0.5) * size, z: (j + 0.5) * size, half: size / 2, meshes });
    }
  }

  /** Shows the level that suits each tile's distance from the focus, height included. */
  update(focus) {
    for (const t of this.tiles) {
      const d = Math.hypot(Math.max(0, Math.abs(focus.x - t.x) - t.half), Math.max(0, Math.abs(focus.z - t.z) - t.half), Math.max(0, (focus.y || 0) - 40));
      for (const m of t.meshes) m.mesh.visible = d >= m.from && d < m.to;
    }
  }
}
