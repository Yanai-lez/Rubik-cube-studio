// diagrams.js — small SVG pictures of cube states: unfolded map, top view, and a three-face view.
// Fills come from CSS classes (.s0-.s5 colours, .s6 blank, .sd greyed) so themes apply.

import { FACELETS } from './cube.js';

const cls = (f, mask, i) => (mask && mask[i] ? 'sd' : 's' + (f[i] > 5 ? 6 : f[i]));

// Unfolded map: U above F; L F R B in a row; D below F. Any size: each face is drawn the same size.
const NET_ORIGIN = [[3, 0], [6, 3], [3, 3], [3, 6], [0, 3], [9, 3]];
export function netSVG({ n = 3, label = 'Unfolded cube map' } = {}) {
  if (n === 224) return towerNet(label);
  if (n === 220) return duoNet(label);
  if (n === 221) return pyraminxNet(label);
  const c = 30 / n, g = 3 / n, rx = (1.8 * 3) / n;
  let s = `<svg class="net" data-n="${n}" viewBox="-1 -1 ${12 * 10 + 2 + 3} ${9 * 10 + 2 + 2}" role="img" aria-label="${label}">`;
  for (let k = 0; k < 6; k++) {
    const ox = NET_ORIGIN[k][0] * 10 + NET_ORIGIN[k][0] / 3, oy = NET_ORIGIN[k][1] * 10 + NET_ORIGIN[k][1] / 3;
    for (let i = 0; i < n * n; i++) {
      const x = ox + (i % n) * c, y = oy + ((i / n) | 0) * c, ctr = n === 3 && i === 4;
      s += `<rect class="s6${ctr ? ' ctr' : ''}"${ctr ? ' data-ctr="1"' : ''} data-i="${k * n * n + i}" x="${(x + g / 2).toFixed(3)}" y="${(y + g / 2).toFixed(3)}" width="${(c - g).toFixed(3)}" height="${(c - g).toFixed(3)}" rx="${rx.toFixed(2)}"/>`;
    }
  }
  return s + '</svg>';
}
// The 2×2×4: two 2×2 ends and four tall sides (2 wide, 4 high), in URFDLB order like the facelets.
function towerNet(label) {
  const faces = [[20, 0, 2, 2], [40, 20, 2, 4], [20, 20, 2, 4], [20, 60, 2, 2], [0, 20, 2, 4], [60, 20, 2, 4]];
  let s = `<svg class="net" data-n="224" viewBox="-1 -1 82 82" role="img" aria-label="${label}">`, i = 0;
  for (const [x, y, cols, rows] of faces) {
    for (let k = 0; k < cols * rows; k++, i++) s += `<rect class="s6" data-i="${i}" x="${x + (k % cols) * 9.6 + 0.4}" y="${y + ((k / cols) | 0) * 9.6 + 0.4}" width="8.8" height="8.8" rx="1.6"/>`;
  }
  return s + '</svg>';
}
// The Pyramorphix: a 2x2 grid of big triangles (faces F R / L D). Each face is tiled
// like the real puzzle: segments joining the edge midpoints split it into 4 congruent
// triangles — a corner triangle at each vertex and the inverted central triangle.
// data-i follows the model order: per face the 3 corners counter-clockwise from
// outside, then the centre. Drawn counter-clockwise here means top -> bottom-left ->
// bottom-right.
function duoNet(label) {
  const faces = ['F', 'R', 'L', 'D'];
  let s = `<svg class="net duo-net" data-n="220" viewBox="-1 -1 88 80" role="img" aria-label="${label}">`;
  faces.forEach((name, f) => {
    const ox = (f % 2) * 44, oy = ((f / 2) | 0) * 40;
    const v = [[ox + 20, oy + 2], [ox + 2, oy + 36], [ox + 38, oy + 36]]; // CCW: top, BL, BR
    const mid = (a, b) => [(v[a][0] + v[b][0]) / 2, (v[a][1] + v[b][1]) / 2];
    const m = [mid(0, 1), mid(1, 2), mid(2, 0)]; // edge midpoints
    const polys = [
      [v[0], m[0], m[2]],
      [v[1], m[1], m[0]],
      [v[2], m[2], m[1]],
      [m[0], m[1], m[2]], // central inverted triangle
    ];
    polys.forEach((poly, k) => {
      const c = [0, 1].map((a) => poly.reduce((t, q) => t + q[a], 0) / poly.length);
      const pts = poly.map(([x, y]) => `${(c[0] + (x - c[0]) * 0.94).toFixed(2)},${(c[1] + (y - c[1]) * 0.94).toFixed(2)}`).join(' ');
      s += `<polygon class="s6" data-i="${f * 4 + k}" points="${pts}"/>`;
    });
    s += `<text class="duo-net-label" x="${ox + 1}" y="${oy + 8}">${name}</text>`;
  });
  return s + '</svg>';
}
// The Pyraminx: same 2x2 grid of faces, each divided into 9 small triangles
// (tips at the corners, axial triangles inside them, edge triangles along
// the sides) in the model's facelet order.
function pyraminxNet(label) {
  const faces = ['F', 'R', 'L', 'D'];
  let s = `<svg class="net duo-net" data-n="221" viewBox="-1 -1 88 80" role="img" aria-label="${label}">`;
  faces.forEach((name, f) => {
    const ox = (f % 2) * 44, oy = ((f / 2) | 0) * 40;
    const v = [[ox + 20, oy + 2], [ox + 2, oy + 36], [ox + 38, oy + 36]];
    const fc = [0, 1].map((a) => (v[0][a] + v[1][a] + v[2][a]) / 3);
    const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    const polys = [
      ...v.map((q, k) => [q, lerp(q, v[(k + 1) % 3], 1 / 3), lerp(q, v[(k + 2) % 3], 1 / 3)]),
      ...v.map((q, k) => [lerp(q, v[(k + 1) % 3], 1 / 3), lerp(q, v[(k + 2) % 3], 1 / 3), fc]),
      ...v.map((q, k) => [lerp(q, v[(k + 1) % 3], 1 / 3), lerp(q, v[(k + 1) % 3], 2 / 3), fc]),
    ];
    polys.forEach((poly, k) => {
      const c = [0, 1].map((a) => poly.reduce((t, q) => t + q[a], 0) / poly.length);
      const pts = poly.map(([x, y]) => `${(c[0] + (x - c[0]) * 0.92).toFixed(2)},${(c[1] + (y - c[1]) * 0.92).toFixed(2)}`).join(' ');
      s += `<polygon class="s6" data-i="${f * 9 + k}" points="${pts}"/>`;
    });
    s += `<text class="duo-net-label" x="${ox + 1}" y="${oy + 8}">${name}</text>`;
  });
  return s + '</svg>';
}
export function paintNet(svg, f, mask) {
  const rects = svg.querySelectorAll('[data-i]');
  if (rects.length !== f.length) return;
  for (const r of rects) {
    const i = +r.dataset.i;
    r.setAttribute('class', cls(f, mask, i) + (r.dataset.ctr ? ' ctr' : ''));
  }
}

// Top view with the side stickers of the top layer folded out. F is at the bottom.
const SIDE = { top: [47, 46, 45], right: [11, 10, 9], bottom: [18, 19, 20], left: [36, 37, 38] };
let uid = 0;
/** mode 'oll': only the top colour is lit. 'eo': edges only. 'pll': true colours plus arrows. */
export function topSVG(f, { mode = 'oll', arrows = [] } = {}) {
  const u = f[4], o = 16, c = 23, t = 7;
  const lit = (i, corner) => (mode === 'pll' ? 's' + f[i] : f[i] === u && !(mode === 'eo' && corner) ? 's' + u : 'sd');
  let s = '<svg class="dia" viewBox="0 0 101 101" role="img">';
  s += `<rect class="dia-body" x="${o - 2.5}" y="${o - 2.5}" width="${3 * c + 5}" height="${3 * c + 5}" rx="6"/>`;
  for (let i = 0; i < 9; i++) {
    const corner = i !== 4 && i % 2 === 0;
    const x = o + (i % 3) * c, y = o + ((i / 3) | 0) * c;
    s += `<rect class="${mode === 'eo' && corner ? 'sd faint' : lit(i, corner)}" x="${x + 1.5}" y="${y + 1.5}" width="${c - 3}" height="${c - 3}" rx="3.5"/>`;
  }
  const strip = (idx, k, side) => {
    const corner = k !== 1, klass = mode === 'pll' ? 's' + f[idx] : f[idx] === u && !(mode === 'eo' && corner) ? 's' + u : null;
    if (!klass) return '';
    const a = o + k * c + 3, len = c - 6;
    if (side === 'top') return `<rect class="${klass}" x="${a}" y="${o - 3 - t}" width="${len}" height="${t - 1}" rx="2"/>`;
    if (side === 'bottom') return `<rect class="${klass}" x="${a}" y="${o + 3 * c + 4}" width="${len}" height="${t - 1}" rx="2"/>`;
    if (side === 'left') return `<rect class="${klass}" x="${o - 3 - t}" y="${a}" width="${t - 1}" height="${len}" rx="2"/>`;
    return `<rect class="${klass}" x="${o + 3 * c + 4}" y="${a}" width="${t - 1}" height="${len}" rx="2"/>`;
  };
  for (const side of Object.keys(SIDE)) SIDE[side].forEach((idx, k) => { s += strip(idx, k, side); });
  if (arrows.length) {
    const id = 'ah' + (++uid);
    s += `<defs><marker id="${id}" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="4.2" markerHeight="4.2" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" class="dia-arrowhead"/></marker></defs>`;
    const ctr = (i) => [o + (i % 3) * c + c / 2, o + ((i / 3) | 0) * c + c / 2];
    const done = new Set();
    for (const [a, b] of arrows) {
      if (done.has(a + ':' + b)) continue;
      const two = arrows.some(([x, y]) => x === b && y === a);
      if (two) done.add(b + ':' + a);
      const [x1, y1] = ctr(a), [x2, y2] = ctr(b), dx = x2 - x1, dy = y2 - y1, L = Math.hypot(dx, dy), m = 6;
      s += `<line class="dia-arrow" x1="${x1 + (dx / L) * m}" y1="${y1 + (dy / L) * m}" x2="${x2 - (dx / L) * m}" y2="${y2 - (dy / L) * m}" marker-end="url(#${id})"${two ? ` marker-start="url(#${id})"` : ''}/>`;
    }
  }
  return s + '</svg>';
}

// Three-face view (top, front, right) as seen from the default camera angle.
const P = ([x, y, z]) => [(x - z) * 0.7071, -(-x * 0.4082 + y * 0.8165 - z * 0.4082)];
const pts = (list) => list.map((p) => P(p).map((v) => v.toFixed(3)).join(',')).join(' ');
export function isoSVG(f, mask) {
  let s = '<svg class="dia iso" viewBox="-2.3 -2.62 4.6 5.24" role="img">';
  const quad = (center, t1, t2, h) => [1, -1].flatMap((a) => (a === 1 ? [1, -1] : [-1, 1]).map((b) => center.map((v, k) => v + t1[k] * h * a + t2[k] * h * b)));
  const faces = [[0, [1, 0, 0], [0, 0, 1]], [2, [1, 0, 0], [0, 1, 0]], [1, [0, 0, 1], [0, 1, 0]]];
  for (const [face, t1, t2] of faces) {
    const n = FACELETS[face * 9].n;
    s += `<polygon class="dia-body" points="${pts(quad(n.map((v) => v * 1.5), t1, t2, 1.5))}"/>`;
  }
  for (const [face, t1, t2] of faces) {
    for (let i = face * 9; i < face * 9 + 9; i++) {
      const { p, n } = FACELETS[i];
      s += `<polygon class="${cls(f, mask, i)} iso-st" points="${pts(quad(p.map((v, k) => v + n[k] * 0.5), t1, t2, 0.4))}"/>`;
    }
  }
  return s + '</svg>';
}
