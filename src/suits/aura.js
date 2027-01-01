import * as THREE from 'three';

// The light round a suit, as on its card. No blur and no second drawing of him: one sheet stands behind him, and every
// dot of it asks how far it is from the nearest limb. So it follows each pose, and costs one draw call on any device.

const REACH = 0.5; // metres the light goes out
const PUSH = 0.8;  // the sheet is this far behind him, so that it lies over none of him

const VERTEX = /* glsl */`
uniform vec4 uBox; uniform float uDeep; varying vec2 vAt;
void main() {
  vAt = mix(uBox.xy, uBox.zw, position.xy + 0.5);
  float back = (uDeep - ${PUSH.toFixed(2)}) / uDeep; // further off, and as much larger
  gl_Position = projectionMatrix * vec4(vec3(vAt, uDeep) * back, 1.0);
}`;

const fragment = (n) => /* glsl */`
uniform vec4 uLimb[${n}]; uniform float uThick[${n}]; uniform vec3 uColor; uniform float uMuch, uTime, uWild; varying vec2 vAt;
float speck(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float cloud(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(speck(i), speck(i + vec2(1, 0)), f.x), mix(speck(i + vec2(0, 1)), speck(i + 1.0), f.x), f.y); }
void main() {
  float sum = 0.0;
  for (int i = 0; i < ${n}; i++) {
    vec2 a = uLimb[i].xy, along = uLimb[i].zw - a, to = vAt - a;
    sum += exp(-22.0 * (length(to - along * clamp(dot(to, along) / max(dot(along, along), 1e-5), 0.0, 1.0)) - uThick[i]));
  }
  float d = max(0.0, -log(max(sum, 1e-9)) / 22.0); // one outline, without a seam where limbs meet
  float stir = cloud(vec2(vAt.x * 9.0, vAt.y * 6.0 - uTime * 1.8)) * 0.65 + cloud(vec2(vAt.x * 21.0, vAt.y * 13.0 - uTime * 3.1)) * 0.35;
  d *= mix(1.0, 1.7 - 1.35 * stir, uWild);
  float k = (0.3 * exp(-d / 0.05) + 0.46 * exp(-d / 0.16)) * smoothstep(${REACH.toFixed(2)}, ${(REACH * 0.45).toFixed(3)}, d) * uMuch;
  if (k < 0.004) discard;
  // as the screen shows it: light added, and some of what is behind held back, or it would be lost on a bright sky
  gl_FragColor = vec4(uColor * k, k * 0.8);
}`;

const sheet = new THREE.PlaneGeometry(1, 1);
const UP = new THREE.Vector3(0, 0.13, 0.01), TOE = new THREE.Vector3(0, -0.07, 0.15), PALM = new THREE.Vector3(0, -0.1, 0), NONE = new THREE.Vector3();

/** `limbs`: [joint, its point, joint, its point, half as thick as that limb], in metres. `wild`: how far it licks about, as fire does. */
export function createAura({ hips, torso, head, arms, legs }, color, { much = 1, wild = 0.25 } = {}) {
  const limbs = [
    [hips, NONE, torso, NONE, 0.14], [torso, NONE, head, NONE, 0.15], [head, UP, head, NONE, 0.09], [arms[0].sh, NONE, arms[1].sh, NONE, 0.1],
    ...arms.flatMap((a) => [[a.sh, NONE, a.el, NONE, 0.07], [a.el, NONE, a.hand, NONE, 0.05], [a.hand, NONE, a.hand, PALM, 0.05]]),
    ...legs.flatMap((l) => [[l.hip, NONE, l.knee, NONE, 0.085], [l.knee, NONE, l.ankle, NONE, 0.06], [l.ankle, NONE, l.ankle, TOE, 0.05]]),
  ], n = limbs.length;
  const u = {
    uLimb: { value: limbs.map(() => new THREE.Vector4()) }, uThick: { value: limbs.map((l) => l[4]) }, uBox: { value: new THREE.Vector4() }, uDeep: { value: -5 },
    uColor: { value: new THREE.Color().setHex(color, THREE.LinearSRGBColorSpace) }, uMuch: { value: 0 }, uTime: { value: 0 }, uWild: { value: wild },
  };
  const material = new THREE.ShaderMaterial({ uniforms: u, vertexShader: VERTEX, fragmentShader: fragment(n), transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });
  material.name = 'aura';
  const mesh = new THREE.Mesh(sheet, material), middle = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3();
  mesh.frustumCulled = false; mesh.renderOrder = -1; // under his jets and his fire
  mesh.onBeforeRender = (renderer, scene, camera) => {
    const view = camera.matrixWorldInverse, deep = middle.setFromMatrixPosition(hips.matrixWorld).applyMatrix4(view).z;
    u.uDeep.value = Math.min(-0.3, deep);
    const box = u.uBox.value.set(1e3, 1e3, -1e3, -1e3), edge = REACH + 0.15;
    // every joint as it is seen, on a sheet through his hips
    const flat = (v, joint, at) => { v.copy(at).applyMatrix4(joint.matrixWorld).applyMatrix4(view); return v.multiplyScalar(u.uDeep.value / Math.min(-0.3, v.z)); };
    limbs.forEach(([from, p, to, q], i) => {
      flat(a, from, p); flat(b, to, q);
      u.uLimb.value[i].set(a.x, a.y, b.x, b.y);
      box.x = Math.min(box.x, a.x - edge, b.x - edge); box.y = Math.min(box.y, a.y - edge, b.y - edge);
      box.z = Math.max(box.z, a.x + edge, b.x + edge); box.w = Math.max(box.w, a.y + edge, b.y + edge);
    });
    material.uniformsNeedUpdate = true;
  };
  return {
    mesh,
    /** `k`: 0 dark, 1 as at rest, more when his power is up. */
    update(t, k) { u.uTime.value = t % 1000; u.uMuch.value = much * k * (0.93 + 0.07 * Math.sin(t * 2.1)); mesh.visible = k > 0.01; },
    dispose() { material.dispose(); },
  };
}
