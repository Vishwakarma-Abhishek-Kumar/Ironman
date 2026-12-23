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
    sunDir: [0.35, 0.82, 0.25], sun: 0xfff2dc, sunI: 2.6,
    hemiSky: 0xbcd7ff, hemiGround: 0x5a5448, hemiI: 1.0, env: 0.8, night: 0.04, stars: 0,
    water: 0x1d4c70,
  },
};

export class Sky {
  constructor(scene) {
    this.uniforms = {
      uTop: { value: new THREE.Color() },
      uHorizon: { value: new THREE.Color() },
      uBottom: { value: new THREE.Color() },
      uSunDir: { value: new THREE.Vector3(0, 1, 0) },
      uSun: { value: new THREE.Color() },
      uStars: { value: 0 },
    };
    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: false,
      fog: false,
      vertexShader: /* glsl */`
        varying vec3 vDir;
        void main(){
          vDir = normalize(position);
          vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          gl_Position = p.xyww;
        }`,
      fragmentShader: /* glsl */`
        uniform vec3 uTop; uniform vec3 uHorizon; uniform vec3 uBottom; uniform vec3 uSunDir; uniform vec3 uSun; uniform float uStars;
        varying vec3 vDir;
        float h31(vec3 p){ p = fract(p*0.3183099+.1); p *= 17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
        void main(){
          vec3 d = normalize(vDir);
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
    this.mesh.renderOrder = -1;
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
