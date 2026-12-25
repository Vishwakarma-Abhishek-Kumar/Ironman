import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

// River launch and barge; yacht, ferry and container ship at sea. Modelled in code, facing +Z.

const PI = Math.PI;
const merge = (list) => mergeGeometries(list.map((g) => (g.index ? g.toNonIndexed() : g)), false);
const box = (w, h, d, x = 0, y = 0, z = 0) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
const round = (w, h, d, r, x = 0, y = 0, z = 0) => new RoundedBoxGeometry(w, h, d, 1, r).translate(x, y, z);

/** Extrudes a side silhouette (z forward, y up) across a vehicle's width with rounded edges. */
function profile(points, width, bevel) {
  const shape = new THREE.Shape();
  points.forEach(([z, y, cz, cy], i) => {
    if (i === 0) shape.moveTo(z, y);
    else if (cz !== undefined) shape.quadraticCurveTo(cz, cy, z, y);
    else shape.lineTo(z, y);
  });
  const g = new THREE.ExtrudeGeometry(shape, { depth: width - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 1, curveSegments: 3 });
  g.translate(0, 0, -(width - bevel * 2) / 2);
  return g.rotateY(-PI / 2); // shape x becomes +z (forward)
}

// ------------------------------------------------------------------
// Boats
// ------------------------------------------------------------------
/** A hull lofted through cross-sections [z, half width at deck, deck height]. */
function hull(sections, keel = 0.55) {
  const points = sections.map(([z, w, h]) => [[-w, h, z], [-w * keel, -0.5, z], [w * keel, -0.5, z], [w, h, z]]);
  const v = [];
  const quad = (a, b, c, d) => v.push(...a, ...b, ...c, ...a, ...c, ...d);
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i], b = points[i + 1];
    for (let k = 0; k < 4; k++) quad(a[k], b[k], b[(k + 1) % 4], a[(k + 1) % 4]);
  }
  for (const end of [points[0], points[points.length - 1]]) quad(...end);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((v.length / 3) * 2), 2));
  g.computeVertexNormals();
  return g;
}

const tint = (g, hex) => {
  const geo = g.index ? g.toNonIndexed() : g;
  const c = new THREE.Color(hex), n = geo.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(a, i * 3);
  geo.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return geo;
};
const WHITE = 0xeceae4, GLASS = 0x14232f, DECK = 0x9a7650, STEEL = 0x8b9299, DARK = 0x23262b, RED = 0xa4332a;

/** Guard rail round the deck between two ends. */
function rail(w, y, z0, z1) {
  const parts = [];
  for (const s of [-1, 1]) {
    parts.push(box(0.07, 0.07, z1 - z0, s * w, y + 0.7, (z0 + z1) / 2));
    for (let z = z0; z <= z1; z += 2) parts.push(box(0.07, 0.7, 0.07, s * w, y + 0.35, z));
  }
  parts.push(box(w * 2, 0.07, 0.07, 0, y + 0.7, z0));
  return parts.map((p) => tint(p, STEEL));
}

/** A white deckhouse with a band of windows and an overhanging roof. */
const house = (w, h, d, y, z) => [
  tint(round(w, h, d, 0.25, 0, y + h / 2, z), WHITE),
  tint(box(w + 0.04, h * 0.34, d * 0.86, 0, y + h * 0.62, z), GLASS),
  tint(box(w * 0.86, h * 0.34, d + 0.04, 0, y + h * 0.62, z), GLASS),
  tint(box(w + 0.25, 0.14, d + 0.35, 0, y + h + 0.05, z), STEEL),
];

/** River craft stay under 4.2 high and 3.4 wide so they pass beneath the bridges. */
export function boatTypes() {
  const launch = {
    hull: hull([[-8, 2.5, 1.2], [-3, 2.9, 1.15], [3, 2.7, 1.2], [6.5, 1.6, 1.4], [8.8, 0.08, 1.6]]),
    fittings: [
      tint(box(4.4, 0.08, 9.5, 0, 1.23, -2.8), DECK), ...house(3.6, 1.5, 6, 1.25, -1.5), ...rail(2.45, 1.2, -8, -4),
      tint(box(0.09, 1.2, 0.09, 0, 3.4, -0.5), STEEL), tint(box(0.5, 0.3, 0.04, 0, 3.8, -0.75), RED),
      tint(box(0.12, 0.5, 1.4, 0, 1.6, 6), STEEL),
    ],
  };
  const barge = {
    hull: hull([[-9, 3, 1.1], [-7, 3.2, 1.1], [6, 3.2, 1.1], [8.2, 2.4, 1.15], [9, 1.4, 1.2]], 0.8),
    fittings: [
      ...[0, 1, 2, 3].flatMap((i) => [-1.3, 1.3].map((x, k) => tint(round(2.3, 1.2 + ((i + k) % 2) * 0.5, 2.6, 0.1, x, 1.75 + ((i + k) % 2) * 0.25, -2 + i * 2.8),
        [0x2f6d8a, 0xb4642f, 0x4c7a4a, RED][(i + k * 2) % 4]))),
      ...house(3, 1.8, 2.6, 1.15, -6.4), ...rail(3, 1.1, -9, -8),
      tint(new THREE.CylinderGeometry(0.22, 0.26, 1.2, 8).translate(0.9, 3.4, -7), DARK),
    ],
  };
  const yacht = {
    hull: hull([[-8.5, 2.6, 1.3], [-2, 3.1, 1.35], [3, 2.6, 1.6], [7, 1.2, 1.9], [9.4, 0.05, 2.2]], 0.45),
    fittings: [
      tint(box(4.6, 0.08, 9, 0, 1.38, -3.4), DECK),
      tint(profile([[-3.6, 1.4], [4.2, 1.6], [1.4, 3.0, 2.8, 2.7], [-3.0, 3.05], [-3.6, 1.4]], 4, 0.3), WHITE),
      tint(box(4.04, 0.5, 4.6, 0, 2.4, -0.4), GLASS),
      tint(profile([[-2.6, 3.0], [0.8, 3.0], [-0.6, 4.1, 0.2, 3.9], [-2.2, 4.1], [-2.6, 3.0]], 2.8, 0.2), WHITE),
      tint(box(2.85, 0.35, 1.7, 0, 3.55, -1.1), GLASS),
      tint(box(0.08, 1.4, 0.08, 0, 4.8, -2), STEEL), ...rail(2.5, 1.35, -8.5, -4.5), ...rail(1.3, 1.85, 5, 7),
    ],
  };
  const ferry = {
    hull: hull([[-9, 3, 1.6], [-6, 3.4, 1.6], [5, 3.4, 1.6], [7.8, 2.2, 1.8], [9.2, 0.4, 2]], 0.7),
    fittings: [
      ...house(6.2, 2.2, 13, 1.65, -1), ...house(5.2, 1.9, 10, 3.95, -1.6), ...house(3.6, 1.5, 3, 5.95, 2),
      tint(box(6.9, 0.35, 16, 0, 1.1, -0.5), RED),
      ...[-3.6, -1].flatMap((z) => [tint(new THREE.CylinderGeometry(0.7, 0.85, 2.2, 12).translate(0, 7, z), RED), tint(new THREE.CylinderGeometry(0.72, 0.72, 0.4, 12).translate(0, 8.2, z), DARK)]),
      ...rail(3.3, 1.6, -9, -7.8), ...rail(2.9, 5.95, -6.4, -1),
      tint(box(0.1, 2, 0.1, 0, 8.4, 2), STEEL),
    ],
  };
  const stacks = [];
  for (let i = 0; i < 4; i++) for (const x of [-2.2, 0, 2.2]) {
    const n = 1 + ((i * 3 + Math.round(x) + 5) % 3);
    for (let k = 0; k < n; k++) {
      stacks.push(tint(box(2.05, 1.2, 2.9, x, 2.2 + k * 1.24, -2.6 + i * 3.05), [0x2f6d8a, RED, 0xc98d2a, 0x4c7a4a, 0x6b7077][(i * 2 + k + Math.round(x) + 7) % 5]));
    }
  }
  const cargo = {
    hull: hull([[-9, 3.1, 1.6], [-7, 3.4, 1.55], [6, 3.4, 1.55], [8.3, 2.3, 2], [9.4, 0.5, 2.4]], 0.75),
    fittings: [
      ...stacks, ...house(5, 2.4, 2.8, 1.6, -6.6), ...house(6.4, 1.2, 2, 4.05, -6.3),
      tint(new THREE.CylinderGeometry(0.55, 0.7, 2, 10).translate(0, 6.3, -7.6), DARK),
      tint(box(6.9, 0.4, 16.5, 0, 0.05, -0.8), RED),
      tint(box(0.12, 2.4, 0.12, 0, 3.6, 8), STEEL),
    ],
  };
  const done = (b) => ({ hull: b.hull, fittings: merge(b.fittings) });
  return { river: [done(launch), done(barge)], sea: [done(yacht), done(ferry), done(cargo)] };
}

// ------------------------------------------------------------------
// Wake
// ------------------------------------------------------------------
const wakeTime = { value: 0 };

/**
 * For the flat instanced quad each boat trails (48 x 80, bow at z = 8): the dark water under the
 * hull, white water at the bow, and a tapering V of foam, dense and narrow at the stern, that breaks
 * into flecks and thin crests as it spreads.
 */
export function foamWakeMaterial() {
  const material = new THREE.MeshLambertMaterial({ transparent: true, depthWrite: false });
  material.onBeforeRender = () => { wakeTime.value = (performance.now() / 1000) % 3600; };
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = wakeTime;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vWake;\nvarying vec2 vFoam;\nvarying float vLean;')
      .replace('#include <project_vertex>', `#include <project_vertex>
vWake = vec2(position.x, 8.0 - position.z); // metres across, and astern of the bow
vFoam = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xz;
// which side of the boat the eye is on
vec3 toEye = cameraPosition - (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
vLean = sign(instanceMatrix[0][0]) * toEye.x / max(length(toEye), 1.0);`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
uniform float uTime;
varying vec2 vWake;
varying vec2 vFoam;
varying float vLean;
float foamNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  vec4 h = fract(sin(mod(vec4(0.0, 1.0, 57.0, 58.0) + dot(i, vec2(1.0, 57.0)), 289.0)) * 4375.85);
  return mix(mix(h.x, h.y, f.x), mix(h.z, h.w, f.x), f.y);
}
// a soft line of foam: 1 on the line, gone about two widths either side
float foamLine(float off, float width) {
  float t = off / width;
  return exp(-t * t);
}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
{
  float s = vWake.y, x = abs(vWake.x);
  float span = length(fwidth(vFoam));
  if (s > 72.0 || x > 6.0 + max(s - 12.0, 0.0) * 0.33) discard;
  // texture that stays on the water as the boat moves on: small flecks, gathered into looser clumps
  float flecks = mix(foamNoise(vec2(dot(vFoam, vec2(3.0, 0.9)), dot(vFoam, vec2(-1.1, 1.5))) + uTime * vec2(0.4, -0.6)), 0.5, smoothstep(0.2, 0.6, span));
  float clumps = mix(foamNoise(vec2(dot(vFoam, vec2(1.1, -0.4)), dot(vFoam, vec2(0.5, 0.65))) - uTime * vec2(0.2, 0.3)), 0.5, smoothstep(0.6, 1.8, span));
  float sway = foamNoise(vec2(s * 0.3 - uTime * 0.6, vWake.x > 0.0 ? 3.5 : 9.5)) - 0.5;
  float grain = 0.62 * flecks + 0.38 * clumps;
  float beam = 3.3 * smoothstep(-2.5, 5.0, s); // half width of the hull, pointed at the bow

  // the V: its arms hug the hull, then open out astern of the stern
  float run = max(s - 15.5, 0.0);
  float arm = beam + 0.3 + run * 0.27 + sway * min(run * 0.06, 1.3);
  float fade = 1.0 - smoothstep(46.0, 70.0, s);
  // the propeller's wash between them: dense and narrow at the stern, then thinning into flecks
  float wide = 2.3 + run * 0.13 + sway * min(run * 0.1, 1.2);
  float astern = smoothstep(14.5, 17.5, s) * fade;
  float core = (1.0 - smoothstep(wide * 0.25, wide * 1.45, x)) * astern * exp(-run / 16.0);
  float strew = 0.3 * (1.0 - smoothstep(arm * 0.3, arm, x)) * astern * exp(-run / 22.0);
  // paler water where the air is still rising, spreading wider than the foam
  float slick = 0.3 * (1.0 - smoothstep(wide * 0.5, wide * 2.2, x)) * astern * exp(-run / 34.0);

  // the arms themselves: thin broken crests with a dark trough inside each
  float thick = 0.36 + run * 0.011;
  float dies = smoothstep(0.0, 3.0, s) * fade * exp(-run / 48.0);
  float dash = mix(smoothstep(-0.5, 0.8, sin((s - x * 1.6) * 1.5 + sway * 6.0)), 0.55, smoothstep(0.4, 1.5, span));
  float crest = foamLine(x - arm, thick) * dies * (0.4 + 0.6 * dash);
  float trough = foamLine(x - arm + thick * 2.2, thick * 1.5) * dies;
  // faint waves crossing between the arms, which travel with the boat
  float swell = sin((s + x * x * 0.03) * 0.95) * smoothstep(18.0, 24.0, s) * (1.0 - smoothstep(34.0, 66.0, s)) * (1.0 - smoothstep(arm * 0.6, arm, x));
  // white water thrown off the bow and sliding down the hull
  float side = foamLine(x - beam - 0.3 - sway * 0.4, 0.35) * smoothstep(-1.5, 0.5, s) * (1.0 - smoothstep(8.0, 18.0, s));

  // the thinner the foam is, the less of the noise comes through: a sheet breaks into ever smaller
  // flecks. Too far off to tell them apart, it is an even, faint tone instead.
  float dense = max(max(core, crest * 0.95), max(strew, side * 0.8));
  float edge = mix(0.76, 0.24, dense);
  float broken = mix(smoothstep(edge - 0.13, edge + 0.17, grain), dense, smoothstep(0.25, 0.8, span));
  float foam = broken * smoothstep(0.0, 0.25, dense) * (0.3 + 0.45 * dense) * (0.6 + 0.8 * flecks);
  foam = clamp(foam + 0.22 * dense * dense + 0.14 * crest, 0.0, 0.76);
  // the hull's shadow and mirror image, leaning towards the eye
  float under = (1.0 - smoothstep(beam * 0.6, beam + 2.4, abs(vWake.x - vLean * 2.2))) * smoothstep(0.0, 3.0, s) * (1.0 - smoothstep(15.0, 22.0, s));
  // laid one over another: dark water, aerated water, foam
  float dark = max(0.5 * under, 0.22 * trough + 0.14 * max(-swell, 0.0));
  float pale = max(slick, 0.1 * max(swell, 0.0));
  float water = pale + dark * (1.0 - pale);
  vec3 tone = mix(vec3(0.004, 0.012, 0.022), vec3(0.05, 0.14, 0.23), pale / max(water, 0.001));
  float alpha = foam + water * (1.0 - foam);
  if (alpha < 0.012) discard;
  // the foam is bluer than white so that it stays white under the warm sun
  diffuseColor.rgb = mix(tone, vec3(0.4, 0.52, 0.66), foam / alpha);
  diffuseColor.a = alpha;
}`);
  };
  return material;
}
