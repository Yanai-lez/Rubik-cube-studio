// solve4.js — 4x4 solver by reduction: solve the centres in three table-driven phases, pair the
// edges with slice-flip-slice macros, fix the two 4x4-only parities, then finish as a 3x3 with
// whichever 3x3 method was chosen. Each phase is a breadth-first table over a small state space.

import { puzzle, COLOR_NAMES } from './nxn.js';
import { MOVES as M3, analyze, normalize } from './cube.js';

const P = puzzle(4);
const OPP = [3, 4, 5, 0, 1, 2];

// ---- centres ----
// slot order: U D F B R L, four each, so U∪D are bits 0-7, F∪B bits 8-15, R∪L bits 16-23
const FACE_ORDER = [0, 3, 2, 5, 1, 4];
const CSLOT = []; // slot -> facelet
for (const f of FACE_ORDER) for (const i of P.CENTRES) if (((i / 16) | 0) === f) CSLOT.push(i);
const SLOT_OF = new Map(CSLOT.map((fct, s) => [fct, s]));
const FACE_BITS = { U: 0x00000f, D: 0x0000f0, F: 0x000f00, B: 0x00f000, R: 0x0f0000, L: 0xf00000 };
const FACE_LETTERS = 'URFDLB';

const sfx = ['', '2', "'"];
const withSuffixes = (bases) => bases.flatMap((b) => sfx.map((s) => b + s));
const maskTables = new Map(); // move name -> Uint32Array(768)
function maskTable(name) {
  if (maskTables.has(name)) return maskTables.get(name);
  const d = P.MOVES[name].dest, to = CSLOT.map((fct) => SLOT_OF.get(d[fct]));
  const t = new Uint32Array(768);
  for (let k = 0; k < 3; k++) for (let b = 0; b < 256; b++) {
    let out = 0;
    for (let j = 0; j < 8; j++) if (b & (1 << j)) out |= 1 << to[k * 8 + j];
    t[k * 256 + b] = out >>> 0;
  }
  maskTables.set(name, t);
  return t;
}
const applyMask = (t, m) => (t[m & 255] | t[256 + ((m >>> 8) & 255)] | t[512 + (m >>> 16)]) >>> 0;
const maskOf = (f, colours) => { let m = 0; CSLOT.forEach((fct, s) => { if (colours.includes(f[fct])) m |= 1 << s; }); return m >>> 0; };

// phase 1: the eight centres of one opposite pair onto U and D (any arrangement)
const A1_MOVES = withSuffixes(['U', 'D', 'R', 'L', 'F', 'B', 'Uw', 'Dw', 'Rw', 'Lw', 'Fw', 'Bw', '2U', '2D', '2R', '2L', '2F', '2B']);
let A1 = null, A1T = null;
function initA1() {
  if (A1) return;
  A1T = A1_MOVES.map(maskTable);
  A1 = new Uint8Array(1 << 24).fill(255);
  const q = new Uint32Array(735471);
  let head = 0, tail = 0;
  A1[0xff] = 0; q[tail++] = 0xff;
  while (head < tail) {
    const s = q[head++], d = A1[s] + 1;
    for (const t of A1T) { const n = applyMask(t, s); if (A1[n] === 255) { A1[n] = d; q[tail++] = n; } }
  }
}

// phase 2: one colour of that pair all on U (or D), and the centres of a second pair on F∪B or R∪L
const A2_MOVES = [...withSuffixes(['U', 'D', 'Uw', 'Dw', '2U', '2D', 'R', 'L', 'F', 'B']), 'Rw2', 'Lw2', 'Fw2', 'Bw2', '2R2', '2L2', '2F2', '2B2'];
const R70 = new Int8Array(256).fill(-1), U70 = [];
for (let b = 0; b < 256; b++) { let c = 0; for (let j = 0; j < 8; j++) if (b & (1 << j)) c++; if (c === 4) { R70[b] = U70.length; U70.push(b); } }
let A2 = null, A2T = null;
const a2Index = (aMask, pMask) => R70[aMask & 255] * 65536 + ((pMask >>> 8) & 0xffff);
function initA2() {
  if (A2) return;
  A2T = A2_MOVES.map(maskTable);
  A2 = new Uint8Array(70 * 65536).fill(255);
  const q = new Uint32Array(70 * 12870);
  let head = 0, tail = 0;
  for (const a of [0x0f, 0xf0]) for (const p of [0x00ff00, 0xff0000]) { const i = a2Index(a, p); A2[i] = 0; q[tail++] = i; }
  while (head < tail) {
    const s = q[head++], d = A2[s] + 1;
    const a = U70[(s / 65536) | 0], p = (s & 0xffff) << 8;
    for (const t of A2T) {
      const n = a2Index(applyMask(t, a), applyMask(t, p));
      if (A2[n] === 255) { A2[n] = d; q[tail++] = n; }
    }
  }
}

// phase 3: the last four centres, keeping U and D whole and each remaining pair on its own ring
const A3_MOVES = [...withSuffixes(['U', 'D', 'R', 'L', 'F', 'B']), 'Uw2', 'Dw2', '2U2', '2D2'];

/** Walk a distance function down to zero. */
function descend(state, dist, moves, step) {
  const out = [];
  let d = dist(state);
  while (d > 0) {
    let hit = null;
    for (const m of moves) {
      const n = step(state, m);
      if (dist(n) === d - 1) { hit = [m, n]; break; }
    }
    if (!hit) throw new Error('centre table walk failed');
    out.push(hit[0]); state = hit[1]; d--;
  }
  return out;
}

// valid (U, F, R) centre colours: the 24 rotations of the standard colour scheme
const SCHEME = new Set();
{
  const P3 = puzzle(3), s = P3.solvedState();
  for (const r of P3.ROTATIONS) { const g = P3.applyAll(s, r.moves); SCHEME.add(`${g[4]},${g[22]},${g[13]}`); }
}
const rColourFor = (u, f) => [0, 1, 2, 3, 4, 5].find((r) => SCHEME.has(`${u},${f},${r}`));

function solveCentres(f) {
  initA1(); initA2();
  const stages = [];
  // phase 1: pick the pair that is quickest to gather
  let best = null;
  for (const pair of [[0, 3], [2, 5], [1, 4]]) {
    const d = A1[maskOf(f, pair)];
    if (!best || d < best.d) best = { pair, d };
  }
  const [a, a2] = best.pair;
  const s1 = descend(maskOf(f, best.pair), (m) => A1[m], A1_MOVES, (m, name) => applyMask(maskTable(name), m));
  stages.push({ id: 'centres1', label: `Centres · gather ${COLOR_NAMES[a]} and ${COLOR_NAMES[a2]}`, moves: s1, note: `Bring the eight ${COLOR_NAMES[a]} and ${COLOR_NAMES[a2]} centre pieces onto the top and bottom faces.` });
  f = P.applyAll(f, s1);

  // phase 2: choose the second pair
  const others = [[0, 3], [2, 5], [1, 4]].filter((p) => p[0] !== a);
  let b2 = null;
  for (const pair of others) {
    const st = [maskOf(f, [a]), maskOf(f, pair)], d = A2[a2Index(st[0], st[1])];
    if (!b2 || d < b2.d) b2 = { pair, st, d };
  }
  const s2 = descend(b2.st, (st) => A2[a2Index(st[0], st[1])], A2_MOVES, (st, name) => { const t = maskTable(name); return [applyMask(t, st[0]), applyMask(t, st[1])]; });
  f = P.applyAll(f, s2);
  const u = f[CSLOT[0]];
  stages.push({ id: 'centres2', label: `Centres · finish ${COLOR_NAMES[u]} and ${COLOR_NAMES[OPP[u]]}`, moves: s2, note: `Finish the top and bottom centres, and move the ${COLOR_NAMES[b2.pair[0]]} and ${COLOR_NAMES[b2.pair[1]]} centres onto two opposite sides.` });

  // phase 3: small table built for this cube's goal
  const [b] = b2.pair, c = [0, 1, 2].map((k) => [k, k + 3]).find((p) => p[0] !== a && p[1] !== a && p[0] !== b && p[1] !== b)[0];
  const ringFB = (maskOf(f, b2.pair) & 0x00ff00) === 0x00ff00;
  const goals = [];
  for (const fc of [0, 1, 2, 3, 4, 5]) {
    if (fc === u || fc === OPP[u]) continue;
    const rc = rColourFor(u, fc);
    if (rc == null) continue;
    // face holding colour b, face holding colour c
    const faceOf = (col) => (col === fc ? 'F' : col === OPP[fc] ? 'B' : col === rc ? 'R' : col === OPP[rc] ? 'L' : null);
    const fb = faceOf(b), fcc = faceOf(c);
    const onFB = fb === 'F' || fb === 'B';
    if (onFB !== ringFB) continue;
    goals.push(FACE_BITS[fb] * 2 ** 24 + FACE_BITS[fcc]);
  }
  const key = (st) => st[0] * 2 ** 24 + st[1];
  const dist = new Map(goals.map((g) => [g, 0]));
  let frontier = goals.map((g) => [Math.floor(g / 2 ** 24), g % 2 ** 24]);
  for (let d = 1; frontier.length; d++) {
    const next = [];
    for (const st of frontier) for (const name of A3_MOVES) {
      const t = maskTable(name), n = [applyMask(t, st[0]), applyMask(t, st[1])], k = key(n);
      if (!dist.has(k)) { dist.set(k, d); next.push(n); }
    }
    frontier = next;
  }
  const start = [maskOf(f, [b]), maskOf(f, [c])];
  if (!dist.has(key(start))) throw new Error('centre phase 3 unreachable');
  const s3 = descend(start, (st) => dist.get(key(st)), A3_MOVES, (st, name) => { const t = maskTable(name); return [applyMask(t, st[0]), applyMask(t, st[1])]; });
  f = P.applyAll(f, s3);
  stages.push({ id: 'centres3', label: 'Centres · the last four sides', moves: s3, note: 'Finish the side centres without disturbing the top and bottom.' });
  for (let k = 0; k < 6; k++) { const v = f[CSLOT[k * 4]]; for (let j = 1; j < 4; j++) if (f[CSLOT[k * 4 + j]] !== v) throw new Error('centres not solved'); }
  return { f, stages: stages.filter((s) => s.moves.length) };
}

// ---- edges ----
const NW = 24;
const WTO = new Map(); // move name -> wing slot permutation (slot -> slot)
function wingPerm(name) {
  if (WTO.has(name)) return WTO.get(name);
  const d = P.MOVES[name].dest, slotOf = new Map(P.WINGS.map((w, s) => [w[0], s]));
  const to = new Uint8Array(NW);
  P.WINGS.forEach((w, s) => { to[s] = slotOf.get(d[w[0]]); });
  WTO.set(name, to);
  return to;
}
const SOLVED = P.solvedState();
// PAIRED[e][a * 24 + b]: wings a and b, sitting in the two slots of edge e, make a matching pair
const PAIRED = P.EDGE_WINGS.map(([s1, s2]) => {
  const t = new Uint8Array(NW * NW);
  const show = (piece, slot) => { const out = {}; P.WINGS[slot].forEach((fct, k) => { out[(fct / 16) | 0] = SOLVED[P.WINGS[piece][k]]; }); return out; };
  for (let a = 0; a < NW; a++) for (let b = 0; b < NW; b++) {
    if (a === b) continue;
    const x = show(a, s1), y = show(b, s2);
    t[a * NW + b] = Object.keys(x).every((face) => x[face] === y[face]) ? 1 : 0;
  }
  return t;
});
const pairedCount = (wp) => { let n = 0; for (let e = 0; e < 12; e++) { const [s1, s2] = P.EDGE_WINGS[e]; n += PAIRED[e][wp[s1] * NW + wp[s2]]; } return n; };
const applyWing = (wp, to, out) => { for (let s = 0; s < NW; s++) out[to[s]] = wp[s]; return out; };

const keepsCentres = (moves) => {
  let d = new Uint16Array(P.SIZE).map((_, i) => i);
  for (const m of moves) d = P.compose(d, P.MOVES[m].dest);
  return P.CENTRES.every((i) => ((d[i] / 16) | 0) === ((i / 16) | 0));
};
const OUTER = withSuffixes(['U', 'D', 'R', 'L', 'F', 'B']);

let MACROS = null, OLL_PARITY = null, PLL_PARITY = null;
function initEdges() {
  if (MACROS) return;
  // middle parts: outer turns that leave each side face (R L F B) where it started
  const mids = [];
  for (const X of ['R', 'L', 'F', 'B']) for (const xs of sfx) for (const Y of ['U', 'D']) for (const ys of sfx) {
    const x = X + xs;
    mids.push([x, Y + ys, P.invertMove(x)]);
  }
  const yMap = { R: 'F', F: 'L', L: 'B', B: 'R', U: 'U', D: 'D' };
  const x2Map = { U: 'D', D: 'U', F: 'B', B: 'F', R: 'R', L: 'L' };
  const mirror = (seq) => seq.map((m) => P.invertMove(m.replace(/^[RL]/, (c) => (c === 'R' ? 'L' : 'R'))));
  const mapL = (seq, mp) => seq.map((m) => mp[m[0]] + m.slice(1));
  for (const s of ["R U R' F R' F' R", "R' F R F'", "R F' U R' F", "F R' F' R"]) {
    let seq = s.split(' ');
    for (let k = 0; k < 4; k++) {
      for (const v of [seq, mirror(seq), mapL(seq, x2Map), mapL(mirror(seq), x2Map)]) mids.push(v);
      seq = mapL(seq, yMap);
    }
  }
  const slices = ['Uw', "Uw'", 'Uw2', 'Dw', "Dw'", 'Dw2', '2U', "2U'", '2D', "2D'"];
  const seen = new Set();
  MACROS = [];
  for (const sl of slices) for (const mid of mids) {
    const moves = [sl, ...mid, P.invertMove(sl)];
    if (!keepsCentres(moves)) continue;
    let to = new Uint8Array(NW).map((_, i) => i);
    for (const m of moves) { const t = wingPerm(m), n = new Uint8Array(NW); for (let s = 0; s < NW; s++) n[s] = t[to[s]]; to = n; }
    const k = to.join();
    if (seen.has(k) || to.every((v, i) => v === i)) continue;
    seen.add(k);
    MACROS.push({ moves, to });
  }
  MACROS.sort((p, q) => p.moves.length - q.moves.length);
  // parity algorithms, checked against the model before use: from solved, each must leave the
  // centres whole and every edge paired, with the 3x3 left over showing exactly that parity
  const parityOf = (moves) => {
    const g = P.applyAll(SOLVED, moves);
    if (!P.CENTRES.every((i) => g[i] === SOLVED[i])) return null;
    if (pairedCount(readWingPieces(g)) !== 12) return null;
    const kinds = analyze(normalize(to3x3(g))).problems.map((p) => p.kind);
    return kinds.length === 1 ? kinds[0] : null;
  };
  OLL_PARITY = [
    "2R2 B2 U2 2L U2 2R' U2 2R U2 F2 2R F2 2L' B2 2R2",
    "Rw2 B2 U2 Lw U2 Rw' U2 Rw U2 F2 Rw F2 Lw' B2 Rw2",
  ].map((a) => P.parseAlg(a).moves).find((mv) => parityOf(mv) === 'flip');
  PLL_PARITY = [
    '2R2 U2 2R2 Uw2 2R2 Uw2',
    'Rw2 U2 Rw2 Uw2 Rw2 Uw2',
  ].map((a) => P.parseAlg(a).moves).find((mv) => parityOf(mv) === 'parity');
  if (!OLL_PARITY || !PLL_PARITY) throw new Error('parity algorithm check failed');
}

function readWingPieces(f) {
  const w = P.readWings(f);
  if (w.bad.length || w.dup.length) throw new Error('unsolvable: edges');
  return Uint8Array.from(w.wp);
}

function pairEdges(f) {
  initEdges();
  const stages = [];
  let wp = readWingPieces(f), count = pairedCount(wp);
  const bufs = Array.from({ length: 6 }, () => new Uint8Array(NW)), probe = new Uint8Array(NW);
  for (let guard = 0; count < 12 && guard < 40; guard++) {
    let best = null;
    const tryMacros = (state, setup) => {
      for (const mac of MACROS) {
        const n = pairedCount(applyWing(state, mac.to, probe));
        if (n > count) {
          const len = setup.length + mac.moves.length;
          if (!best || n > best.n || (n === best.n && len < best.len)) best = { n, len, moves: [...setup, ...mac.moves] };
        }
      }
    };
    const dfs = (state, depth, setup, lastFace) => {
      if (depth === 0) { tryMacros(state, setup); return; }
      for (const m of OUTER) {
        const face = m[0];
        if (face === lastFace) continue;
        if ('DLB'.includes(face) && lastFace === FACE_LETTERS[FACE_LETTERS.indexOf(face) - 3]) continue; // opposite faces in one order only
        const next = applyWing(state, wingPerm(m), bufs[depth]);
        setup.push(m); dfs(next, depth - 1, setup, face); setup.pop();
      }
    };
    for (let depth = 0; depth <= 3 && !best; depth++) dfs(wp, depth, [], '');
    if (!best) {
      // a lone dedge with its two halves swapped: the flip algorithm pairs it, whatever else it does
      for (let depth = 0; depth <= 2 && !best; depth++) {
        const tryParity = (state, setup) => {
          let st = state; for (const m of OLL_PARITY) st = applyWing(st, wingPerm(m), new Uint8Array(NW));
          const n = pairedCount(st);
          if (n > count && (!best || n > best.n)) best = { n, moves: [...setup, ...OLL_PARITY] };
        };
        const dfs2 = (state, d, setup, lastFace) => {
          if (d === 0) { tryParity(state, setup); return; }
          for (const m of OUTER) { if (m[0] === lastFace) continue; setup.push(m); dfs2(applyWing(state, wingPerm(m), new Uint8Array(NW)), d - 1, setup, m[0]); setup.pop(); }
        };
        dfs2(wp, depth, [], '');
      }
    }
    if (!best) throw new Error('edge pairing stuck');
    const moves = P.simplify(best.moves);
    f = P.applyAll(f, moves);
    wp = readWingPieces(f); count = pairedCount(wp);
    stages.push({ id: 'edges', label: `Pair edges · ${count} of 12`, moves, note: 'Line up two matching edge halves, slice them together, then put the centres back.' });
  }
  if (count < 12) throw new Error('edge pairing did not finish');
  return { f, stages };
}

// ---- the 3x3 part ----
const map3 = [0, 1, 3]; // 3x3 row or column -> 4x4
export function to3x3(f) {
  const out = new Uint8Array(54);
  for (let face = 0; face < 6; face++) for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) out[face * 9 + r * 3 + c] = f[face * 16 + map3[r] * 4 + map3[c]];
  return out;
}
// a 3x3 turn -> the 4x4 turn that moves the same pieces once the cube is reduced
const LAYER_MAP = { '-1': [0], 0: [1, 2], 1: [3] };
const NAME_4 = {};
for (const [n3, m] of Object.entries(M3)) {
  const idx = m.layers.flatMap((l) => LAYER_MAP[l]).sort();
  const hit = Object.values(P.MOVES).find((x) => x.axis === m.axis && x.turns === m.turns && x.lidx.length === idx.length && [...x.lidx].sort().join() === idx.join());
  NAME_4[n3] = hit ? hit.name : null;
}
export const map3to4 = (names) => names.map((n) => { if (!NAME_4[n]) throw new Error('no 4x4 move for ' + n); return NAME_4[n]; });

/** Reduce a 4x4 to a 3x3. Returns { f, stages } with f reduced and free of parity. */
export function reduce(f, { check3 }) {
  const c = solveCentres(f);
  const e = pairEdges(c.f);
  let g = e.f;
  const stages = [...c.stages, ...e.stages];
  let issue = check3(to3x3(g));
  if (issue === 'flip') {
    stages.push({ id: 'parity-oll', label: 'OLL parity', moves: OLL_PARITY.slice(), note: 'One edge is flipped in a way a 3×3 never is. This 4×4-only algorithm flips it back.' });
    g = P.applyAll(g, OLL_PARITY);
    issue = check3(to3x3(g));
  }
  if (issue === 'parity') {
    stages.push({ id: 'parity-pll', label: 'PLL parity', moves: PLL_PARITY.slice(), note: 'Two edges need swapping, which a 3×3 can never need. This 4×4-only algorithm swaps them.' });
    g = P.applyAll(g, PLL_PARITY);
    issue = check3(to3x3(g));
  }
  if (issue) throw new Error('reduction left an unsolvable 3x3: ' + issue);
  return { f: g, stages };
}

export function init() { initA1(); initA2(); initEdges(); }
export { P as P4 };
