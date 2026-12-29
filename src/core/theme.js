// The title track: round and round from the loading screen to the landing page and the Hangar, silent in play.
// A browser allows no sound before the first click, tap or key on the page, so if it is refused at once it
// starts with that, while the game is still loading if need be.

const TOUCHES = ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown'];
const FADE = 0.4; // seconds to fall silent

export class Theme {
  constructor() {
    this.track = new Audio(`${import.meta.env.BASE_URL}sounds/theme.mp3`);
    this.track.loop = true;
    this.track.preload = 'auto';
    this.on = false;
    this.volume = 0.45;
    this.fading = 0;
    this.touched = () => this.start();
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.track.pause(); else this.start(); });
  }

  /** From the beginning, unless it is playing already. */
  play() {
    if (this.on) return;
    this.on = true;
    clearInterval(this.fading);
    this.track.volume = this.volume;
    this.track.currentTime = 0;
    this.start();
  }

  start() {
    if (!this.on || document.hidden || !this.track.paused) return;
    for (const t of TOUCHES) window.addEventListener(t, this.touched, true);
    this.track.play().then(() => {
      for (const t of TOUCHES) window.removeEventListener(t, this.touched, true);
      if (!this.on || document.hidden) this.track.pause(); // a flight began meanwhile
    }, () => {}); // not allowed yet: the next touch tries again
  }

  stop() {
    if (!this.on) return;
    this.on = false;
    for (const t of TOUCHES) window.removeEventListener(t, this.touched, true);
    clearInterval(this.fading);
    const began = performance.now();
    this.fading = setInterval(() => {
      const left = 1 - (performance.now() - began) / 1000 / FADE;
      if (left > 0) { this.track.volume = this.volume * left; return; }
      clearInterval(this.fading);
      this.track.pause();
    }, 30);
  }

  setVolume(v) { this.volume = v; if (this.on) this.track.volume = v; }
  setMuted(m) { this.track.muted = m; }
}
