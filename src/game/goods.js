import * as THREE from 'three';
import { wareInHand } from '../world/wares.js';

// What each place sells, what it does, and what it looks like in the hand.
// An entry is [name, shape, colour, effect]; an effect is { hp, energy, perk }.

export const PERK_TIME = 60;
export const PERKS = {
  swift: { name: 'SWIFT', text: 'faster flight' },
  thrift: { name: 'THRIFT', text: 'less energy drain' },
  guard: { name: 'GUARD', text: 'less damage' },
};

export function describe({ hp, energy, perk }) {
  const out = [];
  if (hp) out.push(`+${hp} ARMOR`);
  if (energy) out.push(`+${energy} ENERGY`);
  if (perk) out.push(`${PERKS[perk].text.toUpperCase()} ${PERK_TIME} S`);
  return out.join(' · ');
}

/** Shops, by the trade number facade.js letters their signs with. */
export const SHOPS = [
  { hello: 'Morning! Fresh out of the oven.', goods: [ // bakery
    ['Croissant', 'bun', 0xc98a3d, { hp: 25 }], ['Sourdough loaf', 'bun', 0xa96f33, { hp: 40 }], ['Cinnamon coffee', 'cup', 0xe9dcc4, { energy: 35 }]] },
  { hello: 'Looking for anything in particular?', goods: [ // books
    ['Flight atlas', 'book', 0x1f4a68, { perk: 'thrift' }], ['Armor manual', 'book', 0x6a1f1f, { perk: 'guard' }], ['Comic book', 'book', 0xd8a21a, { perk: 'swift' }]] },
  { hello: 'What can I get you, hero?', goods: [ // deli and grocery
    ['Sandwich', 'bun', 0xd9b06a, { hp: 35 }], ['Energy drink', 'can', 0x1fa36b, { energy: 45 }], ['Apple', 'apple', 0xb8202c, { hp: 15, energy: 10 }]] },
  { hello: 'Let us see what suits you. Again.', goods: [ // tailor
    ['Armor polish', 'tin', 0xc9a227, { perk: 'swift' }], ['Padded lining', 'bag', 0x5b4636, { perk: 'guard' }], ['Silk scarf', 'bag', 0x7a1f3d, { perk: 'thrift' }]] },
  { hello: 'Rough day out there?', goods: [ // pharmacy
    ['Repair gel', 'tin', 0x2a9d8f, { hp: 55 }], ['Vitamin shot', 'bottle', 0xf08c2e, { energy: 40 }], ['Bandages', 'box', 0xeeeae0, { hp: 25 }]] },
  { hello: 'Take a seat... or just stand there, shining.', goods: [ // barber
    ['Buff and wax', 'tin', 0x8a2432, { perk: 'swift' }], ['Visor cleaner', 'bottle', 0x3aa5d8, { perk: 'thrift' }], ['Hot towel', 'bag', 0xf2f0ea, { hp: 20 }]] },
  { hello: 'Order up! What will it be?', goods: [ // diner
    ['Burger', 'bun', 0xb06a2c, { hp: 45 }], ['Milkshake', 'cup', 0xf0a8b8, { hp: 15, energy: 30 }], ['Black coffee', 'cup', 0x8c5a3c, { energy: 40 }]] },
  { hello: 'Something bright for you?', goods: [ // flowers
    ['Red rose', 'flower', 0xc4182c, { perk: 'guard' }], ['Sunflower', 'flower', 0xf2b705, { perk: 'thrift' }], ['Lilac posy', 'flower', 0x9a6fd0, { perk: 'swift' }]] },
];

export const STREET = {
  stall: { name: 'the fruit stall', hello: 'Picked this morning!' }, // what it sells: stallGoods()
  kiosk: { name: 'the kiosk', hello: 'Paper? Coffee?', goods: [
    ['Coffee', 'coffee', 0xf3efe4, { energy: 35 }], ['Newspaper', 'paper', 0xe6e2d4, { perk: 'thrift' }], ['Chocolate', 'chocolate', 0x5a3320, { hp: 20 }],
    ['Magazine', 'magazine', 0x1d4e89, { perk: 'swift' }]] },
  cart: { name: 'the street cart', hello: 'Hot and fresh!', goods: [
    ['Hot dog', 'hotdog', 0xc2742f, { hp: 30 }], ['Lemonade', 'lemonade', 0xf6e05e, { energy: 30 }], ['Pretzel', 'pretzel', 0x8e5522, { hp: 20 }]] },
};

// the one crate that differs from stall to stall
const EXTRA = {
  bananas: ['Bananas', 'bananas', 0xf4c81a, { hp: 5, energy: 20 }],
  grapes: ['Grapes', 'grapes', 0x4a1d55, { hp: 10, energy: 20 }],
  melon: ['Watermelon', 'melon', 0x2c5c1c, { hp: 25, energy: 10 }],
};

/** A fruit stall sells what lies on it: the fruit first, then what is on the shelf. */
export function stallGoods(extra) {
  return [
    ['Apple', 'apple', 0xb8202c, { hp: 15, energy: 10 }],
    ['Pear', 'pear', 0xb5c43b, { hp: 20 }],
    ['Orange', 'orange', 0xee820c, { hp: 10, energy: 15 }],
    EXTRA[extra],
    ['Orange juice', 'juice', 0xf59a1b, { energy: 30 }],
    ['Jam', 'jam', 0x86101c, { energy: 25 }],
    ['Bread', 'loaf', 0xb9782c, { hp: 30 }],
  ].filter(Boolean);
}

/** How a thing is used once it is in the hand. */
export const USE = { cup: 'drink', can: 'drink', bottle: 'drink', juice: 'drink', bun: 'eat', loaf: 'eat', apple: 'eat', pear: 'eat', orange: 'eat', bananas: 'eat', grapes: 'eat', book: 'read',
  coffee: 'drink', lemonade: 'drink', hotdog: 'eat', pretzel: 'eat', chocolate: 'eat', paper: 'read', magazine: 'read' };

const parts = {
  cup: [[() => new THREE.CylinderGeometry(0.055, 0.042, 0.14, 12), 0], [() => new THREE.CylinderGeometry(0.058, 0.058, 0.022, 12).translate(0, 0.08, 0), 0xf4f2ee]],
  can: [[() => new THREE.CylinderGeometry(0.04, 0.04, 0.13, 12), 0], [() => new THREE.CylinderGeometry(0.03, 0.03, 0.01, 12).translate(0, 0.07, 0), 0xc9ced4]],
  bottle: [[() => new THREE.CylinderGeometry(0.042, 0.042, 0.12, 12), 0], [() => new THREE.CylinderGeometry(0.018, 0.018, 0.06, 8).translate(0, 0.09, 0), 0xf4f2ee]],
  bun: [[() => new THREE.SphereGeometry(0.075, 12, 8).scale(1.25, 0.7, 0.85), 0]],
  apple: [[() => new THREE.SphereGeometry(0.058, 12, 9), 0], [() => new THREE.CylinderGeometry(0.006, 0.006, 0.04, 5).translate(0, 0.07, 0), 0x4a3222]],
  book: [[() => new THREE.BoxGeometry(0.17, 0.22, 0.035), 0], [() => new THREE.BoxGeometry(0.155, 0.205, 0.042).translate(0.012, 0, 0), 0xf3efe2]],
  box: [[() => new THREE.BoxGeometry(0.12, 0.08, 0.08), 0]],
  tin: [[() => new THREE.CylinderGeometry(0.066, 0.066, 0.045, 16), 0], [() => new THREE.CylinderGeometry(0.069, 0.069, 0.012, 16).translate(0, 0.026, 0), 0xc9ced4]],
  bag: [[() => new THREE.BoxGeometry(0.15, 0.16, 0.08).translate(0, -0.08, 0), 0], [() => new THREE.TorusGeometry(0.035, 0.007, 5, 14, Math.PI), 0x2b2b2b]],
  flower: [
    [() => new THREE.CylinderGeometry(0.008, 0.008, 0.24, 6).translate(0, 0.02, 0), 0x2f6b34],
    [() => new THREE.SphereGeometry(0.05, 10, 8).scale(1, 0.8, 1).translate(0, 0.16, 0), 0],
  ],
};
const geometries = {}, materials = new Map();

const material = (color) => {
  if (!materials.has(color)) materials.set(color, new THREE.MeshStandardMaterial({ color, roughness: 0.55 }));
  return materials.get(color);
};

/** A small model of the thing, standing upright on its own y axis. Geometry and paint are shared. */
export function makeItem(shape, color) {
  const ware = wareInHand(shape);
  if (ware) return ware;
  const made = geometries[shape] ??= parts[shape].map(([build, own]) => [build(), own]);
  const item = new THREE.Group();
  for (const [geometry, own] of made) item.add(new THREE.Mesh(geometry, material(own || color)));
  return item;
}
