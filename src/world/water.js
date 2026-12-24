import * as THREE from 'three';

// The river and sea surface: dark water broken by moving wind ripples, so that the sun
// glitters on it and the sky only shows at a shallow angle.

const time = { value: 0 };
const clock = () => { time.value = (performance.now() / 1000) % 3600; };

export function makeWaterMaterial() {
  const material = new THREE.MeshStandardMaterial({ color: 0x0b2236, roughness: 0.16, metalness: 0 });
  material.onBeforeRender = clock;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = time;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSea;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvSea = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
uniform float uTime;
varying vec3 vSea;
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
// one band of waves; the finer ones fade out where a pixel is wider than they are
vec2 seaBand(vec2 p, float size, float steep, float turn, float speed, float footprint) {
  mat2 m = mat2(cos(turn), sin(turn), -sin(turn), cos(turn));
  vec2 stretch = vec2(1.0, 1.7);
  vec2 q = (m * p) * stretch / size + vec2(speed, speed * 0.6) * uTime;
  vec2 g = (seaNoise(q).yz * stretch) * m;
  return g * steep * (1.0 - smoothstep(0.35, 1.1, footprint / size));
}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
diffuseColor.rgb = diffuseColor.rgb * 0.22 + vec3(0.012, 0.038, 0.045);`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
float seaDist = length(cameraPosition - vSea);
float seaGust = seaNoise(vSea.xz / 90.0 + vec2(uTime * 0.02, 0.0)).x;
roughnessFactor = mix(0.3, 0.36, smoothstep(60.0, 900.0, seaDist)) + 0.06 * seaGust;`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{
  vec2 p = vSea.xz;
  float fp = length(fwidth(p));
  vec2 slope = seaBand(p, 31.0, 0.03, 0.3, 0.07, fp)
    + seaBand(p, 11.0, 0.045, 1.9, 0.16, fp)
    + (seaBand(p, 4.3, 0.07, -0.7, 0.33, fp)
    + seaBand(p, 1.9, 0.065, 0.9, 0.6, fp)) * (0.6 + 0.8 * seaGust);

  normal = normalize((viewMatrix * vec4(normalize(vec3(-slope.x, 1.0, -slope.y)), 0.0)).xyz);
}`)
      .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
#if defined( RE_IndirectSpecular )
  radiance *= 1.12;
#endif
#if defined( RE_IndirectDiffuse )
  irradiance *= 1.0;
#endif`);
  };
  return material;
}
