// The finish of Vikrant's armour, over the pictures it comes with: hair scratches and a little unevenness
// in the polish, a cool light along its outline, and circuits that beat, run, and flare with his power.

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

/** Gives the materials the finish. Returns the two dials: `uBeat`, the time, and `uPower`, 0 at rest to 1 in full flow. */
export function finishArmour(materials) {
  const dials = { uBeat: { value: 0 }, uPower: { value: 0 } };
  for (const m of new Set(materials)) {
    const own = m.onBeforeCompile, key = m.customProgramCacheKey(); // the helmet is drawn on by a shader of its own (hero.js)
    m.onBeforeCompile = (s) => {
      own(s);
      Object.assign(s.uniforms, dials);
      s.vertexShader = `varying vec3 vPlate;\n${s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvPlate = position;')}`;
      s.fragmentShader = HEAD + s.fragmentShader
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
float run = pow(0.5 + 0.5 * sin(distance(vPlate, vec3(0, 1.48, 0.12)) * 9.0 - uBeat * 4.0), 6.0); // light going out from the core
totalEmissiveRadiance *= 0.92 + 0.08 * sin(uBeat * 2.6) + run * (0.18 + 0.5 * uPower) + 0.9 * uPower;
float rim = 1.0 - max(dot(normal, normalize(vViewPosition)), 0.0);
totalEmissiveRadiance += vec3(0.025, 0.045, 0.08) * rim * rim * rim * (1.0 + 1.5 * uPower);`);
    };
    m.customProgramCacheKey = () => 'armour ' + key;
    m.needsUpdate = true;
  }
  return dials;
}
