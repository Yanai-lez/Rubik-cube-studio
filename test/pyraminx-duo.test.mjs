import test from 'node:test';
import assert from 'node:assert/strict';
import { DUO as P } from '../src/pyraminx-duo.js';

// Deterministic rng so failures reproduce.
function mulberry32(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const key = (s) => [...s].join(',');

test('interface mirrors the tower where it makes sense', () => {
  assert.equal(P.N, 220);
  assert.ok(![2, 3, 4, 5, 6, 224].includes(P.N), 'no collision with cube sizes or the tower');
  assert.equal(P.label, 'Pyraminx Duo');
  assert.equal(P.tower, true); // the app reads .tower as "not a cube"
  assert.equal(P.SIZE, 16);
  assert.equal(P.STATE_SIZE, 16);
  assert.equal(P.S, 4); // stickers per colour
  assert.deepEqual(P.FACE_START, [0, 4, 8, 12]);
  assert.equal(P.FACE_SHAPE.length, 4);
  assert.deepEqual(P.BASE_NAMES, ['U', 'L', 'R', 'B']);
  assert.deepEqual(Object.keys(P.MOVES), ['U', "U'", 'L', "L'", 'R', "R'", 'B', "B'"]);
  // solved: front green, right red, left blue, bottom yellow (app colour indices)
  assert.deepEqual([...P.solvedState()], [2, 2, 2, 2, 1, 1, 1, 1, 5, 5, 5, 5, 3, 3, 3, 3]);
  assert.ok(P.isSolved(P.solvedState()));
  assert.equal(P.isInShape(P.solvedState()), true);
  assert.deepEqual(P.shapeRestore(P.solvedState()), []);
  assert.equal(P.outsideCount(P.solvedState()), 0);
  assert.equal(P.dragMove(P.solvedState(), 1, 1, 1), null); // stub: corner-based drag is integration work
  assert.equal(P.paintError(P.solvedState(), 0, 0), null);
  for (const name of Object.keys(P.MOVES)) assert.equal(P.isLegal(P.solvedState(), name), true, name);
  assert.equal(P.isLegal(P.solvedState(), 'U2'), false); // no half turns exist to be legal
});

test('each move has order 3 and its prime is its inverse', () => {
  const solved = P.solvedState();
  const scrambled = P.applyAll(solved, P.parseAlg("U L' R B'").moves);
  for (const base of P.BASE_NAMES) {
    assert.ok(P.equal(P.applyAll(solved, [base, base, base]), solved), `${base} x3`);
    assert.ok(P.equal(P.applyAll(scrambled, [base, base, base]), scrambled), `${base} x3 scrambled`);
    assert.ok(P.equal(P.applyAll(scrambled, [base, base + "'"]), scrambled), `${base} then inverse`);
    assert.ok(P.equal(P.applyAll(scrambled, [base + "'", base]), scrambled), `${base}' then ${base}`);
    // two clockwise third-turns are the counter-clockwise turn
    assert.ok(P.equal(P.applyAll(scrambled, [base, base]), P.apply(scrambled, base + "'")), `${base} ${base} = ${base}'`);
  }
});

test('a move twists one corner and cycles the three centres around it, nothing else', () => {
  const solved = P.solvedState();
  // U clockwise seen from above: front centre goes to the left face, as on a cube.
  const afterU = P.apply(solved, 'U');
  assert.equal(afterU[11], 2, 'green centre F -> L');
  assert.equal(afterU[7], 5, 'blue centre L -> R');
  assert.equal(afterU[3], 1, 'red centre R -> F');
  assert.equal(afterU[15], 3, 'bottom centre stays');
  for (const base of P.BASE_NAMES) {
    const moved = P.apply(solved, base);
    const changed = [...moved].filter((c, i) => c !== solved[i]).length;
    assert.equal(changed, 6, `${base} moves 3 corner stickers + 3 centres`);
    // the face opposite the corner is untouched, and so are the other corners
    const oppositeFace = { U: 3, L: 1, R: 2, B: 0 }[base];
    for (let k = 0; k < 4; k++) assert.equal(moved[oppositeFace * 4 + k], solved[oppositeFace * 4 + k]);
    assert.equal(P.movePieces(solved, base).length, 4);
  }
});

test('breadth-first search reaches exactly 324 positions, none more than 4 moves out', () => {
  const seen = new Map([[key(P.solvedState()), 0]]);
  let frontier = [P.solvedState()];
  const byDepth = [1];
  for (let depth = 1; frontier.length; depth++) {
    const next = [];
    for (const state of frontier) {
      for (const name of Object.keys(P.MOVES)) {
        const moved = P.apply(state, name);
        if (seen.has(key(moved))) continue;
        seen.set(key(moved), depth);
        next.push(moved);
      }
    }
    if (next.length) byDepth.push(next.length);
    frontier = next;
  }
  assert.equal(seen.size, 324);
  assert.equal(P.STATE_COUNT, 324);
  assert.deepEqual(byDepth, [1, 8, 48, 188, 79]); // known Pyraminx Duo depth table
  assert.equal(P.GOD_NUMBER, 4);
});

test('scramble then solve returns solved, optimally', () => {
  const rng = mulberry32(20261224);
  assert.deepEqual(P.solve(P.solvedState()), []);
  for (let trial = 0; trial < 200; trial++) {
    const scramble = P.randomScramble(12, rng);
    for (let i = 1; i < scramble.length; i++) {
      assert.notEqual(P.MOVES[scramble[i]].base, P.MOVES[scramble[i - 1]].base, 'no repeated corner');
    }
    const state = P.applyAll(P.solvedState(), scramble);
    assert.equal(P.isSolved(state), false, 'scramble is never already solved');
    const solution = P.solve(state);
    assert.ok(solution.length <= 4, `optimal solution within God's number: ${solution}`);
    assert.ok(P.isSolved(P.applyAll(state, solution)), `${scramble.join(' ')} -> ${solution.join(' ')}`);
    // optimal means no shorter sequence works: check every sequence one move shorter
    if (solution.length > 0) {
      const names = Object.keys(P.MOVES);
      const shorter = (prefix, left) => left === 0
        ? P.isSolved(P.applyAll(state, prefix))
        : names.some((n) => shorter([...prefix, n], left - 1));
      assert.equal(shorter([], solution.length - 1), false, 'no shorter solution exists');
    }
  }
  // every reachable position solves, sampled through randomState
  for (let trial = 0; trial < 100; trial++) {
    const state = P.randomState(rng);
    assert.ok(P.validate(state).ok);
    assert.ok(P.isSolved(P.applyAll(state, P.solve(state))));
  }
});

test('notation: parse, invert, simplify, describe', () => {
  assert.deepEqual(P.parseAlg("U L' R B'").moves, ['U', "L'", 'R', "B'"]);
  assert.deepEqual(P.parseAlg('U2').moves, ["U'"], 'U2 normalises to U\'');
  assert.deepEqual(P.parseAlg('(R U)2').moves, ['R', 'U', 'R', 'U']);
  assert.deepEqual(P.parseAlg('').moves, []);
  assert.ok(P.parseAlg('U X').error);
  assert.ok(P.parseAlg('D').error, 'D is a face, not a corner move');
  assert.equal(P.invertMove('U'), "U'");
  assert.equal(P.invertMove("U'"), 'U');
  assert.deepEqual(P.invert(['U', "L'"]), ['L', "U'"]);
  assert.deepEqual(P.simplify(['U', 'U']), ["U'"]);
  assert.deepEqual(P.simplify(['U', "U'"]), []);
  assert.deepEqual(P.simplify(['U', 'U', 'U']), []);
  assert.deepEqual(P.simplify(['U', 'L', 'L', 'U']), ['U', "L'", 'U']);
  assert.equal(P.countMoves(['U', "L'", 'R']), 3);
  assert.equal(P.describe('U'), 'Top corner, clockwise');
  assert.equal(P.describe("B'"), 'Back corner, counter-clockwise');
});

test('painting validation accepts real positions in any colour scheme', () => {
  const rng = mulberry32(7);
  for (let trial = 0; trial < 50; trial++) {
    const f = P.randomFacelets(rng);
    assert.ok(P.validate(f).ok, [...f].join(' '));
    assert.deepEqual([...P.fromFacelets(f)], [...f], 'fromFacelets roundtrip');
    assert.deepEqual([...P.facelets(P.fromFacelets(f))], [...f]);
  }
  // a different scheme entirely: white/orange instead of green/yellow, colours permuted
  const scheme = new Map([[2, 0], [1, 4], [5, 2], [3, 5]]); // green->white, red->orange, blue->green, yellow->blue
  const state = P.applyAll(P.solvedState(), P.parseAlg("U L' R").moves);
  const painted = Uint8Array.from(state, (c) => scheme.get(c));
  assert.ok(P.validate(painted).ok, P.validate(painted).messages.join(' '));
  assert.deepEqual([...P.fromFacelets(painted)], [...painted], 'painted colours are preserved');
  assert.ok(P.isSolved(P.applyAll(painted, P.solve(painted))), 'solver handles the scheme');
  // autoFix recolours it into the standard scheme, same position
  const fixed = P.autoFix(painted);
  assert.deepEqual([...fixed], [...state]);
  assert.equal(P.autoFix(state), null, 'already standard: nothing to fix');
  // solved in another scheme is solved
  const solvedOther = Uint8Array.from(P.solvedState(), (c) => scheme.get(c));
  assert.ok(P.isSolved(solvedOther));
  assert.deepEqual(P.solve(solvedOther), []);
});

test('painting validation rejects impossible paintings', () => {
  const solved = P.solvedState();
  const reject = (f, why) => {
    const v = P.validate(f);
    assert.equal(v.ok, false, why);
    assert.ok(v.messages.length, why);
    assert.equal(P.fromFacelets(f), null, why);
    assert.equal(P.solve(f), null, why);
  };
  const blank = Uint8Array.from(solved); blank[0] = 6;
  assert.equal(P.validate(blank).blanks, 1);
  reject(blank, 'blank sticker');

  const wrongCounts = Uint8Array.from(solved); wrongCounts[0] = 0; // white appears once
  reject(wrongCounts, 'five colours / wrong counts');

  const dupCentre = Uint8Array.from(solved);
  [dupCentre[3], dupCentre[0]] = [dupCentre[0], dupCentre[3]]; // centre swap within face keeps counts
  dupCentre[3] = 1; dupCentre[7] = 2; // now centres are red, green, blue, yellow but corners unchanged
  reject(dupCentre, 'centres do not match the corners around them');

  const badCorner = Uint8Array.from(solved);
  badCorner[0] = 3; badCorner[12] = 2; // U corner gains yellow, loses green: no such piece
  reject(badCorner, 'corner colour triple that no piece has');

  const swappedCentres = Uint8Array.from(solved);
  [swappedCentres[3], swappedCentres[7]] = [swappedCentres[7], swappedCentres[3]];
  reject(swappedCentres, 'two centres swapped is an odd permutation');

  const twistedCorner = Uint8Array.from(solved);
  // cycle the U corner's three stickers in place, centres untouched
  [twistedCorner[0], twistedCorner[4], twistedCorner[8]] = [twistedCorner[8], twistedCorner[0], twistedCorner[4]];
  reject(twistedCorner, 'one corner twisted without the centres moving');

  reject(new Uint8Array(15), 'wrong length');
});

test('whole-puzzle rotations are the 12 tetrahedron orientations', () => {
  assert.equal(P.ROTATIONS.length, 12);
  const solved = P.solvedState();
  const seen = new Set();
  for (const r of P.ROTATIONS) {
    assert.deepEqual([...r.dest].sort((a, b) => a - b), [...Array(16).keys()], 'dest is a permutation');
    const turned = new Uint8Array(16);
    for (let i = 0; i < 16; i++) turned[r.dest[i]] = solved[i];
    assert.ok(P.isSolved(turned), 'rotating a solved Duo keeps one colour per face');
    seen.add(key(turned));
  }
  assert.equal(seen.size, 12, 'each orientation puts the colours somewhere different');
});

test('solid tetrahedron: 4-triangle tiling covers every face, turn lands exactly', () => {
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const area = (poly) => {
    const [a, b, c] = poly;
    return Math.hypot(...cross(b.map((v, i) => v - a[i]), c.map((v, i) => v - a[i]))) / 2;
  };
  const volume = (solid) => {
    let v = 0;
    for (const f of solid.faces) {
      const [a, ...rest] = f.polygon.map((i) => solid.vertices[i]);
      for (let k = 0; k + 1 < rest.length; k++) v += dot(a, cross(rest[k], rest[k + 1])) / 6;
    }
    return v;
  };
  // bodies are cut by the four real cut planes (through the centre, perpendicular
  // to each corner axis): a corner body has 8 vertices, a centre body 4, and every
  // body stays on its own side of every cut plane — so mid-turn the moving half
  // and the stationary half meet face-to-face with no interpenetration and no
  // black wedge hole, like Yanai's physical photos. (Voronoi bodies filled the
  // volume but swept through the stationary pieces.)
  for (const piece of P.PIECES) {
    const solid = P.PIECE_SOLIDS[piece.id];
    assert.equal(solid.vertices.length, piece.kind === 'corner' ? 8 : 4, `piece ${piece.id}`);
    assert.ok(volume(solid) > 0, 'faces wound outward');
    const signs = P.pieceSigns(piece);
    for (const c of P.BASE_NAMES) {
      for (const v of solid.vertices) {
        assert.ok(signs[c] * dot(v, P.VERTEX_POS[c]) >= -1e-9, `piece ${piece.id} on its side of cut ${c}`);
      }
    }
  }
  // drag release always snaps to rest or one third-turn, never sticks mid-turn
  assert.deepEqual(P.dragSnap(0.1), { q: 0, to: 0 });
  assert.deepEqual(P.dragSnap(-0.31), { q: 0, to: 0 });
  assert.equal(P.dragSnap(0.5).q, 1);
  assert.ok(Math.abs(P.dragSnap(0.5).to - (2 * Math.PI) / 3) < 1e-12);
  assert.equal(P.dragSnap(-2.2).q, -1);
  assert.ok(Math.abs(P.dragSnap(-2.2).to + (2 * Math.PI) / 3) < 1e-12);
  // stickers: 16 triangles, 4 per face, together exactly the face area (no gaps,
  // no overlaps): the union of the pieces' outer faces is the tetrahedron surface
  assert.deepEqual(P.FACELET_POLYGONS.map((p) => p.length), Array(16).fill(3));
  for (let f = 0; f < 4; f++) {
    const faceVerts = P.FACELETS.slice(f * 4, f * 4 + 3).map((fl) => fl.p);
    const covered = P.FACELET_POLYGONS.slice(f * 4, f * 4 + 4).reduce((t, poly) => t + area(poly), 0);
    assert.ok(Math.abs(covered - area(faceVerts)) < 1e-9, `face ${f} fully tiled`);
    for (const poly of P.FACELET_POLYGONS.slice(f * 4, f * 4 + 4)) {
      assert.ok(Math.abs(area(poly) - area(faceVerts) / 4) < 1e-9, 'each sticker is a quarter of the face');
    }
  }

  for (const base of P.BASE_NAMES) {
    const axis = P.VERTEX_POS[base];
    const moving = P.movePieces(P.solvedState(), base);
    assert.equal(moving.length, 4);
    for (const piece of P.PIECES) {
      assert.equal(moving.includes(piece.id), P.pieceSigns(piece)[base] > 0, `${base}: piece ${piece.id} side`);
    }
    // mid-turn (60 degrees) the rotating group leaves the tetrahedron shape
    const move = P.MOVES[base];
    let outside = 0;
    for (const id of moving) {
      for (const v of P.PIECE_SOLIDS[id].vertices) {
        const r = P.rotateAbout(v, axis, move.angle / 2);
        for (const c of P.BASE_NAMES) {
          if (dot(r, P.VERTEX_POS[c].map((x) => -x)) > 1 / 3 + 1e-6) outside++;
        }
      }
    }
    assert.ok(outside > 0, `${base}: mid-turn shape is not a tetrahedron`);
    // no overlap: at any angle the moving bodies stay on their side of the cut
    // plane and the stationary bodies on theirs (rotation about the axis keeps
    // the signed distance to the plane unchanged)
    for (const frac of [0.25, 0.5, 0.75]) {
      for (const piece of P.PIECES) {
        const sign = moving.includes(piece.id) ? 1 : -1;
        for (const v of P.PIECE_SOLIDS[piece.id].vertices) {
          const r = moving.includes(piece.id) ? P.rotateAbout(v, axis, move.angle * frac) : v;
          assert.ok(sign * dot(r, axis) >= -1e-9, `${base} @${frac}: piece ${piece.id} crosses cut plane`);
        }
      }
    }
    // and it breaks out by a lot, not a hair: the diagonal column of triangles
    // leaves the tetrahedron clearly at half-turn (real cut bodies: ~0.11)
    let maxOutside = 0;
    for (const id of moving) {
      for (const v of P.PIECE_SOLIDS[id].vertices) {
        const r = P.rotateAbout(v, axis, move.angle / 2);
        for (const c of P.BASE_NAMES) {
          maxOutside = Math.max(maxOutside, dot(r, P.VERTEX_POS[c].map((x) => -x)) - 1 / 3);
        }
      }
    }
    assert.ok(maxOutside > 0.1, `${base}: mid-turn silhouette breaks out (${maxOutside})`);
    // after the full third-turn each moving solid lands exactly on a piece solid and
    // each moving sticker exactly on its destination slot
    const keyOfVerts = (verts) => verts.map((v) => v.map((x) => (+x.toFixed(6)).toFixed(6)).join(',')).sort().join('|');
    const solidKeys = P.PIECE_SOLIDS.map((s) => keyOfVerts(s.vertices));
    for (const id of moving) {
      const rotated = P.PIECE_SOLIDS[id].vertices.map((v) => P.rotateAbout(v, axis, move.angle));
      assert.ok(solidKeys.includes(keyOfVerts(rotated)), `${base}: piece ${id} lands on a piece`);
      for (const slot of P.PIECES[id].slots) {
        const rot = P.FACELET_POLYGONS[slot].map((v) => P.rotateAbout(v, axis, move.angle));
        assert.equal(keyOfVerts(rot), keyOfVerts(P.FACELET_POLYGONS[move.dest[slot]]),
          `${base}: sticker ${slot} lands on slot ${move.dest[slot]}`);
      }
    }
  }
});
