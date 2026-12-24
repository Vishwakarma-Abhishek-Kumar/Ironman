import * as THREE from 'three';
import { Input } from './core/input.js';
import { AudioSys } from './core/audio.js';
import { Game } from './game/game.js';
import { MODES, DIFFICULTY } from './game/modes.js';
import { MANUAL } from './game/controls.js';
import { SUITS, suitById, deriveStats } from './suits/suits.js';
import { HangarScene } from './ui/hangar.js';
import { Hud } from './ui/hud.js';
import { loadProfile, saveProfile, loadSettings, saveSettings, pilotLevel, resetProfile } from './core/storage.js';
import { fmtTime } from './core/util.js';
import { tick } from './world/city.js';

const $ = (id) => document.getElementById(id);
const canvas = $('view');

// ---------------- Renderer ----------------
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.92;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const settings = loadSettings();
let profile = loadProfile();
const audio = new AudioSys();
audio.setVolumes(settings.music, settings.sfx);
audio.setMuted(settings.muted);
const input = new Input(canvas, $('touch'));
const hud = new Hud();
const hangar = new HangarScene(renderer);
const game = new Game(renderer, audio, input, settings);
game.hud = hud;
if (import.meta.env.DEV) // Debug hook, development builds only.
if (import.meta.env.DEV) {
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
  const dprCap = q === 'high' ? 1.5 : q === 'medium' ? 1.25 : 1;
  return Math.min(window.devicePixelRatio || 1, dprCap);
}
function setupRenderer() {
  renderer.setPixelRatio(maxPixelRatio());
  renderer.setSize(innerWidth, innerHeight, false);
}

// In play, High and Medium keep the screen's full resolution while frames come quickly, and ease
// down when they run long: never below the page's own (100%) resolution on a scaled display.
let slowTime = 0, slowFrames = 0;
function adaptResolution(seconds) {
  if (settings.quality === 'low' || seconds > 0.2) return; // a tab switch or a load says nothing
  slowTime += seconds; slowFrames++;
  if (slowTime < 1.5) return;
  const average = slowTime / slowFrames;
  slowTime = slowFrames = 0;
  const max = maxPixelRatio(), min = max > 1 ? 1 : max * 0.8, now = renderer.getPixelRatio();
  // the gap between the two limits stops it hunting back and forth
  const next = average > 0.03 ? Math.max(min, now - 0.125) : average < 0.018 ? Math.min(max, now + 0.125) : now;
  if (next !== now) { renderer.setPixelRatio(next); renderer.setSize(innerWidth, innerHeight, false); }
}

// ---------------- State ----------------
let state = 'loading';  // loading | menu | hangar | playing | paused | results
// Saves made with an earlier roster: give back the XP spent on suits that no longer exist.
if (profile.owned.some((id) => !SUITS.some((s) => s.id === id))) {
  profile.owned = []; profile.spent = 0; saveProfile(profile);
}
let currentSuit = suitById(profile.suit);
if (!isUnlocked(currentSuit)) currentSuit = SUITS[0];
let hangarIndex = SUITS.indexOf(currentSuit);
let selectedMode = MODES[0];
let selectedDiff = profile.lastDiff || 'veteran';

function isUnlocked(def) { return def.unlock === 0 || profile.owned.includes(def.id); }
function xpBalance() { return Math.max(0, profile.xp - profile.spent); }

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

function toast(text) {
  const t = $('toast'); t.textContent = text; t.classList.add('show');
  clearTimeout(toast.to); toast.to = setTimeout(() => t.classList.remove('show'), 2600);
}

// ---------------- Flight manual ----------------
let manualTab = 0;
let manualResumes = false; // opened with H mid-flight, so H hands straight back to the flight

/** "A A / D D" -> key caps, with "/" (either), "+" (together) and "–" (range) between them. */
function keyCaps(keys) {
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

function renderModeList() {
  const list = $('modeList');
  list.innerHTML = '';
  MODES.forEach((m, i) => {
    const b = document.createElement('button');
    b.className = 'mode-card' + (i === 0 ? ' active' : '');
    const best = bestText(m);
    b.innerHTML = `<span class="mc-num mono">${String(i + 1).padStart(2, '0')}</span><span class="mc-text"><b>${m.name}</b><small>${m.short}</small>${best ? `<span class="mc-best">${best}</span>` : ''}</span><span class="mc-go">›</span>`;
    b.addEventListener('mouseenter', () => { list.querySelectorAll('.mode-card').forEach((x) => x.classList.remove('active')); b.classList.add('active'); audio.hover(); });
    b.addEventListener('click', () => openBriefing(m));
    list.appendChild(b);
  });
  $('hangarNum').textContent = String(MODES.length + 1).padStart(2, '0');
}

function renderPilot() {
  const lv = pilotLevel(profile.xp);
  $('pilotLevel').textContent = lv.level;
  $('pilotXp').textContent = `${profile.xp.toLocaleString()} XP`;
  $('xpFill').style.width = `${(lv.progress * 100).toFixed(1)}%`;
  $('hangarXp').textContent = xpBalance().toLocaleString();
  $('hangarCount').textContent = `${SUITS.filter(isUnlocked).length}/${SUITS.length}`;
}

function renderNameplate() {
  const i = SUITS.indexOf(currentSuit);
  $('npIndex').textContent = `${String(i + 1).padStart(2, '0')} / ${String(SUITS.length).padStart(2, '0')}`;
  $('npName').textContent = currentSuit.name;
  $('npClass').textContent = currentSuit.cls.toUpperCase();
  $('npTicks').innerHTML = SUITS.map((s) => `<i class="${s === currentSuit ? 'on' : isUnlocked(s) ? '' : 'locked'}"></i>`).join('');
  renderSpecs(currentSuit);
}

/** The four ratings as segmented bars, shared by the menu and the hangar. */
function barsHtml(def) {
  return [['Speed', 'speed'], ['Armor', 'armor'], ['Power', 'power'], ['Energy', 'energy']]
    .map(([label, key]) => `<div class="spec-bar"><span>${label}</span><i style="--v:${Math.min(1, def.stats[key] / 10)}"></i><b class="mono">${def.stats[key]}</b></div>`).join('');
}

/** The workshop readouts beside the suit on the menu. */
function renderSpecs(def) {
  const d = deriveStats(def);
  const rows = (list) => list.map(([k, v]) => `<dt>${k}</dt><dd class="mono">${v}</dd>`).join('');
  $('spName').textContent = def.name;
  $('spDesc').textContent = def.desc;
  $('spFacts').innerHTML = rows([['Class', def.cls], ['Frame scale', `${def.build.scale.toFixed(2)}×`]]);
  $('spBars').innerHTML = barsHtml(def);
  $('spNumbers').innerHTML = rows([['Top speed', `${Math.round(d.maxSpeed * 3.6)} km/h`], ['Armor points', d.maxHp], ['Energy cells', d.maxEnergy], ['Bolt damage', Math.round(d.boltDamage)]]);
}

function cycleMenuSuit(dir) {
  const unlocked = SUITS.filter(isUnlocked);
  let i = unlocked.indexOf(currentSuit);
  i = (i + dir + unlocked.length) % unlocked.length;
  equipSuit(unlocked[i]);
  hangar.setSuit(currentSuit);
  renderNameplate();
  audio.click();
}

function equipSuit(def) {
  currentSuit = def;
  profile.suit = def.id;
  saveProfile(profile);
}

function goMenu() {
  state = 'menu';
  game.stop();
  input.enabled = false;
  input.exitLock();
  hud.clearOverlay();
  hangar.stopSuitUp();
  hangar.setLayout('menu');
  hangar.dragEnabled = false;
  if (!hangar.def || hangar.def.id !== currentSuit.id) hangar.setSuit(currentSuit);
  renderModeList(); renderPilot(); renderNameplate();
  showScreen('menu');
  audio.playMusic('menu');
}

// ---------------- Hangar ----------------
function renderHangar() {
  const grid = $('suitGrid');
  const { scrollTop, scrollLeft } = grid;
  grid.innerHTML = '';
  const hex = (c) => '#' + c.toString(16).padStart(6, '0');
  SUITS.forEach((s, i) => {
    const t = document.createElement('button');
    const locked = !isUnlocked(s);
    const equipped = s.id === currentSuit.id;
    t.className = 'suit-tile' + (i === hangarIndex ? ' active' : '') + (locked ? ' locked' : '') + (equipped ? ' equipped' : '');
    t.style.setProperty('--c1', hex(s.colors.primary));
    t.style.setProperty('--c2', hex(s.colors.secondary));
    const tag = equipped ? 'Equipped' : locked ? `${s.unlock.toLocaleString()} XP` : 'Owned';
    t.innerHTML = `<span class="mc-num mono">${String(i + 1).padStart(2, '0')}</span><span class="sw"></span><span class="st-text"><b>${s.name}</b><small>${s.cls}</small></span><span class="st-tag mono">${tag}</span>`;
    t.addEventListener('click', () => { hangarIndex = i; showHangarSuit(); audio.click(); });
    grid.appendChild(t);
  });
  // the list is rebuilt on every change: stay where the player was, but keep the choice in view
  grid.scrollTop = scrollTop; grid.scrollLeft = scrollLeft;
  const row = grid.children[hangarIndex];
  const within = (start, size, from, view) => (start < from ? start : start + size > from + view ? start + size - view : from);
  grid.scrollTop = within(row.offsetTop, row.offsetHeight, grid.scrollTop, grid.clientHeight);
  grid.scrollLeft = within(row.offsetLeft, row.offsetWidth, grid.scrollLeft, grid.clientWidth);
  $('hangarOwned').textContent = `${SUITS.filter(isUnlocked).length}/${SUITS.length}`;
  const s = SUITS[hangarIndex];
  $('hClass').textContent = s.cls;
  $('hName').textContent = s.name;
  $('hDesc').textContent = s.desc;
  $('hCredit').textContent = s.credit;
  const d = deriveStats(s);
  $('hStats').innerHTML = barsHtml(s);
  $('hNumbers').innerHTML = [['Top speed', `${Math.round(d.maxSpeed * 3.6)} km/h`], ['Armor points', d.maxHp], ['Energy cells', d.maxEnergy], ['Bolt damage', Math.round(d.boltDamage)]]
    .map(([k, v]) => `<div><dt>${k}</dt><dd class="mono">${v}</dd></div>`).join('');
  const locked = !isUnlocked(s);
  const btn = $('hSelect');
  const have = xpBalance();
  btn.disabled = locked ? have < s.unlock : s.id === currentSuit.id;
  btn.textContent = locked ? `UNLOCK · ${s.unlock.toLocaleString()} XP` : s.id === currentSuit.id ? 'EQUIPPED' : 'SELECT SUIT';
  const state = $('hState');
  state.textContent = locked ? 'Locked' : s.id === currentSuit.id ? 'Equipped' : 'Owned';
  state.classList.toggle('is-locked', locked);
  $('hMeter').hidden = !locked;
  if (locked) $('hMeter').style.setProperty('--v', Math.min(1, have / s.unlock));
  $('hLock').textContent = !locked ? '' : have < s.unlock
    ? `You need ${(s.unlock - have).toLocaleString()} more XP · You have ${have.toLocaleString()}`
    : `You have ${have.toLocaleString()} XP to spend`;
}
function showHangarSuit() {
  const s = SUITS[hangarIndex];
  if (!hangar.def || hangar.def.id !== s.id) { hangar.setSuit(s); hangar.playSuitUp(); }
  renderHangar();
}
function browseHangar(i) {
  hangarIndex = (i + SUITS.length) % SUITS.length;
  showHangarSuit();
  audio.click();
}
function goHangar() {
  document.activeElement?.blur(); // so Enter means "equip", not "press the last button again"
  state = 'hangar';
  hangarIndex = SUITS.indexOf(currentSuit);
  hangar.setLayout('hangar');
  hangar.dragEnabled = true;
  showHangarSuit();
  if (!hangar.show) hangar.playSuitUp();
  renderPilot();
  showScreen('hangar');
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
  closeModal('briefing');
  profile.lastDiff = selectedDiff; saveProfile(profile);
  audio.init();
  state = 'playing';
  input.reset();
  input.enabled = true;
  showScreen('hud');
  game.start(selectedMode.id, selectedMode.hasDifficulty ? selectedDiff : 'veteran', currentSuit);
  input.requestLock();
}

function pause() {
  if (state !== 'playing') return;
  state = 'paused';
  game.paused = true;
  input.reset();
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
  // XP + records
  const diff = DIFFICULTY[res.diffKey] || DIFFICULTY.veteran;
  const xp = Math.round((res.score * 0.5 + (res.win ? 400 : 60)) * (res.modeId === 'free' ? 1 : diff.xp));
  profile.xp += xp;
  const st = profile.stats;
  st.flights++; st.kills += res.raw.kills; st.rings += res.raw.rings; st.shards += res.raw.shards;
  st.distance += res.raw.distance; st.time += res.raw.time; if (res.win && res.modeId !== 'free') st.wins++;
  let newBest = false;
  if (res.best) {
    const cur = profile.best[res.best.key];
    if (cur == null || (res.best.lower ? res.best.value < cur : res.best.value > cur)) { profile.best[res.best.key] = res.best.value; newBest = true; }
  }
  const balance = xpBalance();
  const affordable = SUITS.filter((s) => !isUnlocked(s) && s.unlock > balance - xp && s.unlock <= balance);
  saveProfile(profile);

  $('rEyebrow').textContent = newBest ? 'NEW PERSONAL BEST' : 'MISSION REPORT';
  $('rTitle').textContent = res.title;
  $('rTitle').style.color = res.win ? '' : 'var(--danger)';
  $('rSub').textContent = res.sub;
  $('rGrid').innerHTML = res.stats.map(([k, v]) => `<div><small>${k}</small><b class="mono">${v}</b></div>`).join('');
  $('rXp').textContent = `+${xp.toLocaleString()}`;
  $('rUnlock').textContent = affordable.length ? `YOU CAN NOW UNLOCK IN THE HANGAR: ${affordable.map((s) => s.name).join(', ')}` : '';
  openModal('results');
};

// ---------------- Stats ----------------
function renderStats() {
  const s = profile.stats;
  const lv = pilotLevel(profile.xp);
  const items = [
    ['PILOT LEVEL', lv.level], ['TOTAL XP', profile.xp.toLocaleString()], ['SORTIES', s.flights], ['MISSIONS WON', s.wins],
    ['HOSTILES DOWN', s.kills], ['RINGS CLEARED', s.rings], ['SHARDS', s.shards],
    ['DISTANCE', `${(s.distance / 1000).toFixed(1)} KM`], ['FLIGHT TIME', fmtTime(s.time).slice(0, 5)], ['SUITS', `${SUITS.filter(isUnlocked).length}/${SUITS.length}`],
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
  $('sSens').value = settings.sens; $('sMusic').value = settings.music; $('sSfx').value = settings.sfx;
  $('sInvert').checked = settings.invert; $('sFps').checked = settings.showFps; $('sKeys').checked = settings.showKeys;
}
function bindSettings() {
  const on = (id, ev, fn) => $(id).addEventListener(ev, fn);
  on('sQuality', 'change', (e) => { settings.quality = e.target.value; saveSettings(settings); setupRenderer(); game.applyQuality(); });
  on('sTime', 'change', (e) => { settings.time = e.target.value; saveSettings(settings); game.applyEnvironment(); });
  on('sWeather', 'change', (e) => { settings.weather = e.target.value; saveSettings(settings); game.applyEnvironment(); });
  on('sSens', 'input', (e) => { settings.sens = +e.target.value; saveSettings(settings); });
  on('sMusic', 'input', (e) => { settings.music = +e.target.value; audio.setVolumes(settings.music, settings.sfx); saveSettings(settings); });
  on('sSfx', 'input', (e) => { settings.sfx = +e.target.value; audio.setVolumes(settings.music, settings.sfx); saveSettings(settings); });
  on('sInvert', 'change', (e) => { settings.invert = e.target.checked; saveSettings(settings); });
  on('sFps', 'change', (e) => { settings.showFps = e.target.checked; saveSettings(settings); });
  on('sKeys', 'change', (e) => { settings.showKeys = e.target.checked; saveSettings(settings); showKeys(); });
  on('sReset', 'click', () => {
    if (!confirm('Reset all XP, records and unlocked suits? This cannot be undone.')) return;
    profile = resetProfile();
    currentSuit = SUITS[0]; hangar.setSuit(currentSuit);
    renderModeList(); renderPilot(); renderNameplate();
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
  game.start(game.modeId, game.diffKey, currentSuit);
  input.requestLock();
}
function systemKey(code) {
  if (code === 'KeyM') { toggleSound(); toast(settings.muted ? 'SOUND OFF' : 'SOUND ON'); }
  else if (code === 'F3') { settings.showFps = !settings.showFps; saveSettings(settings); syncSettingsForm(); }
  else if (code === 'KeyN') setEnvironment('time', settings.time === 'day' ? 'dusk' : 'day');
  else if (code === 'KeyO') { const all = ['clear', 'rain', 'fog']; setEnvironment('weather', all[(all.indexOf(settings.weather) + 1) % all.length]); }
  else if (code === 'KeyR' && (state === 'playing' || (state === 'paused' && modalStack[modalStack.length - 1] === 'pause')) && !game.ended) restart();
}
function hangarKey(e) {
  const digit = /^(?:Digit|Numpad)([1-9])$/.exec(e.code);
  if (e.code === 'ArrowLeft') browseHangar(hangarIndex - 1);
  else if (e.code === 'ArrowRight') browseHangar(hangarIndex + 1);
  else if (digit) browseHangar(+digit[1] - 1);
  else if (e.code === 'KeyY') { hangar.playSuitUp(); audio.click(); }
  else if (e.code === 'KeyG' || e.code === 'Escape') { goMenu(); audio.click(); }
  else if (e.code === 'Enter' && !e.target.closest?.('button')) {
    // a keypress never spends XP: unlocking stays a deliberate click
    if (isUnlocked(SUITS[hangarIndex])) $('hSelect').click();
    else toast('LOCKED · UNLOCK IT WITH THE BUTTON');
  } else return;
  e.preventDefault();
}

// ---------------- Wiring ----------------
function bindUI() {
  document.querySelectorAll('[data-open]').forEach((b) => b.addEventListener('click', () => openModal(b.dataset.open)));
  document.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => { closeModal(b.closest('.modal').id); audio.click(); }));
  document.querySelectorAll('.modal').forEach((m) => m.addEventListener('click', (e) => { if (e.target === m && m.id !== 'pause' && m.id !== 'results') closeModal(m.id); }));
  $('btnHangar').addEventListener('click', goHangar);
  $('hangarBack').addEventListener('click', () => { goMenu(); audio.click(); });
  $('hPrev').addEventListener('click', () => browseHangar(hangarIndex - 1));
  $('hSuitUp').addEventListener('click', () => { if (hangar.show) hangar.stopSuitUp(); else hangar.playSuitUp(); audio.click(); });
  $('hNext').addEventListener('click', () => browseHangar(hangarIndex + 1));
  // a mouse click leaves no focus behind, so it cannot steal Enter from "equip"
  $('hangar').addEventListener('click', (e) => { if (e.detail) e.target.closest('button')?.blur(); });
  $('hSelect').addEventListener('click', () => {
    const s = SUITS[hangarIndex];
    let bought = false;
    if (!isUnlocked(s)) {
      if (xpBalance() < s.unlock) return;
      profile.spent += s.unlock;
      profile.owned = [...profile.owned, s.id];
      bought = true;
    }
    equipSuit(s); renderPilot(); renderHangar(); toast(`${s.name} ${bought ? 'UNLOCKED' : 'EQUIPPED'}`); audio.pickup();
  });
  $('menuPrev').addEventListener('click', () => cycleMenuSuit(-1));
  $('menuNext').addEventListener('click', () => cycleMenuSuit(1));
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
    if (!isUnlocked(currentSuit)) currentSuit = SUITS[0];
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
  const unlock = () => { audio.init(); if (state === 'menu' || state === 'hangar') audio.playMusic('menu'); };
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
      if (e.code === 'ArrowLeft') cycleMenuSuit(-1);
      if (e.code === 'ArrowRight') cycleMenuSuit(1);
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
let last = performance.now();
let perfTime = 0, perfFrames = 0;
/** F3: frame rate, frame time and the size actually being drawn, refreshed twice a second. */
function perfReadout(seconds) {
  const el = $('fps');
  if (!settings.showFps) { if (el.textContent) el.textContent = ''; perfTime = perfFrames = 0; return; }
  perfTime += seconds; perfFrames++;
  if (perfTime < 0.5) return;
  const c = renderer.domElement;
  el.textContent = `${Math.round(perfFrames / perfTime)} FPS · ${((perfTime / perfFrames) * 1000).toFixed(1)} ms · ${c.width}×${c.height}`;
  perfTime = perfFrames = 0;
}
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - last) / 1000);
  perfReadout(Math.max(0, (now - last) / 1000));
  if (state === 'playing') adaptResolution((now - last) / 1000);
  last = now;
  const inGame = state === 'playing' || state === 'paused' || (state === 'results' && game.player.model);
  if (inGame) {
    game.update(dt);
    game.render(null);
  } else if (state !== 'loading') {
    hangar.active = true;
    hangar.update(dt);
    if (state === 'hangar') {
      const label = hangar.show ? 'SKIP SUIT-UP' : 'REPLAY SUIT-UP', caption = hangar.show?.caption || 'DRAG TO ROTATE';
      if ($('hSuitUp').textContent !== label) $('hSuitUp').textContent = label;
      if ($('hHint').textContent !== caption) $('hHint').textContent = caption;
    }
    renderer.render(hangar.scene, hangar.camera);
  }
  input.endFrame();
}

// ---------------- Boot ----------------
async function boot() {
  const fill = $('loadFill'), text = $('loadText');
  const progress = (p, msg) => { fill.style.width = `${Math.round(p * 100)}%`; if (msg) text.textContent = msg; };
  progress(0.05, 'STARTING SYSTEMS');
  setupRenderer();
  onResize();
  bindUI();
  await tick();
  try {
    await game.init(progress);
    game.applyQuality();
    game.resize(innerWidth, innerHeight);
    game.player.setSuit(currentSuit);
    await game.player.model.ready;
    progress(0.95, 'WARMING UP THE CITY');
    await game.warmUp(); // so that Launch answers at once
  } catch (err) {
    console.error(err);
    text.textContent = 'FAILED TO START: WEBGL REQUIRED';
    return;
  }
  progress(1, 'READY');
  hangar.setSuit(currentSuit);
  await new Promise((r) => setTimeout(r, 250));
  showKeys();
  goMenu();
  requestAnimationFrame(frame);
}

boot();
