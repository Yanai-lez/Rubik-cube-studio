// algs.js — the practice catalogue: every algorithm as an item with its set-up position.

import { MOVES, FACELETS, solvedState, apply, applyAll, parseAlg, invert, compose, isSolved, equal, ROTATIONS } from './cube.js';
import { F2L_DATA } from './algs-f2l.js';
import { OLL_DATA, PLL_DATA, TWO_LOOK_EDGES, TWO_LOOK_OLL, TWO_LOOK_PLL, BEGINNER_DATA, PATTERN_DATA } from './algs-ll.js';

export const CATEGORIES = [
  { id: 'beginner', label: 'Beginner', blurb: 'The short sequences behind the layer-by-layer method. Learn these first.' },
  { id: 'f2l', label: 'F2L', blurb: 'First two layers. All 41 ways a corner and its edge can sit, each solved into the front-right slot.' },
  { id: 'oll', label: 'OLL', blurb: 'Orient the last layer. 57 cases; each one turns the whole top face yellow.' },
  { id: 'pll', label: 'PLL', blurb: 'Permute the last layer. 21 cases; each one finishes the cube. Arrows show where pieces travel.' },
  { id: 'twolook', label: '2-look', blurb: 'The 17-algorithm shortcut: make a top cross, finish the top face, place corners, place edges.' },
  { id: 'patterns', label: 'Patterns', blurb: 'Start from a solved cube and make something pretty.' },
];

export const ITEMS = new Map();
const byCat = { beginner: [], f2l: [], oll: [], pll: [], twolook: [], patterns: [] };
const add = (cat, item) => {
  item.cat = cat;
  item.algs = [item.alg, ...(item.alts || [])];
  item.moves = parseAlg(item.alg).moves;
  ITEMS.set(item.id, item);
  byCat[cat].push(item);
  return item;
};

for (const [id, name, alg, focus, note] of BEGINNER_DATA) {
  add('beginner', { id, name, group: 'Building blocks', alg, focus, goal: 'exact', diagram: 'iso', kind: 'case', note });
}
for (const [num, group, alg, ...alts] of F2L_DATA) {
  add('f2l', { id: 'F2L-' + num, name: 'F2L ' + num, group, alg, alts, focus: 'f2l', goal: 'f2l', diagram: 'iso', kind: 'case' });
}
for (const [num, nick, group, alg, ...alts] of OLL_DATA) {
  add('oll', { id: 'OLL-' + num, name: `OLL ${num}`, nick, group, alg, alts, focus: 'oll', goal: 'top', diagram: 'oll', kind: 'case' });
}
for (const [id, name, group, alg, ...alts] of PLL_DATA) {
  add('pll', { id: 'PLL-' + id, name, group, alg, alts, focus: 'all', goal: 'solved', diagram: 'pll', kind: 'case' });
}
for (const [id, name, alg, note] of TWO_LOOK_EDGES) {
  add('twolook', { id, name, group: 'Step 1 · top cross', alg, focus: 'eo', goal: 'edges', diagram: 'eo', kind: 'case', note });
}
for (const [id, name, alg] of PATTERN_DATA) {
  add('patterns', { id, name, group: 'From solved', alg, focus: 'all', goal: 'exact', diagram: 'iso', kind: 'pattern' });
}

/** Items shown in a category, as [{ group, items }]. The 2-look view borrows from OLL and PLL. */
export function groupsIn(cat) {
  let list = byCat[cat].map((it) => ({ it, group: it.group }));
  if (cat === 'twolook') {
    list = [
      ...list,
      ...TWO_LOOK_OLL.map((n) => ({ it: ITEMS.get('OLL-' + n), group: 'Step 2 · top face' })),
      ...['Aa', 'Ab', 'E'].map((n) => ({ it: ITEMS.get('PLL-' + n), group: 'Step 3 · place corners' })),
      ...['Ua', 'Ub', 'H', 'Z'].map((n) => ({ it: ITEMS.get('PLL-' + n), group: 'Step 4 · place edges' })),
    ];
  }
  const groups = [];
  for (const { it, group } of list) {
    let g = groups.find((x) => x.group === group);
    if (!g) groups.push((g = { group, items: [] }));
    g.items.push(it);
  }
  return groups;
}
export function itemsIn(cat) { return groupsIn(cat).flatMap((g) => g.items); }
export const TWO_LOOK_IDS = new Set([...TWO_LOOK_OLL.map((n) => 'OLL-' + n), ...TWO_LOOK_PLL.map((n) => 'PLL-' + n)]);

// ---------- set-up positions ----------
const YELLOW_UP = applyAll(solvedState(), ['z2']); // white cross on the bottom, green in front
function focusMask(focus) {
  const m = new Uint8Array(54);
  if (focus === 'all') return m;
  FACELETS.forEach((fl, i) => {
    const [x, y, z] = fl.p;
    if (y !== 1 || (x === 0 && z === 0)) return; // only top-layer edge and corner pieces
    const corner = x !== 0 && z !== 0;
    if (focus === 'f2l') m[i] = 1;
    else if (focus === 'oll') m[i] = fl.face === 0 ? 0 : 1;
    else if (focus === 'eo') m[i] = fl.face !== 0 || corner ? 1 : 0;
  });
  return m;
}

/**
 * Starting position for practising an item.
 * Returns { f, mask, moves, target } — performing `moves` from f reaches `target`.
 * opts.alg picks one of item.algs; opts.auf adds 0-3 extra top-layer turns for drills; opts.focus=false shows every colour.
 */
export function setupFor(item, opts = {}) {
  const algMoves = parseAlg(opts.alg || item.alg).moves;
  const none = new Uint8Array(54);
  if (item.kind === 'pattern') {
    const f = solvedState();
    return { f, mask: none, moves: algMoves, target: applyAll(f, algMoves) };
  }
  const inv = invert(algMoves);
  let f = applyAll(YELLOW_UP, inv);
  let mask = opts.focus === false ? none : applyAll(focusMask(item.focus), inv);
  let moves = algMoves;
  const auf = opts.auf || 0;
  if (auf) {
    const turn = ['', 'U', 'U2', "U'"][auf], undo = ['', "U'", 'U2', 'U'][auf];
    f = apply(f, turn); mask = apply(mask, turn);
    moves = [undo, ...algMoves];
  }
  return { f, mask, moves, target: applyAll(f, moves) };
}

const f2lDone = (f) => {
  for (let i = 27; i < 36; i++) if (f[i] !== f[31]) return false;
  for (const s of [1, 2, 4, 5]) for (let i = 3; i < 9; i++) if (f[s * 9 + i] !== f[s * 9 + 4]) return false;
  return true;
};
/** Has the user reached what this item is for? (Any top-layer angle counts where it should.) */
export function goalReached(item, f, target) {
  switch (item.goal) {
    case 'f2l': return f2lDone(f);
    case 'edges': return f2lDone(f) && [1, 3, 5, 7].every((i) => f[i] === f[4]);
    case 'top': return f2lDone(f) && f.subarray(0, 9).every((v) => v === f[4]);
    case 'solved': return ['', 'U', "U'", 'U2'].some((a) => isSolved(a ? apply(f, a) : f));
    default: return equal(f, target);
  }
}

/** For PLL diagrams: [from, to] top-face cells that the algorithm sends pieces between. */
export function topArrows(item) {
  let d = Uint8Array.from({ length: 54 }, (_, i) => i);
  for (const m of item.moves) d = compose(d, MOVES[m].dest);
  for (const r of ROTATIONS) { const e = compose(d, r.dest); if (e[4] === 4 && e[22] === 22) { d = e; break; } }
  const out = [];
  for (const i of [0, 1, 2, 3, 5, 6, 7, 8]) if (d[i] !== i && d[i] < 9) out.push([i, d[i]]);
  return out;
}
