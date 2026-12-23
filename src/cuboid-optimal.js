// cuboid-optimal.js — shortest solutions for the 2×2×4 (fewest turns, each F/F2/R2… counted once).
// A state is where each of the 8 end pieces and 8 middle pieces sits. IDA* over that, guided by
// exact distance tables for parts of the puzzle. Building the tables takes a few seconds once.
import { STICKERS, MOVES } from './cuboid.js';

const NAMES = ['F', "F'", 'F2', 'B', "B'", 'B2', 'Fw', "Fw'", 'Fw2', 'Bw', "Bw'", 'Bw2', 'R2', 'L2', 'U2', 'D2'];
const KEYS = [];
const PIECE_OF_STICKER = STICKERS.map((s) => { const k = s.p.join(); let i = KEYS.indexOf(k); if (i < 0) i = KEYS.push(k) - 1; return i; });
const FIRST = KEYS.map((_, i) => PIECE_OF_STICKER.indexOf(i));
const isEnd = (i) => Math.abs(STICKERS[FIRST[i]].p[2]) === 3;
const END = KEYS.map((_, i) => i).filter(isEnd), MID = KEYS.map((_, i) => i).filter((i) => !isEnd(i));
// DEST[group][move][slot] = slot the piece in `slot` moves to.
const DEST = [END, MID].map((g) => NAMES.map((m) => g.map((pos) => g.indexOf(PIECE_OF_STICKER[MOVES[m][FIRST[pos]]]))));

// A coordinate = positions of a chosen list of k pieces of one group, ranked as a partial permutation.
function makeCoord(group, pieces) {
  const k = pieces.length;
  let size = 1; for (let i = 0; i < k; i++) size *= 8 - i;
  const encode = (where) => {
    let code = 0, used = 0;
    for (let i = 0; i < k; i++) {
      const p = where[pieces[i]];
      let r = p, m = used & ((1 << p) - 1);
      while (m) { m &= m - 1; r--; }
      code = code * (8 - i) + r; used |= 1 << p;
    }
    return code;
  };
  const trans = new Int32Array(size * NAMES.length).fill(-1);
  const home = []; pieces.forEach((pc) => { home[pc] = pc; });
  const start = encode(home);
  const queue = [{ where: home, code: start }], seen = new Uint8Array(size); seen[start] = 1;
  for (let h = 0; h < queue.length; h++) {
    const { where, code } = queue[h];
    DEST[group].forEach((d, mi) => {
      const next = []; for (const pc of pieces) next[pc] = d[where[pc]];
      const c = encode(next);
      trans[code * NAMES.length + mi] = c;
      if (!seen[c]) { seen[c] = 1; queue.push({ where: next, code: c }); }
    });
  }
  return { size, encode, trans, start };
}

// Exact distance for a pair of coordinates (one from each group).
function makeTable(a, b) {
  const n = NAMES.length, dist = new Uint8Array(a.size * b.size).fill(255);
  const q = new Int32Array(a.size * b.size);
  let tail = 0;
  q[tail++] = a.start * b.size + b.start; dist[q[0]] = 0;
  for (let h = 0; h < tail; h++) {
    const s = q[h], x = (s / b.size) | 0, y = s % b.size, d = dist[s] + 1;
    for (let m = 0; m < n; m++) {
      const t = a.trans[x * n + m] * b.size + b.trans[y * n + m];
      if (dist[t] === 255) { dist[t] = d; q[tail++] = t; }
    }
  }
  return dist;
}

let cache = null;
function tables() {
  if (cache) return cache;
  const all = [0, 1, 2, 3, 4, 5, 6, 7];
  const fullE = makeCoord(0, all), fullM = makeCoord(1, all), none = { size: 1, start: 0, trans: new Int32Array(NAMES.length), encode: () => 0 };
  const e3 = makeCoord(0, [0, 3, 5]), m3 = makeCoord(1, [1, 2, 7]);
  cache = [
    { a: fullE, b: m3, dist: makeTable(fullE, m3) },
    { a: e3, b: fullM, dist: makeTable(e3, fullM) },
    { a: fullE, b: none, dist: makeTable(fullE, none) },
  ];
  return cache;
}

/**
 * Fewest-turn solution for a reachable state (colour array as solvedState()).
 * `at[slot]` pieces are read by the caller's colouring: pass where[group][piece] = current slot.
 * Returns null if nothing is found within `limitMs`.
 */
export function solveOptimalPieces(where, limitMs = 8000) {
  const T = tables(), n = NAMES.length, K = T.length;
  const xs = T.map((t) => new Int32Array(40)), ys = T.map(() => new Int32Array(40));
  T.forEach((t, i) => { xs[i][0] = t.a.encode(where[0]); ys[i][0] = t.b.encode(where[1]); });
  const h = (d) => { let v = 0; for (let i = 0; i < K; i++) { const x = T[i].dist[xs[i][d] * T[i].b.size + ys[i][d]]; if (x > v) v = x; } return v; };
  // Same face twice in a row is never shortest; turns that commute are tried in one order only.
  const face = NAMES.map((m) => m.replace(/['2]$/, ''));
  const axis = face.map((f) => (/^[FB]/.test(f) ? 'z' : f));
  const order = { F: 0, Fw: 1, B: 2, Bw: 3 };
  const allowed = [];
  for (let last = 0; last <= n; last++) {
    allowed.push(NAMES.map((_, m) => m).filter((m) => last === n || !(axis[last] === axis[m] && (axis[m] !== 'z' || order[face[m]] <= order[face[last]]))));
  }
  const path = [], deadline = Date.now() + limitMs;
  let nodes = 0, out = false;
  const dfs = (d, bound, last) => {
    if ((++nodes & 0x3fff) === 0 && Date.now() > deadline) out = true;
    if (out) return false;
    for (const m of allowed[last]) {
      for (let i = 0; i < K; i++) { xs[i][d + 1] = T[i].a.trans[xs[i][d] * n + m]; ys[i][d + 1] = T[i].b.trans[ys[i][d] * n + m]; }
      const e = h(d + 1);
      if (d + 1 + e > bound) continue;
      path[d] = m;
      if (d + 1 === bound) { if (e === 0 && solvedAt(d + 1)) return true; continue; }
      if (dfs(d + 1, bound, m)) return true;
    }
    return false;
  };
  // Tables 0 and 1 together cover every end piece and every middle piece.
  const solvedAt = (d) => T.every((t, i) => xs[i][d] === t.a.start && ys[i][d] === t.b.start);
  if (solvedAt(0)) return [];
  for (let bound = Math.max(1, h(0)); bound < 32 && !out; bound++) {
    path.length = 0;
    if (dfs(0, bound, n)) return path.slice(0, bound).map((m) => NAMES[m]);
  }
  return null;
}
export const warmOptimal = () => { tables(); };
export const GROUPS = { END, MID, PIECE_OF_STICKER };
