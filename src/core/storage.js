const PKEY = 'vikrant.profile.v1';
const SKEY = 'vikrant.settings.v1';

// saves made under the game's first name move to the new one, once
try {
  for (const old of Object.keys(localStorage).filter((k) => k.startsWith('skyforge.'))) {
    const key = old.replace('skyforge.', 'vikrant.');
    if (localStorage.getItem(key) === null) localStorage.setItem(key, localStorage.getItem(old));
    localStorage.removeItem(old);
  }
} catch { /* storage unavailable */ }

const defaultProfile = () => ({
  xp: 0,          // total earned: drives pilot level
  lastDiff: 'veteran',
  best: {},
  stats: { flights: 0, wins: 0, kills: 0, rings: 0, shards: 0, distance: 0, time: 0 },
});

const isMobile = () => window.matchMedia('(pointer: coarse)').matches;

/** `weak`: the graphics are part of the processor, which starts out on Low as a phone does. */
const defaultSettings = (weak) => ({
  quality: isMobile() || weak ? 'low' : 'high',
  time: 'day',
  rev: 2,
  weather: 'clear',
  sens: 1,
  music: 0.45,
  sfx: 0.8,
  invert: false,
  showFps: false,
  showKeys: true,
  head: 'bare', // Vikrant's: or 'hood', 'helmet' or 'stealth hood'
  power: 'beams', // the one the right mouse button uses
  muted: false,
});

function read(key) {
  try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
}
function write(key, v) {
  try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* storage unavailable */ }
}

export function loadProfile() {
  const d = defaultProfile();
  const p = read(PKEY) || {};
  return { ...d, ...p, best: { ...d.best, ...(p.best || {}) }, stats: { ...d.stats, ...(p.stats || {}) } };
}
export function saveProfile(p) { write(PKEY, p); }
export function resetProfile() { const p = defaultProfile(); write(PKEY, p); return p; }

export function loadSettings(weak) {
  const saved = read(SKEY) || {};
  if (saved.time && !saved.rev) delete saved.time; // lighting was rebuilt; start existing players in daylight once
  return { ...defaultSettings(weak), ...saved };
}
export function saveSettings(s) { write(SKEY, s); }

/** Level curve: level n needs 250 * n^2 XP total. */
export function pilotLevel(xp) {
  const level = Math.floor(Math.sqrt(xp / 250)) + 1;
  const cur = 250 * (level - 1) ** 2;
  const next = 250 * level ** 2;
  return { level, progress: (xp - cur) / (next - cur) };
}
