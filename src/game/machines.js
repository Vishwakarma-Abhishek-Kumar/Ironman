import * as THREE from 'three';
import { carKit } from '../world/vehicles.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { glowColor, damp } from '../core/util.js';

// The hostile hardware: rotor drones, the carrier, rooftop gun turrets and armoured crawlers.
// Everything static in a machine is merged into one mesh per material and shared between all
// machines of a kind, so only the parts that move cost extra draw calls. Machines face +Z.

const clamp = THREE.MathUtils.clamp;
const PI = Math.PI;

const box = (w, h, d, r = 0) => (r ? new RoundedBoxGeometry(w, h, d, 1, r) : new THREE.BoxGeometry(w, h, d));
const cyl = (top, bottom, h, sides = 12) => new THREE.CylinderGeometry(top, bottom, h, sides);
const tube = (r, len, sides = 8) => cyl(r, r, len, sides).rotateX(PI / 2); // lies along Z
const axle = (r, len, sides = 12) => cyl(r, r, len, sides).rotateZ(PI / 2); // lies along X
const ball = (r, w = 12, h = 8) => new THREE.SphereGeometry(r, w, h);
const ring = (r, t, seg = 24) => new THREE.TorusGeometry(r, t, 6, seg).rotateX(PI / 2); // lies flat
const at = (g, x, y, z) => g.translate(x, y, z);

/** A side profile given as [z, y] points, extruded across the width. */
function profile(points, width, bevel = 0.08) {
  const shape = new THREE.Shape(points.map(([z, y]) => new THREE.Vector2(z, y)));
  const g = new THREE.ExtrudeGeometry(shape, { depth: width - bevel * 2, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 1 });
  const uv = g.attributes.uv; // extrusions map in metres: keep the panels as large as on the boxes
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.28, uv.getY(i) * 0.28);
  return g.translate(0, 0, -(width / 2 - bevel)).rotateY(-PI / 2);
}

/** A round bar from point a to point b. */
function rod(a, b, r, sides = 8) {
  const d = new THREE.Vector3(...b).sub(new THREE.Vector3(...a)), len = d.length();
  const g = cyl(r, r, len, sides).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(THREE.Object3D.DEFAULT_UP, d.divideScalar(len)));
  return g.translate(a[0] + (d.x * len) / 2, a[1] + (d.y * len) / 2, a[2] + (d.z * len) / 2);
}

/** Flat-shaded triangles from a list of corner points. */
function facets(points) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(points.flat(), 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(points.length * 2), 2));
  g.computeVertexNormals();
  return g;
}

/** A chamfered fuselage through [z, halfWidth, bottom, top] stations, tail first. */
function hull(stations) {
  const rings = stations.map(([z, w, b, t]) => {
    const x = w * 0.65, y = (t - b) * 0.26;
    return [[x, b], [w, b + y], [w, t - y], [x, t], [-x, t], [-w, t - y], [-w, b + y], [-x, b]].map((p) => [...p, z]);
  });
  const out = [], tail = rings[0], nose = rings[rings.length - 1];
  for (let i = 0; i < rings.length - 1; i++) for (let j = 0; j < 8; j++) {
    const a = rings[i], b = rings[i + 1], k = (j + 1) % 8;
    out.push(a[j], a[k], b[k], a[j], b[k], b[j]);
  }
  for (let j = 1; j < 7; j++) out.push(tail[0], tail[j + 1], tail[j], nose[0], nose[j], nose[j + 1]);
  return facets(out);
}

/** One twisted, tapered propeller blade reaching out along +X, faced on both sides. */
function blade() {
  const edges = [[0.1, 0.1, 0.3], [0.32, 0.25, 0.3], [0.66, 0.22, 0.2], [0.98, 0.17, 0.13], [1.16, 0.07, 0.1]] // span, chord, pitch
    .map(([r, c, p]) => [-0.5, 0.5].map((s) => [r, s * c * Math.sin(p), -s * c * Math.cos(p)]));
  const out = [];
  for (let i = 0; i < edges.length - 1; i++) {
    const [a, d] = edges[i], [b, c] = edges[i + 1];
    out.push(a, b, c, a, c, d, a, c, b, a, d, c);
  }
  return facets(out);
}

/** Box-maps a part in metres, so the panel seams keep one size over the whole airframe. */
function plate(geometry) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  const { position: p, normal: n, uv } = g.attributes;
  for (let i = 0; i < uv.count; i++) {
    const x = Math.abs(n.getX(i)), y = Math.abs(n.getY(i)), z = Math.abs(n.getZ(i));
    const side = x >= y && x >= z, flat = !side && y >= z;
    uv.setXY(i, (side ? p.getZ(i) : p.getX(i)) * 0.36, (flat ? p.getZ(i) : p.getY(i)) * 0.36);
  }
  return g;
}

/** Armour plating: panel seams, rivets and grime, painted once. */
function platingTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#d9d9d9'; g.fillRect(0, 0, 256, 256);
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 16; i++) {
    const x = (i % 4) * 64, y = Math.floor(i / 4) * 64;
    const v = 190 + Math.floor(rnd() * 60);
    g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(x + 2, y + 2, 60, 60);
    g.fillStyle = '#777';
    for (const [px, py] of [[8, 8], [54, 8], [8, 54], [54, 54]]) g.fillRect(x + px, y + py, 3, 3);
  }
  g.strokeStyle = '#4a4a4a'; g.lineWidth = 2;
  for (let i = 0; i <= 256; i += 64) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 256); g.moveTo(0, i); g.lineTo(256, i); g.stroke(); }
  for (let i = 0; i < 90; i++) {
    g.fillStyle = `rgba(30,30,30,${rnd() * 0.18})`;
    g.fillRect(rnd() * 256, rnd() * 256, 2 + rnd() * 5, 8 + rnd() * 26);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

export class MachineKit {
  /** A S.H.I.E.L.D. armoured van: the city's van in navy, with a twin gun on the roof. Faces +Z. */
  truck() {
    const kit = carKit(), van = kit.types[2], mesh = new THREE.Group();
    this.navy ??= new THREE.MeshStandardMaterial({ color: 0x18233a, roughness: 0.42, metalness: 0.65 });
    this.gunmetal ??= new THREE.MeshStandardMaterial({ color: 0x2b2f36, roughness: 0.4, metalness: 0.8 });
    const hull = new THREE.Group();
    for (const [name, geometry] of Object.entries(van)) {
      const part = new THREE.Mesh(geometry, name === 'body' ? this.navy : kit.materials[name]);
      part.castShadow = name === 'body';
      hull.add(part);
    }
    hull.scale.setScalar(1.2);
    mesh.add(hull);
    const turret = new THREE.Group();
    turret.position.set(0, 2.75, -0.5);
    const add = (geometry, x, y, z) => { const m = new THREE.Mesh(geometry, this.gunmetal); m.position.set(x, y, z); m.castShadow = true; turret.add(m); };
    add(new THREE.CylinderGeometry(0.62, 0.75, 0.22, 12), 0, 0, 0);
    add(new THREE.BoxGeometry(0.85, 0.42, 0.95), 0, 0.3, 0);
    for (const s of [-1, 1]) add(new THREE.CylinderGeometry(0.07, 0.07, 1.5, 8).rotateX(Math.PI / 2), s * 0.24, 0.32, 1.05);
    mesh.add(turret);
    return { mesh, turret };
  }

  constructor() {
    const map = platingTexture();
    const metal = (color, rough = 0.45, m = 0.7, extra) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: m, ...extra });
    const light = (hex, k = 3) => new THREE.MeshBasicMaterial({ color: glowColor(hex, k) });
    this.mat = {
      gun: metal(0x7d8794, 0.42, 0.65, { map }), // gunmetal plating
      red: metal(0x9a2630, 0.45, 0.55, { map }), // heavy and command plating
      olive: metal(0x7f8062, 0.6, 0.4, { map }), // ground armour
      dark: metal(0x22262d, 0.5, 0.75),
      steel: metal(0xaab2bd, 0.3, 0.9),
      rubber: metal(0x14151a, 0.9, 0.1),
      glass: metal(0x0b1a26, 0.08, 0.9),
      blur: new THREE.MeshBasicMaterial({ color: 0x9fb4c8, transparent: true, opacity: 0.13, depthWrite: false, side: THREE.DoubleSide }),
      // rotor drones: matte service paint, carbon composite and the smear of a spinning prop
      paint: metal(0x868e95, 0.62, 0.3, { map }),
      drab: metal(0x8e8767, 0.66, 0.25, { map }),
      carbon: metal(0x24272c, 0.52, 0.35),
      disc: new THREE.MeshBasicMaterial({ color: 0x3a4248, transparent: true, opacity: 0.17, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true }),
      eye: light(0xff2a3a), amber: light(0xff8a1a), green: light(0x3dff7a, 2), thrust: light(0x6fd8ff, 2.2), beacon: light(0xff2a3a, 2.4),
    };
    this.cache = new Map();
  }

  /** Meshes for a set of [material name, geometry] pairs, merged per material and cached by key. */
  part(key, pieces) {
    let merged = this.cache.get(key);
    if (!merged) {
      const by = new Map();
      for (const [m, g] of pieces()) (by.get(m) ?? by.set(m, []).get(m)).push(g.index ? g.toNonIndexed() : g);
      merged = [...by].map(([m, list]) => ({ material: this.mat[m], geometry: mergeGeometries(list, false), solid: !this.mat[m].transparent }));
      this.cache.set(key, merged);
    }
    const group = new THREE.Group();
    for (const p of merged) {
      const mesh = new THREE.Mesh(p.geometry, p.material);
      mesh.castShadow = p.solid;
      group.add(mesh);
    }
    return group;
  }

  /** A military quadcopter: folding carbon arms, brushless motors, sensor gimbal, skids and guns.
   *  The heavy one adds coaxial props, rocket pods and a radome. */
  drone(heavy) {
    const g = new THREE.Group(), body = new THREE.Group();
    g.add(body);
    const skin = heavy ? 'drab' : 'paint', lamp = heavy ? 'amber' : 'eye';
    const hubs = [[-2.05, 1.25], [2.05, 1.25], [-2.05, -1.35], [2.05, -1.35]];
    const airframe = this.part(heavy ? 'heavy' : 'drone', () => {
      const list = [
        // fuselage, belly plate and strapped-on battery
        [skin, plate(hull([[-1.55, 0.34, -0.18, 0.22], [-1.15, 0.62, -0.36, 0.34], [0.55, 0.68, -0.38, 0.34], [1.15, 0.5, -0.3, 0.24], [1.55, 0.24, -0.16, 0.1]]))],
        ['carbon', at(box(0.7, 0.08, 1.7), 0, -0.39, -0.25)],
        ['carbon', at(box(0.8, 0.27, 1.3, 0.08), 0, 0.45, -0.45)],
        ['steel', at(box(0.86, 0.04, 0.09), 0, 0.59, -0.85)], ['steel', at(box(0.86, 0.04, 0.09), 0, 0.59, -0.05)],
        // forward avoidance cameras
        ['glass', at(tube(0.055, 0.06), -0.1, -0.03, 1.56)], ['glass', at(tube(0.055, 0.06), 0.1, -0.03, 1.56)],
        // satellite receiver with its strobe, whip aerials and belly blade
        ['steel', at(cyl(0.035, 0.035, 0.36, 5), 0, 0.72, -0.9)],
        [skin, plate(at(cyl(0.19, 0.24, 0.1, 10), 0, 0.93, -0.9))],
        [lamp, at(ball(0.1, 6, 4), 0, 1.02, -0.9)],
        ['carbon', rod([-0.26, 0.3, -1.25], [-0.55, 1.15, -1.75], 0.018, 4)],
        ['carbon', rod([0.26, 0.3, -1.25], [0.55, 1.15, -1.75], 0.018, 4)],
        ['carbon', at(box(0.03, 0.34, 0.2).rotateX(0.35), 0, -0.55, -1.05)],
        // two-axis sensor gimbal under the nose
        ['steel', at(cyl(0.2, 0.2, 0.1, 10), 0, -0.41, 1.12)],
        ['carbon', at(box(0.7, 0.08, 0.2), 0, -0.48, 1.12)],
        ['carbon', at(box(0.07, 0.32, 0.16), -0.32, -0.63, 1.12)], ['carbon', at(box(0.07, 0.32, 0.16), 0.32, -0.63, 1.12)],
        ['steel', at(axle(0.08, 0.74, 8), 0, -0.7, 1.12)],
        ['carbon', at(ball(0.28, 12, 8), 0, -0.7, 1.12)],
        ['carbon', at(tube(0.2, 0.14, 12), 0, -0.7, 1.35)],
        ['glass', at(tube(0.11, 0.05, 12), -0.05, -0.72, 1.43)],
        ['steel', at(new THREE.TorusGeometry(0.12, 0.022, 4, 14), -0.05, -0.72, 1.45)],
        ['glass', at(tube(0.055, 0.05), 0.11, -0.64, 1.43)],
        [lamp, at(ball(0.08, 6, 4), 0.1, -0.8, 1.42)],
        // ammunition box between the two guns
        ['carbon', at(box(0.52, 0.22, 0.6), 0, -0.52, 0.1)],
      ];
      for (const s of [-1, 1]) {
        list.push(
          // side cooling slats
          ['carbon', at(box(0.04, 0.05, 0.46), s * 0.66, -0.09, -0.5)],
          ['carbon', at(box(0.04, 0.05, 0.46), s * 0.66, 0.03, -0.5)],
          // gun: receiver, barrel and muzzle brake
          ['carbon', at(box(0.2, 0.22, 0.74), s * 0.43, -0.52, 0.25)],
          ['steel', at(tube(0.045, 1), s * 0.43, -0.54, 1.1)],
          ['carbon', at(tube(0.07, 0.18), s * 0.43, -0.54, 1.66)],
          // landing skid on two splayed struts, toe turned up
          ['carbon', rod([s * 0.95, -1.15, -1.1], [s * 0.95, -1.15, 1.05], 0.065, 6)],
          ['carbon', rod([s * 0.95, -1.15, 1.05], [s * 0.95, -0.98, 1.32], 0.065, 6)],
          ['carbon', rod([s * 0.45, -0.32, 0.55], [s * 0.95, -1.15, 0.7], 0.055, 6)],
          ['carbon', rod([s * 0.45, -0.32, -0.75], [s * 0.95, -1.15, -0.85], 0.055, 6)],
        );
      }
      for (const [x, z] of hubs) {
        const out = Math.sign(x), root = [out * 0.5, 0.04, z > 0 ? 0.45 : -0.75], tip = [x, 0.12, z];
        const along = (t) => root.map((v, i) => v + (tip[i] - v) * t);
        list.push(
          // carbon boom with its folding hinge
          ['carbon', rod(root, tip, 0.11)],
          ['carbon', rod(along(0.1), along(0.25), 0.18)],
          ['steel', at(cyl(0.05, 0.05, 0.44, 6), ...along(0.175))],
          // brushless motor: mount, windings, bell and shaft
          ['carbon', at(cyl(0.26, 0.19, 0.12, 10), x, 0.12, z)],
          ['steel', at(cyl(0.18, 0.18, 0.1, 10), x, 0.23, z)],
          ['carbon', at(cyl(0.19, 0.24, 0.2, 10), x, 0.38, z)],
          ['steel', at(cyl(0.05, 0.05, 0.1, 6), x, 0.52, z)],
          ['disc', at(new THREE.RingGeometry(0.35, 1.16, 20).rotateX(-PI / 2), x, 0.6, z)],
          [x > 0 ? 'eye' : 'green', at(ball(0.07, 6, 4), x + out * 0.29, 0.12, z)], // port red, starboard green
        );
        if (!heavy) continue;
        list.push(
          ['red', plate(rod(along(0.56), along(0.68), 0.125))], // identification band
          ['steel', at(cyl(0.17, 0.17, 0.08, 10), x, 0.02, z)],
          ['carbon', at(cyl(0.22, 0.18, 0.14, 10), x, -0.07, z)],
        );
      }
      if (heavy) {
        list.push([skin, plate(at(ball(0.38, 12, 8).scale(1, 0.55, 1), 0, 0.36, 0.55))]); // radome
        for (const s of [-1, 1]) {
          const x = s * 1.07;
          list.push(
            // seven-tube rocket pod on a stub pylon
            ['carbon', at(box(0.6, 0.09, 0.5), s * 0.76, -0.38, 0.05)],
            [skin, plate(at(tube(0.28, 1.25, 12), x, -0.52, 0.05))],
            ['steel', at(tube(0.3, 0.1, 12), x, -0.52, 0.68)],
            ['carbon', at(tube(0.2, 0.16, 10), x, -0.52, -0.64)],
          );
          for (let i = 0; i < 7; i++) {
            const a = (i / 6) * PI * 2, r = i < 6 ? 0.18 : 0;
            list.push(['carbon', at(new THREE.CircleGeometry(0.07, 8), x + Math.cos(a) * r, -0.52 + Math.sin(a) * r, 0.732)]);
          }
        }
      }
      return list;
    });
    // only the structure throws a shadow: lamps and lenses are too small to show one
    for (const m of airframe.children) m.castShadow = m.material.isMeshStandardMaterial && m.material !== this.mat.glass;
    body.add(airframe);
    const rotors = hubs.map(([x, z], i) => {
      const r = this.part(heavy ? 'rotor-coaxial' : 'rotor', () => {
        const list = [
          ['carbon', cyl(0.1, 0.1, 0.1, 8)], ['carbon', at(cyl(0.02, 0.08, 0.11, 8), 0, 0.1, 0)],
          ['carbon', blade()], ['carbon', blade().rotateY(PI)],
        ];
        // the lower prop of the heavy lifter shares the mesh, a quarter turn behind
        if (heavy) list.push(['carbon', at(cyl(0.09, 0.09, 0.06, 8), 0, -0.76, 0)], ['carbon', at(blade().rotateY(PI / 2), 0, -0.76, 0)], ['carbon', at(blade().rotateY(-PI / 2), 0, -0.76, 0)]);
        return list;
      });
      for (const m of r.children) m.castShadow = false; // spinning blades would only flicker
      r.position.set(x, 0.6, z);
      r.rotation.y = i * 1.3;
      body.add(r);
      return r;
    });
    if (heavy) g.scale.setScalar(1.7);
    return { mesh: g, body, rotors };
  }

  carrier() {
    const g = new THREE.Group();
    const rimMat = this.mat.beacon.clone(); // pulses on its own
    const quarter = [0, 1, 2, 3].map((i) => i * PI / 2 + PI / 4);
    g.add(this.part('carrier', () => {
      const list = [
        ['gun', cyl(13.5, 16, 2.6, 8)],
        ['dark', at(cyl(16.4, 16.4, 0.7, 8), 0, -0.2, 0)],
        ['gun', at(cyl(10, 13, 1.8, 8), 0, 2.2, 0)],
        ['red', at(cyl(6.5, 8.5, 1.6, 8), 0, 3.9, 0)],
        ['gun', at(cyl(10, 7, 2.4, 8), 0, -2.5, 0)],
        ['dark', at(cyl(5, 3.2, 2.4, 8), 0, -4.8, 0)],
        ['eye', at(ball(2.2, 16, 10), 0, -6.4, 0)],
        ['steel', at(ring(3.1, 0.3), 0, -6.1, 0)],
        // command tower, offset toward the bow
        ['gun', at(box(4.6, 3, 5.6, 0.5), 0, 6, 1.5)],
        ['glass', at(box(4.75, 0.8, 4.4), 0, 6.5, 2.1)],
        ['amber', at(box(3.6, 0.18, 0.1), 0, 6.5, 4.33)],
        ['dark', at(box(3, 1, 3.4, 0.2), 0, 8, 1)],
        ['steel', at(cyl(0.14, 0.22, 5, 6), 1, 10.5, 0)],
        ['eye', at(ball(0.35, 8, 6), 1, 13.1, 0)],
        ['steel', at(cyl(0.08, 0.12, 3, 5), -1.2, 9.8, 0.6)],
      ];
      // lit hangar mouths and deck hatches round the hull
      for (let i = 0; i < 8; i++) {
        const a = i * PI / 4, r = 9.4;
        list.push(
          ['dark', at(box(4.2, 1.7, 0.8).rotateY(a), Math.sin(a) * r, -2.4, Math.cos(a) * r)],
          ['amber', at(box(3.2, 0.3, 0.2).rotateY(a), Math.sin(a) * (r + 0.45), -2.9, Math.cos(a) * (r + 0.45))],
          ['dark', at(box(2.2, 0.35, 3).rotateY(a + PI / 8), Math.sin(a + PI / 8) * 11, 2.9, Math.cos(a + PI / 8) * 11)],
        );
      }
      for (const a of quarter) {
        const c = Math.cos(a), s = Math.sin(a);
        list.push(
          // boom and engine nacelle
          ['dark', at(box(6, 1, 2.2, 0.2).rotateY(-a), c * 16, 0, s * 16)],
          ['gun', at(ring(3.5, 0.9, 24), c * 21, 0, s * 21)],
          ['red', at(ring(3.5, 0.35, 24), c * 21, 0.95, s * 21)],
          ['thrust', at(ring(2.6, 0.18, 20), c * 21, -0.8, s * 21)],
          ['blur', at(new THREE.CircleGeometry(3.3, 24).rotateX(-PI / 2), c * 21, 0.35, s * 21)],
        );
      }
      for (let i = 0; i < 4; i++) {
        const a = i * PI / 2, x = Math.cos(a) * 11, z = Math.sin(a) * 11;
        list.push(['dark', at(ball(1.2, 10, 8), x, 3.4, z)], ['steel', at(tube(0.18, 3).rotateY(PI / 2 - a), x + Math.cos(a) * 1.8, 3.6, z + Math.sin(a) * 1.8)]);
      }
      return list;
    }));
    const rim = new THREE.Mesh(this.rimGeo ??= ring(16.5, 0.28, 8), rimMat);
    rim.position.y = 0.3;
    g.add(rim);
    const rotors = quarter.map((a) => {
      const r = this.part('fan', () => {
        const list = [['dark', cyl(0.75, 0.75, 1, 10)]];
        for (let i = 0; i < 5; i++) list.push(['steel', box(2.6, 0.08, 0.8).rotateX(0.35).translate(1.8, 0, 0).rotateY((i / 5) * PI * 2)]);
        return list;
      });
      r.position.set(Math.cos(a) * 21, 0.2, Math.sin(a) * 21);
      g.add(r);
      return r;
    });
    const radar = this.part('radar', () => [
      ['dark', at(cyl(0.3, 0.4, 1, 8), 0, 0.5, 0)],
      ['steel', at(new THREE.SphereGeometry(1.8, 16, 6, 0, PI * 2, 0, PI * 0.32).rotateX(-PI / 2), 0, 1.6, 1.4)],
      ['eye', at(ball(0.2, 6, 4), 0, 1.6, 0.4)],
    ]);
    radar.position.set(0, 8.4, 1);
    g.add(radar);
    return { mesh: g, rim, rotors, radar };
  }

  turret() {
    const g = new THREE.Group(), head = new THREE.Group(), gun = new THREE.Group(), barrels = new THREE.Group();
    g.add(this.part('turret-base', () => {
      const list = [
        ['dark', at(cyl(3.3, 3.5, 0.5, 8), 0, 0.25, 0)],
        ['olive', at(cyl(2.3, 3, 1.6, 8), 0, 1.3, 0)],
        ['steel', at(ring(1.95, 0.18, 20), 0, 2.2, 0)],
        // a slim lit mast, so it can be found from across the district
        ['steel', at(cyl(0.07, 0.1, 6, 5), -2.4, 3.4, -1.4)],
        ['beacon', at(cyl(0.22, 0.22, 2.4, 6), -2.4, 7.4, -1.4)],
      ];
      for (let i = 0; i < 8; i++) {
        const a = i * PI / 4;
        list.push(['steel', at(cyl(0.16, 0.16, 0.25, 6), Math.sin(a) * 3, 0.6, Math.cos(a) * 3)]);
        if (i % 2) list.push(['dark', at(box(0.9, 0.5, 0.5, 0.1).rotateY(a), Math.sin(a) * 2.7, 0.8, Math.cos(a) * 2.7)]);
      }
      return list;
    }));
    head.position.y = 3.1;
    head.add(this.part('turret-head', () => [
      ['dark', at(cyl(1.7, 1.9, 0.5, 14), 0, -0.6, 0)],
      ['olive', profile([[-1.9, -0.5], [-1.6, 0.9], [0.3, 1.05], [1.4, 0.3], [1.3, -0.5]], 2.6, 0.18)],
      ['olive', at(axle(0.95, 0.7), -1.8, 0.05, -0.5)], ['olive', at(axle(0.95, 0.7), 1.8, 0.05, -0.5)], // ammunition drums
      ['steel', at(axle(0.3, 0.8), -1.85, 0.05, -0.5)], ['steel', at(axle(0.3, 0.8), 1.85, 0.05, -0.5)],
      ['dark', at(box(0.6, 0.5, 0.6, 0.1), 0.75, 1.3, -0.3)],
      ['eye', at(tube(0.18, 0.1), 0.75, 1.3, 0.04)],
      ['steel', at(cyl(0.03, 0.03, 1.6, 5), -0.9, 1.8, -1.2)],
      ['dark', at(box(1.2, 0.3, 0.8, 0.08), -0.4, 1.15, -0.9)],
    ]));
    gun.position.set(0, 0.15, 1.1);
    gun.add(this.part('turret-mantlet', () => [['dark', box(1.7, 0.85, 0.8, 0.2)], ['steel', axle(0.22, 2)]]));
    barrels.add(this.part('turret-barrels', () => {
      const list = [];
      for (const x of [-0.45, 0.45]) {
        list.push(['steel', at(tube(0.17, 3.2, 10), x, 0, 1.9)], ['dark', at(tube(0.27, 1.1, 10), x, 0, 0.8)], ['dark', at(tube(0.25, 0.5, 8), x, 0, 3.5)]);
      }
      return list;
    }));
    gun.add(barrels);
    head.add(gun);
    g.add(head);
    return { mesh: g, head, gun, barrels };
  }

  crawler() {
    const g = new THREE.Group(), turret = new THREE.Group();
    g.add(this.part('crawler', () => {
      const list = [
        // sloped hull, lower chassis and side skirts
        ['olive', profile([[-3.2, 1], [-3.1, 2.35], [1.3, 2.5], [3.3, 1.55], [3.1, 0.95]], 3.2, 0.16)],
        ['dark', at(box(2.8, 0.8, 5.8, 0.15), 0, 0.85, 0)],
        ['dark', at(cyl(1.55, 1.7, 0.3, 14), 0, 2.55, -0.5)],
        ['eye', at(box(2.2, 0.16, 0.1), 0, 1.75, 3.23)],
        ['glass', at(box(1.2, 0.28, 0.5, 0.06), -0.6, 2.36, 1.75)],
      ];
      for (const s of [-1, 1]) {
        list.push(
          ['olive', at(box(0.95, 0.18, 6.4, 0.06), s * 2.2, 1.82, 0)],
          ['dark', at(box(0.55, 0.45, 1.6, 0.1), s * 1.9, 2.1, -2)], // stowage
          ['steel', at(cyl(0.18, 0.18, 1.3, 8), s * 1.15, 3, -2.9)], // exhaust stacks
          ['dark', at(cyl(0.24, 0.24, 0.25, 8), s * 1.15, 3.7, -2.9)],
          ['amber', at(tube(0.17, 0.1), s * 1.2, 1.5, 3.36)], // headlamps
        );
      }
      return list;
    }));
    const wheels = [];
    for (const s of [-1, 1]) for (const z of [-2.2, 0, 2.2]) {
      const w = this.part('wheel', () => [
        ['rubber', axle(0.82, 0.7, 18)], ['steel', axle(0.42, 0.76, 8)], ['dark', box(0.8, 0.14, 0.62)], ['dark', box(0.8, 0.62, 0.14)],
      ]);
      w.position.set(s * 2.15, 0.82, z);
      g.add(w);
      wheels.push(w);
    }
    turret.position.set(0, 2.7, -0.5);
    turret.add(this.part('crawler-turret', () => [
      ['olive', profile([[-1.4, 0], [-1.2, 1], [0.6, 1.05], [1.5, 0.35], [1.4, 0]], 2.2, 0.14)],
      ['dark', at(box(0.8, 0.55, 0.7, 0.15), 0, 0.55, 1.45)],
      ['steel', at(tube(0.2, 2.8, 10), 0, 0.55, 2.9)],
      ['dark', at(tube(0.3, 0.55, 8), 0, 0.55, 4.3)],
      ['dark', at(cyl(0.45, 0.5, 0.35, 10), -0.45, 1.2, -0.4)],
      ['eye', at(box(0.4, 0.22, 0.1), 0.65, 0.85, 1.05)],
      ['steel', at(cyl(0.025, 0.025, 2, 5), 0.8, 2, -1)],
    ]));
    g.add(turret);
    return { mesh: g, turret, wheels };
  }
}

/** Moves a machine's parts for this frame: rotors, banking, gun laying, recoil and wheels. */
export function animate(e, dt, target) {
  if (e.type === 'drone' || e.type === 'heavy') {
    for (let i = 0; i < e.rotors.length; i++) e.rotors[i].rotation.y += dt * (i % 3 ? 38 : -38);
    // bank into sideways movement and dip the nose when charging
    const q = e.mesh.quaternion;
    const side = e.vel.x * (1 - 2 * (q.y * q.y + q.z * q.z)) + e.vel.y * 2 * (q.x * q.y + q.w * q.z) + e.vel.z * 2 * (q.x * q.z - q.w * q.y);
    e.body.rotation.z = damp(e.body.rotation.z, clamp(-side * 0.014, -0.5, 0.5), 5, dt);
  } else if (e.type === 'carrier') {
    for (const r of e.rotors) r.rotation.y += dt * 9;
    e.radar.rotation.y += dt * 1.6;
  } else if (e.type === 'turret') {
    const dx = target.x - e.pos.x, dz = target.z - e.pos.z, dy = target.y - (e.pos.y + 3.25);
    e.gun.rotation.x = -clamp(Math.atan2(dy, Math.hypot(dx, dz)), -0.3, 1.2);
    e.recoil = Math.max(0, (e.recoil || 0) - dt * 7);
    e.barrels.position.z = -e.recoil * 0.5;
  } else if (e.type === 'crawler') {
    const aim = Math.atan2(target.x - e.pos.x, target.z - e.pos.z) - e.mesh.rotation.y;
    const turn = Math.atan2(Math.sin(aim - e.turret.rotation.y), Math.cos(aim - e.turret.rotation.y));
    e.turret.rotation.y += clamp(turn, -dt * 2.5, dt * 2.5);
    for (const w of e.wheels) w.rotation.x += (dt * e.moveSpeed) / 0.82;
  }
}
