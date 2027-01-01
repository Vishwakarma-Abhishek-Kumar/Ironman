import * as THREE from 'three';
import { LAMPS } from './plates.js';

// The finish of Vikrant's armour, over the pictures it comes with: hair scratches and a little unevenness
// in the polish, a cool light along its outline, and circuits that beat, run, and flare with his power.
// For an unlocked suit his own plates are repainted: the black, the silver, the gold and the light each to a colour.

const HEAD = /* glsl */`
varying vec3 vPlate; uniform float uBeat, uPower;
float speck(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float cloud(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  vec2 o = vec2(0.0, 1.0);
  return mix(mix(mix(speck(i), speck(i + o.yxx), f.x), mix(speck(i + o.xyx), speck(i + o.yyx), f.x), f.y),
    mix(mix(speck(i + o.xxy), speck(i + o.yxy), f.x), mix(speck(i + o.xyy), speck(i + o.yyy), f.x), f.y), f.z);
}
`;

// His own colours, as on his sheet: the black deep, the silver bright, the gold full, and every edge drawn clean.
const SHARP = /* glsl */`
vec3 sharpen(vec3 c, vec3 about, float off) {
  c = max(c + (c - about) * mix(0.9, 0.0, smoothstep(5.8, 7.5, off)), 0.0); // from further off it would only be grain
  float l = max(c.r, max(c.g, c.b)), pale = min(c.r, min(c.g, c.b)) / max(l, 0.001);
  c *= mix(0.5, 1.4, smoothstep(0.03, 0.3, l));
  float gold = smoothstep(0.75, 0.5, pale) * step(c.b, c.r) * smoothstep(0.05, 0.14, l);
  return mix(mix(c, vec3(l * 1.25) * vec3(0.95, 1.0, 1.08), smoothstep(0.12, 0.3, l) * (1.0 - gold) * 0.5), c * vec3(1.22, 1.0, 0.66), gold * 0.7);
}
`;

const PAINT = /* glsl */`
uniform float uPaint; uniform vec3 uDark, uLight, uGold, uTint;
float peak(vec3 c) { return max(c.r, max(c.g, c.b)); }
vec3 repaint(vec3 c) {
  float l = peak(c), pale = min(c.r, min(c.g, c.b)) / max(l, 0.001);
  vec3 to = mix(uDark * (0.45 + l * 9.0), uLight * l * 1.55, smoothstep(0.07, 0.2, l));
  to = mix(to, uGold * l * 1.9, smoothstep(0.72, 0.5, pale) * step(c.b, c.r) * smoothstep(0.06, 0.14, l));
  return mix(to, uTint * l, smoothstep(0.6, 0.35, pale) * step(c.r, c.b) * smoothstep(0.05, 0.12, l));
}
`;

/** What can be turned on his armour; the colours are those of the suit, and `uPaint` how far they have come through. */
export function armourDials() {
  const color = () => ({ value: new THREE.Color() });
  return { uBeat: { value: 0 }, uPower: { value: 0 }, uPaint: { value: 0 }, uDark: color(), uLight: color(), uGold: color(), uTint: color(), uCap: color(), uMask: color(), uTrim: color(), uVisor: color() };
}

/** Gives the materials the finish. Returns the two dials: `uBeat`, the time, and `uPower`, 0 at rest to 1 in full flow. */
export function finishArmour(materials, dials = armourDials()) {
  for (const m of new Set(materials)) {
    const paint = !m.vertexColors, own = m.onBeforeCompile, key = m.customProgramCacheKey(); // the helmet is drawn on by a shader of its own (hero.js)
    m.onBeforeCompile = (s) => {
      own(s);
      Object.assign(s.uniforms, dials, m.name === 'armour_helmet' && { uDark: dials.uCap, uLight: dials.uMask, uGold: dials.uTrim }); // his helmet has colours of its own
      s.vertexShader = `varying vec3 vPlate;\n${s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvPlate = position;')}`;
      // the plate before his face stays dark, so that his eyes are what is seen of it
      const painting = m.name === 'armour_helmet' ? `uniform vec3 uVisor;${PAINT.replace('uDark * (', 'mix(uDark, uVisor, smoothstep(1.815, 1.80, vPlate.y) * smoothstep(0.07, 0.10, vPlate.z)) * (')}` : PAINT;
      s.fragmentShader = HEAD + (paint ? SHARP + painting + LAMPS : '') + s.fragmentShader
        .replace('#include <map_fragment>', `#include <map_fragment>\n${paint && m.map ? 'if (uPaint < 1.0) diffuseColor.rgb = mix(sharpen(diffuseColor.rgb, texture2D(map, vMapUv, 2.5).rgb, vViewPosition.z), diffuseColor.rgb, uPaint);' : ''}
${paint ? 'if (uPaint > 0.0) diffuseColor.rgb = mix(diffuseColor.rgb, repaint(diffuseColor.rgb), uPaint);' : ''}`)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
float close = 1.0 - smoothstep(3.0, 9.0, vViewPosition.z); // too fine to see from further off, and it would crawl
if (close > 0.0) {
  // long thin marks two ways across him, only where the plates get rubbed
  float worn = smoothstep(0.45, 0.7, cloud(vPlate * 9.0));
  float marks = smoothstep(0.8, 0.95, cloud(vPlate * vec3(260.0, 14.0, 60.0))) + smoothstep(0.82, 0.95, cloud(vPlate.yzx * vec3(240.0, 40.0, 12.0)));
  roughnessFactor = clamp(roughnessFactor + close * (0.16 * (cloud(vPlate * 28.0) - 0.5) + 0.3 * marks * worn), 0.06, 1.0);
  diffuseColor.rgb *= 1.0 + close * marks * worn * 0.35;
}`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
${paint ? 'totalEmissiveRadiance = mix(totalEmissiveRadiance, uTint * peak(totalEmissiveRadiance) * 1.1, uPaint);\nif (uPaint > 0.0) totalEmissiveRadiance += uPaint * 0.55 * lamps(normal, normalize(vViewPosition), diffuseColor.rgb, uTint);' : ''}
float run = pow(0.5 + 0.5 * sin(distance(vPlate, vec3(0, 1.48, 0.12)) * 9.0 - uBeat * 4.0), 6.0); // light going out from the core
totalEmissiveRadiance *= 0.92 + 0.08 * sin(uBeat * 2.6) + run * (0.18 + 0.5 * uPower) + 0.9 * uPower;
float rim = 1.0 - max(dot(normal, normalize(vViewPosition)), 0.0);
totalEmissiveRadiance += vec3(0.025, 0.045, 0.08) * rim * rim * rim * (1.0 + 1.5 * uPower);`);
    };
    m.customProgramCacheKey = () => `armour ${+paint}${+!!m.map} ${key}`;
    m.needsUpdate = true;
  }
  return dials;
}
