import * as THREE from 'three';
import { glowColor, lerp } from '../core/util.js';
import { loadRig } from '../armour/three/armour';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { lightSuit } from './lighter.js';

// The armour plates come from the ironman-suits models. They hang on the joint groups below,
// so walking, flying and firing are driven by one skeleton for every suit.

function flameGeo(r, len) {
  const g = new THREE.ConeGeometry(r, len, 16, 5, true);
  g.rotateX(Math.PI);
  g.translate(0, -len / 2, 0);
  // bright at the nozzle and gone by the tip: under additive blending black is clear
  const p = g.attributes.position, shade = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) shade.fill((1 - THREE.MathUtils.clamp(-p.getY(i) / len, 0, 1)) ** 1.6, i * 3, i * 3 + 3);
  g.setAttribute('color', new THREE.BufferAttribute(shade, 3));
  return g;
}
const handFlame = flameGeo(0.03, 0.34), handCore = flameGeo(0.012, 0.18), bootFlame = flameGeo(0.05, 0.6), bootCore = flameGeo(0.02, 0.32);

const SIDES = [[1, 'L'], [-1, 'R']];

// seen only by the sun: draws nothing on screen, but casts into the shadow map
const standInGeo = new THREE.CylinderGeometry(0.5, 0.5, 1, 8);
const standInMat = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });

// ---- the mechanical frame inside the plates: ribbed sleeves, pistons and ball joints ----------
const Y = new THREE.Vector3(0, 1, 0);
const sleeveGeo = new THREE.LatheGeometry(Array.from({ length: 55 }, (_, i) => new THREE.Vector2(0.93 + 0.07 * Math.cos((i / 6) * Math.PI * 2), i / 54)), 20);
const rodGeo = new THREE.CylinderGeometry(1, 1, 1, 10).translate(0, 0.5, 0);
const ballGeo = new THREE.SphereGeometry(1, 20, 14);

/** Dark metal and steel, drawn as if slightly deeper than they are so they never poke through a plate. */
function frameMaterial(color, roughness, depth) {
  const m = new THREE.MeshStandardMaterial({ color, roughness, metalness: 0.75 });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
      vec4 deep = projectionMatrix * (mvPosition - vec4(0., 0., ${depth.toFixed(3)}, 0.));
      gl_Position.z = deep.z / deep.w * gl_Position.w;`);
  };
  m.customProgramCacheKey = () => 'frame' + depth.toFixed(3);
  return m;
}

function piece(parent, geo, mat, position) {
  const m = new THREE.Mesh(geo, mat);
  m.name = 'frame';
  m.position.copy(position);
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

/** A sleeve from a to b, both in the parent's space. */
function sleeve(parent, mat, a, b, radius, geo = sleeveGeo) {
  const d = b.clone().sub(a), length = d.length();
  if (length < 1e-3) return;
  const m = piece(parent, geo, mat, a);
  m.quaternion.setFromUnitVectors(Y, d.divideScalar(length));
  m.scale.set(radius, length, radius);
}

const ball = (parent, mat, at, radius) => piece(parent, ballGeo, mat, at).scale.setScalar(radius);

/** How much room there is between a joint's axis and the inside of its plates. */
function room(group, end, size) {
  const axis = end.clone(), length = axis.length(), v = new THREE.Vector3(), near = [];
  axis.divideScalar(length || 1);
  for (const mesh of group.children) {
    const a = mesh.geometry?.attributes.position;
    if (!a) continue;
    mesh.updateMatrix();
    for (let i = 0; i < a.count; i += 9) {
      v.fromBufferAttribute(a, i).applyMatrix4(mesh.matrix);
      const t = v.dot(axis);
      if (t > length * 0.15 && t < length * 0.85) near.push(v.addScaledVector(axis, -t).length());
    }
  }
  near.sort((x, y) => x - y);
  return THREE.MathUtils.clamp((near[Math.floor(near.length * 0.03)] ?? 0.05 * size) * 0.95, 0.038 * size, 0.075 * size);
}

/** Where each joint sits, in armour space. Normal suits use the model's own joints. */
function joints(rig, giant) {
  rig.root.updateMatrixWorld(true);
  const box = {}, v = new THREE.Vector3();
  for (const p of rig.parts) {
    const b = p.meta.bone, a = p.mesh.geometry.attributes.position;
    box[b] ??= new THREE.Box3();
    for (let i = 0; i < a.count; i += 3) box[b].expandByPoint(v.fromBufferAttribute(a, i).applyMatrix4(p.mesh.matrixWorld));
  }
  const at = {};
  for (const name in rig.bones) at[name] = rig.bones[name][0].getWorldPosition(new THREE.Vector3());
  if (giant) {
    // a suit far bigger than its wearer turns around points read off its own plates
    const mid = (b, y, z = 0.5) => {
      const o = box[b], c = o.getCenter(new THREE.Vector3());
      return c.setY(o.min.y + (o.max.y - o.min.y) * y).setZ(o.min.z + (o.max.z - o.min.z) * z);
    };
    for (const [s, n] of SIDES) {
      if (box['upperArm' + n]) {
        const p = mid('upperArm' + n, 0.62);
        p.x = s * (Math.min(Math.abs(box['upperArm' + n].min.x), Math.abs(box['upperArm' + n].max.x)) + 0.1);
        at['upperArm' + n] = p;
      }
      if (box['foreArm' + n]) {
        at['foreArm' + n] = mid('foreArm' + n, 0.9);
        at['hand' + n] = mid('foreArm' + n, 0.1); // the fists are part of the forearm: fire from there
      }
      if (box['thigh' + n]) at['thigh' + n] = mid('thigh' + n, 0.88);
      if (box['shin' + n]) at['shin' + n] = mid('shin' + n, 0.82, 0.4);
      if (box['foot' + n]) at['foot' + n] = mid('foot' + n, 0.75, 0.35);
    }
    if (box.head) at.head = mid('head', 0.1);
    if (box.chest) at.chest = mid('chest', 0.12);
  }
  const floor = Math.min(...Object.values(box).map((b) => b.min.y));
  return { at, floor };
}

/** A plain float copy of a mesh's geometry, placed where the mesh sits in its group. */
function baked(mesh) {
  mesh.updateMatrix();
  const source = mesh.geometry, order = source.index, corners = order ? order.count : source.attributes.position.count;
  const geometry = new THREE.BufferGeometry();
  const flip = mesh.matrix.determinant() < 0; // a mirrored plate needs its triangles wound the other way
  for (const name in source.attributes) {
    const from = source.attributes[name], array = new Float32Array(from.count * from.itemSize);
    for (let i = 0; i < from.count; i++) for (let c = 0; c < from.itemSize; c++) array[i * from.itemSize + c] = from.getComponent(i, c);
    geometry.setAttribute(name, new THREE.BufferAttribute(array, from.itemSize));
  }
  // triangles go on sharing their corners: told apart, there would be five times as many to work out in every frame
  const index = new Uint32Array(corners);
  for (let i = 0; i < corners; i++) {
    const at = flip ? i - (i % 3) + [0, 2, 1][i % 3] : i;
    index[i] = order ? order.getX(at) : at;
  }
  geometry.setIndex(new THREE.BufferAttribute(index, 1));
  return geometry.applyMatrix4(mesh.matrix);
}

/**
 * Joins the plates on one joint that share a material, so a suit costs a few dozen draw calls
 * instead of a few hundred. Returns the new geometries, which the caller owns.
 */
function weld(group, keep) {
  const sets = new Map();
  for (const mesh of group.children) {
    if (!mesh.isMesh || mesh.children.length || Array.isArray(mesh.material) || !keep(mesh)) continue;
    const key = `${mesh.material.uuid} ${mesh.name === 'frame'} ${Object.keys(mesh.geometry.attributes).sort()}`;
    if (!sets.has(key)) sets.set(key, []);
    sets.get(key).push(mesh);
  }
  const made = [];
  for (const meshes of sets.values()) {
    if (meshes.length < 2) continue;
    const parts = meshes.map(baked), geometry = mergeGeometries(parts);
    parts.forEach((g) => g.dispose());
    if (!geometry) continue;
    const first = meshes[0], joined = new THREE.Mesh(geometry, first.material);
    joined.name = first.name === 'frame' ? 'frame' : '';
    joined.castShadow = first.castShadow;
    joined.receiveShadow = first.receiveShadow;
    meshes.forEach((m) => group.remove(m));
    group.add(joined);
    made.push(geometry);
  }
  return made;
}

/**
 * The armoured suit that walks and flies. Faces +Z. The origin is at the hips,
 * 0.98 x build.scale above the soles. Plates arrive once their files have loaded.
 */
export function buildSuit(def) {
  const glow = def.colors.glow;
  const mats = {
    flame: new THREE.MeshBasicMaterial({ color: glowColor(glow, 1.6), vertexColors: true, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
    flameCore: new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffffff).multiplyScalar(1.6), vertexColors: true, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false }),
  };
  const group = (parent) => { const g = new THREE.Group(); parent.add(g); return g; };

  const root = new THREE.Group();
  const bank = group(root);
  const body = group(bank);
  const hips = group(body);
  const torso = group(body);
  const head = group(torso);

  const arms = [], legs = [], palms = [], flames = [];
  const flame = (geo, core, parent, kind) => {
    const f = new THREE.Mesh(geo, mats.flame);
    f.add(new THREE.Mesh(core, mats.flameCore));
    parent.add(f);
    flames.push({ mesh: f, kind });
    return f;
  };
  for (const [side, n] of SIDES) {
    const sh = group(torso), el = group(sh), hand = group(el);
    const fl = flame(handFlame, handCore, hand, 'hand');
    fl.position.set(0, -0.1, 0); // the jet leaves along the forearm: down when hovering, back in flight
    const muzzle = group(hand); muzzle.position.set(0, -0.07, -0.06);
    arms.push({ side, n, sh, el, hand, muzzle, jet: fl });
    palms.push(muzzle);
    const hip = group(body), knee = group(hip), ankle = group(knee);
    const boot = flame(bootFlame, bootCore, ankle, 'boot');
    boot.position.set(0, -0.09, 0);
    legs.push({ side, n, hip, knee, ankle, boot });
  }

  let rig = null, dead = false, fewer = null;
  const welded = []; // geometry this suit built for itself
  const soles = []; // points under the feet that must stay above the floor
  const point = new THREE.Vector3(), inRoot = new THREE.Matrix4();
  function standOnSoles(ground) {
    if (!soles.length || ground <= 0) return;
    root.updateWorldMatrix(true, false);
    let low = Infinity;
    for (const [ankle, points] of soles) {
      ankle.updateWorldMatrix(true, false);
      inRoot.copy(root.matrixWorld).invert().multiply(ankle.matrixWorld);
      for (const p of points) low = Math.min(low, point.copy(p).applyMatrix4(inRoot).y);
    }
    body.position.y += Math.max(0, -0.98 * def.build.scale - low) * ground;
  }
  function attach(loaded) {
    rig = loaded;
    const giant = def.armour.giant;
    const { at, floor } = joints(rig, giant);
    // origin of this skeleton, in armour space
    const origin = new THREE.Vector3(0, floor + 0.98 * def.build.scale, 0);
    const bones = { hips: [hips, body], chest: [torso, body], head: [head, torso] };
    for (const a of arms) {
      bones['upperArm' + a.n] = [a.sh, torso]; bones['foreArm' + a.n] = [a.el, a.sh]; bones['hand' + a.n] = [a.hand, a.el];
    }
    for (const l of legs) {
      bones['thigh' + l.n] = [l.hip, body]; bones['shin' + l.n] = [l.knee, l.hip]; bones['foot' + l.n] = [l.ankle, l.knee];
    }
    const world = { body: origin };
    const nameOf = new Map([[body, 'body']]);
    for (const name in bones) {
      const [g, parent] = bones[name];
      nameOf.set(g, name);
      world[name] = at[name];
      g.position.copy(at[name]).sub(world[nameOf.get(parent)]);
    }
    // Each plate keeps its place relative to its own joint. Limb plates also keep the lean they were
    // modelled with, which follows the line to the next joint: straighten() then turns plates and
    // joints by the same amount, so they stay together. Feet take their bone's level frame instead.
    // only the Hulkbuster has a belly region; this skeleton moves it with the hips
    const region = (b) => (b === 'belly' ? 'hips' : b);
    const meshes = rig.parts.map((p) => [p.mesh, region(p.meta.bone), rig.bones[region(p.meta.bone)][0]]);
    rig.root.updateMatrixWorld(true);
    const offset = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3();
    const placed = meshes.map(([mesh, bone, node]) => {
      if (!giant && !bone.startsWith('foot')) {
        node.getWorldPosition(v);
        return [mesh, bone, mesh.matrixWorld.clone().premultiply(offset.makeTranslation(-v.x, -v.y, -v.z))];
      }
      // only a giant suit turns around a point other than the model's own joint
      node.getWorldPosition(v).sub(giant ? at[bone] : node.getWorldPosition(new THREE.Vector3()));
      v.applyQuaternion(node.getWorldQuaternion(q).invert());
      const local = node.matrixWorld.clone().invert().multiply(mesh.matrixWorld);
      return [mesh, bone, local.premultiply(offset.makeTranslation(v.x, v.y, v.z))];
    });
    for (const [mesh, bone, local] of placed) {
      local.decompose(mesh.position, mesh.quaternion, mesh.scale);
      bones[bone][0].add(mesh);
    }
    if (!giant) straighten();
    if (!giant) buildFrame(def.build.scale); // the Hulkbuster has its own machinery and no gaps to fill
    const solid = (mesh) => mesh.material !== mats.flame && mesh.material !== mats.flameCore;
    const groups = [hips, torso, head, body, ...arms.flatMap((a) => [a.sh, a.el, a.hand]), ...legs.flatMap((l) => [l.hip, l.knee, l.ankle])];
    for (const g of groups) welded.push(...weld(g, solid));
    // the underside of each foot, to keep it on top of the floor whatever pose the leg is in
    for (const l of legs) {
      l.ankle.updateWorldMatrix(true, true);
      const toAnkle = l.ankle.matrixWorld.clone().invert(), points = [];
      for (const mesh of l.ankle.children) {
        const a = mesh.geometry?.attributes.position;
        if (!a || mesh.name === 'frame' || mesh.material === mats.flame) continue;
        const m = toAnkle.clone().multiply(mesh.matrixWorld);
        const order = welded.includes(mesh.geometry) ? mesh.geometry.index : null; // corner by corner
        for (let i = 0; i < (order || a).count; i += 6) points.push(new THREE.Vector3().fromBufferAttribute(a, order ? order.getX(i) : i).applyMatrix4(m));
      }
      const lowest = points.reduce((y, p) => Math.min(y, p.y), Infinity);
      soles.push([l.ankle, points.filter((p) => p.y < lowest + 0.09 * def.build.scale)]);
    }
    // palm and boot jets follow the size of the suit
    const k = def.build.scale;
    for (const arm of arms) { arm.muzzle.position.multiplyScalar(k); arm.jet.position.multiplyScalar(k); }
    for (const l of legs) l.boot.position.y = floor - at['foot' + l.n].y;
  }

  /**
   * The models are sculpted with arms and legs spread apart. Swing each limb in (plates and all)
   * so that the feet stand under the hips and the arms hang by the sides, as a person's do.
   */
  function straighten() {
    const z = new THREE.Vector3(0, 0, 1), turn = new THREE.Quaternion();
    // keeps `spread` radians of the original angle between a joint and the next one down
    const swing = (joint, next, side, spread) => {
      const p = next.position;
      turn.setFromAxisAngle(z, side * spread - Math.atan2(p.x, -p.y));
      for (const mesh of joint.children) {
        if (!mesh.isMesh) continue;
        mesh.position.applyQuaternion(turn);
        mesh.quaternion.premultiply(turn);
      }
      for (const child of joint.children) if (child.isGroup) child.position.applyQuaternion(turn);
      return turn.clone();
    };
    const drop = (l) => l.knee.position.y + l.ankle.position.y;
    const before = drop(legs[0]);
    for (const l of legs) {
      swing(l.hip, l.knee, l.side, 0.075);
      swing(l.knee, l.ankle, l.side, 0.045); // feet about shoulder width; each keeps its own level sole
    }
    // straighter legs reach lower: raise the body by as much, so the soles stay on the ground
    for (const g of [hips, torso, ...legs.map((l) => l.hip)]) g.position.y += before - drop(legs[0]);
    for (const a of arms) {
      swing(a.sh, a.el, a.side, 0.17); // each joint is unrotated, so each segment swings on its own
      const lower = swing(a.el, a.hand, a.side, 0.05);
      for (const mesh of a.hand.children) {
        if (!mesh.isMesh || mesh === a.jet) continue;
        mesh.position.applyQuaternion(lower);
        mesh.quaternion.premultiply(lower);
      }
    }
  }

  function buildFrame(size) {
    const dark = (mats.frame = frameMaterial('#23262c', 0.45, 0.07 * size));
    const steel = (mats.steel = frameMaterial('#8b929c', 0.3, 0.06 * size));
    const v = (x, y, z) => new THREE.Vector3(x, y, z).multiplyScalar(size);
    const zero = new THREE.Vector3();
    // radii are read from the plates before any frame piece is added to the groups
    const limbs = [];
    for (const a of arms) limbs.push([a.sh, a.el.position], [a.el, a.hand.position]);
    for (const l of legs) limbs.push([l.hip, l.knee.position], [l.knee, l.ankle.position]);
    const radii = limbs.map(([group, end]) => room(group, end, size));
    limbs.forEach(([group, end], i) => {
      const r = radii[i];
      sleeve(group, dark, zero, end, r);
      ball(group, dark, zero, r * 1.15);
      for (const z of [-1, 1]) {
        const off = v(0, 0, 0).setZ(z * r * 0.95);
        sleeve(group, steel, off.clone().addScaledVector(end, 0.12), off.clone().addScaledVector(end, 0.88), r * 0.16, rodGeo);
      }
    });
    for (const a of arms) {
      ball(a.hand, dark, zero, 0.036 * size);
      sleeve(a.hand, dark, zero, v(0, -0.085, 0), 0.032 * size);
      sleeve(torso, dark, a.sh.position.clone().multiply(new THREE.Vector3(0.3, 1, 1)), a.sh.position, 0.065 * size);
    }
    for (const l of legs) {
      ball(l.ankle, dark, zero, 0.045 * size);
      sleeve(body, dark, l.hip.position.clone().multiply(new THREE.Vector3(0.3, 1, 1)).add(v(0, 0.07, 0)), l.hip.position, 0.07 * size);
    }
    // spine, chest core, pelvis and neck
    sleeve(body, dark, v(0, 0, 0), torso.position, 0.1 * size);
    sleeve(torso, dark, zero, v(0, 0.3, 0), 0.105 * size);
    ball(body, dark, v(0, 0, 0), 0.105 * size);
    sleeve(torso, dark, head.position.clone().add(v(0, -0.12, 0)), head.position.clone().add(v(0, 0.08, 0)), 0.05 * size);
  }

  const api = {
    root, bank, body, palms, mats, def, fly: 0,
    joints: { arms, legs, torso, head, hips }, // for moves that pose the suit, after animate()
    ready: loadRig(def.armour).then((loaded) => { if (dead) disposeRig(loaded); else attach(loaded); })
      .catch((err) => console.error('Armour failed to load', def.id, err)),
    /** fly: 0 hover → 1 flight; thrust 0..1; boost 0..1 */
    animate(t, dt, fly, thrust, boost, strafe = 0, walk = null) {
      api.fly = fly;
      const g = walk ? walk.ground : 0;          // 0 airborne → 1 on foot
      // 0 standing → 1 full stride; a giant takes shorter steps so its long feet clear the ground
      const st = walk ? walk.stride * (def.armour.giant ? 0.6 : 1) : 0;
      const ph = walk ? walk.phase : 0;
      const bend = def.armour.giant ? 0.5 : 1;   // long heavy legs fold less
      const hoverBob = Math.sin(t * 2.2) * 0.03 * (1 - fly);
      // walking rises over the planted leg; running dips on landing
      const bob = walk && walk.run ? (Math.abs(Math.cos(ph)) * 0.07 - 0.045) * st : (Math.cos(ph * 2) * 0.024 - 0.012) * st;
      body.position.y = lerp(hoverBob, bob, g);
      const run = walk && walk.run ? 1 : 0;
      // shoulders turn against the hips, weight shifts side to side, head stays level
      const twist = Math.sin(ph) * (0.09 + run * 0.08) * st * g;
      torso.rotation.y = twist;
      hips.rotation.y = -twist * 0.8;
      head.rotation.y = -twist * 0.8;
      torso.rotation.z = Math.cos(ph) * 0.028 * st * g;
      torso.rotation.x = ((0.05 + run * 0.1 + Math.cos(ph * 2) * 0.02) * st + Math.sin(t * 1.5) * 0.012 * (1 - st)) * g;
      // hips ride over whichever foot is planted
      body.position.x = -Math.cos(ph) * 0.028 * st * (1 - run) * g;
      for (const a of arms) {
        const s = a.side;
        const p = ph + (s > 0 ? Math.PI : 0);          // same phase as the leg on this side
        const swing = Math.sin(p) * (0.34 + run * 0.45) * st; // so the arm moves opposite to it
        const airZ = lerp(s * 0.17 + s * strafe * 0.05, s * 0.07, fly);
        const airX = lerp(-0.06 + Math.sin(t * 1.7 + s) * 0.03, 0.4, fly);
        a.sh.rotation.z = lerp(airZ, s * 0.02, g);
        a.sh.rotation.x = lerp(airX, swing + Math.sin(t * 1.3 + s) * 0.02, g);
        a.el.rotation.x = lerp(lerp(-0.32, 0.02, fly), lerp(-0.3 - Math.max(0, -swing) * 0.8, -1.35 + swing * 0.3, run * st), g);
        a.el.rotation.z = lerp(lerp(s * 0.05, 0, fly), 0, g);
        a.el.rotation.y = lerp(lerp(s * -0.25, 0, fly), s * -0.1, g);
        a.hand.rotation.x = lerp(lerp(-0.25, -0.1, fly), -0.08, g);
      }
      for (const l of legs) {
        const s = l.side;
        const p = ph + (s > 0 ? Math.PI : 0);
        const airHipX = lerp(-0.1 + Math.sin(t * 2.2 + s * 0.6) * 0.04 + (s > 0 ? -0.06 : 0.02), 0.06, fly);
        const airKnee = lerp(s > 0 ? 0.28 : 0.16, 0.08, fly);
        const walkHip = (-Math.sin(p) * (0.48 + run * 0.28) - run * 0.12) * st;
        // big bend while the leg swings through, a small one as it takes the weight
        const walkKnee = 0.05 + (Math.max(0, Math.cos(p + 0.25)) ** 2 * (0.85 + run * 0.9) + Math.max(0, Math.cos(p - 2.1)) ** 4 * (0.18 + run * 0.3)) * st * bend;
        // foot stays near flat, rolling heel-first and pushing off with the toe
        const walkFoot = -(walkHip + walkKnee) * 0.8 + (Math.max(0, Math.cos(p - 4.5)) ** 4 * 0.55 - Math.max(0, Math.cos(p - 1.6)) ** 6 * 0.25) * st;
        l.hip.rotation.x = lerp(airHipX, walkHip, g);
        l.hip.rotation.z = lerp(lerp(s * 0.06, s * 0.015, fly), s * 0.01, g);
        l.knee.rotation.x = lerp(airKnee, walkKnee, g);
        l.ankle.rotation.x = lerp(lerp(0.2, 0.45, fly), walkFoot, g);
        l.ankle.rotation.y = s * 0.1 * g; // toes turned out a little, as people stand
      }
      standOnSoles(g);
      for (const f of flames) {
        const flick = 0.85 + Math.random() * 0.3;
        const len = f.kind === 'hand' ? (0.3 + thrust * 0.6) * (1 - fly * 0.4) + boost * 0.6 : 0.4 + thrust * 1.1 + boost * 1.8;
        f.mesh.scale.set(1 + boost * 0.3, Math.max(0.05, len * flick), 1 + boost * 0.3);
      }
      mats.flame.opacity = 0.45 + thrust * 0.25 + boost * 0.2;
    },
    /** Fewer triangles, where that does not show: asked for in every frame, with whether it may. */
    light(on) { if (rig && !dead && (on || fewer)) (fewer ||= lightSuit(root)).show(on); },
    get lightness() { return fewer?.counts; },
    setFlamesVisible(v) { for (const f of flames) f.mesh.visible = v; },
    /** Gives the armour its own reflections, so its metal takes them instead of the sky's. */
    reflect(env, intensity) {
      const skin = new Set(); // the wearer's materials are shared with every other suit, so leave them
      if (rig) for (const limb of Object.values(rig.wearer)) limb.traverse((o) => { if (o.isMesh) skin.add(o.material); });
      root.traverse((o) => {
        const m = o.material;
        if (!o.isMesh || !m.isMeshStandardMaterial || skin.has(m)) return;
        if (m.envMap !== env) { m.envMap = env; m.needsUpdate = true; }
        m.envMapIntensity = intensity;
      });
    },
    /**
     * In play one texel of the sun's shadow map is about 16 cm, so the armour's hundreds of
     * thousands of triangles add nothing to its shadow. One solid per joint casts it instead.
     */
    castWithStandIns() {
      if (dead) return;
      root.traverse((o) => { if (o.isMesh) o.castShadow = false; });
      const joints = [hips, torso, head, ...arms.flatMap((a) => [a.sh, a.el]), ...legs.flatMap((l) => [l.hip, l.knee, l.ankle])];
      const box = new THREE.Box3(), part = new THREE.Box3();
      for (const joint of joints) {
        box.makeEmpty();
        for (const mesh of joint.children) {
          if (!mesh.isMesh || mesh.material === mats.flame) continue;
          mesh.updateMatrix();
          if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
          box.union(part.copy(mesh.geometry.boundingBox).applyMatrix4(mesh.matrix));
        }
        if (box.isEmpty()) continue;
        const solid = new THREE.Mesh(standInGeo, standInMat);
        box.getCenter(solid.position);
        box.getSize(solid.scale);
        solid.castShadow = true;
        joint.add(solid);
      }
    },
    dispose() {
      dead = true;
      fewer?.dispose();
      if (rig) disposeRig(rig);
      welded.forEach((g) => g.dispose());
      Object.values(mats).forEach((m) => m.dispose());
    },
  };
  return api;
}

/** Materials belong to one rig; the geometry and the wearer's skin are shared and cached. */
export function disposeRig(rig) {
  const seen = new Set();
  for (const p of rig.parts) seen.add(p.mesh.material);
  seen.forEach((m) => { if (m.transparent && m.map) m.map.dispose(); m.dispose(); }); // the stencilled markings own a canvas
}
