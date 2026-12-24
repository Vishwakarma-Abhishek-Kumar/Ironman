import * as THREE from 'three';
import { mulberry32, glowColor } from '../core/util.js';
import { loadTex, loadImage } from './assets.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Traffic, plantTrees } from './props.js';
import { Crowd } from './people.js';
import { Solids } from './solids.js';
import { StreetProps } from './streetProps.js';
import { Tiled } from './tiles.js';
import { matrix, buildDressing, buildBridges, buildClockTower, buildStadium, buildHarbour, Boats } from './districts.js';
import { Outskirts } from './outskirts.js';
import { parkedCars } from './vehicles.js';
import { makeKit, Sink, building, house } from './buildings.js';

export const PITCH = 104;      // block + road
export const BLOCK = 80;
export const ROAD = PITCH - BLOCK;
export const N = 28;           // blocks per axis
export const HALF = (N * PITCH) / 2;
export const SHORE = HALF + 150; // water begins east of this x
export const CEILING = 720;
export const CORE = 700;       // missions stay within this distance of the centre
const RIVER_I = 8;             // this column of blocks is water
export const RIVER_X = -HALF + PITCH / 2 + RIVER_I * PITCH;
const RIVER_MIN = RIVER_X - BLOCK / 2, RIVER_MAX = RIVER_X + BLOCK / 2;

export const isRiver = (x) => x > RIVER_MIN && x < RIVER_MAX;

// The bridges arch over the river so that boats pass underneath.
const RISE = 3.6;  // deck height over the channel
const RAMP = 20;   // metres of slope at each bank
export function riverRise(x) {
  if (!isRiver(x)) return 0;
  const t = Math.min(1, Math.min(x - RIVER_MIN, RIVER_MAX - x) / RAMP);
  return RISE * t * t * (3 - 2 * t);
}
/** Height of a bridge road surface at (x, z), or 0 where there is no bridge. */
export function deckAt(x, z) {
  const rise = riverRise(x);
  if (!rise) return 0;
  const k = Math.round((z + HALF) / PITCH);
  return k >= 0 && k <= N && Math.abs(z - (k * PITCH - HALF)) <= ROAD / 2 ? rise : 0;
}

/** Which part of town a block belongs to. */
export function districtAt(x, z) {
  if (isRiver(x)) return 'river';
  if (x < RIVER_X) return 'old';
  if (z < -620) return 'park';
  if (x > 720) return 'harbour';
  return Math.hypot(x, z) < 560 ? 'downtown' : 'midtown';
}

const WINDOW_SHADER_VERT_HEAD = /* glsl */`
varying vec3 vWPos;
varying vec3 vWNormal;
varying vec2 vSeed;
`;
const WINDOW_SHADER_FRAG_HEAD = /* glsl */`
varying vec3 vWPos;
varying vec3 vWNormal;
varying vec2 vSeed;
uniform float uNight;
uniform vec3 uWinA;
uniform vec3 uWinB;
uniform sampler2D uWallMap;
uniform sampler2D uWallRough;
float h21(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
float gWin = 0.0;
float gWallRough = 0.85;
`;

function makeWindowMaterial(uniforms) {
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, metalness: 0.0 });
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = WINDOW_SHADER_VERT_HEAD + shader.vertexShader.replace(
      '#include <project_vertex>',
      `#include <project_vertex>
      vec4 wp4 = vec4(transformed, 1.0);
      vec3 wn = objectNormal;
      #ifdef USE_INSTANCING
        wp4 = instanceMatrix * wp4;
        wn = mat3(instanceMatrix) * wn;
        vSeed = instanceMatrix[3].xz;
      #else
        vSeed = vec2(0.0);
      #endif
      wp4 = modelMatrix * wp4;
      vWPos = wp4.xyz;
      vWNormal = normalize(mat3(modelMatrix) * wn);`
    );
    shader.fragmentShader = WINDOW_SHADER_FRAG_HEAD + shader.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
      vec3 glowAdd = vec3(0.0);
      {
        float side = 1.0 - step(0.5, abs(vWNormal.y));
        float hc = abs(vWNormal.x) > 0.5 ? vWPos.z : vWPos.x;
        float kind = h21(floor(vSeed * 0.37) + 1.7);           // façade style per building
        float curtain = step(0.6, kind);                         // glass curtain wall
        float cw = mix(3.3, 1.9, curtain);
        vec2 g = vec2(hc / cw, (vWPos.y - 1.0) / 3.9);
        vec2 cell = floor(g);
        vec2 f = fract(g);
        float mx = mix(0.2, 0.04, curtain), my0 = mix(0.24, 0.1, curtain), my1 = mix(0.8, 0.97, curtain);
        vec2 aa = fwidth(g);
        float wx = smoothstep(mx - aa.x, mx + aa.x, f.x) - smoothstep(1.0 - mx - aa.x, 1.0 - mx + aa.x, f.x);
        float wy = smoothstep(my0 - aa.y, my0 + aa.y, f.y) - smoothstep(my1 - aa.y, my1 + aa.y, f.y);
        float win = wx * wy * step(1.0, cell.y);
        // far away the grid is smaller than a pixel: fade to its average to avoid shimmer
        float farMix = clamp(max(aa.x, aa.y) * 2.2 - 0.3, 0.0, 1.0);
        win = mix(win, (1.0 - 2.0 * mx) * (my1 - my0), farMix) * side;
        gWin = win;

        vec2 wuv = vec2(hc, vWPos.y) / 9.0;
        vec3 wallTex = texture2D(uWallMap, side > 0.5 ? wuv : vWPos.xz / 9.0).rgb;
        gWallRough = texture2D(uWallRough, wuv).g;
        vec3 wall = diffuseColor.rgb * (0.45 + wallTex * 1.25);
        // floor slabs, sill shadow and grime near the street
        wall *= 1.0 - 0.3 * side * (1.0 - step(0.07, f.y)) * (1.0 - farMix);
        wall *= mix(0.55, 1.0, smoothstep(0.0, 18.0, vWPos.y));
        if (side < 0.5) wall = vec3(0.09, 0.095, 0.1) * (0.6 + wallTex);
        float lintel = smoothstep(my1 - 0.18, my1, f.y);
        vec3 glass = mix(vec3(0.16, 0.24, 0.32), vec3(0.28, 0.3, 0.3), h21(floor(vSeed * 0.11))) * (0.8 + 0.3 * h21(cell + 9.1) * (1.0 - farMix));
        glass *= 1.0 - 0.45 * lintel * (1.0 - curtain) * (1.0 - farMix);
        diffuseColor.rgb = mix(wall, glass, win);

        float r = h21(cell + vSeed * 0.173 + vWNormal.xz * 7.0);
        float lit = step(0.72, r);
        vec3 wc = mix(uWinA, uWinB, step(0.72, h21(cell * 1.31 + vSeed)));
        float blind = 0.55 + 0.45 * smoothstep(0.15, 0.85, f.y);
        float litAmt = mix(lit * blind * (0.25 + 0.75 * h21(cell + 3.7)), 0.15, farMix);
        glowAdd = wc * win * litAmt * max(uNight - 0.15, 0.0) * 1.1;
        float lobby = side * (1.0 - step(3.8, vWPos.y)) * step(0.5, vWPos.y) * step(0.12, fract(hc / 4.5));
        glowAdd += uWinA * lobby * uNight * 0.22;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.05, 0.06, 0.07), lobby);
        gWin = max(gWin, lobby);
      }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
      roughnessFactor = mix(clamp(gWallRough * 1.15, 0.5, 1.0), 0.07, gWin);`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
      metalnessFactor = mix(0.0, 0.85, gWin);`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      totalEmissiveRadiance += glowAdd;`);
  };
  return mat;
}

/** Sidewalk and lane markings painted over photographed asphalt; one tile = one city block + road. */
function roadTexture(asphalt) {
  const S = 2048;
  const c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d');
  const px = S / PITCH;
  const road = (ROAD / 2) * px;
  const fill = (x, y, w, h, tint, mode = 'multiply') => {
    g.globalCompositeOperation = mode; g.fillStyle = tint; g.fillRect(x, y, w, h);
    g.globalCompositeOperation = 'source-over';
  };
  if (asphalt) {
    const tile = 6 * px;
    for (let x = 0; x < S; x += tile) for (let y = 0; y < S; y += tile) g.drawImage(asphalt, x, y, tile, tile);
  } else { g.fillStyle = '#3a3d42'; g.fillRect(0, 0, S, S); }
  // sidewalk paving
  const inner = S - road * 2;
  g.fillStyle = '#8f8d87'; g.fillRect(road, road, inner, inner);
  for (let i = 0; i < 14000; i++) {
    const v = 110 + Math.random() * 60;
    g.fillStyle = `rgba(${v},${v - 2},${v - 8},0.35)`;
    g.fillRect(road + Math.random() * inner, road + Math.random() * inner, 3, 3);
  }
  g.strokeStyle = 'rgba(40,40,40,0.35)'; g.lineWidth = 1.5;
  for (let v = road; v <= S - road; v += 2 * px) {
    g.beginPath(); g.moveTo(v, road); g.lineTo(v, S - road); g.stroke();
    g.beginPath(); g.moveTo(road, v); g.lineTo(S - road, v); g.stroke();
  }
  // block interior paving
  const sw = 4.5 * px;
  fill(road + sw, road + sw, S - (road + sw) * 2, S - (road + sw) * 2, '#a9a7a2');
  // kerb
  g.strokeStyle = '#c4c2bc'; g.lineWidth = 0.35 * px; g.strokeRect(road, road, inner, inner);
  // gutters
  g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 0.6 * px; g.strokeRect(road - 0.45 * px, road - 0.45 * px, inner + 0.9 * px, inner + 0.9 * px);
  // centre double line + lane dashes (tile edges are road centre lines)
  g.fillStyle = 'rgba(214,170,60,0.9)';
  const lw = 0.14 * px;
  const a0 = road + 4 * px, len = S - a0 * 2;
  for (const o of [0.18 * px, S - 0.18 * px - lw]) { g.fillRect(a0, o, len, lw); g.fillRect(o, a0, lw, len); }
  g.fillStyle = 'rgba(225,225,220,0.8)';
  for (let v = a0; v < S - a0 - 3 * px; v += 7 * px) {
    for (const o of [6 * px, S - 6 * px - lw]) { g.fillRect(v, o, 3 * px, lw); g.fillRect(o, v, lw, 3 * px); }
  }
  // zebra crossings
  for (let t = 1; t < road - 0.6 * px; t += 1.5 * px) {
    for (const x of [road + 0.4 * px, S - road - 3.4 * px]) {
      g.fillRect(x, t, 3 * px, 0.7 * px); g.fillRect(x, S - t - 0.7 * px, 3 * px, 0.7 * px);
      g.fillRect(t, x, 0.7 * px, 3 * px); g.fillRect(S - t - 0.7 * px, x, 0.7 * px, 3 * px);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  return tex;
}

export class City {
  constructor(scene, seed = 7) {
    this.solids = new Solids();
    // the sea ends where the outer chunks begin again
    this.seaEnd = -HALF + Math.ceil((SHORE + 900 + HALF) / (PITCH * 4)) * PITCH * 4;
    this.scene = scene;
    this.rng = mulberry32(seed);
    this.boxes = [];          // collision AABBs
    this.grid = new Map();
    this.roofs = [];          // candidate roof spots {x,y,z,w,d}
    this.parks = [];
    this.uniforms = {
      uNight: { value: 0.8 },
      uWinA: { value: new THREE.Color(0xffd9a0).multiplyScalar(1.4) },
      uWinB: { value: new THREE.Color(0x9fd8ff).multiplyScalar(1.3) },
      uWallMap: { value: loadTex('concrete_tile_facade_diff_1k', { srgb: true }) },
      uWallRough: { value: loadTex('concrete_tile_facade_rough_1k') },
    };
    this.group = new THREE.Group();
    scene.add(this.group);
    this.t = 0;
  }

  key(i, j) { return (i + 500) * 1000 + (j + 500); }
  cellOf(v) { return Math.floor((v + HALF) / PITCH); }

  /** keep: list it in this.boxes, the permanent city that the minimap draws. */
  /** True over open water: the river or the sea, unless on a bridge, the pier or the jetty. `feet` is the height of the soles. */
  waterAt(x, z, feet = 0) {
    const river = isRiver(x);
    if (!river && !(x > SHORE && x < this.seaEnd)) return false;
    const k = Math.round((z + HALF) / PITCH);
    if (river && k >= 0 && k <= N && Math.abs(z - (k * PITCH - HALF)) <= ROAD / 2 && feet > deckAt(x, z) - 1.2) return false;
    for (const b of this.boxesNear(x, z)) {
      if (!b.deck && x > b.minX && x < b.maxX && z > b.minZ && z < b.maxZ && b.maxY > 0 && feet > b.maxY - 1.2) return false;
    }
    return true;
  }

  /** The x of the nearest dry ground, going straight across from over water. */
  shoreFrom(x) {
    if (isRiver(x)) return x < RIVER_X ? RIVER_MIN - 3 : RIVER_MAX + 3;
    return x - SHORE < this.seaEnd - x ? SHORE - 5 : this.seaEnd + 3;
  }

  /** Gives everything that is not a building a body, so that nothing can be walked or flown through. */
  solidify(bridges) {
    const solids = this.solids, street = this.street, lanterns = () => street.enabled;
    for (const [x, z] of this.treeSpots) solids.tree(x, z);
    for (const [x, z] of this.poles) solids.post(x, z, 0.22, deckAt(x, z) + 7.3, deckAt(x, z), () => !street.enabled);
    const posts = { lamp: [0.2, 4.4], hydrant: [0.22, 0.75], trash: [0.34, 1.05] };
    const blocks = { bench: [1, 0.35, 0.95], planter: [0.75, 0.3, 0.75], barrier: [0.9, 0.28, 0.85], utility: [0.42, 0.28, 1.4] };
    for (const [kind, [r, h]] of Object.entries(posts)) for (const it of street.items[kind]) solids.post(it.x, it.z, r, h, 0, lanterns);
    for (const [kind, [hw, hl, h]] of Object.entries(blocks)) for (const it of street.items[kind]) solids.block(it.x, it.z, it.yaw, hw, hl, h, 0, lanterns);
    const furniture = this.people.furniture;
    for (const t of furniture.table) solids.post(t.x, t.z, 0.45, 0.85);
    for (const c of furniture.chair) solids.post(c.x, c.z, 0.24, 0.95);
    for (const b of furniture.bench) solids.block(b.x, b.z, b.yaw, 0.85, 0.3, 0.95);
    // bridge rails, following the arch
    for (const z of bridges) {
      for (const side of [-1, 1]) {
        for (let x = RIVER_MIN; x < RIVER_MAX - 0.1; x += 4) {
          const y = riverRise(x + 2);
          solids.block(x + 2, z + side * (ROAD / 2 - 0.3), 0, 2, 0.12, y + 1.15, y - 0.5);
        }
      }
    }
    const wall = { x: SHORE, z: 0, yaw: 0, hw: 3, hl: 6, y0: -2, y1: 1.8 };
    solids.movers.push(
      (p) => this.people.near,
      (p) => this.traffic.near,
      (p) => this.boats.near(p),
      // the sea wall runs on for ever, broken only where the pier and jetty leave it
      (p) => (Math.abs(p.x - SHORE) < 6 && Math.abs(p.z) > 15 && Math.abs(p.z - 640) > 7 ? [Object.assign(wall, { z: p.z })] : []),
      (p) => (this.others?.() || []).filter((e) => e.alive && Math.abs(e.pos.x - p.x) < 12 && Math.abs(e.pos.z - p.z) < 12)
        .map((e) => ({ x: e.pos.x, z: e.pos.z, r: e.radius * 0.8, y0: e.pos.y - e.radius, y1: e.pos.y + e.radius })),
    );
  }

  addBox(minX, maxX, minZ, maxZ, minY, maxY, keep = true) {
    const b = { minX, maxX, minZ, maxZ, minY, maxY };
    if (keep) this.boxes.push(b);
    const i0 = this.cellOf(minX), i1 = this.cellOf(maxX), j0 = this.cellOf(minZ), j1 = this.cellOf(maxZ);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const k = this.key(i, j);
      if (!this.grid.has(k)) this.grid.set(k, []);
      this.grid.get(k).push(b);
    }
    return b;
  }

  removeBox(b) {
    for (let i = this.cellOf(b.minX); i <= this.cellOf(b.maxX); i++) for (let j = this.cellOf(b.minZ); j <= this.cellOf(b.maxZ); j++) {
      const list = this.grid.get(this.key(i, j));
      const at = list ? list.indexOf(b) : -1;
      if (at >= 0) list.splice(at, 1);
    }
  }

  boxesNear(x, z) { return this.grid.get(this.key(this.cellOf(x), this.cellOf(z))) || EMPTY; }

  pointInside(p) {
    if (p.y <= 0) return true;
    for (const b of this.boxesNear(p.x, p.z)) {
      if (p.x > b.minX && p.x < b.maxX && p.z > b.minZ && p.z < b.maxZ && p.y < b.maxY && p.y > b.minY) return true;
    }
    return false;
  }

  /** Top of whatever stands at (x, z). Pass y so that someone under a bridge is not lifted onto it. */
  heightAt(x, z, y) {
    const deck = deckAt(x, z);
    let h = y === undefined || y > deck - 1.2 ? deck : 0;
    for (const b of this.boxesNear(x, z)) if (!b.deck && x > b.minX && x < b.maxX && z > b.minZ && z < b.maxZ) h = Math.max(h, b.maxY);
    return h;
  }

  /** Pushes a sphere out of buildings. Returns {hit, nx, ny, nz} using the deepest contact. */
  collideSphere(pos, r, out) {
    out.hit = false; out.nx = 0; out.ny = 0; out.nz = 0;
    const ci = this.cellOf(pos.x), cj = this.cellOf(pos.z);
    for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
      const list = this.grid.get(this.key(ci + di, cj + dj));
      if (!list) continue;
      for (const b of list) {
        const qx = Math.max(b.minX, Math.min(pos.x, b.maxX));
        const qy = Math.max(b.minY, Math.min(pos.y, b.maxY));
        const qz = Math.max(b.minZ, Math.min(pos.z, b.maxZ));
        let dx = pos.x - qx, dy = pos.y - qy, dz = pos.z - qz;
        let d2 = dx * dx + dy * dy + dz * dz;
        if (d2 >= r * r) continue;
        let d = Math.sqrt(d2);
        if (d < 1e-4) {
          // center inside: push out along least-penetration axis
          const pen = [pos.x - b.minX, b.maxX - pos.x, pos.y - b.minY, b.maxY - pos.y, pos.z - b.minZ, b.maxZ - pos.z];
          let m = 0; for (let k = 1; k < 6; k++) if (pen[k] < pen[m]) m = k;
          dx = dy = dz = 0;
          if (m === 0) dx = -1; else if (m === 1) dx = 1; else if (m === 2) dy = -1; else if (m === 3) dy = 1; else if (m === 4) dz = -1; else dz = 1;
          const push = pen[m] + r;
          pos.x += dx * push; pos.y += dy * push; pos.z += dz * push;
          out.hit = true; out.nx = dx; out.ny = dy; out.nz = dz;
          continue;
        }
        dx /= d; dy /= d; dz /= d;
        const push = r - d;
        pos.x += dx * push; pos.y += dy * push; pos.z += dz * push;
        out.hit = true; out.nx = dx; out.ny = dy; out.nz = dz;
      }
    }
    return out;
  }

  /** Line-of-sight check by sampling. */
  lineClear(a, b, step = 8) {
    const d = a.distanceTo(b);
    const n = Math.ceil(d / step);
    const p = _v;
    for (let i = 1; i < n; i++) {
      p.lerpVectors(a, b, i / n);
      if (this.pointInside(p)) return false;
    }
    return true;
  }

  roadLine(k) { return -HALF + k * PITCH; }

  randomStreetPoint() {
    const r = this.rng;
    const axisX = Math.random() < 0.5;
    const line = this.roadLine(1 + Math.floor(Math.random() * (N - 1)));
    const along = -HALF + 30 + Math.random() * (N * PITCH - 60);
    return axisX ? new THREE.Vector3(along, 0, line) : new THREE.Vector3(line, 0, along);
  }

  randomRoof(maxDist = HALF) {
    for (let tries = 0; tries < 50; tries++) {
      const r = this.roofs[Math.floor(Math.random() * this.roofs.length)];
      if (Math.hypot(r.x, r.z) < maxDist) return r;
    }
    return this.roofs[0];
  }

  // ------------------------------------------------------------
  async build(progress = () => {}) {
    const rng = this.rng;
    const g = this.group;

    // Ground: road surface mapped by world position, so it lines up across the river and bridges
    const tex = roadTexture(await loadImage('asphalt_02_diff_1k'));
    const detail = PITCH / 6;
    const groundMat = new THREE.MeshStandardMaterial({
      map: tex, roughness: 1, metalness: 0,
      normalMap: loadTex('asphalt_02_nor_gl_1k', { repeat: detail }), normalScale: new THREE.Vector2(0.7, 0.7),
      roughnessMap: loadTex('asphalt_02_rough_1k', { repeat: detail }),
    });
    this.groundMat = groundMat;
    const road = (x0, x1, z0, z1, segments = 1) => {
      const geo = new THREE.PlaneGeometry(x1 - x0, z1 - z0, segments).rotateX(-Math.PI / 2).translate((x0 + x1) / 2, 0, (z0 + z1) / 2);
      const p = geo.attributes.position, uv = geo.attributes.uv;
      for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) + HALF) / PITCH, (HALF - p.getZ(i)) / PITCH);
      if (segments > 1) {
        for (let i = 0; i < p.count; i++) p.setY(i, riverRise(p.getX(i)));
        geo.computeVertexNormals();
      }
      const mesh = new THREE.Mesh(geo, groundMat);
      mesh.receiveShadow = true;
      g.add(mesh);
    };
    const edge = HALF; // the outskirts carry the streets on from here
    road(-edge, RIVER_MIN, -edge, edge);
    road(RIVER_MAX, edge, -edge, edge);
    const lines = Array.from({ length: N + 1 }, (_, k) => this.roadLine(k));
    for (const line of lines) road(RIVER_MIN, RIVER_MAX, line - ROAD / 2, line + ROAD / 2, 40);

    const landMat = new THREE.MeshStandardMaterial({ color: 0x1b2420, roughness: 1 });
    const flat = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    this.land = [0, 1].map(() => {
      const land = new THREE.Mesh(flat, landMat);
      land.position.y = -0.4; // far enough under the streets that the two never flicker
      land.receiveShadow = true;
      g.add(land);
      return land;
    });

    this.water = new THREE.Mesh(flat, new THREE.MeshStandardMaterial({ color: 0x0b2236, roughness: 0.12, metalness: 0.6 }));
    this.water.position.y = -1.2;
    g.add(this.water);
    this.river = new THREE.Mesh(flat, this.water.material);
    this.river.position.set(RIVER_X, -1.2, 0);
    g.add(this.river);
    this.follow({ x: 0, z: 0 });

    // sea wall + pier
    const concrete = new THREE.MeshStandardMaterial({ color: 0x4b4f55, roughness: 0.85 });
    const wall = new THREE.Mesh(new THREE.BoxGeometry(6, 3, 1), concrete);
    wall.position.set(SHORE, 0.3, 0); wall.receiveShadow = true; wall.scale.z = 9000; g.add(wall);
    this.seaWall = wall;
    const pierLen = 340;
    const pier = new THREE.Mesh(new THREE.BoxGeometry(pierLen, 2, 28), new THREE.MeshStandardMaterial({ color: 0x5a4636, roughness: 0.9 }));
    pier.position.set(SHORE + pierLen / 2, 1, 0); pier.castShadow = pier.receiveShadow = true; g.add(pier);
    this.addBox(SHORE, SHORE + pierLen, -14, 14, -2, 2);
    const wheel = new THREE.Mesh(new THREE.TorusGeometry(38, 1.2, 8, 48), new THREE.MeshStandardMaterial({ color: 0xdfe6ee, metalness: 0.6, roughness: 0.35, emissive: 0x3fe0ff, emissiveIntensity: 0.0 }));
    wheel.position.set(SHORE + pierLen - 60, 44, 0); wheel.rotation.y = Math.PI / 2; g.add(wheel);
    const spokes = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 76, 6), wheel.material);
    for (let i = 0; i < 6; i++) { const s = spokes.clone(); s.rotation.x = (i / 6) * Math.PI; wheel.add(s); }
    const wheelLights = new THREE.Mesh(new THREE.TorusGeometry(38.6, 0.35, 6, 96), new THREE.MeshBasicMaterial({ color: glowColor(0xff6bd5, 2.5) }));
    wheel.add(wheelLights);
    this.wheel = wheel;
    this.wheelGlow = wheelLights;
    this.addBox(SHORE + pierLen - 64, SHORE + pierLen - 56, -40, 40, 4, 84);

    progress(0.15, 'LAYING STREET GRID');
    await tick();

    // Buildings
    const winMat = makeWindowMaterial(this.uniforms);
    this.winMat = winMat;
    this.kit = makeKit(winMat);
    const sink = new Sink((x, z, w, d, y0, y1) => this.addBox(x - w / 2, x + w / 2, z - d / 2, z + d / 2, y0, y1));
    const palette = [0xa9a7a2, 0x8b8781, 0xc2b8a3, 0x6e7178, 0xb59a7f, 0x8f9aa3, 0x585c63, 0x9c6f5a, 0x7d8791, 0xd0ccc2].map((c) => new THREE.Color(c));
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), ps = new THREE.Vector3();
    const antennas = [];
    const containers = [], helipads = [];
    const brick = [0x9c5a44, 0xb77a55, 0x8a4a3a, 0xc9a577, 0xa8624a, 0xd3c2a0].map((c) => new THREE.Color(c));
    const tiles = [0x8a3f2c, 0x6e3226, 0x9a5a35, 0x4d4a52].map((c) => new THREE.Color(c));
    const shed = [0x77838d, 0x5f7387, 0x8d9296, 0x6d665c].map((c) => new THREE.Color(c));

    const treesPos = [];
    const centerI = N / 2 - 1, centerJ = N / 2 - 1;
    for (let i = 0; i < N; i++) {
      for (let j = 0; j < N; j++) {
        const cx = -HALF + PITCH / 2 + i * PITCH;
        const cz = -HALF + PITCH / 2 + j * PITCH;
        const dist = Math.hypot(cx, cz);
        const density = Math.exp(-Math.pow(dist / 520, 2));
        const district = districtAt(cx, cz);
        if (district === 'river') continue;
        if (i === centerI && j === centerJ) { this.buildSpire(cx, cz); continue; }
        if (i === centerI + 1 && j === centerJ) { this.parks.push({ x: cx, z: cz, plaza: true }); continue; }
        if (i === CLOCK_I && j === CLOCK_J) { this.parks.push({ x: cx, z: cz, square: true }); buildClockTower(g, this, cx, cz); continue; }
        const parkChance = district === 'park' ? 0.62 : 0.07 + (1 - density) * 0.05;
        if (rng() < parkChance) {
          this.parks.push({ x: cx, z: cz });
          const n = district === 'park' ? 34 : 26;
          for (let t = 0; t < n; t++) {
            const dx = (rng() - 0.5) * (BLOCK - 10), dz = (rng() - 0.5) * (BLOCK - 10), size = 0.7 + rng() * 0.8;
            const ring = Math.max(Math.abs(dx), Math.abs(dz));
            if (ring > 29.5 && ring < 34.5) continue; // where the benches stand and the joggers run
            treesPos.push([cx + dx, cz + dz, size]);
          }
          continue;
        }
        const inner = BLOCK - 8;
        if (district === 'old') {
          // tight rows of low brick houses with pitched roofs
          const lot = inner / 3;
          for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) {
            if (a === 1 && b === 1) continue; // inner courtyard
            const lx = cx - inner / 2 + lot * (a + 0.5), lz = cz - inner / 2 + lot * (b + 0.5);
            const w = lot * (0.82 + rng() * 0.14), d = lot * (0.82 + rng() * 0.14);
            house(sink, rng, lx, lz, w, d, 9 + rng() * 14, brick[Math.floor(rng() * brick.length)], tiles[Math.floor(rng() * tiles.length)]);
          }
          continue;
        }
        if (district === 'harbour') {
          if (rng() < 0.45) {
            // container yard
            for (let a = -2; a <= 2; a++) for (let b = -1; b <= 1; b++) {
              const stack = Math.floor(rng() * 4);
              for (let k = 0; k < stack; k++) containers.push({ x: cx + a * 13, y: k * 2.9, z: cz + b * 23, w: 6, h: 2.8, d: 18 });
              if (stack) this.addBox(cx + a * 13 - 3, cx + a * 13 + 3, cz + b * 23 - 9, cz + b * 23 + 9, 0, stack * 2.9);
            }
          } else {
            for (const s of [-1, 1]) {
              // warehouse: long shed with a ridged roof, vents and loading doors
              const h = 9 + rng() * 9, sz = cz + s * inner * 0.26, col = shed[Math.floor(rng() * shed.length)];
              sink.add('body', cx, 0, sz, inner * 0.92, h, inner * 0.4, col);
              sink.solid(cx, sz, inner * 0.92, inner * 0.4, 0, h);
              sink.add('cap', cx, h - 0.2, sz, inner * 0.95, 0.7, inner * 0.43, col);
              sink.add('crown', cx, h + 0.5, sz, inner * 0.92, 3.5, inner * 0.4, col);
              for (let v = -2; v <= 2; v++) {
                sink.add('plant', cx + v * 12, h + 0.5, sz + inner * 0.14, 2.2, 1.8, 2.2);
                sink.add('door', cx + v * 13, 0, sz + s * (inner * 0.2 + 0.05), 5, 4.5, 0.2);
              }
              this.roofs.push({ x: cx, y: h + 3, z: sz, w: inner * 0.92, d: inner * 0.4 });
            }
          }
          continue;
        }
        const split = density > 0.55 ? (rng() < 0.4 ? 1 : 2) : (rng() < 0.5 ? 2 : 3);
        const lot = inner / split;
        for (let a = 0; a < split; a++) {
          for (let b = 0; b < split; b++) {
            const lx = cx - inner / 2 + lot * (a + 0.5);
            const lz = cz - inner / 2 + lot * (b + 0.5);
            const w = lot * (0.72 + rng() * 0.24);
            const d = lot * (0.72 + rng() * 0.24);
            let h = 10 + Math.pow(rng(), 1.6) * ((district === 'park' ? 14 : 26) + 250 * density);
            if (rng() < 0.12) h *= 0.45;
            if (split === 1) h *= 1.25;
            const col = palette[Math.floor(rng() * palette.length)];
            const roof = building(sink, rng, lx, lz, w, d, h, col);
            this.roofs.push(roof);
            if (roof.flat && roof.y > 60 && roof.y < 190 && roof.w > 16 && rng() < 0.14) helipads.push({ x: lx, y: roof.y + 4.2, z: lz, r: Math.min(roof.w, roof.d) * 0.4 });
            else if (roof.flat && roof.y > 110 && rng() < 0.6) antennas.push([lx, roof.y, lz, 8 + rng() * 22]);
          }
        }
      }
    }
    // each kind of part is tiled, so what is behind the camera or too far to see costs nothing
    this.architecture = Object.entries(sink.parts).map(([kind, items]) => {
      const part = this.kit[kind];
      return new Tiled(g, items, [{ geometry: part.geometry, material: part.material, shadow: part.shadow, to: part.to }], 832);
    });

    progress(0.45, 'RAISING SKYLINE');
    await tick();

    // Antennas + blinking beacons
    const antMesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.25, 0.4, 1, 5).translate(0, 0.5, 0), new THREE.MeshStandardMaterial({ color: 0x777b80, metalness: 0.7, roughness: 0.4 }), antennas.length);
    this.beaconMat = new THREE.MeshBasicMaterial({ color: glowColor(0xff2a2a, 3) });
    const beacons = new THREE.InstancedMesh(new THREE.SphereGeometry(0.9, 8, 6), this.beaconMat, antennas.length);
    antennas.forEach(([x, y, z, h], k) => {
      m4.compose(ps.set(x, y, z), q, sc.set(1, h, 1)); antMesh.setMatrixAt(k, m4);
      m4.compose(ps.set(x, y + h, z), q, sc.set(1, 1, 1)); beacons.setMatrixAt(k, m4);
      this.addBox(x - 0.5, x + 0.5, z - 0.5, z + 0.5, y, y + h);
    });
    g.add(antMesh, beacons);

    // Parks
    const slab = new THREE.PlaneGeometry(BLOCK - 8, BLOCK - 8).rotateX(-Math.PI / 2);
    const above = { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4 };
    const grass = new THREE.MeshStandardMaterial({ color: 0x24432b, roughness: 1, ...above });
    const paving = new THREE.MeshStandardMaterial({
      color: 0xd6d0c4, roughness: 0.95, metalness: 0, ...above,
      map: loadTex('asphalt_02_diff_1k', { srgb: true, repeat: 14 }),
      normalMap: loadTex('asphalt_02_nor_gl_1k', { repeat: 14 }), normalScale: new THREE.Vector2(0.4, 0.4),
    });
    for (const [material, list] of [[grass, this.parks.filter((p) => !p.plaza && !p.square)], [paving, this.parks.filter((p) => p.plaza || p.square)]]) {
      const mesh = new THREE.InstancedMesh(slab, material, list.length);
      list.forEach((p, i) => mesh.setMatrixAt(i, matrix(p.x, 0.04, p.z)));
      mesh.receiveShadow = true;
      mesh.computeBoundingSphere();
      g.add(mesh);
    }
    this.plaza = this.parks.find((p) => p.plaza);
    // flat inlay, so feet are never buried in it
    const ring = new THREE.Mesh(new THREE.RingGeometry(15.75, 16.25, 96), new THREE.MeshBasicMaterial({ color: glowColor(0x3fe0ff, 1.1) }));
    ring.rotation.x = -Math.PI / 2; ring.position.set(this.plaza.x, 0.07, this.plaza.z); g.add(ring);
    this.trees = plantTrees(g, treesPos);
    this.treeSpots = treesPos;

    buildDressing(g, { containers, helipads });
    buildBridges(g, this, { minX: RIVER_MIN, maxX: RIVER_MAX, lines, road: ROAD, rise: riverRise });
    this.bridgeLines = lines;
    buildStadium(g, this, 120, -HALF - 210);
    buildHarbour(g, this, { shore: SHORE, half: HALF });
    this.boats = new Boats(g, { shore: SHORE, riverX: RIVER_X, half: HALF });

    progress(0.6, 'WIRING STREETLIGHTS');
    await tick();

    // Streetlights
    const poles = [];
    for (let k = 0; k <= N; k++) {
      const line = this.roadLine(k);
      for (let a = -HALF + 20; a < HALF; a += 34) {
        const side = Math.abs(Math.floor(a / 34)) % 2 === 0 ? 1 : -1;
        poles.push([a, line + side * (ROAD / 2 - 1.5)]);
        if (!isRiver(line + side * (ROAD / 2 - 1.5))) poles.push([line + side * (ROAD / 2 - 1.5), a + 17]);
      }
    }
    const poleGeo = mergeGeometries([
      new THREE.CylinderGeometry(0.08, 0.14, 7, 6).translate(0, 3.5, 0),
      new THREE.CylinderGeometry(0.22, 0.24, 0.5, 6).translate(0, 0.25, 0),
      new THREE.CylinderGeometry(0.24, 0.12, 0.3, 6).translate(0, 7, 0),
    ]);
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x30343a, metalness: 0.5, roughness: 0.6 });
    this.lampMat = new THREE.MeshBasicMaterial({ color: glowColor(0xffc985, 2.4) });
    const poleMesh = new Tiled(g, poles.map(([x, z]) => ({ x, z, matrix: matrix(x, deckAt(x, z), z) })),
      [{ geometry: poleGeo, material: poleMat, to: 260 }]);
    const lampMesh = new Tiled(g, poles.map(([x, z]) => ({ x, z, matrix: matrix(x, deckAt(x, z) + 7.1, z) })), [
      { geometry: new THREE.SphereGeometry(0.28, 8, 6).scale(1, 0.7, 1), material: this.lampMat, to: 260 },
      { geometry: new THREE.OctahedronGeometry(0.42), material: this.lampMat, from: 260, to: 1400 },
    ]);
    this.lampTiles = [poleMesh, lampMesh];
    this.poles = poles;
    this.plainLamps = [poleMesh.group, lampMesh.group]; // swapped for scanned lanterns on medium/high quality

    // Pier lamps
    for (let x = SHORE + 20; x < SHORE + pierLen; x += 30) {
      for (const s of [-1, 1]) {
        const l = new THREE.Mesh(new THREE.SphereGeometry(0.8, 8, 6), this.lampMat);
        l.position.set(x, 6, s * 12); g.add(l);
        const p = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 4), poleMat); p.position.set(x, 4, s * 12); g.add(p);
      }
    }

    progress(0.75, 'STARTING TRAFFIC');
    await tick();
    this.buildTraffic();

    progress(0.9, 'CALIBRATING SENSORS');
    await tick();
    this.outskirts = new Outskirts(this, {
      group: g, pitch: PITCH, block: BLOCK, half: HALF, groundMat: this.groundMat, buildingMat: this.winMat,
      isRiver, kit: this.kit, riverMin: RIVER_MIN, riverMax: RIVER_MAX,
      // the designed city, and a stretch of open sea east of it
      skip: (x0, z0, size) => (x0 >= -HALF && x0 < HALF && z0 >= -HALF && z0 < HALF) || (x0 + size > HALF && x0 < SHORE + 900),
      reserved: (x, z) => Math.abs(x - 120) < 200 && Math.abs(z + HALF + 210) < 170, // the stadium
    });
    this.outskirts.update(this.plaza, Infinity);
    this.updateTiles(this.plaza);
    this.buildMinimapImage();
  }

  buildSpire(cx, cz) {
    const g = this.group;
    const H = 400;
    const mat = new THREE.MeshStandardMaterial({ color: 0x56687c, metalness: 0.85, roughness: 0.42 });
    const base = new THREE.Mesh(new THREE.CylinderGeometry(16, 28, 60, 6), mat);
    base.position.set(cx, 30, cz); base.castShadow = true; g.add(base);
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(5, 15, H - 60, 6), mat);
    shaft.position.set(cx, 60 + (H - 60) / 2, cz); shaft.castShadow = true; g.add(shaft);
    const bandMat = new THREE.MeshBasicMaterial({ color: glowColor(0x3fe0ff, 2.6) });
    this.spireBands = [];
    for (let i = 0; i < 7; i++) {
      const y = 80 + i * 45;
      const r = 15 - (y - 60) / (H - 60) * 10 + 0.4;
      const band = new THREE.Mesh(new THREE.TorusGeometry(r, 0.5, 6, 6), bandMat);
      band.rotation.x = Math.PI / 2; band.rotation.z = Math.PI / 6;
      band.position.set(cx, y, cz); g.add(band); this.spireBands.push(band);
    }
    const tip = new THREE.Mesh(new THREE.ConeGeometry(5, 50, 6), mat);
    tip.position.set(cx, H + 25, cz); g.add(tip);
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(2.5, 12, 8), bandMat);
    beacon.position.set(cx, H + 52, cz); g.add(beacon);
    this.spire = { x: cx, z: cz, h: H + 50 };
    this.addBox(cx - 26, cx + 26, cz - 26, cz + 26, 0, 60);
    this.addBox(cx - 13, cx + 13, cz - 13, cz + 13, 60, 200);
    this.addBox(cx - 8, cx + 8, cz - 8, cz + 8, 200, H + 50);
    this.roofs.push({ x: cx, y: 60, z: cz + 22, w: 6, d: 6 });
  }

  buildTraffic() {
    this.traffic = new Traffic(this.group, { deck: deckAt, N, PITCH, ROAD, HALF });
    const middle = this.spire;
    this.people = new Crowd(this.group, {
      N, PITCH, ROAD, HALF, parks: this.parks, trees: this.treeSpots,
      skip: (x, z) => isRiver(x) || (middle && Math.hypot(x - middle.x, z - middle.z) < 1),
      blocked: (x, z) => this.pointInside({ x, y: 0.9, z }) || this.waterAt(x, z, 0),
    });
    const spire = this.spire;
    this.street = new StreetProps(this.group, { N, PITCH, BLOCK, HALF },
      (x, z) => isRiver(x) || (spire && Math.hypot(x - spire.x, z - spire.z) < 1),
      (...box) => this.addBox(...box), {
        material: this.lampMat,
        replaces: this.plainLamps,
      });
    // cars at the kerb, solid to walk into
    this.parked = parkedCars(this.group, this.street.items.car);
    for (const c of this.street.items.car) {
      const alongX = Math.abs(Math.sin(c.yaw)) > 0.5;
      const hx = alongX ? 2.4 : 1.05, hz = alongX ? 1.05 : 2.4;
      this.addBox(c.x - hx, c.x + hx, c.z - hz, c.z + hz, 0, 1.8);
    }
    this.solidify(this.bridgeLines);
  }

  /** Keeps the land, sea, river and sea wall under the player however far they fly. */
  follow(focus) {
    const span = 14000;
    const west = Math.min(-HALF - 5000, focus.x - 6000), east = Math.max(SHORE + 5000, focus.x + 6000);
    const strip = (mesh, x0, x1) => { mesh.position.x = (x0 + x1) / 2; mesh.position.z = focus.z; mesh.scale.set(x1 - x0, 1, span); };
    strip(this.land[0], west, RIVER_MIN);
    strip(this.land[1], RIVER_MAX, SHORE);
    strip(this.water, SHORE, east);
    strip(this.river, RIVER_MIN, RIVER_MAX);
    if (this.seaWall) this.seaWall.position.z = focus.z;
  }

  updateTiles(focus) {
    this.trees.update(focus);
    for (const t of this.lampTiles) t.update(focus);
    for (const t of this.architecture) t.update(focus);
  }

  updateTraffic(dt, focus) {
    this.traffic.update(dt, focus);
    this.people.update(dt, focus, this.traffic.clock);
    this.street.update(focus);
    this.parked.update(focus);
  }

  buildMinimapImage() {
    const S = 1024;
    const c = document.createElement('canvas'); c.width = c.height = S;
    const g = c.getContext('2d');
    const W = SHORE + 420 + HALF + 60;
    this.mapScale = S / W;           // px per unit
    this.mapOrigin = -HALF - 60;     // world x/z at pixel 0
    const tx = (v) => (v - this.mapOrigin) * this.mapScale;
    g.fillStyle = '#0a1420'; g.fillRect(0, 0, S, S);
    g.fillStyle = '#0b2a40'; g.fillRect(tx(SHORE), 0, S, S);
    g.fillStyle = '#141e2a'; g.fillRect(tx(-HALF), tx(-HALF), N * PITCH * this.mapScale, N * PITCH * this.mapScale);
    g.fillStyle = '#0b2a40';
    g.fillRect(tx(RIVER_MIN), 0, BLOCK * this.mapScale, S);
    g.fillStyle = '#3a3128';
    for (let k = 0; k <= N; k++) g.fillRect(tx(RIVER_MIN), tx(this.roadLine(k) - ROAD / 2), BLOCK * this.mapScale, ROAD * this.mapScale);
    g.fillStyle = '#1c4a2a';
    for (const p of this.parks) g.fillRect(tx(p.x - BLOCK / 2), tx(p.z - BLOCK / 2), BLOCK * this.mapScale, BLOCK * this.mapScale);
    for (const b of this.boxes) {
      if (b.maxY < 5) continue;
      const l = Math.min(1, b.maxY / 260);
      g.fillStyle = `rgba(${90 + l * 120},${130 + l * 110},${160 + l * 90},0.85)`;
      g.fillRect(tx(b.minX), tx(b.minZ), Math.max(1, (b.maxX - b.minX) * this.mapScale), Math.max(1, (b.maxZ - b.minZ) * this.mapScale));
    }
    g.fillStyle = '#5a4636'; g.fillRect(tx(SHORE), tx(-14), 340 * this.mapScale, 28 * this.mapScale);
    this.mapImage = c;
  }

  setNight(n) { this.uniforms.uNight.value = n; }

  update(dt, t, focus) {
    this.t = t;
    this.updateTraffic(dt, focus);
    this.updateTiles(focus);
    this.boats.update(dt);
    this.follow(focus);
    this.outskirts.update(focus);
    const blink = Math.sin(t * 3) > 0.3 ? 3 : 0.2;
    this.beaconMat.color.setRGB(blink, 0.1 * blink, 0.1 * blink);
    if (this.wheel) this.wheel.rotation.x += dt * 0.08;
    if (this.wheelGlow) this.wheelGlow.material.color.setHSL((t * 0.05) % 1, 0.8, 0.5).multiplyScalar(2.6);
    if (this.spireBands) this.spireBands.forEach((b, i) => { b.scale.setScalar(1 + Math.sin(t * 2 - i * 0.6) * 0.04); });
  }
}

/** Yield to the browser; falls back to a timer when the tab is in the background (rAF paused). */
export function tick() {
  return new Promise((r) => {
    let done = false;
    const go = () => { if (!done) { done = true; r(); } };
    requestAnimationFrame(go);
    setTimeout(go, 60);
  });
}

const CLOCK_I = 4, CLOCK_J = 14;
const EMPTY = [];
const _v = new THREE.Vector3();
