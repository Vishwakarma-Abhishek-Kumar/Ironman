import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { glowColor } from '../core/util.js';
import { matrix } from './districts.js';

// Architecture assembled from a small kit of instanced parts: podiums, setbacks, round and
// octagonal towers, cornices, crowns, rooftop plant, shopfronts and chimneys. Every part is a
// handful of triangles, so thousands of different buildings cost little more than plain boxes.

const colors = (list) => list.map((c) => new THREE.Color(c));
const TRIM = colors([0xd8d3c8, 0xb9b4aa, 0x6f747c, 0x3f434a, 0xc9b79c]);
const AWNING = colors([0xb8342b, 0x1f5f8b, 0x2f7a52, 0xd9962a, 0x5b3a78, 0x20242b]);
const SIGN = colors([0x3fe0ff, 0xff5fa8, 0xffc24a, 0x7dff9a, 0xff6b4a, 0xffffff]).map((c) => glowColor(c.getHex(), 1.3));
const COPPER = colors([0x3f7f6f, 0x7a4a34, 0x4a5568, 0xa8894f]);

const unit = () => new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
const prism = (sides) => new THREE.CylinderGeometry(0.5, 0.5, 1, sides).translate(0, 0.5, 0);

/** Parts that are solid building, always drawn; `near` parts are only worth drawing close by. */
export function makeKit(windowMaterial) {
  const std = (extra) => new THREE.MeshStandardMaterial({ roughness: 0.8, ...extra });
  const trim = std();
  const metal = std({ color: 0x8d949d, metalness: 0.65, roughness: 0.45 });
  const tank = mergeGeometries([
    new THREE.CylinderGeometry(0.5, 0.5, 0.7, 10).translate(0, 0.65, 0),
    new THREE.ConeGeometry(0.56, 0.3, 10).translate(0, 1.15, 0),
    ...[[-1, -1], [-1, 1], [1, -1], [1, 1]].map(([x, z]) => new THREE.CylinderGeometry(0.04, 0.04, 0.32, 4).translate(x * 0.3, 0.16, z * 0.3)),
  ]);
  // a plant unit: casing with two fan housings on top
  const plant = mergeGeometries([
    new THREE.BoxGeometry(1, 0.7, 1).translate(0, 0.35, 0),
    new THREE.CylinderGeometry(0.2, 0.2, 0.3, 8).translate(-0.24, 0.85, 0),
    new THREE.CylinderGeometry(0.2, 0.2, 0.3, 8).translate(0.24, 0.85, 0),
  ]);
  return {
    body: { geometry: unit(), material: windowMaterial, shadow: true },
    round: { geometry: prism(20), material: windowMaterial, shadow: true },
    octagon: { geometry: prism(8).rotateY(Math.PI / 8), material: windowMaterial, shadow: true },
    cap: { geometry: unit(), material: trim },
    roundCap: { geometry: prism(20), material: trim },
    fin: { geometry: unit(), material: trim, to: 900 },
    crown: { geometry: new THREE.ConeGeometry(Math.SQRT1_2, 1, 4).rotateY(Math.PI / 4).translate(0, 0.5, 0), material: std({ metalness: 0.45, roughness: 0.4, flatShading: true }) },
    mast: { geometry: new THREE.CylinderGeometry(0.15, 0.5, 1, 5).translate(0, 0.5, 0), material: metal, to: 1400 },
    tank: { geometry: tank, material: std({ color: 0x8a6a4a }), to: 450 },
    plant: { geometry: plant, material: metal, to: 450 },
    awning: { geometry: new THREE.BoxGeometry(1, 0.16, 1).rotateX(0.22), material: trim, to: 320 },
    sign: { geometry: new THREE.BoxGeometry(1, 1, 1), material: new THREE.MeshBasicMaterial(), to: 420 },
    door: { geometry: unit(), material: std({ color: 0x2a2018 }), to: 260 },
  };
}

/** Collects parts by kind. `solid(x, z, w, d, y0, y1)` registers collision. */
export class Sink {
  constructor(solid) {
    this.solid = solid;
    this.parts = {};
  }

  add(kind, x, y, z, w, h, d, color, yaw = 0) {
    (this.parts[kind] ??= []).push({ x, z, matrix: matrix(x, y, z, w, h, d, yaw), color });
  }
}

/** Awnings, lit signs and a door along the sides of a ground floor. */
function shopfront(sink, rng, x, z, w, d) {
  const pick = (list) => list[Math.floor(rng() * list.length)];
  for (const [nx, nz] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) {
    if (rng() < 0.35) continue;
    const across = nz ? w : d, out = (nz ? d : w) / 2;
    const yaw = Math.atan2(nx, nz);
    const at = (along, off) => [x + nx * (out + off) + nz * along, z + nz * (out + off) - nx * along];
    const span = across * (0.3 + rng() * 0.4), shift = (rng() - 0.5) * (across - span) * 0.8;
    const [ax, az] = at(shift, 0.65);
    sink.add('awning', ax, 3.3, az, span, 1, 1.4, pick(AWNING), yaw);
    const [sx, sz] = at(shift, 0.12);
    sink.add('sign', sx, 4.3, sz, span * 0.7, 0.8, 0.2, pick(SIGN), yaw);
    const [dx, dz] = at(shift - span * 0.2, 0.06);
    sink.add('door', dx, 0, dz, 1.8, 2.8, 0.15, undefined, yaw);
  }
}

/** Tanks, plant units and a stair head scattered on a flat roof. */
function rooftop(sink, rng, x, y, z, w, d, trim) {
  if (w < 9 || d < 9) return;
  const spot = () => [x + (rng() - 0.5) * (w - 6), z + (rng() - 0.5) * (d - 6)];
  if (rng() < 0.7) { const [px, pz] = spot(); sink.add('cap', px, y, pz, 4, 3.2, 3.4, trim); }
  if (rng() < 0.4) { const [px, pz] = spot(); sink.add('tank', px, y, pz, 3.4, 3.6, 3.4); }
  const units = 1 + Math.floor(rng() * 4);
  for (let i = 0; i < units; i++) {
    const [px, pz] = spot();
    sink.add('plant', px, y, pz, 1.8 + rng() * 1.6, 1.4 + rng(), 1.6 + rng() * 1.4, undefined, rng() < 0.5 ? 0 : Math.PI / 2);
  }
}

/** A parapet: a band a little wider than the walls, so the roof has an edge and casts a line of shade. */
function cornice(sink, x, y, z, w, d, color) {
  sink.add('cap', x, y - 0.5, z, w + 0.9, 1.3, d + 0.9, color);
}

/**
 * One city building. Returns its roof: { x, y, z, w, d, flat } where flat means there is room
 * to land on top (and put a helipad).
 */
export function building(sink, rng, x, z, w, d, h, color) {
  const pick = (list) => list[Math.floor(rng() * list.length)];
  const trim = pick(TRIM);
  const block = (kind, bw, bd, y0, bh, hit = 1) => {
    sink.add(kind, x, y0, z, bw, bh, bd, color);
    sink.solid(x, z, bw * hit, bd * hit, y0, y0 + bh);
  };
  const tall = h > 55;
  const roll = rng();
  let top = h, tw = w, td = d, flat = true;

  if (tall && roll < 0.16) {
    // round or eight-sided tower on a square podium
    const kind = rng() < 0.55 ? 'round' : 'octagon';
    const base = 9 + rng() * 8, r = Math.min(w, d) * 0.94;
    block('body', w, d, 0, base);
    cornice(sink, x, base, z, w, d, trim);
    block(kind, r, r, base, h - base, 0.84);
    for (let y = base + 14; y < h - 6; y += 16 + rng() * 6) sink.add('roundCap', x, y, z, r + 0.7, 0.6, r + 0.7, trim);
    sink.add('roundCap', x, h, z, r * 0.8, 3, r * 0.8, trim);
    sink.add('mast', x, h + 3, z, 1.4, 8 + rng() * 18, 1.4);
    top = h + 3; tw = td = r * 0.7; flat = false;
  } else if (tall && roll < 0.55) {
    // stepped tower: two or three setbacks
    const steps = h > 120 ? 3 : 2;
    let y = 0;
    for (let i = 0; i < steps; i++) {
      const part = i === steps - 1 ? h - y : h * (steps === 3 ? [0.5, 0.3][i] : 0.62);
      block('body', tw, td, y, part);
      y += part;
      cornice(sink, x, y, z, tw, td, trim);
      if (i < steps - 1) { rooftop(sink, rng, x, y, z, tw, td, trim); tw *= 0.68 + rng() * 0.12; td *= 0.68 + rng() * 0.12; }
    }
    if (rng() < 0.45) {
      const peak = 8 + rng() * 16;
      sink.add('crown', x, h + 0.8, z, tw * 0.8, peak, td * 0.8, pick(COPPER));
      sink.solid(x, z, tw * 0.45, td * 0.45, h, h + peak * 0.7);
      sink.add('mast', x, h + peak, z, 0.8, 6 + rng() * 10, 0.8);
      top = h + peak * 0.7; flat = false;
    }
  } else {
    // slab block, sometimes with vertical fins or a heavier base
    block('body', w, d, 0, h);
    cornice(sink, x, h, z, w, d, trim);
    if (rng() < 0.45) cornice(sink, x, 5.2, z, w, d, trim);
    if (h > 34 && rng() < 0.5) {
      const bays = 2 + Math.floor(rng() * 3);
      for (let i = 0; i <= bays; i++) {
        const t = i / bays - 0.5;
        for (const s of [-1, 1]) {
          sink.add('fin', x + t * (w - 0.8), 5, z + s * (d / 2 + 0.3), 0.8, h - 5, 0.7, trim);
          sink.add('fin', x + s * (w / 2 + 0.3), 5, z + t * (d - 0.8), 0.7, h - 5, 0.8, trim);
        }
      }
    }
  }
  if (flat) rooftop(sink, rng, x, top + 0.8, z, tw, td, trim);
  shopfront(sink, rng, x, z, w, d);
  return { x, y: top, z, w: tw, d: td, flat };
}

/** A low house with a pitched roof, chimneys and, often, a shop below. */
export function house(sink, rng, x, z, w, d, h, color, tile) {
  const peak = 3.5 + rng() * 4.5;
  sink.add('body', x, 0, z, w, h, d, color);
  sink.add('cap', x, h - 0.25, z, w + 0.7, 0.55, d + 0.7, TRIM[0]);
  sink.add('crown', x, h + 0.3, z, w * 1.06, peak, d * 1.06, tile);
  sink.solid(x, z, w, d, 0, h);
  sink.solid(x, z, w / 2, d / 2, h, h + peak * 0.7);
  for (let i = 0; i < 2; i++) {
    if (rng() < 0.4) continue;
    sink.add('fin', x + (rng() - 0.5) * w * 0.55, h, z + (rng() - 0.5) * d * 0.55, 1.1, peak * 0.85, 1.1, TRIM[3]);
  }
  if (rng() < 0.55) shopfront(sink, rng, x, z, w, d);
}
