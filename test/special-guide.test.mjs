// Guide + Learn for the special puzzles: every guided sequence is legal from
// its practice start and reaches the step goal on the real model, and every
// new string exists in all five translated languages.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { TOWER } from '../src/tower-puzzle.js';
import { DUO } from '../src/pyraminx-duo.js';
import { PYRAMINX } from '../src/pyraminx.js';
import { SPECIAL_GUIDES, specialLearnItems } from '../src/special-guide.js';
import { setupGuideStep, guideStepReached } from '../src/guide.js';

const Ps = { [TOWER.N]: TOWER, [DUO.N]: DUO, [PYRAMINX.N]: PYRAMINX };

test('special guides cover tower, Pyramorphix and Pyraminx with 4 steps each', () => {
  assert.deepEqual(Object.keys(SPECIAL_GUIDES).map(Number).sort(), [DUO.N, PYRAMINX.N, TOWER.N].sort());
  for (const g of Object.values(SPECIAL_GUIDES)) assert.equal(g.steps.length, 4);
});

test('every guided variant is legal from its start and reaches its goal', () => {
  for (const [n, g] of Object.entries(SPECIAL_GUIDES)) {
    const P = Ps[n];
    for (const step of g.steps) {
      step.variants.forEach((v, vi) => {
        const setup = setupGuideStep(step, { variantIndex: vi, P });
        assert.ok(setup.moves.length, `${step.id} ${v.label} has moves`);
        assert.ok(!guideStepReached(step, setup.f, setup.target, P), `${step.id} ${v.label} does not start done`);
        let f = setup.f;
        for (const m of setup.moves) {
          assert.ok(P.isLegal(f, m), `${step.id} ${v.label}: ${m} legal`);
          f = P.apply(f, m);
        }
        assert.ok(guideStepReached(step, f, setup.target, P), `${step.id} ${v.label} reaches goal`);
        assert.ok(P.isSolved(f), `${step.id} ${v.label} ends solved`);
      });
    }
  }
});

test('learn drills mirror the guide steps and solve from their start', () => {
  for (const [n, P] of Object.entries(Ps)) {
    const items = specialLearnItems(+n);
    assert.equal(items.length, 4);
    for (const it of items) {
      const moves = P.parseAlg(it.alg).moves;
      let f = P.applyAll(P.solvedState(), P.invert(moves));
      for (const m of moves) { assert.ok(P.isLegal(f, m), `${it.id} ${m}`); f = P.apply(f, m); }
      assert.ok(P.isSolved(f), `${it.id} solves`);
    }
  }
});

test('taught claims hold: sledgehammer cycles edges only, half turns keep shape', () => {
  const solvedNet = PYRAMINX.netFacelets(PYRAMINX.solvedState());
  const after = PYRAMINX.netFacelets(PYRAMINX.applyAll(PYRAMINX.solvedState(), PYRAMINX.parseAlg("R' L R L'").moves));
  const changed = [...solvedNet].filter((c, i) => c !== after[i]).length;
  assert.ok(changed > 0 && changed <= 6, `sledgehammer touches few stickers (${changed})`);
  for (const [P, alg] of [[TOWER, 'R2 U F2'], [DUO, 'R2 U2']]) {
    let f = P.solvedState();
    for (const m of P.parseAlg(alg).moves) { f = P.apply(f, m); assert.ok(P.isInShape(f), `${P.label} ${m} keeps shape`); }
  }
});

test('Pyramorphix half-turn drill: R2 U2 setup stays a pyramid, U2 R2 undoes it', () => {
  const item = specialLearnItems(DUO.N).find((it) => it.id === 'learn-morphix-half');
  assert.ok(item, 'drill exists in Learn');
  assert.equal(item.alg, 'U2 R2', 'guided moves undo the setup, last turn first');
  // Setup from solved, exactly as on the physical puzzle.
  let f = DUO.solvedState();
  for (const m of ['R2', 'U2']) {
    f = DUO.apply(f, m);
    assert.ok(DUO.isInShape(f), `${m} keeps the pyramid shape`);
  }
  assert.ok(!DUO.isSolved(f), 'setup mixes the colours');
  // The drill start in the app is that setup position.
  const setup = setupGuideStep(item.step, { variantIndex: 0, P: DUO });
  assert.ok(DUO.equal(setup.f, f), 'app drill starts at the R2 U2 setup');
  assert.deepEqual(setup.moves, ['U2', 'R2']);
  for (const m of setup.moves) {
    f = DUO.apply(f, m);
    assert.ok(DUO.isInShape(f), `${m} keeps the pyramid shape`);
  }
  assert.ok(DUO.isSolved(f), 'undo returns to solved');
});

test('every special-guide string is translated in all 5 languages', () => {
  const strings = new Set();
  for (const g of Object.values(SPECIAL_GUIDES)) {
    strings.add(g.label); strings.add(g.badge); strings.add(g.summary);
    for (const s of g.steps) {
      strings.add(s.short); strings.add(s.title); strings.add(s.goalText); strings.add(s.why); strings.add(s.tip);
      for (const v of s.variants) strings.add(v.label);
    }
  }
  for (const code of ['he', 'ar', 'es', 'fr', 'de']) {
    const dict = JSON.parse(fs.readFileSync(new URL(`../src/lang/${code}.json`, import.meta.url), 'utf8'));
    for (const s of strings) assert.ok(dict[s], `${code} missing: ${s.slice(0, 60)}`);
  }
});
