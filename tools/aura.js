// Dev-only: every suit in flight, seen from behind and from the front, at one time of day: .shots/<name>.jpg
export async function flight(name, time, ids, pose = 'hover') {
  const { game: g, renderer: R } = window.__sf, { SUITS, headsOf } = await import('/src/suits/suits.js'), P = g.player, N = 420, list = SUITS.filter((s) => ids.includes(s.id));
  const c = document.createElement('canvas'); c.width = N * list.length; c.height = N * 2; const ink = c.getContext('2d'), was = [R.domElement.width, R.domElement.height];
  g.settings.time = time; g.applyEnvironment(); await new Promise((f) => setTimeout(f, 2500));
  for (const [i, def] of list.entries()) {
    P.setHead(headsOf(def)[def.id === 'vikrant' ? 2 : 0]); g.start('free', 'veteran', def); await P.model.ready; g.clearWorld();
    P.pos.set(-572, 80, 52); P.prevPos.copy(P.pos); P.vel.set(0, 0, 0); P.grounded = false; g.snapCamera = true;
    if (pose === 'fly') g.input.keys.add('KeyW');
    for (let k = 0; k < 45; k++) g.update(1 / 30);
    g.input.keys.clear(); R.setPixelRatio(1); R.setSize(N, N, false); g.camera.aspect = 1; g.camera.clearViewOffset(); g.camera.updateProjectionMatrix();
    for (const [row, a] of [[0, 0.3], [1, Math.PI - 0.5]]) {
      const yaw = P.yaw + a, d = 2.3; g.camera.position.set(P.pos.x + Math.sin(yaw) * d, P.pos.y + 0.7, P.pos.z + Math.cos(yaw) * d); g.camera.lookAt(P.pos.x, P.pos.y + 0.05, P.pos.z); g.camera.updateMatrixWorld();
      R.render(g.scene, g.camera); ink.drawImage(R.domElement, i * N, row * N);
    }
  }
  R.setSize(...was, false); g.resize(...was);
  await fetch('/__shot', { method: 'POST', headers: { 'x-name': name }, body: c.toDataURL('image/jpeg', 0.92) });
}

/** Through the game's own camera: [suit, time, what he does] each, three to a row. */
export async function chase(name, list) {
  const { game: g, renderer: R } = window.__sf, { SUITS, headsOf } = await import('/src/suits/suits.js'), P = g.player, W = 800, H = 450, was = [R.domElement.width, R.domElement.height];
  const c = document.createElement('canvas'); c.width = W * 3; c.height = H * Math.ceil(list.length / 3); const ink = c.getContext('2d');
  for (const [i, [id, time, does]] of list.entries()) {
    const def = SUITS.find((s) => s.id === id); if (g.settings.time !== time) { g.settings.time = time; g.applyEnvironment(); await new Promise((f) => setTimeout(f, 2500)); }
    P.setHead(headsOf(def)[id === 'vikrant' ? 2 : 0]); g.start('free', 'veteran', def); await P.model.ready; g.clearWorld();
    P.pos.set(-572, 80, 52); P.prevPos.copy(P.pos); P.vel.set(0, 0, 0); P.grounded = false; g.snapCamera = true; R.setPixelRatio(1); R.setSize(W, H, false); g.resize(W, H);
    if (does === 'fast') { g.input.keys.add('KeyW'); g.input.keys.add('ShiftLeft'); }
    if (does === 'down') { P.pos.set(-572, 30, 52); P.vel.y = -5; g.input.keys.add('ControlLeft'); }
    for (let k = 0; k < (does === 'down' ? 160 : 60); k++) { if (does === 'power' && k === 30) { g.input.keys.add('Power:cloak'); g.input.pressed.add('Power:cloak'); } g.update(1 / 30); g.input.endFrame(); if (k === 30) g.input.keys.delete('Power:cloak'); }
    g.input.keys.clear(); g.render(null); ink.drawImage(R.domElement, (i % 3) * W, Math.floor(i / 3) * H, W, H);
  }
  R.setSize(...was, false); g.resize(...was);
  await fetch('/__shot', { method: 'POST', headers: { 'x-name': name }, body: c.toDataURL('image/jpeg', 0.92) });
}

/** All eight from ahead, glow off: bodies, heads, and how each outline lies on Vikrant's (white both, red only the suit, blue only he). Returns how much of the outline they share. */
export async function shapes(name, back = false) {
  const { game: g, renderer: R } = window.__sf, { SUITS, headsOf } = await import('/src/suits/suits.js'), THREE = await import('three'), P = g.player, N = 420, H = 840, was = [R.domElement.width, R.domElement.height];
  const c = document.createElement('canvas'); c.width = N * 8; c.height = H * 2 + N; const k = c.getContext('2d', { willReadFrequently: true }), said = []; let his = null;
  g.settings.time = 'day'; g.applyEnvironment();
  for (const [i, d] of SUITS.entries()) {
    P.setHead(headsOf(d)[d.id === 'vikrant' ? 2 : 0]); g.start('free', 'veteran', d); await P.model.ready; g.clearWorld();
    P.pos.set(-572, 80, 52); P.prevPos.copy(P.pos); P.vel.set(0, 0, 0); P.grounded = false; g.snapCamera = true;
    for (let n = 0; n < 40; n++) g.update(1 / 30);
    P.model.glowing(false); for (let n = 0; n < 25; n++) g.update(1 / 30);
    R.setPixelRatio(1); const m = P.model, C = g.camera, y = P.yaw + (back ? 0 : Math.PI);
    for (const j of [m.body, m.bank]) { j.rotation.set(0, 0, 0); } m.animate(3, 0.0001, 0, 0, 0); // all in one pose
    C.clearViewOffset(); C.fov = 30;
    const shot = (scene, w, h, far, up, top) => { R.setSize(w, h, false); C.aspect = w / h; C.updateProjectionMatrix(); C.position.set(P.pos.x + Math.sin(y) * far, P.pos.y + up, P.pos.z + Math.cos(y) * far); C.lookAt(P.pos.x, P.pos.y + up, P.pos.z); C.updateMatrixWorld(); R.render(scene, C); k.drawImage(R.domElement, i * N, top); };
    shot(g.scene, N, H, 4.2, 0, 0); shot(g.scene, N, N, 1.3, 0.72, H);
    const bare = new THREE.Scene(), home = m.root.parent; bare.background = new THREE.Color(1, 0, 1); bare.add(new THREE.AmbientLight(0xffffff, 1)); bare.add(m.root); m.setFlamesVisible(false);
    const off = []; m.root.traverse((o) => { if (o.visible && /glow|fire|ice|float/.test(o.name) && /^suit/.test(o.name)) { o.visible = false; off.push(o); } });
    shot(bare, N, H, 4.2, 0, H + N); off.forEach((o) => { o.visible = true; }); home.add(m.root);
    const px = k.getImageData(i * N, H + N, N, H), a = new Uint8Array(N * H); for (let q = 0; q < a.length; q++) a[q] = !(px.data[q * 4] > 200 && px.data[q * 4 + 1] < 60 && px.data[q * 4 + 2] > 200);
    his ||= a; let both = 0, any = 0, more = 0, less = 0; for (let q = 0; q < a.length; q++) { both += a[q] & his[q]; any += a[q] | his[q]; more += a[q] & !his[q]; less += !a[q] & his[q]; px.data.set(a[q] & his[q] ? [230, 230, 230, 255] : a[q] ? [255, 40, 40, 255] : his[q] ? [60, 120, 255, 255] : [16, 18, 28, 255], q * 4); }
    k.putImageData(px, i * N, H + N); said.push(`${d.id} ${(100 * both / any).toFixed(1)}% +${(100 * more / any).toFixed(1)} -${(100 * less / any).toFixed(1)}`);
  }
  R.setSize(...was, false); await fetch('/__shot', { method: 'POST', headers: { 'x-name': name }, body: c.toDataURL('image/jpeg', 0.92) }); return said.join(' | ');
}
