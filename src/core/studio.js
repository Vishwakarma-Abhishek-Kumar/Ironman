import * as THREE from 'three';

/**
 * A dark photo-studio environment: black room, a large overhead softbox,
 * two tall strip lights and coloured accent panels. Used for reflections so
 * armor reads as polished metal rather than flat plastic.
 */
export function makeStudioEnv(renderer, { accent = 0x3fe0ff, warm = 0xffa64d, brightness = 1 } = {}) {
  const scene = new THREE.Scene();
  const room = new THREE.Mesh(new THREE.BoxGeometry(30, 16, 30), new THREE.MeshBasicMaterial({ color: 0x07090d, side: THREE.BackSide }));
  room.position.y = 6;
  scene.add(room);
  const panel = (w, h, color, intensity, pos, rot) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(intensity * brightness), side: THREE.DoubleSide }));
    m.position.set(...pos);
    m.rotation.set(...rot);
    scene.add(m);
  };
  panel(10, 6, 0xffffff, 6, [0, 13.5, 2], [Math.PI / 2, 0, 0]);          // overhead softbox
  panel(1.2, 12, 0xffffff, 5, [-9, 6, 4], [0, Math.PI / 2.6, 0]);        // left strip
  panel(1.2, 12, 0xeaf4ff, 4, [9, 6, 5], [0, -Math.PI / 2.6, 0]);        // right strip
  panel(8, 2, accent, 3, [-4, 3, -14], [0, 0, 0]);                       // back accent
  panel(6, 1.5, warm, 2.5, [7, 2, -10], [0, -0.6, 0]);                   // warm kicker
  panel(30, 0.4, accent, 2, [0, 0.2, -14.5], [0, 0, 0]);                 // floor line
  const pmrem = new THREE.PMREMGenerator(renderer);
  const tex = pmrem.fromScene(scene, 0.02).texture;
  pmrem.dispose();
  scene.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
  return tex;
}
