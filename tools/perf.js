// Dev-only: times one frame at a fixed drawing size, and what switching parts of the scene off saves.
//   const p = await import('/tools/perf.js'); await p.stage(); await p.compare({...});
// Nothing here ships: the build does not include tools/.

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** A fixed, repeatable scene: free flight from the plaza, day and clear, at w x h. */
export async function stage(w = 1920, h = 1080) {
  const { game: g, renderer: R } = window.__sf;
  g.settings.time = 'day'; g.settings.weather = 'clear'; g.applyEnvironment();
  await sleep(1500);
  g.start('free', 'veteran', g.player.def);
  await g.player.model.ready;
  R.setPixelRatio(1); R.setSize(w, h, false);
  g.camera.aspect = w / h; g.camera.updateProjectionMatrix();
  for (let i = 0; i < 45; i++) g.update(1 / 30);
  g.paused = true;
}

const pixel = new Uint8Array(4);
/** Median milliseconds of `n` draws, each forced to finish by reading a pixel back. */
export function time(n = 9) {
  const { game: g, renderer: R } = window.__sf, gl = R.getContext();
  const draw = () => { R.render(g.scene, g.camera); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel); };
  draw(); draw();
  const list = [];
  for (let i = 0; i < n; i++) { const t = performance.now(); draw(); list.push(performance.now() - t); }
  return list.sort((a, b) => a - b)[n >> 1];
}

/**
 * Each case is [apply, undo]. Cases are interleaved with the untouched frame, so a laptop that
 * speeds up or throttles during the run shifts both alike.
 */
export async function compare(cases, rounds = 3) {
  const base = [], out = {};
  for (let k = 0; k < rounds; k++) {
    for (const [name, [apply, undo]] of Object.entries(cases)) {
      base.push(time());
      apply();
      (out[name] ||= []).push(time());
      undo();
      await sleep(0);
    }
  }
  const mid = (l) => +[...l].sort((a, b) => a - b)[l.length >> 1].toFixed(1);
  return { base: mid(base), with: Object.fromEntries(Object.entries(out).map(([k, v]) => [k, mid(v)])) };
}

/** Meshes drawn now whose material or geometry passes `test`. */
export function pick(test) {
  const out = [];
  window.__sf.game.scene.traverse((o) => {
    if (!(o.isMesh || o.isPoints) || !o.visible) return;
    const m = Array.isArray(o.material) ? o.material[0] : o.material;
    const key = `${m.name || m.type}|${m.customProgramCacheKey?.() || ''}`;
    if (test(o, m, key)) out.push(o);
  });
  return out;
}
export const hidden = (list) => [() => list.forEach((o) => { o.visible = false; }), () => list.forEach((o) => { o.visible = true; })];

/**
 * The real frame rate while the game runs itself (start a flight first), with where each frame goes:
 * game logic, the drawing call, and the data re-sent to the graphics card.
 */
export async function live(ms = 5000) {
  const { game: g, renderer: R } = window.__sf, gl = R.getContext();
  let bytes = 0, draws = 0, drawMs = 0, updateMs = 0, last = 0, on = true;
  const frames = [];
  const tick = (t) => { if (last) frames.push(t - last); last = t; if (on) requestAnimationFrame(tick); };
  const send = gl.bufferSubData.bind(gl);
  gl.bufferSubData = (...a) => { bytes += a.length > 4 && a[4] ? a[4] * a[2].BYTES_PER_ELEMENT : a[2].byteLength; send(...a); };
  const render = R.render, update = g.update;
  R.render = function (...a) { const t = performance.now(); render.apply(this, a); if (a[0] === g.scene) { drawMs += performance.now() - t; draws++; } };
  g.update = function (...a) { const t = performance.now(); update.apply(this, a); updateMs += performance.now() - t; };
  requestAnimationFrame(tick);
  await sleep(ms);
  on = false; delete gl.bufferSubData; R.render = render; delete g.update;
  const sorted = [...frames].sort((a, b) => a - b);
  return {
    fps: +(1000 / (frames.reduce((s, x) => s + x, 0) / frames.length)).toFixed(1),
    median: +sorted[sorted.length >> 1].toFixed(1),
    drawMs: +(drawMs / draws).toFixed(1), updateMs: +(updateMs / draws).toFixed(1),
    uploadMB: +(bytes / draws / 1048576).toFixed(2), height: R.domElement.height,
  };
}
