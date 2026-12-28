import * as THREE from 'three';

// What the street lamps do after dark. There are thousands, far too many to be lights of their own,
// so one light stands for all: a map of the ground round the camera holds how brightly the lamps
// near each spot shine on it and from which way, and every lit material reads it as it would a
// spotlight's picture. Roads, walls, cars, people and the suit are all lit by it, up to the height
// of the lamps. On top of that each lamp has a halo, which is what is seen of those far off.

const SIZE = 960, TEXELS = 1024; // metres the map covers, and how finely
const STEP = 48;                 // it is drawn again when the camera has come this far
const REACH = 23;                // how far from its foot a lamp lights the ground
const HIGH = 7.8;                // how high they hang
const COLOR = 0xffbe78, POWER = 12;

// three.js multiplies a spotlight by its map; here the map says where the light comes from as well.
// xy: that way in metres, times the brightness; z: brightness on the ground. The coordinate's z is the height.
THREE.ShaderChunk.lights_fragment_begin = THREE.ShaderChunk.lights_fragment_begin.replace(
  'directLight.color = inSpotLightMap ? directLight.color * spotColor.rgb : directLight.color;', /* glsl */`
  {
    vec2 lampEdge = abs(spotLightCoord.xy * 2.0 - 1.0);
    float lampSum = spotColor.z * (1.0 - smoothstep(0.86, 0.98, max(lampEdge.x, lampEdge.y)));
    vec2 lampWay = spotColor.xy / max(spotColor.z, 1e-4);
    float lampUp = ${HIGH.toFixed(1)} - max(spotLightCoord.z, 0.0), lampFar = dot(lampWay, lampWay);
    lampSum *= min((lampFar + ${(HIGH * HIGH).toFixed(1)}) / (lampFar + lampUp * lampUp + 1.0), 3.0) * (1.0 - smoothstep(6.8, 9.2, spotLightCoord.z));
    directLight.color *= lampSum;
    directLight.direction = normalize((viewMatrix * vec4(lampWay.x, max(lampUp, 0.4), lampWay.y, 0.0)).xyz);
    directLight.visible = lampSum * spotLight.color.r > 0.0;
  }`)
  // and nothing is worked out where none reaches, nor by day
  .replace(/(#if \( NUM_SPOT_LIGHTS > 0 \) && defined\( RE_Direct \)[\s\S]*?)(RE_Direct\( directLight)/, '$1if ( directLight.visible ) $2');

export class StreetLights {
  constructor(scene) {
    this.lists = new Map(); // name -> [[x, y, z], ...], y being the lamp's own height
    this.on = false;
    this.stale = true;
    this.at = new THREE.Vector2(1e9, 0);
    this.target = new THREE.WebGLRenderTarget(TEXELS, TEXELS, { type: THREE.HalfFloatType, depthBuffer: false });

    const light = this.light = new THREE.SpotLight(COLOR, POWER, 0, 1.2, 0, 0);
    light.position.set(0, 1e5, 0); light.target.position.set(0, 0, 0); // over everything: the map decides the rest
    light.map = this.target.texture;
    light.shadow.updateMatrices = () => { // from above, height left as it is
      const { x, y } = this.at, s = 1 / SIZE;
      light.shadow.matrix.set(s, 0, 0, 0.5 - x * s, 0, 0, s, 0.5 - y * s, 0, 1, 0, 0, 0, 0, 0, 1);
    };
    light.intensity = 0; // never taken out: every material would have to be compiled afresh, a minute's wait
    scene.add(light, light.target);

    // the map's drawing: a square for each lamp, added together
    this.spots = new THREE.InstancedBufferGeometry();
    this.spots.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    this.spots.setIndex([0, 1, 2, 0, 2, 3]);
    this.mapper = new THREE.ShaderMaterial({
      uniforms: { uAt: { value: this.at } },
      vertexShader: `attribute vec3 lamp; uniform vec2 uAt; varying vec2 vOff;
        void main() { vOff = position.xy * ${REACH.toFixed(1)}; gl_Position = vec4((lamp.xz + vOff - uAt) * ${(2 / SIZE).toFixed(8)}, 0.0, 1.0); }`,
      fragmentShader: `varying vec2 vOff;
        void main() {
          float far = dot(vOff, vOff), rim = max(1.0 - far / ${(REACH * REACH).toFixed(1)}, 0.0);
          float w = ${(HIGH * HIGH).toFixed(1)} / (far + ${(HIGH * HIGH).toFixed(1)}) * rim * rim;
          gl_FragColor = vec4(-vOff * w, w, 1.0);
        }`,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
      depthTest: false, depthWrite: false, side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(this.spots, this.mapper);
    mesh.frustumCulled = false;
    this.board = new THREE.Scene(); this.board.add(mesh);
    this.eye = new THREE.Camera();

    // the halos: display colours, laid over the picture
    this.halos = new THREE.Points(new THREE.BufferGeometry(), new THREE.ShaderMaterial({
      uniforms: { uScale: { value: 1 }, uFar: { value: 1500 }, uColor: { value: new THREE.Color(1, 0.72, 0.4) } },
      vertexShader: `uniform float uScale, uFar; varying float vLit;
        void main() {
          vec4 p = modelViewMatrix * vec4(position, 1.0);
          float far = length(p.xyz);
          p.xyz *= 1.0 - min(0.9 / far, 0.5); // in front of its own lamp's head
          gl_Position = projectionMatrix * p;
          float size = 4.4 * uScale / max(-p.z, 0.1), least = 4.5;
          gl_PointSize = clamp(size, least, 420.0);
          vLit = min(size / least + 0.45, 1.0) * (1.0 - smoothstep(uFar * 0.45, uFar, far)) * smoothstep(1.5, 5.0, far);
        }`,
      fragmentShader: `uniform vec3 uColor; varying float vLit;
        void main() {
          float r = length(gl_PointCoord - 0.5) * 2.0, soft = max(1.0 - r, 0.0);
          float core = smoothstep(0.24, 0.0, r);
          gl_FragColor = vec4(uColor * soft * soft * soft * 0.62 + vec3(1.0, 0.9, 0.7) * core * 0.75, 1.0) * vLit;
        }`,
      blending: THREE.AdditiveBlending, transparent: true, depthWrite: false,
    }));
    this.halos.frustumCulled = false;
    this.halos.renderOrder = 5;
    this.halos.visible = false;
    scene.add(this.halos);
  }

  /** Where the lamps of one part of the world hang; `list` null takes them away. */
  set(name, list) {
    if (list) this.lists.set(name, list); else this.lists.delete(name);
    this.stale = true;
  }

  /** By night they burn; by day they cost nothing. */
  setOn(on) {
    this.on = this.halos.visible = on;
    this.light.intensity = on ? POWER : 0;
    this.stale = true;
  }

  /** Before the picture is drawn. */
  update(renderer, camera) {
    if (!this.on) return;
    const eye = camera.position, size = renderer.getDrawingBufferSize(_size);
    const { uScale, uFar } = this.halos.material.uniforms;
    uScale.value = size.y * 0.5 * camera.projectionMatrix.elements[5];
    uFar.value = this.halos.parent?.fog ? Math.min(1500, this.halos.parent.fog.far) : 1500;
    if (this.stale) {
      this.stale = false;
      const all = new Float32Array([...this.lists.values()].flat(2));
      for (const [geometry, name, kind] of [[this.spots, 'lamp', THREE.InstancedBufferAttribute], [this.halos.geometry, 'position', THREE.BufferAttribute]]) {
        geometry.dispose(); // a longer list needs a buffer of its own
        geometry.setAttribute(name, new kind(all, 3));
      }
      this.spots.instanceCount = all.length / 3;
    } else if (Math.abs(eye.x - this.at.x) < STEP && Math.abs(eye.z - this.at.y) < STEP) return;
    const texel = SIZE / TEXELS; // whole texels, so that it does not swim
    this.at.set(Math.round(eye.x / texel) * texel, Math.round(eye.z / texel) * texel);
    const was = renderer.getRenderTarget(), alpha = renderer.getClearAlpha(), clear = renderer.autoClear;
    renderer.getClearColor(_color);
    renderer.setRenderTarget(this.target);
    renderer.setClearColor(0x000000, 0);
    renderer.autoClear = true;
    renderer.render(this.board, this.eye);
    renderer.setRenderTarget(was);
    renderer.setClearColor(_color, alpha);
    renderer.autoClear = clear;
  }
}
const _size = new THREE.Vector2(), _color = new THREE.Color();
