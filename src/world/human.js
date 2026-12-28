import * as THREE from 'three';
import { BONES, KIND, ARM_JOINTS, PALLU, DUPATTA, BLOUSE } from './humanShape.js';

// The half of a person that needs the graphics card: the paint, worked out in the shader from
// where a point lay on the standing figure, and the skeleton. humanShape.js makes the bodies.

const num = (v) => v.toFixed(4);
const line = ([y, rise]) => `(${num(y)} + (p.x + 0.15) * ${num(rise)})`; // an edge of the cloth across the chest

const PAINT = /* glsl */`
flat varying float vKind;
varying float vLine;
varying vec3 vRest;
uniform vec3 uSkin, uHair, uTop, uBottom, uDrape, uEdge, uShoe, uApron; // uDrape and uEdge: a dupatta or a sari's end, and borders
uniform vec4 uWear; // beard (0 to 1), or flowers in a woman's hair; high-visibility vest; apron; moustache, or a woman's bindi
uniform vec4 uCut;  // a sari, sneakers, pattern (1 stripes, 2 checks, 3 sprigs), belt
uniform float uWoman;
uniform vec4 uSeam[3]; // where garments meet: height, kind above, kind below, reach
uniform vec2 uSleeve;  // where the sleeves end (1 the elbow, 2 the wrist, 0 not cut short), and their kind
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
  if (p.y < 1.5) return c;
  c = mix(c, uHair * 1.8 + 0.008, 0.8 * smoothstep(-0.011, 0.003, vLine + grain(p, 0.0026) * 0.009)); // roots
  if (p.z < 0.02) return c;
  vec2 f = vec2(abs(p.x), p.y);
  c = mix(c, c * vec3(1.14, 0.64, 0.68), 0.18 * smoothstep(0.032, 0.0, distance(f, vec2(0.045, 1.638))));
  c = mix(c, c * vec3(1.16, 0.76, 0.76), 0.2 * smoothstep(0.017, 0.0, distance(f, vec2(0.0, 1.629))));
  // stubble or a beard
  float beard = smoothstep(1.624, 1.606, p.y) * smoothstep(1.548, 1.566, p.y) * uWear.x * (1.0 - uWoman);
  c = mix(c, uHair * 1.3 + 0.006, beard * clamp(0.75 + grain(p, 0.0021) * 0.8, 0.0, 1.0));
  // a moustache, broken up at its lower edge
  float tash = min(seg(f, vec2(0.004, 1.6135), vec2(0.0165, 1.6112)) - 0.0046, seg(f, vec2(0.0165, 1.6112), vec2(0.027, 1.6045)) - 0.003) * step(0.05, p.z) + step(p.z, 0.05);
  c = mix(c, uHair * 1.1 + 0.004, (1.0 - uWoman) * uWear.w * 0.92 * smoothstep(0.0016, -0.0012, tash + grain(vec3(p.x * 0.6, p.y * 0.3, p.z), 0.0018) * 0.0028));
  if (uWoman * uWear.w > 0.5) c = mix(c, vec3(0.16, 0.006, 0.012), thin(distance(f, vec2(0.0, 1.6885)), 0.0034)); // a bindi
  // brows, broken into hairs
  float fine = uWoman > 0.5 ? 0.62 : 0.9;
  float brow = min(seg(f, vec2(0.0165, 1.6848), vec2(0.034, 1.6872)) - 0.0026 * fine, seg(f, vec2(0.034, 1.6872), vec2(0.051, 1.6808)) - 0.0018 * fine); // high and well apart, so nobody frowns
  c = mix(c, uHair * 0.9, 0.62 * smoothstep(0.0022, -0.0016, brow + grain(vec3(p.x * 2.6 - p.y, p.y * 0.5, p.z), 0.0022) * 0.0024));
  // lashes, and the fold above the lid
  float lid = min(seg(f, vec2(0.0196, 1.663), vec2(0.031, 1.6667)), seg(f, vec2(0.031, 1.6667), vec2(0.0424, 1.6634)));
  c = mix(c, vec3(0.02, 0.011, 0.008), 0.85 * thin(lid, uWoman > 0.5 ? 0.0012 : 0.0008));
  float crease = min(seg(f, vec2(0.022, 1.6712), vec2(0.032, 1.6748)), seg(f, vec2(0.032, 1.6748), vec2(0.043, 1.6715)));
  c *= 1.0 - 0.08 * thin(crease, 0.0007);
  // lips
  float smile = 4.2 * f.x * f.x; // the corners turn up a little, as humanShape.js models them
  vec2 m = vec2(f.x, p.y - smile);
  float lip = min(min(seg(m, vec2(0.0228, 1.6012), vec2(0.0068, 1.6052)) - 0.0021, seg(m, vec2(0.0068, 1.6052), vec2(0.0, 1.604)) - 0.0036),
    seg(m, vec2(0.0175, 1.5975), vec2(0.0, 1.5945)) - 0.0038);
  float onLip = smoothstep(0.0013, -0.0007, lip) * step(0.066, p.z);
  c = mix(c, c * (uWoman > 0.5 ? vec3(0.98, 0.56, 0.58) : vec3(0.86, 0.68, 0.7)) * (1.0 + grain(p * vec3(3.0, 1.0, 1.0), 0.003) * 0.3), onLip * 0.9);
  gRough = mix(gRough, 0.45, onLip);
  c = mix(c, c * 0.35, thin(abs(m.y - 1.5996), 0.0006) * smoothstep(0.022, 0.014, f.x) * step(0.06, p.z));
  c *= 1.0 - 0.35 * smoothstep(0.0044, 0.002, distance(f, vec2(0.0067, 1.6206))) * step(0.078, p.z);
  return c;
}

vec3 hairPaint(vec3 p) {
  if (uWoman > 0.5 && p.z < -0.05) {
    if (p.y < 1.215) return uEdge * (0.8 + grain(p, 0.004)); // the band at the end of a plait
    vec3 b = p - vec3(0.0, 1.652, -0.112); // jasmine round a bun
    if (uWear.x > 0.5 && abs(b.z) < 0.0095 && length(b.xy) > 0.034) return mix(vec3(0.36, 0.34, 0.28), vec3(0.1, 0.11, 0.06), 0.5 + grain(p, 0.007));
  }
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
  // ragged and thin at the edge, or it looks like a cap: more so on men, whose hair is short there
  float t = smoothstep(-0.004, uWoman > 0.5 ? 0.014 : 0.018, vLine + grain(p, 0.0026) * 0.012 + grain(p, 0.012) * (uWoman > 0.5 ? 0.004 : 0.006));
  vec3 h = hairPaint(p);
  gRough = mix(skinRough, gRough, t);
  return mix(s, h, t);
}

// a printed or woven pattern: how much of its own colour shows here. Gone once too fine to see.
// It lies flat on the chest and the sleeves, or goes round what hangs from the waist.
float pattern(vec3 p, bool round_) {
  if (uCut.z < 0.5) return 0.0;
  vec2 q = vec2(round_ && abs(p.x) < 0.22 ? atan(p.x, p.z) * 0.16807 : p.x + p.z * 0.8, p.y); // 24 sprigs or 44 stripes to the turn
  float fade = clamp(1.7 - hPx / 0.006, 0.0, 1.0);
  if (fade <= 0.0) return 0.0;
  if (uCut.z > 2.5) {
    q /= 0.044;
    q.x += 0.5 * mod(floor(q.y), 2.0);
    return thin(length(fract(q) - 0.5) * 0.044, 0.0052) * fade;
  }
  vec2 l = abs(fract(q / 0.024) - 0.5) * 0.024;
  float upright = thin(l.x, 0.0018);
  return (uCut.z > 1.5 ? 0.5 * (upright + thin(l.y, 0.0018)) : upright) * fade;
}

// a sari's end or a dupatta, d metres in from its edge
vec3 drapePaint(vec3 p, float d, float fold_) {
  vec3 c = uDrape * (1.0 + grain(p, 0.004) * 0.24) * (1.0 + 0.13 * fold_);
  gRough = 0.78;
  if (uCut.z > 2.5) c = mix(c, uEdge, pattern(p, false) * 0.8);
  float wide = uCut.x > 0.5 ? 0.024 : 0.013;
  c = mix(c, uEdge * (1.0 + grain(p, 0.003) * 0.3), 1.0 - smoothstep(wide - hPx, wide + hPx, d));
  c = mix(c, uEdge * 0.9, thin(abs(d - wide * 1.45), 0.0016) * 0.8);
  return c * (0.66 + 0.34 * smoothstep(0.0, 0.006, d)); // rounded over at the edge
}

// how far inside the cloth drawn across the chest a point is; below 0, outside it. As in humanShape.js.
float wrapped(vec3 p) {
  if (uCut.x > 0.5) {
    if (p.z < -0.01) return (${line(PALLU.behind)} - p.y) / 1.28;
    return min(min((${line(PALLU.upper)} - p.y) / 1.41, (p.y - ${line(PALLU.lower)}) / 1.37), ${num(PALLU.outer)} - p.x);
  }
  if (p.z < 0.0) return -1.0;
  return ${num(DUPATTA[2])} - abs(p.y - ${num(DUPATTA[0])} - ${num(DUPATTA[1])} * p.x * p.x) / length(vec2(1.0, ${num(2 * DUPATTA[1])} * p.x));
}

// a collared shirt buttoned down the front, with a pocket on the breast
vec3 shirtPaint(vec3 p) {
  float ax = abs(p.x);
  vec3 c = uTop * (1.0 + grain(p, 0.0042) * 0.24 + grain(p, 0.035) * 0.12);
  c = mix(c, uEdge, pattern(p, false) * 0.6);
  gRough = 0.86;
  if (p.z > 0.015) {
    float open_ = 0.034 * smoothstep(1.415, 1.49, p.y);
    if (ax < open_) return skinPaint(p) * (0.7 + 0.3 * smoothstep(0.0, 0.012, open_ - ax));
    c *= 1.0 - 0.28 * thin(abs(p.x - 0.016), 0.0011) * step(p.y, 1.42);
    c = mix(c, uTop * 0.45 + 0.03, thin(length(vec2(p.x, mod(p.y - 1.0, 0.082) - 0.041)), 0.0048) * step(p.y, 1.42));
    vec2 q = abs(vec2(p.x - 0.077, p.y - 1.285)) - vec2(0.037, 0.043);
    float pocket = max(q.x, q.y);
    c *= 1.0 - 0.3 * thin(abs(pocket), 0.0012);
    c *= 1.0 - 0.22 * step(pocket, 0.0) * step(1.316, p.y) * thin(abs(p.y - 1.317), 0.0016);
    // the collar's points, lying on the chest
    vec2 f = vec2(ax, p.y);
    float tip = min(seg(f, vec2(0.012, 1.452), vec2(0.05, 1.418)), seg(f, vec2(0.05, 1.418), vec2(0.082, 1.466)));
    c *= 1.0 - 0.42 * thin(tip, 0.0017);
  }
  c *= 1.0 - 0.3 * thin(abs(ax - 0.146 - (p.y - 1.4) * 0.35), 0.0012) * step(1.33, p.y); // shoulder seams
  return c;
}

// a kurta: a band round the neck and a short buttoned opening. A kameez: a scooped neck and a dupatta
vec3 tunicPaint(vec3 p) {
  float ax = abs(p.x);
  vec3 c = uTop * (1.0 + grain(p, 0.005) * 0.26 + grain(p, 0.04) * 0.14);
  gRough = 0.88;
  if (p.y < 0.79 && ax > 0.1) { // open at the side from the hip down: the trousers show there
    float gap = (0.79 - p.y) * 0.15, z = abs(p.z + 0.008);
    if (z < gap) return uBottom * (0.5 + grain(p, 0.004) * 0.2);
    c *= 1.0 - 0.35 * thin(z - gap, 0.0025);
  }
  if (uWoman > 0.5) {
    float d = wrapped(p);
    if (d > 0.0) return drapePaint(p, d, sin(d * 330.0));
    c *= 0.62 + 0.38 * smoothstep(0.0, 0.014, -d);
    c = mix(c, uEdge, pattern(p, true) * 0.55);
    float neck = length(vec2(p.x, (p.y - 1.5) * 0.92)) - (p.z > 0.0 ? 0.074 : 0.07);
    if (neck < 0.0 && ax < 0.1) return skinPaint(p);
    float trim_ = max(thin(neck - 0.007, 0.006) * step(1.4, p.y), step(p.y, 0.586) * step(0.54, p.y));
    float along = 1.0 + dot(vec2(ax, p.y) - vec2(${ARM_JOINTS[1][0]}, ${ARM_JOINTS[1][1]}), vec2(0.0974, -0.241)) / 0.0676; // down the forearm, as the sleeve is cut
    trim_ = max(trim_, step(uSleeve.x - 0.07, along) * step(1.0, uSleeve.x) * step(0.26, ax));
    return mix(c, uEdge * (1.0 + grain(p, 0.004) * 0.4), trim_ * 0.9);
  }
  if (p.z > 0.02) { // the opening, as far as the middle of the chest
    float band = step(1.24, p.y) * step(p.y, 1.485);
    c *= 1.0 - 0.32 * band * thin(abs(ax - 0.0155), 0.0012);
    c *= 1.0 - 0.3 * thin(abs(p.y - 1.24), 0.0014) * step(ax, 0.0155);
    c = mix(c, uTop * 0.4 + 0.02, thin(length(vec2(p.x, mod(p.y - 1.25, 0.062) - 0.031)), 0.0046) * band);
  }
  c *= 1.0 - 0.24 * thin(abs(p.y - 1.507 + 0.03 * smoothstep(-0.05, 0.07, p.z)), 0.0018) * step(ax, 0.085); // where the band of the collar is sewn on
  c *= 1.0 - 0.22 * thin(abs(p.y - 0.582), 0.0014) * step(p.y, 0.6);
  return c * (1.0 - 0.2 * thin(abs(distance(vec3(ax, p.y, p.z), vec3(0.377, 0.944, 0.002)) - 0.05), 0.0014));
}

// a tee, a woman's top, or a sari's blouse with what crosses it
vec3 knitPaint(vec3 p) {
  float ax = abs(p.x);
  vec3 c = uTop * (1.0 + grain(p, 0.0032) * 0.26 + grain(p, 0.03) * 0.14);
  gRough = 0.88;
  if (uCut.x > 0.5) {
    float d = ax < 0.19 ? wrapped(p) : -1.0;
    if (d > 0.0) { // folds fan out from where it is gathered on the shoulder
      vec2 from = vec2(${num(PALLU.knot[0])} - p.x, ${num(PALLU.knot[1])} - p.y);
      return drapePaint(p, d, sin(atan(from.x, from.y) * 40.0) * smoothstep(0.02, 0.1, length(from)));
    }
    float neck = length(vec2(p.x, (p.y - 1.5) * 0.9)) - 0.076;
    vec3 bare = skinPaint(p);
    c = mix(c, uEdge * 0.8 + uTop * 0.2, thin(abs(neck - 0.005), 0.004));
    if ((neck < 0.0 && ax < 0.1) || (p.y < ${num(BLOUSE)} && ax < 0.19)) c = bare;
    else gRough = 0.88;
    c *= 1.0 - 0.4 * thin(abs(p.y - ${num(BLOUSE)}), 0.0022) * step(ax, 0.19);
    return c * (0.62 + 0.38 * smoothstep(0.0, 0.014, -d)); // in the shadow of the cloth
  }
  c = mix(c, uEdge, pattern(p, false) * 0.55);
  float neck = length(vec2(p.x, (p.y - 1.505 - 0.036 * smoothstep(0.0, 0.05, -p.z)) * (uWoman > 0.5 ? 0.92 : 1.15))) - (uWoman > 0.5 && p.z > 0.0 ? 0.07 : 0.06); // higher at the nape
  if (neck < 0.0 && ax < 0.1) return skinPaint(p);
  c *= 1.0 - thin(abs(neck - 0.0065), 0.0065) * step(1.41, p.y) * 0.2;
  c *= 1.0 - 0.25 * thin(abs(p.y - 1.0), 0.0014) * step(ax, 0.19);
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
  c = mix(c, mix(uBottom * 1.8 + 0.012, vec3(0.24, 0.15, 0.055), denim), stitch * 0.75);
  if (uCut.w > 0.5 && p.y > 0.944) { // a belt
    float buckle = step(ax, 0.02) * step(0.04, p.z);
    gRough = mix(0.55, 0.35, buckle);
    c = mix(vec3(0.022, 0.013, 0.009), vec3(0.2, 0.17, 0.11), buckle * step(0.007, max(ax - 0.006, abs(p.y - 0.958) + 0.001)));
  }
  return c;
}

// a sari's skirt, or plain loose trousers
vec3 cottonPaint(vec3 p) {
  vec3 c = uBottom * (1.0 + grain(p, 0.004) * 0.24 + grain(vec3(p.x, p.y * 0.2, p.z), 0.014) * 0.16);
  gRough = 0.85;
  if (uCut.x < 0.5) return c * (1.0 - 0.25 * thin(abs(p.y - 0.112), 0.0014));
  c = mix(c, uEdge, step(2.5, uCut.z) * pattern(p, true) * 0.8);
  c = mix(c, uEdge * (1.0 + grain(p, 0.003) * 0.3), 1.0 - smoothstep(0.142 - hPx, 0.142 + hPx, p.y));
  c = mix(c, uEdge * 0.9, thin(abs(p.y - 0.156), 0.0022) * 0.8);
  return c * (1.0 - 0.3 * thin(abs(p.y - 1.012), 0.0016)); // tucked in at the waist
}

vec3 shoePaint(vec3 p) {
  float x = abs(p.x) - 0.103, lace = uCut.y;
  float sole = 1.0 - smoothstep(0.0295 - hPx * 0.7, 0.0295 + hPx * 0.7, p.y);
  if (lace < 0.5) { // sandals: a bare foot, a strap across it and one between the toes
    vec3 c = skinPaint(p);
    c *= 1.0 - 0.35 * step(0.128, p.z) * thin(abs(fract((x + 0.036) / 0.0155) - 0.5) * 0.0155, 0.0016);
    float strap = max(thin(abs(p.z - 0.05), 0.011), thin(seg(vec2(abs(x), p.z), vec2(0.0, 0.122), vec2(0.03, 0.06)), 0.005));
    c = mix(c, uShoe, max(strap, sole));
    gRough = mix(0.56, 0.65, max(strap, sole));
    return c;
  }
  vec3 c = uShoe * (1.0 + grain(p, 0.004) * 0.35);
  float laces = thin(abs(fract(p.z / 0.017) - 0.5) * 0.017, 0.0026) * step(abs(x), 0.021) * step(0.008, p.z) * step(p.z, 0.095) * step(0.066, p.y);
  c = mix(c, vec3(0.42, 0.41, 0.39), laces);
  c = mix(c, vec3(0.42, 0.4, 0.37) * (p.y < 0.007 ? 0.4 : 1.0), sole);
  gRough = mix(0.58, 0.7, sole);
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
  int sleeved = int(uSleeve.y + 0.5);
  if (uSleeve.x > 0.0 && (kind == sleeved || kind == ${KIND.skin}) && p.y > 0.93 && p.y < 1.4 && abs(p.x) > 0.165 + max(0.0, 1.28 - p.y) * 0.35) {
    vec2 a = vec2(${ARM_JOINTS[0][0]}, ${ARM_JOINTS[0][1]}), b = vec2(${ARM_JOINTS[1][0]}, ${ARM_JOINTS[1][1]}), c = vec2(${ARM_JOINTS[2][0]}, ${ARM_JOINTS[2][1]}), q = vec2(abs(p.x), p.y);
    float t = dot(q - a, b - a) / dot(b - a, b - a);
    if (t > 1.0) t = 1.0 + max(0.0, dot(q - b, c - b) / dot(c - b, c - b));
    kind = t < uSleeve.x ? sleeved : ${KIND.skin};
  }
  vec3 painted = diffuseColor.rgb;
  if (kind == ${KIND.skin} || kind == ${KIND.hair}) diffuseColor.rgb *= headPaint(p);
  else if (kind == ${KIND.farSkin}) { // no eyeballs from this far: a pale almond and a dark spot stand for each
    vec3 c = headPaint(p);
    vec2 e = vec2(abs(p.x) - 0.031, p.y - 1.6615);
    c = mix(c, vec3(0.3, 0.25, 0.22), 0.7 * smoothstep(1.15, 0.75, length(e / vec2(0.0115, 0.0056))) * step(0.055, p.z));
    diffuseColor.rgb *= mix(c, vec3(0.03, 0.018, 0.012), 0.85 * smoothstep(0.0066, 0.0044, length(e)) * step(0.055, p.z));
  }
  else if (kind == ${KIND.shirt}) diffuseColor.rgb *= apron(vest(shirtPaint(p), p), p);
  else if (kind == ${KIND.knit}) diffuseColor.rgb *= apron(vest(knitPaint(p), p), p);
  else if (kind == ${KIND.tunic}) diffuseColor.rgb *= tunicPaint(p);
  else if (kind == ${KIND.trousers}) diffuseColor.rgb *= apron(trousersPaint(p), p);
  else if (kind == ${KIND.cotton}) diffuseColor.rgb *= cottonPaint(p);
  else if (kind == ${KIND.drape}) diffuseColor.rgb *= drapePaint(p, vLine, 0.0);
  else if (kind == ${KIND.shoe}) diffuseColor.rgb *= shoePaint(p);
  else gRough = 0.07; // eyes: their colours are on the ball itself
#ifdef ULTRA
  vec3 off = diffuseColor.rgb / max(painted * uSkin, 1e-3) - 1.0; // skin shows wherever its own colour does
  ultraBare = 1.0 - smoothstep(0.35, 0.7, length(off));
#endif
}`;

/** One person's paint. Every one shares the same shader; the colours are their own. */
export function makePaint() {
  const colour = () => ({ value: new THREE.Color() });
  const uniforms = {
    uSkin: colour(), uHair: colour(), uTop: colour(), uBottom: colour(), uDrape: colour(), uEdge: colour(), uShoe: colour(), uApron: colour(),
    uWear: { value: new THREE.Vector4() }, uCut: { value: new THREE.Vector4() }, uWoman: { value: 0 },
    uSeam: { value: [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()] }, uSleeve: { value: new THREE.Vector2() },
  };
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 });
  material.surface = 3;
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
