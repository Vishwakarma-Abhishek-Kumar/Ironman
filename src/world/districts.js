import * as THREE from 'three';
import { boatTypes } from './boats.js';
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
const block = (w, h, d, x = 0, y = 0, z = 0) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);

/** Concrete, stone or timber that has stood in the weather: blotches, run marks and a dark tide line. */
function weathered(color, extra) {
  const material = std(color, extra);
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWorn;')
      .replace('#include <project_vertex>', `#include <project_vertex>
vec4 worn = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
  worn = instanceMatrix * worn;
#endif
vWorn = (modelMatrix * worn).xyz;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vWorn;
float wornNoise(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  vec4 n = vec4(0.0, 1.0, 57.0, 58.0) + dot(i, vec3(1.0, 57.0, 113.0));
  vec4 a = fract(sin(mod(n, 289.0)) * 4375.85), b = fract(sin(mod(n + 113.0, 289.0)) * 4375.85);
  vec4 m = mix(a, b, f.z);
  return mix(mix(m.x, m.y, f.x), mix(m.z, m.w, f.x), f.y);
}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
float grain = wornNoise(vWorn * 4.0), blotch = wornNoise(vWorn * 0.45), run = wornNoise(vWorn * vec3(1.7, 0.12, 1.7));
diffuseColor.rgb *= 0.62 + 0.25 * grain + 0.35 * blotch + 0.2 * run;
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.012, 0.018, 0.010), 0.8 * (1.0 - smoothstep(-0.95, -0.35, vWorn.y + 0.3 * blotch)));`);
  };
  return material;
}

/** Non-indexed with one colour per vertex, so that parts of many colours merge into one draw. */
function solid(geometry, hex) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  g.deleteAttribute('uv');
  const c = new THREE.Color(hex), a = new Float32Array(g.attributes.position.count * 3);
  for (let i = 0; i < a.length; i += 3) c.toArray(a, i);
  return g.setAttribute('color', new THREE.BufferAttribute(a, 3));
}

/** A square-section bar between two points. */
function rod(a, b, thick, hex) {
  const mid = new THREE.Vector3(...a), along = new THREE.Vector3(...b).sub(mid), long = along.length();
  mid.addScaledVector(along, 0.5);
  const g = new THREE.BoxGeometry(thick, long, thick).applyQuaternion(Q.setFromUnitVectors(UP, along.normalize()));
  return solid(g.translate(mid.x, mid.y, mid.z), hex);
}

/** A flat four-cornered sheet, wound to face `out`. */
function quad(hex, out, a, b, c, d) {
  const v = (from, to) => new THREE.Vector3(...to).sub(new THREE.Vector3(...from));
  const [p, q] = v(a, c).cross(v(b, d)).dot(new THREE.Vector3(...out)) < 0 ? [d, b] : [b, d];
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([a, p, c, a, c, q].flat(), 3));
  g.computeVertexNormals();
  return solid(g, hex);
}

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
  const first = lines[0], last = lines[lines.length - 1];

  const concrete = weathered(0x7b756b), stone = weathered(0x938b7d), girder = weathered(0x343a3f, { metalness: 0.45, roughness: 0.55 });
  const bank = unitBox();
  instances(parent, bank, concrete, [
    [matrix(minX - 1, -3, (first + last) / 2, 2, 2.98, last - first)],
    [matrix(maxX + 1, -3, (first + last) / 2, 2, 2.98, last - first)],
  ]);
  // river walls between the crossings: a stone coping and buttresses down into the water
  const copings = [], buttresses = [];
  for (let k = 0; k < lines.length - 1; k++) {
    const z0 = lines[k] + road / 2, z1 = lines[k + 1] - road / 2;
    for (const [x, s] of [[minX, -1], [maxX, 1]]) {
      copings.push([matrix(x + s * 0.3, -0.02, (z0 + z1) / 2, 0.8, 0.45, z1 - z0)]);
      for (let z = z0 + 4; z < z1; z += 8) buttresses.push([matrix(x - s * 0.15, -3, z, 0.5, 2.98, 1.1)]);
    }
  }
  instances(parent, bank, stone, copings);
  instances(parent, bank, stone, buttresses, false);

  // a strip along x whose top and bottom edges follow the arch
  const beam = (top, bottom, z, depth) => {
    const geo = new THREE.BoxGeometry(span, 1, depth, 40).translate(cx, 0, z);
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) > 0 ? top(p.getX(i)) : bottom(p.getX(i)));
    geo.computeVertexNormals();
    return geo;
  };
  // Piers stand clear of the two boat lanes, 8 either side of the middle; girders only deepen over them.
  const piers = [[-31, 4], [-18, 6], [0, 4], [18, 6], [31, 4]].map(([dx, reach]) => [cx + dx, reach]);
  const haunch = (x) => piers.reduce((h, [px, reach]) => Math.max(h, 0.8 * Math.max(0, 1 - Math.abs(x - px) / reach) ** 2), 0);
  const under = (x) => rise(x) - 0.7 - haunch(x);
  const edge = road / 2;
  const deck = [beam((x) => rise(x) - 0.04, (x) => rise(x) - 0.7, 0, road - 0.7)];
  const girders = [], trim = [], stonework = [];
  for (const z of [-edge + 0.45, -4, 4, edge - 0.45]) girders.push(beam((x) => rise(x) - 0.5, under, z, 0.45));
  for (const s of [-1, 1]) {
    // flanges and stiffeners on the outer girders
    girders.push(beam((x) => under(x) + 0.14, (x) => under(x) - 0.04, s * (edge - 0.3), 0.55));
    for (let x = minX + 3; x < maxX - 1; x += 2.6) girders.push(block(0.14, rise(x) - under(x) - 0.1, 0.16, x, (rise(x) + under(x)) / 2 - 0.03, s * (edge - 0.18)));
    // cornice, parapet wall and coping; the metal hand rail sits above
    trim.push(beam((x) => rise(x) + 0.02, (x) => rise(x) - 0.3, s * (edge - 0.1), 0.5));
    deck.push(beam((x) => rise(x) + 0.68, (x) => rise(x) - 0.02, s * (edge - 0.22), 0.28));
    trim.push(beam((x) => rise(x) + 0.82, (x) => rise(x) + 0.66, s * (edge - 0.22), 0.44));
    for (let x = minX + 1; x <= maxX; x += 6) trim.push(block(0.6, 1.02, 0.52, x, rise(x) + 0.46, s * (edge - 0.22)));
  }
  for (const [px] of piers) {
    const top = under(px) + 0.05, h = top + 3 - 0.45, long = road - 5;
    stonework.push(block(3, h, long, px, -3 + h / 2, 0), block(3.8, 0.55, road - 1.6, px, top - 0.27, 0));
    for (const s of [-1, 1]) stonework.push(new THREE.CylinderGeometry(1.5, 1.7, h, 14).translate(px, -3 + h / 2, s * long / 2));
    stonework.push(block(4.2, 3, road - 3, px, -2.4, 0));
  }
  const atLines = lines.map((z) => [matrix(0, 0, z)]);
  // Four silhouettes take turns, so neighbours never match; every sixth crossing is a suspension bridge.
  let turn = 0;
  const style = lines.map((z, k) => (k % 6 === 3 ? 4 : turn++ % 4));
  // each kind has its own paint and stone to match
  const tinted = (tones) => atLines.map(([m], i) => [m, new THREE.Color(...tones[style[i]])]);
  const paint = tinted([[0.85, 1.1, 0.95], [1.05, 0.95, 0.85], [1, 1, 1.05], [1.4, 0.85, 0.7], [1, 1, 1]]);
  const masonry = tinted([[0.86, 0.88, 0.9], [0.86, 0.76, 0.66], [0.74, 0.74, 0.74], [1, 0.98, 0.94], [1.05, 1.03, 1]]);
  for (const [parts, material, list] of [[deck, concrete, atLines], [girders, girder, paint], [trim, stone, masonry], [stonework, concrete, masonry]]) {
    instances(parent, mergeGeometries(parts, false), material, list);
  }
  // nothing over the lanes is lower than the trusses' overhead bracing
  const metalwork = std(0xffffff, { vertexColors: true, roughness: 0.6, metalness: 0.35 });
  const ashlar = std(0xffffff, { vertexColors: true, roughness: 0.95 });
  superstructures({ cx, edge, rise, under, beam }).forEach((parts, n) => {
    instances(parent, mergeGeometries(parts, false), n === 1 ? ashlar : metalwork, atLines.filter((_, k) => style[k] === n));
  });

  const railing = std(0x3b4248, { metalness: 0.7, roughness: 0.45 });
  const sides = lines.flatMap((z) => [-1, 1].map((s) => z + s * (road / 2 - 0.22)));
  instances(parent, beam((x) => rise(x) + 1.15, (x) => rise(x) + 1.05, 0, 0.1), railing, sides.map((z) => [matrix(0, 0, z)]), false);
  const posts = [];
  for (const z of sides) for (let x = minX + 4; x < maxX; x += 2) posts.push([matrix(x, rise(x) + 0.7, z, 0.07, 0.4, 0.07)]);
  instances(parent, bank, railing, posts, false);
  // the gatehouse and lift towers are solid, and so is the walkway that ties the lift towers together
  lines.forEach((z, k) => {
    if (style[k] !== 1 && style[k] !== 2) return;
    for (const x of [cx - 18, cx + 18]) {
      for (const s of [-1, 1]) {
        const tz = z + s * (edge + 1.25);
        city.addBox(x - 1.4, x + 1.4, tz - 1.15, tz + 1.15, -3, style[k] === 1 ? 14 : rise(cx) + 17.5, false);
      }
      if (style[k] === 2) city.addBox(x - 0.4, x + 0.4, z - edge, z + edge, rise(cx) + 15.6, rise(cx) + 16.8, false);
    }
  });
  // the piers are solid
  for (const z of lines) {
    for (const [px] of piers) city.addBox(px - 1.6, px + 1.6, z - edge + 1.5, z + edge - 1.5, -3, under(px), false).deck = true;
  }
  // collision for the underside and edges; the surface itself comes from the arch's height
  for (const z of lines) {
    for (let x = minX; x < maxX - 0.1; x += 2) {
      const low = Math.min(rise(x + 0.01), rise(x + 1.99));
      if (low > 1.2) city.addBox(x, x + 2, z - road / 2, z + road / 2, low - 0.7, low - 0.05).deck = true;
    }
  }

  const steel = std(0xb0412f, { metalness: 0.55, roughness: 0.45 });
  const pylons = [], cables = [], lamps = [], portals = [], footings = [];
  lines.forEach((z, k) => {
    if (k % 6 !== 3) return;
    for (const s of [-1, 1]) {
      const pz = z + s * (road / 2 + 0.8);
      for (const x of [minX + 8, maxX - 8]) {
        pylons.push([matrix(x, -3, pz, 2.4, 47, 1.6)]);
        lamps.push([matrix(x, 45, pz, 1.2, 1.2, 1.2)]);
        city.addBox(x - 1.2, x + 1.2, pz - 0.8, pz + 0.8, 0, 44);
        footings.push([matrix(x, -3, pz, 4.6, 3.3, 3.4)]);
        city.addBox(x - 2.3, x + 2.3, pz - 1.7, pz + 1.7, -3, 0.3, false).deck = true;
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
        cables.push([matrix(x1, y1 / 2, pz, 0.12, y1, 0.12)]);
      }
    }
  });
  // portal beams tying each pair of towers together above the road
  lines.forEach((z, k) => {
    if (k % 6 !== 3) return;
    for (const x of [minX + 8, maxX - 8]) {
      for (const y of [24, 40]) {
        portals.push([matrix(x, y, z, 1.4, 1.8, road + 1.6)]);
        city.addBox(x - 0.7, x + 0.7, z - road / 2, z + road / 2, y, y + 1.8, false);
      }
    }
  });
  instances(parent, bank, steel, pylons);
  instances(parent, bank, steel, portals);
  instances(parent, bank, concrete, footings);
  instances(parent, new THREE.BoxGeometry(1, 1, 1), steel, cables, false);
  instances(parent, new THREE.SphereGeometry(0.8, 8, 6), basic(0xffd9a0, 3), lamps, false);
}

/** Parts of a through-truss, stone gatehouse, lift bridge and plate girder, all standing outside the road. */
function superstructures({ cx, edge, rise, under, beam }) {
  const truss = [], gate = [], lift = [], plate = [];
  const GREEN = 0x2e3d37, GREY = 0x3b4147, OXIDE = 0x4a2e27, SLATE = 0x2a2f33, SLIT = 0x14181b;
  const deck = rise(cx);

  // through-truss: camel-backed sides, braced overhead well clear of the traffic
  const high = [0, 6.4, 8.2, 9.1, 9.4, 9.1, 8.2, 6.4, 0];
  const node = (i, s, up = 0) => [cx - 31 + i * 7.75, rise(cx - 31 + i * 7.75) + 0.1 + up, s * (edge + 0.45)];
  const top = (i, s) => node(i, s, high[i]);
  for (let i = 0; i < 8; i++) {
    for (const s of [-1, 1]) {
      truss.push(rod(node(i, s), node(i + 1, s), 0.5, GREEN), rod(top(i, s), top(i + 1, s), 0.55, GREEN));
      if (i) truss.push(rod(node(i, s), top(i, s), 0.3, GREEN));
      if (i && i < 7) truss.push(rod(i < 4 ? top(i, s) : node(i, s), i < 4 ? node(i + 1, s) : top(i + 1, s), 0.26, GREEN));
    }
    if (i) truss.push(rod(top(i, -1), top(i, 1), 0.3, GREEN));
    if (i && i < 7) truss.push(rod(top(i, i % 2 ? -1 : 1), top(i + 1, i % 2 ? 1 : -1), 0.18, GREEN));
  }

  // two pairs of towers over the piers either side of the boat lanes
  for (const x of [cx - 18, cx + 18]) {
    const inward = x < cx ? 1 : -1;
    for (const s of [-1, 1]) {
      const z = s * (edge + 1.25);
      for (const parts of [gate, lift]) parts.push(solid(block(3.8, 2.6, 4.2, x, -1.7, s * (edge + 0.4)), 0x4b463e));

      // gatehouse: coursed stone, slit windows, a corbelled head and a slate roof
      for (let k = 0; k < 10; k++) gate.push(solid(block(2.8, 1.24, 2.3, x, 0.22 + 1.24 * k, z), k % 2 ? 0x665d51 : 0x776d5f));
      for (const y of [deck + 2.6, deck + 5.6]) gate.push(solid(block(0.45, 1.3, 2.34, x, y, z), SLIT), solid(block(2.84, 1.3, 0.45, x, y, z), SLIT));
      gate.push(solid(block(3.2, 0.35, 2.5, x, deck + 0.2, z), 0x837969), solid(block(3.5, 0.9, 2.9, x, 12.45, z), 0x837969));
      gate.push(solid(new THREE.ConeGeometry(2.4, 3.4, 4).rotateY(Math.PI / 4).scale(1, 1, 0.85).translate(x, 14.6, z), SLATE));

      // lift bridge: braced steel legs, a sheave wheel on top, its counterweight and cables
      const h = deck + 17, bay = (h + 0.5) / 6;
      for (const dx of [-1.2, 1.2]) for (const dz of [-0.75, 0.75]) lift.push(rod([x + dx, -0.5, z + dz], [x + dx, h, z + dz], 0.28, GREY));
      for (let k = 0; k < 6; k++) {
        const y0 = k * bay - 0.5, y1 = y0 + bay, d = k % 2 ? 1.2 : -1.2;
        for (const dz of [-0.75, 0.75]) lift.push(rod([x - d, y0, z + dz], [x + d, y1, z + dz], 0.14, GREY), rod([x - 1.2, y1, z + dz], [x + 1.2, y1, z + dz], 0.16, GREY));
        for (const dx of [-1.2, 1.2]) lift.push(rod([x + dx, y1, z - 0.75], [x + dx, y1, z + 0.75], 0.16, GREY));
      }
      lift.push(solid(block(3, 0.5, 2, x, h + 0.25, z), GREY));
      lift.push(solid(new THREE.CylinderGeometry(1.15, 1.15, 0.4, 16).rotateX(Math.PI / 2).translate(x + inward * 0.6, h + 1.4, z), OXIDE));
      lift.push(solid(block(1.9, 2.8, 1.1, x, deck + 9, z), OXIDE));
      lift.push(rod([x - inward * 0.55, h + 1.4, z], [x - inward * 0.55, deck + 10.4, z], 0.12, SLATE));
      lift.push(rod([x + inward * 1.75, h + 1.4, z], [x + inward * 1.75, deck + 0.6, s * (edge + 0.15)], 0.12, SLATE));
    }
    // the lift towers are tied together high above the road
    lift.push(solid(block(0.8, 1.1, edge * 2 + 1, x, deck + 16.2, 0), GREY));
    lift.push(rod([x, deck + 13.6, -edge - 0.5], [x, deck + 13.6, edge + 0.5], 0.3, GREY));
    for (let k = 0; k < 8; k++) {
      const at = (j) => (edge + 0.5) * (j / 4 - 1);
      lift.push(rod([x, deck + (k % 2 ? 15.8 : 13.6), at(k)], [x, deck + (k % 2 ? 13.6 : 15.8), at(k + 1)], 0.16, GREY));
    }
  }

  for (const s of [-1, 1]) {
    // crenellated stone wall from tower to tower
    gate.push(solid(block(33.2, 1.5, 0.4, cx, deck + 0.45, s * (edge + 0.25)), 0x665d51));
    for (let x = cx - 15; x <= cx + 15; x += 3) gate.push(solid(block(1.3, 0.5, 0.45, x, deck + 1.45, s * (edge + 0.25)), 0x776d5f));
    // deep riveted plate girder with flanges and stiffeners
    plate.push(solid(beam((x) => rise(x) + 0.5, under, s * (edge + 0.24), 0.14), OXIDE));
    plate.push(solid(beam((x) => rise(x) + 0.64, (x) => rise(x) + 0.46, s * (edge + 0.28), 0.34), OXIDE));
    plate.push(solid(beam((x) => under(x) + 0.14, (x) => under(x) - 0.04, s * (edge + 0.28), 0.34), OXIDE));
    for (let x = cx - 38; x < cx + 39; x += 2.4) {
      const low = under(x), crown = rise(x) + 0.5;
      plate.push(solid(block(0.18, crown - low, 0.12, x, (low + crown) / 2, s * (edge + 0.36)), 0x38221d));
    }
  }
  return [truss, gate, lift, plate];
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
  buildPier(parent, shore);
  buildSeaWall(parent, { shore, half, jettyZ: lz });
  const jetty = new THREE.Mesh(new THREE.BoxGeometry(330, 3, 12), weathered(0x77736a));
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

/** Timber decking, piles, fenders and lamp ironwork over the plain pier slab built by the city. */
function buildPier(parent, shore) {
  const rng = mulberry32(31);
  const LENGTH = 340, TOP = 2;
  const timber = weathered(0xffffff, { roughness: 0.9 }), dark = weathered(0x3a2b1f), concrete = weathered(0x8a857a);
  const iron = std(0x23282c, { metalness: 0.65, roughness: 0.45 });
  const tones = [0x80684e, 0x6e5942, 0x8d765a, 0x5f4c3a, 0x776350].map((c) => new THREE.Color(c));
  const planks = [], beams = [];
  for (let x = shore; x < shore + LENGTH - 0.6; x += 0.75) {
    const cut = -5 + rng() * 10;
    for (const [z0, z1] of [[-13.6, cut], [cut + 0.05, 13.6]]) {
      planks.push([matrix(x + 0.36, TOP - 0.04, (z0 + z1) / 2, 0.68, 0.08 + rng() * 0.02, z1 - z0), tones[Math.floor(rng() * tones.length)]]);
    }
  }
  const unit = unitBox();
  instances(parent, unit, timber, planks, false);
  beams.push([matrix(shore + LENGTH / 2, TOP - 0.05, 0, LENGTH, 0.06, 27.2)]); // shows dark between the planks
  for (const s of [-1, 1]) {
    // edge beam, kerb and a rubbing strake down each side
    beams.push([matrix(shore + LENGTH / 2, 1.45, s * 14.05, LENGTH, 0.65, 0.4)]);
    beams.push([matrix(shore + LENGTH / 2, TOP + 0.05, s * 13.75, LENGTH, 0.3, 0.3)]);
    beams.push([matrix(shore + LENGTH / 2, 0.35, s * 14.05, LENGTH, 0.35, 0.25)]);
  }
  beams.push([matrix(shore + LENGTH + 0.1, 0.6, 0, 0.4, 1.5, 28.4)]);
  instances(parent, unit, dark, beams);

  const piles = [], caps = [], fenders = [], bollards = [];
  for (let x = shore + 8; x < shore + LENGTH; x += 8) {
    for (const z of [-13.6, -5, 5, 13.6]) piles.push([matrix(x, -4, z)]);
    caps.push([matrix(x, -0.45, 0, 1, 0.55, 29)]);
    for (const s of [-1, 1]) fenders.push([matrix(x, -1.1, s * 14.35, 0.45, 2.9, 0.4)]);
    if ((x - shore) % 16 === 8) for (const s of [-1, 1]) bollards.push([matrix(x, TOP, s * 13)]);
  }
  instances(parent, new THREE.CylinderGeometry(0.42, 0.5, 4.2, 10).translate(0, 2.1, 0), concrete, piles);
  instances(parent, unit, concrete, caps);
  instances(parent, unit, dark, fenders, false);
  instances(parent, mergeGeometries([
    new THREE.CylinderGeometry(0.2, 0.28, 0.6, 10).translate(0, 0.3, 0),
    new THREE.CylinderGeometry(0.34, 0.3, 0.18, 10).translate(0, 0.66, 0),
  ]), iron, bollards);

  // lamp standards around the city's poles and globes: column, collar, cage, cap and finial
  const post = [
    new THREE.CylinderGeometry(0.5, 0.62, 0.5, 8).translate(0, 0.25, 0),
    new THREE.CylinderGeometry(0.19, 0.34, 2.9, 8).translate(0, 1.9, 0),
    new THREE.CylinderGeometry(0.42, 0.2, 0.35, 8).translate(0, 3.25, 0),
    new THREE.TorusGeometry(0.83, 0.045, 4, 16).rotateX(Math.PI / 2).translate(0, 4, 0),
    new THREE.ConeGeometry(1.05, 0.55, 8).translate(0, 4.93, 0),
    new THREE.SphereGeometry(0.14, 8, 6).translate(0, 5.3, 0),
    block(1.5, 0.09, 0.09, 0, 2.7, 0),
  ];
  for (let k = 0; k < 4; k++) {
    post.push(new THREE.TorusGeometry(0.83, 0.03, 4, 12, Math.PI).rotateZ(-Math.PI / 2).rotateY((k * Math.PI) / 2).translate(0, 4, 0));
  }
  const stands = [];
  for (let x = shore + 20; x < shore + LENGTH; x += 30) for (const s of [-1, 1]) stands.push([matrix(x, TOP, s * 12)]);
  instances(parent, mergeGeometries(post), iron, stands);

  // A-frames and an axle to hold up the city's big wheel
  const hub = shore + LENGTH - 60, legs = [];
  for (const dx of [-3.2, 3.2]) {
    for (const z of [-13, 13]) {
      legs.push(new THREE.CylinderGeometry(0.55, 0.85, Math.hypot(42, z), 10).rotateX(Math.atan2(-z, 42)).translate(hub + dx, TOP + 21, z / 2));
      legs.push(block(2, 0.9, 2.6, hub + dx, TOP + 0.45, z));
    }
    legs.push(block(0.5, 0.5, 14, hub + dx, TOP + 20, 0));
  }
  legs.push(new THREE.CylinderGeometry(1.3, 1.3, 8, 14).rotateZ(Math.PI / 2).translate(hub, 44, 0));
  instances(parent, mergeGeometries(legs), std(0xc9cfd4, { metalness: 0.5, roughness: 0.45 }), [[new THREE.Matrix4()]]);
}

/** Coping, buttresses, hand rail, promenade paving and rock armour along the sea wall. */
function buildSeaWall(parent, { shore, half, jettyZ }) {
  const rng = mulberry32(47);
  const stone = weathered(0xaaa394), face = weathered(0x7c776c), rock = weathered(0x625f59, { flatShading: true });
  const iron = std(0x2a3034, { metalness: 0.65, roughness: 0.45 });
  const copings = [], buttresses = [], posts = [], rails = [], paving = [], rocks = [];
  const clear = (z) => Math.abs(z) > 17 && Math.abs(z - jettyZ) > 9;
  for (let z = -half - 600; z < half + 600; z += 4) {
    if (!clear(z)) continue;
    copings.push([matrix(shore, 1.72, z, 6.5, 0.24, 3.94)]);
    posts.push([matrix(shore + 2.8, 1.96, z, 0.12, 1.05, 0.12)]);
    for (const y of [2.5, 2.95]) rails.push([matrix(shore + 2.8, y, z, 0.07, 0.07, 4)]);
    for (const s of [-1, 1]) buttresses.push([matrix(shore + s * 3.15, -1.6, z, 0.45, 3.32, 0.9)]);
    for (let k = 0; k < 4; k++) paving.push([matrix(shore - 4.6 - k * 2.4, -0.4, z, 2.32, 0.2 + rng() * 0.012, 3.92)]);
  }
  for (let z = -half - 600; z < half + 600; z += 2.2) {
    if (!clear(z)) continue;
    for (let k = 0; k < 2; k++) {
      const r = 0.75 + rng() * 0.95;
      rocks.push([matrix(shore + 3.6 + k * 1.3 + rng() * 0.8, -1.05 - k * 0.3, z + rng(), r, r * 0.7, r * 1.1, rng() * 6)]);
    }
  }
  // boulders heaped along the foot of the lighthouse jetty
  for (let x = shore + 6; x < shore + 325; x += 1.8) {
    for (const s of [-1, 1]) {
      const r = 0.8 + rng() * 0.9;
      rocks.push([matrix(x, -1, jettyZ + s * (6.4 + rng()), r * 1.1, r * 0.75, r, rng() * 6)]);
    }
  }
  const unit = unitBox();
  instances(parent, unit, stone, copings);
  instances(parent, unit, face, buttresses, false);
  instances(parent, unit, iron, posts, false);
  instances(parent, unit, iron, rails, false);
  instances(parent, unit, face, paving, false);
  instances(parent, new THREE.IcosahedronGeometry(1, 0), rock, rocks, false);
}

/** Foam: two arms spreading in a V from the bow, ripples between them and churned water astern. */
function wakeMaterial() {
  const time = { value: 0 };
  const material = new THREE.MeshLambertMaterial({ color: 0x8fa0a6, transparent: true, depthWrite: false });
  material.onBeforeRender = () => { time.value = (performance.now() / 1000) % 3600; };
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = time;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vWake;\nvarying vec2 vFoam;')
      .replace('#include <project_vertex>', `#include <project_vertex>
vWake = position.xz;
vFoam = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xz;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
uniform float uTime;
varying vec2 vWake;
varying vec2 vFoam;
float foamNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  vec4 h = fract(sin(mod(vec4(0.0, 1.0, 57.0, 58.0) + dot(i, vec2(1.0, 57.0)), 289.0)) * 4375.85);
  return mix(mix(h.x, h.y, f.x), mix(h.z, h.w, f.x), f.y);
}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
{
  float s = 8.0 - vWake.y, x = abs(vWake.x);
  float n = 0.5 * foamNoise(vFoam * 1.8 + uTime * 0.7) + 0.5 * foamNoise(vFoam * 4.5 - uTime * 1.3);
  float arm = 0.5 + s * 0.27 + (n - 0.5) * (0.6 + s * 0.04);
  float crest = exp(-pow((x - arm) / (0.35 + s * 0.035), 2.0)) * smoothstep(0.0, 2.0, s) * (1.0 - smoothstep(10.0, 46.0, s));
  float astern = max(s - 16.0, 0.0);
  float wash = (1.0 - smoothstep(1.2 + astern * 0.05, 3.0 + astern * 0.11, x)) * smoothstep(14.5, 17.5, s) * exp(-astern / 14.0) * (1.0 - smoothstep(56.0, 79.0, s));
  float ripple = pow(0.5 + 0.5 * sin((s - x * 1.7) * 1.25 - uTime * 4.0), 5.0) * (1.0 - smoothstep(arm - 1.5, arm, x)) * smoothstep(8.0, 18.0, s) * exp(-s / 28.0);
  diffuseColor.a = clamp((crest * 0.9 + wash * 0.8 + ripple * 0.3) * smoothstep(0.34, 0.74, n), 0.0, 0.36);
}`);
  };
  return material;
}

// The barge and the container ship get their own fittings over the plain hulls from boats.js.
const BARGE = { cols: [-2.02, -0.68, 0.68, 2.02], width: 1.24, rows: [-2, 2.65], length: 4.4, tiers: 2, beam: 5.8, lower: 1.15, funnel: [-8.1, 0.28, 2.9] };
const SHIP = { cols: [-2.1, -0.7, 0.7, 2.1], width: 1.3, rows: [-2.6, 1.35, 5.3], length: 3.75, tiers: 3, beam: 6.5, lower: 2.6, funnel: [-8.35, 0.55, 5] };

/** A shipping container lying fore and aft: corrugated walls inside a darker frame, a roof if on top. */
function container(hex, x, y, z, w, h, l, topmost) {
  const parts = [], dim = new THREE.Color(hex).multiplyScalar(0.8).getHex(), frame = new THREE.Color(hex).multiplyScalar(0.55).getHex();
  const n = 2 * Math.round(l / 0.6);
  for (let i = 0; i < n; i++) {
    const z0 = z - l / 2 + (i * l) / n, z1 = z0 + l / n, d0 = (i % 2) * 0.08, d1 = 0.08 - d0, tone = i % 2 ? dim : hex;
    for (const s of [-1, 1]) {
      const a = x + s * (w / 2 - d0), b = x + s * (w / 2 - d1);
      parts.push(quad(tone, [s, 0, 0], [a, y, z0], [b, y, z1], [b, y + h, z1], [a, y + h, z0]));
    }
    if (topmost) parts.push(quad(tone, [0, 1, 0], [x - w / 2, y + h - d0, z0], [x + w / 2, y + h - d0, z0], [x + w / 2, y + h - d1, z1], [x - w / 2, y + h - d1, z1]));
  }
  for (const e of [-1, 1]) {
    const end = z + (e * l) / 2;
    parts.push(quad(dim, [0, 0, e], [x - w / 2, y, end], [x + w / 2, y, end], [x + w / 2, y + h, end], [x - w / 2, y + h, end]));
    parts.push(solid(block(w, 0.09, 0.09, x, y + h, end), frame), solid(block(0.09, 0.09, l, x + (e * w) / 2, y + h, z), frame));
    for (const s of [-1, 1]) parts.push(solid(block(0.09, h, 0.09, x + (s * w) / 2, y + h / 2, end), frame));
  }
  return parts;
}

/** Hull cross-sections { z, w: half width at deck, h: deck height, keel: half width below }, stern first. */
function sectionsOf(hull) {
  const p = hull.attributes.position, found = new Map();
  for (let i = 0; i < p.count; i++) {
    const z = p.getZ(i), x = Math.abs(p.getX(i)), y = p.getY(i);
    if (!found.has(z)) found.set(z, { z, w: 0, h: 0, keel: 0 });
    const section = found.get(z);
    if (y > 0) { section.w = x; section.h = y; } else section.keel = x;
  }
  return [...found.values()].sort((a, b) => a.z - b.z);
}

/** Deck plating, waterline paint and a two-bar guard rail, all following the hull. */
function hullFittings(plan) {
  const parts = [], PLATE = 0x4b5052, RAIL = 0x9a9d9c;
  const bands = [[-0.2, 0.34, 0x5c231e], [0.34, 0.47, 0xb4b0a5]];
  const flank = (c, y) => c.keel + ((c.w - c.keel) * (y + 0.5)) / (c.h + 0.5) + 0.07;
  for (let i = 0; i < plan.length - 1; i++) {
    const a = plan[i], b = plan[i + 1], wa = Math.max(0, a.w - 0.22), wb = Math.max(0, b.w - 0.22);
    parts.push(quad(PLATE, [0, 1, 0], [-wa, a.h + 0.03, a.z], [wa, a.h + 0.03, a.z], [wb, b.h + 0.03, b.z], [-wb, b.h + 0.03, b.z]));
    for (const s of [-1, 1]) {
      for (const [y0, y1, hex] of bands) parts.push(quad(hex, [s, 0, 0], [s * flank(a, y0), y0, a.z], [s * flank(b, y0), y0, b.z], [s * flank(b, y1), y1, b.z], [s * flank(a, y1), y1, a.z]));
      const at = (t, up) => [s * (a.w + (b.w - a.w) * t - 0.1), a.h + (b.h - a.h) * t + up, a.z + (b.z - a.z) * t];
      for (const up of [0.45, 0.85]) parts.push(rod(at(0, up), at(1, up), 0.06, RAIL));
      const posts = Math.max(1, Math.round((b.z - a.z) / 1.6));
      for (let k = 0; k < posts; k++) parts.push(rod(at(k / posts, 0), at(k / posts, 0.85), 0.07, RAIL));
    }
  }
  for (const [c, out] of [[plan[0], -1], [plan[plan.length - 1], 1]]) {
    const z = c.z + out * 0.04;
    for (const [y0, y1, hex] of bands) parts.push(quad(hex, [0, 0, out], [-flank(c, y0), y0, z], [flank(c, y0), y0, z], [flank(c, y1), y1, z], [-flank(c, y1), y1, z]));
    for (const up of [0.45, 0.85]) parts.push(rod([0.1 - c.w, c.h + up, c.z], [c.w - 0.1, c.h + up, c.z], 0.06, RAIL));
  }
  return parts;
}

/** Accommodation with portholes, a glazed wheelhouse on a winged bridge deck, mast and funnel. */
function bridgeHouse(deck, { beam, lower, funnel: [fz, radius, tall] }) {
  const parts = [], WHITE = 0xc9c6bb, GLASS = 0x14232f, STEEL = 0x6d7479, DARK = 0x222529;
  const add = (hex, w, h, d, x, y, z) => parts.push(solid(block(w, h, d, x, y, z), hex));
  const z = -6.4, w = beam * 0.72, floor = deck + lower;
  add(WHITE, w, lower, 2.6, 0, deck + lower / 2, z);
  for (let y = deck + 0.65; y < floor - 0.2; y += 1.15) {
    for (let k = -2; k <= 2; k++) add(GLASS, 0.3, 0.34, 2.64, k * w * 0.19, y, z);
    for (const dz of [-0.65, 0.65]) add(GLASS, w + 0.04, 0.34, 0.34, 0, y, z + dz);
  }
  add(STEEL, beam, 0.12, 2.3, 0, floor + 0.06, z);
  for (const s of [-1, 1]) add(WHITE, 0.1, 0.55, 2.3, (s * beam) / 2, floor + 0.39, z); // wing screens
  const cab = beam * 0.6;
  add(WHITE, cab, 0.35, 2, 0, floor + 0.29, z);
  add(GLASS, cab - 0.04, 0.52, 1.96, 0, floor + 0.72, z);
  add(WHITE, cab, 0.14, 2, 0, floor + 1.05, z);
  add(STEEL, cab + 0.4, 0.1, 2.4, 0, floor + 1.17, z);
  for (let k = 0; k <= 5; k++) for (const e of [-1, 1]) add(WHITE, 0.09, 0.52, 0.06, cab * (k / 5 - 0.5), floor + 0.72, z + e * 0.99);
  add(STEEL, 0.1, 0.65, 0.1, 0, floor + 1.55, z);
  add(WHITE, 1.3, 0.09, 0.2, 0, floor + 1.8, z); // radar
  for (const [r, h, y, hex] of [[radius, tall, deck + tall / 2, DARK], [radius * 1.08, tall * 0.16, deck + tall * 0.76, 0x8c3a2e]]) {
    parts.push(solid(new THREE.CylinderGeometry(r * 0.92, r, h, 12).translate(0, y, fz), hex));
  }
  return parts;
}

/** Everything on top of a cargo hull, merged into the one mesh boats.js would have drawn. */
function cargoFittings(hull, layout) {
  const plan = sectionsOf(hull), deck = plan[1].h;
  const tones = [0x7a4a3c, 0x3f5566, 0x5b6350, 0x83878a, 0x8a7350, 0x6d403d, 0xa19d92];
  const parts = [...hullFittings(plan), ...bridgeHouse(deck, layout)];
  layout.rows.forEach((z, row) => layout.cols.forEach((x, col) => {
    const high = 1 + ((row * 3 + col * 2 + 1) % layout.tiers);
    for (let k = 0; k < high; k++) {
      parts.push(...container(tones[(row * 5 + col * 2 + k * 3) % tones.length], x, deck + 0.05 + k * 1.17, z, layout.width, 1.14, layout.length, k === high - 1));
    }
  }));
  const bow = plan[plan.length - 2];
  parts.push(solid(new THREE.CylinderGeometry(0.28, 0.28, 1.5, 10).rotateZ(Math.PI / 2).translate(0, bow.h + 0.35, bow.z - 0.6), 0x222529)); // winch
  parts.push(rod([0, bow.h, bow.z], [0, bow.h + 1.9, bow.z], 0.12, 0x6d7479)); // foremast
  return mergeGeometries(parts, false);
}

/** Boats cruising up and down the sea and the river. */
export class Boats {
  constructor(parent, { shore, riverX, half }) {
    const rng = mulberry32(12);
    const types = boatTypes();
    const paint = [0xf0efe9, 0x9c3128, 0x24507f, 0xd9a43a, 0x1f2d3f, 0x2f6b55].map((c) => new THREE.Color(c));
    const workaday = [0x1f2d3f, 0x642e28, 0x2c463c, 0x34383e, 0x2b4257].map((c) => new THREE.Color(c));
    for (const [type, layout] of [[types.river[1], BARGE], [types.sea[2], SHIP]]) {
      Object.assign(type, { fittings: cargoFittings(type.hull, layout), cargo: true });
    }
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
    // the foam runs from the bow, at z = 8, back 80 metres
    this.wake = new THREE.InstancedMesh(new THREE.PlaneGeometry(48, 80).rotateX(-Math.PI / 2).translate(0, 0, -32), wakeMaterial(), this.boats.length);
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
      const colours = type.cargo ? workaday : paint;
      members.forEach(({ i }, k) => meshes[0].setColorAt(k, colours[(i * 7) % colours.length]));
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
