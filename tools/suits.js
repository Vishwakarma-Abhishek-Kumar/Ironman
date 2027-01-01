// Dev-only: tries each suit's power on enemies in the running game, and the rules of XP and unlocking on a save of its own.
//   const s = await import('/tools/suits.js'); await s.powers(); await s.rules();
// Nothing here ships: the build does not include tools/. The player's save is put back at the end.

const KEY = 'vikrant.profile.v1';

export async function powers(rate = 30) {
  const { game: g } = window.__sf, { SUITS } = await import('/src/suits/suits.js'), P = g.player, was = P.def, out = {}, input = g.input;
  const frames = (n) => { for (let i = 0; i < n; i++) { g.update(1 / rate); input.endFrame(); } };
  for (const def of SUITS) {
    try {
      g.start('free', 'veteran', def); await P.model.ready;
      input.keys.clear(); g.clearWorld();
      P.pos.set(-572, 80, 52); P.prevPos.copy(P.pos); P.vel.set(0, 0, 0); P.yaw = P.bodyYaw = 0; P.pitch = 0; P.grounded = false;
      P.energy = P.stats.maxEnergy; P.hp = P.stats.maxHp; g.snapCamera = true;
      frames(2);
      const at = P.pos.clone(), e = g.enemies.spawnDrone(at.clone().add({ x: 0, y: 0, z: -18 }), true, g.diff), hp = (e.hp = e.maxHp = 5000), A = g.abilities, W = A.suit, id = def.power.id, energy = P.energy;
      input.keys.add(`Power:${id}`); input.pressed.add(`Power:${id}`); frames(1); input.keys.clear();
      const r = (out[def.name] = { power: id, cost: +(energy - P.energy).toFixed(1), wait: +A.cd[id]?.toFixed(1) }), lost = () => Math.round(hp - e.hp), say = (o) => Object.assign(r, o);
      if (id === 'ward') { P.damage(50, e.pos); say({ ok: P.hp === P.stats.maxHp }); }
      if (id === 'cloak') { frames(4); const unseen = P.hidden, shots = g.proj.list.length; frames(60); const held = g.proj.list.filter((p) => p.owner === 'enemy').length <= shots; input.mouseFire = true; frames(2); const shown = !P.hidden; input.mouseFire = false; frames(rate * 5); say({ unseen, held, shown, ends: !P.hidden, ok: unseen && held && shown && !P.hidden }); }
      if (id === 'inferno') { frames(2); const hit = lost(); frames(rate * 2); say({ hit, burnt: lost() - hit, ok: hit > 0 && lost() > hit }); }
      if (id === 'freeze') { frames(3); const p = e.pos.clone(); frames(rate); const still = e.pos.distanceTo(p) < 0.01; const h = e.hp; g.enemies.damage(e, 100, e.pos); const took = Math.round(h - e.hp); frames(rate * 5); say({ still, took, thaws: !(e.frozen > 0), ok: still && took === 150 && !(e.frozen > 0) }); }
      if (id === 'blink') { const d = P.pos.distanceTo(at); frames(3); say({ metres: Math.round(d), inside: g.city.pointInside(P.pos), ok: d > 10 && !g.city.pointInside(P.pos) }); }
      if (id === 'gravity') { const star = W.star.position.clone(), two = g.enemies.spawnDrone(star.clone().add({ x: 40, y: 0, z: 0 }), true, g.diff); two.hp = two.maxHp = 5000; frames(rate * 2); const near = two.pos.distanceTo(star); frames(rate * 3); say({ to: Math.round(near), hit: lost(), ends: !W.star.visible, ok: near < 15 && lost() > 0 && two.hp < 5000 && !W.star.visible }); }
      if (id === 'surge') { P.energy = 20; P.damage(30, e.pos); const gained = P.energy - 20, safe = P.hp === P.stats.maxHp; for (let i = 0; i < rate * 6; i++) { if (W.drinkT > 0) e.pos.copy(P.pos).add({ x: 0, y: 0, z: -30 }); frames(1); } say({ gained: Math.round(gained), safe, pulse: lost(), ok: gained > 0 && safe && lost() > 0 }); }
      if (id === 'overdrive') { frames(1); const h = e.hp; g.enemies.damage(e, 100, e.pos); const took = Math.round(h - e.hp), free = P.thrift === 0, fast = P.drive; frames(rate * 9); say({ took, free, fast, ends: g.enemies.boost === 1 && !P.free, ok: took === 160 && free && g.enemies.boost === 1 && !P.free }); }
      if (![P.pos.x, P.pos.y, P.pos.z, e.hp].every(Number.isFinite)) r.ok = 'not a number';
    } catch (err) { out[def.name] = String(err.stack).split('\n').slice(0, 3).join(' | '); }
  }
  g.stop?.(); P.setSuit(was);
  return out;
}

export async function rules() {
  const { Progress } = await import('/src/core/progress.js'), kept = localStorage.getItem(KEY), out = {}, test = (name, ok) => { out[name] = ok === true ? 'ok' : { got: ok }; };
  const put = (o) => localStorage.setItem(KEY, JSON.stringify(o)), saved = () => JSON.parse(localStorage.getItem(KEY));
  const run = (id, o = {}) => ({ id, mode: 'siege', diff: 'veteran', win: true, score: 0, kills: 0, rings: 0, shards: 0, powers: 0, distance: 0, time: 60, times: 1, ...o });
  try {
    localStorage.removeItem(KEY);
    let p = new Progress();
    test('starts at level 1 with one suit', p.level.level === 1 && p.profile.xp === 0 && p.profile.owned.join() === 'vikrant');
    test('a locked suit cannot be worn', p.equip('shadow') === false && p.profile.suit === 'vikrant');
    put({ ...saved(), suit: 'omega' }); p = new Progress();
    test('nor by editing what is worn', p.profile.suit === 'vikrant');
    const a = p.mission(run('one', { score: 200, kills: 2 }));
    test('a mission pays, with its achievements', a.to === 500 + 20 + 100 + 200 + a.lines.filter((l) => l.kind === 'daily').reduce((n, l) => n + l.xp, 0));
    const xp = p.profile.xp, flights = p.profile.stats.flights; p.mission(run('one', { score: 200, kills: 2 }));
    test('the same mission is not paid twice', p.profile.xp === xp && p.profile.stats.flights === flights);
    const other = new Progress(); other.mission(run('two', { score: 2000 })); p.mission(run('three'));
    test('two tabs do not undo each other', p.profile.stats.flights === 3 && p.profile.runs.length === 3);
    test('level 3 opens Shadow', p.level.level >= 3 && p.owns('shadow') && !p.owns('firestorm'));
    test('and it can be worn', p.equip('shadow') && saved().suit === 'shadow');
    test('nothing was taken for it', p.profile.xp >= 1000);
    put({ ...saved(), xp: 0 }); p = new Progress();
    test('an unlocked suit stays', p.owns('shadow') && p.profile.suit === 'shadow');
    const t = p.profile.daily.tasks.map((x) => x.id).join(); put({ ...saved(), daily: { ...saved().daily, tasks: saved().daily.tasks.map((x) => ({ ...x, at: 0, done: false })) } });
    const big = { score: 1e4, kills: 99, rings: 99, shards: 99, powers: 99, distance: 5e4, time: 3600 };
    const d1 = p.mission(run('d1', big)).lines.filter((l) => l.kind === 'daily').length, d2 = p.mission(run('d2', big)).lines.filter((l) => l.kind === 'daily').length;
    test('each daily challenge pays once', d1 === 3 && d2 === 0);
    test('the day keeps its challenges', new Progress().profile.daily.tasks.map((x) => x.id).join() === t);
    put({ ...saved(), daily: { ...saved().daily, day: '2999-01-01' } }); test('a clock put back gives no new ones', new Progress().profile.daily.tasks.every((x) => x.done));
    put({ ...saved(), daily: { ...saved().daily, day: '2001-01-01' } }); test('a new day does', new Progress().profile.daily.tasks.every((x) => !x.done));
    put({ xp: 90250, stats: { flights: 9 } }); p = new Progress(); test('an old save keeps its XP and gets its suits', p.profile.owned.length === 8 && p.profile.xp > 90250);
    const top = p.profile.xp; p = new Progress(); test('achievements are paid once', p.profile.xp === top);
    localStorage.setItem(KEY, '{broken'); p = new Progress(); test('a damaged save starts afresh', p.profile.xp === 0);
    p.mission(run('x', { score: 1e5 })); p.reset(); test('reset clears all of it', p.profile.xp === 0 && p.profile.owned.length === 1 && !Object.keys(p.profile.achieved).length);
  } finally { if (kept === null) localStorage.removeItem(KEY); else localStorage.setItem(KEY, kept); }
  return out;
}
