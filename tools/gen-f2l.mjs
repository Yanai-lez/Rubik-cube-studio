// Generates src/algs-f2l.js: the 41 first-two-layer cases for the front-right slot.
// Every candidate algorithm is checked by machine; cases with no hand-picked algorithm
// fall back to the shortest sequence of R/F triggers found by search.
import fs from 'node:fs';
import * as C from '../src/cube.js';

const S = C.solvedState();
const CF = C.CORNER_FACELETS.flat(), EF = C.EDGE_FACELETS.flat();
const CORNER = 4, EDGE = 8; // DFR corner, FR edge
const cornerPos = (f) => { // facelet index holding the D sticker of the DFR corner
  for (let i = 0; i < 8; i++) { const c = C.CORNER_FACELETS[i].map((k) => f[k]); if ([...c].sort().join() === '1,2,3') return C.CORNER_FACELETS[i][c.indexOf(3)]; }
};
const edgePos = (f) => { // facelet index holding the F sticker of the FR edge
  for (let i = 0; i < 12; i++) { const e = C.EDGE_FACELETS[i].map((k) => f[k]); if ([...e].sort().join() === '1,2') return C.EDGE_FACELETS[i][e.indexOf(2)]; }
};
const restIntact = (f) => { // cross and the other three pairs untouched (LL and the FR pair ignored)
  const skip = new Set([...C.CORNER_FACELETS[CORNER], ...C.EDGE_FACELETS[EDGE]]);
  for (const s of [1, 2, 4, 5]) for (let i = 3; i < 9; i++) { const k = s * 9 + i; if (!skip.has(k) && f[k] !== s) return false; }
  for (let i = 27; i < 36; i++) if (!skip.has(i) && f[i] !== 3) return false;
  return true;
};
const key = (f) => cornerPos(f) + ':' + edgePos(f);
const classOf = (f) => { let best = null, g = f; for (let k = 0; k < 4; k++) { const s = key(g); if (best === null || s < best) best = s; g = C.apply(g, 'U'); } return best; };

// --- trigger search over the 150 reachable pair states ---
const MACROS = ['U', "U'", 'U2', "R U R'", "R U' R'", "R U2 R'", "F' U F", "F' U' F", "F' U2 F"].map((t) => t.split(' '));
function triggerSolve(start) {
  const dist = new Map([[key(start), 0]]), prev = new Map(), states = new Map([[key(start), start]]);
  const open = [start];
  let changed = true;
  while (changed) { // label-correcting; the space is tiny
    changed = false;
    for (const [k, f] of [...states]) {
      for (const m of MACROS) {
        const lastWasU = prev.get(k)?.m.length === 1;
        if (m.length === 1 && lastWasU) continue;
        const g = C.applyAll(f, m), gk = key(g), nd = dist.get(k) + m.length;
        if (!dist.has(gk) || nd < dist.get(gk)) { dist.set(gk, nd); prev.set(gk, { k, m }); states.set(gk, g); changed = true; }
      }
    }
  }
  const goal = key(S);
  if (!dist.has(goal)) return null;
  const out = [];
  for (let k = goal; prev.has(k) && k !== key(start); k = prev.get(k).k) out.unshift(...prev.get(k).m);
  return C.simplify(out);
}

const CANDIDATES = `
R U R'|F' U' F|U R U' R'|U' F' U F
U' R U R' U2 R U' R'|U F' U' F U2 F' U F
U' R U2 R' U2 R U' R'|U F' U2 F U2 F' U F
U' R U' R' U F' U' F|U' R U R' U R U R'
U' R U2 R' U F' U' F|R U' R' U R U' R' U2 R U' R'
U F' U F U' F' U' F|U' R U' R' U R U R'
R U R' U2 R U' R' U R U' R'|R U' R' U2 F' U' F|R U' R' U' F' U' F
R U2 R' U' R U R'|F' U2 F U F' U' F
U R U2 R' U R U' R'|U' F' U2 F U' F' U F
U2 R U R' U R U' R'|U2 F' U' F U' F' U F
U R U' R' U' R U' R' U R U' R'|U2 R2 U2 R' U' R U' R2
F U R U' R' F' R U' R'|U F' L' U L F R U R'
R' F' R U R U' R' F|U' R' F R F' R U' R'
U R U' R' F R' F' R|R U R' U' F R' F' R
R U' R' U R U' R'|F' U F U' F' U F|F' U' F U F' U' F|R U R' U' R U R'
R U' R' U F' U F|R U R' U' R U R' U' R U R'
U' R U' R' U2 R U' R'|U F' U F U2 F' U F|U' R U R' U F' U' F|U F' U' F U' R U R'
R U' R' U F' U2 F U2 F' U F|R U' R' U' R U R' U2 R U' R'|R U' R' U R U2 R' U R U' R'
R U' R' U F' U' F U' F' U' F|R2 U2 F R2 F' U2 R' U R'
R U R' U' R U2 R' U' R U R'|R U R' U2 R U' R' U R U R'
F' U F U2 R U R'|R U' R' U2 F' U' F|U2 R U' R' U' F' U' F
R U R' U2 R U R' U' R U R'|U' R U R' U' R U2 R'|U F' U' F U F' U2 F
U R U R' U2 R U R'|U' F' U' F U2 F' U' F|R' F R F' U R U' R'|R' F R F' R U' R'
U2 R U' R' U R U' R'|U2 F' U F U' F' U F|U R U R' U' R U' R'... 
R U' R' U' R U' R' U F' U' F|F' U F U R U R' U' R U R'
U' F' U F U R U' R'|U R U' R' U' F' U F|R U' R' U R U' R' U F' U' F
R U R' U' R U R' U2 R U' R'|R U' R' U2 R U R'|F' U F U2 F' U' F
`.replace(/\.\.\./g, '').split(/[\n|]/).map((s) => s.trim()).filter(Boolean);

// classes: every state reachable from solved by the macros
const classes = new Map(); // classId -> { variants: [state], cands: [] }
{
  const seen = new Map([[key(S), S]]), queue = [S];
  while (queue.length) { const f = queue.shift(); for (const m of MACROS) { const g = C.applyAll(f, m); if (!seen.has(key(g))) { seen.set(key(g), g); queue.push(g); } } }
  for (const f of seen.values()) { const id = classOf(f); if (id === classOf(S)) continue; if (!classes.has(id)) classes.set(id, { variants: [], cands: [] }); classes.get(id).variants.push(f); }
}
console.log('classes:', classes.size, 'states:', [...classes.values()].reduce((a, c) => a + c.variants.length, 0));

const rejected = [];
for (const alg of [...new Set(CANDIDATES)]) {
  const p = C.parseAlg(alg);
  if (p.error) { rejected.push(alg + ' (parse)'); continue; }
  const st = C.applyAll(S, C.invert(p.moves));
  if (!restIntact(st) || classOf(st) === classOf(S)) { rejected.push(alg); continue; }
  // solving check
  const after = C.applyAll(st, p.moves);
  if (key(after) !== key(S)) { rejected.push(alg + ' (does not solve)'); continue; }
  classes.get(classOf(st)).cands.push({ alg: p.moves.join(' '), n: p.moves.length, hand: true });
}
if (rejected.length) console.log('rejected candidates:\n  ' + rejected.join('\n  '));

const U9 = 8, R1 = 9, F3 = 20, D3 = 29, F9 = 26, R7 = 15;
const out = [];
for (const [id, cl] of classes) {
  // Standard presentation: the corner sits above the slot (UFR) when it is on top.
  const cornerOnTop = [0, 2, 6, 8].includes(cornerPos(cl.variants[0])) || cl.variants.some((v) => [U9, R1, F3].includes(cornerPos(v)));
  const allowed = cornerOnTop ? cl.variants.filter((v) => [U9, R1, F3].includes(cornerPos(v))) : cl.variants;
  const allowedKeys = new Set(allowed.map(key));
  const setupKey = (alg) => key(C.applyAll(S, C.invert(alg.split(' '))));
  const hand = cl.cands.filter((c) => allowedKeys.has(setupKey(c.alg))).sort((x, y) => x.n - y.n);
  let trig = null;
  for (const v of allowed) { const t = triggerSolve(v); if (t && (!trig || t.length < trig.length)) trig = t; }
  let main = hand[0] && hand[0].n <= trig.length + 1 ? hand[0] : { alg: trig.join(' '), n: trig.length, hand: false };
  // alternatives must start from exactly the same position as the main algorithm
  const mk = setupKey(main.alg);
  const st = C.applyAll(S, C.invert(main.alg.split(' ')));
  const sameStart = cl.cands.filter((c) => setupKey(c.alg) === mk && c.alg !== main.alg);
  const t2 = triggerSolve(st).join(' ');
  if (t2 !== main.alg && !sameStart.some((c) => c.alg === t2)) sameStart.push({ alg: t2, n: t2.split(' ').length, hand: false });
  sameStart.sort((x, y) => x.n - y.n);
  const cp = cornerPos(st), ep = edgePos(st);
  const cTop = [U9, R1, F3].includes(cp), eTop = ep < 9 || [10, 19, 37, 46].includes(ep);
  const facing = cp === U9 ? 'up' : cp === R1 || cp === R7 ? 'right' : cp === F3 || cp === F9 ? 'front' : 'down';
  let group, order;
  if (cTop && eTop) { group = `Both on top, white facing ${facing}`; order = { right: 1, front: 2, up: 3 }[facing]; }
  else if (cTop) { group = 'Corner on top, edge in the slot'; order = 4; }
  else if (eTop) { group = 'Edge on top, corner in the slot'; order = 5; }
  else { group = 'Both in the slot'; order = 6; }
  out.push({ order, group, n: main.n, alg: main.alg, alts: sameStart.slice(0, 2).map((c) => c.alg), hand: main.hand });
}
out.sort((a, b) => a.order - b.order || a.n - b.n || a.alg.localeCompare(b.alg));
// final check: mains solve 41 distinct classes
const cover = new Set(out.map((o) => classOf(C.applyAll(S, C.invert(o.alg.split(' '))))));
if (cover.size !== 41 || out.length !== 41) throw new Error('coverage ' + cover.size);
console.log('hand-picked mains:', out.filter((o) => o.hand).length, 'searched mains:', out.filter((o) => !o.hand).length);
const lines = out.map((o, i) => `  [${i + 1}, ${JSON.stringify(o.group)}, ${JSON.stringify(o.alg)}${o.alts.map((a) => ', ' + JSON.stringify(a)).join('')}],`);
fs.writeFileSync(new URL('../src/algs-f2l.js', import.meta.url), `// Generated by tools/gen-f2l.mjs — do not edit by hand.\n// The 41 first-two-layer cases for the front-right slot (white cross on the bottom).\n// [number, group, main algorithm, ...alternatives]\nexport const F2L_DATA = [\n${lines.join('\n')}\n];\n`);
for (const o of out) console.log(String(o.n).padStart(2), o.hand ? ' ' : '*', o.group.padEnd(36), o.alg, o.alts.length ? '  | ' + o.alts.join('  | ') : '');
