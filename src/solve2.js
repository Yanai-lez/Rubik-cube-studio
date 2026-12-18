// solve2.js — 2x2 solvers. "Fewest moves" is truly optimal: a full distance table over all
// 3,674,160 positions (back-down-left corner held still, turns of U, R and F only).
// "Layer by layer" builds the first layer, then uses the 3x3 corner algorithms from the Learn tab.

import { puzzle, COLOR_NAMES } from './nxn.js';

const P = puzzle(2);
const CF = P.CORNER_FACELETS;
const NAMES = ['U', 'U2', "U'", 'R', 'R2', "R'", 'F', 'F2', "F'"];
const FREE = [0, 1, 2, 3, 4, 5, 7]; // every slot but DBL (6)

// cubie-level effect of each turn: the piece in slot i moves to to[i], gaining tw[i] twist
const CM = NAMES.map((n) => {
  const d = P.MOVES[n].dest, to = new Int8Array(8), tw = new Int8Array(8);
  for (let i = 0; i < 8; i++) {
    const x = d[CF[i][0]];
    for (let j = 0; j < 8; j++) { const k = CF[j].indexOf(x); if (k >= 0) { to[i] = j; tw[i] = k; } }
  }
  return { to, tw };
});

const FACT = [1, 1, 2, 6, 24, 120, 720, 5040];
function rankPerm(cp) { // pieces in the 7 free slots, piece 7 counted as 6
  const a = FREE.map((s) => (cp[s] === 7 ? 6 : cp[s]));
  let r = 0;
  for (let i = 0; i < 7; i++) { let c = 0; for (let j = i + 1; j < 7; j++) if (a[j] < a[i]) c++; r += c * FACT[6 - i]; }
  return r;
}
function unrankPerm(r, cp) {
  const pool = [0, 1, 2, 3, 4, 5, 6];
  for (let i = 0; i < 7; i++) { const c = Math.floor(r / FACT[6 - i]); r %= FACT[6 - i]; const v = pool.splice(c, 1)[0]; cp[FREE[i]] = v === 6 ? 7 : v; }
  cp[6] = 6;
}
function rankTwist(co) { let t = 0; for (let i = 0; i < 6; i++) t = t * 3 + co[i]; return t; }
function unrankTwist(t, co) {
  let s = 0;
  for (let i = 5; i >= 0; i--) { co[i] = t % 3; s += co[i]; t = (t / 3) | 0; }
  co[6] = 0; co[7] = (3 - (s % 3)) % 3;
}

let PM = null, TM = null, DIST = null;
export function init() {
  if (DIST) return;
  PM = new Uint16Array(5040 * 9); TM = new Uint16Array(729 * 9);
  const cp = new Int8Array(8), co = new Int8Array(8), np = new Int8Array(8), no = new Int8Array(8);
  for (let r = 0; r < 5040; r++) {
    unrankPerm(r, cp);
    for (let m = 0; m < 9; m++) { const { to } = CM[m]; for (let i = 0; i < 8; i++) np[to[i]] = cp[i]; PM[r * 9 + m] = rankPerm(np); }
  }
  for (let t = 0; t < 729; t++) {
    unrankTwist(t, co);
    for (let m = 0; m < 9; m++) { const { to, tw } = CM[m]; for (let i = 0; i < 8; i++) no[to[i]] = (co[i] + tw[i]) % 3; TM[t * 9 + m] = rankTwist(no); }
  }
  DIST = new Uint8Array(5040 * 729).fill(255);
  const q = new Uint32Array(5040 * 729);
  let head = 0, tail = 0;
  DIST[0] = 0; q[tail++] = 0;
  while (head < tail) {
    const s = q[head++], p = (s / 729) | 0, t = s - p * 729, d = DIST[s] + 1;
    for (let m = 0; m < 9; m++) {
      const n = PM[p * 9 + m] * 729 + TM[t * 9 + m];
      if (DIST[n] === 255) { DIST[n] = d; q[tail++] = n; }
    }
  }
}

/** The facelets, recoloured to read from the DBL corner, as cubies. */
function cubies(f) {
  const fr = P.frameFromDBL(f);
  if (!fr) throw new Error('unsolvable: corners');
  const c = P.readCorners(fr.f);
  if (c.bad.length || c.dup.length) throw new Error('unsolvable: corners');
  return { fn: fr.f, cp: c.cp, co: c.co };
}

function optimal(f) {
  init();
  const { cp, co } = cubies(f);
  let p = rankPerm(cp), t = rankTwist(co);
  const out = [];
  let last = -1;
  while (DIST[p * 729 + t] > 0) {
    const d = DIST[p * 729 + t];
    let picked = -1;
    for (let m = 0; m < 9; m++) {
      if (((m / 3) | 0) === last) continue;
      if (DIST[PM[p * 9 + m] * 729 + TM[t * 9 + m]] === d - 1) { picked = m; break; }
    }
    if (picked < 0) throw new Error('2x2 table walk failed');
    out.push(NAMES[picked]);
    p = PM[p * 9 + picked]; t = TM[t * 9 + picked]; last = (picked / 3) | 0;
  }
  return out;
}

// ---- layer by layer ----
// First layer: the three other bottom corners (DFR, DLF, DRB) around the fixed DBL corner.
const BOTTOM = [4, 5, 7];
let FL = null;
const flIndex = (pos, tw) => ((pos[0] * 8 + pos[1]) * 8 + pos[2]) * 27 + tw[0] * 9 + tw[1] * 3 + tw[2];
function initFirstLayer() {
  if (FL) return;
  FL = new Uint8Array(8 * 8 * 8 * 27).fill(255);
  const start = flIndex(BOTTOM, [0, 0, 0]);
  FL[start] = 0;
  let frontier = [start];
  for (let d = 0; frontier.length; d++) {
    const next = [];
    for (const s of frontier) {
      const tw = [((s % 27) / 9) | 0, ((s % 9) / 3) | 0, s % 3];
      let r = (s / 27) | 0; const pos = [((r / 64) | 0), ((r / 8) | 0) % 8, r % 8];
      for (const { to, tw: dt } of CM) {
        const np = pos.map((x) => to[x]), nt = pos.map((x, k) => (tw[k] + dt[x]) % 3);
        const n = flIndex(np, nt);
        if (FL[n] === 255) { FL[n] = d + 1; next.push(n); }
      }
    }
    frontier = next;
  }
}
function firstLayerIndex(cp, co) {
  const pos = [0, 0, 0], tw = [0, 0, 0];
  for (let s = 0; s < 8; s++) { const k = BOTTOM.indexOf(cp[s]); if (k >= 0) { pos[k] = s; tw[k] = co[s]; } }
  return { pos, tw };
}
function firstLayer(cp, co) {
  initFirstLayer();
  let { pos, tw } = firstLayerIndex(cp, co);
  const out = [];
  while (FL[flIndex(pos, tw)] > 0) {
    const d = FL[flIndex(pos, tw)];
    let ok = false;
    for (let m = 0; m < 9 && !ok; m++) {
      const { to, tw: dt } = CM[m];
      const np = pos.map((x) => to[x]), nt = pos.map((x, k) => (tw[k] + dt[x]) % 3);
      if (FL[flIndex(np, nt)] === d - 1) { out.push(NAMES[m]); pos = np; tw = nt; ok = true; }
    }
    if (!ok) throw new Error('first layer walk failed');
  }
  return out;
}

// Corner algorithms, written with face turns only (a wide turn moves corners exactly like its face turn).
export const OLL2 = [
  { label: 'Sune', ref: 'OLL-27', alg: "R U R' U R U2 R'" },
  { label: 'Antisune', ref: 'OLL-26', alg: "R U2 R' U' R U' R'" },
  { label: 'H', ref: 'OLL-21', alg: "R U2 R' U' R U R' U' R U' R'" },
  { label: 'Pi', ref: 'OLL-22', alg: "R U2 R2 U' R2 U' R2 U2 R" },
  { label: 'Headlights', ref: 'OLL-23', alg: "R2 D' R U2 R' D R U2 R" },
  { label: 'Chameleon', ref: 'OLL-24', alg: "R U R' U' R' F R F'" },
  { label: 'Bowtie', ref: 'OLL-25', alg: "F' R U R' U' R' F R" },
].map((a) => ({ ...a, moves: P.parseAlg(a.alg).moves }));
export const PBL2 = [
  { label: 'T perm', ref: 'PLL-T', alg: "R U R' U' R' F R2 U' R' U' R U R' F'", note: 'Swap two neighbouring top corners.' },
  { label: 'Y perm', ref: 'PLL-Y', alg: "F R U' R' U' R U R' F' R U R' U' R' F R F'", note: 'Swap two opposite top corners.' },
].map((a) => ({ ...a, moves: P.parseAlg(a.alg).moves }));
const AUF = [[], ['U'], ["U'"], ['U2']];

const SOLVED = P.solvedState();
const bottomDone = (fn) => [4, 5, 6, 7].every((s) => CF[s].every((i) => fn[i] === SOLVED[i]));
const topOriented = (fn) => bottomDone(fn) && [0, 1, 2, 3].every((s) => fn[CF[s][0]] === 0);
const solvedUpToAUF = (fn) => AUF.some((a) => P.equal(P.applyAll(fn, a), SOLVED));

function layers(f, crossColor) {
  // turn the cube so a corner with the chosen colour sits at DBL with that colour facing down
  let best = null;
  for (const r of P.ROTATIONS) {
    const g = P.applyAll(f, r.moves);
    if (g[CF[6][0]] !== crossColor) continue;
    const c = cubies(g), fl = firstLayer(c.cp, c.co);
    if (!best || fl.length + r.moves.length * 0.5 < best.score) best = { r, g, fl, fn: c.fn, score: fl.length + r.moves.length * 0.5 };
  }
  if (!best) throw new Error('unknown colour');
  const stages = [];
  const add = (id, label, moves, extra = {}) => { if (moves.length) stages.push({ id, label, moves, ...extra }); };
  const name = COLOR_NAMES[crossColor];
  add('orient', `Turn the cube so a ${name} corner is at the back, bottom left`, best.r.moves, { note: 'A whole-cube rotation, not a turn.' });
  let fn = best.fn;
  add('layer', `First layer · ${name}`, best.fl, { note: `Four ${name} stickers on the bottom, each corner matching its neighbours.` });
  fn = P.applyAll(fn, best.fl);
  if (!topOriented(fn)) {
    let hit = null;
    for (const a of AUF) for (const alg of OLL2) {
      const mv = [...a, ...alg.moves];
      if (topOriented(P.applyAll(fn, mv)) && (!hit || mv.length < hit.mv.length)) hit = { alg, mv };
    }
    if (!hit) throw new Error('no top-face case matched');
    add('oll', `Top face · ${hit.alg.label}`, hit.mv, { ref: hit.alg.ref, note: 'Turn every top corner so its top colour faces up.' });
    fn = P.applyAll(fn, hit.mv);
  }
  if (!solvedUpToAUF(fn)) {
    let hit = null;
    for (const a of AUF) for (const alg of PBL2) {
      const mv = [...a, ...alg.moves];
      if (solvedUpToAUF(P.applyAll(fn, mv)) && (!hit || mv.length < hit.mv.length)) hit = { alg, mv };
    }
    if (!hit) throw new Error('no last-layer case matched');
    add('pll', `Top corners · ${hit.alg.label}`, hit.mv, { ref: hit.alg.ref, note: hit.alg.note });
    fn = P.applyAll(fn, hit.mv);
  }
  const auf = AUF.find((a) => P.equal(P.applyAll(fn, a), SOLVED));
  if (!auf) throw new Error('last layer not solved');
  add('auf', 'Align the top layer', auf);
  return stages;
}

/** f: 24 colour ids. method 'fewest' | 'layers'. Returns { stages, moves }. */
export function solve2(f, { method = 'fewest', crossColor = 0 } = {}) {
  let stages;
  if (method === 'layers') stages = layers(f, crossColor);
  else {
    const moves = optimal(f);
    stages = moves.length ? [{ id: 'solution', label: 'Shortest route found', note: 'The shortest possible route for this position. No 2×2 position needs more than 11 turns.', moves }] : [];
  }
  const moves = stages.flatMap((s) => s.moves);
  if (!P.isSolved(P.applyAll(f, moves))) throw new Error('2x2 solver check failed');
  return { stages, moves };
}
