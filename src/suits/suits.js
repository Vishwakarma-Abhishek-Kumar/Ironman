// Original suit roster. Stats are on a 1–10 scale and are converted into
// physical values by deriveStats().
export const SUITS = [
  {
    id: 'vanguard', name: 'VANGUARD', cls: 'Balanced', unlock: 0,
    desc: 'Standard-issue response frame. Dependable thrust, solid plating, and no surprises in the air.',
    colors: { primary: 0x1f3f78, secondary: 0xd9e2ec, trim: 0x10161f, glow: 0x47e6ff },
    build: { scale: 1, bulk: 1, helmet: 'round', core: 'circle', back: 'pack', extras: [] },
    stats: { speed: 6, armor: 6, power: 6, energy: 6 },
  },
  {
    id: 'argent', name: 'ARGENT', cls: 'Test Frame', unlock: 0,
    desc: 'A polished alloy test bed built to log flight data. Light and efficient, with modest plating.',
    colors: { primary: 0xb9c2cc, secondary: 0xeef2f6, trim: 0x2a3038, glow: 0x9ff3ff },
    build: { scale: 1, bulk: 0.95, helmet: 'angular', core: 'bar', back: 'fins', extras: [] },
    stats: { speed: 7, armor: 4, power: 5, energy: 8 },
  },
  {
    id: 'scrap', name: 'SCRAPFRAME', cls: 'Prototype', unlock: 0,
    desc: 'The first frame ever forged, bolted together from salvage. Slow and stubborn, and very hard to break.',
    colors: { primary: 0x4b5157, secondary: 0x7a4b2c, trim: 0x22252a, glow: 0xffaa33 },
    build: { scale: 1.05, bulk: 1.25, helmet: 'bucket', core: 'circle', back: 'tanks', extras: ['rivets'] },
    stats: { speed: 3, armor: 8, power: 6, energy: 4 },
  },
  {
    id: 'kestrel', name: 'KESTREL', cls: 'Interceptor', unlock: 1500,
    desc: 'Swept wings and a narrow profile. The fastest thing over the city, if you can keep it in one piece.',
    colors: { primary: 0x1d6a48, secondary: 0x0f1a16, trim: 0x0a0f0d, glow: 0x9dff5a },
    build: { scale: 0.97, bulk: 0.88, helmet: 'crest', core: 'tri', back: 'wings', extras: [] },
    stats: { speed: 10, armor: 3, power: 5, energy: 7 },
  },
  {
    id: 'nightshade', name: 'NIGHTSHADE', cls: 'Stealth', unlock: 4000,
    desc: 'Matte radar-absorbent plating with low-emission thrusters. Enemy fire spreads wider against it.',
    colors: { primary: 0x17181e, secondary: 0x3a2b5e, trim: 0x0b0b10, glow: 0xb45cff },
    build: { scale: 1, bulk: 0.94, helmet: 'angular', core: 'bar', back: 'fins', extras: [] },
    stats: { speed: 8, armor: 4, power: 6, energy: 9 },
  },
  {
    id: 'solaris', name: 'SOLARIS', cls: 'Striker', unlock: 8000,
    desc: 'High-output reactor driving overcharged repulsors. Hits hard, and runs hot.',
    colors: { primary: 0xecebe6, secondary: 0xff7a1a, trim: 0x2b2620, glow: 0xffc04d },
    build: { scale: 1, bulk: 1.02, helmet: 'crest', core: 'tri', back: 'pack', extras: ['cannon'] },
    stats: { speed: 6, armor: 5, power: 9, energy: 5 },
  },
  {
    id: 'glacier', name: 'GLACIER', cls: 'Endurance', unlock: 12000,
    desc: 'Cryo-cooled cells give it the deepest energy reserve in the hangar. Built for long patrols.',
    colors: { primary: 0x86c3e4, secondary: 0xf2f8fc, trim: 0x1b2a36, glow: 0xbff4ff },
    build: { scale: 1, bulk: 1.05, helmet: 'round', core: 'circle', back: 'fins', extras: [] },
    stats: { speed: 5, armor: 7, power: 5, energy: 10 },
  },
  {
    id: 'tempest', name: 'TEMPEST', cls: 'Storm Runner', unlock: 18000,
    desc: 'Arc-discharge repulsors with a blistering fire rate, on an agile, winged frame.',
    colors: { primary: 0xe3be1c, secondary: 0x2a2d33, trim: 0x121316, glow: 0xfff36b },
    build: { scale: 0.98, bulk: 0.92, helmet: 'crest', core: 'bar', back: 'wings', extras: [] },
    stats: { speed: 9, armor: 5, power: 7, energy: 6 },
  },
  {
    id: 'ember', name: 'EMBER', cls: 'Assault', unlock: 25000,
    desc: 'A front-line breacher with a shoulder cannon and reinforced chest plating.',
    colors: { primary: 0x861426, secondary: 0x26272c, trim: 0x111114, glow: 0xff5a3d },
    build: { scale: 1.03, bulk: 1.1, helmet: 'angular', core: 'tri', back: 'pack', extras: ['cannon', 'plates'] },
    stats: { speed: 6, armor: 7, power: 9, energy: 5 },
  },
  {
    id: 'bastion', name: 'BASTION', cls: 'Heavy Siege', unlock: 35000,
    desc: 'A walking fortress. Twin cannons and layered armor, but it turns like a freight train.',
    colors: { primary: 0x5b6243, secondary: 0xb6a679, trim: 0x23251d, glow: 0xff9a2e },
    build: { scale: 1.5, bulk: 1.55, helmet: 'bucket', core: 'circle', back: 'tanks', extras: ['cannon', 'cannon2', 'plates', 'rivets'] },
    stats: { speed: 2, armor: 10, power: 10, energy: 4 },
  },
];

export function deriveStats(def) {
  const s = def.stats;
  return {
    maxHp: Math.round(60 + s.armor * 14),
    maxEnergy: Math.round(60 + s.energy * 8),
    regen: 8 + s.energy * 1.3,
    hoverSpeed: 16 + s.speed * 1.4,
    maxSpeed: 62 + s.speed * 7,
    accel: 46 + s.speed * 5,
    turn: 0.9 + s.speed * 0.05,
    boltDamage: 8 + s.power * 1.7,
    fireRate: def.id === 'tempest' ? 0.075 : 0.13 - s.power * 0.002,
    missileDamage: 50 + s.power * 6,
    radius: 1.0 * def.build.scale,
    evasion: def.id === 'nightshade' ? 1.8 : 1,
  };
}

export function suitById(id) {
  return SUITS.find((s) => s.id === id) || SUITS[0];
}
