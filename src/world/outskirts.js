import * as THREE from 'three';
import { mergeGeometries, mergeVertices, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32 } from '../core/util.js';
import { matrix } from './districts.js';
import { Sink, building, house as cottage } from './buildings.js';
import { treeKit, speciesOf } from './vegetation.js';
import { carKit } from './vehicles.js';
import { FILM_SUN } from './sky.js';
import { Hill, HillShape, House, ROOF_GLSL, SIDES } from './hills.js';

// The world beyond the designed city. It is laid out in square chunks, each generated from its
// position alone, so flying away and coming back finds the same streets. Chunks are built as
// the player approaches and thrown away behind them, which is what makes the world endless.

const RADIUS = 2200;        // chunks closer than this exist; the fog hides the rest
const DETAIL = 500;         // rooftop plant and shopfronts appear within this distance
const TRIM = 900;           // and parapets within this one
const PER_FRAME = 1;        // new chunks per frame, so flying never stalls
const SPECKS = 500;         // beyond this a street tree is a few pixels: plainer still
const WOOD_NEAR = 600;      // full woods within this distance, a third as many beyond
const ROOFS = 1300;         // houses on the hills
const SEAFRONT = 1248;      // the dressing of the far shore repeats after this many metres

// How far off (metres, height included) each piece of street furniture is still drawn.
const SEE = { car: 75, box: 260, leaf: 70, tree: 220, post: 230, wire: 150 };
const BUMP = 30;            // and how near it must be to be walked into
const EDGES = [[0, 1], [1, 0], [0, -1], [-1, 0]]; // the four kerbs of a block, by outward normal
const WIRES = [[-0.8, 9.06], [0.8, 9.06], [0, 8.46]]; // [across the street, height]
const PARKED = { town: 0.42, towers: 0.42, old: 0.36, country: 0.04 }; // chance a parking space is taken
// which way the sun of the clear day lies on the map, for the far walls
const SUN_FLAT = new THREE.Vector2(FILM_SUN[0], FILM_SUN[2]).normalize();

const color = (hex) => new THREE.Color(hex);

// the terraces of the unit hill: [how far out each cliff stands, how high it climbs], on the old dome
const TIERS = [[0.96, 0.24], [0.88, 0.47], [0.76, 0.65], [0.58, 0.81], [0.4, 0.915]];

/** Smooth 0..1 bumps, for clearings in the woods. */
const bumps = (x, z) => 0.5 + 0.25 * (Math.sin(x * 5.3 + z * 2.1) * Math.cos(z * 4.7 - x * 1.3)
  + Math.sin(x * 11.9 - z * 7.3) * 0.6 + Math.cos(z * 13.7 + x * 9.1) * 0.4);

// The top edge of cliff k at angle a, and its foot. Both wander, always inwards of the dome.
const lip = (k, a) => TIERS[k][0] * (0.93 + 0.045 * Math.sin(a * 3 + k * 2.4) + 0.025 * Math.sin(a * 7 - k * 1.7));
const lipY = (k, a) => TIERS[k][1] - (TIERS[k][1] - (k ? TIERS[k - 1][1] : 0)) * 0.2 * (1 + Math.sin(a * 2 + k * 3.1));
const foot = (k, a) => Math.min(lip(k, a) + 0.07, k ? lip(k - 1, a) - 0.01 : 0.99);
const below = (k, a) => (k ? lipY(k - 1, a) + 0.015 : 0); // height of the ground at that foot
/** Where scrub has taken a cliff over, so the rock shows as outcrops and not as unbroken walls. */
const grown = (k, a) => Math.sin(a * 3 + k * 1.9) + Math.sin(a * 5 - k * 0.7) > 0.45;
/** [radius, height] of the face of cliff k, t of the way up it, through the ledge of rock half way. */
function face(k, a, t) {
  const low = [foot(k, a), below(k, a)], top = [lip(k, a), lipY(k, a)];
  const mid = [Math.min(foot(k, a), lip(k, a) + 0.03 + 0.028 * Math.sin(a * 13 + k * 2)), below(k, a) + (lipY(k, a) - below(k, a)) * (0.5 + 0.28 * Math.sin(a * 9 + k))];
  const [from, to, s] = t < 0.5 ? [low, mid, t * 2] : [mid, top, t * 2 - 1];
  return [from[0] + (to[0] - from[0]) * s, from[1] + (to[1] - from[1]) * s];
}
// Two roads wind round each hill: [how far from foot to summit, how much it wanders, turns, phase].
// hillMaterial paints them and clothe keeps its trees off them.
const ROADS = [[0.24, 0.05, 2, 1], [0.56, 0.07, 1, 1.7]];

/** Flat triangles from [colour, a, b, c, d?] faces, each wound anticlockwise seen from outside. */
function faces(list) {
  const position = [], colors = [];
  for (const [c, ...p] of list) {
    for (const i of p.length === 4 ? [0, 1, 2, 0, 2, 3] : [0, 1, 2]) { position.push(...p[i]); colors.push(c.r, c.g, c.b); }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

/** The four sides and the lid of a box [x0, x1, z0, z1], whose top may be drawn in. */
function slab(side, lid, y0, y1, [ax, bx, az, bz], [cx, dx, cz, dz] = [ax, bx, az, bz]) {
  const low = [[ax, y0, bz], [bx, y0, bz], [bx, y0, az], [ax, y0, az]];
  const high = [[cx, y1, dz], [dx, y1, dz], [dx, y1, cz], [cx, y1, cz]];
  return [...low.map((p, i) => [side, p, low[(i + 1) % 4], high[(i + 1) % 4], high[i]]), [lid, ...high]];
}

/** A terraced hill: ragged bands of rock with grassed ledges between them, one unit high and wide. */
function hill() {
  const rock = [0x8c7e6a, 0x9d8d74, 0x766a5b, 0x877c6e].map(color);
  const grass = [0x4e5c2e, 0x47562b, 0x556132, 0x66603c].map(color);
  const scrub = [0x3c4a26, 0x46542a, 0x58562f].map(color);
  const rings = []; // [radius(a), height(a), what lies between this ring and the next]
  TIERS.forEach((tier, k) => {
    rings.push([(a) => foot(k, a), (a) => below(k, a), 'shade', k]);
    rings.push([(a) => Math.min(foot(k, a), lip(k, a) + 0.03 + 0.028 * Math.sin(a * 13 + k * 2)),
      (a) => below(k, a) + (lipY(k, a) - below(k, a)) * (0.5 + 0.28 * Math.sin(a * 9 + k)), 'rock', k]);
    rings.push([(a) => lip(k, a), (a) => lipY(k, a), 'grass', k]);
  });
  rings.push([() => 0.18, () => 0.955, 'grass'], [() => 0, () => 0.975]);

  const list = [];
  const jitter = (n, s) => Math.abs(Math.sin(n * 39.346 + s * 11.135) * 43758.5453) % 1 - 0.5;
  // each corner is pushed a little in or out and up or down, so the faces read as broken ground;
  // the foot and the summit stay put
  const at = (n, s) => {
    const [radius, height] = rings[n], i = s % SIDES, a = i / SIDES * Math.PI * 2;
    const loose = n > 0 && n + 1 < rings.length ? 1 : 0;
    const r = radius(a) * (1 + loose * 0.06 * jitter(n, i));
    return [Math.cos(a) * r, height(a) + loose * 0.012 * jitter(n + 40, i), Math.sin(a) * r];
  };
  const corners = rings.map((_, n) => Array.from({ length: SIDES }, (_, s) => at(n, s)));
  // no cliff leans out over its own foot, so there is one height to stand at anywhere on the hill
  // (feet are moved out rather than edges in, which would leave houses hanging over the drop)
  for (let n = corners.length - 1; n > 0; n--) corners[n - 1].forEach((p, s) => {
    const r = Math.hypot(p[0], p[2]), least = Math.hypot(corners[n][s][0], corners[n][s][2]) + 0.006;
    if (r < least) { p[0] *= least / r; p[2] *= least / r; }
  });
  for (let b = 0; b + 1 < rings.length; b++) {
    const low = rings[b], kind = low[2];
    for (let s = 0; s < SIDES; s++) {
      const chance = Math.abs(Math.sin(b * 12.9898 + s * 78.233) * 43758.5453) % 1;
      const c = kind === 'grass' ? grass[b + 3 < rings.length ? Math.floor(chance * chance * 4) : 0] // the summit is one green
        : grown(low[3], (s + 0.5) / SIDES * Math.PI * 2) ? scrub[Math.floor(chance * 3)]
        : rock[Math.floor(chance * 4)].clone().multiplyScalar(kind === 'shade' ? 0.75 : 1);
      const [a, d] = [s, (s + 1) % SIDES].map((i) => corners[b][i]), [e, f] = [s, (s + 1) % SIDES].map((i) => corners[b + 1][i]);
      list.push(b + 2 === rings.length ? [c, a, e, d] : [c, a, e, f, d]);
    }
  }
  return {
    geometry: toCreasedNormals(faces(list), 0.9), // rounded along a face, still sharp at the cliff edges
    shape: new HillShape(corners), // and what is solid
  };
}

/**
 * A house for a hillside, one unit wide, deep and high: walls, a gabled roof and a chimney. Its
 * windows are painted by houseMaterial, which also deals each house its own colours and roof.
 */
function houseGeometry() {
  const wall = color(0xd8ccb4), roof = color(0xa04a32), end = color(0xd8ccb5), brick = color(0x7a4636);
  const list = [
    ...slab(wall, wall, 0, 0.62, [-0.5, 0.5, -0.5, 0.5]).slice(0, 4),
    [roof, [-0.55, 0.6, 0.57], [0.55, 0.6, 0.57], [0.55, 1, 0], [-0.55, 1, 0]],
    [roof, [0.55, 0.6, -0.57], [-0.55, 0.6, -0.57], [-0.55, 1, 0], [0.55, 1, 0]],
    [end, [0.5, 0.62, 0.5], [0.5, 0.62, -0.5], [0.5, 0.97, 0]],
    [end, [-0.5, 0.62, -0.5], [-0.5, 0.62, 0.5], [-0.5, 0.97, 0]],
  ];
  const flue = [[0.22, -0.02], [0.34, -0.02], [0.28, -0.16]]; // a three-sided chimney
  flue.forEach(([x, z], i) => {
    const [u, w] = flue[(i + 1) % 3];
    list.push([brick, [x, 0.7, z], [u, 0.7, w], [u, 1.16, w], [x, 1.16, z]]);
  });
  const geo = faces(list);
  const part = list.flatMap(([c, ...p]) => Array(p.length === 4 ? 6 : 3).fill([wall, roof, end, brick].indexOf(c)));
  geo.setAttribute('aPart', new THREE.Float32BufferAttribute(part, 1));
  return geo;
}

/**
 * A stand of trees seen as one: firs [x, z, radius, height] and round crowns [x, y, z, radius],
 * dark below and lit at the tips. aSort marks the crowns, for woodMaterial. `sides` rounds the
 * firs and `ball` [around, down] the crowns; without it they are twenty-sided.
 */
function copse(spires, crowns, sides, ball) {
  const green = color(0x3d5a2c);
  // shared corners and smooth normals: far rounder than a five-sided globe of as many faces
  const crown = (r) => {
    if (ball) return new THREE.SphereGeometry(r, ...ball);
    const rough = new THREE.IcosahedronGeometry(r, 0);
    rough.deleteAttribute('uv');
    rough.deleteAttribute('normal');
    const geo = mergeVertices(rough);
    geo.computeVertexNormals();
    return geo;
  };
  const paint = (geo, tall, sort) => {
    geo.deleteAttribute('uv');
    const p = geo.attributes.position, colors = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const k = 0.55 + 0.85 * p.getY(i) / tall;
      colors.set([green.r * k, green.g * k, green.b * k], i * 3);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.setAttribute('aSort', new THREE.BufferAttribute(new Float32Array(p.count).fill(sort), 1));
    return geo;
  };
  return mergeGeometries([
    ...spires.map(([x, z, r, h]) => paint(new THREE.ConeGeometry(r, h, sides, 1, true).rotateY(x * 5 + z * 3).translate(x, h / 2, z), h, 0)),
    ...crowns.map(([x, y, z, r]) => paint(crown(r).rotateY(x * 7 + z).translate(x, y, z), y + r, 1)),
  ]);
}

const HAZIER = [150, 450, 0.9]; // how far the hills and all on them stand back: see recede

/**
 * The hills stand further back in the haze than the streets in front of them: their distance
 * is stretched, by up to `more`, between `from` and `to` metres. Only the clear-day haze is
 * measured along this ray, so other weathers are as they were. A negative `more` brings out.
 */
function recede(shader, from, to, more) {
  if (!THREE.ShaderChunk.fog_vertex.includes('vFogRay')) return;
  shader.vertexShader = shader.vertexShader.replace('#include <fog_vertex>', `#include <fog_vertex>
    #ifdef USE_FOG
      vFogRay.xz *= 1.0 + ${more.toFixed(2)} * smoothstep(${from.toFixed(1)}, ${to.toFixed(1)}, length(vFogRay.xz));
    #endif`);
}

/** Woods in patches of fir and of round crowns, no two stands of one height or one green. */
function woodMaterial() {
  const mat = new THREE.MeshStandardMaterial({ roughness: 1, vertexColors: true });
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = 'attribute float aSort;\n' + shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
      {
        vec2 at = instanceMatrix[3].xz;
        float own = fract(sin(dot(at, vec2(12.9898, 78.233))) * 43758.5453);
        float lie = sin(at.x * 0.045 + 2.0 * sin(at.y * 0.031)) * sin(at.y * 0.052 - at.x * 0.017);
        float broad = step(0.05, lie + (own - 0.5) * 0.7);
        if (aSort > 0.5) transformed *= broad;          // no crowns among the firs
        else if (broad > 0.5) transformed.y *= 0.5;     // and the firs stay low among the crowns
        transformed.y *= 0.75 + 0.6 * fract(own * 17.0);
        #ifdef USE_COLOR
          vColor.rgb *= mix(vec3(0.9, 0.96, 1.08), vec3(1.4, 1.2, 0.72), broad) * (0.75 + 0.5 * fract(own * 71.0));
        #endif
      }
      #endif`);
    recede(shader, ...HAZIER);
  };
  mat.customProgramCacheKey = () => 'outer-wood';
  return mat;
}

/**
 * Hillside houses that are not all one house: walls and roofs from a few colours each, gabled,
 * hipped or flat, a chimney on some, and two floors of windows painted on the walls.
 */
function houseMaterial() {
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.9, vertexColors: true });
  const glsl = (hex) => `vec3(${color(hex).toArray().map((v) => v.toFixed(4)).join(', ')})`;
  const walls = [0xd8ccb4, 0xc9c6bd, 0xb99064, 0x9a5e4a, 0x8f9782, 0x8d99a8];
  const tiles = [0x9a4a34, 0x5e3d30, 0x50545d, 0x393b41, 0x855548];
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = `attribute float aPart;
      varying vec3 vRoom;
      varying float vGlazed;
    ` + shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vRoom = vec3(0.0);
      vGlazed = 0.0;
      #ifdef USE_INSTANCING
      {
        vec2 at = instanceMatrix[3].xz;
        float one = fract(sin(dot(at, vec2(12.9898, 78.233))) * 43758.5453);
        ${ROOF_GLSL}
        if (aPart > 0.5 && aPart < 2.5 && position.y > 0.9) { // the ridge
          transformed.x *= 1.0 - 0.55 * hipped;
          transformed.y = mix(transformed.y, 0.68, level);
        }
        if (aPart > 2.5) {
          if (flue < 0.5) transformed = vec3(0.0);
          else transformed.y -= 0.24 * level;
        }
        float ends = step(0.5, abs(normal.x));
        float wide = length(instanceMatrix[ends > 0.5 ? 2 : 0].xyz);
        vRoom = vec3((ends > 0.5 ? transformed.z : transformed.x) * wide, transformed.y, wide);
        vGlazed = 1.0 - step(0.5, aPart);
        #ifdef USE_COLOR
          vec3 walls[6] = vec3[6](${walls.map(glsl).join(', ')});
          vec3 tiles[5] = vec3[5](${tiles.map(glsl).join(', ')});
          vec3 wall = walls[int(fract(one * 7.13) * 5.99)], tile = tiles[int(fract(one * 131.1) * 4.99)];
          vec3 to = aPart < 0.5 ? wall : aPart < 1.5 ? tile : aPart < 2.5 ? mix(wall, tile, hipped + level) : color.rgb;
          vColor.rgb *= to / max(color.rgb, vec3(0.001));
        #endif
      }
      #endif`);
    shader.fragmentShader = `varying vec3 vRoom;
      varying float vGlazed;
    ` + shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      if (vGlazed > 0.5) {
        float a = (vRoom.x / max(vRoom.z, 0.01) + 0.5) * max(2.0, floor(vRoom.z / 2.3)), b = vRoom.y / 0.31;
        float ea = fwidth(a), eb = fwidth(b);
        float pane = (smoothstep(0.27 - ea, 0.27 + ea, fract(a)) - smoothstep(0.73 - ea, 0.73 + ea, fract(a)))
          * (smoothstep(0.28 - eb, 0.28 + eb, fract(b)) - smoothstep(0.74 - eb, 0.74 + eb, fract(b)));
        pane = mix(0.21, pane, 1.0 - smoothstep(0.3, 0.7, max(ea, eb))); // their average once too small
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.025, 0.035, 0.05), pane * 0.9);
      }`);
    recede(shader, ...HAZIER);
  };
  mat.customProgramCacheKey = () => 'outer-house';
  return mat;
}

/** A block with something on its roof, for far off: farWalls shapes it differently on each building. */
function roofedBox() {
  const mark = (geo, on) => {
    geo.setIndex(Array.from(geo.index.array).filter((_, i) => i < 18 || i >= 24)); // no floor
    return geo.setAttribute('aRoof', new THREE.Float32BufferAttribute(new Float32Array(geo.attributes.position.count).fill(on), 1));
  };
  return mergeGeometries([
    mark(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), 0),
    mark(new THREE.BoxGeometry(0.5, 1, 0.55).translate(0.12, 1.5, -0.1), 1),
  ]);
}

/**
 * The city's own wall shader, for the outer chunks. Once distance has blurred the real windows
 * away it keeps broad panes of them and a pale coping, shapes the roofs of roofedBox (none,
 * a set-back storey, a plant room or a pitched roof, and on the towers a pyramid, a mast or a
 * sloping top), lays a little haze round the foot of the town and, on a clear day, paints a
 * sunlit and a shaded side back over the haze.
 */
function farWalls(base) {
  const mat = base.clone();
  mat.onBeforeCompile = (shader, renderer) => {
    base.onBeforeCompile(shader, renderer);
    shader.vertexShader = `attribute float aRoof;
      varying vec3 vFar;
      varying vec3 vFarAt; // this building's dice, the height of its walls, 1 on tiles and 2 on a metal cap
    ` + shader.vertexShader.replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
      // the shape of the roof: 0 flat, 1 set-back storey, 2 plant room, 3 pyramid, 4 mast, 5 slope, 6 pitched
      float farDice = 0.0;
      int farShape = 0;
      #ifdef USE_INSTANCING
        farDice = fract(sin(dot(instanceMatrix[3].xz, vec2(12.9898, 78.233)) + instanceMatrix[3].y) * 43758.5453);
        if (instanceMatrix[3].y + length(instanceMatrix[1].xyz) > 42.0)
          farShape = farDice < 0.16 ? 0 : farDice < 0.38 ? 3 : farDice < 0.5 ? 1 : farDice < 0.66 ? 4 : farDice < 0.84 ? 5 : 2;
        else farShape = farDice < 0.25 ? 0 : farDice < 0.5 ? 1 : farDice < 0.72 ? 2 : 6;
        if (aRoof > 0.5) {
          if (farShape == 6 && abs(objectNormal.z) > 0.5) objectNormal = vec3(0.0, 0.7, 0.7 * objectNormal.z);
          else if (farShape == 3 && abs(objectNormal.y) < 0.5) objectNormal = normalize(objectNormal + vec3(0.0, 1.0, 0.0));
          else if (farShape == 5 && objectNormal.y > 0.5) objectNormal = normalize(vec3(0.3, 1.0, 0.0));
        }
      #endif`).replace('#include <begin_vertex>', `#include <begin_vertex>
      vFarAt = vec3(0.0);
      vec4 farSpot = vec4(0.0, 0.0, 0.0, 1.0);
      #ifdef USE_INSTANCING
      {
        float high = length(instanceMatrix[1].xyz), paint = 0.0;
        if (aRoof > 0.5) {
          if (farShape == 0) transformed = vec3(0.0, 0.5, 0.0); // a flat roof: tucked out of sight
          else {
            vec2 middle = vec2(0.12, -0.1);
            float own = fract(farDice * 31.7), rise = 3.0 + 5.0 * own;
            bool top = position.y > 1.5;
            if (farShape == 1) transformed.xz = (transformed.xz - middle) * 1.6;
            else if (farShape == 3) { // to a point
              transformed.xz = top ? vec2(0.0) : (transformed.xz - middle) * vec2(2.06, 1.9);
              rise = 7.0 + 11.0 * own;
              paint = 2.0;
            } else if (farShape == 4) { // a needle
              transformed.xz = (transformed.xz - middle) * (top ? 0.05 : 0.2);
              rise = 14.0 + 22.0 * own;
              paint = 2.0;
            } else if (farShape == 5) { // higher on one side than the other
              transformed.xz = (transformed.xz - middle) * vec2(2.0, 1.82);
              if (top && position.x > 0.12) transformed.y = 1.0;
              rise = 6.0 + 9.0 * own;
              paint = 2.0;
            } else if (farShape == 6) {
              transformed.xz = (transformed.xz - middle) * vec2(2.06, 1.9);
              if (top) transformed.z = 0.0; // to a ridge
              paint = 1.0;
            }
            transformed.y = 1.0 + (transformed.y - 1.0) * rise / high;
          }
        }
        vFarAt = vec3(farDice, instanceMatrix[3].y + high, paint);
        farSpot = instanceMatrix * vec4(transformed, 1.0);
      }
      #endif
      vFar = (modelMatrix * farSpot).xyz;`);
    shader.fragmentShader = `varying vec3 vFar;
      varying vec3 vFarAt;
      float gFarRows = 0.0; // above zero in the windows, below on the stone between
      vec3 gFarFace = vec3(0.0, 1.0, 0.0); // which way this face of the building looks
    ` + shader.fragmentShader.replace('#include <normal_fragment_begin>', `
      {
        vec3 fn = normalize(cross(dFdx(vFar), dFdy(vFar)));
        gFarFace = fn;
        float px = max(fwidth(vFar.y), 0.001);
        if (vFarAt.z > 0.5) { // tile or slate; on the towers copper gone green, or lead
          diffuseColor.rgb = vFarAt.z < 1.5 ? (fract(vFarAt.x * 53.1) < 0.6 ? vec3(0.17, 0.06, 0.035) : vec3(0.06, 0.065, 0.08))
            : (fract(vFarAt.x * 53.1) < 0.4 ? vec3(0.07, 0.17, 0.14) : vec3(0.05, 0.055, 0.07));
          roughnessFactor = 0.85;
          metalnessFactor = 0.0;
        } else if (abs(fn.y) < 0.5) {
          float tall = fract(vFarAt.x * 7.7) < 0.65 ? 7.8 : 11.7; // two or three storeys to a band
          float row = fract((vFar.y - 1.0) / tall), e = px / tall;
          float rows = smoothstep(0.28 - e, 0.28 + e, row) - smoothstep(0.68 - e, 0.68 + e, row);
          float along = abs(fn.x) > abs(fn.z) ? vFar.z : vFar.x;
          float bay = fract(along / 9.0), eb = fwidth(along) / 9.0;
          float bays = smoothstep(0.28 - eb, 0.28 + eb, bay) - smoothstep(0.68 - eb, 0.68 + eb, bay);
          // most lean to floors and some to uprights, but neither is ruled straight across a wall
          float glass = fract(vFarAt.x * 23.3) < 0.25 ? bays * (0.5 + 0.5 * rows) : rows * (0.4 + 0.6 * bays);
          float coping = 1.0 - smoothstep(1.4 - px, 1.4 + px, vFarAt.y - vFar.y);
          float blurred = smoothstep(0.45, 0.8, px) * (1.0 - smoothstep(2.8, 4.5, px));
          gFarRows = blurred * mix(glass - 0.27, -0.35, coping);
          diffuseColor.rgb *= 1.0 - 0.6 * gFarRows;
        }
      }
      #include <normal_fragment_begin>`)
      .replace('#include <lights_physical_fragment>', `totalEmissiveRadiance *= 1.0 - step(0.5, vFarAt.z);
      #include <lights_physical_fragment>`)
      .replace('#include <fog_fragment>', `#include <fog_fragment>
      #ifdef USE_FOG
        gl_FragColor.rgb *= 1.0 - 0.04 * gFarRows; // a trace of the windows comes through the haze
        float foot = smoothstep(700.0, 1400.0, vFogDepth) * (1.0 - smoothstep(0.0, 34.0, vFar.y));
        gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, 0.1 * foot);
        #ifndef FOG_EXP2
        if (fogNear < 0.0) { // the clear day's haze all but evens out sun and shade
          float away = smoothstep(450.0, 1000.0, vFogDepth) * (1.0 - 0.45 * smoothstep(1700.0, 2300.0, vFogDepth));
          float lit = smoothstep(0.35, 0.85, dot(gFarFace.xz, vec2(${SUN_FLAT.x.toFixed(3)}, ${SUN_FLAT.y.toFixed(3)})));
          vec3 side = mix(vec3(0.82, 0.84, 0.89), vec3(1.07, 1.035, 0.97), lit);
          gl_FragColor.rgb *= mix(vec3(1.0), side, away * (1.0 - step(0.5, abs(gFarFace.y))));
        }
        #endif
      #endif`);
  };
  mat.customProgramCacheKey = () => 'outer-walls';
  return mat;
}

/** A quayside shed [x0, x1, z0, z1]: walls to `eaves` and a ridged roof running along the quay. */
function shed(wall, roof, [x0, x1, z0, z1], y0, eaves, ridge) {
  const x = (x0 + x1) / 2;
  return [
    ...slab(wall, wall, y0, eaves, [x0, x1, z0, z1]).slice(0, 4),
    [roof, [x0, eaves, z0], [x0, eaves, z1], [x, ridge, z1], [x, ridge, z0]],
    [roof, [x1, eaves, z1], [x1, eaves, z0], [x, ridge, z0], [x, ridge, z1]],
    [wall, [x0, eaves, z1], [x1, eaves, z1], [x, ridge, z1]],
    [wall, [x1, eaves, z0], [x0, eaves, z0], [x, ridge, z0]],
  ];
}

/**
 * SEAFRONT metres of the far shore, x = 0 being where the land starts and the sea lying to -x:
 * a dark quay wall stepping in and out, sheds along it, rocks, clumps of trees and a barge or two.
 */
function waterfront(rng) {
  const stone = [0x77736b, 0x8a857a, 0x66625b].map(color), rock = [0x3c3a36, 0x4d4942].map(color);
  const leaf = [0x35512b, 0x47632f, 0x2d4731, 0x5a6831].map(color);
  const hull = color(0x3a3434), deck = color(0x8c6a55), cabin = color(0xcfcabf), quay = color(0x2b2a28);
  const brick = [0x6b4034, 0x3f474f, 0x7a6a55, 0x4d5248, 0x9a9286].map(color), tin = [0x2c2e33, 0x6a3426, 0x35514a].map(color);
  const pick = (list) => list[Math.floor(rng() * list.length)];
  const list = [], trees = [];
  for (let z = 0; z < SEAFRONT;) {
    const long = Math.min(SEAFRONT - z, 16 + rng() * 55), out = 2 + rng() * rng() * 36, c = pick(stone);
    const top = 1.1 + rng() * 0.7;
    list.push(...slab(quay, c, -1.4, top, [-out, 0.5, z, z + long]));
    const built = out > 9 && long > 20; // room for a shed, or two of different heights
    if (built) {
      for (let at = z + 2; at < z + long - 10;) {
        const run = Math.min(z + long - 2 - at, 10 + rng() * 22), deep = 5 + rng() * Math.min(9, out - 6);
        const eaves = top + 2.5 + rng() * rng() * 9;
        list.push(...shed(pick(brick), pick(tin), [-out + 1.5, -out + 1.5 + deep, at, at + run], top, eaves, eaves + 1.2 + rng() * 3));
        at += run + 3 + rng() * 9;
      }
    }
    for (let t = 0; t < long; t += 10 + rng() * 9) { // rocks heaped along its face
      const x = -out - rng() * 3, at = z + t, r = 1.3 + rng() * 2.6, s = pick(rock);
      const corners = [[x - r, -1.5, at + r], [x + r, -1.5, at + r], [x + r, -1.5, at - r], [x - r, -1.5, at - r]];
      const tip = [x + (rng() - 0.5) * r, -0.6 + rng() * 1.6, at + (rng() - 0.5) * r];
      corners.forEach((p, i) => list.push([s, p, corners[(i + 1) % 4], tip]));
    }
    if (!built && rng() < 0.7) { // trees of all heights
      for (let t = rng() * 6; t < long; t += 7 + rng() * 12) trees.push([-rng() * out * 0.8, z + t, top + 4 + rng() * rng() * 11, rng() < 0.4]);
    } else if (out < 16) { // or a barge tied alongside
      const x = -out - 9;
      list.push(...slab(hull, deck, -1.4, 0.7, [x - 4, x + 4, z + 2, z + Math.max(12, long - 2)]),
        ...slab(cabin, cabin, 0.7, 4.2, [x - 2.5, x + 2.5, z + 3, z + 9]));
    }
    z += long;
  }
  return mergeGeometries([faces(list), ...trees.map(([x, z, h, pointed]) => {
    const shape = pointed ? new THREE.ConeGeometry(h * 0.3, h, 5, 1, true).translate(x, h / 2, z)
      : new THREE.SphereGeometry(h * 0.38, 4, 3).scale(1, 1.2, 1).translate(x, h * 0.55, z);
    shape.deleteAttribute('uv');
    const geo = shape.toNonIndexed(), c = pick(leaf), p = geo.attributes.position, colors = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const k = 0.6 + 0.7 * p.getY(i) / h;
      colors.set([c.r * k, c.g * k, c.b * k], i * 3);
    }
    return geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  })]);
}

/** A bank of haze lying along the far shore, so that land does not meet water on a ruled line. */
function mistBank(long) {
  const material = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
    fog: true,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */`
      varying vec3 vAt;
      #include <fog_pars_vertex>
      void main(){
        vec4 world = modelMatrix * vec4(position, 1.0);
        vAt = world.xyz;
        vec4 mvPosition = viewMatrix * world;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */`
      varying vec3 vAt;
      #include <fog_pars_fragment>
      void main(){
        float top = 17.0 + 6.0 * sin(vAt.z * 0.011) + 4.0 * sin(vAt.z * 0.037 + 1.7) + 3.0 * sin(vAt.z * 0.093);
        float a = 0.35 * (1.0 - smoothstep(0.1, 1.0, (vAt.y + 1.2) / top)) * smoothstep(450.0, 1100.0, distance(vAt.xz, cameraPosition.xz));
        if (a < 0.004) discard;
        gl_FragColor = vec4(fogColor, a);
        #include <fog_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(long, 30).rotateY(-Math.PI / 2).translate(0, 13.8, 0), material);
  mesh.raycast = () => {};
  return mesh;
}

/**
 * Woodland painted over the hill's own colours, so that the slopes are covered without a triangle
 * more: crowns a few metres across, lit from above, with rock and grass showing in patches and
 * two roads winding round. The rock that shows keeps its grain and beds.
 */
function hillMaterial() {
  const mat = new THREE.MeshStandardMaterial({ roughness: 1, vertexColors: true });
  const road = ([at, wander, turns, phase]) => `abs(up - tall * (${at.toFixed(3)} + ${wander.toFixed(3)} * sin(ang * ${turns.toFixed(1)} + vSize.z * ${phase.toFixed(2)})))`;
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = 'varying vec3 vHill;\nvarying vec3 vUnit;\nvarying vec3 vSize;\n' + shader.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
      vec4 hp = vec4(transformed, 1.0);
      vUnit = transformed;
      vSize = vec3(1.0, 1.0, 0.0); // radius, height and a number of this hill's own
      #ifdef USE_INSTANCING
        hp = instanceMatrix * hp;
        vSize = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), (instanceMatrix[3].x + instanceMatrix[3].z) * 0.013);
      #endif
      vHill = (modelMatrix * hp).xyz;`);
    shader.fragmentShader = `varying vec3 vHill;
      varying vec3 vUnit;
      varying vec3 vSize;
      float hh(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
      float hn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
        return mix(mix(hh(i), hh(i+vec2(1.0,0.0)), f.x), mix(hh(i+vec2(0.0,1.0)), hh(i+vec2(1.0,1.0)), f.x), f.y); }
    ` + shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      {
        vec2 p = vHill.xz + vHill.y * 0.6;
        float bare = smoothstep(0.012, 0.03, diffuseColor.r - diffuseColor.g); // rock is warmer than it is green
        diffuseColor.rgb *= 0.62 + 0.5 * hn(p * 0.11) + 0.3 * hn(p * 0.6);
        // beds that wander a little, and streaks where water runs down
        float bed = hn(vec2(vHill.y * 0.4 + 2.5 * hn(vHill.xz * 0.05), 7.0));
        float streak = hn(vec2((vHill.x + vHill.z) * 0.35, vHill.y * 0.05));
        diffuseColor.rgb *= mix(1.0, (0.6 + 0.8 * bed) * (0.8 + 0.4 * streak), bare);

        // round the hill and up its slope, in metres: "up" rises on cliffs and ledges alike
        float ang = atan(vUnit.z, vUnit.x), up = vUnit.y * vSize.y + (1.0 - length(vUnit.xz)) * vSize.x;
        float tall = vSize.x + vSize.y;
        vec2 q = vec2(ang * vSize.x * 0.65, up) / 5.5, cell = floor(q - 0.5), off = vec2(9.0);
        float own = 0.0;
        for (int i = 0; i < 4; i++) { // the nearest crown
          vec2 c = cell + vec2(float(i - (i / 2) * 2), float(i / 2));
          float n = hh(c);
          vec2 d = q - c - 0.5 - 0.7 * (vec2(n, hh(c + 17.3)) - 0.5);
          if (dot(d, d) < dot(off, off)) { off = d; own = n; }
        }
        vec3 leaf = own < 0.45 ? vec3(0.028, 0.062, 0.026) : own < 0.85 ? vec3(0.055, 0.1, 0.03) : vec3(0.12, 0.115, 0.028);
        vec3 wood = mix(vec3(0.014, 0.027, 0.015), leaf * (0.55 + 1.1 * clamp(0.5 + off.y * 1.1 - off.x * 0.4, 0.0, 1.0)),
          1.0 - smoothstep(0.42, 0.7, length(off)));
        float far = smoothstep(0.25, 0.7, max(fwidth(q.x), fwidth(q.y))); // crowns under a few pixels: their average
        wood = mix(wood, vec3(0.038, 0.07, 0.027), far) * (0.75 + 0.5 * hn(vHill.xz * 0.025 + 11.0));
        float cover = smoothstep(0.27, 0.37, hn(vec2(vHill.x + vHill.y, vHill.z) * 0.035 + 31.0) - 0.07 * bare);
        diffuseColor.rgb = mix(diffuseColor.rgb, wood, cover);

        float off1 = min(${ROADS.map(road).join(', ')}), soft = max(fwidth(up), 0.05);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.27, 0.235, 0.19) * (0.85 + 0.3 * hn(p * 0.3)), 1.0 - smoothstep(1.7 - soft, 1.7 + soft, off1));
      }`);
    recede(shader, ...HAZIER);
  };
  return mat;
}

/** Woods on the ledges of one placed hill, and on two sides of it streets of roofs climbing up. */
function clothe(rng, shape, r, depth, yaw, woods, woodsFar, roofs, houses) {
  const v = new THREE.Vector3(), phase = rng() * 6;
  const village = (a) => Math.sin(a * 2 + phase) > 0.15;
  const tints = [[1, 1, 1], [1.2, 1.15, 0.8], [0.75, 0.85, 0.95], [1.3, 1.05, 0.65], [0.6, 0.7, 0.7], [1.5, 1, 0.6]].map((c) => new THREE.Color(...c));
  const paints = [[1, 1, 1], [0.85, 0.92, 1.05], [1.1, 1, 0.85], [0.75, 0.73, 0.73]].map((c) => new THREE.Color(...c));
  const pick = (list) => list[Math.floor(rng() * list.length)];
  const high = shape.elements[5], mark = (shape.elements[12] + shape.elements[14]) * 0.013; // as hillMaterial reads them
  let up = 0, round = 0; // where the last spot lies, as the roads are measured
  const on = (radius, y, a) => {
    up = y * high + (1 - radius) * r;
    round = a;
    return v.set(Math.cos(a) * radius, y, Math.sin(a) * radius).applyMatrix4(shape);
  };
  const onRoad = () => ROADS.some(([at, wander, turns, phase]) => Math.abs(up - (r + high) * (at + wander * Math.sin(round * turns + mark * phase))) < 3);
  // for what is only looks: rng goes on to place the chunk's next hill, so it is drawn on as before
  const dice = mulberry32(Math.round(r * 1000) ^ 0x3c1);

  for (let k = 0; k < 4; k++) {
    const step = 10.5 / (r * TIERS[k][0]);
    for (let a = 0; a < Math.PI * 2; a += step) {
      if (!village(a) || rng() < 0.25) continue;
      on(lip(k, a) - (3.2 + dice() * 3) / r, lipY(k, a), a);
      let turn = yaw + Math.atan2(depth / r * Math.cos(a), Math.sin(a)); // facing down the slope
      let wide = 6.5 + rng() * 3, high = 5.5 + rng() * 3;
      const deep = 5 + rng() * 1.5, sort = dice();
      // some stand end on, a few are long ranges or tall houses, and none quite in line
      turn += (dice() - 0.5) * 0.5 + (sort < 0.22 ? Math.PI / 2 : 0);
      if (sort > 0.9) wide *= 1.7;
      else if (sort > 0.8) { high *= 1.45; wide *= 0.75; }
      const base = v.y - 0.5 - dice() * 0.8;
      roofs.push([matrix(v.x, base, v.z, wide, high, deep, turn), pick(paints)]);
      houses.push(new House(v.x, base, v.z, wide, high, deep, turn));
    }
  }

  const plant = (n, a, roll = rng) => {
    if (bumps(v.x * 0.045, v.z * 0.045) < 0.3) return; // bare rock showing through
    // no taller than the houses, and smaller still on their side of the hill, so none is buried
    const size = village(a) ? 0.72 : 1;
    const wide = (2 + roll() * 1.6) * size, tall = (1.8 + roll() * 1.7) * size, turn = roll() * 6, tint = tints[Math.floor(roll() * tints.length)];
    if (onRoad()) return;
    woods.push([matrix(v.x, v.y - 0.8, v.z, wide, tall, wide, turn), tint]);
    if (n % 3 === 0) woodsFar.push([matrix(v.x, v.y - 0.8, v.z, wide * 1.5, tall * 1.2, wide * 1.5, turn), tint]);
  };

  // thickets hanging on the overgrown faces
  for (let n = 0; n < 170; n++) {
    const k = Math.floor(rng() * 4), a = rng() * Math.PI * 2, t = rng() * 0.8;
    if (!grown(k, a)) continue;
    on(foot(k, a) + (lip(k, a) - foot(k, a)) * t, below(k, a) + (lipY(k, a) - below(k, a)) * t, a);
    plant(n, a);
  }

  const count = Math.round(140 + r * 1.7);
  for (let n = 0; n < count; n++) {
    // -1 is the ground at the foot of the lowest cliff, 4 the summit
    const share = rng(), k = share < 0.12 ? -1 : share < 0.26 ? 0 : share < 0.43 ? 1 : share < 0.63 ? 2 : share < 0.81 ? 3 : 4;
    const a = rng() * Math.PI * 2, t = rng();
    if (k < 0) on(foot(0, a), 0, a);
    else if (k === 4) on((lip(4, a) - 0.012) * Math.sqrt(t), lipY(4, a) + (1 - Math.sqrt(t)) * 0.05, a);
    else {
      if (village(a) && t < 0.75) continue; // the houses stand there
      const outer = lip(k, a) - 0.012;
      on(outer + (foot(k + 1, a) - outer) * t, lipY(k, a) + 0.015 * t, a);
    }
    plant(n, a);
  }

  // and more up the cliffs, which are what is seen from the street; low down under the houses
  for (let n = 0, more = Math.round(r * 1.6); n < more; n++) {
    const k = Math.floor(dice() * 4), a = dice() * Math.PI * 2, t = dice() * (village(a) ? 0.5 : 0.95);
    on(...face(k, a, t), a);
    plant(n, a, dice);
  }
}

// ------------------------------------------------------------------
// Street furniture
// ------------------------------------------------------------------

/** A parked car seen from a little way off: a few dozen triangles, painted by its instance. */
function boxCar() {
  const paint = color(0xffffff), glass = color(0x2b3440), dark = color(0x141518);
  return faces([
    ...slab(paint, paint, 0.32, 0.96, [-0.98, 0.98, -2.3, 2.3]),
    ...slab(glass, paint, 0.96, 1.5, [-0.92, 0.92, -1.6, 0.95], [-0.76, 0.76, -1.15, 0.35]),
    ...slab(dark, dark, 0, 0.32, [-0.92, 0.92, -1.85, 1.85]).slice(0, 4),
  ]);
}

const boxAt = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
const post = (top, base, h, sides) => new THREE.CylinderGeometry(top, base, h, sides, 1, true).translate(0, h / 2, 0);

/** One instanced mesh shared by every chunk and refilled as the player moves. */
class Pool {
  constructor(group, geometry, material, capacity, painted) {
    const mesh = this.mesh = new THREE.InstancedMesh(geometry, material, capacity);
    if (painted) mesh.setColorAt(0, color(0xffffff));
    mesh.count = 0;
    mesh.visible = mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    group.add(mesh);
  }

  add(m, tint) {
    const mesh = this.mesh;
    if (mesh.count >= mesh.instanceMatrix.count) return;
    if (tint) mesh.setColorAt(mesh.count, tint);
    mesh.setMatrixAt(mesh.count++, m);
  }

  end() {
    const { mesh } = this;
    mesh.visible = mesh.count > 0;
    for (const a of [mesh.instanceMatrix, mesh.instanceColor]) {
      if (!a || !mesh.visible) continue;
      a.clearUpdateRanges();
      a.addUpdateRange(0, mesh.count * a.itemSize);
      a.needsUpdate = true;
    }
  }
}

export class Outskirts {
  /**
   * city: provides addBox/removeBox. opts: { group, pitch, block, blocks, half, groundMat,
   * buildingMat, isRiver, riverMin, riverMax, skip(x0, z0, size), reserved(x, z) }
   */
  constructor(city, opts) {
    this.city = city;
    this.o = opts;
    this.size = opts.pitch * 4;
    this.origin = -opts.half;
    this.chunks = new Map();

    const colors = (list) => list.map((c) => new THREE.Color(c));
    const { geometry, shape } = hill();
    this.hillShape = shape;
    this.geo = {
      hill: geometry,
      house: houseGeometry(),
      // small trees well spread, so a stand covers its ground without standing tall
      wood: copse([[0, 0, 0.6, 1.9], [1.05, 0.3, 0.5, 1.35], [-0.85, 0.65, 0.55, 1.55], [0.15, -1.1, 0.5, 1.15], [0, 0, 1.6, 0.5]],
        [[0.05, 0.85, 0.05, 0.95]], 4),
      woodFar: copse([[0.1, 0, 0.85, 1.6], [0.6, 0.35, 0.7, 1.15]], [[-0.3, 0.8, -0.25, 1]], 3, [3, 2]),
      roofed: roofedBox(),
    };
    this.mat = {
      hill: hillMaterial(),
      wood: woodMaterial(),
      house: houseMaterial(),
      walls: farWalls(opts.buildingMat),
      // drawn a little towards the camera, so grass never flickers against the street beneath it
      grass: new THREE.MeshStandardMaterial({ color: 0x2a4a30, roughness: 1, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4 }),
    };
    this.colors = {
      stone: colors([0xa9a7a2, 0x8b8781, 0xc2b8a3, 0x6e7178, 0xb59a7f, 0x8f9aa3, 0x585c63, 0x9c6f5a, 0x7d8791, 0xd0ccc2]),
      brick: colors([0x9c5a44, 0xb77a55, 0x8a4a3a, 0xc9a577, 0xa8624a, 0xd3c2a0]),
      tile: colors([0x8a3f2c, 0x6e3226, 0x9a5a35, 0x4d4a52]),
      hill: colors([0xffffff, 0xf2e6d4, 0xdde3e8]), // a cast over each hill's own colours
    };
    this.makePools();

    // street surface shared by every chunk: texture coordinates repeat once per block, like the city's
    this.ground = this.plane(0, this.size);
    this.shore = this.makeShore(city.seaEnd);
  }

  /** What softens the far side of the sea, where the outer chunks begin again at x: two draws. */
  makeShore(x) {
    const stone = new THREE.MeshStandardMaterial({ roughness: 1, vertexColors: true });
    stone.onBeforeCompile = (shader) => recede(shader, 500, 900, -0.4); // less haze, so the shore keeps a dark line
    stone.customProgramCacheKey = () => 'outer-shore';
    const land = new THREE.InstancedMesh(waterfront(mulberry32(91)), stone, 4);
    const mist = mistBank(4 * SEAFRONT);
    land.frustumCulled = false;
    mist.position.x = x + 8; // behind the quay, which it must not wash out
    this.o.group.add(land, mist);
    return { x, land, mist, at: null };
  }

  /** Shows the far shore when it is in reach, and keeps its four lengths about the focus. */
  tendShore(focus) {
    const shore = this.shore, at = Math.round(focus.z / SEAFRONT);
    shore.land.visible = shore.mist.visible = Math.abs(focus.x - shore.x) < RADIUS;
    if (at === shore.at) return;
    shore.at = at;
    for (let i = 0; i < 4; i++) shore.land.setMatrixAt(i, matrix(shore.x, 0, (at - 2 + i) * SEAFRONT));
    shore.land.instanceMatrix.needsUpdate = true;
    shore.mist.position.z = at * SEAFRONT;
  }

  /** A flat strip from x0 to x1 (metres from the chunk's west edge), spanning the chunk north to south. */
  plane(x0, x1) {
    const { pitch } = this.o, size = this.size;
    const geo = new THREE.PlaneGeometry(x1 - x0, size).rotateX(-Math.PI / 2).translate((x0 + x1) / 2, 0, size / 2);
    const p = geo.attributes.position, uv = geo.attributes.uv;
    for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / pitch, (size - p.getZ(i)) / pitch);
    return geo;
  }

  instances(chunk, geometry, material, list) {
    if (!list.length) return;
    const mesh = new THREE.InstancedMesh(geometry, material, list.length);
    list.forEach(([m, c], i) => { mesh.setMatrixAt(i, m); if (c) mesh.setColorAt(i, c); });
    mesh.computeBoundingSphere();
    chunk.group.add(mesh);
    return mesh;
  }

  make(ci, cj) {
    const o = this.o, size = this.size;
    const x0 = -o.half + ci * size, z0 = -o.half + cj * size;
    const chunk = { group: new THREE.Group(), boxes: [] };
    if (o.skip(x0, z0, size)) return chunk;
    o.group.add(chunk.group);

    const add = (geo) => {
      const mesh = new THREE.Mesh(geo, o.groundMat);
      mesh.position.set(x0, 0, z0);
      mesh.receiveShadow = true;
      chunk.group.add(mesh);
    };
    const crossesRiver = o.riverMin > x0 && o.riverMax < x0 + size;
    if (crossesRiver) {
      this.riverBanks ??= [this.plane(0, o.riverMin - x0), this.plane(o.riverMax - x0, size)];
      this.riverBanks.forEach(add);
    } else add(this.ground);

    const rng = mulberry32((ci * 73856093) ^ (cj * 19349663) ^ 7);
    const roll = rng();
    const kind = roll < 0.44 ? 'town' : roll < 0.58 ? 'towers' : roll < 0.73 ? 'old' : 'country';
    chunk.kind = kind;
    const trees = [], hills = [], woods = [], woodsFar = [], roofs = [];
    chunk.hills = [];
    const solid = (x, z, w, d, y0, y1, slope) => chunk.boxes.push(this.city.addBox(x - w / 2, x + w / 2, z - d / 2, z + d / 2, y0, y1, false, slope));
    const open = (x, z) => !o.isRiver(x) && !o.reserved(x, z);
    const sink = new Sink(solid);
    const tree = (x, z, s) => {
      trees.push([x, z, s]);
    };
    const pick = (list) => list[Math.floor(rng() * list.length)];
    // the blocks across the sea are its skyline: broad swells of height, sheds by the quay, dark ones among the pale
    const across = x0 - this.shore.x, coast = across >= 0 && across < size * 3;

    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
      const cx = x0 + o.pitch * (i + 0.5), cz = z0 + o.pitch * (j + 0.5);
      if (!open(cx, cz)) continue;
      const inner = o.block - 8;
      if (kind === 'country') {
        const grass = new THREE.Mesh(this.field ??= new THREE.PlaneGeometry(o.pitch, o.pitch).rotateX(-Math.PI / 2), this.mat.grass);
        grass.position.set(cx, 0.03, cz); grass.receiveShadow = true; chunk.group.add(grass);
        for (let t = 0; t < 9; t++) tree(cx + (rng() - 0.5) * o.pitch, cz + (rng() - 0.5) * o.pitch, 0.8 + rng());
        continue;
      }
      if (rng() < 0.08) {
        for (let t = 0; t < 14; t++) tree(cx + (rng() - 0.5) * inner, cz + (rng() - 0.5) * inner, 0.7 + rng() * 0.8);
        continue;
      }
      const split = kind === 'old' ? 3 : kind === 'towers' && rng() < 0.5 ? 1 : 2;
      const lot = inner / split;
      for (let a = 0; a < split; a++) for (let b = 0; b < split; b++) {
        const x = cx - inner / 2 + lot * (a + 0.5), z = cz - inner / 2 + lot * (b + 0.5);
        const w = lot * (0.74 + rng() * 0.2), d = lot * (0.74 + rng() * 0.2);
        if (kind === 'old') {
          cottage(sink, rng, x, z, w, d, 9 + rng() * 13, pick(this.colors.brick), pick(this.colors.tile));
        } else {
          let h = kind === 'towers' ? 30 + Math.pow(rng(), 1.5) * 150 : 10 + Math.pow(rng(), 2) * 45;
          let stone = pick(this.colors.stone);
          if (coast) {
            const own = Math.abs(Math.sin(x * 12.9898 + z * 78.233) * 43758.5453) % 1;
            if (across < size && i === 0) h = 8 + own * 14; // low along the water
            else h = Math.min(230, h * (0.35 + 1.3 * bumps(x * 0.006, z * 0.006) + (own > 0.92 ? 0.5 : 0)));
            if (own % 0.1 < 0.035) stone = stone.clone().multiplyScalar(0.45);
          }
          building(sink, rng, x, z, w, d, h, stone);
        }
      }
    }
    if (kind === 'country') {
      for (let k = 0; k < 2; k++) {
        const r = 70 + rng() * 120, h = 25 + rng() * 80;
        const x = x0 + size * (0.3 + rng() * 0.4), z = z0 + size * (0.3 + rng() * 0.4);
        if (!open(x, z) || o.isRiver(x - r) || o.isRiver(x + r)) continue;
        const depth = r * (0.7 + rng() * 0.3), yaw = rng() * 3;
        const shape = matrix(x, -1, z, r, h, depth, yaw);
        hills.push([shape, pick(this.colors.hill)]);
        chunk.hills.push({ x, z, rx: r, rz: depth, yaw });
        // solids of their own shape: the box only says where to look
        const shaped = (s, y0) => {
          const box = this.city.addBox(s.x - s.halfX - 1, s.x + s.halfX + 1, s.z - s.halfZ - 1, s.z + s.halfZ + 1, y0, s.maxY, false);
          box.shape = s;
          chunk.boxes.push(box);
          return box;
        };
        const houses = [];
        clothe(rng, shape, r, depth, yaw, woods, woodsFar, roofs, houses);
        const ground = new Hill(this.hillShape, { x, z, r, depth, h, yaw });
        shaped(ground, 0).hill = ground;
        for (const house of houses) shaped(house, house.y);
      }
    }
    chunk.detail = new THREE.Group();
    chunk.trim = new THREE.Group();
    chunk.detail.visible = chunk.trim.visible = false;
    chunk.group.add(chunk.detail, chunk.trim);
    chunk.spots = sink.fronts.map((f) => this.city.spots.front(f));
    for (const [name, items] of Object.entries(sink.parts)) {
      const part = o.kit[name];
      const into = part.to && part.to < 900 ? { group: chunk.detail } : /cap|fin|mast/i.test(name) ? { group: chunk.trim } : chunk;
      const wall = name === 'body' || name === 'round' || name === 'octagon';
      const mesh = this.instances(into, part.geometry, wall ? this.mat.walls : part.material, items.map((it) => [it.matrix, it.color]));
      // the old town has its roofs already; other blocks get theirs when the parapets go
      if (name === 'body' && kind !== 'old') chunk.blocks = { mesh, near: part.geometry };
    }
    // leaves and trunks near by, a simple shape further off
    chunk.solids = trees.flatMap(([x, z, s]) => this.city.solids.tree(x, z, s));
    const kit = treeKit();
    chunk.leaves = new THREE.Group();
    chunk.lumps = new THREE.Group();
    chunk.specks = new THREE.Group();
    chunk.leaves.visible = chunk.specks.visible = false;
    chunk.group.add(chunk.leaves, chunk.lumps, chunk.specks);
    kit.species.forEach((sp, kind) => {
      const mine = trees.filter(([x, z]) => speciesOf(x, z) === kind);
      const placed = mine.map(([x, z, s], k) => [matrix(x, 0, z, s, s, s, x), kit.greens[kind][k % kit.greens[kind].length]]);
      this.instances({ group: chunk.leaves }, sp.near, sp.leaf, placed);
      this.instances({ group: chunk.leaves }, sp.trunk, sp.bark, placed.map(([m]) => [m]));
      this.instances({ group: chunk.lumps }, sp.far, kit.farMat, placed);
      this.instances({ group: chunk.specks }, sp.speck, kit.farMat, placed);
    });
    const land = this.instances(chunk, this.geo.hill, this.mat.hill, hills);
    if (land) land.receiveShadow = true; // his own, when he stands there
    chunk.woodNear = new THREE.Group();
    chunk.woodFar = new THREE.Group();
    chunk.woodNear.visible = false;
    chunk.group.add(chunk.woodNear, chunk.woodFar);
    this.instances({ group: chunk.woodNear }, this.geo.wood, this.mat.wood, woods);
    this.instances({ group: chunk.woodFar }, this.geo.woodFar, this.mat.wood, woodsFar);
    chunk.roofs = new THREE.Group();
    chunk.group.add(chunk.roofs);
    this.instances({ group: chunk.roofs }, this.geo.house, this.mat.house, roofs);
    return chunk;
  }

  /** The pools that draw the street furniture of whichever chunks are close. */
  makePools() {
    const { group } = this.o, cars = carKit(), trees = treeKit(), oak = trees.species[0];
    const iron = new THREE.MeshStandardMaterial({ color: 0x30343a, metalness: 0.5, roughness: 0.6 });
    const timber = new THREE.MeshStandardMaterial({ color: 0x5d4a37, roughness: 1 });
    const pool = (geometry, material, capacity, painted) => new Pool(group, geometry, material, capacity, painted);
    this.pools = {
      cars: [0, 1, 2].map((t) => pool(cars.far[t], cars.materials.farOff, 40, true)),
      boxes: pool(boxCar(), cars.materials.farOff, 600, true),
      shadows: pool(cars.shadow.geometry, cars.shadow.material, 3 * 40 + 600), // one under each of those
      leaves: pool(oak.near, oak.leaf, 48, true),
      boughs: pool(oak.trunk, oak.bark, 48),
      crowns: pool(oak.speck, trees.farMat, 260, true),
      stems: pool(post(0.16, 0.24, 4.4, 5), oak.bark, 260),
      lamps: pool(mergeGeometries([post(0.08, 0.14, 7, 5), boxAt(0.08, 0.08, 1.2, 0, 7, 0.55), boxAt(0.34, 0.16, 0.55, 0, 6.98, 1.15)]), iron, 180),
      bulbs: pool(boxAt(0.26, 0.07, 0.42, 0, 6.87, 1.15), this.city.lampMat, 180), // lit with the city's own
      poles: pool(mergeGeometries([post(0.11, 0.17, 9.4, 5), boxAt(0.12, 0.12, 1.9, 0, 9, 0), boxAt(0.1, 0.1, 0.7, 0, 8.4, 0)]), timber, 180),
    };
    const wires = new THREE.BufferGeometry();
    wires.setAttribute('position', new THREE.BufferAttribute(new Float32Array(160 * WIRES.length * 4 * 6), 3).setUsage(THREE.DynamicDrawUsage));
    this.wires = new THREE.LineSegments(wires, new THREE.LineBasicMaterial({ color: 0x1d2024 }));
    this.wires.frustumCulled = false;
    this.wires.visible = false;
    group.add(this.wires);
    this.paint = cars.colors;
    this.greens = trees.greens[0];
    this.near = []; // what the player can bump into
    this.parked = []; // the cars drawn: the ones a shot can hit
    this.city.solids.movers.push(() => this.near);
    this.drawn = { x: 1e9, y: 0, z: 0 };
  }

  /** True under any hill of this chunk or its neighbours, where no street can be seen. */
  buried(chunk, x, z) {
    for (let i = chunk.ci - 1; i <= chunk.ci + 1; i++) {
      for (let j = chunk.cj - 1; j <= chunk.cj + 1; j++) {
        for (const h of this.chunks.get(`${i},${j}`)?.hills ?? []) {
          const dx = x - h.x, dz = z - h.z, c = Math.cos(h.yaw), s = Math.sin(h.yaw);
          if (((dx * c - dz * s) / h.rx) ** 2 + ((dx * s + dz * c) / h.rz) ** 2 < 1) return true;
        }
      }
    }
    return false;
  }

  /** What stands along every kerb of a chunk: worked out from its position, when first seen. */
  furnish(chunk) {
    const o = this.o, x0 = -o.half + chunk.ci * this.size, z0 = -o.half + chunk.cj * this.size;
    const rng = mulberry32((chunk.ci * 19349663) ^ (chunk.cj * 83492791) ^ 11);
    const country = chunk.kind === 'country';
    const street = { cars: [], trees: [], lamps: [], poles: [], wires: [] };
    const open = (x, z) => !o.isRiver(x) && !o.reserved(x, z);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
      const cx = x0 + o.pitch * (i + 0.5), cz = z0 + o.pitch * (j + 0.5);
      if (!open(cx, cz)) continue;
      for (const [nx, nz] of EDGES) {
        const tx = -nz, tz = nx, face = Math.atan2(nx, nz), along = Math.atan2(tx, tz);
        // t = along the kerb, out = beyond it (negative = on the pavement), as in the city
        const at = (t, out) => ({ x: cx + nx * (o.block / 2 + out) + tx * t, z: cz + nz * (o.block / 2 + out) + tz * t });
        const seen = (p) => !this.buried(chunk, p.x, p.z);
        for (let t = -27; t <= 27; t += 6.6) {
          if (rng() >= PARKED[chunk.kind]) continue;
          const p = at(t + (rng() - 0.5) * 0.8, 2.6 + (rng() - 0.5) * 0.2);
          const yaw = along + (rng() < 0.5 ? 0 : Math.PI), type = Math.floor(rng() * 3), tint = this.paint[Math.floor(rng() * this.paint.length)];
          if (seen(p)) street.cars.push({ x: p.x, y: 0, z: p.z, yaw, hw: 1, hl: 2.35, h: 1.7, type, color: tint, m: matrix(p.x, 0, p.z, 1, 1, 1, yaw), under: matrix(p.x, 0, p.z, 1, 1, 2.35, yaw), solid: { x: p.x, z: p.z, yaw, hw: 1, hl: 2.35, y0: 0, y1: 1.7 } });
        }
        for (const t of [-17, -4, 14]) {
          if (rng() >= (country ? 0.35 : 0.7)) continue;
          const p = at(t + rng() * 3, -0.9), s = 0.66 + rng() * 0.24, turn = rng() * 6, tint = this.greens[Math.floor(rng() * this.greens.length)];
          if (seen(p)) street.trees.push({ x: p.x, z: p.z, color: tint, m: matrix(p.x, 0, p.z, s, s, s, turn), solid: { x: p.x, z: p.z, r: 0.35 * s, y0: 0, y1: 3.2 * s } });
        }
        const upright = (list, t, out, r, h) => {
          const p = at(t, out);
          if (seen(p)) list.push({ x: p.x, z: p.z, m: matrix(p.x, 0, p.z, 1, 1, 1, face), solid: { x: p.x, z: p.z, r, y0: 0, y1: h } });
        };
        if (nx + nz < 0) { // lamps down one side of each street
          if (!country) for (const t of [-25, 7]) upright(street.lamps, t, -0.6, 0.15, 7);
          continue;
        }
        for (const t of [-36, 0, 36]) upright(street.poles, t, -0.45, 0.18, 9.4); // and the wires down the other
        const nextX = cx + tx * o.pitch, nextZ = cz + tz * o.pitch;
        const on = open(nextX, nextZ) && !o.skip(nextX - o.pitch / 2, nextZ - o.pitch / 2, o.pitch);
        for (const [t0, t1] of on ? [[-36, 0], [0, 36], [36, o.pitch - 36]] : [[-36, 0], [0, 36]]) {
          const a = at(t0, -0.45), b = at(t1, -0.45);
          if (seen(a) && seen(b)) street.wires.push([a.x, a.z, b.x, b.z, nx, nz]);
        }
      }
    }
    return street;
  }

  /** Refills the pools with whatever is close enough to be worth drawing. */
  dress(focus) {
    const pools = this.pools, high = (focus.y || 0) ** 2, reach = Math.max(...Object.values(SEE));
    const wires = this.wires.geometry.attributes.position, xyz = wires.array;
    let v = 0;
    for (const p of Object.values(pools).flat()) p.mesh.count = 0;
    this.near.length = this.parked.length = 0;
    const flat = (it) => (it.x - focus.x) ** 2 + (it.z - focus.z) ** 2;
    const bump = (it, d) => { if (d < BUMP * BUMP) this.near.push(it.solid); };

    for (const chunk of this.chunks.values()) {
      if (!chunk.kind) continue;
      const dx = Math.max(0, Math.abs(focus.x - (-this.o.half + (chunk.ci + 0.5) * this.size)) - this.size / 2);
      const dz = Math.max(0, Math.abs(focus.z - (-this.o.half + (chunk.cj + 0.5) * this.size)) - this.size / 2);
      if (dx * dx + dz * dz + high >= reach * reach) continue;
      const street = chunk.street ??= this.furnish(chunk);
      for (const c of street.cars) {
        if (c.gone) continue;
        const d = flat(c), seen = d + high;
        if (seen < SEE.box ** 2) this.parked.push(c);
        if (seen < SEE.car ** 2) pools.cars[c.type].add(c.m, c.color);
        else if (seen < SEE.box ** 2) pools.boxes.add(c.m, c.color);
        if (seen < SEE.box ** 2) pools.shadows.add(c.under);
        bump(c, d);
      }
      for (const t of street.trees) {
        const d = flat(t), seen = d + high;
        if (seen < SEE.leaf ** 2 && pools.leaves.mesh.count < pools.leaves.mesh.instanceMatrix.count) {
          pools.leaves.add(t.m, t.color);
          pools.boughs.add(t.m);
        } else if (seen < SEE.tree ** 2) {
          pools.crowns.add(t.m, t.color);
          pools.stems.add(t.m);
        }
        bump(t, d);
      }
      for (const l of street.lamps) {
        const d = flat(l);
        if (d + high < SEE.post ** 2) { pools.lamps.add(l.m); pools.bulbs.add(l.m); }
        bump(l, d);
      }
      for (const p of street.poles) {
        const d = flat(p);
        if (d + high < SEE.post ** 2) pools.poles.add(p.m);
        bump(p, d);
      }
      for (const [ax, az, bx, bz, nx, nz] of street.wires) {
        if (((ax + bx) / 2 - focus.x) ** 2 + ((az + bz) / 2 - focus.z) ** 2 + high >= SEE.wire ** 2) continue;
        if (v + WIRES.length * 4 * 6 > xyz.length) break;
        for (const [out, y] of WIRES) {
          for (let k = 0; k < 4; k++) {
            for (const t of [k / 4, (k + 1) / 4]) { // hanging a little between the poles
              xyz[v++] = ax + (bx - ax) * t + nx * out;
              xyz[v++] = y - 1.6 * t * (1 - t);
              xyz[v++] = az + (bz - az) * t + nz * out;
            }
          }
        }
      }
    }
    for (const p of Object.values(pools).flat()) p.end();
    this.wires.visible = v > 0;
    this.wires.geometry.setDrawRange(0, v / 3);
    wires.clearUpdateRanges();
    wires.addUpdateRange(0, v);
    wires.needsUpdate = true;
  }

  /** 'town' or 'country' for the block centred at x, z; null if empty; undefined if not built yet. */
  kindAt(x, z) {
    const chunk = this.chunks.get(`${Math.floor((x - this.origin) / this.size)},${Math.floor((z - this.origin) / this.size)}`);
    if (!chunk) return undefined;
    if (!chunk.kind || this.o.isRiver(x) || this.o.reserved(x, z)) return null;
    return chunk.kind === 'country' ? 'country' : 'town';
  }

  /** Builds the nearest missing chunks around the focus and drops those left far behind. */
  update(focus, limit = PER_FRAME) {
    const { half } = this.o, size = this.size;
    const far = (ci, cj) => Math.hypot(
      Math.max(0, Math.abs(focus.x - (-half + (ci + 0.5) * size)) - size / 2),
      Math.max(0, Math.abs(focus.z - (-half + (cj + 0.5) * size)) - size / 2));

    for (const [key, chunk] of this.chunks) {
      const d = far(chunk.ci, chunk.cj);
      if (chunk.detail) {
        const seen = Math.hypot(d, focus.y || 0); // climbing puts everything further away
        chunk.detail.visible = seen < DETAIL;
        chunk.trim.visible = seen < TRIM;
        chunk.leaves.visible = seen < 210;
        chunk.lumps.visible = !chunk.leaves.visible && seen < SPECKS;
        chunk.specks.visible = seen >= SPECKS;
        chunk.woodNear.visible = seen < WOOD_NEAR;
        chunk.woodFar.visible = !chunk.woodNear.visible;
        chunk.roofs.visible = seen < ROOFS;
        if (chunk.blocks) chunk.blocks.mesh.geometry = chunk.trim.visible ? chunk.blocks.near : this.geo.roofed;
      }
      if (d < RADIUS + size) continue;
      this.o.group.remove(chunk.group);
      chunk.group.traverse((m) => { if (m.isInstancedMesh) m.dispose(); });
      for (const b of chunk.boxes) this.city.removeBox(b);
      for (const s of chunk.solids || []) this.city.solids.remove(s);
      for (const s of chunk.spots || []) this.city.spots.remove(s);
      this.chunks.delete(key);
    }

    const at = (v) => Math.floor((v + half) / size), reach = Math.ceil(RADIUS / size);
    const missing = [];
    for (let ci = at(focus.x) - reach; ci <= at(focus.x) + reach; ci++) {
      for (let cj = at(focus.z) - reach; cj <= at(focus.z) + reach; cj++) {
        const d = far(ci, cj);
        if (d < RADIUS && !this.chunks.has(`${ci},${cj}`)) missing.push([d, ci, cj]);
      }
    }
    missing.sort((a, b) => a[0] - b[0]);
    for (const [, ci, cj] of missing.slice(0, limit)) {
      const chunk = this.make(ci, cj);
      chunk.ci = ci; chunk.cj = cj;
      this.chunks.set(`${ci},${cj}`, chunk);
      if (far(ci, cj) < SEE.box) this.drawn.x = 1e9; // close enough to need its kerbs filled
    }

    this.tendShore(focus);

    const last = this.drawn, y = focus.y || 0;
    if (Math.hypot(focus.x - last.x, y - last.y, focus.z - last.z) > 10) {
      this.drawn = { x: focus.x, y, z: focus.z };
      this.dress(focus);
    }
  }
}
