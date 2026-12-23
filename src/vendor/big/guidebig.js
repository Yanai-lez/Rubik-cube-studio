// The guided solve of a big cube (4x4 … 21x21), the way its lesson teaches (lessons/big.js): the centres
// in bars, the edges paired, then the cube turned like a 3x3 (guide.js does that part).
//
// The state is followed as the 6·n² colours. Each stage counts what it has built (stickers of one colour
// on a face, wings paired) and looks for the few units (the lesson's algorithm on any of its slices,
// after the turns that line the bar or the piece up; or a move that only gets a piece ready) that build
// one more without losing any. The search reads only the stickers a stage counts.

import { Cube, FACES, DEFAULT_COLORS, faceCell, invertMove, mergeTurns } from './cube.js';
import { solve3, stepsOf } from './guide.js';

const engines = new Map();
export function engineOf(n) {
  if (engines.has(n)) return engines.get(n);
  const N2 = n * n, size = 6 * N2;
  const ids = Array.from({ length: size }, (_, i) => i);
  const perms = new Map();
  const permOf = (move) => {
    let p = perms.get(move);
    if (!p) { p = Int16Array.from(new Cube(n).setFacelets(ids).apply(move).facelets()); perms.set(move, p); }
    return p;
  };
  const compose = (moves) => {
    let p = Int16Array.from(ids);
    for (const m of moves) { const q = permOf(m); const o = new Int16Array(size); for (let i = 0; i < size; i++) o[i] = p[q[i]]; p = o; }
    return p;
  };
  const at = (f, r, c) => FACES.indexOf(f) * N2 + r * n + c;
  const centre = {};
  for (const f of FACES) { centre[f] = []; for (let r = 1; r < n - 1; r++) for (let c = 1; c < n - 1; c++) centre[f].push(at(f, r, c)); }
  const e = { n, size, permOf, compose, at, centre, unit: (id, moves) => ({ id, moves, perm: compose(moves) }) };
  engines.set(n, e);
  return e;
}
export const turn = (s, p) => { const o = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) o[i] = s[p[i]]; return o; };
const TURNS = (face) => [[], [face], [face + '2'], [face + "'"]];
const layerOf = (u) => u.moves[0].replace(/['2]/g, '');

// The best path of one unit, else of two, else of two free units and one more.
// rate(get) → a number above the present one, or -1; get(i) is the colour at sticker i after the path.
function improve(s, units, free, rate, deep = 3) {
  let best = null, top = -1;
  const leaf = (path, get) => { const v = rate(get); if (v > top) { top = v; best = path; } };
  for (const u of units) leaf([u], (i) => s[u.perm[i]]);
  if (best || deep < 2) return best;
  for (const a of units) {
    const sa = turn(s, a.perm);
    for (const u of units) if (u !== a) leaf([a, u], (i) => sa[u.perm[i]]);
  }
  if (best || deep < 3) return best;
  for (const a of free) {
    const sa = turn(s, a.perm);
    for (const b of free) {
      if (layerOf(a) === layerOf(b)) continue;
      const sb = turn(sa, b.perm);
      for (const u of units) if (u !== b) leaf([a, b, u], (i) => sb[u.perm[i]]);
    }
  }
  return best;
}

// ---------- the centres ----------
// Fills `face` with colour `col` from the lines of `from`: bars (the lesson's slice, the face's half turn,
// the slice back, after turns of both faces that line the bar up with a gap) and free units that bring
// the colour into a line of `from` without touching what is kept.
function fillCentre(e, s, out, { step, face, col, from, bars, free, keep, ok }) {
  const { n, centre } = e;
  const T = centre[face], F = centre[from];
  const lines = []; // the centre block of `from` by lines, indexed from its edge
  for (let i = 1; i < n - 1; i++) {
    lines.push({ i, cells: Array.from({ length: n - 2 }, (_, j) => e.at(from, i, j + 1)) });
    lines.push({ i, cells: Array.from({ length: n - 2 }, (_, j) => e.at(from, j + 1, i)) });
  }
  const tLines = []; // and of the face to fill
  for (let i = 1; i < n - 1; i++) {
    tLines.push({ i, cells: Array.from({ length: n - 2 }, (_, j) => e.at(face, i, j + 1)) });
    tLines.push({ i, cells: Array.from({ length: n - 2 }, (_, j) => e.at(face, j + 1, i)) });
  }
  const count = (get, cells) => { let k = 0; for (const i of cells) if (get(i) === col) k++; return k; };
  const kept = (get) => keep.every(({ cells, col: c }) => cells.every((i) => get(i) === c));
  // How good the best line of `from` is for a gap the face shows (a line of the same distance from
  // the edge, either side, that is not full yet).
  const gapsOf = (get) => {
    const gaps = new Set();
    for (const l of tLines) if (count(get, l.cells) < n - 2) { gaps.add(l.i); gaps.add(n - 1 - l.i); }
    return gaps;
  };
  const lineScore = (get, gaps) => {
    let best = 0;
    for (const l of lines) if (gaps.has(l.i)) best = Math.max(best, count(get, l.cells));
    return best;
  };
  const W = 1000;
  for (let guard = 0; guard < 4 * T.length + 50; guard++) {
    const get0 = (i) => s[i];
    const have = count(get0, T);
    if (have === T.length) return s;
    const gaps = gapsOf(get0);
    const now = have * W + lineScore(get0, gaps);
    // More pieces on the face win; with as many, a better line on the front (its gaps are the same).
    const rate = (get) => {
      const c = count(get, T);
      if (c < have) return -1;
      const v = c > have ? c * W : c * W + lineScore(get, gaps);
      if (v <= now || !kept(get) || (ok && !ok(get))) return -1;
      return v;
    };
    let path = improve(s, [...bars, ...free], free, rate, 1);
    // No bar fits: one piece at a time with a three-piece swap (the last pieces of a face).
    if (!path) {
      const cy = bestCycle(e, s, face, col, keep);
      if (cy) { out.push({ step, id: 'guide.piece', moves: cy.moves }); s = turn(s, e.compose(cy.moves)); continue; }
      path = improve(s, [...bars, ...free], free, rate, 3);
    }
    if (!path) return null;
    for (const u of path) { out.push({ step, id: bars.includes(u) ? u.id : 'guide.out', moves: u.moves }); s = turn(s, u.perm); }
  }
  return null;
}

// ---------- one piece at a time ----------
// A three-piece swap of centre pieces: cR U kR U' cR' U kR' U' takes one piece of the front's column c
// up into the top (and moves two more centre pieces); edges and corners do not count in this stage.
// Held any of the 24 ways and with the top turned first (each undone after), it reaches every place.
const cycleBase = new Map();
function cyclesOf(e) {
  if (cycleBase.has(e.n)) return cycleBase.get(e.n);
  const { n } = e, cen = new Set(Object.values(e.centre).flat()), base = [];
  for (let c = 2; c < n; c++) for (let k = 2; k < n; k++) for (const q of ['', '2', "'"]) for (const u of ['U', "U'"]) {
    const B = [u, k + 'R' + q, invertMove(u)];
    const C = [c + 'R', ...B, c + "R'", ...B.slice().reverse().map(invertMove)];
    for (const moves of [C, C.slice().reverse().map(invertMove)]) {
      const p = e.compose(moves), pairs = [];
      for (const i of cen) if (p[i] !== i) pairs.push([i, p[i]]);
      if (pairs.length === 3) base.push({ moves, pairs });
    }
  }
  const setups = [];
  for (const r of ROT24) for (const a of ['', 'U', 'U2', "U'"]) {
    const moves = [...(r ? r.split(' ') : []), ...(a ? [a] : [])];
    setups.push({ moves, perm: e.compose(moves) });
  }
  const out = { base, setups, byFace: new Map() };
  cycleBase.set(e.n, out);
  return out;
}
// The swaps (held and turned) that put a piece on this face, as flat lists: to, from (three of each).
function cyclesTo(e, face) {
  const all = cyclesOf(e);
  if (all.byFace.has(face)) return all.byFace.get(face);
  const inT = new Uint8Array(e.size);
  for (const i of e.centre[face]) inT[i] = 1;
  const to = [], from = [], which = [];
  all.setups.forEach((S, si) => all.base.forEach((b, bi) => {
    if (!b.pairs.some(([d]) => inT[S.perm[d]])) return;
    for (const [d, src] of b.pairs) { to.push(S.perm[d]); from.push(S.perm[src]); }
    which.push(si, bi);
  }));
  const out = { to: Int16Array.from(to), from: Int16Array.from(from), which, inT };
  all.byFace.set(face, out);
  return out;
}
// The swap that brings most pieces of colour col onto face (and moves nothing kept), with its moves.
function bestCycle(e, s, face, col, keep) {
  const { setups, base } = cyclesOf(e);
  const { to, from, which, inT } = cyclesTo(e, face);
  const keepCol = new Int16Array(e.size).fill(-1);
  for (const k of keep) for (const i of k.cells) keepCol[i] = k.col;
  let best = -1, top = 0;
  for (let j = 0, m = which.length / 2; j < m; j++) {
    let gain = 0, bad = false;
    for (let x = 3 * j; x < 3 * j + 3; x++) {
      const a = to[x], b = from[x];
      if (keepCol[a] >= 0 && s[b] !== keepCol[a]) { bad = true; break; }
      if (inT[a]) gain += (s[b] === col) - (s[a] === col);
    }
    if (!bad && gain > top) { top = gain; best = j; }
  }
  if (best < 0) return null;
  const S = setups[which[2 * best]], b = base[which[2 * best + 1]];
  return { moves: mergeTurns([...S.moves, ...b.moves, ...S.moves.slice().reverse().map(invertMove)]) };
}

// The bars of one lesson case on every inner slice: turns of the face being filled and of the front
// line the bar up (the lesson's case with the front turned first is its own case).
function barUnits(e, alg, target, front, ids) {
  const { n } = e, out = [];
  for (let d = 2; d < n; d++) {
    if (n % 2 && d === (n + 1) / 2) continue; // never the middle slice: it would move an odd cube's fixed centres
    for (const a of TURNS(target)) for (const b of TURNS(front)) {
      const moves = [...a, ...b, ...alg(d)];
      out.push(e.unit(b.length ? ids[1] : ids[0], moves));
    }
  }
  return out;
}
const sliceUnits = (e, face) => {
  const out = [];
  for (let d = 2; d < e.n; d++) { if (e.n % 2 && d === (e.n + 1) / 2) continue; for (const q of ['', '2', "'"]) out.push(e.unit('guide.out', [d + face + q])); }
  return out;
};
const faceUnits = (e, faces) => faces.flatMap((f) => TURNS(f).slice(1).map((t) => e.unit('guide.out', t)));
const swapUnits = (e, algs) => { const out = []; for (let d = 2; d < e.n; d++) { if (e.n % 2 && d === (e.n + 1) / 2) continue; for (const a of algs) out.push(e.unit('guide.out', a(d))); } return out; };

const ROT24 = ['', 'y', 'y2', "y'", 'x', 'x y', 'x y2', "x y'", 'x2', 'x2 y', 'x2 y2', "x2 y'", "x'", "x' y", "x' y2", "x' y'", 'z', 'z y', 'z y2', "z y'", "z'", "z' y", "z' y2", "z' y'"];
// Colours as numbers (a char's code), the state as a Uint8Array of them.
const C = Object.fromEntries([...'WYGRBO'].map((ch) => [ch, ch.charCodeAt(0)]));
export const code = (list) => Uint8Array.from(list, (ch) => ch.charCodeAt(0));
const SCHEME = ['G', 'R', 'B', 'O'].map((ch) => C[ch]); // F R B L of a solved cube, white on top

// The centres, as the lesson builds them. s: colours (one char each), moves pushed onto out.
export function bigCentres(n, s, out) {
  const e = engineOf(n);
  if (!(s instanceof Uint8Array)) s = code(s);
  const odd = n % 2 === 1, mid = (n - 1) / 2;
  const centreCol = (s, f) => s[e.at(f, mid, mid)];
  const hold = (step, moves) => { if (!moves.length) return; out.push({ step, id: 'guide.hold', moves }); s = turn(s, e.compose(moves)); };
  const whole = (f, col) => ({ cells: e.centre[f], col });
  // White on top: an odd cube is held so; an even one has white put on top.
  if (odd) {
    const r = ROT24.find((r) => centreCol(turn(s, e.compose(r ? r.split(' ') : [])), 'U') === C.W);
    hold('big.c1', r ? r.split(' ') : []);
  }
  const barsUF = barUnits(e, (d) => [d + 'R', 'U2', d + "R'"], 'U', 'F', ['big.bar', 'big.bar.turn']);
  const DF = (d) => [d + 'R', 'F2', d + "R'"]; // the bottom's line into the front, the top untouched
  const freeC = [...faceUnits(e, ['F', 'R', 'L', 'B', 'D']), ...sliceUnits(e, 'U'), ...swapUnits(e, [DF])];
  s = fillCentre(e, s, out, { step: 'big.c1', face: 'U', col: C.W, from: 'F', bars: barsUF, free: freeC, keep: [] });
  if (!s) return null;
  // Yellow on top, white below.
  hold('big.c2', ['x2']);
  s = fillCentre(e, s, out, { step: 'big.c2', face: 'U', col: C.Y, from: 'F', bars: barsUF, free: freeC, keep: [whole('D', C.W)] });
  if (!s) return null;
  // The sides, white on top again: the first one on the left, from the front's rows.
  hold('big.sides', ['x2']);
  const sideCount = (f, c) => e.centre[f].filter((i) => s[i] === c).length;
  const first = odd ? centreCol(s, 'L') : SCHEME.reduce((a, c) => (sideCount('L', c) > sideCount('L', a) ? c : a), SCHEME[0]);
  const slice = (d, f, q, back) => [d + 'U' + q, f + '2', d + 'U' + back];
  const barsL = barUnits(e, (d) => slice(d, 'L', '', "'"), 'L', 'F', ['big.row', 'big.row.turn']);
  const swaps = (faces) => swapUnits(e, faces.flatMap((f) => [(d) => slice(d, f, '', "'"), (d) => slice(d, f, "'", '')]));
  const keepUD = [whole('U', C.W), whole('D', C.Y)];
  s = fillCentre(e, s, out, { step: 'big.sides', face: 'L', col: first, from: 'F', bars: barsL, free: [...faceUnits(e, ['F', 'R', 'B']), ...swaps(['F', 'R', 'B'])], keep: keepUD });
  if (!s) return null;
  // The first side goes to the back; the next colour (as on a solved cube) fills the left.
  hold('big.sides', ['y']);
  const next = SCHEME[(SCHEME.indexOf(first) + 1) % 4];
  s = fillCentre(e, s, out, { step: 'big.sides', face: 'L', col: next, from: 'F', bars: barsL, free: [...faceUnits(e, ['F', 'R']), ...swaps(['F', 'R'])], keep: [...keepUD, whole('B', first)] });
  if (!s) return null;
  // The last two: the right one from the front's rows; the front is then whole too.
  const right = SCHEME[(SCHEME.indexOf(first) + 3) % 4];
  const barsR = barUnits(e, (d) => slice(d, 'R', "'", ''), 'R', 'F', ['big.row', 'big.row.turn']);
  s = fillCentre(e, s, out, { step: 'big.last', face: 'R', col: right, from: 'F', bars: barsR, free: faceUnits(e, ['F']), keep: [...keepUD, whole('B', first), whole('L', next)] });
  return s;
}

// ---------- the edges ----------
// Each edge place as its wings: the sticker on one face and the one on the other, along the edge.
const slotsCache = new Map();
function slotsOf(e) {
  if (slotsCache.has(e.n)) return slotsCache.get(e.n);
  const { n } = e, where = new Map();
  for (const f of FACES) for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    const key = faceCell(f, r, c, n).join();
    if (!where.has(key)) where.set(key, []);
    where.get(key).push(e.at(f, r, c));
  }
  const slots = [];
  for (const name of ['UF', 'UR', 'UB', 'UL', 'DF', 'DR', 'DB', 'DL', 'FR', 'FL', 'BR', 'BL']) {
    const [f, g] = name, wings = [];
    for (const cells of where.values()) {
      if (cells.length !== 2) continue;
      const a = cells.find((i) => FACES[Math.floor(i / (n * n))] === f), b = cells.find((i) => FACES[Math.floor(i / (n * n))] === g);
      if (a !== undefined && b !== undefined) wings.push([a, b]);
    }
    slots.push({ name, wings });
  }
  slotsCache.set(n, slots);
  return slots;
}
// How many wings of an edge place stand paired: the most that show the same two colours; on an odd cube
// the ones that show the colours of the middle piece (which never leaves its edge place).
const SCORE_KEYS = new Int32Array(16);
function slotScore(wings, get, odd) {
  if (odd) {
    const [ma, mb] = wings[(wings.length - 1) / 2], a0 = get(ma), b0 = get(mb);
    let k = 0;
    for (const [a, b] of wings) if (get(a) === a0 && get(b) === b0) k++;
    return k;
  }
  const keys = SCORE_KEYS;
  let most = 0;
  for (let x = 0; x < wings.length; x++) {
    const k = get(wings[x][0]) * 256 + get(wings[x][1]);
    keys[x] = k;
    let v = 1;
    for (let y = 0; y < x; y++) if (keys[y] === k) v++;
    if (v > most) most = v;
  }
  return most;
}
const OUTER = FACES.flatMap((f) => [f, f + '2', f + "'"]);

// A three-piece swap of edge pieces: kR U R U' kR' U R' U' (its kin and their reverses) moves three pieces of one ring
// and, of the rest, only centre pieces of one colour among themselves. For each ring a table: which
// three places it cycles when the cube is held some way and one turn (outer or inner) is made first.
// Inner first turns are kept only where the centre pieces the swap moves stay on one face.
const tableCache = new Map();
function wingTables(e, slots) {
  if (tableCache.has(e.n)) return tableCache.get(e.n);
  const { n } = e, nn = n * n, full = n - 2, solved = code(new Cube(n).facelets()), cen = new Set(Object.values(e.centre).flat());
  const placeOf = new Int16Array(e.size).fill(-1);
  slots.forEach(({ wings }, j) => wings.forEach(([a, b], w) => { placeOf[a] = j * 64 + w; placeOf[b] = j * 64 + w; }));
  const base = [];
  for (let k = 2; k < n; k++) for (const p of ['', "'", '2']) for (const X of ['U', "U'"]) for (const Y of ['R', "R'", 'R2', 'L', "L'", 'L2']) {
    const A = [k + 'R' + p], B = [X, Y, invertMove(X)];
    const fwd = [...A, ...B, ...A.map(invertMove), ...B.slice().reverse().map(invertMove)];
    for (const moves of [fwd, fwd.slice().reverse().map(invertMove)]) {
      const P = e.compose(moves), pairs = [], still = [];
      let ok = true;
      for (let i = 0; i < e.size && ok; i++) {
        if (P[i] === i) continue;
        if (cen.has(i)) { if (solved[P[i]] !== solved[i]) ok = false; else still.push([i, P[i]]); } else if (placeOf[i] < 0) ok = false; else pairs.push([i, P[i]]);
      }
      if (ok && pairs.length === 6) base.push({ moves, pairs, still });
    }
  }
  const ringOf = (pid) => Math.min(pid & 63, full - 1 - (pid & 63));
  const tables = Array.from({ length: Math.ceil(full / 2) }, () => new Map());
  for (const b of base) b.ring = ringOf(placeOf[b.pairs[0][0]]);
  // For each ring: held any way, after one outer turn or a turn of one of the ring's two slices.
  for (let o = 0; o < tables.length; o++) {
    const mine = base.filter((b) => b.ring === o), firsts = [[], ...OUTER.map((m) => [m])];
    for (const k of new Set([o + 2, n - 1 - o])) for (const f of ['U', 'R', 'F']) for (const p of ['', "'", '2']) firsts.push([k + f + p]);
    for (const r of ROT24) for (const t of firsts) {
    const setup = [...(r ? r.split(' ') : []), ...t], S = e.compose(setup);
    for (const b of mine) {
      if (b.still.some(([d, src]) => Math.floor(S[d] / nn) !== Math.floor(S[src] / nn))) continue;
      const next = new Map();
      for (const [d, src] of b.pairs) next.set(placeOf[S[src]], placeOf[S[d]]);
      if (next.size !== 3) continue;
      const a = Math.min(...next.keys()), key = a + ',' + next.get(a) + ',' + next.get(next.get(a)), table = tables[ringOf(a)];
      if (!table.has(key)) table.set(key, mergeTurns([...setup, ...b.moves, ...setup.slice().reverse().map(invertMove)]));
    }
    }
  }
  const out = { tables, placeOf };
  tableCache.set(e.n, out);
  return out;
}
// Which sticker of each edge piece leads: a piece never shows its colours the other way round in the
// same place, so following one piece through every turn marks, in each place, the sticker its first
// colour lands on. Per ring (index o and its mirror).
const leadCache = new Map();
function leadOf(e, slots, o) {
  const key = e.n + ':' + o;
  if (leadCache.has(key)) return leadCache.get(key);
  const lead = new Int8Array(e.size).fill(-1), inv = [];
  for (const f of ['U', 'R', 'F']) for (let k = 1; k < e.n; k++) {
    const p = e.permOf(k === 1 ? f : k + f), q = new Int16Array(e.size);
    for (let x = 0; x < e.size; x++) q[p[x]] = x;
    inv.push(q);
  }
  const [a0, b0] = slots[0].wings[o], queue = [[a0, b0]];
  lead[a0] = 1; lead[b0] = 0;
  while (queue.length) {
    const [a, b] = queue.pop();
    for (const q of inv) { const na = q[a], nb = q[b]; if (lead[na] < 0) { lead[na] = 1; lead[nb] = 0; queue.push([na, nb]); } }
  }
  leadCache.set(key, lead);
  return lead;
}
// The last edges once no unit pairs one more: each place gets its colour pair (whole places keep theirs,
// the rest the free pair most of their pieces show; an odd cube's the middle piece's). Per ring: if its
// pieces stand in an odd order the flip on its slice, then three-piece swaps that each put one or two
// pieces home.
function finishEdges(e, s, slots, odd, out, step) {
  const { n } = e, full = n - 2, m = Math.floor(full / 2);
  const reads = (j) => slots[j].wings.map(([a, b]) => [s[a], s[b]]);
  const same = (x) => x.every(([p, q]) => p === x[0][0] && q === x[0][1]);
  const target = new Array(12).fill(null), used = new Set();
  const key = (p, q) => Math.min(p, q) * 256 + Math.max(p, q);
  for (let j = 0; j < 12; j++) {
    const r = reads(j);
    if (odd) target[j] = r[m];
    else if (same(r)) target[j] = r[0];
    if (target[j]) used.add(key(...target[j]));
  }
  if (!odd) {
    const solved = code(new Cube(n).facelets()), free = [];
    for (const { wings: [[a, b]] } of slots) { const k = key(solved[a], solved[b]); if (!used.has(k)) free.push([solved[a], solved[b]]); }
    const open = target.map((x, j) => (x ? -1 : j)).filter((j) => j >= 0);
    const fitOf = (j, [p, q]) => { let ab = 0, ba = 0; for (const [x, y] of reads(j)) { if (x === p && y === q) ab++; if (x === q && y === p) ba++; } return ab >= ba ? [ab, [p, q]] : [ba, [q, p]]; };
    // Few open places: every way of giving them the free pairs is tried; many: the best fit first.
    if (open.length > 7) {
      const left = free.slice();
      const todo = open.slice();
      while (todo.length) {
        let top = -1, at = null;
        for (const j of todo) for (const [x, pq] of left.entries()) { const [v, tq] = fitOf(j, pq); if (v > top) { top = v; at = [j, x, tq]; } }
        target[at[0]] = at[2];
        todo.splice(todo.indexOf(at[0]), 1);
        left.splice(at[1], 1);
      }
    } else {
    let best = -1, pick = null;
    const go = (d, left, sum, got) => {
      if (d === open.length) { if (sum > best) { best = sum; pick = got.slice(); } return; }
      for (let x = 0; x < left.length; x++) {
        const [v, tq] = fitOf(open[d], left[x]);
        got.push(tq); go(d + 1, left.filter((_, y) => y !== x), sum + v, got); got.pop();
      }
    };
    go(0, free, 0, []);
    open.forEach((j, x) => { target[j] = pick[x]; });
    }
  }
  const { tables } = wingTables(e, slots);
  for (let o = 0; o < m; o++) {
    const lead = leadOf(e, slots, o), pos = [];
    slots.forEach((_, j) => { for (const w of [o, full - 1 - o]) pos.push(j * 64 + w); });
    // Where the piece in each place belongs (place id to place id).
    const homes = () => {
      const home = new Map();
      for (const p of pos) {
        const [a, b] = slots[p >> 6].wings[p & 63], first = lead[a] === 1 ? s[a] : s[b];
        for (const q of pos) {
          const jj = q >> 6, [aa] = slots[jj].wings[q & 63];
          if (key(...target[jj]) === key(s[a], s[b]) && (lead[aa] === 1 ? target[jj][0] : target[jj][1]) === first) home.set(p, q);
        }
      }
      return home.size === pos.length && new Set(home.values()).size === pos.length ? home : null;
    };
    let home = homes();
    if (!home) return null;
    let cycles = 0;
    const seen = new Set();
    for (const x of pos) { if (seen.has(x)) continue; cycles++; for (let y = x; !seen.has(y); y = home.get(y)) seen.add(y); }
    if ((pos.length - cycles) % 2) {
      const k = o + 2, moves = `${k}R2 B2 U2 ${k}L U2 ${k}R' U2 ${k}R U2 F2 ${k}R F2 ${k}L' B2 ${k}R2`.split(' ');
      out.push({ step, id: 'guide.ring', moves });
      s = turn(s, e.compose(moves));
      home = homes();
      if (!home) return null;
    }
    for (let guard = 0; guard < 48; guard++) {
      const wrong = pos.filter((p) => home.get(p) !== p);
      if (!wrong.length) break;
      // A piece p goes home to q, q's piece on to r (its home when the table has that swap, else another
      // wrong place), r's piece to p.
      const lookup = (p, q, r) => { const a = Math.min(p, q, r), nx = new Map([[p, q], [q, r], [r, p]]); return tables[o].get(a + ',' + nx.get(a) + ',' + nx.get(nx.get(a))); };
      let moves = null;
      for (const p of wrong) {
        const q = home.get(p), r0 = home.get(q);
        for (const r of [r0, ...wrong]) if (r !== p && r !== q && wrong.includes(r) && (moves = lookup(p, q, r))) break;
        if (moves) break;
      }
      // No swap reaches two pieces of one edge place at once: the piece that belongs in one of them comes
      // home from another place, the piece it pushes out goes to a third (whole) place, and the next swap
      // finds the wrong pieces apart.
      if (!moves) {
        const slot = (x) => x >> 6;
        for (const b of wrong) {
          if (!wrong.some((x) => x !== b && slot(x) === slot(b))) continue;
          for (const c of wrong) {
            if (slot(c) === slot(b) || home.get(c) !== b) continue;
            for (const x of pos) if (home.get(x) === x && slot(x) !== slot(b) && slot(x) !== slot(c) && (moves = lookup(b, x, c))) break;
            if (moves) break;
          }
          if (moves) break;
        }
      }
      // Still none: a piece goes home through a place that stands right (its piece moves on and is put
      // back by a later swap).
      if (!moves) for (const p of wrong) {
        const q = home.get(p);
        for (const r of pos) if (r !== p && r !== q && !wrong.includes(r) && (moves = lookup(p, q, r))) break;
        if (moves) break;
      }
      if (!moves) return null;
      out.push({ step, id: 'guide.wing', moves });
      s = turn(s, e.compose(moves));
      home = homes();
      if (!home) return null;
    }
  }
  for (let j = 0; j < 12; j++) if (!same(reads(j))) return null;
  return s;
}

// The edges paired as the lesson does: a slice brings a piece next to its partner, R U R' puts the edge
// away, the slice goes back (the top's and the bottom's version); the last two with the lesson's
// 2D R F' U R' F 2D'; the last edge's rings that stand the other way round with the flip on one slice.
// Each find is the outer turns that line the pieces up (up to three) and one of these units.
export function bigEdges(n, s, out) {
  const e = engineOf(n), slots = slotsOf(e), odd = n % 2 === 1, h = Math.floor(n / 2);
  if (!(s instanceof Uint8Array)) s = code(s);
  const units = [];
  for (let k = 2; k < n; k++) {
    if (odd && k === h + 1) continue; // the middle piece of an odd cube's edge stays where it is
    units.push(e.unit(k === h && h > 2 ? 'big.edges.inner' : 'big.edges.top', [k + "U'", 'R', 'U', "R'", k + 'U']));
    units.push(e.unit('big.edges.bottom', [k + 'D', 'R', 'U', "R'", k + "D'"]));
    units.push(e.unit(k === h && h > 2 ? 'big.edges2.inner' : 'big.edges2.two', [k + 'D', 'R', "F'", 'U', "R'", 'F', k + "D'"]));
  }
  // The lesson's flip on one slice: the two pieces of that ring in the top front edge swap places (the
  // centres keep their colours). The last edge may show some of its rings this way round.
  if (n > 4) for (let k = 2; k <= h; k++) units.push(e.unit('guide.ring', `${k}R2 B2 U2 ${k}L U2 ${k}R' U2 ${k}R U2 F2 ${k}R F2 ${k}L' B2 ${k}R2`.split(' ')));
  // The edge places each unit moves wings of (only those change the count).
  for (const u of units) u.slots = slots.map((sl, j) => j).filter((j) => slots[j].wings.some(([a, b]) => u.perm[a] !== a || u.perm[b] !== b));
  const full = n - 2, W = 1000;
  const scoreAll = (get) => { let total = 0, whole = 0; for (const { wings } of slots) { const v = slotScore(wings, get, odd); total += v; if (v === full) whole++; } return { total, whole }; };
  for (let guard = 0; guard < 12 * n * 4; guard++) {
    const now = scoreAll((i) => s[i]);
    if (now.whole === 12) return s;
    const step = now.whole >= 10 ? (odd ? 'big.edges2odd' : 'big.edges2') : 'big.edges';
    let best = null, top = 0;
    // The gain of each unit after the outer turns in path (state x).
    const tryAll = (x, path) => {
      const old = (i) => x[i], was = slots.map(({ wings }) => slotScore(wings, old, odd));
      for (const u of units) {
        const nu = (i) => x[u.perm[i]];
        let gain = 0;
        for (const j of u.slots) {
          const a = was[j], b = slotScore(slots[j].wings, nu, odd);
          gain += (b - a) + W * ((b === full) - (a === full));
        }
        if (gain > top) { top = gain; best = { moves: path.slice(), u }; }
      }
    };
    const dive = (x, path, left) => {
      if (left === 0) return tryAll(x, path);
      for (const m of OUTER) {
        if (path.length && path[path.length - 1][0] === m[0]) continue;
        path.push(m);
        dive(turn(x, e.permOf(m)), path, left - 1);
        path.pop();
      }
    };
    for (let d = 0; d <= 3 && !best; d++) dive(s, [], d);
    // No unit pairs one more: the last edges piece by piece.
    if (!best) {
      const done = finishEdges(e, s, slots, odd, out, step);
      if (done) return done;
    }
    if (!best) return null;
    if (best.moves.length) out.push({ step, id: 'guide.out', moves: best.moves });
    out.push({ step, id: best.u.id, moves: best.u.moves });
    s = turn(s, e.compose([...best.moves, ...best.u.moves]));
  }
  return null;
}

// ---------- the reduced cube turned like a 3x3 ----------
// Its 54 stickers: the corner, edge and centre stickers of each face (an inner row and column stands for
// all of them), as home face letters.
const FACE_OF = Object.fromEntries(Object.entries(DEFAULT_COLORS).map(([f, c]) => [c.charCodeAt(0), f]));
function as3(n, s) {
  const at = [0, 1, n - 1], out = [];
  for (let f = 0; f < 6; f++) for (const r of at) for (const c of at) out.push(FACE_OF[s[f * n * n + r * n + c]]);
  return out;
}
// The lesson's two fixes of an even cube, held as the 3x3 steps hold it (yellow on top): the yellow
// cross that no FRURUF makes gets an edge flipped (r2 B2 U2 l U2 r' U2 r U2 F2 r F2 l' B2 r2, wide);
// the last layer that no algorithm finishes gets UF and UB swapped (r2 U2 r2 Uw2 r2 u2).
function parityOf(n) {
  const h = Math.floor(n / 2), W = h === 2 ? 'Rw' : h + 'Rw', L = h === 2 ? 'Lw' : h + 'Lw';
  const r2 = n === 4 ? '2R2' : `${W}2 R2`, Uw2 = n === 4 ? 'Uw2' : `${h}Uw2`, u2 = n === 4 ? '2U2' : `${h}Uw2 U2`;
  return {
    flip: `${W}2 B2 U2 ${L} U2 ${W}' U2 ${W} U2 F2 ${W} F2 ${L}' B2 ${W}2`.split(' '),
    swap: `${r2} U2 ${r2} ${Uw2} ${r2} ${u2}`.split(' '),
  };
}

export const BIG_GUIDED = [4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21];

// guideBig(puzzle) → { ok, steps, solved } like guide(): a big cube (its model, left as it is) solved
// as its lesson teaches, from the state it is in.
export function guideBig(puzzle) {
  const n = puzzle.n;
  if (!BIG_GUIDED.includes(n)) return { ok: false };
  const e = engineOf(n), out = [];
  let s = bigCentres(n, code(puzzle.facelets()), out);
  if (s) s = bigEdges(n, s, out);
  if (!s) return { ok: false };
  const start = s, from = out.length, fixes = parityOf(n);
  const now = () => turn(start, e.compose(out.slice(from).flatMap((p) => p.moves)));
  const fix = (stepId, _, parts) => {
    if (n % 2) return null;
    const oll = stepId === 'cube3.ycross';
    parts.push(oll ? { step: 'big.oll', id: 'big.oll.three', moves: fixes.flip } : { step: 'big.pll', id: 'big.pll.swap', moves: fixes.swap });
    return as3(n, now());
  };
  const end = solve3(as3(n, s), out, fix);
  if (!end) return { ok: false };
  return { ok: true, steps: stepsOf(out), solved: end };
}
