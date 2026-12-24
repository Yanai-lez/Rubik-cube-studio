import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MOVE_GEOM, MOVES, STICKERS } from '../src/cuboid.js';
import { GRID, normalize, solvedState, applyAll, isSolved } from '../src/tower-state.js';
import { solveCuboid } from '../src/solve-cuboid.js';
import { TOWER } from '../src/tower-puzzle.js';
import { solveCube, warm } from '../src/solver-api.js';

const names = Object.keys(MOVE_GEOM);
const scramble = (s) => applyAll(s, Array.from({ length: 40 }, () => names[(Math.random() * names.length) | 0]));

test('tower: F is clockwise seen from the front', () => {
  const find = (p, n) => STICKERS.findIndex((s) => s.p.join() === p && s.n.join() === n);
  assert.equal(MOVES.F[find('1,1,3', '0,1,0')], find('1,-1,3', '1,0,0')); // top goes to the right
});

test('tower: the grids cover all 40 stickers once', () => {
  assert.equal(new Set(Object.values(GRID).flat(2)).size, 40);
});

test('tower: solves a painted tower however its colours are arranged', () => {
  // whole-puzzle turns of the colour scheme (colour order U R F D L B)
  const turnY = [0, 2, 4, 3, 5, 1], turnX = [2, 1, 3, 5, 4, 0];
  let schemes = [[0, 1, 2, 3, 4, 5]];
  for (let k = 0; k < schemes.length; k++) for (const t of [turnY, turnX]) {
    const next = schemes[k].map((c) => t[c]);
    if (!schemes.some((s) => s.join() === next.join())) schemes.push(next);
  }
  assert.equal(schemes.length, 24);
  for (const scheme of schemes) {
    const solved = solvedState().map((c) => scheme[c]);
    const painted = scramble(solved);
    const n = normalize(painted);
    assert.ok(n.state, n.error);
    const moves = solveCuboid(n.state);
    const end = applyAll(painted, moves);
    for (const face of Object.values(GRID)) assert.equal(new Set(face.flat().map((i) => end[i])).size, 1);
    assert.ok(isSolved(applyAll(n.state, moves)));
  }
});

test('tower: rejects an impossible painting with a message', () => {
  const s = solvedState();
  s[0] = -1;
  assert.ok(normalize(s).error);
});

test('tower: shape-shifted scrambles get a short solution, not the ~80-turn layered one', () => {
  warm(TOWER.N);
  let seed = 7;
  const rng = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  for (let i = 0; i < 10; i++) {
    const state = TOWER.applyAll(TOWER.solvedState(), TOWER.randomScramble(25, rng));
    const out = solveCube(state, { size: TOWER.N });
    assert.ok(out.ok, out.error);
    assert.ok(out.moves.length <= 25, `solution ${out.moves.length} turns (scramble ${i})`);
    let check = state;
    for (const n of out.moves) { assert.ok(TOWER.isLegal(check, n), n); check = TOWER.apply(check, n); }
    assert.ok(TOWER.isSolved(check));
  }
});
