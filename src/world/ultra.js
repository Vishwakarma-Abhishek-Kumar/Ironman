import * as THREE from 'three';
import { mulberry32 } from '../core/util.js';
import './sky.js'; // its haze has to be in three's shaders before what is added to them here

/**
 * What the Ultra graphics setting adds to every surface: fine bumps and wear, rounded edges, shadows
 * that soften away from what throws them, puddles in the rain that mirror the street, and light
 * that comes through skin. (Corner shade and light in the air are in shade.js, the mirror in mirror.js.)
 *
 * All of it is written into three's own shader parts behind `#ifdef ULTRA`, and only this setting gives
 * the materials that word. On the others the graphics card is handed exactly what it was before.
 *
 * A material may say what it is made of with `material.surface`:
 *   0 nothing is added   1 plaster, paint, metal, wood (the usual)   2 ground   3 cloth and skin   4 walls: plaster, brick, concrete
 * and `material.boxes = true` if it is only worn by boxes one metre wide, scaled: their edges are rounded.
 */
export const ULTRA = { on: false };
/** Low: every surface but lacquer and skin is lit the simple way, see the end of this file. */
export const PLAIN = { on: false };

/** Shared by every material: three copies a shader's uniforms for each, so these hand back themselves. */
const shared = (value) => { value.clone = () => value; return value; };
export const micro = shared(new THREE.DataTexture(new Uint8Array([128, 128, 128, 128]), 1, 1));
export const mirrorMap = shared(new THREE.FramebufferTexture(768, 432));
mirrorMap.minFilter = mirrorMap.magFilter = THREE.LinearFilter;
export const mirrorMatrix = shared(new THREE.Matrix4());
export const weather = shared(new THREE.Vector4()); // x: how wet the ground is; y: 1 while the mirror is drawn
for (const lib of [THREE.ShaderLib.standard, THREE.ShaderLib.physical])
  Object.assign(lib.uniforms, { uMicro: { value: micro }, uMirror: { value: mirrorMap }, uMirrorAt: { value: mirrorMatrix }, uWeather: { value: weather } });

// ---- which materials ----
const made = new Set(); // WeakRefs
function kindOf(m) {
  if (m.surface !== undefined) return m.surface;
  return m.isMeshPhysicalMaterial || m.transparent || m.alphaTest > 0 || m.metalness > 0.6 || m.roughness < 0.25 ? 0 : 1;
}
Object.defineProperty(THREE.MeshStandardMaterial.prototype, 'defines', {
  configurable: true,
  get() {
    const d = this._defines;
    if (d) {
      delete d.ULTRA; delete d.ULTRA_BOXES; delete d.PLAIN; delete d.PLAIN_GLOSS;
      if (ULTRA.on) { d.ULTRA = kindOf(this); if (this.boxes) d.ULTRA_BOXES = 1; }
      if (PLAIN.on && !this.isMeshPhysicalMaterial) { // the suit and lacquer keep their shine
        d.PLAIN = 1;
        if (this.glossy || this.metalness > 0.3 || this.roughness < 0.45) d.PLAIN_GLOSS = 1;
      }
    }
    return d;
  },
  set(d) {
    if (!this._defines) made.add(new WeakRef(this));
    this._defines = d;
  },
});

export function setUltra(on) {
  if (ULTRA.on === on) return;
  ULTRA.on = on;
  if (on && micro.image.width === 1) paintMicro();
  renew();
}

export function setPlain(on) {
  if (PLAIN.on === on) return;
  PLAIN.on = on;
  renew();
}

function renew() {
  for (const ref of made) { const m = ref.deref(); if (m) m.needsUpdate = true; else made.delete(ref); }
}

// ---- the picture of bumps ----
/** A tile of worn plaster: its slope in red and green, height in blue, and in alpha how rough it is. */
function paintMicro() {
  const S = 512, rng = mulberry32(311), h = new Float32Array(S * S), rough = new Float32Array(S * S);
  const wave = (out, cells, amp) => {
    const grid = Float32Array.from({ length: cells * cells }, rng), run = S / cells;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const u = x / run, v = y / run, i = u | 0, j = v | 0, a = u - i, b = v - j, fx = a * a * (3 - 2 * a), fy = b * b * (3 - 2 * b);
      const i1 = (i + 1) % cells, j1 = (j + 1) % cells;
      const top = grid[j * cells + i] + (grid[j * cells + i1] - grid[j * cells + i]) * fx, low = grid[j1 * cells + i] + (grid[j1 * cells + i1] - grid[j1 * cells + i]) * fx;
      out[y * S + x] += (top + (low - top) * fy - 0.5) * amp;
    }
  };
  for (const [cells, amp] of [[4, 0.5], [8, 0.42], [16, 0.32], [32, 0.24], [64, 0.2], [128, 0.16], [256, 0.12]]) wave(h, cells, amp);
  for (const [cells, amp] of [[4, 0.6], [16, 0.4], [64, 0.4]]) wave(rough, cells, amp);
  const at = (x, y) => (((y | 0) + S) % S) * S + (((x | 0) + S) % S);
  for (let i = 0; i < 1500; i++) { // pits, where a bubble or a chip has come out
    const x = rng() * S, y = rng() * S, r = 1 + rng() ** 4 * 5, deep = 0.12 + rng() * 0.25;
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      const d = 1 - (dx * dx + dy * dy) / (r * r);
      if (d > 0) h[at(x + dx, y + dy)] -= deep * d;
    }
  }
  for (let i = 0; i < 7; i++) { // hairline cracks
    let x = rng() * S, y = rng() * S, way = rng() * 6.283;
    for (let k = 0; k < 150 + rng() * 200; k++) {
      way += (rng() - 0.5) * 0.7; x += Math.cos(way); y += Math.sin(way);
      h[at(x, y)] -= 0.13; h[at(x + 1, y)] -= 0.06;
    }
  }
  const data = new Uint8Array(S * S * 4), byte = (v) => Math.max(0, Math.min(255, Math.round((v * 0.5 + 0.5) * 255)));
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const i = at(x, y) * 4;
    data[i] = byte((h[at(x - 1, y)] - h[at(x + 1, y)]) * 2.2); data[i + 1] = byte((h[at(x, y - 1)] - h[at(x, y + 1)]) * 2.2);
    data[i + 2] = byte(h[at(x, y)] * 1.1); data[i + 3] = byte(rough[at(x, y)] * 1.2);
  }
  micro.image = { data, width: S, height: S };
  micro.wrapS = micro.wrapT = THREE.RepeatWrapping;
  micro.magFilter = THREE.LinearFilter; micro.minFilter = THREE.LinearMipmapLinearFilter;
  micro.generateMipmaps = true; micro.anisotropy = 8;
  micro.needsUpdate = true;
}

// ---- what goes into three's shaders ----
const C = THREE.ShaderChunk;
const add = (name, text, first = false) => { C[name] = first ? `${text}\n${C[name]}` : `${C[name]}\n${text}`; };

// where a point lies on its own shape, in metres: bumps stay put on whatever moves
add('fog_pars_vertex', /* glsl */`
#if defined( ULTRA ) && defined( USE_FOG )
  varying vec3 vUltraAt;
  #ifdef ULTRA_BOXES
    varying vec3 vUltraSpan;
  #endif
#endif`);
add('fog_vertex', /* glsl */`
#if defined( ULTRA ) && defined( USE_FOG )
  vec3 surfSpan = vec3(length(modelMatrix[0].xyz), length(modelMatrix[1].xyz), length(modelMatrix[2].xyz));
  #ifdef USE_INSTANCING
    surfSpan *= vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
  #endif
  vUltraAt = position * surfSpan;
  #ifdef ULTRA_BOXES
    vUltraSpan = surfSpan;
  #endif
#endif`);

add('fog_pars_fragment', /* glsl */`
#if defined( ULTRA ) && defined( USE_FOG )
  varying vec3 vUltraAt;
  #ifdef ULTRA_BOXES
    varying vec3 vUltraSpan;
  #endif
  uniform sampler2D uMicro;
  uniform sampler2D uMirror;
  uniform mat4 uMirrorAt;
  uniform vec4 uWeather;
  float ultraPuddle = 0.0;
  float ultraBare = 0.0; // 1 where skin shows
  vec2 ultraTilt = vec2(0.0);
  // the picture in the mirror at a point of its plane
  vec3 ultraMirror(vec3 at) {
    vec4 p = uMirrorAt * vec4(at, 1.0);
    return textureLod(uMirror, clamp(p.xy / p.w, 0.002, 0.998), 0.0).rgb;
  }
#endif`);

add('lights_physical_fragment', /* glsl */`
#if defined( ULTRA ) && defined( USE_FOG )
#if ULTRA > 0
{
  vec3 dx = dFdx(vUltraAt), dy = dFdy(vUltraAt), way = abs(cross(dx, dy));
  vec2 st, sx, sy; // laid square on whichever way the face looks
  #ifdef ULTRA_BOXES
    vec2 room, half_;
    vec3 mid = vec3(vUltraAt.x, vUltraAt.y - 0.5 * vUltraSpan.y, vUltraAt.z), span = vUltraSpan * 0.5;
  #endif
  if (way.y > max(way.x, way.z)) {
    st = vUltraAt.xz; sx = dx.xz; sy = dy.xz;
    #ifdef ULTRA_BOXES
      room = mid.xz; half_ = span.xz;
    #endif
  } else if (way.x > way.z) {
    st = vUltraAt.zy; sx = dx.zy; sy = dy.zy;
    #ifdef ULTRA_BOXES
      room = mid.zy; half_ = span.zy;
    #endif
  } else {
    st = vUltraAt.xy; sx = dx.xy; sy = dy.xy;
    #ifdef ULTRA_BOXES
      room = mid.xy; half_ = span.xy;
    #endif
  }
  float px = max(length(sx), length(sy)); // metres to a pixel
  float dull = smoothstep(0.12, 0.42, roughnessFactor) * (1.0 - 0.7 * metalnessFactor) * (1.0 - ultraBare); // glass and polish stay smooth
  if (px < 0.2) {
    #if ULTRA == 2
      const float SIZE = 1.7, FINE = 0.8, BROAD = 0.7, TONE = 0.4, STAIN = 0.6;
    #elif ULTRA == 3
      const float SIZE = 0.11, FINE = 0.3, BROAD = 0.16, TONE = 0.12, STAIN = 0.08;
    #elif ULTRA == 4
      const float SIZE = 0.95, FINE = 0.68, BROAD = 0.6, TONE = 0.34, STAIN = 0.6;
    #else
      const float SIZE = 0.42, FINE = 0.26, BROAD = 0.14, TONE = 0.2, STAIN = 0.3;
    #endif
    float fade = dull * (1.0 - smoothstep(0.07, 0.2, px));
    // seen edge on the grain would be drawn out into scratches: there it is read coarser both ways, and lies flatter
    float wide_ = length(sx), high_ = length(sy);
    vec2 gx = sx * max(1.0, 0.4 * high_ / max(wide_, 1e-6)), gy = sy * max(1.0, 0.4 * wide_ / max(high_, 1e-6));
    fade *= smoothstep(ULTRA == 4 ? 0.12 : 0.02, ULTRA == 4 ? 0.5 : 0.3, abs(dot(normal, normalize(vViewPosition))));
    vec4 fine = textureGrad(uMicro, st / SIZE, gx / SIZE, gy / SIZE);
    vec4 broad = textureGrad(uMicro, st.yx / (SIZE * 5.3) + 0.37, gx.yx / (SIZE * 5.3), gy.yx / (SIZE * 5.3));
    ultraTilt = ((fine.xy - 0.5) * FINE + (broad.yx - 0.5) * BROAD) * fade;
    diffuseColor.rgb *= 1.0 + ((fine.z - 0.5) * TONE + (broad.z - 0.5) * STAIN) * fade;
    roughnessFactor = clamp(roughnessFactor + ((broad.w - 0.5) * 0.5 + (fine.z - 0.5) * 0.18) * fade, 0.05, 1.0);
  }
  #ifdef ULTRA_BOXES
  { // edges rounded over, and their paint a little worn
    vec2 gap = half_ - abs(room);
    float r = min(0.05, min(half_.x, half_.y) * 0.5), seen = 1.0 - smoothstep(0.4, 1.6, px / r);
    vec2 bend = clamp(1.0 - gap / r, 0.0, 1.0) * seen;
    ultraTilt += sign(room) * bend * bend * 0.9;
    diffuseColor.rgb *= 1.0 + 0.16 * max(bend.x, bend.y);
  }
  #endif
  #if ULTRA == 2
  if (uWeather.x > 0.0) { // soaked, with water standing in the hollows
    vec3 at = cameraPosition + vFogRay;
    float level = smoothstep(0.93, 0.99, (vec4(normal, 0.0) * viewMatrix).y);
    float hollow = texture2D(uMicro, at.xz / 23.0).z * 0.65 + texture2D(uMicro, at.zx / 7.3).z * 0.35;
    ultraPuddle = smoothstep(0.44, 0.62, hollow) * level * uWeather.x;
    ultraTilt *= 1.0 - ultraPuddle;
    diffuseColor.rgb *= 1.0 - (0.3 + 0.25 * ultraPuddle) * uWeather.x;
    roughnessFactor = mix(roughnessFactor * (1.0 - 0.45 * uWeather.x), 0.07, ultraPuddle);
  }
  #endif
  if (dot(ultraTilt, ultraTilt) > 0.0) { // tilt the normal along the face
    vec3 q0 = dFdx(- vViewPosition), q1 = dFdy(- vViewPosition), across = cross(q1, normal), along = cross(normal, q0);
    vec3 T = across * sx.x + along * sy.x, B = across * sx.y + along * sy.y;
    float most = max(dot(T, T), dot(B, B));
    if (most > 0.0) normal = normalize(normal + (T * ultraTilt.x + B * ultraTilt.y) * inversesqrt(most) * (gl_FrontFacing ? 1.0 : - 1.0));
  }
}
#endif
#endif`, true);

// less of the sky reaches the foot of a wall; and light that went in beside a shadow's edge comes out of skin red
add('aomap_fragment', /* glsl */`
#if defined( ULTRA ) && defined( USE_FOG )
#if ULTRA > 0
{
  float up = (vec4(normal, 0.0) * viewMatrix).y;
  reflectedLight.indirectDiffuse *= 1.0 - 0.3 * (1.0 - abs(up)) * exp(- max(cameraPosition.y + vFogRay.y, 0.0) / 2.2);
  #if ULTRA == 3 && NUM_DIR_LIGHTS > 0
  if (ultraBare > 0.0) {
    float facing = dot(normal, directionalLights[0].direction);
    float through = max(smoothstep(- 0.45, 0.6, facing) * 0.6 - saturate(facing), 0.0);
    float rim = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 3.0) * saturate(0.4 - facing) * 0.35;
    float open_ = 1.0;
    #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
      if (receiveShadow) open_ = getShadow(directionalShadowMap[0], directionalLightShadows[0].shadowMapSize, 1.0, directionalLightShadows[0].shadowBias, directionalLightShadows[0].shadowRadius, vDirectionalShadowCoord[0]);
    #endif
    reflectedLight.directDiffuse += directionalLights[0].color * material.diffuseColor * RECIPROCAL_PI * vec3(1.0, 0.36, 0.2) * (through + rim) * open_ * ultraBare;
  }
  #endif
}
#endif
#endif`);

// the mirror's picture is of a finished frame, so it goes in last
add('fog_fragment', /* glsl */`
#if defined( ULTRA ) && defined( USE_FOG )
#if ULTRA == 2
  if (ultraPuddle > 0.0 && uWeather.y > 0.5) {
    vec3 at = cameraPosition + vFogRay;
    float graze = 1.0 - abs(normalize(vFogRay).y);
    // drops keep the water moving, which smears the picture along the way you look
    vec3 along = vec3(vFogRay.x, 0.0, vFogRay.z) * 0.02, seen = vec3(0.0);
    vec2 stir = (texture2D(uMicro, at.xz * 0.9).xy - 0.5) * 0.25;
    for (float i = -2.0; i < 2.5; i++) seen += ultraMirror(at + vec3(stir.x, 0.0, stir.y) + along * i);
    gl_FragColor.rgb = mix(gl_FragColor.rgb, seen * 0.2, ultraPuddle * (0.1 + 0.62 * graze * graze * graze));
  }
#endif
#endif`);

// Shadows: a few looks from further up the sun's way tell how far off the caster is, and that sets how soft.
const PCF = /shadow = \(\s*texture\( shadowMap, vec3\( shadowCoord\.xy \+ vogelDiskSample\( 0, 5[\s\S]*?\) \* 0\.2;/;
if (!PCF.test(C.shadowmap_pars_fragment)) console.warn('Ultra: the shadow part of three.js has changed, so its shadows stay as they were');
C.shadowmap_pars_fragment = C.shadowmap_pars_fragment.replace(PCF, (old) => /* glsl */`
#ifdef ULTRA
  float lift = 5.0 / 1390.0, far = 0.0; // 5 metres, of the depth the shadow camera covers
  for (int i = 0; i < 4; i ++) far += 1.0 - textureLod( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( i, 4, phi ) * radius * 1.5, shadowCoord.z - lift ), 0.0 );
  vec2 wide = texelSize * mix( 1.1, 4.2, far * 0.25 );
  shadow = 0.0;
  for (int i = 0; i < 8; i ++) shadow += textureLod( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( i, 8, phi ) * wide, shadowCoord.z ), 0.0 );
  shadow *= 0.125;
#else
  ${old}
#endif`);

// ---- Low: plain light ----
// The sun, the lamps and the sky fall on everything as plain diffuse light, with no highlight worked out: that
// is much of what a pixel costs. Glass and metal (`material.glossy`, or by their roughness) also mirror the sky,
// by a short formula (Karis, "Physically Based Shading on Mobile") in place of a look into a table.
const LIT = 'const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight';
add('lights_physical_pars_fragment', /* glsl */`
#ifdef PLAIN
void RE_Direct_Plain( const in IncidentLight directLight, ${LIT} ) {
  reflectedLight.directDiffuse += saturate(dot(geometryNormal, directLight.direction)) * 0.96 * RECIPROCAL_PI * directLight.color * material.diffuseContribution;
}
void RE_IndirectDiffuse_Plain( const in vec3 irradiance, ${LIT} ) {
  #ifdef PLAIN_GLOSS
    reflectedLight.indirectDiffuse += irradiance * RECIPROCAL_PI * material.diffuseContribution * 0.95;
  #else
    reflectedLight.indirectDiffuse += irradiance * RECIPROCAL_PI * (material.diffuseContribution * 0.95 + 0.04); // and the little a dull surface throws back
  #endif
}
void RE_IndirectSpecular_Plain( const in vec3 radiance, const in vec3 clearcoatRadiance, ${LIT} ) {
  #ifdef PLAIN_GLOSS
    vec4 r = material.roughness * vec4(-1.0, -0.0275, -0.572, 0.022) + vec4(1.0, 0.0425, 1.04, -0.04);
    float a = min(r.x * r.x, exp2(-9.28 * saturate(dot(geometryNormal, geometryViewDir)))) * r.x + r.y;
    reflectedLight.indirectSpecular += radiance * (material.specularColorBlended * (r.z - 1.04 * a) + r.w + 1.04 * a);
  #endif
}
#undef RE_Direct
#undef RE_IndirectDiffuse
#undef RE_IndirectSpecular
#define RE_Direct RE_Direct_Plain
#define RE_IndirectDiffuse RE_IndirectDiffuse_Plain
#define RE_IndirectSpecular RE_IndirectSpecular_Plain
#endif`);
const swap = (name, from, to) => {
  if (!C[name].includes(from)) console.warn(`Low: ${name} of three.js has changed, so it stays as it was`);
  C[name] = C[name].replace(from, to);
};
swap('lights_fragment_begin', '#ifdef STANDARD', '#if defined( STANDARD ) && ! defined( PLAIN )');
swap('lights_fragment_maps', '#if defined( USE_ENVMAP ) && defined( RE_IndirectSpecular )', '#if defined( USE_ENVMAP ) && defined( RE_IndirectSpecular ) && ( ! defined( PLAIN ) || defined( PLAIN_GLOSS ) )');
C.normal_fragment_maps = `#ifndef PLAIN\n${C.normal_fragment_maps}\n#endif`; // no grain in the light
