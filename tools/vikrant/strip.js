// Dev-only: his movement as a film strip, from the side and from ahead. In the dev server's page:
//   const s = await import('/tools/vikrant/strip.js'); await s.strip('walk1', ['KeyW']);        // .shots/walk1.jpg
import * as THREE from 'three';

export async function strip(file, keys = [], { frames = 10, gap = 2, warm = 45, w = 190, h = 420, air = false, near = null } = {}) {
  const { game: g, renderer } = window.__sf, P = g.player;
  const { suitById } = await import('/src/suits/suits.js');
  g.start('free', 'veteran', suitById('vikrant')); await P.model.ready; g.clearWorld();
  P.pos.set(...(air ? [-572, 80, 52] : [0, 0.98, 60])); P.prevPos.copy(P.pos); P.vel.set(0, 0, 0); P.yaw = P.bodyYaw = P.pitch = 0; P.grounded = !air;
  const tick = (n) => { for (let i = 0; i < n; i++) { g.update(1 / 60); g.input.endFrame(); } };
  keys.forEach((k) => g.input.keys.add(k)); tick(warm);
  const sheet = document.createElement('canvas'); sheet.width = w * frames; sheet.height = h * 2;
  const ink = sheet.getContext('2d'), cam = new THREE.PerspectiveCamera(30, w / h, 0.05, 2000), was = renderer.getSize(new THREE.Vector2()), r = renderer.getPixelRatio(), out = [];
  renderer.setPixelRatio(1); renderer.setSize(w, h, false);
  for (let i = 0; i < frames; i++) {
    tick(gap); P.model.root.updateMatrixWorld(true);
    const at = P.model.root.getWorldPosition(new THREE.Vector3()), yaw = P.model.root.rotation.y;
    [Math.PI / 2, 0.15].forEach((a, row) => {
      cam.position.set(at.x + Math.sin(yaw + a) * 4.4, at.y + 0.25, at.z + Math.cos(yaw + a) * 4.4); cam.lookAt(at.x, at.y, at.z);
      if (near !== null) { const q = P.model.joints.arms[near].hand.getWorldPosition(new THREE.Vector3()); cam.position.set(q.x + Math.sin(yaw + a + i * 0.7) * 0.9, q.y + 0.1, q.z + Math.cos(yaw + a + i * 0.7) * 0.9); cam.lookAt(q.x, q.y - 0.08, q.z); }
      renderer.render(g.scene, cam); ink.drawImage(renderer.domElement, i * w, row * h);
    });
    out.push(+P.arsenalFist || 0);
  }
  keys.forEach((k) => g.input.keys.delete(k)); renderer.setPixelRatio(r); renderer.setSize(was.x, was.y, false);
  await fetch('/__shot', { method: 'POST', headers: { 'x-name': file }, body: sheet.toDataURL('image/jpeg', 0.9) });
  const A = g.moves.find((m) => m.arsenal);
  return { fist: A.arsenal.fist, gun: A.gunW, grounded: P.grounded, speed: P.speed };
}
