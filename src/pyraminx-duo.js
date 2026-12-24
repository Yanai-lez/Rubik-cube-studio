// pyraminx-duo.js — the Pyraminx Duo: a tetrahedron with 4 corner pieces (3 colours each)
// and 4 triangular face-centre pieces (1 colour each), 16 stickers in all. There are no
// edges and no tips. A move twists one corner in place; the centres of the 3 faces meeting
// at that corner cycle with it, and everything else stays put. Corners never change vertex.
//
// Notation (the usual Pyraminx vertex letters): U = top corner, L = front-left,
// R = front-right, B = back. A plain letter is a third of a turn clockwise looking
// straight at that corner from outside; a prime (U') is counter-clockwise. There are no
// half turns: U2 is the same as U', and parseAlg normalises it to U'.
//
// State: the 16 facelet colours directly (Uint8Array(16)), so STATE_SIZE === SIZE and
// facelets(state) is the state itself. Faces in order F, R, L, D (front, right, left,
// bottom), 4 stickers each: the 3 corner stickers in counter-clockwise order as the face
// is looked at from outside, then the centre.
//
//   face F (front,  green 2):  [0]=U  [1]=L  [2]=R  [3]=centre   (opposite corner B)
//   face R (right,  red   1):  [4]=U  [5]=R  [6]=B  [7]=centre   (opposite corner L)
//   face L (left,   blue  5):  [8]=U  [9]=B [10]=L [11]=centre   (opposite corner R)
//   face D (bottom, yellow 3): [12]=L [13]=B [14]=R [15]=centre  (opposite corner U)
//
// Colours are the app's indices (0 white, 1 red, 2 green, 3 yellow, 4 orange, 5 blue);
// the Duo uses green/red/blue/yellow (2/1/5/3), the usual Pyraminx scheme, and never
// white or orange. Paintings in any other colour scheme (any 4 of the 6 colours, in any
// arrangement, mirrored included) are accepted as-is: validate/fromFacelets keep the
// painted colours, isSolved only asks for one colour per face, and solve() recolours
// internally. autoFix() returns the same position recoloured into the standard scheme.
//
// The whole puzzle has only 324 positions (3^4 corner twists x 4! centre permutations,
// divided by 2 for centre parity and by 3 because the centre permutation fixes the total
// corner twist mod 3), and every position is at most 4 moves from solved. (933,120 is
// the regular Pyraminx without tips, not the Duo.) solve() is therefore a breadth-first
// table built once at load: exact, optimal, instant.
//
// Interface mirrors TOWER in tower-puzzle.js as far as it makes sense. Differences app
// integration must know about are listed at the DUO export at the bottom.

const SIZE = 16;
const STATE_SIZE = 16;

// ---------- geometry: a regular tetrahedron, one vertex up, front face towards +z ----------
const RADIUS = (2 * Math.SQRT2) / 3; // base vertices sit at y = -1/3, this far from the axis
const VERTEX_POS = {
  U: [0, 1, 0],
  L: [-RADIUS * Math.sin(Math.PI / 3), -1 / 3, RADIUS * Math.cos(Math.PI / 3)],
  R: [RADIUS * Math.sin(Math.PI / 3), -1 / 3, RADIUS * Math.cos(Math.PI / 3)],
  B: [0, -1 / 3, -RADIUS],
};
const CORNERS = ['U', 'L', 'R', 'B'];
const CORNER_WORD = { U: 'Top corner', L: 'Front-left corner', R: 'Front-right corner', B: 'Back corner' };
// Vertices of each face counter-clockwise as seen from outside; `opposite` is the corner
// the face does not touch, so the outward normal is -VERTEX_POS[opposite].
const FACE_DEFS = [
  { name: 'F', word: 'Front', colour: 2, vertices: ['U', 'L', 'R'], opposite: 'B' },
  { name: 'R', word: 'Right', colour: 1, vertices: ['U', 'R', 'B'], opposite: 'L' },
  { name: 'L', word: 'Left', colour: 5, vertices: ['U', 'B', 'L'], opposite: 'R' },
  { name: 'D', word: 'Bottom', colour: 3, vertices: ['L', 'B', 'R'], opposite: 'U' },
];
const FACES = FACE_DEFS.map((f) => f.name);
const FACE_COLOURS = FACE_DEFS.map((f) => f.colour); // [2, 1, 5, 3]
const FACE_START = [0, 4, 8, 12];
// A triangular face has no rows/columns; 2x2 is the least-wrong rectangle for code that
// insists on one, with slots in reading order [corner, corner, corner, centre]. A real
// triangular net needs its own drawing code (see the gaps note at the bottom).
const FACE_SHAPE = FACE_DEFS.map(() => ({ rows: 2, cols: 2, triangular: true }));
const CENTRES = [3, 7, 11, 15];

const centreSlot = (face) => face * 4 + 3;
function cornerSlot(corner, face) {
  const k = FACE_DEFS[face].vertices.indexOf(corner);
  return k < 0 ? -1 : face * 4 + k;
}
// Corner sticker slots per corner, in face order F, R, L, D (skipping the opposite face).
const CORNER_FACELETS = {};
for (const c of CORNERS) {
  CORNER_FACELETS[c] = [0, 1, 2, 3].map((f) => cornerSlot(c, f)).filter((i) => i >= 0);
}

const FACELETS = [];
FACE_DEFS.forEach((fd, face) => {
  const n = VERTEX_POS[fd.opposite].map((v) => -v);
  fd.vertices.forEach((corner, k) => {
    FACELETS.push({
      face, corner, centre: false, r: (k / 2) | 0, c: k % 2,
      p: [...VERTEX_POS[corner]], n: [...n],
    });
  });
  FACELETS.push({
    face, corner: null, centre: true, r: 1, c: 1,
    p: n.map((v) => v / 3), n: [...n], // face centroid direction
  });
});

// 8 pieces: ids 0..3 corners (U, L, R, B), ids 4..7 centres (faces F, R, L, D).
const PIECES = [
  ...CORNERS.map((corner, id) => ({ id, kind: 'corner', corner, slots: CORNER_FACELETS[corner] })),
  ...FACE_DEFS.map((fd, f) => ({ id: 4 + f, kind: 'centre', face: f, slots: [centreSlot(f)] })),
];

// ---------- piece solids: deep-cut bodies that fill the tetrahedron ----------
// Yanai's mid-turn photo shows the real turn: a whole diagonal column of 3 large
// triangles rotates together, the solid half breaks out of the tetrahedron into a
// flat star, and only after a third of a turn is it a tetrahedron again. For that
// to read on screen the piece bodies must fill the whole volume with no void: if
// the bodies are just the small corner tetrahedra and centre pyramids, the
// stationary pieces still cover most of the surface mid-turn and the silhouette
// never breaks — colours just morph over a tetrahedron.
//
// So each body is cut by the four real cut planes: the plane through the centre
// perpendicular to each corner axis, keeping the side that piece is on for that
// turn (pieceSigns). The moving group of a turn is then exactly one solid side of
// its cut plane and the stationary group the other, so mid-turn the two halves
// meet face-to-face with no interpenetration and no black wedge hole, like the
// physical puzzle in Yanai's photos. (Voronoi bodies filled the volume but swept
// through the stationary pieces mid-turn, overlapping them.) The stickers are
// separate: the medial 4-large-triangles tiling of each face.
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
/** Which side of a corner turn a piece is on: +1 = rotates with that corner. */
function pieceSigns(piece) {
  const distinguished = piece.kind === 'corner' ? piece.corner : FACE_DEFS[piece.face].opposite;
  const signs = {};
  for (const c of CORNERS) {
    signs[c] = c === distinguished
      ? (piece.kind === 'corner' ? 1 : -1)
      : (piece.kind === 'corner' ? -1 : 1);
  }
  return signs;
}
const pieceDirection = (piece) => (piece.kind === 'corner'
  ? VERTEX_POS[piece.corner]
  : VERTEX_POS[FACE_DEFS[piece.face].opposite].map((v) => -v));
function solve3(planes) {
  const [a, b, c] = planes.map((pl) => pl.n);
  const det = dot3(a, cross3(b, c));
  if (Math.abs(det) < 1e-12) return null;
  const [da, db, dc] = planes.map((pl) => pl.d);
  const x = cross3(b, c).map((v) => (v * da) / det);
  const y = cross3(c, a).map((v) => (v * db) / det);
  const z = cross3(a, b).map((v) => (v * dc) / det);
  return [x[0] + y[0] + z[0], x[1] + y[1] + z[1], x[2] + y[2] + z[2]];
}
/** Convex solid of one piece: { vertices, faces } with faces as index polygons wound
 *  counter-clockwise seen from outside. Vertices are in the unit tetrahedron above.
 *  Outer faces carry their tetrahedron face index; inner faces have face: null. */
function pieceSolid(piece) {
  const signs = pieceSigns(piece);
  const planes = [
    // tetrahedron faces: -VERTEX_POS[opposite] . p <= 1/3
    ...FACE_DEFS.map((fd, f) => ({ n: VERTEX_POS[fd.opposite].map((v) => -v), d: 1 / 3, face: f })),
    // real cut planes through the centre: signs[c] * VERTEX_POS[c] . p >= 0
    ...CORNERS.map((c) => ({ n: VERTEX_POS[c].map((v) => -signs[c] * v), d: 0, cut: c })),
  ];
  const vertices = [];
  for (let i = 0; i < planes.length; i++) for (let j = i + 1; j < planes.length; j++) for (let k = j + 1; k < planes.length; k++) {
    const pt = solve3([planes[i], planes[j], planes[k]]);
    if (!pt || planes.some((pl) => dot3(pl.n, pt) > pl.d + 1e-9)) continue;
    if (!vertices.some((q) => Math.hypot(pt[0] - q[0], pt[1] - q[1], pt[2] - q[2]) < 1e-9)) vertices.push(pt);
  }
  const faces = [];
  for (const pl of planes) {
    const idx = vertices.map((pt, i) => i).filter((i) => Math.abs(dot3(pl.n, vertices[i]) - pl.d) < 1e-9);
    if (idx.length < 3) continue;
    const centroid = idx.reduce((a, i) => a.map((v, ax) => v + vertices[i][ax] / idx.length), [0, 0, 0]);
    const ref = Math.abs(pl.n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    let u = cross3(ref, pl.n);
    const ul = Math.hypot(...u);
    u = u.map((v) => v / ul);
    const vv = cross3(pl.n, u); // u x vv = pl.n (outward)
    idx.sort((a, b) => {
      const pa = vertices[a].map((v, ax) => v - centroid[ax]);
      const pb = vertices[b].map((v, ax) => v - centroid[ax]);
      return Math.atan2(dot3(pa, vv), dot3(pa, u)) - Math.atan2(dot3(pb, vv), dot3(pb, u));
    });
    faces.push({ polygon: idx, face: pl.face ?? null, cut: pl.cut ?? null });
  }
  return { vertices, faces, signs };
}
const PIECE_SOLIDS = PIECES.map((piece) => pieceSolid(piece));
/** Sticker polygon of a facelet on its face (3D points): the medial tiling of the
 *  face — a large triangle at each corner and the inverted central triangle, as on
 *  the physical puzzle. Independent of the body underneath. */
const midpoint = (a, b) => a.map((v, i) => (v + b[i]) / 2);
const FACELET_POLYGONS = FACELETS.map((fl) => {
  const vs = FACE_DEFS[fl.face].vertices.map((c) => VERTEX_POS[c]);
  const mids = [midpoint(vs[0], vs[1]), midpoint(vs[1], vs[2]), midpoint(vs[2], vs[0])];
  if (fl.centre) return mids.map((m) => [...m]);
  const k = FACE_DEFS[fl.face].vertices.indexOf(fl.corner);
  return [[...vs[k]], [...mids[k]], [...mids[(k + 2) % 3]]];
});
/** Drag release: snap angle (radians about a corner axis) to 0 or one third-turn.
 *  Returns { q: -1|0|1, to: target angle }. A small drag falls back, never sticks
 *  mid-turn. */
function dragSnap(angle) {
  const step = (2 * Math.PI) / 3;
  const q = Math.abs(angle) < 0.32 ? 0 : Math.sign(angle);
  return { q, to: q * step };
}

// ---------- moves, derived by rotating face normals about the corner axis ----------
function rotateAbout(v, axis, angle) {
  const cos = Math.cos(angle), sin = Math.sin(angle);
  const dot = v[0] * axis[0] + v[1] * axis[1] + v[2] * axis[2];
  const cross = [
    axis[1] * v[2] - axis[2] * v[1],
    axis[2] * v[0] - axis[0] * v[2],
    axis[0] * v[1] - axis[1] * v[0],
  ];
  return v.map((x, i) => x * cos + cross[i] * sin + axis[i] * dot * (1 - cos));
}
const faceNormal = (f) => VERTEX_POS[FACE_DEFS[f].opposite].map((v) => -v);
function faceWithNormal(n) {
  let best = -1, bestDot = -Infinity;
  for (let f = 0; f < 4; f++) {
    const m = faceNormal(f);
    const d = n[0] * m[0] + n[1] * m[1] + n[2] * m[2];
    if (d > bestDot) { bestDot = d; best = f; }
  }
  return best;
}
const compose = (a, b) => { // permutation a then b; new[dest[i]] = old[i], as in cube.js
  const out = new Uint8Array(SIZE);
  for (let i = 0; i < SIZE; i++) out[i] = b[a[i]];
  return out;
};
/** Facelet permutation of twisting `corner` clockwise (seen from outside that corner). */
function twistDest(corner) {
  const dest = new Uint8Array(SIZE).map((_, i) => i);
  const axis = VERTEX_POS[corner];
  // Clockwise looking from the corner towards the centre is -120 degrees about the
  // outward axis (right-hand rule: positive turns counter-clockwise towards the viewer).
  for (let f = 0; f < 4; f++) {
    if (FACE_DEFS[f].opposite === corner) continue; // the face opposite the corner stays
    const g = faceWithNormal(rotateAbout(faceNormal(f), axis, (-2 * Math.PI) / 3));
    dest[centreSlot(f)] = centreSlot(g); // centres cycle with the corner
    dest[cornerSlot(corner, f)] = cornerSlot(corner, g); // and so do its own stickers
  }
  return dest;
}

const BASE_NAMES = [...CORNERS]; // ['U', 'L', 'R', 'B']
const MOVES = {};
for (const corner of CORNERS) {
  const cw = twistDest(corner);
  const ccw = compose(cw, cw);
  // amount counts third-turns clockwise (1 = plain, 2 = prime); there is no amount-3
  // half turn as on the cube/tower. `angle` is the signed rotation about `axisVector`
  // (the outward corner direction) for animation; axis/layers are cube concepts and
  // deliberately null/empty here.
  MOVES[corner] = {
    name: corner, base: corner, amount: 1, corner, cornerIndex: CORNERS.indexOf(corner),
    axis: null, axisVector: [...VERTEX_POS[corner]], angle: (-2 * Math.PI) / 3,
    layers: [], turns: 1, dest: cw, isRotation: false,
  };
  MOVES[corner + "'"] = {
    name: corner + "'", base: corner, amount: 2, corner, cornerIndex: CORNERS.indexOf(corner),
    axis: null, axisVector: [...VERTEX_POS[corner]], angle: (2 * Math.PI) / 3,
    layers: [], turns: -1, dest: ccw, isRotation: false,
  };
}

function apply(state, move) {
  const m = typeof move === 'string' ? MOVES[move] : move;
  if (!m || !m.dest) throw new Error(`Unknown Pyraminx Duo move: ${move}`);
  const out = new Uint8Array(SIZE);
  for (let i = 0; i < SIZE; i++) out[m.dest[i]] = state[i];
  return out;
}
const applyAll = (state, names) => names.reduce((s, n) => apply(s, n), Uint8Array.from(state));
const equal = (a, b) => !!a && !!b && a.length === b.length && a.every((v, i) => v === b[i]);
const solvedState = () => Uint8Array.from(FACELETS, (fl) => FACE_COLOURS[fl.face]);
function isSolved(state) {
  if (!state || state.length !== SIZE) return false;
  return FACE_DEFS.every((_, f) => [0, 1, 2, 3].every((k) => state[f * 4 + k] === state[f * 4]));
}
/** Every real move is always legal: nothing ever locks on a Duo. */
const isLegal = (state, name) => !!MOVES[name];
/** Piece ids a move carries: the corner itself plus the 3 centres around it. */
function movePieces(state, name) {
  const m = MOVES[name];
  if (!m) return [];
  const centres = FACE_DEFS.map((fd, f) => (fd.opposite === m.corner ? -1 : 4 + f)).filter((i) => i >= 0);
  return [m.cornerIndex, ...centres];
}

// ---------- notation ----------
function parseAlg(text) {
  let s = String(text || '').replace(/[’′`ʼ‘]/g, "'").replace(/\/\/.*$/gm, ' ');
  for (let guard = 0; guard < 40 && /\(([^()]*)\)/.test(s); guard++) {
    s = s.replace(/\(([^()]*)\)\s*(\d*)/g, (_, inner, n) => (' ' + inner + ' ').repeat(n ? Math.max(1, Math.min(+n, 20)) : 1));
  }
  s = s.replace(/[\[\],;:.]/g, ' ');
  const moves = [];
  const re = /\s*([ULRB])(2'|'2|2|')?/y;
  let pos = 0;
  while (pos < s.length) {
    if (/^\s*$/.test(s.slice(pos))) break;
    re.lastIndex = pos;
    const m = re.exec(s);
    if (!m) {
      const bad = s.slice(pos).trim().split(/\s+/)[0];
      return { moves, error: `Can't read "${bad}" on a Pyraminx Duo. Use corner moves like U, L', R, B'.` };
    }
    // No half turns on a tetrahedron: U2 is two third-turns, which is U'.
    moves.push(m[1] + (m[2] ? "'" : ''));
    pos = re.lastIndex;
  }
  return { moves, error: null };
}
const invertMove = (n) => (n.endsWith("'") ? n.slice(0, -1) : n + "'");
const invert = (names) => names.slice().reverse().map(invertMove);
function simplify(names) {
  const out = [];
  for (const n of names) {
    const m = MOVES[n], prev = out.length && MOVES[out[out.length - 1]];
    if (prev && prev.base === m.base) {
      out.pop();
      const amt = (prev.amount + m.amount) % 3; // third-turns, not quarter-turns
      if (amt) out.push(m.base + (amt === 1 ? '' : "'"));
    } else out.push(n);
  }
  return out;
}
const countMoves = (names) => names.length; // no whole-puzzle rotations in MOVES to exclude
function describe(name) {
  const m = MOVES[name];
  if (!m) return '';
  return `${CORNER_WORD[m.base]}, ${m.amount === 1 ? 'clockwise' : 'counter-clockwise'}`;
}
for (const m of Object.values(MOVES)) m.words = describe(m.name);

// ---------- breadth-first table over all 324 positions; also the optimal solver ----------
const keyOf = (state) => state.join(',');
const TABLE = new Map(); // key -> shortest move list from solved to that state
{
  const start = solvedState();
  TABLE.set(keyOf(start), []);
  let frontier = [start];
  while (frontier.length) {
    const next = [];
    for (const state of frontier) {
      const path = TABLE.get(keyOf(state));
      for (const name of Object.keys(MOVES)) {
        if (path.length && MOVES[path[path.length - 1]].base === MOVES[name].base) continue;
        const moved = apply(state, name);
        const k = keyOf(moved);
        if (TABLE.has(k)) continue;
        TABLE.set(k, [...path, name]);
        next.push(moved);
      }
    }
    frontier = next;
  }
}
const STATE_COUNT = TABLE.size; // 324
const GOD_NUMBER = Math.max(...[...TABLE.values()].map((p) => p.length)); // 4

/** The same position recoloured into the standard scheme, or null if it is not a real
 *  Duo position under any colour scheme. Already-standard positions return null too:
 *  there is nothing to fix. */
function autoFix(f) {
  if (!f || f.length !== SIZE || [...f].some((c) => c > 5)) return null;
  if (TABLE.has(keyOf(f))) return null;
  const used = [...new Set(f)];
  if (used.length !== 4) return null;
  // Try every bijection from the painted colours onto the standard four (24 of them).
  const perms = [];
  const gen = (a, l) => {
    if (l === a.length) { perms.push([...a]); return; }
    for (let i = l; i < a.length; i++) { [a[l], a[i]] = [a[i], a[l]]; gen(a, l + 1); [a[l], a[i]] = [a[i], a[l]]; }
  };
  gen([...FACE_COLOURS], 0);
  for (const p of perms) {
    const map = new Map(used.map((c, i) => [c, p[i]]));
    const g = Uint8Array.from(f, (c) => map.get(c));
    if (TABLE.has(keyOf(g))) return g;
  }
  return null;
}

/** Optimal solution as a move list ([] if solved, in any colour scheme), or null when
 *  the state is not a reachable Duo position under any colour scheme. */
function solve(state) {
  if (!state || state.length !== SIZE) return null;
  if (isSolved(state)) return [];
  const standard = TABLE.has(keyOf(state)) ? state : autoFix(state);
  if (!standard) return null;
  return simplify(invert(TABLE.get(keyOf(standard))));
}

// ---------- scrambles ----------
function randomScramble(len = 10, rng = Math.random) {
  for (let attempt = 0; attempt < 100; attempt++) {
    const out = [];
    for (let guard = 0; out.length < len && guard < len * 50; guard++) {
      const base = BASE_NAMES[Math.floor(rng() * BASE_NAMES.length)];
      if (out.length && MOVES[out[out.length - 1]].base === base) continue;
      out.push(base + (rng() < 0.5 ? '' : "'"));
    }
    if (out.length < len) continue;
    if (!isSolved(applyAll(solvedState(), out))) return out;
  }
  return ['U']; // unreachable in practice; never hand back a solved scramble
}
const ALL_STATES = [...TABLE.keys()].map((k) => Uint8Array.from(k.split(',').map(Number)));
/** A uniformly random reachable position (all 324 are equally likely). */
const randomState = (rng = Math.random) => Uint8Array.from(ALL_STATES[Math.floor(rng() * ALL_STATES.length)]);
const randomFacelets = (rng = Math.random) => randomState(rng); // state is facelets

// ---------- painting ----------
/** Any colour anywhere while painting: real Duos come in different schemes, and
 *  validate() is the check that matters. Mirrors the tower. */
const paintError = () => null;

function validate(f, colorNames = ['white', 'red', 'green', 'yellow', 'orange', 'blue']) {
  const counts = [0, 0, 0, 0, 0, 0];
  let blanks = 0;
  if (!f || f.length !== SIZE) {
    return { ok: false, messages: ['A Pyraminx Duo painting needs 16 stickers.'], counts, blanks: SIZE };
  }
  for (const c of f) { if (c > 5) blanks++; else counts[c]++; }
  const messages = [];
  if (blanks) messages.push(`${blanks} sticker${blanks === 1 ? ' is' : 's are'} still blank.`);
  const used = counts.map((c, k) => [c, k]).filter(([c]) => c > 0);
  if (!blanks && (used.length !== 4 || used.some(([c]) => c !== 4))) {
    const detail = used.map(([c, k]) => `${c} ${colorNames[k]}`).join(', ');
    messages.push(`A Pyraminx Duo has exactly 4 colours with 4 stickers each; this painting has ${detail}.`);
  }
  if (messages.length) return { ok: false, messages, counts, blanks };

  const centreColours = CENTRES.map((i) => f[i]);
  if (new Set(centreColours).size !== 4) {
    messages.push('The four face centres must all be different colours.');
    return { ok: false, messages, counts, blanks };
  }
  // Each corner piece carries every colour except one, and the four corners miss four
  // different colours (the colour of the face opposite that corner when solved).
  const triples = CORNERS.map((c) => CORNER_FACELETS[c].map((i) => f[i]));
  const badCorner = CORNERS.filter((c, i) => new Set(triples[i]).size !== 3);
  const tripleSets = new Set(triples.map((t) => [...t].sort().join(',')));
  if (badCorner.length || tripleSets.size !== 4) {
    const where = badCorner.length ? ` Corner${badCorner.length > 1 ? 's' : ''} ${badCorner.join(', ')} ${badCorner.length > 1 ? 'have' : 'has'} a repeated colour.` : '';
    messages.push(`Each corner must show three different colours, and no two corners are the same piece.${where} Check the painting against your Duo.`);
    return { ok: false, messages, counts, blanks };
  }
  if (!TABLE.has(keyOf(f)) && !autoFix(f)) {
    messages.push("That arrangement can't be reached by turning a real Pyraminx Duo: two centres are probably swapped, or a corner is twisted the wrong way. Re-check the painting.");
  }
  return { ok: messages.length === 0, messages, counts, blanks };
}

/** The state is the facelets, so this is a copy — or null out of shape, which a Duo
 *  never is. Kept for interface parity with the tower. */
const facelets = (state) => (state && state.length === SIZE ? Uint8Array.from(state) : null);
/** A painted position as a state, colours preserved exactly (any scheme), or null when
 *  the painting is not a real Duo position. */
function fromFacelets(f) {
  return validate(f).ok ? Uint8Array.from(f) : null;
}

// ---------- whole-puzzle orientations ----------
// The 12 rotations of a tetrahedron, as facelet permutations (dest, cube.js convention:
// new[dest[i]] = old[i]). There is no move notation for these — `moves` is empty on
// purpose, so do not applyAll() them; apply the dest permutation directly. Useful for
// scanning/painting code that must recognise the puzzle held any way round.
const ROTATIONS = [];
{
  const seen = new Set();
  const perms = [];
  const gen = (a, l) => {
    if (l === a.length) { perms.push([...a]); return; }
    for (let i = l; i < a.length; i++) { [a[l], a[i]] = [a[i], a[l]]; gen(a, l + 1); [a[l], a[i]] = [a[i], a[l]]; }
  };
  gen([0, 1, 2, 3], 0);
  const parity = (p) => { // rotations of a tetrahedron are the even vertex permutations
    let inv = 0;
    for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) if (p[i] > p[j]) inv++;
    return inv % 2;
  };
  for (const p of perms) {
    if (parity(p)) continue;
    // p maps corner index -> corner index; a face follows its opposite corner.
    const faceOf = FACE_DEFS.map((fd) => CORNERS.indexOf(fd.opposite));
    const dest = new Uint8Array(SIZE);
    FACELETS.forEach((fl, i) => {
      const newFace = faceOf.indexOf(p[faceOf[fl.face]]);
      dest[i] = fl.centre ? centreSlot(newFace) : cornerSlot(CORNERS[p[CORNERS.indexOf(fl.corner)]], newFace);
    });
    const k = dest.join(',');
    if (seen.has(k)) continue;
    seen.add(k);
    ROTATIONS.push({ moves: [], dest });
  }
}

// ---------- stubs where the tower/cube concepts do not apply ----------
const isInShape = () => true; // at rest; mid-turn the rotating half leaves the tetrahedron shape
const shapeRestore = () => [];
const outsideCount = () => 0;
const shapeKey = () => 'in-shape';
const isFixedCentre = () => false; // centres travel; they fix nothing
/** Dragging needs corner-based hit-testing in the 3D view; the cube's axis/layer/coord
 *  signature cannot express "twist this corner", so this is a stub for integration. */
const dragMove = () => null;
const dragLayers = (axis, layer) => [layer];
const halfOnly = () => false;
const turnName = () => null;
/** Structured view of a state for display code. Not the tower's decode() format:
 *  the Duo state is facelets, so this just groups them by piece. */
function decode(state) {
  return PIECES.map((piece) => ({ ...piece, colours: piece.slots.map((i) => state[i]) }));
}

export const DUO = {
  // N=220 sits next to the tower's 224 in app.js SIZES without colliding with 2..6.
  // tower:true because the app uses .tower to mean "not a cube"; `duo`/`kind` let
  // integration tell the Duo apart from the actual tower where behaviour differs.
  N: 220, tower: true, duo: true, kind: 'pyraminx-duo', label: 'Pyraminx Duo',
  S: 4, SIZE, STATE_SIZE, stateSize: STATE_SIZE, STATE_COUNT, GOD_NUMBER,
  FACES, FACE_COLOURS, FACELETS, FACE_START, FACE_SHAPE, CENTRES, CORNERS, CORNER_FACELETS,
  VERTEX_POS, PIECE_SOLIDS, FACELET_POLYGONS, pieceSigns, pieceSolid, rotateAbout,
  MOVES, BASE_NAMES, ROTATIONS, PIECES,
  cornerSlot, centreSlot, compose, decode, dragSnap,
  dragMove, dragLayers, halfOnly, turnName,
  solvedState, apply, applyAll, equal, isSolved, isInShape, isLegal, movePieces,
  facelets, fromFacelets, shapeKey, outsideCount, shapeRestore,
  parseAlg, invertMove, invert, simplify, countMoves, randomScramble, randomState, randomFacelets,
  validate, describe, paintError, autoFix, solve, isFixedCentre,
};

// Interface gaps vs TOWER that app integration must handle:
//  - No '2' moves: MOVES has only U/U'/L/L'/R/R'/B/B'. parseAlg maps U2 -> U', but the
//    move pad's '2' modifier would send the literal name "U2" (app.js renderPad), which
//    isLegal() rejects; disable that modifier for the Duo or translate before userMove.
//  - MOVES entries have axis:null, layers:[] and amount in third-turns (1/2, not the
//    cube's 1/2/3 quarter-turns). Animation must rotate about axisVector by `angle`
//    and carry movePieces(); the cube/tower layer animation cannot be reused as-is.
//  - dragMove/turnName are stubs returning null: dragging must be corner-based.
//  - FACE_SHAPE is a nominal 2x2 per face; the triangular net (and 3D model, scanning)
//    needs new drawing code. Slot order per face: 3 corners CCW from outside, centre.
//  - ROTATIONS entries have moves: [] (no notation exists); apply `dest` directly.
//  - No toModel()/MODEL_INDEX/faceletAt(): there is no second solver model; solve()
//    here is the solver. solver-api needs a Duo branch calling DUO.solve().
//  - State and facelets are the same 16 bytes (STATE_SIZE === SIZE), and a painting in
//    a non-standard colour scheme stays in that scheme in the state (the tower
//    recolours into its standard scheme). isSolved/solve handle any scheme, but code
//    that assumes solved colours are [2,1,5,3] per face must not.
