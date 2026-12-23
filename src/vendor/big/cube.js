// Pure cube model: no DOM, no three.js. Shared by the renderer, the solver process and the tests.
//
// Axes: x → right (R), y → up (U), z → toward the viewer (F).
// A cube of size n has cubie coordinates 2i-(n-1) on each axis (integers, step 2).
// Every cubie keeps its home position and an integer rotation matrix; its place now is m·home.

import { SHAPES } from './shapes.js';

export const FACES = ['U', 'R', 'F', 'D', 'L', 'B'];
export const NORMALS = {
  U: [0, 1, 0], R: [1, 0, 0], F: [0, 0, 1],
  D: [0, -1, 0], L: [-1, 0, 0], B: [0, 0, -1],
};
export const DEFAULT_COLORS = { U: 'W', R: 'R', F: 'G', D: 'Y', L: 'O', B: 'B' };
// Mirror cube: thickness of the low, middle and high layer along x, y and z.
export const MIRROR_LAYERS = [[13, 19, 25], [29, 19, 9], [21, 19, 17]];

// Quarter turn in the positive (right-hand) sense about each axis, row-major.
export const QUARTER = [
  [1, 0, 0, 0, 0, -1, 0, 1, 0],
  [0, 0, 1, 0, 1, 0, -1, 0, 0],
  [0, -1, 0, 1, 0, 0, 0, 0, 1],
];
export const IDENTITY = [1, 0, 0, 0, 1, 0, 0, 0, 1];

export function mul(a, b) {
  const r = new Array(9);
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 3; j++)
      r[i * 3 + j] = a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j];
  return r;
}
export function rot(m, v) {
  return [
    m[0] * v[0] + m[1] * v[1] + m[2] * v[2],
    m[3] * v[0] + m[4] * v[1] + m[5] * v[2],
    m[6] * v[0] + m[7] * v[1] + m[8] * v[2],
  ];
}
function faceOf(n) {
  for (const f of FACES) {
    const v = NORMALS[f];
    if (v[0] === n[0] && v[1] === n[1] && v[2] === n[2]) return f;
  }
  throw new Error('not a face normal');
}

// Where the cell (row, col) of a face sits, in the usual reading order of each face
// (U seen from above with F below it, D seen from below with F above it, the rest with U on top).
export function faceCell(face, r, c, n) {
  const k = n - 1;
  const a = 2 * c - k, b = 2 * r - k;
  switch (face) {
    case 'U': return [a, k, b];
    case 'D': return [a, -k, -b];
    case 'F': return [a, -b, k];
    case 'B': return [-a, -b, -k];
    case 'R': return [k, -b, -a];
    case 'L': return [-k, -b, a];
  }
  throw new Error('unknown face ' + face);
}

const FACE_AXIS = { R: [0, 1], L: [0, -1], U: [1, 1], D: [1, -1], F: [2, 1], B: [2, -1] };
const SLICE = { M: 'L', E: 'D', S: 'F' };
const WHOLE = { x: 'R', y: 'U', z: 'F' };

// SiGN notation: R, R', R2, Rw (two outer layers), 3Rw (three outer layers), 2R (second layer alone),
// M E S (middle layer, odd sizes), x y z (whole cube).
// Returns { axis, layers: [coordinate…], turns: 1..3 positive quarter turns about the axis }.
export function parseMove(text, n) {
  const m = /^(\d*)([URFDLBMESxyz])(w?)(2'|'2|2|')?$/.exec(text.trim());
  if (!m) throw new Error('Bad move: ' + text);
  const [, num, letter, wide, suffix] = m;
  const q = !suffix ? 1 : suffix === "'" ? 3 : 2;
  const k = n - 1;
  let face = letter, layers;
  if (WHOLE[letter]) {
    if (num || wide) throw new Error('Bad move: ' + text);
    face = WHOLE[letter];
    layers = [];
    for (let v = -k; v <= k; v += 2) layers.push(v);
  } else if (SLICE[letter]) {
    if (num || wide || n % 2 === 0) throw new Error('Bad move: ' + text);
    face = SLICE[letter];
    layers = [0];
  } else {
    const depth = num ? parseInt(num, 10) : wide ? 2 : 1;
    if (depth < 1 || depth > n) throw new Error('Bad move: ' + text);
    const s = FACE_AXIS[face][1];
    layers = [];
    for (let d = wide ? 1 : depth; d <= depth; d++) layers.push(s * (k - 2 * (d - 1)));
  }
  const [axis, sign] = FACE_AXIS[face];
  // Clockwise seen from outside is a negative turn about the outward normal.
  const turns = (((-sign * q) % 4) + 4) % 4;
  return { axis, layers, turns };
}

export function invertMove(text) {
  const t = text.trim();
  if (/2'?$|'2$/.test(t)) return t.replace(/'/, '');
  return t.endsWith("'") ? t.slice(0, -1) : t + "'";
}

// Joins turns of the same layer that follow each other: U U → U2, R R' → nothing.
export function mergeTurns(moves) {
  const amount = (m) => (/2'?$|'2$/.test(m) ? 2 : m.endsWith("'") ? 3 : 1);
  const layer = (m) => m.replace(/2'?$|'2$|'$/, '');
  const out = [];
  for (const m of moves) {
    const last = out[out.length - 1];
    if (last === undefined || layer(last) !== layer(m)) { out.push(m); continue; }
    const sum = (amount(last) + amount(m)) % 4;
    out.pop();
    if (sum) out.push(layer(m) + ['', '', '2', "'"][sum]);
  }
  return out;
}

export function parseMoves(text) {
  return text.trim().split(/\s+/).filter(Boolean);
}

export class Cube {
  // kind: 'nxn', 'mirror' (a 3x3 whose pieces differ by shape, not colour)
  // or 'void' (a 3x3 with no centre pieces to see; they are still followed here). Any other kind
  // is a puzzle whose every piece shows which way it is turned (a shape from shapes.js, or 'super',
  // a cube with marked centres): solved means all pieces stand the same way.
  constructor(n = 3, kind = 'nxn') {
    this.n = n;
    this.kind = kind;
    if (kind === 'mirror') this.layers = MIRROR_LAYERS.map((l) => l.slice());
    this.cubies = [];
    const k = n - 1;
    for (let x = -k; x <= k; x += 2)
      for (let y = -k; y <= k; y += 2)
        for (let z = -k; z <= k; z += 2) {
          const home = [x, y, z];
          const stickers = [];
          for (const f of FACES) {
            const v = NORMALS[f];
            if (home[0] * v[0] + home[1] * v[1] + home[2] * v[2] === k)
              stickers.push({ normal: v, face: f, color: DEFAULT_COLORS[f] });
          }
          if (stickers.length) this.cubies.push({ home, m: IDENTITY.slice(), stickers });
        }
  }

  position(cubie) {
    return rot(cubie.m, cubie.home);
  }

  // Cubies a parsed move takes with it.
  affected(move) {
    return this.cubies.filter((c) => move.layers.includes(this.position(c)[move.axis]));
  }

  applyParsed(move) {
    let r = IDENTITY;
    for (let i = 0; i < move.turns; i++) r = mul(QUARTER[move.axis], r);
    for (const c of this.affected(move)) c.m = mul(r, c.m);
  }

  apply(text) {
    for (const t of parseMoves(text)) this.applyParsed(parseMove(t, this.n));
    return this;
  }

  // 6·n² values in the order U R F D L B, each face read row by row.
  // key 'color' gives what is painted, key 'face' gives the home face of each sticker.
  facelets(key = 'color') {
    const at = new Map();
    for (const c of this.cubies) {
      const p = this.position(c);
      for (const s of c.stickers) at.set(p.join(',') + faceOf(rot(c.m, s.normal)), s[key]);
    }
    const out = [];
    for (const f of FACES)
      for (let r = 0; r < this.n; r++)
        for (let c = 0; c < this.n; c++) out.push(at.get(faceCell(f, r, c, this.n).join(',') + f));
    return out;
  }

  // Puts every cubie back home and paints the stickers from a facelet list.
  setFacelets(list) {
    const n = this.n;
    if (list.length !== 6 * n * n) throw new Error('Expected ' + 6 * n * n + ' facelets');
    const at = new Map();
    let i = 0;
    for (const f of FACES)
      for (let r = 0; r < n; r++)
        for (let c = 0; c < n; c++) at.set(faceCell(f, r, c, n).join(',') + f, list[i++]);
    for (const c of this.cubies) {
      c.m = IDENTITY.slice();
      for (const s of c.stickers) s.color = at.get(c.home.join(',') + s.face);
    }
    return this;
  }

  // 3x3 only: puts the pieces where a list of home faces says they are. The list has, for each of
  // the 54 facelets, the home face of the sticker standing there (what facelets('face') gives).
  // The middle pieces may stand turned as a whole. Throws when the list is not made of real pieces.
  setHomes(list) {
    if (this.n !== 3 || list.length !== 54) throw new Error('Expected 54 home faces');
    const at = new Map();
    let i = 0;
    for (const f of FACES)
      for (let r = 0; r < 3; r++)
        for (let c = 0; c < 3; c++) at.set(faceCell(f, r, c, 3).join(',') + f, list[i++]);
    const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    // The turn that takes each home normal to the normal it faces now.
    const turn = (pairs) => {
      const m = new Array(9).fill(0);
      for (const [to, from] of pairs) {
        if (!from) throw new Error('Not a face: ' + list.join(''));
        for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) m[a * 3 + b] += to[a] * from[b];
      }
      const det = m[0] * (m[4] * m[8] - m[5] * m[7]) - m[1] * (m[3] * m[8] - m[5] * m[6]) + m[2] * (m[3] * m[7] - m[4] * m[6]);
      const whole = [0, 1, 2].every((a) => [0, 1, 2].filter((b) => Math.abs(m[a * 3 + b]) === 1).length === 1 && [0, 1, 2].filter((b) => m[a * 3 + b] !== 0).length === 1);
      if (det !== 1 || !whole) throw new Error('Not a piece');
      return m;
    };
    const core = turn(['R', 'U', 'F'].map((f) => [NORMALS[f], NORMALS[at.get(NORMALS[f].map((v) => v * 2).join(',') + f)]]));
    const placed = new Map();
    for (const slot of this.cubies.map((c) => c.home)) {
      const faces = FACES.filter((f) => slot[0] * NORMALS[f][0] + slot[1] * NORMALS[f][1] + slot[2] * NORMALS[f][2] === 2);
      let m = core;
      if (faces.length > 1) {
        const pairs = faces.map((f) => [NORMALS[f], NORMALS[at.get(slot.join(',') + f)]]);
        if (pairs.some((pair) => !pair[1])) throw new Error('Not a face');
        if (pairs.length === 2) pairs.push([cross(pairs[0][0], pairs[1][0]), cross(pairs[0][1], pairs[1][1])]);
        m = turn(pairs);
      }
      const home = [0, 1, 2].map((b) => m[b] * slot[0] + m[3 + b] * slot[1] + m[6 + b] * slot[2]);
      const cubie = this.cubies.find((c) => c.home[0] === home[0] && c.home[1] === home[1] && c.home[2] === home[2]);
      if (!cubie || placed.has(cubie)) throw new Error('A piece is there twice');
      placed.set(cubie, m);
    }
    for (const [cubie, m] of placed) cubie.m = m.slice();
    return this;
  }

  reset() {
    for (const c of this.cubies) {
      c.m = IDENTITY.slice();
      for (const s of c.stickers) s.color = DEFAULT_COLORS[s.face];
    }
    return this;
  }

  isSolved() {
    // A mirror cube of another size (shapes.js, metal): its pieces differ by size alone, so those of
    // one kind on a face may stand in each other's places, as on a plain cube. Not so on a ghost
    // cube (exact), where no two pieces are alike.
    const metal = !!SHAPES[this.kind] && !!SHAPES[this.kind].metal && !SHAPES[this.kind].exact;
    if (!metal && !['nxn', 'mirror', 'void'].includes(this.kind)) {
      const first = this.cubies[0].m;
      return this.cubies.every((c) => c.m.every((v, i) => v === first[i]));
    }
    const f = this.facelets(this.kind === 'mirror' || metal ? 'face' : 'color');
    const a = this.n * this.n;
    for (let i = 0; i < f.length; i++) {
      if (this.kind === 'void' && i % a === 4) continue;
      if (f[i] !== f[i - (i % a)]) return false;
    }
    return true;
  }
}

// Random face turns; bigger cubes also get inner and wide turns. No face twice in a row.
export function scramble(n, length, random = Math.random) {
  const count = length || (n === 2 ? 11 : n === 3 ? 22 : n * 12);
  const suffixes = ['', "'", '2'];
  const out = [];
  let last = '';
  while (out.length < count) {
    const face = FACES[Math.floor(random() * 6)];
    if (face === last) continue;
    last = face;
    let prefix = '';
    const half = Math.floor(n / 2);
    if (n > 3 && half > 1) {
      const depth = 1 + Math.floor(random() * half);
      if (depth > 1) prefix = random() < 0.5 ? depth + face + 'w' : depth + face;
    }
    out.push((prefix || face) + suffixes[Math.floor(random() * 3)]);
  }
  return out;
}
