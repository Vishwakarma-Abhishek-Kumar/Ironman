// The roster is the armour collection from ironman-suits (src/armour/suits), in film order.
// Stats are on a 1–10 scale and are converted into physical values by deriveStats().
import { AVAILABLE } from '../armour/suits/registry';

//                 speed armor power energy  unlock
const TABLE = {
  ironman:    [6, 5, 5, 6, 0],
  mark2:      [8, 3, 4, 6, 0],
  mark3:      [6, 6, 6, 6, 0],
  mark4:      [6, 6, 7, 6, 1500],
  mark5:      [8, 4, 5, 5, 2500],
  mark6:      [7, 6, 7, 7, 4000],
  mark7:      [7, 7, 8, 6, 6000],
  mark15:     [9, 3, 5, 7, 8000],
  mark33:     [10, 3, 6, 7, 10000],
  mark39:     [8, 5, 6, 9, 12000],
  mark42:     [7, 5, 7, 7, 15000],
  mark43:     [7, 7, 8, 7, 18000],
  hulkbuster: [2, 10, 10, 5, 22000],
  mark45:     [8, 7, 8, 8, 26000],
  mark46:     [8, 8, 8, 7, 30000],
  mark47:     [8, 7, 8, 8, 34000],
  mark50:     [9, 8, 9, 9, 40000],
  mark85:     [10, 9, 9, 10, 50000],
  warmachine: [5, 9, 10, 6, 60000],
};
const hex = (c) => parseInt(c.slice(1), 16);

export const SUITS = AVAILABLE.map((a) => {
  const [speed, armor, power, energy, unlock] = TABLE[a.suitId];
  return {
    id: a.suitId,
    name: a.suitName.toUpperCase(),
    cls: a.category,
    unlock,
    desc: a.description,
    credit: a.credit?.text || 'Model: fan-made, author and licence unconfirmed. Private use only.',
    colors: {
      primary: hex(a.armourMaterials.primary.color),
      secondary: hex(a.armourMaterials.secondary.color),
      trim: hex(a.armourMaterials.trim.color),
      glow: hex(a.powerCore.color),
    },
    build: { scale: a.giant || 1 },
    stats: { speed, armor, power, energy },
    armour: a,
  };
});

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
