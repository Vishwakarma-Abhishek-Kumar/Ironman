import * as THREE from 'three';

// The holographic rig around the suit on the main menu: scan rings, a blueprint dial behind it and
// drifting motes. Everything is faint additive linework, so it frames the armour without glaring.

const line = (points, material) => new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(points), material);

/** A dashed circle in the XY plane: \`dashes\` arcs, each covering \`fill\` of its share. */
function dashed(radius, dashes, fill, material) {
  const points = [], step = (Math.PI * 2) / dashes, n = Math.max(2, Math.ceil(48 / dashes));
  for (let i = 0; i < dashes; i++) {
    for (let k = 0; k < n; k++) {
      for (const t of [k / n, (k + 1) / n]) {
        const a = step * (i + t * fill);
        points.push(new THREE.Vector3(Math.cos(a) * radius, Math.sin(a) * radius, 0));
      }
    }
  }
  return line(points, material);
}

function ticks(radius, count, length, material) {
  const points = [];
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2, l = i % 5 ? length : length * 2.4;
    for (const r of [radius, radius + l]) points.push(new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r, 0));
  }
  return line(points, material);
}

export class HoloRig {
  constructor(scene) {
    this.group = new THREE.Group();
    this.group.visible = false;
    scene.add(this.group);
    const ink = (opacity) => new THREE.LineBasicMaterial({ transparent: true, opacity, depthWrite: false, fog: false, blending: THREE.AdditiveBlending });
    this.inks = [ink(0.55), ink(0.22), ink(0.11)];
    const [bright, soft, faint] = this.inks;

    // blueprint dial standing behind the suit
    this.dial = new THREE.Group();
    this.dial.position.set(0, 1.25, -1.6);
    this.spin = [
      [dashed(1.45, 3, 0.7, soft), 0.12], [dashed(1.62, 36, 0.45, faint), -0.05], [ticks(1.72, 120, 0.04, faint), 0.02],
      [dashed(2.05, 5, 0.35, faint), -0.09], [dashed(1.15, 60, 0.4, faint), 0.07],
    ];
    for (const [ring] of this.spin) this.dial.add(ring);
    const cross = [];
    for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) cross.push(new THREE.Vector3(x * 1.85, y * 1.85, 0), new THREE.Vector3(x * 2.4, y * 2.4, 0));
    this.dial.add(line(cross, soft));
    this.group.add(this.dial);

    // rings lying flat around the body, and one that sweeps up and down it
    const flat = (ring, y) => { ring.rotation.x = -Math.PI / 2; ring.position.y = y; this.group.add(ring); return ring; };
    this.waist = flat(dashed(0.82, 4, 0.6, soft), 1.05);
    this.chest = flat(dashed(0.66, 24, 0.5, faint), 1.65);
    this.scan = flat(dashed(0.72, 1, 1, bright), 0.4);
    this.scan.add(dashed(0.76, 48, 0.3, soft));

    const motes = [];
    for (let i = 0; i < 220; i++) motes.push(new THREE.Vector3((Math.random() - 0.5) * 8, Math.random() * 3.4, (Math.random() - 0.5) * 4 - 0.6));
    this.motes = new THREE.Points(new THREE.BufferGeometry().setFromPoints(motes),
      new THREE.PointsMaterial({ size: 0.014, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.group.add(this.motes);
  }

  /** Takes the suit's glow colour and grows with its frame. */
  setSuit(glow, scale) {
    for (const m of this.inks) m.color.set(glow);
    this.motes.material.color.set(glow);
    this.group.scale.setScalar(scale);
    this.group.position.y = 0.29 * (1 - scale); // grow from the platform's surface, not the floor
  }

  update(t, dt) {
    for (const [ring, speed] of this.spin) ring.rotation.z += speed * dt;
    this.waist.rotation.z += dt * 0.35;
    this.chest.rotation.z -= dt * 0.22;
    this.scan.position.y = 0.35 + (0.5 - 0.5 * Math.cos(t * 0.7)) * 1.85;
    this.motes.position.y = Math.sin(t * 0.25) * 0.12;
    this.motes.rotation.y = Math.sin(t * 0.08) * 0.1;
  }
}
