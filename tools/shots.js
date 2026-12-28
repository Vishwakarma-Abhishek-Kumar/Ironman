// Dev-only prepared shots, 1080x1920. In the dev server's page:
//   const s = await import('/tools/shots.js'); await s.run('r1');
// saves .shots/r1-<name>.jpg for every shot, or only those named: s.run('r1', ['hero']).
// Returns what each frame cost. Nothing here ships: the build does not include tools/.

import { SIGHT } from '/src/world/sight.js';

const W = 1080, H = 1920;
const HALF = 1456, PITCH = 104;
const lineAt = (k) => -HALF + k * PITCH;

// where the player is, where the camera is and what it looks at
const SHOTS = {
  hero: { player: [22, 34, 96], yaw: 0.35, cam: [23.5, 35, 101.5], look: [9, 31, 60], fov: 62 },
  rooftop: { player: [126, 17, -180], cam: [118, 18, -190], look: [40, 9, -262], fov: 70 },
  street: { player: [-714, 1, 50], cam: [-713.8, 2.1, 47], look: [-718.5, 3.6, 0], fov: 64 },
  metro: { player: [30, 1, -205], cam: [24, 3.2, -196], look: [2, 8.5, -250], fov: 66 },
  aerial: { player: [0, 150, 330], cam: [0, 155, 340], look: [-40, 40, -60], fov: 62 },
  market: { player: [70, 1, -64], cam: [69.5, 2.1, -62.5], look: [76.5, 1.5, -69.5], fov: 60 },
  temple: { player: [-128, 1, -306], cam: [-122, 4, -302], look: [-156, 20, -364], fov: 66 },
  river: { player: [lineAt(8) + 40, 20, 40], cam: [lineAt(8) + 75, 22, 90], look: [lineAt(8) + 30, 2, -60], fov: 65 },
  bank: { player: [lineAt(8) + 90, 3, 30], cam: [lineAt(8) + 84, 3.4, 44], look: [lineAt(8) + 30, 3, -60], fov: 65 },
  hill: { player: [-HALF - 520, 40, 60], cam: [-HALF - 514, 46, 80], look: [-HALF - 620, 30, -200], fov: 62 },
  sunward: { player: [-300, 1, -40], cam: [-306, 2.6, -53], look: [-250, 12, -20], fov: 70 },
  chai: { job: 'cart' },
  crowd: { crowd: true },
  rider: { rider: true },
};

const settle = (ms) => new Promise((r) => setTimeout(r, ms));

/** `extra`: more shots, in the same form as SHOTS. */
export async function run(prefix = 'shot', only, { time = 'day', weather = 'clear', extra = {} } = {}) {
  const { game: g, renderer } = window.__sf;
  const suit = g.player.def || (await import('/src/suits/suits.js')).SUITS[0];
  if (g.settings.time !== time || g.settings.weather !== weather) { g.settings.time = time; g.settings.weather = weather; g.applyEnvironment(); await settle(4000); }
  g.start('free', 'veteran', suit);
  g.applyQuality();
  const out = {};
  for (const [name, shot] of Object.entries({ ...SHOTS, ...extra })) {
    if (only && !only.includes(name)) continue;
    out[name] = await take(g, renderer, `${prefix}-${name}`, shot);
  }
  g.stop();
  return out;
}

async function take(g, renderer, file, shot) {
  const life = g.city.people.life;
  let { player, cam, look, fov = 60 } = shot;
  const step = (n) => {
    for (let i = 0; i < n; i++) {
      g.player.pos.set(...player);
      g.player.vel.set(0, 0, 0);
      g.player.yaw = shot.yaw || 0;
      g.player.energy = g.player.stats.maxEnergy;
      g.update(1 / 30);
    }
  };
  let R = null;
  // a rider keeps moving, so the camera is placed on them again just before the frame
  const frame = () => {
    const fx = R.axis === 'x' ? R.dir : 0, fz = R.axis === 'z' ? R.dir : 0;
    cam = [R.x + fx * 6 + fz * 3, 2.4, R.z + fz * 6 - fx * 3];
    look = [R.x + fx * 1, 1, R.z + fz * 1];
  };
  if (shot.crowd) { // the nearest shopper in the market street, among the others
    player = [70, 1, -200.5]; cam = [70, 5, -200]; look = [70, 0, -204];
    step(40);
    const near = g.city.people.near.filter((p) => p.r < 0.5).sort((a, b) => Math.hypot(a.x - 70, a.z + 197) - Math.hypot(b.x - 70, b.z + 197))[0];
    if (!near) return 'none found';
    look = [near.x - 1, 1.15, near.z]; cam = [near.x + 2.8, 1.75, near.z + 2.4]; player = [near.x + 7, 1, near.z + 3]; fov = 54;
  }
  if (shot.job || shot.rider) {
    player = [0, 1, 0]; cam = [0, 5, 0]; look = [0, 0, 0];
    step(4);
    if (shot.job) {
      const props = [...life.blocks.values()].flatMap((b) => b.props).filter((p) => p.name === shot.job);
      const p = props.sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z))[0];
      if (!p) return 'none found';
      const ox = Math.sin(p.yaw), oz = Math.cos(p.yaw); // towards the road
      const [out, side] = shot.job === 'shelter' ? [3, 5.5] : shot.job === 'works' ? [2.6, 6] : [7, 4];
      cam = [p.x + ox * out + oz * side, 3.1, p.z + oz * out - ox * side];
      look = [p.x, 1.1, p.z];
    } else {
      R = life.riders.filter((r) => !r.idle).sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z))[0];
      if (!R) return 'none found';
      frame();
    }
    player = [look[0] + 3, 1, look[2] + 3];
    fov = 52;
  }
  step(24);
  await settle(900); // models and textures still arriving
  step(shot.rider ? 1 : 12);
  if (R) frame();

  const c = g.camera, was = { aspect: c.aspect, fov: c.fov, near: c.near, ratio: renderer.getPixelRatio() };
  const size = renderer.getSize(new (g.camOffset.constructor)());
  const sw = size.x, sh = size.y;
  c.position.set(...cam); c.lookAt(...look);
  c.aspect = W / H; c.fov = fov; c.near = 0.3; c.updateProjectionMatrix();
  g.sky.follow(c);
  c.updateMatrixWorld(); // the crowd is posed for this camera, as it would be for the player's
  SIGHT.look(c); // and nothing in its view is left out
  g.city.update(0, g.city.t, g.player.pos);
  g.city.conceal(c.position, g.player.pos, g.sunDir, 120, true);
  g.city.people.camera = c;
  g.city.people.update(0, g.player.pos, g.city.traffic.clock);
  // the suit stays out of the pictures that are not about it
  g.player.model.root.visible = file.endsWith('-hero');
  renderer.setPixelRatio(1); renderer.setSize(W, H, false);
  g.city.lights?.update(renderer, c);
  const t0 = performance.now();
  if (g.settings.quality === 'ultra') { g.drawFrame(c); g.drawFrame(c); } else g.drawFrame(c); // the mirror needs the shadow map first
  g.finishFrame(c); // the glow of High quality, as in play
  renderer.getContext().finish();
  const ms = performance.now() - t0;
  const { calls, triangles } = renderer.info.render;
  const url = renderer.domElement.toDataURL('image/jpeg', 0.88);
  g.player.model.root.visible = true;
  renderer.setPixelRatio(was.ratio); renderer.setSize(sw, sh, false);
  Object.assign(c, { aspect: was.aspect, fov: was.fov, near: was.near }); c.updateProjectionMatrix();
  await fetch('/__shot', { method: 'POST', headers: { 'x-name': file }, body: url });
  return { calls, triangles, ms: Math.round(ms) };
}
