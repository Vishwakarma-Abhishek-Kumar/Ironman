// Dev-only prepared shots, 1080x1920. In the dev server's page:
//   const s = await import('/tools/shots.js'); await s.run('r1');
// saves .shots/r1-<name>.jpg for every shot, or only those named: s.run('r1', ['hero']).
// Returns what each frame cost. Nothing here ships: the build does not include tools/.

const W = 1080, H = 1920;
const HALF = 1456, PITCH = 104;
const lineAt = (k) => -HALF + k * PITCH;

// where the player is, where the camera is and what it looks at
const SHOTS = {
  hero: { player: [-0.6, 70, 103], yaw: 0, cam: [-1.6, 70.6, 108.4], look: [2.5, 71, 60], fov: 62 },
  avenue: { player: [6, 1, 60], cam: [-7, 2.2, 76], look: [2, 14, -20], fov: 68 },
  aerial: { player: [0, 210, 320], cam: [0, 215, 330], look: [0, 60, -60], fov: 65 },
  river: { player: [lineAt(8) + 40, 26, 40], cam: [lineAt(8) + 75, 28, 90], look: [lineAt(8) + 30, 2, -60], fov: 65 },
  harbour: { player: [HALF + 130, 30, 40], cam: [HALF + 110, 34, 110], look: [HALF + 260, 0, -40], fov: 65 },
  outskirts: { player: [-HALF - 520, 1, 60], cam: [-HALF - 514, 3, 80], look: [-HALF - 520, 8, -10], fov: 68 },
  vendor: { job: 'cart' },
  works: { job: 'works' },
  queue: { job: 'shelter' },
  rider: { rider: true },
};

const settle = (ms) => new Promise((r) => setTimeout(r, ms));

export async function run(prefix = 'shot', only) {
  const { game: g, renderer } = window.__sf;
  const suit = g.player.def || (await import('/src/suits/suits.js')).SUITS[0];
  if (g.settings.time !== 'day') { g.settings.time = 'day'; g.settings.weather = 'clear'; g.applyEnvironment(); await settle(4000); }
  g.start('free', 'veteran', suit);
  g.applyQuality();
  const out = {};
  for (const [name, shot] of Object.entries(SHOTS)) {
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
  g.city.people.camera = c;
  g.city.people.update(0, g.player.pos, g.city.traffic.clock);
  // the suit stays out of the pictures that are not about it
  g.player.model.root.visible = file.endsWith('-hero');
  renderer.setPixelRatio(1); renderer.setSize(W, H, false);
  const t0 = performance.now();
  renderer.render(g.scene, c);
  g.finishFrame(); // the glow of High quality, as in play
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
