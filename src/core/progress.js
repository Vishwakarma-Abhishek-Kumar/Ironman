import { loadProfile, saveProfile, resetProfile, pilotLevel } from './storage.js';
import { mulberry32 } from './util.js';
import { SUITS } from '../suits/suits.js';

// XP, levels, suits, achievements and daily challenges. There is one way to change any of it, commit(): it starts
// from the save as it is at that moment, settles everything that follows from the change, and writes it in one go.
// So two tabs cannot undo each other, and nothing is paid twice: each reward leaves its mark in the same write.

const count = (stat, n) => (p) => [p.stats[stat], n];
/** `of`: how far he has come, and how far there is to go. */
export const ACHIEVEMENTS = [
  { id: 'first-flight', name: 'First Flight', text: 'Finish a flight', xp: 100, of: count('flights', 1) },
  { id: 'first-win', name: 'City Defender', text: 'Win a mission', xp: 200, of: count('wins', 1) },
  { id: 'wins-10', name: 'Guardian', text: 'Win 10 missions', xp: 600, of: count('wins', 10) },
  { id: 'wins-25', name: 'Legend of the City', text: 'Win 25 missions', xp: 1500, of: count('wins', 25) },
  { id: 'ace', name: 'Ace', text: 'Win a mission on Ace', xp: 800, of: count('aces', 1) },
  { id: 'kills-10', name: 'Scrap Metal', text: 'Defeat 10 enemies', xp: 150, of: count('kills', 10) },
  { id: 'kills-100', name: 'Drone Breaker', text: 'Defeat 100 enemies', xp: 600, of: count('kills', 100) },
  { id: 'kills-500', name: 'One-Man Army', text: 'Defeat 500 enemies', xp: 2000, of: count('kills', 500) },
  { id: 'rings-25', name: 'Needle Threader', text: 'Fly through 25 rings', xp: 200, of: count('rings', 25) },
  { id: 'rings-150', name: 'Ring Master', text: 'Fly through 150 rings', xp: 800, of: count('rings', 150) },
  { id: 'shards-10', name: 'Collector', text: 'Collect 10 data shards', xp: 150, of: count('shards', 10) },
  { id: 'shards-60', name: 'Archivist', text: 'Collect 60 data shards', xp: 700, of: count('shards', 60) },
  { id: 'far-50', name: 'Frequent Flyer', text: 'Travel 50 km', xp: 300, of: (p) => [Math.floor(p.stats.distance / 1000), 50] },
  { id: 'far-400', name: 'Round the World, Nearly', text: 'Travel 400 km', xp: 1500, of: (p) => [Math.floor(p.stats.distance / 1000), 400] },
  { id: 'powers-25', name: 'Full Power', text: 'Use a suit power 25 times', xp: 300, of: count('powers', 25) },
  { id: 'daily-7', name: 'Every Day', text: 'Complete 7 daily challenges', xp: 700, of: count('dailies', 7) },
  { id: 'suits-4', name: 'Wardrobe', text: 'Unlock 4 suits', xp: 500, of: (p) => [p.owned.length, 4] },
  { id: 'suits-8', name: 'The Whole Armoury', text: 'Unlock all 8 suits', xp: 2500, of: (p) => [p.owned.length, SUITS.length] },
];

const DAILY_XP = 300;
/** What a day can ask for; `from` reads it off a finished mission. */
const CHALLENGES = [
  { id: 'kills', name: 'Defeat enemies', need: 15, from: (r) => r.kills },
  { id: 'wins', name: 'Win a mission', need: 1, from: (r) => (r.win && r.mode !== 'free' ? 1 : 0) },
  { id: 'rings', name: 'Fly through rings', need: 12, from: (r) => r.rings },
  { id: 'shards', name: 'Collect data shards', need: 6, from: (r) => r.shards },
  { id: 'distance', name: 'Travel', need: 12, unit: 'km', from: (r) => r.distance / 1000 },
  { id: 'powers', name: 'Use your suit power', need: 6, from: (r) => r.powers },
  { id: 'score', name: 'Score points', need: 4000, from: (r) => r.score },
  { id: 'time', name: 'Spend time in the field', need: 8, unit: 'min', from: (r) => r.time / 60 },
];
export const challengeOf = (id) => CHALLENGES.find((c) => c.id === id);

const pad = (n) => String(n).padStart(2, '0');
const dayOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
/** The three of a day: the same for everyone, and different from the day before's order. */
function tasksOf(day) {
  const dice = mulberry32([...day].reduce((h, c) => Math.imul(h, 31) + c.charCodeAt(0), 7)), left = [...CHALLENGES];
  return [0, 1, 2].map(() => ({ id: left.splice(Math.floor(dice() * left.length), 1)[0].id, at: 0, done: false }));
}

export class Progress {
  constructor() {
    this.heard = new Set();
    this.profile = loadProfile();
    /** What was earned by play from before there were achievements: shown once, on the menu. */
    this.opening = this.commit(() => {});
    window.addEventListener('storage', (e) => { if (!e.key || e.key.endsWith('.profile.v1')) { this.profile = loadProfile(); this.tell(); } });
  }

  on(fn) { this.heard.add(fn); fn(this.profile); }
  tell() { for (const fn of this.heard) fn(this.profile); }

  get level() { return pilotLevel(this.profile.xp); }
  owns(id) { return this.profile.owned.includes(id); }
  get next() { return SUITS.find((s) => !this.owns(s.id)) || null; }

  /** Changes the save by way of `change(profile, pay)`. Returns what came of it. */
  commit(change) {
    const p = loadProfile(this.profile), lines = [], unlocked = [], before = pilotLevel(p.xp).level, xp = p.xp;
    const pay = (label, n, kind = 'mission') => { n = Math.max(0, Math.round(n)); if (n) { p.xp += n; lines.push({ label, xp: n, kind }); } };
    this.today(p);
    change(p, pay);
    for (const t of p.daily.tasks) {
      const c = challengeOf(t.id);
      if (!t.done && t.at >= c.need) { t.done = true; p.stats.dailies++; pay(c.name, DAILY_XP, 'daily'); }
    }
    for (let more = true; more;) { // one thing can bring on another
      more = false;
      const { level } = pilotLevel(p.xp);
      for (const s of SUITS) if (level >= s.level && !p.owned.includes(s.id)) { p.owned.push(s.id); unlocked.push(s); }
      for (const a of ACHIEVEMENTS) {
        const [at, need] = a.of(p);
        if (!p.achieved[a.id] && at >= need) { p.achieved[a.id] = Date.now(); pay(a.name, a.xp, 'achievement'); more = true; }
      }
    }
    if (!p.owned.includes(p.suit)) p.suit = 'vikrant';
    saveProfile(p);
    this.profile = p;
    this.tell();
    return { lines, unlocked, from: xp, to: p.xp, before, level: pilotLevel(p.xp).level };
  }

  /** New challenges with a new day, but not for a clock that has been put back. */
  today(p) {
    const day = dayOf(new Date());
    if (!p.daily || day > p.daily.day) p.daily = { day, tasks: tasksOf(day) };
  }
  refresh() { if (!this.profile.daily || dayOf(new Date()) > this.profile.daily.day) this.commit(() => {}); }

  /** Pays for a mission, once: `run.id` is its own. */
  mission(run) {
    return this.commit((p, pay) => {
      if (p.runs.includes(run.id)) return;
      p.runs = [...p.runs, run.id].slice(-30);
      const s = p.stats;
      s.flights++; s.kills += run.kills; s.rings += run.rings; s.shards += run.shards; s.powers += run.powers;
      s.distance += run.distance; s.time += run.time;
      const won = run.win && run.mode !== 'free';
      if (won) { s.wins++; if (run.diff === 'ace') s.aces++; }
      if (run.best) {
        const { key, value, lower } = run.best, cur = p.best[key];
        if (cur == null || (lower ? value < cur : value > cur)) { p.best[key] = value; run.newBest = true; }
      }
      // turning round at the door earns next to nothing
      const stayed = Math.min(1, run.time / (run.mode === 'free' ? 120 : 30));
      pay(run.mode === 'free' ? 'Flight' : won ? 'Mission complete' : 'Mission', (run.score * 0.5 + (run.mode === 'free' ? 400 * stayed : run.win ? 400 : 60 * stayed)) * run.times);
      pay(`Enemies defeated × ${run.kills}`, run.kills * 10 * run.times, 'kills');
      for (const t of p.daily.tasks) if (!t.done) t.at += challengeOf(t.id).from(run);
    });
  }

  /** Puts a suit on for good. False if it is still locked. */
  equip(id) {
    let ok = false;
    this.commit((p) => { ok = p.owned.includes(id); if (ok) p.suit = id; });
    return ok;
  }

  setDiff(diff) { this.commit((p) => { p.lastDiff = diff; }); }

  reset() { resetProfile(); this.profile = loadProfile(); this.commit(() => {}); }
}
