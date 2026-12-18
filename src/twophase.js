// twophase.js — Kociemba's two-phase algorithm. Finds near-shortest solutions (about 20 turns)
// in a few milliseconds once its tables are built. Cubie moves are derived from cube.js.

import { MOVES, solvedState, apply, analyze, toCubie } from './cube.js';

const FACE = ['U', 'R', 'F', 'D', 'L', 'B'];
export const MOVE_NAMES = [];
for (const f of FACE) MOVE_NAMES.push(f, f + '2', f + "'");

const N_TWIST = 2187, N_FLIP = 2048, N_SLICE = 495, N_PERM = 40320, N_SP = 24, NM = 18;
const P2_MOVES = [0, 1, 2, 9, 10, 11, 4, 13, 7, 16]; // U U2 U' D D2 D' R2 L2 F2 B2
const IS_P2 = new Uint8Array(NM); P2_MOVES.forEach((m) => { IS_P2[m] = 1; });

const CNK = [];
for (let n = 0; n < 13; n++) { CNK[n] = []; for (let k = 0; k < 13; k++) CNK[n][k] = k > n ? 0 : k === 0 ? 1 : CNK[n - 1][k - 1] + CNK[n - 1][k]; }

let T = null;

function rank(arr, off, n) {
  let idx = 0;
  for (let i = 0; i < n; i++) {
    let c = 0; const v = arr[off + i];
    for (let j = i + 1; j < n; j++) if (arr[off + j] < v) c++;
    idx = idx * (n - i) + c;
  }
  return idx;
}
function unrank(idx, n, arr, off, base) {
  const d = new Array(n);
  for (let i = n - 1; i >= 0; i--) { d[i] = idx % (n - i); idx = (idx / (n - i)) | 0; }
  const pool = Array.from({ length: n }, (_, i) => i + base);
  for (let i = 0; i < n; i++) arr[off + i] = pool.splice(d[i], 1)[0];
}
function getSlice(ep) {
  let a = 0, x = 0;
  for (let j = 11; j >= 0; j--) if (ep[j] >= 8) { a += CNK[11 - j][x + 1]; x++; }
  return a;
}
function setSlice(ep, a) {
  ep.fill(-1);
  let x = 3;
  for (let j = 0; j <= 11; j++) if (a - CNK[11 - j][x + 1] >= 0) { ep[j] = 8 + (3 - x); a -= CNK[11 - j][x + 1]; x--; }
  let o = 0;
  for (let j = 0; j <= 11; j++) if (ep[j] < 0) ep[j] = o++;
}

export function init() {
  if (T) return T;
  const s = solvedState();
  const mv = FACE.map((f) => analyze(apply(s, MOVES[f])));
  const permute = (src, p, dst) => { for (let i = 0; i < p.length; i++) dst[i] = src[p[i]]; };

  const twistMove = new Uint16Array(N_TWIST * NM), flipMove = new Uint16Array(N_FLIP * NM), sliceMove = new Uint16Array(N_SLICE * NM);
  const cpMove = new Uint16Array(N_PERM * NM), udMove = new Uint16Array(N_PERM * NM), spMove = new Uint16Array(N_SP * NM);

  { // corner twist
    let a = new Int8Array(8), b = new Int8Array(8);
    for (let t = 0; t < N_TWIST; t++) {
      for (let f = 0; f < 6; f++) {
        let v = t, sum = 0;
        for (let i = 6; i >= 0; i--) { a[i] = v % 3; sum += a[i]; v = (v / 3) | 0; }
        a[7] = (3 - (sum % 3)) % 3;
        for (let k = 0; k < 3; k++) {
          for (let i = 0; i < 8; i++) b[i] = (a[mv[f].cp[i]] + mv[f].co[i]) % 3;
          let r = 0; for (let i = 0; i < 7; i++) r = r * 3 + b[i];
          twistMove[t * NM + f * 3 + k] = r;
          [a, b] = [b, a];
        }
      }
    }
  }
  { // edge flip
    let a = new Int8Array(12), b = new Int8Array(12);
    for (let t = 0; t < N_FLIP; t++) {
      for (let f = 0; f < 6; f++) {
        let v = t, sum = 0;
        for (let i = 10; i >= 0; i--) { a[i] = v & 1; sum += a[i]; v >>= 1; }
        a[11] = sum & 1;
        for (let k = 0; k < 3; k++) {
          for (let i = 0; i < 12; i++) b[i] = (a[mv[f].ep[i]] + mv[f].eo[i]) & 1;
          let r = 0; for (let i = 0; i < 11; i++) r = r * 2 + b[i];
          flipMove[t * NM + f * 3 + k] = r;
          [a, b] = [b, a];
        }
      }
    }
  }
  { // position of the four middle-layer edges
    let a = new Int8Array(12), b = new Int8Array(12);
    for (let t = 0; t < N_SLICE; t++) {
      for (let f = 0; f < 6; f++) {
        setSlice(a, t);
        for (let k = 0; k < 3; k++) { permute(a, mv[f].ep, b); sliceMove[t * NM + f * 3 + k] = getSlice(b); [a, b] = [b, a]; }
      }
    }
  }
  { // corner permutation
    let a = new Int8Array(8), b = new Int8Array(8);
    for (let t = 0; t < N_PERM; t++) {
      for (let f = 0; f < 6; f++) {
        unrank(t, 8, a, 0, 0);
        for (let k = 0; k < 3; k++) { permute(a, mv[f].cp, b); cpMove[t * NM + f * 3 + k] = rank(b, 0, 8); [a, b] = [b, a]; }
      }
    }
  }
  { // permutation of the eight U/D edges, and of the four middle edges (phase 2 moves only)
    let a = new Int8Array(12), b = new Int8Array(12);
    for (let t = 0; t < N_PERM; t++) {
      for (let f = 0; f < 6; f++) {
        unrank(t, 8, a, 0, 0); for (let i = 8; i < 12; i++) a[i] = i;
        for (let k = 0; k < 3; k++) {
          permute(a, mv[f].ep, b);
          if (IS_P2[f * 3 + k]) udMove[t * NM + f * 3 + k] = rank(b, 0, 8);
          [a, b] = [b, a];
        }
      }
    }
    for (let t = 0; t < N_SP; t++) {
      for (let f = 0; f < 6; f++) {
        for (let i = 0; i < 8; i++) a[i] = i; unrank(t, 4, a, 8, 8);
        for (let k = 0; k < 3; k++) {
          permute(a, mv[f].ep, b);
          if (IS_P2[f * 3 + k]) spMove[t * NM + f * 3 + k] = rank(b, 8, 4);
          [a, b] = [b, a];
        }
      }
    }
  }

  const bfs = (n2, mt1, mt2, n1, moves) => {
    const N = n1 * n2, t = new Int8Array(N).fill(-1), q = new Int32Array(N);
    let head = 0, tail = 0;
    t[0] = 0; q[tail++] = 0;
    while (head < tail) {
      const st = q[head++], a = (st / n2) | 0, b = st - a * n2, d = t[st] + 1;
      for (let k = 0; k < moves.length; k++) {
        const m = moves[k], ns = mt1[a * NM + m] * n2 + mt2[b * NM + m];
        if (t[ns] < 0) { t[ns] = d; q[tail++] = ns; }
      }
    }
    return t;
  };
  const all = Array.from({ length: NM }, (_, i) => i);
  const prunTS = bfs(N_SLICE, twistMove, sliceMove, N_TWIST, all);
  const prunFS = bfs(N_SLICE, flipMove, sliceMove, N_FLIP, all);
  const prunCS = bfs(N_SP, cpMove, spMove, N_PERM, P2_MOVES);
  const prunES = bfs(N_SP, udMove, spMove, N_PERM, P2_MOVES);

  T = { mv, twistMove, flipMove, sliceMove, cpMove, udMove, spMove, prunTS, prunFS, prunCS, prunES };
  return T;
}

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

/**
 * Solve a normalised facelet state (centres in standard positions).
 * opts: maxTime (ms budget for improving on the first solution), target (a length that counts as good enough),
 * linger (ms to keep improving once the target is met).
 * Returns an array of move names using only U R F D L B turns.
 */
export function solve(fn, opts = {}) {
  const { mv, twistMove, flipMove, sliceMove, cpMove, udMove, spMove, prunTS, prunFS, prunCS, prunES } = init();
  const c = toCubie(fn);
  const maxTime = opts.maxTime ?? 250, target = opts.target ?? 20, linger = opts.linger ?? 40;
  let deadline = now() + maxTime;

  let tw0 = 0; for (let i = 0; i < 7; i++) tw0 = tw0 * 3 + c.co[i];
  let fl0 = 0; for (let i = 0; i < 11; i++) fl0 = fl0 * 2 + c.eo[i];
  const sl0 = getSlice(c.ep);

  let best = null, bestLen = 0, done = false, nodes = 0, cap2 = 10;
  const p1 = new Int8Array(40), p2 = new Int8Array(40);
  const cpA = new Int8Array(8), cpB = new Int8Array(8), epA = new Int8Array(12), epB = new Int8Array(12);

  const tick = () => { if ((++nodes & 4095) === 0 && best && now() > deadline) done = true; };

  function search2(cp, ud, sp, togo, depth, last) {
    if (togo === 0) return cp === 0 && ud === 0 && sp === 0;
    tick(); if (done) return false;
    for (let k = 0; k < 10; k++) {
      const m = P2_MOVES[k], face = (m / 3) | 0;
      if (face === last || face === last - 3) continue;
      const ncp = cpMove[cp * NM + m], nud = udMove[ud * NM + m], nsp = spMove[sp * NM + m];
      if (prunCS[ncp * N_SP + nsp] >= togo || prunES[nud * N_SP + nsp] >= togo) continue;
      p2[depth] = m;
      if (search2(ncp, nud, nsp, togo - 1, depth + 1, face)) return true;
    }
    return false;
  }

  function startPhase2(d1) {
    if (d1 > 0 && IS_P2[p1[d1 - 1]]) return; // such a solution was already reachable with a shorter phase 1
    const maxD2 = Math.min(cap2, bestLen - 1 - d1);
    if (maxD2 < 0) return;
    let a = cpA, b = cpB, e = epA, g = epB;
    a.set(c.cp); e.set(c.ep);
    for (let i = 0; i < d1; i++) {
      const f = (p1[i] / 3) | 0, times = (p1[i] % 3) + 1, pc = mv[f].cp, pe = mv[f].ep;
      for (let t = 0; t < times; t++) {
        for (let j = 0; j < 8; j++) b[j] = a[pc[j]];
        for (let j = 0; j < 12; j++) g[j] = e[pe[j]];
        let tmp = a; a = b; b = tmp; tmp = e; e = g; g = tmp;
      }
    }
    const cp = rank(a, 0, 8), ud = rank(e, 0, 8), sp = rank(e, 8, 4);
    const h = Math.max(prunCS[cp * N_SP + sp], prunES[ud * N_SP + sp]);
    const last = d1 > 0 ? (p1[d1 - 1] / 3) | 0 : -1;
    for (let d2 = h; d2 <= maxD2; d2++) {
      if (search2(cp, ud, sp, d2, 0, last)) {
        best = [...p1.subarray(0, d1), ...p2.subarray(0, d2)];
        bestLen = d1 + d2;
        // Good enough: look a little longer for something shorter, then stop.
        if (bestLen <= target) deadline = Math.min(deadline, now() + linger);
        return;
      }
      if (done) return;
    }
  }

  function search1(tw, fl, sl, togo, depth, last) {
    if (togo === 0) { if (tw === 0 && fl === 0 && sl === 0) startPhase2(depth); return; }
    tick(); if (done) return;
    for (let m = 0; m < NM; m++) {
      const face = (m / 3) | 0;
      if (face === last || face === last - 3) continue;
      const ntw = twistMove[tw * NM + m], nfl = flipMove[fl * NM + m], nsl = sliceMove[sl * NM + m];
      if (prunTS[ntw * N_SLICE + nsl] >= togo || prunFS[nfl * N_SLICE + nsl] >= togo) continue;
      p1[depth] = m;
      search1(ntw, nfl, nsl, togo - 1, depth + 1, face);
      if (done) return;
    }
  }

  const h0 = Math.max(prunTS[tw0 * N_SLICE + sl0], prunFS[fl0 * N_SLICE + sl0]);
  for (const [cap, maxLen] of [[10, 24], [13, 28], [18, 34]]) {
    cap2 = cap; bestLen = maxLen + 1;
    for (let d1 = h0; d1 < bestLen && !done; d1++) search1(tw0, fl0, sl0, d1, 0, -1);
    if (best) break;
  }
  if (!best) throw new Error('no solution found');
  return best.map((m) => MOVE_NAMES[m]);
}
