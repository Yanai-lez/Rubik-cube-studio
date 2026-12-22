// nxn.js — the same cube model as cube.js, for any size N (2, 3 or 4 here).
// Facelets are numbered face by face in URFDLB order, row by row, exactly as cube.js does for N = 3,
// and every move is derived from the geometry. Positions use doubled integer coordinates
// (2i - (N - 1)), so even sizes stay integers; the 3D view works in halves of these.

import * as C3 from './cube.js';

const FACES = 'URFDLB';
const NORMALS = [[0, 1, 0], [1, 0, 0], [0, 0, 1], [0, -1, 0], [-1, 0, 0], [0, 0, -1]];
const AXIS_OF = [1, 0, 2, 1, 0, 2];
const SIDE_OF = [1, 1, 1, -1, -1, -1];
const faceOfNormal = (n) => (n[1] === 1 ? 0 : n[0] === 1 ? 1 : n[2] === 1 ? 2 : n[1] === -1 ? 3 : n[0] === -1 ? 4 : 5);
function rot90(v, axis) { const [x, y, z] = v; return axis === 0 ? [x, -z, y] : axis === 1 ? [z, y, -x] : [-y, x, z]; }
function rot(v, axis, q) { q = ((q % 4) + 4) % 4; for (let i = 0; i < q; i++) v = rot90(v, axis); return v; }
const amountOf = (n) => (n.endsWith('2') ? 2 : n.endsWith("'") ? 3 : 1);
const suffixOf = (a) => (a === 1 ? '' : a === 2 ? '2' : "'");

export const COLOR_NAMES = ['white', 'red', 'green', 'yellow', 'orange', 'blue'];
const cache = new Map();

/** The puzzle of size N: facelets, moves, notation and checks. */
export function puzzle(N) {
  if (!cache.has(N)) cache.set(N, build(N));
  return cache.get(N);
}

function build(N) {
  const S = N * N, SIZE = 6 * S, M = N - 1; // M: the largest doubled coordinate
  // ---- facelets ----
  const gens = [
    (r, c) => [2 * c - M, M, 2 * r - M],
    (r, c) => [M, M - 2 * r, M - 2 * c],
    (r, c) => [2 * c - M, M - 2 * r, M],
    (r, c) => [2 * c - M, -M, M - 2 * r],
    (r, c) => [-M, M - 2 * r, 2 * c - M],
    (r, c) => [M - 2 * c, M - 2 * r, -M],
  ];
  const FACELETS = [];
  for (let f = 0; f < 6; f++) for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) FACELETS.push({ p: gens[f](r, c), n: NORMALS[f], face: f, r, c });
  const key = (p, face) => ((p[0] + M) * (2 * N) * (2 * N) + (p[1] + M) * (2 * N) + (p[2] + M)) * 6 + face;
  const LOOKUP = new Map();
  FACELETS.forEach((fl, i) => LOOKUP.set(key(fl.p, fl.face), i));
  const faceletAt = (p, face) => { const i = LOOKUP.get(key(p, face)); return i == null ? -1 : i; };
  /** Facelet on `face` of the cubie whose centre is at c (view units: 0 at the middle, 1 per cubie). */
  const faceletAtView = (c, face) => faceletAt(c.map((v) => Math.round(v * 2)), face);

  // ---- moves ----
  // layer index i (0 .. N-1) sits at doubled coordinate 2i - M along its axis
  const base = {};
  const addBase = (name, axis, idx, dir) => { base[name] = { axis, idx, dir }; };
  const outer = (f, k) => (SIDE_OF[f] > 0 ? M - k : k); // k-th layer in from face f
  for (let f = 0; f < 6; f++) {
    const X = FACES[f], axis = AXIS_OF[f], dir = -SIDE_OF[f];
    addBase(X, axis, [outer(f, 0)], dir);
    if (N === 3) addBase(X.toLowerCase(), axis, [outer(f, 0), outer(f, 1)], dir);
    if (N >= 4) {
      // Single layers (2R, 3R, 4R …) and wide turns (Rw, 3Rw, 4Rw …): every layer up to the middle.
      // A single layer is named from the face it is nearer to; the middle layer of an odd cube only from U, R, F.
      for (let k = 2; k < N; k++) {
        const i = k - 1, layers = Array.from({ length: k }, (_, j) => outer(f, j));
        if (i < N - 1 - i || (i === N - 1 - i && 'URF'.includes(X))) addBase(k + X, axis, [outer(f, i)], dir);
        addBase(k === 2 ? X + 'w' : k + X + 'w', axis, layers, dir);
      }
    }
  }
  if (N >= 3) {
    const inner = Array.from({ length: N - 2 }, (_, i) => i + 1);
    addBase('M', 0, inner, 1); addBase('E', 1, inner, 1); addBase('S', 2, inner, -1);
  }
  const all = Array.from({ length: N }, (_, i) => i);
  addBase('x', 0, all, -1); addBase('y', 1, all, -1); addBase('z', 2, all, -1);

  const compose = (a, b) => { const out = new Uint16Array(SIZE); for (let i = 0; i < SIZE; i++) out[i] = b[a[i]]; return out; };
  const MOVES = {};
  for (const [name, b] of Object.entries(base)) {
    const coords = b.idx.map((i) => 2 * i - M);
    const d1 = new Uint16Array(SIZE);
    FACELETS.forEach((fl, i) => {
      d1[i] = coords.includes(fl.p[b.axis]) ? faceletAt(rot(fl.p, b.axis, b.dir), faceOfNormal(rot(fl.n, b.axis, b.dir))) : i;
    });
    const d2 = compose(d1, d1), d3 = compose(d2, d1);
    const mk = (suffix, amount, dest) => {
      MOVES[name + suffix] = {
        name: name + suffix, base: name, amount, axis: b.axis, lidx: b.idx, layers: coords.map((v) => v / 2),
        turns: b.dir * (amount === 3 ? -1 : amount), dest, isRotation: b.idx.length === N,
      };
    };
    mk('', 1, d1); mk('2', 2, d2); mk("'", 3, d3);
  }
  const BASE_NAMES = Object.keys(base);

  // name of a single-layer turn, for drags: layer is a view coordinate
  const layerName = [[], [], []];
  for (const [name, b] of Object.entries(base)) if (b.idx.length === 1 && !/^[a-z]$/.test(name)) layerName[b.axis][b.idx[0]] = [name, b.dir];
  function turnName(axis, layer, q) {
    const [nm, dir] = layerName[axis][Math.round(layer + M / 2)];
    if (Math.abs(q) === 2) return nm + '2';
    return nm + (q * dir === 1 ? '' : "'");
  }

  // ---- state ----
  const solvedState = () => { const f = new Uint8Array(SIZE); for (let i = 0; i < SIZE; i++) f[i] = (i / S) | 0; return f; };
  function apply(f, move) {
    const d = (typeof move === 'string' ? MOVES[move] : move).dest;
    const out = new Uint8Array(SIZE);
    for (let i = 0; i < SIZE; i++) out[d[i]] = f[i];
    return out;
  }
  const applyAll = (f, names) => { for (const n of names) f = apply(f, MOVES[n]); return f; };
  const equal = (a, b) => { for (let i = 0; i < SIZE; i++) if (a[i] !== b[i]) return false; return true; };
  function isSolved(f) {
    for (let s = 0; s < SIZE; s += S) for (let i = 1; i < S; i++) if (f[s + i] !== f[s]) return false;
    return true;
  }

  // ---- notation ----
  function parseAlg(text) {
    if (N === 3) return C3.parseAlg(text);
    let s = String(text || '').replace(/[’′`ʼ‘]/g, "'").replace(/\/\/.*$/gm, ' ');
    for (let guard = 0; guard < 40 && /\(([^()]*)\)/.test(s); guard++) {
      s = s.replace(/\(([^()]*)\)\s*(\d*)/g, (_, inner, n) => (' ' + inner + ' ').repeat(n ? Math.max(1, Math.min(+n, 20)) : 1));
    }
    s = s.replace(/[\[\],;:.]/g, ' ');
    const moves = [];
    const re = /\s*(?:([23])?([URFDLB])(w)?|([urfdlb])|([MESxyz]))(2'|'2|2|'|3)?/y;
    let pos = 0;
    while (pos < s.length) {
      if (/^\s*$/.test(s.slice(pos))) break;
      re.lastIndex = pos;
      const m = re.exec(s);
      let name = null;
      if (m) {
        if (m[2]) {
          const pre = m[1] || '', w = !!m[3];
          if (!pre && !w) name = m[2];
          else if (!pre && w) name = m[2] + 'w';
          else if (pre === '2' && w) name = m[2] + 'w';
          else if (pre === '2' && !w) name = '2' + m[2];
          else if (pre === '3' && w) name = '3' + m[2] + 'w';
        } else if (m[4]) name = m[4].toUpperCase() + 'w';
        else name = m[5];
      }
      if (!m || !name || !base[name]) {
        const bad = s.slice(pos).trim().split(/\s+/)[0];
        const eg = N === 2 ? "R, U', F2, x" : "R, U', Rw, 2R, 3Rw, M, x";
        return { moves, error: `Can't read "${bad}" on a ${N}×${N}. Use moves like ${eg}.` };
      }
      const suf = !m[6] ? '' : m[6].includes('2') ? '2' : "'";
      moves.push(name + suf);
      pos = re.lastIndex;
    }
    return { moves, error: null };
  }
  const invertMove = (n) => (n.endsWith("'") ? n.slice(0, -1) : n.endsWith('2') ? n : n + "'");
  const invert = (names) => names.slice().reverse().map(invertMove);
  /** Merge neighbouring turns of the same layers; on big cubes, a face turn next to its inner layer becomes a wide turn. */
  function simplify(names) {
    const out = [];
    for (const n of names) {
      out.push(n);
      for (;;) {
        if (out.length < 2) break;
        const a = MOVES[out[out.length - 2]], b = MOVES[out[out.length - 1]];
        if (a.base === b.base) {
          out.length -= 2;
          const amt = (a.amount + b.amount) % 4;
          if (amt) out.push(a.base + suffixOf(amt));
          continue;
        }
        if (N >= 4 && a.axis === b.axis && a.turns === b.turns && !a.isRotation && !b.isRotation) {
          const layers = [...a.lidx, ...b.lidx];
          if (new Set(layers).size === layers.length) {
            const hit = BASE_NAMES.find((nm) => { const x = base[nm]; return x.axis === a.axis && x.idx.length === layers.length && layers.every((l) => x.idx.includes(l)); });
            if (hit) {
              const amt = ((b.turns * base[hit].dir) % 4 + 4) % 4;
              out.length -= 2; out.push(hit + suffixOf(amt));
              continue;
            }
          }
        }
        break;
      }
    }
    return out;
  }
  const countMoves = (names) => names.reduce((k, n) => k + (MOVES[n].isRotation ? 0 : 1), 0);

  /** Random-move scramble: no two turns in a row on the same axis and side. */
  function randomScramble(len = N === 2 ? 11 : N === 3 ? 25 : 40, rng = Math.random) {
    if (N === 3) return C3.randomScramble(len, rng);
    const pool = N === 2 ? ['U', 'R', 'F', 'D', 'L', 'B'] : ['U', 'R', 'F', 'D', 'L', 'B', 'Uw', 'Rw', 'Fw'];
    const out = [];
    let lastAxis = -1, used = new Set();
    while (out.length < len) {
      const b = pool[Math.floor(rng() * pool.length)], ax = base[b].axis;
      if (ax === lastAxis && used.has(b)) continue;
      if (ax !== lastAxis) { used = new Set(); lastAxis = ax; }
      // two turns on one axis already: a third would only merge
      if (used.size >= (N === 2 ? 1 : 2)) continue;
      used.add(b);
      out.push(b + ['', "'", '2'][Math.floor(rng() * 3)]);
    }
    return out;
  }
  /** A thoroughly mixed reachable state. */
  function randomState(rng = Math.random) {
    if (N === 3) return C3.randomState(rng);
    const turns = BASE_NAMES.filter((b) => !base[b].idx.length || base[b].idx.length < N);
    let f = solvedState();
    for (let i = 0; i < 160; i++) f = apply(f, MOVES[turns[Math.floor(rng() * turns.length)] + ['', "'", '2'][Math.floor(rng() * 3)]]);
    return f;
  }

  // ---- pieces ----
  const map3 = (k) => (k === 0 ? 0 : k === 2 ? M : -1);
  const fromC3 = (i3) => { const f = (i3 / 9) | 0, r = map3(((i3 % 9) / 3) | 0), c = map3(i3 % 3); return f * S + r * N + c; };
  const CORNER_FACELETS = C3.CORNER_FACELETS.map((a) => a.map(fromC3));
  const CENTRES = []; // facelets not on any edge of their face
  const isFixedCentre = (i) => N === 3 && i % 9 === 4;
  for (let i = 0; i < SIZE; i++) { const { r, c } = FACELETS[i]; if (r > 0 && r < M && c > 0 && c < M) CENTRES.push(i); }

  // wings: cubies with two stickers. Each gets a "first" sticker, chosen so that every move carries
  // first stickers to first stickers (wings never flip in place), which lets a painted wing be identified.
  const WINGS = []; // [first facelet, second facelet]
  if (N >= 4) {
    const byCubie = new Map();
    FACELETS.forEach((fl, i) => { const k = fl.p.join(); if (!byCubie.has(k)) byCubie.set(k, []); byCubie.get(k).push(i); });
    const pairs = [...byCubie.values()].filter((a) => a.length === 2);
    const first = new Map(); // facelet -> true if first
    const slotOf = new Map(); pairs.forEach((a, s) => { slotOf.set(a[0], s); slotOf.set(a[1], s); });
    const gensM = BASE_NAMES.filter((b) => base[b].idx.length < N).map((b) => MOVES[b]);
    first.set(pairs[0][0], true); first.set(pairs[0][1], false);
    const queue = [pairs[0][0]];
    while (queue.length) {
      const fct = queue.shift();
      for (const mv of gensM) {
        const to = mv.dest[fct];
        if (!first.has(to)) {
          const s = slotOf.get(to), other = pairs[s][0] === to ? pairs[s][1] : pairs[s][0];
          first.set(to, true); first.set(other, false); queue.push(to);
        } else if (!first.get(to)) throw new Error('wing labelling is inconsistent');
      }
    }
    for (const a of pairs) WINGS.push(first.get(a[0]) ? [a[0], a[1]] : [a[1], a[0]]);
  }
  // 3x3-style edge positions: for N >= 4, the two wings of each, in cube.js edge order
  const EDGE_WINGS = N >= 4 ? C3.EDGE_FACELETS.map(([a3]) => {
    const f = (a3 / 9) | 0, r3 = ((a3 % 9) / 3) | 0, c3 = a3 % 3;
    const out = [];
    for (let k = 1; k < M; k++) {
      const r = r3 === 1 ? k : map3(r3), c = c3 === 1 ? k : map3(c3);
      const fct = f * S + r * N + c;
      out.push(WINGS.findIndex((w) => w[0] === fct || w[1] === fct));
    }
    return out;
  }) : [];

  // ---- orientation without centres: read the cube from its back-down-left corner ----
  const OPP = [3, 4, 5, 0, 1, 2];
  const C_COLORS = C3.CORNER_COLORS;
  /** Recolour so the DBL corner reads as solved; null if that corner is not a real one. */
  function frameFromDBL(f) {
    const [d, b, l] = CORNER_FACELETS[6].map((i) => f[i]); // DBL: D, B, L stickers
    if ([d, b, l].some((v) => v > 5)) return null;
    const map = new Int8Array(7).fill(-1);
    const set = (c, face) => { if (map[c] !== -1 && map[c] !== face) return false; map[c] = face; return true; };
    if (!set(d, 3) || !set(b, 5) || !set(l, 4) || !set(OPP[d], 0) || !set(OPP[b], 2) || !set(OPP[l], 1)) return null;
    if (map.slice(0, 6).some((v) => v < 0)) return null;
    // the corner must be a real one, the right way round (clockwise colour order of some corner)
    const real = C_COLORS.some((cc) => [0, 1, 2].some((k) => cc[k] === d && cc[(k + 1) % 3] === b && cc[(k + 2) % 3] === l));
    if (!real) return null;
    map[6] = 6;
    const out = new Uint8Array(f.length);
    for (let i = 0; i < f.length; i++) out[i] = map[f[i]];
    return { f: out, map };
  }
  /** Corners of a (recoloured) state: { cp, co, bad: [slots], dup: [slots] }. */
  function readCorners(fn) {
    const cp = new Int8Array(8).fill(-1), co = new Int8Array(8), bad = [];
    for (let i = 0; i < 8; i++) {
      const c = CORNER_FACELETS[i].map((k) => fn[k]);
      const ori = c.findIndex((v) => v === 0 || v === 3);
      let j = -1;
      if (ori >= 0) j = C_COLORS.findIndex((cc) => cc[0] === c[ori] && cc[1] === c[(ori + 1) % 3] && cc[2] === c[(ori + 2) % 3]);
      if (j < 0) bad.push(i); else { cp[i] = j; co[i] = ori; }
    }
    const seen = new Map(), dup = [];
    cp.forEach((v, i) => { if (v < 0) return; if (seen.has(v)) dup.push(seen.get(v), i); else seen.set(v, i); });
    return { cp, co, bad, dup: [...new Set(dup)] };
  }
  const WING_KEY = new Map(); // "first colour,second colour" -> home wing
  if (N >= 4) { const sf = solvedState(); WINGS.forEach(([a, b], w) => WING_KEY.set(sf[a] + ',' + sf[b], w)); }
  function readWings(fn) {
    const wp = new Int8Array(WINGS.length).fill(-1), bad = [];
    WINGS.forEach(([a, b], s) => { const w = WING_KEY.get(fn[a] + ',' + fn[b]); if (w == null) bad.push(s); else wp[s] = w; });
    const seen = new Map(), dup = [];
    wp.forEach((v, i) => { if (v < 0) return; if (seen.has(v)) dup.push(seen.get(v), i); else seen.set(v, i); });
    return { wp, bad, dup: [...new Set(dup)] };
  }
  const edgeNameOfWing = (s) => C3.EDGE_NAMES[EDGE_WINGS.findIndex((pair) => pair.includes(s))];

  /** Check a painted state. Same shape as cube.js validate: { ok, messages, counts, blanks }. */
  function validate(f, colorNames = COLOR_NAMES) {
    if (N === 3) return C3.validate(f, colorNames);
    const counts = [0, 0, 0, 0, 0, 0];
    let blanks = 0;
    for (let i = 0; i < SIZE; i++) { if (f[i] > 5) blanks++; else counts[f[i]]++; }
    const messages = [];
    if (blanks) messages.push(`${blanks} sticker${blanks === 1 ? ' is' : 's are'} still blank.`);
    const over = [], under = [];
    counts.forEach((c, k) => { if (c > S) over.push(`${c - S} too many ${colorNames[k]}`); else if (c < S && !blanks) under.push(`${S - c} too few ${colorNames[k]}`); });
    if (over.length || under.length) messages.push(`Each colour needs exactly ${S} stickers: ${[...over, ...under].join(', ')}.`);
    if (messages.length) return { ok: false, messages, counts, blanks };
    const fr = frameFromDBL(f);
    if (!fr) { messages.push('Corner DBL (back, bottom, left): these three colours can\u2019t meet on one corner. Check them against your cube.'); return { ok: false, messages, counts, blanks }; }
    const fn = fr.f;
    const corners = readCorners(fn);
    const names = (list) => list.map((i) => C3.CORNER_NAMES[i]).join(', ');
    if (corners.bad.length) messages.push(`Corner${corners.bad.length > 1 ? 's' : ''} ${names(corners.bad)}: these three colours can\u2019t meet on one corner. Check them against your cube.`);
    if (corners.dup.length) messages.push(`Corners ${names(corners.dup)} are the same piece twice.`);
    if (N >= 4) {
      // Edge-pair checks read colour pairs, which only tell the wings of a 4×4 apart. Bigger cubes skip them
      // here; their solver finds any edge that cannot be paired and says so.
      const wings = N === 4 ? readWings(fn) : { bad: [], dup: [] };
      const enames = (list) => [...new Set(list.map(edgeNameOfWing))].join(', ');
      if (wings.bad.length) messages.push(`Edge${wings.bad.length > 1 ? 's' : ''} ${enames(wings.bad)}: those two colours can\u2019t share an edge. Check them against your cube.`);
      if (wings.dup.length) messages.push(`Edges ${enames(wings.dup)}: an edge piece appears twice. One is probably painted the wrong way round.`);
      const cc = [0, 0, 0, 0, 0, 0];
      for (const i of CENTRES) cc[f[i]]++;
      const k = (N - 2) * (N - 2);
      if (!messages.length && cc.some((v) => v !== k)) messages.push(`Each colour needs exactly ${k} centre stickers.`);
    }
    if (!messages.length && corners.co.reduce((a, b) => a + b, 0) % 3) messages.push('One corner is twisted in place. Re-check the corner colours; on a real cube, twist one corner back.');
    return { ok: messages.length === 0, messages, counts, blanks };
  }

  // ---- whole-cube orientations ----
  const ROTATIONS = [];
  {
    const id = new Uint16Array(SIZE).map((_, i) => i);
    const seen = new Set([id.join()]);
    ROTATIONS.push({ moves: [], dest: id });
    for (let i = 0; i < ROTATIONS.length; i++) {
      for (const g of ['x', 'y', 'z', "x'", "y'", "z'"]) {
        const dest = compose(ROTATIONS[i].dest, MOVES[g].dest), k = dest.join();
        if (!seen.has(k)) { seen.add(k); ROTATIONS.push({ moves: simplify([...ROTATIONS[i].moves, g]), dest }); }
      }
    }
  }

  // ---- words for the move readout ----
  const FACE_WORD = { U: 'Top', D: 'Bottom', R: 'Right', L: 'Left', F: 'Front', B: 'Back' };
  const SIDE_WORD = { U: 'top', D: 'bottom', R: 'right', L: 'left', F: 'front', B: 'back' };
  const SPECIAL = {
    M: ['Middle slice', 'front goes down', 'front goes up'], E: ['Equator slice', 'front goes right', 'front goes left'], S: ['Standing slice', 'top goes right', 'top goes left'],
    x: ['Tip the whole cube back, like R', 'Tip the whole cube forward, like L', 'Flip the whole cube over, front to back'],
    y: ['Spin the whole cube, front goes left', 'Spin the whole cube, front goes right', 'Spin the whole cube half way round'],
    z: ['Roll the whole cube clockwise', 'Roll the whole cube counter-clockwise', 'Roll the whole cube upside down'],
  };
  function describe(name) {
    const m = MOVES[name];
    if (!m) return '';
    const way = m.amount === 1 ? 'clockwise' : m.amount === 3 ? 'counter-clockwise' : 'half turn';
    const b = m.base;
    if ('xyz'.includes(b)) return SPECIAL[b][m.amount === 1 ? 0 : m.amount === 3 ? 1 : 2];
    if ('MES'.includes(b)) {
      const [label, cw, ccw] = SPECIAL[b];
      return `${N >= 4 ? 'Both ' + label.toLowerCase().replace(' slice', ' slices') : label}, ${m.amount === 2 ? 'half turn' : m.amount === 1 ? cw : ccw}`;
    }
    const X = b.replace(/[23w]/g, '').toUpperCase();
    if (/^[URFDLB]$/.test(b)) return `${FACE_WORD[X]} face, ${way}`;
    if (/^[urfdlb]$/.test(b) || /^[URFDLB]w$/.test(b)) return `${FACE_WORD[X]} two layers, ${way}`;
    if (/^2/.test(b)) return `Second layer from the ${SIDE_WORD[X]}, ${way}`;
    if (/^3/.test(b)) return `${FACE_WORD[X]} three layers, ${way}`;
    return way;
  }

  for (const m of Object.values(MOVES)) m.words = describe(m.name);

  return {
    N, S, SIZE, FACES, FACELETS, MOVES, BASE_NAMES, ROTATIONS, CORNER_FACELETS, CENTRES, WINGS, EDGE_WINGS,
    faceletAt, faceletAtView, turnName, compose, solvedState, apply, applyAll, equal, isSolved,
    parseAlg, invertMove, invert, simplify, countMoves, randomScramble, randomState, validate, describe,
    isFixedCentre, frameFromDBL, readCorners, readWings,
  };
}
