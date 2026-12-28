// Real words, said by the voices that come with the computer. An Indian voice is taken where there is
// one. Only voices that live on this computer are used, so nothing said here is sent anywhere.

const WOMEN = /heera|neerja|swara|kalpana|priya|veena|zira|hazel|susan|samantha|female|woman/i;

export class Speech {
  constructor(audio) {
    this.audio = audio;
    this.synth = window.speechSynthesis;
    this.man = this.woman = null;
    this.busyUntil = 0;
    if (!this.synth) return;
    this.find();
    this.synth.addEventListener?.('voiceschanged', () => this.find());
  }

  find() {
    const mine = this.synth.getVoices().filter((v) => v.localService && /^en/i.test(v.lang));
    const best = (list) => list.find((v) => /en[-_]IN/i.test(v.lang)) || list.find((v) => /en[-_]GB/i.test(v.lang)) || list[0] || null;
    this.woman = best(mine.filter((v) => WOMEN.test(v.name)));
    this.man = best(mine.filter((v) => !WOMEN.test(v.name)));
  }

  get busy() { return !!this.synth && (this.synth.speaking || this.synth.pending) && performance.now() < this.busyUntil; }

  /** near: 1 beside the speaker, 0 out of earshot. Says nothing over someone else unless it is urgent. */
  say(text, { woman = false, near = 1, urgent = false, done = null } = {}) {
    const voice = (woman ? this.woman : this.man) || this.man || this.woman;
    const loud = this.audio.muted ? 0 : Math.min(1, this.audio.sfxVol * 1.25) * near;
    if (!voice || loud < 0.04) return false;
    if (this.busy) { if (!urgent) return false; this.synth.cancel(); }
    const u = this.line = new SpeechSynthesisUtterance(text); // held on to, or Chrome may drop it half way
    u.voice = voice; u.lang = voice.lang; u.volume = loud;
    u.rate = (urgent === 'panic' ? 1.35 : 1.05) + Math.random() * 0.12;
    u.pitch = (urgent === 'panic' ? 1.3 : 0.9) + Math.random() * 0.25; // so that two voices pass for many
    u.onend = () => { this.busyUntil = 0; done?.(); };
    this.busyUntil = performance.now() + 1500 + text.length * 110; // some browsers forget to say when they are done
    this.synth.speak(u);
    return true;
  }

  hush() { if (this.busyUntil) { this.busyUntil = 0; if (this.line) this.line.onend = null; this.synth.cancel(); } }
}
