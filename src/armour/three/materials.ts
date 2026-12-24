import * as THREE from 'three'
import type { AvailableSuit, Finish, Slot } from '../suits/types'

// ---- tileable surface detail, generated once -------------------------------------------------
let maps: { rough: THREE.Texture; normal: THREE.Texture } | null = null
function surfaceMaps() {
  if (maps) return maps
  const S = 512, h = new Float32Array(S * S), rnd = mulberry(7)
  for (const [cells, amp] of [[6, 0.5], [16, 0.28], [48, 0.16], [160, 0.12]] as const) {
    const g = Float32Array.from({ length: cells * cells }, rnd)
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const u = x / S * cells, v = y / S * cells, i = Math.floor(u), j = Math.floor(v)
      const s = (t: number) => t * t * (3 - 2 * t), a = s(u - i), b = s(v - j), q = (m: number, n: number) => g[(m % cells) + (n % cells) * cells]
      h[x + y * S] += amp * ((q(i, j) * (1 - a) + q(i + 1, j) * a) * (1 - b) + (q(i, j + 1) * (1 - a) + q(i + 1, j + 1) * a) * b)
    }
  }
  const scratch = new Float32Array(S * S)
  for (let n = 0; n < 420; n++) {
    let x = rnd() * S, y = rnd() * S; const a = rnd() * 6.28, l = 12 + rnd() * 90, d = 0.2 + rnd() * 0.8, bend = (rnd() - 0.5) * 0.01
    for (let t = 0; t < l; t++) { const w = a + bend * t; x += Math.cos(w); y += Math.sin(w); scratch[((x | 0) + S * 9) % S + (((y | 0) + S * 9) % S) * S] = d * Math.sin(t / l * 3.14) }
  }
  const make = (fn: (i: number, x: number, y: number) => number[]) => {
    const px = new Uint8Array(S * S * 4)
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const c = fn(x + y * S, x, y); px.set([c[0], c[1], c[2], 255], (x + y * S) * 4) }
    const t = new THREE.DataTexture(px, S, S); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter
    t.generateMipmaps = true; t.anisotropy = 8; t.repeat.set(5, 5); t.needsUpdate = true; return t
  }
  const H = (x: number, y: number) => { const i = ((x + S) % S) + ((y + S) % S) * S; return h[i] * 0.5 - scratch[i] * 0.22 }
  maps = {
    // g = roughness multiplier, r = raw noise used to break up edge wear
    rough: make(i => [h[i] * 255, Math.min(255, (0.66 + h[i] * 0.42 + scratch[i] * 0.25) * 255), 255]),
    normal: make((_, x, y) => { const dx = (H(x - 1, y) - H(x + 1, y)) * 1.6, dy = (H(x, y - 1) - H(x, y + 1)) * 1.6, l = Math.hypot(dx, dy, 1); return [dx / l * 127 + 128, dy / l * 127 + 128, 127 / l + 128] }),
  }
  return maps
}
export function mulberry(a: number) { return () => { a |= 0; a = a + 0x6d2b79f5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 } }

export interface SurfaceUniforms { uHeat: { value: number }; uGate: { value: number }; uMode: { value: number }; uGateColor: { value: THREE.Color } }
export const surfaceUniforms = (m: THREE.Material) => m.userData.surface as SurfaceUniforms

/**
 * Physical surface with baked wear. Vertex data drives it: r = edge rub, g = recess, b = bare steel fastener.
 * uMode/uGate let a sequence print (1) or condense (2) the surface into being; uHeat makes it glow like fired clay.
 */
export function finish(f: Finish) {
  const base = surfaceMaps(), g = f.grain
  const own = (t: THREE.Texture) => { if (!g) return t; const c = t.clone(); c.repeat.set(g[0], g[1]); c.needsUpdate = true; return c }
  const m = new THREE.MeshPhysicalMaterial({
    color: f.color, metalness: f.metalness, roughness: f.roughness, clearcoat: f.clearcoat ?? 0, clearcoatRoughness: f.clearcoatRoughness ?? 0.2,
    iridescence: f.iridescence ?? 0, iridescenceIOR: 1.6, iridescenceThicknessRange: [120, 265], flatShading: f.faceted ?? false,
    roughnessMap: own(base.rough), normalMap: own(base.normal), normalScale: new THREE.Vector2(f.bump ?? 0.22, f.bump ?? 0.22), side: THREE.DoubleSide,
  })
  if (f.transmission) { m.transparent = true; m.opacity = 1 - f.transmission; m.side = THREE.FrontSide; m.depthWrite = false }
  const wear = f.wear ?? 0, wc = new THREE.Color(f.wearColor ?? '#cccccc'), u: SurfaceUniforms = { uHeat: { value: 0 }, uGate: { value: 0 }, uMode: { value: 0 }, uGateColor: { value: new THREE.Color('#ffffff') } }
  m.userData.surface = u; m.userData.finish = f
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, u, { uWear: { value: wear }, uWearColor: { value: wc }, uMottle: { value: f.mottle ?? 0.14 }, uGrime: { value: f.transmission ? 0 : f.grime ?? 1 }, uFlake: { value: f.flake ?? 0 } })
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aSurf; varying vec3 vSurf; varying vec3 vWorldP;').replace('#include <uv_vertex>', '#include <uv_vertex>\nvSurf = aSurf;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvWorldP = (modelMatrix * vec4(transformed, 1.0)).xyz;')
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vSurf; varying vec3 vWorldP; uniform float uWear, uMottle, uHeat, uGate, uGrime, uFlake; uniform int uMode; uniform vec3 uWearColor, uGateColor;
        float h3(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
        float n3(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y), mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float gateGlow = 0.0;
        if (uMode == 1) { float e = uGate - vWorldP.y; if (e < 0.0) discard; gateGlow = smoothstep(0.012, 0.0, e); }
        if (uMode == 2) { float e = uGate - (n3(vWorldP * 26.0) * 0.6 + n3(vWorldP * 80.0) * 0.25 + 0.15 * smoothstep(0.0, 1.9, vWorldP.y)); if (e < 0.0) discard; gateGlow = 0.35 * smoothstep(0.05, 0.0, e); }
        if (uMode == 3) { float e = uGate - (vWorldP.y + 0.027 * (atan(vWorldP.x, vWorldP.z) / 6.28318)); if (e < 0.0) discard; }
        vec2 tuv = vRoughnessMapUv; vec3 nA = texture2D(roughnessMap, tuv).rgb, nB = texture2D(roughnessMap, tuv * 0.23 + 0.31).rgb, nC = texture2D(roughnessMap, tuv * 3.7 + 0.13).rgb;
        float steel = step(0.6, vSurf.b);
        // chips: paint first breaks to primer, then to metal
        float rub = vSurf.r * 0.52 + (nA.r - 0.5) * 0.75 + (nB.r - 0.5) * 0.8 + (nC.r - 0.5) * 0.55;
        float primer = uWear * smoothstep(0.40, 0.46, rub), bare = max(uWear * smoothstep(0.50, 0.56, rub), steel);
        float streak = texture2D(roughnessMap, vec2(tuv.x * 1.3, tuv.y * 0.12)).r;
        vec3 body = diffuseColor.rgb * (1.0 + uMottle * ((nB.r - 0.5) * 2.4 + (nC.r - 0.5) * 0.8));
        body = mix(body, body * vec3(0.55, 0.5, 0.45), uGrime * 0.5 * smoothstep(0.52, 0.7, streak));
        diffuseColor.rgb = mix(mix(body, diffuseColor.rgb * 0.45, primer * 0.7), mix(uWearColor, vec3(0.5, 0.5, 0.49), steel), bare);
        float dust = uGrime * smoothstep(0.55, 0.0, vWorldP.y) * smoothstep(0.42, 0.62, nB.r * 0.6 + nA.r * 0.4) * 0.5;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.30, 0.27, 0.23), dust);
        diffuseColor.rgb *= mix(1.0, 0.35, uGrime * smoothstep(0.5, 0.1, vSurf.g));`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = clamp(roughnessFactor * (0.78 + 0.62 * nB.r) + 0.18 * uGrime * smoothstep(0.5, 0.7, streak) + dust * 0.4, 0.04, 1.0);`)
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = mix(metalnessFactor, 1.0, bare * 0.85) * (1.0 - dust * 0.8); roughnessFactor = mix(roughnessFactor, 0.34, bare);')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        if (uFlake > 0.0) { // each flake is a tiny mirror; fades out before it can shimmer
          vec2 fc = tuv * 300.0; vec3 cell = vec3(floor(fc), 1.0); float seen = smoothstep(1.4, 0.35, max(fwidth(fc.x), fwidth(fc.y))) * (1.0 - bare);
          normal = normalize(normal + uFlake * seen * (vec3(h3(cell), h3(cell + 17.0), h3(cell + 41.0)) - 0.5));
        }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += uGateColor * gateGlow * 5.0 + vec3(1.0, 0.22, 0.035) * uHeat * (0.5 + 1.6 * nB.r) * (0.5 + n3(vWorldP * 9.0 + uHeat));`)
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>
        float occ = vSurf.g; reflectedLight.indirectDiffuse *= occ; reflectedLight.indirectSpecular *= occ * occ; reflectedLight.directDiffuse *= mix(0.35, 1.0, occ); reflectedLight.directSpecular *= occ;
        #ifdef USE_CLEARCOAT
          clearcoatSpecularIndirect *= occ * (1.0 - max(bare, dust));
        #endif`)
  }
  m.customProgramCacheKey = () => 'finish4'
  return m
}

// ---- stencilled markings ----------------------------------------------------------------------
const ROWS = 6
function markings(suit: AvailableSuit) {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 768; const x = c.getContext('2d')!, H = 768 / ROWS, n = suit.markNumber.replace('No. ', '')
  x.fillStyle = suit.markColor ?? '#ece6d8'; x.textBaseline = 'middle'; x.font = '800 92px "Big Shoulders Variable", sans-serif'
  const put = (r: number, t: string) => { let s = 92; x.font = `800 ${s}px "Big Shoulders Variable", sans-serif`; while (x.measureText(t).width > 1000) x.font = `800 ${--s}px "Big Shoulders Variable", sans-serif`; x.fillText(t, 8, H * (r + 0.54)) }
  put(0, suit.suitName.toUpperCase()); put(1, `AF ${n}`); put(2, 'LIFT HERE  ▲'); put(3, 'TORQUE 40 N·m'); put(4, `FOUNDRY ${n} / 18`)
  for (let i = 0; i < 18; i++) x.fillRect(8 + i * 56, H * 5.25, i % 3 ? 14 : 34, H * 0.5)
  // rub some of the paint away
  x.globalCompositeOperation = 'destination-out'; const r = mulberry(suit.suitName.length * 31)
  for (let i = 0; i < 1500; i++) { x.globalAlpha = r() * 0.8; const s = r() ** 3 * 13; x.fillRect(r() * 1024, r() * 768, s * (1 + r() * 3), s * 0.6) }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8
  return new THREE.MeshStandardMaterial({ map: t, transparent: true, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2, depthWrite: false })
}

export interface LiquidUniforms { uFront: { value: number }; uTime: { value: number }; uEdge: { value: THREE.Color } }
/** Adds a climbing, wobbling front below which the skin exists. */
function liquefy(m: THREE.Material, u: LiquidUniforms, lit: boolean) {
  const base = m.onBeforeCompile
  m.onBeforeCompile = (s, r) => {
    base.call(m, s, r); Object.assign(s.uniforms, u)
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vObj; uniform float uFront, uTime;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vObj = position; float near = exp(-pow((position.y - uFront) / 0.09, 2.0));
        transformed += normal * near * (0.012 + 0.008 * sin(position.x * 38.0 + uTime * 5.0) * sin(position.z * 34.0 - uTime * 4.0 + position.y * 22.0));`)
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vObj; uniform float uFront, uTime; uniform vec3 uEdge;')
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
        float ang = atan(vObj.x, vObj.z);
        float edge = uFront + 0.05 * sin(ang * 3.0 + uTime * 1.3) + 0.035 * sin(ang * 7.0 - uTime * 1.9 + vObj.x * 9.0) + 0.02 * sin(vObj.x * 60.0 + uTime);
        if (vObj.y > edge) discard;`)
    if (lit) s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += uEdge * 1.6 * smoothstep(0.02, 0.0, edge - vObj.y);')
  }
  m.customProgramCacheKey = () => (lit ? 'liquid' : 'liquid-depth')
  return m
}

export interface ArmourMaterials { get(slot: Slot, eye?: boolean): THREE.Material; core: THREE.MeshStandardMaterial; eyes: THREE.MeshStandardMaterial; coreMax: number; eyeMax: number; liquid?: LiquidUniforms; liquidDepth?: THREE.Material }
const glow = (c: string, i: number) => new THREE.MeshStandardMaterial({ color: '#0c0c0d', emissive: c, emissiveIntensity: i, roughness: 0.3 })

/** skin, clothes and hair of the person inside; one set, shared by every suit */
let person: Promise<Record<string, THREE.Material>> | undefined
export const personMaterials = () => (person ??= (async (): Promise<Record<string, THREE.Material>> => {
  const loader = new THREE.TextureLoader(), map = async (name: string, colour = true) => { const t = await loader.loadAsync(`${import.meta.env.BASE_URL}models/wearer-${name}.webp`); if (colour) t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t }
  const [body, bodyN, head, headN, shine, hair] = await Promise.all([map('body'), map('body-normal', false), map('head'), map('head-normal', false), map('head-shine'), map('hair')])
  return {
    body: new THREE.MeshPhysicalMaterial({ map: body, normalMap: bodyN, roughness: 0.82, specularIntensity: 0.55 }),
    head: new THREE.MeshPhysicalMaterial({ map: head, normalMap: headN, roughness: 0.48, specularColorMap: shine }),
    hair: new THREE.MeshPhysicalMaterial({ map: hair, color: new THREE.Color(1.7, 1.55, 1.45), alphaTest: 0.35, side: THREE.DoubleSide, roughness: 0.7, specularIntensity: 0.12 }),
  }
})().catch(e => { person = undefined; throw e }))
export const bodyMaterial = () => finish({ color: '#1d1f22', metalness: 0, roughness: 0.86, grain: [40, 40], bump: 0.45, mottle: 0.06, grime: 0 })
export const clayMaterial = () => finish({ color: '#8f8b84', metalness: 0, roughness: 0.9 })

export function armourMaterials(suit: AvailableSuit): ArmourMaterials {
  const cache = new Map<Slot, THREE.Material>()
  const core = glow(suit.powerCore.color, suit.powerCore.intensity), eyes = glow(suit.helmet.eyeColor, suit.helmet.eyeIntensity)
  let liquid: LiquidUniforms | undefined, liquidDepth: THREE.Material | undefined
  if ((suit.assemblySequence as string) === 'liquid') {
    liquid = { uFront: { value: 9 }, uTime: { value: 0 }, uEdge: { value: new THREE.Color(suit.powerCore.color) } }
    const skin = finish(suit.armourMaterials.primary); skin.normalScale.set(0.05, 0.05); skin.envMapIntensity = 1.5
    cache.set('primary', liquefy(skin, liquid, true))
    liquidDepth = liquefy(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }), liquid, false)
  }
  return {
    core, eyes, coreMax: suit.powerCore.intensity, eyeMax: suit.helmet.eyeIntensity, liquid, liquidDepth,
    get(slot, eye) {
      if (slot === 'glow') return eye ? eyes : core
      if (!cache.has(slot)) cache.set(slot, slot === 'body' ? bodyMaterial() : slot === 'decal' ? markings(suit) : finish(suit.armourMaterials[slot]))
      return cache.get(slot)!
    },
  }
}
