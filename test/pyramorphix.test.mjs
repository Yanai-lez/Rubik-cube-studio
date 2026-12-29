import test from 'node:test';
import assert from 'node:assert/strict';
import { DUO as P } from '../src/pyraminx-duo.js';

function mulberry32(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test('interface: Pyramorphix in the old Duo slot', () => {
  assert.equal(P.N, 220);
  assert.equal(P.label, 'Pyramorphix');
  assert.equal(P.kind, 'pyramorphix');
  assert.equal(P.SIZE, 16);
  assert.equal(P.STATE_SIZE, 24);
  assert.deepEqual(P.BASE_NAMES, ['R', 'L', 'U', 'D', 'F', 'B']);
  assert.equal(Object.keys(P.MOVES).length, 18);
  assert.deepEqual([...P.facelets(P.solvedState())], [2,2,2,2, 1,1,1,1, 5,5,5,5, 3,3,3,3]);
  assert.ok(P.isSolved(P.solvedState()));
  assert.ok(P.isInShape(P.solvedState()));
  assert.equal(P.STATE_COUNT, 136080);
});

test('section turns: order 4, half turn keeps pyramid shape, quarter shifts it', () => {
  const s = P.solvedState();
  for (const base of P.BASE_NAMES) {
    assert.ok(P.equal(P.applyAll(s, [base, base, base, base]), s), `${base} x4`);
    assert.ok(P.equal(P.applyAll(s, [base, base]), P.apply(s, base + '2')), `${base} ${base} = ${base}2`);
    assert.ok(P.equal(P.applyAll(s, [base, base + "'"]), s), `${base} inverse`);
    assert.equal(P.isInShape(P.apply(s, base)), false, `${base} quarter turn shape-shifts`);
    assert.equal(P.isInShape(P.apply(s, base + '2')), true, `${base}2 keeps pyramid shape`);
    assert.equal(P.movePieces(s, base).length, 4, `${base} carries half the puzzle`);
  }
});

test('shape restore returns to a pyramid in at most a few turns', () => {
  const rng = mulberry32(7);
  for (let i = 0; i < 50; i++) {
    const st = P.applyAll(P.solvedState(), P.randomScramble(14, rng));
    const restore = P.shapeRestore(st);
    assert.ok(restore && restore.length <= 4);
    assert.ok(P.isInShape(P.applyAll(st, restore)));
  }
});

test('solver solves scrambles in at most 9 turns', () => {
  const rng = mulberry32(42);
  for (let i = 0; i < 30; i++) {
    const st = P.applyAll(P.solvedState(), P.randomScramble(16, rng));
    const sol = P.solve(st);
    assert.ok(sol, 'solution exists');
    assert.ok(sol.length <= 9, `length ${sol.length}`);
    assert.ok(P.isSolved(P.applyAll(st, sol)));
  }
});

test('painting round-trips and rejects impossible paintings', () => {
  const rng = mulberry32(3);
  for (let i = 0; i < 30; i++) {
    let st = P.applyAll(P.solvedState(), P.randomScramble(10, rng));
    st = P.applyAll(st, P.shapeRestore(st));
    const f = P.facelets(st);
    if (!f) continue; // dual orientation has no F/R/L/D painting
    assert.ok(P.validate(f).ok, [...f].join(','));
    const back = P.fromFacelets(f);
    assert.ok(back);
    assert.deepEqual([...P.facelets(back)], [...f]);
  }
  const bad = P.facelets(P.solvedState());
  bad[0] = bad[4]; bad[4] = 2; // swap two corner stickers
  assert.equal(P.validate(bad).ok, false);
});

test('painting diagnosis names the exact problem', () => {
  const solved = [...P.facelets(P.solvedState())];
  const swap = (i, j) => { const f = [...solved]; [f[i], f[j]] = [f[j], f[i]]; return f; };
  // Valid painting: no diagnosis.
  assert.deepEqual(P.diagnosePainting(solved), []);
  assert.ok(P.validate(solved).ok);
  // Blank sticker.
  const blank = [...solved]; blank[0] = 6;
  assert.match(P.diagnosePainting(blank)[0], /1 sticker is still blank/);
  // Wrong colour counts, with the actual counts named.
  const counts = [...solved]; counts[0] = 1;
  assert.match(P.diagnosePainting(counts)[0], /exactly 4 colours with 4 stickers each; this painting has 5 red, 3 green/);
  // Two centres the same colour (swap front centre with a red corner sticker).
  assert.match(P.diagnosePainting(swap(3, 4))[0], /Two face centres are both red/);
  // A corner showing one colour twice (swap corner stickers across corners).
  const repeated = P.diagnosePainting(swap(0, 5));
  assert.ok(repeated.some((m) => /One corner shows green twice/.test(m)), repeated.join(' | '));
  // Two corners with the same three colours = the same piece twice.
  const duplicated = P.diagnosePainting(swap(0, 6));
  assert.ok(duplicated.some((m) => /Two corners show the same three colours \(green, yellow and blue\)/.test(m)), duplicated.join(' | '));
  // Mirrored corner order: swap two stickers of the top corner. Counts,
  // centres and colour sets stay real, so only the cyclic order is wrong.
  const mirror = P.diagnosePainting(swap(0, 4));
  assert.equal(mirror.length, 1);
  assert.match(mirror[0], /order of colours around the corners is mirrored/);
  assert.equal(P.validate(swap(0, 4)).ok, false);
  assert.equal(P.fromFacelets(swap(0, 4)), null);
  // Every diagnosis message is translated in all five languages, with the
  // colour-count detail pieces too.
  return import('node:fs').then((fs) => {
    const samples = [blank, counts, swap(3, 4), swap(0, 5), swap(0, 6), swap(0, 4)]
      .flatMap((f) => P.diagnosePainting(f));
    for (const code of ['he', 'ar', 'es', 'fr', 'de']) {
      const dict = JSON.parse(fs.readFileSync(new URL(`../src/lang/${code}.json`, import.meta.url), 'utf8'));
      for (const msg of samples) {
        const key = Object.keys(dict).find((k) => {
          const re = new RegExp('^' + k.split(/\{(\d|n|m)\}/).map((part, i) => (i % 2 ? '(.+?)' : part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))).join('') + '$');
          return re.test(msg);
        });
        assert.ok(key, `${code} missing diagnosis: ${msg.slice(0, 70)}`);
      }
    }
  });
});

test('piece bodies fill the tetrahedron and section halves are solid', () => {
  const vol = (solid) => {
    let v = 0;
    for (const f of solid.faces) for (let k = 1; k + 1 < f.polygon.length; k++) {
      const a = solid.vertices[f.polygon[0]], b = solid.vertices[f.polygon[k]], c = solid.vertices[f.polygon[k + 1]];
      v += a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]);
    }
    return Math.abs(v) / 6;
  };
  const total = P.PIECE_SOLIDS.reduce((t, s) => t + vol(s), 0);
  const tetra = vol({ vertices: [P.VERTEX_POS.U, P.VERTEX_POS.L, P.VERTEX_POS.R, P.VERTEX_POS.B], faces: [[0,2,1],[0,1,3],[0,3,2],[1,2,3]].map((polygon) => ({ polygon })) });
  assert.ok(Math.abs(total - tetra) < 1e-9, `${total} vs ${tetra}`);
  for (const s of P.PIECE_SOLIDS.slice(0, 4)) assert.ok(Math.abs(vol(s) - (3 * tetra) / 16) < 1e-9);
  for (const s of P.PIECE_SOLIDS.slice(4)) assert.ok(Math.abs(vol(s) - tetra / 16) < 1e-9);
});

test('notation parses section moves with half and prime', () => {
  assert.deepEqual(P.parseAlg("R U' F2 L D' B2").moves, ['R', "U'", 'F2', 'L', "D'", 'B2']);
  assert.ok(P.parseAlg('X').error);
  assert.deepEqual(P.simplify(['R', 'R', "U'", "U'"]), ['R2', 'U2']);
  // Plain language: which half, around which edge, how far, which way.
  assert.match(P.describe('R'), /half around the top-right edge a quarter turn clockwise/);
  assert.match(P.describe("F'"), /half around the top-left edge a quarter turn counter-clockwise/);
  assert.match(P.describe('D2'), /half around the bottom edge a half turn/);
  for (const name of Object.keys(P.MOVES)) assert.match(P.describe(name), /glowing half moves; the other half stays still/);
  assert.equal(new Set(P.BASE_NAMES.map((b) => P.shortLabel(b))).size, 6, 'each half has its own edge label');
});

test('every section turn is legal in every shape state; drag candidates carry the piece', () => {
  // Yanai's out-of-shape state after one turn: a square face (two flat
  // triangles) must rotate as one section, by drag and by move pad alike.
  const states = [P.solvedState()];
  for (const b of P.BASE_NAMES) states.push(P.apply(P.solvedState(), b));
  const rng = mulberry32(11);
  for (let i = 0; i < 30; i++) states.push(P.applyAll(P.solvedState(), P.randomScramble(9, rng)));
  for (const st of states) {
    for (const name of Object.keys(P.MOVES)) {
      assert.ok(P.isLegal(st, name), `${name} legal`);
      assert.equal(P.movePieces(st, name).length, 4, `${name} carries half`);
      assert.ok(P.apply(st, name), `${name} applies`);
    }
    for (let piece = 0; piece < 8; piece++) {
      const cands = P.dragCandidates(st, piece);
      assert.equal(cands.length, 3);
      assert.equal(new Set(cands.map((b) => P.MOVES[b].axis)).size, 3, 'one per axis');
      for (const b of cands) assert.ok(P.movePieces(st, b).includes(piece), `${b} carries piece ${piece}`);
    }
  }
  // The square-face section: after R, the two flat pieces sharing a square
  // face are carried together by exactly one candidate section of each.
  const st = P.apply(P.solvedState(), 'R');
  assert.equal(P.isInShape(st), false);
  for (const base of P.BASE_NAMES) {
    const carried = P.movePieces(st, base);
    assert.equal(carried.filter((id) => id >= 4).length, 2, `${base} carries two flats (square face)`);
  }
  assert.deepEqual(P.dragSnap(-Math.PI / 2), { q: 1, to: -Math.PI / 2 });
  assert.deepEqual(P.dragSnap(Math.PI / 2), { q: -1, to: Math.PI / 2 });
  assert.deepEqual(P.dragSnap(Math.PI), { q: -2, to: Math.PI });
  assert.equal(P.dragSnap(0.1).q, 0);
});

test('clarity: moving half tinted, RTL next-step line isolated (he + ar)', async () => {
  const fs = await import('node:fs');
  const read = (f) => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
  const view = read('src/view3d.js'), app = read('src/app.js'), css = read('src/style.css');
  // Moving half glows in its own colours; still half dims in its own colours.
  // No cyan shell/tint washing every face pale.
  assert.match(view, /duoTileMatsGlow/);
  assert.match(view, /duoTileMatsDim/);
  assert.match(view, /ids\.has\(tile\.userData\.pieceId\) \? duoTileMatsGlow\[col\] : duoTileMatsDim\[col\]/);
  assert.doesNotMatch(view, /duoGlowMat|0x19c8ff|lerp\(new T\.Color\(0xffffff\)/);
  assert.match(view, /emissive: hex, emissiveIntensity: 0\.5/);
  // Solver hint path refreshes the glow too (setHint), same as pad preview.
  assert.match(view, /hintMove = move \|\| null;\s+hintBadge = nextBadge;\s+refreshSectionGlow\(\);/);
  // Pyramorphix sentences omit the move letter (glyph shows it), so RTL order
  // cannot drop it mid-sentence.
  assert.match(app, /const nameHtml = p\.c\.P\.tetra \? '' :/);
  // Next-step sentence follows page direction in RTL; notation/counter isolated.
  assert.match(css, /html\[dir="rtl"\] \.transport \.next-line \{ direction: rtl; \}/);
  assert.match(css, /\.transport \.next-line :is\(b, \.n, \.cd-pill\)[^{]*\{ unicode-bidi: isolate; direction: ltr; \}/);
  assert.match(app, /<span class="w" dir="auto">\$\{words\}<\/span><span class="n"><bdi>/);
  // Half-turn explanations say "half turn" with no "(180°)" in any language.
  for (const code of ['he', 'ar', 'es', 'fr', 'de']) {
    const dict = JSON.parse(read(`src/lang/${code}.json`));
    const key = Object.keys(dict).find((k) => k.includes('a half turn.'));
    assert.ok(key, `${code} has half-turn explanation`);
    assert.ok(!dict[key].includes('180'), `${code} has no 180`);
    assert.ok(!key.includes('180'), 'source key has no 180');
  }
});

test('appearance panel reaches tower + Pyramorphix: finishes, explode, theme', async () => {
  const fs = await import('node:fs');
  const read = (f) => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
  const view = read('src/view3d.js'), app = read('src/app.js');
  // Every finish styles the Pyramorphix tile materials (normal/glow/dim),
  // including carbon map and cyber palette; tower shares tileMats/bodyMat.
  assert.match(view, /styleDuoMats\(id\)/);
  assert.match(view, /carbon:.*carbon: true/);
  assert.match(view, /cyber:.*CYBER_HEX/);
  assert.match(view, /\[duoTileMatsGlow,/);
  assert.match(view, /\[duoTileMatsDim,/);
  // Exploded view separates every puzzle radially; no duo exemption, and
  // repainting a state (after a turn) keeps the spread instead of snapping shut.
  assert.doesNotMatch(view, /P\.duo \? 1 : 1 \+ explodeCur/);
  assert.match(view, /const spread = 1 \+ explodeCur \* 0\.36/);
  assert.ok((view.match(/keep exploded-view spread/g) || []).length >= 4);
  // Theme is page-wide (CSS vars) plus view shadow/ring/motes for all puzzles.
  assert.match(app, /view\.setTheme\(dark\)/);
  assert.match(view, /setTheme\(dark\) \{/);
});

test('painting commit keeps the user scheme: no blue/green swap', async () => {
  const { schemeOf, throughScheme } = await import('../src/scheme.js');
  // Yanai's painting from his video: F blue, R red (yellow centre),
  // L green, D yellow (red centre) — a mirrored scheme vs the model.
  const draft = Uint8Array.from([5,5,5,5, 1,1,1,3, 2,2,2,2, 3,3,3,1]);
  assert.ok(P.validate(draft).ok);
  const state = P.fromFacelets(draft);
  assert.ok(state);
  const scheme = schemeOf(P, draft, state);
  assert.ok(scheme);
  assert.deepEqual([...throughScheme(P.facelets(state), scheme)], [...draft]);
  // Solved display in his colours: blue front, green left.
  const solved = throughScheme(P.facelets(P.solvedState()), scheme);
  assert.equal(solved[0], 5); assert.equal(solved[8], 2);
  // Every colour permutation of a real painting round-trips through the scheme.
  const perms = [[0,1,2,3,4,5],[0,4,5,3,1,2],[5,3,1,2,4,0],[3,0,4,5,2,1]];
  let f = null;
  for (let i = 0; i < 50 && !f; i++) f = P.facelets(P.randomState(mulberry32(i + 7)));
  for (const perm of perms) {
    const g = Uint8Array.from(f, (c) => perm[c]);
    const st = P.fromFacelets(g);
    assert.ok(st, `perm ${perm}`);
    assert.deepEqual([...throughScheme(P.facelets(st), schemeOf(P, g, st))], [...g]);
  }
});

test('netFacelets: actual colours out of shape, exact facelets in shape', () => {
  const rng = mulberry32(20261224);
  let inShape = 0, outShape = 0;
  for (let i = 0; i < 300; i++) {
    const s = P.randomState(rng);
    const nf = P.netFacelets(s);
    assert.equal(nf.length, 16);
    assert.ok([...nf].every((c) => c >= 0 && c <= 5), 'no grey/blank stickers on the map');
    const f = P.facelets(s);
    if (f) { inShape++; assert.deepEqual([...nf], [...f]); } else outShape++;
  }
  assert.ok(inShape > 0 && outShape > 0, `both shapes covered (${inShape}/${outShape})`);
  // Yanai's case: one quarter turn R out of shape — map is coloured, not solved.
  const r = P.apply(P.solvedState(), 'R');
  assert.equal(P.isInShape(r), false);
  assert.equal(P.facelets(r), null);
  const nf = P.netFacelets(r);
  assert.ok([...nf].every((c) => c <= 5));
  assert.notDeepEqual([...nf], [...P.facelets(P.solvedState())]);
});

test('initial load: counter, net and label agree with persisted state', async () => {
  const { repairPersisted, displayedSolved, historyForState, uniformFacelets, throughScheme } = await import('../src/scheme.js');
  // Legacy save: shifted state, no history. Must not open at 0 turns over
  // an out-of-shape 3D with a solved-looking net.
  const shifted = P.applyAll(P.solvedState(), ['R', 'U']);
  let r = repairPersisted(P, [...shifted], null);
  assert.equal(r.repaired, false);
  assert.ok(P.equal(r.state, shifted));
  assert.equal(P.isInShape(r.state), false, 'label: out of shape');
  assert.equal(displayedSolved(P, r.state, r.scheme), false, 'label: not solved');
  assert.equal(uniformFacelets(P, P.netFacelets(r.state)), false, 'net: not uniform/solved');
  let hist = historyForState(P, r.state, null);
  assert.ok(P.countMoves(hist) > 0, 'counter: nonzero');
  assert.ok(P.equal(P.applyAll(P.solvedState(), hist), r.state), 'history replays to the loaded state');
  // Saved history that matches is kept; one that does not is replaced.
  hist = historyForState(P, shifted, ['R', 'U']);
  assert.deepEqual(hist, ['R', 'U']);
  hist = historyForState(P, shifted, ['F']);
  assert.ok(P.equal(P.applyAll(P.solvedState(), hist), shifted));
  assert.notDeepEqual(hist, ['F']);
  // Solved save loads as a pyramid: uniform net, 0 turns, solved label.
  r = repairPersisted(P, [...P.solvedState()], null);
  assert.ok(P.isInShape(r.state) && displayedSolved(P, r.state, r.scheme));
  assert.ok(uniformFacelets(P, throughScheme(P.facelets(r.state), r.scheme)));
  assert.deepEqual(historyForState(P, r.state, ['R']), []);
  // Dual-tetrahedron "solved" and unreachable twists are corrupt saves:
  // both repair to the normal solved pyramid.
  const dual = P.applyAll(P.solvedState(), ['R', "L'"]);
  assert.ok(P.isSolved(dual) && !P.facelets(dual));
  r = repairPersisted(P, [...dual], null);
  assert.ok(P.equal(r.state, P.solvedState()) && displayedSolved(P, r.state, r.scheme));
  const twisted = P.solvedState(); twisted[8] = 1;
  assert.ok(P.validate(twisted).ok && !P.solve(twisted));
  r = repairPersisted(P, [...twisted], null);
  assert.equal(r.repaired, true);
  assert.ok(P.equal(r.state, P.solvedState()));
  // App wiring: history is restored on load and persisted with the state.
  const fs = await import('node:fs');
  const app = fs.readFileSync(new URL('../src/app.js', import.meta.url), 'utf8');
  assert.match(app, /c\.history = historyForState\(P, c\.f, store\.get\(cubeKey\(n\) \+ 'History', null\)\)/);
  assert.match(app, /store\.set\(cubeKey\(c\.P\.N\) \+ 'History', c\.history\)/);
});

test('solve screen: grip reference and do-not-fix-the-shape warning, translated', async () => {
  const fs = await import('node:fs');
  const app = fs.readFileSync(new URL('../src/app.js', import.meta.url), 'utf8');
  // Shown only for the Pyramorphix, only with a real solution to follow.
  assert.match(app, /if \(main\.P\.duo && res\.moves\.length > 0\)/);
  assert.match(app, /Hold the dim half still and turn only the glowing half/);
  assert.match(app, /do not fix the shape: make the next move exactly as shown/);
  // The claim behind it: a quarter turn breaks the shape, the solution as a
  // whole ends back in pyramid shape solved, so no fixing turn is needed.
  const scrambled = P.apply(P.solvedState(), 'R');
  assert.equal(P.isInShape(scrambled), false);
  const sol = P.solve(scrambled);
  assert.ok(sol && sol.length > 0);
  const end = P.applyAll(scrambled, sol);
  assert.ok(P.isInShape(end) && P.isSolved(end));
  const key = 'Following this on your real Pyramorphix? Hold the dim half still and turn only the glowing half, keeping the puzzle facing the same way from one move to the next. If a quarter turn breaks the pyramid shape, do not fix the shape: make the next move exactly as shown, and the pyramid comes back by the end.';
  for (const code of ['he', 'ar', 'es', 'fr', 'de']) {
    const dict = JSON.parse(fs.readFileSync(new URL(`../src/lang/${code}.json`, import.meta.url), 'utf8'));
    assert.ok(dict[key], `${code} missing grip warning`);
  }
});
