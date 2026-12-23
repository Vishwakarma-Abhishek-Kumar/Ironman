import * as THREE from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';

// Poly Haven CC0 assets (https://polyhaven.com)
const BASE = `${import.meta.env.BASE_URL}assets/`;

export const SKY_FILES = {
  dusk: 'industrial_sunset_02_puresky_2k.hdr',
  day: 'kloofendal_48d_partly_cloudy_puresky_2k.hdr',
  night: 'kloppenheim_02_puresky_2k.hdr',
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

/** Finds the sun and the average horizon colour so lights and fog match the photo sky. */
function analyse(tex) {
  const { data, width: W, height: H } = tex.image;
  const read = tex.type === THREE.HalfFloatType ? (i) => THREE.DataUtils.fromHalfFloat(data[i]) : (i) => data[i];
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
  const sunDir = new THREE.Vector3(Math.cos(phi) * Math.cos(lat), Math.sin(lat), Math.sin(phi) * Math.cos(lat));
  const row = Math.floor(H * 0.47);
  const sum = [0, 0, 0];
  let n = 0;
  for (let x = 0; x < W; x += 4) {
    const i = (row * W + x) * 4;
    for (let c = 0; c < 3; c++) sum[c] += Math.min(2, read(i + c));
    n++;
  }
  return { sunDir, peak: best, horizon: new THREE.Color(sum[0] / n, sum[1] / n, sum[2] / n) };
}

const hdrCache = new Map();
export function loadHDR(renderer, file) {
  if (!hdrCache.has(file)) {
    hdrCache.set(file, new HDRLoader().loadAsync(`${BASE}hdri/${file}`).then((tex) => {
      tex.mapping = THREE.EquirectangularReflectionMapping;
      const info = analyse(tex);
      const pmrem = new THREE.PMREMGenerator(renderer);
      const env = pmrem.fromEquirectangular(tex).texture;
      pmrem.dispose();
      return { background: tex, env, ...info };
    }).catch((err) => {
      console.warn('Sky image failed to load, using the built-in sky', file, err);
      hdrCache.delete(file);
      return null;
    }));
  }
  return hdrCache.get(file);
}
