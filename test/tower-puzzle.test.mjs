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

test('solved painting: net and solver 3D identical, F second row green not orange', async () => {
  const { schemeOf, throughScheme, towerTileColour } = await import('../src/scheme.js');
  // Live-reproduced: painting load solved U white, L orange, F green, R red,
  // B blue, D yellow; switching to Solve showed F second row orange in 3D
  // while the net stayed solved. Colour indices: white0 red1 green2 yellow3 orange4 blue5.
  const faceColour = [0, 1, 2, 3, 4, 5]; // U R F D L B
  const draft = new Uint8Array(P.SIZE);
  P.FACELETS.forEach((fl, i) => { draft[i] = faceColour[fl.face]; });
  const perms = [[0,1,2,3,4,5],[0,4,2,5,1,3],[5,3,1,2,4,0],[3,0,4,5,2,1],[2,1,5,3,4,0]];
  for (const perm of perms) {
    const g = Uint8Array.from(draft, (c) => perm[c]); // solved in this scheme
    const st = P.fromFacelets(g);
    assert.ok(st, `perm ${perm} state`);
    const scheme = schemeOf(P, g, st);
    // net in play/solve = painting exactly
    assert.deepEqual([...throughScheme(P.facelets(st), scheme)], [...g], `perm ${perm} net`);
    // 3D tile colour at every slot = net colour at that slot
    const fl = P.facelets(st);
    for (const pc of P.decode(st)) for (const stkr of pc.stickers) {
      const shown = scheme[towerTileColour(P, pc, stkr, fl)];
      const n = [0,1,2].map((i) => stkr.n[0]*pc.o[0][i] + stkr.n[1]*pc.o[1][i] + stkr.n[2]*pc.o[2][i]);
      const slot = P.FACELETS.findIndex((x) => x.face === [ [0,1,0],[1,0,0],[0,0,1],[0,-1,0],[-1,0,0],[0,0,-1] ].findIndex((m) => m.join() === n.join()) && x.p.join() === pc.p.join());
      assert.equal(shown, g[slot], `perm ${perm} piece ${pc.id} slot ${slot}`);
    }
    if (perm.join() === '0,1,2,3,4,5') {
      const fSecondRow = P.FACELETS.map((x, i) => [x, i]).filter(([x]) => x.face === 2 && x.r === 1).map(([, i]) => g[i]);
      assert.deepEqual(fSecondRow, [2, 2], 'F second row green, not orange');
    }
  }
});

test('painting -> Solve tab transfer is identity, no shifted second row', async () => {
  const { schemeOf, throughScheme } = await import('../src/scheme.js');
  const fs = await import('node:fs');
  // Live state before the fix: main was a 2U' state in a red/blue-swapped
  // scheme (net second row L blue, F orange, R green, B red) while the
  // painting draft was solved; switching to Solve showed the old main state.
  const scheme = [0, 5, 2, 3, 4, 1];
  const draft = throughScheme(P.facelets(P.solvedState()), scheme); // solved painting
  assert.ok(P.validate(draft).ok);
  // The transfer commitDraft performs on leaving Set up:
  const state = P.fromFacelets(draft);
  const sch = schemeOf(P, draft, state);
  assert.ok(P.isSolved(state), 'Solve tab state is solved, as painted');
  assert.deepEqual([...throughScheme(P.facelets(state), sch)], [...draft], 'net identical to painting');
  // And setTab must actually perform that commit for a valid dirty draft.
  const app = fs.readFileSync(new URL('../src/app.js', import.meta.url), 'utf8');
  assert.match(app, /tab === 'setup' && name !== 'setup' && draftDirty && draft && main\.P\.validate\(draft, COLOR_NAMES\)\.ok\) commitDraft\(\)/);
});

test('persisted tower/morphix state+scheme repaired on load, status matches net', async () => {
  const { repairPersisted, displayedSolved, throughScheme, uniformFacelets } = await import('../src/scheme.js');
  const { DUO } = await import('../src/pyraminx-duo.js');
  const scheme = [0, 5, 2, 3, 4, 1]; // user's red/blue-swapped scheme

  // Old persisted shape: 40 painted facelets, solved in the user's scheme.
  const solvedDraft = throughScheme(P.facelets(P.solvedState()), scheme);
  let r = repairPersisted(P, [...solvedDraft], null);
  assert.equal(r.repaired, true, 'old facelet save migrated');
  assert.ok(displayedSolved(P, r.state, r.scheme), 'status Solved only over a uniform net');
  assert.deepEqual([...throughScheme(P.facelets(r.state), r.scheme)], [...solvedDraft]);

  // Old persisted shape with the shifted second row (F orange) and a scheme
  // that does not match it: loads as that exact net, status NOT solved.
  const shifted = throughScheme(P.facelets(P.apply(P.solvedState(), "2U'")), scheme);
  r = repairPersisted(P, [...shifted], [0, 1, 2, 3, 4, 5]);
  assert.equal(displayedSolved(P, r.state, r.scheme), false, 'shifted row never claims Solved');
  assert.deepEqual([...throughScheme(P.facelets(r.state), r.scheme)], [...shifted], 'net identical to save');

  // Encoded state with a garbage orientation byte / garbage scheme: reset to
  // solved in the user's scheme, uniform facelets.
  const bad = [...P.solvedState()]; bad[3] = 99;
  r = repairPersisted(P, bad, scheme);
  assert.equal(r.repaired, true);
  assert.ok(P.equal(r.state, P.solvedState()) && displayedSolved(P, r.state, r.scheme));
  assert.ok(uniformFacelets(P, throughScheme(P.facelets(r.state), r.scheme)));
  r = repairPersisted(P, [...P.solvedState()], [0, 0, 1, 2, 3, 4]);
  assert.equal(r.scheme, null, 'non-permutation scheme dropped');
  assert.ok(displayedSolved(P, r.state, r.scheme));

  // A legit scrambled encoded state is untouched.
  const scrambled = P.applyAll(P.solvedState(), P.randomScramble(12));
  r = repairPersisted(P, [...scrambled], scheme);
  assert.equal(r.repaired, false);
  assert.ok(P.equal(r.state, scrambled));

  // Pyramorphix: old 16-facelet save migrates; garbage resets; scramble kept.
  const morphDraft = throughScheme(DUO.facelets(DUO.solvedState()), scheme);
  r = repairPersisted(DUO, [...morphDraft], null);
  assert.equal(r.repaired, true);
  assert.ok(displayedSolved(DUO, r.state, r.scheme));
  assert.deepEqual([...throughScheme(DUO.facelets(r.state), r.scheme)], [...morphDraft]);
  r = repairPersisted(DUO, new Array(DUO.stateSize).fill(7), scheme);
  assert.equal(r.repaired, true);
  assert.ok(displayedSolved(DUO, r.state, r.scheme));
  const morphScrambled = DUO.applyAll(DUO.solvedState(), DUO.randomScramble(8));
  r = repairPersisted(DUO, [...morphScrambled], scheme);
  assert.equal(r.repaired, false);
  assert.ok(DUO.equal(r.state, morphScrambled));
});
