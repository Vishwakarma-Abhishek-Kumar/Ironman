import * as THREE from 'three';
import { makeStudioEnv } from '../core/studio.js';
import { loadHDR } from '../world/assets.js';
import { buildSuit } from '../suits/model.js';
import { glowColor, damp } from '../core/util.js';

/** 3D showroom used behind the main menu and hangar screens. */
export class HangarScene {
  constructor(renderer) {
    this.renderer = renderer;
    const s = (this.scene = new THREE.Scene());
    s.background = new THREE.Color(0x04070c);
    s.fog = new THREE.Fog(0x04070c, 12, 34);
    s.environment = makeStudioEnv(renderer);
    s.environmentIntensity = 0.9;
    // photographed studio reflections once the file arrives (backdrop stays dark)
    loadHDR(renderer, 'studio_small_03_2k.hdr').then((sky) => {
      if (!sky) return;
      s.environment = sky.env;
      s.environmentIntensity = 0.16;
    });

    this.camera = new THREE.PerspectiveCamera(30, innerWidth / innerHeight, 0.1, 100);
    this.rotY = 0.5; this.targetRot = 0.5; this.autoSpin = true; this.offsetX = 0; this.zoom = 1;

    s.add(new THREE.HemisphereLight(0x8fb4ff, 0x10141c, 0.25));
    const key = new THREE.SpotLight(0xffffff, 60, 30, 0.42, 0.55, 1.4);
    key.position.set(2.5, 7, 4.5); key.target.position.set(0, 1.1, 0); key.castShadow = true; key.shadow.mapSize.set(1024, 1024); key.shadow.bias = -0.0005;
    s.add(key, key.target);
    const rim = new THREE.SpotLight(0x3fe0ff, 30, 25, 0.5, 0.6, 1.5);
    rim.position.set(-3, 4.5, -4); rim.target.position.set(0, 1.2, 0); s.add(rim, rim.target);
    const warm = new THREE.PointLight(0xffb347, 8, 12, 1.6); warm.position.set(3.5, 1, -2.5); s.add(warm);
    this.rimLight = rim;

    // Floor
    const floor = new THREE.Mesh(new THREE.CircleGeometry(40, 64), new THREE.MeshStandardMaterial({ color: 0x0a1018, metalness: 0.6, roughness: 0.45 }));
    floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; s.add(floor);
    const grid = new THREE.GridHelper(60, 60, 0x1a3a55, 0x0f2234); grid.position.y = 0.005; grid.material.transparent = true; grid.material.opacity = 0.35; s.add(grid);

    // Platform
    const plat = new THREE.Group(); s.add(plat);
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.3, 0.28, 64), new THREE.MeshStandardMaterial({ color: 0x1a2330, metalness: 0.85, roughness: 0.3 }));
    disc.position.y = 0.14; disc.receiveShadow = true; disc.castShadow = true; plat.add(disc);
    this.ringMat = new THREE.MeshBasicMaterial({ color: glowColor(0x3fe0ff, 1.5) });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(2.05, 0.03, 8, 96), this.ringMat); ring.rotation.x = Math.PI / 2; ring.position.y = 0.29; plat.add(ring);
    const ring2 = new THREE.Mesh(new THREE.TorusGeometry(1.4, 0.015, 8, 96), this.ringMat); ring2.rotation.x = Math.PI / 2; ring2.position.y = 0.29; plat.add(ring2);
    this.ticks = new THREE.Group(); plat.add(this.ticks);
    for (let i = 0; i < 36; i++) {
      const t = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.01, 0.18), this.ringMat);
      const a = (i / 36) * Math.PI * 2;
      t.position.set(Math.cos(a) * 1.72, 0.29, Math.sin(a) * 1.72); t.rotation.y = -a; this.ticks.add(t);
    }

    // Backdrop: hexagonal frame + vertical light bars
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x121b27, metalness: 0.8, roughness: 0.35 });
    const hex = new THREE.Mesh(new THREE.TorusGeometry(3.4, 0.12, 8, 6), frameMat);
    hex.position.set(0, 2.3, -2.2); hex.rotation.z = Math.PI / 6; s.add(hex);
    const hexGlow = new THREE.Mesh(new THREE.TorusGeometry(3.25, 0.02, 6, 6), this.ringMat);
    hexGlow.position.copy(hex.position); hexGlow.rotation.z = Math.PI / 6; s.add(hexGlow);
    this.hexGlow = hexGlow;
    const barMat = new THREE.MeshBasicMaterial({ color: glowColor(0x9fdcff, 0.9) });
    for (let i = -6; i <= 6; i++) {
      if (Math.abs(i) < 2) continue;
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.05, 5 + Math.abs(i) * 0.3, 0.05), barMat);
      bar.position.set(i * 1.25, 3, -6 - Math.abs(i) * 0.2); s.add(bar);
      const panel = new THREE.Mesh(new THREE.BoxGeometry(1.1, 7, 0.2), frameMat);
      panel.position.set(i * 1.25 + 0.62, 3.5, -6.2 - Math.abs(i) * 0.2); s.add(panel);
    }
    const amberMat = new THREE.MeshBasicMaterial({ color: glowColor(0xffb347, 1.2) });
    for (const sx of [-1, 1]) {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, 14), amberMat);
      strip.position.set(sx * 4.2, 0.02, 1); s.add(strip);
    }
    this.suit = null;
    this.t = 0;
    this.setupDrag();
  }

  setupDrag() {
    let down = false, lx = 0;
    const el = this.renderer.domElement;
    const start = (x) => { if (!this.active || !this.dragEnabled) return; down = true; lx = x; this.autoSpin = false; };
    const move = (x) => { if (!down) return; this.targetRot += (x - lx) * 0.01; lx = x; };
    const end = () => { if (down) { down = false; clearTimeout(this.spinTO); this.spinTO = setTimeout(() => (this.autoSpin = true), 2500); } };
    el.addEventListener('mousedown', (e) => start(e.clientX));
    window.addEventListener('mousemove', (e) => move(e.clientX));
    window.addEventListener('mouseup', end);
    el.addEventListener('touchstart', (e) => start(e.touches[0].clientX), { passive: true });
    window.addEventListener('touchmove', (e) => move(e.touches[0].clientX), { passive: true });
    window.addEventListener('touchend', end);
  }

  setSuit(def) {
    if (this.suit) { this.scene.remove(this.suit.root); this.suit.dispose(); }
    this.suit = buildSuit(def);
    this.suit.root.position.y = 0.29 + 1.0 * def.build.scale;
    this.suit.setFlamesVisible(false);
    this.scene.add(this.suit.root);
    this.ringMat.color.copy(glowColor(def.colors.glow, 1.5));
    this.rimLight.color.set(def.colors.glow);
    this.def = def;
    this.dropIn = 1;
  }

  setLayout(mode) {
    // menu: suit to the right of center; hangar: centered
    this.layout = mode;
  }

  update(dt) {
    this.t += dt;
    if (!this.suit) return;
    if (this.autoSpin) this.targetRot += dt * 0.35;
    this.rotY = damp(this.rotY, this.targetRot, 6, dt);
    this.suit.root.rotation.y = this.rotY;
    this.dropIn = Math.max(0, (this.dropIn || 0) - dt * 2.2);
    const sc = this.def.build.scale;
    this.suit.root.position.y = 0.29 + 1.0 * sc + Math.sin(this.t * 1.6) * 0.03 + this.dropIn * this.dropIn * 1.5;
    this.suit.animate(this.t, dt, 0, 0, 0);
    this.ticks.rotation.y -= dt * 0.25;
    this.hexGlow.material.opacity = 1;

    const aspect = innerWidth / innerHeight;
    const narrow = aspect < 1.1;
    const height = 0.29 + 1.0 * sc;
    const dist = (5.6 + (sc - 1) * 4.2) * (narrow ? 1.55 : 1) * this.zoom;
    const shift = this.layout === 'menu' ? (narrow ? -0.75 : -0.95) * sc : (narrow ? 0.35 : 0);
    this.offsetX = damp(this.offsetX, shift, 4, dt);
    this.camera.position.set(this.offsetX, height + 0.35 * sc, dist);
    this.camera.lookAt(this.offsetX, height + 0.05 * sc, 0);
  }

  resize(w, h) { this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); }
}
