import type { AvailableSuit, Finish } from './types'
import { ironman } from './ironman'
/**
 * Colour layouts on the HomeDecor model (one shared file), CC BY-NC-SA 4.0. See assets/homedecor-ironman/CREDIT.md
 * They carry each mark's colours, not its shape. Replace one with its own model by giving it a modelPath and dropping `repaint`.
 */
const M = ironman.armourMaterials
const paint = (color: string, o: Partial<Finish> = {}): Finish => ({ ...M.primary, color, ...o }), bare = (color: string, o: Partial<Finish> = {}): Finish => ({ ...M.secondary, color, clearcoat: 0, wearColor: '#e6e8ea', ...o })
const RED = '#8c0a10', PALE = bare('#c9b184', { roughness: 0.3, wearColor: '#efe6cf' })
const SILVER = bare('#c0c4ca', { roughness: 0.24 }), GOLD = M.secondary
/** plate names on the shared model; L and R twins match together */
const plate = (s: string) => new RegExp(`-(${s.trim().split(/\s+/).map(n => (n === 'fingers' ? '(114|115|125|134|136|141|145)[LR]|bits-hand[LR]-trim' : n === 'hipbits' ? 'c?131[LR]?|bits-hips-secondary' : /^\d+$/.test(n) ? `c?${n}[LR]?` : /^(pec|back|knee)$/.test(n) ? `${n}[LR]` : n)).join('|')})$`)
type Look = Pick<AvailableSuit, 'suitName' | 'category' | 'origin' | 'description' | 'design' | 'deploymentType' | 'assemblySequence' | 'assemblyDuration' | 'features' | 'repaint' | 'stage'> & { finish: Partial<AvailableSuit['armourMaterials']>; mask: string; core?: string; eyes?: string }
const mark = (id: string, { finish, mask, core, eyes, ...l }: Look): AvailableSuit => ({
  ...ironman, ...l, suitId: id, markNumber: '', thumbnail: `/thumbs/${id}.webp`,
  credit: { ...ironman.credit!, text: 'Model: “Ironman” by HomeDecor, recoloured. Non-commercial use.' },
  armourMaterials: { ...M, ...finish }, powerCore: { ...ironman.powerCore, color: core ?? ironman.powerCore.color },
  helmet: { ...ironman.helmet, name: mask, eyeColor: eyes ?? ironman.helmet.eyeColor },
  focus: ironman.focus.map(f => (f.label === 'Helmet' ? { ...f, note: `${mask}, hinged at the crown.` } : f)),
})
const stage = (wall: string, floor: string, key: string, rim: string) => ({ wall, floor, key, rim, ink: '#f4f1ec', mood: 'dark' as const })

const looks: AvailableSuit[] = [
  mark('mark3', {
    suitName: 'Mark 3', category: 'Vanguard', origin: 'The first one to be painted.',
    description: 'Red over the whole body, with gold kept for the mask, upper arms and thighs. The classic arrangement.',
    design: 'Red body, gold arms and thighs', deploymentType: 'Fitted by workshop arms', assemblySequence: 'armature', assemblyDuration: 12, mask: 'Gold mask',
    finish: { primary: paint(RED), secondary: PALE }, repaint: { primary: plate('4 48 101 105 196 200 227 hipbits fingers'), secondary: plate('66 74') },
    stage: stage('#3a2b28', '#1c1817', '#fff2e4', '#ffb58a'), features: ['Four arms do the fitting', 'Gold from shoulder to elbow', 'Gold thighs, red shins'],
  }),
  mark('mark4', {
    suitName: 'Mark 4', category: 'Vanguard', origin: 'A tidier second try at the red one.',
    description: 'Redder than the suit before it. Gold is cut back to a stripe down each arm and thigh.',
    design: 'Red body, gold stripes', deploymentType: 'Rises through the floor', assemblySequence: 'platform', assemblyDuration: 12, mask: 'Gold mask',
    finish: { primary: paint('#930c12'), secondary: PALE }, repaint: { primary: plate('4 48 101 105 196 200 227 hipbits fingers 70 146 148') },
    stage: stage('#38302a', '#1b1917', '#fff4e6', '#ffc896'), features: ['Comes up through a ring in the floor', 'Shoulders first, boots last', 'Gold only where it shows from the front'],
  }),
  mark('mark5', {
    suitName: 'Mark 5', category: 'Runner', origin: 'Made to be carried in one hand.',
    description: 'Red with silver down the middle, packed flat into a case. It gives up some protection to be there when you need it.',
    design: 'Silver front, red shoulders and shins', deploymentType: 'Unfolds from a case', assemblySequence: 'unpack', assemblyDuration: 12, mask: 'Silver mask',
    finish: { primary: paint('#8f0f14'), secondary: SILVER }, repaint: { primary: plate('4 48 101 105 146 148 196 200 227 hipbits fingers'), secondary: plate('pec midriff 80 88 99 66 74 111') },
    stage: stage('#33343a', '#1a1b1e', '#fff6ee', '#ff9a8a'), features: ['Folds into a case', 'Hands are covered first', 'Silver chest, belly and upper arms'],
  }),
  mark('mark6', {
    suitName: 'Mark 6', category: 'Vanguard', origin: 'Rebuilt around a cleaner core.',
    description: 'Dark red with full gold thighs, and bare steel showing at the elbows and knees.',
    design: 'Red body, gold thighs, steel joints', deploymentType: 'Handed over from two racks', assemblySequence: 'rack', assemblyDuration: 12, mask: 'Gold mask',
    finish: { primary: paint('#800a11'), secondary: PALE, accent: SILVER }, repaint: { primary: plate('4 48 101 105 200 227 hipbits fingers'), accent: plate('66 70 196 knee') },
    stage: stage('#2f3036', '#19191d', '#f8f6ff', '#c4d2ff'), features: ['Two racks, one row at a time', 'Steel at elbows and knees', 'Gold thighs front and back'],
  }),
  mark('mark7', {
    suitName: 'Mark 7', category: 'Aerial', origin: 'Made to be put on during a fall.',
    description: 'Bright red with gold ribs and steel set into the thighs. It catches you from behind and lands with you inside.',
    design: 'Red body, steel thighs, gold ribs', deploymentType: 'Catches a falling wearer', assemblySequence: 'freefall', assemblyDuration: 13, mask: 'Gold mask',
    finish: { primary: paint('#a00d12', { roughness: 0.25 }), secondary: GOLD, accent: SILVER }, repaint: { primary: plate('4 48 101 196 200 227 hipbits fingers'), accent: plate('151 11'), secondary: plate('91 95 66') },
    stage: stage('#2c3542', '#171a20', '#ffffff', '#a9ccff'), features: ['Works in mid-air', 'Closes from the back to the front', 'Steel panels in both thighs'],
  }),
  mark('mark15', {
    suitName: 'Mark 15', category: 'Runner', origin: 'Built for nights when nobody should notice.',
    description: 'Black over graphite, with almost nothing for light to catch. You see its outline before you see the suit.',
    design: 'Satin black plate, graphite mask', deploymentType: 'Revealed by a sweep of light', assemblySequence: 'sweep', assemblyDuration: 12, mask: 'Graphite mask', core: '#ffb27a', eyes: '#ffe2c4',
    finish: { primary: paint('#121317', { metalness: 0.6, roughness: 0.42, clearcoat: 0.25, clearcoatRoughness: 0.3, flake: 0, wearColor: '#5b5f66' }), secondary: bare('#3d4047', { roughness: 0.4, wearColor: '#7b8088' }), trim: { ...M.trim, color: '#2a2c31' }, mech: { ...M.mech, color: '#1d1f23' } },
    stage: stage('#2c2b2e', '#161618', '#ffe9d6', '#ffa765'), features: ['Satin black takes very little light', 'Amber lamp and eyes', 'Front plates first, back plates second'],
  }),
  mark('mark33', {
    suitName: 'Mark 33', category: 'Vanguard', origin: 'A dress uniform that can take a hit.',
    description: 'Deep red with silver shoulders, thighs and gauntlets, and a gold mask to finish it.',
    design: 'Red and silver, gold mask', deploymentType: 'Climbs a double ramp', assemblySequence: 'helix', assemblyDuration: 13, mask: 'Gold mask',
    finish: { primary: paint('#7a0a12'), secondary: SILVER, accent: GOLD }, repaint: { accent: plate('mask 4'), secondary: plate('37 85 104 knee 231 58 88 99') },
    stage: stage('#3a2a2d', '#1c1719', '#fff4ec', '#ff8f84'), features: ['Silver shoulders over red arms', 'Gold is kept for the mask', 'Plates climb to their own height'],
  }),
  mark('mark39', {
    suitName: 'Mark 39', category: 'Aerial', origin: 'Meant for the edge of the sky.',
    description: 'White lacquer and gold, made to stay cool in hard sunlight. It is put on slowly, as if nothing weighed anything.',
    design: 'White plate, gold mask and joints', deploymentType: 'Drifts together', assemblySequence: 'weightless', assemblyDuration: 13, mask: 'Gold mask',
    finish: { primary: paint('#d9dadb', { metalness: 0.1, roughness: 0.34, flake: 0, wearColor: '#8f9399' }), secondary: GOLD, trim: { ...M.trim, color: '#33363c' } }, repaint: { trim: plate('midriff 80 88 99'), primary: plate('148 48') },
    stage: stage('#2b3444', '#171b22', '#ffffff', '#a8c4ff'), features: ['White plate throws heat back', 'Dark flexible waist', 'All plates move at once'],
  }),
  mark('mark42', {
    suitName: 'Mark 42', category: 'Aerial', origin: 'Each section can find its owner alone.',
    description: 'Pale gold almost everywhere, with red at the flanks, forearms, knees and toes. The pieces arrive hard, and not always the right way up.',
    design: 'Pale gold plate, red helmet shell', deploymentType: 'Sections fired from all sides', assemblySequence: 'volley', assemblyDuration: 13, mask: 'Gold mask',
    finish: { primary: paint(RED), secondary: PALE }, repaint: { primary: plate('4 98 104 85 101 105 146 196 200 hipbits'), secondary: plate('breast midriff 80 88 99 111 37 66 74 96 128 205 203 198 211 232 231 back fingers') },
    stage: stage('#3a3026', '#1c1915', '#fff2de', '#ffc27a'), features: ['Fifteen sections, each on its own', 'Gold outside, red inside', 'The mask rights itself at the last moment'],
  }),
  mark('mark43', {
    suitName: 'Mark 43', category: 'Vanguard', origin: 'The gold one, turned mostly red.',
    description: 'Red chest, waist and shins, pale gold upper arms and thighs. Two halves meet and are zipped shut.',
    design: 'Red body, pale gold limbs', deploymentType: 'Zipped shut from two halves', assemblySequence: 'zip', assemblyDuration: 11, mask: 'Pale gold mask',
    finish: { primary: paint('#a10e13'), secondary: PALE }, repaint: { primary: plate('4 48 101 105 196 200 227 hipbits fingers'), secondary: plate('32 66 74 104 146') },
    stage: stage('#3b2d2a', '#1c1817', '#fff3e6', '#ffb98c'), features: ['One seam from floor to crown', 'Pale gold collar and thighs', 'Closes in one pass'],
  }),
  mark('mark45', {
    suitName: 'Mark 45', category: 'Fluid', origin: 'Smoothed until there was little left to remove.',
    description: 'Red nearly all over, with thin gold lines at the ribs, hips and calves and dark steel between the thighs.',
    design: 'Red all over, thin gold lines', deploymentType: 'A drawing folds into a suit', assemblySequence: 'blueprint', assemblyDuration: 12, mask: 'Gold mask',
    finish: { primary: paint('#a8121a', { roughness: 0.26 }), secondary: GOLD }, repaint: { primary: plate('4 48 70 72 105 148 151 196 227 hipbits fingers'), secondary: plate('91 95 11'), trim: plate('146') },
    stage: stage('#22303f', '#15191f', '#f4f9ff', '#86c4ff'), features: ['Every plate is laid out flat first', 'Gold only in thin lines', 'Folds in from both sides'],
  }),
  mark('mark46', {
    suitName: 'Mark 46', category: 'Vanguard', origin: 'Darker, and in a worse mood.',
    description: 'Wine red with silver at the arms and calves, and a pale gold collar. It closes in three layers.',
    design: 'Wine red, silver arms, pale collar', deploymentType: 'Closes in three shells', assemblySequence: 'layers', assemblyDuration: 12, mask: 'Pale gold mask',
    finish: { primary: paint('#5f0911', { roughness: 0.28 }), secondary: { ...PALE, color: '#cfc0a0' }, accent: SILVER }, repaint: { primary: plate('4 48 70 101 105 148 151 196 227 hipbits fingers'), accent: plate('72 74 200 146 91 95'), secondary: plate('11 32') },
    stage: stage('#362a30', '#1a1619', '#fff0ec', '#ff9a94'), features: ['Joints, frame, then plate', 'Silver upper arms', 'Darkest of the reds'],
  }),
  mark('mark47', {
    suitName: 'Mark 47', category: 'Vanguard', origin: 'Always one step behind its owner.',
    description: 'A red chest over a silver waist, thighs and upper arms, with a pale gold collar. It opens by itself and steps in.',
    design: 'Red chest, silver waist and thighs', deploymentType: 'Opens and steps in', assemblySequence: 'wardrobe', assemblyDuration: 12, mask: 'Gold mask',
    finish: { primary: paint('#a50f14', { roughness: 0.24 }), secondary: PALE, accent: SILVER }, repaint: { accent: plate('midriff 80 88 99 111 66 70 72 74 91 92 95 101 146 148 151 hipbits'), primary: plate('4 48 105 196 200 227 fingers'), secondary: plate('11 32') },
    stage: stage('#2a3340', '#171a20', '#f6f8ff', '#8fc4ff'), features: ['The suit comes to you', 'Silver core, red armour', 'Front plates open like doors'],
  }),
  mark('mark50', {
    suitName: 'Mark 50', category: 'Fluid', origin: 'More weather than machine.',
    description: 'Smooth deep red with gold running along the forearms and thighs. It arrives as a storm of fine grains and sets.',
    design: 'Red all over, gold edges', deploymentType: 'Sets out of a storm of grains', assemblySequence: 'swarm', assemblyDuration: 12, mask: 'Gold mask',
    finish: { primary: paint('#8d0b13', { metalness: 0.9, roughness: 0.2, flake: 0 }), secondary: GOLD }, repaint: { primary: plate('4 48 70 72 101 148 151 196 200 227 hipbits fingers'), secondary: plate('66 85 11 91 95') },
    stage: stage('#3a2526', '#1a1415', '#ffefe8', '#ff9a7a'), features: ['Thousands of grains, one shape', 'The waist sets first', 'Gold along the forearms'],
  }),
  mark('mark85', {
    suitName: 'Mark 85', category: 'Fluid', origin: 'Carried as a single light on the chest.',
    description: 'Deep red with pale gold from shoulder to elbow and hip to knee. It grows from the chest and is done before you look down.',
    design: 'Red body, gold shoulders and thighs', deploymentType: 'Grows from the chest', assemblySequence: 'spread', assemblyDuration: 11, mask: 'Pale gold mask', core: '#a8e2ff',
    finish: { primary: paint('#850b15', { metalness: 0.9, roughness: 0.24, flake: 0 }), secondary: { ...PALE, color: '#cbb07a', roughness: 0.24 }, trim: { ...M.trim, color: '#5b5e66' } }, repaint: { secondary: plate('37 66 74 knee'), primary: plate('4 101 105 200 227 hipbits') },
    stage: stage('#33262e', '#1a1518', '#fff3ea', '#9fdcff'), features: ['Grows outward from one light', 'Gold shoulders, arms and thighs', 'Plates come out of their neighbours'],
  }),
  mark('warmachine', {
    suitName: 'War Machine', category: 'Vanguard', origin: 'Someone else’s idea of an improvement.',
    description: 'Worn gunmetal over bare steel, with red eyes and a red core. Nothing on it is there to look good.',
    design: 'Gunmetal plate, steel mask and thighs', deploymentType: 'Pressed on by heavy rams', assemblySequence: 'press', assemblyDuration: 13, mask: 'Bare steel mask', core: '#ff3a22', eyes: '#ff4a34',
    finish: { primary: paint('#25282b', { metalness: 0.8, roughness: 0.55, clearcoat: 0, flake: 0, wear: 0.5, wearColor: '#8d9196', mottle: 0.12, bump: 0.14, grime: 0.6 }), secondary: bare('#9a9da1', { roughness: 0.36, wear: 0.3, mottle: 0.1, grime: 0.4 }), trim: { ...M.trim, color: '#3a3d41' }, mech: { ...M.mech, color: '#2a2c30' } }, repaint: { primary: plate('4 48 101 105 146 148 196 200 227 hipbits fingers'), secondary: plate('66 74 32 91 95') },
    stage: stage('#2d2f31', '#171819', '#f3f5f8', '#c9d3dd'), features: ['Pressed on section by section', 'Paint already worn at the edges', 'Red eyes, red core'],
  }),
]
/** numbered in registry.ts */
export const marks = looks
