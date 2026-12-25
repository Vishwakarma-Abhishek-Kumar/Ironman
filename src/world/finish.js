import * as THREE from 'three';

/**
 * Glow and finish for High quality. The scene is already on the screen, antialiased and graded, so
 * it is left there: the finished frame is copied into a texture, only its lights are pulled out and
 * blurred small, and the result is blended back over the screen with a faint vignette.
 *
 * Everything here is in display (sRGB) values. The materials are raw shaders, so three adds no tone
 * mapping, colour-space conversion or fog of its own.
 *
 *   const finish = createFinish(renderer);
 *   renderer.render(scene, camera);
 *   finish.render();
 */

// What counts as a light. Sky, cloud and sunlit stone stay under these.
const HOT = [0.915, 0.98];    // luminance: jet cores, chest light, the hardest glints
const WARM_RED = [0.95, 1.0]; // flame, lamp and gold glint: red at the top,
const WARM_GREEN = [0.55, 0.78]; // green well up (leaves red paint and traffic cones out),
const WARM_TINT = [0.2, 0.45];   // and far more red than blue (leaves white walls out)
const COOL_BLUE = [0.92, 0.97];  // arc light and repulsor: blue at the top,
const COOL_GREEN = [0.8, 0.9];
const COOL_TINT = [0.04, 0.12];  // and more blue than red

// How it goes back on the picture.
const TIGHT = 0.65;               // close halo, from the quarter-size blur
const WIDE = [1.62, 1.5, 1.32];   // soft outer halo, from the eighth-size blur, a little warm
const SOFTEN = 0.6;               // how far the glow holds back what is under it, against flat white
const VIGNETTE = 0.2;             // how much darker the very corners are
const VIGNETTE_FROM = 0.4;        // where that starts: 0 is the centre, 1 the corner

const f = (x) => x.toFixed(6);
const ramp = ([from, to], x) => `smoothstep(${f(from)}, ${f(to)}, ${x})`;

const VERTEX = /* glsl */`
precision highp float;
in vec3 position;
out vec2 vUv;
void main() {
  vUv = position.xy * 0.5 + 0.5;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

// Full size to a quarter: four bilinear taps cover all sixteen pixels under each small one, and
// each tap is judged on its own.
const BRIGHT = /* glsl */`
precision highp float;
uniform sampler2D tMap;
uniform vec2 texel;
in vec2 vUv;
out vec4 outColor;

vec3 lights(vec2 uv) {
  vec3 c = texture(tMap, uv).rgb;
  float hot = ${ramp(HOT, 'dot(c, vec3(0.2126, 0.7152, 0.0722))')};
  float warm = ${ramp(WARM_RED, 'c.r')} * ${ramp(WARM_GREEN, 'c.g')} * ${ramp(WARM_TINT, 'c.r - c.b')};
  float cool = ${ramp(COOL_BLUE, 'c.b')} * ${ramp(COOL_GREEN, 'c.g')} * ${ramp(COOL_TINT, 'c.b - c.r')};
  return c * max(hot, max(warm, cool));
}

void main() {
  vec3 sum = lights(vUv + vec2(-texel.x, -texel.y))
           + lights(vUv + vec2( texel.x, -texel.y))
           + lights(vUv + vec2(-texel.x,  texel.y))
           + lights(vUv + vec2( texel.x,  texel.y));
  outColor = vec4(sum * 0.25, 1.0);
}
`;

// One direction of a Gaussian blur, with neighbouring weights read in one bilinear fetch.
const blur = (centre, taps) => /* glsl */`
precision highp float;
uniform sampler2D tMap;
uniform vec2 along;
in vec2 vUv;
out vec4 outColor;
void main() {
  vec3 sum = texture(tMap, vUv).rgb * ${f(centre)};
${taps.map(([at, weight]) => `  sum += (texture(tMap, vUv + along * ${f(at)}).rgb + texture(tMap, vUv - along * ${f(at)}).rgb) * ${f(weight)};`).join('\n')}
  outColor = vec4(sum, 1.0);
}
`;
const BLUR_TIGHT = blur(0.227027, [[1.384615, 0.316216], [3.230769, 0.07027]]);
const BLUR_WIDE = blur(0.145344, [[1.450575, 0.247614], [3.386319, 0.130626], [5.325794, 0.041282], [7.270569, 0.007806]]);

// Blended as: screen = rgb + screen * a. So rgb adds the glow and a darkens what was there.
const COMPOSITE = /* glsl */`
precision highp float;
uniform sampler2D tTight;
uniform sampler2D tWide;
in vec2 vUv;
out vec4 outColor;
void main() {
  vec3 glow = texture(tTight, vUv).rgb * ${f(TIGHT)}
            + texture(tWide, vUv).rgb * vec3(${WIDE.map(f).join(', ')});
  glow = min(glow, vec3(1.0));
  float corner = length(vUv - 0.5) * 1.414214;
  float keep = 1.0 - ${f(VIGNETTE)} * smoothstep(${f(VIGNETTE_FROM)}, 1.0, corner);
  keep *= 1.0 - ${f(SOFTEN)} * max(glow.r, max(glow.g, glow.b));
  outColor = vec4(glow, keep);
}
`;

export function createFinish(renderer) {
  const material = (fragmentShader, uniforms, blending = { blending: THREE.NoBlending }) =>
    new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3, vertexShader: VERTEX, fragmentShader, uniforms,
      depthTest: false, depthWrite: false, ...blending,
    });
  const blurUniforms = () => ({ tMap: { value: null }, along: { value: new THREE.Vector2() } });

  const bright = material(BRIGHT, { tMap: { value: null }, texel: { value: new THREE.Vector2() } });
  const tight = material(BLUR_TIGHT, blurUniforms());
  const wide = material(BLUR_WIDE, blurUniforms());
  const composite = material(COMPOSITE, { tTight: { value: null }, tWide: { value: null } }, {
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor, blendDst: THREE.SrcAlphaFactor,
    blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, // the canvas stays opaque
  });

  // two of each size: blurred across into one, then down into the other
  const small = () => new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false });
  const quarterA = small(), quarterB = small(), eighthA = small(), eighthB = small();

  const geometry = new THREE.BufferGeometry(); // one triangle that covers the screen
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const triangle = new THREE.Mesh(geometry, bright);
  triangle.frustumCulled = false;
  const camera = new THREE.Camera();

  const size = new THREE.Vector2();
  let frame = null, width = 0, height = 0;

  function resize(w, h) {
    width = w; height = h;
    frame?.dispose(); // its storage cannot be resized
    frame = new THREE.FramebufferTexture(w, h);
    frame.minFilter = frame.magFilter = THREE.LinearFilter;
    for (const [target, part] of [[quarterA, 4], [quarterB, 4], [eighthA, 8], [eighthB, 8]])
      target.setSize(Math.max(1, Math.round(w / part)), Math.max(1, Math.round(h / part)));
  }

  function draw(shader, target) {
    triangle.material = shader;
    renderer.setRenderTarget(target);
    renderer.render(triangle, camera);
  }

  // blur `from` into `to`, one texel of `to` per step, along x or y
  function pass(shader, from, to, x, y) {
    shader.uniforms.tMap.value = from.texture;
    shader.uniforms.along.value.set(x / to.width, y / to.height);
    draw(shader, to);
  }

  return {
    render() {
      renderer.getDrawingBufferSize(size);
      if (size.x < 1 || size.y < 1) return;
      if (size.x !== width || size.y !== height) resize(size.x, size.y);

      const target = renderer.getRenderTarget();
      const face = renderer.getActiveCubeFace(), mip = renderer.getActiveMipmapLevel();
      const autoClear = renderer.autoClear, autoReset = renderer.info.autoReset;
      renderer.autoClear = false;
      renderer.info.autoReset = false; // keep the scene's counts; these passes add to them

      renderer.setRenderTarget(null);
      renderer.copyFramebufferToTexture(frame);

      bright.uniforms.tMap.value = frame;
      bright.uniforms.texel.value.set(1 / width, 1 / height);
      draw(bright, quarterA);
      pass(tight, quarterA, quarterB, 1, 0);
      pass(tight, quarterB, quarterA, 0, 1);
      pass(wide, quarterA, eighthB, 1, 0);
      pass(wide, eighthB, eighthA, 0, 1);

      composite.uniforms.tTight.value = quarterA.texture;
      composite.uniforms.tWide.value = eighthA.texture;
      draw(composite, null);

      renderer.setRenderTarget(target, face, mip);
      renderer.autoClear = autoClear;
      renderer.info.autoReset = autoReset;
    },

    dispose() {
      frame?.dispose();
      frame = null;
      width = height = 0;
      for (const item of [quarterA, quarterB, eighthA, eighthB, bright, tight, wide, composite, geometry]) item.dispose();
    },
  };
}
