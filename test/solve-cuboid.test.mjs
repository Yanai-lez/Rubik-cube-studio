// 2×2×4 cuboid solver: 200 seeded random scrambles of 30 moves must all solve.
// Run with: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { MOVES, solvedState, applyAll, isSolved } from '../src/cuboid.js';
import { solveCuboid } from '../src/solve-cuboid.js';

// Deterministic RNG so the scramble set is the same on every run.
let seed = 42;
const rand = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;

test('solved state needs no moves', () => {
  assert.deepEqual(solveCuboid(solvedState()), []);
});

test('solver solves 200 random 30-move scrambles', () => {
  const names = Object.keys(MOVES);
  let solved = 0;
  let maxLength = 0;
  let totalLength = 0;
  for (let t = 0; t < 200; t++) {
    const scramble = Array.from({ length: 30 }, () => names[Math.floor(rand() * names.length)]);
    const state = applyAll(solvedState(), scramble);
    const solution = solveCuboid(state);
    assert.ok(solution.every((m) => MOVES[m]), `solution uses only known moves (scramble ${t})`);
    if (isSolved(applyAll(state, solution))) solved++;
    maxLength = Math.max(maxLength, solution.length);
    totalLength += solution.length;
  }
  console.log(`cuboid solver: ${solved}/200 solved, max solution ${maxLength}, average ${(totalLength / 200).toFixed(1)}`);
  assert.equal(solved, 200);
});

test('unreachable states are rejected', () => {
  const broken = solvedState();
  broken[0] = broken[1]; // duplicate a colour: no real position looks like this
  assert.throws(() => solveCuboid(broken), /invalid cuboid state/);
  assert.throws(() => solveCuboid([0, 1, 2]), /invalid cuboid state/);
});
