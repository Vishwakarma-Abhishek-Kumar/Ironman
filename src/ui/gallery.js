import { SUITS, RARITY, suitById } from '../suits/suits.js';
import { ACHIEVEMENTS, challengeOf } from '../core/progress.js';
import { pilotLevel, xpFor } from '../core/storage.js';

// The suit gallery's page over the showroom: suits, powers, progression. It keeps nothing of its own but what is
// being looked at; everything else is read from the one save (progress.js), which tells it when that changes.

const $ = (id) => document.getElementById(id);
const num = (n) => Math.round(n).toLocaleString('en-US');
const svg = (d, cls = '') => `<svg viewBox="0 0 24 24" aria-hidden="true" class="${cls}">${d}</svg>`;
const LOCK = '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7.500a4 4 0 0 1 8 0V11"/>'.replace('7.500', '7.5');
const TICK = '<path d="m5 12.500 4.500 4.500L19 7"/>'.replace(/(\.5)00/g, '$1');
const STATS = [['Speed', 'speed'], ['Armor', 'armor'], ['Power', 'power'], ['Energy', 'energy']];
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Runs a number up to where it is going. */
export function countTo(el, to, text = num, ms = 900) {
  const from = el.count ?? to;
  el.count = to;
  cancelAnimationFrame(el.counting);
  if (from === to || still()) { el.textContent = text(to); return; }
  const began = performance.now();
  const step = (now) => {
    const k = Math.min(1, (now - began) / ms), e = 1 - (1 - k) ** 3;
    el.textContent = text(from + (to - from) * e);
    if (k < 1) el.counting = requestAnimationFrame(step);
  };
  el.counting = requestAnimationFrame(step);
}

export const portrait = (id) => new URL(`${import.meta.env.BASE_URL}assets/site/suits/${id}.webp`, document.baseURI).href;

export class Gallery {
  /** `on`: what the rest of the game does when asked: { look(def), equip(def), fly(), show(), click(), hover(), refuse(def) }. */
  constructor(progress, on) {
    this.progress = progress; this.on = on;
    this.shown = suitById(progress.profile.suit);
    this.tab = 'suits';
    this.root = $('hangar');
    this.cards();
    this.powers();
    for (const b of this.root.querySelectorAll('.g-tabs button')) b.addEventListener('click', () => { this.open(b.dataset.tab); on.click(); });
    this.root.querySelector('.g-tabs').addEventListener('keydown', (e) => {
      const tabs = ['suits', 'powers', 'progress'], by = { ArrowRight: 1, ArrowLeft: -1 }[e.code];
      if (!by) return;
      e.preventDefault(); e.stopPropagation();
      this.open(tabs[(tabs.indexOf(this.tab) + by + 3) % 3]);
      this.root.querySelector(`.g-tabs [data-tab=${this.tab}]`).focus();
    });
    const row = $('hRow');
    for (const b of this.root.querySelectorAll('.g-arrow')) b.addEventListener('click', () => row.scrollBy({ left: b.dataset.go * row.clientWidth * 0.7, behavior: still() ? 'auto' : 'smooth' }));
    row.addEventListener('wheel', (e) => { if (!e.deltaX && row.scrollWidth > row.clientWidth) { row.scrollLeft += e.deltaY; e.preventDefault(); } }, { passive: false });
    const ends = () => { this.root.style.setProperty('--less', row.scrollLeft > 4 ? 1 : 0); this.root.style.setProperty('--more', row.scrollLeft < row.scrollWidth - row.clientWidth - 4 ? 1 : 0); };
    row.addEventListener('scroll', ends, { passive: true }); new ResizeObserver(ends).observe(row);
    progress.on(() => this.render());
    setInterval(() => { if (this.tab === 'progress' && this.root.classList.contains('show')) { progress.refresh(); this.clock(); } }, 1000);
  }

  get locked() { return !this.progress.owns(this.shown.id); }

  // ---------------- what is looked at ----------------
  enter() { this.look(suitById(this.progress.profile.suit), true); this.open('suits'); }

  open(tab) {
    this.tab = this.root.dataset.tab = tab;
    for (const b of this.root.querySelectorAll('.g-tabs button')) { const on = b.dataset.tab === tab; b.ariaSelected = on; b.tabIndex = on ? 0 : -1; }
    this.progress.refresh();
    this.render();
    this.on.tab(tab);
  }

  look(def, quiet = false) {
    this.shown = def;
    if (!quiet) this.on.look(def);
    this.render();
    const card = $('hRow').querySelector(`[data-suit=${def.id}]`).parentElement, row = $('hRow');
    row.scrollTo({ left: card.offsetLeft - (row.clientWidth - card.offsetWidth) / 2, behavior: quiet || still() ? 'auto' : 'smooth' });
  }
  step(by) { this.look(SUITS[(SUITS.indexOf(this.shown) + by + SUITS.length) % SUITS.length]); }

  /** The big button: puts it on, flies in it, or says what it takes. */
  act() {
    if (this.locked) {
      this.on.refuse(this.shown);
      for (const b of this.root.querySelectorAll('.need')) if (!still()) b.animate([{ translate: 0 }, { translate: '-.5em' }, { translate: '.5em' }, { translate: 0 }], { duration: 220, iterations: 2 });
    } else if (this.progress.profile.suit === this.shown.id) this.on.fly();
    else if (this.progress.equip(this.shown.id)) this.on.equip(this.shown);
  }

  // ---------------- drawing ----------------
  cards() {
    const row = $('hRow');
    row.innerHTML = SUITS.map((s) => `<div role="listitem"><button class="s-card" data-suit="${s.id}" style="--glow:#${s.colors.glow.toString(16).padStart(6, '0')}"><b>${s.name}</b><img src="${portrait(s.id)}" alt="" loading="lazy" decoding="async" width="300" height="300"><span></span></button></div>`).join('');
    row.addEventListener('click', (e) => { const b = e.target.closest('[data-suit]'); if (b && b.dataset.suit !== this.shown.id) { this.look(suitById(b.dataset.suit)); this.on.click(); } });
  }
  powers() {
    const list = $('hPowers');
    list.innerHTML = SUITS.map((s) => `<button class="p-card" data-suit="${s.id}" style="--glow:#${s.colors.glow.toString(16).padStart(6, '0')}">${svg(s.power.icon, 'p-icon')}<b>${s.power.name}</b><small></small></button>`).join('');
    list.addEventListener('click', (e) => { const b = e.target.closest('[data-suit]'); if (!b) return; this.on.click(); if (b.dataset.suit !== this.shown.id) this.look(suitById(b.dataset.suit)); else this.on.show(); });
  }

  render() {
    const { profile: p } = this.progress, lv = pilotLevel(p.xp), s = this.shown, on = p.suit === s.id;
    countTo($('hXp'), lv.into, (n) => `${num(n)} / ${num(lv.needs)} XP`);
    $('hBar').style.width = `${(lv.progress * 100).toFixed(1)}%`;
    $('hLevel').textContent = `Level ${lv.level}`;
    this.root.style.setProperty('--suit', `#${s.colors.glow.toString(16).padStart(6, '0')}`);
    for (const b of this.root.querySelectorAll('[data-suit]')) {
      const d = suitById(b.dataset.suit), has = p.owned.includes(d.id), worn = p.suit === d.id;
      b.classList.toggle('on', d === s); b.classList.toggle('locked', !has); b.classList.toggle('worn', worn);
      b.ariaCurrent = d === s;
      const say = worn ? 'Equipped' : has ? 'Unlocked' : `Level ${d.level}`;
      b.querySelector('span, small').innerHTML = `${say}${svg(has ? TICK : LOCK)}`;
      b.ariaLabel = `${b.matches('.p-card') ? `${d.power.name}, ${d.name}` : d.name}: ${has ? say : `locked, unlocks at level ${d.level}`}`;
    }
    const next = this.progress.next;
    $('hMore').innerHTML = next ? `Earn XP to level up. Next: <b>${next.name}</b> at level ${next.level}, ${num(xpFor(next.level) - p.xp)} XP to go.` : 'Every suit is yours.';
    $('hState').className = `g-state ${on ? 'worn' : this.locked ? 'locked' : 'mine'}`;
    $('hState').innerHTML = `${svg(this.locked ? LOCK : TICK)}${on ? 'Current suit' : this.locked ? 'Preview · locked' : 'Unlocked'}`;
    this.info(p, s, on);
    if (this.tab === 'progress') this.dash(p, lv);
  }

  need(p, s) {
    const all = xpFor(s.level), k = Math.min(1, p.xp / all);
    return `<div class="need"><p>${svg(LOCK)}<b>Unlocks at level ${s.level}</b><span>${num(p.xp)} / ${num(all)}</span></p><i class="g-bar"><b style="width:${(k * 100).toFixed(1)}%"></b></i></div>`;
  }
  info(p, s, on) {
    const has = !this.locked, badge = `<span class="badge ${s.rarity}">${RARITY[s.rarity]}</span>`;
    const button = `<button class="btn primary fly act" ${has ? '' : 'aria-disabled="true"'}>${on ? 'FLY IN IT →' : has ? 'EQUIP SUIT' : `${num(xpFor(s.level) - p.xp)} XP TO GO`}</button>`;
    const same = this.drawn === s.id; this.drawn = s.id;
    $('hInfo').innerHTML = `<h2>${s.name} SUIT</h2><p class="sub">${s.title}</p><p class="tags">${badge}<span>${s.best}</span></p><p class="about">${s.desc}</p>
      <div class="bars ${same ? '' : 'grow'}">${STATS.map(([label, key]) => `<div><span>${label}</span><i style="--v:${s.stats[key]}">${'<u></u>'.repeat(10)}</i><b>${s.stats[key]}</b></div>`).join('')}</div>
      <h3>Special power</h3><button type="button" class="special see">${svg(s.power.icon, 'p-icon')}<b>${s.power.name}</b><small>${s.power.text}</small></button>
      ${has ? '' : this.need(p, s)}<div class="lit">${button}</div>`;
    $('hPower').innerHTML = `<h2>${s.power.name}</h2><p class="sub">${s.name} suit</p><p class="tags">${badge}<span>${has ? 'Yours to use' : 'Locked'}</span></p>
      ${svg(s.power.icon, 'p-icon big')}<p class="about">${s.power.long}</p>
      <p class="about how">In a mission, pick it with the mouse wheel and use it with the right button, or press <kbd>5</kbd>. On a phone it is under POWERS.</p>
      ${has ? '' : this.need(p, s)}<div class="lit"><button class="btn see">SHOW ME</button>${button}</div>`;
    for (const box of [$('hInfo'), $('hPower')]) {
      box.querySelector('.act').addEventListener('click', () => this.act());
      box.querySelector('.see').addEventListener('click', () => { this.on.click(); this.on.show(); });
    }
  }

  dash(p, lv) {
    const box = $('hDash'), s = p.stats, got = ACHIEVEMENTS.filter((a) => p.achieved[a.id]).length, soon = SUITS.filter((d) => !p.owned.includes(d.id)).slice(0, 3);
    const top = box.scrollTop, bar = (k) => `<i class="g-bar"><b style="width:${(Math.min(1, k) * 100).toFixed(1)}%"></b></i>`;
    const ring = 2 * Math.PI * 52, old = ['dXp', 'dLeft'].map((id) => $(id)?.count);
    box.innerHTML = `
      <section class="d-level"><div class="d-ring"><svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="52"/><circle cx="60" cy="60" r="52" class="on" stroke-dasharray="${ring}" stroke-dashoffset="${ring * (1 - lv.progress)}"/></svg><p><small>Level</small><b>${lv.level}</b></p></div>
        <dl><div><dt>Total XP earned</dt><dd id="dXp"></dd></div><div><dt>XP to level ${lv.level + 1}</dt><dd id="dLeft"></dd></div><div><dt>Missions completed</dt><dd>${num(s.wins)}</dd></div><div><dt>Flights</dt><dd>${num(s.flights)}</dd></div><div><dt>Enemies defeated</dt><dd>${num(s.kills)}</dd></div><div><dt>Suits unlocked</dt><dd>${p.owned.length} / ${SUITS.length}</dd></div></dl></section>
      <section class="d-daily"><h3>Daily challenges <small id="dClock"></small></h3>${p.daily.tasks.map((t) => { const c = challengeOf(t.id), at = Math.min(c.need, c.need < 50 ? Math.floor(t.at * 10) / 10 : Math.floor(t.at)); return `<div class="d-task ${t.done ? 'done' : ''}"><p><b>${c.name}</b><span>${t.done ? `Done${svg(TICK)}` : '+300 XP'}</span></p>${bar(t.at / c.need)}<small>${num2(at)} / ${num(c.need)}${c.unit ? ` ${c.unit}` : ''}</small></div>`; }).join('')}</section>
      <section class="d-soon"><h3>Next suits</h3>${soon.length ? soon.map((d) => `<button class="d-suit" data-see="${d.id}" style="--glow:#${d.colors.glow.toString(16).padStart(6, '0')}"><img src="${portrait(d.id)}" alt="" width="300" height="300"><span><b>${d.name}</b><small>Level ${d.level} · ${num(xpFor(d.level) - p.xp)} XP to go</small>${bar(p.xp / xpFor(d.level))}</span></button>`).join('') : '<p class="none">Every suit is yours.</p>'}</section>
      <section class="d-got"><h3>Achievements <small>${got} / ${ACHIEVEMENTS.length}</small></h3><div>${[...ACHIEVEMENTS].sort((a, b) => !!p.achieved[b.id] - !!p.achieved[a.id]).map((a) => { const [at, need] = a.of(p), done = p.achieved[a.id]; return `<article class="${done ? 'done' : ''}">${svg(done ? '<path d="M7 3h10v6a5 5 0 0 1-10 0ZM7 5H3c0 4 1.5 6 4.5 6M17 5h4c0 4-1.5 6-4.5 6M12 14v4M8 21h8M9 18h6"/>' : LOCK)}<p><b>${a.name}</b><small>${a.text}</small>${done ? '' : bar(at / need)}</p><em>${done ? 'Earned' : `+${num(a.xp)}`}</em></article>`; }).join('')}</div></section>`;
    box.scrollTop = top;
    for (const [i, [id, to]] of [['dXp', p.xp], ['dLeft', lv.left]].entries()) { $(id).count = old[i] ?? 0; countTo($(id), to); }
    for (const b of box.querySelectorAll('[data-see]')) b.addEventListener('click', () => { this.on.click(); this.open('suits'); this.look(suitById(b.dataset.see)); });
    this.clock();
  }
  clock() {
    const el = $('dClock'); if (!el) return;
    const now = new Date(), left = Math.max(0, Math.floor((new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1) - now) / 1000));
    el.textContent = `New ones in ${[left / 3600, (left / 60) % 60, left % 60].map((n) => String(Math.floor(n)).padStart(2, '0')).join(':')}`;
  }
}
const num2 = (n) => n.toLocaleString('en-US', { maximumFractionDigits: 1 });
