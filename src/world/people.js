import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mulberry32 } from '../core/util.js';
import { Tiled } from './tiles.js';
import { matrix } from './districts.js';

// People going about their day: walking and shopping, jogging, walking dogs, sitting at café
// tables and on park benches, chatting in groups and crossing the road when the lights allow.
// One jointed figure is instanced for everyone; only those near the player are posed and drawn.

const _m = new THREE.Matrix4();
const _n = new THREE.Matrix4();
const _k = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _s = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
const RIGHT = new THREE.Vector3(1, 0, 0);
const _tip = new THREE.Quaternion();

const merge = (list) => mergeGeometries(list.map((g) => (g.index ? g.toNonIndexed() : g)), false);
const capsule = (r, len) => new THREE.CapsuleGeometry(r, len, 1, 6);
const colors = (list) => list.map((c) => new THREE.Color(c));

const TOPS = colors([0x2d3a55, 0x8b2e2e, 0xd8d4cb, 0x1f1f22, 0x40614a, 0xb9894c, 0x54606e, 0x6d4a72, 0x2f6d8a]);
const SPORT = colors([0xff5a36, 0x1fc8a9, 0xf2e53a, 0xe8407a, 0x3d8bff]);
const PANTS = colors([0x1c2230, 0x2a2a2c, 0x4a5a78, 0x6b5f4c, 0x3a3d42]);
const SKIN = colors([0xe8b996, 0xc68a62, 0x8d5a3b, 0xf1c9a5, 0x6b4229]);
const HAIR = colors([0x15100c, 0x3a2416, 0x6e4a24, 0x101012, 0x9a9690]);
const BAGS = colors([0xd94f3d, 0xf0ead8, 0x2f6fb0, 0x3f8f5a, 0xe3a22d]);
const DOGS = colors([0x8a5a2b, 0x2a2420, 0xd9c29a, 0xf0ece4, 0x6b4a34]);

const RANGE = 330;   // people further than this (metres) are not drawn
const HEIGHT = 120;  // nor any of them from higher up than this
const CYCLE = 26;    // the traffic lights' cycle, seconds

export class Crowd {
  /**
   * opts: { N, PITCH, ROAD, HALF, parks: [{x, z, plaza, square}], skip(x, z) }.
   * skip says which blocks have no pavement life (water, the central spire).
   */
  constructor(group, opts) {
    this.o = opts;
    this.t = 0;
    this.people = [];
    this.furniture = { chair: [], table: [], umbrella: [], bench: [] };
    this.near = []; // those close enough to the player to bump into
    this.drawn = []; // everyone in view this frame: the ones who can be hit
    this.populate(mulberry32(5));
    this.build(group);
    this.update(0, null, 0);
  }

  populate(rng) {
    const { N, PITCH, ROAD, HALF, parks, skip } = this.o;
    const block = PITCH - ROAD, edge = block / 2;
    const centre = (i) => -HALF + PITCH / 2 + i * PITCH;
    // busiest in the middle of town, where the player starts
    const near = () => Math.min(N - 1, Math.max(0, Math.floor(N / 2 + (rng() + rng() + rng() - 1.5) * N * 0.5)));
    const inPark = (x, z) => parks.some((p) => Math.abs(p.x - x) < 1 && Math.abs(p.z - z) < 1);
    const blockSpot = (wantPark = false) => {
      for (let t = 0; t < 40; t++) {
        const x = centre(near()), z = centre(near());
        if (!skip(x, z) && (!wantPark || inPark(x, z))) return [x, z];
      }
      return [centre(N / 2), centre(N / 2)];
    };
    const person = (act, props) => {
      const P = { act, phase: rng() * 6.28, scale: 0.92 + rng() * 0.14, offset: rng() * 40, dir: rng() < 0.5 ? 1 : -1, ...props };
      P.top = (act === 'jog' ? SPORT : TOPS)[Math.floor(rng() * (act === 'jog' ? SPORT.length : TOPS.length))];
      P.pants = PANTS[Math.floor(rng() * PANTS.length)];
      P.skin = SKIN[Math.floor(rng() * SKIN.length)];
      P.hair = HAIR[Math.floor(rng() * HAIR.length)];
      this.people.push(P);
      return P;
    };
    // a lap of a square path round a block
    const lap = (act, [cx, cz], half, speed, extra) => person(act, { cx, cz, half, speed, s: rng() * half * 8, ...extra });

    for (let i = 0; i < 850; i++) lap('walk', blockSpot(), edge - 1.8 - rng() * 1.2, 1.1 + rng() * 0.6);
    for (let i = 0; i < 260; i++) {
      lap('shop', blockSpot(), edge - 2.4 - rng() * 0.8, 0.9 + rng() * 0.4, { bag: BAGS[i % BAGS.length], twoBags: rng() < 0.35 });
    }
    for (let i = 0; i < 80; i++) lap('dog', blockSpot(rng() < 0.5), edge - 3, 1 + rng() * 0.4, { coat: DOGS[i % DOGS.length] });
    for (let i = 0; i < 110; i++) lap('jog', blockSpot(rng() < 0.75), edge - 7 - rng() * 2, 2.8 + rng() * 1.2);

    // café tables outside the buildings, one side of a block at a time
    const sides = [[0, 1], [1, 0], [0, -1], [-1, 0]];
    for (let i = 0; i < 130; i++) {
      const [cx, cz] = blockSpot();
      if (inPark(cx, cz)) continue;
      const [nx, nz] = sides[Math.floor(rng() * 4)];
      const along = (rng() - 0.5) * (block - 24), d = edge - 3.8;
      const x = cx + nx * d + nz * along, z = cz + nz * d - nx * along;
      this.furniture.table.push({ x, z, yaw: 0 });
      if (rng() < 0.6) this.furniture.umbrella.push({ x, z, yaw: rng() * 3, color: BAGS[i % BAGS.length] });
      for (const s of [-1, 1]) {
        const px = x + nz * s * 0.75, pz = z - nx * s * 0.75;
        const yaw = Math.atan2(x - px, z - pz); // facing across the table
        this.furniture.chair.push({ x: px, z: pz, yaw });
        if (rng() < 0.85) person('sit', { x: px, z: pz, yaw, cafe: true });
      }
    }
    // park benches facing into the green, mostly with someone on them
    for (const p of parks) {
      for (const [nx, nz] of sides) {
        if (rng() < 0.35) continue;
        const along = (rng() - 0.5) * 36, d = edge - 9;
        const x = p.x + nx * d + nz * along, z = p.z + nz * d - nx * along;
        const yaw = Math.atan2(-nx, -nz);
        this.furniture.bench.push({ x, z, yaw });
        for (const s of [-0.5, 0.5]) if (rng() < 0.65) person('sit', { x: x + Math.cos(yaw) * s, z: z - Math.sin(yaw) * s, yaw });
      }
    }
    // groups standing and talking: in the parks and on street corners
    const trees = this.o.trees || [];
    const underTree = (x, z) => trees.some(([tx, tz]) => Math.abs(tx - x) < 2.2 && Math.abs(tz - z) < 2.2);
    for (let i = 0; i < 90; i++) {
      const park = rng() < 0.45;
      const [cx, cz] = blockSpot(park);
      const corner = edge - 3.4;
      const x = park ? cx + (rng() - 0.5) * 44 : cx + (rng() < 0.5 ? -corner : corner);
      const z = park ? cz + (rng() - 0.5) * 44 : cz + (rng() < 0.5 ? -corner : corner);
      const n = 2 + Math.floor(rng() * 3), turn = rng() * 6.28;
      if (underTree(x, z)) continue;
      for (let k = 0; k < n; k++) {
        const a = turn + (k / n) * Math.PI * 2;
        person('chat', { x: x + Math.sin(a) * 0.75, z: z + Math.cos(a) * 0.75, yaw: a + Math.PI, turnTaking: k, group: n });
      }
    }
    // crossing at the zebra stripes, which lie 14 m either side of each junction
    for (let i = 0; i < 280; i++) {
      const axis = rng() < 0.5 ? 'x' : 'z'; // which way the road being crossed runs
      const line = -HALF + PITCH * Math.max(1, near()), junction = -HALF + PITCH * Math.max(1, near());
      const at = junction + (rng() < 0.5 ? -14 : 14) + (rng() - 0.5) * 2;
      if (skip(at, line) || skip(line, at)) continue;
      person('cross', { axis, line, at, speed: 1.7, lag: rng() * 2.2, side: rng() < 0.5 ? 1 : -1 });
    }
  }

  build(group) {
    const torso = merge([capsule(0.2, 0.36).scale(1.15, 1, 0.75).translate(0, 1.22, 0), capsule(0.17, 0.08).scale(1.1, 1, 0.8).translate(0, 0.95, 0)]);
    const head = merge([new THREE.SphereGeometry(0.13, 8, 6).scale(1, 1.12, 1).translate(0, 1.67, 0), new THREE.CylinderGeometry(0.055, 0.065, 0.12, 6).translate(0, 1.53, 0)]);
    const hair = new THREE.SphereGeometry(0.14, 8, 5, 0, Math.PI * 2, 0, Math.PI * 0.55).scale(1.02, 1.1, 1.08).translate(0, 1.69, -0.012);
    // limbs pivot at their top
    const thigh = capsule(0.09, 0.3).translate(0, -0.21, 0);
    const shin = merge([capsule(0.07, 0.32).translate(0, -0.21, 0), new RoundedBoxGeometry(0.15, 0.09, 0.28, 1, 0.04).translate(0, -0.44, 0.06)]);
    const upper = capsule(0.062, 0.22).translate(0, -0.15, 0);
    const fore = capsule(0.05, 0.22).translate(0, -0.14, 0);
    const bag = merge([new THREE.BoxGeometry(0.14, 0.32, 0.3).translate(0, -0.5, 0), new THREE.TorusGeometry(0.08, 0.012, 4, 10, Math.PI).rotateY(Math.PI / 2).translate(0, -0.34, 0)]);
    const dog = merge([
      capsule(0.13, 0.34).rotateX(Math.PI / 2).translate(0, 0.38, 0),
      new THREE.SphereGeometry(0.12, 8, 6).translate(0, 0.55, 0.32),
      new THREE.BoxGeometry(0.08, 0.07, 0.14).translate(0, 0.52, 0.44),
      new THREE.ConeGeometry(0.045, 0.11, 5).translate(-0.07, 0.68, 0.3),
      new THREE.ConeGeometry(0.045, 0.11, 5).translate(0.07, 0.68, 0.3),
      new THREE.CylinderGeometry(0.02, 0.035, 0.24, 5).rotateX(-0.9).translate(0, 0.52, -0.34),
      ...[[-0.08, 0.18], [0.08, 0.18], [-0.08, -0.18], [0.08, -0.18]].map(([x, z]) => new THREE.CylinderGeometry(0.035, 0.03, 0.3, 5).translate(x, 0.15, z)),
    ]);
    const leash = new THREE.BoxGeometry(0.012, 1, 0.012).translate(0, 0.5, 0);

    const count = this.people.length;
    const make = (geo, n, rough = 0.85) => {
      const m = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ roughness: rough }), n);
      m.frustumCulled = false;
      m.setColorAt(0, TOPS[0]);
      group.add(m);
      return m;
    };
    this.parts = {
      torso: make(torso, count), head: make(head, count, 0.7), hair: make(hair, count),
      thighs: make(thigh, count * 2), shins: make(shin, count * 2), arms: make(upper, count * 2), forearms: make(fore, count * 2),
      bags: make(bag, count, 0.6), dogs: make(dog, 100), leashes: make(leash, 100),
    };
    this.parts.torso.castShadow = this.parts.thighs.castShadow = this.parts.shins.castShadow = this.parts.dogs.castShadow = true;

    // street furniture for the people who sit
    const std = (extra) => new THREE.MeshStandardMaterial({ roughness: 0.7, ...extra });
    const legs = (w, d, h) => [[-1, -1], [-1, 1], [1, -1], [1, 1]].map(([x, z]) => new THREE.BoxGeometry(0.05, h, 0.05).translate((x * w) / 2, h / 2, (z * d) / 2));
    const kinds = {
      chair: [merge([new THREE.BoxGeometry(0.46, 0.05, 0.44).translate(0, 0.46, -0.05), new THREE.BoxGeometry(0.46, 0.46, 0.05).translate(0, 0.72, -0.27), ...legs(0.4, 0.38, 0.45)]), std({ color: 0x3b3f46, metalness: 0.5 })],
      table: [merge([new THREE.CylinderGeometry(0.4, 0.4, 0.04, 14).translate(0, 0.72, 0), new THREE.CylinderGeometry(0.035, 0.035, 0.72, 6).translate(0, 0.36, 0), new THREE.CylinderGeometry(0.2, 0.22, 0.04, 10).translate(0, 0.02, 0), new THREE.CylinderGeometry(0.04, 0.035, 0.11, 8).translate(0.16, 0.8, 0.05)]), std({ color: 0xd9d4c8 })],
      umbrella: [merge([new THREE.ConeGeometry(1.25, 0.45, 10, 1, true).translate(0, 2.35, 0), new THREE.CylinderGeometry(0.025, 0.025, 2.2, 6).translate(0, 1.5, 0)]), std({ side: THREE.DoubleSide })],
      bench: [merge([new THREE.BoxGeometry(1.8, 0.07, 0.48).translate(0, 0.46, -0.05), new THREE.BoxGeometry(1.8, 0.34, 0.06).translate(0, 0.78, -0.31), ...legs(1.66, 0.36, 0.44)]), std({ color: 0x7a5532 })],
    };
    this.tiles = Object.entries(this.furniture).map(([kind, list]) => new Tiled(group,
      list.map((f) => ({ x: f.x, z: f.z, matrix: matrix(f.x, 0, f.z, 1, 1, 1, f.yaw), color: f.color })),
      [{ geometry: kinds[kind][0], material: kinds[kind][1], to: 260 }]));
  }

  /** Where this person is right now and what their body is doing. */
  routine(P, dt, clock, pose) {
    const t = this.t + P.offset;
    pose.y = 0; pose.lean = 0;
    pose.hip[0] = pose.hip[1] = 0; pose.knee[0] = pose.knee[1] = 0.04;
    pose.arm[0] = pose.arm[1] = 0; pose.elbow[0] = pose.elbow[1] = -0.15;
    pose.nod = 0;
    let moving = false, run = false;

    const scared = P.flee && P.flee.t > 0;
    if (P.half !== undefined) { // walking, shopping, dog walking, jogging
      // shoppers and dog walkers stop now and then, unless they are running for it
      const pause = !scared && (P.act === 'shop' ? t % 17 < 4.5 : P.act === 'dog' ? t % 23 < 4 : false);
      const per = P.half * 8, side = P.half * 2;
      if (!pause) P.s = (((P.s + P.dir * (scared ? 4.6 : P.speed) * dt) % per) + per) % per;
      const k = Math.floor(P.s / side), u = P.s - k * side - P.half;
      let x, z, dx, dz;
      if (k === 0) { x = u; z = -P.half; dx = 1; dz = 0; }
      else if (k === 1) { x = P.half; z = u; dx = 0; dz = 1; }
      else if (k === 2) { x = -u; z = P.half; dx = -1; dz = 0; }
      else { x = -P.half; z = -u; dx = 0; dz = -1; }
      pose.x = P.cx + x; pose.z = P.cz + z;
      pose.yaw = Math.atan2(dx * P.dir, dz * P.dir);
      if (pause && P.act === 'shop') pose.yaw = Math.atan2(-(dz !== 0 ? dz : 0), dx !== 0 ? dx : 0); // turn to the window
      if (pause) pose.nod = Math.sin(t * 1.3) * 0.12;
      moving = !pause; run = scared || P.act === 'jog';
    } else if (P.act === 'cross') {
      // cross while that road's traffic is held at red, wait at the far kerb, then come back
      const shifted = clock + (P.axis === 'z' ? CYCLE / 2 : 0) - 11 - P.lag;
      const turn = Math.floor(shifted / CYCLE), into = shifted - turn * CYCLE;
      const progress = Math.min(1, into / (26 / P.speed));
      const way = (turn & 1 ? -1 : 1) * P.side;
      const across = way * (progress * 26 - 13);
      pose.x = P.axis === 'x' ? P.at : P.line + across;
      pose.z = P.axis === 'x' ? P.line + across : P.at;
      pose.yaw = P.axis === 'x' ? (way > 0 ? 0 : Math.PI) : (way > 0 ? Math.PI / 2 : -Math.PI / 2);
      moving = progress < 1;
    } else {
      pose.x = P.x; pose.z = P.z; pose.yaw = P.yaw;
      if (P.act === 'sit') {
        pose.y = -0.43;
        pose.hip[0] = pose.hip[1] = -1.5;
        pose.knee[0] = pose.knee[1] = 1.45;
        pose.arm[0] = pose.arm[1] = -0.35;
        pose.elbow[0] = pose.elbow[1] = -0.95;
        // a sip of coffee now and then
        const sip = P.cafe ? Math.max(0, Math.sin(t * 0.55)) ** 8 : 0;
        pose.arm[1] -= sip * 0.55; pose.elbow[1] -= sip * 1.1;
        pose.nod = Math.sin(t * 0.7) * 0.1;
        pose.lean = P.cafe ? 0.06 : -0.08;
      } else { // chat: take turns speaking with the hands, the others nod
        const speaking = Math.floor(t * 0.28) % P.group === P.turnTaking;
        if (speaking) {
          pose.arm[1] = -0.35 + Math.sin(t * 3.1) * 0.22; pose.elbow[1] = -1.25 + Math.sin(t * 4.3) * 0.35;
          pose.arm[0] = -0.1 + Math.sin(t * 2.2) * 0.1; pose.elbow[0] = -0.5;
        } else pose.nod = Math.max(0, Math.sin(t * 2.4)) * 0.14;
        pose.lean = Math.sin(t * 0.9) * 0.03;
      }
    }

    if (moving) this.gait(P, pose, scared && P.half !== undefined ? 4.6 : P.speed, run);
  }

  /** Legs and arms of someone on the move. */
  gait(P, pose, speed, run) {
    // one full stride cycle per ~1.5 m walking, ~2.6 m running, so feet do not skate
    const ph = P.phase + this.t * speed * (run ? 2.4 : 4.1);
    pose.y = Math.abs(Math.cos(ph)) * (run ? 0.09 : 0.03);
    pose.lean = run ? 0.18 : 0.03;
    for (let j = 0; j < 2; j++) {
      const g = ph + j * Math.PI;
      pose.hip[j] = -Math.sin(g) * (run ? 0.7 : 0.42);
      pose.knee[j] = 0.05 + Math.max(0, Math.cos(g + 0.25)) ** 2 * (run ? 1.6 : 1.05) + Math.max(0, Math.cos(g - 2.1)) ** 4 * 0.16;
      pose.arm[j] = Math.sin(g) * (run ? 0.75 : 0.3);
      pose.elbow[j] = run ? -1.45 : -0.18 - Math.max(0, -pose.arm[j]) * 1.1;
    }
  }

  /** Someone who was not on a set path runs from the trouble, then makes their way back. */
  run(P, dt, pose) {
    const f = P.flee;
    f.t -= dt;
    if (P.half !== undefined) { if (f.t <= 0) P.flee = null; return; }
    if (f.t > 0) {
      const x = f.x + f.dx * 4.2 * dt, z = f.z + f.dz * 4.2 * dt;
      if (!this.o.blocked?.(pose.x + x, pose.z + z)) { f.x = x; f.z = z; }
    } else {
      const d = Math.hypot(f.x, f.z);
      if (d < 0.1) { P.flee = null; return; }
      const k = Math.max(0, 1 - (1.4 * dt) / d);
      f.x *= k; f.z *= k;
    }
    pose.x += f.x; pose.z += f.z;
    pose.yaw = f.t > 0 ? Math.atan2(f.dx, f.dz) : Math.atan2(-f.x, -f.z);
    pose.nod = 0;
    this.gait(P, pose, f.t > 0 ? 4.2 : 1.4, f.t > 0);
  }

  /** Falls backwards, lies still, and after a while the street goes on without them lying there. */
  lie(P, dt, pose) {
    const d = P.down;
    d.t += dt;
    const k = Math.min(1, d.t / 0.55), e = k * k;
    pose.x = d.x; pose.z = d.z; pose.yaw = d.yaw;
    pose.y = d.y * (1 - e); pose.tip = 1.52 * e; pose.lean = 0; pose.nod = -0.25 * e;
    pose.hip[0] = -0.3 * e; pose.hip[1] = 0.05; pose.knee[0] = 0.6 * e; pose.knee[1] = 0.12;
    pose.arm[0] = -2.5 * e; pose.arm[1] = -0.5 * e; pose.elbow[0] = -0.4; pose.elbow[1] = -0.7 * e;
    if (d.t > 45) P.down = null;
  }

  /** The first person the segment a to b passes through: { who, point }, or null. */
  strike(a, b) {
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, flat = dx * dx + dz * dz;
    const reach = Math.sqrt(flat) / 2 + 1, mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2, R = 0.42;
    let best = null, bestT = 2, bestY = 0;
    for (const P of this.drawn) {
      if (P.down || Math.abs(P.atX - mx) > reach || Math.abs(P.atZ - mz) > reach) continue;
      const t = flat > 1e-6 ? Math.min(1, Math.max(0, ((P.atX - a.x) * dx + (P.atZ - a.z) * dz) / flat)) : 0;
      const off = Math.hypot(a.x + dx * t - P.atX, a.z + dz * t - P.atZ);
      if (off > R) continue;
      // the stretch of the line that is inside this person's footprint, and the heights it covers
      const half = flat > 1e-6 ? Math.sqrt((R * R - off * off) / flat) : 1;
      const t0 = Math.max(0, t - half), t1 = Math.min(1, t + half);
      const low = Math.max(0, P.atY), high = P.atY + 1.85 * P.scale;
      const y0 = a.y + dy * t0, y1 = a.y + dy * t1;
      if (Math.max(y0, y1) < low || Math.min(y0, y1) > high || t0 >= bestT) continue;
      best = P; bestT = t0;
      bestY = Math.min(high - 0.15, Math.max(low + 0.2, a.y + dy * t));
    }
    if (!best) return null;
    return { who: best, point: new THREE.Vector3(best.atX, bestY, best.atZ) };
  }

  /** Knocks someone down, facing away from where it came from, and scatters those around. */
  fell(P, from) {
    if (P.down) return false;
    P.down = { t: 0, x: P.atX, y: Math.max(0, P.atY), z: P.atZ, yaw: Math.atan2(from.x - P.atX, from.z - P.atZ) };
    P.flee = null;
    this.panic(P.down, 40);
    return true;
  }

  /** Everyone within `radius` of a blast goes down. */
  blast(at, radius) {
    if (at.y > radius) return [];
    const hit = this.drawn.filter((P) => !P.down && Math.hypot(P.atX - at.x, P.atZ - at.z) < radius);
    for (const P of hit) this.fell(P, at);
    this.panic(at, 55);
    return hit.map((P) => ({ who: P, point: new THREE.Vector3(P.atX, Math.max(0, P.atY) + 1.1, P.atZ) }));
  }

  panic(at, radius) {
    for (const P of this.drawn) {
      if (P.down) continue;
      const dx = P.atX - at.x, dz = P.atZ - at.z;
      if (Math.abs(dx) > radius || Math.abs(dz) > radius || Math.hypot(dx, dz) > radius) continue;
      const across = Math.abs(dx) > Math.abs(dz);
      P.flee = { t: 5 + Math.random() * 4, x: P.flee?.x || 0, z: P.flee?.z || 0, dx: across ? Math.sign(dx) : 0, dz: across ? 0 : Math.sign(dz) || 1 };
      if (P.half !== undefined) { // go round the block whichever way leads away
        const k = Math.floor(P.s / (P.half * 2)) % 4;
        const [tx, tz] = [[1, 0], [0, 1], [-1, 0], [0, -1]][k];
        P.dir = tx * dx + tz * dz >= 0 ? 1 : -1;
      }
    }
  }

  update(dt, focus, clock) {
    this.t += dt;
    this.drawn.length = 0;
    const M = this.parts;
    const low = !focus || (focus.y || 0) < HEIGHT;
    if (focus) for (const t of this.tiles) t.update(focus);
    let n = 0, bags = 0, dogs = 0;
    this.near.length = 0;
    const pose = this.pose ??= { hip: [0, 0], knee: [0, 0], arm: [0, 0], elbow: [0, 0] };

    for (const P of low ? this.people : []) {
      // judged from the block they belong to, so someone out of range costs nothing
      const ax = P.cx ?? P.x ?? (P.axis === 'x' ? P.at : P.line), az = P.cz ?? P.z ?? (P.axis === 'x' ? P.line : P.at);
      if (focus && (ax - focus.x) ** 2 + (az - focus.z) ** 2 > RANGE * RANGE) continue;
      if (P.down) this.lie(P, dt, pose);
      else {
        this.routine(P, dt, clock, pose);
        if (P.flee) this.run(P, dt, pose);
      }
      const fallen = !!P.down;
      P.atX = pose.x; P.atY = pose.y * P.scale; P.atZ = pose.z;
      this.drawn.push(P);
      if (!fallen && focus && Math.abs(pose.x - focus.x) < 6 && Math.abs(pose.z - focus.z) < 6) {
        this.near.push({ x: pose.x, z: pose.z, r: 0.28, y0: pose.y, y1: pose.y + 1.75, who: P });
      }

      _q.setFromAxisAngle(UP, pose.yaw);
      if (fallen) _q.multiply(_tip.setFromAxisAngle(RIGHT, -pose.tip));
      _m.compose(_p.set(pose.x, pose.y * P.scale + (fallen ? pose.tip * 0.1 : 0), pose.z), _q, _s.setScalar(P.scale));
      // the upper body leans from the hips
      _n.makeRotationFromEuler(_e.set(pose.lean, 0, 0)).setPosition(0, 0.95 * (1 - Math.cos(pose.lean)), -0.95 * Math.sin(pose.lean)).premultiply(_m);
      M.torso.setMatrixAt(n, _n); M.torso.setColorAt(n, P.top);
      _k.makeRotationFromEuler(_e.set(pose.nod, 0, 0)).setPosition(0, 1.55 * (1 - Math.cos(pose.nod)), -1.55 * Math.sin(pose.nod)).premultiply(_n);
      M.head.setMatrixAt(n, _k); M.head.setColorAt(n, P.skin);
      M.hair.setMatrixAt(n, _k); M.hair.setColorAt(n, P.hair);

      for (let j = 0; j < 2; j++) {
        const s = j ? 1 : -1, at = n * 2 + j;
        _n.makeRotationFromEuler(_e.set(pose.hip[j], 0, 0)).setPosition(s * 0.11, 0.93, 0).premultiply(_m);
        M.thighs.setMatrixAt(at, _n); M.thighs.setColorAt(at, P.pants);
        _k.makeRotationFromEuler(_e.set(pose.knee[j], 0, 0)).setPosition(0, -0.43, 0).premultiply(_n);
        M.shins.setMatrixAt(at, _k); M.shins.setColorAt(at, P.pants);
        _n.makeRotationFromEuler(_e.set(pose.arm[j] + pose.lean, 0, s * 0.07)).setPosition(s * 0.28, 1.43, Math.sin(pose.lean) * 0.45).premultiply(_m);
        M.arms.setMatrixAt(at, _n); M.arms.setColorAt(at, P.top);
        _k.makeRotationFromEuler(_e.set(pose.elbow[j], 0, 0)).setPosition(0, -0.3, 0).premultiply(_n);
        M.forearms.setMatrixAt(at, _k); M.forearms.setColorAt(at, P.top);
        if (P.bag && !fallen && (j === 0 || P.twoBags)) {
          // hangs straight down from the hand, whatever the arm is doing
          _a.set(0, -0.3, 0).applyMatrix4(_k);
          M.bags.setMatrixAt(bags, _n.compose(_a.addScaledVector(UP, 0.3 * P.scale), _q, _s.setScalar(P.scale)));
          M.bags.setColorAt(bags++, P.bag);
        }
        if (P.coat && !fallen && j === 1 && dogs < 100) {
          _a.set(0, -0.28, 0).applyMatrix4(_k); // the hand holding the lead
          const sniff = Math.sin(this.t * 1.7 + P.phase) * 0.18;
          _b.set(0.45 + sniff, 0, 1.15).applyQuaternion(_q).add(_p.set(pose.x, 0, pose.z));
          M.dogs.setMatrixAt(dogs, _n.compose(_b, _q, _s.setScalar(1)));
          M.dogs.setColorAt(dogs, P.coat);
          _b.y = 0.5;
          const length = _b.sub(_a).length();
          M.leashes.setMatrixAt(dogs, _n.compose(_a, _q.setFromUnitVectors(UP, _b.divideScalar(length)), _s.set(1, length, 1)));
          M.leashes.setColorAt(dogs++, PANTS[1]);
          _q.setFromAxisAngle(UP, pose.yaw);
        }
      }
      n++;
    }

    const counts = { torso: n, head: n, hair: n, thighs: n * 2, shins: n * 2, arms: n * 2, forearms: n * 2, bags, dogs, leashes: dogs };
    for (const [name, mesh] of Object.entries(M)) {
      mesh.count = counts[name];
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor.needsUpdate = true;
    }
  }
}
