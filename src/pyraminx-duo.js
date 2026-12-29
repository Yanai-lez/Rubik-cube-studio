// pyraminx-duo.js — the Pyramorphix (the slot was first built as a Pyraminx Duo;
// Yanai's puzzle, from his photos, is a Pyramorphix: Jaap's pyramorf.htm).
//
// A regular tetrahedron, each face divided into 4 smaller triangles. Inside it is
// a 2x2x2 mechanism: 8 pieces at the 8 cube-corner slots. One tetrad forms the
// tetrahedron vertices (3 colours each), the other tetrad is flat (1 colour each,
// the central triangle of a face). A move is a quarter/half turn of one section —
// the half of the puzzle on one side of a plane through the centre, around an axis
// through opposite edge midpoints (the cube's x/y/z axes). Quarter turns change
// the shape (the flat star in Yanai's photo); the puzzle can stay out of the
// tetrahedron shape. 136,080 positions, at most 9 turns (half turn = one move).
//
// State (24 bytes): perm[8] = piece id in each slot, ori[8] = orientation index
// (one of the 24 cube rotations) of the piece in each slot, then 8 zero bytes so
// the length differs from the 16 facelets. Facelets (16) exist only in the
// tetrahedron shape: faces F, R, L, D, 4 stickers each — 3 corners CCW from
// outside, then the centre — as before, so painting/scan/net are unchanged.
//
// Colours: green/red/blue/yellow (2/1/5/3) solved; any scheme accepted in painting.

const SIZE = 16;
const STATE_SIZE = 24;

// ---------- geometry ----------
const RADIUS = (2 * Math.SQRT2) / 3;
const VERTEX_POS = {
  U: [0, 1, 0],
  L: [-RADIUS * Math.sin(Math.PI / 3), -1 / 3, RADIUS * Math.cos(Math.PI / 3)],
  R: [RADIUS * Math.sin(Math.PI / 3), -1 / 3, RADIUS * Math.cos(Math.PI / 3)],
  B: [0, -1 / 3, -RADIUS],
};
const CORNERS = ['U', 'L', 'R', 'B'];
const FACE_DEFS = [
  { name: 'F', word: 'Front', colour: 2, vertices: ['U', 'L', 'R'], opposite: 'B' },
  { name: 'R', word: 'Right', colour: 1, vertices: ['U', 'R', 'B'], opposite: 'L' },
  { name: 'L', word: 'Left', colour: 5, vertices: ['U', 'B', 'L'], opposite: 'R' },
  { name: 'D', word: 'Bottom', colour: 3, vertices: ['L', 'B', 'R'], opposite: 'U' },
];
const FACES = FACE_DEFS.map((f) => f.name);
const FACE_COLOURS = FACE_DEFS.map((f) => f.colour);
const FACE_START = [0, 4, 8, 12];
const FACE_SHAPE = FACE_DEFS.map(() => ({ rows: 2, cols: 2, triangular: true }));
const CENTRES = [3, 7, 11, 15];
const centreSlot = (face) => face * 4 + 3;
function cornerSlot(corner, face) {
  const k = FACE_DEFS[face].vertices.indexOf(corner);
  return k < 0 ? -1 : face * 4 + k;
}
const CORNER_FACELETS = {};
for (const c of CORNERS) CORNER_FACELETS[c] = [0, 1, 2, 3].map((f) => cornerSlot(c, f)).filter((i) => i >= 0);

const FACELETS = [];
FACE_DEFS.forEach((fd, face) => {
  const n = VERTEX_POS[fd.opposite].map((v) => -v);
  fd.vertices.forEach((corner, k) => {
    FACELETS.push({ face, corner, centre: false, r: (k / 2) | 0, c: k % 2, p: [...VERTEX_POS[corner]], n: [...n] });
  });
  FACELETS.push({ face, corner: null, centre: true, r: 1, c: 1, p: n.map((v) => v / 3), n: [...n] });
});

// Cube coordinates of the 8 slots. Corner tetrad (product +1) = tetrahedron
// vertices; flat tetrad (product -1) = face centres, cube coord = -opposite corner.
const CORNER_CUBE = { U: [1, 1, 1], L: [-1, -1, 1], R: [1, -1, -1], B: [-1, 1, -1] };
const SLOT_CUBE = [
  ...CORNERS.map((c) => CORNER_CUBE[c]),
  ...FACE_DEFS.map((fd) => CORNER_CUBE[fd.opposite].map((v) => -v)),
];
// Display transform M: cube vector -> display vector. Columns are the images of
// the cube axes (edge-midpoint directions): m_x=(V_U+V_R)/2 etc.
const add = (a, b) => a.map((v, i) => v + b[i]);
const sub = (a, b) => a.map((v, i) => v - b[i]);
const mul = (a, s) => a.map((v) => v * s);
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const M_COLS = [
  mul(add(VERTEX_POS.U, VERTEX_POS.R), 0.5),
  mul(add(VERTEX_POS.U, VERTEX_POS.B), 0.5),
  mul(add(VERTEX_POS.U, VERTEX_POS.L), 0.5),
];
const toDisplay = (v) => add(add(mul(M_COLS[0], v[0]), mul(M_COLS[1], v[1])), mul(M_COLS[2], v[2]));
// M is a scaled rotation: |m_x| = 1/sqrt(3) (VERTEX_POS are unit vectors).
const M_SCALE = Math.hypot(...M_COLS[0]);

// 8 pieces: 0..3 corners (U,L,R,B), 4..7 flats (faces F,R,L,D). Home slot = id.
const PIECES = [
  ...CORNERS.map((corner, id) => ({ id, kind: 'corner', corner, slots: CORNER_FACELETS[corner] })),
  ...FACE_DEFS.map((fd, f) => ({ id: 4 + f, kind: 'centre', face: f, slots: [centreSlot(f)] })),
];
// Stickers of a piece in its home orientation: { facelet (home slot), colour,
// normalCube } — normalCube is the sticker's outward direction in cube coords:
// for a corner sticker on face f it is the flat slot cube coord of f; for a flat
// piece it is its own slot cube coord.
const PIECE_STICKERS = PIECES.map((piece) => piece.slots.map((slot) => {
  const fl = FACELETS[slot];
  return { facelet: slot, colour: FACE_COLOURS[fl.face], normalCube: [...SLOT_CUBE[4 + fl.face]] };
}));

// Piece bodies: the tetrahedron cut by the three section planes through the
// centre (perpendicular to the cube axes). Each piece keeps the side of every
// plane its slot is on, so the 8 bodies fill the volume exactly with no core
// cavity, and a section turn rotates one solid half against the other — the
// cut faces meet face-to-face mid-turn, like Yanai's photos. (Medial bodies —
// corner tetrahedra + flat pyramids — leave a central octahedron void.)
function solve3(planes) {
  const [a, b, c] = planes.map((pl) => pl.n);
  const det = dot3(a, cross3(b, c));
  if (Math.abs(det) < 1e-12) return null;
  const [da, db, dc] = planes.map((pl) => pl.d);
  const x = mul(cross3(b, c), da / det), y = mul(cross3(c, a), db / det), z = mul(cross3(a, b), dc / det);
  return add(add(x, y), z);
}
function pieceSolid(piece) {
  const cube = SLOT_CUBE[piece.id];
  const planes = [
    ...FACE_DEFS.map((fd, f) => ({ n: VERTEX_POS[fd.opposite].map((v) => -v), d: 1 / 3, face: f })),
    // section planes: cube[a] * (p . m_a) >= 0  <=>  (-cube[a] * m_a) . p <= 0
    ...[0, 1, 2].map((a) => ({ n: mul(M_COLS[a], -cube[a]), d: 0, cut: a })),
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
    const centroid = mul(idx.reduce((a, i) => add(a, vertices[i]), [0, 0, 0]), 1 / idx.length);
    const ref = Math.abs(pl.n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    let u = cross3(ref, pl.n);
    u = mul(u, 1 / Math.hypot(...u));
    const vv = cross3(pl.n, u);
    idx.sort((a, b) => {
      const pa = sub(vertices[a], centroid), pb = sub(vertices[b], centroid);
      return Math.atan2(dot3(pa, vv), dot3(pa, u)) - Math.atan2(dot3(pb, vv), dot3(pb, u));
    });
    faces.push({ polygon: idx, face: pl.face ?? null, cut: pl.cut ?? null });
  }
  return { vertices, faces };
}
const PIECE_SOLIDS = PIECES.map(pieceSolid);
const PIECE_CENTROID = PIECE_SOLIDS.map((s) => mul(s.vertices.reduce(add, [0, 0, 0]), 1 / s.vertices.length));
const midpoint = (a, b) => a.map((v, i) => (v + b[i]) / 2);
const FACELET_POLYGONS = FACELETS.map((fl) => {
  const vs = FACE_DEFS[fl.face].vertices.map((c) => VERTEX_POS[c]);
  const mids = [midpoint(vs[0], vs[1]), midpoint(vs[1], vs[2]), midpoint(vs[2], vs[0])];
  if (fl.centre) return mids.map((m) => [...m]);
  const k = FACE_DEFS[fl.face].vertices.indexOf(fl.corner);
  return [[...vs[k]], [...mids[k]], [...mids[(k + 2) % 3]]];
});

// ---------- the 24 cube rotations (orientation of a piece) ----------
// A rotation is [col0, col1, col2]: images of the cube basis vectors.
const ROTATIONS24 = [];
for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) if (b !== a) {
  const c = 3 - a - b;
  for (const sa of [1, -1]) for (const sb of [1, -1]) {
    const cols = [];
    cols[a] = [0, 0, 0]; cols[a][0] = 0; // placeholder, filled below
    const img = (axis, sign) => { const v = [0, 0, 0]; v[axis] = sign; return v; };
    const col0 = img(a, sa), col1 = img(b, sb);
    const col2 = cross3(col0, col1); // det +1; col2 is ±e_c automatically
    if (Math.abs(col2[c]) !== 1) continue;
    ROTATIONS24.push([col0, col1, col2]);
  }
}
const rotKey = (r) => r.flat().join(',');
const ROT_INDEX = new Map(ROTATIONS24.map((r, i) => [rotKey(r), i]));
const IDENTITY = ROT_INDEX.get(rotKey([[1, 0, 0], [0, 1, 0], [0, 0, 1]]));
const applyRot = (r, v) => add(add(mul(r[0], v[0]), mul(r[1], v[1])), mul(r[2], v[2]));
const composeRot = (r, s) => s.map((col) => applyRot(r, col)); // r after s
const composeIdx = (a, b) => ROT_INDEX.get(rotKey(composeRot(ROTATIONS24[a], ROTATIONS24[b])));
/** Rotation about cube axis `axis` by `quarter` quarter-turns (right-hand rule). */
function axisRotation(axis, quarter) {
  const q = ((quarter % 4) + 4) % 4;
  const cols = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  const rotVec = (v) => {
    let out = [...v];
    for (let i = 0; i < q; i++) {
      const [x, y, z] = out;
      out = axis === 0 ? [x, -z, y] : axis === 1 ? [z, y, -x] : [-y, x, z];
    }
    return out;
  };
  return ROT_INDEX.get(rotKey(cols.map(rotVec)));
}

// ---------- moves: section turns R L U D F B (cube axes x, y, z) ----------
// Each section is one whole half of the puzzle, turning around the axis through
// one edge of the pyramid (and the opposite edge). Naming the edge — not just a
// letter — is what makes a move findable on the physical puzzle in your hand.
const SECTION_DEFS = [
  { base: 'R', axis: 0, sign: 1, word: 'Right half', edge: 'top-right edge', short: 'top-right' },
  { base: 'L', axis: 0, sign: -1, word: 'Left half', edge: 'back-left edge', short: 'back-left' },
  { base: 'U', axis: 1, sign: 1, word: 'Top half', edge: 'top-back edge', short: 'top-back' },
  { base: 'D', axis: 1, sign: -1, word: 'Bottom half', edge: 'bottom edge', short: 'bottom' },
  { base: 'F', axis: 2, sign: 1, word: 'Front half', edge: 'top-left edge', short: 'top-left' },
  { base: 'B', axis: 2, sign: -1, word: 'Back half', edge: 'back-right edge', short: 'back-right' },
];
const BASE_NAMES = SECTION_DEFS.map((s) => s.base);
const MOVES = {};
for (const sd of SECTION_DEFS) {
  for (const amount of [1, 2, 3]) {
    const name = sd.base + (amount === 2 ? '2' : amount === 3 ? "'" : '');
    // Clockwise looking from outside the section (from sign*axis): rotation about
    // +axis by -sign*amount quarter-turns.
    const quarter = -sd.sign * amount;
    MOVES[name] = {
      name, base: sd.base, amount, axis: sd.axis, sign: sd.sign,
      axisVector: mul(M_COLS[sd.axis], sd.sign / M_SCALE), // unit display axis, outward
      angle: (quarter * Math.PI) / 2 * sd.sign, // signed angle about axisVector
      layers: [], turns: amount === 2 ? 2 : amount, isRotation: false,
      rotIdx: axisRotation(sd.axis, quarter),
    };
  }
}
const sectionOf = (base) => SECTION_DEFS.find((s) => s.base === base);
/** Short pad label: which edge this half turns around. */
const shortLabel = (base) => (sectionOf(base) ? sectionOf(base).short : base);
/** Plain-language move: which half, around which edge, how far, which way —
 *  and the one rule that explains every Pyramorphix move. */
function describe(name) {
  const m = MOVES[name];
  if (!m) return '';
  const sd = sectionOf(m.base);
  const how = m.amount === 2
    ? 'a half turn'
    : `a quarter turn ${m.amount === 1 ? 'clockwise' : 'counter-clockwise'}, looking straight at that edge`;
  return `Turn the half around the ${sd.edge} ${how}. The glowing half moves; the other half stays still.`;
}
for (const m of Object.values(MOVES)) m.words = describe(m.name);

// ---------- state ----------
const solvedState = () => {
  const s = new Uint8Array(STATE_SIZE);
  for (let i = 0; i < 8; i++) { s[i] = i; s[8 + i] = IDENTITY; }
  return s;
};
const isState = (s) => !!s && s.length === STATE_SIZE
  && new Set([...s.slice(0, 8)]).size === 8 && [...s.slice(0, 8)].every((v) => v < 8)
  && [...s.slice(8, 16)].every((v) => v < 24);
const equal = (a, b) => !!a && !!b && a.length === b.length && a.every((v, i) => v === b[i]);

function apply(state, move) {
  const m = typeof move === 'string' ? MOVES[move] : move;
  if (!m || m.rotIdx == null) throw new Error(`Unknown Pyramorphix move: ${move}`);
  const out = Uint8Array.from(state);
  const rot = ROTATIONS24[m.rotIdx];
  for (let slot = 0; slot < 8; slot++) {
    if (SLOT_CUBE[slot][m.axis] !== m.sign) continue;
    const destCube = applyRot(rot, SLOT_CUBE[slot]);
    const dest = SLOT_CUBE.findIndex((c) => c[0] === destCube[0] && c[1] === destCube[1] && c[2] === destCube[2]);
    out[dest] = state[slot];
    out[8 + dest] = composeIdx(m.rotIdx, state[8 + slot]);
  }
  return out;
}
const applyAll = (state, names) => names.reduce((s, n) => apply(s, n), Uint8Array.from(state));
const isLegal = (state, name) => !!MOVES[name];
/** Piece ids a move carries in this state: the 4 pieces in the section. */
function movePieces(state, name) {
  const m = MOVES[name];
  if (!m || !isState(state)) return [];
  const ids = [];
  for (let slot = 0; slot < 8; slot++) if (SLOT_CUBE[slot][m.axis] === m.sign) ids.push(state[slot]);
  return ids;
}

/** In the tetrahedron shape: corner pieces at vertex slots aligned with the slot,
 *  flat pieces at face slots with their sticker facing out. */
function isInShape(state) {
  if (!isState(state)) return false;
  const dual = state[0] >= 4; // flat pieces at the vertices: the dual tetrahedron
  for (let slot = 0; slot < 8; slot++) {
    const piece = state[slot];
    if (((piece < 4) === (slot < 4)) === dual) return false; // tetrads must not mix
    const rot = ROTATIONS24[state[8 + slot]];
    // The piece's home direction (vertex dir for corners, sticker normal for
    // flats — both are the home slot cube coord) must point along the slot.
    const dir = applyRot(rot, SLOT_CUBE[piece]);
    if (dir[0] !== SLOT_CUBE[slot][0] || dir[1] !== SLOT_CUBE[slot][1] || dir[2] !== SLOT_CUBE[slot][2]) return false;
  }
  return true;
}
const outsideCount = (state) => (isInShape(state) ? 0 : 1);

/** The 16 facelet colours when in tetrahedron shape, else null. */
function facelets(state) {
  if (!isInShape(state) || state[0] >= 4) return null; // dual shape has no F/R/L/D facelets
  const out = new Uint8Array(SIZE).fill(6);
  for (let slot = 0; slot < 8; slot++) {
    const piece = state[slot], rot = ROTATIONS24[state[8 + slot]];
    for (const st of PIECE_STICKERS[piece]) {
      const nCube = applyRot(rot, st.normalCube);
      const face = SLOT_CUBE.findIndex((c, i) => i >= 4 && c[0] === nCube[0] && c[1] === nCube[1] && c[2] === nCube[2]) - 4;
      if (face < 0) continue;
      const idx = piece < 4 ? cornerSlot(CORNERS[slot], face) : centreSlot(face);
      if (idx >= 0) out[idx] = st.colour;
    }
  }
  return out;
}
/**
 * Colours for the unfolded map in ANY shape state. In pyramid shape these are
 * exactly facelets(). Out of shape there is no pyramid net, so each map slot
 * shows the sticker of the piece in that slot facing closest to the slot's
 * face — the actual colours where they are now, never a grey blank map.
 */
function netFacelets(state) {
  const fl = facelets(state);
  if (fl) return fl;
  if (!isState(state)) return new Uint8Array(SIZE).fill(6);
  const out = new Uint8Array(SIZE).fill(6);
  for (let slot = 0; slot < 8; slot++) {
    const piece = state[slot], rot = ROTATIONS24[state[8 + slot]];
    const stickers = PIECE_STICKERS[piece].map((st) => ({ colour: st.colour, n: applyRot(rot, st.normalCube) }));
    const slots = slot < 4 ? CORNER_FACELETS[CORNERS[slot]] : [centreSlot(slot - 4)];
    for (const idx of slots) {
      const target = SLOT_CUBE[4 + FACELETS[idx].face];
      let best = stickers[0], bestDot = -Infinity;
      for (const st of stickers) {
        const d = dot3(st.n, target);
        if (d > bestDot) { bestDot = d; best = st; }
      }
      out[idx] = best.colour;
    }
  }
  return out;
}
function isSolved(state) {
  if (state && state.length === SIZE) // painted facelets
    return FACE_DEFS.every((_, face) => [0, 1, 2, 3].every((k) => state[face * 4 + k] === state[face * 4]));
  if (!isInShape(state)) return false;
  const groups = new Map();
  for (let slot = 0; slot < 8; slot++) {
    const piece = state[slot], rot = ROTATIONS24[state[8 + slot]];
    for (const st of PIECE_STICKERS[piece]) {
      const n = applyRot(rot, st.normalCube).join(',');
      if (groups.has(n) && groups.get(n) !== st.colour) return false;
      groups.set(n, st.colour);
    }
  }
  return groups.size === 4;
}
/** Moves back to tetrahedron shape (breadth-first, at most 3 quarter turns). */
function shapeRestore(state) {
  if (!isState(state)) return null;
  if (isInShape(state)) return [];
  const names = Object.keys(MOVES);
  let frontier = [{ s: state, path: [] }];
  const seen = new Set([state.join(',')]);
  for (let depth = 0; depth < 4; depth++) {
    const next = [];
    for (const { s, path } of frontier) {
      for (const n of names) {
        if (path.length && MOVES[path[path.length - 1]].axis === MOVES[n].axis) continue;
        const moved = apply(s, n), k = moved.join(',');
        if (seen.has(k)) continue;
        if (isInShape(moved)) return [...path, n];
        seen.add(k); next.push({ s: moved, path: [...path, n] });
      }
    }
    frontier = next;
  }
  return null;
}

// ---------- notation ----------
function parseAlg(text) {
  let s = String(text || '').replace(/[’′`ʼ‘]/g, "'").replace(/\/\/.*$/gm, ' ');
  for (let guard = 0; guard < 40 && /\(([^()]*)\)/.test(s); guard++) {
    s = s.replace(/\(([^()]*)\)\s*(\d*)/g, (_, inner, n) => (' ' + inner + ' ').repeat(n ? Math.max(1, Math.min(+n, 20)) : 1));
  }
  s = s.replace(/[\[\],;:.]/g, ' ');
  const moves = [];
  const re = /\s*([RLUDFB])(2'|'2|2|')?/y;
  let pos = 0;
  while (pos < s.length) {
    if (/^\s*$/.test(s.slice(pos))) break;
    re.lastIndex = pos;
    const m = re.exec(s);
    if (!m) {
      const bad = s.slice(pos).trim().split(/\s+/)[0];
      return { moves, error: `Can't read "${bad}" on a Pyramorphix. Use section moves like R, U', F2.` };
    }
    moves.push(m[1] + (m[2] && m[2].includes('2') ? '2' : m[2] ? "'" : ''));
    pos = re.lastIndex;
  }
  return { moves, error: null };
}
const invertMove = (n) => (n.endsWith('2') ? n : n.endsWith("'") ? n.slice(0, -1) : n + "'");
const invert = (names) => names.slice().reverse().map(invertMove);
function simplify(names) {
  const out = [];
  for (const n of names) {
    const m = MOVES[n], prev = out.length && MOVES[out[out.length - 1]];
    if (prev && prev.base === m.base) {
      out.pop();
      const amt = (prev.amount + m.amount) % 4;
      if (amt) out.push(m.base + (amt === 2 ? '2' : amt === 3 ? "'" : ''));
    } else out.push(n);
  }
  return out;
}
const countMoves = (names) => names.length;

// ---------- solver: distance table over canonical positions ----------
// Canonical form: rotate the whole puzzle so corner piece 0 is home and untwisted;
// flat pieces count only by where their sticker points (twist about the sticker
// normal is invisible). That leaves Jaap's 136,080 positions. BFS once from
// solved over all section moves on canonical representatives, then descent.
const COMPOSE = ROTATIONS24.map((_, a) => ROTATIONS24.map((__, b) => composeIdx(a, b)));
const SLOT_OF_CUBE = new Map(SLOT_CUBE.map((c, i) => [c.join(','), i]));
const ROT_HOME = SLOT_CUBE.map((cube) => ROTATIONS24.map((rot, ori) => {
  for (let r = 0; r < 24; r++) {
    const dest = applyRot(ROTATIONS24[r], cube);
    if (dest[0] === SLOT_CUBE[0][0] && dest[1] === SLOT_CUBE[0][1] && dest[2] === SLOT_CUBE[0][2]
      && COMPOSE[r][ori] === IDENTITY) return r;
  }
  return IDENTITY;
}));
const ROT_DEST = ROTATIONS24.map((rot) => SLOT_CUBE.map((cube) => SLOT_OF_CUBE.get(applyRot(rot, cube).join(','))));
const FLAT_DIR = PIECES.map((p) => ROTATIONS24.map((rot) => SLOT_OF_CUBE.get(applyRot(rot, SLOT_CUBE[p.id]).join(','))));
// Move tables: dest slot and orientation compose index per move.
const MOVE_TABLES = Object.values(MOVES).map((m) => {
  const dest = SLOT_CUBE.map((cube, slot) => (cube[m.axis] === m.sign
    ? SLOT_OF_CUBE.get(applyRot(ROTATIONS24[m.rotIdx], cube).join(',')) : slot));
  return { name: m.name, dest, rot: m.rotIdx };
});
function canonicalInto(state, out) {
  const slot0 = state.indexOf(0);
  const r = ROT_HOME[slot0][state[8 + slot0]];
  for (let slot = 0; slot < 8; slot++) {
    const dest = ROT_DEST[r][slot];
    out[dest] = state[slot];
    out[8 + dest] = COMPOSE[r][state[8 + slot]];
  }
  return out;
}
const canonical = (state) => canonicalInto(state, new Uint8Array(STATE_SIZE));
function keyOfCanonical(c) {
  let a = 0, b = 0;
  for (let slot = 0; slot < 8; slot++) {
    a = a * 8 + c[slot];
    b = b * 32 + (c[slot] < 4 ? c[8 + slot] : FLAT_DIR[c[slot]][c[8 + slot]]);
  }
  return a + ':' + b;
}
const keyOf = (state) => keyOfCanonical(canonical(state));
let DIST = null;
function buildDist() {
  DIST = new Map();
  const start = canonical(solvedState());
  DIST.set(keyOfCanonical(start), 0);
  let frontier = [start];
  const moved = new Uint8Array(STATE_SIZE), canon = new Uint8Array(STATE_SIZE);
  for (let d = 1; frontier.length; d++) {
    const next = [];
    for (const s of frontier) {
      for (const mt of MOVE_TABLES) {
        for (let slot = 0; slot < 8; slot++) {
          const dest = mt.dest[slot];
          moved[dest] = s[slot];
          moved[8 + dest] = dest === slot ? s[8 + slot] : COMPOSE[mt.rot][s[8 + slot]];
        }
        canonicalInto(moved, canon);
        const k = keyOfCanonical(canon);
        if (DIST.has(k)) continue;
        DIST.set(k, d); next.push(Uint8Array.from(canon));
      }
    }
    frontier = next;
  }
  return DIST.size;
}
function solve(state) {
  if (!isState(state)) return null;
  if (isSolved(state)) return [];
  if (!DIST) buildDist();
  let cur = Uint8Array.from(state);
  let d = DIST.get(keyOf(cur));
  if (d == null) return null;
  const out = [];
  while (d > 0) {
    let picked = null;
    for (const n of Object.keys(MOVES)) {
      const moved = apply(cur, n);
      if (DIST.get(keyOf(moved)) === d - 1) { picked = n; cur = moved; break; }
    }
    if (!picked) return null;
    out.push(picked); d--;
  }
  return isSolved(cur) ? simplify(out) : null;
}
const warm = () => { if (!DIST) return buildDist(); return DIST.size; };
const STATE_COUNT = 136080;
const GOD_NUMBER = 9;

// ---------- scrambles ----------
function randomScramble(len = 12, rng = Math.random) {
  for (let attempt = 0; attempt < 100; attempt++) {
    const out = [];
    for (let guard = 0; out.length < len && guard < len * 50; guard++) {
      const base = BASE_NAMES[Math.floor(rng() * BASE_NAMES.length)];
      if (out.length && MOVES[out[out.length - 1]].axis === MOVES[base].axis) continue;
      out.push(base + ['', '2', "'"][Math.floor(rng() * 3)]);
    }
    if (out.length < len) continue;
    if (!isSolved(applyAll(solvedState(), out))) return out;
  }
  return ['R'];
}
const randomState = (rng = Math.random) => applyAll(solvedState(), randomScramble(16, rng));
const randomFacelets = (rng = Math.random) => {
  for (let i = 0; i < 100; i++) { const f = facelets(randomState(rng)); if (f) return f; }
  return facelets(solvedState());
};

// ---------- painting ----------
const paintError = () => null;
/** Reconstruct a state from 16 painted facelets (tetrahedron shape), or null.
 *  Colours may be any scheme: pieces are identified by their colour sets, then
 *  the state is recoloured into the standard scheme internally by matching the
 *  painted face colours to the standard ones. */
function stateFromFacelets(f) {
  if (!f || f.length !== SIZE || [...f].some((c) => c > 5)) return null;
  const used = [...new Set(f)];
  if (used.length !== 4) return null;
  if (new Set(CENTRES.map((i) => f[i])).size !== 4) return null;
  // Try every colour-scheme bijection painted -> standard; the right one makes
  // every corner triple a real corner piece. (Centres need not be home.)
  const perms = [];
  const gen = (a, l) => {
    if (l === a.length) { perms.push([...a]); return; }
    for (let i = l; i < a.length; i++) { [a[l], a[i]] = [a[i], a[l]]; gen(a, l + 1); [a[l], a[i]] = [a[i], a[l]]; }
  };
  gen([...FACE_COLOURS], 0);
  perms.sort((a, b) => b.filter((c, i) => c === used[i]).length - a.filter((c, i) => c === used[i]).length);
  for (const perm of perms) {
    const map = new Map(used.map((c, i) => [c, perm[i]]));
    const g = Uint8Array.from(f, (c) => map.get(c));
    const state = solvedState();
    let ok = true;
    for (let face = 0; face < 4 && ok; face++) {
      const piece = 4 + FACE_COLOURS.indexOf(g[centreSlot(face)]);
      state[4 + face] = piece;
      const rot = ROTATIONS24.findIndex((r) => {
        const d = applyRot(r, SLOT_CUBE[piece]);
        return d[0] === SLOT_CUBE[4 + face][0] && d[1] === SLOT_CUBE[4 + face][1] && d[2] === SLOT_CUBE[4 + face][2];
      });
      if (rot < 0) ok = false; else state[8 + 4 + face] = rot;
    }
    for (const corner of CORNERS) {
      if (!ok) break;
      const slot = CORNERS.indexOf(corner);
      const colours = CORNER_FACELETS[corner].map((i) => g[i]);
      if (new Set(colours).size !== 3) { ok = false; break; }
      const piece = PIECES.findIndex((pc) => pc.kind === 'corner'
        && pc.slots.every((sl) => colours.includes(FACE_COLOURS[FACELETS[sl].face])));
      if (piece < 0) { ok = false; break; }
      state[slot] = piece;
      const homeNormals = PIECE_STICKERS[piece].map((st) => st.normalCube);
      const curNormals = PIECE_STICKERS[piece].map((st) => {
        const face = CORNER_FACELETS[corner].map((i) => FACELETS[i].face)
          .find((fc) => g[cornerSlot(corner, fc)] === st.colour);
        return SLOT_CUBE[4 + face];
      });
      const rot = ROTATIONS24.findIndex((r) => homeNormals.every((n, i) => {
        const d = applyRot(r, n);
        return d[0] === curNormals[i][0] && d[1] === curNormals[i][1] && d[2] === curNormals[i][2];
      }));
      if (rot < 0) ok = false; else state[8 + slot] = rot;
    }
    if (!ok || new Set([...state.slice(0, 8)]).size !== 8) continue;
    const back = facelets(state);
    if (back && equal(back, g)) return state;
  }
  return null;
}
/**
 * Why a painting cannot be a real Pyramorphix, as specific messages.
 * Every reason is checked directly against the pieces: the four single-colour
 * centre pieces, the four three-colour corner pieces (each colour set exists
 * exactly once), and the cyclic order of colours around the corners (a real
 * corner piece cannot be mirrored). Returns [] for a reachable painting.
 */
function diagnosePainting(f, colorNames = ['white', 'red', 'green', 'yellow', 'orange', 'blue']) {
  if (!f || f.length !== SIZE) return ['A Pyramorphix painting needs 16 stickers.'];
  const counts = [0, 0, 0, 0, 0, 0];
  let blanks = 0;
  for (const c of f) { if (c > 5) blanks++; else counts[c]++; }
  if (blanks) return [`${blanks} sticker${blanks === 1 ? ' is' : 's are'} still blank.`];
  const used = counts.map((c, k) => [c, k]).filter(([c]) => c > 0);
  if (used.length !== 4 || used.some(([c]) => c !== 4)) {
    const detail = used.map(([c, k]) => `${c} ${colorNames[k]}`).join(', ');
    return [`A Pyramorphix has exactly 4 colours with 4 stickers each; this painting has ${detail}.`];
  }
  const messages = [];
  const centreColours = CENTRES.map((i) => f[i]);
  const dupCentre = centreColours.find((c, i) => centreColours.indexOf(c) !== i);
  if (dupCentre != null) {
    messages.push(`Two face centres are both ${colorNames[dupCentre]}. The four single-colour centre pieces must all be different colours, so check the centre triangles against your Pyramorphix.`);
  }
  const cornerSets = new Map();
  for (const corner of CORNERS) {
    const colours = CORNER_FACELETS[corner].map((i) => f[i]);
    const repeated = colours.find((c, i) => colours.indexOf(c) !== i);
    if (repeated != null) {
      messages.push(`One corner shows ${colorNames[repeated]} twice. Every corner piece has three different colours, so one of those stickers is painted the wrong colour.`);
      continue;
    }
    const key = [...colours].sort((a, b) => a - b).join(',');
    if (cornerSets.has(key)) {
      const [a, b, c] = [...colours].sort((x, y) => x - y).map((k) => colorNames[k]);
      messages.push(`Two corners show the same three colours (${a}, ${b} and ${c}). That would be the same corner piece twice, so one of them is painted wrong.`);
    } else cornerSets.set(key, corner);
  }
  if (messages.length) return messages;
  // Counts, centres and corner pieces are all real. Reconstruction can then
  // only fail on the cyclic order of colours around the corners: jointly
  // mirrored compared with any real Pyramorphix, whatever the colour scheme.
  if (!stateFromFacelets(f)) {
    return ['The corner colour sets are real pieces, but they do not fit together: the order of colours around the corners is mirrored compared with a real Pyramorphix. Compare each corner with your puzzle, sticker by sticker.'];
  }
  if (!fromFacelets(f)) {
    return ["That arrangement can't be reached by turning a real Pyramorphix. Re-check the painting against your puzzle."];
  }
  return [];
}
function validate(f, colorNames = ['white', 'red', 'green', 'yellow', 'orange', 'blue']) {
  if (isState(f)) return { ok: true, messages: [], counts: [0, 0, 0, 0, 0, 0], blanks: 0 };
  const counts = [0, 0, 0, 0, 0, 0];
  let blanks = 0;
  if (!f || f.length !== SIZE) {
    return { ok: false, messages: diagnosePainting(f, colorNames), counts, blanks: SIZE };
  }
  for (const c of f) { if (c > 5) blanks++; else counts[c]++; }
  const messages = diagnosePainting(f, colorNames);
  return { ok: messages.length === 0, messages, counts, blanks };
}
function fromFacelets(f) {
  const state = stateFromFacelets(f);
  if (!state) return null;
  // Flat pieces may be twisted invisibly; if this completion is unreachable,
  // twist one flat piece about its sticker normal and try again.
  if (solve(state)) return state;
  for (let slot = 4; slot < 8; slot++) {
    for (let k = 1; k < 3; k++) {
      const cand = Uint8Array.from(state);
      const axisCube = SLOT_CUBE[slot];
      const twistIdx = ROTATIONS24.findIndex((rot) => {
        const d = applyRot(rot, axisCube);
        return d[0] === axisCube[0] && d[1] === axisCube[1] && d[2] === axisCube[2]
          && rotKey(rot) !== rotKey(ROTATIONS24[IDENTITY]);
      });
      let idx = IDENTITY;
      for (let i = 0; i < k; i++) idx = composeIdx(twistIdx, idx);
      cand[8 + slot] = composeIdx(idx, cand[8 + slot]);
      if (solve(cand)) return cand;
    }
  }
  return null;
}
/** The same painting recoloured into the standard scheme, or null. */
function autoFix(f) {
  if (!f || f.length !== SIZE) return null;
  const state = fromFacelets(f);
  if (!state) return null;
  const g = facelets(state);
  return g && !equal(g, f) ? g : null;
}

// ---------- whole-puzzle orientations (facelet permutations, for scanning) ----------
const ROTATIONS = [];
{
  const seen = new Set();
  const perms = [];
  const gen = (a, l) => {
    if (l === a.length) { perms.push([...a]); return; }
    for (let i = l; i < a.length; i++) { [a[l], a[i]] = [a[i], a[l]]; gen(a, l + 1); [a[l], a[i]] = [a[i], a[l]]; }
  };
  gen([0, 1, 2, 3], 0);
  const parity = (p) => { let inv = 0; for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) if (p[i] > p[j]) inv++; return inv % 2; };
  for (const p of perms) {
    if (parity(p)) continue;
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

// ---------- stubs / display helpers ----------
const shapeKey = (state) => (isInShape(state) ? 'in-shape' : 'out-of-shape');
const isFixedCentre = () => false;
const dragMove = () => null;
/** The three section bases carrying a piece in this state (one per axis).
 *  In every shape state — including out-of-shape, where a square face of two
 *  flat triangles should rotate as one section — these are exactly the
 *  sections a drag on that piece can turn. */
function dragCandidates(state, pieceId) {
  const slot = isState(state) ? state.slice(0, 8).indexOf(pieceId) : pieceId;
  const cube = SLOT_CUBE[slot < 0 ? pieceId : slot];
  return ['R', 'U', 'F'].map((b, axis) => (cube[axis] > 0 ? b : 'LDB'[axis]));
}
const dragLayers = (axis, layer) => [layer];
const halfOnly = () => false;
const turnName = () => null;
/** Drag release snap for a section turn: angle about the section axis (radians,
 *  clockwise-from-outside is negative). Returns quarter-turn count q in -2..2
 *  (positive = clockwise amount) and the target angle. */
function dragSnap(angle) {
  const step = Math.PI / 2;
  const q = Math.abs(angle) < 0.18 ? 0 : -Math.sign(angle) * Math.max(1, Math.min(2, Math.round(Math.abs(angle) / step)));
  return { q, to: -q * step };
}
/** Pieces placed for display: id, slot, display centroid, orientation basis
 *  (columns, display coords), sticker colours. */
function decode(state) {
  const out = [];
  for (let slot = 0; slot < 8; slot++) {
    const piece = state[slot], rot = ROTATIONS24[state[8 + slot]];
    // Display rotation = M * rot * M^-1; M is a scaled rotation, so basis
    // columns are toDisplay(rot applied to display basis preimages)... compute
    // directly: for display basis vector e, cube preimage is M^-1 e; since
    // M = s * Q with Q orthogonal, M^-1 = Q^T / s and M rot M^-1 = Q rot Q^T.
    // Q columns are M_COLS / M_SCALE.
    const Q = M_COLS.map((c) => mul(c, 1 / M_SCALE));
    const basis = [0, 1, 2].map((i) => {
      const e = [0, 0, 0]; e[i] = 1;
      const cubeVec = Q.map((col) => dot3(col, e)); // Q^T e
      const rotated = applyRot(rot, cubeVec);
      return add(add(mul(Q[0], rotated[0]), mul(Q[1], rotated[1])), mul(Q[2], rotated[2]));
    });
    const centroid = PIECE_CENTROID[piece];
    const p = add(add(mul(basis[0], centroid[0]), mul(basis[1], centroid[1])), mul(basis[2], centroid[2]));
    out.push({ id: piece, slot, p, o: basis, colours: PIECE_STICKERS[piece].map((s) => s.colour) });
  }
  return out.sort((a, b) => a.id - b.id);
}

export const DUO = {
  N: 220, tower: true, duo: true, tetra: true, kind: 'pyramorphix', label: 'Pyramorphix',
  S: 4, SIZE, STATE_SIZE, stateSize: STATE_SIZE, STATE_COUNT, GOD_NUMBER,
  FACES, FACE_COLOURS, FACELETS, FACE_START, FACE_SHAPE, CENTRES, CORNERS, CORNER_FACELETS,
  VERTEX_POS, PIECE_SOLIDS, FACELET_POLYGONS, PIECE_STICKERS, SLOT_CUBE,
  MOVES, BASE_NAMES, ROTATIONS, PIECES,
  cornerSlot, centreSlot, decode, dragSnap, dragCandidates,
  dragName: (base, q) => base + (Math.abs(q) === 2 ? '2' : q < 0 ? "'" : ''),
  dragMove, dragLayers, halfOnly, turnName,
  solvedState, apply, applyAll, equal, isSolved, isInShape, isLegal, movePieces,
  facelets, netFacelets, fromFacelets, shapeKey, outsideCount, shapeRestore,
  parseAlg, invertMove, invert, simplify, countMoves, randomScramble, randomState, randomFacelets,
  validate, diagnosePainting, describe, shortLabel, sectionOf, paintError, autoFix, solve, warm, isFixedCentre,
};
