// Lays the hero, as the Hangar shows him, beside and over the reference head sheet, lined up by eyes and chin.
// In the Hangar, from the browser's console:  await (await import('/tools/vikrant/match.js')).heads('name')
// The sheet is .shots/ref_heads.png; the pictures go to .shots/<name>.jpg (all) and <name>_<view>.jpg (1080 x 1920).

// Which part of the sheet; in it, a point to line up (across: the eyes' middle, the near eye, the near eye), the eyes' height
// and the chin's; and from where he is seen
const VIEWS = {
  front: [[0, 0, 368, 470], 192, 205, 372, 0],
  quarter: [[370, 0, 335, 470], 188, 202, 365, -0.65],
  side: [[705, 0, 315, 470], 225, 198, 358, -1.57],
};
const save = (name, canvas) => fetch('/__shot', { method: 'POST', headers: { 'x-name': name }, body: canvas.toDataURL('image/jpeg', 0.93) });

export async function heads(name) {
  const { hangar: h, renderer: r } = window.__sf, { root, joints } = h.suit, cam = h.camera.clone(), V = cam.position.constructor;
  const sheet = new Image(); sheet.src = '/.shots/ref_heads.png'; await sheet.decode();
  h.stopSuitUp(); // from here to the last picture nothing may wait: he would move on
  for (let i = 0; i < 50; i++) { h.rotY = h.targetRot = 0; h.update(1 / 40); }
  joints.head.rotation.set(0, 0, 0); joints.torso.rotation.set(0, 0, 0); // he looks straight ahead, as on the sheet
  root.updateMatrixWorld(true);
  const look = new V(0, 0, 1).transformDirection(joints.head.matrixWorld), yaw = Math.atan2(look.x, look.z); // the way he stands may turn him a little
  const mesh = {}; root.traverse((o) => { if (o.isSkinnedMesh) mesh[o.name] = o; });
  const eyes = [new V(), new V()], count = [0, 0], v = new V(), chin = new V(0, 9, 0), front = new V(); // the last: the front of his right eye, which is what is seen from the side
  front.w = -9;
  const each = (m, fn) => { for (let i = 0; i < m.geometry.attributes.position.count; i++) fn(i, m.geometry.attributes.position); };
  each(mesh.eyes, (i, p) => { const k = +(p.getX(i) < 0); eyes[k].add(mesh.eyes.getVertexPosition(i, v)); count[k]++; });
  eyes.forEach((e, k) => e.divideScalar(count[k]).applyMatrix4(mesh.eyes.matrixWorld));
  const ahead = Math.max(...Array.from({ length: mesh.eyes.geometry.attributes.position.count }, (_, i) => mesh.eyes.geometry.attributes.position.getZ(i)));
  each(mesh.skin, (i, p) => { if (Math.abs(p.getX(i)) < 0.012 && p.getZ(i) > ahead - 0.012) { mesh.skin.getVertexPosition(i, v).applyMatrix4(mesh.skin.matrixWorld); if (v.y < chin.y) chin.copy(v); } });
  const W = 368, H = 470, K = 2, all = document.createElement('canvas'), g = all.getContext('2d'), one = document.createElement('canvas'), o = one.getContext('2d');
  all.width = W * K * 3; all.height = H * K * 3; one.width = 1080; one.height = 1920;
  each(mesh.eyes, (i, p) => { if (p.getX(i) < 0 && p.getZ(i) > front.w - 1e-6) { front.w = p.getZ(i); front.copy(mesh.eyes.getVertexPosition(i, v)); } });
  front.applyMatrix4(mesh.eyes.matrixWorld);
  const ratio = r.getPixelRatio(), middle = eyes[0].clone().add(eyes[1]).multiplyScalar(0.5);
  r.setPixelRatio(1); r.setSize(1500, 1920, false);
  const done = [];
  let row = 0;
  for (const [view, [[x, y, w, hh], ax, ay, chinY, turn]] of Object.entries(VIEWS)) {
    cam.aspect = 1500 / 1920; cam.fov = 9; cam.updateProjectionMatrix();
    cam.position.set(middle.x + Math.sin(turn + yaw) * 3.2, middle.y, middle.z + Math.cos(turn + yaw) * 3.2); cam.lookAt(middle); cam.updateMatrixWorld();
    r.render(h.scene, cam);
    const on = (p) => { const q = p.clone().project(cam); return [(q.x + 1) * 750, (1 - q.y) * 960]; };
    const near = turn ? front : middle, [ex, ey] = on(near), k = (chinY - ay) / (on(chin)[1] - ey);
    const draw = (c, left, top, s) => c.drawImage(r.domElement, left + (ax - ex * k) * s, top + (ay - ey * k) * s, 1500 * k * s, 1920 * k * s);
    const cell = (col, fn) => { g.save(); g.beginPath(); g.rect(col * W * K, row * H * K, W * K, H * K); g.clip(); g.translate(col * W * K, row * H * K); fn(); g.restore(); };
    const ref = () => g.drawImage(sheet, x, y, w, hh, 0, 0, w * K, hh * K);
    cell(0, ref); cell(1, () => draw(g, 0, 0, K)); cell(2, () => { ref(); g.globalAlpha = 0.5; draw(g, 0, 0, K); });
    o.fillRect(0, 0, 1080, 1920); draw(o, 540 - (w / 2) * 2.9, 300, 2.9); done.push(save(`${name}_${view}`, one));
    row++;
  }
  r.setPixelRatio(ratio); r.setSize(innerWidth, innerHeight, false);
  await Promise.all([...done, save(name, all)]);
  return { yaw, eyes: eyes.map((e) => e.toArray().map((n) => +n.toFixed(3))), chin: chin.toArray().map((n) => +n.toFixed(3)) };
}
