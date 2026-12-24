export type Euler = [number, number, number]
export type Slot = 'primary' | 'secondary' | 'trim' | 'mech' | 'accent' | 'visor' | 'glow' | 'body' | 'decal'
export type SequenceId = 'unpack' | 'sweep' | 'helix' | 'weightless' | 'volley' | 'wardrobe' | 'spread' | 'armature' | 'platform' | 'rack' | 'freefall' | 'zip' | 'blueprint' | 'layers' | 'swarm' | 'press' | 'homing' | 'airdrop' | 'encase'
export type Category = 'Vanguard' | 'Runner' | 'Aerial' | 'Fluid' | 'Field'

export interface Finish {
  color: string; metalness: number; roughness: number
  clearcoat?: number; clearcoatRoughness?: number; iridescence?: number
  /** colour exposed where edges are rubbed bare, and how much of it shows */
  wearColor?: string; wear?: number
  /** glass: how much light passes through */
  transmission?: number
  /** surface grain: texture repeats per metre [across, along], relief strength, colour mottling */
  grain?: [number, number]; bump?: number; mottle?: number
  faceted?: boolean
  /** metallic flake suspended under the lacquer, 0..1 */
  flake?: number
  /** 0 = showroom clean, 1 = field-worn (default) */
  grime?: number
}
export interface PowerCore { name: string; shape: string; location: string; color: string; intensity: number }
export interface Helmet { name: string; eyes: string; eyeColor: string; eyeIntensity: number }
export interface Focus { label: string; note: string; y: number; dist: number; az: number }

interface SuitBase {
  suitId: string; suitName: string; markNumber: string
  /** where the armour comes from in this collection's own story */
  origin: string
  description: string; category: Category; deploymentType: string
  /** shown wherever an imported model appears; required by its licence */
  credit?: { text: string; licence: string; url: string }
}
export interface AvailableSuit extends SuitBase {
  status: 'available'
  modelPath: string; thumbnail: string
  /** the person inside, already bent into this suit's pose (scripts/models/human.mjs) */
  wearerPath: string
  armourMaterials: Record<Exclude<Slot, 'glow' | 'body' | 'decal'>, Finish>
  powerCore: PowerCore; helmet: Helmet
  assemblySequence: SequenceId; assemblyDuration: number
  /** plates that take another slot's finish: slot → pattern of plate names. Lets several suits share one model file */
  repaint?: Partial<Record<Slot, RegExp>>
  /** true when the mesh is sculpted directly in its final pose */
  bakedPose?: boolean
  /** height relative to a normal suit. The lab frames it from further back; the gallery shows it scaled to fit its bay */
  giant?: number
  finalPose: Record<string, Euler>
  stage: { wall: string; floor: string; key: string; rim: string; ink: string; mood?: 'dark' }
  /** colour of the stencilled service markings */
  markColor?: string
  design: string; features: string[]; focus: Focus[]
}
export interface PreviewSuit extends SuitBase { status: 'coming-soon' }
export type Suit = AvailableSuit | PreviewSuit
export const isAvailable = (s: Suit): s is AvailableSuit => s.status === 'available'
