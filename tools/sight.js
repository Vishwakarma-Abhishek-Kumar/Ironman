// Dev-only: a picture of the running game from anywhere, at any hour, saved to .shots/. In a flight:
//   const s = await import('/tools/sight.js'); await s.see('n1', { time: 'night', at: [-1300, 477, -1300], yaw: 1 });
export async function see(name, { time, weather = 'clear', at, yaw = 0, pitch = 0, fov = 70, size = [1280, 608], suit = false } = {}) {
  const { game: g, renderer: R } = window.__sf, { applyEnvironment } = await import('/src/world/lighting.js'), was = [g.settings.time, g.settings.weather];
  const update = g.update, render = g.render; g.update = g.render = () => {};
  Object.assign(g.settings, { time: time || was[0], weather }); applyEnvironment(g);
  await new Promise((r) => setTimeout(r, 1500)); // the photo sky
  const c = g.city, P = g.player, C = g.camera;
  P.pos.set(...at); P.model.root.visible = suit;
  c.outskirts.drawn.x = 1e9; c.outskirts.update(P.pos, Infinity); c.updateTiles(P.pos); c.follow(P.pos); c.street.last.x = 1e9; c.street.update(P.pos); c.parked.refresh(); c.parked.update(P.pos);
  R.setPixelRatio(1); R.setSize(...size, false); C.aspect = size[0] / size[1]; C.fov = fov; C.near = 1; C.updateProjectionMatrix();
  C.position.set(at[0], at[1] + 2, at[2]); C.rotation.set(pitch, yaw, 0, 'YXZ'); C.updateMatrixWorld();
  g.sky.follow(C); g.sun.position.copy(P.pos).addScaledVector(g.sunDir, 700); g.sun.target.position.copy(P.pos); g.sun.target.updateMatrixWorld(); g.sun.shadow.needsUpdate = true;
  if (c.skyline) { c.skyline.eye.x = 1e9; c.pace = 0; c.eyeWas?.copy(C.position); c.conceal(C.position, P.pos, g.sunDir, 120, g.settings.quality === 'ultra'); }
  render.call(g, null);
  const data = R.domElement.toDataURL('image/jpeg', 0.9);
  const res = await fetch('/__shot', { method: 'POST', headers: { 'x-name': name }, body: data });
  Object.assign(g.settings, { time: was[0], weather: was[1] }); applyEnvironment(g); P.model.root.visible = true;
  g.update = update; g.render = render;
  return [res.status, g.sunDir.toArray().map((v) => +v.toFixed(2))];
}
