// Keeps the game running smoothly on whatever it is played on. It is told how long each frame took, and
// answers with how much of what is far off should be drawn (`far`, 1 for all of it) and how finely
// (`fine`, 1 for the setting's own resolution). What is far off goes first; only when that is not
// enough is the picture drawn a little coarser. Neither touches what is close by. Where even that does not
// bring 60 a second, it is held to an even 30 (`steady`): better than a frame now quick, now slow. And where
// frames come too late even for that, the picture gets coarser still (`sharp`), as far as 30 needs and no further.

const STEPS = [ // far, fine, sharp
  [1, 1, 1], [0.78, 1, 1], [0.6, 1, 1], [0.46, 1, 1], [0.35, 1, 1], [0.35, 0.5, 1], [0.35, 0, 1],
  [0.35, 0, 0.85], [0.35, 0, 0.7], // only to hold 30
];
const LAST_FAR = 4;      // the last step that only thins out
const LAST_FINE = 6;     // the last on the way to 60
const SPAN = 1;          // seconds of frames judged together
const PHONE = matchMedia('(pointer: coarse)').matches; // a computer is held to 60 a second
const SLOW = 1 / (PHONE ? 46 : 55); // longer than this a frame is a slow one
const CRAWL = 1 / 27;    // and than this so slow that two steps are taken at once
const QUICK = 1 / (PHONE ? 56 : 58);    // shorter, and there may be room for more
const UNEVEN = 1 / 46;   // with everything given up, still longer than this: hold it to 30
const HALF = 1 / 34;     // as long as this, frames are as good as at 30 already
const LATE = 1 / 24;     // held to 30, a frame that missed its turn
const RISE = 12;         // seconds of quick frames before more is tried
const RETRY = 30;        // seconds held to 30 before 60 is tried again, and four times as long after each time
const PATIENCE = 240;    // the longest it waits to try again, after trying in vain
const REST = 1.2;        // seconds left out after a change, while it settles

export class Pace {
  constructor(level = 0) { this.reset(level); }

  reset(level = 0) {
    this.steady = false;   // held to 30 a second
    this.trying = false;   // let go for a second, to see whether it still has to be
    this.calm = 0;         // seconds held to 30 without trouble
    this.retry = RETRY;
    this.level = Math.max(0, Math.min(STEPS.length - 1, Math.floor(level) || 0));
    this.wait = RISE;
    this.pause();
    this.good = 0;
    this.slow = 0;
    this.late = 0;         // frames that missed their turn, of those judged together
    this.rose = Infinity;  // seconds since more was last tried
    this.from = 0;         // how long frames took before the first step down
    this.best = 1;         // the shortest frames so far: a 50 Hz screen has none shorter than 20 ms
    this.held = 180;       // how long it leaves things alone the next time thinning out is no help
    this.idle = 0;         // seconds to leave things alone: thinning out has been no help
  }

  get far() { return STEPS[this.level][0]; }
  get fine() { return STEPS[this.level][1]; }
  get sharp() { return STEPS[this.level][2]; }

  /** What comes next is a load, a new flight or a change of setting, and says nothing. */
  pause(seconds = REST) { this.rest = seconds; this.sum = this.count = this.late = 0; }

  /** Lets go of the even 30 for a second: it may only have been something else keeping the computer busy. */
  release() { if (this.steady) { this.steady = false; this.trying = true; } }

  /** One frame. True when the level has changed. */
  frame(seconds) {
    if (!(seconds > 0) || seconds > 0.25) { this.sum = this.count = this.late = 0; return false; } // the tab was away, or something loaded
    if (this.idle > 0) this.idle -= seconds;
    if (this.rest > 0) { this.rest -= seconds; return false; }
    this.rose += seconds;
    this.sum += seconds; this.count++;
    if (seconds > LATE) this.late++;
    if (this.sum < SPAN) return false;
    const mean = this.sum / this.count, late = this.late / this.count;
    this.sum = this.count = this.late = 0;
    if (this.steady) return this.keep(late);
    if (this.trying) {
      this.trying = false; this.calm = 0;
      this.steady = mean > UNEVEN;
      if (this.steady || this.level <= LAST_FINE) return false;
      this.level = LAST_FINE; this.pause();
      return true;
    }
    this.best = Math.min(this.best, mean);
    if (mean > SLOW) {
      this.good = 0;
      if (this.idle > 0) { this.steady = mean > HALF; return false; }
      if (++this.slow < (mean > CRAWL ? 1 : 2)) return false; // one blast is no reason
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

  /** Held to 30: one step down whenever, two seconds running, too many frames come late. */
  keep(late) {
    this.calm += SPAN;
    if (late < 0.1) {
      this.slow = 0;
      if (this.calm >= this.retry) { this.retry *= 4; this.release(); }
      return false;
    }
    if (++this.slow < 2 || this.level >= STEPS.length - 1) return false;
    this.slow = 0;
    this.level = Math.max(LAST_FAR, this.level + 1);
    this.pause();
    return true;
  }

  down(mean) {
    this.slow = 0;
    // more was tried a moment ago, and it was too much: leave it for longer the next time
    if (this.rose < 15) this.wait = Math.min(PATIENCE, this.wait * 2);
    this.rose = Infinity;
    if (!this.level) this.from = mean;
    if (this.level >= LAST_FINE) {
      // everything has been given up and frames come no quicker: the screen or a battery saver holds
      // them back, not the game. Then the whole picture may as well be there. (None holds them to under 30.)
      if (this.level === LAST_FINE && this.from && mean < CRAWL && mean > this.from * 0.94) { this.level = 0; this.idle = this.held; this.held *= 4; this.from = 0; this.steady = mean > HALF; this.pause(); return true; }
      this.steady = mean > UNEVEN;
      return false;
    }
    this.level = Math.min(this.level < LAST_FAR ? LAST_FAR : LAST_FINE, this.level + (mean > CRAWL ? 2 : 1));
    this.pause();
    return true;
  }
}
