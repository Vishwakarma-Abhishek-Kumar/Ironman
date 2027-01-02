// Vikrant and the suits he can unlock: one body that bends (hero.js), and for all but his own a set of plates
// over it (plates.js), with his armour repainted to match (armour.js).
// Stats are on a 1–10 scale and are converted into physical values by deriveStats(). Each suit is best at
// something; the later ones are a little better in all.

const BODY = { build: { scale: 1 }, hero: 'models/vikrant.glb' };

export const SUITS = [
  {
    ...BODY, id: 'vikrant', name: 'VIKRANT', title: 'The Ultimate Protector', level: 1, rarity: 'legendary', cls: 'Hero', cloak: 'vikrant', // the wide hood
    desc: 'Black armour edged in silver and gold, and weapons of light drawn from the core in his chest.',
    credit: 'Model: made for this game by its author.',
    colors: { primary: 0x1b1f2a, secondary: 0xc79a4b, trim: 0xd8d4cc, glow: 0x4fb4ff },
    aura: { much: 0.6, wild: 0.1 }, // the light round him: how strong, and how far it licks about (aura.js)
    stats: { speed: 7, armor: 5, power: 6, energy: 6 }, best: 'Balanced',
    power: { id: 'ward', name: 'Ward Field', text: 'A field that soaks up three hits.', long: 'A sphere of light closes round him for 3.2 seconds and takes the next three hits whole.',
      icon: '<path class="i-pulse" d="M12 2 4 5v7c0 5 3.5 8 8 10 4.5-2 8-5 8-10V5Z"/><circle cx="12" cy="11.5" r="3"/>' },
  },
  {
    ...BODY, id: 'shadow', name: 'SHADOW', title: 'The Unseen Blade', level: 3, rarity: 'rare', cls: 'Infiltrator', plates: 'shadow',
    desc: 'Plates like a raven’s wing under a deep hood. Hard to follow, and harder to hit.',
    colors: { primary: 0x2b2536, secondary: 0x4b3a6b, trim: 0x8d7bb8, glow: 0xb455ff },
    aura: { much: 0.9, wild: 0.45 },
    paint: { dark: 0x0b0911, light: 0x332c48, gold: 0x2a2440, glow: 0xa63dff, deep: 0.35, cloth: 0x7379c8, cap: 0x2a2148, mask: 0x8a74d0, trim: 0xb08cff },
    stats: { speed: 8, armor: 4, power: 6, energy: 7 }, evasion: 1.35, best: 'Hardest to hit',
    power: { id: 'cloak', name: 'Invisibility', text: 'Unseen for 6 seconds.', long: 'For 6 seconds enemies lose him and hold their fire. Shooting gives him away for a moment.',
      icon: '<path class="i-fade" d="M12 3c-4 0-6 3-6 7v11l3-2 3 2 3-2 3 2V10c0-4-2-7-6-7Z"/><path d="M9 10h1.5M13.5 10H15M3 3l18 18"/>' },
  },
  {
    ...BODY, id: 'firestorm', name: 'FIRESTORM', title: 'The Living Inferno', level: 5, rarity: 'rare', cls: 'Striker', plates: 'firestorm',
    desc: 'Scorched iron over a furnace. It hits harder than any other suit.',
    colors: { primary: 0x8e1c0e, secondary: 0x2b2220, trim: 0x4a3f3c, glow: 0xff6a1a },
    aura: { much: 1.1, wild: 1 },
    paint: { dark: 0x120a08, light: 0x5c140c, gold: 0x3a1c16, glow: 0xff6a1a, calm: 0.7, cap: 0x3c0d08, mask: 0xc4321a, trim: 0xff9a3a },
    stats: { speed: 6, armor: 5, power: 9, energy: 6 }, best: 'Most power',
    power: { id: 'inferno', name: 'Inferno Blast', text: 'A wave of fire all round him.', long: 'Fire bursts out 55 metres in every direction, and whatever it touches goes on burning for 4 seconds.',
      icon: '<path class="i-flame" d="M12 2c1 4 6 7 6 12a6 6 0 0 1-12 0c0-3 2-5 2.5-8 2 1 3 3 3 5 1-2 1.5-5 .5-9Z"/><path d="M12 21c-2 0-3-1.5-3-3s1.5-2.5 3-4c1.5 1.5 3 2.5 3 4s-1 3-3 3Z"/>' },
  },
  {
    ...BODY, id: 'frost', name: 'FROST GUARD', title: 'The Winter Wall', level: 8, rarity: 'epic', cls: 'Guardian', plates: 'frost',
    desc: 'Glacier plate crowned with living ice. Nothing takes a beating like it.',
    colors: { primary: 0x9fc4de, secondary: 0x3d6f9c, trim: 0xe6f4ff, glow: 0x58c8ff },
    aura: { much: 0.9, wild: 0.3 },
    paint: { dark: 0x0c1622, light: 0x3a6a98, gold: 0x3a6a94, glow: 0x58c8ff, calm: 0.7, frost: 0.6, cap: 0x1f5796, mask: 0x8fd0f5, trim: 0xc8efff },
    stats: { speed: 5, armor: 9, power: 6, energy: 6 }, best: 'Most armor',
    power: { id: 'freeze', name: 'Cryo Freeze', text: 'Freezes enemies for 5 seconds.', long: 'Every enemy within 70 metres is locked in ice for 5 seconds, and takes half as much damage again.',
      icon: '<g class="i-turn"><path d="M12 2v20M3.3 7l17.4 10M20.7 7 3.3 17M9 3.5l3 2.5 3-2.5M9 20.5l3-2.5 3 2.5M3 10.5l3.7-1.3L6 5.5M21 13.5l-3.7 1.3.7 3.7M21 10.5l-3.7-1.3.7-3.7M3 13.5l3.7 1.3-.7 3.7"/></g>' },
  },
  {
    ...BODY, id: 'quantum', name: 'QUANTUM', title: 'The Impossible Step', level: 11, rarity: 'epic', cls: 'Phaser', plates: 'quantum',
    desc: 'Six-sided cells that are never quite in one place. The fastest suit there is.',
    colors: { primary: 0x4b3fc4, secondary: 0x8f86f0, trim: 0xc9c6e8, glow: 0xb45cff },
    aura: { much: 0.9, wild: 0.3 },
    paint: { dark: 0x100e28, light: 0x241c60, gold: 0x1c1848, glow: 0xb45cff, calm: 0.35, cap: 0x2c2180, mask: 0x7a66ee, trim: 0xc08cff },
    stats: { speed: 9, armor: 5, power: 6, energy: 7 }, best: 'Most speed',
    power: { id: 'blink', name: 'Teleportation', text: 'Jumps 60 metres in an instant.', long: 'Steps through space towards the crosshair, up to 60 metres, and the shock of his arrival hurts whatever is near.',
      icon: '<circle class="i-blink" cx="6.5" cy="12" r="3.5"/><circle class="i-blink late" cx="17.5" cy="12" r="3.5"/><path d="M11 9.5 13 12l-2 2.5M12 3v2M12 19v2"/>' },
  },
  {
    ...BODY, id: 'void', name: 'VOID', title: 'The Silent Weight', level: 14, rarity: 'legendary', cls: 'Warden', plates: 'void',
    desc: 'Broken obsidian held together by its own gravity, round a hole where light falls in.',
    colors: { primary: 0x17191d, secondary: 0x241c38, trim: 0x4a3a72, glow: 0x7c30ff },
    aura: { much: 1, wild: 0.7 },
    paint: { dark: 0x060509, light: 0x15131c, gold: 0x1c1630, glow: 0x7c30ff, rim: 0.4, cap: 0x15102a, mask: 0x4a3390, trim: 0x8a55ff },
    stats: { speed: 6, armor: 7, power: 8, energy: 7 }, best: 'Armor and power',
    power: { id: 'gravity', name: 'Gravity Control', text: 'Drags enemies into a dark star.', long: 'Opens a dark star where he aims. For 4 seconds it drags flying enemies in and swallows their shots, then it collapses.',
      icon: '<circle cx="12" cy="12" r="3.5" fill="currentColor"/><ellipse class="i-turn" cx="12" cy="12" rx="10" ry="4"/><path d="M12 2v3M12 19v3"/>' },
  },
  {
    ...BODY, id: 'celestial', name: 'CELESTIAL', title: 'The Dawn Bearer', level: 17, rarity: 'legendary', cls: 'Ascendant', plates: 'celestial',
    desc: 'Pearl and gold, with a halo that never sets. Its energy hardly ever runs dry.',
    colors: { primary: 0xe9e4da, secondary: 0xb9c6dc, trim: 0xd9a441, glow: 0xffc24a },
    aura: { much: 0.85, wild: 0.15 },
    paint: { dark: 0x23242e, light: 0xcfd0d8, gold: 0xb07f2c, glow: 0xffc24a, calm: 0, deep: 0.8, cap: 0xc2c3cc, mask: 0xd89a38, trim: 0xf0b850 },
    stats: { speed: 7, armor: 6, power: 6, energy: 9 }, best: 'Most energy',
    power: { id: 'surge', name: 'Energy Manipulation', text: 'Turns hits into energy, then gives them back.', long: 'For 5 seconds every hit becomes energy instead of damage. Then it all bursts out of him: the more he took, the harder it strikes.',
      icon: '<g class="i-turn"><path d="M12 1.5v4M12 18.5v4M1.5 12h4M18.5 12h4M4.6 4.6l2.8 2.8M16.6 16.6l2.8 2.8M19.4 4.6l-2.8 2.8M7.4 16.6l-2.8 2.8"/></g><circle class="i-pulse" cx="12" cy="12" r="4"/>' },
  },
  {
    ...BODY, id: 'omega', name: 'OMEGA', title: 'The Last Word', level: 20, rarity: 'mythic', cls: 'Apex', plates: 'omega',
    desc: 'Three storeys of gold plate and everything the core can give. It burns bright, and runs low.',
    colors: { primary: 0x15161c, secondary: 0xa9781f, trim: 0xd8a640, glow: 0xffae1f },
    aura: { much: 0.9, wild: 0.35 },
    paint: { dark: 0x0a0b0e, light: 0x1a1b22, gold: 0xa9781f, glow: 0xffae1f, calm: 0.35, cap: 0x15161c, mask: 0xc88a2c, trim: 0xffc658 },
    stats: { speed: 8, armor: 8, power: 8, energy: 5 }, best: 'Strongest overall, least energy',
    power: { id: 'overdrive', name: 'Ultimate Overdrive', text: 'Everything at full for 8 seconds.', long: 'For 8 seconds he hits 60% harder, fires and flies faster, and his powers cost no energy.',
      icon: '<path class="i-pulse" d="M6 20h4v-2.5C7 16 5 13.5 5 10.5a7 7 0 0 1 14 0c0 3-2 5.5-5 7V20h4"/>' },
  },
];

export const RARITY = { rare: 'Rare', epic: 'Epic', legendary: 'Legendary', mythic: 'Mythic' };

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
    evasion: def.evasion || 1,
  };
}

export function suitById(id) {
  return SUITS.find((s) => s.id === id) || SUITS[0];
}

/** What he can have on his head in a suit, the usual first. */
export const headsOf = (def) => (def.id === 'vikrant' ? ['bare', 'hood', 'helmet', 'stealth hood'] : def.id === 'shadow' ? ['stealth hood', 'helmet', 'bare'] : ['helmet', 'bare']);
