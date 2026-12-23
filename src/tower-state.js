// tower-state.js — the 2×2×4 as the player holds it: standing tall, and how a painted one is solved.
// The model (cuboid.js) has its long side along z; on screen it stands upright, so model z is "up".
import { STICKERS, MOVES, solvedState, applyAll, isSolved } from './cuboid.js';

/** Model coordinates → as held: a quarter turn about x. */
export const held = ([x, y, z]) => [x, z, -y];

/** Faces as held, with the directions "right" and "up" when looking straight at each. */
export const FACES = [
  { id: 'top', name: 'Top face', n: [0, 1, 0], right: [1, 0, 0], up: [0, 0, -1], cols: 2, rows: 2 },
  { id: 'left', name: 'Left face', n: [-1, 0, 0], right: [0, 0, 1], up: [0, 1, 0], cols: 2, rows: 4 },
  { id: 'front', name: 'Front face', n: [0, 0, 1], right: [1, 0, 0], up: [0, 1, 0], cols: 2, rows: 4 },
  { id: 'right', name: 'Right face', n: [1, 0, 0], right: [0, 0, -1], up: [0, 1, 0], cols: 2, rows: 4 },
  { id: 'back', name: 'Back face', n: [0, 0, -1], right: [-1, 0, 0], up: [0, 1, 0], cols: 2, rows: 4 },
  { id: 'bottom', name: 'Bottom face', n: [0, -1, 0], right: [1, 0, 0], up: [0, 0, 1], cols: 2, rows: 2 },
];

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** GRID[faceId][row][col] = sticker index, row 0 at the top, col 0 at the left. */
export const GRID = {};
for (const f of FACES) {
  const list = STICKERS.map((s, i) => ({ i, p: held(s.p), n: held(s.n) })).filter((s) => dot(s.n, f.n) === 1);
  list.sort((a, b) => dot(b.p, f.up) - dot(a.p, f.up) || dot(a.p, f.right) - dot(b.p, f.right));
  GRID[f.id] = Array.from({ length: f.rows }, (_, r) => list.slice(r * f.cols, (r + 1) * f.cols).map((s) => s.i));
}

/** Player-facing names of the model's moves (same clockwise sense, seen from the held face). */
const NAME = { F: 'U', B: 'D', Fw: 'Uw', Bw: 'Dw', R: 'R', L: 'L', U: 'B', D: 'F' };
export const heldName = (m) => m.replace(/^(Fw|Bw|F|B|R|L|U|D)/, (b) => NAME[b]);

export function describe(m) {
  const name = heldName(m);
  const base = name.replace(/['2]$/, '');
  const what = {
    U: 'the top layer', D: 'the bottom layer', Uw: 'the two top layers', Dw: 'the two bottom layers',
    R: 'the whole right side', L: 'the whole left side', F: 'the whole front side', B: 'the whole back side',
  }[base];
  if (name.endsWith('2')) return `Turn ${what} a half turn.`;
  const from = base[0] === 'U' ? 'above' : 'below';
  return `Turn ${what} a quarter turn ${name.endsWith("'") ? 'counterclockwise' : 'clockwise'}, seen from ${from}.`;
}

const OPP = (c) => (c + 3) % 6;
export const COLOR_NAMES = ['White', 'Red', 'Green', 'Yellow', 'Orange', 'Blue'];

/**
 * Recolour a painted tower so that the solver's solved position matches it, whatever way round the
 * player holds it. The back-bottom-left end piece is taken as already home.
 * Returns { state } or { error } (English; the page translates it).
 */
export function normalize(colors) {
  if (colors.some((c) => c < 0 || c > 5)) return { error: `${colors.filter((c) => c < 0 || c > 5).length} squares are still empty.` };
  const ends = [...GRID.top.flat(), ...GRID.bottom.flat()];
  const endSet = [...new Set(ends.map((i) => colors[i]))];
  if (endSet.length !== 2) {
    return { error: 'The top and bottom ends must show exactly two opposite colors (for example green and blue).' };
  }
  // Opposite pairs come from the painting itself: real towers use different schemes.
  const opp = { [endSet[0]]: endSet[1], [endSet[1]]: endSet[0] };
  const byPiece = new Map();
  STICKERS.forEach((st, i) => { const k = st.p.join(); byPiece.set(k, [...(byPiece.get(k) || []), colors[i]]); });
  for (let c = 0; c < 6; c++) {
    if (opp[c] != null) continue;
    const together = new Set([...byPiece.values()].filter((v) => v.includes(c)).flat());
    const cand = [0, 1, 2, 3, 4, 5].filter((x) => x !== c && !together.has(x) && opp[x] == null);
    if (cand.length === 1) { opp[c] = cand[0]; opp[cand[0]] = c; }
  }
  const OPPP = (c) => (opp[c] != null ? opp[c] : OPP(c));
  const count = [0, 0, 0, 0, 0, 0];
  colors.forEach((c) => count[c]++);
  const wrong = count.map((n, c) => [c, n, endSet.includes(c) ? 4 : 8]).filter(([, n, want]) => n !== want);
  if (wrong.length) return { error: 'Wrong number of squares: ' + wrong.map(([c, n, want]) => `${COLOR_NAMES[c]} ${n} instead of ${want}`).join(', ') + '.' };
  // reference piece: the model's (x,y,z) = (-1,-1,-3) corner, mirror sign -1
  const at = (axis) => STICKERS.findIndex((s) => s.p.join() === '-1,-1,-3' && s.n[axis] !== 0);
  const [b, d, l] = [colors[at(2)], colors[at(1)], colors[at(0)]];
  if (new Set([b, d, l, OPPP(b), OPPP(d), OPPP(l)]).size !== 6) return { error: 'One corner has colors that cannot be together. Check the painting.' };
  const map = [];
  map[d] = 3; map[OPPP(d)] = 0; map[l] = 4; map[OPPP(l)] = 1; map[b] = 5; map[OPPP(b)] = 2;
  return { state: colors.map((c) => map[c]) };
}

export { MOVES, solvedState, applyAll, isSolved };
