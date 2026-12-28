// Dev-only: what is drawn, and how much of it, from the prepared views. In a running flight or at the menu:
//   const d = await import('/tools/drawn.js'); d.drawn('aerial');
// Every draw call is put down to the part of the city it belongs to: [calls, thousands of triangles, the same in shadow].
import { place, VIEWS } from '/tools/same.js';

function owners(g) {
  const map = new Map(), seen = new Set([g.scene, g.city.group]);
  const walk = (v, name, depth) => {
    if (!v || typeof v !== 'object' || seen.has(v) || depth > 4 || ArrayBuffer.isView(v)) return;
    seen.add(v);
    if (v.isObject3D) { map.set(v, name); return; }
    if (v.isTexture || v.isMaterial || v.isBufferGeometry || v.isScene || v.isWebGLRenderer || v === g.city || v === g) return;
    const list = v instanceof Map || Array.isArray(v) ? [...v.values()] : Object.entries(v);
    if (v instanceof Map || Array.isArray(v)) list.forEach((x) => walk(x, name, depth + 1)); else for (const [k, x] of list) walk(x, depth < 2 ? `${name}.${k}` : name, depth + 1);
  };
  for (const [k, v] of Object.entries(g.city)) walk(v, k, 0);
  for (const [k, v] of Object.entries(g)) if (v !== g.city) walk(v, `game.${k}`, 1);
  return map;
}

export function drawn(name = 'aerial', { size = [1280, 720], least = 4 } = {}) {
  const { game: g, renderer: R } = window.__sf, map = owners(g), out = new Map(), orig = R.renderBufferDirect;
  if (name in VIEWS) place(name);
  R.setPixelRatio(1); R.setSize(...size, false); g.camera.aspect = size[0] / size[1]; g.camera.updateProjectionMatrix();
  const label = (o) => {
    let n = o, l;
    while (n && !(l = map.get(n))) n = n.parent;
    const p = o.geometry.index ?? o.geometry.attributes.position;
    return `${l || o.parent?.name || o.parent?.type}|${o.isInstancedMesh ? 'i' : 'm'}${Math.round(p.count / 3)}|${o.name || o.material.name || ''}`;
  };
  R.renderBufferDirect = function (camera, scene, geometry, material, object, group) {
    const p = geometry.index ?? geometry.attributes.position, r = geometry.drawRange;
    const n = Math.min(p.count, r.count, group ? group.count : Infinity) / 3 * (object.isInstancedMesh ? object.count : 1);
    const k = label(object), e = out.get(k) || [0, 0, 0, 0], s = scene === null || camera !== g.camera ? 2 : 0;
    e[s]++; e[s + 1] += n; out.set(k, e);
    return orig.apply(this, arguments);
  };
  g.sun.shadow.needsUpdate = true;
  try { R.render(g.scene, g.camera); } finally { R.renderBufferDirect = orig; }
  const all = [...out].map(([k, e]) => [k, e[0], Math.round(e[1] / 1000), e[2], Math.round(e[3] / 1000)]).sort((a, b) => b[2] + b[4] - a[2] - a[4]);
  const sum = all.reduce((t, e) => t.map((v, i) => v + e[i + 1]), [0, 0, 0, 0]);
  return { sum, list: all.filter((e) => e[2] + e[4] >= least).map((e) => e.join(' ')) };
}
