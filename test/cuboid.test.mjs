import * as C from '../src/cuboid.js';
console.log('stickers', C.STICKER_COUNT, 'moves', Object.keys(C.MOVES).length, 'solved ok', C.isSolved(C.solvedState()));
const names = Object.keys(C.MOVES);
let bad = 0;
for (let t = 0; t < 200; t++) {
  const seq = Array.from({ length: 30 }, () => names[Math.floor(Math.random() * names.length)]);
  const invOf = (m) => (/^[RLUD]/.test(m) ? m.replace("'", '') : m.endsWith('2') ? m : m.endsWith("'") ? m.slice(0, -1) : m + "'");
  const inv = seq.slice().reverse().map(invOf);
  if (!C.isSolved(C.applyAll(C.applyAll(C.solvedState(), seq), inv))) bad++;
}
console.log('inverse failures', bad, 'of 200');
