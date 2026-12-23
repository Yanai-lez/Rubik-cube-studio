import test from 'node:test';
import assert from 'node:assert/strict';
import { TOWER as P } from '../src/tower-puzzle.js';
import * as M from '../src/cuboid.js';
import { heldName } from '../src/tower-state.js';

const toModel = (f) => { const out = []; f.forEach((c, i) => { out[P.MODEL_INDEX[i]] = c; }); return out; };

test('2×2×4 puzzle turns match the solver model', () => {
  const start = P.randomState();
  for (const name of Object.keys(M.MOVE_GEOM)) {
    const app = heldName(name);
    assert.ok(P.MOVES[app], `${name} → ${app}`);
    assert.deepEqual(toModel(P.apply(start, app)), M.applyMove(toModel(start), M.MOVES[name]), `${name} → ${app}`);
  }
});

test('2×2×4 rotations keep a solved tower solved and drags name real moves', () => {
  for (const r of P.ROTATIONS) assert.ok(P.isSolved(P.applyAll(P.solvedState(), r.moves)));
  for (const layer of [-1.5, -0.5, 0.5, 1.5]) {
    for (const q of [-2, -1, 1, 2]) {
      const m = P.MOVES[P.turnName(1, layer, q)];
      assert.deepEqual([...m.layers].sort(), [...P.dragLayers(1, layer)].sort());
      if (Math.abs(q) === 1) assert.equal(m.turns, q);
    }
  }
});

test('painting allows only what a real tower can have', () => {
  const blank = () => new Uint8Array(P.SIZE).fill(6);
  // every reachable position can be painted sticker by sticker
  for (let n = 0; n < 50; n++) {
    const want = P.randomState(), f = blank();
    want.forEach((c, i) => { assert.equal(P.paintError(f, i, c), null); f[i] = c; });
    assert.ok(P.validate(f).ok);
  }
  const f = blank();
  let painted = 0;
  for (let i = 0; i < P.SIZE; i++) if (P.FACELETS[i].n[1] === 0 && !P.paintError(f, i, 5)) { f[i] = 5; painted++; }
  assert.equal(painted, 8);
});
