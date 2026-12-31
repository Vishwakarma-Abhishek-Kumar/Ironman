import * as THREE from 'three';

/**
 * Light that has a body. A glowing shape drawn in one flat tone looks like plastic film; this has it fade by
 * how squarely it faces the eye, which is what makes a tube of light look round and a shell look thin.
 *
 *   'core'  brightest through its middle, nothing at its outline: beams
 *   'shell' brightest at its outline, nearly clear in the middle: blast waves, the ward
 *
 * Works on a MeshBasicMaterial, whose colour and opacity go on meaning what they did. Returns it.
 */
export function bodied(material, kind, power = 2) {
  const fade = kind === 'core' ? `pow(facing, ${power.toFixed(2)})` : `(0.07 + 0.93 * pow(1.0 - facing, ${power.toFixed(2)}))`;
  material.onBeforeCompile = (s) => {
    s.vertexShader = `varying vec3 vFace, vTo;\n${s.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\nvFace = normalMatrix * normal; vTo = -mvPosition.xyz;')}`;
    s.fragmentShader = `varying vec3 vFace, vTo;\n${s.fragmentShader.replace('#include <opaque_fragment>', `float facing = abs(dot(normalize(vFace), normalize(vTo)));\ndiffuseColor.a *= ${fade};\n#include <opaque_fragment>`)}`;
  };
  material.customProgramCacheKey = () => `bodied ${kind} ${power}`;
  return material;
}
