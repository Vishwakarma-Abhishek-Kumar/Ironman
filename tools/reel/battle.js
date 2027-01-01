// The battle reel: one fight that grows, from the first drones at dusk to the carrier's fall at night. Cut to the
// theme from its first drop to its end, 130 beats a minute: see battle.py. Lengths here are in beats.
export const B = 60 / 130;
export function shots(D) {
  const { v, ease, mix } = D, g = window.__sf.game, plaza = g.city.plaza, TAU = Math.PI * 2;
  const Z0 = plaza.z + 10;
  /** A camera held by hand: it never quite stops moving. */
  const put = (c, at, to, fov, { roll = 0, t = 0, hand = 1 } = {}) => {
    const w = (a, b) => (Math.sin(t * a) + Math.sin(t * b + 1.3)) * 0.5 * hand;
    c.position.copy(at); c.position.x += w(3.1, 5.3) * 0.035; c.position.y += w(2.7, 6.1) * 0.03;
    c.up.set(Math.sin(roll + w(1.9, 3.7) * 0.012), Math.cos(roll), 0); c.lookAt(to); c.fov = fov; c.near = 0.25;
  };
  /** A point by him: metres to his right, up and ahead, by the way `yaw` faces. */
  const by = (P, yaw, [r, u, f]) => { const s = Math.sin(yaw), c = Math.cos(yaw); return v(P.pos.x + c * r - s * f, P.pos.y + u, P.pos.z - s * r - c * f); };
  const beside = (c, P, yaw, at, to, fov, more) => put(c, by(P, yaw, at), by(P, yaw, to), fov, more);
  // fire is flame-coloured on film: the game's own blasts are made to be seen for a moment, and burn out to white here
  const F = Object.getPrototypeOf(g.fx), hot = { on: false };
  g.fx.emit = function (x, y, z, vx, vy, vz, c, life, size, drag, grav) { if (!hot.on) return F.emit.call(this, x, y, z, vx, vy, vz, c, life, size, drag, grav); const k = size > 2 ? 0.2 : 0.8, q = c.clone(); q.r *= k; q.g *= k * 0.72; q.b *= k * 0.4; F.emit.call(this, x, y, z, vx, vy, vz, q, life, size * (size > 2 ? 0.8 : 1), drag, grav); };
  g.fx.rubble = function (p, n, speed, size = 0.5) { F.rubble.call(this, p, n * 2, speed, size * 0.35); };
  g.fx.explosion = function (at, size) { hot.on = true; F.explosion.call(this, at, size); F.fireball.call(this, at, size * 1.15, 0.8); hot.on = false; this.flashI = Math.min(this.flashI, 22 * size); for (const k of this.shocks) if (k.mesh.visible && k.t <= 0.05) k.size *= 0.45; };
  const M = Object.getPrototypeOf(g.fx.smoke);
  g.fx.smoke.puff = function (q, vx, vy, vz, tint, life, a, b, opacity, lift, heat = 0, cool) { return M.puff.call(this, q, vx, vy, vz, tint, life, a, b, opacity, lift, hot.on ? heat * 0.5 : heat, cool); };
  /** The street empties once the fight is on. */
  const empty = () => { const seen = new Set(), hide = (o, d) => { if (!o || typeof o !== 'object' || seen.has(o) || d > 4) return; seen.add(o); if (o.isObject3D) { if (o.isMesh) { o.visible = false; Object.defineProperty(o, 'visible', { get: () => false, set() {}, configurable: true }); } return; } for (const x of Array.isArray(o) ? o : Object.values(o)) hide(x, d + 1); }; hide(g.city.people, 0); };
  const calm = (s) => { g.scene.backgroundIntensity = g.settings.time === 'dusk' ? 0.4 : 1; s.g.abilities.harm = () => {}; s.g.city.people.blast = () => []; s.g.city.people.strike = () => null; s.g.shield.offence = () => {}; };
  const quiet = (e) => { e.fireCd = 1e9; e.spawnCd = 1e9; return e; };
  const alive = () => g.enemies.list.filter((e) => e.alive);
  const boom = (at, size = 1, ball = false) => { if (ball) g.fx.fireball(at, size); g.fx.explosion(at, size); g.audio.from(at, () => g.audio.boom(size), 90); g.player.shake = Math.max(g.player.shake, Math.min(1.4, size * 14 / Math.max(8, at.distanceTo(g.player.pos)))); };
  /** Runs `play` once, when the shot reaches `at` seconds. */
  const cues = (list) => { const left = [...list]; return (t) => { while (left.length && t >= left[0][0]) left.shift()[1](); }; };
  const carrier = (s, at, size = 1.5) => { const e = quiet(g.enemies.spawnCarrier(v(...at), g.diff)); e.hp = 1e9; e.radius = 17 * size; e.mesh.scale.setScalar(size); s.foes.push(e); s.ship = e; return e; };
  const flying = { air: true }, night = { time: 'night' }, dusk = { time: 'dusk', exposure: 0.62 };
  const swarm = (s, spots, hp = 10) => spots.map(([x, y, z, big]) => { const e = quiet(s.drone(x, y, z, !!big)); e.hp = hp; e.home = v(x, y, z); return e; });
  const hover = (t, amp = 1) => { for (const e of alive()) if (e.home) { e.pos.set(e.home.x + Math.sin(t * 1.7 + e.seed) * amp, e.home.y + Math.sin(t * 2.3 + e.seed * 2) * amp * 0.6, e.home.z + Math.cos(t * 1.3 + e.seed) * amp); e.vel.set(0, 0, 0); } };
  let cue;
  // the dusk fights are staged against the setting sun: `S` faces it
  const S = Math.atan2(-g.sunDir.x, -g.sunDir.z), O = v(-60, 62, 260);
  const from = (o, yaw, [r, u, f]) => { const a = Math.sin(yaw), b = Math.cos(yaw); return v(o.x + b * r - a * f, o.y + u, o.z - a * r - b * f); };
  const out = (o, yaw, list) => list.map(([r, u, f, big]) => [...from(o, yaw, [r, u, f]).toArray(), big]);
  const swing = (a, b, k) => { const p = Math.atan2(a[0], a[2]), q0 = Math.atan2(b[0], b[2]), q = p + Math.atan2(Math.sin(q0 - p), Math.cos(q0 - p)), n = mix(p, q, k), d = mix(Math.hypot(a[0], a[2]), Math.hypot(b[0], b[2]), k); return [Math.sin(n) * d, mix(a[1], b[1], k), Math.cos(n) * d]; }; // round him, not through him
  return {
    // ------------------------------------------------------------ dusk: the first drones
    chase: { ...dusk, at: [-20, 40, 300], yaw: S + Math.PI, vel: from(v(0, 0, 0), S + Math.PI, [0, 0, 62]).toArray(), seconds: 7 * B + 0.1,
      set: (s) => { calm(s); s.o = v(-20, 40, 300); s.spots = [[-2.5, 3, 12], [2.5, 4.4, 15], [0, 6.5, 19], [-5, 5, 22], [5, 2.4, 20], [-2, 1, 25], [3, 8, 29], [-7, 8, 32], [7, 6, 31], [1, 3.4, 36], [-4, 10, 39], [5, 10.5, 42]]; swarm(s, s.spots.map(() => [-20, 60, 300]), 99).forEach((e, i) => { e.home = null; e.spot = s.spots[i]; });
        const Y = S + Math.PI; cue = cues([[0.3, () => boom(by(g.player, Y, [-3, -2.5, 10]), 0.5)], [0.9, () => boom(by(g.player, Y, [3, 0.5, 8]), 0.6)], [1.5, () => boom(by(g.player, Y, [-2.6, 1.6, 9]), 0.6)], [2.0, () => boom(by(g.player, Y, [2.4, -2, 10]), 0.6)], [2.6, () => boom(by(g.player, Y, [-1, 1, 9]), 0.9)]]); },
      act: (t, k, P) => { k.hold('KeyW'); if (t > 1.2 && t < 1.24) P.startRoll(1); cue(t); for (const e of alive()) if (e.spot) { const [r, u, f] = e.spot; e.pos.copy(by(P, S + Math.PI, [r + Math.sin(t * 2.2 + e.seed) * 0.8, u + Math.sin(t * 3 + e.seed) * 0.5, -f * mix(1, 0.62, t / 3.2)])); e.vel.set(0, 0, 0); } },
      cam: (t, c, P) => { const k = ease(t / (7 * B)); beside(c, P, S + Math.PI, [mix(1.5, -1.3, k), mix(-0.8, 0.5, k), mix(4.2, 3.5, k)], [mix(0.15, -0.1, k), 0.9, -4], 66, { t, roll: mix(0.14, -0.12, k), hand: 2 }); } },
    bolts: { ...dusk, at: O.toArray(), yaw: S, seconds: 6 * B + 0.1, rate: () => 0.52,
      set: (s) => { calm(s); swarm(s, out(O, S, [[-3, 4, 24], [3, 6, 28], [4, 2, 31], [-5, 7, 34], [0, 9, 38], [6, 8, 40], [-2, 2, 43], [3, 5, 48], [-6, 4, 50]]), 6); },
      aim: () => alive()[0] || from(O, S, [0, 5, 60]), act: (t, k) => { k.fire(true); hover(t); },
      cam: (t, c, P) => { const k = t / (6 * B); beside(c, P, S, [mix(0.85, 0.6, k), mix(-0.2, 0.6, k), mix(-2.6, -3.3, k)], [mix(0.1, 0.1, k), mix(1.6, 1.4, k), 12], 60, { t, roll: mix(-0.1, 0.04, k), hand: 1.8 }); } },
    disc: { ...dusk, at: O.toArray(), yaw: S, seconds: 5 * B + 0.1, rate: (t) => (t > 0.12 && t < 0.75 ? 0.4 : 1),
      set: (s) => { calm(s); swarm(s, out(O, S, [[-2.5, 3, 15], [2.5, 4, 20], [-3.4, 5.5, 26], [3, 2.4, 32], [0, 6.5, 37]]), 6); },
      aim: () => alive()[0] || from(O, S, [0, 5, 60]), act: (t, k) => { if (t < 0.02) k.tap('Digit2'); hover(t, 0.5); const d = g.abilities.arsenal.disc; if (t > 0.9) for (const [at, i] of [[1.0, 1], [1.25, 2], [1.5, 3], [1.75, 4]]) { const e = g.enemies.list[i]; if (t >= at && e?.alive) g.enemies.damage(e, 99, e.pos); } },
      cam: (t, c, P) => { const k = ease((t - 0.1) / 0.8); beside(c, P, S, swing([1.7, 0.4, 2.2], [0.75, 0.8, -3.4], k), [mix(0, 0.15, k), mix(0.4, 1.7, k), mix(0, 12, k)], 58, { t, roll: mix(0.12, -0.04, k), hand: 1.5 }); } },
    bow: { ...dusk, at: O.toArray(), yaw: S + Math.PI * 0.75, exposure: 0.55, seconds: 7 * B + 0.1, rate: (t) => (t < 1.3 ? 0.6 : t < 1.6 ? 0.3 : 1),
      set: (s) => { calm(s); s.y = S + Math.PI * 0.75; swarm(s, out(O, s.y, [[0, 3, 40], [-6, 5, 40], [6, 6, 42], [-3, 9, 46], [4, 2, 44], [9, 9, 50], [-9, 8, 48]]), 5); },
      aim: () => alive()[0] || from(O, S + Math.PI * 0.75, [0, 5, 60]), act: (t, k) => { if (t < 1.35) k.hold('Digit3'); else k.free('Digit3'); hover(t); [2.1, 2.18, 2.3, 2.38, 2.5, 2.6, 2.7].forEach((at, i) => { const e = g.enemies.list[i]; if (t >= at && e?.alive) g.enemies.damage(e, 99, e.pos); }); },
      cam: (t, c, P) => { const y = S + Math.PI * 0.75; if (t < 1.65) { const k = ease(t / 1.65); beside(c, P, y, [mix(-1.6, -1.1, k), mix(0.2, 0.62, k), mix(2.3, 1.9, k)], [0, 0.45, 0.1], 50, { t, roll: 0.1 }); } else beside(c, P, y, [0.6, 0.8, mix(-3.5, -2.9, (t - 1.65) / 1.5)], [0.1, 1.6, 12], 60, { t, hand: 1.8 }); } },
    ram: { ...dusk, at: [-60, 66, 330], yaw: S, vel: from(v(0, 0, 0), S, [0, 0, 70]).toArray(), seconds: 7 * B + 0.1, rate: (t) => (t > 0.95 && t < 1.9 ? 0.25 : 1),
      set: (s) => { calm(s); s.o = v(-60, 66, 330); swarm(s, out(s.o, S, [[0.3, 0.6, 92, 1], [-1.5, 1, 185, 1], [1.4, 0, 270, 1]]), 1e5); for (const e of alive()) e.radius = 0.1; s.d = 0; },
      act: (t, k, P, s) => { k.hold('KeyW'); hover(t, 0.2); const f = -(P.pos.x - s.o.x) * Math.sin(S) - (P.pos.z - s.o.z) * Math.cos(S); P.pos.copy(from(s.o, S, [0, 0, f])); P.yaw = S; P.vel.copy(from(v(0, 0, 0), S, [0, 0, 85])); for (const e of alive()) if (P.pos.distanceTo(e.pos) < (t > 1.9 ? 13 : 4.5)) { g.enemies.kill(e); boom(e.pos.clone(), 0.7); } },
      cam: (t, c, P) => { const k = ease((t - 0.7) / 1.2); beside(c, P, S, swing([0.8, 0.5, -4.4], [2.2, 0.6, 4.2], k), [0, 0.3, mix(2, -0.4, k)], 62, { t, roll: mix(-0.12, 0.12, k), hand: 2 }); } },
    // ------------------------------------------------------------ night falls, and the carrier comes
    arrive: { ...night, at: [40, 44, 330], seconds: 7 * B + 0.1,
      set: (s) => { calm(s); carrier(s, [38, 86, 190], 2.2); },
      act: (t, k, P, s) => { const e = s.ship; e.pos.set(38, 84 - t, 214 + t * 11); e.mesh.rotation.y = 0.3 + t * 0.06; P.pitch = 0.3; },
      cam: (t, c, P) => { const k = t / (7 * B); beside(c, P, 0, [mix(0.9, 0.5, k), mix(-0.9, -0.6, k), mix(-5.4, -4.2, k)], [mix(-0.2, 0, k), mix(3.6, 5.2, k), 10], 66, { t, hand: 0.8 }); } },
    face: { ...night, at: [40, 62, 330], seconds: 4 * B + 0.1, rate: () => 0.6,
      set: (s) => { calm(s); carrier(s, [40, 84, 268], 1.6); }, act: (t, k, P, s) => { s.ship.pos.set(40, 84, 270); P.pitch = 0.1; },
      cam: (t, c, P) => { const k = ease(t / (4 * B)); beside(c, P, 0, [mix(1.5, 0.75, k), mix(0.35, 0.72, k), mix(2.4, 1.35, k)], [0, mix(0.6, 0.78, k), 0], 42, { t, hand: 0.5, roll: 0.05 }); } },
    ward: { ...night, at: [40, 62, 330], seconds: 7 * B + 0.1, rate: (t) => (t < 0.5 ? 1 : 0.4),
      set: (s) => { calm(s); carrier(s, [40, 88, 262], 1.6); s.volley = 0;
        cue = cues([0.6, 0.85, 1.1, 1.4, 1.7, 2.0, 2.3, 2.55, 2.8].map((t, i) => [t, () => boom(by(g.player, 0, [[-2.4, 2.2, 0, -3, 2.8, -1, 1.6, -2, 0.5][i], [1.6, 0.4, 3.2, -0.8, 2.4, 0.2, 3, 2.2, 1][i], 5 + (i % 3)]), 0.55 + 0.05 * i)])); },
      act: (t, k, P, s) => { s.ship.pos.set(40, 88, 264); if (t < 0.02) k.tap('Digit5'); if (t > 0.3) { g.abilities.wardT = Math.max(g.abilities.wardT, 1.2); g.abilities.wardHits = 3; } const was = g.fx.list; cue(t); if ((t * 30 | 0) % 11 === 0 && t > 0.55) g.abilities.wardFlash = 1; },
      cam: (t, c, P) => { const k = ease(t / (7 * B)); beside(c, P, 0, [mix(-0.9, 0.9, k), mix(-0.7, 0.3, k), mix(-5.8, -5, k)], [0, 1.5, 8], 62, { t, hand: 2, roll: mix(0.08, -0.06, k) }); } },
    dive: { ...night, at: [plaza.x - 6, 150, Z0], pitch: -1.3, vel: [0, -46, 0], seconds: 6 * B + 0.1, rate: () => 0.55,
      set: calm, act: (t, k, P) => { P.pitch = -1.35; k.hold('KeyW'); },
      cam: (t, c, P) => { const a = mix(0.4, 1.5, ease(t / (6 * B))); put(c, v(P.pos.x + Math.sin(a) * 3.4, P.pos.y + mix(3.2, 4.4, t / 2.8), P.pos.z + Math.cos(a) * 3.4), v(P.pos.x, P.pos.y - 2.4, P.pos.z), 66, { t, hand: 2 }); } },
    slam: { ...night, at: [plaza.x, 21, plaza.z + 12], seconds: 10 * B + 0.1, rate: (t) => (t < 6 * B - 0.05 ? 0.158 : 0.45),
      set: (s) => { calm(s); empty(); swarm(s, [[-3, 6, 24], [3.4, 5.4, 25], [0.4, 8, 29], [-6, 8, 30], [6, 7.6, 31]].map(([x, y, z]) => [plaza.x + x, y, plaza.z + z]), 1e5); },
      act: (t, k, P, s) => { if (t < 0.02) k.tap('Power:slam'); hover(t, 0.4); if (!s.down && P.grounded && t > 0.5) { s.down = t; console.log('slam lands', t); } if (s.down) alive().forEach((e, i) => { if (t > s.down + 0.08 + 0.1 * i) g.enemies.kill(e); }); },
      cam: (t, c, P) => { const k = ease(t / (6 * B)), y = P.pos.y; put(c, v(P.pos.x + mix(-1.8, 1, k), Math.max(0.75, y + mix(1.6, -1.2, k)), P.pos.z - mix(3.4, 4.6, k)), v(P.pos.x, Math.max(1.25, y + mix(-0.4, 0, k)), P.pos.z), 60, { t, hand: 2, roll: mix(0.16, -0.05, k) }); } },
    // ------------------------------------------------------------ on the street
    mace: { ...night, at: [plaza.x, 0.98, Z0], air: false, seconds: 4 * B + 0.1, rate: (t) => (t > 0.4 ? 0.42 : 1),
      set: (s) => { calm(s); empty(); swarm(s, [[-2.6, 4, -10], [2.8, 3.8, -10], [0, 5.6, -14], [-5, 6, -17], [5, 6.4, -17]].map(([x, y, z]) => [plaza.x + x, y, Z0 + z]), 6); },
      act: (t, k) => { if (t > 0.03 && t < 0.08) k.tap('KeyX'); hover(t, 0.4); },
      cam: (t, c, P) => { const k = ease(t / (4 * B)); beside(c, P, 0, [mix(1, -0.7, k), mix(-0.4, 0.7, k), mix(-3.4, -4.6, k)], [0, 1, 5], 62, { t, hand: 1.6 }); } },
    car: { ...night, at: [plaza.x, 0.98, Z0], air: false, seconds: 6 * B + 0.1, rate: (t) => (t > 1.05 ? 0.5 : 1),
      set: (s) => { calm(s); empty(); const c = g.city.traffic.cars.find((c) => !c.hidden && c.type === 0) || g.city.traffic.cars[0], A = g.abilities, own = g.city.traffic.cars; s.big = swarm(s, [[0.5, 6.5, -24, 1], [-4, 8, -27], [5, 8, -28]].map(([x, y, z, b]) => [plaza.x + x, y, Z0 + z, b]), 5);
        // one parked just in front of him for the picture
        g.city.traffic.cars = [{ ...c, axis: 'x', s: plaza.x, line: Z0 - 4, ox: 0, oz: 0, dir: 1, hidden: false }]; A.lift(); g.city.traffic.cars = own; A.lent.length = 0; },
      aim: () => alive()[0] || v(plaza.x, 7, Z0 - 26), act: (t, k) => { if (t > 1.0 && t < 1.05) k.tap('KeyT'); hover(t, 0.3); },
      cam: (t, c, P) => { const k = ease((t - 0.7) / 0.7); beside(c, P, 0, swing([-1.6, -0.5, 5.6], [0.8, 0.5, -5], k), [0, mix(1.3, 2, k), 10 * ease((t - 1.15) / 0.5)], 62, { t, hand: 1.5, roll: 0.05 }); } },
    beams: { ...night, at: [plaza.x, 7, Z0], seconds: 4 * B + 0.1, rate: () => 0.6,
      set: (s) => { calm(s); empty(); swarm(s, [[-7, 4, -24, 1], [-2.6, 6, -26, 1], [2.6, 3.4, -26, 1], [7, 5.6, -24, 1]].map(([x, y, z, b]) => [plaza.x + x, 4 + y, Z0 + z, b]), 26); },
      aim: () => alive()[0]?.pos || v(plaza.x + 7, 9, Z0 - 40), act: (t, k) => { k.alt(true); hover(t, 0.3); },
      cam: (t, c, P) => { const k = t / (4 * B); beside(c, P, 0, [mix(-0.8, 0.5, k), mix(-0.7, 0.6, k), mix(-3, -3.7, k)], [0, 1.2, 10], 62, { t, hand: 2.2, roll: mix(0.12, -0.05, k) }); } },
    fists: { ...night, at: [plaza.x, 14, Z0], seconds: 5 * B + 0.1, rate: (t) => (t > 1.2 && t < 1.75 ? 0.3 : 1),
      set: (s) => { calm(s); empty(); const [e] = swarm(s, [[plaza.x, 14.4, Z0 - 4.4]], 1e6); s.e = e; e.home = null; g.melee.focus = e; },
      act: (t, k, P, s) => { k.hold('KeyJ'); if (t > 0.72) k.hold('KeyW'); const e = s.e; if (e.alive) { e.pos.set(plaza.x + Math.sin(t * 40) * 0.05, 14.5, P.pos.z - 2.6); e.vel.set(0, 0, 0); if (t > 1.3) { g.enemies.kill(e); boom(e.pos.clone().add(v(0, 0, -2)), 0.8); } } else P.pos.z += 0.05; },
      cam: (t, c, P) => { const k = ease(t / (5 * B)); beside(c, P, 0, [mix(3.6, 2.4, k), mix(0.6, -0.5, k), mix(-2.4, -3.2, k)], [0, 0.3, mix(1.3, 1, k)], 54, { t, hand: 2.6, roll: -0.1 }); } },
    sweep: { ...night, at: [40, 62, 330], seconds: 5 * B + 0.1, rate: () => 0.5,
      set: (s) => { calm(s); swarm(s, [-22, -16, -11, -7, -3.5, 0, 3.5, 7, 11, 16, 22].map((x) => [40 + x, 62.5 + Math.abs(x) * 0.05, 306 + Math.abs(x) * 0.5]), 6); },
      act: (t, k) => { if (t < 0.02) k.tap('Digit4'); hover(t, 0.4); },
      cam: (t, c, P) => { const k = ease(t / (5 * B)); beside(c, P, 0, [mix(-0.6, 0.6, k), mix(1.2, 2.4, k), mix(-4, -5.4, k)], [0, 0.6, 10], 64, { t, hand: 1.5 }); } },
    // ------------------------------------------------------------ the carrier
    climb: { ...night, at: [40, 60, 330], pitch: 1.1, vel: [0, 60, -28], seconds: 5 * B + 0.1,
      set: (s) => { calm(s); carrier(s, [40, 262, 200], 2.4); const ahead = (r, f) => from(v(g.player.pos.x + r, g.player.pos.y + f * 0.89, g.player.pos.z - f * 0.45), 0, [0, 0, 0]);
        cue = cues([0.2, 0.5, 0.8, 1.1, 1.4, 1.7, 1.95].map((t, i) => [t, () => boom(ahead([-3, 3, -2.4, 2.8, -3.2, 2.2, -2][i], 26), 0.8)])); },
      act: (t, k, P, s) => { P.pitch = 1.1; k.hold('KeyW'); P.pos.x = 40; P.vel.set(0, 66, -33); if (t > 0.55 && t < 0.59) P.startRoll(1); if (t > 1.45 && t < 1.49) { P.rollCd = 0; P.startRoll(-1); } cue(t); s.ship.pos.set(40, 276 - t * 4, 218); s.ship.mesh.rotation.y = 0.4 + t * 0.1; },
      cam: (t, c, P) => { const k = t / (5 * B); beside(c, P, 0, [mix(-0.8, 0.8, k), mix(-3.4, -3, k), mix(-2.4, -2.8, k)], [0, 2.4, 1.4], 68, { t, hand: 2.6, roll: mix(-0.2, 0.2, k) }); } },
    core: { ...night, at: [40, 100, 330], seconds: 6 * B + 0.1, rate: (t) => (t > 0.3 ? 0.5 : 1),
      set: (s) => { calm(s); carrier(s, [40, 114, 268], 1.5); s.n = 0; },
      aim: (t) => v(40 + Math.sin(t * 2) * 3, 111, 286), act: (t, k, P, s) => { const e = s.ship; e.pos.set(40, 114 + Math.sin(t) * 0.5, 266); e.mesh.rotation.y = 0.2; P.pitch = 0.2; if (t < 0.02) k.tap('Digit1'); if (t > 0.6 && ++s.n % 5 === 0) boom(v(40 + (Math.random() - 0.5) * 14, 109 + Math.random() * 6, 287 + Math.random() * 2), 0.8 + Math.random() * 0.6 + t * 0.2); },
      cam: (t, c, P) => { const k = ease(t / (6 * B)); beside(c, P, 0, [mix(1.7, 1.2, k), mix(-0.9, 0.2, k), mix(-3.6, -4.8, k)], [mix(-0.5, 0.1, k), mix(1.8, 2, k), 9], 62, { t, hand: 2.6, roll: mix(0.12, -0.04, k) }); } },
    hull: { ...night, at: [40, 119, 318], vel: [0, 0, -60], seconds: 5 * B + 0.1, rate: () => 0.7,
      set: (s) => { calm(s); carrier(s, [40, 98, 250], 2.6).radius = 0.1; s.n = 0; },
      act: (t, k, P, s) => { const e = s.ship; e.pos.set(40, 98, 262); e.mesh.rotation.set(0, 0.3, 0); k.hold('KeyW'); P.pos.x = 40; P.pos.y = 119; P.vel.set(0, 0, -34); if (++s.n % 4 === 0) boom(v(P.pos.x + (Math.random() - 0.5) * 12, 113 + Math.random() * 3, P.pos.z + 7 + Math.random() * 6), 1.1); },
      cam: (t, c, P) => { const k = ease(t / (5 * B)); beside(c, P, 0, [mix(-1.2, 1.2, k), mix(1.1, 0.4, k), mix(4.6, 3.6, k)], [0, 0.1, -4], 66, { t, hand: 2.8, roll: mix(0.12, -0.1, k) }); } },
    fall: { ...night, at: [40, 72, 330], seconds: 8 * B + 0.1, rate: (t) => (t < 1.5 ? 0.5 : 0.75),
      set: (s) => { calm(s); carrier(s, [36, 112, 200], 1.9); s.n = 0; const at = (x, y, z) => { const p = s.ship.pos; return v(p.x + x, p.y + y, p.z + z); };
        cue = cues([[0.02, () => boom(at(0, 0, 22), 3.4, true)], [0.3, () => boom(at(-20, 4, 14), 2.4)], [0.55, () => boom(at(18, 2, 16), 2.6)], [0.95, () => boom(at(4, 8, 12), 3, true)], [1.5, () => boom(at(-12, -4, 18), 2.4)], [2.1, () => boom(at(14, 0, 18), 2.6)], [2.7, () => boom(at(0, 4, 20), 3)]]); },
      act: (t, k, P, s) => { const e = s.ship, f = Math.max(0, t - 0.3); e.pos.set(36 + f * 2, 112 - 3 * f - 4.2 * f * f, 206); e.mesh.rotation.order = 'YXZ'; e.mesh.rotation.set(0.1 + f * 0.07, 0.4 + f * 0.1, -f * 0.13); cue(t); P.pitch = 0.15; if (++s.n % 3 === 0) for (const x of [-16, 0, 15]) g.fx.fireball(v(e.pos.x + x, e.pos.y + 5 - x * f * 0.13, e.pos.z + 12), 2.2, 0.25); },
      cam: (t, c, P) => { const k = t / (8 * B); beside(c, P, 0, [mix(0.5, 0.1, k), mix(-0.3, 0.4, k), mix(-4.2, -5.4, k)], [0, mix(3.8, 1.4, k), 12], 64, { t, hand: 2.2, roll: -0.04 }); } },
    land: { ...night, at: [plaza.x, 15, Z0], vel: [0, -14, 0], seconds: 7 * B + 0.4, rate: (t) => (t < 0.55 ? 1 : 0.42),
      set: (s) => { calm(s); empty(); cue = cues([[0.5, () => boom(v(plaza.x - 7, 5, Z0 + 26), 2.2, true)], [0.7, () => boom(v(plaza.x + 8, 7, Z0 + 32), 2.6, true)], [1.1, () => boom(v(plaza.x - 1, 9, Z0 + 38), 3.2, true)], [1.7, () => boom(v(plaza.x + 5, 5, Z0 + 26), 2, true)], [2.2, () => boom(v(plaza.x - 7, 8, Z0 + 34), 3, true)], [2.7, () => boom(v(plaza.x + 3, 10, Z0 + 38), 3, true)]]); },
      act: (t, k, P) => { if (t < 0.02) k.tap('Power:slam'); g.abilities.recoverT = P.grounded ? Math.max(g.abilities.recoverT, t < 2.2 ? 0.3 : 0) : g.abilities.recoverT; cue(t); },
      cam: (t, c, P) => { const k = ease((t - 0.4) / (6 * B)); put(c, v(plaza.x + mix(1.2, -0.3, k), 0.55, P.pos.z - mix(4.8, 3.3, k)), v(plaza.x, Math.max(1.1, P.pos.y + 0.15), P.pos.z), 54, { t, hand: 1.5 }); } },
  };
}
