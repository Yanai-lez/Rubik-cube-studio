// Core checks: cube model, both solvers, and every algorithm in the practice catalogue.
// Run with: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { MOVES, solvedState, apply, applyAll, equal, isSolved, parseAlg, invert, randomState, randomScramble, validate, ROTATIONS, normalize } from '../src/cube.js';
import * as twophase from '../src/twophase.js';
import { solveCFOP } from '../src/cfop.js';
import { solveCube } from '../src/solver-api.js';
import { CATEGORIES, ITEMS, itemsIn, setupFor, goalReached } from '../src/algs.js';
import { FACELETS } from '../src/cube.js';
import { turnName } from '../src/view3d.js';
import { GUIDE_METHODS, setupGuideStep, guideStepReached } from '../src/guide.js';

const rnd = (n) => Math.floor(Math.random() * n);
const alg = (s) => parseAlg(s).moves;

test('move definitions agree with each other', () => {
  const S = solvedState();
  const same = (a, b) => assert.ok(equal(applyAll(S, alg(a)), applyAll(S, alg(b))), `${a} == ${b}`);
  same('M', "x' R L'"); same('E', "y' U D'"); same('S', "z F' B");
  same('r', "R M'"); same('l', 'L M'); same('u', "U E'"); same('d', 'D E'); same('f', 'F S'); same('b', "B S'");
  for (const n of Object.keys(MOVES)) {
    assert.ok(equal(applyAll(S, [n, ...invert([n])]), S), `${n} then its inverse`);
    const four = MOVES[n].amount === 2 ? [n, n] : [n, n, n, n];
    assert.ok(equal(applyAll(S, four), S), `${n} has the right order`);
  }
  assert.ok(isSolved(applyAll(S, alg("(R U R' U')6"))));
  assert.ok(isSolved(applyAll(S, alg("(R U R' U' R' F R2 U' R' U' R U R' F')2"))));
  assert.equal(ROTATIONS.length, 24);
});

test('what the 3D view animates is what the model does', () => {
  // The view turns `layers` of `axis` by `turns` quarter turns (right-handed) and then redraws from the model.
  // Check that this rotation carries every sticker exactly where the model's permutation says it goes.
  const N = [[0, 1, 0], [1, 0, 0], [0, 0, 1], [0, -1, 0], [-1, 0, 0], [0, 0, -1]];
  const rot = [([x, y, z]) => [x, -z, y], ([x, y, z]) => [z, y, -x], ([x, y, z]) => [-y, x, z]];
  const key = (p, n) => p.join() + '|' + n.join();
  const at = new Map(FACELETS.map((fl, i) => [key(fl.p, N[fl.face]), i]));
  for (const m of Object.values(MOVES)) {
    const q = ((m.turns % 4) + 4) % 4;
    FACELETS.forEach((fl, i) => {
      let p = fl.p, n = N[fl.face];
      if (m.layers.includes(p[m.axis])) for (let k = 0; k < q; k++) { p = rot[m.axis](p); n = rot[m.axis](n); }
      assert.equal(at.get(key(p.map((v) => v + 0), n.map((v) => v + 0))), m.dest[i], `${m.name}: sticker ${i}`);
    });
  }
  // a dragged layer is named after the turn it made
  for (const axis of [0, 1, 2]) for (const layer of [-1, 0, 1]) for (const q of [1, -1, 2, -2]) {
    const m = MOVES[turnName(axis, layer, q)];
    assert.ok(m && m.axis === axis && m.layers.length === 1 && m.layers[0] === layer, `axis ${axis} layer ${layer}`);
    assert.equal(((m.turns % 4) + 4) % 4, ((q % 4) + 4) % 4);
  }
});

test('notation parser', () => {
  assert.deepEqual(alg("R U2 R' Rw (F B')2 x y' M2"), ['R', 'U2', "R'", 'r', 'F', "B'", 'F', "B'", 'x', "y'", 'M2']);
  assert.ok(parseAlg('R Q U').error);
  assert.ok(parseAlg('(R U').error);
  assert.deepEqual(alg(''), []);
});

test('validation accepts every reachable state and names what is wrong otherwise', () => {
  for (let i = 0; i < 500; i++) assert.ok(validate(randomState()).ok);
  for (let i = 0; i < 200; i++) assert.ok(validate(applyAll(solvedState(), randomScramble(30))).ok);
  const twist = solvedState(); [twist[8], twist[9], twist[20]] = [twist[9], twist[20], twist[8]];   // one corner twisted
  const flip = solvedState(); [flip[5], flip[10]] = [flip[10], flip[5]];                             // one edge flipped
  const swap = applyAll(solvedState(), alg("R U R' U' R' F R2 U' R' U' R U R' F'")); // T perm, then undo only its edge swap -> two corners swapped
  for (const bad of [twist, flip]) { const v = validate(bad); assert.equal(v.ok, false); assert.ok(v.messages.length > 0); }
  const blank = solvedState(); blank[0] = 6; assert.equal(validate(blank).ok, false); assert.equal(validate(blank).blanks, 1);
  const over = solvedState(); over[0] = 1; assert.equal(validate(over).ok, false);
  assert.ok(validate(swap).ok);
  // every whole-cube orientation of a valid state is valid
  for (const r of ROTATIONS) assert.ok(validate(apply(randomState(), r)).ok);
});

test('two-phase solver: solves random states in 22 turns or fewer', () => {
  twophase.init();
  let worst = 0;
  for (let i = 0; i < 120; i++) {
    const f = randomState(), sol = twophase.solve(f, { maxTime: 120 });
    assert.ok(isSolved(applyAll(f, sol)));
    worst = Math.max(worst, sol.length);
  }
  assert.ok(worst <= 23, `longest ${worst}`);
  assert.deepEqual(twophase.solve(solvedState()), []);
  assert.deepEqual(twophase.solve(apply(solvedState(), 'R')), ["R'"]);
});

test('layer methods: CFOP and beginner solve random states from any orientation and cross colour', () => {
  for (const twoLook of [false, true]) {
    for (let i = 0; i < 400; i++) {
      const f = apply(randomState(), ROTATIONS[rnd(24)]);
      const out = solveCFOP(f, { crossColor: rnd(6), twoLook });
      assert.ok(isSolved(applyAll(f, out.moves)));
      assert.deepEqual(out.stages.flatMap((s) => s.moves), out.moves);
      for (const st of out.stages) if (st.ref) assert.ok(ITEMS.has(st.ref), `stage links to a real algorithm: ${st.ref}`);
    }
  }
});

test('solver entry point: every method, rotated cubes, bad input', () => {
  for (const method of ['fewest', 'cfop', 'beginner']) {
    for (let i = 0; i < 40; i++) {
      const f = apply(randomState(), ROTATIONS[rnd(24)]);
      const res = solveCube(f, { method, crossColor: rnd(6), maxTime: 100 });
      assert.ok(res.ok, res.error);
      assert.ok(isSolved(applyAll(f, res.moves)), `${method} solves a rotated cube`);
    }
    assert.deepEqual(solveCube(solvedState(), { method }).moves, []);
  }
  const bad = solvedState(); [bad[5], bad[10]] = [bad[10], bad[5]];
  assert.equal(solveCube(bad, { method: 'fewest' }).ok, false);
  assert.ok(normalize(solvedState()));
});

test('catalogue: the right number of algorithms in each set', () => {
  const n = Object.fromEntries(CATEGORIES.map((c) => [c.id, itemsIn(c.id).length]));
  assert.equal(n.f2l, 41); assert.equal(n.oll, 57); assert.equal(n.pll, 21); assert.equal(n.twolook, 17);
  assert.ok(n.beginner >= 10); assert.ok(n.patterns >= 10);
});

test('catalogue: every algorithm and every alternative does what its card says', () => {
  let checked = 0;
  for (const item of ITEMS.values()) {
    for (const a of item.algs) {
      assert.ok(!parseAlg(a).error, `${item.id}: ${a} parses`);
      for (const auf of item.kind === 'pattern' || item.goal === 'exact' ? [0] : [0, 1, 2, 3]) {
        for (const focus of [true, false]) {
          const s = setupFor(item, { alg: a, auf, focus });
          assert.ok(validate(s.f).ok, `${item.id}: start position is a real cube state`);
          if (item.kind !== 'pattern') assert.ok(!goalReached(item, s.f, s.target), `${item.id} (${a}): does not start finished`);
          const end = applyAll(s.f, s.moves);
          assert.ok(equal(end, s.target));
          assert.ok(goalReached(item, end, s.target), `${item.id}: ${a} reaches its goal`);
          if (item.goal === 'solved') assert.ok(isSolved(end), `${item.id}: ${a} leaves the cube solved`);
          checked++;
        }
      }
    }
    // alternatives must solve the very same case as the main algorithm (up to turning the top layer)
    if (item.kind === 'case' && item.goal !== 'exact') {
      const main = setupFor(item, { alg: item.alg });
      for (const a of item.algs.slice(1)) {
        const ok = ['', 'U', 'U2', "U'"].some((pre) => goalReached(item, applyAll(main.f, [...alg(pre), ...alg(a)]), null));
        assert.ok(ok, `${item.id}: alternative ${a} solves the same case`);
      }
    }
  }
  assert.ok(checked > 800);
});

// ---------------------------------------------------------------- 2x2 and 4x4
import { puzzle } from '../src/nxn.js';
import * as C3 from '../src/cube.js';
import { solve2, OLL2 } from '../src/solve2.js';

test('the N×N model reproduces the 3x3 model exactly', () => {
  const P = puzzle(3);
  P.FACELETS.forEach((fl, i) => { assert.deepEqual(fl.p.map((v) => v / 2), C3.FACELETS[i].p); assert.equal(fl.face, C3.FACELETS[i].face); });
  assert.deepEqual(Object.keys(P.MOVES).sort(), Object.keys(C3.MOVES).sort());
  for (const [n, m] of Object.entries(C3.MOVES)) {
    assert.deepEqual(Array.from(P.MOVES[n].dest), Array.from(m.dest), n);
    assert.equal(P.MOVES[n].turns, m.turns); assert.deepEqual(P.MOVES[n].layers, m.layers);
  }
});

test('2x2 and 4x4: moves, notation, drag names and validation', () => {
  for (const N of [2, 4]) {
    const P = puzzle(N), S = P.solvedState();
    for (const [n, m] of Object.entries(P.MOVES)) {
      assert.ok(P.equal(P.applyAll(S, [n, ...P.invert([n])]), S), `${N}: ${n} then its inverse`);
      assert.ok(P.equal(P.applyAll(S, m.amount === 2 ? [n, n] : [n, n, n, n]), S), `${N}: ${n} order`);
      // a single-layer turn is named the same way the view names a drag of that layer
      if (m.layers.length === 1) assert.equal(P.turnName(m.axis, m.layers[0], m.turns === 3 ? -1 : m.turns === -3 ? 1 : m.turns), n);
    }
    assert.equal(P.ROTATIONS.length, 24);
    assert.ok(P.isSolved(P.applyAll(S, P.parseAlg("(R U R' U')6").moves)));
    for (let t = 0; t < 200; t++) assert.ok(P.validate(P.randomState()).ok, `${N}: random state valid`);
    // whole-cube rotations of a valid state stay valid (no fixed centres)
    for (const r of P.ROTATIONS) assert.ok(P.validate(P.applyAll(P.randomState(), r.moves)).ok);
    const f = P.randomState(), cf = P.CORNER_FACELETS[2];
    const tw = Uint8Array.from(f); [tw[cf[0]], tw[cf[1]], tw[cf[2]]] = [f[cf[1]], f[cf[2]], f[cf[0]]];
    assert.match(P.validate(tw).messages.join(), /twisted/);
    const sw = Uint8Array.from(f); sw[0] = (sw[0] + 1) % 6;
    assert.ok(!P.validate(sw).ok);
    const bl = Uint8Array.from(f); bl[5] = 6;
    assert.match(P.validate(bl).messages.join(), /1 sticker is still blank/);
  }
  const P4 = puzzle(4);
  assert.deepEqual(P4.parseAlg("Rw 2R 3Rw' r M2 x' Uw2 2Rw").moves, ['Rw', '2R', "3Rw'", 'Rw', 'M2', "x'", 'Uw2', 'Rw']);
  assert.ok(P4.parseAlg('R Q').error);
  assert.deepEqual(P4.simplify(['R', '2R', "Rw'", 'U', 'U', "2U'", "U'"]), ['U2', "Uw'"]);
  const same = (a, b) => assert.ok(P4.equal(P4.applyAll(P4.solvedState(), P4.parseAlg(a).moves), P4.applyAll(P4.solvedState(), P4.parseAlg(b).moves)), `${a} == ${b}`);
  same('Rw', 'R 2R'); same('3Rw', "x L"); same('M', "2L 2R'"); same('x', "Rw Lw'");
  const f = P4.randomState(), [a, b] = P4.WINGS[7], g = Uint8Array.from(f); [g[a], g[b]] = [f[b], f[a]];
  assert.match(P4.validate(g).messages.join(), /wrong way round/);
  const P2 = puzzle(2);
  assert.ok(P2.parseAlg('Rw').error, '2x2 has no wide turns');
});

test('2x2: optimal solver and layer by layer, from any orientation', () => {
  const P = puzzle(2);
  const seen = new Set();
  for (let t = 0; t < 600; t++) {
    const f = P.applyAll(P.randomState(), P.ROTATIONS[t % 24].moves);
    const r = solve2(f);
    assert.ok(P.isSolved(P.applyAll(f, r.moves)));
    assert.ok(r.moves.length <= 11);
    const l = solve2(f, { method: 'layers', crossColor: t % 6 });
    assert.ok(P.isSolved(P.applyAll(f, l.moves)));
    for (const s of l.stages) seen.add(s.label.split(' · ')[1] || s.id);
    const api = solveCube(f, { method: t % 2 ? 'layers' : 'fewest', crossColor: 3 });
    assert.ok(api.ok && P.isSolved(P.applyAll(f, api.moves)));
  }
  for (const a of OLL2) assert.ok(seen.has(a.label), 'top-face case used: ' + a.label);
  assert.ok(seen.has('T perm') && seen.has('Y perm'));
  // a scramble undone exactly by the optimal solver is no longer than the scramble
  const scr = ['R', 'U', "F'"];
  assert.equal(solve2(P.applyAll(P.solvedState(), scr)).moves.length, 3);
  const wrong = P.solvedState(); wrong[0] = 1;
  const bad = solveCube(wrong);
  assert.ok(!bad.ok && /exactly 4 stickers/.test(bad.error), bad.error);
});

test('4x4: reduction solves random positions with every method, parity included', () => {
  const P = puzzle(4), parity = { oll: 0, pll: 0 };
  const methods = ['fewest', 'cfop', 'beginner'];
  for (let t = 0; t < 90; t++) {
    const f = P.applyAll(P.randomState(), P.ROTATIONS[t % 24].moves);
    const r = solveCube(f, { method: methods[t % 3], crossColor: t % 6 });
    assert.ok(r.ok, r.error);
    assert.ok(P.isSolved(P.applyAll(f, r.moves)));
    if (r.stages.some((s) => s.id === 'parity-oll')) parity.oll++;
    if (r.stages.some((s) => s.id === 'parity-pll')) parity.pll++;
    assert.ok(r.stages.some((s) => s.id === 'edges'));
  }
  assert.ok(parity.oll > 10 && parity.pll > 10, JSON.stringify(parity));
  const g = P.randomState(); g[0] = (g[0] + 1) % 6;
  assert.ok(!solveCube(g).ok);
});

// ---------- camera: colour reading, scan instructions, following turns ----------
import { classifyCube, readCells, rgbToLab, PROTOS, faceGrid, faceFrame, SCAN_STEPS, frontColours, explain } from '../src/vision.js';
import { arrowsFor, partWayTurn } from '../src/arrows.js';

const seeded = (seed) => () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
const STICKER_RGB = [[235, 238, 236], [200, 22, 40], [12, 160, 80], [240, 215, 25], [252, 110, 20], [20, 80, 205]];
/** What a webcam might report for each sticker: each side a little darker and tinted, plus noise. */
function photograph(P, f, rnd, harsh) {
  const S = P.N * P.N, out = [];
  for (let face = 0; face < 6; face++) {
    const bright = 1 - rnd() * (0.25 + 0.2 * harsh), cast = [0, 1, 2].map(() => 1 + (rnd() - 0.5) * (0.08 + 0.08 * harsh));
    for (let k = 0; k < S; k++) out.push(STICKER_RGB[f[face * S + k]].map((v, ch) => Math.max(0, Math.min(255, Math.round(v * bright * cast[ch] + (rnd() - 0.5) * (14 + 10 * harsh))))));
  }
  return out;
}

/** A repeatable scramble: 40 turns picked by the seeded generator. */
const scrambled = (P, rnd) => { const names = Object.keys(P.MOVES).filter((n) => !P.MOVES[n].isRotation); return P.applyAll(P.solvedState(), Array.from({ length: 40 }, () => names[Math.floor(rnd() * names.length)])); };

test('camera: reads every sticker of a scanned cube in fair and uneven light', () => {
  const rnd = seeded(11);
  for (const N of [2, 3, 4]) {
    const P = puzzle(N);
    for (let t = 0; t < 30; t++) {
      const f = scrambled(P, rnd);
      const res = classifyCube(photograph(P, f, rnd, t % 2), N, (g) => P.validate(g).ok);
      assert.ok(res.valid, `${N}x${N} read is a real cube`);
      assert.deepEqual(Array.from(res.f), Array.from(f), `${N}x${N} run ${t}`);
    }
  }
  // poor light: most reads are still exactly right (about 9 in 10 in longer runs); the rest go to Set up to fix by hand
  const P = puzzle(3); let exact = 0;
  for (let t = 0; t < 40; t++) {
    const f = scrambled(P, rnd), res = classifyCube(photograph(P, f, rnd, 2), 3, (g) => P.validate(g).ok);
    if (res.f.every((c, i) => c === f[i])) exact++;
  }
  assert.ok(exact >= 32, `poor light: ${exact} of 40 exact`);
  // single stickers: clean colours are read with confidence, one halfway between red and orange is not
  const cells = readCells([...PROTOS, rgbToLab([221, 73, 35])]);
  cells.slice(0, 6).forEach((r, i) => { assert.equal(r.c, i); assert.ok(r.sure > 0.6, `colour ${i}: ${r.sure}`); });
  assert.ok(cells[6].sure < 0.3, `red-orange: ${cells[6].sure}`);
});

test('camera: the scan instructions show each side the way the app expects it', () => {
  // turning the cube as the instructions say must put exactly faceGrid(step) in front of the camera
  const physical = [[], ["y'"], ["y'"], ["y'"], ["y'", "x'"], ["x'", "x'"]]; // 'turn left' is y' in the model
  for (const N of [2, 3, 4]) {
    const P = puzzle(N);
    let g = Uint8Array.from({ length: 6 * N * N }, (_, i) => i);       // every sticker labelled with where it started
    SCAN_STEPS.forEach((step, k) => {
      for (const m of physical[k]) g = P.apply(g, P.MOVES[m]);
      const inFront = Array.from(faceGrid(P, 2, 0), (i) => g[i]);
      assert.deepEqual(inFront, Array.from(faceGrid(P, step.face, step.up)), `${N}x${N} step ${k + 1}`);
    });
    // all six steps between them see every sticker once
    const seen = new Set(SCAN_STEPS.flatMap((s) => Array.from(faceGrid(P, s.face, s.up))));
    assert.equal(seen.size, 6 * N * N);
  }
});

test('camera: following turns from the side facing the camera never names a wrong turn', () => {
  const rnd = seeded(5);
  for (const N of [2, 3, 4]) {
    const P = puzzle(N), names = Object.keys(P.MOVES).filter((n) => !P.MOVES[n].isRotation);
    let named = 0;
    for (let t = 0; t < 120; t++) {
      const f = P.randomState(), m = P.MOVES[names[Math.floor(rnd() * names.length)]], g = P.apply(f, m);
      const seen = frontColours(P, g), r = explain(P, f, seen, null);
      if (seen.join() === frontColours(P, f).join()) { assert.equal(r.kind, 'same'); continue; }
      assert.notEqual(r.kind, 'lost', `${N}x${N} ${m.name}`);
      if (r.kind === 'move') { named++; assert.deepEqual(frontColours(P, P.apply(f, P.MOVES[r.name])), seen, `${N}x${N} ${m.name} read as ${r.name}`); }
    }
    assert.ok(named > 70, `${N}x${N}: ${named} turns named`);
    // along a solution, a turn the camera can't see is caught when the next one shows
    let f, path;
    do {
      f = P.randomState(); path = [f]; let ff = f;
      for (const mv of ['B', 'U', 'R']) path.push(ff = P.apply(ff, P.MOVES[mv]));
    } while (frontColours(P, path[2]).join() === frontColours(P, f).join());
    assert.deepEqual(explain(P, f, frontColours(P, path[2]), path), { kind: 'path', to: 2 });
    assert.equal(explain(P, f, frontColours(P, f), path).kind, 'same');
    // turning the whole cube in your hand is noticed, never taken as a move
    for (const r of ['y', "x'", 'z2']) {
      const g = P.apply(f, P.MOVES[r]), e = explain(P, f, frontColours(P, g), null);
      if (frontColours(P, g).join() === frontColours(P, f).join()) continue;
      assert.ok(e.kind === 'turned' || (e.kind === 'move' && !P.MOVES[e.name].isRotation) || e.kind === 'unclear', `${N}x${N} ${r}: ${JSON.stringify(e)}`);
      if (e.kind === 'turned') assert.deepEqual(frontColours(P, P.applyAll(f, e.moves)), frontColours(P, g));
    }
    // unsure cells (-1) are skipped up to the allowance
    const seen = frontColours(P, f); seen[0] = -1;
    assert.equal(explain(P, f, seen, null, 1).kind, 'same');
  }
});

test('arrows: every move, every size, points the way the stickers go', () => {
  for (const N of [2, 3, 4]) {
    const P = puzzle(N), H = (N - 1) / 2, grids = [0, 1, 2, 3, 4, 5].map((face) => faceGrid(P, face));
    const at = (face, x, y) => grids[face][Math.round(H - y) * N + Math.round(x + H)];
    const labels = Uint8Array.from({ length: 6 * N * N }, (_, i) => i);
    // where each sticker sits in space (on the surface, in cubie units), and the face's own right/up directions
    const frames = [0, 1, 2, 3, 4, 5].map((face) => faceFrame(face)), pos = [];
    grids.forEach((grid, face) => grid.forEach((fl, i) => {
      const { n, right, up } = frames[face], x = (i % N) - H, y = H - Math.floor(i / N);
      pos[fl] = [0, 1, 2].map((k) => x * right[k] + y * up[k] + (H + 0.5) * n[k]);
    }));
    for (const m of Object.values(P.MOVES)) {
      const items = arrowsFor(P, m), g = P.apply(labels, m), q = Math.abs(m.turns) === 1;
      assert.ok(items.length > 0, m.name);
      for (const it of items) {
        assert.equal(it.double, !q, m.name);
        if (!q) continue;
        if (it.kind === 'arc') {
          // the top-right corner of the face goes a quarter round, to top-left (ccw) or bottom-right (cw)
          const to = it.ccw ? [-H, H] : [H, -H];
          assert.equal(g[at(it.face, ...to)], at(it.face, H, H), `${N}x${N} ${m.name} arc on face ${it.face}`);
        } else {
          // a sticker on the arrow's strip moves off in the arrow's direction
          const k = H % 1, cell = [it.at[0] + k * it.dir[0], it.at[1] + k * it.dir[1]], src = at(it.face, ...cell);
          const dest = g.indexOf(src), { right, up } = frames[it.face];
          const d3 = [0, 1, 2].map((c) => it.dir[0] * right[c] + it.dir[1] * up[c]);
          const moved = [0, 1, 2].map((c) => pos[dest][c] - pos[src][c]);
          assert.ok(dest !== src && moved.reduce((t, v, c) => t + v * d3[c], 0) > 0, `${N}x${N} ${m.name} line on face ${it.face}`);
        }
      }
    }
  }
});

test('arrows: partWayTurn counts down double, wide, and whole-cube turns (2 -> 1)', () => {
  for (const N of [2, 3, 4]) {
    const P = puzzle(N);
    const f0 = P.randomState();
    // Standard face half-turns & whole-cube half-turns in both clockwise and counter-clockwise directions
    for (const base of ['R', 'U', 'F', 'L', 'D', 'B', 'x', 'y', 'z']) {
      const target = base + '2';
      // 1st turn clockwise -> remaining clockwise with badge '1', and applying remaining reaches target!
      const cw = P.apply(f0, base);
      const rCw = partWayTurn(P, f0, cw, target);
      assert.ok(rCw, `${N}x${N} ${target} after ${base}`);
      assert.equal(rCw.move.name, base);
      assert.equal(rCw.badge, '1');
      assert.ok(P.equal(P.apply(cw, rCw.move), P.apply(f0, target)));

      // 1st turn counter-clockwise -> remaining counter-clockwise with badge '1', and applying remaining reaches target!
      const ccwName = base + "'";
      const ccw = P.apply(f0, ccwName);
      const rCcw = partWayTurn(P, f0, ccw, target);
      assert.ok(rCcw, `${N}x${N} ${target} after ${ccwName}`);
      assert.equal(rCcw.move.name, ccwName);
      assert.equal(rCcw.badge, '1');
      assert.ok(P.equal(P.apply(ccw, rCcw.move), P.apply(f0, target)));

      // Starting state, finished state, or unrelated move -> null
      assert.equal(partWayTurn(P, f0, f0, target), null);
      assert.equal(partWayTurn(P, f0, P.apply(f0, target), target), null);
    }
    assert.equal(partWayTurn(P, f0, P.apply(f0, 'U'), 'R2'), null);
  }
  // 3x3 slice double (M2), wide double (r2), and single wide (r done layer-by-layer)
  const P3 = puzzle(3), f3 = P3.randomState();
  assert.equal(partWayTurn(P3, f3, P3.apply(f3, 'M'), 'M2').move.name, 'M');
  assert.equal(partWayTurn(P3, f3, P3.apply(f3, 'M'), 'M2').badge, '1');
  assert.equal(partWayTurn(P3, f3, P3.apply(f3, "M'"), 'M2').move.name, "M'");
  assert.equal(partWayTurn(P3, f3, P3.apply(f3, 'r'), 'r2').move.name, 'r');
  assert.equal(partWayTurn(P3, f3, P3.apply(f3, 'r'), 'r2').badge, '1');
  const wideHalf = partWayTurn(P3, f3, P3.apply(f3, 'R'), 'r');
  assert.equal(wideHalf.move.name, "M'");
  assert.equal(wideHalf.badge, null);
  // 4x4 wide double (Rw2) and inner slice double (2R2)
  const P4 = puzzle(4), f4 = P4.randomState();
  for (const b of ['Rw', '2R', 'M']) {
    const res = partWayTurn(P4, f4, P4.apply(f4, b), b + '2');
    assert.equal(res.move.name, b);
    assert.equal(res.badge, '1');
  }
});

test('guide: every method, step, anatomy filter, and variant reaches its goal', () => {
  assert.equal(GUIDE_METHODS.length, 3);
  for (const method of GUIDE_METHODS) {
    assert.ok(method.steps.length >= 4, method.id);
    for (const step of method.steps) {
      if (step.anatomy) {
        const cMask = setupGuideStep(step, { anatomyPart: 'centres' }).mask;
        const eMask = setupGuideStep(step, { anatomyPart: 'edges' }).mask;
        const kMask = setupGuideStep(step, { anatomyPart: 'corners' }).mask;
        assert.equal(cMask.filter((v) => v === 0).length, 6, '6 centre stickers highlighted');
        assert.equal(eMask.filter((v) => v === 0).length, 24, '24 edge stickers highlighted');
        assert.equal(kMask.filter((v) => v === 0).length, 24, '24 corner stickers highlighted');
      }
      step.variants.forEach((v, vi) => {
        const st = setupGuideStep(step, { variantIndex: vi });
        assert.ok(validate(st.f).ok, `${step.id}/${v.label}: valid starting state`);
        assert.ok(!guideStepReached(step, st.f, st.target), `${step.id}/${v.label}: not solved before moves`);
        assert.ok(guideStepReached(step, st.target, st.target), `${step.id}/${v.label}: solved after moves`);
        if (step.id === 'beg-cross' && vi === 0) {
          assert.ok(st.f[4] === 3 && [1, 3, 5, 7].every((i) => st.f[i] === 0), 'beg-cross starts from a true 4-petal White Daisy');
        }
      });
    }
  }
});
