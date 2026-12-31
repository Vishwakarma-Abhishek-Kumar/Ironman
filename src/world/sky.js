import * as THREE from 'three';
import { mulberry32 } from '../core/util.js';

export const TIME_PRESETS = {
  dusk: {
    top: 0x0b1733, horizon: 0xd8775a, bottom: 0x16121c, fog: 0x3b3248,
    sunDir: [0.55, 0.13, -0.82], sun: 0xffb27a, sunI: 1.7,
    hemiSky: 0x7182c0, hemiGround: 0x2a2030, hemiI: 0.75, env: 0.35, night: 0.75, stars: 0,
    water: 0x1a2236,
  },
  night: {
    top: 0x02050d, horizon: 0x13264a, bottom: 0x040509, fog: 0x232a3d,
    sunDir: [-0.35, 0.55, 0.45], sun: 0x9fb8ff, sunI: 0.45,
    hemiSky: 0x3a4a78, hemiGround: 0x0c0c14, hemiI: 0.45, env: 0.18, night: 1.0, stars: 1,
    water: 0x050c18,
  },
  day: {
    top: 0x2c6cc4, horizon: 0xbfd8ee, bottom: 0x8f9aa4, fog: 0xa6c1d9,
    // late afternoon: a warm sun from the left side, so facades have a lit face and a cooler shaded one
    sunDir: [-0.8, 0.43, 0.25], sun: 0xffb264, sunI: 6.4,
    hemiSky: 0xc2c6d2, hemiGround: 0xa8866c, hemiI: 1.65, env: 0.9, night: 0.04, stars: 0,
    water: 0x17384a,
  },
};

// Sun of the film look (clear daytime): 21 degrees up over the sea, which lies towards +x, and a little
// behind the usual view so that the faces towards it are lit too. TIME_PRESETS.day.sunDir stays the one
// for fog and rain.
export const FILM_SUN = [0.8, 0.36, 0.48];

// Colours below are screen (sRGB) values, the space fog is mixed in.
export const FILM_HAZE = [0.94, 0.765, 0.565]; // the golden peach of an hour before sunset; lighting.js gives the fog the same colour
const HAZE = `vec3(${FILM_HAZE.join(', ')})`;
const HAZE_SUN = 'vec3(0.945, 0.735, 0.4)'; // gold; red stays under what the glow pass picks up
const DAY_SUN = `normalize(vec3(${FILM_SUN.join(', ')}))`;
const GRADE = /* glsl */`
  vec3 sfGrade(vec3 c){
    c = clamp(c, 0.0, 1.0);
    c += 0.38 * c * (1.0 - c) * (1.0 - c); // opens the shadows; black stays black, so glows are unaffected
    c = mix(c, c * c * (3.0 - 2.0 * c), 0.34);
    float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
    c = mix(vec3(l), c, 1.16);
    // the gold is kept for what stands bright in the sun, so that a road, darker, stays grey; the
    // shade is left as it is; what is already blue (glass, water, blue paint) stays blue
    vec3 tint = mix(vec3(1.012, 0.995, 0.985), vec3(1.0), smoothstep(0.2, 0.36, l));
    c = clamp(c * mix(tint, vec3(1.055, 0.985, 0.845), smoothstep(0.45, 0.8, l) * (1.0 - smoothstep(0.03, 0.15, c.b - c.r))), 0.0, 1.0);
    // sunlit plaster and yellow paint stay under what the glow pass picks up; flame and arc light do not
    float gold = c.r - c.b;
    return c * mix(1.0, 0.945 / max(c.r, 0.945), smoothstep(0.06, 0.18, gold) * (1.0 - smoothstep(0.84, 0.95, gold)));
  }`;

// The grade of dusk and night, which keep plain fog: deeper shade, cool in the dark and warm where it is lit.
const EVENING = /* glsl */`
  vec3 sfEvening(vec3 c){
    c = clamp(c, 0.0, 1.0);
    c = mix(c, c * c * (3.0 - 2.0 * c), 0.34);
    float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
    c = mix(vec3(l), c, 1.2);
    c = clamp(c * mix(vec3(0.985, 0.995, 1.03), vec3(1.08, 1.0, 0.88), smoothstep(0.12, 0.6, l)), 0.0, 1.0);
    return c * mix(1.0, 0.945 / max(c.r, 0.945), smoothstep(0.06, 0.18, c.r - c.b) * (1.0 - smoothstep(0.84, 0.95, c.r - c.b))); // as in sfGrade
  }`;

// Fog for every material. A negative fogNear selects the film look: haze that thickens with
// distance, lies in the low ground, turns from a warm grey to peach and glows gold towards the sun,
// plus a warm/cool grade.
// fogFar is then the distance scale. A positive fogNear keeps plain linear fog.
THREE.ShaderChunk.fog_pars_vertex = /* glsl */`
#ifdef USE_FOG
  varying float vFogDepth;
  varying vec3 vFogRay;
  varying vec3 vFogWay;
#endif`;
THREE.ShaderChunk.fog_vertex = /* glsl */`
#ifdef USE_FOG
  vFogDepth = - mvPosition.z;
  vFogRay = (vec4(mvPosition.xyz, 0.0) * viewMatrix).xyz;
  vFogWay = mvPosition.xyz; // as it is: hills stretch their ray
#endif`;
THREE.ShaderChunk.fog_pars_fragment = /* glsl */`
#ifdef USE_FOG
  uniform vec3 fogColor;
  varying float vFogDepth;
  varying vec3 vFogRay;
  varying vec3 vFogWay;
  #ifdef FOG_EXP2
    uniform float fogDensity;
  #else
    uniform float fogNear;
    uniform float fogFar;
  #endif
  ${GRADE}
  ${EVENING}
#endif`;
THREE.ShaderChunk.fog_fragment = /* glsl */`
#ifdef USE_FOG
  #ifdef FOG_EXP2
    gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, 1.0 - exp(- fogDensity * fogDensity * vFogDepth * vFogDepth));
  #else
    if (fogNear < 0.0) {
      float sfDist = length(vFogRay);
      float sfLow = exp(- max(cameraPosition.y + vFogRay.y * 0.75, 0.0) / 150.0);
      // thin over the first 1200 metres, then closing faster, to hide where the built blocks end, 2200 out
      float sfFar = max(sfDist - 90.0, 0.0) / fogFar;
      float sfAmount = min(1.0 - exp(- sfFar * sfFar * (0.24 + 0.88 * sfLow)), 0.95);
      // all haze before the camera's far plane (6000), or the clipped ground draws a line against the sky
      sfAmount = mix(sfAmount, 1.0, smoothstep(3000.0, 5800.0, sfDist));
      float sfSun = pow(max(dot(vFogRay / max(sfDist, 0.001), ${DAY_SUN}) * 0.5 + 0.5, 0.0), 2.0);
      vec3 sfHaze = mix(vec3(0.74, 0.665, 0.6), fogColor, sfAmount); // warm grey at mid range, peach far off
      gl_FragColor.rgb = mix(sfGrade(gl_FragColor.rgb), mix(sfHaze, ${HAZE_SUN}, sfSun), sfAmount);
    } else {
      float sfWay = length(vFogWay), sfHaze = smoothstep(fogNear, fogFar, sfWay);
      if (fogNear > 500.0) { // clear, at dusk or night
        gl_FragColor.rgb = sfEvening(gl_FragColor.rgb);
        // mist lying in the streets, seen across the city
        sfHaze = max(sfHaze, 0.42 * smoothstep(120.0, 1300.0, sfWay) * exp(- max(cameraPosition.y + vFogRay.y, 0.0) / 45.0));
      }
      gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, sfHaze);
    }
  #endif
#endif`;

// ---- clouds ----
// Painted once into a texture, so that drawing them costs the sky two lookups. It is the ring of sky
// from the horizon to CLOUD_TOP (as the sine of the height), clockwise from -z, in two halves laid one
// above the other. Red is how deep the cloud is (its edge at 0.5), green how much sun it gets, blue and
// alpha a fine noise that tiles, to fray the edges with.
const CLOUD_W = 1024, CLOUD_ROWS = 256, CLOUD_TOP = 0.62;
let clouds = null;
function cloudTexture() {
  if (clouds) return clouds;
  const W = CLOUD_W, ROWS = CLOUD_ROWS, T = (W - 1) * 2, N = 256; // T texels right round: a half's last column is the next one's first
  const rng = mulberry32(7), clamp = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
  const grain = [0, 1].map(() => { // smooth noise that closes on itself every N texels, about -0.4 to 0.4
    const out = new Float32Array(N * N);
    for (let cells = 8, amp = 0.5; cells <= 64; cells *= 2, amp *= 0.55) {
      const grid = Float32Array.from({ length: cells * cells }, rng), run = N / cells;
      const ease = Float32Array.from({ length: run }, (_, i) => (i / run) ** 2 * (3 - 2 * i / run));
      for (let y = 0; y < N; y++) {
        const a = ((y / run) | 0) * cells, b = (a + cells) % (cells * cells), fy = ease[y % run];
        for (let x = 0; x < N; x++) {
          const i = (x / run) | 0, j = (i + 1) % cells, fx = ease[x % run];
          const low = grid[a + i] + (grid[a + j] - grid[a + i]) * fx, top = grid[b + i] + (grid[b + j] - grid[b + i]) * fx;
          out[y * N + x] += (low + (top - low) * fy - 0.5) * amp;
        }
      }
    }
    return out;
  });
  // round billows: 1 in the middle of one, 0 in the creases between
  const spot = Float32Array.from({ length: 8192 }, rng);
  const billow = (x, y) => {
    const ix = Math.floor(x), iy = Math.floor(y);
    let near = 1;
    for (let j = iy - 1; j < iy + 2; j++) for (let i = ix - 1; i < ix + 2; i++) {
      const k = (i * 157 + j * 311) & 4095, dx = i + spot[k * 2] - x, dy = j + spot[k * 2 + 1] - y, d = dx * dx + dy * dy;
      if (d < near) near = d;
    }
    return 1 - near;
  };
  const body = new Float32Array(T * ROWS).fill(-1);
  const across = T / 360, up = ROWS / CLOUD_TOP * Math.PI / 180; // texels to a degree
  // One cumulus, in degrees: a flat foot, and domes [middle, height, half width] along it, all heaped
  // out of billows `size` across.
  const heap = (az, foot, wide, tall, size, domes) => {
    const x0 = Math.floor((az - wide * 0.62) * across), x1 = (az + wide * 0.62) * across, soft = size * 1.1;
    for (let y = Math.max(1, Math.floor((foot - size * 0.4) * up)); y < Math.min(ROWS - 2, (foot + tall + size) * up); y++) {
      for (let x = x0; x < x1; x++) {
        const lean = grain[0][((y >> 1) & 255) * N + ((x >> 1) & 255)], sway = grain[1][((y * 0.7) & 255) * N + ((x * 0.7) & 255)];
        const u = (x / across - az + lean * size * 0.9) / wide * 2, e = y / up - foot + sway * size * 0.5;
        let top = 0;
        for (let k = 0; k < domes.length; k++) {
          const v = (u - domes[k][0]) / domes[k][2];
          if (v * v < 1) top = Math.max(top, domes[k][1] * Math.sqrt(1 - v * v));
        }
        // it thins out below the foot, and past the ends of the domes
        const above = clamp((e / size + 0.25) / 0.6), hold = Math.min((top * tall - e) / soft, 1.1) - 1.15
          - 1.6 * (1 - above * above * (3 - 2 * above)) - 0.5 * clamp(1 - top * 4);
        if (hold < -1.55) continue; // no billow reaches out here
        const px = x / across / size, py = y / up / size;
        const d = hold + 0.825 * billow(px, py) + 0.45 * billow(px * 2.3 + 7, py * 2.3) + 0.225 * billow(px * 5.1, py * 5.1 + 3);
        const i = y * T + (x + T) % T;
        if (d > body[i]) body[i] = d;
      }
    }
  };
  // A thin streak of high cloud, in degrees: long threads that never close up, so the sky shows through.
  const streak = (az, foot, wide, thick, rise) => {
    for (let x = Math.floor((az - wide / 2) * across); x < (az + wide / 2) * across; x++) {
      const u = (x / across - az) / wide * 2, line = foot + u * rise + grain[1][((x >> 2) & 255) + 40 * N] * thick * 2;
      for (let y = Math.max(1, Math.floor((line - thick * 2) * up)); y < Math.min(ROWS - 2, (line + thick * 2) * up); y++) {
        const e = (y / up - line) / thick, thread = grain[0][((y * 3) & 255) * N + ((x >> 1) & 255)] + grain[1][((y * 5) & 255) * N + (x & 255)] * 0.6;
        const d = 0.2 - 0.55 * e * e - 0.6 * u * u + thread * 0.9, i = y * T + (x + T) % T;
        if (d > body[i]) body[i] = Math.min(d, 0.22);
      }
    }
  };
  // Heaps away from the sun, the largest in the north-west, all clear of the skyline. Each has domes of
  // its own, for several stand in one view and a repeated outline shows at once.
  heap(-61, 5.5, 40, 11.5, 3.4, [[-0.3, 1, 0.3], [0.08, 0.7, 0.3], [0.42, 0.46, 0.3], [-0.68, 0.5, 0.26], [0, 0.3, 0.95]]);
  heap(-27, 6.5, 27, 7, 2.3, [[0.34, 1, 0.28], [0.02, 0.62, 0.26], [-0.36, 0.76, 0.24], [0.7, 0.4, 0.24], [-0.1, 0.3, 0.9]]);
  heap(-2, 5.5, 21, 4.6, 1.7, [[-0.52, 0.7, 0.28], [-0.08, 1, 0.3], [0.45, 0.45, 0.4], [0, 0.34, 0.95]]);
  heap(-92, 6.5, 25, 6, 2, [[0.5, 0.85, 0.3], [0, 0.5, 0.4], [-0.5, 1, 0.28], [0, 0.3, 0.95]]);
  heap(-42, 19, 18, 3.4, 1.9, [[-0.4, 1, 0.36], [0.2, 0.55, 0.5], [0.7, 0.35, 0.28]]);
  heap(-13, 16.5, 14, 2.7, 1.6, [[0.45, 1, 0.34], [-0.15, 0.6, 0.45], [-0.65, 0.4, 0.3]]);
  heap(-73, 23, 13, 2.7, 1.6, [[0, 1, 0.5], [0.55, 0.5, 0.4], [-0.6, 0.6, 0.35]]);
  for (const [az, foot, wide, thick, rise] of [[-24, 25, 30, 0.9, 1.6], [-50, 15.5, 24, 0.7, -0.8], [-8, 12, 26, 0.6, 0.9], [-68, 28, 34, 1, -1.5],
    [14, 21, 28, 0.9, -1.2], [-96, 17, 28, 0.8, 1.2], [50, 15, 34, 0.8, 1], [95, 24, 40, 1, 1.5], [150, 17, 36, 0.8, -1], [205, 23, 38, 1, 1.4]]) streak(az, foot, wide, thick, rise);
  for (let i = 0; i < 17; i++) {
    const az = 18 + (i + rng()) / 17 * 222, foot = 6 + rng() ** 1.4 * 22, wide = 9 + rng() * 14, tall = wide * (0.15 + 0.1 * rng());
    heap(az, foot, wide, tall, 1 + tall * 0.28, [[-0.7 + 0.3 * rng(), 0.3 + 0.7 * rng(), 0.3], [-0.2 + 0.4 * rng(), 0.5 + 0.5 * rng(), 0.35], [0.4 + 0.3 * rng(), 0.2 + 0.7 * rng(), 0.3], [0, 0.3, 0.9]]);
  }

  const data = new Uint8Array(W * ROWS * 2 * 4), fine = grain.map((g) => Uint8Array.from(g, (v) => clamp(0.5 + v * 1.25) * 255));
  for (let i = 0, y = 0; y < ROWS * 2; y++) for (let x = 0; x < W; x++, i += 4) {
    const k = (y & 255) * N + (x & 255);
    data[i + 2] = fine[0][k]; data[i + 3] = fine[1][k];
  }
  const deep = (x, y) => (y < ROWS ? Math.max(0, body[(y | 0) * T + ((x | 0) + T) % T]) : 0);
  // the way to the sun as it runs across the picture at each column, and whether it comes from behind you
  const sunAz = Math.atan2(FILM_SUN[0], -FILM_SUN[2]);
  const side = Float32Array.from({ length: T }, (_, x) => 0.87 * Math.sin(sunAz - x / T * Math.PI * 2));
  const front = Float32Array.from({ length: T }, (_, x) => -Math.cos(sunAz - x / T * Math.PI * 2));
  for (let y = 1; y < ROWS - 2; y++) for (let x = 0; x < T; x++) {
    const d = body[y * T + x];
    if (d < -0.3) continue;
    let shut = 0; // the cloud there is on the way to the sun
    for (let k = 1; k < 10; k++) shut += deep(x + side[x] * k * 3.2, y + k * 2.4);
    const face = (deep(x - 2, y) - deep(x + 2, y)) * side[x] + (deep(x, y - 2) - deep(x, y + 2)) * 0.8;
    const lit = clamp(0.12 + 0.88 * Math.exp(-shut * (0.16 - 0.05 * front[x])) + face * 0.5);
    for (let half = 0; half < 2; half++) for (let col = x - half * (W - 1); col < W; col += T) { // the columns the halves share go into both
      if (col < 0) continue;
      const to = ((half * ROWS + y) * W + col) * 4;
      data[to] = clamp(d * 0.5 + 0.5) * 255; data[to + 1] = lit * 255;
    }
  }
  clouds = new THREE.DataTexture(data, W, ROWS * 2);
  clouds.wrapS = clouds.wrapT = THREE.RepeatWrapping;
  clouds.minFilter = clouds.magFilter = THREE.LinearFilter; // no mipmaps: they would show a line where the halves meet
  clouds.needsUpdate = true;
  return clouds;
}

// The sky an hour before sunset, in screen colours, so that its horizon meets the fog exactly: clear
// blue away from the sun, then lilac, pink and peach down to the horizon; on the sun's side
// gold low down, then peach, then the same blue overhead.
const FILM_SKY = /* glsl */`
  uniform sampler2D uClouds;
  vec3 film(vec3 d){
    float h = max(d.y, 0.0);
    float c = dot(d, ${DAY_SUN}), s = max(c * 0.5 + 0.5, 0.0);
    float side = dot(d.xz, normalize(${DAY_SUN}.xz)) * 0.5 + 0.5; // 1 towards the sun, 0 away from it
    vec3 low = mix(vec3(0.945, 0.795, 0.625), vec3(0.945, 0.765, 0.53), smoothstep(0.35, 0.95, side));
    vec3 mid = mix(vec3(0.94, 0.775, 0.72), vec3(0.945, 0.755, 0.6), smoothstep(0.35, 0.95, side));
    vec3 high = mix(vec3(0.53, 0.68, 0.845) - 0.05 * h, vec3(0.92, 0.73, 0.64), smoothstep(0.45, 0.95, side) * (1.0 - smoothstep(0.45, 0.95, h)));
    float rise = smoothstep(0.1, 0.46, h);
    // by way of pink, and a little lilac half way: peach and blue mixed straight make grey
    vec3 col = min(mix(mix(low, mid, smoothstep(0.02, 0.2, h)), high, rise) + vec3(0.05, 0.0, 0.05) * rise * (1.0 - rise) * 2.0, 0.945);
    if (h < 0.6) {
      float az = atan(d.x, - d.z) * 0.1591549;
      vec2 fray = texture2D(uClouds, vec2(az * 14.0, h * 7.3)).ba - 0.5;
      float turn = fract(az + fray.x * 0.0022) * 2.0;
      float up = clamp((h + fray.y * 0.012) * ${(CLOUD_ROWS / CLOUD_TOP).toFixed(3)}, 0.0, ${CLOUD_ROWS - 1}.0) + 0.5;
      vec2 cloud = texture2D(uClouds, vec2((fract(turn) * ${CLOUD_W - 1}.0 + 0.5) / ${CLOUD_W}.0, up / ${CLOUD_ROWS * 2}.0 + 0.5 * floor(turn))).rg;
      vec3 tone = mix(mix(vec3(0.935, 0.68, 0.57), vec3(0.94, 0.64, 0.47), side), // coral below,
        mix(vec3(0.945, 0.88, 0.74), vec3(0.945, 0.84, 0.62), side), smoothstep(0.05, 0.75, cloud.g + fray.y * 0.2)); // cream on top
      col = mix(col, tone, 0.92 * smoothstep(0.42, 0.74, cloud.r + fray.x * 0.12)); // a wide ramp: feathered edges
    }
    // Everything sinks into the haze towards the horizon, which has to stay the fog's colour.
    col = mix(col, mix(${HAZE}, ${HAZE_SUN}, s * s), exp(- h * 11.0));
    // gold round the sun, a paler ring close to it, and the soft disc: all under what the glow pass picks up
    col = mix(col, vec3(0.945, 0.79, 0.53), pow(s, 10.0) * 0.75 * smoothstep(0.0, 0.12, h) * (1.0 - smoothstep(0.45, 0.8, h)));
    col = mix(col, vec3(0.945, 0.845, 0.6), exp((c - 1.0) * 60.0) * 0.8);
    return mix(col, vec3(0.945, 0.915, 0.8), smoothstep(0.9998, 0.9999, c));
  }`;

// The night sky, in screen values as the film sky is. It starts at the horizon from the haze's own colour,
// so that the last streets melt into it; the stars are points about a pixel and a half wide at any size of
// window, and thin out towards the glow over the city.
const NIGHT_SKY = /* glsl */`
  uniform vec3 uHaze; uniform float uClear; uniform float uTime;
  vec3 hash3(vec3 p){
    p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33);
    return fract((p.xxy + p.yxx) * p.zyx);
  }
  vec3 stars(vec3 d, float n, float share, float px){
    vec3 q = d * n, cell = floor(q), dice = hash3(cell), at = hash3(cell + 71.0) * 0.6 + 0.2;
    if (dice.x > share) return vec3(0.0);
    vec3 to = normalize(cell + at);
    float off = length(d - to) / px, much = pow(dice.y, 5.0);
    float light = exp(- off * off * mix(1.6, 0.6, much)) * mix(0.16, 1.0, much);
    light *= 1.0 + 0.22 * sin(uTime * (2.0 + 5.0 * dice.z) + dice.z * 60.0); // they twinkle
    return light * mix(vec3(1.0, 0.86, 0.7), vec3(0.76, 0.87, 1.0), smoothstep(0.15, 0.6, dice.z));
  }
  vec3 night(vec3 d, vec3 moon){
    float h = max(d.y, 0.0), px = max(length(fwidth(d)) * 0.75, 0.0006), c = dot(d, moon);
    vec3 col = mix(vec3(0.058, 0.082, 0.152), vec3(0.018, 0.03, 0.072), smoothstep(0.12, 0.85, h));
    col = mix(col, uHaze, exp(- 10.0 * h * h / (h + 0.05))); // level where it begins, so that no line shows
    float az = atan(d.x, - d.z) * 0.1591549, lit = pow(max(c, 0.0), 6.0), deck = 0.0;
    if (h > 0.0 && h < 0.6) {
      vec2 fray = texture2D(uClouds, vec2(az * 14.0, h * 7.3)).ba - 0.5;
      float turn = fract(az + fray.x * 0.0022) * 2.0;
      float up = clamp((h + fray.y * 0.012) * ${(CLOUD_ROWS / CLOUD_TOP).toFixed(3)}, 0.0, ${CLOUD_ROWS - 1}.0) + 0.5;
      deck = texture2D(uClouds, vec2((fract(turn) * ${CLOUD_W - 1}.0 + 0.5) / ${CLOUD_W}.0, up / ${CLOUD_ROWS * 2}.0 + 0.5 * floor(turn))).r;
      deck = smoothstep(0.36, 0.8, deck + fray.x * 0.12) * (1.0 - smoothstep(0.42, 0.6, h));
    }
    vec3 dots = stars(d, 46.0, 0.16, px * 1.15) + stars(d.zxy, 120.0, 0.13, px) * 0.62;
    col += dots * uClear * smoothstep(0.04, 0.42, h) * (1.0 - 0.9 * deck) * (1.0 - 0.75 * smoothstep(0.96, 1.0, c));
    vec3 cloud = mix(vec3(0.088, 0.105, 0.155), vec3(0.3, 0.335, 0.42), lit);
    col = mix(col, mix(cloud, uHaze, exp(- h * 11.0)), deck * 0.62);
    // the moon: a pale disc with its dark seas, its light spread through thin cloud round it
    col += vec3(0.4, 0.47, 0.62) * uClear * (0.3 * exp((c - 1.0) * 160.0) + 0.1 * exp((c - 1.0) * 14.0));
    vec3 east = normalize(cross(vec3(0.0, 1.0, 0.0), moon)), north = cross(moon, east);
    vec2 on = vec2(dot(d, east), dot(d, north)) / 0.0125;
    if (c > 0.9 && uClear > 0.0) {
      float r = length(on), seas = 0.0;
      seas += 0.5 * exp(- dot(on - vec2(-0.32, 0.36), on - vec2(-0.32, 0.36)) * 7.0) + 0.45 * exp(- dot(on - vec2(0.3, 0.26), on - vec2(0.3, 0.26)) * 10.0);
      seas += 0.42 * exp(- dot(on - vec2(-0.5, -0.12), on - vec2(-0.5, -0.12)) * 6.0) + 0.3 * exp(- dot(on - vec2(0.55, -0.02), on - vec2(0.55, -0.02)) * 14.0);
      float fine = texture2D(uClouds, on * 0.05 + 0.3).b - 0.5;
      vec3 face = vec3(0.93, 0.925, 0.88) * (1.0 - 0.42 * seas + 0.14 * fine) * (0.86 + 0.14 * sqrt(max(1.0 - r * r, 0.0)));
      col = mix(col, face, (1.0 - smoothstep(1.0 - px / 0.0125, 1.0 + px / 0.0125, r)) * uClear * (1.0 - 0.45 * deck));
    }
    return d.y < 0.0 ? uHaze : col;
  }`;

/** Linear version of the same sky, for reflections and ambient light. */
export function dayEnvironment(renderer) {
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: { uClouds: { value: cloudTexture() } },
    vertexShader: 'varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */`
      varying vec3 vDir;
      ${FILM_SKY}
      void main(){
        vec3 d = normalize(vDir);
        vec3 col = pow(film(d), vec3(2.2)) * 1.15;
        col = mix(col, vec3(0.25, 0.215, 0.19), 1.0 - smoothstep(-0.15, 0.0, d.y)); // the warm ground
        col += vec3(1.0, 0.72, 0.42) * pow(max(dot(d, ${DAY_SUN}), 0.0), 200.0) * 5.0;
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const geometry = new THREE.SphereGeometry(50, 32, 16);
  const scene = new THREE.Scene();
  scene.add(new THREE.Mesh(geometry, material));
  const pmrem = new THREE.PMREMGenerator(renderer);
  // as big as the ones made from the photographs: another size would have every shader in the city built again
  const texture = pmrem.fromScene(scene, 0, 0.1, 100, { size: 512 }).texture;
  pmrem.dispose();
  geometry.dispose();
  material.dispose();
  return texture;
}

export class Sky {
  constructor(scene) {
    this.uniforms = {
      uTop: { value: new THREE.Color() },
      uHorizon: { value: new THREE.Color() },
      uBottom: { value: new THREE.Color() },
      uSunDir: { value: new THREE.Vector3(0, 1, 0) },
      uSun: { value: new THREE.Color() },
      uStars: { value: 0 },
      uFilm: { value: 0 },
      uClouds: { value: cloudTexture() },
      uNight: { value: 0 }, uClear: { value: 1 }, uTime: { value: 0 }, uHaze: { value: new THREE.Vector3() },
    };
    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      vertexShader: /* glsl */`
        varying vec3 vDir;
        void main(){
          vDir = normalize(position);
          vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          gl_Position = p.xyww;
        }`,
      fragmentShader: /* glsl */`
        uniform vec3 uTop; uniform vec3 uHorizon; uniform vec3 uBottom; uniform vec3 uSunDir; uniform vec3 uSun; uniform float uStars; uniform float uFilm; uniform float uNight;
        varying vec3 vDir;
        ${FILM_SKY}
        ${NIGHT_SKY}
        float h31(vec3 p){ p = fract(p*0.3183099+.1); p *= 17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
        void main(){
          vec3 d = normalize(vDir);
          if (uNight > 0.5) {
            float grit = fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(0.06711, 0.00584)))) - 0.5;
            gl_FragColor = vec4(night(d, normalize(uSunDir)) + grit * 1.4 / 255.0, 1.0); return;
          }
          if (uFilm > 0.5) {
            // less than one step of dither, or such smooth colour shows bands
            float grit = fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(0.06711, 0.00584)))) - 0.5;
            gl_FragColor = vec4(film(d) + grit / 255.0, 1.0); return;
          }
          float h = d.y;
          vec3 col = h > 0.0 ? mix(uHorizon, uTop, pow(clamp(h, 0.0, 1.0), 0.55)) : mix(uHorizon, uBottom, pow(clamp(-h * 4.0, 0.0, 1.0), 0.6));
          float s = max(dot(d, normalize(uSunDir)), 0.0);
          col += uSun * (pow(s, 900.0) * 6.0 + pow(s, 12.0) * 0.35);
          if (uStars > 0.0 && h > 0.05) {
            vec3 g = floor(d * 260.0);
            float st = step(0.9965, h31(g));
            col += vec3(st) * uStars * smoothstep(0.05, 0.35, h) * 1.4;
          }
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(4500, 32, 16), mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1000; // after everything solid: only the pixels left open are shaded
    scene.add(this.mesh);

    // Over the foot of a photographed sky: the haze the land fades into, or the land would end in a line.
    this.veil = new THREE.Mesh(this.mesh.geometry, new THREE.ShaderMaterial({
      uniforms: { uHaze: this.uniforms.uHaze, uThin: { value: 10 } },
      side: THREE.BackSide, transparent: true, depthWrite: false, fog: false,
      vertexShader: mat.vertexShader,
      fragmentShader: `uniform vec3 uHaze; uniform float uThin; varying vec3 vDir;
        void main(){ float h = max(normalize(vDir).y, 0.0); gl_FragColor = vec4(uHaze, exp(- uThin * h * h / (h + 0.05))); }`,
    }));
    this.veil.frustumCulled = this.veil.visible = false;
    this.veil.renderOrder = -1000; // before everything else that is see-through
    scene.add(this.veil);
  }

  /** Lays the haze over the foot of a photographed sky; the smaller `thin`, the higher it reaches. */
  setVeil(haze, thin) {
    this.veil.visible = !!haze;
    if (!haze) return;
    const c = haze.clone().convertLinearToSRGB();
    this.uniforms.uHaze.value.set(c.r, c.g, c.b);
    this.veil.material.uniforms.uThin.value = thin;
  }

  apply(p) {
    this.uniforms.uTop.value.set(p.top);
    this.uniforms.uHorizon.value.set(p.horizon);
    this.uniforms.uBottom.value.set(p.bottom);
    this.uniforms.uSunDir.value.set(...p.sunDir).normalize();
    this.uniforms.uSun.value.set(p.sun);
    this.uniforms.uStars.value = p.stars;
  }

  follow(cam) { this.mesh.position.copy(cam.position); this.veil.position.copy(cam.position); this.uniforms.uTime.value = (performance.now() / 1000) % 3600; }

  /** The night sky over a haze of this colour, with the moon where its light comes from; null puts it away. */
  setNight(haze, moon, clear) {
    const u = this.uniforms;
    u.uNight.value = haze ? 1 : 0;
    if (!haze) return;
    const c = haze.clone().convertLinearToSRGB();
    u.uHaze.value.set(c.r, c.g, c.b); u.uSunDir.value.copy(moon); u.uClear.value = clear;
  }
}

/** Rain streaks that follow the camera. */
export class Rain {
  constructor(scene) {
    const COUNT = 2600;
    this.count = COUNT;
    const pos = new Float32Array(COUNT * 6);
    this.offsets = new Float32Array(COUNT * 3);
    for (let i = 0; i < COUNT; i++) {
      this.offsets[i * 3] = (Math.random() - 0.5) * 160;
      this.offsets[i * 3 + 1] = Math.random() * 120;
      this.offsets[i * 3 + 2] = (Math.random() - 0.5) * 160;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.lines = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: 0x9fb8d6, transparent: true, opacity: 0.35, depthWrite: false }));
    this.lines.frustumCulled = false;
    this.lines.visible = false;
    scene.add(this.lines);
  }
  update(dt, cam) {
    if (!this.lines.visible) return;
    const p = this.lines.geometry.attributes.position.array;
    const o = this.offsets;
    for (let i = 0; i < this.count; i++) {
      o[i * 3 + 1] -= dt * 90;
      if (o[i * 3 + 1] < -60) o[i * 3 + 1] += 120;
      const x = cam.position.x + o[i * 3], y = cam.position.y + o[i * 3 + 1], z = cam.position.z + o[i * 3 + 2];
      p[i * 6] = x; p[i * 6 + 1] = y; p[i * 6 + 2] = z;
      p[i * 6 + 3] = x + 0.3; p[i * 6 + 4] = y + 2.4; p[i * 6 + 5] = z;
    }
    this.lines.geometry.attributes.position.needsUpdate = true;
  }
}
