// The big-cube solver (5×5 and 6×6): random scrambles are solved and the solution is played back on our model.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { puzzle } from '../src/nxn.js';
import { solveCube } from '../src/solver-api.js';

for (const N of [5, 6]) {
  test(`${N}×${N}: solver solves random scrambles`, () => {
    const P = puzzle(N);
    for (let t = 0; t < 5; t++) {
      const s = P.randomScramble(40, Math.random);
      const f = P.applyAll(P.solvedState(), Array.isArray(s) ? s : P.parseAlg(s));
      assert.ok(P.validate(f).ok, `${N}: scrambled state is valid`);
      const r = solveCube(f, { method: 'fewest' });
      assert.ok(r.ok, `${N}: ${r.error}`);
      assert.ok(P.isSolved(P.applyAll(f, r.moves)), `${N}: solution solves the cube`);
    }
  });
}
