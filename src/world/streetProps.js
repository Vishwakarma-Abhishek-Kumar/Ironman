import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MeshoptSimplifier } from 'three/addons/libs/meshopt_simplifier.module.js';
import { mulberry32 } from '../core/util.js';
import { tint, printed, streetMaterial } from './streetlife.js';

// Street furniture: benches, utility boxes, covers and barriers are photo-scans from Poly Haven
// (CC0); the lamps, bollards, bins and planters of an Indian street are built here. Only the
// nearest copies of each are drawn, so the detail costs the same however large the city is.
const BASE = `${import.meta.env.BASE_URL}assets/models/`;
const loader = new GLTFLoader();
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

/** The scans carry far more triangles than ever show: keep the shape, drop the rest. */
function slim(geometry) {
  const { index, attributes: { position } } = geometry;
  if (!index || index.count < 3000) return;
  const at = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i++) at.set([position.getX(i), position.getY(i), position.getZ(i)], i * 3);
  // down to 15%, or as far as it goes while staying within 0.4% of the original surface
  const target = Math.floor(index.count * 0.05) * 3;
  const [kept] = MeshoptSimplifier.simplify(new Uint32Array(index.array), at, 3, target, 0.004);
  geometry.setIndex(new THREE.BufferAttribute(kept, 1));
}

/** Returns [{geometry, material}] for the nodes that `keep` accepts, centred on x/z and standing on y=0. */
async function loadParts(name, keep = () => true) {
  const gltf = await loader.loadAsync(`${BASE}${name}/${name}.gltf`);
  await MeshoptSimplifier.ready;
  gltf.scene.updateMatrixWorld(true);
  const parts = [];
  const box = new THREE.Box3();
  gltf.scene.traverse((o) => {
    if (!o.isMesh || !keep(o.name)) return;
    const geometry = o.geometry.clone().applyMatrix4(o.matrixWorld);
    geometry.computeBoundingBox();
    box.union(geometry.boundingBox);
    const material = o.material;
    if (material.transparent || material.alphaTest > 0) {
      material.transparent = false; material.alphaTest = 0.5; material.side = THREE.DoubleSide;
    }
    if (!material.alphaTest) slim(geometry); // leaf cards would lose their leaves
    parts.push({ geometry, material });
  });
  const c = box.getCenter(new THREE.Vector3());
  for (const p of parts) p.geometry.translate(-c.x, -box.min.y, -c.z);
  return parts;
}

const PI = Math.PI;
const box = (w, h, d, x, y, z, hex) => tint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), hex);
/** An upright round piece from y0 to y1, open at both ends unless `caps`. */
const round = (r0, r1, y0, y1, sides, hex, caps = false) => tint(new THREE.CylinderGeometry(r1, r0, y1 - y0, sides, 1, !caps).translate(0, (y0 + y1) / 2, 0), hex);
const whole = (list) => mergeGeometries(list, false);
const LAMP = 7.6; // height of a street light's post

/** A plain tall grey street light, its arm out over the road (+z), and the glowing pane under its head. */
function lamp({ material }) {
  const grey = 0x6a7074, arm = new THREE.CatmullRomCurve3([[0, LAMP - 0.35, 0], [0, LAMP + 0.02, 0.22], [0, LAMP + 0.22, 0.8], [0, LAMP + 0.28, 1.5]].map((p) => new THREE.Vector3(...p)));
  const post = [
    round(0.15, 0.15, 0, 0.05, 8, 0x55595c, true), round(0.105, 0.1, 0.05, 1.3, 8, grey), round(0.1, 0.068, 1.3, 1.38, 8, 0x55595c), round(0.068, 0.045, 1.38, LAMP - 0.3, 8, grey),
    box(0.1, 0.34, 0.02, 0, 0.72, 0.098, 0x4a4e52), // the hatch over its wiring
    tint(new THREE.TubeGeometry(arm, 6, 0.032, 5), grey),
    box(0.2, 0.08, 0.62, 0, LAMP + 0.29, 1.72, 0x4a4e52), box(0.13, 0.05, 0.3, 0, LAMP + 0.35, 1.62, 0x4a4e52),
  ];
  return [{ geometry: whole(post), material: streetMaterial() }, { geometry: new THREE.BoxGeometry(0.17, 0.075, 0.5).translate(0, LAMP + 0.215, 1.76), material }];
}

/** A short black iron post with a yellow band, to keep cars off the pavement. */
function bollard() {
  const black = 0x1b1c1e;
  return [{ material: streetMaterial(), geometry: whole([
    round(0.125, 0.11, 0, 0.07, 10, black), round(0.11, 0.07, 0.07, 0.1, 10, black), round(0.07, 0.064, 0.1, 0.56, 10, black), round(0.067, 0.067, 0.56, 0.65, 10, 0xb67c08),
    round(0.064, 0.064, 0.65, 0.7, 10, black), round(0.064, 0.082, 0.7, 0.72, 10, black), round(0.082, 0.078, 0.72, 0.75, 10, black),
    tint(new THREE.SphereGeometry(0.078, 10, 3, 0, PI * 2, 0, PI / 2).scale(1, 0.75, 1).translate(0, 0.75, 0), black),
  ]) }];
}

/** The two bins every Indian pavement has, slung in one frame: green for wet waste, blue for dry. */
function bins() {
  const steel = 0x7a8086, parts = [box(0.03, 0.03, 0.03, 0, 0.98, 0, steel), box(0.7, 0.03, 0.03, 0, 0.86, 0, steel)];
  for (const x of [-0.335, 0, 0.335]) parts.push(box(0.03, 0.96, 0.03, x, 0.48, 0, steel));
  for (const [x, hex, lid, label] of [[-0.168, 0x26663c, 0x1c4d2d, 'wet'], [0.168, 0x235287, 0x1a3e68, 'dry']]) {
    // narrower at the foot, with a lid that slopes away on both sides over a dark mouth
    const tub = new THREE.BoxGeometry(0.29, 0.5, 0.3), p = tub.attributes.position;
    for (let i = 0; i < p.count; i++) if (p.getY(i) < 0) p.setXYZ(i, p.getX(i) * 0.84, p.getY(i), p.getZ(i) * 0.84);
    tub.computeVertexNormals();
    parts.push(tint(tub.translate(x, 0.5, 0), hex), box(0.25, 0.09, 0.25, x, 0.78, 0, 0x101214),
      tint(new THREE.CylinderGeometry(0.175, 0.175, 0.3, 8, 1, false, -PI / 2, PI).rotateZ(PI / 2).rotateY(PI / 2).rotateX(-PI / 2).rotateZ(PI / 2).scale(0.86, 0.62, 1).translate(x, 0.8, 0), lid));
    for (const side of [0, PI]) parts.push(printed(new THREE.PlaneGeometry(0.19, 0.125), label).translate(0, 0, 0.149).rotateX(0.047).translate(0, 0.56, 0).rotateY(side).translate(x, 0, 0));
  }
  return [{ geometry: whole(parts), material: streetMaterial() }];
}

/** A long concrete trough, painted brick red under a pale rim, full of earth. */
function trough() {
  const red = 0x7c3f2b, rim = 0x9f9583, body = new THREE.BoxGeometry(1.2, 0.46, 0.48), p = body.attributes.position;
  for (let i = 0; i < p.count; i++) if (p.getY(i) < 0) p.setXYZ(i, p.getX(i) * 0.95, p.getY(i), p.getZ(i) * 0.86);
  body.computeVertexNormals();
  return [{ material: streetMaterial(), geometry: whole([
    tint(body.translate(0, 0.27, 0), red), ...[-0.4, 0.4].map((x) => box(0.12, 0.06, 0.4, x, 0.03, 0, 0x55504a)),
    ...[-0.24, 0.24].map((z) => box(1.28, 0.08, 0.06, 0, 0.5, z, rim)), ...[-0.61, 0.61].map((x) => box(0.06, 0.08, 0.42, x, 0.5, 0, rim)),
    box(1.16, 0.02, 0.42, 0, 0.505, 0, 0x2e2118),
  ]) }];
}

/**
 * A bush of bougainvillea: folded leaves over a dark heart, and sprays of pink on the outside, each
 * flower three papery leaves. Lit as one round mass, so that it does not break up into glitter.
 */
function bougainvillea() {
  const rng = mulberry32(77), pos = [], nor = [], tones = [], c = new THREE.Color();
  const out = new THREE.Vector3(), along = new THREE.Vector3(), across = new THREE.Vector3(), a = new THREE.Vector3(), lit = new THREE.Vector3();
  const point = (at, hex, light) => { pos.push(at.x, at.y, at.z); nor.push(lit.x, lit.y, lit.z); c.set(hex).multiplyScalar(light); tones.push(c.r, c.g, c.b); };
  /** A pointed leaf from `at`, long along `along` and facing `face`, its halves folded up a little. */
  const leaf = (at, long, wide, face, hex, light) => {
    across.crossVectors(along, face).normalize();
    const tip = at.clone().addScaledVector(along, long), mid = a.copy(at).addScaledVector(along, long * 0.45).addScaledVector(face, wide * 0.3);
    const right = mid.clone().addScaledVector(across, wide / 2), left = mid.clone().addScaledVector(across, -wide / 2);
    lit.copy(out).addScaledVector(across, 0.3).normalize(); point(at, hex, light * 0.75); point(right, hex, light); point(tip, hex, light * 1.1);
    lit.copy(out).addScaledVector(across, -0.3).normalize(); point(at, hex, light * 0.75); point(tip, hex, light * 1.1); point(left, hex, light);
  };
  const shell = (k, n, low) => { // spread evenly over the bush, from `low` up to its top
    const y = low + (1 - low) * ((k + 0.5) / n), turn = k * 2.39996 + rng() * 0.5, flat = Math.sqrt(1 - y * y);
    return out.set(Math.sin(turn) * flat, y, Math.cos(turn) * flat);
  };
  const reach = (k) => 0.88 + 0.28 * Math.sin(k * 1.7) * Math.sin(k * 0.61 + 1); // lumpy, not a ball
  const place = (d, r) => new THREE.Vector3(d.x * 0.25 * r, 0.24 + d.y * 0.25 * r, d.z * 0.23 * r);
  for (let k = 0; k < 112; k++) {
    shell(k, 112, -0.55);
    const at = place(out, reach(k) * (0.8 + rng() * 0.25));
    along.set(rng() - 0.5, rng() * 0.7 - 0.25, rng() - 0.5).addScaledVector(out, 0.55).normalize();
    leaf(at, 0.075 + rng() * 0.04, 0.05 + rng() * 0.02, out, [0x3f5e22, 0x4d6c2a, 0x34521f, 0x5d7a30][k % 4], 0.8 + rng() * 0.3);
  }
  for (let k = 0; k < 46; k++) {
    shell(k, 46, -0.35);
    if (Math.sin(out.x * 5 + 1) + Math.sin(out.z * 4 + out.y * 3) < -0.45) continue; // in patches, green between them
    const at = place(out, reach(k * 2.1) * (1.02 + rng() * 0.14)), hex = [0xb3265f, 0xa81f6a, 0xc03a70, 0x9a1c58][k % 4], turn = rng() * 6, face = out.clone();
    const u = new THREE.Vector3(face.y, -face.x, 0.2).normalize(), v = new THREE.Vector3().crossVectors(face, u);
    for (let j = 0; j < 3; j++) {
      const t = turn + (j * PI * 2) / 3;
      along.copy(u).multiplyScalar(Math.cos(t)).addScaledVector(v, Math.sin(t)).addScaledVector(face, 0.45).normalize();
      leaf(at, 0.056, 0.05, face, hex, 0.85 + rng() * 0.3);
    }
  }
  const bush = new THREE.BufferGeometry();
  bush.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  bush.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  bush.setAttribute('color', new THREE.Float32BufferAttribute(tones, 3));
  const heart = tint(new THREE.IcosahedronGeometry(0.185, 1).scale(1, 1, 0.92).translate(0, 0.22, 0), 0x1f2d14);
  heart.deleteAttribute('uv');
  return [{ geometry: whole([bush, heart]), material: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide }) }];
}

// capacity = copies drawn at once; range = how far away they appear (metres); make = built above
const KINDS = {
  lamp: { make: lamp, capacity: 70, range: 175, shadow: true },
  hydrant: { make: bollard, capacity: 28, range: 70, shadow: true }, // kept under the name the rest of the city knows
  trash: { make: bins, capacity: 8, range: 60, shadow: true },
  utility: { model: 'utility_box_01', capacity: 8, range: 70, shadow: true },
  bench: { model: 'modular_street_seating', capacity: 8, range: 70, shadow: true, keep: (n) => /^(seat|seat_back|legs_double|legs_single|arm_rest_0[12]|back_support_[lr]|crossbar)$/.test(n) },
  planter: { make: trough, capacity: 14, range: 80, shadow: true },
  shrub: { make: bougainvillea, capacity: 56, range: 80, shadow: true },
  manhole: { model: 'water_manhole_cover', capacity: 14, range: 60, lift: 0.01 },
  barrier: { model: 'concrete_road_barrier_02', capacity: 6, range: 80, shadow: true },
};

export class StreetProps {
  constructor(group, { N, PITCH, BLOCK, HALF }, skip, addBox, lamps) {
    this.lamps = lamps;
    this.group = group;
    this.addBox = addBox;
    this.items = Object.fromEntries([...Object.keys(KINDS), 'car'].map((k) => [k, []])); // cars are modelled in code
    this.meshes = {};
    this.last = new THREE.Vector3(1e9, 0, 0);
    this.enabled = false;
    this.loading = false;
    this.layout({ N, PITCH, BLOCK, HALF }, skip);
  }

  layout({ N, PITCH, BLOCK, HALF }, skip) {
    let seed = 97;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const edges = [[0, 1], [1, 0], [0, -1], [-1, 0]]; // outward normals
    for (let i = 0; i < N; i++) {
      for (let j = 0; j < N; j++) {
        const cx = -HALF + PITCH / 2 + i * PITCH, cz = -HALF + PITCH / 2 + j * PITCH;
        if (skip(cx, cz)) continue;
        for (const [nx, nz] of edges) {
          const tx = -nz, tz = nx;
          const face = Math.atan2(nx, nz), along = Math.atan2(tx, tz);
          // t = distance along the kerb, o = distance out from the kerb (negative = on the pavement)
          const put = (kind, t, o, yaw = face, y = 0, scale = 1) => {
            const d = BLOCK / 2 + o;
            const item = { x: cx + nx * d + tx * t, z: cz + nz * d + tz * t, y, yaw, scale };
            this.items[kind].push(item);
            return item;
          };
          put('lamp', -24 + rnd() * 4, -0.6);
          put('lamp', 20 + rnd() * 4, -0.6);
          if (rnd() < 0.3) for (let k = 0; k < 4; k++) put('hydrant', -14 + k * 1.8, -0.3); // a row of bollards along the kerb
          if (rnd() < 0.6) put('trash', -9 + rnd() * 3, -0.9, face + (rnd() - 0.5) * 0.2);
          if (rnd() < 0.35) put('utility', 31, -0.9, face + Math.PI);
          if (rnd() < 0.5) put('bench', 2 + rnd() * 6, -1.1);
          if (rnd() < 0.55) {
            const t = 12 + rnd() * 4;
            put('planter', t, -0.8, along + Math.PI / 2);
            for (let k = -1.5; k <= 1.5; k += 1) put('shrub', t + k * 0.29, -0.8, rnd() * 6.28, 0.44, Math.abs(k) > 1 ? 1.1 : 1.4);
          }
          if (rnd() < 0.5) put('manhole', -30 + rnd() * 60, 7 + rnd() * 2, rnd() * 6.28);
          if (rnd() < 0.08) { const t = -30 + rnd() * 10; put('barrier', t, 1.2, face); put('barrier', t + 1.8, 1.2, face); }
          for (const t of [-13, -1, 11, 23]) if (rnd() < 0.56) put('car', t + rnd() * 3, 2.6, along + (rnd() < 0.5 ? 0 : Math.PI));
        }
      }
    }
  }

  /** Where the panes of the street lights hang. */
  get heads() { return this.items.lamp.map((it) => [it.x + Math.sin(it.yaw) * 1.76, it.y + LAMP + 0.2, it.z + Math.cos(it.yaw) * 1.76]); }

  setEnabled(on) {
    this.enabled = on;
    this.last.x = 1e9;
    for (const list of Object.values(this.meshes)) for (const m of list) m.visible = on;
    for (const m of this.lamps.replaces) m.visible = !(on && this.meshes.lamp);
    this.onLamps?.(on ? this.heads : null);
    if (on && !this.loading) this.load();
  }

  load() {
    this.loading = true;
    // `ready` lets the loading screen wait for the models before it builds their shaders
    this.ready = Promise.all(Object.entries(KINDS).map(([kind, def]) =>
      Promise.resolve(def.make ? def.make(this.lamps) : loadParts(def.model, def.keep)).then((parts) => {
        this.meshes[kind] = parts.map(({ geometry, material }) => {
          const m = new THREE.InstancedMesh(geometry, material, def.capacity);
          m.count = 0;
          m.frustumCulled = false;
          m.castShadow = !!def.shadow && material !== this.lamps.material;
          m.receiveShadow = true;
          m.visible = this.enabled;
          this.group.add(m);
          return m;
        });
        if (kind === 'lamp') for (const m of this.lamps.replaces) m.visible = !this.enabled;
        this.last.x = 1e9;
      }).catch((err) => console.warn('Street model failed to load', kind, err))));
  }

  update(focus) {
    if (!this.enabled || !focus) return;
    if (this.last.distanceToSquared(focus) < 64) return;
    this.last.copy(focus);
    for (const [kind, meshes] of Object.entries(this.meshes)) {
      const def = KINDS[kind];
      const near = [];
      if (focus.y < 90) {
        for (const it of this.items[kind]) {
          const d = (it.x - focus.x) ** 2 + (it.z - focus.z) ** 2;
          if (d < def.range * def.range) near.push([d, it]);
        }
        near.sort((a, b) => a[0] - b[0]);
      }
      const n = Math.min(near.length, def.capacity);
      for (let i = 0; i < n; i++) {
        const it = near[i][1];
        _q.setFromAxisAngle(UP, it.yaw);
        _m.compose(_p.set(it.x, it.y + (def.lift || 0), it.z), _q, _s.setScalar(it.scale * (def.scale || 1)));
        for (const m of meshes) m.setMatrixAt(i, _m);
      }
      for (const m of meshes) { m.count = n; m.instanceMatrix.needsUpdate = true; }
    }
  }
}
