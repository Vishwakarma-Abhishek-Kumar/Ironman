// Vikrant, the one suit of the game: a body that bends (hero.js).
// His stats are on a 1–10 scale and are converted into physical values by deriveStats().
const VIKRANT = {
  id: 'vikrant',
  name: 'VIKRANT',
  cls: 'Hero',
  desc: 'Black armour edged in silver and gold, and weapons of light drawn from the core in his chest.',
  credit: 'Model: made for this game by its author.',
  colors: { primary: 0x1b1f2a, secondary: 0xc79a4b, trim: 0xd8d4cc, glow: 0x4fb4ff },
  build: { scale: 1 },
  stats: { speed: 7, armor: 5, power: 6, energy: 6 },
  hero: 'models/vikrant.glb',
};

export const SUITS = [VIKRANT];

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
    fireRate: 0.13 - s.power * 0.002,
    missileDamage: 50 + s.power * 6,
    radius: 1.0 * def.build.scale,
    evasion: 1,
  };
}

export function suitById(id) {
  return SUITS.find((s) => s.id === id) || SUITS[0];
}
