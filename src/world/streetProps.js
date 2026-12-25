import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MeshoptSimplifier } from 'three/addons/libs/meshopt_simplifier.module.js';

// Photo-scanned street furniture from Poly Haven (CC0). Only the nearest copies of each
// model are drawn, so the detail costs the same however large the city is.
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

// capacity = copies drawn at once; range = how far away they appear (metres)
const KINDS = {
  lamp: { model: 'street_lamp_01', capacity: 16, range: 130, scale: 1.25, shadow: true },
  hydrant: { model: 'fire_hydrant', capacity: 4, range: 50, shadow: true, keep: (n) => !n.includes('aged') },
  trash: { model: 'metal_trash_can', capacity: 8, range: 60, shadow: true, keep: (n) => !n.includes('rust') },
  utility: { model: 'utility_box_01', capacity: 8, range: 70, shadow: true },
  bench: { model: 'modular_street_seating', capacity: 8, range: 70, shadow: true, keep: (n) => /^(seat|seat_back|legs_double|legs_single|arm_rest_0[12]|back_support_[lr]|crossbar)$/.test(n) },
  planter: { model: 'planter_box_01', capacity: 10, range: 70, shadow: true },
  shrub: { model: 'shrub_03', capacity: 30, range: 55 },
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
          if (rnd() < 0.3) put('hydrant', -14, -0.7);
          if (rnd() < 0.6) put('trash', -9 + rnd() * 3, -0.8, rnd() * 6.28);
          if (rnd() < 0.35) put('utility', 31, -0.9, face + Math.PI);
          if (rnd() < 0.5) put('bench', 2 + rnd() * 6, -1.1);
          if (rnd() < 0.55) {
            const t = 12 + rnd() * 4;
            put('planter', t, -0.8, along + Math.PI / 2, 0, 1.3);
            for (let k = -1.5; k <= 1.5; k += 1) put('shrub', t + k * 0.24, -0.8, rnd() * 6.28, 0.42, 1.3);
          }
          if (rnd() < 0.5) put('manhole', -30 + rnd() * 60, 7 + rnd() * 2, rnd() * 6.28);
          if (rnd() < 0.08) { const t = -30 + rnd() * 10; put('barrier', t, 1.2, face); put('barrier', t + 1.8, 1.2, face); }
          for (const t of [-13, -1, 11, 23]) if (rnd() < 0.42) put('car', t + rnd() * 3, 2.6, along + (rnd() < 0.5 ? 0 : Math.PI));
        }
      }
    }
  }

  setEnabled(on) {
    this.enabled = on;
    this.last.x = 1e9;
    for (const list of Object.values(this.meshes)) for (const m of list) m.visible = on;
    for (const m of this.lamps.replaces) m.visible = !(on && this.meshes.lamp);
    if (on && !this.loading) this.load();
  }

  /** A post and lantern that only the sun sees; it shares the lamps' positions. */
  lampShadow(parts, capacity) {
    const box = new THREE.Box3();
    for (const { geometry } of parts) { geometry.computeBoundingBox(); box.union(geometry.boundingBox); }
    const h = box.max.y;
    const shape = mergeGeometries([
      new THREE.CylinderGeometry(0.07, 0.11, h, 5).translate(0, h / 2, 0),
      new THREE.BoxGeometry(0.42, 0.5, 0.42).translate(0, h - 0.35, 0),
    ]);
    const m = new THREE.InstancedMesh(shape, new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }), capacity);
    m.count = 0;
    m.frustumCulled = false;
    m.castShadow = true;
    m.visible = this.enabled;
    this.group.add(m);
    return m;
  }

  load() {
    this.loading = true;
    // `ready` lets the loading screen wait for the models before it builds their shaders
    this.ready = Promise.all(Object.entries(KINDS).map(([kind, def]) =>
      loadParts(def.model, def.keep).then((parts) => {
        // a glowing bulb inside each lantern, lit by the same material as the city's night lights
        if (kind === 'lamp') parts.push({ geometry: new THREE.SphereGeometry(0.09, 8, 6).translate(0, 3.42, 0), material: this.lamps.material });
        this.meshes[kind] = parts.map(({ geometry, material }) => {
          const m = new THREE.InstancedMesh(geometry, material, def.capacity);
          m.count = 0;
          m.frustumCulled = false;
          m.castShadow = !!def.shadow;
          m.receiveShadow = true;
          m.visible = this.enabled;
          this.group.add(m);
          return m;
        });
        if (kind === 'lamp') {
          for (const m of this.meshes.lamp) m.castShadow = false;
          this.meshes.lamp.push(this.lampShadow(parts, def.capacity));
          for (const m of this.lamps.replaces) m.visible = !this.enabled;
        }
        this.last.x = 1e9;
      }).catch((err) => console.warn('Street model failed to load', def.model, err))));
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
