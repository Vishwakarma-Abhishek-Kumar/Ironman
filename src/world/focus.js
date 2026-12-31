import * as THREE from 'three';
import { DEPTH, VERTEX } from './shade.js';

// Ultra's lens for the big moments: all that lies well before or behind him goes soft. shade.js has the depths.
const FOCUS = /* glsl */`
precision highp float;
uniform sampler2D tFrame;
uniform float uAt, uAmount; // how far off he is, and how strongly it shows
${DEPTH}
in vec2 vUv;
out vec4 outColor;
float soft(float far) { return uAmount * smoothstep(0.25, 1.6, abs(log2(far / uAt))); }
void main() {
  float here = far_(vUv), wide = soft(here);
  vec4 c = texture(tFrame, vUv);
  outColor = c;
  if (wide < 0.02) return;
  float turn = 6.283 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))), sum = 1.0;
  vec2 lens = vec2(uLens.x / uLens.y, 1.0) * 0.011 * wide;
  for (int i = 1; i <= 16; i++) {
    float a = float(i) * 2.39996 + turn;
    vec2 uv = vUv + vec2(cos(a), sin(a)) * sqrt(float(i) / 16.0) * lens;
    float w = soft(far_(uv)); // what is sharp does not bleed into what is not
    c += texture(tFrame, uv) * w; sum += w;
  }
  outColor = c / sum;
}`;

export function createFocus(renderer) {
  const uniforms = { tDepth: { value: null }, tFrame: { value: null }, uLens: { value: new THREE.Vector4() }, uAt: { value: 5 }, uAmount: { value: 0 } };
  const material = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: VERTEX, fragmentShader: FOCUS, uniforms, depthTest: false, depthWrite: false, blending: THREE.NoBlending });
  const geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const triangle = new THREE.Mesh(geometry, material), flat = new THREE.Camera(), size = new THREE.Vector2();
  triangle.frustumCulled = false;
  let frame = null, width = 0, height = 0;
  return {
    /** Lays it over the frame just drawn. `at`: metres to what stays sharp; `depth`: a copy of the picture's depths. */
    render(camera, at, amount, depth) {
      renderer.getDrawingBufferSize(size);
      if (!depth || size.x < 1 || size.y < 1) return;
      if (size.x !== width || size.y !== height) {
        width = size.x; height = size.y;
        frame?.dispose();
        frame = new THREE.FramebufferTexture(width, height);
        frame.minFilter = frame.magFilter = THREE.LinearFilter;
      }
      const { autoClear } = renderer, { autoReset } = renderer.info, p = camera.projectionMatrix.elements;
      renderer.autoClear = false; renderer.info.autoReset = false;
      renderer.setRenderTarget(null);
      renderer.copyFramebufferToTexture(frame);
      uniforms.tFrame.value = frame; uniforms.tDepth.value = depth;
      uniforms.uLens.value.set(p[0], p[5], p[10], p[14]);
      uniforms.uAt.value = at; uniforms.uAmount.value = amount;
      renderer.render(triangle, flat);
      renderer.autoClear = autoClear; renderer.info.autoReset = autoReset;
    },
  };
}
