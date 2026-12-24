// The regular Pyraminx: 4 tips, 4 axial centres, 6 edges, 36 stickers.
// Layer moves U L R B turn a corner's whole layer a third of a turn (tip and
// centre ride along); lowercase twists only the tip. Optimal solver by
// distance table over the 933,120 layer positions (<= 11 turns) + tips.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { PYRAMINX as P } from '../src/pyraminx.js';
import { SCAN_STEPS_PYRAMINX, PYRAMINX_SAMPLE_POINTS, faceGridPyraminx, classifyDuo } from '../src/vision.js';
import { netSVG } from '../src/diagrams.js';
import { repairPersisted, historyForState, schemeOf, throughScheme, displayedSolved } from '../src/scheme.js';

const rng = (seed) => () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const volume = (solid) => {
  let v = 0;
  for (const face of solid.faces) {
    const pts = face.polygon.map((i) => solid.vertices[i]);
    for (let k = 1; k + 1 < pts.length; k++) {
      const [a, b, c] = [pts[0], pts[k], pts[k + 1]];
      v += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
    }
  }
  return Math.abs(v);
};

test('interface: 36 stickers, 14 pieces, solved faces uniform', () => {
  assert.equal(P.N, 221);
  assert.equal(P.label, 'Pyraminx');
  assert.equal(P.SIZE, 36);
  assert.equal(P.S, 9);
  assert.equal(P.PIECES.length, 14);
  assert.equal(P.PIECES.reduce((a, pc) => a + pc.slots.length, 0), 36);
  assert.deepEqual(Object.keys(P.MOVES).sort(),
    ['B', "B'", 'L', "L'", 'R', "R'", 'U', "U'", 'b', "b'", 'l', "l'", 'r', "r'", 'u', "u'"]);
  const f = P.facelets(P.solvedState());
  assert.deepEqual([...f], [...Array(9).fill(2), ...Array(9).fill(1), ...Array(9).fill(5), ...Array(9).fill(3)]);
  assert.ok(P.isSolved(P.solvedState()));
  assert.ok(P.isInShape(P.solvedState()));
});

test('moves: order 3, prime is inverse, layer carries 5 pieces, tip carries 1', () => {
  const s = P.solvedState();
  for (const b of P.BASE_NAMES) {
    assert.ok(P.equal(P.applyAll(s, [b, b, b]), s), b);
    assert.ok(P.equal(P.applyAll(s, [b, b + "'"]), s), b);
    assert.equal(P.movePieces(s, b).length, b === b.toUpperCase() ? 5 : 1, b);
  }
  // A tip twist changes nothing but the tip.
  const t = P.apply(s, 'u');
  assert.equal(t[0] === s[0], false);
  assert.deepEqual([...t.slice(1)], [...s.slice(1)]);
  // A layer turn cycles 3 edges and twists its centre and tip.
  const l = P.apply(s, 'U');
  assert.notEqual(l[0], s[0]);
  assert.notEqual(l[4], s[4]);
  assert.equal([8, 9, 10].filter((i) => l[i] !== s[i]).length, 3);
  assert.deepEqual([...l.slice(11)], [...s.slice(11)]);
});

test('bodies partition the tetrahedron (with the core), no cavity', () => {
  const tetra = volume({ vertices: P.CORNERS.map((c) => P.VERTEX_POS[c]), faces: [{ polygon: [0, 1, 2] }, { polygon: [0, 3, 1] }, { polygon: [0, 2, 3] }, { polygon: [1, 3, 2] }] });
  const pieces = P.PIECE_SOLIDS.reduce((a, s) => a + volume(s), 0);
  assert.ok(pieces < tetra && pieces > tetra * 0.8, `pieces ${pieces} of ${tetra}`);
  // Each face's 9 sticker triangles tile the face.
  for (let face = 0; face < 4; face++) {
    const vs = [0, 1, 2].map((k) => P.FACELET_POLYGONS[face * 9 + k][0]);
    const area = (poly) => {
      const [a, b, c] = poly;
      const u = b.map((v, i) => v - a[i]), w = c.map((v, i) => v - a[i]);
      return Math.hypot(u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]) / 2;
    };
    const sum = P.FACELET_POLYGONS.slice(face * 9, face * 9 + 9).reduce((a, poly) => a + area(poly), 0);
    assert.ok(Math.abs(sum - area(vs)) < 1e-9, `face ${face}`);
  }
});

test('solver: 933,120 layer positions, optimal <= 11 layer turns + tips', () => {
  assert.equal(P.warm(), 933120);
  const rand = rng(7);
  for (let i = 0; i < 200; i++) {
    const st = P.randomState(rand);
    const sol = P.solve(st);
    assert.ok(sol, 'solution exists');
    assert.ok(sol.filter((m) => m[0] === m[0].toUpperCase()).length <= 11, sol.join(' '));
    assert.ok(sol.filter((m) => m[0] === m[0].toLowerCase()).length <= 4, sol.join(' '));
    assert.ok(P.isSolved(P.applyAll(st, sol)), sol.join(' '));
  }
  assert.deepEqual(P.solve(P.solvedState()), []);
  assert.deepEqual(P.solve(P.apply(P.solvedState(), 'u')), ["u'"]);
});

test('painting: round-trip, any colour scheme, impossible paintings rejected', () => {
  const rand = rng(99);
  for (let i = 0; i < 50; i++) {
    const st = P.randomState(rand);
    const f = P.facelets(st);
    assert.ok(P.validate(f).ok);
    const back = P.fromFacelets(f);
    assert.deepEqual([...P.facelets(back)], [...f]);
    // Recolour into a foreign scheme (white/orange included): still valid,
    // and the scheme map brings the display colours back exactly.
    const perm = [0, 4, 2, 1, 5, 3];
    const painted = Uint8Array.from(f, (c) => perm[c]);
    assert.ok(P.validate(painted).ok, 'foreign scheme');
    const st2 = P.fromFacelets(painted);
    assert.deepEqual([...throughScheme(P.facelets(st2), schemeOf(P, painted, st2))], [...painted]);
  }
  const f = P.facelets(P.applyAll(P.solvedState(), ['R', 'U']));
  const swapped = Uint8Array.from(f); [swapped[0], swapped[9]] = [swapped[9], swapped[0]];
  assert.equal(P.validate(swapped).ok, false);
  const blank = Uint8Array.from(f); blank[3] = 6;
  assert.equal(P.validate(blank).ok, false);
  const counts = Uint8Array.from(f); counts[0] = counts[9];
  assert.equal(P.validate(counts).ok, false);
  // One flipped edge (swap its two stickers) is unreachable.
  const flipped = P.facelets(P.solvedState());
  const edge = P.PIECES[8].slots;
  [flipped[edge[0]], flipped[edge[1]]] = [flipped[edge[1]], flipped[edge[0]]];
  assert.equal(P.validate(flipped).ok, false);
});

test('notation: corner moves only, no half turns, simplify mod 3', () => {
  assert.deepEqual(P.parseAlg("R U' l b' (R U)2").moves, ['R', "U'", 'l', "b'", 'R', 'U', 'R', 'U']);
  assert.ok(P.parseAlg('R2').error);
  assert.ok(P.parseAlg('F').error);
  assert.deepEqual(P.simplify(['R', 'R']), ["R'"]);
  assert.deepEqual(P.simplify(['R', "R'"]), []);
  assert.deepEqual(P.invert(['R', "u'"]), ['u', "R'"]);
});

test('drag: tip twists alone, centre turns layer, edge offers two layers', () => {
  const s = P.solvedState();
  assert.deepEqual(P.dragCandidates(s, 0), ['u']);
  assert.deepEqual(P.dragCandidates(s, 4), ['U']);
  assert.deepEqual(P.dragCandidates(s, 8).sort(), ['L', 'U']);
  const moved = P.apply(s, 'R');
  for (const pc of P.PIECES) {
    for (const base of P.dragCandidates(moved, pc.id)) {
      assert.ok(P.movePieces(moved, base).includes(pc.id), `${pc.id} ${base}`);
    }
  }
  assert.deepEqual(P.dragSnap(-2.1), { q: 1, to: (-2 * Math.PI) / 3 });
  assert.deepEqual(P.dragSnap(2.1), { q: -1, to: (2 * Math.PI) / 3 });
  assert.equal(P.dragSnap(0.1).q, 0);
  assert.equal(P.dragName('u', -1), "u'");
  assert.equal(P.dragName('U', 1), 'U');
});

test('scan: 4 steps cover all 36 facelets, classify exact + foreign scheme', () => {
  const seen = new Set();
  for (const step of SCAN_STEPS_PYRAMINX) {
    for (const fi of faceGridPyraminx(P, step.face, step.upCorner)) {
      assert.ok(!seen.has(fi), `facelet ${fi} twice`);
      seen.add(fi);
    }
  }
  assert.equal(seen.size, 36);
  assert.equal(PYRAMINX_SAMPLE_POINTS.length, 9);
  const HEX = [[245, 245, 245], [196, 30, 58], [0, 155, 72], [255, 213, 0], [255, 88, 0], [0, 81, 186]];
  const rand = rng(5);
  for (const perm of [[0, 1, 2, 3, 4, 5], [4, 0, 3, 5, 1, 2]]) {
    const st = P.randomState(rand);
    const painted = Uint8Array.from(P.facelets(st), (c) => perm[c]);
    const rgbs = [...painted].map((c) => HEX[c].map((v) => v + Math.round((rand() - 0.5) * 14)));
    const res = classifyDuo(rgbs, (g) => P.validate(g).ok, undefined, 9);
    assert.ok(res.valid);
    assert.deepEqual([...res.f], [...painted]);
  }
});

test('net: 36 paintable triangles', () => {
  const svg = netSVG({ n: 221 });
  assert.equal((svg.match(/data-i=/g) || []).length, 36);
});

test('persistence: valid state/history/scheme survive, garbage resets', () => {
  const st = P.applyAll(P.solvedState(), ['R', "U'", 'l']);
  const scheme = [0, 4, 2, 1, 5, 3];
  const repaired = repairPersisted(P, [...st], scheme);
  assert.deepEqual([...repaired.state], [...st]);
  assert.equal(displayedSolved(P, repaired.state, repaired.scheme), false);
  const history = historyForState(P, repaired.state, ['R', "U'", 'l']);
  assert.deepEqual(history, ['R', "U'", 'l']);
  const legacy = historyForState(P, repaired.state, null);
  assert.ok(P.equal(P.applyAll(P.solvedState(), legacy), repaired.state));
  const garbage = repairPersisted(P, new Array(P.STATE_SIZE).fill(9), null);
  assert.ok(P.isSolved(garbage.state));
});

test('app wiring: button, pad groups, no half-turn modifier, tetra UX', () => {
  const app = fs.readFileSync(new URL('../src/app.js', import.meta.url), 'utf8');
  const tpl = fs.readFileSync(new URL('../src/index.template.html', import.meta.url), 'utf8');
  const view = fs.readFileSync(new URL('../src/view3d.js', import.meta.url), 'utf8');
  assert.match(tpl, /data-size="221"[^>]*title="Pyraminx">Pyraminx</);
  assert.match(app, /\[PYR_N\]: \[\['Layers \(one corner each\)', 'U L R B'\], \['Tips only', 'u l r b'\]\]/);
  assert.match(app, /P\.noHalf/);
  assert.match(app, /SCAN_STEPS_PYRAMINX/);
  assert.match(view, /P\.dragName\(d\.base, q\)/);
  assert.match(view, /move\.arrowAt/);
  for (const name of Object.keys(P.MOVES)) {
    assert.ok(P.describe(name).length > 20, name);
    assert.ok(!/\b[ULRBulrb]'?\b/.test(P.describe(name).replace(/counter-clockwise|clockwise/g, '')), name);
  }
});

test('polish: RTL notation LTR, palette colours, examples, keys, caption, vertex gaps', () => {
  const app = fs.readFileSync(new URL('../src/app.js', import.meta.url), 'utf8');
  const css = fs.readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');
  const view = fs.readFileSync(new URL('../src/view3d.js', import.meta.url), 'utf8');
  assert.match(css, /\.mvs \{[^}]*direction: ltr/);
  assert.match(css, /\.tape, \.scramble code/);
  assert.match(app, /const palette = P\.tetra \? \[\.\.\.P\.FACE_COLOURS\.map\(\(c\) => \(main\.scheme \? main\.scheme\[c\] : c\)\), 6\] : PALETTE/);
  assert.match(app, /if \(!palette\.includes\(paintColor\)\) paintColor = palette\[0\]/);
  assert.deepEqual(P.FACE_COLOURS, [2, 1, 5, 3]); // green red blue yellow, no white/orange
  assert.match(app, /\[PYR_N\]: "R U' L B u r'/);
  assert.match(app, /edScrInput.*R U' L B u r'/);
  assert.match(app, /keys\.textContent = 'U L R B'/);
  assert.match(app, /Alt\+U L R B/);
  assert.match(app, /main\.P\.N === PYR_N && 'ulrb'\.includes\(low\)/);
  assert.match(app, /view\.whenIdle\(\)\.then\(\(\) => \{ if \(solveP === p && tab === 'solve' && p\.index >= p\.length && !p\.playing\) resetCaption\(\); \}\)/);
  assert.match(view, /small \? 0\.90 : 0\.94/); // clear black gaps, Yanai 2026-12-24
  assert.match(view, /small \? 0\.012 : 0\.018/);
});
