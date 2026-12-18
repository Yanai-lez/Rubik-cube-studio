// arrows.js — where to draw "turn this layer this way" arrows for a move, face by face.
// Coordinates are face-local, in cubie units from the face centre: x to the right and y up,
// as you see the face from the front (sides with U on top, U with B on top, D with F on top).
// The 3D view and the camera overlay both draw from this one description.

import { faceFrame } from './vision.js';

const NORMALS = [[0, 1, 0], [1, 0, 0], [0, 0, 1], [0, -1, 0], [-1, 0, 0], [0, 0, -1]];
const AXES = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/**
 * Arrows for one move.
 * Each item is { face, kind: 'line', at: [x, y], dir: [dx, dy] } (a straight arrow through `at` along `dir`,
 * the length of the face) or { face, kind: 'arc', ccw } (a round arrow on a face that turns as a whole).
 * double: true marks a half turn.
 */
export function arrowsFor(P, move) {
  const H = (P.N - 1) / 2, out = [];
  const s = Math.sign(move.turns), double = Math.abs(move.turns) === 2;
  const a = AXES[move.axis];
  // a whole-cube turn gets one arrow through the middle of each side, not one per layer
  const layers = move.isRotation ? [0] : move.layers;
  for (let face = 0; face < 6; face++) {
    const n = NORMALS[face], { right, up } = faceFrame(face), along = dot(n, a);
    if (along !== 0) {
      // this face is perpendicular to the axis: it turns round if its own layer is one of those turning
      if (move.isRotation || move.layers.some((l) => Math.abs(l - along * H) < 1e-6)) out.push({ face, kind: 'arc', ccw: s * along > 0, double });
      continue;
    }
    // stickers on this face move along v = s (a × n); each turning layer crosses it as a straight strip
    const v = cross(a, n).map((x) => x * s);
    const dir = [dot(v, right), dot(v, up)];
    const off = [dot(a, right), dot(a, up)];
    for (const l of layers) out.push({ face, kind: 'line', at: [off[0] * l, off[1] * l], dir, double });
  }
  return out;
}
