import * as THREE from 'three';
import { BONES, KIND, ARM_LINE, ARM_JOINTS } from './humanShape.js';

// The half of a person that needs the graphics card: the paint, worked out in the shader from
// where a point lay on the standing figure, and the skeleton. humanShape.js makes the bodies.

const PAINT = /* glsl */`
flat varying float vKind;
varying float vLine;
varying vec3 vRest;
uniform vec3 uSkin, uHair, uTop, uBottom, uShirt, uShoe, uApron;
uniform vec4 uWear; // beard (0 to 1), high-visibility vest, apron, tights
uniform vec2 uCut;  // open neckline, sneakers
uniform float uWoman;
uniform vec4 uSeam[3]; // where garments meet: height, kind above, kind below, reach
uniform float uShort;  // short sleeves
float gRough = 0.8;
float hPx;
float hHash(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float hNoise(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hHash(i), hHash(i + vec3(1, 0, 0)), f.x), mix(hHash(i + vec3(0, 1, 0)), hHash(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(hHash(i + vec3(0, 0, 1)), hHash(i + vec3(1, 0, 1)), f.x), mix(hHash(i + vec3(0, 1, 1)), hHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
// speckle of a given size, which fades out once it is smaller than a pixel instead of shimmering
float grain(vec3 p, float size) {
  float fade = clamp(1.6 - hPx / size, 0.0, 1.0);
  if (fade <= 0.0) return 0.0; // too fine to see from here: not worth working out
  return (hNoise(p / size) - 0.5) * fade;
}
float seg(vec2 p, vec2 a, vec2 b) { vec2 pa = p - a, ba = b - a; return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0)); }
float thin(float d, float half_) { return 1.0 - smoothstep(half_ - hPx * 0.7, half_ + hPx * 0.7, d); }
float near_(float v, float mid, float half_) { return max(0.0, 1.0 - abs(v - mid) / half_); }

vec3 skinPaint(vec3 p) {
  vec3 c = uSkin * (1.0 + grain(p, 0.016) * 0.16 + grain(p, 0.0024) * 0.14);
  c.r *= 1.0 + grain(p + 7.0, 0.034) * 0.14;
  gRough = 0.56;
  if (uWear.w > 0.5 && p.y < 0.75) { gRough = 0.72; return uBottom * (1.0 + grain(p, 0.0025) * 0.25); }
  if (p.y < 1.5) return c;
  c = mix(c, uHair * 1.8 + 0.008, 0.8 * smoothstep(-0.011, 0.003, vLine + grain(p, 0.0026) * 0.009)); // roots
  if (p.z < 0.02) return c;
  vec2 f = vec2(abs(p.x), p.y);
  c = mix(c, c * vec3(1.14, 0.64, 0.68), 0.4 * smoothstep(0.03, 0.0, distance(f, vec2(0.043, 1.636))));
  c = mix(c, c * vec3(1.16, 0.76, 0.76), 0.45 * smoothstep(0.017, 0.0, distance(f, vec2(0.0, 1.629))));
  c *= 1.0 - 0.07 * smoothstep(0.014, 0.0, distance(f * vec2(0.7, 1.0), vec2(0.022, 1.6505)));
  // stubble or a beard
  float beard = smoothstep(1.624, 1.606, p.y) * smoothstep(1.548, 1.566, p.y) * uWear.x;
  c = mix(c, uHair * 1.3 + 0.006, beard * clamp(0.75 + grain(p, 0.0021) * 0.8, 0.0, 1.0));
  // brows, broken into hairs
  float fine = uWoman > 0.5 ? 0.66 : 1.0;
  float brow = min(seg(f, vec2(0.012, 1.6798), vec2(0.031, 1.6836)) - 0.0029 * fine, seg(f, vec2(0.031, 1.6836), vec2(0.0505, 1.6794)) - 0.0021 * fine); // near level, so nobody frowns
  c = mix(c, uHair * 0.9, 0.72 * smoothstep(0.0022, -0.0016, brow + grain(vec3(p.x * 2.6 - p.y, p.y * 0.5, p.z), 0.0022) * 0.0024));
  // lashes, and the fold above the lid
  float lid = min(seg(f, vec2(0.0196, 1.663), vec2(0.031, 1.6667)), seg(f, vec2(0.031, 1.6667), vec2(0.0424, 1.6634)));
  c = mix(c, vec3(0.02, 0.011, 0.008), 0.85 * thin(lid, uWoman > 0.5 ? 0.0012 : 0.0008));
  float crease = min(seg(f, vec2(0.022, 1.6712), vec2(0.032, 1.6748)), seg(f, vec2(0.032, 1.6748), vec2(0.043, 1.6715)));
  c *= 1.0 - 0.14 * thin(crease, 0.0007);
  // lips
  float lip = min(min(seg(f, vec2(0.0228, 1.6002), vec2(0.0068, 1.6052)) - 0.0029, seg(f, vec2(0.0068, 1.6052), vec2(0.0, 1.6035)) - 0.0042),
    seg(f, vec2(0.0175, 1.5968), vec2(0.0, 1.5935)) - 0.0048);
  float onLip = smoothstep(0.0013, -0.0007, lip) * step(0.066, p.z);
  c = mix(c, c * (uWoman > 0.5 ? vec3(1.02, 0.46, 0.5) : vec3(0.84, 0.6, 0.64)) * (1.0 + grain(p * vec3(3.0, 1.0, 1.0), 0.003) * 0.3), onLip * 0.9);
  gRough = mix(gRough, 0.45, onLip);
  c = mix(c, c * 0.25, thin(abs(p.y - 1.5996), 0.0006) * smoothstep(0.021, 0.015, f.x) * step(0.066, p.z));
  c *= 1.0 - 0.5 * smoothstep(0.0048, 0.002, distance(f, vec2(0.0067, 1.6206))) * step(0.078, p.z);
  return c;
}

vec3 hairPaint(vec3 p) {
  float top = smoothstep(1.71, 1.75, p.y);
  float strand = p.y < 1.66 ? grain(vec3(p.x, p.y * 0.08, p.z), 0.0022)
    : mix(grain(vec3(p.x * 0.14, p.y * 0.14, p.z), 0.0022), grain(vec3(p.x, p.y * 0.14, p.z * 0.14), 0.0022), top);
  gRough = 0.5;
  vec3 c = uHair * (1.0 + strand * 1.7 + grain(p, 0.02) * 0.45);
  float edge = 1.0 - smoothstep(-0.004, 0.012, vLine + grain(p, 0.0026) * 0.008);
  return mix(c, mix(uSkin, uHair, 0.65), edge * 0.7);
}

// Scalp and hair share one rule for where hair starts, so that the edge is soft and not the
// zigzag where the two meshes happen to meet.
vec3 headPaint(vec3 p) {
  vec3 s = skinPaint(p);
  if (vLine < -0.02) return s;
  float skinRough = gRough;
  float t = smoothstep(-0.003, 0.013, vLine + grain(p, 0.0026) * 0.01);
  vec3 h = hairPaint(p);
  gRough = mix(skinRough, gRough, t);
  return mix(s, h, t);
}

vec3 jacketPaint(vec3 p) {
  float ax = abs(p.x), open_ = 0.02 + 0.043 * smoothstep(1.15, 1.47, p.y);
  vec3 c = uTop * (1.0 + grain(p, 0.0042) * 0.42 + grain(p, 0.035) * 0.2);
  gRough = 0.86;
  if (p.z > 0.02 && ax < 0.085) {
    if (ax < open_) { // the shirt under the open front
      c = uShirt * (1.0 + grain(p, 0.0035) * 0.22) * (0.62 + 0.38 * smoothstep(0.0, 0.016, open_ - ax));
      float band = smoothstep(1.47, 1.473, p.y + p.x * p.x * 6.0); // the ribbed neckband
      c *= 1.0 - band * (0.16 + 0.1 * sin(p.x * 1400.0) * clamp(1.5 - hPx / 0.003, 0.0, 1.0));
      return c;
    }
    c = mix(c, vec3(0.012), thin(ax - open_, 0.0075));
    float teeth = thin(abs(ax - open_ - 0.0038), 0.001) * step(0.4, fract(p.y * 390.0));
    c = mix(c, vec3(0.16, 0.15, 0.13), teeth * clamp(1.5 - hPx / 0.002, 0.0, 1.0));
    gRough = mix(gRough, 0.45, teeth);
  }
  // lapels folded back from the opening
  float fold_ = open_ + 0.04 * smoothstep(1.22, 1.44, p.y);
  if (p.z > 0.02 && p.y > 1.22) {
    c *= 1.0 + 0.16 * step(ax, fold_);
    c *= 1.0 - 0.5 * thin(abs(ax - fold_), 0.0018);
    c *= 1.0 - 0.3 * step(fold_, ax) * (1.0 - smoothstep(0.0, 0.012, ax - fold_));
  }
  // welt pockets, shoulder seams, and ribbing at the hem and cuffs
  c *= 1.0 - 0.55 * thin(seg(vec2(ax, p.y), vec2(0.066, 1.045), vec2(0.104, 1.122)), 0.0026) * step(0.03, p.z);
  c *= 1.0 - 0.4 * thin(abs(ax - 0.146 - (p.y - 1.4) * 0.35), 0.0012) * step(1.33, p.y);
  float cuff = step(distance(vec3(ax, p.y, p.z), vec3(0.377, 0.944, 0.002)), 0.047);
  float hem = step(p.y, 1.008) * step(ax, 0.17);
  float rib = sin((hem > 0.5 ? p.x : p.z + p.x) * 900.0) * clamp(1.5 - hPx / 0.0045, 0.0, 1.0);
  return c * (1.0 + max(cuff, hem) * (rib * 0.3 - 0.22));
}

vec3 coatPaint(vec3 p) {
  float ax = abs(p.x);
  vec3 c = uTop * (1.0 + grain(p, 0.006) * 0.3 + grain(p, 0.04) * 0.16);
  gRough = 0.9;
  if (p.z > 0.02 && ax < 0.13) {
    float v = 0.064 * smoothstep(1.24, 1.47, p.y);
    if (ax < v && p.y > 1.24) return uShirt * (1.0 + grain(p, 0.0035) * 0.22) * (0.6 + 0.4 * smoothstep(0.0, 0.016, v - ax));
    float fold_ = v + 0.044 * smoothstep(1.18, 1.42, p.y);
    if (p.y > 1.2) { c *= 1.0 + 0.14 * step(ax, fold_); c *= 1.0 - 0.5 * thin(abs(ax - fold_), 0.002); }
    // where one side laps over the other, and its buttons
    c *= 1.0 - 0.45 * thin(abs(p.x - 0.014), 0.0018) * step(p.y, 1.25);
    float button = thin(length(vec2(p.x + 0.004, mod(p.y - 0.8, 0.11) - 0.055)), 0.0105) * step(p.y, 1.24) * step(0.8, p.y);
    c = mix(c, uTop * 0.35 + 0.006, button);
    gRough = mix(gRough, 0.45, button);
  }
  if (uWoman > 0.5) c *= 1.0 - 0.34 * thin(abs(p.y - 1.075), 0.024); // a belt
  c *= 1.0 - 0.5 * thin(seg(vec2(ax, p.y), vec2(0.075, 0.9), vec2(0.13, 0.94)), 0.003) * step(0.03, p.z);
  c *= 1.0 - 0.2 * step(distance(vec3(ax, p.y, p.z), vec3(0.377, 0.944, 0.002)), 0.058);
  return c;
}

vec3 knitPaint(vec3 p) {
  float ax = abs(p.x);
  float rib = sin((p.x + p.z) * 1300.0) * clamp(1.5 - hPx / 0.0038, 0.0, 1.0);
  vec3 c = uTop * (1.0 + grain(p, 0.0032) * 0.3 + grain(p, 0.03) * 0.16);
  gRough = 0.88;
  if (uCut.x > 0.5 && p.z > 0.015 && p.y > 1.39) {
    float v = (p.y - 1.39) * 0.55;
    if (ax < v) return skinPaint(p);
    c *= 1.0 - 0.3 * thin(ax - v, 0.006);
  } else {
    c *= 1.0 - thin(abs(length(vec2(p.x, (p.y - 1.505) * 1.15)) - 0.063), 0.0065) * step(1.43, p.y) * (0.2 + rib * 0.1);
  }
  float hem = step(p.y, 1.008) * step(ax, 0.19);
  float cuff = step(distance(vec3(ax, p.y, p.z), vec3(0.377, 0.944, 0.002)), 0.047);
  c *= 1.0 + max(hem, cuff) * (rib * 0.25 - 0.14);
  return c * (1.0 - 0.3 * thin(abs(ax - 0.146 - (p.y - 1.4) * 0.35), 0.0012) * step(1.33, p.y));
}

vec3 trousersPaint(vec3 p) {
  float ax = abs(p.x), denim = step(uBottom.r * 1.35, uBottom.b);
  float twill = sin((p.x + p.y + p.z * 0.6) * 2100.0) * clamp(1.5 - hPx / 0.0022, 0.0, 1.0);
  vec3 c = uBottom * (1.0 + twill * 0.16 + grain(p, 0.0032) * 0.45 + grain(vec3(p.x, p.y * 0.25, p.z), 0.011) * 0.3);
  // worn pale on the thighs, knees and seat
  float wear = smoothstep(0.0, 0.055, p.z) * (near_(p.y, 0.73, 0.17) + 0.8 * near_(p.y, 0.5, 0.07)) + 0.6 * smoothstep(-0.06, -0.1, p.z) * near_(p.y, 0.9, 0.07);
  c = mix(c, uBottom * 1.9 + 0.012, clamp(wear * (0.18 + 0.26 * denim) * (1.0 + grain(p, 0.02) * 0.6), 0.0, 1.0));
  float stitch = thin(abs(p.z + 0.004), 0.0017) * step(0.115, ax);
  stitch = max(stitch, thin(ax, 0.0016) * step(0.04, p.z) * step(0.86, p.y));
  stitch = max(stitch, thin(seg(vec2(ax, p.y), vec2(0.052, 0.982), vec2(0.128, 0.918)), 0.0016) * step(0.03, p.z));
  float px = abs(ax - 0.062);
  float pocket = max(max(px - 0.034, p.y - 0.938), (0.866 - p.y + px * 0.55) * 0.877);
  stitch = max(stitch, thin(abs(pocket), 0.0012) * step(p.z, -0.07) * 0.8);
  stitch = max(stitch, thin(abs(p.y - 0.093), 0.0016));
  gRough = 0.9;
  return mix(c, mix(uBottom * 1.8 + 0.012, vec3(0.24, 0.15, 0.055), denim), stitch * 0.75);
}

vec3 skirtPaint(vec3 p) {
  float a = atan(p.x, p.z);
  vec3 c = uBottom * (1.0 + grain(p, 0.004) * 0.3) * (1.0 + 0.14 * sin(a * 15.0) * smoothstep(0.95, 0.65, p.y));
  gRough = 0.85;
  return c * (1.0 - 0.35 * thin(abs(p.y - 0.985), 0.012));
}

vec3 shoePaint(vec3 p) {
  float x = abs(p.x) - 0.103, lace = uCut.y;
  vec3 c = uShoe * (1.0 + grain(p, 0.004) * 0.35);
  gRough = mix(0.4, 0.58, lace);
  float laces = thin(abs(fract(p.z / 0.017) - 0.5) * 0.017, 0.0026) * step(abs(x), 0.021) * step(0.008, p.z) * step(p.z, 0.095) * step(0.066, p.y) * lace;
  c = mix(c, vec3(0.42, 0.41, 0.39), laces);
  float sole = 1.0 - smoothstep(0.0295 - hPx * 0.7, 0.0295 + hPx * 0.7, p.y);
  c = mix(c, (lace > 0.5 ? vec3(0.42, 0.4, 0.37) : uShoe * 0.45) * (p.y < 0.007 ? 0.4 : 1.0), sole);
  gRough = mix(gRough, 0.7, sole);
  return c;
}

// a high-visibility vest's reflective bands, over whatever the top is
vec3 vest(vec3 c, vec3 p) {
  if (uWear.y < 0.5 || abs(p.x) > 0.19 || p.y < 0.98) return c;
  float band = max(thin(abs(p.y - 1.13), 0.022), thin(abs(abs(p.x) - 0.09), 0.017) * step(1.13, p.y));
  gRough = mix(gRough, 0.35, band);
  return mix(c, vec3(0.75, 0.77, 0.74), band);
}

vec3 apron(vec3 c, vec3 p) {
  if (uWear.z < 0.5 || p.z < 0.035 || p.y < 0.56 || p.y > 1.485) return c;
  float on = p.y > 1.37 ? thin(abs(abs(p.x) - 0.074 + (p.y - 1.37) * 0.2), 0.007) // the neck straps
    : thin(abs(p.x), p.y > 1.02 ? 0.082 : 0.155);
  return mix(c, uApron * (1.0 + grain(p, 0.005) * 0.3), on);
}
`;

const PICK = /* glsl */`#include <color_fragment>
{
  hPx = length(fwidth(vRest));
  int kind = int(vKind + 0.5);
  vec3 p = vRest;
  for (int i = 0; i < 3; i++) {
    vec4 seam = uSeam[i];
    if (abs(p.y - seam.x) < abs(seam.w) && abs(p.x) < 0.25) {
      int above = int(seam.y + 0.5), below = int(seam.z + 0.5);
      if (kind == above && p.y <= seam.x) kind = below;
      else if (seam.w > 0.0 && kind == below && p.y > seam.x) kind = above;
    }
  }
  if (uShort > 0.5 && (kind == ${KIND.knit} || kind == ${KIND.skin}) && abs(p.x) > 0.165 && p.y > 1.1 && p.y < 1.4) {
    vec2 from = vec2(${ARM_JOINTS[0][0]}, ${ARM_JOINTS[0][1]}), along = vec2(${ARM_JOINTS[1][0]}, ${ARM_JOINTS[1][1]}) - from;
    kind = dot(vec2(abs(p.x), p.y) - from, along) / dot(along, along) < ${ARM_LINE.toFixed(3)} ? ${KIND.knit} : ${KIND.skin};
  }
  if (kind == ${KIND.skin} || kind == ${KIND.hair}) diffuseColor.rgb *= headPaint(p);
  else if (kind == ${KIND.farSkin}) { // no eyeballs from this far: two dark spots stand for them
    vec3 c = headPaint(p);
    float eye = smoothstep(0.011, 0.005, length(vec2((abs(p.x) - 0.031) * 0.65, p.y - 1.662))) * step(0.06, p.z);
    diffuseColor.rgb *= mix(c, vec3(0.03, 0.018, 0.012), eye * 0.85);
  }
  else if (kind == ${KIND.jacket}) diffuseColor.rgb *= apron(vest(jacketPaint(p), p), p);
  else if (kind == ${KIND.knit}) diffuseColor.rgb *= apron(vest(knitPaint(p), p), p);
  else if (kind == ${KIND.coat}) diffuseColor.rgb *= apron(vest(coatPaint(p), p), p);
  else if (kind == ${KIND.trousers}) diffuseColor.rgb *= apron(trousersPaint(p), p);
  else if (kind == ${KIND.skirt}) diffuseColor.rgb *= apron(skirtPaint(p), p);
  else if (kind == ${KIND.shoe}) diffuseColor.rgb *= shoePaint(p);
  else gRough = 0.07; // eyes: their colours are on the ball itself
}`;

/** One person's paint. Every one shares the same shader; the colours are their own. */
export function makePaint() {
  const colour = () => ({ value: new THREE.Color() });
  const uniforms = {
    uSkin: colour(), uHair: colour(), uTop: colour(), uBottom: colour(), uShirt: colour(), uShoe: colour(), uApron: colour(),
    uWear: { value: new THREE.Vector4() }, uCut: { value: new THREE.Vector2() }, uWoman: { value: 0 },
    uSeam: { value: [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()] }, uShort: { value: 0 },
  };
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float kind;\nattribute float line;\nflat varying float vKind;\nvarying float vLine;\nvarying vec3 vRest;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvKind = kind;\nvLine = line;\nvRest = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${PAINT}`)
      .replace('#include <color_fragment>', PICK)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = gRough;');
  };
  material.customProgramCacheKey = () => 'human';
  return { material, uniforms };
}

/** Plain arrays from humanShape.js, made into something that can be drawn. */
export function toGeometry(data) {
  const g = new THREE.BufferGeometry();
  const set = (name, array, size) => g.setAttribute(name, new THREE.BufferAttribute(array, size));
  set('position', data.position, 3);
  set('normal', data.normal, 3);
  set('color', data.color, 3);
  set('kind', data.kind, 1);
  set('line', data.line, 1);
  set('skinIndex', data.skinIndex, 4);
  set('skinWeight', data.skinWeight, 4);
  g.setIndex(new THREE.BufferAttribute(data.index, 1));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0), 1.3);
  return g;
}

/** A triangle of no size, to wear until a body has been built: it lets the shader be made ready. */
export const blankGeometry = () => toGeometry({
  position: new Float32Array(9), normal: new Float32Array(9), color: new Float32Array(9), kind: new Float32Array(3), line: new Float32Array(3),
  skinIndex: new Uint16Array(12), skinWeight: new Float32Array(12).map((v, i) => (i % 4 ? 0 : 1)), index: new Uint32Array([0, 1, 2]),
});

/** A skeleton, and a mesh bound to it: { root, mesh, bones }. */
export function makeRig(geometry, material) {
  const bones = BONES.map(([name]) => Object.assign(new THREE.Bone(), { name }));
  BONES.forEach(([, parent, x, y, z], i) => {
    const [, , px, py, pz] = parent < 0 ? [0, 0, 0, 0, 0] : BONES[parent];
    bones[i].position.set(x - px, y - py, z - pz);
    if (parent >= 0) bones[parent].add(bones[i]);
  });
  const mesh = new THREE.SkinnedMesh(geometry, material);
  mesh.add(bones[0]);
  mesh.bind(new THREE.Skeleton(bones));
  mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0), 1.3);
  mesh.receiveShadow = true;
  const root = new THREE.Group();
  root.add(mesh);
  return { root, mesh, bones };
}
