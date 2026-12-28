import * as THREE from 'three';

// Kites gliding in slow circles over the roofs: one instanced draw, moved entirely on the GPU.

const REACH = 420; // they keep within this many metres of the camera, so that there are always some about
// x, z, height, how wide they circle, how many
const FLOCKS = [[-150, -260, 118, 34, 4], [210, -330, 142, 46, 3], [330, 120, 104, 30, 3], [-300, 190, 130, 40, 4]];

export function createBirds(scene) {
  // half a wing, x out and -z forward: shoulder, wrist, tip; mirrored for the other, with a wedge of tail
  const front = [0, 0, -0.25], back = [0, 0, 0.28], bend = [0.52, 0, -0.34], crook = [0.5, 0, 0.02], tip = [1.15, 0, 0.04];
  const wing = [front, back, crook, front, crook, bend, bend, crook, tip];
  const shape = [...wing.flat(), ...wing.flatMap(([x, y, z]) => [-x, y, z]), 0, 0, 0.18, -0.13, 0, 0.58, 0.13, 0, 0.58];
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(shape), 3));
  const base = [], turn = [];
  FLOCKS.forEach(([x, z, h, r, n], f) => {
    for (let i = 0; i < n; i++) {
      base.push(x, h + i * 5.3, z);
      turn.push(r * (0.75 + 0.22 * i), i * 1.9 + f * 2.3);
    }
  });
  geo.setAttribute('aBase', new THREE.InstancedBufferAttribute(new Float32Array(base), 3));
  geo.setAttribute('aTurn', new THREE.InstancedBufferAttribute(new Float32Array(turn), 2));
  geo.instanceCount = base.length / 3;

  const material = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uTime: { value: 0 } }]),
    side: THREE.DoubleSide,
    fog: true,
    vertexShader: /* glsl */`
      attribute vec3 aBase; attribute vec2 aTurn;
      uniform float uTime;
      #include <fog_pars_vertex>
      void main(){
        float r = aTurn.x, a = uTime * 9.0 / r + aTurn.y; // nine metres a second, whatever the circle
        float x = position.x, wide = abs(x);
        // wings held in a shallow M, banked into the turn, with a few beats now and then
        float beat = smoothstep(0.55, 0.95, sin(uTime * 0.5 + aTurn.y * 3.0)) * sin(uTime * 8.0 + aTurn.y);
        float lift = min(wide, 0.52) * 0.3 - max(wide - 0.52, 0.0) * 0.12 + x * 0.3 + wide * wide * 0.3 * beat;
        vec2 out2 = vec2(cos(a), sin(a)), ahead = vec2(- out2.y, out2.x);
        vec2 at = cameraPosition.xz + mod(aBase.xz - cameraPosition.xz + ${REACH}.0, ${REACH * 2}.0) - ${REACH}.0;
        at += out2 * (r + x) - ahead * position.z;
        vec4 mvPosition = viewMatrix * vec4(at.x, aBase.y + lift + 2.0 * sin(a * 0.7), at.y, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */`
      #include <fog_pars_fragment>
      void main(){
        gl_FragColor = vec4(0.2, 0.17, 0.16, 1.0); // a screen colour, as the haze is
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
