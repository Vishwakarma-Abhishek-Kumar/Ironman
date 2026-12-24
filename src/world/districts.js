import * as THREE from 'three';
import { boatTypes } from './vehicles.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32, glowColor } from '../core/util.js';

// Landmarks and scenery that give each part of the city its own look: bridges over the river,
// the old town's clock tower, the harbour, the stadium and boats.

const Q = new THREE.Quaternion();
const UP = new THREE.Vector3(0, 1, 0);
export const matrix = (x, y, z, sx = 1, sy = 1, sz = 1, yaw = 0) =>
  new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), Q.setFromAxisAngle(UP, yaw), new THREE.Vector3(sx, sy, sz));

const std = (color, extra) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...extra });
const basic = (color, k) => new THREE.MeshBasicMaterial({ color: glowColor(color, k) });

/** One instanced mesh from [matrix, colour?] pairs. */
function instances(parent, geometry, material, list, shadow = true) {
  if (!list.length) return null;
  const mesh = new THREE.InstancedMesh(geometry, material, list.length);
  list.forEach(([m, c], i) => { mesh.setMatrixAt(i, m); if (c) mesh.setColorAt(i, c); });
  mesh.castShadow = mesh.receiveShadow = shadow;
  mesh.computeBoundingSphere();
  parent.add(mesh);
  return mesh;
}

const unitBox = () => new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);

/** Container stacks for the harbour and helipads on towers. */
export function buildDressing(parent, { containers, helipads }) {
  const paint = [0xb23a2e, 0x2e62a8, 0xc7952b, 0x3f7d55, 0x7b7f86, 0xd2d0c8].map((c) => new THREE.Color(c));
  instances(parent, unitBox(), std(0xffffff, { roughness: 0.6, metalness: 0.3 }),
    containers.map((c, i) => [matrix(c.x, c.y, c.z, c.w, c.h, c.d), paint[(i * 7) % paint.length]]));

  instances(parent, new THREE.CylinderGeometry(1, 1, 0.3, 24).translate(0, 0.15, 0), std(0x2b2f36),
    helipads.map((h) => [matrix(h.x, h.y, h.z, h.r, 1, h.r)]));
  const mark = mergeGeometries([
    new THREE.RingGeometry(0.72, 0.82, 32),
    new THREE.PlaneGeometry(0.1, 0.7).translate(-0.22, 0, 0),
    new THREE.PlaneGeometry(0.1, 0.7).translate(0.22, 0, 0),
    new THREE.PlaneGeometry(0.44, 0.1),
  ]).rotateX(-Math.PI / 2);
  instances(parent, mark, basic(0xffd24a, 1.6), helipads.map((h) => [matrix(h.x, h.y + 0.32, h.z, h.r, 1, h.r)]), false);
}

/** Embankments, railings and suspension pylons where the streets cross the river. */
export function buildBridges(parent, city, { minX, maxX, lines, road, rise }) {
  const cx = (minX + maxX) / 2, span = maxX - minX;
  const concrete = std(0x565b63);
  const first = lines[0], last = lines[lines.length - 1];

  const bank = unitBox();
  instances(parent, bank, concrete, [
    [matrix(minX - 1, -3, (first + last) / 2, 2, 3.4, last - first)],
    [matrix(maxX + 1, -3, (first + last) / 2, 2, 3.4, last - first)],
  ]);
  // arched deck under the road surface, a rail along each side and posts holding it
  const arched = (height, depth, y) => {
    const geo = new THREE.BoxGeometry(span, height, depth, 40).translate(cx, y, 0);
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) + rise(p.getX(i)));
    geo.computeVertexNormals();
    return geo;
  };
  const railing = std(0x9aa3ad, { metalness: 0.7, roughness: 0.4 });
  instances(parent, arched(0.66, road, -0.37), concrete, lines.map((z) => [matrix(0, 0, z)]));
  const sides = lines.flatMap((z) => [-1, 1].map((s) => z + s * (road / 2 - 0.3)));
  instances(parent, arched(0.12, 0.12, 1.01), railing, sides.map((z) => [matrix(0, 0, z)]));
  const posts = [];
  for (const z of sides) for (let x = minX + 4; x < maxX; x += 8) posts.push([matrix(x, rise(x), z, 0.12, 1, 0.12)]);
  instances(parent, bank, railing, posts, false);
  // collision for the underside and edges; the surface itself comes from the arch's height
  for (const z of lines) {
    for (let x = minX; x < maxX - 0.1; x += 2) {
      const low = Math.min(rise(x + 0.01), rise(x + 1.99));
      if (low > 1.2) city.addBox(x, x + 2, z - road / 2, z + road / 2, low - 0.7, low - 0.05).deck = true;
    }
  }

  const steel = std(0xb0412f, { metalness: 0.55, roughness: 0.45 });
  const pylons = [], cables = [], lamps = [];
  lines.forEach((z, k) => {
    if (k % 6 !== 3) return;
    for (const s of [-1, 1]) {
      const pz = z + s * (road / 2 + 0.8);
      for (const x of [minX + 8, maxX - 8]) {
        pylons.push([matrix(x, -3, pz, 2.4, 47, 1.6)]);
        lamps.push([matrix(x, 45, pz, 1.2, 1.2, 1.2)]);
        city.addBox(x - 1.2, x + 1.2, pz - 0.8, pz + 0.8, 0, 44);
      }
      // main cable sagging between the two towers
      const n = 12;
      for (let i = 0; i < n; i++) {
        const at = (t) => [minX + 8 + (span - 16) * t, 12 + 32 * (2 * t - 1) ** 2];
        const [x0, y0] = at(i / n), [x1, y1] = at((i + 1) / n);
        const m = new THREE.Matrix4().compose(
          new THREE.Vector3((x0 + x1) / 2, (y0 + y1) / 2, pz),
          new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.atan2(y1 - y0, x1 - x0)),
          new THREE.Vector3(Math.hypot(x1 - x0, y1 - y0), 0.35, 0.35));
        cables.push([m]);
        cables.push([matrix(x1, 0, pz, 0.12, y1, 0.12)]);
      }
    }
  });
  instances(parent, bank, steel, pylons);
  instances(parent, new THREE.BoxGeometry(1, 1, 1), steel, cables, false);
  instances(parent, new THREE.SphereGeometry(0.8, 8, 6), basic(0xffd9a0, 3), lamps, false);
}

export function buildClockTower(parent, city, x, z) {
  const stone = std(0xb7a184);
  const body = new THREE.Mesh(new THREE.BoxGeometry(16, 96, 16), stone);
  body.position.set(x, 48, z); body.castShadow = body.receiveShadow = true; parent.add(body);
  const crown = new THREE.Mesh(new THREE.BoxGeometry(20, 16, 20), stone);
  crown.position.set(x, 104, z); crown.castShadow = true; parent.add(crown);
  const spike = new THREE.Mesh(new THREE.ConeGeometry(14, 34, 4).rotateY(Math.PI / 4), std(0x2f5a52, { metalness: 0.5, roughness: 0.5 }));
  spike.position.set(x, 129, z); parent.add(spike);
  const face = basic(0xfff0c8, 1.7), hand = new THREE.MeshBasicMaterial({ color: 0x1a120a });
  for (let k = 0; k < 4; k++) {
    const side = new THREE.Group();
    side.position.set(x, 104, z); side.rotation.y = k * Math.PI / 2;
    const dial = new THREE.Mesh(new THREE.CircleGeometry(6, 32), face); dial.position.z = 10.1;
    const hour = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 3.4).translate(0, 1.4, 0), hand); hour.position.z = 10.2; hour.rotation.z = 1.0;
    const minute = new THREE.Mesh(new THREE.PlaneGeometry(0.45, 5.2).translate(0, 2.3, 0), hand); minute.position.z = 10.25; minute.rotation.z = -0.5;
    side.add(dial, hour, minute); parent.add(side);
  }
  city.addBox(x - 8, x + 8, z - 8, z + 8, 0, 96);
  city.addBox(x - 10, x + 10, z - 10, z + 10, 96, 112);
  city.addBox(x - 4, x + 4, z - 4, z + 4, 112, 146);
}

export function buildStadium(parent, city, x, z) {
  const R = 110;
  // the bowl: a lathed section from the outer wall up over the raked seating to the pitch
  const profile = [[R, 0], [R + 4, 30], [R - 6, 32], [R - 34, 8], [R - 42, 1]].map(([r, y]) => new THREE.Vector2(r, y));
  const bowl = new THREE.Mesh(new THREE.LatheGeometry(profile, 64), std(0x8e97a3, { side: THREE.DoubleSide }));
  bowl.position.set(x, 0, z); bowl.scale.z = 0.8; bowl.castShadow = bowl.receiveShadow = true; parent.add(bowl);
  const pitch = new THREE.Mesh(new THREE.CircleGeometry(R - 41, 48).rotateX(-Math.PI / 2), std(0x2f7a3c));
  pitch.position.set(x, 0.1, z); pitch.scale.z = 0.8; pitch.receiveShadow = true; parent.add(pitch);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(R + 2, 0.7, 6, 96).rotateX(Math.PI / 2), basic(0x3fe0ff, 2.4));
  rim.position.set(x, 32, z); rim.scale.z = 0.8; parent.add(rim);
  const steel = std(0x6b727c, { metalness: 0.6, roughness: 0.4 }), flood = basic(0xeaf6ff, 2.6);
  for (let k = 0; k < 4; k++) {
    const a = Math.PI / 4 + (k * Math.PI) / 2;
    const px = x + Math.cos(a) * (R + 16), pz = z + Math.sin(a) * (R + 16) * 0.8;
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.6, 66, 8), steel);
    mast.position.set(px, 33, pz); mast.castShadow = true; parent.add(mast);
    const bank = new THREE.Mesh(new THREE.BoxGeometry(14, 6, 1.2), flood);
    bank.position.set(px, 69, pz); bank.lookAt(x, 0, z); parent.add(bank);
    city.addBox(px - 1.6, px + 1.6, pz - 1.6, pz + 1.6, 0, 72);
  }
  // collision: the stands as a ring of blocks, leaving the pitch open to land on
  for (let k = 0; k < 48; k++) {
    const a = (k / 48) * Math.PI * 2;
    const px = x + Math.cos(a) * (R - 32), pz = z + Math.sin(a) * (R - 32) * 0.8;
    city.addBox(px - 7, px + 7, pz - 6, pz + 6, 0, 10);
  }
  for (let k = 0; k < 32; k++) {
    const a = (k / 32) * Math.PI * 2;
    const px = x + Math.cos(a) * (R - 12), pz = z + Math.sin(a) * (R - 12) * 0.8;
    city.addBox(px - 11, px + 11, pz - 9, pz + 9, 0, 24);
  }
}

export function buildHarbour(parent, city, { shore, half }) {
  const yellow = std(0xd99a21, { metalness: 0.4, roughness: 0.5 });
  const parts = [];
  for (let z = -half + 160; z < half; z += 330) {
    if (Math.abs(z) < 90) continue; // keep the pier clear
    const x = shore - 26;
    for (const dx of [-12, 12]) for (const dz of [-9, 9]) parts.push([matrix(x + dx, 0, z + dz, 1.8, 46, 1.8)]);
    parts.push([matrix(x, 46, z, 30, 4, 22)]);
    parts.push([matrix(x + 24, 50, z, 76, 2.6, 3)]);       // jib out over the water
    parts.push([matrix(x - 6, 50, z, 10, 9, 8)]);           // cab
    parts.push([matrix(x + 52, 26, z, 0.3, 24, 0.3)]);      // hoist
    city.addBox(x - 15, x + 15, z - 11, z + 11, 44, 56);
    for (const dx of [-12, 12]) city.addBox(x + dx - 1, x + dx + 1, z - 10, z + 10, 0, 46);
    city.addBox(x + 15, x + 62, z - 2, z + 2, 50, 53);
  }
  instances(parent, unitBox(), yellow, parts);

  const lx = shore + 330, lz = 640;
  const jetty = new THREE.Mesh(new THREE.BoxGeometry(330, 3, 12), std(0x4b4f55));
  jetty.position.set(shore + 165, -0.2, lz); parent.add(jetty);
  city.addBox(shore, lx, lz - 6, lz + 6, -2, 1.3);
  const colors = [0xe8e6e0, 0xb23a2e];
  for (let k = 0; k < 6; k++) {
    const r = 9 - k * 0.7;
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(r - 0.7, r, 9, 20), std(colors[k % 2]));
    ring.position.set(lx, 5.5 + k * 9, lz); ring.castShadow = true; parent.add(ring);
  }
  const lantern = new THREE.Mesh(new THREE.SphereGeometry(4, 16, 12), basic(0xfff2c0, 3.2));
  lantern.position.set(lx, 60, lz); parent.add(lantern);
  city.addBox(lx - 8, lx + 8, lz - 8, lz + 8, 0, 64);
}

/** Boats cruising up and down the sea and the river. */
export class Boats {
  constructor(parent, { shore, riverX, half }) {
    const rng = mulberry32(12);
    const types = boatTypes();
    const paint = [0xf0efe9, 0x9c3128, 0x24507f, 0xd9a43a, 0x1f2d3f, 0x2f6b55].map((c) => new THREE.Color(c));
    // Boats keep to lanes, one speed and direction each, spaced along it, so they never collide.
    this.boats = [];
    this.limit = half + 320;
    const lane = (x, count, speed, dir, size) => {
      const gap = (this.limit * 2) / count, start = rng() * gap;
      for (let i = 0; i < count; i++) this.boats.push({ x, scale: size(), speed: speed * dir, z: -this.limit + start + i * gap, river: x < shore });
    };
    // the river: small enough to clear the arches, one lane each way
    for (const dir of [-1, 1]) lane(riverX + dir * 8, 5, 4 + rng() * 4, dir, () => 0.7 + rng() * 0.25);
    // the sea: out beyond the end of the pier, the jetty and the lighthouse
    for (let i = 0; i < 8; i++) lane(shore + 390 + i * 42, 3, 5 + rng() * 8, i % 2 ? 1 : -1, () => 1 + rng() * 2.4);
    this.wake = new THREE.InstancedMesh(new THREE.PlaneGeometry(4, 22).rotateX(-Math.PI / 2).translate(0, 0, -18),
      new THREE.MeshBasicMaterial({ color: 0x9fc4d8, transparent: true, opacity: 0.16, depthWrite: false }), this.boats.length);
    this.wake.frustumCulled = false;
    parent.add(this.wake);
    // one tinted hull and one set of fittings per kind of boat
    const hullMat = std(0xffffff, { roughness: 0.45, side: THREE.DoubleSide });
    const fitMat = std(0xffffff, { roughness: 0.6, vertexColors: true });
    this.fleet = [...types.river, ...types.sea].map((type, t) => {
      const river = t < types.river.length;
      // alternate kinds along the lanes
      const members = this.boats.map((b, i) => ({ b, i })).filter(({ b, i }) => b.river === river && (river ? i % types.river.length === t : i % types.sea.length === t - types.river.length));
      const meshes = [new THREE.InstancedMesh(type.hull, hullMat, members.length), new THREE.InstancedMesh(type.fittings, fitMat, members.length)];
      members.forEach(({ i }, k) => meshes[0].setColorAt(k, paint[(i * 7) % paint.length]));
      for (const m of meshes) { m.frustumCulled = false; parent.add(m); }
      // how big a body each of these has
      type.hull.computeBoundingBox();
      const box = type.hull.boundingBox;
      for (const { b } of members) Object.assign(b, { hw: Math.max(box.max.x, -box.min.x) * b.scale, hl: Math.max(box.max.z, -box.min.z) * b.scale, top: -1.2 + box.max.y * b.scale });
      return { members, meshes };
    });
    this.update(0);
  }

  /** The boats close enough to (x, z) to run into. */
  near(p) {
    return this.boats.filter((b) => b.hw && Math.abs(b.x - p.x) < b.hw + 4 && Math.abs(b.z - p.z) < b.hl + 4)
      .map((b) => ({ x: b.x, z: b.z, yaw: 0, hw: b.hw, hl: b.hl, y0: -1.5, y1: b.top }));
  }

  update(dt) {
    this.boats.forEach((b, i) => {
      b.z += b.speed * dt;
      if (b.z > this.limit) b.z = -this.limit; else if (b.z < -this.limit) b.z = this.limit;
      const m = matrix(b.x, -1.2, b.z, b.scale, b.scale, b.scale, b.speed > 0 ? 0 : Math.PI);
      b.matrix = m;
      this.wake.setMatrixAt(i, matrix(b.x, -1.05, b.z, b.scale, 1, b.scale, b.speed > 0 ? 0 : Math.PI));
    });
    for (const { members, meshes } of this.fleet) {
      members.forEach(({ b }, k) => { for (const mesh of meshes) mesh.setMatrixAt(k, b.matrix); });
      for (const mesh of meshes) mesh.instanceMatrix.needsUpdate = true;
    }
    this.wake.instanceMatrix.needsUpdate = true;
  }
}
