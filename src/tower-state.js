// tower-state.js — the 2×2×4 as the player holds it: standing tall, and how a painted one is solved.
// The model (cuboid.js) has its long side along z; on screen it stands upright, so model z is "up".
import { STICKERS, MOVES, solvedState, applyAll, isSolved } from './cuboid.js';

/** Model coordinates → as held: a quarter turn about x. */
export const held = ([x, y, z]) => [x, z, -y];

/** Faces as held, with the directions "right" and "up" when looking straight at each. */
export const FACES = [
  { id: 'top', name: 'למעלה', n: [0, 1, 0], right: [1, 0, 0], up: [0, 0, -1], cols: 2, rows: 2 },
  { id: 'left', name: 'שמאל', n: [-1, 0, 0], right: [0, 0, 1], up: [0, 1, 0], cols: 2, rows: 4 },
  { id: 'front', name: 'קדימה', n: [0, 0, 1], right: [1, 0, 0], up: [0, 1, 0], cols: 2, rows: 4 },
  { id: 'right', name: 'ימין', n: [1, 0, 0], right: [0, 0, -1], up: [0, 1, 0], cols: 2, rows: 4 },
  { id: 'back', name: 'אחורה', n: [0, 0, -1], right: [-1, 0, 0], up: [0, 1, 0], cols: 2, rows: 4 },
  { id: 'bottom', name: 'למטה', n: [0, -1, 0], right: [1, 0, 0], up: [0, 0, 1], cols: 2, rows: 2 },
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
    U: 'השכבה העליונה', D: 'השכבה התחתונה', Uw: 'שתי השכבות העליונות', Dw: 'שתי השכבות התחתונות',
    R: 'כל הצד הימני', L: 'כל הצד השמאלי', F: 'כל הצד הקדמי', B: 'כל הצד האחורי',
  }[base];
  if (name.endsWith('2')) return `${what}: חצי סיבוב`;
  const from = base[0] === 'U' ? 'מלמעלה' : 'מלמטה';
  return `${what}: רבע סיבוב ${name.endsWith("'") ? 'נגד' : 'עם'} כיוון השעון, במבט ${from}`;
}

const OPP = (c) => (c + 3) % 6;
export const COLOR_HE = ['לבן', 'אדום', 'ירוק', 'צהוב', 'כתום', 'כחול'];

/**
 * Recolour a painted tower so that the solver's solved position matches it, whatever way round the
 * player holds it. The back-bottom-left end piece is taken as already home.
 * Returns { state } or { error } (Hebrew).
 */
export function normalize(colors) {
  if (colors.some((c) => c < 0 || c > 5)) return { error: `יש עדיין ${colors.filter((c) => c < 0 || c > 5).length} משבצות ריקות.` };
  const ends = [...GRID.top.flat(), ...GRID.bottom.flat()];
  const endSet = [...new Set(ends.map((i) => colors[i]))];
  if (endSet.length !== 2 || OPP(endSet[0]) !== endSet[1]) {
    return { error: 'בקצה העליון ובקצה התחתון צריכים להופיע בדיוק שני צבעים נגדיים (למשל ירוק וכחול).' };
  }
  const count = [0, 0, 0, 0, 0, 0];
  colors.forEach((c) => count[c]++);
  const wrong = count.map((n, c) => [c, n, endSet.includes(c) ? 4 : 8]).filter(([, n, want]) => n !== want);
  if (wrong.length) return { error: 'מספר המשבצות לא נכון: ' + wrong.map(([c, n, want]) => `${COLOR_HE[c]} ${n} במקום ${want}`).join(', ') + '.' };
  // reference piece: the model's (x,y,z) = (-1,-1,-3) corner, mirror sign -1
  const at = (axis) => STICKERS.findIndex((s) => s.p.join() === '-1,-1,-3' && s.n[axis] !== 0);
  const [b, d, l] = [colors[at(2)], colors[at(1)], colors[at(0)]];
  if (new Set([b, d, l, OPP(b), OPP(d), OPP(l)]).size !== 6) return { error: 'פינה אחת מכילה צבעים שלא יכולים להיות ביחד. בדקו את הצביעה.' };
  const map = [];
  map[d] = 3; map[OPP(d)] = 0; map[l] = 4; map[OPP(l)] = 1; map[b] = 5; map[OPP(b)] = 2;
  return { state: colors.map((c) => map[c]) };
}

export { MOVES, solvedState, applyAll, isSolved };
