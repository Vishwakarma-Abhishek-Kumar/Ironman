import { saveSettings } from '../core/storage.js';
import { SUITS } from '../suits/suits.js';

// One button for every power: the mouse wheel picks one and the right button uses it. The moves themselves
// know nothing of this. They see a key of their own, 'Power:' and the name, held for as long as the button
// is. Touch screens have a button for each power instead.

const svg = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const POWERS = {
  beams: { name: 'Twin beams', how: 'hold', icon: '<path d="M4 8h16M4 16h16"/><circle cx="4" cy="8" r="1.6"/><circle cx="4" cy="16" r="1.6"/>' },
  disc: { name: 'Disc', icon: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/><path d="M12 4v3M12 17v3M4 12h3M17 12h3"/>' },
  salvo: { name: 'Shoulder salvo', icon: '<path d="M4 20 12 12M9 21l6-6M3 15l6-6M12 12l5-8 3 3Z"/>' },
  bow: { name: 'Bow', how: 'hold, then let go', icon: '<path d="M7 3c9 3 9 15 0 18M7 3v18M3 12h17M17 9l3 3-3 3"/>' },
  jets: { name: 'Fire jets', how: 'hold', icon: '<path d="M12 3c1 4 5 6 5 11a5 5 0 0 1-10 0c0-3 2-4 2-7 2 1 3 2 3 4 1-2 1-5 0-8Z"/>' },
  corebeam: { name: 'Core beam', icon: '<path d="M8 4 4 8v8l4 4h1V4ZM12 9h9M12 12h9M12 15h9"/>' },
  sweep: { name: 'Sun sweep', icon: '<path d="M3 17C6 7 18 7 21 17M12 19V9M12 19 6 11M12 19l6-8"/>' },
  mace: { name: 'Mace', icon: '<path d="M4 20 13 11"/><circle cx="16" cy="8" r="4"/><path d="M16 2v2M22 8h-2M20.5 3.5 19 5M20.5 12.5 19 11"/>' },
  fracture: { name: 'Ground fracture', icon: '<path d="M3 18h18M12 18l-2-5 3-3-2-6M7 18l-2-4M17 18l2-4"/>' },
  slam: { name: 'Dive slam', icon: '<path d="M12 3v12M7 10l5 5 5-5M4 20h16"/>' },
  shockring: { name: 'Shock ring', icon: '<circle cx="12" cy="12" r="2"/><circle cx="12" cy="12" r="5.5"/><circle cx="12" cy="12" r="9"/>' },
  ward: { name: 'Ward field', icon: '<path d="M12 3 5 6v6c0 4 3 7 7 9 4-2 7-5 7-9V6Z"/>' },
  grapple: { name: 'Grapple line', how: 'hold', icon: '<path d="M4 20 15 9M11 5c5-2 10 3 8 8M15 9l-1-4M15 9l4 1"/>' },
  carthrow: { name: 'Throw car', how: 'lift, then throw', icon: '<path d="M4 15v-3l2-4h9l3 4 2 1v2ZM12 4V1M9 4 7 2M15 4l2-2"/><circle cx="8" cy="16" r="1.8"/><circle cx="16" cy="16" r="1.8"/>' },
};
for (const { power } of SUITS) POWERS[power.id] = { name: power.name, icon: power.icon }; // each suit has one of its own, where `ward` stands below
const HERO = ['beams', 'disc', 'bow', 'corebeam', 'sweep', 'mace', 'slam', 'shockring', 'ward', 'grapple', 'carthrow'];
const SUIT = ['beams', 'salvo', 'jets', 'corebeam', 'sweep', 'fracture', 'slam', 'shockring', 'ward', 'grapple', 'carthrow'];
const AROUND = [-2, -1, 0, 1, 2]; // what the display shows, either side of the one picked

export class Picker {
  constructor(game) {
    this.game = game;
    this.el = document.getElementById('powerPick');
    this.el.innerHTML = `<div class="pp-row">${AROUND.map((o) => `<i class="${o ? '' : 'on'}"></i>`).join('')}</div>
      <p><kbd>Right click</kbd> <b></b><span></span></p><small>Scroll to change</small>`;
    this.cells = [...this.el.querySelectorAll('i')];
    this.name = this.el.querySelector('b'); this.how = this.el.querySelector('span');
    this.shown = '';
    this.held = null; // the key being pressed for him
  }

  get list() {
    const own = this.game.player.def?.power?.id || 'ward';
    if (this.of !== own) { this.of = own; this.its = (this.game.player.def?.hero ? HERO : SUIT).map((p) => (p === 'ward' ? own : p)); }
    return this.its;
  }
  /** The suit's own power stays picked from one suit to the next. */
  get picked() { const { list } = this, kept = this.game.settings.power, at = SUITS.some((s) => s.power.id === kept) ? this.of : kept; return list.includes(at) ? at : list[0]; }

  step(by) {
    const { list } = this, { settings, audio } = this.game;
    settings.power = list[(list.indexOf(this.picked) + by + list.length * 8) % list.length];
    saveSettings(settings);
    audio.hover();
  }

  release(input) { if (this.held) input.keys.delete(this.held); this.held = null; }

  /** Ahead of the moves. `free`: he is on foot or in the air, not driving and not in a net. */
  before(input, free) {
    if (input.isTouch) return;
    const by = input.takeScroll() + (input.hit('Period') ? 1 : 0) - (input.hit('Comma') ? 1 : 0);
    if (!free) return this.release(input);
    if (by) this.step(by);
    if (this.held && !input.mouseAlt) this.release(input);
    // in the middle of a knee flip the button is the shot that finishes it: see melee.js
    if (!input.altPressed || this.game.melee.move?.kind === 'flip') return;
    this.release(input);
    this.held = `Power:${this.game.abilities.carrying ? 'carthrow' : this.picked}`; // with a car overhead there is one thing to do
    input.pressed.add(this.held); input.keys.add(this.held);
  }

  /** The display, once a frame. */
  show(visible) {
    if (this.visible !== visible) { this.visible = visible; this.el.hidden = !visible; }
    if (!visible) return;
    const { list } = this, { abilities } = this.game, at = list.indexOf(this.picked);
    const full = abilities.carrying, key = `${this.of}${list[1]}${at}${full}`;
    if (this.shown !== key) {
      this.shown = key;
      this.cells.forEach((cell, i) => { cell.innerHTML = svg(POWERS[list[(at + AROUND[i] + list.length) % list.length]].icon); });
      const p = POWERS[full ? 'carthrow' : list[at]];
      this.name.textContent = full ? 'Throw it' : p.name;
      this.how.textContent = !full && p.how ? ` · ${p.how}` : '';
    }
    this.cells.forEach((cell, i) => {
      const { wait, poor } = abilities.stateOf(list[(at + AROUND[i] + list.length) % list.length]), w = wait.toFixed(2);
      if (cell.wait !== w) { cell.wait = w; cell.style.setProperty('--wait', w); }
      if (cell.poor !== poor) { cell.poor = poor; cell.classList.toggle('poor', poor); }
    });
  }
}
