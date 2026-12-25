// Builds people's bodies off the main thread, one at a time, so that the game neither takes longer
// to load nor stops while it happens.
import { buildBody } from './humanShape.js';

self.onmessage = ({ data: { name, keys } }) => {
  const levels = buildBody(name, keys);
  const buffers = Object.values(levels).flatMap((level) => Object.values(level).map((array) => array.buffer));
  self.postMessage({ name, levels }, buffers);
};
