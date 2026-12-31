import * as THREE from 'three';

// The flame of a thruster: a lathed plume along -Y, one unit of its own length long, that is drawn out by
// scaling it. Its shape, its flicker and the bright knots near the nozzle are worked out on the graphics card.

const PROFILE = [[0.7, 0], [1, 0.07], [1.06, 0.18], [0.92, 0.36], [0.64, 0.6], [0.32, 0.82], [0.02, 1]];

export function plume(radius, length) {
  const g = new THREE.LatheGeometry(PROFILE.map(([r, t]) => new THREE.Vector2(r * radius, -t * length)), 12);
  const p = g.attributes.position, along = new Float32Array(p.count);
  for (let i = 0; i < p.count; i++) along[i] = -p.getY(i) / length;
  g.setAttribute('along', new THREE.BufferAttribute(along, 1));
  return g;
}

/** `hot`: the white heart of the flame; without it the coloured mantle round it. Its `opacity` is how hard it burns. */
export function flameMaterial(color, hot) {
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: hot ? THREE.FrontSide : THREE.DoubleSide, blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uColor: { value: color }, uPower: { value: 1 } },
    vertexShader: /* glsl */`
      attribute float along;
      uniform float uTime;
      varying float vAlong; varying vec3 vFace, vTo;
      void main() {
        vAlong = along;
        // each nozzle flutters for itself, and the tip most
        float own = modelMatrix[3].x * 3.1 + modelMatrix[3].y * 1.7;
        vec3 p = position;
        p.xz *= 1.0 + 0.16 * along * sin(uTime * 47.0 + along * 9.0 + own);
        p.xz += 0.035 * along * along * vec2(sin(uTime * 31.0 + own), cos(uTime * 37.0 + own));
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        vFace = normalMatrix * normal; vTo = -mv.xyz;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 uColor; uniform float uTime, uPower;
      varying float vAlong; varying vec3 vFace, vTo;
      void main() {
        float facing = abs(dot(normalize(vFace), normalize(vTo)));
        float left = 1.0 - vAlong;
        float knots = 0.5 + 0.5 * cos(vAlong * 34.0 - uTime * 9.0); // shock diamonds, standing in the jet
        float a = pow(facing, ${hot ? '1.3' : '1.8'}) * pow(left, ${hot ? '1.9' : '1.35'}) * uPower;
        a *= 1.0 + ${hot ? '0.9' : '0.35'} * knots * smoothstep(0.75, 0.05, vAlong);
        a *= 0.9 + 0.1 * sin(vAlong * 24.0 + uTime * 70.0);
        // white at the nozzle, his blue along it, a deep blue where it dies
        vec3 c = ${hot ? 'mix(uColor, vec3(1.05, 1.3, 1.5), smoothstep(0.55, 0.05, vAlong))' : 'mix(uColor * vec3(0.4, 0.55, 1.0), uColor, smoothstep(0.95, 0.25, vAlong))'};
        gl_FragColor = vec4(c, min(a, 1.0));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  return m;
}
