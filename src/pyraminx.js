// pyraminx.js — the regular Pyraminx (Yanai's photo, 2026-12-24: yellow front,
// red right, black body). A tetrahedron, each face divided into 9 small
// triangles (36 stickers): 4 tips that twist alone, 4 axial centres under the
// tips that only twist in place, and 6 edges that travel. Moves are named by
// corner: U L R B turn that corner's whole layer a third of a turn (tip and
// centre ride along), u l r b twist only the small tip; ' is the other way.
// 933,120 layer positions (tips aside), none needing more than 11 layer
// turns, so the solver is optimal by distance table.
//
// State (44 bytes): state[pieceId] = orientation index (one of the 12
// tetrahedron rotations, as an even permutation of the 4 corners) for the 14
// pieces, then zero padding so the length collides with nothing else.
// Facelets (36): faces F, R, L, D, 9 each — tips at the face's corners
// (counter-clockwise from outside), then the axial triangles at the same
// corners, then the edge triangles along the face's edges.
// Colours: green/red/blue/yellow (2/1/5/3) solved; any scheme in painting.

const SIZE = 36;
const STATE_SIZE = 44;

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
const FACE_START = [0, 9, 18, 27];
const FACE_SHAPE = FACE_DEFS.map(() => ({ rows: 3, cols: 3, triangular: true }));
const CENTRES = []; // no fixed centre sticker: the axial pieces define the scheme
const add = (a, b) => a.map((v, i) => v + b[i]);
const sub = (a, b) => a.map((v, i) => v - b[i]);
const mul = (a, s) => a.map((v) => v * s);
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const VPOS = CORNERS.map((c) => VERTEX_POS[c]);
const bary = (w) => w.reduce((a, x, i) => add(a, mul(VPOS[i], x)), [0, 0, 0]);

/** Facelet index on `face` for a tip/axial at `corner`, or an edge between two corners. */
function faceletIndex(face, kind, key) {
  const vs = FACE_DEFS[face].vertices;
  if (kind === 'edge') {
    const [a, b] = key;
    for (let k = 0; k < 3; k++) {
      const pair = [vs[k], vs[(k + 1) % 3]];
      if ((pair[0] === a && pair[1] === b) || (pair[0] === b && pair[1] === a)) return face * 9 + 6 + k;
    }
    return -1;
  }
  const k = vs.indexOf(key);
  return k < 0 ? -1 : face * 9 + (kind === 'axial' ? 3 : 0) + k;
}
const cornerSlot = (corner, face) => faceletIndex(face, 'tip', corner);
const centreSlot = (face) => face * 9 + 3; // first axial triangle (compat only)

const FACELETS = [];
const FACELET_POLYGONS = [];
FACE_DEFS.forEach((fd, face) => {
  const n = VERTEX_POS[fd.opposite].map((v) => -v);
  const vs = fd.vertices.map((c) => VERTEX_POS[c]);
  const fc = mul(vs.reduce(add, [0, 0, 0]), 1 / 3);
  const lerp = (a, b, t) => add(a, mul(sub(b, a), t));
  const push = (kind, key, poly) => {
    const centroid = mul(poly.reduce(add, [0, 0, 0]), 1 / 3);
    FACELETS.push({ face, kind, corner: kind === 'edge' ? null : key, edge: kind === 'edge' ? key : null, centre: false, p: centroid, n: [...n] });
    FACELET_POLYGONS.push(poly.map((q) => [...q]));
  };
  fd.vertices.forEach((corner, k) => push('tip', corner, [vs[k], lerp(vs[k], vs[(k + 1) % 3], 1 / 3), lerp(vs[k], vs[(k + 2) % 3], 1 / 3)]));
  fd.vertices.forEach((corner, k) => push('axial', corner, [lerp(vs[k], vs[(k + 1) % 3], 1 / 3), lerp(vs[k], vs[(k + 2) % 3], 1 / 3), fc]));
  fd.vertices.forEach((corner, k) => {
    const next = fd.vertices[(k + 1) % 3];
    push('edge', [corner, next], [lerp(vs[k], vs[(k + 1) % 3], 1 / 3), lerp(vs[k], vs[(k + 1) % 3], 2 / 3), fc]);
  });
});

// ---------- pieces ----------
const EDGE_PAIRS = [[0, 1], [0, 2], [0, 3], [1, 2], [1, 3], [2, 3]]; // corner indices
const PIECES = [
  ...CORNERS.map((corner, id) => ({ id, kind: 'tip', corner })),
  ...CORNERS.map((corner, k) => ({ id: 4 + k, kind: 'axial', corner })),
  ...EDGE_PAIRS.map((pair, k) => ({ id: 8 + k, kind: 'edge', pair: pair.map((i) => CORNERS[i]) })),
];
for (const piece of PIECES) {
  piece.slots = [];
  FACE_DEFS.forEach((fd, face) => {
    const idx = piece.kind === 'edge'
      ? (fd.vertices.includes(piece.pair[0]) && fd.vertices.includes(piece.pair[1]) ? faceletIndex(face, 'edge', piece.pair) : -1)
      : faceletIndex(face, piece.kind, piece.corner);
    if (idx >= 0) piece.slots.push(idx);
  });
}
const PIECE_STICKERS = PIECES.map((piece) => piece.slots.map((slot) => {
  const fl = FACELETS[slot];
  return { facelet: slot, colour: FACE_COLOURS[fl.face], face: fl.face, kind: fl.kind, key: fl.kind === 'edge' ? fl.edge : fl.corner };
}));

// Piece bodies: the tetrahedron cut by planes parallel to the faces at 1/3
// and 2/3 (barycentric coordinates). A tip keeps coord >= 2/3 at its corner;
// an axial keeps 1/3..2/3 at its corner and <= 1/3 elsewhere; an edge keeps
// 1/3..2/3 at both its corners. Together with the invisible core they fill
// the volume exactly, so a layer turn rotates solid pieces against solid
// pieces with no cavity — like the real puzzle.
function solve3(planes) {
  const [a, b, c] = planes.map((pl) => pl.n);
  const det = dot3(a, cross3(b, c));
  if (Math.abs(det) < 1e-12) return null;
  const [da, db, dc] = planes.map((pl) => pl.d);
  return add(add(mul(cross3(b, c), da / det), mul(cross3(c, a), db / det)), mul(cross3(a, b), dc / det));
}
// coord_i(p) = (3 p·V_i + 1) / 4, so coord_i <= t  <=>  V_i·p <= (4t-1)/3.
const coordPlane = (i, t, flip) => flip
  ? { n: mul(VPOS[i], -1), d: -(4 * t - 1) / 3 }
  : { n: [...VPOS[i]], d: (4 * t - 1) / 3 };
function pieceSolid(piece) {
  const mine = piece.kind === 'edge' ? piece.pair.map((c) => CORNERS.indexOf(c)) : [CORNERS.indexOf(piece.corner)];
  const planes = FACE_DEFS.map((fd) => ({ n: VERTEX_POS[fd.opposite].map((v) => -v), d: 1 / 3 }));
  for (let i = 0; i < 4; i++) {
    if (mine.includes(i)) {
      planes.push(coordPlane(i, piece.kind === 'tip' ? 2 / 3 : 1 / 3, true)); // coord_i >= ...
      if (piece.kind !== 'tip') planes.push(coordPlane(i, 2 / 3, false)); // coord_i <= 2/3
    } else {
      planes.push(coordPlane(i, 1 / 3, false)); // coord_i <= 1/3
    }
  }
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
    faces.push({ polygon: idx });
  }
  return { vertices, faces };
}
const PIECE_SOLIDS = PIECES.map(pieceSolid);
const PIECE_CENTROID = PIECE_SOLIDS.map((s) => mul(s.vertices.reduce(add, [0, 0, 0]), 1 / s.vertices.length));

// ---------- orientations: the 12 even permutations of the corners ----------
const PERMS = [];
{
  const gen = (a, l) => {
    if (l === a.length) {
      let inv = 0;
      for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) if (a[i] > a[j]) inv++;
      if (inv % 2 === 0) PERMS.push([...a]);
      return;
    }
    for (let i = l; i < a.length; i++) { [a[l], a[i]] = [a[i], a[l]]; gen(a, l + 1); [a[l], a[i]] = [a[i], a[l]]; }
  };
  gen([0, 1, 2, 3], 0);
}
const permKey = (p) => p.join(',');
const PERM_INDEX = new Map(PERMS.map((p, i) => [permKey(p), i]));
const IDENTITY = PERM_INDEX.get('0,1,2,3');
const composePerm = (q, p) => q.map((_, i) => q[p[i]]); // q after p
const composeIdx = (a, b) => PERM_INDEX.get(permKey(composePerm(PERMS[a], PERMS[b])));
/** Clockwise third-turn about corner c, looking straight at that corner. */
function cornerPerm(c) {
  const axis = VPOS[c];
  const ref = Math.abs(axis[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  let u = cross3(ref, axis); u = mul(u, 1 / Math.hypot(...u));
  const v = cross3(axis, u); // u x v = axis (toward the viewer at the corner)
  const others = [0, 1, 2, 3].filter((i) => i !== c)
    .sort((a, b) => Math.atan2(dot3(VPOS[b], v), dot3(VPOS[b], u)) - Math.atan2(dot3(VPOS[a], v), dot3(VPOS[a], u)));
  const p = [0, 1, 2, 3];
  others.forEach((corner, k) => { p[corner] = others[(k + 1) % 3]; }); // decreasing angle = clockwise from outside
  return p;
}

// ---------- moves ----------
const CORNER_WORDS = { U: 'top', L: 'bottom-left', R: 'bottom-right', B: 'back' };
const MOVES = {};
CORNERS.forEach((corner, c) => {
  const cw = cornerPerm(c);
  const ccw = composePerm(cw, cw);
  for (const tipOnly of [false, true]) {
    const base = tipOnly ? corner.toLowerCase() : corner;
    for (const amount of [1, 2]) { // 1 = clockwise, 2 = counter-clockwise (prime)
      const name = base + (amount === 2 ? "'" : '');
      MOVES[name] = {
        name, base, amount, corner: c, tipOnly,
        axis: c, layers: [], turns: amount === 1 ? 1 : -1, isRotation: false,
        axisVector: [...VPOS[c]],
        angle: amount === 1 ? (-2 * Math.PI) / 3 : (2 * Math.PI) / 3,
        permIdx: PERM_INDEX.get(permKey(amount === 1 ? cw : ccw)),
        arrowAt: tipOnly ? 0.82 : 0.55,
      };
    }
  }
});
const BASE_NAMES = ['U', 'L', 'R', 'B', 'u', 'l', 'r', 'b'];
const shortLabel = (base) => CORNER_WORDS[base.toUpperCase()] || base;
/** Plain language: which corner, layer or tip only, which way — and what glows. */
function describe(name) {
  const m = MOVES[name];
  if (!m) return '';
  const where = CORNER_WORDS[CORNERS[m.corner]];
  const way = m.amount === 1 ? 'clockwise' : 'counter-clockwise';
  return m.tipOnly
    ? `Twist only the small ${where} tip a third of a turn ${way}, looking straight at that corner. Only the glowing tip moves.`
    : `Turn the whole ${where} layer a third of a turn ${way}, looking straight at that corner. The glowing pieces move; the rest stays still.`;
}
for (const m of Object.values(MOVES)) m.words = describe(m.name);

// ---------- state ----------
const solvedState = () => {
  const s = new Uint8Array(STATE_SIZE);
  for (let i = 0; i < 14; i++) s[i] = IDENTITY;
  return s;
};
const edgeSlotOf = (piece, oriIdx) => {
  const p = PERMS[oriIdx];
  const ends = EDGE_PAIRS[piece - 8].map((i) => p[i]).sort((a, b) => a - b);
  return EDGE_PAIRS.findIndex(([a, b]) => a === ends[0] && b === ends[1]);
};
const isState = (s) => {
  if (!s || s.length !== STATE_SIZE) return false;
  for (let i = 14; i < STATE_SIZE; i++) if (s[i] !== 0) return false;
  for (let i = 0; i < 14; i++) if (s[i] >= 12) return false;
  for (let c = 0; c < 4; c++) {
    if (PERMS[s[c]][c] !== c || PERMS[s[4 + c]][c] !== c) return false; // tips/axials never leave their corner
  }
  return new Set(PIECES.slice(8).map((pc) => edgeSlotOf(pc.id, s[pc.id]))).size === 6;
};
const equal = (a, b) => !!a && !!b && a.length === b.length && a.every((v, i) => v === b[i]);
/** Piece ids a move carries in this state. */
function movePieces(state, name) {
  const m = MOVES[name];
  if (!m || !isState(state)) return [];
  if (m.tipOnly) return [m.corner];
  const ids = [m.corner, 4 + m.corner];
  for (const pc of PIECES.slice(8)) {
    const slot = EDGE_PAIRS[edgeSlotOf(pc.id, state[pc.id])];
    if (slot.includes(m.corner)) ids.push(pc.id);
  }
  return ids;
}
function apply(state, move) {
  const m = typeof move === 'string' ? MOVES[move] : move;
  if (!m || m.permIdx == null) throw new Error(`Unknown Pyraminx move: ${move}`);
  const out = Uint8Array.from(state);
  for (const id of movePieces(state, m.name)) out[id] = composeIdx(m.permIdx, state[id]);
  return out;
}
const applyAll = (state, names) => names.reduce((s, n) => apply(s, n), Uint8Array.from(state));
const isLegal = (state, name) => !!MOVES[name];
const isInShape = () => true; // a Pyraminx never changes shape
const outsideCount = () => 0;
const shapeRestore = () => [];

/** The 36 facelet colours of a state. */
function facelets(state) {
  if (!isState(state)) return null;
  const out = new Uint8Array(SIZE).fill(6);
  for (const piece of PIECES) {
    const p = PERMS[state[piece.id]];
    for (const st of PIECE_STICKERS[piece.id]) {
      const opp = CORNERS.indexOf(FACE_DEFS[st.face].opposite);
      const face = FACE_DEFS.findIndex((fd) => CORNERS.indexOf(fd.opposite) === p[opp]);
      const key = st.kind === 'edge' ? st.key.map((cn) => CORNERS[p[CORNERS.indexOf(cn)]]) : CORNERS[p[CORNERS.indexOf(st.key)]];
      const idx = faceletIndex(face, st.kind, key);
      if (idx >= 0) out[idx] = st.colour;
    }
  }
  return out;
}
const netFacelets = (state) => facelets(state) || new Uint8Array(SIZE).fill(6);
function isSolved(state) {
  if (state && state.length === SIZE)
    return FACE_DEFS.every((_, face) => [...state.slice(face * 9, face * 9 + 9)].every((c) => c === state[face * 9]));
  const f = facelets(state);
  return !!f && isSolved(f);
}

// ---------- notation ----------
function parseAlg(text) {
  let s = String(text || '').replace(/[’′`ʼ‘]/g, "'").replace(/\/\/.*$/gm, ' ');
  for (let guard = 0; guard < 40 && /\(([^()]*)\)/.test(s); guard++) {
    s = s.replace(/\(([^()]*)\)\s*(\d*)/g, (_, inner, n) => (' ' + inner + ' ').repeat(n ? Math.max(1, Math.min(+n, 20)) : 1));
  }
  s = s.replace(/[\[\],;:.]/g, ' ');
  const moves = [];
  const re = /\s*([ULRBulrb])(')?/y;
  let pos = 0;
  while (pos < s.length) {
    if (/^\s*$/.test(s.slice(pos))) break;
    re.lastIndex = pos;
    const m = re.exec(s);
    if (!m) {
      const bad = s.slice(pos).trim().split(/\s+/)[0];
      return { moves, error: `Can't read "${bad}" on a Pyraminx. Use corner moves like R, U', l.` };
    }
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
      const amt = (prev.amount + m.amount) % 3;
      if (amt) out.push(m.base + (amt === 2 ? "'" : ''));
    } else out.push(n);
  }
  return out;
}
const countMoves = (names) => names.length;

// ---------- solver: distance table over layer positions ----------
// Layer state = edge permutation (720) × edge orientation (64) × axial twists
// (81) = 3,732,480 slots, 933,120 reachable. BFS once from solved over the 8
// layer moves, then descent; tips are twisted into place at the end.
const FACT = [1, 1, 2, 6, 24, 120, 720];
function permRank(perm) {
  let rank = 0;
  const rest = [0, 1, 2, 3, 4, 5];
  for (let i = 0; i < 6; i++) {
    const k = rest.indexOf(perm[i]);
    rank += k * FACT[5 - i];
    rest.splice(k, 1);
  }
  return rank;
}
const PERM_BY_RANK = [];
for (let r = 0; r < 720; r++) {
  const rest = [0, 1, 2, 3, 4, 5], perm = [];
  let x = r;
  for (let i = 0; i < 6; i++) { const k = Math.floor(x / FACT[5 - i]); x %= FACT[5 - i]; perm.push(rest.splice(k, 1)[0]); }
  PERM_BY_RANK.push(perm);
}
/** Abstract layer state { ep: piece-at-slot, eo: flip bits, ax: axial twists }. */
function abstractOf(state) {
  const ep = new Array(6), eo = new Array(6);
  for (const pc of PIECES.slice(8)) {
    const slot = edgeSlotOf(pc.id, state[pc.id]);
    ep[slot] = pc.id - 8;
    const p = PERMS[state[pc.id]];
    eo[slot] = p[EDGE_PAIRS[pc.id - 8][0]] === EDGE_PAIRS[slot][0] ? 0 : 1;
  }
  const ax = [0, 1, 2, 3].map((c) => {
    const p = PERMS[state[4 + c]];
    // twist amount: how many clockwise third-turns from home
    const cw = PERMS[MOVES[CORNERS[c]].permIdx];
    if (p.every((v, i) => v === IDENTITY_PERM[i])) return 0;
    return p.every((v, i) => v === cw[i]) ? 1 : 2;
  });
  return { ep, eo, ax };
}
const IDENTITY_PERM = [0, 1, 2, 3];
const keyOfAbstract = ({ ep, eo, ax }) =>
  (permRank(ep) * 64 + eo.reduce((a, b, i) => a + b * (1 << i), 0)) * 81
  + ax.reduce((a, b, i) => a + b * 3 ** i, 0);
// Move tables on the abstract state, derived from the piece model itself.
const LAYER_MOVES = CORNERS.flatMap((c) => [c, c + "'"]);
const MOVE_TABLES = LAYER_MOVES.map((name) => {
  const solvedAbs = abstractOf(solvedState());
  const moved = abstractOf(apply(solvedState(), name));
  // slot -> source slot, flip delta per source slot, axial delta
  const src = moved.ep.map((piece) => solvedAbs.ep.indexOf(piece));
  return { name, src, flip: src.map((s, slot) => moved.eo[slot] ^ solvedAbs.eo[s]), axDelta: moved.ax };
});
function applyAbstract(abs, table) {
  return {
    ep: table.src.map((s) => abs.ep[s]),
    eo: table.src.map((s, slot) => abs.eo[s] ^ table.flip[slot]),
    ax: abs.ax.map((a, c) => (a + table.axDelta[c]) % 3),
  };
}
let DIST = null;
function buildDist() {
  // Transitions factor by component (edge perm / flips / axial twists), so
  // precompute three small tables and BFS over plain integer keys.
  const epT = MOVE_TABLES.map((t) => PERM_BY_RANK.map((ep) => permRank(t.src.map((s) => ep[s]))));
  const eoT = MOVE_TABLES.map((t) => Array.from({ length: 64 }, (_, eo) =>
    t.src.reduce((a, s, slot) => a + (((eo >> s) & 1) ^ t.flip[slot]) * (1 << slot), 0)));
  const axT = MOVE_TABLES.map((t) => Array.from({ length: 81 }, (_, ax) => {
    let out = 0, x = ax;
    for (let c = 0; c < 4; c++) { out += ((x % 3 + t.axDelta[c]) % 3) * 3 ** c; x = Math.floor(x / 3); }
    return out;
  }));
  DIST = new Int8Array(720 * 64 * 81).fill(-1);
  const start = keyOfAbstract(abstractOf(solvedState()));
  DIST[start] = 0;
  let frontier = [start], count = 1;
  for (let d = 1; frontier.length; d++) {
    const next = [];
    for (const key of frontier) {
      const ax = key % 81, eo = Math.floor(key / 81) % 64, rank = Math.floor(key / (81 * 64));
      for (let m = 0; m < MOVE_TABLES.length; m++) {
        const k = (epT[m][rank] * 64 + eoT[m][eo]) * 81 + axT[m][ax];
        if (DIST[k] >= 0) continue;
        DIST[k] = d; count++; next.push(k);
      }
    }
    frontier = next;
  }
  return count;
}
const warm = () => { if (!DIST) return buildDist(); return STATE_COUNT; };
const STATE_COUNT = 933120;
const GOD_NUMBER = 11;
function solve(state) {
  if (!isState(state)) return null;
  if (!DIST) buildDist();
  let cur = Uint8Array.from(state);
  let d = DIST[keyOfAbstract(abstractOf(cur))];
  if (d < 0) return null; // unreachable layer position
  const out = [];
  while (d > 0) {
    let picked = null;
    for (const name of LAYER_MOVES) {
      const moved = apply(cur, name);
      if (DIST[keyOfAbstract(abstractOf(moved))] === d - 1) { picked = name; cur = moved; break; }
    }
    if (!picked) return null;
    out.push(picked); d--;
  }
  // Tips last: each twists alone, at most one turn each.
  for (let c = 0; c < 4; c++) {
    const p = PERMS[cur[c]];
    if (p.every((v, i) => v === i)) continue;
    const cw = PERMS[MOVES[CORNERS[c]].permIdx];
    const name = CORNERS[c].toLowerCase() + (p.every((v, i) => v === cw[i]) ? "'" : '');
    cur = apply(cur, name);
    out.push(name);
  }
  return isSolved(cur) ? simplify(out) : null;
}

// ---------- scrambles ----------
function randomScramble(len = 11, rng = Math.random) {
  for (let attempt = 0; attempt < 100; attempt++) {
    const out = [];
    let lastCorner = -1;
    while (out.length < len) {
      const c = Math.floor(rng() * 4);
      if (c === lastCorner) continue;
      lastCorner = c;
      out.push(CORNERS[c] + (rng() < 0.5 ? "'" : ''));
    }
    for (let c = 0; c < 4; c++) {
      const t = Math.floor(rng() * 3);
      if (t) out.push(CORNERS[c].toLowerCase() + (t === 2 ? "'" : ''));
    }
    if (!isSolved(applyAll(solvedState(), out))) return out;
  }
  return ['R'];
}
const randomState = (rng = Math.random) => applyAll(solvedState(), randomScramble(11, rng));
const randomFacelets = (rng = Math.random) => facelets(randomState(rng));

// ---------- painting ----------
const paintError = () => null;
/** Reconstruct a state from 36 painted facelets, or null. Any colour scheme:
 *  try every bijection painted -> standard; pieces are identified by their
 *  colour sets and the right bijection makes every piece real and reachable. */
function stateFromFacelets(f) {
  if (!f || f.length !== SIZE || [...f].some((c) => c > 5)) return null;
  const used = [...new Set(f)];
  if (used.length !== 4) return null;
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
    const seenPieces = new Set();
    for (const piece of PIECES) {
      if (!ok) break;
      // The stickers showing this piece's colours, in its current slot: find
      // the orientation whose sticker slots all show the piece's colours.
      let found = -1;
      for (let ori = 0; ori < 12 && found < 0; ori++) {
        const p = PERMS[ori];
        if (piece.kind !== 'edge' && p[CORNERS.indexOf(piece.corner)] !== CORNERS.indexOf(piece.corner)) continue;
        const match = PIECE_STICKERS[piece.id].every((st) => {
          const opp = CORNERS.indexOf(FACE_DEFS[st.face].opposite);
          const face = FACE_DEFS.findIndex((fd) => CORNERS.indexOf(fd.opposite) === p[opp]);
          const key = st.kind === 'edge' ? st.key.map((cn) => CORNERS[p[CORNERS.indexOf(cn)]]) : CORNERS[p[CORNERS.indexOf(st.key)]];
          const idx = faceletIndex(face, st.kind, key);
          return idx >= 0 && g[idx] === st.colour;
        });
        if (match) found = ori;
      }
      if (found < 0) { ok = false; break; }
      state[piece.id] = found;
      seenPieces.add(piece.id);
    }
    if (!ok || !isState(state)) continue;
    const back = facelets(state);
    if (back && equal(back, g) && solve(state)) return state;
  }
  return null;
}
function validate(f, colorNames = ['white', 'red', 'green', 'yellow', 'orange', 'blue']) {
  if (isState(f)) {
    return solve(f)
      ? { ok: true, messages: [], counts: [0, 0, 0, 0, 0, 0], blanks: 0 }
      : { ok: false, messages: ['That arrangement can\'t be reached by turning a real Pyraminx.'], counts: [0, 0, 0, 0, 0, 0], blanks: 0 };
  }
  const counts = [0, 0, 0, 0, 0, 0];
  let blanks = 0;
  if (!f || f.length !== SIZE) {
    return { ok: false, messages: ['A Pyraminx painting needs 36 stickers.'], counts, blanks: SIZE };
  }
  for (const c of f) { if (c > 5) blanks++; else counts[c]++; }
  const messages = [];
  if (blanks) messages.push(`${blanks} sticker${blanks === 1 ? ' is' : 's are'} still blank.`);
  const used = counts.map((c, k) => [c, k]).filter(([c]) => c > 0);
  if (!blanks && (used.length !== 4 || used.some(([c]) => c !== 9))) {
    const detail = used.map(([c, k]) => `${c} ${colorNames[k]}`).join(', ');
    messages.push(`A Pyraminx has exactly 4 colours with 9 stickers each; this painting has ${detail}.`);
  }
  if (messages.length) return { ok: false, messages, counts, blanks };
  if (!stateFromFacelets(f)) {
    messages.push('Each tip and centre must show three different colours, each edge two, and no two pieces are the same. Check the painting against your Pyraminx.');
  }
  return { ok: messages.length === 0, messages, counts, blanks };
}
const fromFacelets = (f) => stateFromFacelets(f);
/** The same painting recoloured into the standard scheme, or null. */
function autoFix(f) {
  if (!f || f.length !== SIZE) return null;
  const state = fromFacelets(f);
  if (!state) return null;
  const g = facelets(state);
  return g && !equal(g, f) ? g : null;
}

// ---------- whole-puzzle orientations (facelet permutations, for scanning) ----------
const ROTATIONS = PERMS.map((p) => {
  const dest = new Uint8Array(SIZE);
  FACELETS.forEach((fl, i) => {
    const opp = CORNERS.indexOf(FACE_DEFS[fl.face].opposite);
    const face = FACE_DEFS.findIndex((fd) => CORNERS.indexOf(fd.opposite) === p[opp]);
    const key = fl.kind === 'edge' ? fl.edge.map((cn) => CORNERS[p[CORNERS.indexOf(cn)]]) : CORNERS[p[CORNERS.indexOf(fl.corner)]];
    dest[i] = faceletIndex(face, fl.kind, key);
  });
  return { moves: [], dest };
});

// ---------- drag ----------
/** Drag candidates: grabbing a tip twists only that tip; grabbing a centre
 *  turns its layer; grabbing an edge turns either layer it touches. */
function dragCandidates(state, pieceId) {
  const piece = PIECES[pieceId];
  if (!piece) return [];
  if (piece.kind === 'tip') return [piece.corner.toLowerCase()];
  if (piece.kind === 'axial') return [piece.corner];
  const slot = isState(state) ? EDGE_PAIRS[edgeSlotOf(pieceId, state[pieceId])] : EDGE_PAIRS[pieceId - 8];
  return slot.map((c) => CORNERS[c]);
}
/** Drag release snap: angle about the corner axis (clockwise is negative).
 *  Returns q in -1..1 (positive = clockwise) and the target angle. */
function dragSnap(angle) {
  const step = (2 * Math.PI) / 3;
  // Commit once dragged past ~10°: requiring half the 120° step made
  // tip drags feel broken on a phone (Yanai, 2026-12-25).
  const q = Math.abs(angle) < 0.18 ? 0 : -Math.sign(angle);
  return { q, to: -q * step };
}
const dragName = (base, q) => base + (q < 0 ? "'" : '');
const dragMove = () => null;
const dragLayers = (axis, layer) => [layer];
const halfOnly = () => false;
const turnName = () => null;
const shapeKey = () => 'in-shape';
const isFixedCentre = () => false;

/** Pieces placed for display: id, display centroid, orientation basis
 *  (columns), sticker colours aligned with piece.slots. */
function decode(state) {
  const out = [];
  for (const piece of PIECES) {
    const p = PERMS[state[piece.id]];
    // Rotation matrix R with R V_i = V_{p(i)}: R x = sum_i coord_i(x) V_{p(i)}.
    const rotate = (x) => [0, 1, 2, 3].reduce((a, i) => add(a, mul(VPOS[p[i]], (3 * dot3(x, VPOS[i]) + 1) / 4)), [0, 0, 0]);
    const basis = [0, 1, 2].map((j) => { const e = [0, 0, 0]; e[j] = 1; return rotate(e); });
    const centroid = PIECE_CENTROID[piece.id];
    const pos = [0, 1, 2, 3].reduce((a, i) => add(a, mul(VPOS[p[i]], (3 * dot3(centroid, VPOS[i]) + 1) / 4)), [0, 0, 0]);
    out.push({ id: piece.id, slot: piece.id, p: pos, o: basis, colours: PIECE_STICKERS[piece.id].map((s) => s.colour) });
  }
  return out;
}

export const PYRAMINX = {
  N: 221, tower: true, duo: false, tetra: true, kind: 'pyraminx', label: 'Pyraminx', noHalf: true,
  S: 9, SIZE, STATE_SIZE, stateSize: STATE_SIZE, STATE_COUNT, GOD_NUMBER,
  FACES, FACE_COLOURS, FACELETS, FACE_START, FACE_SHAPE, CENTRES, CORNERS,
  VERTEX_POS, PIECE_SOLIDS, FACELET_POLYGONS, PIECE_STICKERS, PIECES,
  MOVES, BASE_NAMES, ROTATIONS,
  cornerSlot, centreSlot, faceletIndex, decode, dragSnap, dragCandidates, dragName,
  dragMove, dragLayers, halfOnly, turnName,
  solvedState, apply, applyAll, equal, isSolved, isInShape, isLegal, movePieces,
  facelets, netFacelets, fromFacelets, shapeKey, outsideCount, shapeRestore,
  parseAlg, invertMove, invert, simplify, countMoves, randomScramble, randomState, randomFacelets,
  validate, describe, shortLabel, paintError, autoFix, solve, warm, isFixedCentre,
};
