import { solveCuboidShort } from './solve-cuboid.js';
import { warmOptimal } from './cuboid-optimal.js';
self.onmessage = (e) => {
  const { id, state, warm } = e.data;
  if (warm) { warmOptimal(); return; }
  try { self.postMessage({ id, ...solveCuboidShort(state, 15000) }); } catch (_) { self.postMessage({ id, error: true }); }
};
