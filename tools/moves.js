// Dev-only: presses each move's keys in the running game and reports whether the move happened.
//   const m = await import('/tools/moves.js'); await m.check();
// Nothing here ships: the build does not include tools/.

async function setup(rate = 30) {
  const { game: g } = window.__sf;
  const { SUITS } = await import('/src/suits/suits.js');
  g.start('free', 'veteran', g.player.def || SUITS[0]);
  await g.player.model.ready;
  const P = g.player, city = g.city, input = g.input;
  const foot = 0.98 * P.def.build.scale;
  const RIVER = -572; // open air over the water
  const out = {};

  const frame = (n = 1) => { for (let i = 0, k = Math.max(1, Math.round((n * rate) / 30)); i < k; i++) { g.update(1 / rate); input.endFrame(); } };
  const hold = (...codes) => codes.forEach((c) => input.keys.add(c));
  const free = () => { input.keys.clear(); input.mouseAlt = false; };
  const tap = (...codes) => {
    codes.forEach((c) => { input.keys.add(c); input.pressed.add(c); });
    frame();
    codes.forEach((c) => input.keys.delete(c));
  };
  const place = (x, y, z, { grounded = false, vel = [0, 0, 0], yaw = 0 } = {}) => {
    free();
    g.clearWorld();
    P.pos.set(x, y, z); P.prevPos.copy(P.pos); P.vel.set(...vel);
    P.yaw = P.bodyYaw = yaw; P.pitch = 0; P.grounded = grounded;
    P.energy = P.stats.maxEnergy; P.hp = P.stats.maxHp; P.powerless = false;
    P.rollT = 0; P.rollCd = 0; P.fly = 0; g.dashCd = 0; g.snapCamera = true;
  };
  const air = (opts) => place(RIVER, 80, 52, opts);
  const street = (opts) => place(0, foot, 50, { grounded: true, ...opts });
  const drone = (ahead) => g.enemies.spawnDrone(P.pos.clone().add({ x: 0, y: 0, z: -ahead }), false, g.diff);
  const sound = () => [P.pos.x, P.pos.y, P.pos.z, P.vel.length()].every(Number.isFinite) && !city.pointInside(P.pos);
  const test = (name, fn) => {
    try {
      const ok = fn();
      out[name] = ok === true && sound() ? 'ok' : { got: ok, inside: city.pointInside(P.pos), y: +P.pos.y.toFixed(1) };
    } catch (e) { out[name] = String(e.stack).split('\n').slice(0, 3).join(' | '); }
  };

  return { g, P, city, input, foot, RIVER, out, frame, hold, free, tap, place, air, street, drone, sound, test };
}

/** `rate` is the frames a second to pretend: 12 checks that slow frames lose nothing. */
export async function check(rate = 30) {
  const { g, P, city, input, foot, RIVER, out, frame, hold, free, tap, place, air, street, drone, test } = await setup(rate);

  // a building face to the +x side of open ground, for the wall moves
  let wall = null;
  for (let z = 30; z < 400 && !wall; z += 7) {
    for (let x = 14; x < 300; x += 0.5) {
      if ([-3, 0, 3].every((o) => city.pointInside({ x, y: 14, z: z + o }) && !city.pointInside({ x: x - 3, y: 14, z: z + o }))) { wall = { x, z }; break; }
    }
  }

  test('takeoff', () => { street(); tap('Space'); hold('Space'); frame(15); free(); frame(25); return !P.grounded && !P.leap; });
  test('loop', () => { air({ vel: [0, 0, -40] }); tap('KeyU'); const began = !!g.tricks.move; frame(90); return began && !g.tricks.move; });
  test('roll', () => { air(); tap('KeyA'); frame(2); tap('KeyA'); return P.rollT > 0; });
  test('corkscrew', () => { air({ vel: [0, 0, -40] }); hold('KeyD'); tap('KeyV'); const began = !!g.tricks.move; frame(40); return began; });
  test('frontflip', () => { air(); tap('KeyV'); const began = !!g.tricks.move; frame(30); return began; });
  test('backvault', () => { air(); const y = P.pos.y; hold('KeyS'); tap('KeyV'); free(); frame(15); return P.pos.y > y; });
  test('reversal', () => { air({ vel: [0, 0, -40] }); tap('KeyZ'); frame(15); return Math.abs(Math.cos(P.yaw) + 1) < 0.2; });
  test('wallkick', () => { place(wall.x - P.radius - 0.7, 14, wall.z); tap('Space'); frame(3); return P.vel.x < -5; });
  test('skid', () => {
    place(0, foot + 2, 120, { vel: [0, 0, -35] }); hold('KeyW', 'KeyC'); frame(2);
    const began = !!g.tricks.move?.skid; frame(75); return began && P.grounded;
  });
  test('thrustersOff', () => { place(RIVER, 140, 52); tap('KeyF'); frame(30); const fell = P.pos.y < 130; tap('KeyF'); return fell && !g.maneuvers.off; });
  test('clouds', () => { air(); tap('Digit7'); frame(100); return P.pos.y > 400; });
  test('pier', () => { air(); tap('KeyG'); frame(5); return P.pos.x > 1500; });
  test('home', () => { air(); tap('KeyI'); frame(5); return Math.abs(P.pos.x - city.plaza.x) < 30; });
  test('launch', () => {
    let roof = null;
    for (let x = -300; x < 300 && !roof; x += 9) {
      for (let z = -300; z < 300; z += 9) {
        const h = city.heightAt(x, z, 600);
        if (h > 25 && h < 250 && [[3, 0], [-3, 0], [0, 3], [0, -3]].every(([a, b]) => Math.abs(city.heightAt(x + a, z + b, 600) - h) < 0.1)) { roof = { x, z, h }; break; }
      }
    }
    place(roof.x, roof.h + foot, roof.z, { grounded: true }); frame(2); hold('KeyW', 'ShiftLeft'); frame(30);
    return !P.grounded && P.speed > 30;
  });
  test('brake', () => { place(RIVER, 250, 52, { vel: [0, 0, -70] }); hold('KeyW'); frame(2); P.vel.set(0, 0, -70); free(); frame(30); return P.speed < 8; });
  test('drift', () => {
    place(RIVER, 250, 52, { vel: [0, 0, -60] }); hold('AltLeft', 'KeyD'); frame(15);
    const began = !!g.maneuvers.drift; free(); frame(2); return began && P.speed > 55;
  });
  test('dash', () => { air(); tap('KeyB'); frame(3); return P.speed > 60; });
  test('kneel', () => { place(52, foot + 10, -42); hold('KeyC'); input.pressed.add('KeyC'); frame(45); return P.grounded && Math.abs(P.pos.y - foot) < 0.5; });

  test('focus', () => { air(); const e = drone(25); tap('Tab'); return g.melee.focus === e; });
  test('combo', () => { air(); const e = drone(7); hold('KeyJ'); frame(30); return !e.alive || e.hp < e.maxHp; });
  test('kneeflip', () => {
    air(); drone(8).hp = 500; hold('KeyJ', 'KeyS');
    for (let i = 0; i < 45; i++) { frame(); if (g.melee.move?.kind === 'flip') return true; }
    return false;
  });
  test('parry', () => { air(); frame(2); tap('KeyK'); const hp = P.hp; P.damage(20, P.pos.clone()); return P.hp === hp; });
  test('guard', () => { air(); hold('KeyK'); frame(20); const hp = P.hp; P.damage(20, P.pos.clone()); return P.hp < hp && P.hp > hp - 10; });
  test('dodge', () => { street(); hold('KeyA'); tap('KeyL'); return g.melee.move?.kind === 'dodge'; });
  test('backroll', () => { street(); hold('KeyS'); tap('KeyL'); const began = g.melee.move?.kind === 'backroll'; frame(30); return began; });

  // the mouse: turn the wheel to a power, then press the right button
  const pick = (power) => { for (let i = 0; i < 20 && g.picker.picked !== power; i++) { input.scroll = 1; frame(); } return g.picker.picked === power; };
  const right = (n = 1) => { input.mouseAlt = input.altPressed = true; frame(n); };
  const letGo = () => { input.mouseAlt = false; frame(); };
  const A = g.abilities;
  test('beams', () => { air(); pick('beams'); right(4); const on = A.beamsOn; letGo(); return on && !A.beamsOn; });
  test('mouse corebeam', () => { air(); pick('corebeam'); right(); const on = !!A.core; letGo(); frame(45); return on; });
  test('mouse disc', () => { air(); pick('disc'); right(); letGo(); frame(12); const on = !!A.arsenal.flying; frame(100); return on; });
  test('mouse bow', () => { air(); pick('bow'); right(20); const on = A.arsenal.pose === 'bow'; letGo(); frame(2); return on && A.arsenal.arrows.length > 0; });
  test('mouse sweep', () => { air(); pick('sweep'); right(); const on = !!A.sweeping; letGo(); frame(60); return on; });
  test('mouse mace', () => { street(); pick('mace'); right(); const on = A.arsenal.pose === 'mace'; letGo(); frame(40); return on; });
  test('mouse slam', () => { place(0, foot + 30, 50); pick('slam'); place(0, foot + 30, 50); right(); const on = !!A.slam; letGo(); frame(90); return on && !A.slam; });
  test('mouse shockring', () => { air(); A.cd.burst = 0; pick('shockring'); right(); letGo(); return A.cd.burst > 0; });
  test('mouse ward', () => { air(); pick('ward'); right(); letGo(); return A.wardHits > 0; });
  test('mouse grapple', () => {
    pick('grapple'); place(wall.x - 40, 14, wall.z, { yaw: -Math.PI / 2 }); A.cd.grapple = 0; frame(3); right();
    const began = !!A.reel; frame(10); const held = !!A.reel; letGo(); return began && held;
  });
  test('mouse carthrow', () => {
    pick('carthrow'); A.cd.carthrow = 0; street(); frame(2);
    const c = city.traffic.cars.find((car) => !car.hidden && Math.abs(car.axis === 'x' ? car.s : car.line) < 600);
    place(c.axis === 'x' ? c.s : c.line, foot, (c.axis === 'x' ? c.line : c.s) + 7, { grounded: true }); right(); letGo();
    const lifted = A.carrying; pick('ward'); frame(20); right(); letGo(); frame(30); // whatever is picked, it throws
    return lifted && !A.carrying;
  });
  test('E punches', () => { air(); const e = drone(7); input.pressed.add('KeyE'); hold('KeyE'); frame(30); free(); return !e.alive || e.hp < e.maxHp; });
  test('Q blocks', () => { air(); input.pressed.add('KeyQ'); hold('KeyQ'); frame(20); const hp = P.hp; P.damage(20, P.pos.clone()); free(); return P.hp < hp && P.hp > hp - 10; });
  test('Q dodges', () => { street(); hold('KeyA'); tap('KeyQ'); return g.melee.move?.kind === 'dodge'; });
  test('S+Q rolls back', () => { street(); hold('KeyS'); tap('KeyQ'); const k = g.melee.move?.kind; frame(30); return k === 'backroll'; });
  for (const k in A.cd) A.cd[k] = 0;
  test('corebeam', () => { air(); tap('Digit1'); const began = !!g.abilities.core; frame(45); return began; });
  test('disc', () => { air(); tap('Digit2'); frame(12); const out = !!g.abilities.arsenal.flying; frame(100); return out && !g.abilities.arsenal.flying; }); // thrown at nothing, it comes back
  test('bow', () => { air(); hold('Digit3'); frame(20); const drawn = g.abilities.arsenal.pose === 'bow'; free(); frame(2); return drawn && g.abilities.arsenal.arrows.length > 0; });
  test('sweep', () => { air(); tap('Digit4'); const began = !!g.abilities.sweeping; frame(60); return began; });
  test('ward', () => { air(); tap('Digit5'); const hp = P.hp; P.damage(20, P.pos.clone()); return P.hp === hp && g.abilities.wardHits === 2; });
  test('grapple', () => {
    place(wall.x - 40, 14, wall.z, { yaw: -Math.PI / 2 }); frame(3); tap('Digit6');
    const began = !!g.abilities.reel; hold('Digit6'); frame(10); return began;
  });
  test('shockring', () => { air(); tap('Power:shockring'); frame(3); return g.abilities.cd.burst > 0; });
  test('mace', () => { street(); frame(2); tap('KeyX'); const began = g.abilities.arsenal.pose === 'mace'; frame(40); return began && !g.abilities.arsenal.swing; });
  test('slam', () => { place(0, foot + 30, 50); g.abilities.cd.burst = 0; tap('Power:slam'); const began = !!g.abilities.slam; frame(90); return began && !g.abilities.slam; });
  test('carthrow', () => {
    street(); frame(2);
    const c = city.traffic.cars.find((car) => !car.hidden && Math.abs(car.axis === 'x' ? car.s : car.line) < 600);
    const x = c.axis === 'x' ? c.s : c.line, z = c.axis === 'x' ? c.line : c.s;
    place(x, foot, z + 7, { grounded: true }); tap('KeyT');
    const lifted = g.abilities.carrying; frame(20); tap('KeyT'); frame(30);
    return lifted && !g.abilities.carrying;
  });

  g.stop();
  return out;
}

/** One picture per move, mid-action and seen from the side, saved as .shots/moves.jpg. */
export async function sheet() {
  const { g, P, input, foot, RIVER, frame, hold, free, tap, place, air, street, drone } = await setup();
  const renderer = window.__sf.renderer;
  const W = 384, H = 540, COLS = 5;
  const page = Object.assign(document.createElement('canvas'), { width: W * COLS, height: H * 3 });
  const ctx = page.getContext('2d');
  const size = renderer.getSize(new (g.camOffset.constructor)()), was = { w: size.x, h: size.y, ratio: renderer.getPixelRatio() };
  const poses = [
    ['hero landing', () => { place(52, foot + 10, -42); hold('KeyC'); input.pressed.add('KeyC'); frame(30); }],
    ['punch', () => { street(); frame(2); hold('KeyJ'); frame(5); }],
    ['knee', () => { air(); drone(8).hp = 500; hold('KeyJ', 'KeyS'); for (let i = 0; i < 45 && g.melee.move?.kind !== 'knee'; i++) frame(); frame(4); }],
    ['guard', () => { street(); frame(2); hold('KeyK'); frame(12); }],
    ['skid', () => { place(0, foot + 2, 120, { vel: [0, 0, -35] }); hold('KeyW', 'KeyC'); frame(18); }],
    ['loop', () => { air({ vel: [0, 0, -40] }); tap('KeyU'); frame(20); }],
    ['corkscrew', () => { air({ vel: [0, 0, -40] }); hold('KeyD'); tap('KeyV'); frame(8); }],
    ['free fall', () => { place(RIVER, 140, 52); tap('KeyF'); frame(20); }],
    ['air brake', () => { place(RIVER, 250, 52, { vel: [0, 0, -70] }); hold('KeyW'); frame(2); P.vel.set(0, 0, -70); free(); frame(6); }],
    ['air dash', () => { air(); tap('KeyB'); frame(4); }],
    ['twin beams', () => { air(); hold('Power:beams'); frame(8); }],
    ['core beam', () => { air(); tap('Digit1'); frame(14); }],
    ['bow', () => { air(); hold('Digit3'); frame(12); }],
    ['ward', () => { air(); tap('Digit5'); frame(8); }],
    ['car throw', () => {
      street(); frame(2);
      const c = g.city.traffic.cars.find((car) => !car.hidden && Math.abs(car.axis === 'x' ? car.s : car.line) < 600);
      place(c.axis === 'x' ? c.s : c.line, foot, (c.axis === 'x' ? c.line : c.s) + 7, { grounded: true }); tap('KeyT'); frame(20);
    }],
  ];
  poses.forEach(([name, run], i) => {
    run();
    const c = g.camera, keep = { aspect: c.aspect, fov: c.fov };
    c.position.set(P.pos.x + 5.5, P.pos.y + 1, P.pos.z - 2.5); c.lookAt(P.pos.x, P.pos.y, P.pos.z - 0.8);
    c.aspect = W / H; c.fov = 50; c.updateProjectionMatrix();
    g.sky.follow(c);
    renderer.setPixelRatio(1); renderer.setSize(W, H, false);
    renderer.render(g.scene, c);
    const x = (i % COLS) * W, y = Math.floor(i / COLS) * H;
    ctx.drawImage(renderer.domElement, x, y, W, H);
    ctx.fillStyle = '#000'; ctx.fillRect(x, y, W, 30);
    ctx.fillStyle = '#fff'; ctx.font = '20px sans-serif'; ctx.fillText(name, x + 8, y + 22);
    Object.assign(c, keep); c.updateProjectionMatrix();
  });
  renderer.setPixelRatio(was.ratio); renderer.setSize(was.w, was.h, false);
  g.stop();
  await fetch('/__shot', { method: 'POST', headers: { 'x-name': 'moves' }, body: page.toDataURL('image/jpeg', 0.9) });
  return poses.length;
}
