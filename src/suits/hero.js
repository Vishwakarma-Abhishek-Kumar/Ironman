import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createDressing } from './dress.js';
import { plateMaterials, ghostMaterial } from './plates.js';
import { cradle } from './born.js';
import { createBirth } from './elements.js';

// Vikrant is one body that bends, not a set of plates. tools/vikrant/build.py makes the file: its joints
// carry the names below, and the body stands upright on them, so no joint of the game is turned at rest.

const files = new Map();
function load(path) {
  if (!files.has(path)) {
    const file = new GLTFLoader().loadAsync(import.meta.env.BASE_URL + path);
    file.catch(() => files.delete(path));
    files.set(path, file);
  }
  return files.get(path);
}

const LIGHT = /_light$/, CLOTH = /^(hood|cowl)$/;
// What can be on his head, and which of it shows: a point is reached by the hood or the helmet when `far`,
// from 0 at the collar to 1 at the brow, is less than how far that has come (see draw()).
const HEAD = {
  hood: { cut: 'far > hood', shows: (hood) => hood > 0 },
  cowl: { cut: 'far > cowl', shows: (hood, helmet, cowl) => cowl > 0 }, // the wide hood, over the helmet
  helmet: { cut: 'far > helmet', shows: (hood, helmet) => helmet > 0 },
  visor: { cut: 'far > helmet', shows: (hood, helmet) => helmet > 0 }, // the helmet of a suit he has unlocked, in place of his own
  skinEars: { cut: 'far < helmet', shows: (hood, helmet) => helmet < 1 }, // the helmet is closer to him than they are
  hair: { cut: 'far < helmet', shows: (hood, helmet) => helmet < 1 },
  hairFree: { cut: 'far < hood || far < helmet', shows: (hood, helmet) => hood < 1 && helmet < 1 },
  hairHood: { cut: 'far > hood || far < helmet', shows: (hood, helmet) => hood > 0 && helmet < 1 },
};
const DRAW = 1.1; // seconds to put either on
// up the back of the neck, over the crown and down to the brow, while the cloth comes down over the shoulders
const FAR = `uniform vec3 clothRim, seam; uniform float close; uniform float hood, helmet, cowl; varying vec3 vAt;
float farOn(vec3 p) {
  float a = atan(0.03 - p.z, 1.74 - p.y);
  return mix(0.4 * clamp((1.66 - p.y) / 0.34, 0.0, 1.0), min(1.0, 0.1 + 0.18 * (a < 0.0 ? a + 6.2832 : a)), smoothstep(1.6, 1.7, p.y));
}
`;

/** Has a material drawn only as far as the hood or the helmet lets it. */
function draw(m, part, come) {
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, come);
    // the cloth stands off him where it is just passing, but not the scarf and at his throat, where folds would cross; the wide hood does so anyway
    const roll = CLOTH.test(part) ? `float d = (farOn(position) - ${part}) / 0.09; transformed += objectNormal * ${part === 'hood' ? '0.022 * (1.0 - vScarf) * smoothstep(1.66, 1.78, position.y)' : '0.003'} * exp(-d * d);` : '';
    // under the wide hood the helmet is a dark one, and inside of the cloth there is no light; both sides of the scarf are seen
    const shade = part === 'helmet' ? `float most = max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b)), hue = 1.0 - min(diffuseColor.r, min(diffuseColor.g, diffuseColor.b)) / max(most, 0.001);
diffuseColor.rgb *= mix(1.0, mix(0.16, 0.38, smoothstep(0.3, 0.55, hue)), clamp(cowl, 0.0, 1.0)); // the silver goes black, its gold edges stay` : '';
    const inside = CLOTH.test(part) ? `if (!gl_FrontFacing) outgoingLight *= ${part === 'hood' ? 'mix(0.12, 1.0, vScarf)' : '0.12'};` : '';
    const deep = part === 'visor' && m.isMeshStandardMaterial ? 'dim = 1.0 - close * clamp(cowl, 0.0, 1.0) * mix(0.25, 0.96, max(smoothstep(1.80, 1.88, vAt.y), smoothstep(0.08, 0.02, vAt.z))); outgoingLight *= dim; dim *= dim * 0.5; // in the hood it is dark' : '';
    const edge = part === 'helmet' ? 'totalEmissiveRadiance += seam * smoothstep(0.05, 0.0, helmet - farOn(vAt));' : part === 'cowl' ? 'if (gl_FrontFacing) totalEmissiveRadiance += clothRim * pow(1.0 - abs(dot(normal, normalize(vViewPosition))), 2.5);' : '';
    // the hood presses his ears to his head
    const press = part === 'skinEars' ? 'transformed.x -= sign(position.x) * max(abs(position.x) - 0.074, 0.0) * 0.6 * clamp(hood, 0.0, 1.0);' : '';
    s.vertexShader = (part === 'hood' ? 'varying float vScarf;\n' : '') + FAR + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\nvAt = position; ${part === 'hood' ? 'vScarf = uv.x; ' : ''}${roll}${press}`);
    // on the chest the scarf of the hood lies over the armour: there it counts as a little nearer than it is, or plates would come through
    if (part === 'hood') s.vertexShader = s.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\ngl_Position = projectionMatrix * vec4(mvPosition.xyz * (1.0 - 0.016 * smoothstep(1.63, 1.59, position.y) / length(mvPosition.xyz)), 1.0);');
    s.fragmentShader = (part === 'hood' ? 'varying float vScarf;\n' : '') + FAR + s.fragmentShader.replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\nfloat far = ${part === 'hood' ? 'vScarf > 0.5 ? 0.35 * clamp((1.72 - vAt.y) / 0.4, 0.0, 1.0) : ' : ''}farOn(vAt); if (${HEAD[part].cut}) discard;`)
      .replace('#include <map_fragment>', `#include <map_fragment>\n${shade}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${edge}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${deep && 'roughnessFactor = mix(roughnessFactor, 0.85, close * clamp(cowl, 0.0, 1.0));'}`)
      .replace('#include <opaque_fragment>', `${inside}${deep}\n#include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'head ' + part;
}
/** Draws his undersuit in under the armour of a suit (`close`), which fills his outline; not his hands and soles, which are bare. */
function tuck(m, come) {
  m.onBeforeCompile = (s) => {
    s.uniforms.close = come.close;
    s.vertexShader = `uniform float close;\n${s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed -= objectNormal * 0.0065 * close * max(smoothstep(1.03, 1.07, position.y), smoothstep(0.24, 0.20, abs(position.x))) * smoothstep(0.02, 0.06, position.y) * smoothstep(1.62, 1.58, position.y);')}`;
  };
  m.customProgramCacheKey = () => 'tucked';
}
const CURL = [['fingers', 1], ['tips', 1.35]];
// the left thumb: where it points at rest, and in a fist, across the folded fingers
const THUMB = [new THREE.Vector3(-0.26, -0.78, 0.57).normalize(), new THREE.Vector3(-0.56, -0.75, -0.37).normalize()];

/** The body, tied to the joint groups of buildSuit() in model.js. The geometry and pictures are shared, the materials are not. */
export async function loadHero(path) {
  const { scene } = await load(path);
  scene.updateMatrixWorld(true);
  const sources = [], at = {};
  let order = null, knuckles = null;
  scene.traverse((o) => {
    if (o.isSkinnedMesh) { sources.push(o); order ||= o.skeleton.bones.map((b) => b.name); }
    if (o.isBone) at[o.name] = o.getWorldPosition(new THREE.Vector3());
    if (o.userData.knucklesL) knuckles = o.userData;
  });

  const materials = new Map(), meshes = [], fingers = {};
  const come = { close: { value: 0 }, clothRim: { value: new THREE.Color(0) }, seam: { value: new THREE.Color(0.1, 0.5, 1.6) }, hood: { value: 0 }, helmet: { value: 0 }, cowl: { value: 0 } }, on = { hood: 0, helmet: 0, cowl: 0 };
  let wears = 'bare', light = false, skeleton = null, home = null, visor = false, slim = false, own = false, ghost = null, haste = 1;
  const show = () => {
    for (const m of meshes) {
      m.visible = LIGHT.test(m.name) === (light && m.userData.twin) && !(visor && m.userData.part === 'helmet') && !(slim && m.userData.part === 'plates') && !(own && m.userData.part === 'cowl' && !m.userData.suit) && (HEAD[m.userData.part]?.shows(on.hood, on.helmet, on.cowl) ?? true);
    }
  };
  const puts = (name) => name === wears || (wears === 'stealth hood' && name !== 'hood');
  const step = (most) => {
    for (const name in on) {
      const to = +puts(name);
      on[name] += Math.max(-most, Math.min(most, to - on[name]));
      come[name].value = 1.2 * (on[name] + THREE.MathUtils.smoothstep(on[name], 0, 1)) / 2 - 0.01; // well past 1, for the roll of the cloth
    }
    show();
  };
  const vertex = new THREE.Vector3();
  /** Ties the pieces of a .suit file to his skeleton. */
  const hang = (joints, groups, material) => {
    const to = joints.map((name) => order.indexOf(name));
    for (const { kind, light: twin, geometry } of groups) {
      if (!geometry.userData.sorted) { const a = geometry.attributes.skinIndex.array; for (let i = 0; i < a.length; i += 4) a[i] = to[a[i]]; geometry.userData.sorted = true; }
      const m = new THREE.SkinnedMesh(geometry, material(kind));
      m.name = `suit ${kind}${twin ? '_light' : ''}`;
      Object.assign(m.userData, { part: kind.endsWith('cloth') ? 'cowl' : kind.startsWith('helm') ? 'visor' : 'suit', twin: true, suit: true });
      m.frustumCulled = false;
      m.receiveShadow = true;
      m.bind(skeleton, new THREE.Matrix4());
      home.add(m);
      meshes.push(m);
      own ||= kind.endsWith('cloth'); // a hood of its own, in place of his wide one
    }
  };

  return {
    at,
    /** `joints`: the group for every joint but the fingers, all unrotated. */
    bind(joints, body) {
      const group = { ...joints };
      for (const n of ['L', 'R']) {
        for (const [name, parent] of [['fingers', 'hand'], ['tips', 'fingers'], ['thumb', 'hand']]) {
          const g = (group[name + n] = new THREE.Group());
          g.position.copy(at[name + n]).sub(at[parent + n]);
          group[parent + n].add(g);
        }
        fingers[n] = { axis: new THREE.Vector3(...knuckles['knuckles' + n]), side: n === 'L' ? -1 : 1, parts: CURL.map(([name, k]) => [group[name + n], k]), thumb: group['thumb' + n],
          over: new THREE.Quaternion().setFromUnitVectors(...THUMB.map((v) => v.clone().multiply({ x: n === 'L' ? 1 : -1, y: 1, z: 1 }))) };
      }
      home = body; skeleton = new THREE.Skeleton(order.map((name) => group[name]), order.map((name) => new THREE.Matrix4().makeTranslation(at[name].clone().negate())));
      const names = new Set(sources.map((o) => o.name));
      for (const o of sources) {
        const part = o.name.replace(LIGHT, ''), key = HEAD[part] ? part : o.material;
        if (!materials.has(key)) {
          materials.set(key, o.material.clone());
          if (o.material.name.startsWith('armour')) materials.get(key).metalness = 0.5; // pure metal is black wherever it has nothing to mirror
          if (o.material.name === 'armour') materials.get(key).roughness = 1.35; // the black between the plates is satin
          if (part.startsWith('skin')) { // light and shade are in his picture already, so half of it shows whatever the lamps do; the tint is measured on the reference
            const m = materials.get(key);
            m.color.setRGB(0.5, 0.58, 0.7); m.emissiveMap = m.map; m.emissive.setRGB(0.55, 0.66, 0.8);
          }
          if (part.startsWith('hair')) materials.get(key).color.setScalar(0.8); // as deep as on his sheet
          if (part === 'hood') materials.get(key).color.setRGB(0.027, 0.0175, 0.0125); // dark brown cloth
          if (HEAD[part]) draw(materials.get(key), part, come); else if (/^armour(_legs)?$/.test(o.material.name)) tuck(materials.get(key), come);
        }
        const m = new THREE.SkinnedMesh(o.geometry, materials.get(key));
        m.name = o.name;
        m.userData.part = part;
        m.userData.twin = LIGHT.test(o.name) || names.has(o.name + '_light');
        m.frustumCulled = false; // its own bounds are those of a man standing still
        m.receiveShadow = true;
        m.bind(skeleton, new THREE.Matrix4());
        body.add(m);
        meshes.push(m);
      }
      show();
    },
    /** Calls fn(joint, point) with every point, seen from the joint that pulls it most. */
    points(fn) {
      for (const m of meshes) {
        if (m.userData.suit || LIGHT.test(m.name) || /^(hood|hairHood|helmet|cowl)/.test(m.name)) continue;
        const { position, skinIndex, skinWeight } = m.geometry.attributes;
        for (let i = 0; i < position.count; i++) {
          let most = 0;
          for (let c = 1; c < 4; c++) if (skinWeight.getComponent(i, c) > skinWeight.getComponent(i, most)) most = c;
          const name = order[skinIndex.getComponent(i, most)];
          fn(name, vertex.fromBufferAttribute(position, i).sub(at[name]));
        }
      }
    },
    /** 0 an open hand, 1 a fist. */
    curl(n, amount) {
      const f = fingers[n];
      for (const [g, k] of f.parts) g.quaternion.setFromAxisAngle(f.axis, f.side * k * amount * 1.7);
      f.thumb.quaternion.identity().slerp(f.over, amount);
    },
    /** 'bare', 'hood', 'helmet' or 'stealth hood': put on, or taken off, in the time that follows; or at once. */
    head(name, now, quick = 1) { wears = name; haste = quick; if (now) step(1); },
    tick(dt) { if (Object.keys(on).some((name) => on[name] !== +puts(name))) step(dt * haste / DRAW); },
    /** A wide hood of its own in place of the one in his file: the cloth of Shadow's, cut for Vikrant (tools/vikrant/suits/cloak.mjs). */
    drape({ joints, groups }) {
      const m = new THREE.MeshPhysicalMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.92, specularIntensity: 0.2 }); // as matte as the cloth in his file
      m.name = 'cloth own'; draw(m, 'cowl', come); materials.set('own cowl', m);
      hang(joints, groups, () => m);
      show();
    },
    /** Puts the pieces of an unlocked suit on him (plates.js). Returns their materials. */
    wear({ joints, groups, sleek }, glow, dials, { calm = 1, rim = 1, deep = 1, frost = 0 } = {}) {
      come.seam.value.set(glow).multiplyScalar(1.5); // the edge of the helmet as it closes
      slim = sleek; come.close.value = +!!sleek; // in place of his silver plates, and sunk into his outline: see tuck()
      const set = plateMaterials(glow, { ...dials, uCalm: { value: sleek ? calm : 0 }, uRim: { value: rim }, uDeep: { value: sleek ? deep : 0 }, uFrost: { value: frost } }, (m, part = 'visor') => draw(m, part, come));
      hang(joints, groups, set.get);
      visor = !sleek && groups.some(({ kind }) => kind.startsWith('helm')); // on his own helmet the fitted suits only put horns, ice or a crown
      set.all().forEach((m, i) => materials.set(`suit ${i}`, m));
      show();
      return set.all().filter((m) => m.name.startsWith('armour'));
    },
    /** Gives the cloth of the wide hood a colour. */
    cloth(color, glow) { come.clothRim.value.set(glow).multiplyScalar(0.11); for (const [part, m] of materials) if (part === 'cowl') m.color.set(color); },
    /** Out of sight but for a rim of light, or back. */
    ghost(on, glow) {
      if (on && !ghost) ghost = ghostMaterial(glow);
      for (const m of meshes) { m.userData.real ||= m.material; m.material = on ? ghost : m.userData.real; }
      return ghost;
    },
    dressing: (suit, audio) => createDressing(suit, meshes, audio),
    /** Has the suit come out of its own element from now on (born.js). */
    cradle: (id, glow) => cradle(id, meshes, glow),
    birth: (suit, born, audio) => createBirth(suit, born, audio),
    light(on) { if (on !== light) { light = on; show(); } },
    get triangles() { return meshes.reduce((n, m) => n + (m.visible ? m.geometry.index.count / 3 : 0), 0); },
    armour: () => [...materials.values()].filter((m) => m.name.startsWith('armour')),
    dispose() { materials.forEach((m) => m.dispose()); ghost?.dispose(); meshes[0]?.skeleton.dispose(); },
  };
}
