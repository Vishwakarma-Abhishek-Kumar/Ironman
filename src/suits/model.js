import * as THREE from 'three';
import { loadTex } from '../world/assets.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { glowColor, lerp } from '../core/util.js';

// ------------------------------------------------------------------
// Shared geometry helpers (cached; never disposed per-suit)
// ------------------------------------------------------------------
const cache = new Map();
const shared = new Set();
function cached(key, make) {
  if (!cache.has(key)) { const g = make(); cache.set(key, g); shared.add(g); }
  return cache.get(key);
}
const k3 = (...a) => a.map((v) => (typeof v === 'number' ? v.toFixed(3) : v)).join('|');

function rb(w, h, d, r = 0.03) {
  return cached('rb' + k3(w, h, d, r), () => new RoundedBoxGeometry(w, h, d, 4, Math.max(0.002, Math.min(r, Math.min(w, h, d) / 2 - 0.002))));
}
function sphere(r = 1, ws = 28, hs = 20) { return cached('sp' + k3(r, ws, hs), () => new THREE.SphereGeometry(r, ws, hs)); }
function cyl(rt, rb_, h, s = 20) { return cached('cy' + k3(rt, rb_, h, s), () => new THREE.CylinderGeometry(rt, rb_, h, s)); }
function torus(r, t, rs = 10, ts = 40) { return cached('to' + k3(r, t, rs, ts), () => new THREE.TorusGeometry(r, t, rs, ts)); }

/**
 * Armour shell lofted through cross-sections [y, halfWidth, halfDepth, zOffset?].
 * The cross-section is a superellipse (n=2 round, n>3 boxy). Repeating a ring makes a hard edge.
 */
function loft(rings, n = 2.8, seg = 36) {
  return cached('lf' + n + rings.map((r) => k3(...r)).join(';'), () => {
    const R = rings.slice().sort((p, q) => p[0] - q[0]); // bottom -> top (stable for repeated rings)
    const pos = [], uv = [], idx = [];
    const e = 2 / n;
    R.forEach(([y, a, b, z = 0]) => {
      for (let i = 0; i <= seg; i++) {
        const t = (i / seg) * Math.PI * 2;
        const c = Math.cos(t), s = Math.sin(t);
        pos.push(Math.sign(s) * Math.abs(s) ** e * a, y, z + Math.sign(c) * Math.abs(c) ** e * b);
        uv.push(i / seg, y * 3);
      }
    });
    const row = seg + 1;
    for (let r = 0; r < R.length - 1; r++) {
      for (let i = 0; i < seg; i++) {
        const k = r * row + i;
        idx.push(k, k + 1, k + row, k + 1, k + row + 1, k + row);
      }
    }
    for (const end of [0, R.length - 1]) { // caps (own vertices so the rim stays crisp)
      const [y, , , z = 0] = R[end];
      const centre = pos.length / 3;
      pos.push(0, y, z); uv.push(0.5, 0.5);
      for (let i = 0; i <= seg; i++) {
        const k = (end * row + i) * 3;
        pos.push(pos[k], pos[k + 1], pos[k + 2]); uv.push(i / seg, 0);
      }
      for (let i = 0; i < seg; i++) {
        const k = centre + 1 + i;
        if (end === 0) idx.push(centre, k + 1, k); else idx.push(centre, k, k + 1);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  });
}

/** A tapered muscle-shaped armour segment hanging from y=0 to y=-len. */
function limb(r0, r1, len, bulge = 0.12, bulgeAt = 0.35) {
  const ring = (t, k = 1) => {
    const r = (lerp(r0, r1, t) + bulge * r0 * Math.exp(-Math.pow((t - bulgeAt) / 0.28, 2))) * k;
    return [-t * len, r, r * 1.04];
  };
  const rings = [ring(-0.04, 0.72), ring(0.02, 0.98), ring(0.02, 0.98)];
  for (let i = 1; i < 9; i++) rings.push(ring(i / 9));
  // recessed seam and a raised cuff at the lower end
  rings.push(ring(0.86), ring(0.86), ring(0.87, 0.88), ring(0.89, 0.88), ring(0.9, 1.08), ring(0.9, 1.08), ring(1.0, 1.02), ring(1.0, 1.02), ring(1.04, 0.7));
  return loft(rings, 2.7, 28);
}

// ------------------------------------------------------------------
// Procedural panel-line bump texture (seams, vents, rivets)
// ------------------------------------------------------------------
let panelTex = null;
function getPanelTexture() {
  if (panelTex) return panelTex;
  const S = 512;
  const c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d');
  g.fillStyle = '#808080'; g.fillRect(0, 0, S, S);
  let seed = 11;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const split = (x, y, w, h, depth) => {
    if (depth > 4 || (depth > 1 && rnd() < 0.25) || w < 40 || h < 40) {
      g.strokeStyle = '#3a3a3a'; g.lineWidth = 2.2;
      g.strokeRect(x + 1, y + 1, w - 2, h - 2);
      g.strokeStyle = '#a8a8a8'; g.lineWidth = 1;
      g.beginPath(); g.moveTo(x + 3, y + h - 3); g.lineTo(x + 3, y + 3); g.lineTo(x + w - 3, y + 3); g.stroke();
      if (rnd() < 0.3) for (let i = 0; i < 4; i++) { g.fillStyle = '#5a5a5a'; g.fillRect(x + 8 + i * 7, y + h - 12, 4, 6); }
      if (rnd() < 0.35) { g.fillStyle = '#606060'; for (const [px, py] of [[x + 6, y + 6], [x + w - 6, y + 6], [x + 6, y + h - 6], [x + w - 6, y + h - 6]]) { g.beginPath(); g.arc(px, py, 1.8, 0, Math.PI * 2); g.fill(); } }
      return;
    }
    if (w > h ? rnd() < 0.75 : rnd() < 0.25) { const s = w * (0.3 + rnd() * 0.4); split(x, y, s, h, depth + 1); split(x + s, y, w - s, h, depth + 1); }
    else { const s = h * (0.3 + rnd() * 0.4); split(x, y, w, s, depth + 1); split(x, y + s, w, h - s, depth + 1); }
  };
  split(0, 0, S, S, 0);
  panelTex = new THREE.CanvasTexture(c);
  panelTex.wrapS = panelTex.wrapT = THREE.RepeatWrapping;
  panelTex.repeat.set(2, 2);
  panelTex.anisotropy = 8;
  return panelTex;
}

function flameGeo(r, len) {
  return cached('fl' + k3(r, len), () => {
    const g = new THREE.ConeGeometry(r, len, 16, 1, true);
    g.rotateX(Math.PI);
    g.translate(0, -len / 2, 0);
    return g;
  });
}

// ------------------------------------------------------------------
/**
 * Builds a procedural armored suit. Model faces +Z; feet near y = -1,
 * helmet top near y = +1 (before the per-suit scale).
 */
export function buildSuit(def) {
  const B = def.build.bulk;
  const C = def.colors;
  const bump = getPanelTexture();
  const mats = {
    primary: new THREE.MeshPhysicalMaterial({ color: C.primary, metalness: 0.78, roughness: 0.62, roughnessMap: loadTex('metal_plate_rough_1k'), clearcoat: 1, clearcoatRoughness: 0.07, bumpMap: bump, bumpScale: 1.4 }),
    secondary: new THREE.MeshPhysicalMaterial({ color: new THREE.Color(C.secondary).multiplyScalar(0.62), metalness: 0.82, roughness: 0.92, roughnessMap: loadTex('metal_plate_rough_1k'), clearcoat: 0.3, clearcoatRoughness: 0.35, bumpMap: bump, bumpScale: 1.0 }),
    trim: new THREE.MeshStandardMaterial({ color: C.trim, metalness: 0.85, roughness: 0.7, roughnessMap: loadTex('metal_plate_rough_1k'), bumpMap: bump, bumpScale: 0.8 }),
    under: new THREE.MeshStandardMaterial({ color: new THREE.Color(C.trim).lerp(new THREE.Color(0x202328), 0.5), metalness: 0.35, roughness: 0.75 }),
    glow: new THREE.MeshBasicMaterial({ color: glowColor(C.glow, 1.8) }),
    lens: new THREE.MeshPhysicalMaterial({ color: 0x050608, metalness: 0.2, roughness: 0.05, clearcoat: 1, emissive: new THREE.Color(C.glow), emissiveIntensity: 0.35 }),
    flame: new THREE.MeshBasicMaterial({ color: glowColor(C.glow, 1.6), transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
    flameCore: new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffffff).multiplyScalar(2.2), transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false }),
  };

  const root = new THREE.Group();
  const bank = new THREE.Group();
  const body = new THREE.Group();
  root.add(bank); bank.add(body);

  const add = (geo, mat, parent, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.scale.set(sx, sy, sz);
    m.castShadow = mat !== mats.glow && mat !== mats.flame;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  };
  const ex = def.build.extras;

  // ---------------- Pelvis ----------------
  const hips = new THREE.Group(); body.add(hips);
  add(sphere(1), mats.under, hips, 0, -0.01, 0, 0.16 * B, 0.1, 0.12 * B);
  add(rb(0.12 * B, 0.11, 0.05, 0.02), mats.primary, hips, 0, -0.04, 0.105 * B);               // codpiece
  add(torus(0.155, 0.03, 10, 40), mats.secondary, hips, 0, 0.06, 0, B, 1, 0.78 * B).rotation.x = Math.PI / 2; // belt
  for (const s of [-1, 1]) add(rb(0.07, 0.1, 0.12 * B, 0.02), mats.primary, hips, s * 0.15 * B, -0.03, 0).rotation.z = s * 0.25; // hip plates
  add(rb(0.05, 0.03, 0.02, 0.008), mats.glow, hips, 0, 0.06, 0.125 * B);                       // belt buckle light

  // ---------------- Torso ----------------
  const torso = new THREE.Group(); torso.position.y = 0.08; body.add(torso);
  add(limb(0.135, 0.15, 0.24, 0.0, 0.5), mats.under, torso, 0, 0.24, 0, B, 1, 0.72 * B);        // waist / undersuit
  for (let r = 0; r < 3; r++) for (const s of [-1, 1]) {
    add(rb(0.075 * B, 0.05, 0.035, 0.012), mats.primary, torso, s * 0.042 * B, 0.05 + r * 0.06, 0.098 * B - r * 0.002);
  }
  for (const s of [-1, 1]) add(rb(0.04, 0.17, 0.11 * B, 0.015), mats.secondary, torso, s * 0.135 * B, 0.12, 0.0).rotation.z = s * -0.12; // obliques
  add(loft([[-0.15, 0.135, 0.1], [-0.15, 0.135, 0.1], [-0.07, 0.185, 0.132], [0.04, 0.255, 0.158], [0.12, 0.268, 0.15], [0.17, 0.228, 0.118], [0.17, 0.228, 0.118], [0.2, 0.1, 0.075]], 3.2), mats.primary, torso, 0, 0.37, -0.008, B, 1, B);   // chest shell
  for (const s of [-1, 1]) {
    const pec = add(loft([[-0.075, 0.062, 0.022], [-0.075, 0.062, 0.022], [-0.02, 0.098, 0.038], [0.055, 0.105, 0.032], [0.082, 0.085, 0.016]], 3.6), mats.primary, torso, s * 0.1 * B, 0.405, 0.125 * B, B, 1, 1);
    pec.rotation.z = s * 0.2; pec.rotation.y = s * 0.3;
    add(rb(0.05, 0.2, 0.13 * B, 0.02), mats.secondary, torso, s * 0.215 * B, 0.33, 0.0).rotation.z = s * 0.28; // lats
  }
  add(rb(0.06 * B, 0.2, 0.05, 0.02), mats.secondary, torso, 0, 0.34, 0.135 * B);                  // sternum
  if (ex.includes('plates')) {
    add(loft([[-0.09, 0.265, 0.165], [-0.09, 0.265, 0.165], [0.03, 0.292, 0.176], [0.1, 0.25, 0.13]], 3.4), mats.secondary, torso, 0, 0.43, 0.008, B, 1, B);
  }

  // power core
  let coreGeo;
  if (def.build.core === 'tri') coreGeo = cached('coreTri', () => { const g = new THREE.CylinderGeometry(0.07, 0.07, 0.02, 3); g.rotateX(Math.PI / 2); g.rotateZ(Math.PI / 2); return g; });
  else if (def.build.core === 'bar') coreGeo = rb(0.15, 0.03, 0.02, 0.008);
  else coreGeo = cached('coreCirc', () => { const g = new THREE.CylinderGeometry(0.052, 0.052, 0.02, 32); g.rotateX(Math.PI / 2); return g; });
  add(coreGeo, mats.glow, torso, 0, 0.405, 0.163 * B);
  const coreRing = add(torus(def.build.core === 'bar' ? 0.1 : 0.066, 0.012, 8, 40), mats.secondary, torso, 0, 0.405, 0.16 * B);
  if (def.build.core === 'bar') coreRing.scale.set(1, 0.3, 1);

  // collar & traps
  add(torus(0.085, 0.028, 10, 32), mats.trim, torso, 0, 0.56, 0.0, B, 1, 0.9 * B).rotation.x = Math.PI / 2;
  for (const s of [-1, 1]) add(sphere(1), mats.primary, torso, s * 0.13 * B, 0.52, -0.02, 0.09 * B, 0.05, 0.08 * B);

  // ---------------- Head ----------------
  const head = new THREE.Group(); head.position.set(0, 0.7, 0.012); torso.add(head);
  add(cyl(0.05, 0.06, 0.12, 16), mats.under, head, 0, -0.07, -0.01);
  const hType = def.build.helmet;
  const domeS = hType === 'bucket' ? [1.12, 1.0, 1.08] : hType === 'angular' ? [0.96, 1.02, 1.08] : [0.93, 1.08, 1.05];
  add(loft([[-0.082, 0.062, 0.072], [-0.05, 0.092, 0.105], [0.01, 0.11, 0.12], [0.07, 0.112, 0.122], [0.115, 0.092, 0.104], [0.142, 0.056, 0.068], [0.154, 0.008, 0.012]], 2.4), mats.primary, head, 0, 0.012, -0.008, ...domeS);
  // faceplate: a flatter shell sitting proud of the dome
  add(loft([[-0.095, 0.032, 0.026, 0], [-0.095, 0.032, 0.026, 0], [-0.052, 0.07, 0.044, 0.004], [0.012, 0.087, 0.052, 0.004], [0.066, 0.08, 0.046, 0], [0.066, 0.08, 0.046, 0], [0.098, 0.046, 0.022, -0.006]], 3.1), mats.secondary, head, 0, 0.012, 0.071);
  add(rb(0.12, 0.055, 0.075, 0.025), mats.secondary, head, 0, -0.072, 0.045);                 // jaw
  add(rb(0.05, 0.012, 0.01, 0.004), mats.trim, head, 0, -0.06, 0.084);                        // mouth vent
  for (const s of [-1, 1]) {
    const eye = add(rb(0.05, 0.016, 0.012, 0.005), mats.glow, head, s * 0.036, 0.022, 0.127);
    eye.rotation.z = s * -0.16; eye.rotation.y = s * 0.28;
    add(cyl(0.036, 0.036, 0.022, 20), mats.trim, head, s * 0.108 * domeS[0], 0.01, 0).rotation.z = Math.PI / 2; // ear discs
    add(rb(0.02, 0.07, 0.07, 0.008), mats.primary, head, s * 0.085, -0.045, 0.03).rotation.y = s * -0.35;    // cheeks
  }
  if (hType === 'crest') {
    add(rb(0.026, 0.05, 0.22, 0.012), mats.secondary, head, 0, 0.145, -0.01);
    for (const s of [-1, 1]) add(rb(0.016, 0.09, 0.1, 0.006), mats.primary, head, s * 0.115, 0.07, -0.05).rotation.z = s * 0.4;
  } else if (hType === 'angular') {
    add(rb(0.16, 0.03, 0.06, 0.01), mats.primary, head, 0, 0.06, 0.09);                      // brow
    add(rb(0.04, 0.03, 0.2, 0.01), mats.secondary, head, 0, 0.14, -0.01);
  } else if (hType === 'bucket') {
    add(rb(0.2, 0.03, 0.03, 0.01), mats.glow, head, 0, 0.022, 0.127);                        // visor band
    add(rb(0.24, 0.05, 0.22, 0.02), mats.trim, head, 0, -0.06, -0.01);
  }

  // ---------------- Arms ----------------
  const arms = [], palms = [], flames = [];
  for (const side of [-1, 1]) {
    const sh = new THREE.Group(); sh.position.set(side * 0.29 * B, 0.49, -0.01); torso.add(sh);
    // pauldron: layered shell
    const cap = add(loft([[-0.085, 0.074, 0.088], [-0.085, 0.074, 0.088], [-0.02, 0.098, 0.112], [0.045, 0.09, 0.104], [0.085, 0.052, 0.066], [0.095, 0.01, 0.016]], 3), mats.primary, sh, side * 0.022, 0.03, 0, B, 1, B);
    cap.rotation.z = side * -0.3;
    const pl = add(loft([[0, 0.075, 0.098], [0, 0.075, 0.098], [0.025, 0.068, 0.09], [0.038, 0.03, 0.05]], 3.4), mats.secondary, sh, side * 0.045, 0.075, 0, B, 1, B); pl.rotation.z = side * -0.42;
    add(sphere(0.06 * B, 16, 12), mats.under, sh, 0, -0.03, 0);
    if (ex.includes('rivets')) for (let i = 0; i < 3; i++) add(sphere(0.012, 8, 6), mats.trim, sh, side * (0.06 + i * 0.02), 0.08 - i * 0.02, 0.09);
    add(limb(0.058 * B, 0.048 * B, 0.22, 0.14, 0.3), mats.primary, sh, 0, -0.05, 0);          // upper arm
    add(rb(0.035, 0.13, 0.08 * B, 0.012), mats.secondary, sh, side * 0.055 * B, -0.15, 0);     // outer bicep plate
    if ((side === 1 && ex.includes('cannon')) || (side === -1 && ex.includes('cannon2'))) {
      const can = new THREE.Group(); can.position.set(side * 0.02, 0.16, -0.03); sh.add(can);
      add(rb(0.08, 0.06, 0.11, 0.02), mats.trim, can);
      add(cyl(0.022, 0.028, 0.22, 14), mats.secondary, can, 0, 0.01, 0.11).rotation.x = Math.PI / 2;
      add(cyl(0.016, 0.016, 0.01, 14), mats.glow, can, 0, 0.01, 0.222).rotation.x = Math.PI / 2;
    }
    const el = new THREE.Group(); el.position.y = -0.31; sh.add(el);
    add(sphere(0.042 * B, 16, 12), mats.under, el);
    add(limb(0.046 * B, 0.04 * B, 0.23, 0.32, 0.55), mats.primary, el, 0, -0.03, 0, 1, 1, 0.95);  // gauntlet
    add(torus(0.05 * B, 0.012, 8, 28), mats.secondary, el, 0, -0.07, 0).rotation.x = Math.PI / 2;
    add(rb(0.03, 0.12, 0.055 * B, 0.01), mats.secondary, el, side * 0.045 * B, -0.15, 0);
    add(rb(0.02, 0.05, 0.01, 0.004), mats.glow, el, side * 0.056 * B, -0.15, 0.02);            // gauntlet light

    // hand: fingers point along local -Y; palm faces local -Z
    const hand = new THREE.Group(); hand.position.y = -0.285; el.add(hand);
    add(rb(0.07 * B, 0.075, 0.03 * B, 0.012), mats.trim, hand, 0, -0.035, 0);
    add(rb(0.072 * B, 0.06, 0.01, 0.005), mats.primary, hand, 0, -0.03, 0.016 * B);            // back of hand plate
    for (let f = 0; f < 4; f++) {
      const fx = (f - 1.5) * 0.017 * B;
      const fg = add(rb(0.014, 0.05, 0.016, 0.006), mats.trim, hand, fx, -0.094, -0.004);
      fg.rotation.x = -0.35;
    }
    add(rb(0.016, 0.045, 0.016, 0.006), mats.trim, hand, side * 0.04 * B, -0.03, -0.012).rotation.z = side * 0.6;
    const palm = add(cached('palmDisc', () => new THREE.CircleGeometry(0.019, 18)), mats.glow, hand, 0, -0.035, -0.0165 * B - 0.001);
    palm.rotation.y = Math.PI;
    const fl = new THREE.Mesh(flameGeo(0.03, 0.34), mats.flame); fl.position.set(0, -0.035, -0.02 * B); fl.rotation.x = Math.PI / 2; hand.add(fl);
    fl.add(new THREE.Mesh(flameGeo(0.012, 0.18), mats.flameCore));
    const muzzle = new THREE.Object3D(); muzzle.position.set(0, -0.035, -0.04); hand.add(muzzle);
    arms.push({ side, sh, el, hand });
    palms.push(muzzle);
    flames.push({ mesh: fl, kind: 'hand' });
  }

  // ---------------- Legs ----------------
  const legs = [];
  for (const side of [-1, 1]) {
    const hip = new THREE.Group(); hip.position.set(side * 0.095 * B, -0.07, 0); body.add(hip);
    add(sphere(0.07 * B, 16, 12), mats.under, hip);
    add(limb(0.082 * B, 0.06 * B, 0.38, 0.12, 0.25), mats.primary, hip, 0, -0.02, 0, 1, 1, 1.08);   // thigh
    add(rb(0.05, 0.22, 0.03, 0.012), mats.secondary, hip, side * 0.03 * B, -0.2, 0.072 * B).rotation.y = side * 0.3;
    if (ex.includes('plates')) add(rb(0.03, 0.24, 0.13 * B, 0.012), mats.secondary, hip, side * 0.085 * B, -0.18, 0);
    const knee = new THREE.Group(); knee.position.y = -0.43; hip.add(knee);
    add(sphere(0.052 * B, 16, 12), mats.under, knee);
    add(sphere(1), mats.secondary, knee, 0, 0.005, 0.045 * B, 0.045 * B, 0.055, 0.03);           // kneecap
    add(limb(0.058 * B, 0.042 * B, 0.36, 0.2, 0.28), mats.primary, knee, 0, -0.03, -0.006, 1, 1, 1.12); // shin + calf
    add(rb(0.06 * B, 0.24, 0.025, 0.012), mats.secondary, knee, 0, -0.18, 0.058 * B);             // shin guard
    const ankle = new THREE.Group(); ankle.position.y = -0.39; knee.add(ankle);
    add(rb(0.1 * B, 0.075, 0.19 * B, 0.03), mats.trim, ankle, 0, -0.04, 0.03);
    add(rb(0.092 * B, 0.05, 0.08 * B, 0.022), mats.primary, ankle, 0, -0.03, 0.095 * B);          // toe cap
    add(rb(0.09 * B, 0.06, 0.05, 0.02), mats.secondary, ankle, 0, -0.02, -0.05);                  // heel
    add(torus(0.044 * B, 0.01, 8, 24), mats.secondary, ankle, 0, -0.002, 0).rotation.x = Math.PI / 2;
    const ring = add(cached('soleDisc', () => new THREE.CircleGeometry(0.038, 18)), mats.glow, ankle, 0, -0.079, -0.005);
    ring.rotation.x = Math.PI / 2;
    const fl = new THREE.Mesh(flameGeo(0.05, 0.6), mats.flame); fl.position.set(0, -0.082, -0.005); ankle.add(fl);
    fl.add(new THREE.Mesh(flameGeo(0.02, 0.32), mats.flameCore));
    legs.push({ side, hip, knee, ankle });
    flames.push({ mesh: fl, kind: 'boot' });
  }

  // ---------------- Back ----------------
  const back = new THREE.Group(); back.position.set(0, 0.38, -0.15 * B); torso.add(back);
  add(rb(0.26 * B, 0.26, 0.08, 0.03), mats.trim, back);
  for (const s of [-1, 1]) {
    add(rb(0.07, 0.15, 0.05, 0.02), mats.secondary, back, s * 0.08 * B, 0.01, -0.03);
    add(rb(0.04, 0.11, 0.012, 0.004), mats.glow, back, s * 0.08 * B, 0.0, -0.058);
  }
  const bType = def.build.back;
  if (bType === 'wings') {
    for (const s of [-1, 1]) {
      const w = new THREE.Group(); w.position.set(s * 0.1, 0.06, -0.04); back.add(w);
      w.rotation.z = s * -0.38;
      const p1 = add(rb(0.5, 0.022, 0.14, 0.01), mats.primary, w, s * 0.25, 0, 0); p1.rotation.y = s * 0.18;
      const p2 = add(rb(0.36, 0.018, 0.1, 0.008), mats.secondary, w, s * 0.2, -0.03, -0.03); p2.rotation.y = s * 0.3;
      add(rb(0.42, 0.01, 0.01, 0.003), mats.glow, w, s * 0.26, 0.012, 0.07).rotation.y = s * 0.18;
    }
  } else if (bType === 'fins') {
    for (const s of [-1, 1]) add(rb(0.022, 0.32, 0.11, 0.008), mats.primary, back, s * 0.1, 0.1, -0.07).rotation.z = s * -0.28;
  } else if (bType === 'tanks') {
    for (const s of [-1, 1]) {
      add(cyl(0.058, 0.058, 0.28, 20), mats.secondary, back, s * 0.085, 0, -0.08);
      add(sphere(0.058, 16, 10), mats.secondary, back, s * 0.085, 0.14, -0.08);
    }
  } else {
    add(rb(0.2 * B, 0.1, 0.06, 0.02), mats.primary, back, 0, 0.1, -0.05);
  }

  root.scale.setScalar(def.build.scale);

  const api = {
    root, bank, body, palms, mats, def, fly: 0,
    /** fly: 0 hover → 1 flight; thrust 0..1; boost 0..1 */
    animate(t, dt, fly, thrust, boost, strafe = 0, walk = null) {
      api.fly = fly;
      const g = walk ? walk.ground : 0;          // 0 airborne → 1 on foot
      const st = walk ? walk.stride : 0;          // 0 standing → 1 full stride
      const ph = walk ? walk.phase : 0;
      const runK = walk && walk.run ? 1.35 : 1;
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
      torso.rotation.x = (Math.cos(ph * 2) * 0.02 * st + Math.sin(t * 1.5) * 0.012 * (1 - st)) * g;
      for (const a of arms) {
        const s = a.side;
        const p = ph + (s > 0 ? Math.PI : 0);          // same phase as the leg on this side
        const swing = Math.sin(p) * (0.34 + run * 0.45) * st; // so the arm moves opposite to it
        const airZ = lerp(s * 0.26 + s * strafe * 0.05, s * 0.12, fly);
        const airX = lerp(-0.06 + Math.sin(t * 1.7 + s) * 0.03, 0.4, fly);
        a.sh.rotation.z = lerp(airZ, s * 0.07, g);
        a.sh.rotation.x = lerp(airX, swing + Math.sin(t * 1.3 + s) * 0.02, g);
        a.el.rotation.x = lerp(lerp(-0.32, 0.02, fly), lerp(-0.2 - Math.max(0, -swing) * 0.7, -1.35 + swing * 0.3, run * st), g);
        a.el.rotation.z = lerp(lerp(s * 0.05, 0, fly), 0, g);
        a.el.rotation.y = lerp(lerp(s * -0.25, 0, fly), s * -0.1, g);
        a.hand.rotation.x = lerp(lerp(-1.25, -1.45, fly), -0.15, g);
      }
      for (const l of legs) {
        const s = l.side;
        const p = ph + (s > 0 ? Math.PI : 0);
        const airHipX = lerp(-0.1 + Math.sin(t * 2.2 + s * 0.6) * 0.04 + (s > 0 ? -0.06 : 0.02), 0.06, fly);
        const airKnee = lerp(s > 0 ? 0.28 : 0.16, 0.08, fly);
        const walkHip = (-Math.sin(p) * (0.42 + run * 0.32) - run * 0.12) * st;
        // big bend while the leg swings through, a small one as it takes the weight
        const walkKnee = 0.05 + (Math.max(0, Math.cos(p + 0.25)) ** 2 * (1.05 + run * 0.7) + Math.max(0, Math.cos(p - 2.1)) ** 4 * (0.18 + run * 0.3)) * st;
        // foot stays near flat, rolling heel-first and pushing off with the toe
        const walkFoot = -(walkHip + walkKnee) * 0.8 + (Math.max(0, Math.cos(p - 4.5)) ** 4 * 0.55 - Math.max(0, Math.cos(p - 1.6)) ** 6 * 0.25) * st;
        l.hip.rotation.x = lerp(airHipX, walkHip, g);
        l.hip.rotation.z = lerp(lerp(s * 0.06, s * 0.015, fly), s * 0.01, g);
        l.knee.rotation.x = lerp(airKnee, walkKnee, g);
        l.ankle.rotation.x = lerp(lerp(0.2, 0.45, fly), walkFoot, g);
      }
      for (const f of flames) {
        const flick = 0.85 + Math.random() * 0.3;
        const len = f.kind === 'hand' ? (0.3 + thrust * 0.6) * (1 - fly * 0.4) + boost * 0.6 : 0.4 + thrust * 1.1 + boost * 1.8;
        f.mesh.scale.set(1 + boost * 0.3, Math.max(0.05, len * flick), 1 + boost * 0.3);
      }
      mats.flame.opacity = 0.45 + thrust * 0.25 + boost * 0.2;
    },
    setFlamesVisible(v) { for (const f of flames) f.mesh.visible = v; },
    dispose() {
      root.traverse((o) => { if (o.geometry && !shared.has(o.geometry)) o.geometry.dispose(); });
      Object.values(mats).forEach((m) => m.dispose());
    },
  };
  return api;
}
