// Dev-only: a suit-up frame by frame, as a sheet of pictures: .shots/<name>.jpg
//   const b = await import('/tools/births.js'); await b.sheet('fire', 'firestorm', [0.5, 1, 2])
export async function sheet(name, id, times, { w = 480, h = 300, across = 6, sound = false } = {}) {
  const { hangar: H, renderer: R } = window.__sf, { SUITS, headsOf } = await import('/src/suits/suits.js'), def = SUITS.find((s) => s.id === id);
  const c = document.createElement('canvas'); c.width = w * across; c.height = h * Math.ceil(times.length / across); const k = c.getContext('2d'); k.font = 'bold 15px sans-serif'; k.fillStyle = '#fff';
  const update = H.update.bind(H); H.update = () => {}; // the page's own loop waits
  if (H.change) H.change = null;
  const { buildSuit } = await import('/src/suits/model.js'), suit = buildSuit(def); await suit.ready; H.setSuit(def, suit, headsOf(def)[0]);
  H.audio = sound ? H.audio : null; H.playSuitUp(); for (let i = 0; i < 400 && !H.show?.run; i++) await new Promise((f) => setTimeout(f, 50));
  const was = [R.domElement.width, R.domElement.height], ratio = R.getPixelRatio(); R.setPixelRatio(1); R.setSize(w, h, false); H.camera.aspect = w / h; H.camera.clearViewOffset(); H.camera.updateProjectionMatrix();
  let t = 0, most = 0, calls = 0; const DT = 1 / 40;
  for (const [i, at] of times.entries()) {
    while (t < at - 1e-6) { const d = Math.min(DT, at - t); update(d); t += d; }
    H.camera.clearViewOffset(); H.camera.aspect = w / h; H.camera.updateProjectionMatrix(); const x = (i % across) * w, y = Math.floor(i / across) * h; R.render(H.scene, H.camera); calls = Math.max(calls, R.info.render.calls); most = Math.max(most, R.info.render.triangles);
    k.drawImage(R.domElement, x, y, w, h); k.fillText(`${at}  ${H.show?.caption || '-'}`, x + 8, y + h - 10);
  }
  R.setPixelRatio(ratio); R.setSize(...was, false); H.update = update;
  await fetch('/__shot', { method: 'POST', headers: { 'x-name': name }, body: c.toDataURL('image/jpeg', 0.9) });
  return `${id} calls ${calls} triangles ${most}`;
}

/** Starts, skips, switches and leaves the shows in every order that a player may, and says what was left behind. */
export async function unruly() {
  const { hangar: H } = window.__sf, { SUITS } = await import('/src/suits/suits.js'), nap = (t) => new Promise((f) => setTimeout(f, t)), bad = [], card = (id) => document.querySelector(`.s-card[data-suit=${id}]`).click(), skip = document.getElementById('hSuitUp');
  const settled = async () => { for (let i = 0; i < 200 && (H.change || H.on < 1); i++) await nap(50); };
  const clean = (what) => { const p = H.suit.root.position, b = H.suit.cradle(), u = b?.u; if (p.x || p.z || !H.suit.root.visible || H.suit.bank.position.y || (b && b.held) || (u && u.bornShell.value)) bad.push(`${what}: ${JSON.stringify([p.x, p.z, H.suit.root.visible, H.suit.bank.position.y, b?.held])}`); };
  const size = () => { let n = 0; H.scene.traverse(() => n++); return n; };
  await settled(); H.stopSuitUp(); const first = {};
  for (const s of [...SUITS, ...SUITS]) { // each twice: skipped early the first time, in its finish the second
    card(s.id); await settled(); if (H.def.id !== s.id) bad.push(`${s.id} did not come`);
    const was = size(); skip.click(); for (let i = 0; i < 100 && !H.show?.run; i++) await nap(30);
    if (!H.show?.run) bad.push(`${s.id} no show`);
    if (first[s.id]) H.show.t = H.show.run.total * 0.62;
    await nap(350); skip.click(); await nap(80); clean(`${s.id} ${first[s.id] ? 'late' : 'early'}`); if (size() !== was) bad.push(`${s.id} left ${size() - was} things`);
    first[s.id] = true;
  }
  card('shadow'); await settled(); skip.click(); await nap(1200); H.show.t = 5.2; await nap(200); card('void'); await settled(); await nap(100); clean('shadow to void in the show'); if (H.show || H.def.id !== 'void') bad.push('void did not follow');
  card('quantum'); card('omega'); card('frost'); await settled(); if (H.def.id !== 'frost') bad.push('frost was last'); clean('three in a row');
  skip.click(); await nap(900); H.show && (H.show.t = H.show.run.total - 0.1); await nap(500); clean('to the end'); if (H.show) bad.push('did not end');
  skip.click(); document.getElementById('hangarBack').click(); await nap(500); clean('left at once'); if (H.show) bad.push('went on in the menu');
  await nap(2500); if (H.suit.cradle()?.u.bornAt.value < 1) bad.push('left half made');
  return bad.length ? `BAD ${bad.join(' | ')}` : 'all clean';
}

/** Milliseconds to draw a frame, the card made to finish it: the middle one and the slowest of each show. */
export async function pace(ids) {
  const { hangar: H, renderer: R } = window.__sf, { SUITS, headsOf } = await import('/src/suits/suits.js'), { buildSuit } = await import('/src/suits/model.js'), gl = R.getContext(), px = new Uint8Array(4), said = [], update = H.update.bind(H); H.update = () => {};
  for (const id of ids) {
    const def = SUITS.find((s) => s.id === id), suit = buildSuit(def); await suit.ready; H.change = null; H.setSuit(def, suit, headsOf(def)[0]); H.playSuitUp(); for (let i = 0; i < 400 && !H.show?.run; i++) await new Promise((f) => setTimeout(f, 50));
    const all = []; while (H.show) { const a = performance.now(); update(1 / 30); R.render(H.scene, H.camera); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); all.push([performance.now() - a, H.show?.t || 0]); }
    const s = [...all].sort((a, b) => a[0] - b[0]), top = s.at(-1); said.push(`${id} ${s[s.length >> 1][0].toFixed(1)} / 95% ${s[Math.floor(s.length * 0.95)][0].toFixed(1)} / worst ${top[0].toFixed(0)} at ${top[1].toFixed(1)}`);
  }
  H.update = update; return said.join(' | ');
}
