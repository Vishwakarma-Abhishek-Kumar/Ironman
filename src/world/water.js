import * as THREE from 'three';
// city.js imports this file back, so these may only be read inside functions
import { N, PITCH, ROAD, BLOCK, HALF, SHORE, RIVER_X } from './city.js';
import { FILM_SUN } from './sky.js';

// The river and sea surface: dark blue-grey water broken by moving wind ripples, small and sharp
// near the eye and calmer far off. On a clear day, whose haze has a negative fogNear (see sky.js), it is
// gentler and takes the colours of that sky: peach-gold at a shallow angle, green-blue only when looking
// down into it, with a broken path of glitter under the sun. It mirrors the sky more towards the horizon, and near bridges,
// banks and piers it mirrors and is shaded by them. All of that is worked out from where they stand:
// no extra passes. Close by it also shows the waves worked out in waves.js.

const time = { value: 0 };
const clock = () => { time.value = (performance.now() / 1000) % 3600; };

/** Where the banks, bridges and shore are, for a shader. */
export const seaPlaces = () => Object.entries({ SEA_N: N, SEA_PITCH: PITCH, SEA_ROAD: ROAD, SEA_WIDE: BLOCK / 2, SEA_HALF: HALF, SEA_SHORE: SHORE, SEA_RIVER: RIVER_X })
  .map(([name, value]) => `const float ${name} = ${value.toFixed(1)};`).join('\n');

/**
 * `waves` holds the uniforms of waves.js. `near` is the finely cut square that rises and falls with
 * them; the rest of the water leaves a hole for it.
 */
export function makeWaterMaterial(waves, near = false) {
  const material = new THREE.MeshStandardMaterial({ color: 0x0b2236, roughness: 0.16, metalness: 0 });
  material.surface = 0; // it has its own waves; what Ultra adds is the mirror's picture, below
  material.onBeforeRender = clock;
  material.customProgramCacheKey = () => (near ? 'water-near' : 'water');
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { uTime: time, ...waves });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSea;\nuniform sampler2D uWaves;\nuniform vec4 uWin;')
      // brought level at the rim, where the water that keeps still begins
      .replace('#include <begin_vertex>', `#include <begin_vertex>${near ? `
        vec2 waveAt = ((modelMatrix * vec4(position, 1.0)).xz - uWin.xy) * uWin.z, rim = min(waveAt, 1.0 - waveAt);
        transformed.y += texture2D(uWaves, waveAt).r * smoothstep(0.004, 0.09, min(rim.x, rim.y));` : ''}`)
      .replace('#include <project_vertex>', '#include <project_vertex>\nvSea = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
uniform float uTime;
varying vec3 vSea;
uniform sampler2D uWaves;
uniform vec4 uWin;
uniform float uWaveCell, uRain;
${seaPlaces()}
const vec3 SEA_SUN = normalize(vec3(${FILM_SUN.join(', ')}));
bool seaClear = false; // the clear-day look; set in main, since the haze is declared further down
float seaHash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
// value noise: x is the height, yz its slope
vec3 seaNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0), du = 30.0 * f * f * (f * (f - 2.0) + 1.0);
  float a = seaHash(i), b = seaHash(i + vec2(1, 0)), c = seaHash(i + vec2(0, 1)), d = seaHash(i + vec2(1, 1));
  float k = a - b - c + d;
  return vec3(a + (b - a) * u.x + (c - a) * u.y + k * u.x * u.y, du * (vec2(b - a, c - a) + k * u.yx));
}
// rings that raindrops leave: three lots of patches, each with one drop at a time, somewhere new each time
vec2 seaDrops(vec2 p) {
  vec2 sum = vec2(0.0);
  for (float i = 0.0; i < 3.0; i++) {
    vec2 q = p / 1.1 + i * vec2(0.37, 0.61), id = floor(q) + i * 57.0;
    float turn = uTime * 1.25 + seaHash(id) * 9.0, age = fract(turn), k = floor(turn);
    vec2 d = (q - floor(q) - 0.4 - 0.2 * vec2(seaHash(id + k * 1.7), seaHash(id.yx - k * 2.3))) * 1.1;
    float r = length(d), w = (r - age * 0.44) / (0.03 + 0.035 * age);
    sum += d / max(r, 0.01) * w * exp(-w * w) * (1.0 - age) * smoothstep(0.0, 0.06, age);
  }
  return sum * 0.62;
}
// one band of waves; the finer ones fade out where a pixel is wider than they are
vec2 seaBand(vec2 p, float size, float steep, float turn, float speed, float footprint) {
  mat2 m = mat2(cos(turn), sin(turn), -sin(turn), cos(turn));
  vec2 stretch = vec2(1.0, 1.5);
  vec2 q = (m * p) * stretch / size + vec2(speed, speed * 0.6) * uTime;
  vec2 g = (seaNoise(q).yz * stretch) * m;
  return g * steep * (1.0 - smoothstep(0.35, 1.1, footprint / size));
}
// 1 inside a rectangle of half sizes b, fading to nothing 'soft' metres outside it
float seaNear(vec2 q, vec2 b, float soft) {
  return 1.0 - smoothstep(0.0, soft, length(max(abs(q) - b, 0.0)));
}
// What stands in or over the water at p = world xz. r is the ray mirrored off level water, and the
// ripples only nudge the mirror image by 'wob' metres: a ray tilted by each wave would jump tens of
// metres at a shallow angle and break the image into hard blots.
// x: the mirror image of a bridge, wall or pier; y: of the buildings behind a river bank;
// z: shadow under a deck and round whatever stands in the water.
vec3 seaStructures(vec2 p, vec3 r, vec2 wob) {
  float dark = 0.0, town = 0.0, shade = 0.0;
  vec2 dir = r.xz / max(r.y, 0.17); // metres the mirrored ray runs for each metre it climbs
  vec2 w = p + wob;
  float u = p.x - SEA_RIVER;
  if (abs(u) < SEA_WIDE) {
    float bank = SEA_WIDE - abs(u);
    float reach = max((r.x < 0.0 ? u + SEA_WIDE : SEA_WIDE - u) + wob.x, 0.0); // to the bank the ray heads for
    float climb = r.y / max(abs(r.x), 0.02);
    shade = 0.6 * (1.0 - smoothstep(0.0, 3.5, bank));
    dark = 1.0 - smoothstep(0.4, 4.0, reach * climb); // the embankment wall
    if (abs(p.y) < SEA_HALF) {
      float roof = 12.0 + 3.0 * sin(p.y * 0.09);
      town = 1.0 - smoothstep(roof - 7.0, roof + 7.0, (reach + 16.0) * climb);
    }
    if (abs(p.y) < SEA_HALF + 30.0) {
      float high = 3.6 * smoothstep(0.0, 20.0, bank) + 0.6; // underside of the deck above the water
      // the deck the mirrored ray runs into, between its underside and its parapet
      float za = w.y + SEA_HALF + dir.y * high, zb = za + dir.y * 0.9, zm = 0.5 * (za + zb);
      float hit = floor(zm / SEA_PITCH + 0.5);
      if (hit >= 0.0 && hit <= SEA_N) dark = max(dark, 1.0 - smoothstep(-2.5, 3.0, abs(zm - hit * SEA_PITCH) - 0.5 * SEA_ROAD - 0.5 * abs(zb - za)));
      // the deck's shadow, thrown towards -z by the afternoon sun; longer under the low sun of a clear day
      float zs = p.y + SEA_HALF + (seaClear ? SEA_SUN.z / SEA_SUN.y : 0.58) * high;
      float over = floor(zs / SEA_PITCH + 0.5);
      if (over >= 0.0 && over <= SEA_N) shade = max(shade, 0.85 * (1.0 - smoothstep(-1.0, 1.6, abs(zs - over * SEA_PITCH) - 0.5 * SEA_ROAD)));
      // the piers of the nearest crossing, 0, 18 and 31 either side of the middle (districts.js)
      float line = floor((p.y + SEA_HALF) / SEA_PITCH + 0.5);
      if (line >= 0.0 && line <= SEA_N) {
        float a = abs(u), side = u < 0.0 ? -1.0 : 1.0;
        float pier = a < 9.0 ? 0.0 : (a < 24.5 ? 18.0 : 31.0);
        vec2 q = vec2(a - pier, p.y + SEA_HALF - line * SEA_PITCH);
        shade = max(shade, 0.9 * seaNear(q, vec2(2.1, 10.8), 3.5));
        // the mirror image may belong to the pier next door
        vec2 to = vec2(dir.x * side, dir.y);
        float am = a + to.x * 1.8;
        vec2 m = vec2(am - (am < 9.0 ? 0.0 : (am < 24.5 ? 18.0 : 31.0)) - to.x * 1.8 + wob.x * side, q.y + wob.y);
        dark = max(dark, max(seaNear(m + to, vec2(1.6, 10.0), 2.5), 0.7 * seaNear(m + to * 2.6, vec2(1.2, 9.5), 3.0)));
        // every sixth crossing hangs from pylons on footings of their own
        if (abs(mod(line, 6.0) - 3.0) < 0.5) shade = max(shade, 0.9 * seaNear(vec2(a - 32.0, abs(q.y) - 12.8), vec2(2.3, 1.7), 2.0));
      }
    }
  } else if (p.x > SEA_SHORE) {
    float x = p.x - SEA_SHORE;
    // the sea wall and the rocks heaped along it
    shade = 0.7 * (1.0 - smoothstep(3.0, 9.0, x));
    if (r.x < 0.0) dark = 1.0 - smoothstep(1.5, 5.0, (x - 3.0 + wob.x) * r.y / max(-r.x, 0.02));
    if (x < 390.0 && abs(p.y) < 60.0) {
      // the pier: its deck stands from 2.3 to 3.6 above the water
      float za = w.y + dir.y * 2.3, zb = w.y + dir.y * 4.6, xm = x + dir.x * 3.0;
      float deck = (1.0 - smoothstep(-2.5, 3.0, abs(0.5 * (za + zb)) - 14.2 - 0.5 * abs(zb - za))) * (1.0 - smoothstep(336.0, 345.0, xm));
      shade = max(shade, 0.85 * seaNear(vec2(x - 174.0, p.y + 1.0), vec2(167.0, 14.0), 3.0));
      if (x > 4.0 && x < 340.0) {
        // the outer piles, every 8 metres: a dark ring round each, and its reflection
        vec2 pile = vec2(mod(x - 4.0, 8.0) - 4.0, abs(p.y) - 14.0);
        vec2 seen = vec2(mod(x + wob.x + dir.x * 1.2 - 4.0, 8.0) - 4.0, abs(w.y + dir.y * 1.2) - 14.0);
        shade = max(shade, 0.75 * (1.0 - smoothstep(0.5, 2.2, length(pile))));
        deck = max(deck, 0.7 * seaNear(seen, vec2(0.2, 0.4), 1.8));
      }
      dark = max(dark, deck);
    }
    // the lighthouse jetty
    if (x < 345.0 && abs(p.y - 640.0) < 40.0) {
      shade = max(shade, 0.75 * seaNear(vec2(x - 165.0, p.y - 640.0), vec2(165.0, 8.0), 3.0));
      dark = max(dark, seaNear(vec2(x + dir.x * 1.5 - 165.0, w.y + dir.y * 1.5 - 640.0), vec2(165.0, 6.0), 3.5));
    }
  }
  return vec3(dark, town, shade);
}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
${near ? '' : `if (uWin.w > 0.5) { // the square of moving water goes here
  vec2 hole = abs((vSea.xz - uWin.xy) * uWin.z - 0.5);
  if (max(hole.x, hole.y) < 0.4985) discard;
}`}
// next to nothing is lit: the body colour is laid on in screen colours below, so that a warm sun
// cannot turn it olive, and the lit part is left to carry the sun's glint
diffuseColor.rgb *= 0.08;`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
#ifdef USE_FOG
seaClear = fogNear < 0.0;
#endif
float seaDist = length(cameraPosition - vSea);
float seaSpan = length(fwidth(vSea.xz)); // metres of water under one pixel
// wind patches, drawn out along the current: ruffled water and glassy slicks
float seaGust = mix(seaNoise(vec2(vSea.x / 26.0, vSea.z / 110.0) + vec2(uTime * 0.03, uTime * 0.008)).x, 0.5, smoothstep(10.0, 36.0, seaSpan));
roughnessFactor = mix(0.17, 0.4, smoothstep(60.0, 700.0, seaDist)) + 0.05 * seaGust;`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
vec3 seaUp;    // the rippled normal in the world, calmed, for the sky in the water
vec2 seaNudge; // metres the ripples shift the mirror image of what stands there
float seaRise = 0.0, seaFoam = 0.0;
{
  vec2 p = vSea.xz;
  vec2 slope = seaBand(p, 11.0, 0.035, 1.9, 0.16, seaSpan)
    + seaBand(p, 4.3, 0.05, -0.7, 0.33, seaSpan);
  vec2 bent = p + slope * 5.0; // the swell bends the ripples riding on it, so they do not read as blobs
  slope += (seaBand(bent, 1.6, 0.085, 0.9, 0.65, seaSpan)
    + seaBand(bent, 0.7, 0.075, 0.15, 1.1, seaSpan)) * (0.55 + 0.9 * seaGust);
  slope *= (1.0 - 0.5 * smoothstep(60.0, 600.0, seaDist)) * (seaClear ? 0.62 : 1.0); // calmer far off
  if (uRain > 0.0 && seaSpan < 0.16) slope += seaDrops(p) * (1.0 - smoothstep(0.03, 0.16, seaSpan));
${near ? `
  vec2 uv = (p - uWin.xy) * uWin.z;
  float e = uWaveCell * uWin.z;
  vec2 rim = min(uv, 1.0 - uv);
  float kept = smoothstep(0.004, 0.09, min(rim.x, rim.y));
  vec4 here = texture2D(uWaves, uv) * kept;
  vec2 rise = vec2(texture2D(uWaves, uv + vec2(e, 0.0)).r - texture2D(uWaves, uv - vec2(e, 0.0)).r,
    texture2D(uWaves, uv + vec2(0.0, e)).r - texture2D(uWaves, uv - vec2(0.0, e)).r) * kept / (2.0 * uWaveCell);
  seaRise = here.r;
  // where real waves run they smooth out the wind's ripples, and are drawn a little steeper than they
  // are, to be seen from the air
  slope *= 1.0 - 0.55 * smoothstep(0.012, 0.12, length(vec2(here.r, here.g * 0.3)));
  slope += rise * 1.6;
  // foam breaks up into lace as it thins
  if (here.a > 0.02) {
    float lace = seaNoise(p * 1.9 + slope).x * 0.55 + seaNoise(p * 5.3 - slope).x * 0.45;
    seaFoam = smoothstep(0.0, 0.34, here.a * 0.92 - lace) * (0.5 + 0.5 * here.a) * (0.7 + 0.5 * lace);
  }` : ''}

  seaUp = normalize(vec3(-slope.x, 1.0, -slope.y));
  normal = normalize((viewMatrix * vec4(seaUp, 0.0)).xyz);
  seaNudge = clamp(slope * 11.0, -1.6, 1.6);
}`)
      // The sun mirrored in the ripples is far past white, and spread out as one blank patch. Held down it
      // breaks up into glitter. The moon never was too bright, and lamps, jets and blasts keep their light.
      .replace('#include <lights_fragment_begin>', `vec3 seaLamps = vec3(0.0);
${THREE.ShaderChunk.lights_fragment_begin.replace('#if ( NUM_DIR_LIGHTS > 0 )', 'seaLamps = reflectedLight.directSpecular;\n$&')}`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
#if NUM_DIR_LIGHTS > 0
{
  vec3 sun = directionalLights[0].color;
  reflectedLight.directSpecular = seaLamps + (reflectedLight.directSpecular - seaLamps) * mix(0.6, seaClear ? 0.018 : 0.026, smoothstep(0.6, 1.8, max(sun.r, max(sun.g, sun.b))));
}
#endif`)
      // the sky's mirror image is drawn below from the haze colour, so the env map is not read at all
      .replace('#include <lights_fragment_maps>', '')
      // screen colours from here on, as the sky and the haze are
      .replace('#include <fog_fragment>', `#ifdef USE_FOG
{
  vec3 view = normalize(cameraPosition - vSea);
  vec3 r = reflect(-view, seaUp);
  float glint = seaClear ? max(dot(r, SEA_SUN), 0.0) : 0.0;
  r.y = abs(r.y) + 0.06; // ripples seen at a shallow angle show sky from well above the horizon
  float graze = 1.0 - clamp(dot(seaUp, view), 0.0, 1.0);
  float fresnel = seaClear ? 0.05 + 0.72 * graze * graze * graze : 0.04 + 0.7 * graze * graze * graze;
  // pale low down, slate blue overhead; the haze colour follows the time of day
  vec3 sky = fogColor * mix(vec3(0.92, 0.98, 1.04), vec3(0.5, 0.6, 0.75), smoothstep(0.08, 0.6, r.y));
  // on a clear day gold low down, then the pink above it, and the blue only from high overhead
  if (seaClear) sky = mix(mix(vec3(0.86, 0.68, 0.5), vec3(0.72, 0.63, 0.6), smoothstep(0.06, 0.3, r.y)), vec3(0.44, 0.57, 0.67), smoothstep(0.22, 0.6, r.y));
  vec3 built = seaStructures(vSea.xz, vec3(-view.x, view.y, -view.z), seaNudge);
#ifdef ULTRA
  float mirrored = uWeather.y;
  if (mirrored > 0.5) { // what really stands over there, broken up by the ripples
    float bend = min(seaDist * 0.05, 1.0);
    // ripples too small to draw smear it, most of all up and down
    vec3 seen = vec3(0.0), away = vec3(-view.x, 0.0, -view.z) * (0.3 + 0.045 * seaDist);
    vec3 shift = vec3(seaNudge.x, 0.0, seaNudge.y) * (0.07 + 0.22 * bend); // more than this folds the picture over into thin lines
    for (float i = -4.0; i < 4.5; i++) seen += ultraMirror(vSea + shift * (1.0 + 0.3 * i) + away * i * 0.3);
    sky = mix(sky, seen / 9.0, 0.72); // the rest is the open sky that the steeper ripples show
    fresnel = 0.09 + 0.75 * graze * graze;
    built *= vec3(0.12, 0.12, 0.35); // the mirror shows what these stand in for
  }
#endif
  built.x *= 0.35 + 0.65 * smoothstep(0.03, 0.22, view.y); // fainter where it would only shimmer
  vec3 body = (seaClear ? vec3(0.165, 0.3, 0.325) : fogColor * vec3(0.15, 0.215, 0.27)) * (0.85 + 0.3 * seaGust) + gl_FragColor.rgb;
  vec3 sea = mix(body, sky, min(fresnel * (1.2 - 0.4 * seaGust), seaClear ? 0.56 : 0.52) * (1.0 - max((seaClear ? 0.45 : 0.7) * built.x, (seaClear ? 0.75 : 1.0) * built.z)));
  sea = mix(sea, seaClear ? vec3(0.52, 0.45, 0.38) : fogColor * vec3(0.36, 0.33, 0.33), 0.26 * built.y * (1.0 - built.x));
  sea = mix(sea, seaClear ? vec3(0.3, 0.32, 0.24) : fogColor * vec3(0.09, 0.13, 0.18), (seaClear ? 0.45 : 0.55) * built.x);
  // a broad gold sheen towards the sun, and glints where a ripple faces it, more of them where the wind ruffles it
  if (seaClear) {
    float sheen = pow(glint, 12.0), spark = sheen * sheen;
    spark *= spark * sheen;
    sea = mix(sea, vec3(0.94, 0.77, 0.49), (0.26 * sheen + (0.25 + 0.5 * seaGust) * spark) * (1.0 - max(built.x, built.z)));
  }
  sea *= 1.0 + clamp(seaRise * 0.9, -0.22, 0.3); // light comes through a crest
  sea = mix(sea, fogColor * vec3(1.04, 1.07, 1.09), 0.88 * seaFoam);
  gl_FragColor.rgb = sea * (1.0 - (seaClear ? 0.3 : 0.4) * built.z);
}
#endif
#include <fog_fragment>`);
  };
  return material;
}
