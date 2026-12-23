// Puzzles that are a 2x2, a 3x3, a 4x4 or a 5x5 inside another solid: the layers turn exactly as in a cube,
// only the outside is cut to a different shape. A shape is the solid (planes n·p ≤ d, each with a
// colour) and how far from the middle the cuts between the layers lie on each axis (a 4x4 has one
// more cut, through the middle; a 5x5 has a second cut on each side, `wide` from the middle). One
// cubie is one unit.
// The proportions are drawn here by eye, not measured from the toys.

const H = Math.SQRT1_2, T = 1 / Math.sqrt(3);
const plane = (n, d, color) => ({ n, d, color });
// Its point, not a face, is turned to where the camera stands.
const tetra = (d, colors) => [[-1, -1, -1], [-1, 1, 1], [1, -1, 1], [1, 1, -1]]
  .map((v, i) => plane(v.map((x) => x * T), d * T, colors[i]));
const octa = (d, colors) => [[1, 1, 1], [1, 1, -1], [1, -1, 1], [1, -1, -1], [-1, 1, 1], [-1, 1, -1], [-1, -1, 1], [-1, -1, -1]]
  .map((v, i) => plane(v.map((x) => x * T), d * T, colors[i]));
// Box from lo to hi on each axis.
const box = (lo, hi, colors) => [0, 1, 2].flatMap((a) => {
  const e = [0, 0, 0];
  e[a] = 1;
  return [plane(e, hi[a], colors[a * 2]), plane(e.map((v) => -v), -lo[a], colors[a * 2 + 1])];
});
// A cube stood on its corner: turned 60° about the diagonal (1, 1, 1).
const TILT = [[2 / 3, 2 / 3, -1 / 3], [-1 / 3, 2 / 3, 2 / 3], [2 / 3, -1 / 3, 2 / 3]];
// A cube turned 45° about the up axis.
const FISHER = [plane([0, 1, 0], 1.5, 'W'), plane([0, -1, 0], 1.5, 'Y'), plane([H, 0, H], 1.5, 'G'),
  plane([H, 0, -H], 1.5, 'R'), plane([-H, 0, -H], 1.5, 'B'), plane([-H, 0, H], 1.5, 'O')];
// A cube turned about the up axis just far enough for each upright cut of a 3x3 (0.5 from the middle)
// to leave through one of its four upright edges: cos a − sin a = 1/3, about 31°.
const WIND = Math.acos(1 / (3 * Math.SQRT2)) - Math.PI / 4;
const WC = Math.cos(WIND), WS = Math.sin(WIND);
const WINDMILL = [plane([0, 1, 0], 1.5, 'W'), plane([0, -1, 0], 1.5, 'Y'), plane([WS, 0, WC], 1.5, 'G'),
  plane([WC, 0, -WS], 1.5, 'R'), plane([-WS, 0, -WC], 1.5, 'B'), plane([-WC, 0, WS], 1.5, 'O')];
// v turned by `angle` about the up axis (anticlockwise seen from above).
export const spin = (v, angle) => {
  const c = Math.cos(angle), s = Math.sin(angle);
  return [v[0] * c + v[2] * s, v[1], v[2] * c - v[0] * s];
};
// A cube off the middle of the 3x3 inside it and turned about the up axis.
const GHOST = box([-1.72, -1.39, -1.41], [1.28, 1.61, 1.59], 'MMMMMM').map((p) => plane(spin(p.n, 0.24), p.d, p.color));
// A regular dodecahedron standing so that each of a 2x2's three cuts halves four of its faces: the
// first six faces, then the face opposite each in the same order.
const PHI = (1 + Math.sqrt(5)) / 2;
const DODECA = [[1, PHI, 0], [0, 1, PHI], [PHI, 0, 1], [PHI, 0, -1], [0, 1, -PHI], [-1, PHI, 0]];
const dodeca = (d, colors) => [...DODECA, ...DODECA.map((v) => v.map((x) => -x))]
  .map((v, i) => plane(v.map((x) => x / Math.hypot(1, PHI)), d, colors[i]));

export const SHAPES = {
  fisher: {
    // One cut for all three axes, as on every 3x3: a turn carries one axis's layers onto another's, so
    // cuts that differed let a turned piece reach across the next turn's cut, into its neighbours.
    // 1.5 / (1 + √2) makes the sides' middle row and column as wide as each other.
    label: 'Fisher', n: 3, cuts: [0.62, 0.62, 0.62], size: 3.1, planes: FISHER,
  },
  // The same solid on a 4x4. Its cut through the middle meets each side at a corner, so a side shows
  // three columns; 0.72 makes them, and the rows, about as wide as each other.
  fisher4: { label: 'Fisher 4x4', n: 4, cuts: [0.72, 0.72, 0.72], size: 3.1, planes: FISHER },
  // The layers are as thick as a plain 3x3's; a side shows two columns, a narrow and a wide one, and
  // no upright edge of the solid is cut: a corner of the 3x3 shows two colours, an edge of its middle
  // layer one.
  windmill: { label: 'Windmill', n: 3, cuts: [0.5, 0.5, 0.5], size: 3.1, planes: WINDMILL },
  axis: {
    label: 'Axis', n: 3, cuts: [0.5, 0.5, 0.5], size: 3.1,
    planes: TILT.flatMap((v, i) => [plane(v, 1.5, 'RWG'[i]), plane(v.map((x) => -x), 1.5, 'OYB'[i])]),
  },
  // marks: the 3D draws an arrow on the centres and on the one-coloured triangles, whose turn in place
  // the colours alone do not show (view3d.js).
  morphix: { label: 'Mastermorphix', n: 3, cuts: [0.5, 0.5, 0.5], size: 4.5, marks: true, planes: tetra(2.3, 'RGBY') },
  octa: { label: 'Oktahedron', n: 3, cuts: [0.5, 0.5, 0.5], size: 2.9, marks: true, planes: octa(2.3, 'WRGOBYPK') },
  barrel: {
    label: 'Fıçı', n: 3, cuts: [0.5, 0.5, 0.5], size: 3,
    planes: [...box([-1.5, -1.5, -1.5], [1.5, 1.5, 1.5], 'ROWYGB'),
      plane([H, 0, H], Math.SQRT2, 'P'), plane([H, 0, -H], Math.SQRT2, 'K'),
      plane([-H, 0, -H], Math.SQRT2, 'C'), plane([-H, 0, H], Math.SQRT2, 'L')],
  },
  pyramorphix: { label: 'Pyramorphix', n: 2, cuts: [0, 0, 0], size: 3, marks: true, planes: tetra(1.5, 'RGBY') },
  mirror2: {
    label: 'Mirror 2x2', n: 2, cuts: [0, 0, 0], size: 2.7, metal: true, offset: [-0.25, 0.3, -0.1],
    planes: box([-0.75, -1.3, -0.9], [1.25, 0.7, 1.1], 'MMMMMM'),
  },
  // The bigger mirror cubes: the cuts lie as on a plain cube, the box round them is pushed aside, so
  // the six outer layers are each of another thickness and every kind of piece has a size of its own.
  mirror4: {
    label: 'Mirror 4x4', n: 4, cuts: [1, 1, 1], size: 4.6, metal: true, offset: [-0.3, 0.25, -0.15],
    planes: box([-1.7, -2.25, -1.85], [2.3, 1.75, 2.15], 'MMMMMM'),
  },
  mirror5: {
    label: 'Mirror 5x5', n: 5, cuts: [0.5, 0.5, 0.5], wide: 1.5, size: 5.6, metal: true, offset: [-0.3, 0.25, -0.15],
    planes: box([-2.2, -2.75, -2.35], [2.8, 2.25, 2.65], 'MMMMMM'),
  },
  // Ghost cube: one colour, and no two pieces alike. A cube that stands turned and off the middle of
  // a 3x3. Whole, its bottom and top layers are cut at other angles than the middle one: they must be
  // turned a little (twist: each layer from the bottom up, about the up axis) before any other layer
  // turns, and the pieces are kept here as they stand then. exact: every piece has one place only
  // (in a mirror cube of another size like pieces may swap).
  ghost: {
    label: 'Ghost 3x3', n: 3, cuts: [0.5, 0.5, 0.5], size: 3.5, metal: true, silver: true, exact: true, twist: [-0.36, 0, 0.29],
    offset: [0.19, -0.11, -0.14], planes: GHOST,
  },
  // Twelve colours; every piece shows half of three faces.
  dodeca2: { label: 'Dodekahedron 2x2', n: 2, cuts: [0, 0, 0], size: 3.4, planes: dodeca(1.6, 'WRGPYBEOLKNC') },
};

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const scale = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => scale(a, 1 / (Math.hypot(a[0], a[1], a[2]) || 1));

// How far the layer of a piece is turned about the up axis against the whole solid (a ghost cube).
export const twistOf = (shape, home) => (shape.twist ? shape.twist[(home[1] + shape.n - 1) / 2] : 0);

// The one point three planes share, or null when two of them are parallel.
function corner(p, q, r) {
  const qr = cross(q.n, r.n);
  const det = dot(p.n, qr);
  if (Math.abs(det) < 1e-9) return null;
  return scale(add(add(scale(qr, p.d), scale(cross(r.n, p.n), q.d)), scale(cross(p.n, q.n), r.d)), 1 / det);
}

// Flat faces of the piece whose home is `home` (cubie coordinates as in Cube):
// [{ normal, color, points }] — color is null on a cut between layers, points run anticlockwise seen
// from outside. Empty when the solid leaves nothing of that piece.
export function pieceFaces(shape, home) {
  const turned = twistOf(shape, home);
  const planes = shape.planes.map((p) => ({ n: turned ? spin(p.n, turned) : p.n, d: p.d, color: p.color }));
  for (let a = 0; a < 3; a++) {
    const e = [0, 0, 0];
    e[a] = 1;
    const back = e.map((v) => -v);
    // The cuts on this axis from low to high, and the layer the piece is in (0: the lowest).
    const c = shape.cuts[a];
    const cuts = shape.n === 2 ? [0] : shape.n === 3 ? [-c, c] : shape.n === 4 ? [-c, 0, c] : [-shape.wide, -c, c, shape.wide];
    const layer = (home[a] + shape.n - 1) / 2;
    if (layer > 0) planes.push({ n: back, d: -cuts[layer - 1], color: null });
    if (layer < cuts.length) planes.push({ n: e, d: cuts[layer], color: null });
  }
  return cell(planes);
}

// The solid that lies inside every one of the planes ({ n, d, color }: n·p ≤ d), as its flat faces.
// Empty when the planes leave nothing with a volume.
export function cell(planes) {
  const points = [];
  for (let i = 0; i < planes.length; i++)
    for (let j = i + 1; j < planes.length; j++)
      for (let k = j + 1; k < planes.length; k++) {
        const p = corner(planes[i], planes[j], planes[k]);
        if (!p || planes.some((pl) => dot(pl.n, p) > pl.d + 1e-7)) continue;
        if (!points.some((q) => Math.hypot(...sub(p, q)) < 1e-6)) points.push(p);
      }
  const faces = [];
  for (const pl of planes) {
    const on = points.filter((p) => Math.abs(dot(pl.n, p) - pl.d) < 1e-6);
    if (on.length < 3) continue;
    const middle = scale(on.reduce(add), 1 / on.length);
    const u = unit(cross(pl.n, Math.abs(pl.n[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]));
    const v = cross(pl.n, u);
    const angle = (p) => Math.atan2(dot(sub(p, middle), v), dot(sub(p, middle), u));
    on.sort((p, q) => angle(p) - angle(q));
    let area = 0;
    for (let i = 1; i < on.length - 1; i++) area += dot(cross(sub(on[i], on[0]), sub(on[i + 1], on[0])), pl.n) / 2;
    if (area < 1e-4) continue;
    faces.push({ normal: pl.n, color: pl.color, points: on });
  }
  return faces.length >= 4 ? faces : [];
}

// The same polygon drawn `margin` inside its own edges (a sticker on a face); null when the face is
// too small to hold one.
export function inset(points, normal, margin) {
  const k = points.length;
  for (let m = margin; m > margin / 5; m *= 0.6) {
    const lines = points.map((p, i) => {
      const dir = unit(sub(points[(i + 1) % k], p));
      return { point: add(p, scale(cross(normal, dir), m)), dir };
    });
    const out = lines.map((line, i) => {
      const prev = lines[(i + k - 1) % k];
      const den = dot(cross(prev.dir, line.dir), normal);
      if (Math.abs(den) < 1e-9) return line.point;
      return add(prev.point, scale(prev.dir, dot(cross(sub(line.point, prev.point), line.dir), normal) / den));
    });
    if (out.every((p, i) => dot(sub(out[(i + 1) % k], p), lines[i].dir) > 0.03)) return out;
  }
  return null;
}
