import * as THREE from 'three';
import { SKY_FILES } from '../world/assets.js';
import { loadHDR } from '../world/assets.js';
import { TIME_PRESETS, FILM_SUN, FILM_HAZE, dayEnvironment } from '../world/sky.js';
import { createSmoke } from '../world/atmosphere.js';

// Sky, sun, haze and exposure for each time of day.

let dayEnv = null;
let request = 0; // drops a photo sky that arrives after the settings have changed again

// Light of the film look (clear daytime), kept apart from TIME_PRESETS.day so that fog and rain
// keep theirs: a strong amber sun over little fill, so that lit and shaded faces stand well apart.
// The sky in `env` is blue, and the warm hemisphere light holds the shade near neutral against it.
const FILM = { sun: 0xffc48a, sunI: 9.0, hemiSky: 0xd8c8ba, hemiGround: 0x97806a, hemiI: 1.65, env: 0.72 };

export function applyEnvironment(game) {
  const st = game.settings;
  const p = TIME_PRESETS[st.time] || TIME_PRESETS.dusk;
  game.sky.apply(p);
  game.hemi.color.set(p.hemiSky); game.hemi.groundColor.set(p.hemiGround); game.hemi.intensity = p.hemiI;
  game.sun.color.set(p.sun); game.sun.intensity = p.sunI;
  game.sunDir = new THREE.Vector3(...p.sunDir).normalize();
  game.scene.environmentIntensity = p.env;
  // the suit's reflections are its own, so they have to be turned down by hand as the light goes
  game.player?.setGloss(({ day: 0.9, dusk: 0.55, night: 0.25 }[st.time] ?? 0.55) * (st.weather === 'clear' ? 1 : 0.7));
  game.city.setNight(p.night);
  game.city.water.material.color.set(p.water);
  let fogColor = new THREE.Color(p.fog);
  let near = 600, far = 2500;
  if (st.weather === 'fog') { near = 30; far = 520; }
  if (st.weather === 'rain') { near = 90; far = 1100; fogColor.multiplyScalar(0.75); }
  // clear daytime is the film look, drawn here; everything else uses a photographed sky
  const film = st.time === 'day' && st.weather === 'clear';
  if (film) {
    near = -1; far = 1150; // far is the haze's distance scale: smaller is thicker
    fogColor = new THREE.Color().setRGB(...FILM_HAZE, THREE.SRGBColorSpace);
    game.sunDir.set(...FILM_SUN).normalize();
    game.sun.color.set(FILM.sun); game.sun.intensity = FILM.sunI;
    game.hemi.color.set(FILM.hemiSky); game.hemi.groundColor.set(FILM.hemiGround); game.hemi.intensity = FILM.hemiI;
    game.scene.environmentIntensity = FILM.env;
  }
  game.sky.uniforms.uFilm.value = film ? 1 : 0;
  game.atmosphere ||= createSmoke(game.scene);
  game.atmosphere.visible = film;
  game.fog.color.copy(fogColor); game.fog.near = near; game.fog.far = far;
  game.rain.lines.visible = st.weather === 'rain';
  game.city.lampMat.color.set(0xffc985).multiplyScalar(p.night > 0.3 ? 2.4 : 0.9);
  const ticket = ++request;
  if (film) {
    dayEnv ||= dayEnvironment(game.renderer);
    game.sky.mesh.visible = true;
    game.scene.background = null;
    game.scene.environment = dayEnv;
    return;
  }
  game.sky.mesh.visible = true; // until the photo arrives
  game.scene.background = null;
  const time = SKY_FILES[st.time] ? st.time : 'dusk';
  loadHDR(game.renderer, SKY_FILES[time]).then((sky) => { if (sky && ticket === request) applyPhotoSky(game, sky, time); });
}

/** Swaps the procedural sky for the photographed one and matches sun + haze to it. */
function applyPhotoSky(game, sky, time) {
  const st = game.settings;
  const s = game.scene;
  const L = { dusk: { bg: 0.9, env: 1.0, hemi: 0.25, sun: 2.4 }, day: { bg: 0.95, env: 1.25, hemi: 0.7, sun: 3.0 }, night: { bg: 0.6, env: 0.7, hemi: 0.6, sun: 0.5 } }[time];
  const p = TIME_PRESETS[time];
  game.sky.mesh.visible = false;
  s.background = sky.background;
  s.environment = sky.env;
  const dull = st.weather === 'clear' ? 1 : 0.55;
  s.backgroundIntensity = L.bg * dull;
  s.backgroundBlurriness = st.weather === 'fog' ? 0.4 : 0;
  s.environmentIntensity = L.env * (st.weather === 'clear' ? 1 : 0.7);
  game.hemi.intensity = L.hemi;
  game.sun.intensity = L.sun * dull;
  if (sky.peak > 8) {
    game.sunDir.copy(sky.sunDir);
    game.sunDir.y = Math.max(0.16, game.sunDir.y);
    game.sunDir.normalize();
  }
  game.fog.color.copy(sky.horizon).multiplyScalar(dull * (time === 'night' ? 0.6 : 0.85));
  if (time === 'night') game.fog.color.set(p.fog);
}
