import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// The suit gallery: a round hall with the city behind its glass, and a lit platform in the middle.
// Six bays: glass and solid wall by turns, a ribbed pillar between each two. Everything of one
// material is one mesh, so the whole room costs about a dozen draw calls.

const R = 10.5, HIGH = 6.8, BAYS = 6, BAY = (Math.PI * 2) / BAYS, PILLAR = 0.17;
const SILL = 0.45, HEAD = 4.15; // the glass, from and to
const TOP = 0.29; // the platform's: the suit's soles are set on it

/** A place on the wall: `a` round from straight ahead, `r` out, `y` up, facing the middle. */
const at = (a, r, y, tilt = 0) => new THREE.Matrix4().makeRotationY(-a).multiply(new THREE.Matrix4().makeTranslation(0, y, -r)).multiply(new THREE.Matrix4().makeRotationX(tilt));
/** A piece of the round wall, seen from within: its material has to be double-sided. */
const band = (r, from, to, a, width) => new THREE.CylinderGeometry(r, r, to - from, Math.max(2, Math.ceil(width * 18)), 1, true, Math.PI - a - width / 2, width).translate(0, (from + to) / 2, 0);
const box = (w, h, d, m) => new THREE.BoxGeometry(w, h, d).applyMatrix4(m);

function canvas(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

/** The floor seen from above, `size` metres across: its plates. */
function floorPicture(size) {
  return canvas(1024, 1024, (g, w) => {
    const px = w / size, c = w / 2;
    const ring = (r, width, style) => { g.strokeStyle = style; g.lineWidth = width * px; g.beginPath(); g.arc(c, c, r * px, 0, 7); g.stroke(); };
    g.fillStyle = '#1b2740'; g.fillRect(0, 0, w, w);
    for (const [r, wide, tone] of [[9.4, 1.6, '#16203a'], [6.6, 1.5, '#22304f'], [3.8, 0.9, '#26365a']]) ring(r, wide, tone);
    g.strokeStyle = 'rgba(3,7,18,.85)'; g.lineWidth = 0.035 * px;
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2, inner = i % 2 ? 5.8 : 3.3;
      g.beginPath(); g.moveTo(c + Math.cos(a) * inner * px, c + Math.sin(a) * inner * px); g.lineTo(c + Math.cos(a) * R * px, c + Math.sin(a) * R * px); g.stroke();
    }
    for (const r of [3.3, 4.3, 5.8, 7.4, 8.6]) ring(r, 0.04, 'rgba(3,7,18,.9)');
  });
}

/** The banner of the house, gold on navy. */
function bannerPicture() {
  return canvas(256, 544, (g, w, h) => {
    const cloth = g.createLinearGradient(0, 0, w, 0);
    ['#0b1444', '#142264', '#0d184e', '#16266c', '#0a1240'].forEach((c, i) => cloth.addColorStop(i / 4, c));
    const cut = () => { g.beginPath(); g.moveTo(0, 0); g.lineTo(w, 0); g.lineTo(w, h * 0.8); g.lineTo(w / 2, h); g.lineTo(0, h * 0.8); g.closePath(); };
    g.save(); cut(); g.clip(); g.fillStyle = cloth; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#f0a92e'; g.lineWidth = 9;
    g.beginPath(); g.moveTo(16, 0); g.lineTo(16, h * 0.77); g.lineTo(w / 2, h * 0.955); g.lineTo(w - 16, h * 0.77); g.lineTo(w - 16, 0); g.stroke();
    g.beginPath(); g.moveTo(16, h * 0.64); g.lineTo(w / 2, h * 0.83); g.lineTo(w - 16, h * 0.64); g.lineWidth = 14; g.stroke();
    const v = (pts, style) => { g.fillStyle = style; g.beginPath(); pts.forEach(([x, y]) => g.lineTo(w / 2 + (x - 60) * 1.32, h * 0.3 + y * 1.32)); g.fill(); };
    v([[0, 4], [34, 4], [60, 62], [86, 4], [120, 4], [60, 100]], '#ffb732');
    v([[16, 13], [30, 13], [60, 78], [90, 13], [104, 13], [60, 86]], '#0f1a52');
    g.restore();
  });
}

const fadeUp = () => canvas(8, 128, (g, w, h) => { const f = g.createLinearGradient(0, 0, 0, h); f.addColorStop(0, '#000'); f.addColorStop(0.6, '#14386e'); f.addColorStop(1, '#5f9cff'); g.fillStyle = f; g.fillRect(0, 0, w, h); });
/** Light round a tube, for there is no bloom here: dark at its edges, bright along its middle. */
const haze = () => canvas(64, 64, (g, w) => { const p = g.createImageData(w, w); for (let i = 0; i < w * w; i++) { const x = (i % w) / 31.5 - 1, y = Math.floor(i / w) / 31.5 - 1, d = Math.max(0, 1 - Math.abs(x)), k = (0.45 * d ** 2.4 + 0.55 * d ** 9) * Math.max(0, 1 - y * y) ** 0.8; p.data.set([k * k * 80, k * 66, k * 255, 255], i * 4); } g.putImageData(p, 0, 0); });

// What shines on the floor and the platform: rings of light, each a fine line with its glow about it, and, as on
// any polished floor, the city and the tubes upside down. It is worked out for every dot, so it is sharp from anywhere.
// A ring: how far out, how thick, how bright, how far its glow goes, and how much of the round it covers.
const RINGS = [[0.79, 0.011, 1.1, 0.1, 1], [1.22, 0.012, 1.1, 0.12, 1], [1.6, 0.017, 1.3, 0.2, 1], [2.25, 0.013, 0.75, 0.16, 0.5], [3.35, 0.012, 0.6, 0.16, 0.62], [5.2, 0.014, 0.5, 0.2, 0.42], [7.6, 0.014, 0.4, 0.22, 0.7]];
const SHINE = /* glsl */`
uniform sampler2D tView; uniform float uTime, uBright;
varying vec3 vAt;
const float PI = 3.14159265, BAY = ${BAY.toFixed(6)};
vec3 mirrored(vec3 to) {
  // where the look, thrown back up by the floor, meets the wall
  float a = dot(to.xz, to.xz), b = dot(vAt.xz, to.xz);
  float far = (-b + sqrt(max(0.0, b * b - a * (dot(vAt.xz, vAt.xz) - ${(R * R).toFixed(1)})))) / max(a, 1e-4);
  vec3 hit = vAt + to * far;
  float turn = atan(hit.x, -hit.z), bay = mod(turn + BAY * 0.5, BAY) - BAY * 0.5, which = mod(floor(turn / BAY + 0.5) + 6.0, 2.0);
  float glass = (1.0 - which) * smoothstep(0.43, 0.36, abs(bay)) * smoothstep(0.3, 0.9, hit.y) * smoothstep(4.6, 3.7, hit.y);
  vec3 city = texture2D(tView, vec2(0.5 + turn / BAY, clamp((hit.y + 0.3) / 6.0, 0.0, 1.0)), 3.5).rgb;
  float edge = BAY * 0.5 - abs(bay), tube = exp(-pow((edge - 0.073) / 0.016, 2.0)) * smoothstep(0.9, 1.6, hit.y) * smoothstep(4.0, 3.0, hit.y);
  return dot(city, vec3(0.3, 0.6, 0.1)) * vec3(0.07, 0.17, 0.8) * glass * 0.34 + vec3(0.06, 0.32, 1.0) * tube * 0.75;
}
void ring(inout vec3 light, float r, float way, vec4 is, float part, float n) {
  float d = abs(r - is.x), soft = max(fwidth(r), 0.002);
  float on = part > 0.99 ? 1.0 : smoothstep(0.0, 0.05, abs(fract(way * 1.5 + n * 0.37 + uTime * 0.006 * (mod(n, 2.0) * 2.0 - 1.0)) * 2.0 - 1.0) - (1.0 - part));
  float line = smoothstep(is.y + soft, is.y - soft * 0.5, d) * min(1.0, is.y * 2.0 / soft);
  light += on * is.z * (vec3(0.5, 0.86, 1.0) * line + vec3(0.02, 0.2, 1.0) * (0.6 * exp(-d / (is.w * 0.3)) + 0.3 * exp(-d / is.w)));
}
void main() {
  float r = length(vAt.xz), way = atan(vAt.x, -vAt.z) / (2.0 * PI);
  vec3 look = normalize(vAt - cameraPosition), light = vec3(0.0);
  float slant = pow(1.0 - abs(look.y), 3.0);
  light += mirrored(vec3(look.x, abs(look.y) + 0.0001, look.z)) * slant * (r < 1.62 ? 0.55 : 1.0);
${RINGS.map(([at, w, k, g, part], i) => `  ring(light, r, way, vec4(${[at, w, k, g].map((x) => x.toFixed(4)).join(', ')}), ${part.toFixed(2)}, ${i}.0);`).join('\n')}
  light += vec3(0.02, 0.22, 1.0) * (0.85 * exp(-max(0.0, r - 1.62) * 1.9) * step(1.62, r) * (0.8 + 0.2 * sin(uTime * 1.7)) + 0.16 * smoothstep(1.62, 0.2, r));
  gl_FragColor = vec4(light * uBright, 1.0); // as the screen shows it, and so are the colours above
}`;

// The city is a picture of a bright day; here it is the blue of evening, violet along the ground.
const evening = (m) => {
  m.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
diffuseColor.rgb = pow(diffuseColor.rgb, vec3(1.2)) * 1.1;
float pale = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11)), up = vMapUv.y;
diffuseColor.rgb = mix(diffuseColor.rgb, pale * mix(vec3(0.42, 0.42, 1.2), vec3(0.2, 0.42, 1.5), smoothstep(0.3, 0.9, up)), mix(0.3, 0.3, smoothstep(0.35, 0.7, up)));
diffuseColor.rgb += vec3(0.045, 0.012, 0.11) * exp(-pow((up - 0.42) / 0.16, 2.0));`);
  };
  return m;
};

export function buildRoom(base) {
  const room = new THREE.Group();
  const add = (geometry, material, shadow = false) => { const m = new THREE.Mesh(geometry, material); m.receiveShadow = shadow; room.add(m); return m; };
  const metal = (color, more) => new THREE.MeshStandardMaterial({ color, metalness: 0.55, roughness: 0.42, envMapIntensity: 1.6, ...more });
  const glow = (map, opacity = 1) => new THREE.MeshBasicMaterial({ map, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, toneMapped: false, fog: false });

  // the city, on a ring well outside the glass, so that it slides behind the pillars as one turns;
  // one picture to a bay, every other one mirrored, and where two meet there is a pillar
  const view = new THREE.TextureLoader().load(`${base}assets/site/view.webp`);
  view.colorSpace = THREE.SRGBColorSpace; view.wrapS = THREE.MirroredRepeatWrapping; view.repeat.set(BAYS, 1); view.offset.x = 0.5;
  const city = add(new THREE.CylinderGeometry(16, 16, 6.2, 72, 1, true).translate(0, 2.6, 0), evening(new THREE.MeshBasicMaterial({ map: view, side: THREE.BackSide, color: 0x8c93dc, toneMapped: false, fog: false })));

  // walls and pillars
  const dark = [], mid = [], tubes = [];
  const tube = (w, h, m) => tubes.push([w, h, m]);
  for (let i = 0; i < BAYS; i++) {
    const a = i * BAY, wide = BAY - PILLAR * 0.7, edge = a + BAY / 2;
    if (i % 2) {
      dark.push(band(R, 0, HIGH, a, wide));
      for (const s of [-1, 0, 1]) {
        mid.push(box(2.7, 3.3, 0.16, at(a + s * 0.29, R - 0.18, 2.3)));
        tube(1.5, 0.05, at(a + s * 0.29, R - 0.32, 3.55));
        tube(0.05, 2.3, at(a + s * 0.29 + 0.115, R - 0.32, 2.1));
      }
    } else {
      dark.push(band(R, 0, SILL, a, wide), band(R, HEAD, HIGH, a, wide));
      mid.push(band(R - 0.35, SILL - 0.22, SILL, a, wide), band(R - 0.3, HEAD, HEAD + 0.3, a, wide));
      for (const s of [-1, 1]) mid.push(box(0.2, HEAD - SILL, 0.3, at(a + s * 0.165, R - 0.1, (SILL + HEAD) / 2)));
    }
    // a pillar leans in at its foot and its head
    const side = new THREE.Shape([[0, 0], [1.5, 0], [1.5, 0.5], [0.75, 1.25], [0.6, 3.5], [1.25, 4.4], [1.6, HIGH], [0, HIGH]].map(([x, y]) => new THREE.Vector2(x, y)));
    const rib = (w, out) => new THREE.ExtrudeGeometry(side, { depth: w, bevelEnabled: false }).translate(0, 0, -w / 2).rotateY(-Math.PI / 2).applyMatrix4(at(edge, R - out, 0));
    dark.push(rib(1.75, 0)); mid.push(rib(0.8, 0.22));
    for (const s of [-1, 1]) {
      tube(0.075, 2.2, at(edge + s * 0.073, R - 0.76, 2.35, -0.06));
      tube(0.42, 0.13, at(edge + s * 0.06, R - 1.2, 0.86, -0.78));
      tube(0.42, 0.1, at(edge + s * 0.06, R - 1.03, 3.98, 0.62));
    }
  }
  // overhead: two rings of a gantry, hung with bars of light
  const hoop = (r, y, t) => new THREE.TorusGeometry(r, t, 6, 72).rotateX(Math.PI / 2).translate(0, y, 0);
  mid.push(hoop(8.7, 5.15, 0.16), hoop(6.2, 5.9, 0.14));
  for (let i = 0; i < 12; i++) { const a = (i + 0.5) * Math.PI / 6; mid.push(box(0.16, 0.16, 2.7, at(a, 7.4, 5.5, 0.29))); }
  dark.push(new THREE.CircleGeometry(R, 48).rotateX(Math.PI / 2).translate(0, HIGH, 0));
  const merged = (list) => mergeGeometries(list.map((g) => (g.index ? g.toNonIndexed() : g)));
  add(merged(dark), metal(0x070b1a, { side: THREE.DoubleSide, emissive: 0x02040c }));
  add(merged(mid), metal(0x101a38, { side: THREE.DoubleSide, emissive: 0x040920 }));

  const lit = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 0.05), new THREE.MeshBasicMaterial({ color: 0x66a8ff, toneMapped: false, fog: false }), tubes.length);
  const hazes = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), glow(haze(), 1), tubes.length);
  const size = new THREE.Matrix4();
  tubes.forEach(([w, h, m], i) => {
    lit.setMatrixAt(i, m.clone().multiply(size.makeScale(w, h, 1)));
    const tall = h > w; // the haze is bright along its height, so a level tube has it lying down
    const turn = tall ? size.makeScale(w + 1.1, h + 0.5, 1).clone() : new THREE.Matrix4().makeRotationZ(Math.PI / 2).multiply(size.makeScale(h + 1.1, w + 0.5, 1));
    hazes.setMatrixAt(i, m.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0, 0.06)).multiply(turn));
  });
  room.add(lit, hazes);

  // glass: hardly there but for a sheen
  add(mergeGeometries([0, 2, 4].map((i) => band(R - 0.05, SILL, HEAD, i * BAY, BAY - PILLAR))), new THREE.MeshBasicMaterial({ color: 0x2f62c8, transparent: true, opacity: 0.07, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));

  // banners: one beside him, one on every solid wall
  const cloth = [at(0.2, 9.5, 2.15), ...[1, 3, 5].map((i) => at(i * BAY, 10, 2.5))].map((m) => new THREE.PlaneGeometry(1.42, 3.02).applyMatrix4(m));
  const flag = bannerPicture();
  add(mergeGeometries(cloth), new THREE.MeshStandardMaterial({ map: flag, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.85, emissive: 0xffffff, emissiveMap: flag, emissiveIntensity: 0.45 }));

  // floor and platform
  const span = R * 2;
  add(new THREE.CircleGeometry(R, 72).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ map: floorPicture(span), color: 0x3a4a86 }), true);
  // three steps: the lights on them are at the rim of each
  const steps = [[1.62, 0, 0.19], [1.24, 0.19, 0.24], [0.81, 0.24, TOP]], disc = (from, to, y) => new THREE.RingGeometry(from, to, 96, 1).rotateX(-Math.PI / 2).translate(0, y + 0.004, 0);
  add(merged(steps.map(([r, from, to]) => new THREE.CylinderGeometry(r, r + 0.05, to - from, 96).translate(0, (from + to) / 2, 0))), new THREE.MeshLambertMaterial({ color: 0x0a1230 }), true);
  const shine = new THREE.ShaderMaterial({ uniforms: { tView: { value: view }, uTime: { value: 0 }, uBright: { value: 1 } }, vertexShader: 'varying vec3 vAt; void main() { vAt = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: SHINE, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
  add(mergeGeometries([disc(1.62, R, 0), ...steps.map(([r, , y], i) => disc(steps[i + 1]?.[0] ?? 0, r, y))]), shine);

  const rise = fadeUp(); // light standing up from a lamp

  // small projectors on the floor, each with its cone of light
  const spots = [0.62, -0.62, Math.PI - 0.6, Math.PI + 0.6], place = (g, a) => g.applyMatrix4(at(a, 6.1, 0));
  add(merged(spots.map((a) => place(new THREE.CylinderGeometry(0.3, 0.42, 0.16, 20).translate(0, 0.08, 0), a))), metal(0x2c3b60));
  const cones = add(mergeGeometries(spots.map((a) => place(new THREE.CylinderGeometry(0.46, 0.2, 1.25, 24, 1, true).translate(0, 0.78, 0), a))), glow(rise, 0.5));

  // the platform's light on whoever stands there
  const under = new THREE.PointLight(0x3a8cff, 3, 5, 1.8); under.position.set(0, 0.5, 1.5); room.add(under);

  // a violet mist along the foot of the walls, and motes of light adrift in it
  const mist = canvas(8, 128, (g, w, h) => { const f = g.createLinearGradient(0, 0, 0, h); [[0, '#000'], [0.45, '#0a0d3a'], [0.8, '#2a1f86'], [1, '#12205c']].forEach(([k, c]) => f.addColorStop(k, c)); g.fillStyle = f; g.fillRect(0, 0, w, h); });
  add(new THREE.CylinderGeometry(8.6, 7.2, 2.2, 48, 1, true).translate(0, 1.1, 0), glow(mist, 0.3));
  const motes = [];
  for (let i = 0; i < 90; i++) { const a = i * 2.39996, d = 2 + 6 * ((i * 0.618) % 1); motes.push(Math.sin(a) * d, 0.15 + 2.2 * ((i * 0.3247) % 1) ** 2, Math.cos(a) * d); }
  const drift = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(motes, 3)),
    new THREE.PointsMaterial({ map: canvas(32, 32, (g) => { const f = g.createRadialGradient(16, 16, 0, 16, 16, 16); f.addColorStop(0, '#fff'); f.addColorStop(0.25, '#9a8cff'); f.addColorStop(1, '#000'); g.fillStyle = f; g.fillRect(0, 0, 32, 32); }), size: 0.055, color: 0xb7a8ff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
  room.add(drift);

  const bright = [city, lit].map((m) => [m.material.color, m.material.color.clone()]);
  return {
    group: room,
    /** 1: as it is; less, with the lights turned down. */
    dim(k) { for (const [now, full] of bright) now.copy(full).multiplyScalar(k); hazes.material.opacity = k; shine.uniforms.uBright.value = k; },
    update(t) {
      const beat = 0.5 + 0.5 * Math.sin(t * 1.7);
      cones.material.opacity = 0.5 + beat * 0.18;
      shine.uniforms.uTime.value = t; drift.rotation.y = t * 0.012; drift.position.y = Math.sin(t * 0.3) * 0.08;
    },
  };
}
