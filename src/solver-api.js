// solver-api.js — one entry point for every solver. Runs in a Web Worker, or on the page as a fallback.

import { normalize, isSolved, validate, analyze } from './cube.js';
import { puzzle } from './nxn.js';
import * as twophase from './twophase.js';
import * as cfop from './cfop.js';
import * as two from './solve2.js';
import * as four from './solve4.js';
import { solveBig } from './solve-big.js';

/** Build the tables a size needs, so the first solve is quick. */
export function warm(size = 3) {
  if (size === 2) two.init();
  else { twophase.init(); cfop.init(); if (size === 4) four.init(); }
}

function solve3(f, opts) {
  if (opts.method === 'cfop' || opts.method === 'beginner') {
    return cfop.solveCFOP(f, { crossColor: opts.crossColor ?? 0, twoLook: opts.method === 'beginner' });
  }
  const moves = twophase.solve(normalize(f), { maxTime: opts.maxTime ?? 350 });
  return { stages: [{ id: 'solution', label: 'Shortest route found', note: 'Found with Kociemba\u2019s two-phase search. God\u2019s number is 20: no position needs more.', moves }], moves };
}

/** What stops a reduced 4x4's 3x3 from being solvable: null, 'flip', 'parity', or another problem. */
function check3(f3) {
  const n = normalize(f3);
  if (!n) return 'centres';
  const kinds = analyze(n).problems.map((p) => p.kind);
  return kinds.includes('flip') ? 'flip' : kinds.includes('parity') ? 'parity' : kinds[0] || null;
}

/**
 * facelets: 6·N² colour ids (N = 2, 3 or 4, read from the length).
 * opts.method: 3x3 and 4x4 'fewest' | 'cfop' | 'beginner'; 2x2 'fewest' | 'layers'. opts.crossColor: colour id.
 * Returns { ok, stages: [{ id, label, note?, ref?, moves }], moves, ms } or { ok: false, error }.
 */
export function solveCube(facelets, opts = {}) {
  const f = Uint8Array.from(facelets);
  const N = f.length === 24 ? 2 : f.length === 96 ? 4 : f.length === 150 ? 5 : f.length === 216 ? 6 : 3;
  const P = puzzle(N);
  const t0 = performance.now();
  if (P.isSolved(f)) return { ok: true, stages: [], moves: [], ms: 0 };
  const v = N === 3 ? validate(f) : P.validate(f);
  if (!v.ok) return { ok: false, error: v.messages[0] };
  try {
    let out;
    if (N === 2) out = two.solve2(f, { method: opts.method === 'layers' ? 'layers' : 'fewest', crossColor: opts.crossColor ?? 0 });
    else if (N === 3) out = solve3(f, opts);
    else if (N >= 5) {
      out = solveBig(N, f);
      if (!out.ok) return { ok: false, error: out.error };
      if (!P.isSolved(P.applyAll(f, out.moves))) throw new Error('big cube check failed');
    }
    else {
      const red = four.reduce(f, { check3 });
      const f3 = four.to3x3(red.f);
      const s3 = isSolved(f3) ? { stages: [] } : solve3(f3, opts);
      const finish = s3.stages.map((s) => ({
        ...s, moves: four.map3to4(s.moves),
        ...(s.id === 'solution' ? { label: 'Finish as a 3×3', note: 'Centres and edges now act like a 3×3\u2019s. Kociemba\u2019s two-phase search finishes it in about 20 turns.' } : {}),
      }));
      const stages = [...red.stages, ...finish];
      out = { stages, moves: stages.flatMap((s) => s.moves) };
      if (!P.isSolved(P.applyAll(f, out.moves))) throw new Error('4x4 solver check failed');
    }
    return { ok: true, ...out, ms: performance.now() - t0 };
  } catch (e) {
    return { ok: false, error: 'This state can\u2019t be solved: ' + e.message };
  }
}
