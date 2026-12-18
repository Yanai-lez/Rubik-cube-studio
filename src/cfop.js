// cfop.js — a solver that works the way people do: cross, four corner-edge pairs, then the last
// layer by recognised algorithm. Each stage is returned separately so it can be shown and taught.

import { MOVES, apply, applyAll, parseAlg, simplify, normalize, isSolved, CORNER_FACELETS, EDGE_FACELETS, CORNER_COLORS, EDGE_COLORS } from './cube.js';
import { OLL_DATA, PLL_DATA, TWO_LOOK_EDGES, TWO_LOOK_OLL, TWO_LOOK_PLL } from './algs-ll.js';

const FACE_MOVE_NAMES = [];
for (const f of 'URFDLB') FACE_MOVE_NAMES.push(f, f + '2', f + "'");

const CF = CORNER_FACELETS.flat(), EF = EDGE_FACELETS.flat();
const cfIndex = new Int8Array(54).fill(-1), efIndex = new Int8Array(54).fill(-1);
CF.forEach((k, i) => { cfIndex[k] = i; });
EF.forEach((k, i) => { efIndex[k] = i; });
const cfMove = {}, efMove = {};
for (const n of FACE_MOVE_NAMES) {
  cfMove[n] = Uint8Array.from(CF, (k) => cfIndex[MOVES[n].dest[k]]);
  efMove[n] = Uint8Array.from(EF, (k) => efIndex[MOVES[n].dest[k]]);
}

/** Where is edge e? Returns edge-sticker index (position*2 + side) of its first-listed colour. */
function findEdge(fn, e) {
  const a = EDGE_COLORS[e][0], b = EDGE_COLORS[e][1];
  for (let i = 0; i < 12; i++) {
    const x = fn[EF[2 * i]], y = fn[EF[2 * i + 1]];
    if (x === a && y === b) return 2 * i;
    if (x === b && y === a) return 2 * i + 1;
  }
  return -1;
}
/** Where is corner c? Returns corner-sticker index (position*3 + side) of its U/D colour. */
function findCorner(fn, c) {
  const [a, b, d] = CORNER_COLORS[c];
  for (let i = 0; i < 8; i++) {
    const s = [fn[CF[3 * i]], fn[CF[3 * i + 1]], fn[CF[3 * i + 2]]];
    if (s.includes(a) && s.includes(b) && s.includes(d)) return 3 * i + s.indexOf(a);
  }
  return -1;
}

// ---------- cross: full breadth-first table over the four bottom edges (190,080 states) ----------
let crossDist = null;
const CROSS_HOME = [8, 10, 12, 14]; // D stickers of DR DF DL DB
function buildCross() {
  crossDist = new Uint8Array(24 ** 4).fill(255);
  const q = new Int32Array(200000);
  let head = 0, tail = 0;
  const start = CROSS_HOME[0] + 24 * (CROSS_HOME[1] + 24 * (CROSS_HOME[2] + 24 * CROSS_HOME[3]));
  crossDist[start] = 0; q[tail++] = start;
  const tables = FACE_MOVE_NAMES.map((n) => efMove[n]);
  while (head < tail) {
    const s = q[head++], d = crossDist[s] + 1;
    const a = s % 24, b = ((s / 24) | 0) % 24, c = ((s / 576) | 0) % 24, e = (s / 13824) | 0;
    for (let m = 0; m < 18; m++) {
      const t = tables[m], ns = t[a] + 24 * (t[b] + 24 * (t[c] + 24 * t[e]));
      if (crossDist[ns] === 255) { crossDist[ns] = d; q[tail++] = ns; }
    }
  }
}
function solveCross(fn) {
  if (!crossDist) buildCross();
  let k = [4, 5, 6, 7].map((e) => findEdge(fn, e));
  const key = (v) => v[0] + 24 * (v[1] + 24 * (v[2] + 24 * v[3]));
  const out = [];
  let lastFace = '';
  while (crossDist[key(k)] > 0) {
    const d = crossDist[key(k)];
    let pick = null;
    for (const n of FACE_MOVE_NAMES) {
      if (n[0] === lastFace) continue;
      const nk = k.map((v) => efMove[n][v]);
      if (crossDist[key(nk)] === d - 1) { pick = [n, nk]; break; }
    }
    out.push(pick[0]); k = pick[1]; lastFace = pick[0][0];
  }
  return out;
}

// ---------- first two layers: shortest trigger sequence per pair ----------
const SLOTS = [
  { name: 'front-right', corner: 4, edge: 8, trig: ["R U R'", "R U' R'", "R U2 R'", "F' U F", "F' U' F", "F' U2 F"] },
  { name: 'front-left', corner: 5, edge: 9, trig: ["L' U L", "L' U' L", "L' U2 L", "F U F'", "F U' F'", "F U2 F'"] },
  { name: 'back-left', corner: 6, edge: 10, trig: ["L U L'", "L U' L'", "L U2 L'", "B' U B", "B' U' B", "B' U2 B"] },
  { name: 'back-right', corner: 7, edge: 11, trig: ["R' U R", "R' U' R", "R' U2 R", "B U B'", "B U' B'", "B U2 B'"] },
];
const macro = (text) => {
  const moves = text.split(' ');
  let c = Uint8Array.from({ length: 24 }, (_, i) => i), e = Uint8Array.from({ length: 24 }, (_, i) => i);
  for (const m of moves) { c = c.map((v) => cfMove[m][v]); e = e.map((v) => efMove[m][v]); }
  return { moves, c, e, cost: moves.length };
};
const U_MACROS = ['U', "U'", 'U2'].map(macro);
SLOTS.forEach((s) => { s.macros = s.trig.map(macro); });

function pairPath(c0, e0, cHome, eHome, macros) {
  const INF = 32767, dist = new Int16Array(576).fill(INF), prev = new Int16Array(576).fill(-1), via = new Int8Array(576);
  dist[c0 * 24 + e0] = 0;
  for (let changed = true; changed;) {
    changed = false;
    for (let s = 0; s < 576; s++) {
      if (dist[s] === INF) continue;
      const c = (s / 24) | 0, e = s % 24;
      for (let j = 0; j < macros.length; j++) {
        const ns = macros[j].c[c] * 24 + macros[j].e[e], nd = dist[s] + macros[j].cost;
        if (nd < dist[ns]) { dist[ns] = nd; prev[ns] = s; via[ns] = j; changed = true; }
      }
    }
  }
  const goal = cHome * 24 + eHome;
  if (dist[goal] === INF) return null;
  const out = [];
  for (let s = goal; prev[s] >= 0; s = prev[s]) out.unshift(...macros[via[s]].moves);
  return simplify(out);
}

// ---------- last layer: recognise by trying each algorithm from each top-layer angle ----------
const moves = (alg) => parseAlg(alg).moves;
const OLL = OLL_DATA.map(([num, name, , alg]) => ({ ref: 'OLL-' + num, label: `OLL ${num} · ${name}`, moves: moves(alg) }));
const PLL = PLL_DATA.map(([id, name, , alg]) => ({ ref: 'PLL-' + id, label: name, moves: moves(alg) }));
const EO = TWO_LOOK_EDGES.map(([id, name, alg]) => ({ ref: id, label: name, moves: moves(alg) }));
const OCLL = OLL.filter((a) => TWO_LOOK_OLL.includes(+a.ref.slice(4)));
const CPLL = PLL.filter((a) => ['Aa', 'Ab', 'E'].includes(a.ref.slice(4)));
const EPLL = PLL.filter((a) => ['Ua', 'Ub', 'H', 'Z'].includes(a.ref.slice(4)));
const AUF = [[], ['U'], ["U'"], ['U2']];

const goalEdges = (g) => g[1] === g[4] && g[3] === g[4] && g[5] === g[4] && g[7] === g[4];
const goalTop = (g) => { for (let i = 0; i < 9; i++) if (g[i] !== g[4]) return false; return true; };
const goalCorners = (g) => [1, 2, 4, 5].every((s) => g[s * 9] === g[s * 9 + 2]);
const solvedAnyAUF = (g) => AUF.some((a) => isSolved(applyAll(g, a)));

function look(g, algs, goal, allowPost) {
  let best = null;
  for (const pre of AUF) {
    const g1 = applyAll(g, pre);
    for (const alg of algs) {
      const g2 = applyAll(g1, alg.moves);
      for (const post of allowPost ? AUF : [[]]) {
        if (!goal(applyAll(g2, post))) continue;
        const seq = simplify([...pre, ...alg.moves, ...post]);
        if (!best || seq.length < best.moves.length) best = { alg, moves: seq };
      }
    }
  }
  return best;
}

export const COLOR_NAMES = ['white', 'red', 'green', 'yellow', 'orange', 'blue'];

export function init() { if (!crossDist) buildCross(); }

/**
 * f: facelet colours in any orientation. Returns { stages: [{ id, label, note, ref, moves }], moves }.
 * crossColor: colour id to build the cross in (it is turned to the bottom first).
 */
export function solveCFOP(f, { crossColor = 0, twoLook = false } = {}) {
  const stages = [];
  const add = (id, label, mv, extra = {}) => { if (mv.length) stages.push({ id, label, moves: mv, ...extra }); };
  let g = Uint8Array.from(f);
  if (!normalize(g)) throw new Error('unsolvable: centres');

  const rot = [[], ['x'], ["x'"], ['x2'], ['z'], ["z'"]].find((r) => applyAll(g, r)[31] === crossColor);
  if (!rot) throw new Error('unknown cross colour');
  add('orient', `Turn the cube so ${COLOR_NAMES[crossColor]} is on the bottom`, rot, { note: 'A whole-cube rotation, not a turn.' });
  g = applyAll(g, rot);
  let fn = normalize(g);
  const run = (mv) => { g = applyAll(g, mv); fn = applyAll(fn, mv); };

  const cross = solveCross(fn);
  add('cross', 'Cross', cross, { note: `Four ${COLOR_NAMES[crossColor]} edges around the bottom centre, each matching its side.` });
  run(cross);

  let pairNo = 0;
  for (;;) {
    const open = SLOTS.filter((s) => !(findCorner(fn, s.corner) === s.corner * 3 && findEdge(fn, s.edge) === s.edge * 2));
    if (!open.length) break;
    const macros = [...U_MACROS, ...open.flatMap((s) => s.macros)];
    let best = null;
    for (const s of open) {
      const path = pairPath(findCorner(fn, s.corner), findEdge(fn, s.edge), s.corner * 3, s.edge * 2, macros);
      if (path && (!best || path.length < best.path.length)) best = { s, path };
    }
    if (!best) throw new Error('F2L search failed');
    pairNo++;
    add('f2l', `Pair ${pairNo} · ${best.s.name} slot`, best.path, { note: 'Bring the corner and its edge together on top, then drop them in.' });
    run(best.path);
  }

  const step = (id, title, algs, goal, allowPost, note) => {
    if (goal(g) && !allowPost) return;
    if (allowPost && isSolved(g)) return;
    const hit = look(g, algs, goal, allowPost);
    if (!hit) {
      if (allowPost && solvedAnyAUF(g)) return; // only the final alignment is left
      throw new Error('no ' + id + ' case matched');
    }
    add(id, `${title} · ${hit.alg.label}`, hit.moves, { ref: hit.alg.ref, note });
    g = applyAll(g, hit.moves);
  };
  if (twoLook) {
    step('eo', 'Top cross', EO, goalEdges, false, 'Orient the four top edges.');
    step('oll', 'Top face', OCLL, goalTop, false, 'Orient the four top corners.');
    if (!solvedAnyAUF(g)) {
      if (!goalCorners(g)) step('cpll', 'Place corners', CPLL, goalCorners, false, 'Every side now shows matching corners.');
      if (!solvedAnyAUF(g)) step('pll', 'Place edges', EPLL, isSolved, true, 'Cycle the last edges home.');
    }
  } else {
    step('oll', 'Orient last layer', OLL, goalTop, false, 'One algorithm makes the whole top face one colour.');
    if (!solvedAnyAUF(g)) step('pll', 'Permute last layer', PLL, isSolved, true, 'One algorithm moves the top pieces home.');
  }
  if (!isSolved(g)) {
    const auf = AUF.find((a) => isSolved(applyAll(g, a)));
    if (!auf) throw new Error('last layer not solved');
    add('auf', 'Align the top layer', auf);
    g = applyAll(g, auf);
  }
  return { stages, moves: stages.flatMap((s) => s.moves) };
}
