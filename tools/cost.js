// Dev-only: what a part of the picture costs the graphics card. In a running flight (at the menu the Hangar is drawn too):
//   const c = await import('/tools/cost.js');
//   await c.still({ now: () => {}, bare: () => c.drop([mesh]) }, ['street', 'roofs']);
// The same still frame is drawn over and over, the variants taking turns, and close to the quickest is told:
// other programs only ever make a frame slower. Each variant is set up by its function and undone by what that returns.
import { place, VIEWS } from '/tools/same.js';

export function drop(roots) {
  const was = new Map();
  for (const r of roots) r.traverse((o) => { if (!was.has(o)) { was.set(o, o.layers.mask); o.layers.mask = 0; } });
  return () => { for (const [o, m] of was) o.layers.mask = m; };
}

export async function still(variants, names = Object.keys(VIEWS), { turns = 8, size = [1920, 1080], shadow = true } = {}) {
  const { game: g, renderer: R } = window.__sf, gl = R.getContext(), ext = gl.getExtension('EXT_disjoint_timer_query_webgl2'), out = {};
  if (window.__sf.state !== 'playing') throw new Error('start a flight first');
  const update = g.update, render = g.render; g.update = g.render = () => {};
  R.setPixelRatio(1); R.setSize(...size, false);
  for (const name of names) {
    place(name);
    g.camera.aspect = size[0] / size[1]; g.camera.updateProjectionMatrix();
    const got = Object.fromEntries(Object.keys(variants).map((k) => [k, { gpu: [], cpu: [] }]));
    for (let t = -1; t < turns; t++) for (const [k, set] of Object.entries(variants)) {
      const undo = set(name);
      for (let i = 0; i < 3; i++) {
        const q = gl.createQuery(), a = performance.now();
        gl.beginQuery(ext.TIME_ELAPSED_EXT, q);
        g.sun.shadow.needsUpdate = shadow;
        render.call(g, null);
        gl.endQuery(ext.TIME_ELAPSED_EXT);
        const cpu = performance.now() - a;
        got[k].calls = R.info.render.calls; got[k].tris = Math.round(R.info.render.triangles / 1000);
        gl.flush();
        while (!gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) await new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = r; c.port2.postMessage(0); });
        if (t >= 0 && i) { got[k].gpu.push(gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6); got[k].cpu.push(cpu); }
        gl.deleteQuery(q);
      }
      undo?.();
    }
    const quick = (l) => +l.sort((x, y) => x - y)[Math.floor(l.length / 12)].toFixed(1);
    out[name] = Object.fromEntries(Object.entries(got).map(([k, o]) => [k, `gpu ${quick(o.gpu)} cpu ${quick(o.cpu)} calls ${o.calls} ${o.tris}k`]));
  }
  delete g.update; delete g.render;
  return out;
}
