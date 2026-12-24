import poses from './poses.json'
import type { AvailableSuit, Euler } from './types'
/** Imported model. Author and licence unconfirmed: keep private until assets/hulkbuster/CREDIT.md is filled in. */
export const hulkbuster: AvailableSuit = {
  suitId: 'hulkbuster', suitName: 'Hulkbuster', markNumber: 'No. 20', status: 'available', category: 'Vanguard',
  origin: 'Three metres tall. The wearer rides inside the chest.',
  description: 'Heavy red and gold plate over exposed steel. Built to be dropped from the sky and closed around someone in a hurry.',
  design: 'Vast shoulders, piston joints, small set-back head', deploymentType: 'Dropped in sections',
  assemblySequence: 'airdrop', assemblyDuration: 15, bakedPose: true, giant: 1.58,
  modelPath: '/models/hulkbuster.glb', wearerPath: '/models/wearer-hulkbuster.glb', thumbnail: '/thumbs/hulkbuster.webp',
  armourMaterials: {
    primary: { color: '#7d0b10', metalness: 0.7, roughness: 0.36, clearcoat: 0.8, clearcoatRoughness: 0.12, wearColor: '#b9b4ae', wear: 0.55, mottle: 0.07, bump: 0.08, flake: 0.15, grime: 0.4 },
    secondary: { color: '#c48a34', metalness: 1, roughness: 0.32, clearcoat: 0.3, clearcoatRoughness: 0.2, wearColor: '#ecdcb6', wear: 0.4, mottle: 0.06, bump: 0.08, grime: 0.35 },
    trim: { color: '#7a7e85', metalness: 1, roughness: 0.38, wearColor: '#c9ccd0', wear: 0.4, mottle: 0.1, bump: 0.1, grime: 0.45 },
    mech: { color: '#3b3e44', metalness: 0.95, roughness: 0.45, mottle: 0.1, bump: 0.12, grime: 0.4 },
    accent: { color: '#d9a452', metalness: 1, roughness: 0.25 },
    visor: { color: '#050608', metalness: 0.4, roughness: 0.08, clearcoat: 1 },
  },
  powerCore: { name: 'Chest reactor', shape: 'Round, ringed with ten vents', location: 'Below the breastbone', color: '#9fd8ff', intensity: 2.4 },
  helmet: { name: 'Set-back dome', eyes: 'A thin, bright line on each side', eyeColor: '#dff2ff', eyeIntensity: 4 },
  stage: { wall: '#3a2b28', floor: '#1d1918', key: '#fff1e4', rim: '#ffb58a', ink: '#f4f1ec', mood: 'dark' },
  features: ['Falls as twelve sections and closes on landing', 'Pistons carry the load at every joint', 'Wider across the shoulders than the wearer is tall'],
  focus: [
    { label: 'Helmet', note: 'A small dome, set back between the shoulders where it is hard to hit.', y: 2.65, dist: 1.9, az: 0.35 },
    { label: 'Power core', note: 'The reactor sits low, ringed by vents, with the wearer directly behind it.', y: 2.05, dist: 1.9, az: 0.1 },
    { label: 'Forearm', note: 'A slab shield covers the forearm from elbow to knuckle.', y: 1.55, dist: 2.4, az: 1.0 },
    { label: 'Back', note: 'Two shells over a steel spine with four exhausts.', y: 2.1, dist: 3, az: 3.4 },
  ],
  finalPose: poses.hulkbuster as unknown as Record<string, Euler>,
}
