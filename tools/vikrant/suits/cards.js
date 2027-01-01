// Dev-only: the suits' pictures on the gallery cards, cut out, taken of the models in the game. In the dev server's page:
//   const c = await import('/tools/vikrant/suits/cards.js'); await c.portraits(); // .shots/big-<suit>.jpg (PNG inside)
//   await c.sheet('suits');                                                      // all of them, front and back, to look over
// then: python tools/vikrant/suits/cards.py
import * as THREE from 'three';
import { SUITS, headsOf } from '/src/suits/suits.js';
import { buildSuit } from '/src/suits/model.js';

const save = (name, url) => fetch('/__shot', { method: 'POST', headers: { 'x-name': name }, body: url });

async function studio(size, draw) {
  const { renderer, hangar } = window.__sf, scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(24, 1, 0.05, 50);
  scene.environment = hangar.scene.environment; scene.environmentIntensity = 0.5;
  const key = new THREE.DirectionalLight(0xfff0dc, 2.8), rim = new THREE.DirectionalLight(0x8fc4ff, 3.2);
  key.position.set(1.6, 3.2, 3); rim.position.set(-2.5, 2, -2.5);
  scene.add(key, rim, new THREE.HemisphereLight(0xbcd0ff, 0x4b4a58, 1));
  for (const def of SUITS) {
    const suit = buildSuit(def); await suit.ready;
    suit.setHead(headsOf(def)[0], true); suit.update?.(0.016);
    scene.add(suit.root);
    await renderer.compileAsync(scene, cam);
    const was = renderer.getSize(new THREE.Vector2()), ratio = renderer.getPixelRatio();
    renderer.setPixelRatio(1); renderer.setSize(size, size, false);
    await draw(def, suit, (bg, a, y, d) => { scene.background = new THREE.Color(bg); cam.position.set(Math.sin(a) * d, y + 0.08 * d, Math.cos(a) * d); cam.lookAt(0, y, 0); renderer.render(scene, cam); return renderer.domElement; });
    renderer.setPixelRatio(ratio); renderer.setSize(was.x, was.y, false);
    scene.remove(suit.root); suit.dispose();
  }
}
const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d', { willReadFrequently: true })]; };

export async function sheet(name, size = 440) {
  const [c, ink] = canvas(size * 8, size * 2); let n = 0;
  await studio(size, (def, suit, shoot) => { ink.drawImage(shoot(0x3a5078, 0.3, 0.05, 5.3), n * size, 0); ink.drawImage(shoot(0x3a5078, 2.75, 0.05, 5.3), n++ * size, size); });
  await save(name, c.toDataURL('image/jpeg', 0.92));
}

/** One suit from near and far, on the dark of a card: `.shots/<name>.jpg`. */
export async function look(id, name, head) {
  const { renderer, hangar } = window.__sf, def = SUITS.find((s) => s.id === id), suit = buildSuit(def), N = 640; await suit.ready;
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(24, 1, 0.05, 50), [c, ink] = canvas(N * 3, N * 2);
  scene.background = new THREE.Color(0x070a1c); scene.environment = hangar.scene.environment; scene.environmentIntensity = 0.35;
  const key = new THREE.DirectionalLight(0xdfe6ff, 1.5); key.position.set(1.4, 3.2, 2.4); scene.add(key, suit.root, new THREE.HemisphereLight(0x9fb4ff, 0x20182c, 0.5));
  suit.setHead(head || headsOf(def)[0], true); suit.setFlamesVisible?.(false); suit.glowing(false); suit.animate(1, 0.016, 0, 0, 0);
  await renderer.compileAsync(scene, cam);
  const was = renderer.getSize(new THREE.Vector2()), ratio = renderer.getPixelRatio(); renderer.setPixelRatio(1); renderer.setSize(N, N, false);
  [[-0.35, 0.56, 2.3], [0, 0.78, 1.0], [0.1, 0, 5], [0.9, 0.5, 2.4], [3.14, 0.45, 2.6], [1.57, 0.5, 2.4]].forEach(([a, y, d], i) => {
    cam.position.set(Math.sin(a) * d, y + 0.03 * d, Math.cos(a) * d); cam.lookAt(0, y, 0); renderer.render(scene, cam); ink.drawImage(renderer.domElement, (i % 3) * N, Math.floor(i / 3) * N);
  });
  renderer.setPixelRatio(ratio); renderer.setSize(was.x, was.y, false); suit.dispose();
  await save(name, c.toDataURL('image/jpeg', 0.93));
}

/** One suit cut out for its card, chest up and large: `.shots/big-<id>.jpg` (a PNG). cards.py puts its light round it. */
export async function portrait(id, a = -0.32, y = 0.60, d = 2.35, size = 1200) {
  const { renderer, hangar } = window.__sf, def = SUITS.find((s) => s.id === id), suit = buildSuit(def); await suit.ready;
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(24, 1, 0.05, 50), glow = def.colors.glow;
  scene.environment = hangar.scene.environment; scene.environmentIntensity = 0.22;
  const key = new THREE.DirectionalLight(0xdfe6ff, 1.5); key.position.set(-0.6, 2.4, 3.2); scene.add(key, suit.root, new THREE.HemisphereLight(0x9fb4ff, 0x20182c, 0.7));
  for (const x of [-2.6, 2.6]) { const rim = new THREE.DirectionalLight(glow, 5); rim.position.set(x, 1.6, -2); scene.add(rim); }
  suit.setHead(id === 'vikrant' ? 'helmet' : headsOf(def)[0], true); suit.setFlamesVisible?.(false); suit.glowing(false); suit.animate(1, 0.016, 0, 0, 0);
  await renderer.compileAsync(scene, cam);
  const was = renderer.getSize(new THREE.Vector2()), ratio = renderer.getPixelRatio(), [c, ink] = canvas(size, size); renderer.setPixelRatio(1); renderer.setSize(size, size, false);
  cam.position.set(Math.sin(a) * d, y + 0.05 * d, Math.cos(a) * d); cam.lookAt(0, y, 0);
  const grab = (bg) => { scene.background = new THREE.Color(bg); renderer.render(scene, cam); ink.drawImage(renderer.domElement, 0, 0); return ink.getImageData(0, 0, size, size); };
  const on = grab(0x000000), q = grab(0xffffff).data, p = on.data;
  for (let i = 0; i < p.length; i += 4) {
    const al = 255 - Math.max(0, Math.min(q[i] - p[i], q[i + 1] - p[i + 1], q[i + 2] - p[i + 2]));
    for (let k = 0; k < 3; k++) p[i + k] = al ? Math.min(255, (p[i + k] * 255) / al) : 0;
    p[i + 3] = al;
  }
  ink.putImageData(on, 0, 0); renderer.setPixelRatio(ratio); renderer.setSize(was.x, was.y, false); suit.dispose();
  await save(`big-${id}`, c.toDataURL('image/png'));
}

/** Every suit chest up, side by side: `.shots/big-<id>.jpg` for each. */
export async function portraits(ids = SUITS.map((s) => s.id)) { for (const id of ids) await portrait(id, -0.34, 0.685, 1.78, 900); }
/** All seven faces from ahead, and below them as phones draw them: `.shots/<name>.jpg`. */
export async function faces(name, N = 480) {
  const { renderer, hangar } = window.__sf, [c, ink] = canvas(N * 4, N * 4), scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(24, 1, 0.05, 50);
  scene.background = new THREE.Color(0x070a1c); scene.environment = hangar.scene.environment; scene.environmentIntensity = 0.35;
  const key = new THREE.DirectionalLight(0xdfe6ff, 1.5); key.position.set(1.4, 3.2, 2.4); scene.add(key, new THREE.HemisphereLight(0x9fb4ff, 0x20182c, 0.5));
  const was = renderer.getSize(new THREE.Vector2()), ratio = renderer.getPixelRatio(), count = {}; renderer.setPixelRatio(1); renderer.setSize(N, N, false);
  for (const [i, def] of SUITS.slice(1).entries()) {
    const suit = buildSuit(def); await suit.ready; suit.setHead(headsOf(def)[0], true); suit.setFlamesVisible?.(false); suit.glowing(false); suit.animate(1, 0.016, 0, 0, 0); scene.add(suit.root); await renderer.compileAsync(scene, cam);
    for (const light of [false, true]) {
      suit.light(light); const [a, y, d] = light ? [0.5, 0.35, 2.9] : [0.12, 0.76, 1.15]; cam.position.set(Math.sin(a) * d, y, Math.cos(a) * d); cam.lookAt(0, y, 0);
      renderer.render(scene, cam); ink.drawImage(renderer.domElement, (i % 4) * N, (Math.floor(i / 4) + light * 2) * N, N, N); count[def.id + (light ? ' phone' : '')] = renderer.info.render.triangles;
    }
    suit.dispose(); scene.remove(suit.root);
  }
  renderer.setPixelRatio(ratio); renderer.setSize(was.x, was.y, false); await save(name, c.toDataURL('image/jpeg', 0.93)); return count;
}

/** The six heads large, from ahead, an angle and the side: `.shots/<name>.jpg`. */
export async function heads(name, ids = ['firestorm', 'frost', 'quantum', 'void', 'celestial', 'omega'], N = 420) {
  const { renderer, hangar } = window.__sf, [c, ink] = canvas(N * ids.length, N * 3), scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(20, 1, 0.05, 50);
  scene.background = new THREE.Color(0x070a1c); scene.environment = hangar.scene.environment; scene.environmentIntensity = 0.35;
  const key = new THREE.DirectionalLight(0xdfe6ff, 1.9); key.position.set(-0.8, 2.2, 2.6); scene.add(key, new THREE.HemisphereLight(0x9fb4ff, 0x20182c, 0.7));
  const was = renderer.getSize(new THREE.Vector2()), ratio = renderer.getPixelRatio(); renderer.setPixelRatio(1); renderer.setSize(N, N, false);
  for (const [i, id] of ids.entries()) {
    const suit = buildSuit(SUITS.find((s) => s.id === id)); await suit.ready; suit.setHead('helmet', true); suit.setFlamesVisible?.(false); suit.glowing(false); suit.animate(1, 0.016, 0, 0, 0); scene.add(suit.root); await renderer.compileAsync(scene, cam);
    for (const [k, a] of [0, -0.5, -1.5].entries()) { cam.position.set(Math.sin(a), 0.78, Math.cos(a) * 1 + 0.03); cam.lookAt(0, 0.76, 0.03); renderer.render(scene, cam); ink.drawImage(renderer.domElement, i * N, k * N, N, N); }
    suit.dispose(); scene.remove(suit.root);
  }
  renderer.setPixelRatio(ratio); renderer.setSize(was.x, was.y, false); await save(name, c.toDataURL('image/jpeg', 0.93));
}
