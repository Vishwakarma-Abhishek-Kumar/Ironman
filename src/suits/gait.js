import { lerp } from '../core/util.js';

// Vikrant moves as a person does, not as a machine: buildSuit().animate() poses him like any suit, and this
// goes over it. Angles as in animate(): a leg or an arm swings ahead with a rotation.x below 0.

/** A smooth bump of 1 at phase `at`, once a stride. */
const bump = (phase, at, width) => Math.exp((Math.cos(phase - at) - 1) / width);

/** What follows its target like something with weight: late, and a little past it. */
class Spring {
  constructor(stiff, damp) { this.stiff = stiff; this.damp = damp; this.v = 0; this.x = null; }
  to(target, dt) {
    if (this.x === null || dt > 0.2) { this.x = target; this.v = 0; return target; }
    for (let left = dt; left > 0; left -= 1 / 120) {
      const h = Math.min(left, 1 / 120);
      this.v += ((target - this.x) * this.stiff - this.v * this.damp) * h;
      this.x += this.v * h;
    }
    return this.x;
  }
}

export function humanGait({ arms, legs, torso, head, hips }, body) {
  let run = 0, look = 0, glance = 0, until = 0, aloft = 0;
  const give = new Spring(150, 15); // how far his knees give as he lands
  const heavy = new Map();
  const ease = (joint, axis, dt, stiff = 420, damp = 34) => {
    const key = joint.uuid + axis;
    if (!heavy.has(key)) heavy.set(key, new Spring(stiff, damp));
    joint.rotation[axis] = heavy.get(key).to(joint.rotation[axis], dt);
  };

  /** g: 1 on foot, 0 in the air; st: 0 standing, 1 full stride; ph: phase of the stride; fly: 1 flying flat out. */
  return (t, dt, { g, st, ph, running, fly, strafe, fell }) => {
    run += ((running ? 1 : 0) - run) * (1 - Math.exp(-7 * dt));
    const still = g * (1 - Math.min(1, st * 2.5)), air = 1 - g, calm = air * (1 - fly);
    if (g > 0.4 && aloft > 0.25) give.v += 6 + 15 * fell;
    aloft = g < 0.4 ? aloft + dt : 0;
    const crouch = Math.max(0, give.to(0, dt)) * g;
    const breath = Math.sin(t * 1.45), sway = (Math.sin(t * 0.43) + 0.5 * Math.sin(t * 0.97 + 1)) / 1.5;

    for (const l of legs) {
      const s = l.side, p = ph + (s > 0 ? Math.PI : 0); // the heel lands at PI / 2, the toe leaves at 3 PI / 2
      const hip = -lerp(Math.sin(p) * 0.41 + 0.09, Math.sin(p) * 0.68 + 0.24, run) * st;
      const knee = 0.05 + lerp(0.2 * bump(p, 2.15, 0.12) + 0.98 * bump(p, -0.5, 0.34), 0.16 + 0.42 * bump(p, 2.2, 0.16) + 1.6 * bump(p, -0.4, 0.42), run) * st;
      const roll = (lerp(0.62, 0.8, run) * bump(p, 4.55, 0.1) - lerp(0.32, 0.1, run) * bump(p, 1.35, 0.1)) * st; // over the heel, on to the toe
      const flat = -(hip + knee) * lerp(1, 0.45, bump(p, -0.3, 0.5) * st);
      const turn = s > 0 ? 0.04 : 0.22; // standing, one foot points ahead and the other out, as on his sheet
      l.hip.rotation.x = lerp(l.hip.rotation.x + calm * (s > 0 ? -0.14 : 0.05) + calm * Math.sin(t * 0.9 + s) * 0.035, hip, g);
      l.knee.rotation.x = lerp(l.knee.rotation.x + calm * (s > 0 ? 0.26 : 0.04), knee, g);
      l.ankle.rotation.x = lerp(l.ankle.rotation.x, flat + roll, g);
      l.hip.rotation.y = s * turn * still;
      l.hip.rotation.z = lerp(l.hip.rotation.z, s * lerp(-0.015, 0.21, still) - sway * 0.02 * still, g);
      l.ankle.rotation.z = -s * 0.19 * still;
      l.ankle.rotation.y = s * lerp(0.07, turn * 1.9, still) * g;
    }

    if (crouch > 0.001) {
      for (const l of legs) { l.hip.rotation.x -= crouch; l.knee.rotation.x += crouch * 1.9; l.ankle.rotation.x -= crouch * 0.9; }
      body.position.y -= crouch * 0.6; // lower than it need be: his soles then set him on the ground
    }

    // the hips turn with the leg that goes ahead and sink on its side; the shoulders turn the other way
    const turn = Math.sin(ph) * lerp(0.13, 0.22, run) * st * g, lift = Math.cos(ph * 2 - 0.4);
    torso.rotation.y = turn + (sway * 0.035 + look * 0.18) * still;
    hips.rotation.y = -turn * 0.55;
    hips.rotation.z = Math.cos(ph) * 0.035 * st * g;
    torso.rotation.z = Math.cos(ph) * lerp(0.03, 0.045, run) * st * g - sway * 0.022 * still - strafe * 0.06 * air;
    torso.rotation.x = (lerp(0.035, 0.17, run) + lift * 0.018) * st * g + (breath * 0.014 - 0.05) * still + breath * 0.012 * calm + crouch * 0.45;
    body.position.x += sway * 0.02 * still;
    // standing about, he looks to one side and the other now and then
    if (t > until || t < until - 9) { until = t + 2.5 + Math.random() * 4; glance = Math.random() < 0.4 ? 0 : (Math.random() - 0.5) * 0.9; }
    look += ((still + calm * 0.6 > 0.5 ? glance : 0) - look) * (1 - Math.exp(-3.2 * dt));
    head.rotation.y = -torso.rotation.y * 0.85 + look * (still + calm * 0.6);
    head.rotation.x = 0.12 * still; // his chin down, as on his sheet

    for (const a of arms) {
      const s = a.side, p = ph + (s > 0 ? Math.PI : 0); // with the leg on the other side
      const swing = Math.sin(p - 0.12), late = Math.sin(p - 0.62), ahead = Math.max(0, -late);
      const x = lerp(swing * 0.4 - 0.02, swing * 0.62 + 0.16, run) * st;
      const bend = lerp(-0.26 - ahead * 0.34, -1.5 - ahead * 0.38 + Math.max(0, late) * 0.22, run) * st;
      a.sh.rotation.x = lerp(a.sh.rotation.x + calm * Math.sin(t * 0.8 + s * 1.3) * 0.05, x + (0.05 + breath * 0.014) * still, g);
      a.sh.rotation.z = lerp(a.sh.rotation.z + s * calm * (0.1 + breath * 0.015), s * lerp(0.13 + 0.03 * run, 0.36 + breath * 0.012, still), g);
      a.el.rotation.x = lerp(a.el.rotation.x - calm * (s > 0 ? 0.22 : 0.08), bend - 0.5 * still, g);
      a.el.rotation.y = lerp(a.el.rotation.y, s * lerp(0.55 + 0.35 * run, -0.4, still), g);
      a.el.rotation.z = lerp(a.el.rotation.z, -s * 0.2 * still, g);
      a.hand.rotation.x = lerp(a.hand.rotation.x + calm * Math.sin(t * 1.1 + s) * 0.06, -0.08 + Math.sin(p - 1.1) * 0.16 * st, g);
      ease(a.sh, 'x', dt); ease(a.sh, 'z', dt, 260, 26); ease(a.el, 'x', dt, 340, 28); ease(a.hand, 'x', dt, 300, 22);
    }
    ease(torso, 'x', dt, 220, 24); ease(torso, 'z', dt, 220, 24); ease(head, 'y', dt, 160, 22);
  };
}
