// Dev-only: the graphics settings timed in turns, on the same flight down a street. In a running flight:
//   const p = await import('/tools/pace.js'); await p.race(['high', 'low']);
// frame: time from one frame to the next; update and draw: the processor's share; gpu: the graphics card's own clock.
// The quicker fifth of the frames is what is told: other programs only ever make a frame slower.
const quick = (l) => +([...l].sort((a, b) => a - b)[Math.floor(l.length / 5)] ?? 0).toFixed(1);

export async function race(names = ['high', 'low'], { rounds = 3, ms = 1500, size = [1280, 720], set } = {}) {
  if (window.__sf.state !== 'playing') throw new Error('start a flight first');
  const { game: g, renderer: R } = window.__sf, gl = R.getContext(), ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
  const update = g.update, render = g.render, before = g.settings.quality, out = {};
  g.update = g.render = () => {}; // the page's own loop stands by
  for (let round = 0; round < rounds; round++) for (const name of names) {
    const o = out[name] ||= { frame: [], update: [], draw: [], gpu: [] };
    g.settings.quality = name.split('-')[0]; g.applyQuality(); set?.(name);
    R.setPixelRatio(1); R.setSize(...size, false);
    g.player.pos.set(52, 14, -42); g.player.vel.set(0, 0, 0); g.player.yaw = 0.4;
    await g.prepare(); update.call(g, 1 / 30); render.call(g, null); gl.finish(); // a change to or from Ultra builds every shader anew
    const queries = [], start = performance.now();
    let last = 0;
    for (let now = start; now < start + 500 + ms;) {
      now = await new Promise(requestAnimationFrame);
      const count = now > start + 500; // the first half second settles
      if (last && count) o.frame.push(now - last);
      last = now;
      g.player.pos.set(52 + (now - start) * 0.02, 14, -42 - (now - start) * 0.02); g.player.energy = 100;
      const a = performance.now();
      update.call(g, 1 / 30);
      const b = performance.now(), q = gl.createQuery();
      gl.beginQuery(ext.TIME_ELAPSED_EXT, q); render.call(g, null); gl.endQuery(ext.TIME_ELAPSED_EXT);
      if (count) { o.update.push(b - a); o.draw.push(performance.now() - b); }
      queries.push([q, count]);
      while (queries.length && gl.getQueryParameter(queries[0][0], gl.QUERY_RESULT_AVAILABLE)) {
        const [done, counts] = queries.shift();
        if (counts) o.gpu.push(gl.getQueryParameter(done, gl.QUERY_RESULT) / 1e6);
        gl.deleteQuery(done);
      }
    }
    o.calls = R.info.render.calls; o.triangles = R.info.render.triangles;
  }
  delete g.update; delete g.render;
  g.settings.quality = before; g.applyQuality();
  return Object.fromEntries(Object.entries(out).map(([k, o]) => [k, { frame: quick(o.frame), fps: +(1000 / quick(o.frame)).toFixed(0), slowest: +Math.max(...o.frame).toFixed(0), update: quick(o.update), draw: quick(o.draw), gpu: quick(o.gpu), calls: o.calls, triangles: o.triangles }]));
}
