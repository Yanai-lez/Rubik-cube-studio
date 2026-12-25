// Button audit regression: every pad button and quick sequence must be a real
// move on its puzzle, and guide/learn tabs show on every puzzle.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { puzzle as cube } from '../src/nxn.js';
import { TOWER } from '../src/tower-puzzle.js';
import { DUO } from '../src/pyraminx-duo.js';
import { PYRAMINX } from '../src/pyraminx.js';

const app = fs.readFileSync(new URL('../src/app.js', import.meta.url), 'utf8');
const TOWER_N = TOWER.N, DUO_N = DUO.N, PYR_N = PYRAMINX.N;
const grab = (name) => {
  const s = app.indexOf(`const ${name} = {`);
  const e = app.indexOf('\n};', s);
  return eval('(' + app.slice(s + name.length + 9, e + 2) + ')');
};
const PAD = grab('PAD_GROUPS'), QUICK = grab('QUICK_SEQS');
const Ps = { 2: cube(2), 3: cube(3), 4: cube(4), 5: cube(5), 6: cube(6), [TOWER_N]: TOWER, [DUO_N]: DUO, [PYR_N]: PYRAMINX };

test('every pad button is a real move in every modifier', () => {
  for (const [n, P] of Object.entries(Ps)) {
    for (const [, bases] of PAD[n]) for (const b of bases.split(' ')) {
      for (const mod of ['', "'", '2']) {
        if (P.noHalf && mod === '2') continue;
        const name = P.tower && b.endsWith('2') ? b : b + mod;
        assert.ok(P.MOVES[name], `${n}: pad ${name} missing`);
        assert.ok(P.describe(name), `${n}: describe ${name}`);
      }
    }
  }
});

test('every quick sequence parses and is legal from solved', () => {
  for (const [n, P] of Object.entries(Ps)) {
    for (const [name, seq] of QUICK[n]) {
      const p = P.parseAlg(seq);
      assert.ok(!p.error && p.moves.length, `${n}: quick ${name}`);
      if (P.tower) {
        let s = P.solvedState();
        for (const m of p.moves) { assert.ok(P.isLegal(s, m), `tower quick ${name} ${m}`); s = P.apply(s, m); }
      }
    }
  }
});

test('guide and learn tabs show on every puzzle, special ones included', () => {
  assert.match(app, /tab-' \+ t\)\.hidden = false/);
  assert.doesNotMatch(app, /main\.P\.tetra\) && \(tab === 'guide'/);
});
