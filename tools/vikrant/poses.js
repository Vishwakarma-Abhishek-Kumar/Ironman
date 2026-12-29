// Dev-only: photographs the hero in the middle of his moves, close up. In the dev server's page:
//   const p = await import('/tools/vikrant/poses.js'); await p.run('v1');           // saves .shots/v1.jpg, a sheet
//   await p.run('v1', ['run', 'punch'], { hood: true });
import * as THREE from 'three';

const AIR = [-572, 80, 52];
const POSES = {
  hover: (k) => { k.air(); k.frame(20); },
  flight: (k) => { k.air([0, 0, -60]); k.hold('KeyW', 'ShiftLeft'); k.frame(30); },
  stand: (k) => { k.street(); k.frame(20); },
  walk: (k) => { k.street(); k.hold('KeyW'); k.frame(22); },
  run: (k) => { k.street(); k.hold('KeyW', 'ShiftLeft'); k.frame(26); },
  runB: (k) => { k.street(); k.hold('KeyW', 'ShiftLeft'); k.frame(31); },
  punch: (k) => { k.air(); k.drone(7); k.hold('KeyJ'); k.frame(7); },
  flip: (k) => { k.air(); k.drone(8); k.hold('KeyJ', 'KeyS'); for (let i = 0; i < 45 && k.g.melee.move?.kind !== 'flip'; i++) k.frame(1); k.frame(5); },
  guard: (k) => { k.air(); k.hold('KeyK'); k.frame(15); },
  fire: (k) => { k.air(); k.g.input.mouse = true; k.g.input.mouseDown = true; k.hold('Digit3'); k.frame(12); },
  tuck: (k) => { k.air(); k.tap('KeyV'); k.frame(9); },
  land: (k) => { k.place([52, 11, -42]); k.hold('KeyC'); k.g.input.pressed.add('KeyC'); k.frame(34); },
  slam: (k) => { k.place([0, 14, 50]); k.tap('KeyE'); k.frame(16); },
  discWind: (k) => { k.air(); k.drone(40); k.frame(2); k.tap('Digit2'); k.frame(2); },
  discFly: (k) => { k.air(); k.drone(40); k.frame(2); k.tap('Digit2'); k.frame(7); },
  bow: (k) => { k.street(); k.frame(3); k.hold('Digit3'); k.frame(24); },
  bowAir: (k) => { k.air(); k.hold('Digit3'); k.frame(24); },
  maceUp: (k) => { k.street(); k.frame(3); k.tap('KeyX'); k.frame(6); },
  maceDown: (k) => { k.street(); k.frame(3); k.tap('KeyX'); k.frame(12); },
};

export async function run(file, only = Object.keys(POSES), { hood = false, size = 360, high = 480, from = [0.7, 0.15], dist = 3.1, light = false, cols = 5, suit = 'vikrant', extra = {} } = {}) {
  const { game: g, renderer } = window.__sf, P = g.player, input = g.input;
  const { suitById } = await import('/src/suits/suits.js');
  g.start('free', 'veteran', suitById(suit));
  await P.model.ready;
  g.applyQuality();
  const k = {
    g,
    frame(n) { for (let i = 0; i < n; i++) { g.update(1 / 30); input.endFrame(); } },
    hold: (...c) => c.forEach((x) => input.keys.add(x)),
    tap(...c) { c.forEach((x) => { input.keys.add(x); input.pressed.add(x); }); k.frame(1); c.forEach((x) => input.keys.delete(x)); },
    place(at, vel = [0, 0, 0], grounded = false) {
      input.keys.clear(); input.mouseAlt = false; g.clearWorld();
      P.pos.set(...at); P.prevPos.copy(P.pos); P.vel.set(...vel); P.yaw = P.bodyYaw = 0; P.pitch = 0; P.grounded = grounded;
      P.energy = P.stats.maxEnergy; P.hp = P.stats.maxHp; P.fly = 0; g.snapCamera = true;
    },
    air: (vel) => k.place(AIR, vel),
    street: () => k.place([0, 0.98, 50], [0, 0, 0], true),
    drone: (d) => { const e = g.enemies.spawnDrone(P.pos.clone().add({ x: 0, y: 0, z: -d }), false, g.diff); e.hp = 900; return e; },
  };
  const all = { ...POSES, ...extra }, sheet = document.createElement('canvas'), rows = Math.ceil(only.length / cols);
  sheet.width = size * cols; sheet.height = high * rows;
  const ink = sheet.getContext('2d'), cam = new THREE.PerspectiveCamera(36, size / high, 0.05, 3000), old = renderer.getSize(new THREE.Vector2()), ratio = renderer.getPixelRatio();
  const out = {};
  only.forEach((name, i) => {
    try {
      all[name](k);
      P.model.setHood?.(hood); P.model.light(light);
      const root = P.model.root; root.updateMatrixWorld(true);
      const at = P.model.body.getWorldPosition(new THREE.Vector3()), a = root.rotation.y + from[0];
      const views = all[name].view || [dist, at.y + 0.05];
      cam.position.set(at.x + Math.sin(a) * views[0], views[1] + from[1] * views[0], at.z + Math.cos(a) * views[0]); cam.lookAt(at.x, views[1], at.z);
      cam.updateMatrixWorld(); g.sky.follow(cam);
      renderer.setPixelRatio(1); renderer.setSize(size, high, false);
      renderer.render(g.scene, cam);
      ink.drawImage(renderer.domElement, (i % cols) * size, Math.floor(i / cols) * high);
      ink.fillStyle = '#fff'; ink.font = '20px sans-serif'; ink.fillText(name, (i % cols) * size + 8, Math.floor(i / cols) * high + 24);
    } catch (e) { out[name] = String(e.stack).slice(0, 300); }
  });
  renderer.setPixelRatio(ratio); renderer.setSize(old.x, old.y, false);
  input.keys.clear(); g.stop();
  await fetch('/__shot', { method: 'POST', headers: { 'x-name': file }, body: sheet.toDataURL('image/jpeg', 0.9) });
  return out;
}
