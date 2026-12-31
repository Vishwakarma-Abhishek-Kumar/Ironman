import * as THREE from 'three';
import { SKY_FILES } from '../world/assets.js';
import { loadHDR } from '../world/assets.js';
import { TIME_PRESETS, FILM_SUN, FILM_HAZE, dayEnvironment } from '../world/sky.js';
import { createBirds } from '../world/atmosphere.js';

// Sky, sun, haze and exposure for each time of day.

let dayEnv = null;
let request = 0; // drops a photo sky that arrives after the settings have changed again

// Light of the film look (clear daytime), kept apart from TIME_PRESETS.day so that fog and rain
// keep theirs: the sun of an hour before sunset. It is strong because it falls on the ground at a low
// angle, and only so warm that asphalt stays grey; the gold on bright walls comes from the grade in
// sky.js. The hemisphere light is warm too, as from lit walls across the street, so shade keeps its colours.
const FILM = { sun: 0xffd09a, sunI: 7.8, hemiSky: 0xe2d0c4, hemiGround: 0xa07e62, hemiI: 2.45, env: 0.64 };

/** The photographed sky these settings call for; null for clear daytime, which is drawn. */
const photoOf = (st) => (st.time === 'day' && st.weather === 'clear' ? null : SKY_FILES[st.time] ? st.time : 'dusk');

/**
 * Puts on the sky and the light the settings ask for. What is there stays until a photographed sky has
 * arrived, and then all of it changes at once. Only at the very start is there nothing to keep: the drawn sky fills in.
 */
export function applyEnvironment(game) {
  const ticket = ++request, time = photoOf(game.settings);
  if (!time || !game.dressed) dress(game);
  if (!time) return;
  loadHDR(game.renderer, SKY_FILES[time]).then((sky) => {
    if (ticket !== request) return;
    dress(game);
    if (sky) applyPhotoSky(game, sky, time);
  });
}

/** Fetches the skies of dusk and night ahead, so that the first change to them is as quick as the next. */
export async function fetchSkies(game) {
  for (const time of ['dusk', 'night']) await loadHDR(game.renderer, SKY_FILES[time]);
}

function dress(game) {
  game.dressed = true;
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
  if (st.time === 'night') { near = 850; far = 2150; } // where the built blocks end: the sky behind them has the haze's colour
  if (st.weather === 'fog') { near = 30; far = 520; }
  if (st.weather === 'rain') { near = 90; far = 1100; fogColor.multiplyScalar(0.75); }
  // clear daytime is the film look, drawn here; everything else uses a photographed sky
  const film = st.time === 'day' && st.weather === 'clear';
  game.sun.shadow.radius = film ? 2 : 1; // the low sun's shadows have soft edges
  if (film) {
    near = -1; far = 1600; // far is the haze's distance scale: smaller is thicker
    fogColor = new THREE.Color().setRGB(...FILM_HAZE, THREE.SRGBColorSpace);
    game.sunDir.set(...FILM_SUN).normalize();
    game.sun.color.set(FILM.sun); game.sun.intensity = FILM.sunI;
    game.hemi.color.set(FILM.hemiSky); game.hemi.groundColor.set(FILM.hemiGround); game.hemi.intensity = FILM.hemiI;
    game.scene.environmentIntensity = FILM.env;
  }
  game.sky.uniforms.uFilm.value = film ? 1 : 0;
  game.sky.setNight(st.time === 'night' ? fogColor : null, game.sunDir, st.weather === 'clear' ? 1 : 0);
  game.atmosphere ||= createBirds(game.scene);
  game.atmosphere.visible = film;
  game.fog.color.copy(fogColor); game.fog.near = near; game.fog.far = far;
  game.rain.lines.visible = st.weather === 'rain';
  game.city.lampMat.color.set(0xffc985).multiplyScalar(p.night > 0.3 ? 2.4 : 0.9);
  game.city.lights.setOn(st.time === 'night');
  game.sky.setVeil(null);
  if (film) {
    dayEnv ||= dayEnvironment(game.renderer);
    game.sky.mesh.visible = true;
    game.scene.background = null;
    game.scene.environment = dayEnv;
    game.onSky?.();
    return;
  }
  game.sky.mesh.visible = true; // applyPhotoSky puts the photograph in its place
  game.scene.background = null;
}

/** Swaps the procedural sky for the photographed one and matches sun + haze to it. */
function applyPhotoSky(game, sky, time) {
  const st = game.settings;
  const s = game.scene;
  const L = { dusk: { bg: 0.9, env: 1.0, hemi: 0.25, sun: 2.4 }, day: { bg: 0.95, env: 1.25, hemi: 0.7, sun: 3.0 }, night: { bg: 0.6, env: 0.7, hemi: 0.6, sun: 0.5 } }[time];
  const p = TIME_PRESETS[time];
  // at night the photograph gives the light and the reflections only: its own sky is a grey dusk with blurred stars
  const drawn = time === 'night';
  game.sky.mesh.visible = drawn;
  s.background = drawn ? null : sky.background;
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
  if (drawn) {
    game.fog.color.set(p.fog).multiplyScalar(st.weather === 'rain' ? 0.75 : 1);
    game.sky.setNight(game.fog.color, game.sunDir, st.weather === 'clear' ? 1 : 0);
  } else game.sky.setVeil(game.fog.color, { rain: 5, fog: 2.5 }[st.weather] ?? 9);
  game.onSky?.();
}
