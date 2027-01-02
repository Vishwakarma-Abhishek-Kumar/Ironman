import * as THREE from 'three';
import './world/ultra.js'; // before any material is made
import { Input } from './core/input.js';
import { AudioSys } from './core/audio.js';
import { Game } from './game/game.js';
import { MODES, DIFFICULTY } from './game/modes.js';
import { MANUAL as KEY_MANUAL, TOUCH_MANUAL } from './game/controls.js';
import { SUITS, suitById, headsOf } from './suits/suits.js';
import { HangarScene } from './ui/hangar.js';
import { Hud } from './ui/hud.js';
import { Gallery, countTo, portrait } from './ui/gallery.js';
import { Progress } from './core/progress.js';
import { loadSettings, saveSettings, pilotLevel } from './core/storage.js';
import { fmtTime } from './core/util.js';
import { countPerson } from './core/visitors.js';
import { Pace } from './core/pace.js';
import { playSideways } from './ui/turn.js';
import { tick } from './world/city.js';

countPerson('opened');

const $ = (id) => document.getElementById(id);
const canvas = $('view');

// ---------------- Renderer ----------------
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.92;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.debug.checkShaderErrors = import.meta.env.DEV; // asking after each of some 140 shaders holds up the loading
renderer.shadowMap.type = THREE.PCFShadowMap; // PCFSoft is gone: three.js would change to this one at the first shadow, and build every shader again
// three's own order, but for the painted walls (`material.late`): they cost the most to shade, so they go
// last, when whatever stands before them is there already
renderer.setOpaqueSort((a, b) => a.groupOrder - b.groupOrder || a.renderOrder - b.renderOrder || !!a.material.late - !!b.material.late
  || a.material.id - b.material.id || a.materialVariant - b.materialVariant || a.z - b.z || a.id - b.id);

/** Graphics built into the processor, by the name the browser gives them. */
function builtIn() {
  const gl = renderer.getContext(), info = gl.getExtension('WEBGL_debug_renderer_info');
  const name = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  return /Intel(?!.*\bArc\b)|Radeon(\(TM\))? (Vega \d+ )?Graphics|SwiftShader|Basic Render/i.test(name);
}
const settings = loadSettings(builtIn());
const progress = new Progress();
let { profile } = progress; // always the save as it is: see progress.js
progress.on((p) => { profile = p; });
const audio = new AudioSys();
audio.setVolumes(settings.music, settings.sfx);
audio.setMuted(settings.muted);
audio.theme.play(); // from the loading screen on
const input = new Input(canvas, $('touch'));
document.body.classList.toggle('by-touch', input.isTouch);
const sideways = input.isTouch ? playSideways({ onUpright: () => { if (state === 'playing') pause(); } }) : null;
const MANUAL = input.isTouch ? TOUCH_MANUAL : KEY_MANUAL;
const hud = new Hud();
const hangar = new HangarScene(renderer);
hangar.audio = audio;
hangar.mayPrepare = (birth) => !preparing && /^(menu|hangar|loading)$/.test(state) && (!birth || !warming || state === 'hangar'); // the suits before the city, their suit-ups after it
const game = new Game(renderer, audio, input, settings);
game.hud = hud;
if (import.meta.env.DEV) { // Debug hook, development builds only.
window.__sf = {
  renderer, game, hangar, input, get state() { return state; },
  // render one frame and save it (with the DOM UI omitted) to .shots/<name>.jpg
  async shot(name = 'shot') {
    const inGame = state === 'playing' || state === 'paused' || state === 'results';
    renderer.render(inGame ? game.scene : hangar.scene, inGame ? game.camera : hangar.camera);
    const url = renderer.domElement.toDataURL('image/jpeg', 0.85);
    await fetch('/__shot', { method: 'POST', headers: { 'x-name': name }, body: url });
    return 'saved';
  },
};
}

// The scene is drawn straight to the screen at the display's own resolution: sharper than going
// through a post-processing chain, and a good deal cheaper.
function maxPixelRatio() {
  const q = settings.quality;
  const dprCap = q === 'high' || q === 'ultra' ? 1.5 : q === 'medium' ? 1.25 : 1;
  return Math.min(window.devicePixelRatio || 1, dprCap);
}
function setupRenderer() {
  renderer.setPixelRatio(maxPixelRatio());
  renderer.setSize(innerWidth, innerHeight, false);
}

// In play the game minds its own pace: when frames run long, what is far off thins out a step at a time, and
// only after that is the resolution eased down: on High and Medium never below the page's own (100%) on a
// scaled display, unless even 30 a second would slip. What a device settled on is remembered, so that its next flight starts out smooth.
const PACE_KEY = 'vikrant.pace';
const recall = () => { try { const [q, level] = JSON.parse(localStorage.getItem(PACE_KEY)); return q === settings.quality ? level : 0; } catch { return 0; } };
const pace = new Pace(recall());
let preparing = false; // nothing is drawn while new shaders are built
let suitsReady = false; // he can change into any suit without a wait
let warming = null; // behind the menu, the shaders of the city: a promise until they are there
function keepPace(seconds) {
  if (pace.frame(seconds)) applyPace(true);
}
function applyPace(keep) {
  game.struggling = pace.fine < 1;
  game.city?.ease(pace.far);
  const max = maxPixelRatio(), min = settings.quality === 'low' ? max * 0.75 : max > 1 ? 1 : max * 0.8, next = (min + (max - min) * pace.fine) * pace.sharp;
  if (Math.abs(next - renderer.getPixelRatio()) > 0.001) { renderer.setPixelRatio(next); renderer.setSize(innerWidth, innerHeight, false); }
  if (keep) try { localStorage.setItem(PACE_KEY, JSON.stringify([settings.quality, pace.level])); } catch { /* private window */ }
}

// ---------------- State ----------------
var state = 'loading';  // (var: the sideways card asks for it before it is set)
// loading | menu | hangar | playing | paused | results
let currentSuit = suitById(profile.suit); // the one he has on; the gallery may be showing another
let selectedMode = MODES[0];
let selectedDiff = profile.lastDiff || 'veteran';



function showScreen(id) {
  for (const s of ['loading', 'menu', 'hangar', 'hud']) $(s).classList.toggle('show', s === id);
  $('touch').classList.toggle('show', id === 'hud' && input.isTouch);
}

const modalStack = [];
function openModal(id) {
  const m = $(id);
  if (!m.classList.contains('show')) { m.classList.add('show'); modalStack.push(id); }
  if (id === 'settings') syncSettingsForm();
  if (id === 'stats') renderStats();
  if (id === 'controls') renderManual();
  audio.click();
}
function closeModal(id) {
  $(id).classList.remove('show');
  const i = modalStack.lastIndexOf(id); if (i >= 0) modalStack.splice(i, 1);
}
function closeTopModal() { const id = modalStack[modalStack.length - 1]; if (id && id !== 'pause' && id !== 'results') closeModal(id); return !!id; }

function toast(text, ms = 2600) {
  const t = $('toast'); t.textContent = text; t.classList.add('show');
  clearTimeout(toast.to); toast.to = setTimeout(() => t.classList.remove('show'), ms);
}

// ---------------- Flight manual ----------------
let manualTab = 0;
let manualResumes = false; // opened with H mid-flight, so H hands straight back to the flight

/** "A A / D D" -> key caps, with "/" (either), "+" (together) and "–" (range) between them. */
function keyCaps(keys) {
  if (input.isTouch) return `<kbd>${keys}</kbd>`;
  return keys.split(' ').map((k) => (['/', '+', '–'].includes(k) ? `<i>${k}</i>` : `<kbd>${k}</kbd>`)).join('');
}
function renderManual(tab = manualTab) {
  manualTab = (tab + MANUAL.length) % MANUAL.length;
  const tabs = $('manualTabs');
  if (!tabs.childElementCount) {
    MANUAL.forEach((page, i) => {
      const b = document.createElement('button');
      b.role = 'tab';
      b.textContent = page.tab;
      b.addEventListener('click', () => { renderManual(i); audio.click(); });
      tabs.appendChild(b);
    });
  }
  [...tabs.children].forEach((b, i) => { b.classList.toggle('on', i === manualTab); b.ariaSelected = i === manualTab; });
  const body = $('manualBody');
  body.innerHTML = MANUAL[manualTab].groups.map((g) => `<section><p class="spec-tag"><span>${g.title}</span></p><dl>${g.rows
    .map((r) => `<div><dt>${keyCaps(r.keys)}</dt><dd><b>${r.name}</b><span>${r.text}</span></dd></div>`).join('')}</dl></section>`).join('');
  body.scrollTop = 0;
}
function toggleManual() {
  if ($('controls').classList.contains('show')) {
    closeModal('controls');
    if (manualResumes) resume();
    manualResumes = false;
    return;
  }
  if (state === 'loading') return;
  manualResumes = state === 'playing';
  if (state === 'playing') pause();
  openModal('controls');
}

// ---------------- Menu ----------------
const asset = (name) => new URL(`${import.meta.env.BASE_URL}assets/site/${name}.webp`, document.baseURI).href;
function bestText(mode) {
  if (mode.id === 'free') return profile.stats.shards ? `${profile.stats.shards} SHARDS LOGGED` : '';
  const vals = Object.entries(profile.best).filter(([k]) => k.startsWith(mode.id + '_'));
  if (!vals.length) return '';
  if (mode.id === 'race') { const b = Math.min(...vals.map(([, v]) => v)); return `BEST ${fmtTime(b)}`; }
  const b = Math.max(...vals.map(([, v]) => v)); return `BEST ${b.toLocaleString()}`;
}

function showKeys() {
  $('hudKeys').hidden = !settings.showKeys;
}

const MODE_ICONS = {
  free: '<path d="M21 3 3 10l6 3 3 7Z M9 13l5-4"/>',
  race: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5.5"/>',
  siege: '<path d="M12 2 4 5v7c0 5 3.5 8 8 10 4.5-2 8-5 8-10V5Z M12 7.5l1.4 2.9 3.1.4-2.3 2.2.6 3.1-2.8-1.5-2.8 1.5.6-3.1-2.3-2.2 3.1-.4Z"/>',
  patrol: '<path d="M7 3h10v6a5 5 0 0 1-10 0Z M7 5H3c0 4 1.5 6 4.5 6 M17 5h4c0 4-1.5 6-4.5 6 M12 14v4 M8 21h8 M9 18h6"/>',
};
function renderModeList() {
  const list = $('modeList');
  list.innerHTML = '';
  for (const m of MODES) {
    const b = document.createElement('button');
    b.className = 'mode-card';
    b.style.setProperty('--pic', `url("${asset(m.id)}")`);
    const best = bestText(m);
    b.innerHTML = `<i></i><span class="mc-text"><svg viewBox="0 0 24 24" aria-hidden="true">${MODE_ICONS[m.id]}</svg><b>${m.name.toLowerCase()}</b><small>${best || m.short}</small></span>`;
    b.addEventListener('mouseenter', () => audio.hover());
    b.addEventListener('click', () => openBriefing(m));
    list.appendChild(b);
  }
}

function renderPilot() {
  const lv = pilotLevel(profile.xp);
  $('pilotLevel').textContent = lv.level;
  $('pilotXp').textContent = `${profile.xp.toLocaleString()} XP`;
  $('xpFill').style.width = `${(lv.progress * 100).toFixed(1)}%`;
}

function goMenu() {
  state = 'menu';
  menuFrames = 0;
  if (!warming) game.stop();
  input.enabled = false;
  input.exitLock();
  hud.clearOverlay();
  hangar.stopSuitUp();
  hangar.setLayout('menu');
  hangar.dragEnabled = false;
  renderModeList(); renderPilot();
  showScreen('menu');
  audio.theme.play();
  prepareSuits();
}

// ---------------- Hangar ----------------
/** Back to the loading bar if the shaders are not there yet, and on with `then` once they are. */
function whenWarm(then) {
  if (!warming) return true;
  state = 'loading';
  showScreen('loading');
  warming.then(then);
  return false;
}
function goHangar() {
  if (!suitsReady && !input.isTouch) { // a moment behind the bar, and then every card answers at once
    state = 'loading'; showScreen('loading');
    hangar.wearable.then(goHangar);
    return;
  }
  document.activeElement?.blur(); // so Enter means "equip", not "press the last button again"
  state = 'hangar';
  hangar.setLayout('hangar');
  hangar.dragEnabled = true;
  showScreen('hangar');
  gallery.enter();
  hangar.changeSuit(currentSuit, headOf(currentSuit), true);
  hangar.playSuitUp();
  hangar.prepareAll(SUITS);
  renderPilot();
  audio.click();
}

// ---------------- Briefing ----------------
function openBriefing(m) {
  selectedMode = m;
  $('bEyebrow').textContent = m.hasDifficulty ? 'MISSION BRIEFING' : 'OPEN AIRSPACE';
  $('bTitle').textContent = m.name;
  $('bDesc').textContent = m.desc;
  $('bObj').innerHTML = m.objectives.map((o) => `<li>${o}</li>`).join('');
  const seg = $('bDiff');
  seg.style.display = m.hasDifficulty ? '' : 'none';
  seg.previousElementSibling.style.display = m.hasDifficulty ? '' : 'none';
  updateDiff();
  openModal('briefing');
}
function updateDiff() {
  $('bDiff').querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.d === selectedDiff));
  const key = `${selectedMode.id}_${selectedDiff}`;
  const v = profile.best[key];
  let txt = '';
  if (selectedMode.hasDifficulty && v != null) txt = selectedMode.id === 'race' ? `PERSONAL BEST · ${fmtTime(v)}` : `HIGH SCORE · ${v.toLocaleString()}`;
  $('bRecord').textContent = txt + (selectedMode.hasDifficulty ? `${txt ? '   ' : ''}XP ×${DIFFICULTY[selectedDiff].xp}` : '');
}

// ---------------- Play ----------------
function launch() {
  sideways?.hold();
  closeModal('briefing');
  progress.setDiff(selectedDiff);
  audio.init();
  if (!whenWarm(launch)) return;
  state = 'playing';
  audio.theme.stop(); // out there it is the city that is heard
  pace.release();
  input.reset();
  input.enabled = true;
  showScreen('hud');
  showPowers();
  game.start(selectedMode.id, selectedMode.hasDifficulty ? selectedDiff : 'veteran', currentSuit);
  input.requestLock();
}

function pause() {
  if (state !== 'playing') return;
  state = 'paused';
  game.paused = true;
  input.reset();
  input.enabled = false; // the arrows, Tab and Space belong to the menu now
  input.exitLock();
  audio.engine(0, 0, false, false);
  openModal('pause');
}
function resume() {
  if (state !== 'paused') return;
  closeModal('pause');
  for (const id of ['settings', 'controls']) closeModal(id);
  state = 'playing';
  game.paused = false;
  input.reset();
  input.enabled = true;
  input.requestLock();
}

function endMission() {
  closeModal('pause');
  game.paused = false;
  game.finish(game.modeId === 'free');
}

game.onFinish = (res) => {
  state = 'results';
  input.enabled = false;
  input.exitLock();
  $('touch').classList.remove('show');
  const { kills, rings, shards, powers, distance, time } = res.raw;
  const run = { id: game.runId, mode: res.modeId, diff: res.diffKey, win: res.win, score: res.score, best: res.best, kills, rings, shards, powers, distance, time, times: res.modeId === 'free' ? 1 : (DIFFICULTY[res.diffKey] || DIFFICULTY.veteran).xp };
  const earned = progress.mission(run), newBest = run.newBest;
  prepareSuits();

  $('rEyebrow').textContent = newBest ? 'NEW PERSONAL BEST' : 'MISSION REPORT';
  $('rTitle').textContent = res.title;
  $('rTitle').style.color = res.win ? '' : 'var(--danger)';
  $('rSub').textContent = res.sub;
  $('rGrid').innerHTML = res.stats.map(([k, v]) => `<div><small>${k}</small><b class="mono">${v}</b></div>`).join('');
  showEarned(earned);

  openModal('results');
};

/** What a mission paid, line by line, and what it opened. */
function showEarned({ lines, unlocked, from, to, before, level }) {
  const lv = pilotLevel(to), was = pilotLevel(from);
  $('rXp').count = 0; countTo($('rXp'), to - from, (n) => `+${Math.round(n).toLocaleString()}`, 1400);
  $('rLines').innerHTML = lines.map((l) => `<li class="${l.kind}"><span>${{ achievement: 'Achievement · ', daily: 'Daily challenge · ' }[l.kind] || ''}${l.label}</span><b>+${l.xp.toLocaleString()}</b></li>`).join('');
  $('rLevel').textContent = level > before ? `LEVEL UP · ${level}` : `LEVEL ${level}`;
  $('rLeft').textContent = `${Math.round(lv.left).toLocaleString()} XP to ${level + 1}`;
  const bar = $('rBar'); bar.style.transition = 'none'; bar.style.width = `${level > before ? 0 : was.progress * 100}%`; void bar.offsetWidth;
  bar.style.transition = ''; bar.style.width = `${lv.progress * 100}%`;
  const box = $('rSuits');
  box.innerHTML = unlocked.map((s) => `<button class="got-suit" data-suit="${s.id}" style="--glow:#${s.colors.glow.toString(16).padStart(6, '0')}"><img src="${portrait(s.id)}" alt=""><span><b>${s.name} SUIT UNLOCKED</b><small>${s.power.name} · see it in the gallery</small></span></button>`).join('');
  for (const b of box.children) b.addEventListener('click', () => { closeModal('results'); goMenu(); goHangar(); gallery.look(suitById(b.dataset.suit)); });
  if (level > before || unlocked.length) setTimeout(() => audio.win(), 700);
}

// ---------------- Stats ----------------
function renderStats() {
  const s = profile.stats;
  const lv = pilotLevel(profile.xp);
  const items = [
    ['PILOT LEVEL', lv.level], ['TOTAL XP', profile.xp.toLocaleString()], ['SORTIES', s.flights], ['MISSIONS WON', s.wins],
    ['HOSTILES DOWN', s.kills], ['RINGS CLEARED', s.rings], ['SHARDS', s.shards],
    ['DISTANCE', `${(s.distance / 1000).toFixed(1)} KM`], ['FLIGHT TIME', fmtTime(s.time).slice(0, 5)],
  ];
  $('statGrid').innerHTML = items.map(([k, v]) => `<div><small>${k}</small><b class="mono">${v}</b></div>`).join('');
  const bests = [];
  for (const m of MODES.filter((x) => x.hasDifficulty)) for (const d of Object.keys(DIFFICULTY)) {
    const v = profile.best[`${m.id}_${d}`];
    bests.push([`${m.name} · ${DIFFICULTY[d].label}`, v == null ? '—' : m.id === 'race' ? fmtTime(v) : v.toLocaleString()]);
  }
  $('bestGrid').innerHTML = bests.map(([k, v]) => `<div><small>${k}</small><b class="mono">${v}</b></div>`).join('');
}

// ---------------- Settings ----------------
function syncSettingsForm() {
  $('sQuality').value = settings.quality; $('sTime').value = settings.time; $('sWeather').value = settings.weather;
  $('sSens').value = settings.sens; $('sSensAt').textContent = settings.sens.toFixed(2); $('sMusic').value = settings.music; $('sSfx').value = settings.sfx;
  $('sInvert').checked = settings.invert; $('sFps').checked = settings.showFps; $('sKeys').checked = settings.showKeys;
}
/** The picture stands still behind a notice until every surface's shader is ready. */
async function rebuild(notice, change) {
  preparing = true;
  toast(notice, 1e6);
  await new Promise((r) => setTimeout(r, 60)); // so that the notice shows
  try { change?.(); await game.prepare(); } finally { preparing = false; }
  toast('GRAPHICS READY');
}
function bindSettings() {
  const on = (id, ev, fn) => $(id).addEventListener(ev, fn);
  on('sQuality', 'change', async (e) => {
    const was = settings.quality;
    settings.quality = e.target.value; saveSettings(settings);
    pace.reset(); applyPace(true);
    const shaders = (q) => (q === 'ultra' || q === 'low' ? q : 'usual'); // Ultra and Low have their own
    if (shaders(was) === shaders(settings.quality)) { setupRenderer(); game.applyQuality(); return; }
    e.target.disabled = true;
    await rebuild(settings.quality === 'ultra' ? 'PREPARING ULTRA · UP TO A MINUTE' : 'CHANGING GRAPHICS', () => { setupRenderer(); game.applyQuality(); });
    e.target.disabled = false;
  });
  // another sky means new shaders as well; on Ultra they are long enough to build to be worth a notice
  game.onSky = () => { if (settings.quality === 'ultra' && state !== 'loading' && !preparing) rebuild('CHANGING THE SKY'); };
  on('sTime', 'change', (e) => { settings.time = e.target.value; saveSettings(settings); game.applyEnvironment(); });
  on('sWeather', 'change', (e) => { settings.weather = e.target.value; saveSettings(settings); game.applyEnvironment(); });
  on('sSens', 'input', (e) => { settings.sens = +e.target.value; $('sSensAt').textContent = settings.sens.toFixed(2); saveSettings(settings); });
  on('sMusic', 'input', (e) => { settings.music = +e.target.value; audio.setVolumes(settings.music, settings.sfx); saveSettings(settings); });
  on('sSfx', 'input', (e) => { settings.sfx = +e.target.value; audio.setVolumes(settings.music, settings.sfx); saveSettings(settings); });
  on('sInvert', 'change', (e) => { settings.invert = e.target.checked; saveSettings(settings); });
  on('sFps', 'change', (e) => { settings.showFps = e.target.checked; saveSettings(settings); });
  on('sKeys', 'change', (e) => { settings.showKeys = e.target.checked; saveSettings(settings); showKeys(); });
  on('sReset', 'click', () => {
    if (!confirm('Reset all XP, records, achievements and unlocked suits? This cannot be undone.')) return;
    progress.reset();
    wear(suitById(profile.suit));
    renderModeList(); renderPilot();
    toast('PROGRESS RESET');
  });
}

function updateSoundBtn() { $('btnSound').classList.toggle('muted', settings.muted); }

// ---------------- System keys ----------------
function toggleSound() {
  audio.init();
  settings.muted = !settings.muted;
  audio.setMuted(settings.muted);
  saveSettings(settings);
  updateSoundBtn();
}
function setEnvironment(key, value) {
  settings[key] = value;
  saveSettings(settings);
  syncSettingsForm();
  game.applyEnvironment();
  toast(`${key === 'time' ? 'TIME' : 'WEATHER'} · ${value.toUpperCase()}`);
}
function restart() {
  closeModal('pause');
  state = 'playing';
  game.paused = false;
  input.reset();
  input.enabled = true;
  game.start(game.modeId, game.diffKey, currentSuit);
  input.requestLock();
}
/** What Vikrant wears on his head: the same choice in the Hangar and in play, kept for next time. */
function headOf(suit) {
  const all = headsOf(suit), kept = suit.id === 'vikrant' ? settings.head : settings.heads?.[suit.id];
  return all.includes(kept) ? kept : all[0];
}
function nextHead() {
  const suit = state === 'hangar' ? gallery.shown : currentSuit, all = headsOf(suit), head = all[(all.indexOf(headOf(suit)) + 1) % all.length];
  if (suit.id === 'vikrant') settings.head = head; else settings.heads = { ...settings.heads, [suit.id]: head };
  saveSettings(settings);
  showHead();
  audio.click();
}
function showHead() {
  const shown = state === 'hangar' ? gallery.shown : currentSuit;
  hangar.setHead(headOf(shown));
  game.player?.setHead(headOf(currentSuit));
  $('hHood').textContent = `HEAD: ${headOf(shown).toUpperCase()}`;
}
/** Puts a suit on for play, and has its shaders ready before he flies in it. */
async function wear(suit) {
  if (currentSuit.id === suit.id && game.player.def?.id === suit.id) return;
  currentSuit = suit;
  const P = game.player;
  P.setHead(headOf(suit));
  P.setSuit(suit);
  showPowers();
  const { model } = P;
  await model.ready;
  if (P.model === model) await renderer.compileAsync(model.root, game.camera, game.scene).catch(() => {});
}
/** In flight he changes into any suit that he has unlocked, and keeps it on: see game/wardrobe.js. */
function setUpWardrobe() {
  const w = game.wardrobe;
  w.owned = () => SUITS.filter((s) => progress.owns(s.id));
  w.headOf = headOf;
  w.onWear = (suit) => { currentSuit = suit; progress.equip(suit.id); showPowers(); };
}
/** His other suits are got ready while nothing moves that it could hold up. */
function prepareSuits() {
  if (!warming && game.wardrobe) game.wardrobe.prepareAll(() => /^(menu|results|paused)$/.test(state) && !warming && !preparing).catch((err) => console.error(err));
}
/** The touch buttons for the weapons that only Vikrant has. */
function showPowers() {
  const hero = !!currentSuit.hero;
  $('btnSuit').textContent = currentSuit.power.name.toUpperCase();
  $('btnWear').hidden = progress.profile.owned.length < 2;
  for (const b of document.querySelectorAll('#powerTray .only-hero')) b.hidden = !hero;
  for (const b of document.querySelectorAll('#powerTray [data-hero]')) { b.dataset.suit ||= b.textContent; b.textContent = hero ? b.dataset.hero : b.dataset.suit; }
}
function systemKey(code) {
  if (code === 'KeyM') { toggleSound(); toast(settings.muted ? 'SOUND OFF' : 'SOUND ON'); }
  else if (code === 'KeyY' && state === 'playing' && currentSuit.hero) nextHead();
  else if (code === 'F3') { settings.showFps = !settings.showFps; saveSettings(settings); syncSettingsForm(); }
  else if (code === 'KeyN') { const all = ['day', 'dusk', 'night']; setEnvironment('time', all[(all.indexOf(settings.time) + 1) % all.length]); }
  else if (code === 'KeyO') { const all = ['clear', 'rain', 'fog']; setEnvironment('weather', all[(all.indexOf(settings.weather) + 1) % all.length]); }
  else if (code === 'KeyR' && (state === 'playing' || (state === 'paused' && modalStack[modalStack.length - 1] === 'pause')) && !game.ended) restart();
}
function hangarKey(e) {
  if ((e.code === 'ArrowLeft' || e.code === 'ArrowRight') && gallery.tab !== 'progress') { gallery.step(e.code === 'ArrowLeft' ? -1 : 1); audio.click(); }
  else if (e.code === 'Enter' && !e.target.closest?.('button')) gallery.act();
  else if (e.code === 'KeyE') { hangar.playSuitUp(); audio.click(); }
  else if (e.code === 'KeyY') nextHead();
  else if (e.code === 'KeyG' || e.code === 'Escape') { goMenu(); audio.click(); }
  else return;
  e.preventDefault();
}

// ---------------- Gallery ----------------
/** How high he stands in the frame, clear of what lies along its foot. */
const RISE = { suits: () => (innerWidth < innerHeight ? 0.12 : 0.095), powers: () => (innerWidth < innerHeight ? 0.13 : 0), progress: () => 0 };
const gallery = new Gallery(progress, {
  look: (suit) => {
    hangar.changeSuit(suit, headOf(suit), gallery.tab === 'suits');
    $('hHood').textContent = `HEAD: ${headOf(suit).toUpperCase()}`;
    $('hFlash').classList.remove('go'); void $('hFlash').offsetWidth; $('hFlash').classList.add('go');
  },
  tab: (tab) => { hangar.targetRise = RISE[tab](); hangar.powers.stop(); },
  equip: (suit) => { wear(suit); audio.chime(); if (hangar.change || hangar.show) hangar.sparks.burst(suit.colors.glow, 200, 2.4); else hangar.playSuitUp(); toast(`${suit.name} SUIT EQUIPPED`); },
  refuse: (suit) => { audio.crash?.(); toast(`${suit.name} UNLOCKS AT LEVEL ${suit.level}`); },
  fly: () => { selectedMode = MODES[0]; launch(); },
  show: () => hangar.showPower(),
  click: () => audio.click(),
});
// another tab may have changed what he wears, or reset it all
progress.on((p) => { if (game.player?.def && currentSuit.id !== p.suit && (state === 'menu' || state === 'hangar')) wear(suitById(p.suit)); });

// ---------------- Wiring ----------------
function bindUI() {
  document.querySelectorAll('[data-open]').forEach((b) => b.addEventListener('click', () => openModal(b.dataset.open)));
  document.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => { closeModal(b.closest('.modal').id); audio.click(); }));
  document.querySelectorAll('.modal').forEach((m) => m.addEventListener('click', (e) => { if (e.target === m && m.id !== 'pause' && m.id !== 'results') closeModal(m.id); }));
  document.querySelectorAll('[data-hangar]').forEach((b) => b.addEventListener('click', () => goHangar()));
  document.querySelectorAll('[data-fly]').forEach((b) => b.addEventListener('click', () => { selectedMode = MODES[0]; launch(); }));
  document.querySelectorAll('[data-manual], #powerRow button').forEach((b) => b.addEventListener('click', () => { manualTab = MANUAL.findIndex((p) => p.tab.startsWith(b.dataset.manual || 'Combat')); openModal('controls'); }));
  // the hero leans a little after the mouse
  $('menu').addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') return;
    $('menu').style.setProperty('--mx', (e.clientX / innerWidth - 0.5).toFixed(3));
    $('menu').style.setProperty('--my', (e.clientY / innerHeight - 0.5).toFixed(3));
  });
  $('hangarBack').addEventListener('click', () => { goMenu(); audio.click(); });
  $('hSuitUp').addEventListener('click', () => { if (hangar.show) hangar.stopSuitUp(); else hangar.playSuitUp(); audio.click(); });
  $('hHood').addEventListener('click', nextHead);
  $('btnHood').addEventListener('click', nextHead);
  // a mouse click leaves no focus behind, so it cannot steal Enter from "equip"
  $('hangar').addEventListener('click', (e) => { if (e.detail) e.target.closest('button')?.blur(); });
  $('bDiff').querySelectorAll('button').forEach((b) => b.addEventListener('click', () => { selectedDiff = b.dataset.d; updateDiff(); audio.click(); }));
  $('bLaunch').addEventListener('click', launch);
  $('pResume').addEventListener('click', resume);
  $('pRestart').addEventListener('click', restart);
  $('pQuit').addEventListener('click', endMission);
  $('btnPause').addEventListener('click', pause);
  $('rRetry').addEventListener('click', () => {
    closeModal('results');
    selectedMode = MODES.find((m) => m.id === game.modeId);
    selectedDiff = game.diffKey;
    launch();
  });
  $('rMenu').addEventListener('click', () => { closeModal('results'); goMenu(); });
  $('btnSound').addEventListener('click', toggleSound);
  $('btnFull').addEventListener('click', () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else document.documentElement.requestFullscreen?.().catch(() => toast('FULLSCREEN UNAVAILABLE'));
  });
  document.querySelectorAll('button').forEach((b) => b.addEventListener('pointerenter', () => { if (b.closest('#menu, #hangar, .modal')) audio.hover(); }));

  // first interaction unlocks audio
  const unlock = () => audio.init();
  window.addEventListener('pointerdown', unlock, { once: true });
  window.addEventListener('keydown', unlock, { once: true });

  window.addEventListener('keydown', (e) => {
    if (e.code === 'F3') e.preventDefault(); // the browser's "find next"
    // Ctrl+R and friends stay the browser's; typing in the settings form stays typing
    if (e.repeat || state === 'loading' || e.metaKey || (e.ctrlKey && state !== 'playing') || (e.ctrlKey && e.code === 'KeyR') || e.target.matches?.('select, input')) return;
    if (e.code === 'KeyH') return toggleManual();
    const top = modalStack[modalStack.length - 1];
    if (top === 'controls' && (e.code === 'ArrowLeft' || e.code === 'ArrowRight')) {
      e.preventDefault();
      renderManual(manualTab + (e.code === 'ArrowLeft' ? -1 : 1));
      return;
    }
    if (e.code === 'KeyP' || e.code === 'Escape') {
      if (state === 'playing') return pause();
      if (state === 'paused' && top === 'pause') { if (e.code === 'KeyP') resume(); return; }
      if (top) { closeTopModal(); manualResumes = false; return; }
    }
    systemKey(e.code);
    if (modalStack.length) return;
    if (state === 'menu') {

    } else if (state === 'hangar') hangarKey(e);
  });
  input.onLockChange = (locked) => {
    // pressing Esc releases pointer lock without a keydown: treat it as pause
    if (!locked && state === 'playing' && !game.ended) pause();
  };
  document.addEventListener('visibilitychange', () => { if (document.hidden && state === 'playing') pause(); });

  window.addEventListener('resize', onResize);
  bindSettings();
  updateSoundBtn();
}

function onResize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false);
  hangar.resize(w, h);
  game.resize(w, h);
  hud.resize();
}

// ---------------- Loop ----------------
let last = performance.now(), menuFrames = 0;
let perfTime = 0, perfFrames = 0;
/** F3: frame rate, frame time and the size actually being drawn, refreshed twice a second. */
function perfReadout(seconds) {
  const el = $('fps');
  if (!settings.showFps) { if (el.textContent) el.textContent = ''; perfTime = perfFrames = 0; return; }
  perfTime += seconds; perfFrames++;
  if (perfTime < 0.5) return;
  const c = renderer.domElement;
  el.textContent = `${Math.round(perfFrames / perfTime)} FPS · ${((perfTime / perfFrames) * 1000).toFixed(1)} ms · ${c.width}×${c.height}${pace.level ? ` · FAR ${Math.round(pace.far * 100)}%` : ''}`;
  perfTime = perfFrames = 0;
}
function frame(now) {
  requestAnimationFrame(frame);
  if (preparing) { last = now; return; }
  if (pace.steady && state === 'playing' && now - last < 26) return; // an even 30: every other turn of a 60 Hz screen
  const dt = Math.min(0.1, (now - last) / 1000);
  perfReadout(Math.max(0, (now - last) / 1000));
  if (state === 'playing') keepPace((now - last) / 1000); else pace.pause();
  last = now;
  const inGame = state === 'playing' || state === 'paused' || (state === 'results' && game.player.model);
  if (inGame) {
    game.update(dt);
    game.render(null);
  } else if (state === 'hangar' || (state === 'menu' && !warming && menuFrames++ < 120)) { // the landing page covers the showroom: a few frames get it ready, then it rests
    hangar.active = true;
    hangar.update(dt);
    if (state === 'hangar') {
      $('hangar').classList.toggle('suiting', !!hangar.show);
      const label = hangar.show ? 'SKIP SUIT-UP' : 'REPLAY SUIT-UP';
      if ($('hSuitUp').textContent !== label) $('hSuitUp').textContent = label;
      const title = hangar.show?.caption || '';
      if ($('hTitle').textContent !== title) {
        $('hTitle').textContent = title;
        $('hTitle').animate([{ opacity: 0, letterSpacing: '.4em' }, { opacity: 1, letterSpacing: '.06em' }], { duration: 450, easing: 'ease-out' });
      }
    }
    renderer.render(hangar.scene, hangar.camera);
  }
  input.endFrame();
}

// ---------------- Boot ----------------
/** The first screen, until its button is pressed: a browser lets the music play only after a press on the page. */
function entered() {
  return new Promise((go) => {
    const enter = () => {
      window.removeEventListener('keydown', key);
      audio.init();
      audio.theme.start();
      audio.click();
      $('loading').classList.remove('waits');
      countPerson('entered');
      go();
    };
    const key = (e) => { if ((e.code === 'Enter' || e.code === 'NumpadEnter' || e.code === 'Space') && !e.repeat) { e.preventDefault(); enter(); } };
    $('btnEnter').addEventListener('click', enter, { once: true });
    window.addEventListener('keydown', key);
  });
}
async function boot() {
  const fill = $('loadFill'), text = $('loadText');
  const progress = (p, msg) => { fill.style.width = `${Math.round(p * 100)}%`; if (msg) text.textContent = msg; };
  progress(0.05, 'STARTING SYSTEMS');
  setupRenderer();
  onResize();
  bindUI();
  showPowers();
  await entered();
  await tick();
  try {
    await game.init(progress);
    setUpWardrobe();
    game.applyQuality();
    applyPace();
    game.resize(innerWidth, innerHeight);
    game.player.setHead(headOf(currentSuit));
    game.player.setSuit(currentSuit);
    await game.player.model.ready;
    progress(0.95, 'WARMING UP THE CITY');
    await game.stage(); // so that Launch answers at once
  } catch (err) {
    console.error(err);
    text.textContent = 'FAILED TO START: WEBGL REQUIRED';
    return;
  }
  const suits = input.isTouch ? Promise.resolve() : (hangar.prepareAll(SUITS), hangar.wearable.then(() => { suitsReady = true; })); // on a phone not until he opens the gallery
  warming = suits.then(() => game.warmUp(() => state === 'hangar')).catch((err) => console.error(err)).then(() => {
    warming = null;
    prepareSuits();
    // while the menu is open: in flight it would be felt. A small device is spared the memory until it asks for them
    if (state === 'menu' && settings.quality !== 'low') game.fetchSkies();
  });
  hangar.setSuit(currentSuit);
  showHead();
  showKeys();
  goMenu();
  requestAnimationFrame(frame);
}

boot();
