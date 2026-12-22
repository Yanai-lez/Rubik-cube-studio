// solve-big.js — the reduction solver for big cubes (5×5 and 6×6, and up to 21×21 in principle).
// Its algorithm and step logic come from hero-999-dev/rubik-cube-solver (MIT, see
// src/vendor/big/LICENSE-rubik-cube-solver). The vendored files in src/vendor/big/ are
// that project's cube model, 3×3 finish and big-cube guide, unchanged except for import paths.
import { guideBig } from './vendor/big/guidebig.js';
import { puzzle } from './nxn.js';

// Our facelet colour numbers, in COLOR_NAMES order (white, red, green, yellow, orange, blue),
// to the letters the vendored model uses.
const LETTERS = ['W', 'R', 'G', 'Y', 'O', 'B'];

const LABELS = {
  'big.notation': 'Learn the turns',
  'big.c1': 'Centres: white',
  'big.c2': 'Centres: yellow',
  'big.sides': 'Side centres',
  'big.last': 'Last centres',
  'big.edges': 'Pair the edges',
  'big.edges2': 'Pair the last edges',
  'big.edges2odd': 'Pair the last edges',
  'big.as3': 'Finish as a 3×3',
  'big.as3odd': 'Finish as a 3×3',
  'big.oll': 'Parity: flip one edge',
  'big.pll': 'Parity: swap two edges',
  'cube3.ycross': 'Yellow cross',
  'cube3.cross': 'White cross',
  'cube3.centres': 'Centres',
};

/** Solve a big cube given our facelets (face-major U R F D L B, row-major, values 0..5). */
export function solveBig(n, facelets) {
  const P = puzzle(n);
  const model = {
    n,
    facelets: () => Array.from(facelets, (v) => LETTERS[v].charCodeAt(0)).map((c) => String.fromCharCode(c)),
  };
  const res = guideBig(model);
  if (!res.ok) return { ok: false, error: 'The solver could not finish this state.' };
  const stages = res.steps.map((s) => ({
    id: s.step,
    label: LABELS[s.step] || s.step,
    moves: s.parts.flatMap((p) => p.moves).map((m) => (/^[xyz]/.test(m) ? m : canon(m, P, n))),
  }));
  return { ok: true, stages, moves: stages.flatMap((s) => s.moves) };
}

const OPPOSITE = { U: 'D', D: 'U', R: 'L', L: 'R', F: 'B', B: 'F' };
const invertSuffix = (x) => (x === '' ? "'" : x === "'" ? '' : x);
/**
 * A move name our model does not have (the far half of a big cube's single layers) is the same
 * slice as the layer counted from the opposite face, turned the other way.
 */
export function canon(m, P, n) {
  if (P.MOVES[m]) return m;
  const t = /^(\d+)([URFDLB])(2|')?$/.exec(m);
  if (!t) throw new Error('unknown move ' + m);
  const k2 = n - +t[1] + 1;
  const alt = k2 + OPPOSITE[t[2]] + invertSuffix(t[3] || '');
  if (!P.MOVES[alt]) throw new Error('no move for ' + m);
  return alt;
}
