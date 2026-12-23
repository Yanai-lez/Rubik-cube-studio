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
  const H = (P.dims || [P.N, P.N, P.N]).map((d) => (d - 1) / 2), out = [];
  const s = Math.sign(move.turns), double = Math.abs(move.turns) === 2;
  const a = AXES[move.axis];
  // a whole-cube turn gets one arrow through the middle of each side, not one per layer
  const layers = move.isRotation ? [0] : move.layers;
  for (let face = 0; face < 6; face++) {
    const n = NORMALS[face], { right, up } = faceFrame(face), along = dot(n, a);
    if (along !== 0) {
      // this face is perpendicular to the axis: it turns round if its own layer is one of those turning
      if (move.isRotation || move.layers.some((l) => Math.abs(l - along * H[move.axis]) < 1e-6)) out.push({ face, kind: 'arc', ccw: s * along > 0, double });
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

const singleCache = new WeakMap();
function singlesFor(P) {
  let t = singleCache.get(P);
  if (!t) {
    t = [{}, {}, {}];
    for (const m of Object.values(P.MOVES)) {
      if (m.layers.length === 1 && Math.abs(m.turns) === 1) t[m.axis][m.layers[0] + ',' + m.turns] = m.name;
    }
    singleCache.set(P, t);
  }
  return t;
}

function findExactMove(P, axis, layers, dir, steps) {
  const key = layers.slice().sort((a, b) => a - b).join(',');
  for (const m of Object.values(P.MOVES)) {
    if (m.axis !== axis || m.layers.length !== layers.length) continue;
    if (steps === 1 ? m.turns !== dir : Math.abs(m.turns) !== 2) continue;
    if (m.layers.slice().sort((a, b) => a - b).join(',') !== key) continue;
    if (steps === 2 && Math.sign(m.turns) !== dir) return { ...m, turns: dir * 2 };
    return m;
  }
  return null;
}

/**
 * If `current` is a valid partial execution of move `name` starting from `here`,
 * returns `{ move, badge, totalRem, left }` describing the remaining turn to finish `name`
 * (e.g. R2 after R -> `{ move: R, badge: '1' }`, x2 after x -> `{ move: x, badge: '1' }`).
 * Returns null if `current` is not partway through `name`.
 */
export function partWayTurn(P, here, current, name) {
  const m = P.MOVES[name];
  if (!m) return null;
  const SINGLE = singlesFor(P);
  const steps = m.amount === 2 ? 2 : 1;
  const pref = Math.sign(m.turns) || 1;
  const dirs = m.amount === 2 ? [pref, -pref] : [pref];
  for (const dir of dirs) {
    let combos = [[]];
    for (let j = 0; j < m.layers.length; j++) {
      combos = combos.flatMap((c) => Array.from({ length: steps + 1 }, (_, k) => [...c, k]));
    }
    for (const c of combos) {
      if (c.every((k) => k === 0) || c.every((k) => k === steps)) continue;
      let f = here, ok = true;
      for (let j = 0; j < c.length; j++) {
        const sName = SINGLE[m.axis][m.layers[j] + ',' + dir];
        if (!sName) { ok = false; break; }
        for (let t = 0; t < c[j]; t++) f = P.apply(f, sName);
      }
      if (!ok || !P.equal(current, f)) continue;

      const rem = [];
      for (let j = 0; j < m.layers.length; j++) {
        const left = steps - c[j];
        if (left > 0) rem.push({ layer: m.layers[j], left, started: c[j] > 0 });
      }
      const totalRem = rem.reduce((s, r) => s + r.left, 0);
      const allSameLeft = rem.every((r) => r.left === rem[0].left);
      if (allSameLeft) {
        const left = rem[0].left;
        const exact = findExactMove(P, m.axis, rem.map((r) => r.layer), dir, left);
        if (exact) {
          const badge = left === 2 ? '2' : (m.amount === 2 ? '1' : null);
          return { move: exact, badge, totalRem, left };
        }
      }

      const pick = rem.find((r) => r.started) || rem[0];
      const one = P.MOVES[SINGLE[m.axis][pick.layer + ',' + dir]];
      let move = one;
      if (pick.left === 2) {
        const dbl = P.MOVES[one.base + '2'];
        move = dbl ? (Math.sign(dbl.turns) === dir ? dbl : { ...dbl, turns: dir * 2 }) : one;
      }
      const badge = pick.left === 2 ? '2' : (m.amount === 2 ? '1' : null);
      return { move, badge, totalRem, left: pick.left };
    }
  }
  return null;
}
