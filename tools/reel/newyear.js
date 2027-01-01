// The New Year reel, "He lights 2027": a dark city, a countdown in his chest light, one beam at midnight, and fireworks
// that write the wish. Cut to the theme, 130 beats a minute, its second drop on midnight: see newyear.py.
const THREE = await import(location.origin + (await (await fetch(location.origin + '/src/game/fx.js')).text()).match(/from "([^"]*three[^"]*)"/)[1]);
await document.fonts.load('italic 900 200px "Exo 2"');
export const B = 60 / 130;

// ---- fireworks: every spark's whole flight is worked out from the time alone, so that a shot is the same each time it is filmed
const TAIL = 9;
class Sky {
  constructor(scene) {
    this.list = []; this.scene = scene;
    this.mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uT: { value: 0 }, uScale: { value: 1600 } },
      vertexShader: `attribute vec3 to; attribute vec3 tint; attribute vec4 how; attribute vec3 more; uniform float uT, uScale; varying vec3 vC;
        // how: when it starts, how long it burns, its size, its kind (0 spark, 1 letter, 2 rocket). more: luck, place in the tail, weight
        vec3 path(float t){
          if (how.w > 1.5) { float k = clamp(t / how.y, 0., 1.); vec3 p = mix(position, to, 1. - (1. - k) * (1. - k)); p.x += sin(k * 9. + more.x * 40.) * .5; return p; }
          if (how.w > .5) { float k = 1. - exp(-t * (3.2 + more.x * 2.4)); float s = max(0., t - how.y * .72); vec3 p = mix(position, to, k); p.y -= s * s * (1.5 + more.x * 5.); return p + vec3(sin(t * 3. + more.x * 50.), cos(t * 2.6 + more.x * 70.), 0.) * .07; }
          float d = 1.7; vec3 p = position + to * (1. - exp(-d * t)) / d; p.y -= more.z * t * t; return p; }
        void main(){
          float t = uT - how.x, back = more.y * (how.w > 1.5 ? .03 : how.w > .5 ? .018 : .045), life = clamp(t / how.y, 0., 1.), on = step(0., t - back) * step(t, how.y * (how.w > 1.5 ? 1. : 1.02));
          vec4 mv = modelViewMatrix * vec4(path(max(0., t - back)), 1.);
          float fade = how.w > .5 && how.w < 1.5 ? 1. - smoothstep(.74, 1., life) : pow(1. - life, .8);
          float tw = .62 + .38 * sin(uT * (22. + more.x * 30.) + more.x * 90.); tw = mix(1., tw * (how.w > .5 ? 1. : step(.25, fract(more.x * 31. + uT * 7.)) + .25), how.w > .5 ? .55 : smoothstep(.35, .8, life));
          float young = exp(-t * 5.), tail = how.w > .5 && how.w < 1.5 ? exp(-more.y * .9) * (more.y < .5 ? 1. : young * 2.) : exp(-more.y * .28);
          vC = (tint + vec3(1., .85, .6) * young * (how.w > .5 ? .5 : 1.6)) * fade * tw * tail * on;
          float px = how.z * uScale / max(1., -mv.z) * (1. - more.y * .05); vC *= min(1., px / 2.2); gl_PointSize = on * max(2.2, px); gl_Position = projectionMatrix * mv; if (on < .5) gl_Position = vec4(2., 2., 2., 1.); }`,
      fragmentShader: `varying vec3 vC; void main(){ vec2 c = gl_PointCoord - .5; float d = dot(c, c) * 4.; if (d > 1.) discard; float a = (1. - d) * (1. - d); gl_FragColor = vec4((1. - exp(-vC * .62)) * min(1., a * 1.35), a); // not the game's tone mapping, which burns colours to white
        #include <colorspace_fragment>
      }`,
    });
  }
  put(from, to, tint, at, life, size, kind, weight = 0, tail = TAIL) { const luck = Math.random(); for (let i = 0; i < tail; i++) this.list.push([from, to, tint, at, life, size, kind, luck, i, weight]); }
  build() {
    const n = this.list.length, a = (k) => new Float32Array(n * k), p = a(3), to = a(3), tint = a(3), how = a(4), more = a(3);
    this.list.forEach((s, i) => { p.set(s[0], i * 3); to.set(s[1], i * 3); tint.set(s[2], i * 3); how.set([s[3], s[4], s[5], s[6]], i * 4); more.set([s[7], s[8], s[9]], i * 3); });
    const g = new THREE.BufferGeometry(); for (const [name, arr, k] of [['position', p, 3], ['to', to, 3], ['tint', tint, 3], ['how', how, 4], ['more', more, 3]]) g.setAttribute(name, new THREE.BufferAttribute(arr, k));
    this.points = new THREE.Points(g, this.mat); this.points.frustumCulled = false; this.points.renderOrder = 50; this.scene.add(this.points); this.list = []; return n;
  }
  at(t, fov) { this.mat.uniforms.uT.value = t; this.mat.uniforms.uScale.value = 960 / Math.tan(fov * Math.PI / 360); }
}
const GOLD = [3.2, 1.5, 0.22], SAFFRON = [3.4, 0.8, 0.06], WHITE = [1.7, 1.7, 1.9], GREEN = [0.16, 2.5, 0.4], BLUE = [0.16, 0.7, 3.4], PINK = [3.2, 0.2, 1.3];
const ball = () => { const z = Math.random() * 2 - 1, a = Math.random() * 6.2832, r = Math.sqrt(1 - z * z); return [r * Math.cos(a), z, r * Math.sin(a)]; };

export function shots(D) {
  const { v, ease, mix } = D, g = window.__sf.game;
  const put = (c, at, to, fov, { roll = 0, t = 0, hand = 1 } = {}) => {
    const w = (a, b) => (Math.sin(t * a) + Math.sin(t * b + 1.3)) * 0.5 * hand;
    c.position.copy(at); c.position.x += w(1.5, 2.9) * 0.03; c.position.y += w(1.2, 2.3) * 0.03;
    c.up.set(Math.sin(roll + w(0.9, 1.7) * 0.008), Math.cos(roll), 0); c.lookAt(to); c.fov = fov; c.near = 0.2;
  };
  const by = (P, [r, u, f]) => v(P.pos.x + r, P.pos.y + u, P.pos.z - f); // to his right, up, ahead: he faces -z throughout
  const beside = (c, P, at, to, fov, more) => put(c, by(P, at), by(P, to), fov, more);
  const round = (a, d, u) => [Math.sin(a) * d, u, Math.cos(a) * d];   // a = 0 is in front of him, pi behind
  const HOME = [40, 62, 330], night = { time: 'night', at: HOME, exposure: 0.92 };

  let sky = null, glow = null, beam = null, lights = [];
  const boom = (at, size, hue, t) => { lights.push({ t, at, size, hue }); };
  /** A firework: its rocket, then `n` sparks of `hue` flying out at `speed`. */
  const burst = (t, [x, y, z], { n = 260, speed = 34, hue = GOLD, hue2, life = 2.1, kind = 'ball', size = 0.75, rocket = true, weight = 1.6 } = {}) => {
    if (rocket) for (let i = 0; i < 5; i++) sky.put([x - 8 + Math.random() * 0.5, y - 78, z], [x, y, z], [1.6, 0.95, 0.4], t - 1.05 + i * 0.006, 1.05, 0.55, 2, 0, 14);
    for (let i = 0; i < n; i++) {
      let d = ball(), s = speed * (kind === 'ball' ? 0.86 + Math.random() * 0.2 : 0.25 + Math.random() * 0.8);
      if (kind === 'ring') { const a = Math.random() * 6.2832; d = [Math.cos(a), Math.sin(a) * 0.42, Math.sin(a) * 0.7]; s = speed * (0.97 + Math.random() * 0.06); }
      sky.put([x, y, z], [d[0] * s, d[1] * s + (kind === 'willow' ? 4 : 1), d[2] * s], hue2 && i % 2 ? hue2 : hue, t + Math.random() * 0.03, life * (0.75 + Math.random() * 0.4), size, 0, kind === 'willow' ? 3.2 : weight, kind === 'willow' ? 16 : TAIL);
    }
    boom(v(x, y, z), speed / 34, hue, t);
  };
  /** A word written by one burst: each spark flies to its own place in a letter and hangs there. */
  const write = (t, text, [x, y, z], wide, hue, until, n, size) => {
    const c = document.createElement('canvas'), q = c.getContext('2d', { willReadFrequently: true }); c.width = 1400; c.height = 360;
    q.font = 'italic 900 260px "Exo 2"'; q.textAlign = 'center'; q.textBaseline = 'middle'; q.fillStyle = '#fff'; if ('letterSpacing' in q) q.letterSpacing = '8px'; q.fillText(text, 700, 180);
    const k = wide / q.measureText(text).width, d = q.getImageData(0, 0, 1400, 360).data, on = (i, j) => d[(j * 1400 + i) * 4 + 3] > 128, edge = [], fill = [];
    for (let j = 6; j < 354; j += 2) for (let i = 6; i < 1394; i += 2) if (on(i, j)) (on(i - 5, j) && on(i + 5, j) && on(i, j - 5) && on(i, j + 5) ? fill : edge).push([i, j]);
    for (let i = 0; i < n; i++) {
      const from = i < n * 0.55 ? edge : fill, [a, b] = from[Math.floor(Math.random() * from.length)];
      const to = [x + (a - 700 + Math.random() * 2) * k, y - (b - 180 + Math.random() * 2) * k, z + (Math.random() - 0.5) * 1.2], hot = from === edge ? 1 : 0.42;
      sky.put([x + (a - 700) * k * 0.05, y, z], to, hue.map((h) => h * hot), t + Math.random() ** 2 * 0.35, (until - t) * (0.94 + Math.random() * 0.1), size * (0.8 + Math.random() * 0.5), 1, 0, 6);
    }
    boom(v(x, y, z), 1, hue, t);
  };
  const clean = (s) => {
    g.player.model.root.visible = true; window.__ny?.removeFromParent(); const own = (window.__ny = new THREE.Group()); g.scene.add(own); lights = []; sky = new Sky(own);
    for (const e of [...g.enemies.list]) e.fireCd = 1e9;
    g.city.people.blast = () => []; g.city.people.strike = () => null; g.shield.offence = () => {};
    const disc = (hue) => new THREE.Sprite(new THREE.SpriteMaterial({ map: soft(), color: new THREE.Color(...hue), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
    glow = disc([0.12, 0.42, 1]); glow.visible = false; own.add(glow);
    beam = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 24, 1, true).translate(0, 0.5, 0), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uT: { value: 0 }, uOn: { value: 1 } },
      vertexShader: 'varying vec3 vN, vV; varying float vY; void main(){ vec4 p = modelViewMatrix * vec4(position, 1.); vN = normalize(mat3(modelViewMatrix) * vec3(normal.x, 0., normal.z)); vV = normalize(-p.xyz); vY = (modelMatrix * vec4(position, 1.)).y; gl_Position = projectionMatrix * p; }',
      fragmentShader: `varying vec3 vN, vV; varying float vY; uniform float uT, uOn; void main(){ float f = abs(dot(normalize(vN), normalize(vV))); float q = .85 + .15 * sin(vY * 1.7 - uT * 60.); gl_FragColor = vec4((vec3(.25, .75, 2.6) * pow(f, 1.6) + vec3(3.2, 3., 2.6) * pow(f, 7.)) * q * uOn, 1.); gl_FragColor.rgb = 1. - exp(-gl_FragColor.rgb);
        #include <colorspace_fragment>
      }` })); beam.visible = false; beam.frustumCulled = false; own.add(beam);
  };
  let softMap; const soft = () => { if (softMap) return softMap; const c = document.createElement('canvas'); c.width = c.height = 128; const q = c.getContext('2d'), r = q.createRadialGradient(64, 64, 0, 64, 64, 64); r.addColorStop(0, '#fff'); r.addColorStop(0.18, 'rgba(255,255,255,.55)'); r.addColorStop(0.5, 'rgba(255,255,255,.12)'); r.addColorStop(1, 'rgba(255,255,255,0)'); q.fillStyle = r; q.fillRect(0, 0, 128, 128); return (softMap = new THREE.CanvasTexture(c)); };
  /** The light of the fireworks on him and the city, and their sound. */
  const shine = (t, P, base = 0) => {
    const F = g.fx.flash; let r = 0, gg = 0, b = 0, x = 0, y = 0, z = 0, all = 1e-6;
    for (const l of lights) { if (!l.heard && t >= l.t) { l.heard = true; g.audio.from(l.at, () => g.audio.boom(0.7 + l.size * 0.6), 90); } const a = t - l.t; if (a < 0) continue; const w = l.size * (Math.exp(-a * 2.2) + 0.25 * Math.exp(-a * 0.6)); r += l.hue[0] * w; gg += l.hue[1] * w; b += l.hue[2] * w; x += l.at.x * w; y += l.at.y * w; z += l.at.z * w; all += w; }
    const top = Math.max(r, gg, b, 1e-6), d = v(x / all - P.pos.x, y / all - P.pos.y, z / all - P.pos.z).normalize();
    F.color.setRGB(r / top, gg / top, b / top); F.position.copy(P.pos).addScaledVector(d, 7); F.distance = 0; F.intensity = base + Math.min(5, top) * 90;
  };
  /** Arms by hand: shoulder x, y, z and elbow for [left, right], eased in by `w`; `head` is [nod, turn]. */
  const pose = (P, w, L, R, head = [0, 0], fist = [0.4, 0.4]) => {
    const m = P.model, j = m.joints; j.arms.forEach((a, i) => { const q = i ? R : L, s = a.side; if (!q) return; const set = (o, k, val) => { o.rotation[k] += (val - o.rotation[k]) * w; }; set(a.sh, 'x', q[0]); a.sh.rotation.y = s * q[1] * w; set(a.sh, 'z', s * q[2]); set(a.el, 'x', q[3]); a.el.rotation.z = s * (q[4] || 0) * w; a.hand.rotation.set((q[5] || 0) * w, s * (q[6] || 0) * w, s * (q[7] || 0) * w); a.jet.visible = false; m.grip(i, fist[i]); });
    j.head.rotation.x = head[0]; j.head.rotation.y = head[1];
  };
  const spot = (P, what) => { P.model.root.updateMatrixWorld(true); return what.getWorldPosition(v(0, 0, 0)); };
  const chest = (P) => spot(P, P.model.joints.torso).add(v(0, 0.3, -0.24));
  const pulse = (P, c, k, size = 1.5) => { const p = chest(P); glow.visible = k > 0.01; glow.position.copy(p).lerp(c.position, 0.06); glow.scale.setScalar(size * (0.55 + k * 0.6)); glow.material.opacity = k; const F = g.fx.flash; F.color.setRGB(0.25, 0.6, 1); F.position.copy(p).add(v(0, 0.15, -0.9)); F.distance = 0; F.intensity = k * 14; };
  const still = (t, k, P) => { P.pos.set(HOME[0], HOME[1] + Math.sin(t * 1.3) * 0.06, HOME[2]); P.vel.set(0, 0, 0); P.yaw = 0; P.pitch = 0; };
  const beat = (t) => { const k = (t / B) % 2; return Math.exp(-k * 2.1) * Math.min(1, k * 30); }; // one pulse each two beats
  const SKY = HOME[2] - 130, X = HOME[0];
  const REST = [-0.06, 0, 0.2, -0.25], UP = [-2.95, 0, 0.1, -0.12, 0, 0];
  /** The wish and the fireworks about it; `T` is when the beam bursts. */
  const wish = (T) => {
    const end = T + 15 * B + 2.2;
    burst(T, [X, 158, SKY], { n: 900, speed: 62, hue: GOLD, hue2: WHITE, life: 2.5, size: 1, rocket: false });
    write(T + 1.6 * B, 'HAPPY', [X, 167, SKY], 66, GOLD, end, 5200, 0.55);
    write(T + 4 * B, 'NEW YEAR', [X, 145, SKY], 84, GOLD, end, 6400, 0.55);
    write(T + 7 * B, '2027', [X, 118, SKY], 76, SAFFRON.map((a, i) => mix(a, GOLD[i], 0.35)), end, 8200, 0.65);
    const far = SKY - 60;
    [[2.6, -40, 104, BLUE], [3.4, 44, 112, PINK], [5, -52, 92, GREEN], [6, 40, 84, SAFFRON], [7.1, -44, 90, GOLD, 'willow'], [7.4, 48, 96, GOLD, 'willow'], [8.3, -22, 258, PINK], [8.8, 50, 82, BLUE], [9.4, 26, 266, GREEN], [10.2, -54, 88, WHITE], [10.8, -42, 262, SAFFRON], [11.3, 40, 98, PINK], [11.9, -34, 82, BLUE], [12.5, 44, 260, GOLD, 'willow'], [13, -50, 100, SAFFRON], [13.5, 4, 270, BLUE], [14, 50, 88, GREEN], [14.5, -36, 92, PINK]].forEach(([b, x, y, hue, kind]) => burst(T + b * B, [X + x, y, far], { hue, kind, hue2: hue === SAFFRON ? WHITE : undefined, speed: 30 }));
  };
  const FAR = (t0, t1, step, seed) => { let i = seed; for (let t = t0; t < t1; t += step) { i++; const r = (k) => { const s = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453; return s - Math.floor(s); }; const hue = [GOLD, SAFFRON, BLUE, PINK, GREEN, WHITE][i % 6]; yieldBurst(t + r(1) * step * 0.7, r, hue, i); } };
  let yieldBurst = () => {};
  const list = {
    // the dark city, waiting
    city: { ...night, seconds: 4 * B + 0.1, set: (s) => { clean(s); sky.put([0, -99, 0], [0, 0, 0], GOLD, -9, 1, 1, 0); sky.build(); }, act: still,
      cam: (t, c, P) => { const k = ease(t / (4 * B)); beside(c, P, [mix(1.1, 0.5, k), mix(1.5, 0.5, k), mix(-9.5, -5.6, k)], [0, mix(1, 1.2, k), 10], 58, { t, hand: 0.6 }); pulse(P, c, 0); pose(P, 1, REST, REST); } },
    // three, two, one: the light in his chest
    three: { ...night, seconds: 2 * B + 0.1, set: (s) => { clean(s); }, act: still,
      cam: (t, c, P) => { const k = t / (2 * B); beside(c, P, round(0.34, mix(1.25, 1.1, k), 0.42).map((a, i) => i === 2 ? a : a), [0, 0.45, 0], 46, { t, hand: 0.4, roll: 0.06 }); pulse(P, c, beat(t)); pose(P, 1, REST, REST); } },
    two: { ...night, seconds: 2 * B + 0.1, set: (s) => { clean(s); }, act: still,
      cam: (t, c, P) => { const k = t / (2 * B); beside(c, P, round(-0.42, mix(0.92, 0.8, k), 0.8), [0, 0.78, 0], 42, { t, hand: 0.4, roll: -0.05 }); pulse(P, c, beat(t) * 0.9, 1.1); pose(P, 1, REST, REST, [mix(0.25, -0.08, ease(k * 1.6)), 0]); } },
    one: { ...night, seconds: 2 * B + 0.1, set: (s) => { clean(s); }, act: still,
      cam: (t, c, P) => { const k = ease(t / (1.7 * B)); beside(c, P, round(-0.5, mix(2.1, 2.5, k), mix(-0.5, -0.8, k)), [0.12, mix(0.35, 0.95, k), 0], 54, { t, hand: 0.6, roll: 0.05 }); pulse(P, c, beat(t) + k * 0.3); pose(P, 1, REST, REST.map((a, i) => mix(a, UP[i], k)), [-0.35 * k, 0], [0.5, mix(0.9, 0, k)]); } },
    // midnight: one beam, straight up
    fire: { ...night, seconds: 2 * B + 0.1, set: (s) => { clean(s); }, act: (t, k, P) => { still(t, k, P); if (t < 0.02) g.audio.from(P.pos, () => g.audio.ignite?.(1)); P.shake = Math.max(P.shake, 0.35); },
      cam: (t, c, P) => { const k = t / (2 * B); beside(c, P, round(mix(-0.62, -0.5, k), mix(2.3, 2.9, k), mix(-1.15, -1.5, k)), [0.1, mix(1.5, 2.4, k), 0], 74, { t, hand: 2, roll: 0.08 }); pose(P, 1, REST, UP, [-0.5, 0], [0.6, 0]);
        const h = spot(P, P.model.joints.arms[1].hand); beam.visible = true; beam.position.copy(h).add(v(0, 0.12, 0)); beam.scale.set(0.085 + 0.1 * Math.exp(-t * 6), Math.min(400, 6 + t * 620), 0.085 + 0.1 * Math.exp(-t * 6)); beam.material.uniforms.uT.value = t;
        glow.visible = true; glow.position.copy(h).add(v(0, 0.2, 0)).lerp(c.position, 0.05); glow.scale.setScalar(2.1 + 0.25 * Math.sin(t * 70) + 2 * Math.exp(-t * 8)); glow.material.opacity = 1;
        const F = g.fx.flash; F.color.setRGB(0.5, 0.75, 1); F.position.copy(h).add(v(-0.5, 0.5, -0.8)); F.distance = 0; F.intensity = 26 + 40 * Math.exp(-t * 7); } },
    // the wish
    wish: { ...night, seconds: 15 * B + 0.1, set: (s) => { clean(s); wish(0); console.log('sparks', sky.build()); }, act: still,
      cam: (t, c, P) => { const k = ease(t / (15 * B)), u = mix(0.6, 1, ease(t / 1.2)); beside(c, P, [mix(1.6, -0.5, k), mix(-1.9, -1.2, k), mix(-5.6, -8.2, k)], [mix(0.5, -0.05, k), mix(5.6, 4.75, u), 10], 66, { t, hand: 0.8 }); sky.at(t, 66); glow.visible = false; const d = 1 - ease((t - 1) / 1.5); shine(t, P); pose(P, 1, REST, REST.map((a, i) => mix(a, UP[i], d)), [-0.3, 0], [0.5, mix(0.4, 0, d)]); beam.visible = t < 0.25; if (beam.visible) { const h = spot(P, P.model.joints.arms[1].hand); beam.position.copy(h); beam.scale.set(0.12 * (1 - t * 4), 300, 0.12 * (1 - t * 4)); } } },
    // round to his face, the whole sky lit
    turn: { ...night, seconds: 5 * B + 0.1, set: (s) => { clean(s); yieldBurst = (t, r, hue, i) => { const a = r(2) * 6.2832, d = 110 + r(3) * 90; burst(t, [X + Math.sin(a) * d, 62 + 10 + r(4) * 75, HOME[2] + Math.cos(a) * d], { n: 200, hue, hue2: i % 3 ? undefined : WHITE, kind: i % 5 === 0 ? 'willow' : 'ball', speed: 30 }); }; FAR(-2, 5 * B, 0.045, 40); sky.build(); }, act: still,
      cam: (t, c, P) => { const k = ease(t / (5 * B)); beside(c, P, round(mix(Math.PI * 0.8, 0.22, k), mix(5, 2.9, k), mix(1.2, -0.3, k)), [0, mix(0.9, 0.95, k), 0], 62, { t, hand: 1, roll: 0.05 }); sky.at(t, 62); shine(t, P, 10); pose(P, 1, REST, REST); } },
    // hands together: the wish from him
    namaste: { ...night, seconds: 7 * B + 0.1, set: (s) => { clean(s); yieldBurst = (t, r, hue, i) => burst(t, [X - 75 + r(2) * 150, 62 + r(4) * 95 - 12, HOME[2] + 120 + r(3) * 50], { n: 220, hue, hue2: i % 3 ? undefined : WHITE, kind: i % 4 === 0 ? 'willow' : 'ball', speed: 30 }); FAR(-2, 7 * B, 0.12, 7); sky.build(); }, act: still,
      cam: (t, c, P) => { const k = ease(t / (7 * B)), w = ease((t - 0.25) / 0.8), bow = ease((t - 1.2) / 0.5) * (1 - ease((t - 2.2) / 0.5)); beside(c, P, round(mix(0.2, -0.08, k), mix(2.3, 1.75, k), mix(0.25, 0.45, k)), [0, mix(0.52, 0.58, k), 0], 48, { t, hand: 0.6 }); sky.at(t, 48); shine(t, P, 0);
        const N = [-0.582, -0.829, 0.068, -1.353, -0.005, -0.693, -0.412, 0.652], n = N.map((a, i) => mix(REST[i] || 0, a, w)); pose(P, 1, n, n, [0.3 * bow, 0], [mix(0.4, -0.05, w), mix(0.4, -0.05, w)]);
        const F = g.fx.flash; F.position.copy(P.pos).add(v(Math.sin(t * 2) * 2.2, 1.5, -3.4)); F.intensity = 60 + F.intensity * 0.06; } },
    // only the sky, for the logo to lie over
    close: { ...night, seconds: 11 * B + 0.1, set: (s) => { clean(s); yieldBurst = (t, r, hue, i) => burst(t, [X - 62 + r(2) * 124, 85 + r(4) * 120, SKY - r(3) * 50], { n: 240, hue: i % 2 ? GOLD : hue, kind: i % 2 ? 'willow' : 'ball', speed: 30, life: 2.6 }); FAR(-1.5, 11 * B, 0.3, 90); sky.build(); }, act: still,
      cam: (t, c, P) => { P.model.root.visible = false; put(c, by(P, [0, 4, 4]), by(P, [0, 10, 14]), 66, { t, hand: 0.6 }); sky.at(t, 66); shine(t, P); } },
  };
  for (const s of Object.values(list)) { const cam = s.cam; s.cam = (t, c, P) => { if (t >= 0) cam(t, c, P); }; } // the lead-in has no fireworks yet
  return list;
}
