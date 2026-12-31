import * as THREE from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';

// Poly Haven CC0 assets (https://polyhaven.com)
const BASE = `${import.meta.env.BASE_URL}assets/`;

export const SKY_FILES = {
  dusk: 'industrial_sunset_02_puresky_2k.hdr',
  day: 'kloofendal_48d_partly_cloudy_puresky_2k.hdr',
  night: 'kloppenheim_02_puresky_1k.hdr', // half the size: it gives light and reflections, and is never seen itself
};

const texCache = new Map();
/** Tiling texture; returns immediately and fills in when the image arrives. */
export function loadTex(name, { srgb = false, repeat = 1 } = {}) {
  const key = `${name}|${srgb}|${repeat}`;
  if (!texCache.has(key)) {
    const t = new THREE.TextureLoader().load(`${BASE}tex/${name}.jpg`);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeat, repeat);
    t.anisotropy = 8;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    texCache.set(key, t);
  }
  return texCache.get(key);
}

export function loadImage(name) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = `${BASE}tex/${name}.jpg`;
  });
}

const reader = ({ type, image: { data } }) => (type === THREE.HalfFloatType ? (i) => THREE.DataUtils.fromHalfFloat(data[i]) : (i) => data[i]);

/** Finds the sun, so that the lights match the photo sky. */
function findSun(tex) {
  const { width: W, height: H } = tex.image, read = reader(tex);
  let best = 0, bx = 0, by = 0;
  for (let y = 0; y < H / 2; y += 2) {
    for (let x = 0; x < W; x += 2) {
      const i = (y * W + x) * 4;
      const l = read(i) * 0.2126 + read(i + 1) * 0.7152 + read(i + 2) * 0.0722;
      if (l > best) { best = l; bx = x; by = y; }
    }
  }
  const lat = (1 - (by + 0.5) / H - 0.5) * Math.PI;
  const phi = ((bx + 0.5) / W - 0.5) * Math.PI * 2;
  return { peak: best, sunDir: new THREE.Vector3(Math.cos(phi) * Math.cos(lat), Math.sin(lat), Math.sin(phi) * Math.cos(lat)) };
}

/** The average colour along the horizon, for the haze. */
function horizonOf(tex) {
  const { width: W, height: H } = tex.image, read = reader(tex);
  const row = Math.floor(H * 0.47);
  const sum = [0, 0, 0];
  let n = 0;
  for (let x = 0; x < W; x += 4) {
    const i = (row * W + x) * 4;
    for (let c = 0; c < 3; c++) sum[c] += Math.min(2, read(i + c));
    n++;
  }
  return new THREE.Color(sum[0] / n, sum[1] / n, sum[2] / n);
}

/**
 * Round a low sun a photo is far brighter than white, which shows as one blank patch. This brings the
 * bright parts back down, the brightest most and a little warmer, so that the clouds there show.
 */
function soften(tex) {
  const { data } = tex.image, read = reader(tex);
  const pack = tex.type === THREE.HalfFloatType ? THREE.DataUtils.toHalfFloat : (v) => v;
  const knee = 0.3, bend = 0.25;
  for (let i = 0; i < data.length; i += 4) {
    const r = read(i), g = read(i + 1), b = read(i + 2), l = r * 0.2126 + g * 0.7152 + b * 0.0722;
    if (l <= knee) continue;
    const k = (knee + bend * Math.log(1 + (l - knee) / bend)) / l, warm = Math.min(1, (l - knee) * 0.4);
    data[i] = pack(r * k * (1 + 0.054 * warm)); data[i + 1] = pack(g * k * (1 - 0.027 * warm)); data[i + 2] = pack(b * k * (1 - 0.19 * warm));
  }
  tex.needsUpdate = true;
}

/**
 * How big the light of every sky is made, whatever the size of its picture. It is written into the shader of
 * every surface: a sky of another size has the whole city's built again, and the page stands still for 15 seconds.
 */
export const SKY_LIGHT = 512;

const hdrCache = new Map();
export function loadHDR(renderer, file) {
  if (!hdrCache.has(file)) {
    hdrCache.set(file, new HDRLoader().loadAsync(`${BASE}hdri/${file}`).then((tex) => {
      tex.mapping = THREE.EquirectangularReflectionMapping;
      const sun = findSun(tex);
      const pmrem = new THREE.PMREMGenerator(renderer);
      let env;
      if (Object.values(SKY_FILES).includes(file)) {
        const around = new THREE.Scene(); around.background = tex;
        env = pmrem.fromScene(around, 0, 0.1, 100, { size: SKY_LIGHT }).texture;
      } else env = pmrem.fromEquirectangular(tex).texture; // the suit's own
      pmrem.dispose();
      if (file === SKY_FILES.dusk) soften(tex); // only what is seen: the light and reflections come from the photo as it was
      const horizon = horizonOf(tex), seen = file === SKY_FILES.dusk || file === SKY_FILES.day;
      if (!seen) tex.dispose(); // its light has been taken, and the picture is not shown
      return { background: seen ? tex : null, env, ...sun, horizon };
    }).catch((err) => {
      console.warn('Sky image failed to load, using the built-in sky', file, err);
      hdrCache.delete(file);
      return null;
    }));
  }
  return hdrCache.get(file);
}
