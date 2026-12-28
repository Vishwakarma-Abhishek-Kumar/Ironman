// Dev-only: what stands in the city that a suit could pass through? In the dev server's page, at the menu:
//   const h = await import('/tools/holes.js'); h.holes();
// Points just under the surface of every kind of still thing are looked up among the solid bodies.
import * as THREE from 'three';

/** Is there something solid within `slack` of p? */
export function solidAt(city, p, slack = 0.35) {
  const q = new THREE.Vector3();
  for (const [x, y, z] of [[0, 0, 0], [slack, 0, 0], [-slack, 0, 0], [0, 0, slack], [0, 0, -slack], [0, -slack, 0], [0, slack, 0]]) if (city.pointInside(q.set(p.x + x, p.y + y, p.z + z))) return true;
  if (p.y < city.heightAt(p.x, p.z, p.y + 1) + slack) return true;
  let hit = false;
  const each = (s) => {
    if (hit || p.y > s.y1 + slack || p.y < s.y0 - slack) return;
    const dx = p.x - s.x, dz = p.z - s.z;
    if (s.r !== undefined) { hit = Math.hypot(dx, dz) < s.r + slack; return; }
    const c = Math.cos(s.yaw), n = Math.sin(s.yaw);
    hit = Math.abs(dx * c - dz * n) < s.hw + slack && Math.abs(dx * n + dz * c) < s.hl + slack;
  };
  city.solids.near(p, 1, each);
  return hit;
}

export function holes({ least = 0.3, each = 24, points = 40, inside = 1e9 } = {}) {
  const city = window.__sf.game.city, kinds = new Map();
  const m = new THREE.Matrix4(), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3(), mid = new THREE.Vector3(), size = new THREE.Vector3(), s = new THREE.Vector3();
  city.group.updateMatrixWorld(true);
  const visit = (o) => {
    if (o.isMesh && o.geometry.attributes.position && !o.material.transparent && !o.material.isMeshBasicMaterial) {
      const g = o.geometry;
      if (!kinds.has(g)) kinds.set(g, []);
      kinds.get(g).push(o);
    }
    o.children.forEach(visit);
  };
  visit(city.group);
  const out = [];
  for (const [g, list] of kinds) {
    if (!g.boundingBox) g.computeBoundingBox();
    g.boundingBox.getSize(size);
    const all = [];
    for (const o of list) for (let i = 0, k = o.isInstancedMesh ? (o.count || (o.frustumCulled ? o.instanceMatrix.count : 0)) : 1; i < k; i++) all.push([o, i]);
    let open = 0, total = 0, at = null, big = 0;
    const step = Math.max(1, Math.floor(all.length / each)), pos = g.attributes.position, idx = g.index, tris = Math.floor((idx ? idx.count : pos.count) / 3), jump = Math.max(1, Math.floor(tris / points));
    for (let k = 0; k < all.length; k += step) {
      const [o, i] = all[k];
      m.copy(o.matrixWorld);
      if (o.isInstancedMesh) { o.getMatrixAt(i, _i); m.multiply(_i); }
      s.setFromMatrixScale(m);
      const dims = [size.x * s.x, size.y * s.y, size.z * s.z].sort((p, q) => q - p);
      if (!(dims[1] > least) || Math.hypot(m.elements[12], m.elements[14]) > inside) continue;
      big = Math.max(big, dims[1]);
      for (let t = 0; t < tris; t += jump) {
        [a, b, c].forEach((v, j) => v.fromBufferAttribute(pos, idx ? idx.getX(t * 3 + j) : t * 3 + j).applyMatrix4(m));
        n.crossVectors(mid.subVectors(b, a), _e.subVectors(c, a)).normalize();
        mid.copy(a).add(b).add(c).divideScalar(3).addScaledVector(n, -0.03);
        if (mid.y < 0.5) continue;
        total++;
        if (!solidAt(city, mid)) { open++; at ||= [mid.x, mid.y, mid.z].map((v) => +v.toFixed(1)); }
      }
    }
    if (open) out.push({ kind: `${g.type.slice(0, 12)} ${(list[0].material.customProgramCacheKey?.() || '').replace(/\s+/g, ' ').slice(0, 26)}/${tris}`, n: all.length, open: +(open / total).toFixed(2), size: g.boundingBox.getSize(size).toArray().map((v) => +v.toFixed(1)).join('x'), big: +big.toFixed(1), at, name: list[0].name || list[0].parent?.name || '', o: list[0] });
  }
  return out.sort((p, q) => q.open * q.n * q.big - p.open * p.n * p.big);
}
const _i = new THREE.Matrix4(), _e = new THREE.Vector3();

/**
 * Flies and walks the suit at one of everything, from eight sides and from above and below, and counts the
 * frames in which its feet, middle, chest or head are inside a body. Needs a running flight.
 */
export function ram(only, most = 3) {
  const { game: g } = window.__sf, { player: P, city, input } = g, foot = 0.98 * P.def.build.scale, out = {}, v = new THREE.Vector3(), m = new THREE.Matrix4();
  const near = (list, d = 900) => list.filter((p) => Math.hypot(p[0], p[2]) < d);
  const some = (list, n) => list.filter((_, i) => i % Math.max(1, Math.floor(list.length / n)) === 0).slice(0, n);
  const of = (part) => { // where a kind of building part stands
    const at = [];
    for (const it of city.architecture) for (const { meshes } of it.tiles ?? []) for (const { mesh } of meshes ?? []) if (mesh && [city.kit[part].geometry, city.kit[part].near].includes(mesh.geometry)) for (let i = 0; i < mesh.count; i++) { mesh.getMatrixAt(i, m); at.push([m.elements[12], m.elements[13] + m.elements[5] * 0.4, m.elements[14]]); }
    return at;
  };
  const bushes = [];
  for (const c of city.outskirts.chunks.values()) for (const b of c.boxes) if (b.shape?.geometry) bushes.push([b.shape.x, b.shape.maxY - 0.8, b.shape.z]);
  const targets = {
    spire: [[city.spire.x, 272, city.spire.z], [city.spire.x, 280, city.spire.z]],
    awning: some(near(of('awning')), 6), sign: some(near(of('sign')), 4), canopy: some(near(of('canopy')), 4), parapet: some(near(of('capring')), 4), dish: some(near(of('dish')), 3), cot: some(near(of('cot')), 3), washing: some(near(of('washing')), 3),
    bush: some(bushes, 8),
    umbrella: some(near(city.people.furniture.umbrella.map((u) => [u.x, 2.3, u.z])), 4),
    cart: some(near(city.hawkers.carts.map((c) => [c.x, 1.5, c.z])), 5),
    car: some(near(city.parked.cars.map((c) => [c.x, 1, c.z])), 5),
  };
  const spots = [[-foot + 0.15, 0], [0, 0.0], [0.45, 0], [0.75, 0]].map(([y]) => y);
  const go = (x, y, z, vel, keys, n, walk) => {
    input.keys.clear(); g.clearWorld(); keys.forEach((k) => input.keys.add(k));
    P.pos.set(x, y, z); P.prevPos.copy(P.pos); P.vel.copy(vel); P.yaw = P.bodyYaw = Math.atan2(-vel.x, -vel.z); P.pitch = 0; P.grounded = walk;
    P.energy = P.stats.maxEnergy; P.hp = P.stats.maxHp; P.powerless = false; P.fly = 0;
    let bad = 0, jump = 0;
    for (let i = 0; i < n; i++) {
      v.copy(P.pos); const speed = P.vel.length();
      g.update(1 / 30); input.endFrame();
      if (i > 1 && spots.some((h) => city.pointInside(m.elements && { x: P.pos.x, y: P.pos.y + h, z: P.pos.z }))) bad++;
      if (i > 1) jump = Math.max(jump, P.pos.distanceTo(v) - Math.max(speed, P.vel.length()) / 30);
    }
    input.keys.clear();
    return [bad, jump];
  };
  for (const [name, all] of Object.entries(targets)) {
    if (only && !only.includes(name)) continue;
    const list = some(all, most);
    const r = (out[name] = { places: list.length, runs: 0, inside: 0, jump: 0 }), where = [];
    for (const [x, y, z] of list) {
      const add = (label, [bad, jump]) => { r.runs++; if (bad) { r.inside++; where.push(`${label}:${bad} @${[x, y, z].map((q) => q.toFixed(0))}`); } r.jump = Math.max(r.jump, +jump.toFixed(2)); };
      for (let k = 0; k < 4; k++) {
        const a = k * Math.PI / 2 + 0.3, dx = Math.sin(a), dz = Math.cos(a), sx = x - dx * 9, sz = z - dz * 9;
        if (city.pointInside({ x: sx, y, z: sz })) continue;
        add('fly' + k, go(sx, Math.max(y, foot + 0.4), sz, new THREE.Vector3(dx, 0, dz).multiplyScalar(18), ['KeyW'], 40, false));
        const floor = city.heightAt(sx, sz, y + 1.5);
        if (floor > y - 4.5 && floor < y + 1) add('walk' + k, go(sx, floor + foot, sz, new THREE.Vector3(dx, 0, dz).multiplyScalar(2.6), ['KeyW', 'ShiftLeft'], 45, true));
      }
      add('drop', go(x + 0.3, y + 9, z + 0.2, new THREE.Vector3(0, -14, 0), ['KeyC'], 45, false));
      const low = city.heightAt(x + 0.1, z, y - 1.5);
      if (y - low > 2 && !city.pointInside({ x: x + 0.1, y: low + foot, z })) add('rise', go(x + 0.1, low + foot, z, new THREE.Vector3(0, 12, 0), ['Space'], 20, false));
    }
    r.where = where.slice(0, 5).join('; ');
  }
  return out;
}
