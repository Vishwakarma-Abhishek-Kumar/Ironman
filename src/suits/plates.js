import * as THREE from 'three';

// The armour of the suits he unlocks: helmet, chest, shoulders, forearms and shins, over the body he always has.
// tools/vikrant/suits makes the files. Every piece hangs on one joint; all of a kind are one mesh, tied to his
// own skeleton (hero.js), so a suit costs a handful of draw calls.

const files = new Map();

/** The pieces of a suit, by its name. The geometry is shared by everyone who wears it. */
export function loadPlates(name) {
  if (!files.has(name)) {
    const file = fetch(`${import.meta.env.BASE_URL}models/suits/${name}.suit`).then((r) => { if (!r.ok) throw new Error(`${name}.suit: ${r.status}`); return r.arrayBuffer(); }).then(read);
    file.catch(() => files.delete(name));
    files.set(name, file);
  }
  return files.get(name);
}

function read(buffer) {
  const size = new DataView(buffer).getUint32(0, true), from = 4 + size;
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, size)));
  const linear = Uint16Array.from({ length: 256 }, (_, i) => { const c = i / 255; return Math.round(65535 * (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)); });
  const groups = head.groups.map(({ kind, light, points: n, corners, at }) => {
    let o = from + at;
    const take = (Type, count) => { const a = new Type(buffer, o, count); o += Math.ceil(a.byteLength / 4) * 4; return a; };
    const place = take(Int16Array, n * 3), index = take(n > 65535 ? Uint32Array : Uint16Array, corners), normal = take(Int8Array, n * 3), color = take(Uint8Array, n * 3), piece = take(Uint8Array, n * 2), spill = head.spill ? take(Uint8Array, n) : new Uint8Array(n), joint = take(Uint8Array, n);
    const g = new THREE.BufferGeometry(), skin = new Uint8Array(n * 4), weight = new Uint8Array(n * 4);
    for (let i = 0; i < n; i++) { skin[i * 4] = joint[i]; weight[i * 4] = 255; }
    g.setIndex(new THREE.BufferAttribute(index, 1));
    g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(place, (v) => v / 12000), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(Float32Array.from(normal, (v) => v / 120), 3));
    g.setAttribute('color', new THREE.BufferAttribute(Uint16Array.from(color, (v) => linear[v]), 3, true));
    g.setAttribute('piece', new THREE.BufferAttribute(Float32Array.from(piece, (v) => v / 255), 2));
    g.setAttribute('spill', new THREE.BufferAttribute(Uint8Array.from(spill), 1, true));
    g.setAttribute('skinIndex', new THREE.BufferAttribute(skin, 4));
    g.setAttribute('skinWeight', new THREE.BufferAttribute(weight, 4, true));
    return { kind, light: !!light, geometry: g };
  });
  return { joints: head.joints, groups, sleek: !!head.sleek };
}

/**
 * Dark metal under studio lamps, wherever he is: two tall ones at his sides, one over him, and the suit's own light
 * along his outline and on the metal beside its lines. Lamps and light are added to what the place itself gives.
 */
export const LAMPS = /* glsl */`
vec3 lamps(vec3 n, vec3 v, vec3 base, vec3 tint) {
  vec3 r = reflect(-v, n);
  float high = smoothstep(-0.55, 0.1, r.y) * smoothstep(0.98, 0.7, r.y);
  float left = smoothstep(0.13, 0.05, abs(r.x + 0.72)) * high, right = smoothstep(0.09, 0.03, abs(r.x - 0.8)) * high, top = smoothstep(0.80, 0.90, r.y + r.z * 0.25);
  float edge = pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 3.0);
  return (vec3(0.75, 0.86, 1.0) * (left * 0.6 + top * 0.08) + mix(vec3(1.0), tint, 0.6) * right * 0.6) * (base * 2.4 + 0.022) + tint * edge * 0.42;
}
`;

export const NOISE = /* glsl */`
float spot(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
float cloud(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(spot(i), spot(i + vec2(1, 0)), f.x), mix(spot(i + vec2(0, 1)), spot(i + 1.0), f.x), f.y); }
`;

/** Fire on a curtain: `at` is how far along it, how high, and a number of its own. Tongues that lick, lean and are torn off, and sparks over them. */
export const FIRE = /* glsl */`${NOISE}
vec4 flames(vec3 at, float t, float on) {
  float y = at.y, x = at.x * 13.0 + at.z * 37.0, heat = 0.0;
  x += (cloud(vec2(x * 0.8, y * 2.4 - t * 1.9)) - 0.5) * 2.3 * y + (cloud(vec2(x * 2.1 + 4.0, y * 6.5 - t * 3.4)) - 0.5) * 1.1 * smoothstep(0.08, 0.5, y); // the air pulls at them
  for (int big = 0; big < 2; big++) {
    float s = big == 0 ? x : x * 1.9 + 11.0, cell = floor(s);
    for (float i = -1.0; i < 1.5; i++) {
      float id = cell + i, r = spot(vec2(id, 3.0 + at.z)), tall = (0.26 + 0.34 * r + 0.40 * cloud(vec2(id * 7.3, t * (1.5 + r)))) * (big == 0 ? 1.0 : 0.62), v = y / tall;
      if (v > 1.0) continue;
      float mid = id + 0.5 + (r - 0.5) * 0.5 + sin(t * 3.4 + r * 40.0 - y * 7.0) * 0.34 * v * v, wide = 0.84 * pow(1.0 - v, 0.72) * (0.72 + 0.28 * smoothstep(0.0, 0.28, v));
      heat = max(heat, (1.0 - abs(s - mid) / wide) * (1.0 - 0.35 * v));
    }
  }
  heat = max(heat, 0.62 - y * 3.4 - 0.3 * cloud(vec2(x * 1.2, y * 4.0 - t * 2.6))); // the bed they rise from
  heat -= 0.62 * cloud(vec2(x * 1.9, y * 6.0 - t * 3.6)) * smoothstep(0.08, 0.75, y);
  vec2 g = vec2(at.x * 9.0 + at.z * 11.0, y * 5.0 - t * 1.1), id = floor(g), mid = 0.5 + 0.5 * (vec2(spot(id + 7.0), spot(id + 3.0)) - 0.5);
  float spark = smoothstep(0.0034, 0.0012, length((fract(g) - mid) * vec2(0.055, 0.032))) * step(0.74, spot(id)) * smoothstep(0.25, 0.45, y) * smoothstep(1.0, 0.8, y);
  float a = smoothstep(0.02, 0.13, heat), k = heat * (1.2 - 1.25 * y);
  vec3 c = mix(vec3(0.95, 0.03, 0.0), vec3(1.55, 0.22, 0.005), smoothstep(0.06, 0.34, k)); c = mix(c, vec3(2.3, 0.95, 0.12), smoothstep(0.36, 0.80, k));
  c = mix(c, vec3(1.8, 0.34, 0.02), spark * (1.0 - a));
  return vec4(c, max(a * 0.95, spark) * on);
}
`;

/** Frost that has grown over armour: in needles, thickest where it faces up and round the stone that feeds it. */
const FROST = /* glsl */`${NOISE}
vec3 frost(vec3 p, vec3 n) {
  vec2 q = vec2(p.x + p.z * 0.6, p.y + p.z * 0.35); vec2 a = mat2(0.80, 0.60, -0.60, 0.80) * q, b = mat2(0.50, -0.87, 0.87, 0.50) * q;
  float one = 1.0 - abs(2.0 * cloud(a * vec2(9.0, 52.0)) - 1.0), two = 1.0 - abs(2.0 * cloud(b * vec2(11.0, 64.0) + 5.0) - 1.0), patchy = smoothstep(0.25, 0.8, cloud(q * 19.0 + 3.0) * 0.7 + cloud(q * 55.0) * 0.3);
  float needles = pow(max(one, two), 7.0) * patchy, high = smoothstep(-0.05, 0.85, n.y), near = exp(-length(p - vec3(0.0, 1.473, 0.12)) * 11.0);
  float f = high * high * high * (0.25 + 0.95 * patchy) + needles * (0.14 + 0.55 * high) + near * 0.8;
  return mix(vec3(0.0, 0.14, 0.62), vec3(0.16, 0.66, 1.30), clamp(f, 0.0, 1.0)) * clamp(f, 0.0, 1.3);
}
`;

/** Has a material's pieces fly in to their places as `uOn` goes from 0 to 1, lit while they do. `floats`: they hang in the air about him. */
function fly(m, dials, floats, lit, fire) {
  const icy = !lit && !fire && !!dials.uFrost?.value;
  const own = m.onBeforeCompile, key = m.customProgramCacheKey();
  m.onBeforeCompile = (s) => {
    own(s);
    Object.assign(s.uniforms, dials);
    s.vertexShader = `attribute vec2 piece; attribute float spill; uniform float uOn, uTime; varying float vOn, vSpill; varying vec3 vPlace;\n${s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
float on = clamp(uOn * 1.7 - piece.y * 0.7, 0.0, 1.0), off = pow(1.0 - on, 2.0), way = piece.x * 6.28318;
transformed += vec3(sin(way), 0.3, cos(way)) * off * 0.6; vOn = on; vSpill = spill; vPlace = position;
${floats ? 'transformed.y += sin(uTime * 1.6 + piece.y * 25.0) * 0.011; transformed.x += cos(uTime * 1.1 + piece.y * 17.0) * 0.005;' : ''}`)}`;
    if (fire) { s.fragmentShader = `uniform float uTime; varying float vOn;\n${FIRE}${s.fragmentShader.replace('#include <color_fragment>', 'diffuseColor = flames(pow(vColor.rgb, vec3(0.4545)), uTime, vOn); if (diffuseColor.a < 0.01) discard;')}`; return; }
    s.fragmentShader = `uniform float uTime, uCalm, uRim, uDeep; uniform vec3 uGlow; varying float vOn, vSpill; varying vec3 vPlace;\nfloat dim = 1.0;\n${lit ? '' : LAMPS}${icy ? `uniform float uFrost;${FROST}` : ''}${s.fragmentShader
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (vOn < 0.02) discard;')
      .replace('#include <opaque_fragment>', `outgoingLight ${lit ? '*= 0.86 + 0.14 * sin(uTime * 2.6)' : '*= mix(1.0, mix(0.10, 1.30, smoothstep(-0.25, 0.85, normal.y + 0.25 * abs(normal.x))), uDeep); // dark below, light where it faces up\noutgoingLight += uGlow * (pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 5.0) * 1.1 * uDeep * uRim + 1.6 * (1.0 - vOn) + vSpill * mix(1.0, 0.55, uDeep) * (0.40 + 0.06 * sin(uTime * 2.6))) + dim * lamps(normal, normalize(vViewPosition), diffuseColor.rgb, uGlow * uRim * mix(1.0, 0.45, uDeep));\nfloat lum = dot(outgoingLight, vec3(0.3, 0.5, 0.2)), much = uCalm * smoothstep(0.05, 0.35, lum); // no white shine: what is bright takes the suit\'s colour and is held down\noutgoingLight = mix(outgoingLight, mix(vec3(lum), uGlow / max(dot(uGlow, vec3(0.3, 0.5, 0.2)), 0.05) * lum, 0.75) / (1.0 + 4.5 * max(lum - 0.08, 0.0)), much)'};\n${icy ? 'outgoingLight += frost(vPlace, normal) * uFrost * dim;' : ''}\n#include <opaque_fragment>`)}`;
  };
  m.customProgramCacheKey = () => `${key} plates ${+floats}${+lit}${+!!fire}${+icy}`;
}

/** The materials of a suit by the kind of piece; `draw` is hero.js's, which has the helmet come over his head. */
export function plateMaterials(glow, dials, draw) {
  const made = new Map();
  return {
    get(kind) {
      if (made.has(kind)) return made.get(kind);
      const fire = kind === 'fire', lit = kind.endsWith('glow'), ice = kind.endsWith('ice'), cloth = kind.endsWith('cloth');
      const m = fire ? new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, transparent: true, depthWrite: false }) : lit ? new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, color: new THREE.Color().setScalar(1.9), ...(kind.includes('soft') && { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }) })
        : cloth ? new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, color: new THREE.Color(0.52, 0.42, 0.84) }) // violet still, in the yellow light of day
        : new THREE.MeshStandardMaterial({ vertexColors: true, metalness: ice ? 0.05 : 0.6, roughness: ice ? 0.12 : 0.5, ...(ice && { emissive: new THREE.Color(glow).multiplyScalar(0.16), transparent: true, opacity: 0.88 }) });
      m.name = fire ? 'fire' : lit ? 'light' : cloth ? 'cloth suit' : ice ? 'armour ice' : 'armour suit';
      if (cloth) draw(m, 'cowl'); else if (kind.startsWith('helm')) draw(m);
      if (!cloth) fly(m, dials, kind.startsWith('float'), lit, fire);
      made.set(kind, m);
      return m;
    },
    all: () => [...made.values()],
  };
}

/** What is seen of him when he has made himself invisible: a rim of light. */
export function ghostMaterial(glow) {
  return new THREE.ShaderMaterial({
    uniforms: { color: { value: new THREE.Color(glow) }, much: { value: 1 } },
    vertexShader: `varying float vRim;
#include <common>
#include <skinning_pars_vertex>
void main() {
#include <beginnormal_vertex>
#include <skinbase_vertex>
#include <skinnormal_vertex>
#include <begin_vertex>
#include <skinning_vertex>
vec4 at = modelViewMatrix * vec4(transformed, 1.0);
vRim = pow(1.0 - abs(dot(normalize(normalMatrix * objectNormal), normalize(-at.xyz))), 2.5);
gl_Position = projectionMatrix * at;
}`,
    fragmentShader: 'uniform vec3 color; uniform float much; varying float vRim; void main() { gl_FragColor = vec4(color * vRim * 0.5 * much, 1.0); }',
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
}
