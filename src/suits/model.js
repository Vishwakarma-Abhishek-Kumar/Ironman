import * as THREE from 'three';
import { glowColor, lerp } from '../core/util.js';
import { loadHero } from './hero.js';
import { humanGait } from './gait.js';

// The joint groups below are the skeleton that walking, flying and firing drive; hero.js ties the body to them.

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

/**
 * The armoured suit that walks and flies. Faces +Z. The origin is at the hips,
 * 0.98 x build.scale above the soles. The body arrives once its file has loaded.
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

  let hero = null, human = null, wears = 'bare', dead = false;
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
  /** Puts every joint in its place. Returns [group, parent] by the name of the joint. */
  function setJoints(at, floor) {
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
    return bones;
  }
  function attachHero(loaded) {
    hero = loaded;
    const bones = setJoints(hero.at, 0);
    hero.bind(Object.fromEntries(Object.entries(bones).map(([name, [g]]) => [name, g])), body);
    const feet = { footL: [], footR: [] };
    hero.points((name, p) => { if (feet[name] && p.y + hero.at[name].y < 0.03) feet[name].push(p.clone()); });
    for (const l of legs) {
      soles.push([l.ankle, feet['foot' + l.n].filter((_, i) => i % 6 === 0)]);
      l.boot.position.y = -hero.at['foot' + l.n].y;
    }
    hero.head(wears, true);
    for (const n of ['L', 'R']) hero.curl(n, 0.95);
  }

  const api = {
    root, bank, body, palms, mats, def, fly: 0,
    joints: { arms, legs, torso, head, hips }, // for moves that pose the suit, after animate()
    ready: loadHero(def.hero).then((loaded) => { if (dead) loaded.dispose(); else attachHero(loaded); })
      .catch((err) => console.error('Armour failed to load', def.id, err)),
    /** fly: 0 hover → 1 flight; thrust 0..1; boost 0..1 */
    animate(t, dt, fly, thrust, boost, strafe = 0, walk = null) {
      api.fly = fly;
      const g = walk ? walk.ground : 0;          // 0 airborne → 1 on foot
      const st = walk ? walk.stride : 0;         // 0 standing → 1 full stride
      const ph = walk ? walk.phase : 0;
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
        const walkKnee = 0.05 + (Math.max(0, Math.cos(p + 0.25)) ** 2 * (0.85 + run * 0.9) + Math.max(0, Math.cos(p - 2.1)) ** 4 * (0.18 + run * 0.3)) * st;
        // foot stays near flat, rolling heel-first and pushing off with the toe
        const walkFoot = -(walkHip + walkKnee) * 0.8 + (Math.max(0, Math.cos(p - 4.5)) ** 4 * 0.55 - Math.max(0, Math.cos(p - 1.6)) ** 6 * 0.25) * st;
        l.hip.rotation.x = lerp(airHipX, walkHip, g);
        l.hip.rotation.z = lerp(lerp(s * 0.06, s * 0.015, fly), s * 0.01, g);
        l.knee.rotation.x = lerp(airKnee, walkKnee, g);
        l.ankle.rotation.x = lerp(lerp(0.2, 0.45, fly), walkFoot, g);
        l.ankle.rotation.y = s * 0.1 * g; // toes turned out a little, as people stand
      }
      hero?.tick(dt);
      if (hero) (human ||= humanGait({ arms, legs, torso, head, hips }, body))(t, dt, { g, st, ph, running: run, fly, strafe });
      standOnSoles(g);
      for (const f of flames) {
        const flick = 0.85 + Math.random() * 0.3;
        const len = f.kind === 'hand' ? (0.3 + thrust * 0.6) * (1 - fly * 0.4) + boost * 0.6 : 0.4 + thrust * 1.1 + boost * 1.8;
        f.mesh.scale.set(1 + boost * 0.3, Math.max(0.05, len * flick), 1 + boost * 0.3);
      }
      mats.flame.opacity = 0.45 + thrust * 0.25 + boost * 0.2;
    },
    /** Fewer triangles, where that does not show: asked for in every frame, with whether it may. */
    light(on) { hero?.light(on); },
    /** Closes a hand (0 the left, 1 the right), where the fingers move: 0 open, 1 a fist. */
    grip(i, amount) { hero?.curl(arms[i].n, amount); },
    /** What Vikrant has on his head: 'bare', 'hood', 'helmet' or 'stealth hood'. */
    setHead(name) { wears = name; hero?.head(name); },
    /** Vikrant's suit-up, once he is ready(). */
    dressing: (audio) => hero.dressing(api, audio),
    setFlamesVisible(v) { for (const f of flames) f.mesh.visible = v; },
    /** Gives the armour its own reflections, so its metal takes them instead of the sky's. */
    reflect(env, intensity) { // his metal only: not his skin, nor his clothes
      for (const m of hero?.armour() || []) { m.envMap = env; m.envMapIntensity = intensity * 0.6; m.needsUpdate = true; }
    },
    /**
     * In play one texel of the sun's shadow map is about 16 cm, so the armour's hundreds of
     * thousands of triangles add nothing to its shadow. One solid per joint casts it instead.
     */
    castWithStandIns() {
      if (dead) return;
      root.traverse((o) => { if (o.isMesh) o.castShadow = false; });
      const joints = [hips, torso, head, ...arms.flatMap((a) => [a.sh, a.el]), ...legs.flatMap((l) => [l.hip, l.knee, l.ankle])];
      const box = new THREE.Box3(), part = new THREE.Box3(), limbs = new Map();
      if (hero) {
        const named = { hips, chest: torso, head };
        for (const a of arms) { named['upperArm' + a.n] = a.sh; named['foreArm' + a.n] = a.el; }
        for (const l of legs) { named['thigh' + l.n] = l.hip; named['shin' + l.n] = l.knee; named['foot' + l.n] = l.ankle; }
        for (const name in named) limbs.set(named[name], new THREE.Box3());
        hero.points((name, p) => limbs.get(named[name])?.expandByPoint(p));
      }
      for (const joint of joints) {
        box.makeEmpty();
        if (hero) box.copy(limbs.get(joint));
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
      hero?.dispose();
      Object.values(mats).forEach((m) => m.dispose());
    },
  };
  return api;
}
