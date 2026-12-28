// Takes triangles out of one plate at a time, away from the game's own thread (see lighter.js).
import { MeshoptSimplifier } from 'three/addons/libs/meshopt_simplifier.module.js';

const OFF = 0.0025; // metres its surface may be off
const TURN = 1.5;   // and how much a change in the way it faces counts: polished metal shows the least of it

onmessage = async ({ data: { id, index, position, normal, scale } }) => {
  let fewer = null;
  try {
    await MeshoptSimplifier.ready;
    const w = TURN / scale;
    [fewer] = MeshoptSimplifier.simplifyWithAttributes(index, position, 3, normal, 3, [w, w, w], null, 0, OFF / scale, ['ErrorAbsolute', 'Permissive']);
  } catch { /* then it stays as it is */ }
  postMessage({ id, fewer }, fewer ? [fewer.buffer] : []);
};
