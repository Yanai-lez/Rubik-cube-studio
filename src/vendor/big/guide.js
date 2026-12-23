// The guided solve: a mixed puzzle solved step by step the way its lesson teaches, from the state the
// puzzle is in. Each lesson step gets its parts: the moves of one case of the step (the lesson's own
// algorithm, after the turns that bring the piece to where the case starts), so a learner holding a real
// puzzle in the same state can do the same moves and see why.
//
// guide(name, puzzle) → { ok, steps: [{ step: stepId, parts: [{ id, moves }] }] } or { ok: false }.
//   name: a puzzle of the lesson box ('3x3', '2x2', 'mirror', the 3x3 shapes, 'super', …)
//   puzzle: the app's model of it (core/cube.js), left as it is
//   part id: a case of the lesson (its name is in the lesson words) or one of GUIDE_PARTS below.
//
// How: the state is followed as 54 stickers of a 3x3 (a 2x2's corners stand in a 3x3 whose centres never
// move, which gives the 2x2 a frame). A step counts its pieces that stand right; it tries its units (the
// lesson's algorithms, each from the four sides, after 0–3 turns of the layer the case is set up with)
// a few deep until one more piece stands right and nothing right before is lost.

import { Cube, FACES, faceCell, mergeTurns, invertMove } from './cube.js';

// Parts that are not a case of the lesson.
export const GUIDE_PARTS = ['guide.hold', 'guide.flip', 'guide.out', 'guide.align', 'guide.twist', 'guide.next', 'guide.piece', 'guide.wing', 'guide.ring'];

// ---------- the 3x3 stickers ----------
const perms = new Map(); // move → the place whose sticker ends up at each place
const permOf = (move) => {
  if (!perms.has(move)) perms.set(move, new Cube(3).setFacelets(Array.from({ length: 54 }, (_, i) => i)).apply(move).facelets());
  return perms.get(move);
};
const turn = (s, p) => { const o = new Array(54); for (let i = 0; i < 54; i++) o[i] = s[p[i]]; return o; };
const playOn = (s, moves) => { for (const m of moves) s = turn(s, permOf(m)); return s; };
const compose = (moves) => {
  let p = Array.from({ length: 54 }, (_, i) => i);
  for (const m of moves) { const q = permOf(m); p = q.map((j) => p[j]); }
  return p;
};
const cells = [];
for (const f of FACES) for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) cells.push(faceCell(f, r, c, 3).join());
const stickersAt = (x, y, z) => cells.map((c, i) => (c === [x, y, z].join() ? i : -1)).filter((i) => i >= 0);
const centreOf = (i) => Math.floor(i / 9) * 9 + 4;
// A piece (its stickers) stands right: each sticker is the colour of its face's centre.
const right = (s, piece) => piece.every((i) => s[i] === s[centreOf(i)]);
// A corner is in its place, maybe turned: its colours are the colours of its three faces.
const placed = (s, piece) => { const want = piece.map((i) => s[centreOf(i)]).sort().join(); return piece.map((i) => s[i]).sort().join() === want; };

const ring = [[0, 2], [2, 0], [0, -2], [-2, 0]]; // F R B L, as x, z
const corner4 = [[2, 2], [2, -2], [-2, -2], [-2, 2]];
const TOP_EDGES = ring.map(([x, z]) => stickersAt(x, 2, z));
const TOP_CORNERS = corner4.map(([x, z]) => stickersAt(x, 2, z));
const MID_EDGES = corner4.map(([x, z]) => stickersAt(x, 0, z));
const BOTTOM = [...ring.map(([x, z]) => stickersAt(x, -2, z)), ...corner4.map(([x, z]) => stickersAt(x, -2, z))];
const UP = (piece) => piece.filter((i) => Math.floor(i / 9) === 0); // the U sticker of a top piece

// A sequence written for the front-right place, moved k places round the cube (F → R → B → L).
const RING = ['F', 'R', 'B', 'L'];
const moved = (moves, k) => moves.map((m) => { const at = RING.indexOf(m[0]); return at < 0 ? m : RING[(at + k) % 4] + m.slice(1); });
const expandAlg = (text) => text.replace(/\(([^)]*)\)x(\d+)/g, (_, body, n) => Array(Number(n)).fill(body).join(' ')).trim().split(/\s+/).filter(Boolean);
const TURNS = (face) => [[], [face], [face + '2'], [face + "'"]];
const unit = (id, moves) => ({ id, moves, perm: compose(moves) });

// Shortest list of units (up to deep) after which better(state) holds.
function reach(s, units, deep, better) {
  const path = [];
  const dive = (x, left) => {
    if (left === 0) return better(x);
    for (const u of units) {
      path.push(u);
      if (dive(turn(x, u.perm), left - 1)) return true;
      path.pop();
    }
    return false;
  };
  for (let d = 1; d <= deep; d++) if (dive(s, d)) return path.slice();
  return null;
}

// ---------- the steps of the 3x3 lesson (white on top first, then yellow on top) ----------
const T = "R' D' R D";
const SUNE = "R U R' U R U2 R'";
const NIKLAS = "U R U' L' U R' U' L";
const FRURUF = "F R U R' U' F'";

// Puts pieces right one at a time: units after 0–3 turns of `free` (the layer that brings a piece over
// its place), from each side; the last unit of each find is the case, units before it take a piece out.
function onePiece(stepId, pieces, keep, cases, free, deep) {
  const units = [];
  for (const pre of TURNS(free)) for (let k = 0; k < 4; k++) for (const c of cases) units.push(unit(c.id, [...pre, ...moved(expandAlg(c.alg), k)]));
  return (s, out) => {
    for (;;) {
      const done = pieces.filter((p) => right(s, p));
      if (done.length === pieces.length) break;
      const path = reach(s, units, deep, (x) => keep.every((p) => right(x, p)) && done.every((p) => right(x, p)) && pieces.filter((p) => right(x, p)).length > done.length);
      if (!path) return null;
      path.forEach((u, i) => out.push({ step: stepId, id: i === path.length - 1 ? u.id : 'guide.out', moves: u.moves }));
      s = turn(s, compose(path.flatMap((u) => u.moves)));
    }
    return s;
  };
}
// Reaches a goal with a few units (a last-layer step).
function toGoal(stepId, goal, units, deep) {
  return (s, out) => {
    if (goal(s)) return s;
    const path = reach(s, units, deep, goal);
    if (!path) return null;
    for (const u of path) out.push({ step: stepId, id: u.id, moves: u.moves });
    return turn(s, compose(path.flatMap((u) => u.moves)));
  };
}
const hold = (stepId, id, moves) => (s, out) => { out.push({ step: stepId, id, moves }); return playOn(s, moves); };

// The yellow corners turned: R' D' R D twice at a time until the front-right top corner shows yellow on
// top, then U brings the next one; the layers below come back once all four are done.
function twistCorners(stepId, whole) {
  return (s, out) => {
    const yellow = s[4];
    for (let k = 0; k < 4; k++) {
      const c = stickersAt(2, 2, 2);
      const up = UP(c)[0];
      let n = 0;
      while (s[up] !== yellow && n < 3) { s = playOn(s, expandAlg(`(${T})x2`)); n++; }
      if (s[up] !== yellow) return null;
      if (n) out.push({ step: stepId, id: 'guide.twist', moves: expandAlg(`(${T})x${2 * n}`) });
      if (k < 3) { out.push({ step: stepId, id: 'guide.next', moves: ['U'] }); s = playOn(s, ['U']); }
    }
    // The top turned until it matches the sides.
    for (const t of TURNS('U')) {
      const x = playOn(s, t);
      if (whole(x)) {
        if (t.length) out.push({ step: stepId, id: 'guide.align', moves: t });
        return x;
      }
    }
    return null;
  };
}

const crossCases = [
  { id: 'cube3.cross.down', alg: 'F2' }, { id: 'cube3.cross.side', alg: "F'" }, { id: 'cube3.cross.front', alg: "U' R U" },
  { id: 'cube3.cross.out', alg: "F' U' R U" }, { id: 'cube3.cross.flip', alg: "F U' R U" },
];
const cornerCases = [
  { id: 'cube3.corners.right', alg: `(${T})x1` }, { id: 'cube3.corners.down', alg: `(${T})x3` }, { id: 'cube3.corners.front', alg: `(${T})x5` },
];
const middleCases = [{ id: 'cube3.middle.right', alg: "U R U' R' U' F' U F" }, { id: 'cube3.middle.left', alg: "U' L' U L U F U' F'" }];
const lastLayer = (s) => [...MID_EDGES, ...BOTTOM].every((p) => right(s, p));
const yCross = (s) => lastLayer(s) && TOP_EDGES.every((p) => UP(p).every((i) => s[i] === s[4]));
const yEdges = (s) => yCross(s) && TOP_EDGES.every((p) => right(s, p));
const cornersIn = (s) => yEdges(s) && TOP_CORNERS.every((p) => placed(s, p));
const withY = (id, alg) => [0, 1, 2, 3].map((k) => unit(id, [...[[], ['y'], ['y2'], ["y'"]][k], ...expandAlg(alg)]));
const uTurns = (id) => TURNS('U').slice(1).map((t) => unit(id, t));

const STEPS3 = [
  ['cube3.cross', onePiece('cube3.cross', TOP_EDGES, [], [...crossCases, { id: 'guide.out', alg: 'F2' }], 'D', 3)],
  ['cube3.corners', onePiece('cube3.corners', TOP_CORNERS, TOP_EDGES, cornerCases, 'D', 2)],
  ['cube3.middle', (s, out) => onePiece('cube3.middle', MID_EDGES, BOTTOM, middleCases, 'U', 3)(hold('cube3.middle', 'guide.flip', ['z2'])(s, out), out)],
  ['cube3.ycross', toGoal('cube3.ycross', yCross, TURNS('U').map((t) => unit('cube3.ycross.line', [...t, ...FRURUF.split(' ')])), 3)],
  ['cube3.yedges', toGoal('cube3.yedges', yEdges, [...uTurns('guide.align'), ...withY('cube3.yedges.adjacent', SUNE)], 5)],
  ['cube3.placed', toGoal('cube3.placed', cornersIn, withY('cube3.placed.one', NIKLAS), 3)],
  ['cube3.turned', twistCorners('cube3.turned', (x) => [...TOP_EDGES, ...TOP_CORNERS, ...MID_EDGES, ...BOTTOM].every((p) => right(x, p)))],
];
// The 2x2: the white layer as the 3x3's corners go in, then the 3x3's last two steps on corners alone.
const top2 = (s) => TOP_CORNERS.every((p) => right(s, p));
const bottom2 = (s) => corner4.every(([x, z]) => right(s, stickersAt(x, -2, z)));
const STEPS2 = [
  ['cube2.layer', onePiece('cube2.layer', TOP_CORNERS, [], cornerCases, 'D', 2)],
  ['cube2.placed', (s, out) => toGoal('cube2.placed', (x) => bottom2(x) && TOP_CORNERS.every((p) => placed(x, p)),
    [...uTurns('guide.align'), ...withY('cube3.placed.one', NIKLAS)], 4)(hold('cube2.placed', 'guide.flip', ['z2'])(s, out), out)],
  ['cube2.turned', twistCorners('cube2.turned', (x) => top2(x) && bottom2(x))],
];

// The puzzle's pieces as 54 stickers of a 3x3 (home face letters), held so that white (U) is on top and
// green (F) in front.
function stickersOf(puzzle) {
  const c3 = new Cube(3);
  if (puzzle.n === 3) puzzle.cubies.forEach((q, i) => { c3.cubies[i].m = q.m.slice(); });
  else if (puzzle.n === 2) for (const q of puzzle.cubies) c3.cubies.find((c) => c.home.join() === q.home.map((v) => v * 2).join()).m = q.m.slice();
  else return null;
  return c3.facelets('face');
}
const ROTATIONS = ['', 'y', 'y2', "y'", 'x', 'x y', 'x y2', "x y'", 'x2', 'x2 y', 'x2 y2', "x2 y'", "x'", "x' y", "x' y2", "x' y'", 'z', 'z y', 'z y2', "z y'", "z'", "z' y", "z' y2", "z' y'"];

// ---------- centres that show their turn (super cube, the shapes) ----------
// Once every piece is home, each centre may stand turned. The units are the lesson's two algorithms (and
// the second one backwards), each held from any of the 24 ways (turned there and back): (R U R' U)x5
// turns the top centre a half turn, (M' U M U')x5 the front one and the top one a quarter each.
const CENTRE_ALGS = [
  { id: 'cube3.centres.half', moves: expandAlg("(R U R' U)x5") },
  { id: 'cube3.centres.two', moves: expandAlg("(M' U M U')x5") },
  { id: 'cube3.centres.two', moves: expandAlg("(U M' U' M)x5") },
];
const centreCubies = (cube) => cube.cubies.filter((c) => c.home.filter((v) => v !== 0).length === 1);
let twistOf = null;
function centreTwists(cube) {
  if (!twistOf) {
    twistOf = new Map();
    for (const f of FACES) {
      const c = new Cube(3);
      for (let k = 0; k < 4; k++) {
        centreCubies(c).forEach((q, i) => { if (q.stickers[0].face === f) twistOf.set(i + ':' + q.m.join(), k); });
        c.apply(f);
      }
    }
  }
  return centreCubies(cube).map((q, i) => twistOf.get(i + ':' + q.m.join()));
}
let centreUnits = null;
function centresStep(stepId) {
  if (!centreUnits) {
    centreUnits = [];
    for (const r of ROTATIONS) for (const a of CENTRE_ALGS) {
      const there = r ? r.split(' ') : [];
      const moves = mergeTurns([...there, ...a.moves, ...there.slice().reverse().map(invertMove)]);
      centreUnits.push({ id: a.id, moves, twist: centreTwists(new Cube(3).apply(moves.join(' '))) });
    }
  }
  return (cube, out) => {
    const start = centreTwists(cube);
    if (start.some((v) => v === undefined)) return null;
    const key = (t) => t.join('');
    const from = new Map([[key(start), null]]);
    let layer = [start];
    while (layer.length && !from.has('000000')) {
      const next = [];
      for (const t of layer) for (const u of centreUnits) {
        const n = t.map((v, i) => (v + u.twist[i]) % 4);
        if (!from.has(key(n))) { from.set(key(n), { back: t, u }); next.push(n); }
      }
      layer = next;
    }
    if (!from.has('000000')) return null;
    const path = [];
    for (let k = '000000'; from.get(k); k = key(from.get(k).back)) path.unshift(from.get(k).u);
    for (const u of path) { out.push({ step: stepId, id: u.id, moves: u.moves }); cube.apply(u.moves.join(' ')); }
    return cube;
  };
}
const SHOWS_CENTRES = ['super', 'fisher', 'windmill', 'ghost', 'axis', 'morphix', 'octa'];

// The 3x3 steps on 54 stickers (home face letters), held first with white on top and green in front.
// When a step finds no way, fix(stepId, stickers, out) may change the puzzle (a big cube's parity) and
// give the new stickers; the steps go on from the yellow cross. Returns the stickers at the end or null.
export function solve3(s, out, fix) {
  const r = ROTATIONS.find((r) => { const x = playOn(s, r ? r.split(' ') : []); return x[4] === 'U' && x[22] === 'F'; });
  if (r === undefined) return null;
  if (r) s = hold('cube3.cross', 'guide.hold', r.split(' '))(s, out);
  const again = STEPS3.findIndex(([id]) => id === 'cube3.ycross');
  for (let i = 0, fixes = 0; i < STEPS3.length; i++) {
    const [id, run] = STEPS3[i], mark = out.length, x = run(s, out);
    if (x) { s = x; continue; }
    out.length = mark;
    if (!fix || i < again || ++fixes > 3) return null;
    s = fix(id, s, out);
    if (!s) return null;
    i = again - 1;
  }
  return s;
}
// Parts in lesson order, each part's moves merged (U U → U2), grouped by step.
export function stepsOf(out) {
  const steps = [];
  for (const part of out) {
    const moves = mergeTurns(part.moves);
    if (!moves.length) continue;
    let st = steps[steps.length - 1];
    if (!st || st.step !== part.step) steps.push(st = { step: part.step, parts: [] });
    st.parts.push({ id: part.id, moves });
  }
  return steps;
}

export const GUIDED = ['2x2', '3x3', 'mirror', 'void', 'super', 'barrel', 'fisher', 'windmill', 'ghost', 'axis', 'morphix', 'octa', 'pyramorphix', 'mirror2', 'dodeca2'];

export function guide(name, puzzle) {
  const two = puzzle.n === 2;
  let s = stickersOf(puzzle);
  if (!s || (puzzle.n !== 2 && puzzle.n !== 3)) return { ok: false };
  const out = [];
  // A 3x3 is held with white on top and green in front first; a 2x2's frame is its own.
  if (two) for (const [, run] of STEPS2) { s = run(s, out); if (!s) return { ok: false }; }
  else s = solve3(s, out);
  if (!s) return { ok: false };
  if (SHOWS_CENTRES.includes(name)) {
    const cube = new Cube(3, puzzle.kind);
    puzzle.cubies.forEach((q, i) => { cube.cubies[i].m = q.m.slice(); });
    cube.apply(out.flatMap((p) => p.moves).join(' '));
    // Held back as at the start (white on top, green in front): the centres' turns are read from there.
    const corner = cube.cubies.find((q) => q.home.every((v) => v !== 0));
    const r = ROTATIONS.find((r) => { const c = new Cube(3); c.cubies.forEach((q, i) => { q.m = cube.cubies[i].m.slice(); }); if (r) c.apply(r); return c.cubies.find((q) => q.home.join() === corner.home.join()).m.join() === '1,0,0,0,1,0,0,0,1'; });
    if (r === undefined) return { ok: false };
    if (r) { out.push({ step: 'cube3.centres', id: 'guide.hold', moves: r.split(' ') }); cube.apply(r); }
    if (!centresStep('cube3.centres')(cube, out)) return { ok: false };
  }
  return { ok: true, steps: stepsOf(out), solved: s };
}
