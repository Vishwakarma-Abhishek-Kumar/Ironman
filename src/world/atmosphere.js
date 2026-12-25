import * as THREE from 'three';

// Drifting steam and smoke columns: one instanced draw, animated entirely on the GPU.

// x, y, z, height, width. Over 100 m tall is a fire far off: darker, thicker smoke.
const COLUMNS = [
  // street vents at crossings
  [5, 0, -104, 26, 5], [-4, 0, -312, 34, 6], [108, 0, -208, 30, 6], [-108, 0, 0, 22, 5],
  [100, 0, 104, 20, 4], [-212, 0, -520, 46, 9],
  // tall plumes behind the near blocks
  [-430, 40, -720, 230, 34], [330, 60, -940, 260, 40], [720, 30, -180, 200, 30], [-760, 30, 260, 210, 32],
  // and among the blocks up the avenue
  [-160, 30, -620, 210, 26], [180, 30, -1080, 280, 40],
  // and out past the edge of town, where they stand clear against the sky
  [-130, 20, -1650, 420, 60], [-1080, 20, -1150, 380, 55], [3100, 10, -1120, 430, 62],
];

export function createSmoke(scene) {
  const quad = new THREE.PlaneGeometry(1, 1);
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = quad.index;
  geo.setAttribute('position', quad.attributes.position);
  const base = [], shape = [];
  COLUMNS.forEach(([x, y, z, h, w], c) => {
    const puffs = h > 100 ? 30 : 22;
    for (let i = 0; i < puffs; i++) {
      base.push(x, y, z);
      shape.push(h, w, (i + Math.random() * 0.5) / puffs, c * 7.31 + i * 1.77);
    }
  });
  geo.setAttribute('aBase', new THREE.InstancedBufferAttribute(new Float32Array(base), 3));
  geo.setAttribute('aShape', new THREE.InstancedBufferAttribute(new Float32Array(shape), 4));
  geo.instanceCount = base.length / 3;

  const material = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uTime: { value: 0 } }]),
    transparent: true,
    depthWrite: false,
    fog: true,
    vertexShader: /* glsl */`
      attribute vec3 aBase; attribute vec4 aShape;
      uniform float uTime;
      varying vec2 vUv; varying float vAlpha; varying float vSeed; varying float vDark;
      #include <fog_pars_vertex>
      void main(){
        float h = aShape.x, w = aShape.y;
        float t = fract(aShape.z + uTime * 3.2 / (h + 20.0));
        vec3 p = aBase + vec3(h * 0.45 * t * t, h * t, h * 0.12 * t * t);
        p.x += sin(aShape.w + uTime * 0.4) * w * 0.3 * t;
        p.z += cos(aShape.w * 1.7 + uTime * 0.3) * w * 0.3 * t;
        vec4 mvPosition = viewMatrix * vec4(p, 1.0);
        float size = w * (0.45 + 2.0 * t);
        mvPosition.xy += position.xy * size;
        gl_Position = projectionMatrix * mvPosition;
        vUv = position.xy * 2.0;
        vSeed = aShape.w;
        vDark = step(100.0, h);
        // fades in at the vent, out at the top, and away when the camera is inside it
        vAlpha = smoothstep(0.0, 0.1, t) * (1.0 - t) * smoothstep(size * 0.4, size * 1.6, -mvPosition.z);
        #include <fog_vertex>
        #ifdef USE_FOG
          vFogRay *= mix(1.0, 0.6, vDark); // far fires stay readable through the haze
        #endif
      }`,
    fragmentShader: /* glsl */`
      varying vec2 vUv; varying float vAlpha; varying float vSeed; varying float vDark;
      #include <fog_pars_fragment>
      void main(){
        float lump = sin(vUv.x * 4.3 + vSeed) * sin(vUv.y * 3.7 - vSeed * 1.3) * 0.22;
        float a = smoothstep(1.0, 0.15, length(vUv) + lump) * vAlpha * mix(0.4, 0.66, vDark);
        if (a < 0.004) discard;
        // a little warm on the sunward side, cool underneath
        float lit = clamp(0.55 + 0.45 * dot(vUv, vec2(-0.6, 0.8)), 0.0, 1.0);
        vec3 shade = mix(vec3(0.46, 0.50, 0.59), vec3(0.23, 0.24, 0.27), vDark);
        vec3 sunny = mix(vec3(0.95, 0.89, 0.82), vec3(0.60, 0.57, 0.55), vDark);
        gl_FragColor = vec4(mix(shade, sunny, lit), a);
        #include <fog_fragment>
      }`,
  });

  const mesh = new THREE.Mesh(geo, material);
  mesh.frustumCulled = false;
  mesh.raycast = () => {};
  mesh.onBeforeRender = () => { material.uniforms.uTime.value = (performance.now() / 1000) % 3600; };
  scene.add(mesh);
  return mesh;
}
