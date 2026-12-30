import * as THREE from 'three';
import { makeStudioEnv } from '../core/studio.js';
import { loadHDR } from '../world/assets.js';
import { buildSuit } from '../suits/model.js';
import { damp } from '../core/util.js';
import { HoloRig } from './workshop.js';
import { buildRoom } from './room.js';

const STANDING = { ground: 1, phase: 0, stride: 0, run: false };

/** 3D showroom used behind the main menu and hangar screens. */
export class HangarScene {
  constructor(renderer) {
    this.renderer = renderer;
    this.warmed = new WeakSet(); // pictures that the graphics card has
    const s = (this.scene = new THREE.Scene());
    s.background = new THREE.Color(0x070d20);
    s.environment = makeStudioEnv(renderer);
    s.environmentIntensity = 0.9;
    // photographed studio reflections once the file arrives (backdrop stays dark)
    loadHDR(renderer, 'studio_small_03_2k.hdr').then((sky) => {
      if (!sky) return;
      s.environment = sky.env;
      s.environmentIntensity = 0.16;
      this.studio();
    });

    this.camera = new THREE.PerspectiveCamera(30, innerWidth / innerHeight, 0.1, 100);
    this.rotY = 0.5; this.targetRot = 0.5; this.turn = this.targetTurn = 0; this.offsetX = 0; this.zoom = 1;

    s.add(new THREE.HemisphereLight(0x8fb4ff, 0x1a2a50, 0.4));
    const lamps = (this.lamps = new THREE.Group()); s.add(lamps); // they go round with whoever looks
    const key = new THREE.SpotLight(0xffffff, 60, 30, 0.42, 0.55, 1.4);
    key.position.set(2.5, 7, 4.5); key.target.position.set(0, 1.1, 0); key.castShadow = true; key.shadow.mapSize.set(1024, 1024); key.shadow.bias = -0.0005;
    lamps.add(key, key.target);
    this.keyLight = key;
    const rim = new THREE.SpotLight(0x5aa9ff, 30, 25, 0.5, 0.6, 1.5);
    rim.position.set(-3, 4.5, -4); rim.target.position.set(0, 1.2, 0); lamps.add(rim, rim.target);
    const warm = new THREE.PointLight(0xffb347, 8, 12, 1.6); warm.position.set(3.5, 1, -2.5); lamps.add(warm);
    this.rimLight = rim;
    this.warmLight = warm;

    this.room = buildRoom(import.meta.env.BASE_URL);
    s.add(this.room.group);
    // soft pool of colour behind the close-up, so the silhouette reads against the dark
    const halo = document.createElement('canvas'); halo.width = halo.height = 256;
    const hg = halo.getContext('2d');
    const fade = hg.createRadialGradient(128, 128, 0, 128, 128, 128);
    fade.addColorStop(0, 'rgba(255,255,255,.55)'); fade.addColorStop(0.45, 'rgba(255,255,255,.16)'); fade.addColorStop(1, 'rgba(255,255,255,0)');
    hg.fillStyle = fade; hg.fillRect(0, 0, 256, 256);
    this.halo = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(halo), transparent: true, opacity: 0.3, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }));
    this.halo.visible = false;
    s.add(this.halo);
    this.holo = new HoloRig(s);
    this.suit = null;
    this.t = 0;
    this.setupDrag();
  }

  setupDrag() {
    let down = false, lx = 0;
    const el = this.renderer.domElement;
    const start = (x) => { if (!this.active || !this.dragEnabled || this.show) return; down = true; lx = x; };
    const move = (x) => { if (!down) return; this.targetTurn -= (x - lx) * 0.007; lx = x; };
    const end = () => { down = false; };
    el.addEventListener('mousedown', (e) => start(e.clientX));
    window.addEventListener('mousemove', (e) => move(e.clientX));
    window.addEventListener('mouseup', end);
    el.addEventListener('touchstart', (e) => start(e.touches[0].clientX), { passive: true });
    window.addEventListener('touchmove', (e) => move(e.touches[0].clientX), { passive: true });
    window.addEventListener('touchend', end);
  }

  /** Plays the suit's own assembly on the platform, then hands back to the turntable. */
  playSuitUp() {
    this.stopSuitUp();
    const show = (this.show = { t: 0, caption: '', head: 'bare' }), suit = this.suit;
    suit.setHead('bare');
    suit.ready.then(async () => {
      if (this.show !== show) return;
      const run = suit.dressing(this.audio);
      suit.root.visible = false;
      await this.warm(suit.root);
      if (this.show !== show) return;
      suit.root.visible = true;
      show.run = run;
      show.lights = [this.keyLight, this.rimLight, this.warmLight].map((l) => [l, l.intensity]);
      this.scene.add(run.props);
      show.total = run.total;
      this.rotY = this.targetRot = this.turn = this.targetTurn = this.lamps.rotation.y = 0;
    }).catch((err) => {
      console.error('Suit-up failed', err);
      if (this.show === show) this.stopSuitUp();
    });
  }

  /** Gets a model's pictures and shaders ready a frame at a time, where its first drawing would hold everything up. */
  async warm(root) {
    const pictures = new Set();
    root.traverse((o) => { if (o.isMesh) for (const v of Object.values(o.material)) if (v?.isTexture && v.image && !this.warmed.has(v)) pictures.add(v); });
    for (const p of pictures) {
      this.renderer.initTexture(p);
      this.warmed.add(p);
      await new Promise((next) => requestAnimationFrame(next));
    }
    await this.renderer.compileAsync(root, this.camera, this.scene);
  }

  stopSuitUp() {
    const show = this.show;
    if (!show) return;
    this.show = null;
    if (show.run) {
      show.run.dispose();
      this.scene.remove(show.run.props);
      show.lights.forEach(([l, was]) => { l.intensity = was; });
      this.studio();
      this.rotY = this.targetRot = 0; // the finished suit was facing front
    }
    if (this.suit) { this.suit.root.visible = true; this.suit.setHead(this.head); }
    this.camera.fov = 30;
    this.camera.updateProjectionMatrix();
    this.dropIn = 0;
  }

  updateSuitUp(dt) {
    const show = this.show;
    show.t = Math.min(show.total, show.t + dt);
    show.run.update(show.t);
    const head = show.run.head(show.t) || this.head;
    if (head !== show.head) this.suit.setHead(show.head = head);
    show.caption = show.run.caption(show.t);
    if (show.lights) {
      const k = show.run.lights(show.t);
      show.lights.forEach(([l, was], i) => { l.intensity = was * k[i]; });
      this.studio(k[2]);
    }
    const c = show.run.camera(show.t), aspect = innerWidth / innerHeight;
    const d = Math.min(8.2, c.dist * (aspect < 0.8 ? 1.75 : aspect < 1.2 ? 1.25 : 1)); // no further: there the pillars stand
    if (this.camera.fov !== 32) { this.camera.fov = 32; this.camera.updateProjectionMatrix(); }
    const lift = this.phoneLift() * c.dist / 5; // less of it close up, or his head leaves the frame
    this.camera.position.set(Math.sin(c.az) * d, Math.max(0.12, c.y + c.el * c.dist) + 0.29 - lift, Math.cos(c.az) * d);
    this.camera.lookAt(0, c.y + 0.29 - lift, 0);
    if (show.t >= show.total) this.stopSuitUp();
  }

  /** Upright phones dock the panels along the bottom, so the suit sits higher in the frame. */
  phoneLift() {
    if (innerWidth / innerHeight >= 0.8) return 0;
    return (this.layout === 'menu' ? 0.3 : 0.25) * (this.def?.build.scale || 1);
  }

  setSuit(def) {
    this.stopSuitUp();
    if (this.suit) { this.scene.remove(this.suit.root); this.suit.dispose(); }
    this.suit = buildSuit(def);
    this.suit.setHead(this.head);
    this.suit.root.position.y = 0.29 + 0.98 * def.build.scale;
    this.suit.setFlamesVisible(false);
    this.scene.add(this.suit.root);
    this.suit.ready.then(() => this.studio());
    this.rimLight.color.set(def.colors.glow);
    this.def = def;
    this.dropIn = 1;
    this.halo.material.color.set(def.colors.glow);
    this.holo.setSuit(def.colors.glow, def.build.scale);
    this.placeHalo();
  }

  /** The studio's reflections on him, brighter than on the room: metal looks like what it reflects. */
  studio(k = 1) {
    this.suit?.root.traverse((o) => { if (o.isMesh && o.material.isMeshStandardMaterial) { o.material.envMap = this.scene.environment; o.material.envMapIntensity = 0.58 * k; } });
  }

  setHead(wears) { this.head = wears; if (!this.show) this.suit?.setHead(wears); }

  placeHalo() {
    const sc = this.def?.build.scale || 1;
    this.halo.scale.setScalar(5 * sc);
    this.halo.position.set(0, 0.29 + 1.45 * sc, -2.4);
  }

  setLayout(mode) {
    // menu: the workshop, with holographic rings; hangar: the suit gallery
    this.layout = mode;
    const hero = mode === 'menu';
    this.turn = this.targetTurn = 0;
    this.halo.visible = this.holo.group.visible = hero;
    const light = (l, [x, y, z], intensity) => { l.position.set(x, y, z); l.intensity = intensity; };
    light(this.keyLight, hero ? [-1.6, 5.5, 4] : [2.5, 7, 4.5], hero ? 40 : 32);
    light(this.rimLight, hero ? [-3, 3.2, -2.2] : [-3, 4.5, -4], hero ? 40 : 16);
    light(this.warmLight, hero ? [2.2, 2.4, -1.6] : [3.5, 1, -2.5], hero ? 8 : 8);
    if (hero) { this.rotY = this.targetRot = -0.35; }
  }

  update(dt) {
    this.t += dt;
    if (!this.suit) return;
    const hero = this.layout === 'menu';
    // the close-up keeps the suit facing the viewer with a slow sway instead of turning round
    if (hero) this.targetRot = -0.35 + Math.sin(this.t * 0.35) * 0.16;
    else if (!this.show) this.targetRot = Math.sin(this.t * 0.4) * 0.1;
    this.rotY = damp(this.rotY, this.targetRot, 6, dt);
    this.suit.root.rotation.y = this.rotY;
    this.dropIn = Math.max(0, (this.dropIn || 0) - dt * 2.2);
    const sc = this.def.build.scale;
    this.suit.root.position.y = 0.29 + 0.98 * sc + this.dropIn * this.dropIn * 1.5; // soles on the platform
    this.suit.animate(this.t, dt, 0, 0, 0, 0, STANDING);
    this.room.update(this.t);
    this.glare = damp(this.glare ?? 1, this.show ? 0.4 : 1, 3, dt); // the room dims for the suit-up
    this.room.dim(this.glare);
    if (hero) this.holo.update(this.t, dt);
    if (this.show?.run) return this.updateSuitUp(dt);

    const aspect = innerWidth / innerHeight;
    const narrow = aspect < 1.1;
    const height = 0.29 + 1.0 * sc;
    // in the gallery he stands small enough to leave the room in sight
    const dist = (hero ? 5.1 * sc * (aspect < 0.8 ? 1.75 : narrow ? 1.35 : 1) : 5.3 * (aspect < 0.8 ? 1.3 : 1)) * this.zoom;
    // the menu puts the suit right of centre, in proportion to the frame width, clear of the text
    const shift = hero ? -dist * 0.268 * aspect * (aspect < 0.8 ? 0 : narrow ? 0.5 : 0.16) : 0;
    this.offsetX = damp(this.offsetX, shift, 4, dt);
    const lift = this.phoneLift();
    if (!hero) {
      this.turn = damp(this.turn, this.targetTurn, 7, dt);
      this.lamps.rotation.y = this.turn;
      this.camera.position.set(Math.sin(this.turn) * dist, 1.42 - lift, Math.cos(this.turn) * dist);
      this.camera.lookAt(0, 1.22 - lift, 0);
      return;
    }
    this.camera.position.set(this.offsetX, height + 0.35 * sc - lift, dist);
    this.camera.lookAt(this.offsetX, height - 0.12 * sc - lift, 0);
  }

  resize(w, h) { this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); }
}
