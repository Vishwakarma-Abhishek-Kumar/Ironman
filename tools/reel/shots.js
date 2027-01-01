// The reel's shots, cut to the theme: 130 beats a minute, four to a bar.
export const BAR = 4 * 60 / 130;
export function shots(D) {
  const { v, ease, mix } = D, g = window.__sf.game, plaza = g.city.plaza;
  /** Puts the camera beside him: metres to his right, up and ahead, by the way he faces. */
  const beside = (camera, P, yaw, [r, u, f], [lr, lu, lf], fov) => {
    const s = Math.sin(yaw), c = Math.cos(yaw), place = (R, U, F) => v(P.pos.x + c * R - s * F, P.pos.y + U, P.pos.z - s * R - c * F);
    camera.position.copy(place(r, u, f)); camera.up.set(0, 1, 0); camera.lookAt(place(lr, lu, lf)); camera.fov = fov; camera.near = 0.3;
  };
  const nobodyHurt = ({ g }) => { g.abilities.harm = () => {}; g.city.people.blast = () => []; g.city.people.strike = () => null; };
  return {
    takeoff: { seedNo: 5, at: [plaza.x, 0.98, plaza.z + 10], yaw: 0.6, air: false, seconds: BAR + 0.1,
      act: (t, k) => { if (t < 0.06) k.tap('Space'); k.hold('Space'); },
      cam: (t, c, P) => { const k = ease((t - 0.35) / 0.9); beside(c, P, 0.6, [mix(1.3, -0.9, k), mix(-0.45, 2.6, k), mix(3.6, 3.4, k)], [0, mix(0.35, -0.1, k), 0], 60); c.position.y = Math.max(0.45, c.position.y); } },
    metro: { at: [5.5, 17, 250], yaw: 0, vel: [0, 0, -55], seconds: BAR + 0.1,
      act: (t, k, P) => { k.hold('KeyW'); if (t > 0.9 && t < 0.94) P.startRoll(-1); },
      cam: (t, c, P) => { const k = ease(t / BAR); beside(c, P, 0, [mix(3.4, -2.2, k), mix(0.6, 1.5, k), mix(5.2, 4.4, k)], [0, 0.1, -1.5], 58); } },
    temple: { at: [-130, 40, -215], yaw: 0, vel: [0, 0, -62], seconds: BAR + 0.1,
      act: (t, k) => k.hold('KeyW'),
      cam: (t, c, P) => beside(c, P, 0, [mix(2.6, 1.2, t / BAR), mix(1.5, 0.4, t / BAR), -5], [mix(-1.5, -3, t / BAR), 0.6, 6], 62) },
    bolts: { at: [0, 62, 330], yaw: 0, seconds: BAR + 0.1, set: (s) => { nobodyHurt(s); for (const [x, y, z] of [[-6, 66, 290], [6, 69, 284], [0, 62, 276], [9, 63, 270], [-9, 71, 266], [3, 73, 258], [-3, 66, 250], [7, 67, 244]]) s.drone(x, y, z).hp = 14; },
      aim: () => g.enemies.list.find((e) => e.alive && e.pos.z < 318) || v(0, 68, 250), act: (t, k) => { k.fire(true); },
      cam: (t, c, P) => beside(c, P, 0, [0.75, 0.95, -3.6], [0.35, 1.3, 12], 60) },
    beam: { at: [0, 62, 330], yaw: 0, seconds: BAR + 0.1, set: (s) => { nobodyHurt(s); for (const [x, y, z] of [[0, 65, 292], [3, 66, 280], [-4, 67, 270]]) s.drone(x, y, z, true); },
      aim: () => g.enemies.list.find((e) => e.alive) || v(0, 66, 250), act: (t, k) => { if (t < 0.02) k.tap('Digit1'); },
      cam: (t, c, P) => beside(c, P, 0, [mix(-2.6, -1.8, t / BAR), mix(0.2, 0.9, t / BAR), -5.2], [0.2, 0.9, 6], 58) },
    slam: { at: [plaza.x, 19, plaza.z + 12], yaw: 0, seconds: BAR + 0.1, set: (s) => { nobodyHurt(s); for (const [x, z] of [[-6, 3], [6, 4], [1, 8]]) s.drone(plaza.x + x, 7, plaza.z + 12 + z).hp = 20; },
      act: (t, k) => { if (t < 0.02) k.tap('Power:slam'); },
      cam: (t, c, P) => { c.position.set(plaza.x + 1.7, 0.9, plaza.z + 4.4); c.up.set(0, 1, 0); c.lookAt(P.pos.x, Math.max(1.35, P.pos.y - 0.4), P.pos.z); c.fov = 62; c.near = 0.2; } },
    // ---- for the 60-second cut
    street: { at: [-723.5, 6.5, 145], yaw: 0, vel: [0, 0, -45], seconds: BAR + 0.1, set: nobodyHurt, act: (t, k) => k.hold('KeyW'),
      cam: (t, c, P) => { const k = ease(t / BAR); beside(c, P, 0, [mix(-1.8, 1.6, k), mix(-0.6, 0.5, k), mix(4.6, 4.2, k)], [0, 0.2, -2], 62); } },
    river: { at: [-584, 0.9, 150], yaw: 0, vel: [0, 0, -50], seconds: BAR + 0.1, act: (t, k) => k.hold('KeyW'),
      cam: (t, c, P) => { const k = ease(t / BAR); beside(c, P, 0, [mix(3.2, 4.4, k), mix(0.9, 1.4, k), mix(-4.6, 2.2, k)], [mix(0.6, 0, k), 0.35, mix(1.2, 0, k)], 62); c.position.y = Math.max(-0.4, c.position.y); } },
    rings: { at: [0, 70, 200], yaw: 0, vel: [0, 0, -40], seconds: BAR + 0.1,
      set: ({ g }) => { g.rings.build(v(0, 70, 200), 0, 8, 8, g.city); g.rings.rings.forEach((r, i) => { r.pos.set(1.5 * Math.sin(i * 1.7), 71, 165 - 34 * i); r.normal.set(0, 0, -1); r.mesh.position.copy(r.pos); r.mesh.rotation.set(0, Math.PI, 0); }); g.rings.refresh(); },
      act: (t, k, P, { g }) => { k.hold('KeyW', 'ShiftLeft'); g.rings.check(P.prevPos, P.pos); g.rings.update(1 / 30, t, P); } },
    spire: { at: [g.city.spire.x + 34, 60, g.city.spire.z + 34], yaw: Math.PI / 4, pitch: 1.2, vel: [0, 55, 0], seconds: BAR + 0.1, act: (t, k, P) => { P.pitch = 1.35; k.hold('KeyW', 'Space'); },
      cam: (t, c, P) => { const a = Math.PI / 4 + mix(0.5, -0.5, ease(t / BAR)); c.position.set(P.pos.x + Math.sin(a) * 5.5, P.pos.y + 3.6, P.pos.z + Math.cos(a) * 5.5); c.up.set(0, 1, 0); c.lookAt(P.pos.x, P.pos.y - 0.4, P.pos.z); c.fov = 64; c.near = 0.3; } },
    night: { time: 'night', at: [5.5, 30, 330], yaw: 0, vel: [0, 0, -62], seconds: BAR + 0.1, act: (t, k) => k.hold('KeyW', 'ShiftLeft'),
      cam: (t, c, P) => beside(c, P, 0, [mix(-0.7, 0.6, t / BAR), mix(1.8, 1.1, t / BAR), -5], [0, 0.4, 8], 64) },
    disc: { at: [0, 62, 330], yaw: 0, seconds: BAR + 0.1, set: (s) => { nobodyHurt(s); for (const [x, y, z] of [[-3, 64, 300], [5, 65, 292], [-6, 66, 284], [2, 63, 276]]) s.drone(x, y, z).hp = 10; },
      aim: () => g.enemies.list.find((e) => e.alive && e.pos.z < 322) || v(0, 66, 270), act: (t, k) => { if (t < 0.02) k.tap('Digit2'); },
      cam: (t, c, P) => beside(c, P, 0, [0.65, 0.95, -3.7], [0.3, 1.2, 12], 60) },
    bow: { at: [0, 62, 330], yaw: 0, seconds: BAR + 0.1, set: (s) => { nobodyHurt(s); for (const [x, y, z] of [[-7, 65, 282], [7, 67, 280], [0, 63, 274], [-3, 70, 270], [4, 62, 268]]) s.drone(x, y, z).hp = 6; },
      aim: () => g.enemies.list.find((e) => e.alive) || v(0, 66, 270), act: (t, k) => { if (t < 0.8) k.hold('Digit3'); else k.free('Digit3'); },
      cam: (t, c, P) => (t < 0.8 ? beside(c, P, 0, [-1.9, mix(0.4, 0.7, t), mix(2.9, 2.3, t)], [0, 0.5, 0.2], 56) : beside(c, P, 0, [0.6, 1, -3.7], [0.2, 1.2, 12], 60)) },
    sweep: { at: [0, 62, 330], yaw: 0, seconds: BAR + 0.1, set: (s) => { nobodyHurt(s); for (const x of [-22, -13, -5, 5, 13, 22]) s.drone(x, 62 + Math.abs(x) * 0.1, 306 + Math.abs(x) * 0.4).hp = 10; },
      act: (t, k) => { if (t < 0.02) k.tap('Digit4'); },
      cam: (t, c, P) => beside(c, P, 0, [0.6, 3.1, -6.2], [0, 0.2, 10], 64) },
    mace: { at: [plaza.x, 0.98, plaza.z + 10], yaw: 0, air: false, seconds: BAR + 0.1, set: (s) => { nobodyHurt(s); for (const [x, z] of [[-4, -9], [4, -8], [0, -13]]) s.drone(plaza.x + x, 5, plaza.z + 10 + z).hp = 8; },
      act: (t, k) => { if (t > 0.09 && t < 0.13) k.tap('KeyX'); },
      cam: (t, c, P) => { const k = ease(t / BAR); beside(c, P, 0, [mix(2.4, 1.6, k), mix(0.5, 1.5, k), mix(-3.6, -4.8, k)], [0, 0.5, 3], 60); } },
    carrier: { at: [0, 80, 330], yaw: 0, seconds: 2.25 * BAR + 0.1, set: (s) => { nobodyHurt(s); const e = s.g.enemies.spawnCarrier(v(3, 92, 268), s.g.diff); e.hp = 430; s.foes.push(e); },
      aim: () => g.enemies.list.find((e) => e.alive) || v(4, 98, 235), act: (t, k, P) => { const e = g.enemies.list.find((e) => e.alive); if (e) { e.pos.set(3 + Math.sin(t) * 2, 91, 268 + t * 3); P.yaw = Math.atan2(P.pos.x - e.pos.x, P.pos.z - e.pos.z); } /* held in the frame */ if (t > 0.1 && t < 0.14 || t > 0.6 && t < 0.64) { g.missileCd = 0; k.tap('TouchMissile'); } k.alt(t > 1.2 && !!e); },
      cam: (t, c, P) => beside(c, P, P.yaw, [0.9, mix(0.2, 0.6, t / 4), -4.2], [0.2, 1.8, 12], 62) },
    end: { at: [0, 74, 330], yaw: Math.PI * 0.92, seconds: 4 * BAR + 0.2,
      cam: (t, c, P) => beside(c, P, P.yaw, [mix(0.9, -0.3, t / 7.4), mix(-0.5, -0.1, t / 7.4), mix(5.2, 3.7, t / 7.4)], [0, 0.75, 0], 50) },
  };
}

/** The suit-up's own camera, brought closer: the game stands it back on an upright screen. */
export function suitCam(t, c) {
  const near = [[0, 0.5], [2.6, 0.42], [3.6, 0.62], [4.3, 0.74], [4.9, 0.95], [5.7, 0.85], [6.4, 0.72], [7.5, 0.6], [8.3, 0.72], [9.2, 0.82], [11.3, 0.8], [11.75, 0.66], [13.9, 0.55]];
  let i = near.findLastIndex(([at]) => at <= t); const a = near[i], b = near[i + 1] || a, x = b === a ? 0 : (t - a[0]) / (b[0] - a[0]), k = a[1] + (b[1] - a[1]) * x * x * (3 - 2 * x);
  const d = c.getWorldDirection(c.position.clone()), far = Math.hypot(c.position.x, c.position.z) / Math.hypot(d.x, d.z);
  c.position.addScaledVector(d, far * (1 - k)); c.position.y = Math.max(0.42, c.position.y);
}
