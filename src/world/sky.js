import * as THREE from 'three';

export const TIME_PRESETS = {
  dusk: {
    top: 0x0b1733, horizon: 0xd8775a, bottom: 0x16121c, fog: 0x3b3248,
    sunDir: [0.55, 0.13, -0.82], sun: 0xffb27a, sunI: 1.7,
    hemiSky: 0x7182c0, hemiGround: 0x2a2030, hemiI: 0.75, env: 0.35, night: 0.75, stars: 0,
    water: 0x1a2236,
  },
  night: {
    top: 0x02050d, horizon: 0x13264a, bottom: 0x040509, fog: 0x0b1628,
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

// Sun of the film look (clear daytime), behind the left shoulder of the usual view so that the faces
// towards it are lit too. TIME_PRESETS.day.sunDir stays the one for fog and rain.
export const FILM_SUN = [-0.72, 0.5, 0.48];

// Colours below are screen (sRGB) values, the space fog is mixed in.
export const FILM_HAZE = [0.8, 0.79, 0.785]; // a near-neutral smoke; lighting.js gives the fog the same colour
const HAZE = `vec3(${FILM_HAZE.join(', ')})`;
const HAZE_SUN = 'vec3(0.92, 0.85, 0.75)';
const DAY_SUN = `normalize(vec3(${FILM_SUN.join(', ')}))`;
const GRADE = /* glsl */`
  vec3 sfGrade(vec3 c){
    c = clamp(c, 0.0, 1.0);
    c += 0.38 * c * (1.0 - c) * (1.0 - c); // opens the shadows; black stays black, so glows are unaffected
    c = mix(c, c * c * (3.0 - 2.0 * c), 0.34);
    float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
    c = mix(vec3(l), c, 0.94);
    // amber in the light, near neutral in the shade; what is already blue (glass, water) stays cool
    vec3 warm = mix(vec3(1.012, 0.998, 0.978), vec3(1.065, 1.004, 0.9), smoothstep(0.15, 0.65, l));
    return c * mix(warm, vec3(0.985, 1.0, 1.012), smoothstep(0.03, 0.15, c.b - c.r));
  }`;

// Fog for every material. A negative fogNear selects the film look: haze that thickens with
// distance, lies in the low ground, turns from blue-grey to neutral pale and glows towards the sun,
// plus a warm/cool grade.
// fogFar is then the distance scale. A positive fogNear keeps plain linear fog.
THREE.ShaderChunk.fog_pars_vertex = /* glsl */`
#ifdef USE_FOG
  varying float vFogDepth;
  varying vec3 vFogRay;
#endif`;
THREE.ShaderChunk.fog_vertex = /* glsl */`
#ifdef USE_FOG
  vFogDepth = - mvPosition.z;
  vFogRay = (vec4(mvPosition.xyz, 0.0) * viewMatrix).xyz;
#endif`;
THREE.ShaderChunk.fog_pars_fragment = /* glsl */`
#ifdef USE_FOG
  uniform vec3 fogColor;
  varying float vFogDepth;
  varying vec3 vFogRay;
  #ifdef FOG_EXP2
    uniform float fogDensity;
  #else
    uniform float fogNear;
    uniform float fogFar;
  #endif
  ${GRADE}
#endif`;
THREE.ShaderChunk.fog_fragment = /* glsl */`
#ifdef USE_FOG
  #ifdef FOG_EXP2
    gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, 1.0 - exp(- fogDensity * fogDensity * vFogDepth * vFogDepth));
  #else
    if (fogNear < 0.0) {
      float sfDist = length(vFogRay);
      float sfLow = exp(- max(cameraPosition.y + vFogRay.y * 0.75, 0.0) / 150.0);
      float sfAmount = min(1.0 - exp(- max(sfDist - 90.0, 0.0) / fogFar * (0.3 + 1.1 * sfLow)), 0.95);
      // all haze before the camera's far plane (6000), or the clipped ground draws a line against the sky
      sfAmount = mix(sfAmount, 1.0, smoothstep(3000.0, 5800.0, sfDist));
      float sfSun = pow(max(dot(vFogRay / max(sfDist, 0.001), ${DAY_SUN}) * 0.5 + 0.5, 0.0), 3.0);
      vec3 sfHaze = mix(vec3(0.6, 0.605, 0.625), fogColor, sfAmount); // cool grey at mid range, pale smoke far off
      gl_FragColor.rgb = mix(sfGrade(gl_FragColor.rgb), mix(sfHaze, ${HAZE_SUN}, sfSun), sfAmount);
    } else {
      gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, smoothstep(fogNear, fogFar, vFogDepth));
    }
  #endif
#endif`;

/** Linear HDR version of the afternoon sky, for reflections and ambient light. */
export function dayEnvironment(renderer) {
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    vertexShader: 'varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */`
      varying vec3 vDir;
      void main(){
        vec3 d = normalize(vDir);
        // cool overhead and at the horizon, so that glass mirrors blue-grey and shade stays cool
        vec3 col = mix(vec3(0.66, 0.70, 0.78), vec3(0.34, 0.48, 0.74), pow(clamp(d.y, 0.0, 1.0), 0.45));
        col = mix(col, vec3(0.25, 0.235, 0.23), 1.0 - smoothstep(-0.15, 0.0, d.y));
        float s = max(dot(d, ${DAY_SUN}), 0.0);
        col += vec3(1.0, 0.66, 0.40) * (pow(s, 6.0) * 0.45 + pow(s, 200.0) * 6.0);
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const geometry = new THREE.SphereGeometry(50, 32, 16);
  const scene = new THREE.Scene();
  scene.add(new THREE.Mesh(geometry, material));
  const pmrem = new THREE.PMREMGenerator(renderer);
  const texture = pmrem.fromScene(scene).texture;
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
        uniform vec3 uTop; uniform vec3 uHorizon; uniform vec3 uBottom; uniform vec3 uSunDir; uniform vec3 uSun; uniform float uStars; uniform float uFilm;
        varying vec3 vDir;
        float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float noise(vec2 p){
          vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y);
        }
        float fbm(vec2 p){ float v = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { v += a * noise(p); p *= 2.13; a *= 0.5; } return v; }
        // value noise that closes on itself after n cells along x, for cloud all round the horizon
        float ring(vec2 p, float n){
          vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          float a = mod(i.x, n), b = mod(i.x + 1.0, n);
          return mix(mix(h21(vec2(a, i.y)), h21(vec2(b, i.y)), f.x), mix(h21(vec2(a, i.y + 1.0)), h21(vec2(b, i.y + 1.0)), f.x), f.y);
        }
        // late-afternoon sky in screen colours, so that its horizon meets the fog exactly
        vec3 film(vec3 d){
          float h = max(d.y, 0.0);
          float s = dot(d, ${DAY_SUN}) * 0.5 + 0.5;
          vec3 haze = mix(${HAZE}, ${HAZE_SUN}, pow(s, 3.0));
          vec3 col = mix(vec3(0.81, 0.82, 0.84), vec3(0.52, 0.65, 0.83), smoothstep(0.05, 0.6, h)); // pale blue above
          vec2 uv = d.xz / (h + 0.16);
          float n = fbm(uv * vec2(0.9, 1.9) + 3.7);
          float cloud = smoothstep(0.45, 0.85, n) * smoothstep(0.02, 0.2, h);
          float lit = clamp((n - fbm((uv + vec2(-0.09, 0.15)) * vec2(0.9, 1.9) + 3.7)) * 3.5 + 0.45, 0.0, 1.0);
          col = mix(col, mix(vec3(0.69, 0.70, 0.75), vec3(0.92, 0.89, 0.85), lit), cloud * 0.65); // thin, pale veils
          col = mix(col, haze, exp(- h * 4.5));
          // a faint bank of cloud standing on the horizon, sunlit on top
          if (h < 0.28) {
            float az = atan(d.x, d.z) * 0.1591549;
            float low = ring(vec2(az * 18.0, h * 17.0), 18.0);
            float bank = low * 0.65 + ring(vec2(az * 47.0, h * 44.0), 47.0) * 0.35;
            float cover = smoothstep(0.46, 0.68, bank - h * 0.8) * smoothstep(0.0, 0.045, h) * (1.0 - smoothstep(0.17, 0.28, h));
            float top = clamp((low - ring(vec2(az * 18.0, h * 17.0 + 0.5), 18.0)) * 2.5 + 0.45, 0.0, 1.0);
            vec3 tone = mix(vec3(0.68, 0.70, 0.74), mix(vec3(0.87, 0.85, 0.83), vec3(0.93, 0.86, 0.76), s * s), top);
            col = mix(col, tone, cover * 0.55);
          }
          // a faint warm wash up the sun's side of the sky: the sun itself is mostly behind the view.
          // Nothing of it, or of the sun, at the horizon, which has to stay the fog's colour.
          float side = dot(d.xz, normalize(${DAY_SUN}.xz)) / max(length(d.xz), 0.001) * 0.5 + 0.5;
          col = mix(col, vec3(0.91, 0.86, 0.78), side * smoothstep(0.0, 0.1, h) * exp(- h * 2.0) * 0.5);
          // the sun through the haze; kept under the luminance the glow pass picks up
          return mix(col, vec3(0.95, 0.89, 0.77), pow(max(s, 0.0), 8.0) * 0.75 * smoothstep(0.0, 0.12, h));
        }
        float h31(vec3 p){ p = fract(p*0.3183099+.1); p *= 17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
        void main(){
          vec3 d = normalize(vDir);
          if (uFilm > 0.5) { gl_FragColor = vec4(film(d), 1.0); return; }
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
  }

  apply(p) {
    this.uniforms.uTop.value.set(p.top);
    this.uniforms.uHorizon.value.set(p.horizon);
    this.uniforms.uBottom.value.set(p.bottom);
    this.uniforms.uSunDir.value.set(...p.sunDir).normalize();
    this.uniforms.uSun.value.set(p.sun);
    this.uniforms.uStars.value = p.stars;
  }

  follow(cam) { this.mesh.position.copy(cam.position); }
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
