import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// The suit gallery: a round hall with the city behind its glass, and a lit platform in the middle.
// Six bays: glass and solid wall by turns, a ribbed pillar between each two. Everything of one
// material is one mesh, so the whole room costs about a dozen draw calls.

const R = 10.5, HIGH = 6.8, BAYS = 6, BAY = (Math.PI * 2) / BAYS, PILLAR = 0.17;
const SILL = 0.45, HEAD = 4.15; // the glass, from and to
const TOP = 0.29; // the platform's: the suit's soles are set on it
const BLUE = new THREE.Color(0x4db4ff);

/** A place on the wall: `a` round from straight ahead, `r` out, `y` up, facing the middle. */
const at = (a, r, y, tilt = 0) => new THREE.Matrix4().makeRotationY(-a).multiply(new THREE.Matrix4().makeTranslation(0, y, -r)).multiply(new THREE.Matrix4().makeRotationX(tilt));
/** A piece of the round wall, seen from within: its material has to be double-sided. */
const band = (r, from, to, a, width) => new THREE.CylinderGeometry(r, r, to - from, Math.max(2, Math.ceil(width * 18)), 1, true, Math.PI - a - width / 2, width).translate(0, (from + to) / 2, 0);
const box = (w, h, d, m) => new THREE.BoxGeometry(w, h, d).applyMatrix4(m);

function canvas(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

/** The floor seen from above, `size` metres across: its plates, or only what shines on it. */
function floorPicture(size, shine) {
  return canvas(1024, 1024, (g, w) => {
    const px = w / size, c = w / 2;
    const ring = (r, width, style) => { g.strokeStyle = style; g.lineWidth = width * px; g.beginPath(); g.arc(c, c, r * px, 0, 7); g.stroke(); };
    g.fillStyle = shine ? '#000' : '#1b2740'; g.fillRect(0, 0, w, w);
    if (shine) {
      const pool = g.createRadialGradient(c, c, 1.6 * px, c, c, 7 * px);
      pool.addColorStop(0, 'rgba(40,130,255,.75)'); pool.addColorStop(0.35, 'rgba(24,80,190,.28)'); pool.addColorStop(1, 'rgba(10,30,90,0)');
      g.fillStyle = pool; g.fillRect(0, 0, w, w);
      ring(4.3, 0.035, '#3f9dff'); ring(7.4, 0.025, '#235fae');
      return;
    }
    for (const [r, wide, tone] of [[9.4, 1.6, '#16203a'], [6.6, 1.5, '#22304f'], [3.8, 0.9, '#26365a']]) ring(r, wide, tone);
    g.strokeStyle = 'rgba(3,7,18,.85)'; g.lineWidth = 0.035 * px;
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2, inner = i % 2 ? 5.8 : 3.3;
      g.beginPath(); g.moveTo(c + Math.cos(a) * inner * px, c + Math.sin(a) * inner * px); g.lineTo(c + Math.cos(a) * R * px, c + Math.sin(a) * R * px); g.stroke();
    }
    for (const r of [3.3, 4.3, 5.8, 7.4, 8.6]) ring(r, 0.04, 'rgba(3,7,18,.9)');
  });
}

/** The banner of the house, gold on navy. */
function bannerPicture() {
  return canvas(256, 544, (g, w, h) => {
    const cloth = g.createLinearGradient(0, 0, w, 0);
    ['#101b40', '#1c2c60', '#13204a', '#1e2f66', '#0f1a3c'].forEach((c, i) => cloth.addColorStop(i / 4, c));
    const cut = () => { g.beginPath(); g.moveTo(0, 0); g.lineTo(w, 0); g.lineTo(w, h * 0.8); g.lineTo(w / 2, h); g.lineTo(0, h * 0.8); g.closePath(); };
    g.save(); cut(); g.clip(); g.fillStyle = cloth; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#b98f45'; g.lineWidth = 9;
    g.beginPath(); g.moveTo(16, 0); g.lineTo(16, h * 0.77); g.lineTo(w / 2, h * 0.955); g.lineTo(w - 16, h * 0.77); g.lineTo(w - 16, 0); g.stroke();
    g.beginPath(); g.moveTo(16, h * 0.64); g.lineTo(w / 2, h * 0.83); g.lineTo(w - 16, h * 0.64); g.lineWidth = 14; g.stroke();
    const v = (pts, style) => { g.fillStyle = style; g.beginPath(); pts.forEach(([x, y]) => g.lineTo(w / 2 + (x - 60) * 1.32, h * 0.3 + y * 1.32)); g.fill(); };
    v([[0, 4], [34, 4], [60, 62], [86, 4], [120, 4], [60, 100]], '#dcae58');
    v([[16, 13], [30, 13], [60, 78], [90, 13], [104, 13], [60, 86]], '#14214a');
    g.restore();
  });
}

const fadeUp = () => canvas(8, 128, (g, w, h) => { const f = g.createLinearGradient(0, 0, 0, h); f.addColorStop(0, '#000'); f.addColorStop(0.6, '#14386e'); f.addColorStop(1, '#8fd2ff'); g.fillStyle = f; g.fillRect(0, 0, w, h); });
/** Light round a tube, for there is no bloom here: dark at its edges, bright along its middle. */
const haze = () => canvas(64, 64, (g, w) => { const p = g.createImageData(w, w); for (let i = 0; i < w * w; i++) { const x = (i % w) / 31.5 - 1, y = Math.floor(i / w) / 31.5 - 1, k = Math.max(0, 1 - Math.abs(x)) ** 2.2 * Math.max(0, 1 - y * y) ** 0.7; p.data.set([k * 90, k * 175, k * 255, 255], i * 4); } g.putImageData(p, 0, 0); });

export function buildRoom(base) {
  const room = new THREE.Group();
  const add = (geometry, material, shadow = false) => { const m = new THREE.Mesh(geometry, material); m.receiveShadow = shadow; room.add(m); return m; };
  const metal = (color, more) => new THREE.MeshStandardMaterial({ color, metalness: 0.55, roughness: 0.42, envMapIntensity: 1.6, ...more });
  const glow = (map, opacity = 1) => new THREE.MeshBasicMaterial({ map, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, toneMapped: false, fog: false });

  // the city, on a ring well outside the glass, so that it slides behind the pillars as one turns;
  // one picture to a bay, every other one mirrored, and where two meet there is a pillar
  const view = new THREE.TextureLoader().load(`${base}assets/site/view.webp`);
  view.colorSpace = THREE.SRGBColorSpace; view.wrapS = THREE.MirroredRepeatWrapping; view.repeat.set(BAYS, 1); view.offset.x = 0.5;
  const city = add(new THREE.CylinderGeometry(16, 16, 6.2, 72, 1, true).translate(0, 2.6, 0), new THREE.MeshBasicMaterial({ map: view, side: THREE.BackSide, color: 0xa9bce6, toneMapped: false, fog: false }));

  // walls and pillars
  const dark = [], mid = [], tubes = [];
  const tube = (w, h, m) => tubes.push([w, h, m]);
  for (let i = 0; i < BAYS; i++) {
    const a = i * BAY, wide = BAY - PILLAR * 0.7, edge = a + BAY / 2;
    if (i % 2) {
      dark.push(band(R, 0, HIGH, a, wide));
      for (const s of [-1, 0, 1]) {
        mid.push(box(2.7, 3.3, 0.16, at(a + s * 0.29, R - 0.18, 2.3)));
        tube(1.5, 0.05, at(a + s * 0.29, R - 0.32, 3.55));
        tube(0.05, 2.3, at(a + s * 0.29 + 0.115, R - 0.32, 2.1));
      }
    } else {
      dark.push(band(R, 0, SILL, a, wide), band(R, HEAD, HIGH, a, wide));
      mid.push(band(R - 0.35, SILL - 0.22, SILL, a, wide), band(R - 0.3, HEAD, HEAD + 0.3, a, wide));
      for (const s of [-1, 1]) mid.push(box(0.2, HEAD - SILL, 0.3, at(a + s * 0.165, R - 0.1, (SILL + HEAD) / 2)));
      for (const s of [-2, -1, 0, 1, 2]) tube(0.95, 0.045, at(a + s * 0.17, R - 0.42, HEAD + 0.62));
    }
    // a pillar leans in at its foot and its head
    const side = new THREE.Shape([[0, 0], [1.5, 0], [1.5, 0.5], [0.75, 1.25], [0.6, 3.5], [1.25, 4.4], [1.6, HIGH], [0, HIGH]].map(([x, y]) => new THREE.Vector2(x, y)));
    const rib = (w, out) => new THREE.ExtrudeGeometry(side, { depth: w, bevelEnabled: false }).translate(0, 0, -w / 2).rotateY(-Math.PI / 2).applyMatrix4(at(edge, R - out, 0));
    dark.push(rib(1.75, 0)); mid.push(rib(0.8, 0.22));
    for (const s of [-1, 1]) {
      tube(0.075, 2.2, at(edge + s * 0.073, R - 0.76, 2.35, -0.06));
      tube(0.42, 0.13, at(edge + s * 0.06, R - 1.2, 0.86, -0.78));
      tube(0.42, 0.1, at(edge + s * 0.06, R - 1.03, 3.98, 0.62));
    }
  }
  // overhead: two rings of a gantry, hung with bars of light
  const hoop = (r, y, t) => new THREE.TorusGeometry(r, t, 6, 72).rotateX(Math.PI / 2).translate(0, y, 0);
  mid.push(hoop(8.7, 5.15, 0.16), hoop(6.2, 5.9, 0.14));
  for (let i = 0; i < 12; i++) { const a = (i + 0.5) * Math.PI / 6; mid.push(box(0.16, 0.16, 2.7, at(a, 7.4, 5.5, 0.29))); tube(1.7, 0.13, at(a, 8.5, 4.95, 0.7)); }
  dark.push(new THREE.CircleGeometry(R, 48).rotateX(Math.PI / 2).translate(0, HIGH, 0));
  const merged = (list) => mergeGeometries(list.map((g) => (g.index ? g.toNonIndexed() : g)));
  add(merged(dark), metal(0x0b1226, { side: THREE.DoubleSide, emissive: 0x050a1a }));
  add(merged(mid), metal(0x1a2646, { side: THREE.DoubleSide, emissive: 0x081024 }));

  const lit = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 0.05), new THREE.MeshBasicMaterial({ color: 0xa9e0ff, toneMapped: false, fog: false }), tubes.length);
  const hazes = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), glow(haze(), 0.75), tubes.length);
  const size = new THREE.Matrix4();
  tubes.forEach(([w, h, m], i) => {
    lit.setMatrixAt(i, m.clone().multiply(size.makeScale(w, h, 1)));
    const tall = h > w; // the haze is bright along its height, so a level tube has it lying down
    const turn = tall ? size.makeScale(w + 0.55, h + 0.35, 1).clone() : new THREE.Matrix4().makeRotationZ(Math.PI / 2).multiply(size.makeScale(h + 0.55, w + 0.35, 1));
    hazes.setMatrixAt(i, m.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0, 0.06)).multiply(turn));
  });
  room.add(lit, hazes);

  // glass: hardly there but for a sheen
  add(mergeGeometries([0, 2, 4].map((i) => band(R - 0.05, SILL, HEAD, i * BAY, BAY - PILLAR))), new THREE.MeshBasicMaterial({ color: 0x2f62c8, transparent: true, opacity: 0.13, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));

  // banners: one beside him, one on every solid wall
  const cloth = [at(0.2, 9.5, 2.15), ...[1, 3, 5].map((i) => at(i * BAY, 10, 2.5))].map((m) => new THREE.PlaneGeometry(1.42, 3.02).applyMatrix4(m));
  const flag = bannerPicture();
  add(mergeGeometries(cloth), new THREE.MeshStandardMaterial({ map: flag, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.85, emissive: 0xffffff, emissiveMap: flag, emissiveIntensity: 0.45 }));

  // floor and platform
  const span = R * 2;
  add(new THREE.CircleGeometry(R, 72).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: floorPicture(span), color: 0x7f8aa8, emissive: 0xffffff, emissiveMap: floorPicture(span, true), emissiveIntensity: 0.42, metalness: 0.5, roughness: 0.34, envMapIntensity: 1.5 }), true);
  add(merged([new THREE.CylinderGeometry(2.95, 3.1, 0.12, 72).translate(0, 0.06, 0), new THREE.CylinderGeometry(2.45, 2.6, 0.1, 72).translate(0, 0.17, 0), new THREE.CylinderGeometry(1.95, 2.05, TOP - 0.2, 72).translate(0, (TOP + 0.2) / 2, 0)]), metal(0x111a30, { roughness: 0.32 }), true);
  const flat = (g, y) => g.rotateX(-Math.PI / 2).translate(0, y, 0), hoops = [];
  for (const [r, w, y] of [[2.98, 0.035, 0.126], [2.5, 0.03, 0.226], [1.86, 0.05, TOP + 0.004], [1.32, 0.022, TOP + 0.004]]) hoops.push(flat(new THREE.RingGeometry(r - w, r, 96), y));
  add(mergeGeometries(hoops), new THREE.MeshBasicMaterial({ color: 0x9adcff, toneMapped: false, fog: false }));
  const spread = canvas(256, 256, (g, w) => { const f = g.createRadialGradient(128, 128, 0, 128, 128, 128); [[0, '#0d3f8c'], [0.36, '#0b3f94'], [0.5, '#1c74e8'], [0.62, '#0c3f8f'], [1, '#000']].forEach(([k, c]) => f.addColorStop(k, c)); g.fillStyle = f; g.fillRect(0, 0, w, w); });
  const pool = add(flat(new THREE.PlaneGeometry(7.4, 7.4), TOP + 0.008), glow(spread, 0.6));

  // light standing up from the platform's edge, and streaks that go round in it
  const rise = fadeUp();
  const veil = add(new THREE.CylinderGeometry(1.9, 1.86, 0.62, 72, 1, true).translate(0, TOP + 0.31, 0), glow(rise, 0.42));
  const arc = (r, y, from, long) => new THREE.TorusGeometry(r, 0.007, 4, 40, long).rotateX(Math.PI / 2).rotateY(from).translate(0, TOP + y, 0);
  const streaks = [[[1.7, 0.42, 0, 1.6], [1.75, 0.2, 2.6, 2.1], [1.6, 0.6, 4.4, 0.9]], [[1.5, 0.3, 1, 1.9], [1.95, 0.5, 3.6, 1.3], [1.45, 0.12, 5, 1]]]
    .map((set) => add(mergeGeometries(set.map((s) => arc(...s))), new THREE.MeshBasicMaterial({ color: BLUE, transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false })));

  // small projectors on the floor, each with its cone of light
  const spots = [0.62, -0.62, Math.PI - 0.6, Math.PI + 0.6], place = (g, a) => g.applyMatrix4(at(a, 6.1, 0));
  add(merged(spots.map((a) => place(new THREE.CylinderGeometry(0.3, 0.42, 0.16, 20).translate(0, 0.08, 0), a))), metal(0x2c3b60));
  const cones = add(mergeGeometries(spots.map((a) => place(new THREE.CylinderGeometry(0.46, 0.2, 1.25, 24, 1, true).translate(0, 0.78, 0), a))), glow(rise, 0.5));

  // the platform's light on whoever stands there
  const under = new THREE.PointLight(0x4aa8ff, 2.6, 5, 1.8); under.position.set(0, 0.55, 1.5); room.add(under);

  const bright = [city, lit].map((m) => [m.material.color, m.material.color.clone()]);
  return {
    group: room,
    /** 1: as it is; less, with the lights turned down. */
    dim(k) { for (const [now, full] of bright) now.copy(full).multiplyScalar(k); hazes.material.opacity = 0.7 * k; },
    update(t) {
      streaks[0].rotation.y = t * 0.5; streaks[1].rotation.y = -t * 0.36;
      const beat = 0.5 + 0.5 * Math.sin(t * 1.7);
      veil.material.opacity = 0.26 + beat * 0.16; pool.material.opacity = 0.26 + beat * 0.12; cones.material.opacity = 0.4 + beat * 0.18;
    },
  };
}
