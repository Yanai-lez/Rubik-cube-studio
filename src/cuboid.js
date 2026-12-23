// cuboid.js — a 2×2×4 cuboid model ("tower"): 2 wide, 2 high, 4 long along z.
// Geometry: cubies sit on doubled coordinates. x and y take -1/+1, z takes -3, -1, 1, 3.
// A sticker is (cubie position, outward normal). Stickers that are not on the outside are not stored:
// there are 40 visible stickers (8 on each of the four long sides, 4 on each of the two ends).
// Moves act on slabs of cubies: a quarter turn about z for the end block (F, B), a half turn about x or y
// for a full long side (R, L, U, D). Their inverses and the two-slab versions (Fw, Bw) round it out.

export const DIMS = [2, 2, 4];
// Key order is the app's colour order (white, red, green, yellow, orange, blue).
export const FACE_NORMALS = { U: [0, 1, 0], R: [1, 0, 0], F: [0, 0, 1], D: [0, -1, 0], L: [-1, 0, 0], B: [0, 0, -1] };
export const FACE_NAMES = Object.keys(FACE_NORMALS);
const pos = (i, dim) => 2 * i - (dim - 1); // doubled coordinate for index i on an axis of length dim

/** All visible stickers, indexed 0..39, as {p: [x,y,z], n: [nx,ny,nz]} in doubled coordinates. */
export const STICKERS = (() => {
  const out = [];
  for (let x = 0; x < 2; x++) for (let y = 0; y < 2; y++) for (let z = 0; z < 4; z++) {
    const p = [pos(x, 2), pos(y, 2), pos(z, 4)];
    const ns = [];
    ns.push([p[0] > 0 ? 1 : -1, 0, 0]);       // every cubie is on the x boundary
    ns.push([0, p[1] > 0 ? 1 : -1, 0]);       // and on the y boundary
    if (z === 0) ns.push([0, 0, -1]);          // the back end
    if (z === 3) ns.push([0, 0, 1]);           // the front end
    for (const n of ns) out.push({ p, n });
  }
  return out;
})();
export const STICKER_COUNT = STICKERS.length;
const keyOf = (s) => s.p.join(',') + '|' + s.n.join(',');
const INDEX = new Map(STICKERS.map((s, i) => [keyOf(s), i]));

/** Rotate a doubled-coordinate vector by a quarter or half turn about an axis (0=x, 1=y, 2=z). */
function rot(v, axis, turns) {
  let [x, y, z] = v;
  for (let t = 0; t < turns; t++) {
    if (axis === 2) [x, y] = [-y, x];
    if (axis === 0) [y, z] = [-z, y];
    if (axis === 1) [z, x] = [-x, z];
  }
  return [x, y, z];
}

/**
 * A move: the cubies whose coordinate on `axis` is in `slab` (doubled coordinates) turn by `turns`
 * quarter turns about that axis. Returns a sticker permutation: out[i] = where sticker i goes.
 */
function moveMap(axis, slab, turns) {
  const map = new Array(STICKER_COUNT);
  STICKERS.forEach((s, i) => {
    const inSlab = slab.includes(s.p[axis]);
    if (!inSlab) { map[i] = i; return; }
    const p2 = rot(s.p, axis, turns), n2 = rot(s.n, axis, turns);
    map[i] = INDEX.get(p2.join(',') + '|' + n2.join(','));
    if (map[i] === undefined) throw new Error('move leaves the cuboid');
  });
  return map;
}

const zEnd = (z) => [pos(z, 4)];
/** The same moves as geometry, for animation: axis, slab (doubled coordinates) and quarter turns. */
export const MOVE_GEOM = {};
for (const [base, axis, slab, q] of [['F', 2, [3], 3], ['B', 2, [-3], 1], ['Fw', 2, [3, 1], 3], ['Bw', 2, [-3, -1], 1]]) {
  MOVE_GEOM[base] = { axis, slab, turns: q }; MOVE_GEOM[base + '2'] = { axis, slab, turns: 2 }; MOVE_GEOM[base + "'"] = { axis, slab, turns: 4 - q };
}
for (const [name, axis, side] of [['R2', 0, 1], ['L2', 0, -1], ['U2', 1, 1], ['D2', 1, -1]]) MOVE_GEOM[name] = { axis, slab: [side], turns: 2 };
export const MOVES = {
  F: moveMap(2, zEnd(3), 3), F2: moveMap(2, zEnd(3), 2), "F'": moveMap(2, zEnd(3), 1),
  B: moveMap(2, zEnd(0), 1), B2: moveMap(2, zEnd(0), 2), "B'": moveMap(2, zEnd(0), 3),
  Fw: moveMap(2, [pos(3, 4), pos(2, 4)], 3), Fw2: moveMap(2, [pos(3, 4), pos(2, 4)], 2), "Fw'": moveMap(2, [pos(3, 4), pos(2, 4)], 1),
  Bw: moveMap(2, [pos(0, 4), pos(1, 4)], 1), Bw2: moveMap(2, [pos(0, 4), pos(1, 4)], 2), "Bw'": moveMap(2, [pos(0, 4), pos(1, 4)], 3),
  R2: moveMap(0, [pos(1, 2)], 2), L2: moveMap(0, [pos(0, 2)], 2),
  U2: moveMap(1, [pos(1, 2)], 2), D2: moveMap(1, [pos(0, 2)], 2),
};
// Names of the half turns of full sides: R2 turns the whole right side, so "R" alone is the same move.
MOVES.R = MOVES.R2; MOVES.L = MOVES.L2; MOVES.U = MOVES.U2; MOVES.D = MOVES.D2;
MOVES["R'"] = MOVES.R2; MOVES["L'"] = MOVES.L2; MOVES["U'"] = MOVES.U2; MOVES["D'"] = MOVES.D2;

/** Solved state: sticker i has colour = index of its outward normal's face. */
export function solvedState() {
  return STICKERS.map((s) => FACE_NAMES.findIndex((f) => { const n = FACE_NORMALS[f]; return n.every((v, k) => v === s.n[k]); }));
}
/** Apply a move (sticker permutation) to a colouring: the colour at i moves to map[i]. */
export function applyMove(state, map) {
  const out = new Array(STICKER_COUNT);
  for (let i = 0; i < STICKER_COUNT; i++) out[map[i]] = state[i];
  return out;
}
export function applyAll(state, names) {
  let s = state;
  for (const m of names) {
    if (!MOVES[m]) throw new Error('unknown cuboid move ' + m);
    s = applyMove(s, MOVES[m]);
  }
  return s;
}
export const isSolved = (state) => { const solved = solvedState(); return state.every((c, i) => c === solved[i]); };
