import * as THREE from 'three';
import { DEPTH, VERTEX } from './shade.js';

// The street rushing past while he drives fast. Only going somewhere blurs, looking about does not; and what
// he sits in stays sharp, as it moves along with the eye.
//
// How far off each point is decides how fast it goes by. On Ultra that is known (shade.js has a copy of the
// picture's depths). Making such a copy takes longer than all the rest, so on the other settings it is
// guessed: every point is taken to lie on the road, or on houses along both sides of it. When it is Vikrant
// himself who flies fast, every point is taken to be equally far off, whichever way he goes, and he stays sharp.
const RUSH = /* glsl */`
precision highp float;
uniform sampler2D tFrame;
uniform mat4 uBox;   // from the eye's space into a box round the vehicle, -1 to 1
uniform vec3 uShift; // how far the eye goes while the shutter is open
uniform vec3 uUp;
uniform float uHigh; // the eye above the road
uniform float uTread; // how much of the box's width the wheels take up
${DEPTH}
in vec2 vUv;
out vec4 outColor;
#ifdef FLIGHT
vec3 spot(vec2 uv) { return normalize(place(uv, 1.0)) * 50.0; }
#elif defined(GUESS)
vec3 spot(vec2 uv) {
  vec3 ray = place(uv, 1.0), side = normalize(cross(uUp, uShift));
  float up = dot(ray, uUp), t = min(9.0 / max(abs(dot(ray, side)), 1e-3), up < 0.0 ? uHigh / -up : 1e4);
  t *= 1.0 + 6.0 * smoothstep(9.0, 24.0, uHigh + up * t); // over the roofs is sky
  return ray * min(t, 2000.0);
}
#endif
#ifdef GUESS
float through(vec3 a, vec3 d, vec3 low, vec3 high) {
  vec3 s = (low - a) / d, e = (high - a) / d, n = min(s, e), x = max(s, e);
  return (min(x.x, min(x.y, x.z)) - max(n.x, max(n.y, n.z))) * length(d);
}
float own(vec2 uv) { // how surely the look through this pixel meets the vehicle: least at its outline, where road shows
  vec3 a = uBox[3].xyz, d = mat3(uBox) * place(uv, 1.0);
  return max(smoothstep(0.0, 0.35, through(a, d, vec3(-0.93, -0.72, -0.96), vec3(0.93, 0.97, 0.96))),
    smoothstep(0.0, 0.12, through(a, d, vec3(-uTread, -0.99, -0.94), vec3(uTread, -0.35, 0.94)))); // and down where only the wheels are
}
#else
vec3 spot(vec2 uv) { return place(uv, far_(uv)); }
float own(vec2 uv) { vec3 q = abs((uBox * vec4(spot(uv), 1.0)).xyz); return max(q.x, max(q.y, q.z)) < 1.0 ? 1.0 : 0.0; }
#endif
void main() {
  vec4 c = texture(tFrame, vUv);
  outColor = c;
  float mine = own(vUv);
  if (mine > 0.99) return;
  vec3 q = spot(vUv) + uShift;
  q.z = min(q.z, -0.4);
  vec2 way = vUv - (q.xy * uLens.xy / -q.z * 0.5 + 0.5);
  float far = length(way * vec2(uLens.y / uLens.x, 1.0));
  float most = 1.0;
#ifdef FLIGHT
  most = smoothstep(0.12, 0.6, length((vUv - 0.5) * vec2(uLens.y / uLens.x, 1.0))); // what he flies at stays clear
#endif
  if (far * most < 0.0012) return;
  way *= most * min(1.0, 0.03 / far);
  float start = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))), sum = 1.0;
  for (int i = 0; i < LOOKS; i++) {
    vec2 uv = vUv + way * ((float(i) + start) / float(LOOKS) - 0.5);
    float w = 1.0 - own(uv);
    c += texture(tFrame, uv) * w; sum += w;
  }
  outColor = mix(c / sum, outColor, mine);
}`;

/** Motion blur; `render` is only called while something is driven, or he flies, fast. */
export function createRush(renderer) {
  const uniforms = {
    tDepth: { value: null }, tFrame: { value: null }, uLens: { value: new THREE.Vector4() }, uBox: { value: new THREE.Matrix4() },
    uShift: { value: new THREE.Vector3() }, uUp: { value: new THREE.Vector3(0, 1, 0) }, uHigh: { value: 1 }, uTread: { value: 1 },
  };
  const made = {}, size = new THREE.Vector2();
  const shader = (looks, known, flight) => (made[looks + (flight ? 'flight' : known)] ??= new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3, vertexShader: VERTEX, fragmentShader: RUSH, uniforms, defines: flight ? { LOOKS: looks, GUESS: 1, FLIGHT: 1 } : known ? { LOOKS: looks } : { LOOKS: looks, GUESS: 1 },
    depthTest: false, depthWrite: false, blending: THREE.NoBlending,
  }));
  const geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const triangle = new THREE.Mesh(geometry), flat = new THREE.Camera();
  triangle.frustumCulled = false;
  let frame = null, width = 0, height = 0;

  return {
    /** `motion` { shift, box, road, tread, flight } in the world, or null only to have the shader ready; `depth` a copy of the picture's, if there is one. */
    render(camera, motion, looks, depth = null, flight = !!motion?.flight) {
      renderer.getDrawingBufferSize(size);
      if (size.x < 1 || size.y < 1) return;
      if (size.x !== width || size.y !== height) {
        width = size.x; height = size.y;
        frame?.dispose();
        frame = new THREE.FramebufferTexture(width, height);
        frame.minFilter = frame.magFilter = THREE.LinearFilter;
      }
      const { autoClear } = renderer, { autoReset } = renderer.info;
      renderer.autoClear = false; renderer.info.autoReset = false;
      renderer.setRenderTarget(null);
      renderer.copyFramebufferToTexture(frame);
      uniforms.tFrame.value = frame; uniforms.tDepth.value = depth;
      const p = camera.projectionMatrix.elements, shift = uniforms.uShift.value;
      uniforms.uLens.value.set(p[0], p[5], p[10], p[14]);
      if (motion) {
        shift.copy(motion.shift).transformDirection(camera.matrixWorldInverse).multiplyScalar(motion.shift.length());
        uniforms.uBox.value.multiplyMatrices(motion.box, camera.matrixWorld);
        uniforms.uTread.value = motion.tread;
        uniforms.uUp.value.set(0, 1, 0).transformDirection(camera.matrixWorldInverse);
        uniforms.uHigh.value = Math.max(0.3, camera.position.y - motion.road);
      } else shift.set(0, 0, 1e-6);
      triangle.material = shader(looks, !!depth, flight);
      renderer.render(triangle, flat);
      renderer.autoClear = autoClear; renderer.info.autoReset = autoReset;
    },
  };
}
