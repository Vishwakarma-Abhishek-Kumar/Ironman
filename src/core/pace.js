// Keeps the game running smoothly on whatever it is played on. It is told how long each frame took, and
// answers with how much of what is far off should be drawn (`far`, 1 for all of it) and how finely
// (`fine`, 1 for the setting's own resolution). What is far off goes first; only when that is not
// enough is the picture drawn a little coarser. Neither touches what is close by. Where even that does not
// bring 60 a second, Low is held to an even 30 (`steady`): better than a frame now quick, now slow.

const STEPS = [ // far, fine
  [1, 1], [0.78, 1], [0.6, 1], [0.46, 1], [0.35, 1], [0.35, 0.5], [0.35, 0],
];
const LAST_FAR = 4;      // the last step that only thins out
const SPAN = 1;          // seconds of frames judged together
const PHONE = matchMedia('(pointer: coarse)').matches; // a computer is held to 60 a second
const SLOW = 1 / (PHONE ? 46 : 55); // longer than this a frame is a slow one
const CRAWL = 1 / 27;    // and than this so slow that two steps are taken at once
const QUICK = 1 / (PHONE ? 56 : 58);    // shorter, and there may be room for more
const UNEVEN = 1 / 46;   // with everything given up, still longer than this: hold it to 30
const RISE = 12;         // seconds of quick frames before more is tried
const PATIENCE = 240;    // the longest it waits to try again, after trying in vain
const REST = 1.2;        // seconds left out after a change, while it settles

export class Pace {
  constructor(level = 0) { this.reset(level); }

  reset(level = 0) {
    this.steady = false;   // held to 30 a second, until the setting is changed or the next flight
    this.level = Math.max(0, Math.min(STEPS.length - 1, Math.floor(level) || 0));
    this.wait = RISE;
    this.pause();
    this.good = 0;
    this.slow = 0;
    this.rose = Infinity;  // seconds since more was last tried
    this.from = 0;         // how long frames took before the first step down
    this.best = 1;         // the shortest frames so far: a 50 Hz screen has none shorter than 20 ms
    this.held = 180;       // how long it leaves things alone the next time thinning out is no help
    this.idle = 0;         // seconds to leave things alone: thinning out has been no help
  }

  get far() { return STEPS[this.level][0]; }
  get fine() { return STEPS[this.level][1]; }

  /** What comes next is a load, a new flight or a change of setting, and says nothing. */
  pause(seconds = REST) { this.rest = seconds; this.sum = this.count = 0; }

  /** One frame. True when the level has changed. */
  frame(seconds) {
    if (this.steady) return false;
    if (!(seconds > 0) || seconds > 0.25) { this.sum = this.count = 0; return false; } // the tab was away, or something loaded
    if (this.idle > 0) this.idle -= seconds;
    if (this.rest > 0) { this.rest -= seconds; return false; }
    this.rose += seconds;
    this.sum += seconds; this.count++;
    if (this.sum < SPAN) return false;
    const mean = this.sum / this.count;
    this.sum = this.count = 0;
    this.best = Math.min(this.best, mean);
    if (mean > SLOW) {
      this.good = 0;
      if (this.idle > 0 || ++this.slow < (mean > CRAWL ? 1 : 2)) return false; // one blast is no reason
      return this.down(mean);
    }
    this.slow = 0;
    if (mean > Math.max(QUICK, this.best * 1.04) || !this.level) { this.good = Math.max(0, this.good - 2 * SPAN); return false; } // a busy second only sets it back
    this.good += SPAN;
    if (this.good < this.wait) return false;
    this.good = 0;
    this.rose = 0;
    this.level--;
    this.pause();
    return true;
  }

  down(mean) {
    this.slow = 0;
    // more was tried a moment ago, and it was too much: leave it for longer the next time
    if (this.rose < 15) this.wait = Math.min(PATIENCE, this.wait * 2);
    this.rose = Infinity;
    if (!this.level) this.from = mean;
    if (this.level >= STEPS.length - 1) {
      // everything has been given up and frames come no quicker: the screen or a battery saver holds
      // them back, not the game. Then the whole picture may as well be there. (None holds them to under 30.)
      if (this.from && mean < CRAWL && mean > this.from * 0.94) { this.level = 0; this.idle = this.held; this.held *= 4; this.from = 0; this.pause(); return true; }
      this.steady = this.hold && mean > UNEVEN;
      return false;
    }
    this.level = Math.min(this.level < LAST_FAR ? LAST_FAR : STEPS.length - 1, this.level + (mean > CRAWL ? 2 : 1));
    this.pause();
    return true;
  }
}
