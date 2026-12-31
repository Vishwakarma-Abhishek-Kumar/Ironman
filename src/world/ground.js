import * as THREE from 'three';
import { mulberry32 } from '../core/util.js';

// The street surface: one tile = a block and its road, tile edges being road centre lines.
// The canvas carries everything bigger than a few centimetres; grain and a faint mottle are
// added in the shader in world scale, so they stay sharp underfoot and never tile.

const SIZE = 4096;
const WALK = 4.5; // sidewalk width, metres

/** Draws the tile in metres. */
function roadTexture(PITCH, ROAD) {
  const rng = mulberry32(1907);
  const rand = (a, b) => a + rng() * (b - a);
  const canvas = (size = SIZE) => {
    const c = document.createElement('canvas'); c.width = c.height = size;
    const g = c.getContext('2d');
    g.scale(size / PITCH, size / PITCH);
    return [c, g];
  };
  const [c, g] = canvas();
  const half = ROAD / 2, inner = PITCH - ROAD, core = inner - WALK * 2;

  const rect = (ctx, x, y, w, h, fill) => { ctx.fillStyle = fill; ctx.fillRect(x, y, w, h); };
  const dot = (x, y, rx, ry, fill, turn = 0) => {
    g.fillStyle = fill; g.beginPath(); g.ellipse(x, y, rx, ry, turn, 0, Math.PI * 2); g.fill();
  };
  // A feathered ellipse, from one sprite per colour: far cheaper than a gradient for every stain.
  const sprites = new Map();
  const soft = (ctx, x, y, rx, ry, rgb, alpha) => {
    let s = sprites.get(rgb);
    if (!s) {
      s = document.createElement('canvas'); s.width = s.height = 128;
      const sg = s.getContext('2d');
      const f = sg.createRadialGradient(64, 64, 0, 64, 64, 64);
      f.addColorStop(0, `rgba(${rgb},1)`); f.addColorStop(1, `rgba(${rgb},0)`);
      rect(sg, 0, 0, 128, 128, f);
      sprites.set(rgb, s);
    }
    ctx.globalAlpha = alpha; ctx.drawImage(s, x - rx, y - ry, rx * 2, ry * 2); ctx.globalAlpha = 1;
  };
  // Road coordinates: `a` along the street, `o` across from its centre line (the tile edge).
  // Drawn in every wrapped copy, so nothing is cut at a seam: pick random sizes before calling,
  // or the copies will not match.
  const onRoad = (axis, a, o, draw, ctx = g) => {
    for (const i of [-1, 0, 1]) for (const j of [-1, 0, 1]) {
      ctx.save(); ctx.translate(i * PITCH, j * PITCH);
      if (axis) ctx.transform(0, 1, 1, 0, 0, 0);
      ctx.translate(a, o); draw(); ctx.restore();
    }
  };
  // Broad, feathered wear goes on a small layer scaled up once: it looks the same and loads faster.
  const [low, l] = canvas(SIZE / 4);
  const stain = (axis, a, o, rx, ry, rgb, alpha) => onRoad(axis, a, o, () => soft(l, 0, 0, rx, ry, rgb, alpha), l);

  // ---- asphalt: one even surface, its tone only just varying ----
  rect(g, 0, 0, PITCH, PITCH, '#4e4a42');
  const tone = () => (rng() < 0.55 ? '18,15,12' : '124,113,98');
  for (let i = 0; i < 400; i++) stain(i % 2, rand(0, PITCH), rand(-half, half), rand(2, 6), rand(0.6, 1.8), tone(), rand(0.015, 0.04));

  // wheel paths and the oil line between them: faint, broken, wandering, weaker over the junctions
  for (const axis of [0, 1]) {
    for (const lane of [-9, -3, 3, 9]) {
      for (const track of [-0.95, 0, 0.95]) {
        for (let a = rand(0, 3); a < PITCH; a += rand(2.5, 6)) {
          const junction = a < half || a > PITCH - half;
          const alpha = rand(0.02, track ? 0.08 : 0.05) * (junction ? 0.4 : 1);
          stain(axis, a, lane + track + rand(-0.18, 0.18), rand(3, 8), rand(0.3, 0.65), '16,12,9', alpha);
        }
      }
    }
  }
  const stain2 = (axis, a, o, rx, ry, rgb, alpha) => onRoad(axis, a, o, () => soft(g, 0, 0, rx, ry, rgb, alpha));
  g.drawImage(low, 0, 0, PITCH, PITCH);

  // repairs: saw-cut rectangles squared to the lane, flat new asphalt inside a bitumen seal
  for (let i = 0; i < 16; i++) {
    const w = rand(2, 7), h = rand(1.2, 2.6);
    const fill = rng() < 0.7 ? '#3d3833' : '#544e46';
    const across = [-9, -3, 3, 9][Math.floor(rng() * 4)] + rand(-0.4, 0.4);
    onRoad(i % 2, rand(half + 8, PITCH - half - 8), across, () => {
      rect(g, -w / 2, -h / 2, w, h, fill);
    });
  }

  // red dust, blown in from the verges and lying thickest along the edges
  for (let i = 0; i < 260; i++) {
    const edge = half - Math.abs(rand(0, 1) * rand(0, 1)) * 6;
    stain2(i % 2, rand(0, PITCH), (rng() < 0.5 ? -1 : 1) * edge, rand(1.5, 5), rand(0.3, 1.1), '142,96,66', rand(0.02, 0.08));
  }

  // oil drips, a few, where engines idle short of the junctions
  for (const axis of [0, 1]) {
    for (const lane of [-9, -3, 3, 9]) {
      for (let i = 0; i < 12; i++) {
        const a = rng() < 0.5 ? rand(17, 32) : rand(PITCH - 32, PITCH - 17);
        const r = rand(0.05, 0.18);
        const rx = r * rand(1, 1.8), alpha = rand(0.06, 0.16);
        onRoad(axis, a, lane + rand(-0.35, 0.35), () => soft(g, 0, 0, rx, r, '10,8,6', alpha));
      }
    }
  }

  // hairline cracks: jagged, now and then forked, dying away at both ends
  g.lineCap = 'butt';
  for (let i = 0; i < 24; i++) {
    const across = rng() < 0.35, course = across ? Math.PI / 2 : 0;
    const segs = [];
    const walk = (x, y, heading, n, strength) => {
      let dir = heading;
      for (let k = 0; k < n; k++) {
        const nx = x + Math.cos(dir) * 0.17, ny = y + Math.sin(dir) * 0.17;
        const fade = Math.sin(Math.PI * (k + 0.5) / n);
        segs.push([x, y, nx, ny, strength * (0.3 + 0.7 * fade) * rand(0.6, 1)]);
        x = nx; y = ny;
        dir = heading + Math.max(-0.9, Math.min(0.9, dir - heading + rand(-0.8, 0.8)));
        if (strength > 0.3 && rng() < 0.04) walk(x, y, heading + (rng() < 0.5 ? -1 : 1) * 1.1, Math.floor(rand(3, 10)), strength * 0.6);
      }
    };
    walk(0, 0, course, Math.floor(rand(12, across ? 34 : 50)), 0.42);
    onRoad(i % 2, rand(16, PITCH - 16), across ? rand(-half, 2) : rand(-half + 1, half - 1), () => {
      for (const [x0, y0, x1, y1, a] of segs) {
        g.strokeStyle = `rgba(17,13,10,${a})`; g.lineWidth = 0.012 + a * 0.035;
        g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
      }
    });
  }

  // manholes and valve covers
  for (let i = 0; i < 14; i++) {
    const r = i < 9 ? 0.45 : 0.16, turn = rng() * Math.PI;
    onRoad(i % 2, rand(19, PITCH - 19), (rng() < 0.5 ? -1 : 1) * (rng() < 0.5 ? 2.7 : 8.2) + rand(-0.6, 0.6), () => {
      dot(0, 0, r * 1.3, r * 1.3, 'rgba(30,25,20,0.28)'); // collar of newer tar
      dot(0, 0, r * 1.12, r * 1.12, '#252220');
      dot(0, 0, r, r, '#46443f');
      g.rotate(turn);
      for (let x = -3; x <= 3; x++) for (let y = -3; y <= 3; y++) {
        if (x * x + y * y <= 9) rect(g, (x - 0.3) * r * 0.24, (y - 0.3) * r * 0.24, r * 0.14, r * 0.14, (x + y) & 1 ? '#5b5850' : '#33312e');
      }
      g.strokeStyle = '#2b2a27'; g.lineWidth = r * 0.09;
      g.beginPath(); g.arc(0, 0, r * 0.86, 0, Math.PI * 2); g.stroke();
    });
  }

  // ---- paint, on its own layer so it can be worn away ----
  const [paint, p] = canvas();
  const lw = 0.15;
  const a0 = half + 4, len = PITCH - a0 * 2;
  // the middle of the road: a broken yellow line, half of it on each side of the tile's edge
  const dashes = Math.round(len / 6);
  for (let k = 0; k < dashes; k++) for (const o of [-0.11, PITCH - 0.11]) {
    const v = a0 + (k + 0.25) * (len / dashes);
    rect(p, v, o, 3, 0.2, '#a97d22'); rect(p, o, v, 0.2, 3, '#a97d22');
  }
  const white = '#b9b8b0';
  for (let v = a0 + 2; v < PITCH - a0 - 3; v += 7) {
    for (const o of [6, PITCH - 6 - lw]) { rect(p, v, o, 3, lw, white); rect(p, o, v, lw, 3, white); }
  }
  for (let t = 1; t < half - 0.6; t += 1.5) {
    for (const x of [half + 0.4, PITCH - half - 3.4]) {
      rect(p, x, t, 3, 0.65, white); rect(p, x, PITCH - t - 0.65, 3, 0.65, white);
      rect(p, t, x, 0.65, 3, white); rect(p, PITCH - t - 0.65, x, 0.65, 3, white);
    }
  }
  // stop lines, each on the half that drives toward the crossing (traffic keeps to the left)
  const s0 = half + 4.2, s1 = PITCH - half - 4.7;
  rect(p, s0, 0.4, 0.5, half - 0.9, white); rect(p, s1, PITCH - half + 0.5, 0.5, half - 0.9, white);
  rect(p, PITCH - half + 0.5, s0, half - 0.9, 0.5, white); rect(p, 0.4, s1, half - 0.9, 0.5, white);
  // the yellow box over the middle of the junction, to be kept clear
  const B = half - 1.2;
  p.strokeStyle = '#86692c'; p.lineWidth = 0.15;
  for (const x of [0, PITCH]) for (const y of [0, PITCH]) {
    p.save(); p.translate(x, y); p.beginPath(); p.rect(-B, -B, B * 2, B * 2); p.clip(); p.beginPath();
    for (let k = -B * 2 + 2.7; k < B * 2; k += 2.7) { p.moveTo(-B, k - B); p.lineTo(B, k + B); p.moveTo(-B, B - k); p.lineTo(B, -B - k); }
    p.rect(-B + 0.1, -B + 0.1, B * 2 - 0.2, B * 2 - 0.2);
    p.stroke(); p.restore();
  }
  // a straight-on arrow in each arriving lane, pointing at its stop line
  const arrow = (x, y, turn) => {
    p.save(); p.translate(x, y); p.rotate(turn);
    rect(p, -2, -0.09, 2.6, 0.18, white);
    p.beginPath(); p.moveTo(0.5, -0.45); p.lineTo(2, 0); p.lineTo(0.5, 0.45); p.fill();
    p.restore();
  };
  const lane = 3.6, back = 6;
  arrow(s1 - back, PITCH - lane, 0); arrow(s0 + back, lane, Math.PI);
  arrow(lane, s1 - back, Math.PI / 2); arrow(PITCH - lane, s0 + back, -Math.PI / 2);
  // a word of warning in the kerbside lanes, drawn out along the road and read from the driving side
  p.font = 'bold 100px "Nirmala UI", "Kohinoor Devanagari", "Noto Sans Devanagari", Arial, sans-serif'; p.textAlign = 'center'; p.textBaseline = 'middle';
  const word = (text, x, y, turn) => {
    p.save(); p.translate(x, y); p.rotate(turn); p.scale(0.01, 0.032);
    p.fillStyle = white; p.fillText(text, 0, 0); p.restore();
  };
  for (const [x, dir] of [[8.75, 1], [PITCH - 8.75, -1]]) {
    const a = PITCH / 2 - dir * 14, turn = dir > 0 ? Math.PI : 0;
    word('धीरे', x, a, turn); word('SLOW', x, a + dir * 3.6, turn);
  }
  p.globalCompositeOperation = 'destination-out';
  // flaking in fine pinholes, then broad thinning so that no two stripes weigh the same
  const onPaint = (i) => {
    const near = half + 0.5;
    const a = rng() * PITCH, o = (rand(-near, near) + PITCH) % PITCH;
    return i % 2 ? [a, o] : [o, a];
  };
  for (let i = 0; i < 44000; i++) {
    const [x, y] = onPaint(i);
    p.fillStyle = `rgba(0,0,0,${rand(0.2, 0.7)})`;
    p.fillRect(x, y, rand(0.02, 0.075), rand(0.02, 0.075));
  }
  for (let i = 0; i < 1100; i++) {
    const [x, y] = onPaint(i);
    soft(p, x, y, rand(0.3, 1.5), rand(0.3, 1.5), '0,0,0', rand(0.08, 0.34));
  }
  // tyres have scrubbed the crossings
  for (const axis of [0, 1]) for (const lane of [-9, -3, 3, 9]) for (const track of [-0.95, 0.95]) {
    const o = (lane + track + PITCH) % PITCH;
    for (const a of [half + 2.4, PITCH - half - 2.4]) {
      const w = rand(0.35, 0.55), alpha = rand(0.2, 0.45);
      if (axis) soft(p, o, a, w, 3.8, '0,0,0', alpha); else soft(p, a, o, 3.8, w, '0,0,0', alpha);
    }
  }
  g.drawImage(paint, 0, 0, PITCH, PITCH);

  // ---- sidewalk: stone flags in courses along the kerb, joints broken, mitred at the corners ----
  // Each side of the block in its own frame: x runs along the kerb, y from its face into the sidewalk.
  const sides = [[1, 0, 0, 1, 0, half], [1, 0, 0, -1, 0, PITCH - half], [0, 1, 1, 0, half, 0], [0, 1, -1, 0, PITCH - half, 0]];
  const alongKerb = (draw) => sides.forEach((m) => { g.save(); g.transform(...m); draw(); g.restore(); });
  const far = PITCH - half;
  const JOINT = 'rgba(32,30,27,0.5)';
  // One course of flags: uneven lengths, close in tone, each with a lit edge and a dark joint.
  const lay = (from, to, y, depth, base, warm) => {
    for (let x = from - rand(0, 1); x < to;) {
      const len = rand(1.2, 2.4), v = Math.round(base + rand(-4, 4));
      const x0 = Math.max(x, from), w = Math.min(x + len, to) - x0;
      rect(g, x0, y, w, depth, `rgb(${v},${v - warm},${v - warm * 3})`);
      rect(g, x0, y, w, 0.035, 'rgba(232,226,212,0.2)');
      rect(g, x0, y, 0.035, depth, JOINT);
      rect(g, x0, y + depth - 0.035, w, 0.035, JOINT);
      x += len;
    }
  };
  rect(g, half, half, inner, inner, '#7a7266');
  alongKerb(() => {
    g.beginPath(); g.moveTo(half, 0); g.lineTo(far, 0); g.lineTo(far - WALK, WALK); g.lineTo(half + WALK, WALK); g.clip();
    // cement tiles, cast in pink and cream and laid in turn, faded and patched
    const rows = 8, depth = (WALK - 0.4) / rows, wide = inner / Math.round(inner / depth);
    for (let k = 0; k < rows; k++) for (let i = 0; i * wide < inner - 0.01; i++) {
      const [tr, tg, tb] = rng() < 0.05 ? [112, 104, 94] : (i + k) % 2 ? [160, 104, 84] : [170, 148, 118], v = rand(0.86, 1.05);
      const x = half + i * wide, y = 0.4 + k * depth;
      rect(g, x, y, wide, depth, `rgb(${Math.round(tr * v)},${Math.round(tg * v)},${Math.round(tb * v)})`);
      rect(g, x, y, 0.03, depth, JOINT); rect(g, x, y, wide, 0.03, JOINT);
    }
    g.strokeStyle = JOINT; g.lineWidth = 0.07;
    g.beginPath(); g.moveTo(half, 0); g.lineTo(half + WALK, WALK); g.moveTo(far, 0); g.lineTo(far - WALK, WALK); g.stroke();
  });
  // a point in the sidewalk ring, or in the strip of gutter just outside it
  const ringPoint = (from, to) => {
    const d = rand(from, to), a = rand(half + d, PITCH - half - d), side = Math.floor(rng() * 4);
    return [[a, half + d], [a, PITCH - half - d], [half + d, a], [PITCH - half - d, a]][side];
  };
  for (let i = 0; i < 80; i++) { const [x, y] = ringPoint(0, WALK); soft(g, x, y, rand(0.2, 0.8), rand(0.2, 0.6), '30,26,19', rand(0.03, 0.09)); }
  for (let i = 0; i < 400; i++) { // trodden-in gum
    const [x, y] = ringPoint(0.5, WALK);
    const r = rand(0.018, 0.045);
    dot(x, y, r, r * rand(0.7, 1), `rgba(36,34,31,${rand(0.15, 0.4)})`);
  }
  for (let i = 0; i < 30; i++) { // tree pit grates and utility lids
    const [x, y] = ringPoint(0.8, 1.4);
    soft(g, x, y, 0.95, 0.95, '30,26,20', 0.3);
    rect(g, x - 0.48, y - 0.48, 0.96, 0.96, '#5d5b56');
    rect(g, x - 0.42, y - 0.42, 0.84, 0.84, '#3d3c39');
    for (let k = -0.34; k < 0.36; k += 0.14) rect(g, x - 0.36, y + k, 0.72, 0.05, '#242422');
  }

  // ---- block interior: flags in running bond, divided into courts by bands of dark setts ----
  const c0 = half + WALK, c1 = c0 + core, course = core / 60;
  for (let k = 0; k < 60; k++) lay(c0, c1, c0 + k * course, course, 120, 8);
  // Seen from the air: courts paved in their own time, relaid patches and broad weathering.
  g.save(); g.beginPath(); g.rect(c0, c0, core, core); g.clip();
  const COURTS = ['132,80,54,0.34', '214,196,156,0.22', null, '54,44,34,0.24', '214,196,156,0.2', '132,80,54,0.3', '54,44,34,0.2', null, '156,136,92,0.28'];
  COURTS.forEach((fill, k) => { if (fill) rect(g, c0 + (k % 3) * core / 3, c0 + Math.floor(k / 3) * core / 3, core / 3, core / 3, `rgba(${fill})`); });
  for (let i = 0; i < 80; i++) {
    const w = rand(2.5, 9), rows = Math.floor(rand(2, 7));
    const fill = rng() < 0.5 ? `rgba(46,36,26,${rand(0.1, 0.24)})` : `rgba(226,210,176,${rand(0.08, 0.2)})`;
    rect(g, c0 + rand(0, core - w), c0 + course * Math.floor(rand(0, 60 - rows)), w, course * rows, fill);
  }
  for (let i = 0; i < 90; i++) {
    soft(g, c0 + rng() * core, c0 + rng() * core, rand(3, 10), rand(2, 8), rng() < 0.55 ? '40,32,22' : '218,200,162', rand(0.1, 0.24));
  }
  g.restore();
  for (let k = 0; k <= 3; k++) {
    const v = c0 + k * core / 3 - 0.35;
    rect(g, v, c0, 0.7, core, '#584f43'); rect(g, c0, v, core, 0.7, '#584f43');
    for (let t = c0; t < c1; t += 0.45) { rect(g, t, v, 0.035, 0.7, JOINT); rect(g, v, t, 0.7, 0.035, JOINT); }
  }
  for (let i = 0; i < 60; i++) { const x = c0 + rng() * core, y = c0 + rng() * core; soft(g, x, y, rand(0.3, 1.2), rand(0.3, 1), '27,23,18', rand(0.03, 0.08)); }
  // No planting is painted here: shop doors open straight onto this paving, and flat beds on it
  // read as lily ponds. Parks and plazas lay their own ground over this tile.

  // ---- gutter, kerb and drains ----
  const GUTTER = 0.5;
  const drains = [half + 5.6, PITCH / 2 + 7, far - 5.6]; // clear of the crossings
  alongKerb(() => {
    rect(g, half - GUTTER, -GUTTER, inner + GUTTER * 2, GUTTER, '#5a554b'); // concrete pan
    rect(g, half - GUTTER, -GUTTER - 0.04, inner + GUTTER * 2, 0.05, 'rgba(12,12,12,0.5)'); // seam with the asphalt
    for (let x = half + 1.2; x < far; x += 3) rect(g, x, -GUTTER, 0.04, GUTTER, 'rgba(20,19,17,0.55)');
    // silt washed along the pan and spilling over onto the road
    for (let i = 0; i < 140; i++) soft(g, rand(half, far), rand(-0.5, -0.05), rand(0.15, 0.9), rand(0.05, 0.16), '112,72,46', rand(0.1, 0.32));
    for (let i = 0; i < 700; i++) rect(g, rand(half, far), rand(-0.3, -0.06), rand(0.02, 0.06), rand(0.02, 0.05), `rgba(18,15,11,${rand(0.25, 0.65)})`);
    for (const x of drains) {
      soft(g, x, -0.35, 1.1, 0.5, '16,13,10', 0.3);
      rect(g, x - 0.62, -0.58, 1.24, 0.58, '#6e6c65'); // frame
      rect(g, x - 0.53, -0.5, 1.06, 0.45, '#15120f');
      for (let k = -0.47; k < 0.45; k += 0.135) rect(g, x + k, -0.48, 0.06, 0.41, '#55534e');
    }
  });
  alongKerb(() => {
    rect(g, half - 0.02, -0.12, inner + 0.04, 0.12, 'rgba(7,7,7,0.6)'); // shadow at the foot
    // painted black and yellow by turns, stone by stone, the paint worn and the dust showing
    for (let k = 0; k < 80; k++) {
      const x = half + k * inner / 80, w = inner / 80, v = k % 2 ? rand(0.88, 1) : rand(0.15, 0.2);
      const paint = (s) => `rgb(${(k % 2 ? [142, 98, 22] : [180, 178, 172]).map((c) => Math.round(c * v * s))})`;
      rect(g, x, 0.1, w, 0.34, paint(1));
      rect(g, x, 0, w, 0.1, paint(0.62)); // face
      for (let i = 0; i < 5; i++) soft(g, x + rng() * w, rand(0, 0.44), rand(0.04, 0.22), rand(0.03, 0.09), '122,96,74', rand(0.15, 0.6));
      rect(g, x, 0, 0.025, 0.44, 'rgba(28,26,23,0.5)');
    }
    rect(g, half, 0.44, inner, 0.045, 'rgba(24,22,20,0.55)'); // joint to the paving
    for (let i = 0; i < 130; i++) soft(g, rand(half, far), rand(0.05, 0.32), rand(0.05, 0.4), rand(0.03, 0.09), '40,32,24', rand(0.15, 0.4));
    for (const x of drains) rect(g, x - 0.55, -0.03, 1.1, 0.13, '#0e0e0f'); // inlet cut into the face
  });
  // litter: a little of it, dull, mostly caught against the kerb
  const litter = ['168,163,150', '126,101,66', '90,80,52', '112,110,104'];
  for (let i = 0; i < 380; i++) {
    const gutter = rng() < 0.85;
    const [x, y] = gutter ? ringPoint(-0.45, -0.12) : ringPoint(0.5, WALK);
    const r = rand(0.02, 0.055);
    dot(x, y, r, r * rand(0.35, 0.7), `rgba(${litter[Math.floor(rng() * litter.length)]},${rand(0.3, 0.6)})`, rng() * Math.PI);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 16;
  return tex;
}

let grains;
const grainTextures = () => (grains ??= makeGrain());

/** Tiling aggregate: a speckled grey (mean 0.5) and the normal map of the same stones. */
function makeGrain() {
  const S = 512;
  const rng = mulberry32(77);
  const h = new Float32Array(S * S);
  const at = (x, y) => ((y + S) % S) * S + ((x + S) % S);
  for (let i = 0; i < 26000; i++) { // chips of stone, 1 to 4 texels
    const x = Math.floor(rng() * S), y = Math.floor(rng() * S), r = 1 + rng() * rng() * 3, v = rng() - 0.45;
    const n = Math.ceil(r);
    for (let dy = -n; dy <= n; dy++) for (let dx = -n; dx <= n; dx++) if (dx * dx + dy * dy <= r * r) h[at(x + dx, y + dy)] = v;
  }
  for (let i = 0; i < h.length; i++) h[i] += (rng() - 0.5) * 0.35;
  const mean = h.reduce((a, b) => a + b, 0) / h.length;
  const make = (fill) => {
    const data = new Uint8Array(S * S * 4);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) fill(data, at(x, y) * 4, x, y);
    const t = new THREE.DataTexture(data, S, S);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = 16;
    t.needsUpdate = true;
    return t;
  };
  const grain = make((d, i, x, y) => { d.fill(Math.max(0, Math.min(255, 128 + (h[at(x, y)] - mean) * 190)), i, i + 3); d[i + 3] = 255; });
  const n = new THREE.Vector3();
  const normal = make((d, i, x, y) => {
    n.set(h[at(x - 1, y)] - h[at(x + 1, y)], h[at(x, y - 1)] - h[at(x, y + 1)], 1.6).normalize();
    d[i] = (n.x * 0.5 + 0.5) * 255; d[i + 1] = (n.y * 0.5 + 0.5) * 255; d[i + 2] = (n.z * 0.5 + 0.5) * 255; d[i + 3] = 255;
  });
  return { grain, normal };
}

export async function makeGroundMaterial(PITCH, ROAD, night = { value: 0 }) {
  const { grain, normal } = grainTextures();
  const GRAIN_M = 2; // metres covered by one grain tile
  normal.repeat.set(PITCH / GRAIN_M, PITCH / GRAIN_M);
  const mat = new THREE.MeshStandardMaterial({
    map: roadTexture(PITCH, ROAD), roughness: 1, metalness: 0,
    normalMap: normal, normalScale: new THREE.Vector2(0.45, 0.45),
  });
  mat.surface = 2;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.grainMap = { value: grain };
    shader.uniforms.uNight = night;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
uniform sampler2D grainMap;
uniform float uNight;
float gHash(vec2 p) { p = fract(p * vec2(0.1031, 0.1137)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
float gNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(gHash(i), gHash(i + vec2(1.0, 0.0)), f.x), mix(gHash(i + vec2(0.0, 1.0)), gHash(i + 1.0), f.x), f.y);
}`)
      .replace('#include <map_fragment>', `#include <map_fragment>
vec2 gM = vMapUv * ${PITCH.toFixed(1)}; // metres, continuous over the whole city
vec2 gEdge = min(fract(vMapUv), 1.0 - fract(vMapUv)) * ${PITCH.toFixed(1)};
float gRoad = 1.0 - step(${(ROAD / 2).toFixed(1)}, min(gEdge.x, gEdge.y));
float gFine = texture2D(grainMap, gM / ${GRAIN_M.toFixed(1)}).r - 0.5;
float gMid = texture2D(grainMap, mat2(0.8, 0.6, -0.6, 0.8) * gM / 11.0).r - 0.5;
diffuseColor.rgb *= (1.0 + gFine * mix(0.45, 0.62, gRoad) + gMid * 0.15) * (0.95 + 0.1 * gNoise(gM / 9.0));`)
      .replace('#include <roughnessmap_fragment>', `// tyres have polished the road in long patches, and there it takes a dull shine from the sky and the lamps
float gWorn = gRoad * smoothstep(0.42, 0.75, gNoise(gM / vec2(3.2, 3.2)) * 0.6 + gNoise(gM / 21.0) * 0.5);
float roughnessFactor = roughness * clamp(mix(0.95, 0.9, gRoad) - gFine * 0.25 - gWorn * 0.34, 0.08, 1.0);`)
      // the lamps' own light (streetLights.js) stops short of 480 metres; from there on the streets glow by themselves
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
#ifdef USE_FOG
if (uNight > 0.9) {
  float gOut = smoothstep(380.0, 480.0, length(vFogRay.xz));
  if (gOut > 0.0) {
    vec2 gLamp = abs(fract(vMapUv * 3.0) - 0.5) * 2.0; // about three lamps to a block
    float gPool = max(exp(- pow(gEdge.x / 9.0, 2.0)) * (0.35 + 0.65 * gLamp.y * gLamp.y), exp(- pow(gEdge.y / 9.0, 2.0)) * (0.35 + 0.65 * gLamp.x * gLamp.x));
    float gBusy = 0.45 + 0.55 * gHash(floor(vMapUv + 0.5)); // some streets are busier than others
    totalEmissiveRadiance += vec3(1.0, 0.56, 0.22) * gPool * gBusy * gOut * (0.36 + 0.4 * smoothstep(700.0, 1600.0, length(vFogWay)));
  }
}
#endif`);
  };
  mat.customProgramCacheKey = () => 'street-ground';
  return mat;
}

/** Which layout, 0 or 1, makeOverlayMaterial gives the block centred on (x, z). */
export function parkLayout(x, z) {
  const i = Math.floor(x / 104), j = Math.floor(z / 104), n = i * 3 + j * 5 + Math.floor(Math.abs(i) * 0.5);
  return ((n % 8) + 8) % 8 < 4 ? 0 : 1;
}

/**
 * Painted ground laid just above the street surface (lawns, plaza paving), with the same fine
 * grain in world metres. With `variants` the map is two layouts side by side, and each instance
 * takes one of them, turned its own way, so no two neighbouring blocks look alike.
 */
export function makeOverlayMaterial(map, { strength = 0.6, roughness = 0.95, variants = false } = {}) {
  const { grain } = grainTextures();
  const mat = new THREE.MeshStandardMaterial({ map, roughness, metalness: 0, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4 });
  mat.surface = 2;
  const pick = variants ? `
vec2 gBlock = floor(instanceMatrix[3].xz / 104.0);
float gPick = mod(gBlock.x * 3.0 + gBlock.y * 5.0 + floor(abs(gBlock.x) * 0.5), 8.0);
vec2 gUv = vMapUv - 0.5;
if (mod(gPick, 4.0) >= 2.0) gUv = vec2(gUv.y, -gUv.x);
if (mod(gPick, 2.0) >= 1.0) gUv = -gUv;
vMapUv = vec2((gUv.x + 0.5 + step(4.0, gPick)) * 0.5, gUv.y + 0.5);` : '';
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.grainMap = { value: grain };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vGroundM;')
      .replace('#include <uv_vertex>', `#include <uv_vertex>
vec4 gAt = vec4(position, 1.0);
#ifdef USE_INSTANCING
gAt = instanceMatrix * gAt;${pick}
#endif
vGroundM = (modelMatrix * gAt).xz;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D grainMap;\nvarying vec2 vGroundM;')
      .replace('#include <map_fragment>', `#include <map_fragment>
float gFine = texture2D(grainMap, vGroundM / 2.0).r - 0.5;
float gMid = texture2D(grainMap, mat2(0.8, 0.6, -0.6, 0.8) * vGroundM / 11.0).r - 0.5;
diffuseColor.rgb *= 1.0 + gFine * ${strength.toFixed(2)} + gMid * 0.2;`);
  };
  mat.customProgramCacheKey = () => `ground-overlay-${variants}-${strength}`;
  return mat;
}
