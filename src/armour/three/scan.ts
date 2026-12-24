import * as THREE from 'three'

export type PinId = 'helmet' | 'core' | 'gauntlet' | 'boots'
/** measured from the model itself, never typed in by hand */
export interface Stats { parts: number; triangles: number; /** metres, as worn */ height: number; /** height and half width on the stand */ top: number; half: number; /** how high each part sits, in metres */ levels: number[]; pins: Record<PinId, { at: THREE.Vector3; parts: number }> }

/** Shared between the 3D stand and the overlay, which redraws outside React. */
export const scan = {
  /** 0 unscanned, 1 finished metal */
  p: 0,
  /** where the visitor is holding the scan line, or null to let it run */
  held: null as number | null,
  /** height of the scan line on the stand */
  y: 9, moving: false,
  /** being turned, or facing away: the part labels only make sense from the front */
  turned: false,
  /** screen positions in px, and how squarely each point faces the viewer (-1 to 1) */
  pins: {} as Partial<Record<PinId, { x: number; y: number; facing: number }>>, top: 0, floor: 0, half: 0, centre: 0,
  draw: null as (() => void) | null,
}

/** What an unscanned suit looks like: slices of its height, like a body scan, with a lit edge. Solid, so it never turns into a wire tangle. */
export function hologram(color: THREE.Color) {
  return new THREE.ShaderMaterial({
    uniforms: { tone: { value: color }, line: { value: 9 }, power: { value: 1 }, dim: { value: 1 } },
    vertexShader: 'varying vec3 w, n, v; void main(){ vec4 q = modelMatrix * vec4(position, 1.); w = q.xyz; n = normalize(mat3(modelMatrix) * normal); v = cameraPosition - q.xyz; gl_Position = projectionMatrix * viewMatrix * q; }',
    fragmentShader: `uniform vec3 tone; uniform float line, power, dim; varying vec3 w, n, v;
      float slices(float h, float width){ float f = fwidth(h), d = abs(fract(h) - .5); return (1. - smoothstep(width * f, (width + 1.) * f, .5 - d)) * (1. - smoothstep(.22, .6, f)); }
      void main(){
        if (w.y > line) discard;
        vec3 N = normalize(n); float face = clamp(dot(N, normalize(v)), 0., 1.), edge = pow(1. - face, 2.4);
        float fine = slices(w.y * 62., .5), coarse = slices(w.y * 10., .9), sheen = .05 + .09 * clamp(N.y * .5 + .5, 0., 1.) + .05 * clamp(N.x, 0., 1.);
        float near = exp(-(line - w.y) * 26.);
        vec3 c = tone * (sheen + edge * .55 + fine * .3 + coarse * .55) * power + tone * near * 2.2;
        gl_FragColor = vec4(c * dim, 1.);
      }`,
  })
}
/** the sheet of light at the scan line */
export const sheet = (color: THREE.Color) => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { tone: { value: color }, power: { value: 0 } },
  vertexShader: 'varying vec2 u; void main(){ u = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
  fragmentShader: 'uniform vec3 tone; uniform float power; varying vec2 u; void main(){ float r = length(u), f = fwidth(r); float rim = 1. - smoothstep(0., 2.5 * f, abs(r - .97)); gl_FragColor = vec4(tone * power * (rim * 1.6 + .1 * smoothstep(1., .3, r) * step(r, .97)), 1.); }',
})
/** measuring floor: rings every 25 cm and a protractor round the stand */
export const survey = (color: THREE.Color) => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { tone: { value: color }, turn: { value: 0 } },
  vertexShader: 'varying vec2 p; void main(){ p = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
  fragmentShader: `uniform vec3 tone; uniform float turn; varying vec2 p;
    float ln(float d, float px){ return 1. - smoothstep(px * .5, px * .5 + 1., d / max(fwidth(d), 1e-5)); }
    void main(){ float r = length(p), a = atan(p.y, p.x) + turn, deg = a * 57.29578;
      float rings = 1. - smoothstep(.0, 1.6, abs(fract(r * 4. - .5) - .5) / fwidth(r * 4.)); rings *= step(.7, r);
      float t10 = abs(fract(deg / 10. - .5) - .5) * 10. * r * .01745, t2 = abs(fract(deg / 2. - .5) - .5) * 2. * r * .01745, w = fwidth(r);
      float ticks = (1. - smoothstep(.4, 1.4, t2 / w)) * step(.6, r) * step(r, .635) + (1. - smoothstep(.7, 1.7, t10 / w)) * step(.6, r) * step(r, .68);
      gl_FragColor = vec4(tone * (rings * .16 + ticks * .8) * smoothstep(3.4, .7, r), 1.); }`,
})
/** the suit's name, set huge on the wall behind it */
export async function nameplate(text: string) {
  const css = getComputedStyle(document.documentElement), face = css.getPropertyValue('--display').trim(), weight = css.getPropertyValue('--display-weight').trim(), stretch = css.getPropertyValue('--display-stretch').trim() || '100%'
  await document.fonts.load(`${weight} 200px ${face}`).catch(() => {})
  const c = document.createElement('canvas'), x = c.getContext('2d')!; c.width = 2048; c.height = 512
  const set = (px: number) => { x.font = `${weight} ${px}px ${face}`; (x as unknown as { fontStretch: string }).fontStretch = parseFloat(stretch) > 112 ? 'expanded' : parseFloat(stretch) > 104 ? 'semi-expanded' : 'normal' }
  set(400); set(Math.min(460, (400 * 1960) / x.measureText(text).width)); x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = '#fff'; x.fillText(text, 1024, 268)
  const t = new THREE.CanvasTexture(c); t.anisotropy = 8; return t
}
