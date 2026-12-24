import type { AvailableSuit } from './types'
import { ironman } from './ironman'
/** A bare-metal finish on the HomeDecor model (same file as Ironman), CC BY-NC-SA 4.0. See assets/homedecor-ironman/CREDIT.md */
export const mark2: AvailableSuit = {
  ...ironman,
  suitId: 'mark2', suitName: 'Mark 2', markNumber: 'No. 21', category: 'Aerial',
  origin: 'The same frame as Ironman, before anyone thought of paint.',
  credit: { ...ironman.credit!, text: 'Model: “Ironman” by HomeDecor, refinished in bare steel. Non-commercial use.' },
  description: 'Bare polished steel from boot to brow. Nothing on it but its own reflections and the marks of the workshop.',
  design: 'Unpainted plate, steel face mask, open joints', deploymentType: 'Closes front to back',
  assemblySequence: 'encase', assemblyDuration: 12, thumbnail: '/thumbs/mark2.webp',
  armourMaterials: {
    primary: { color: '#c3c7cc', metalness: 1, roughness: 0.2, wearColor: '#e6e8ea', wear: 0.12, mottle: 0.05, bump: 0.06, grime: 0.1 },
    secondary: { color: '#a4a9b0', metalness: 1, roughness: 0.3, wearColor: '#dfe2e5', wear: 0.15, mottle: 0.06, bump: 0.1, grime: 0.15 },
    trim: { color: '#6a6f77', metalness: 1, roughness: 0.36, wearColor: '#b9bdc2', wear: 0.3, mottle: 0.08, bump: 0.1, grime: 0.25 },
    mech: { color: '#3c4046', metalness: 0.95, roughness: 0.44, mottle: 0.08, bump: 0.12, grime: 0.3 },
    accent: { color: '#c3c7cc', metalness: 1, roughness: 0.2 },
    visor: { color: '#050608', metalness: 0.4, roughness: 0.08, clearcoat: 1 },
  },
  helmet: { ...ironman.helmet, name: 'Bare steel mask' },
  stage: { wall: '#2c343d', floor: '#181b20', key: '#f4f7ff', rim: '#9fc0ff', ink: '#f4f1ec', mood: 'dark' },
  features: ['No paint, so every seam shows', 'Two half shells close around the wearer', 'The mask swings down last'],
  focus: ironman.focus.map(f => (f.label === 'Helmet' ? { ...f, note: 'The mask is one piece of bare steel, hinged at the crown.' } : f)),
}
