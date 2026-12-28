import { mulberry32 } from '../core/util.js';
import { talk, scream, crowd, buffer } from '../core/voices.js';
import { Speech } from '../core/speech.js';

// What the city sounds like from where the suit is: people talking and shouting, trains, boats, birds,
// water and rain. It looks at what is really there, so a voice always belongs to somebody.

const TICK = 0.12;
const TALKERS = 5;       // how many people nearby have a voice of their own; the rest are in the murmur
const EARSHOT = 24;      // metres at which one person can be made out
const WORDS = 13;        // and at which the words can
const TALKING = new Set(['chat', 'vendor', 'buy', 'queue']);

const CALLS = {
  cart: ['Chai, chai! Garam chai!', 'Hot samosa! Just out of the pan!', 'Masala chai, only ten rupees!', 'Come, sit, have some chai.', 'Vada pav! Hot vada pav!'],
  kiosk: ['Sweet paan! Special sweet paan!', 'Cold juice! Fresh juice!', 'Newspaper! Today\'s newspaper!', 'Come, sir. Fresh paan.'],
  stall: ['Fresh mangoes! Come, come!', 'Bananas, forty rupees a dozen!', 'Very sweet, madam. Taste it first.', 'Fresh fruit! Picked this morning!', 'Apples from Shimla! Come and see!', 'Last price, sir. Last price.'],
};
const CHATS = [
  ['Did you see the match last night?', 'What a six in the last over!'],
  ['The traffic is too much today.', 'Take the metro, it is faster.'],
  ['Have you eaten?', 'Not yet. Let us get a dosa.'],
  ['How is your mother?', 'Much better now, thank you.'],
  ['When is the wedding?', 'Next month. You must come.'],
  ['It is so hot today.', 'Wait for the monsoon.'],
  ['My train was late again.', 'Mine also. What to do?'],
  ['How much did you pay for that?', 'Two hundred. I told him one fifty.'],
  ['Did you hear that noise?', 'It is that flying suit again.'],
];
const SEEN = ['Hey, look! It is him!', 'Brother, how does that suit fly?', 'Look, look! Take a photo!', 'Is that suit real?'];
const PANIC = ['Run! Run!', 'Get back! Get back!', 'Somebody help!', 'Move! Move! Get out of here!'];

const pick = (list) => list[Math.floor(Math.random() * list.length)];
const clamp01 = (v) => Math.max(0, Math.min(1, v));

export class StreetSound {
  constructor(game) {
    this.game = game;
    this.audio = game.audio;
    this.audio.street = this; // so that silence there is silence here
    this.speech = new Speech(this.audio);
    this.wait = 0; this.nextLine = 3; this.nextBird = 1; this.nextScream = 0; this.nextWater = 0;
    this.shore = 1e9; this.t = 0;
    this.slots = [];
    // worked out here, behind the loading bar: it takes a third of a second, which play cannot spare
    const rng = mulberry32(77), voices = Array.from({ length: 6 }, (_, k) => talk(k % 2 === 1, 7 + k * 0.4, rng));
    this.made = { voices, shouts: Array.from({ length: 6 }, (_, k) => scream(k % 3 !== 0, rng)), crowd: crowd(voices, 11, 18, rng) };
  }

  /** The first time there is a sound card to make them for. */
  build() {
    const A = this.audio, ctx = A.ctx;
    this.built = true;
    const loop = (buf, type, freq, q = 0.7, rate = 1) => {
      const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true; src.playbackRate.value = rate;
      const filter = ctx.createBiquadFilter(); filter.type = type; filter.frequency.value = freq; filter.Q.value = q;
      const gain = ctx.createGain(); gain.gain.value = 0;
      const pan = ctx.createStereoPanner();
      src.connect(filter); filter.connect(gain); gain.connect(pan); pan.connect(A.world); src.start(0, Math.random() * buf.duration);
      return { src, filter, gain, pan };
    };
    // wheels on rails: a rumble, the sing of the steel, and the motors
    this.train = { rumble: loop(A.brown, 'lowpass', 240), steel: loop(A.noise, 'bandpass', 2100, 1.4), motor: this.buzz('sawtooth', 90, 500) };
    // a boat's old diesel: a thud a few times a second
    const thud = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.52), ctx.sampleRate), d = thud.getChannelData(0);
    for (let k = 0; k < 4; k++) for (let i = 0, at = Math.floor(k * d.length / 4); i < d.length / 4 - 1; i++) {
      const s = i / ctx.sampleRate;
      d[at + i] = (Math.sin(2 * Math.PI * 74 * s) * 0.7 + (Math.random() - 0.5) * 0.7) * Math.exp(-s * 26) * Math.min(1, s * 400) * (k % 2 ? 0.75 : 1);
    }
    this.boat = loop(thud, 'lowpass', 700);
    this.lap = loop(A.noise, 'bandpass', 520, 0.6, 0.6);
    this.rain = loop(A.noise, 'highpass', 1400, 0.5);
    this.drum = loop(A.brown, 'lowpass', 900, 0.5); // the same rain on roofs and awnings
    // crickets, for the night
    const chirr = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate), c = chirr.getChannelData(0);
    for (let i = 0; i < c.length; i++) { const s = i / ctx.sampleRate, u = s % 0.5; c[i] = u < 0.2 ? Math.sin(2 * Math.PI * 4300 * s) * Math.max(0, Math.sin(2 * Math.PI * 27 * s)) * Math.sin(u / 0.2 * Math.PI) : 0; }
    this.crickets = loop(chirr, 'bandpass', 4300);

    this.voices = this.made.voices.map((v) => buffer(ctx, v));
    this.shouts = this.made.shouts.map((v) => buffer(ctx, v));
    this.murmur = loop(buffer(ctx, ...this.made.crowd), 'lowpass', 1500, 0.4);
    this.made = null;
  }

  buzz(type, freq, cutoff) {
    const A = this.audio, ctx = A.ctx, osc = ctx.createOscillator(), filter = ctx.createBiquadFilter(), gain = ctx.createGain(), pan = ctx.createStereoPanner();
    osc.type = type; osc.frequency.value = freq; filter.type = 'lowpass'; filter.frequency.value = cutoff; gain.gain.value = 0;
    osc.connect(filter); filter.connect(gain); gain.connect(pan); pan.connect(A.world); osc.start();
    return { osc, filter, gain, pan };
  }

  /** Every frame of play. */
  update(dt) {
    const { audio: A, player: P, camera } = this.game;
    this.t += dt;
    if ((this.wait -= dt) > 0) return;
    this.wait = TICK;
    const e = camera.matrixWorld.elements;
    A.ear = { x: P.pos.x, y: P.pos.y, z: P.pos.z, rx: e[0], rz: e[2] };
    if (!A.ctx || !P.alive) return;
    if (!this.built) this.build();
    // the wind takes everything at speed, and the street is far below from high up
    this.calm = clamp01(1 - P.speed / 110);
    this.low = clamp01(1 - P.pos.y / 150);
    A.cityNear = 0.25 + 0.75 * clamp01(1 - P.pos.y / 420);
    this.crowd();
    this.machines();
    this.nature();
  }

  // ------------------------------------------------------------ people
  crowd() {
    const { player: P, city } = this.game, A = this.audio, people = city.people;
    const heard = [];
    let mass = 0, fleeing = null;
    for (const q of people.drawn) {
      const d = Math.hypot(q.atX - P.pos.x, q.atZ - P.pos.z, q.atY - P.pos.y);
      if (d > 75) continue;
      mass += 1 / (1 + (d / 14) ** 2);
      if (q.down) continue;
      if (q.flee && q.flee.t > 0) { if (!fleeing || d < fleeing.d) fleeing = { q, d }; }
      else if (d < EARSHOT && TALKING.has(q.act) && (q.act !== 'chat' || Math.floor((people.t + q.offset) * 0.28) % q.group === q.turnTaking)) heard.push({ q, d });
    }
    heard.sort((a, b) => a.d - b.d);
    if (this.murmur) this.set(this.murmur, 0.16 * (1 - Math.exp(-mass / 12)) * this.calm, null, 0.5);
    this.give(heard.slice(0, TALKERS));
    if (fleeing) this.fright(fleeing);
    else this.converse(heard);
  }

  /** Hands the voices to whoever is nearest, and takes them back from those who have stopped or gone. */
  give(heard) {
    const A = this.audio, ctx = A.ctx, now = ctx.currentTime;
    if (!this.voices?.length) return;
    this.slots = this.slots.filter((s) => {
      s.now = heard.find((h) => h.q === s.q);
      if (s.now) return true;
      s.gain.gain.setTargetAtTime(0, now, 0.06); s.src.stop(now + 0.4);
      return false;
    });
    for (const h of heard) if (!this.slots.some((s) => s.q === h.q)) {
      const woman = this.woman(h.q), kind = this.voices.filter((_, i) => (i % 2 === 1) === woman);
      const src = ctx.createBufferSource(); src.buffer = pick(kind.length ? kind : this.voices); src.loop = true; src.playbackRate.value = 0.92 + Math.random() * 0.16;
      const filter = ctx.createBiquadFilter(); filter.type = 'lowpass';
      const gain = ctx.createGain(); gain.gain.value = 0;
      const pan = ctx.createStereoPanner();
      src.connect(filter); filter.connect(gain); gain.connect(pan); pan.connect(A.world); src.start(now, Math.random() * src.buffer.duration);
      this.slots.push({ q: h.q, src, filter, gain, pan, now: h });
    }
    for (const s of this.slots) {
      const { d } = s.now, words = this.speaker === s.q && this.speech.busy; // nobody mumbles under their own words
      s.filter.frequency.setTargetAtTime(700 + 4200 * (1 - d / EARSHOT), now, 0.1);
      this.set(s, words ? 0 : 0.34 * (1 - d / EARSHOT) ** 1.6 * this.calm, s.q, 0.1);
    }
  }

  woman(q) { return !!q.look?.woman; }

  /** Now and then the words of someone close by come through. */
  converse(heard) {
    if (this.t < this.nextLine || this.speech.busy || this.game.player.speed > 25) return;
    const near = heard.filter((h) => h.d < WORDS);
    if (!near.length) return;
    const sellers = near.filter((h) => h.q.act === 'vendor'), talkers = near.filter((h) => h.q.act === 'chat');
    const { q, d } = sellers.length && (!talkers.length || Math.random() < 0.55) ? sellers[0] : pick(talkers.length ? talkers : near);
    const how = { woman: this.woman(q), near: this.close(d) };
    this.nextLine = this.t + 5 + Math.random() * 6;
    let text, answer;
    if (q.act === 'vendor') text = this.fresh(CALLS[this.trade(q)]);
    else if (Math.random() < 0.25) text = this.fresh(SEEN);
    else [text, answer] = this.fresh(CHATS);
    this.speaker = q;
    if (answer) how.done = () => { // whoever they are talking to
      this.speaker = null;
      if (this.audio.eActive) this.speech.say(answer, { woman: !how.woman, near: how.near });
    };
    this.speech.say(text, how);
  }

  close(d) { return clamp01(1.1 - d / WORDS) ** 0.8 * this.calm; }

  /** Not the line heard last time. */
  fresh(list) {
    let line;
    do line = pick(list); while (line === this.lastLine);
    return (this.lastLine = line);
  }

  trade(q) {
    for (const s of this.game.city.spots.near?.(q.atX, q.atZ) || []) if (CALLS[s.kind] && Math.hypot(s.x - q.atX, s.z - q.atZ) < 3) return s.kind;
    return 'stall'; // the fruit carts along the pavement
  }

  /** The words in a speech bubble, said by whoever it belongs to. */
  bubble(at, text) {
    const person = at.atX !== undefined, P = this.game.player.pos;
    this.calm ??= 1;
    this.speaker = person ? at : null;
    const d = person ? Math.hypot(at.atX - P.x, at.atZ - P.z) : 2;
    this.speech.say(text, { woman: person ? this.woman(at) : Math.round(at.x + at.z) % 2 === 0, near: Math.max(0.6, this.close(d)), urgent: true });
    this.nextLine = this.t + 7;
  }

  fright({ q, d }) {
    if (this.t < this.nextScream || !this.shouts?.length) return;
    this.nextScream = this.t + 2.2 + Math.random() * 1.5;
    this.nextLine = this.t + 6;
    const A = this.audio, running = this.game.city.people.drawn.filter((p) => p.flee?.t > 0 && !p.down).slice(0, 40);
    for (let k = 0, n = Math.min(4, running.length); k < n; k++) {
      const who = k ? pick(running) : q;
      A.from({ x: who.atX, y: who.atY + 1.6, z: who.atZ }, () => A.play(this.shoutFor(who), 0.42, k * (0.12 + Math.random() * 0.35), 0.92 + Math.random() * 0.16), 26);
    }
    if (d < 22 && Math.random() < 0.6) { this.speaker = q; this.speech.say(this.fresh(PANIC), { woman: this.woman(q), near: Math.max(0.5, this.close(d)), urgent: 'panic' }); }
  }

  shoutFor(q) {
    const women = this.shouts.filter((_, i) => i % 3 !== 0), men = this.shouts.filter((_, i) => i % 3 === 0);
    return pick((this.woman(q) ? women : men).length ? (this.woman(q) ? women : men) : this.shouts);
  }

  // ------------------------------------------------------------ trains and boats
  machines() {
    const { player: P, city } = this.game, ctx = this.audio.ctx;
    let best = null;
    for (const t of city.metro?.passing || []) {
      const z = Math.max(t.z - t.half, Math.min(t.z + t.half, P.pos.z)); // the nearest part of it
      const d = Math.hypot(t.x - P.pos.x, z - P.pos.z, 12 - P.pos.y);
      if (!best || d < best.d) best = { d, v: t.v, atX: t.x, atZ: z };
    }
    const near = best ? clamp01(1 - best.d / 190) ** 2 * this.calm : 0, v = best ? Math.min(1, best.v / 25) : 0;
    this.set(this.train.rumble, near * v * 0.85, best);
    this.set(this.train.steel, near * near * v * v * 0.3, best);
    this.set(this.train.motor, near * (0.012 + v * 0.05), best);
    this.train.motor.osc.frequency.setTargetAtTime(70 + v * 330, ctx.currentTime, 0.15);

    best = null;
    for (const b of city.boats?.boats || []) {
      if (b.small || !b.speed) continue; // rowed, or tied up
      const d = Math.hypot(b.x - P.pos.x, b.z - P.pos.z, P.pos.y);
      if (!best || d < best.d) best = { d, atX: b.x, atZ: b.z, scale: b.scale };
    }
    this.set(this.boat, best ? clamp01(1 - best.d / 130) ** 2 * 0.6 * this.calm : 0, best);
    if (best) this.boat.src.playbackRate.setTargetAtTime(1.25 - Math.min(0.6, best.scale * 0.2), ctx.currentTime, 0.3);
  }

  // ------------------------------------------------------------ weather, water, birds
  nature() {
    const { player: P, city, settings } = this.game, A = this.audio, wet = settings.weather === 'rain', night = settings.time === 'night';
    this.set(this.rain, wet ? 0.13 * (0.5 + 0.5 * this.calm) : 0, null, 0.6);
    this.set(this.drum, wet ? 0.3 * this.low * this.calm : 0, null, 0.6);
    this.set(this.crickets, night && !wet ? 0.07 * this.low * this.calm : 0, null, 0.6);
    if (this.t > this.nextWater) { // how far it is to the river or the sea
      this.nextWater = this.t + 0.7;
      this.shore = 1e9;
      for (const r of [0, 8, 18, 32]) for (let k = 0; k < 8 && r < this.shore; k++) {
        const x = P.pos.x + Math.cos(k * 0.785) * r, z = P.pos.z + Math.sin(k * 0.785) * r;
        if (city.waterAt(x, z, -1)) { this.shore = r; this.sea = { atX: x, atZ: z }; }
      }
    }
    const d = Math.hypot(this.shore, P.pos.y);
    this.set(this.lap, 0.32 * clamp01(1 - d / 45) * this.calm * (0.6 + 0.4 * Math.sin(this.t * 1.7) * Math.sin(this.t * 0.53)), this.shore > 8 ? this.sea : null, 0.3);
    if (wet || night || this.t < this.nextBird || this.low * this.calm < 0.25) return;
    this.nextBird = this.t + 2.5 + Math.random() * 6;
    const a = Math.random() * 6.283, r = 14 + Math.random() * 30;
    A.from({ x: P.pos.x + Math.cos(a) * r, y: P.pos.y + 8, z: P.pos.z + Math.sin(a) * r }, () => (Math.random() < 0.4 ? A.crow() : A.chirp()), 22);
  }

  /** Level, and which side it is on. `at` null is all round. */
  set(layer, level, at, slow = 0.15) {
    const { ctx, ear } = this.audio;
    layer.gain.gain.setTargetAtTime(level, ctx.currentTime, slow);
    layer.pan.pan.setTargetAtTime(at ? this.audio.side(at.atX - ear.x, at.atZ - ear.z) : 0, ctx.currentTime, 0.1);
  }

  hush() { this.speaker = null; this.speech.hush(); }
}
