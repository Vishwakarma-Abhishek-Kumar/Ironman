// Dev-only: the model file by itself, freshly loaded, in the Hangar's light. In the dev server's page:
//   const p = await import('/tools/vikrant/portrait.js'); await p.run('face1');      // saves .shots/face1.jpg
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const HEAD = 1.765;
export const VIEWS = {
  front: [0, .06, HEAD, .78], quarter: [.62, -.12, HEAD, .78], side: [1.57, .05, HEAD, .78], other: [-.7, .1, HEAD, .78], back: [2.7, .2, HEAD, .78],
  full: [.45, .05, .93, 3.8], behind: [2.6, .1, .93, 3.8], flank: [1.57, .05, .93, 3.8], shin: [.5, .1, .35, 1.7], chest: [.3, .05, 1.42, 1.2],
};
export async function run(file, only = ['front', 'quarter', 'side', 'other', 'back', 'full'], { hood = false, light = false, size = 500, cols = 3 } = {}) {
  const { renderer, hangar } = window.__sf, { scene: model } = await new GLTFLoader().loadAsync(`/models/vikrant.glb?${Date.now()}`);
  model.traverse((o) => {
    if (!o.isMesh) return;
    const twin = /_light$/.test(o.name), name = o.name.replace('_light', '');
    o.visible = ['eyes', 'lashes'].includes(name) || (twin === light && !(/^(hood|hairHood)/.test(name) && !hood) && !(name === 'hairFree' && hood));
    o.frustumCulled = false; o.castShadow = o.receiveShadow = true;
  });
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x3a5078); scene.environment = hangar.scene.environment; scene.environmentIntensity = 0.35;
  const sun = new THREE.DirectionalLight(0xfff0dc, 2.6); sun.position.set(1.6, 3.2, 3); scene.add(sun, new THREE.HemisphereLight(0xbcd0ff, 0x6b5a48, 1.1), model);
  const sheet = document.createElement('canvas'); sheet.width = size * cols; sheet.height = size * Math.ceil(only.length / cols);
  const ink = sheet.getContext('2d'), cam = new THREE.PerspectiveCamera(30, 1, .05, 50), was = renderer.getSize(new THREE.Vector2()), ratio = renderer.getPixelRatio();
  renderer.setPixelRatio(1); renderer.setSize(size, size, false);
  only.forEach((v, i) => {
    const [a, up, y, d] = VIEWS[v]; cam.position.set(Math.sin(a) * d, y + up * d, Math.cos(a) * d); cam.lookAt(0, y, 0);
    renderer.render(scene, cam); ink.drawImage(renderer.domElement, (i % cols) * size, Math.floor(i / cols) * size);
  });
  renderer.setPixelRatio(ratio); renderer.setSize(was.x, was.y, false);
  await fetch('/__shot', { method: 'POST', headers: { 'x-name': file }, body: sheet.toDataURL('image/jpeg', .93) });
  model.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.map?.dispose(); o.material.dispose(); } });
}
