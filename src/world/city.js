import * as THREE from 'three';
import { mulberry32, glowColor } from '../core/util.js';
import { loadTex, loadImage } from './assets.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Traffic, Crowd, plantTrees } from './props.js';
import { StreetProps } from './streetProps.js';

export const PITCH = 104;      // block + road
export const BLOCK = 80;
export const ROAD = PITCH - BLOCK;
export const N = 14;           // blocks per axis
export const HALF = (N * PITCH) / 2;
export const SHORE = HALF + 150; // water begins east of this x
export const CEILING = 720;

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

  addBox(minX, maxX, minZ, maxZ, minY, maxY) {
    const b = { minX, maxX, minZ, maxZ, minY, maxY };
    this.boxes.push(b);
    const i0 = this.cellOf(minX), i1 = this.cellOf(maxX), j0 = this.cellOf(minZ), j1 = this.cellOf(maxZ);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const k = this.key(i, j);
      if (!this.grid.has(k)) this.grid.set(k, []);
      this.grid.get(k).push(b);
    }
    return b;
  }

  boxesNear(x, z) { return this.grid.get(this.key(this.cellOf(x), this.cellOf(z))) || EMPTY; }

  pointInside(p) {
    if (p.y <= 0) return true;
    for (const b of this.boxesNear(p.x, p.z)) {
      if (p.x > b.minX && p.x < b.maxX && p.z > b.minZ && p.z < b.maxZ && p.y < b.maxY && p.y > b.minY) return true;
    }
    return false;
  }

  heightAt(x, z) {
    let h = 0;
    for (const b of this.boxesNear(x, z)) if (x > b.minX && x < b.maxX && z > b.minZ && z < b.maxZ) h = Math.max(h, b.maxY);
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

    // Ground
    const tex = roadTexture(await loadImage('asphalt_02_diff_1k'));
    const groundRepeat = (N * PITCH + ROAD) / 6;
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(N * PITCH + ROAD, N * PITCH + ROAD), new THREE.MeshStandardMaterial({
      map: tex, roughness: 1, metalness: 0,
      normalMap: loadTex('asphalt_02_nor_gl_1k', { repeat: groundRepeat }), normalScale: new THREE.Vector2(0.7, 0.7),
      roughnessMap: loadTex('asphalt_02_rough_1k', { repeat: groundRepeat }),
    }));
    this.groundMat = ground.material;
    tex.offset.set(-ROAD / 2 / PITCH, -ROAD / 2 / PITCH);
    tex.repeat.set(N + ROAD / PITCH, N + ROAD / PITCH);
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    g.add(ground);

    const outerW = SHORE + 3000;
    const land = new THREE.Mesh(new THREE.PlaneGeometry(outerW, 6000), new THREE.MeshStandardMaterial({ color: 0x1b2420, roughness: 1 }));
    land.rotation.x = -Math.PI / 2;
    land.position.set(SHORE - outerW / 2, -0.06, 0);
    land.receiveShadow = true;
    g.add(land);

    this.water = new THREE.Mesh(new THREE.PlaneGeometry(4000, 6000, 1, 1), new THREE.MeshStandardMaterial({ color: 0x0b2236, roughness: 0.12, metalness: 0.6 }));
    this.water.rotation.x = -Math.PI / 2;
    this.water.position.set(SHORE + 2000, -1.2, 0);
    g.add(this.water);

    // sea wall + pier
    const concrete = new THREE.MeshStandardMaterial({ color: 0x4b4f55, roughness: 0.85 });
    const wall = new THREE.Mesh(new THREE.BoxGeometry(6, 3, 6000), concrete);
    wall.position.set(SHORE, 0.3, 0); wall.receiveShadow = true; g.add(wall);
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
    const unit = new THREE.BoxGeometry(1, 1, 1); unit.translate(0, 0.5, 0);
    const MAXB = 2600;
    const bMesh = new THREE.InstancedMesh(unit, winMat, MAXB);
    bMesh.castShadow = true; bMesh.receiveShadow = true;
    const palette = [0xa9a7a2, 0x8b8781, 0xc2b8a3, 0x6e7178, 0xb59a7f, 0x8f9aa3, 0x585c63, 0x9c6f5a, 0x7d8791, 0xd0ccc2].map((c) => new THREE.Color(c));
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), ps = new THREE.Vector3();
    let bi = 0;
    const antennas = [];
    const place = (x, z, w, d, y0, h, col) => {
      if (bi >= MAXB) return;
      ps.set(x, y0, z); sc.set(w, h, d); m4.compose(ps, q, sc);
      bMesh.setMatrixAt(bi, m4); bMesh.setColorAt(bi, col); bi++;
      this.addBox(x - w / 2, x + w / 2, z - d / 2, z + d / 2, y0, y0 + h);
    };

    const treesPos = [];
    const centerI = N / 2 - 1, centerJ = N / 2 - 1;
    for (let i = 0; i < N; i++) {
      for (let j = 0; j < N; j++) {
        const cx = -HALF + PITCH / 2 + i * PITCH;
        const cz = -HALF + PITCH / 2 + j * PITCH;
        const dist = Math.hypot(cx, cz);
        const density = Math.exp(-Math.pow(dist / 520, 2));
        if (i === centerI && j === centerJ) { this.buildSpire(cx, cz); continue; }
        if (i === centerI + 1 && j === centerJ) { this.parks.push({ x: cx, z: cz, plaza: true }); continue; }
        if (rng() < 0.07 + (1 - density) * 0.05) {
          this.parks.push({ x: cx, z: cz });
          for (let t = 0; t < 26; t++) treesPos.push([cx + (rng() - 0.5) * (BLOCK - 10), cz + (rng() - 0.5) * (BLOCK - 10), 0.7 + rng() * 0.8]);
          continue;
        }
        const inner = BLOCK - 8;
        const split = density > 0.55 ? (rng() < 0.4 ? 1 : 2) : (rng() < 0.5 ? 2 : 3);
        const lot = inner / split;
        for (let a = 0; a < split; a++) {
          for (let b = 0; b < split; b++) {
            const lx = cx - inner / 2 + lot * (a + 0.5);
            const lz = cz - inner / 2 + lot * (b + 0.5);
            const w = lot * (0.72 + rng() * 0.24);
            const d = lot * (0.72 + rng() * 0.24);
            let h = 10 + Math.pow(rng(), 1.6) * (26 + 250 * density);
            if (rng() < 0.12) h *= 0.45;
            if (split === 1) h *= 1.25;
            const col = palette[Math.floor(rng() * palette.length)];
            place(lx, lz, w, d, 0, h, col);
            let top = h, tw = w, td = d;
            if (h > 70 && rng() < 0.55) {
              const h2 = h * (0.18 + rng() * 0.3);
              tw = w * (0.55 + rng() * 0.2); td = d * (0.55 + rng() * 0.2);
              place(lx, lz, tw, td, h, h2, col);
              top = h + h2;
              if (top > 150 && rng() < 0.5) {
                const h3 = top * 0.12;
                place(lx, lz, tw * 0.5, td * 0.5, top, h3, col);
                top += h3;
              }
            }
            if (top > 110 && rng() < 0.6) antennas.push([lx, top, lz, 8 + rng() * 22]);
            this.roofs.push({ x: lx, y: top, z: lz, w: tw, d: td });
          }
        }
      }
    }
    bMesh.count = bi;
    bMesh.instanceMatrix.needsUpdate = true;
    if (bMesh.instanceColor) bMesh.instanceColor.needsUpdate = true;
    bMesh.computeBoundingSphere();
    g.add(bMesh);
    this.buildingMesh = bMesh;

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
    const grass = new THREE.MeshStandardMaterial({ color: 0x24432b, roughness: 1 });
    const plazaMat = new THREE.MeshStandardMaterial({
      color: 0xd6d0c4, roughness: 0.95, metalness: 0,
      map: loadTex('asphalt_02_diff_1k', { srgb: true, repeat: 14 }),
      normalMap: loadTex('asphalt_02_nor_gl_1k', { repeat: 14 }), normalScale: new THREE.Vector2(0.4, 0.4),
    });
    for (const p of this.parks) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(BLOCK - 8, BLOCK - 8), p.plaza ? plazaMat : grass);
      m.rotation.x = -Math.PI / 2; m.position.set(p.x, 0.04, p.z); m.receiveShadow = true; g.add(m);
      if (p.plaza) {
        // flat inlay, so feet are never buried in it
        const ring = new THREE.Mesh(new THREE.RingGeometry(15.75, 16.25, 96), new THREE.MeshBasicMaterial({ color: glowColor(0x3fe0ff, 1.1) }));
        ring.rotation.x = -Math.PI / 2; ring.position.set(p.x, 0.07, p.z); g.add(ring);
        this.plaza = p;
      }
    }
    plantTrees(g, treesPos);

    progress(0.6, 'WIRING STREETLIGHTS');
    await tick();

    // Streetlights
    const poles = [];
    for (let k = 0; k <= N; k++) {
      const line = this.roadLine(k);
      for (let a = -HALF + 20; a < HALF; a += 34) {
        const side = ((a / 34) | 0) % 2 === 0 ? 1 : -1;
        poles.push([a, line + side * (ROAD / 2 - 1.5)]);
        poles.push([line + side * (ROAD / 2 - 1.5), a + 17]);
      }
    }
    const poleMesh = new THREE.InstancedMesh(mergeGeometries([
      new THREE.CylinderGeometry(0.08, 0.14, 7, 8).translate(0, 3.5, 0),
      new THREE.CylinderGeometry(0.22, 0.24, 0.5, 8).translate(0, 0.25, 0),
      new THREE.CylinderGeometry(0.24, 0.12, 0.3, 8).translate(0, 7, 0),
    ]), new THREE.MeshStandardMaterial({ color: 0x30343a, metalness: 0.5, roughness: 0.6 }), poles.length);
    this.lampMat = new THREE.MeshBasicMaterial({ color: glowColor(0xffc985, 2.4) });
    const lampMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(0.28, 10, 8).scale(1, 0.7, 1), this.lampMat, poles.length);
    poles.forEach(([x, z], k) => {
      m4.compose(ps.set(x, 0, z), q, sc.set(1, 1, 1)); poleMesh.setMatrixAt(k, m4);
      m4.compose(ps.set(x, 7.1, z), q, sc.set(1, 1, 1)); lampMesh.setMatrixAt(k, m4);
    });
    g.add(poleMesh, lampMesh);
    this.plainLamps = [poleMesh, lampMesh]; // swapped for scanned lanterns on medium/high quality

    // Pier lamps
    for (let x = SHORE + 20; x < SHORE + pierLen; x += 30) {
      for (const s of [-1, 1]) {
        const l = new THREE.Mesh(new THREE.SphereGeometry(0.8, 8, 6), this.lampMat);
        l.position.set(x, 6, s * 12); g.add(l);
        const p = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 4), poleMesh.material); p.position.set(x, 4, s * 12); g.add(p);
      }
    }

    progress(0.75, 'STARTING TRAFFIC');
    await tick();
    this.buildTraffic();

    progress(0.9, 'CALIBRATING SENSORS');
    await tick();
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
    this.traffic = new Traffic(this.group, { N, PITCH, ROAD, HALF });
    this.people = new Crowd(this.group, { N, PITCH, ROAD, HALF });
    const spire = this.spire;
    this.street = new StreetProps(this.group, { N, PITCH, BLOCK, HALF },
      (x, z) => spire && Math.hypot(x - spire.x, z - spire.z) < 1,
      (...box) => this.addBox(...box), {
        material: this.lampMat,
        replaces: this.plainLamps,
      });
  }

  updateTraffic(dt, focus) {
    this.traffic.update(dt);
    this.people.update(dt, focus);
    this.street.update(focus);
  }

  buildMinimapImage() {
    const S = 512;
    const c = document.createElement('canvas'); c.width = c.height = S;
    const g = c.getContext('2d');
    const W = SHORE + 420 + HALF + 60;
    this.mapScale = S / W;           // px per unit
    this.mapOrigin = -HALF - 60;     // world x/z at pixel 0
    const tx = (v) => (v - this.mapOrigin) * this.mapScale;
    g.fillStyle = '#0a1420'; g.fillRect(0, 0, S, S);
    g.fillStyle = '#0b2a40'; g.fillRect(tx(SHORE), 0, S, S);
    g.fillStyle = '#141e2a'; g.fillRect(tx(-HALF), tx(-HALF), N * PITCH * this.mapScale, N * PITCH * this.mapScale);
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

const EMPTY = [];
const _v = new THREE.Vector3();
