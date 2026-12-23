// solve-big.js — the reduction solver for big cubes (5×5 and 6×6, and up to 21×21 in principle).
// Its algorithm and step logic come from hero-999-dev/rubik-cube-solver (MIT, see
// src/vendor/big/LICENSE-rubik-cube-solver). The vendored files in src/vendor/big/ are
// that project's cube model, 3×3 finish and big-cube guide, unchanged except for import paths.
import { guideBig } from './vendor/big/guidebig.js';
import { puzzle } from './nxn.js';
import { normalize, analyze, isSolved as solved3 } from './cube.js';
import { solve as solveTwoPhase } from './twophase.js';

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

// ---------- making the lesson's route shorter ----------
// The lesson solver is written for teaching. To shorten it: (1) its whole-cube turns are folded into the
// moves that follow them, (2) turns on one axis are merged, (3) its 3×3 finish is replaced by the
// two-phase solver, and (4) it is run from many slightly different starts and the shortest is kept.

const isRotation = (m) => /^[xyz]/.test(m);

/** Per cube size: rotation folding and same-axis merging. */
const tools = new Map();
function toolsFor(P) {
  if (tools.has(P.N)) return tools.get(P.N);
  const n = P.N, names = Object.keys(P.MOVES);
  const identity = Uint8Array.from({ length: P.SIZE }, (_, i) => i);
  const byDest = new Map(names.filter((m) => !isRotation(m)).map((m) => [P.MOVES[m].dest.join(), m]));
  const cache = new Map();
  /** The move that, without the rotations `turned`, moves the same pieces as `m` would after them. */
  const fold = (turned, m) => {
    const key = turned.join(' ') + '|' + m;
    if (!cache.has(key)) {
      let d = Array.from(identity);
      const then = (dest) => { d = d.map((at) => dest[at]); };
      turned.forEach((r) => then(P.MOVES[r].dest));
      then(P.MOVES[m].dest);
      turned.slice().reverse().forEach((r) => { const inv = []; P.MOVES[r].dest.forEach((to, from) => { inv[to] = from; }); then(inv); });
      const found = byDest.get(d.join());
      if (!found) throw new Error('no move for a turned ' + m);
      cache.set(key, found);
    }
    return cache.get(key);
  };
  // For each axis: the shortest way to write every combination of layer turns (breadth-first over 4^N).
  const axes = [0, 1, 2].map((axis) => {
    const list = names.filter((m) => !isRotation(m) && P.MOVES[m].axis === axis).map((m) => {
      const v = new Array(n).fill(0);
      for (const l of P.MOVES[m].lidx) v[l] = ((P.MOVES[m].turns % 4) + 4) % 4;
      return { m, v };
    });
    const code = (v) => v.reduce((c, x) => c * 4 + x, 0);
    const best = new Map([[0, []]]), queue = [new Array(n).fill(0)];
    for (let h = 0; h < queue.length; h++) {
      const from = queue[h], words = best.get(code(from));
      for (const { m, v } of list) {
        const next = from.map((x, i) => (x + v[i]) % 4), c = code(next);
        if (!best.has(c)) { best.set(c, [...words, m]); queue.push(next); }
      }
    }
    return { vec: new Map(list.map((x) => [x.m, x.v])), best, code };
  });
  const t = { fold, axes };
  tools.set(n, t);
  return t;
}

/** Merge runs of turns on one axis (they commute) until nothing changes. No rotations in the input. */
export function compress(P, moves) {
  const { axes } = toolsFor(P);
  let out = moves;
  for (;;) {
    const next = [];
    for (let i = 0; i < out.length;) {
      const axis = P.MOVES[out[i]].axis, a = axes[axis], sum = new Array(P.N).fill(0);
      let j = i;
      for (; j < out.length && P.MOVES[out[j]].axis === axis; j++) a.vec.get(out[j]).forEach((x, k) => { sum[k] = (sum[k] + x) % 4; });
      const words = a.best.get(a.code(sum));
      next.push(...(words.length < j - i ? words : out.slice(i, j)));
      i = j;
    }
    if (next.length === out.length) return next;
    out = next;
  }
}

/** The lesson's stages up to the point where the cube behaves like a 3×3, rotations folded away. */
function reduction(P, facelets) {
  const n = P.N;
  const res = guideBig({ n, facelets: () => Array.from(facelets, (v) => LETTERS[v]) });
  if (!res.ok) return null;
  const { fold } = toolsFor(P);
  const turned = [], stages = [];
  for (const s of res.steps) {
    if (/^cube3\.|^big\.(as3|oll|pll)/.test(s.step)) break;
    const moves = [];
    for (const part of s.parts) for (const raw of part.moves) {
      if (isRotation(raw)) turned.push(raw);
      else moves.push(fold(turned, canon(raw, P, n)));
    }
    if (moves.length) stages.push({ id: s.step, label: LABELS[s.step] || s.step, moves: compress(P, moves) });
  }
  return { stages, length: stages.reduce((sum, s) => sum + s.moves.length, 0) };
}

/** The 3×3 that a reduced big cube behaves like: corners, one sticker of each edge, one of each centre. */
function to3x3(n, f) {
  const at = [0, 1, n - 1], out = new Uint8Array(54);
  for (let face = 0; face < 6; face++) for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) out[face * 9 + r * 3 + c] = f[face * n * n + at[r] * n + at[c]];
  return out;
}
function problem3(f3) {
  const c = normalize(f3);
  if (!c) return 'centres';
  const kinds = analyze(c).problems.map((p) => p.kind);
  return kinds.includes('flip') ? 'flip' : kinds.includes('parity') ? 'parity' : kinds[0] || null;
}

/** Even cubes only: the 4×4 parity algorithms with every inner half layer turned together. */
function parityAlg(n, kind) {
  const half = n / 2;
  const slices = (face, suffix) => Array.from({ length: half - 1 }, (_, i) => `${i + 2}${face}${suffix}`);
  const uw = half === 2 ? 'Uw2' : `${half}Uw2`;
  const alg = kind === 'flip'
    ? "r2 B2 U2 l U2 r' U2 r U2 F2 r F2 l' B2 r2"
    : 'r2 U2 r2 w r2 w';
  return alg.split(' ').flatMap((t) => {
    if (t === 'w') return [uw];
    const m = /^([rl])(2|')?$/.exec(t);
    return m ? slices(m[1].toUpperCase(), m[2] || '') : [t];
  });
}

/** Turn a reduction into a whole solution: fix any even-cube parity, then finish as a 3×3. */
function finish(P, facelets, red) {
  const n = P.N;
  let f = facelets;
  const stages = red.stages.slice();
  for (const s of stages) f = P.applyAll(f, s.moves);
  for (let guard = 0; guard < 2; guard++) {
    const kind = problem3(to3x3(n, f));
    if (!kind) break;
    if (n % 2 || (kind !== 'flip' && kind !== 'parity')) return null;
    const moves = parityAlg(n, kind).map((m) => canon(m, P, n));
    stages.push({ id: 'big.' + kind, label: kind === 'flip' ? LABELS['big.oll'] : LABELS['big.pll'], moves });
    f = P.applyAll(f, moves);
  }
  const f3 = to3x3(n, f);
  if (!solved3(f3)) {
    if (problem3(f3)) return null;
    stages.push({ id: 'solution', label: 'Finish as a 3×3', moves: solveTwoPhase(normalize(f3), { maxTime: 300 }) });
  }
  const moves = stages.flatMap((s) => s.moves);
  if (!P.isSolved(P.applyAll(facelets, moves))) return null;
  return { stages, moves };
}

/**
 * Solve a big cube given our facelets (face-major U R F D L B, row-major, values 0..5).
 * Spends about `searchMs` looking for a shorter route.
 */
export function solveBig(n, facelets, { searchMs = 2500 } = {}) {
  const P = puzzle(n);
  const kicks = Object.keys(P.MOVES).filter((m) => !isRotation(m));
  const tries = [];
  const deadline = Date.now() + searchMs;
  let seed = 1;
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  for (let i = 0; i < 2000 && (i < 3 || Date.now() < deadline); i++) {
    // a few extra turns first: the lesson solver then meets different cases and takes a different route
    const kick = i ? Array.from({ length: 1 + (i % 3) }, () => kicks[(random() * kicks.length) | 0]) : [];
    const red = reduction(P, P.applyAll(facelets, kick));
    if (!red) continue;
    if (kick.length) red.stages.unshift({ id: 'setup', label: 'Opening turns', moves: kick });
    tries.push({ ...red, length: red.length + kick.length });
    if (tries.length > 40) { tries.sort((a, b) => a.length - b.length); tries.length = 8; }
  }
  tries.sort((a, b) => a.length - b.length);
  let best = null;
  for (const red of tries.slice(0, 4)) {
    const out = finish(P, Uint8Array.from(facelets), red);
    if (out && (!best || out.moves.length < best.moves.length)) best = out;
  }
  if (!best) return { ok: false, error: 'The solver could not finish this state.' };
  return { ok: true, ...best };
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
