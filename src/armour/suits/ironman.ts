import poses from './poses.json'
import type { AvailableSuit, Euler } from './types'
/** Imported model: "Ironman" by HomeDecor, CC BY-NC-SA 4.0. Non-commercial use only; see assets/homedecor-ironman/CREDIT.md */
export const ironman: AvailableSuit = {
  suitId: 'ironman', suitName: 'Ironman', markNumber: 'No. 19', status: 'available', category: 'Vanguard',
  origin: 'Brought into the collection from HomeDecor’s fan-made figure.',
  credit: { text: 'Model: “Ironman” by HomeDecor, adapted. Non-commercial use.', licence: 'CC BY-NC-SA 4.0', url: 'https://creativecommons.org/licenses/by-nc-sa/4.0/' },
  description: 'Lacquered red over gold, cut in hard facets. Every plate finds its own way to the wearer.',
  design: 'Faceted plates, gold face mask, heavy calves', deploymentType: 'Plates fly to the wearer',
  assemblySequence: 'homing', assemblyDuration: 13, bakedPose: true,
  modelPath: '/models/ironman.glb', wearerPath: '/models/wearer-ironman.glb', thumbnail: '/thumbs/ironman.webp',
  armourMaterials: {
    primary: { color: '#8c0a10', metalness: 0.72, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.04, wearColor: '#c9c2ba', wear: 0.1, mottle: 0.04, bump: 0.04, flake: 0.2, grime: 0.12 },
    secondary: { color: '#d59a3a', metalness: 1, roughness: 0.27, clearcoat: 0.6, clearcoatRoughness: 0.1, wearColor: '#f4e2b8', wear: 0.08, mottle: 0.04, bump: 0.04, grime: 0.1 },
    trim: { color: '#6d7178', metalness: 1, roughness: 0.36, wearColor: '#c5c8cc', wear: 0.4, mottle: 0.08, bump: 0.08, grime: 0.25 },
    mech: { color: '#4a4e55', metalness: 0.95, roughness: 0.42, mottle: 0.08, bump: 0.12, grime: 0.3 },
    accent: { color: '#e0b060', metalness: 1, roughness: 0.22 },
    visor: { color: '#050608', metalness: 0.4, roughness: 0.08, clearcoat: 1 },
  },
  powerCore: { name: 'Chest light', shape: 'Six-sided lens', location: 'Centre of the chest', color: '#8fd0ff', intensity: 2.2 },
  helmet: { name: 'Hinged mask', eyes: 'Two narrow white slits', eyeColor: '#dff2ff', eyeIntensity: 3.6 },
  stage: { wall: '#3a2a2c', floor: '#1c181a', key: '#fff1e4', rim: '#ffb58a', ink: '#f4f1ec', mood: 'dark' },
  features: ['Each plate steers itself into place', 'The mask swings down last', 'Ankles, knees and elbows turn on exposed steel discs'],
  focus: [
    { label: 'Helmet', note: 'The gold mask is one piece, hinged at the crown.', y: 1.76, dist: 1.3, az: 0.45 },
    { label: 'Power core', note: 'A six-sided lens, set where the chest plates meet.', y: 1.45, dist: 1.4, az: 0.15 },
    { label: 'Knee', note: 'The thigh plate runs down over the knee to protect the joint.', y: 0.6, dist: 1.5, az: 0.6 },
    { label: 'Back', note: 'Two tall shells close over a steel spine.', y: 1.4, dist: 1.9, az: 3.5 },
  ],
  finalPose: poses.ironman as unknown as Record<string, Euler>,
}
