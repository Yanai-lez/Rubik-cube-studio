// tower-puzzle.js — the real 2×2×4 tower: a shape-shifting cuboid, as one more puzzle of the
// main app, in "as held" coordinates (standing tall). Doubled coordinates: in the box x and z
// are -1/+1 and y is -3, -1, 1, 3; a quarter turn of a long side swings half the tower out of
// the box, so piece coordinates can reach ±3 on any axis.
//
// The state is the 16 pieces, not 40 facelets: each piece has a position and an orientation,
// encoded as 4 bytes per piece (x+3, y+3, z+3, orientation index) in a Uint8Array(64).
// Facelets (40 colours) are derived when the puzzle is back in its box shape, which is what
// painting, scanning and the legacy solver work with.
//
// Move rules of the physical puzzle:
//  - The central halves R, L, F, B, Uw, Dw always turn a quarter turn; they carry whatever
//    hangs on them, and that is what shape-shifts the tower.
//  - The extra layers U, D and the inner layers 2U, 2D turn on their own only while the
//    puzzle is in its box shape; out of shape they are locked to the central layers.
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

// ---------- facelets of the box shape: face by face, row by row as each face is looked at ----------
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
const SIZE = FACELETS.length; // 40 facelets, when in shape
const faceletAt = (p, face) => FACELETS.findIndex((x) => x.face === face && same(x.p, p));
const faceletAtView = (c, face) => faceletAt(c.map((v) => Math.round(v * 2)), face);

// ---------- pieces ----------
// Colour of a sticker whose home normal points along `axis` with sign `s` (URFDLB order).
const colorOf = (axis, s) => (axis === 1 ? (s > 0 ? 0 : 3) : axis === 0 ? (s > 0 ? 1 : 4) : (s > 0 ? 2 : 5));
const PIECES = [];
for (const y of [-3, -1, 1, 3]) for (const x of [-1, 1]) for (const z of [-1, 1]) {
  const home = [x, y, z];
  const stickers = [
    { n: [Math.sign(x), 0, 0], color: colorOf(0, Math.sign(x)) },
    { n: [0, 0, Math.sign(z)], color: colorOf(2, Math.sign(z)) },
  ];
  if (Math.abs(y) === 3) stickers.push({ n: [0, Math.sign(y), 0], color: colorOf(1, Math.sign(y)) });
  PIECES.push({ id: PIECES.length, home, stickers, end: Math.abs(y) === 3 });
}
// The 24 orientations: images of the local axes. Index 0 is identity.
const ORIENTS = [];
{
  const seen = new Set();
  const queue = [[[1, 0, 0], [0, 1, 0], [0, 0, 1]]];
  while (queue.length) {
    const o = queue.shift(), k = o.flat().join(',');
    if (seen.has(k)) continue;
    seen.add(k); ORIENTS.push(o);
    for (let axis = 0; axis < 3; axis++) queue.push(o.map((v) => rot(v, axis, 1)));
  }
}
const orientIndex = new Map(ORIENTS.map((o, i) => [o.flat().join(','), i]));
const STATE_SIZE = PIECES.length * 4;

function encode(pieces) {
  const out = new Uint8Array(STATE_SIZE);
  pieces.forEach((pc, i) => {
    out[i * 4] = pc.p[0] + 3; out[i * 4 + 1] = pc.p[1] + 3; out[i * 4 + 2] = pc.p[2] + 3;
    out[i * 4 + 3] = orientIndex.get(pc.o.flat().join(','));
  });
  return out;
}
/** Decode a state into [{ id, home, stickers, end, p, o }] in piece-id order. */
function decode(state) {
  return PIECES.map((piece, i) => ({
    ...piece,
    p: [state[i * 4] - 3, state[i * 4 + 1] - 3, state[i * 4 + 2] - 3],
    o: ORIENTS[state[i * 4 + 3]] || ORIENTS[0],
  }));
}
const solvedPieces = () => PIECES.map((piece) => ({ ...piece, p: [...piece.home], o: ORIENTS[0] }));
const solvedState = () => encode(solvedPieces());
const BOX = new Set(PIECES.map((p) => p.home.join(',')));
const inBoxPieces = (pieces) => pieces.every((pc) => BOX.has(pc.p.join(',')));
const isInShape = (state) => state.length === STATE_SIZE && inBoxPieces(decode(state));
/** World normal of a sticker: the piece orientation applied to its home normal. */
const stickerNormal = (pc, st) => [0, 1, 2].map((i) => st.n[0] * pc.o[0][i] + st.n[1] * pc.o[1][i] + st.n[2] * pc.o[2][i]);

/** The 40 facelet colours when the puzzle is in its box shape, else null. */
function facelets(state) {
  if (state.length !== STATE_SIZE) return null;
  const pieces = decode(state);
  if (!inBoxPieces(pieces)) return null;
  const bySlot = new Map();
  for (const pc of pieces) for (const st of pc.stickers) bySlot.set(pc.p.join(',') + '|' + stickerNormal(pc, st).join(','), st.color);
  const out = new Uint8Array(SIZE);
  for (let i = 0; i < SIZE; i++) {
    const c = bySlot.get(FACELETS[i].p.join(',') + '|' + FACELETS[i].n.join(','));
    if (c == null) return null; // a sticker faces into the box: shape is right, bars are not
    out[i] = c;
  }
  return out;
}

// ---------- moves ----------
// slab: doubled coordinates along the axis that move. central halves use a sign slab so they
// carry hanging pieces; extra/inner layers are single layers and need the box shape.
const BASES = [
  // base, axis, slab, dir (sign that reads as clockwise), kind
  ['U', 1, [3], -1, 'extra'], ['2U', 1, [1], -1, 'extra'], ['Uw', 1, [3, 1], -1, 'central'],
  ['D', 1, [-3], 1, 'extra'], ['2D', 1, [-1], 1, 'extra'], ['Dw', 1, [-3, -1], 1, 'central'],
  ['R', 0, [1, 3], -1, 'central'], ['L', 0, [-1, -3], 1, 'central'],
  ['F', 2, [1, 3], -1, 'central'], ['B', 2, [-1, -3], 1, 'central'],
  ['y', 1, [-3, -1, 1, 3], -1, 'rotation'],
];
const MOVES = {};
for (const [base, axis, slab, dir, kind] of BASES) {
  for (const [suffix, amount] of [['', 1], ['2', 2], ["'", 3]]) {
    const name = base + suffix;
    MOVES[name] = {
      name, base, amount, axis, slab, kind,
      layers: slab.filter((v) => Math.abs(v) === 1 || axis === 1).map((v) => v / 2),
      turns: dir * (amount === 3 ? -1 : amount),
      isRotation: kind === 'rotation',
    };
  }
}
// Whole-tower flips that keep it standing.
for (const [base, axis] of [['x', 0], ['z', 2]]) {
  MOVES[base + '2'] = {
    name: base + '2', base, amount: 2, axis, slab: [-3, -1, 1, 3], kind: 'rotation',
    layers: [-1.5, -0.5, 0.5, 1.5], turns: 2, isRotation: true,
  };
}
const BASE_NAMES = [...new Set(Object.values(MOVES).map((m) => m.base))];

/** Is this move allowed in this state? Extra/inner layers lock out of shape. */
function isLegal(state, name) {
  const m = MOVES[name];
  if (!m) return false;
  return m.kind !== 'extra' || isInShape(state);
}
/** Piece ids a move would carry in this state. */
function movePieces(state, name) {
  const m = MOVES[name];
  return decode(state).filter((pc) => m.slab.includes(pc.p[m.axis])).map((pc) => pc.id);
}
function apply(state, move) {
  const m = typeof move === 'string' ? MOVES[move] : move;
  const pieces = decode(state).map((pc) => (m.slab.includes(pc.p[m.axis])
    ? { ...pc, p: rot(pc.p, m.axis, m.turns), o: pc.o.map((v) => rot(v, m.axis, m.turns)) }
    : pc));
  return encode(pieces);
}
const applyAll = (state, names) => names.reduce((s, n) => apply(s, n), state);
const equal = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
function isSolved(state) {
  if (state.length === SIZE) return FACELETS.every((x, i) => state[i] === state[FACE_START[x.face]]);
  const f = facelets(state);
  return !!f && FACELETS.every((x, i) => f[i] === f[FACE_START[x.face]]);
}

function parseAlg(text) {
  let s = String(text || '').replace(/[’′`ʼ‘]/g, "'");
  for (let guard = 0; guard < 40 && /\(([^()]*)\)/.test(s); guard++) {
    s = s.replace(/\(([^()]*)\)\s*(\d*)/g, (_, inner, n) => (' ' + inner + ' ').repeat(n ? Math.max(1, Math.min(+n, 20)) : 1));
  }
  s = s.replace(/[\[\],;:.]/g, ' ');
  const moves = [];
  const re = /\s*(2[UD]|[UD]w|[UDRLFB]|[xyz])(2'|'2|2|')?/y;
  let pos = 0;
  while (pos < s.length) {
    if (/^\s*$/.test(s.slice(pos))) break;
    re.lastIndex = pos;
    const m = re.exec(s);
    if (!m) {
      const bad = s.slice(pos).trim().split(/\s+/)[0];
      return { moves, error: `Can't read "${bad}" on a 2×2×4. Use moves like R, U', 2U, Uw2, F2.` };
    }
    const name = m[1] + (!m[2] ? '' : m[2].includes('2') ? '2' : "'");
    if (!MOVES[name]) {
      return { moves, error: `Can't read "${m[1]}${m[2] || ''}" on a 2×2×4. The tower only flips whole with x2 or z2.` };
    }
    moves.push(name);
    pos = re.lastIndex;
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

/** A scramble of legal moves from solved, shape-shifting included. */
function randomScramble(len = 25, rng = Math.random) {
  const pool = ['U', '2U', 'Uw', 'D', '2D', 'Dw', 'R', 'L', 'F', 'B'];
  const out = [];
  let state = solvedState();
  while (out.length < len) {
    const base = pool[Math.floor(rng() * pool.length)];
    if (out.length && MOVES[out[out.length - 1]].base === base) continue;
    const name = base + ['', "'", '2'][Math.floor(rng() * 3)];
    if (!isLegal(state, name)) continue;
    out.push(name);
    state = apply(state, name);
  }
  return out;
}
const randomState = (rng = Math.random) => applyAll(solvedState(), randomScramble(60, rng));
/** A random in-shape position as 40 facelets, for the painting screen. */
const randomFacelets = (rng = Math.random) => {
  const pool = ['U', "U'", 'U2', 'D', "D'", 'D2', 'Uw', "Uw'", 'Uw2', 'Dw', "Dw'", 'Dw2', 'R2', 'L2', 'F2', 'B2'];
  let state = solvedState();
  for (let i = 0; i < 60; i++) state = apply(state, pool[Math.floor(rng() * pool.length)]);
  return facelets(state);
};

// ---------- painting (box shape, 40 facelets) ----------
const OPPOSITE = (c) => (c + 3) % 6;
const isEnd = (i) => FACELETS[i].n[1] !== 0; // end stickers never leave the two ends
/** Why sticker i can't be colour c, given the rest of the painting; null if it can. */
function paintError(f, i, c) {
  return null; // any colour anywhere: real towers have different colour schemes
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

/** A painted state re-coloured into the legacy solver's model: { state } or { error }. */
function toModel(f) {
  const colors = new Array(SIZE).fill(-1);
  for (let i = 0; i < SIZE; i++) colors[MODEL_INDEX[i]] = f[i] > 5 ? -1 : f[i];
  return normalize(colors);
}
/** Validate a painting (40 facelets) or an encoded state (64 bytes). */
function validate(f) {
  if (f.length === STATE_SIZE) {
    const pieces = decode(f);
    const positions = new Set(pieces.map((pc) => pc.p.join(',')));
    const ok = positions.size === PIECES.length
      && pieces.every((pc) => pc.p.every((v) => [-3, -1, 1, 3].includes(v)));
    return { ok, messages: ok ? [] : ['That tower state is not reachable.'], counts: [4, 8, 8, 4, 8, 8], blanks: 0 };
  }
  const counts = [0, 0, 0, 0, 0, 0];
  let blanks = 0;
  for (const c of f) { if (c > 5) blanks++; else counts[c]++; }
  const n = toModel(f);
  let error = n.error || null;
  if (!error && !fromFacelets(f)) error = 'Some piece appears twice or does not exist. Check the painting.';
  if (!error && pieceList(n.state) !== pieceList(modelSolved())) error = 'Some piece appears twice or does not exist. Check the painting.';
  return { ok: !error, messages: error ? [error] : [], counts, blanks };
}

/** Nearest valid painting by recolouring the scheme (real towers differ), or null. */
function autoFix(f) {
  const perms = [];
  const gen = (a, l) => { if (l === a.length) { perms.push([...a]); return; } for (let i = l; i < a.length; i++) { [a[l], a[i]] = [a[i], a[l]]; gen(a, l + 1); [a[l], a[i]] = [a[i], a[l]]; } };
  gen([0, 1, 2, 3, 4, 5], 0);
  for (const p of perms) {
    const g = Uint8Array.from(f, (c) => (c > 5 ? c : p[c]));
    const n = toModel(g);
    if (!n.error && pieceList(n.state) === pieceList(modelSolved()) && fromFaceletsStandard(g)) return g;
  }
  return null;
}

/**
 * Build an encoded state from a painting, matching each slot's stickers to a real piece
 * in some orientation. Colours are preserved exactly, whatever scheme was painted.
 * Returns null when the painting is not a real tower position.
 */
function fromFacelets(f) {
  const direct = fromFaceletsStandard(f);
  if (direct) return direct;
  // Different colour scheme: recolour into the standard scheme, same position.
  const fixed = autoFix(f);
  return fixed ? fromFaceletsStandard(fixed) : null;
}
function fromFaceletsStandard(f) {
  const slots = new Map();
  FACELETS.forEach((fl, i) => {
    const k = fl.p.join(',');
    if (!slots.has(k)) slots.set(k, []);
    slots.get(k).push({ n: fl.n, color: f[i] });
  });
  const slotList = [...slots.entries()].map(([key, stickers]) => ({ pos: key.split(',').map(Number), stickers }));
  const placed = new Array(PIECES.length).fill(null);
  const used = new Set();
  const candidates = slotList.map(({ stickers }) => {
    const out = [];
    for (const piece of PIECES) {
      if (piece.stickers.length !== stickers.length) continue;
      for (const o of ORIENTS) {
        const got = piece.stickers.map((st) => ({
          n: [0, 1, 2].map((i) => st.n[0] * o[0][i] + st.n[1] * o[1][i] + st.n[2] * o[2][i]),
          color: st.color,
        }));
        if (stickers.every((w) => got.some((g) => same(g.n, w.n) && g.color === w.color))) out.push({ piece, o });
      }
    }
    return out;
  });
  if (candidates.some((c) => !c.length)) return null;
  const order = slotList.map((_, i) => i).sort((a, b) => candidates[a].length - candidates[b].length);
  const search = (k) => {
    if (k === order.length) return true;
    const si = order[k];
    for (const { piece, o } of candidates[si]) {
      if (used.has(piece.id)) continue;
      used.add(piece.id);
      placed[piece.id] = { ...piece, p: slotList[si].pos, o };
      if (search(k + 1)) return true;
      used.delete(piece.id);
      placed[piece.id] = null;
    }
    return false;
  };
  if (!search(0)) return null;
  const state = encode(placed);
  const back = facelets(state);
  return back && back.every((c, i) => c === f[i]) ? state : null;
}

// ---------- whole-puzzle turns that keep it standing ----------
const ROTATIONS = [[], ['y'], ['y2'], ["y'"], ['x2'], ['z2'], ['x2', 'y'], ['x2', "y'"]]
  .map((moves) => ({ moves }));

// ---------- dragging ----------
/**
 * The move a drag makes: rotation about `axis` of the layer containing a piece at doubled
 * coordinate `coord` along that axis, by q quarter turns (signed about the positive axis).
 * Returns a move name, or null when that layer is locked in this state.
 */
function dragMove(state, axis, coord, q) {
  let base = null;
  if (axis === 1) {
    if (isInShape(state)) base = coord === 3 ? 'U' : coord === 1 ? '2U' : coord === -1 ? '2D' : 'D';
    else base = coord > 0 ? 'Uw' : 'Dw'; // out of shape the central half carries the piece
  } else if (axis === 0) base = coord > 0 ? 'R' : 'L';
  else base = coord > 0 ? 'F' : 'B';
  if (!base) return null;
  if (Math.abs(q) === 2) return base + '2';
  const dir = BASES.find(([b]) => b === base)[3];
  return base + (q === dir ? '' : "'");
}
const dragLayers = (axis, layer) => [layer];
const halfOnly = () => false;
function turnName(axis, layer, q) {
  return dragMove(solvedState(), axis, Math.round(layer * 2), q);
}

const LAYER_WORD = {
  U: 'Top layer', D: 'Bottom layer', '2U': 'Upper inner layer', '2D': 'Lower inner layer',
  Uw: 'Two top layers', Dw: 'Two bottom layers',
  R: 'Right side', L: 'Left side', F: 'Front side', B: 'Back side',
};
function describe(name) {
  const m = MOVES[name];
  if (!m) return '';
  const way = m.amount === 1 ? 'clockwise' : m.amount === 3 ? 'counter-clockwise' : 'half turn';
  if (m.base === 'y') return m.amount === 1 ? 'Spin the whole cube, front goes left' : m.amount === 3 ? 'Spin the whole cube, front goes right' : 'Spin the whole cube half way round';
  if (m.base === 'x' || m.base === 'z') return 'Turn the whole tower upside down';
  return `${LAYER_WORD[m.base]}, ${way}`;
}
for (const m of Object.values(MOVES)) m.words = describe(m.name);

/** Shape key for search: where the end pieces sit (the central cube never leaves its cells). */
const shapeKey = (state) => decode(state).filter((pc) => pc.end).map((pc) => pc.p.join(',')).sort().join('|');
/**
 * Shortest central-layer sequence that brings the puzzle back to its box shape
 * (breadth-first over where the end pieces sit; the central cube never leaves its cells).
 */
function shapeRestore(state) {
  if (isInShape(state)) return [];
  const start = decode(state).filter((pc) => pc.end).map((pc) => pc.p);
  const key = (pos) => pos.map((p) => p.join(',')).sort().join('|');
  const boxKey = key(PIECES.filter((p) => p.end).map((p) => p.home));
  const central = ['R', 'L', 'F', 'B', 'Uw', 'Dw'];
  const seen = new Map([[key(start), []]]);
  let frontier = [start];
  for (let depth = 1; depth <= 10; depth++) {
    const next = [];
    for (const pos of frontier) {
      const path = seen.get(key(pos));
      for (const base of central) {
        if (path.length && path[path.length - 1].replace(/['2]$/, '') === base) continue;
        for (const suffix of ['', "'", '2']) {
          const m = MOVES[base + suffix];
          const np = pos.map((p) => (m.slab.includes(p[m.axis]) ? rot(p, m.axis, m.turns) : p));
          const k = key(np);
          if (k === boxKey) return [...path, base + suffix];
          if (seen.has(k)) continue;
          seen.set(k, [...path, base + suffix]);
          next.push(np);
        }
      }
    }
    frontier = next;
  }
  return null;
}

/** How many pieces sit outside the box. */
const outsideCount = (state) => decode(state).filter((pc) => !BOX.has(pc.p.join(','))).length;

export const TOWER = {
  N: 224, tower: true, dims: DIMS, label: '2×2×4', S: 8, SIZE, STATE_SIZE, stateSize: STATE_SIZE,
  FACELETS, FACE_START, FACE_SHAPE, MODEL_INDEX, MOVES, BASE_NAMES, ROTATIONS, PIECES, ORIENTS,
  faceletAt, faceletAtView, turnName, dragLayers, halfOnly, dragMove,
  solvedState, apply, applyAll, equal, isSolved, isInShape, isLegal, movePieces,
  decode, encode, facelets, fromFacelets, shapeKey, outsideCount, shapeRestore,
  parseAlg, invertMove, invert, simplify, countMoves, randomScramble, randomState, randomFacelets,
  validate, describe, toModel, paintError, autoFix,
  isFixedCentre: () => false,
};
export { modelSolved };
