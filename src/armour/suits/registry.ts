import { ironman } from './ironman'
import { hulkbuster } from './hulkbuster'
import { mark2 } from './mark2'
import { marks } from './marks'
import { isAvailable, type AvailableSuit, type Suit } from './types'

/**
 * Film order; numbers follow the order here. To add an armour: import its model in scripts/models/<id>.mjs, add its pose to poses.json,
 * write its config, give it a move in assembly/moves.ts and list it here. Use `status: 'coming-soon'` until its model and assembly both exist.
 * The first 18 original suits are in archive/original-suits.
 */
const late = marks.findIndex(s => s.suitId === 'mark45') // the Hulkbuster is Mark 44
export const SUITS: Suit[] = [ironman, mark2, ...marks.slice(0, late), hulkbuster, ...marks.slice(late)].map((s, i) => ({ ...s, markNumber: `No. ${i + 1}` }))
export const AVAILABLE = SUITS.filter(isAvailable) as AvailableSuit[]
export const suitById = (id: string) => SUITS.find(s => s.suitId === id)
