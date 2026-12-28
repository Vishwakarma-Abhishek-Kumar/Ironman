// Dev-only: does the standing city still look exactly as it did? In the dev server's page, at the menu:
//   const s = await import('/tools/same.js'); await s.keep('before');   // then change code, reload
//   await s.compare('before');  // how many pixels of each view differ
// Whatever moves by itself (people, traffic, boats, trains, birds, the suit) is left out of the pictures.
import { SIGHT } from '/src/world/sight.js';
const HALF = 1456, PITCH = 104, line = (k) => -HALF + k * PITCH;
export const VIEWS = {
  plaza: [[52, 1, -42], [46, 3, -34], [80, 6, -120]],
  street: [[-714, 1, 50], [-713.8, 2.1, 47], [-718.5, 3.6, 0]],
  market: [[70, 1, -64], [69.5, 2.1, -62.5], [76.5, 1.5, -69.5]],
  roofs: [[126, 17, -180], [118, 18, -190], [40, 9, -262]],
  aerial: [[0, 150, 330], [0, 155, 340], [-40, 40, -60]],
  river: [[line(8) + 40, 20, 40], [line(8) + 75, 22, 90], [line(8) + 30, 2, -60]],
  harbour: [[1330, 30, 60], [1320, 34, 70], [1640, 10, -60]],
  hill: [[-HALF - 520, 40, 60], [-HALF - 514, 46, 80], [-HALF - 620, 30, -200]],
};
const W = 960, H = 540;
export const sight = { on: true }; // false: nothing is left out for being hidden or out of view

/** Everything three.js draws that belongs to this part of the game. */
export function parts(root, stop, out = new Set(), seen = new Set(), depth = 0) {
  if (!root || typeof root !== 'object' || seen.has(root) || depth > 5 || stop.has(root)) return out;
  seen.add(root);
  if (root.isObject3D) { out.add(root); return out; }
  if (ArrayBuffer.isView(root) || root.isTexture || root.isMaterial || root.isBufferGeometry) return out;
  for (const v of Array.isArray(root) ? root : root instanceof Map ? root.values() : Object.values(root)) parts(v, stop, out, seen, depth + 1);
  return out;
}

export function place(name) {
  const { game: g } = window.__sf, [at, cam, look] = VIEWS[name], c = g.city, pos = g.player.pos;
  pos.set(...at);
  g.camera.position.set(...cam); g.camera.lookAt(...look);
  g.camera.fov = 65; g.camera.aspect = W / H; g.camera.updateProjectionMatrix(); g.camera.updateMatrixWorld();
  if (sight.on !== false) { SIGHT.look(g.camera); if (c.skyline) c.skyline.eye.x = 1e9; } else SIGHT.on = false;
  c.updateTiles(pos); c.follow(pos); c.distant.last.x = 1e9; c.distant.update(pos);
  c.outskirts.update(pos, Infinity); c.outskirts.drawn.x = 1e9; c.outskirts.update(pos, Infinity);
  c.street.last.x = 1e9; c.street.update(pos); c.parked.refresh(); c.parked.update(pos); c.hawkers.last.x = 1e9; c.hawkers.update(pos);
  g.sky.follow(g.camera); c.boats.update(0, pos);
  c.conceal?.(g.camera.position, pos, g.sunDir, 120, sight.on === false);
  g.sun.position.copy(pos).addScaledVector(g.sunDir, 700); g.sun.target.position.copy(pos); g.sun.target.updateMatrixWorld();
  g.sun.shadow.needsUpdate = true;
}

export async function look(names = Object.keys(VIEWS)) {
  const { game: g, renderer: R } = window.__sf, c = g.city, gl = R.getContext(), out = {};
  const stop = new Set([g.scene, c.group, c, g]);
  const moving = [...parts([c.people, c.life, c.traffic, c.boats, c.metro, g.player, g.fx, g.pickups, g.atmosphere, g.rain], stop)];
  const was = moving.map((o) => o.visible), paused = g.paused;
  g.paused = true;
  R.setPixelRatio(1); R.setSize(W, H, false);
  for (const name of names) {
    place(name);
    moving.forEach((o) => { o.visible = false; });
    for (let i = 0; i < 2; i++) { c.lights?.update(R, g.camera); g.sun.shadow.needsUpdate = true; R.render(g.scene, g.camera); }
    const px = new Uint8Array(W * H * 4);
    gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px);
    out[name] = { px, calls: R.info.render.calls, triangles: R.info.render.triangles };
    await new Promise((r) => setTimeout(r));
  }
  moving.forEach((o, i) => { o.visible = was[i]; });
  g.paused = paused;
  return out;
}

export async function keep(tag) {
  const cache = await caches.open('same'), shots = await look();
  for (const [name, s] of Object.entries(shots)) await cache.put(`/same/${tag}/${name}`, new Response(s.px, { headers: { calls: s.calls, triangles: s.triangles } }));
  return Object.fromEntries(Object.entries(shots).map(([n, s]) => [n, [s.calls, s.triangles]]));
}

/** Whether leaving out what is hidden shows anywhere: views from many spots along the streets and over the roofs, with and without. */
export async function hidden(n = 40, { seed = 1, high = [2, 4, 9, 18, 40, 90] } = {}) {
  const out = [], g = window.__sf.game;
  let s = seed; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < n; i++) {
    const h = high[i % high.length], out1 = i % 3 === 2, x = out1 ? -HALF - 60 - Math.floor(rnd() * 12) * PITCH : line(1 + Math.floor(rnd() * 26)), z = line(1 + Math.floor(rnd() * 26)) + rnd() * 90, a = rnd() * 6.28;
    VIEWS.spot = [[x, h, z], [x + 1.5, h + 1, z], [x + 1.5 + Math.sin(a) * 50, h + 1 - (h > 15 ? 8 : 0), z + Math.cos(a) * 50]];
    sight.on = false; const all = (await look(['spot'])).spot;
    sight.on = true; const some = (await look(['spot'])).spot;
    let differ = 0;
    for (let k = 0; k < all.px.length; k += 4) if (Math.abs(all.px[k] - some.px[k]) + Math.abs(all.px[k + 1] - some.px[k + 1]) + Math.abs(all.px[k + 2] - some.px[k + 2]) > 24) differ++;
    out.push([i, h, Math.round(x), Math.round(z), differ, all.calls, some.calls, Math.round(all.triangles / 1000), Math.round(some.triangles / 1000)]);
  }
  delete VIEWS.spot;
  return out;
}

export async function compare(tag) {
  const cache = await caches.open('same'), shots = await look(), out = {};
  for (const [name, s] of Object.entries(shots)) {
    const res = await cache.match(`/same/${tag}/${name}`), old = new Uint8Array(await res.arrayBuffer());
    let differ = 0, most = 0;
    for (let i = 0; i < old.length; i += 4) {
      const d = Math.max(Math.abs(old[i] - s.px[i]), Math.abs(old[i + 1] - s.px[i + 1]), Math.abs(old[i + 2] - s.px[i + 2]));
      if (d) differ++;
      if (d > most) most = d;
    }
    out[name] = { differ, most, calls: [+res.headers.get('calls'), s.calls], triangles: [+res.headers.get('triangles'), s.triangles] };
  }
  return out;
}
