import * as THREE from 'three';

/**
 * Ultra only, laid over the frame just drawn: shade in corners and under things, light that sunlit walls
 * and ground throw on what stands beside them, and the sun's light in the air between the buildings.
 *
 * The first two are read off the finished picture and its depths at half size: for each point, what lies
 * round it, how far it shuts out the sky, and what colour it is. The third walks from the eye to each point
 * at a quarter of the size and asks the sun's shadow map which steps are lit.
 */
const REACH = 2.6;       // metres a corner's shade spreads
const TAPS = 8;
const DARK = 2.0;        // how strong that is
const BOUNCE = 1.5;      // and the light thrown back
const GONE = [90, 260];  // metres off where both fade out, into the haze
const AIR = 0.2;         // the most that lit air adds, looking into the sun
const STEPS = 14, ALONG = 115; // of the walk through it, and metres

const f = (x) => x.toFixed(6);
export const VERTEX = 'precision highp float;\nin vec3 position;\nout vec2 vUv;\nvoid main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }';
export const DEPTH = /* glsl */`
uniform highp sampler2D tDepth;
uniform vec4 uLens; // projection [0][0], [1][1], [2][2], [3][2]
float far_(vec2 uv) { return uLens.w / (texture(tDepth, uv).r * 2.0 - 1.0 + uLens.z); } // metres ahead
vec3 place(vec2 uv, float z) { return vec3((uv * 2.0 - 1.0) / uLens.xy * z, -z); }`;

// Colour and metres ahead in one small picture: reading the two full ones all over the place is what takes time.
const PACK = /* glsl */`
precision highp float;
uniform sampler2D tFrame;
${DEPTH}
in vec2 vUv;
out vec4 outColor;
void main() { outColor = vec4(texture(tFrame, vUv).rgb, min(far_(vUv), 6000.0)); }`;

const CORNERS = /* glsl */`
precision highp float;
uniform sampler2D tPack;
uniform vec2 uTexel; // of the full frame
${DEPTH}
in vec2 vUv;
out vec4 outColor;
void main() {
  float z = far_(vUv);
  if (z > ${f(GONE[1])}) { outColor = vec4(0.0, 0.0, 0.0, 1.0); return; }
  vec3 p = place(vUv, z);
  // the face here, from whichever neighbours lie on it
  vec2 ex = vec2(uTexel.x, 0.0), ey = vec2(0.0, uTexel.y);
  float zl = far_(vUv - ex), zr = far_(vUv + ex), zb = far_(vUv - ey), zt = far_(vUv + ey);
  vec3 dx = abs(zl - z) < abs(zr - z) ? p - place(vUv - ex, zl) : place(vUv + ex, zr) - p;
  vec3 dy = abs(zb - z) < abs(zt - z) ? p - place(vUv - ey, zb) : place(vUv + ey, zt) - p;
  vec3 n = normalize(cross(dx, dy));
  float turn = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2831853;
  vec2 wide = min(uLens.xy * ${f(REACH)} * 0.5 / z, vec2(0.16) * vec2(uLens.x / uLens.y, 1.0));
  float shut = 0.0;
  vec3 light = vec3(0.0);
  p += n * z * 0.0015;
  for (int i = 0; i < ${TAPS}; i++) {
    float k = (float(i) + 0.6) / ${f(TAPS)}, a = float(i) * 2.3999632 + turn;
    vec2 uv = vUv + vec2(cos(a), sin(a)) * k * sqrt(k) * wide;
    vec4 there = texture(tPack, uv);
    vec3 v = place(uv, there.a) - p;
    float d = length(v), up = max(dot(v, n) / max(d, 1e-4) - 0.1, 0.0), near_ = max(1.0 - d * d / ${f(REACH * REACH)}, 0.0);
    shut += up * near_;
    light += there.rgb * there.rgb * up * near_; // squared: only what is brightly lit gives light away
  }
  float gone = 1.0 - smoothstep(${f(GONE[0])}, ${f(GONE[1])}, z);
  outColor = vec4(light * ${f(BOUNCE / TAPS)} * gone, 1.0 - min(shut * ${f(DARK / TAPS)} * 1.6, 0.5) * gone);
}`;

// smooths out the grain, within one surface
const SMOOTH = /* glsl */`
precision highp float;
uniform sampler2D tMap, tPack;
uniform vec2 uAlong;
in vec2 vUv;
out vec4 outColor;
void main() {
  float z = texture(tPack, vUv).a, sum = 1.0;
  vec4 c = texture(tMap, vUv);
  for (int i = 0; i < 4; i++) {
    float at = i < 2 ? float(i) * 1.5 - 2.75 : float(i) * 1.5 - 1.75; // -2.75, -1.25, 1.25, 2.75: between pixels, so each look covers two
    vec2 uv = vUv + uAlong * at;
    float w = max(1.0 - abs(texture(tPack, uv).a - z) / (0.025 * z + 0.06), 0.0) * (1.9 - abs(at) * 0.36);
    c += texture(tMap, uv) * w; sum += w;
  }
  outColor = c / sum;
}`;

const LIT_AIR = /* glsl */`
precision highp float;
precision highp sampler2DShadow;
uniform sampler2DShadow tSun;
uniform mat4 uSunAt, uWorld;
uniform vec3 uSunWay;
${DEPTH}
in vec2 vUv;
out vec4 outColor;
void main() {
  vec3 ray = place(vUv, 1.0);
  float z = min(far_(vUv), ${f(ALONG)});
  vec3 from = uWorld[3].xyz, to = (uWorld * vec4(ray * z, 1.0)).xyz, way = normalize(to - from);
  float lit = 0.0, start = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  for (int i = 0; i < ${STEPS}; i++) {
    vec4 s = uSunAt * vec4(mix(from, to, (float(i) + start) / ${f(STEPS)}), 1.0);
    lit += any(greaterThan(abs(s.xyz - 0.5), vec3(0.5))) ? 0.6 : texture(tSun, s.xyz);
  }
  float s = max(dot(way, uSunWay) * 0.5 + 0.5, 0.0);
  outColor = vec4(vec3(lit / ${f(STEPS)} * z / ${f(ALONG)} * (0.12 + 0.88 * s * s * s)), 1.0);
}`;

const LAY = /* glsl */`
precision highp float;
uniform sampler2D tFrame, tShade, tAir, tPack;
uniform vec2 uSmall, uAirSmall; // sizes of the small pictures
uniform vec4 uAir; // the colour of lit air, and how much
${DEPTH}
in vec2 vUv;
out vec4 outColor;
void main() {
  vec3 c = texture(tFrame, vUv).rgb;
  float z = far_(vUv);
  vec4 shade = vec4(0.0, 0.0, 0.0, 1.0);
  if (z < ${f(GONE[1])}) { // of the four small pixels round this one, those on the same surface
    vec2 at = vUv * uSmall - 0.5, base = floor(at), t = at - base;
    float sum = 1e-4;
    shade *= sum;
    for (int i = 0; i < 4; i++) {
      vec2 o = vec2(i & 1, i >> 1), uv = (base + o + 0.5) / uSmall;
      float w = mix(1.0 - t.x, t.x, o.x) * mix(1.0 - t.y, t.y, o.y) / (0.02 + abs(texture(tPack, uv).a - z) / z * 4.0);
      shade += texture(tShade, uv) * w; sum += w;
    }
    shade /= sum;
  }
  float hot = smoothstep(0.86, 0.98, max(c.r, max(c.g, c.b))); // what shines is not shaded
  vec3 keep = vec3(mix(shade.a, 1.0, hot));
  keep = mix(keep, pow(keep, vec3(0.86, 1.0, 1.06)), 0.7); // shade in a warm town is warm
  vec3 lit = c * keep + c * shade.rgb * (1.0 - hot);
  float air = 0.0;
  if (uAir.a > 0.0) {
    vec2 e = 0.75 / uAirSmall;
    air = (texture(tAir, vUv + e).r + texture(tAir, vUv - e).r + texture(tAir, vUv + vec2(e.x, -e.y)).r + texture(tAir, vUv + vec2(-e.x, e.y)).r) * 0.25 * uAir.a;
  }
  outColor = vec4(mix(lit, uAir.rgb, min(air, 0.35)), 1.0);
}`;

export function createShade(renderer) {
  const gl = renderer.getContext();
  const lens = new THREE.Vector4(), v2 = () => new THREE.Vector2();
  const material = (fragmentShader, names) => new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3, vertexShader: VERTEX, fragmentShader, depthTest: false, depthWrite: false, blending: THREE.NoBlending,
    uniforms: Object.fromEntries(Object.entries({ tDepth: null, uLens: lens, ...names }).map(([k, value]) => [k, { value }])),
  });
  const pack = material(PACK, { tFrame: null });
  const corners = material(CORNERS, { tPack: null, uTexel: v2() });
  const smooth = material(SMOOTH, { tMap: null, tPack: null, uAlong: v2() });
  const air = material(LIT_AIR, { tSun: null, uSunAt: new THREE.Matrix4(), uWorld: new THREE.Matrix4(), uSunWay: new THREE.Vector3() });
  const lay = material(LAY, { tFrame: null, tPack: null, tShade: null, tAir: null, uSmall: v2(), uAirSmall: v2(), uAir: new THREE.Vector4() });

  const small = (type) => new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false, type });
  const halfA = small(THREE.UnsignedByteType), halfB = small(THREE.UnsignedByteType), quarter = small(THREE.UnsignedByteType), packed = small(THREE.HalfFloatType);
  packed.texture.minFilter = packed.texture.magFilter = THREE.NearestFilter; // no metres half way between two things
  const geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const triangle = new THREE.Mesh(geometry, corners), flat = new THREE.Camera(), size = new THREE.Vector2();
  triangle.frustumCulled = false;

  let frame = null, depth = null, width = 0, height = 0, able = true;

  // The screen's depths can only be copied into a texture that stores them the same way, and a browser does
  // not say which that is: the first kind that is accepted is kept.
  let kind = null;
  const KINDS = [[gl.DEPTH24_STENCIL8, gl.DEPTH_STENCIL, gl.UNSIGNED_INT_24_8, gl.DEPTH_STENCIL_ATTACHMENT], [gl.DEPTH_COMPONENT24, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, gl.DEPTH_ATTACHMENT], [gl.DEPTH_COMPONENT32F, gl.DEPTH_COMPONENT, gl.FLOAT, gl.DEPTH_ATTACHMENT]];
  function depthCopy(w, h) {
    for (const k of kind ? [kind] : KINDS) {
      while (gl.getError()) { /* clear what others left */ }
      const tex = gl.createTexture(), buffer = gl.createFramebuffer();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texStorage2D(gl.TEXTURE_2D, 1, k[0], w, h);
      for (const [name, value] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, name, value);
      gl.bindFramebuffer(gl.FRAMEBUFFER, buffer);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, k[3], gl.TEXTURE_2D, tex, 0);
      const it = { tex, buffer, texture: new THREE.ExternalTexture(tex) };
      it.copy = () => {
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, buffer);
        gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.DEPTH_BUFFER_BIT, gl.NEAREST);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      };
      it.dispose = () => { gl.deleteFramebuffer(buffer); gl.deleteTexture(tex); };
      it.copy();
      const failed = gl.getError();
      renderer.resetState();
      if (!failed) { kind = k; return it; }
      it.dispose();
    }
    return null;
  }

  function resize(w, h) {
    width = w; height = h;
    frame?.dispose(); depth?.dispose();
    depth = depthCopy(w, h);
    if (!depth) { able = false; console.warn('Ultra: this machine will not hand over the depths of the picture, so there is no corner shade'); return; }
    frame = new THREE.FramebufferTexture(w, h);
    frame.minFilter = frame.magFilter = THREE.LinearFilter;
    for (const [target, part] of [[halfA, 2], [halfB, 2], [packed, 2], [quarter, 4]]) target.setSize(Math.max(1, Math.round(w / part)), Math.max(1, Math.round(h / part)));
    for (const m of [pack, corners, smooth, air, lay]) m.uniforms.tDepth.value = depth.texture;
    for (const m of [corners, smooth, lay]) m.uniforms.tPack.value = packed.texture;
  }

  const draw = (shader, target) => { triangle.material = shader; renderer.setRenderTarget(target); renderer.render(triangle, flat); };

  return {
    /** The copy of the last picture's depths, for whatever else can use it. */
    get depths() { return able && depth ? depth.texture : null; },
    /** `sun` is the light with the shadow map, `glow` { color, amount } how its light shows in the air. */
    render(camera, sun, glow) {
      renderer.getDrawingBufferSize(size);
      if (!able || size.x < 1 || size.y < 1) return;
      if (size.x !== width || size.y !== height) { resize(size.x, size.y); if (!able) return; }
      const autoClear = renderer.autoClear, autoReset = renderer.info.autoReset;
      renderer.autoClear = false; renderer.info.autoReset = false;
      renderer.setRenderTarget(null);
      depth.copy();
      renderer.copyFramebufferToTexture(frame);
      const p = camera.projectionMatrix.elements;
      lens.set(p[0], p[5], p[10], p[14]);

      pack.uniforms.tFrame.value = frame;
      draw(pack, packed);
      corners.uniforms.uTexel.value.set(1 / width, 1 / height);
      draw(corners, halfA);
      for (const [from, to, x, y] of [[halfA, halfB, 1, 0], [halfB, halfA, 0, 1]]) {
        smooth.uniforms.tMap.value = from.texture;
        smooth.uniforms.uAlong.value.set(x / to.width, y / to.height);
        draw(smooth, to);
      }

      const map = sun.shadow.map?.depthTexture, u = lay.uniforms;
      u.uAir.value.set(0, 0, 0, 0);
      if (map && sun.castShadow && glow.amount > 0) {
        const a = air.uniforms;
        a.tSun.value = map; a.uSunAt.value.copy(sun.shadow.matrix); a.uWorld.value.copy(camera.matrixWorld); a.uSunWay.value.copy(glow.way);
        draw(air, quarter);
        u.uAir.value.set(glow.color.r, glow.color.g, glow.color.b, glow.amount * AIR);
      }
      u.tFrame.value = frame; u.tShade.value = halfA.texture; u.tAir.value = quarter.texture;
      u.uSmall.value.set(halfA.width, halfA.height); u.uAirSmall.value.set(quarter.width, quarter.height);
      draw(lay, null);
      renderer.autoClear = autoClear; renderer.info.autoReset = autoReset;
    },
  };
}
