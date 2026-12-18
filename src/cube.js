// cube.js — 3x3 cube model. One source of truth: a 3D facelet geometry from which every
// move permutation (face, slice, wide, rotation) is derived. Colours are ids 0..5 = U R F D L B.

export const FACES = 'URFDLB';
const NORMALS = [[0, 1, 0], [1, 0, 0], [0, 0, 1], [0, -1, 0], [-1, 0, 0], [0, 0, -1]];

// Facelet i -> position p in {-1,0,1}^3, outward normal n, face index.
// Order is the usual U1..U9 R1..R9 F1..F9 D1..D9 L1..L9 B1..B9 reading order.
export const FACELETS = [];
{
  const gens = [
    (r, c) => [c - 1, 1, r - 1],  // U: back row first, left to right
    (r, c) => [1, 1 - r, 1 - c],  // R: top row first, front to back
    (r, c) => [c - 1, 1 - r, 1],  // F
    (r, c) => [c - 1, -1, 1 - r], // D: front row first
    (r, c) => [-1, 1 - r, c - 1], // L: back to front
    (r, c) => [1 - c, 1 - r, -1], // B: right to left
  ];
  for (let f = 0; f < 6; f++)
    for (let r = 0; r < 3; r++)
      for (let c = 0; c < 3; c++) FACELETS.push({ p: gens[f](r, c), n: NORMALS[f], face: f });
}

const posKey = (p) => (p[0] + 1) * 9 + (p[1] + 1) * 3 + (p[2] + 1);
const faceOfNormal = (n) => (n[1] === 1 ? 0 : n[0] === 1 ? 1 : n[2] === 1 ? 2 : n[1] === -1 ? 3 : n[0] === -1 ? 4 : 5);
const LOOKUP = new Int8Array(27 * 6).fill(-1);
FACELETS.forEach((fl, i) => { LOOKUP[posKey(fl.p) * 6 + fl.face] = i; });

/** Facelet index at cubie position p on face `face`, or -1. */
export function faceletAt(p, face) { return LOOKUP[posKey(p) * 6 + face]; }

function rot90(v, axis) { // +90 degrees about the positive axis (right-hand rule)
  const [x, y, z] = v;
  return axis === 0 ? [x, -z, y] : axis === 1 ? [z, y, -x] : [-y, x, z];
}
function rot(v, axis, q) { q = ((q % 4) + 4) % 4; for (let i = 0; i < q; i++) v = rot90(v, axis); return v; }

// dir = sign of the quarter turn about +axis for the plain (clockwise) move.
const BASE = {
  U: { axis: 1, layers: [1], dir: -1 }, D: { axis: 1, layers: [-1], dir: 1 }, E: { axis: 1, layers: [0], dir: 1 },
  R: { axis: 0, layers: [1], dir: -1 }, L: { axis: 0, layers: [-1], dir: 1 }, M: { axis: 0, layers: [0], dir: 1 },
  F: { axis: 2, layers: [1], dir: -1 }, B: { axis: 2, layers: [-1], dir: 1 }, S: { axis: 2, layers: [0], dir: -1 },
  u: { axis: 1, layers: [1, 0], dir: -1 }, d: { axis: 1, layers: [-1, 0], dir: 1 },
  r: { axis: 0, layers: [1, 0], dir: -1 }, l: { axis: 0, layers: [-1, 0], dir: 1 },
  f: { axis: 2, layers: [1, 0], dir: -1 }, b: { axis: 2, layers: [-1, 0], dir: 1 },
  x: { axis: 0, layers: [-1, 0, 1], dir: -1 }, y: { axis: 1, layers: [-1, 0, 1], dir: -1 }, z: { axis: 2, layers: [-1, 0, 1], dir: -1 },
};
export const BASE_NAMES = Object.keys(BASE);

export function compose(a, b) { // a then b
  const out = new Uint8Array(54);
  for (let i = 0; i < 54; i++) out[i] = b[a[i]];
  return out;
}

/** name -> { name, base, amount (1|2|3), axis, layers, turns, dest, isRotation } ; new[dest[i]] = old[i] */
export const MOVES = {};
for (const [name, b] of Object.entries(BASE)) {
  const d1 = new Uint8Array(54);
  FACELETS.forEach((fl, i) => {
    if (b.layers.includes(fl.p[b.axis])) d1[i] = LOOKUP[posKey(rot(fl.p, b.axis, b.dir)) * 6 + faceOfNormal(rot(fl.n, b.axis, b.dir))];
    else d1[i] = i;
  });
  const d2 = compose(d1, d1), d3 = compose(d2, d1);
  const mk = (suffix, amount, dest) => {
    MOVES[name + suffix] = {
      name: name + suffix, base: name, amount, axis: b.axis, layers: b.layers,
      turns: b.dir * (amount === 3 ? -1 : amount), dest, isRotation: b.layers.length === 3,
    };
  };
  mk('', 1, d1); mk('2', 2, d2); mk("'", 3, d3);
}

export function solvedState() {
  const f = new Uint8Array(54);
  for (let i = 0; i < 54; i++) f[i] = (i / 9) | 0;
  return f;
}
export function apply(f, move) {
  const d = (typeof move === 'string' ? MOVES[move] : move).dest;
  const out = new Uint8Array(54);
  for (let i = 0; i < 54; i++) out[d[i]] = f[i];
  return out;
}
export function applyAll(f, names) {
  for (const n of names) f = apply(f, MOVES[n]);
  return f;
}
export function equal(a, b) { for (let i = 0; i < 54; i++) if (a[i] !== b[i]) return false; return true; }
export function isSolved(f) {
  for (let s = 0; s < 54; s += 9) for (let i = 1; i < 9; i++) if (f[s + i] !== f[s]) return false;
  return true;
}

// ---------- notation ----------
const amountOf = (n) => (n.endsWith('2') ? 2 : n.endsWith("'") ? 3 : 1);
const suffixOf = (a) => (a === 1 ? '' : a === 2 ? '2' : "'");

/** Parse "R U R' U'", "(R U R' U')3", "Rw2", "r", "x y'". Returns { moves, error }. */
export function parseAlg(text) {
  let s = String(text || '').replace(/[’′`ʼ‘]/g, "'").replace(/\/\/.*$/gm, ' ');
  for (let guard = 0; guard < 40 && /\(([^()]*)\)/.test(s); guard++) {
    s = s.replace(/\(([^()]*)\)\s*(\d*)/g, (_, inner, n) => (' ' + inner + ' ').repeat(n ? Math.max(1, Math.min(+n, 20)) : 1));
  }
  s = s.replace(/[\[\],;:.]/g, ' ');
  const moves = [];
  const re = /\s*(?:([URFDLB])w|([URFDLBMESxyzurfdlb]))(2'|'2|2|'|3)?/y;
  let pos = 0;
  while (pos < s.length) {
    if (/^\s*$/.test(s.slice(pos))) break;
    re.lastIndex = pos;
    const m = re.exec(s);
    if (!m) {
      const bad = s.slice(pos).trim().split(/\s+/)[0];
      return { moves, error: `Can't read "${bad}". Use moves like R, U', F2, r, M, x.` };
    }
    const base = m[1] ? m[1].toLowerCase() : m[2];
    const suf = !m[3] ? '' : m[3].includes('2') ? '2' : "'";
    moves.push(base + suf);
    pos = re.lastIndex;
  }
  return { moves, error: null };
}
export function invertMove(n) { return n.endsWith("'") ? n.slice(0, -1) : n.endsWith('2') ? n : n + "'"; }
export function invert(names) { return names.slice().reverse().map(invertMove); }
/** Merge neighbouring turns of the same layer (R R -> R2, U U' -> nothing). */
export function simplify(names) {
  const out = [];
  for (const n of names) {
    const top = out[out.length - 1];
    if (top && MOVES[top].base === MOVES[n].base) {
      out.pop();
      const a = (amountOf(top) + amountOf(n)) % 4;
      if (a) out.push(MOVES[n].base + suffixOf(a));
    } else out.push(n);
  }
  return out;
}
/** Count turns, ignoring whole-cube rotations. */
export function countMoves(names) { return names.reduce((k, n) => k + (MOVES[n].isRotation ? 0 : 1), 0); }

// ---------- whole-cube orientations ----------
export const ROTATIONS = []; // 24 x { moves, dest }
{
  const id = new Uint8Array(54).map((_, i) => i);
  const seen = new Map([[id.join(), 1]]);
  ROTATIONS.push({ moves: [], dest: id });
  for (let i = 0; i < ROTATIONS.length; i++) {
    for (const g of ['x', 'y', 'z', "x'", "y'", "z'"]) {
      const dest = compose(ROTATIONS[i].dest, MOVES[g].dest);
      const key = dest.join();
      if (!seen.has(key)) { seen.set(key, 1); ROTATIONS.push({ moves: simplify([...ROTATIONS[i].moves, g]), dest }); }
    }
  }
}

/**
 * Re-label colours through the centres, so the result reads as a cube held in the standard
 * orientation (centre of U is 0, R is 1 ...). Returns null if the centres are not six distinct colours.
 */
export function normalize(f) {
  const map = new Int8Array(8).fill(-1);
  for (let k = 0; k < 6; k++) {
    const c = f[k * 9 + 4];
    if (c > 5 || map[c] !== -1) return null;
    map[c] = k;
  }
  const n = new Uint8Array(54);
  for (let i = 0; i < 54; i++) n[i] = f[i] > 5 ? 6 : map[f[i]];
  return n;
}

// ---------- cubie level ----------
const fi = (s) => FACES.indexOf(s[0]) * 9 + (+s[1] - 1);
// Corner order URF UFL ULB UBR DFR DLF DBL DRB; first facelet is the U/D one, then clockwise.
export const CORNER_FACELETS = [['U9', 'R1', 'F3'], ['U7', 'F1', 'L3'], ['U1', 'L1', 'B3'], ['U3', 'B1', 'R3'],
  ['D3', 'F9', 'R7'], ['D1', 'L9', 'F7'], ['D7', 'B9', 'L7'], ['D9', 'R9', 'B7']].map((a) => a.map(fi));
// Edge order UR UF UL UB DR DF DL DB FR FL BL BR.
export const EDGE_FACELETS = [['U6', 'R2'], ['U8', 'F2'], ['U4', 'L2'], ['U2', 'B2'], ['D6', 'R8'], ['D2', 'F8'],
  ['D4', 'L8'], ['D8', 'B8'], ['F6', 'R4'], ['F4', 'L6'], ['B6', 'L4'], ['B4', 'R6']].map((a) => a.map(fi));
export const CORNER_COLORS = CORNER_FACELETS.map((a) => a.map((i) => (i / 9) | 0));
export const EDGE_COLORS = EDGE_FACELETS.map((a) => a.map((i) => (i / 9) | 0));
export const CORNER_NAMES = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];
export const EDGE_NAMES = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];

function permParity(p) {
  let s = 0;
  for (let i = 0; i < p.length; i++) for (let j = i + 1; j < p.length; j++) if (p[i] > p[j]) s++;
  return s & 1;
}

/**
 * Read a normalised facelet array as pieces. Never throws: returns
 * { cp, co, ep, eo, problems: [{ kind, positions }] } where cp/ep entries are -1 for unreadable pieces.
 */
export function analyze(fn) {
  const cp = new Int8Array(8).fill(-1), co = new Int8Array(8), ep = new Int8Array(12).fill(-1), eo = new Int8Array(12);
  const problems = [];
  const badCorners = [], badEdges = [];
  for (let i = 0; i < 8; i++) {
    const c = CORNER_FACELETS[i].map((k) => fn[k]);
    const ori = c.findIndex((v) => v === 0 || v === 3);
    let j = -1;
    if (ori >= 0) j = CORNER_COLORS.findIndex((cc) => cc[0] === c[ori] && cc[1] === c[(ori + 1) % 3] && cc[2] === c[(ori + 2) % 3]);
    if (j < 0) badCorners.push(i); else { cp[i] = j; co[i] = ori; }
  }
  for (let i = 0; i < 12; i++) {
    const a = fn[EDGE_FACELETS[i][0]], b = fn[EDGE_FACELETS[i][1]];
    let j = EDGE_COLORS.findIndex((ec) => ec[0] === a && ec[1] === b);
    if (j >= 0) { ep[i] = j; eo[i] = 0; continue; }
    j = EDGE_COLORS.findIndex((ec) => ec[0] === b && ec[1] === a);
    if (j >= 0) { ep[i] = j; eo[i] = 1; } else badEdges.push(i);
  }
  if (badCorners.length) problems.push({ kind: 'bad-corner', positions: badCorners });
  if (badEdges.length) problems.push({ kind: 'bad-edge', positions: badEdges });
  const dup = (arr) => { const seen = new Map(), out = []; arr.forEach((v, i) => { if (v < 0) return; if (seen.has(v)) out.push(seen.get(v), i); else seen.set(v, i); }); return [...new Set(out)]; };
  const dc = dup(cp), de = dup(ep);
  if (dc.length) problems.push({ kind: 'dup-corner', positions: dc });
  if (de.length) problems.push({ kind: 'dup-edge', positions: de });
  if (!problems.length) {
    if (co.reduce((a, b) => a + b, 0) % 3) problems.push({ kind: 'twist', positions: [] });
    if (eo.reduce((a, b) => a + b, 0) % 2) problems.push({ kind: 'flip', positions: [] });
    if (permParity(cp) !== permParity(ep)) problems.push({ kind: 'parity', positions: [] });
  }
  return { cp, co, ep, eo, problems };
}

/** Strict version for the solver: throws on an unsolvable state. */
export function toCubie(fn) {
  const a = analyze(fn);
  if (a.problems.length) throw new Error('unsolvable: ' + a.problems[0].kind);
  return a;
}
export function fromCubie({ cp, co, ep, eo }) {
  const f = solvedState();
  for (let i = 0; i < 8; i++) for (let n = 0; n < 3; n++) f[CORNER_FACELETS[i][(n + co[i]) % 3]] = CORNER_COLORS[cp[i]][n];
  for (let i = 0; i < 12; i++) for (let n = 0; n < 2; n++) f[EDGE_FACELETS[i][(n + eo[i]) % 2]] = EDGE_COLORS[ep[i]][n];
  return f;
}

/** Uniformly random solvable state (standard orientation). */
export function randomState(rng = Math.random) {
  const shuffle = (n) => { const a = Array.from({ length: n }, (_, i) => i); for (let i = n - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const cp = shuffle(8), ep = shuffle(12);
  if (permParity(cp) !== permParity(ep)) [ep[0], ep[1]] = [ep[1], ep[0]];
  const co = [], eo = [];
  let s = 0;
  for (let i = 0; i < 7; i++) { co[i] = Math.floor(rng() * 3); s += co[i]; }
  co[7] = (3 - (s % 3)) % 3;
  s = 0;
  for (let i = 0; i < 11; i++) { eo[i] = Math.floor(rng() * 2); s += eo[i]; }
  eo[11] = s % 2;
  return fromCubie({ cp, co, ep, eo });
}

/** A scramble as a move list: random face turns, never the same face twice in a row or a redundant opposite pair. */
export function randomScramble(len = 25, rng = Math.random) {
  const faces = 'URFDLB', out = [];
  let last = -1, prev = -1;
  while (out.length < len) {
    const f = Math.floor(rng() * 6);
    if (f === last) continue;
    if (prev >= 0 && f === prev && (last % 3) === (f % 3)) continue; // e.g. R L R
    out.push(faces[f] + ['', "'", '2'][Math.floor(rng() * 3)]);
    prev = last; last = f;
  }
  return out;
}

/**
 * Full check of a painted state for the editor. `f` uses 0..5 and 6 for blank.
 * Returns { ok, messages: [string], counts: [6], blanks }.
 */
export function validate(f, colorNames = ['white', 'red', 'green', 'yellow', 'orange', 'blue']) {
  const counts = [0, 0, 0, 0, 0, 0];
  let blanks = 0;
  for (let i = 0; i < 54; i++) { if (f[i] > 5) blanks++; else counts[f[i]]++; }
  const messages = [];
  if (blanks) messages.push(`${blanks} sticker${blanks === 1 ? ' is' : 's are'} still blank.`);
  const over = [], under = [];
  counts.forEach((c, k) => { if (c > 9) over.push(`${c - 9} too many ${colorNames[k]}`); else if (c < 9 && !blanks) under.push(`${9 - c} too few ${colorNames[k]}`); });
  if (over.length || under.length) messages.push(`Each colour needs exactly 9 stickers: ${[...over, ...under].join(', ')}.`);
  const n = normalize(f);
  if (!n) { messages.push('The six centres must all be different colours.'); return { ok: false, messages, counts, blanks }; }
  if (messages.length) return { ok: false, messages, counts, blanks };
  const a = analyze(n);
  const names = (list, src) => list.map((i) => src[i]).join(', ');
  for (const p of a.problems) {
    if (p.kind === 'bad-corner') messages.push(`Corner${p.positions.length > 1 ? 's' : ''} ${names(p.positions, CORNER_NAMES)}: these three colours can't meet on one corner. Check them against your cube.`);
    if (p.kind === 'bad-edge') messages.push(`Edge${p.positions.length > 1 ? 's' : ''} ${names(p.positions, EDGE_NAMES)}: these two colours can't share an edge. Check them against your cube.`);
    if (p.kind === 'dup-corner') messages.push(`Corners ${names(p.positions, CORNER_NAMES)} are the same piece twice.`);
    if (p.kind === 'dup-edge') messages.push(`Edges ${names(p.positions, EDGE_NAMES)} are the same piece twice.`);
    if (p.kind === 'twist') messages.push('One corner is twisted in place. Re-check the corner colours; on a real cube, twist one corner back.');
    if (p.kind === 'flip') messages.push('One edge is flipped in place. Re-check the edge colours; on a real cube, pop that edge out and flip it.');
    if (p.kind === 'parity') messages.push('Two pieces are swapped, which no sequence of turns can produce. Re-check for two stickers entered the wrong way round.');
  }
  return { ok: messages.length === 0, messages, counts, blanks };
}
