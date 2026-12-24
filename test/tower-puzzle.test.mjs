import test from 'node:test';
import assert from 'node:assert/strict';
import { TOWER as P } from '../src/tower-puzzle.js';
import * as M from '../src/cuboid.js';
import { heldName } from '../src/tower-state.js';
import { solveCube } from '../src/solver-api.js';

const toModel = (f) => { const out = []; f.forEach((c, i) => { out[P.MODEL_INDEX[i]] = c; }); return out; };

test('2×2×4 in-shape turns match the solver model', () => {
  const start = P.fromFacelets(P.randomFacelets());
  const startF = P.facelets(start);
  for (const name of Object.keys(M.MOVE_GEOM)) {
    const app = heldName(name);
    assert.ok(P.MOVES[app], `${name} → ${app}`);
    assert.deepEqual(toModel(P.facelets(P.apply(start, app))), M.applyMove(toModel(startF), M.MOVES[name]), `${name} → ${app}`);
  }
});

test('2×2×4 sides quarter-turn and shape-shift, inner layers turn alone', () => {
  const solved = P.solvedState();
  for (const side of ['R', 'L', 'F', 'B']) {
    const shifted = P.apply(solved, side);
    assert.equal(P.isInShape(shifted), false, `${side} leaves the box`);
    assert.equal(P.outsideCount(shifted), 4, `${side} swings half the tower out`);
    assert.equal(P.facelets(shifted), null);
    // four quarter turns come back, and two are the old half turn
    assert.ok(P.equal(P.applyAll(solved, [side, side, side, side]), solved));
    assert.ok(P.isInShape(P.applyAll(solved, [side, side])));
  }
  // the second layer from the top turns without the top layer
  const inner = P.apply(solved, '2U');
  assert.ok(P.isInShape(inner));
  assert.notDeepEqual([...P.facelets(inner)], [...P.facelets(P.apply(solved, 'Uw'))]);
  assert.ok(P.equal(P.applyAll(solved, ['2U', 'U']), P.apply(solved, 'Uw')));
  // extra and inner layers lock while out of shape; central layers still turn
  const shifted = P.apply(solved, 'R');
  for (const locked of ['U', 'D', '2U', '2D']) assert.equal(P.isLegal(shifted, locked), false, locked);
  for (const free of ['R', 'L', 'F', 'B', 'Uw', 'Dw']) assert.equal(P.isLegal(shifted, free), true, free);
});

test('2×2×4 scramble is legal throughout and the solver solves it', () => {
  for (let trial = 0; trial < 6; trial++) {
    const scramble = P.randomScramble(25);
    let state = P.solvedState();
    for (const name of scramble) {
      assert.ok(P.isLegal(state, name), `${name} in ${scramble.join(' ')}`);
      state = P.apply(state, name);
    }
    const res = solveCube(state, { size: 224 });
    assert.ok(res.ok, res.error);
    let check = state;
    for (const name of res.moves) {
      assert.ok(P.isLegal(check, name), `solution step ${name}`);
      check = P.apply(check, name);
    }
    assert.ok(P.isSolved(check));
  }
});

test('2×2×4 rotations keep a solved tower solved and drags name real moves', () => {
  for (const r of P.ROTATIONS) assert.ok(P.isSolved(P.applyAll(P.solvedState(), r.moves)));
  // dragging each horizontal layer names that layer, not a wide turn
  assert.equal(P.dragMove(P.solvedState(), 1, 3, -1), 'U');
  assert.equal(P.dragMove(P.solvedState(), 1, 1, -1), '2U');
  assert.equal(P.dragMove(P.solvedState(), 1, -1, 1), '2D');
  assert.equal(P.dragMove(P.solvedState(), 1, -3, 1), 'D');
  assert.equal(P.dragMove(P.solvedState(), 0, 1, -1), 'R');
  assert.equal(P.dragMove(P.solvedState(), 0, 1, 1), "R'");
  assert.equal(P.dragMove(P.solvedState(), 2, 1, -2), 'F2');
  // out of shape, dragging a top piece sideways turns the central half that carries it
  const shifted = P.apply(P.solvedState(), 'R');
  assert.equal(P.dragMove(shifted, 1, 3, -1), 'Uw');
});

test('painting allows any colour anywhere (schemes differ)', () => {
  const blank = () => new Uint8Array(P.SIZE).fill(6);
  // every reachable in-shape position can be painted sticker by sticker
  for (let n = 0; n < 50; n++) {
    const want = P.randomFacelets(), f = blank();
    want.forEach((c, i) => { assert.equal(P.paintError(f, i, c), null); f[i] = c; });
    assert.ok(P.validate(f).ok);
    const state = P.fromFacelets(f);
    assert.ok(state);
    assert.deepEqual([...P.facelets(state)], [...f]);
  }
  const f = blank();
  let painted = 0;
  for (let i = 0; i < P.SIZE; i++) if (P.FACELETS[i].n[1] === 0 && !P.paintError(f, i, 5)) { f[i] = 5; painted++; }
  assert.equal(painted, 32); // side stickers: no colour is blocked
});

test('painting commit keeps the user scheme on the tower too', async () => {
  const { schemeOf, throughScheme } = await import('../src/scheme.js');
  const f = P.randomFacelets();
  const perms = [[0,1,2,3,4,5],[5,3,1,2,4,0],[3,0,4,5,2,1],[2,1,5,3,4,0]];
  for (const perm of perms) {
    const g = Uint8Array.from(f, (c) => perm[c]);
    assert.ok(P.validate(g).ok, `perm ${perm} valid`);
    const st = P.fromFacelets(g);
    assert.ok(st, `perm ${perm} state`);
    assert.deepEqual([...throughScheme(P.facelets(st), schemeOf(P, g, st))], [...g]);
  }
});
