import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { carKit } from './vehicles.js';
import { wholeBike } from './driven.js';

// What is left of a vehicle that has been blown up: its own model with a front wheel gone, crushed
// and burnt by the shader. Every wreck has its own seed, so no two carry the same dents.

const PI = Math.PI;
export const SCOOTER = 8, MOTORBIKE = 9; // follow the eight styles of carKit()
const SCOOTER_SIZE = { hl: 1, hw: 0.4, h: 1.45 }, BIKE_SIZE = { hl: 1.02, hw: 0.38, h: 1.12 };

/**
 * One mesh out of [geometry, how much of it is painted, tint]. Without a tint it keeps its own
 * colours; `cut` says which triangles are missing, going by their middle.
 */
function burnt(parts, cut) {
  const list = parts.map(([source, paint, tint]) => {
    const g = source.index ? source.toNonIndexed() : source;
    const at = g.attributes, n = at.position.count, keep = [];
    for (let i = 0; i < n; i += 3) {
      const mid = (get) => (at.position[get](i) + at.position[get](i + 1) + at.position[get](i + 2)) / 3;
      if (!cut?.(mid('getX'), mid('getY'), mid('getZ'))) keep.push(i, i + 1, i + 2);
    }
    const out = { position: [], normal: [], color: [], skin: [] };
    for (const i of keep) {
      out.position.push(at.position.getX(i), at.position.getY(i), at.position.getZ(i));
      out.normal.push(at.normal.getX(i), at.normal.getY(i), at.normal.getZ(i));
      const rgb = tint || [at.color.getX(i), at.color.getY(i), at.color.getZ(i)];
      out.color.push(...rgb);
      // on the one-mesh versions, pure white is what takes the vehicle's colour
      out.skin.push(paint === 'white' ? (rgb[0] === 1 && rgb[1] === 1 && rgb[2] === 1 ? 1 : 0) : paint);
    }
    const geo = new THREE.BufferGeometry();
    for (const [name, size] of [['position', 3], ['normal', 3], ['color', 3], ['skin', 1]]) geo.setAttribute(name, new THREE.Float32BufferAttribute(out[name], size));
    return geo;
  });
  return mergeGeometries(list, false);
}

let kit;
/** Built once: near and far mesh, and size, for each style of carKit() and then one scooter and one motorbike. */
export function wreckKit(scooter) {
  if (kit) return kit;
  const cars = carKit(), soot = [0.006, 0.006, 0.007], lens = [0.03, 0.03, 0.032];
  const wheelOff = ({ z, r }, half) => (x, y, at) => x < -half && y < r * 2 + 0.04 && Math.abs(at - z) < r + 0.1;
  kit = {
    near: cars.types.map((t, i) => {
      const off = wheelOff(cars.axles[i], cars.size[i].hw * 0.62);
      return mergeGeometries([burnt([[t.trim, 0]], off), burnt([[t.body, 1], [t.glass, 0, soot], [t.lamps, 0, lens]])], false);
    }),
    far: cars.far.map((g, i) => burnt([[g, 'white']], wheelOff(cars.axles[i], cars.size[i].hw * 0.62))),
    size: [...cars.size, SCOOTER_SIZE, BIKE_SIZE],
  };
  kit.near.push(burnt([[scooter, 0]]), burnt([[wholeBike(), 'white']]));
  kit.far.push(kit.near[SCOOTER], kit.near[MOTORBIKE]);
  return kit;
}

const CRUSH = /* glsl */`
  uniform float uDent, uSeed, uTall;
  /** Waves of a few lengths through the metal, and the roof pushed in. Bends the normal to match. */
  vec3 crush(vec3 p, inout vec3 n) {
    vec3 d = vec3(0.0), g = vec3(0.0);
    #define WAVE(K, PH, D) { float w = dot(K, p) + PH; d += D * sin(w); g += K * (cos(w) * dot(D, n)); }
    #define FOLD(K, PH, D) { float w = dot(K, p) + PH, s = sin(w); d += D * abs(s); g += K * (cos(w) * sign(s) * dot(D, n)); }
    WAVE(vec3(1.7, 1.1, 2.1), uSeed * 6.0, vec3(0.06, 0.05, 0.05))
    WAVE(vec3(-2.9, 2.3, 1.3), uSeed * 13.0, vec3(0.05, 0.03, 0.06))
    FOLD(vec3(2.1, -2.7, 3.3), uSeed * 21.0, vec3(0.07, 0.06, 0.05))
    FOLD(vec3(-4.6, 1.9, 5.7), uSeed * 34.0, vec3(0.03, 0.035, 0.03))
    float high = smoothstep(0.55, 1.0, p.y / uTall);
    d.y -= min(uTall, 2.0) * high * (0.13 + 0.1 * sin(p.z * 1.1 + uSeed * 9.0) + 0.05 * sin(p.x * 2.3 + uSeed * 17.0));
    n = normalize(n - g * uDent);
    return p + d * uDent;
  }`;

const NOISE = /* glsl */`
  float lattice(vec3 p) { p = fract(p * vec3(0.1031, 0.11369, 0.13787)); p += dot(p, p.yzx + 19.19); return fract((p.x + p.y) * p.z); }
  float mottle(vec3 p) {
    vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(lattice(i), lattice(i + vec3(1,0,0)), f.x), mix(lattice(i + vec3(0,1,0)), lattice(i + vec3(1,1,0)), f.x), f.y),
      mix(mix(lattice(i + vec3(0,0,1)), lattice(i + vec3(1,0,1)), f.x), mix(lattice(i + vec3(0,1,1)), lattice(i + vec3(1,1,1)), f.x), f.y), f.z);
  }`;

/**
 * uPaint: its colour when whole. uDent: 0 whole to 1 crushed. uChar: 0 paint to 1 burnt out.
 * uHeat: how brightly the seams glow. uGone: 0 there to 1 crumbled away. Returns the material and
 * the one its shadow is drawn with, both reading the same uniforms.
 */
export function wreckMaterial() {
  const u = Object.fromEntries(['uDent', 'uSeed', 'uTall', 'uChar', 'uHeat', 'uGone'].map((k) => [k, { value: 0 }]));
  u.uPaint = { value: new THREE.Color() };
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0.35, side: THREE.DoubleSide });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, u);
    shader.vertexShader = `attribute float skin;\nvarying float vSkin;\nvarying vec3 vAt;\n${CRUSH}\n${shader.vertexShader}`
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = normal;\n vec3 crushed = crush(position, objectNormal);')
      .replace('#include <begin_vertex>', 'vec3 transformed = crushed;\n vSkin = skin;\n vAt = position;');
    shader.fragmentShader = `uniform vec3 uPaint;\nuniform float uSeed, uChar, uHeat, uGone;\nvarying float vSkin;\nvarying vec3 vAt;\n${NOISE}\n${shader.fragmentShader}`
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 spot = vAt + uSeed * 40.0;
        // each layer turned against the last and pushed about by it, so that no grid shows
        float broad = mottle(spot * 1.7);
        vec3 bent = vec3(spot.x * 0.8 + spot.z * 0.6, spot.y, spot.z * 0.8 - spot.x * 0.6) + broad * 0.35;
        float mid = mottle(bent * 5.5);
        vec3 skew = vec3(bent.x, bent.y * 0.8 + bent.z * 0.6, bent.z * 0.8 - bent.y * 0.6) + mid * 0.09;
        float fine = mottle(skew * 17.0) * 0.6 + mottle(skew.zxy * 39.0) * 0.4;
        if (uGone > 0.0 && mid * 0.6 + fine * 0.4 < uGone * 1.05) discard;
        diffuseColor.rgb *= mix(vec3(1.0), uPaint, vSkin);
        // the paint burns off in patches, and never quite all of it
        float patchy = broad * 0.6 + mid * 0.3 + fine * 0.1;
        float charred = smoothstep(-0.06, 0.06, uChar * 0.86 - patchy * 0.9 + (1.0 - vSkin) * 0.12);
        vec3 soot = vec3(0.011, 0.0105, 0.01) * (0.6 + fine);
        soot = mix(soot, vec3(0.115, 0.047, 0.02) * (0.5 + 0.8 * fine), vSkin * smoothstep(0.5, 0.78, mid * 0.65 + broad * 0.35) * 0.85); // bare metal, already rusting
        soot = mix(soot, vec3(0.1, 0.097, 0.092) * (0.6 + 0.8 * fine), vSkin * smoothstep(0.5, 0.85, broad * 0.7 + mid * 0.3) * 0.5); // ash
        diffuseColor.rgb = mix(diffuseColor.rgb * (0.55 + 0.45 * (1.0 - uChar)), soot, charred);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = mix(0.38, 0.93, charred);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n metalnessFactor *= 1.0 - 0.7 * charred;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        // a few places still red-hot, mostly low down and in the hollows
        float seam = pow(1.0 - abs(mid * 2.0 - 1.0), 14.0) * smoothstep(0.5, 0.75, broad) * smoothstep(0.35, 0.7, fine);
        totalEmissiveRadiance += vec3(1.1, 0.16, 0.012) * seam * uHeat * charred;`);
  };
  material.customProgramCacheKey = () => 'wreck';
  const shadow = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });
  shadow.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, u);
    shader.vertexShader = `${CRUSH}\n${shader.vertexShader}`
      .replace('#include <begin_vertex>', 'vec3 flatNormal = vec3(0.0, 1.0, 0.0);\n vec3 transformed = crush(position, flatNormal);');
  };
  shadow.customProgramCacheKey = () => 'wreck-shadow';
  return { material, shadow, u };
}

/** Bits that fly off: a torn sheet of bodywork, and a wheel. Both about a metre across. */
export function scraps() {
  const sheet = new THREE.PlaneGeometry(1, 0.7, 5, 4), p = sheet.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), edge = Math.max(Math.abs(x) * 2, Math.abs(y) / 0.35);
    const torn = edge > 0.99 ? 0.82 + 0.18 * Math.sin(i * 7.7) : 1;
    p.setXYZ(i, x * torn, y * torn, 0.14 * Math.cos(x * 3) + 0.05 * Math.sin(i * 4.1));
  }
  const tyre = new THREE.TorusGeometry(0.3, 0.115, 7, 14), rim = new THREE.CylinderGeometry(0.2, 0.2, 0.13, 10).rotateX(PI / 2);
  const tint = (g, rgb) => {
    const flat = g.toNonIndexed(), a = new Float32Array(flat.attributes.position.count * 3);
    flat.deleteAttribute('uv');
    for (let i = 0; i < a.length; i += 3) a.set(rgb, i);
    flat.setAttribute('color', new THREE.BufferAttribute(a, 3));
    flat.computeVertexNormals();
    return flat;
  };
  return { sheet: tint(sheet, [1, 1, 1]), wheel: mergeGeometries([tint(tyre, [0.008, 0.008, 0.009]), tint(rim, [0.12, 0.11, 0.1])], false) };
}

/** A burnt patch on the road, blotchy and ragged. */
export function scorchTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const g = canvas.getContext('2d');
  let seed = 11;
  const next = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 60; i++) {
    const a = next() * PI * 2, d = next() ** 0.7 * 40, r = 8 + next() * 20 * (1 - d / 70);
    const x = 64 + Math.cos(a) * d, y = 64 + Math.sin(a) * d, blob = g.createRadialGradient(x, y, 0, x, y, r);
    blob.addColorStop(0, 'rgba(255,255,255,0.3)');
    blob.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = blob;
    g.fillRect(0, 0, 128, 128);
  }
  return new THREE.CanvasTexture(canvas);
}
