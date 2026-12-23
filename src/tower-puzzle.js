// tower-puzzle.js — the 2×2×4 as one more puzzle of the main app: the same interface nxn.js offers,
// in "as held" coordinates (standing tall). Doubled coordinates: x and z are -1/+1, y is -3, -1, 1, 3.
import { faceFrame } from './vision.js';
import { STICKERS, FACE_NAMES, FACE_NORMALS, solvedState as modelSolved } from './cuboid.js';
import { held, normalize } from './tower-state.js';

const DIMS = [2, 4, 2];
const NORMALS = FACE_NAMES.map((f) => FACE_NORMALS[f]); // URFDLB, same order as the cubes
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const same = (a, b) => a[0] === b[0] && a[1] === b[1] && a[2] === b[2];
function rot(v, axis, q) {
  let [x, y, z] = v;
  for (let t = ((q % 4) + 4) % 4; t > 0; t--) {
    if (axis === 0) [y, z] = [-z, y];
    else if (axis === 1) [z, x] = [-x, z];
    else [x, y] = [-y, x];
  }
  return [x, y, z];
}

// ---------- facelets: face by face, row by row as each face is looked at ----------
const onSurface = STICKERS.map((s, i) => ({ model: i, p: held(s.p).map((v) => v || 0), n: held(s.n).map((v) => v || 0) }));
const FACELETS = [], FACE_START = [], FACE_SHAPE = [], MODEL_INDEX = [];
for (let f = 0; f < 6; f++) {
  const { up, right } = faceFrame(f);
  const list = onSurface.filter((s) => same(s.n, NORMALS[f]))
    .sort((a, b) => dot(b.p, up) - dot(a.p, up) || dot(a.p, right) - dot(b.p, right));
  const cols = DIMS[right.findIndex((v) => v)], rows = DIMS[up.findIndex((v) => v)];
  FACE_START.push(FACELETS.length); FACE_SHAPE.push({ rows, cols });
  list.forEach((s, k) => { MODEL_INDEX.push(s.model); FACELETS.push({ p: s.p, n: NORMALS[f], face: f, r: (k / cols) | 0, c: k % cols }); });
}
const SIZE = FACELETS.length;
const faceletAt = (p, face) => FACELETS.findIndex((x) => x.face === face && same(x.p, p));
const faceletAtView = (c, face) => faceletAt(c.map((v) => Math.round(v * 2)), face);

// ---------- moves ----------
const MOVES = {};
function add(name, base, amount, axis, coords, q) {
  const dest = new Uint16Array(SIZE);
  FACELETS.forEach((fl, i) => {
    dest[i] = coords.includes(fl.p[axis]) ? faceletAt(rot(fl.p, axis, q), NORMALS.findIndex((n) => same(n, rot(fl.n, axis, q)))) : i;
  });
  const lidx = coords.map((v) => (v + DIMS[axis] - 1) / 2);
  MOVES[name] = { name, base, amount, axis, lidx, layers: coords.map((v) => v / 2), turns: q, dest, isRotation: coords.length === DIMS[axis] };
}
// quarter turns about the upright axis; dir is the sign that reads as clockwise
for (const [base, coords, dir] of [['U', [3], -1], ['D', [-3], 1], ['Uw', [3, 1], -1], ['Dw', [-3, -1], 1], ['y', [-3, -1, 1, 3], -1]]) {
  add(base, base, 1, 1, coords, dir); add(base + '2', base, 2, 1, coords, 2 * dir); add(base + "'", base, 3, 1, coords, -dir);
}
// the four long sides only fit after a half turn
for (const [base, axis, coords, dir] of [['R', 0, [1], -1], ['L', 0, [-1], 1], ['F', 2, [1], -1], ['B', 2, [-1], 1], ['x', 0, [-1, 1], -1], ['z', 2, [-1, 1], -1]]) {
  add(base + '2', base, 2, axis, coords, 2 * dir);
}

const solvedState = () => Uint8Array.from(FACELETS, (x) => x.face);
function apply(f, move) {
  const d = (typeof move === 'string' ? MOVES[move] : move).dest;
  const out = new Uint8Array(SIZE);
  for (let i = 0; i < SIZE; i++) out[d[i]] = f[i];
  return out;
}
const applyAll = (f, names) => names.reduce((g, n) => apply(g, MOVES[n]), f);
const equal = (a, b) => a.every((v, i) => v === b[i]);
const isSolved = (f) => FACELETS.every((x, i) => f[i] === f[FACE_START[x.face]]);

function parseAlg(text) {
  const moves = [];
  for (const raw of String(text || '').replace(/[’′`ʼ‘]/g, "'").replace(/[\[\](),;:.]/g, ' ').split(/\s+/).filter(Boolean)) {
    const sideOnly = /^([RLFBxz])(2'?|'2?)?$/.exec(raw);
    const name = sideOnly ? sideOnly[1] + '2' : raw.replace("2'", '2');
    if (!MOVES[name]) return { moves, error: `Can't read "${raw}" on a 2×2×4. Use moves like U, D', Uw2, R2, F2.` };
    moves.push(name);
  }
  return { moves, error: null };
}
const invertMove = (n) => (n.endsWith("'") ? n.slice(0, -1) : n.endsWith('2') ? n : n + "'");
const invert = (names) => names.slice().reverse().map(invertMove);
function simplify(names) {
  const out = [];
  for (const n of names) {
    const m = MOVES[n], prev = out.length && MOVES[out[out.length - 1]];
    if (prev && prev.base === m.base) {
      out.pop();
      const amt = (prev.amount + m.amount) % 4;
      if (amt) out.push(m.base + (amt === 1 ? '' : amt === 2 ? '2' : "'"));
    } else out.push(n);
  }
  return out;
}
const countMoves = (names) => names.reduce((k, n) => k + (MOVES[n].isRotation ? 0 : 1), 0);

const POOL = ['U', "U'", 'U2', 'D', "D'", 'D2', 'Uw', "Uw'", 'Uw2', 'Dw', "Dw'", 'Dw2', 'R2', 'L2', 'F2', 'B2'];
function randomScramble(len = 30, rng = Math.random) {
  const out = [];
  while (out.length < len) {
    const n = POOL[Math.floor(rng() * POOL.length)];
    if (out.length && MOVES[out[out.length - 1]].base === MOVES[n].base) continue;
    out.push(n);
  }
  return out;
}
const randomState = (rng = Math.random) => applyAll(solvedState(), randomScramble(80, rng));

// ---------- what a real tower allows while painting ----------
const OPPOSITE = (c) => (c + 3) % 6;
const isEnd = (i) => FACELETS[i].n[1] !== 0; // end stickers never leave the two ends
/** Why sticker i can't be colour c, given the rest of the painting; null if it can. */
function paintError(f, i, c) {
  if (c > 5) return null;
  const ends = new Set(), sides = new Set();
  let used = 0;
  for (let k = 0; k < SIZE; k++) {
    if (k === i || f[k] > 5) continue;
    (isEnd(k) ? ends : sides).add(f[k]);
    if (f[k] === c) used++;
  }
  if (isEnd(i)) {
    if (sides.has(c) || sides.has(OPPOSITE(c))) return 'This color belongs to the sides of the tower, not to its ends.';
    if (ends.size && !ends.has(c) && !ends.has(OPPOSITE(c))) return 'The two ends have only two opposite colors.';
    if (used >= 4) return 'This end color already has all of its 4 stickers. Erase one first.';
  } else {
    if (ends.has(c) || ends.has(OPPOSITE(c))) return 'This color belongs to the ends of the tower, not to its sides.';
    const pairs = new Set([...sides, c].map((x) => x % 3));
    if (pairs.size > 2) return 'The four sides have only two pairs of opposite colors.';
    if (used >= 8) return 'This side color already has all of its 8 stickers. Erase one first.';
  }
  return null;
}
/** Each piece of a real tower exists once. */
const pieceList = (colors) => {
  const by = new Map();
  STICKERS.forEach((s, i) => { const k = s.p.join(); by.set(k, [...(by.get(k) || []), colors[i]]); });
  return [...by.values()].map((v) => v.sort().join('')).sort().join();
};

/** A painted state re-coloured into the solver's model: { state } or { error }. */
function toModel(f) {
  const colors = new Array(SIZE).fill(-1);
  for (let i = 0; i < SIZE; i++) colors[MODEL_INDEX[i]] = f[i] > 5 ? -1 : f[i];
  return normalize(colors);
}
function validate(f) {
  const counts = [0, 0, 0, 0, 0, 0];
  let blanks = 0;
  for (const c of f) { if (c > 5) blanks++; else counts[c]++; }
  const n = toModel(f);
  let error = n.error || null;
  if (!error && pieceList(n.state) !== pieceList(modelSolved())) error = 'Some piece appears twice or does not exist. Check the painting.';
  return { ok: !error, messages: error ? [error] : [], counts, blanks };
}

// ---------- the only whole-puzzle turns that keep it standing ----------
const ROTATIONS = [[], ['y'], ['y2'], ["y'"], ['x2'], ['z2'], ['x2', 'y'], ['x2', "y'"]].map((moves) => {
  let dest = Uint16Array.from({ length: SIZE }, (_, i) => i);
  for (const m of moves) dest = dest.map((i) => MOVES[m].dest[i]);
  return { moves, dest };
});

// ---------- dragging ----------
/** Which layers move together when the layer at `layer` (view units) of `axis` is dragged. */
const dragLayers = (axis, layer) => (axis !== 1 || Math.abs(layer) > 1 ? [layer] : layer > 0 ? [1.5, 0.5] : [-1.5, -0.5]);
const halfOnly = (axis) => axis !== 1;
function turnName(axis, layer, q) {
  if (axis !== 1) return (axis === 0 ? (layer > 0 ? 'R' : 'L') : layer > 0 ? 'F' : 'B') + '2';
  const base = layer > 1 ? 'U' : layer > 0 ? 'Uw' : layer > -1 ? 'Dw' : 'D';
  if (Math.abs(q) === 2) return base + '2';
  return base + (q === MOVES[base].turns ? '' : "'");
}

const LAYER_WORD = { U: 'Top layer', D: 'Bottom layer', Uw: 'Two top layers', Dw: 'Two bottom layers', R: 'Right side', L: 'Left side', F: 'Front side', B: 'Back side' };
function describe(name) {
  const m = MOVES[name];
  if (!m) return '';
  const way = m.amount === 1 ? 'clockwise' : m.amount === 3 ? 'counter-clockwise' : 'half turn';
  if (m.base === 'y') return m.amount === 1 ? 'Spin the whole cube, front goes left' : m.amount === 3 ? 'Spin the whole cube, front goes right' : 'Spin the whole cube half way round';
  if (m.base === 'x' || m.base === 'z') return 'Turn the whole tower upside down';
  return `${LAYER_WORD[m.base]}, ${way}`;
}
for (const m of Object.values(MOVES)) m.words = describe(m.name);

export const TOWER = {
  N: 224, tower: true, dims: DIMS, label: '2×2×4', S: 8, SIZE, FACELETS, FACE_START, FACE_SHAPE, MODEL_INDEX, MOVES, ROTATIONS,
  faceletAt, faceletAtView, turnName, dragLayers, halfOnly, solvedState, apply, applyAll, equal, isSolved,
  parseAlg, invertMove, invert, simplify, countMoves, randomScramble, randomState, validate, describe, toModel, paintError,
  isFixedCentre: () => false,
};
export { modelSolved };
