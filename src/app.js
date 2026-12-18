// app.js — ties the cube model, 3D view, solvers and practice catalogue to the interface.

import { randomState } from './cube.js';
import { puzzle } from './nxn.js';
import { createView } from './view3d.js';
import { netSVG, paintNet, topSVG, isoSVG } from './diagrams.js';
import { CATEGORIES, ITEMS, groupsIn, itemsIn, setupFor, goalReached, topArrows } from './algs.js';
import { PATTERN_DATA } from './algs-ll.js';
import { solveCube } from './solver-api.js';
import { createCamera } from './camera.js';
import { classifyCube, readCells, rgbToLab, dist, PROTOS, SCAN_STEPS, faceGrid, frontColours, explain } from './vision.js';
import { arrowsFor } from './arrows.js';
import { STICKER_HEX } from './view3d.js';

// ---------- small helpers ----------
const $ = (id) => document.getElementById(id);
function el(tag, attrs = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') n.className = v;
    else if (k === 'html') n.innerHTML = v;
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else n.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) n.append(kid);
  return n;
}
/** Append children, skipping empty ones (DOM append would print "null"). */
const put = (host, ...kids) => { for (const k of kids.flat()) if (k != null && k !== false) host.append(k); return host; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const fmtTime = (ms) => {
  const cs = Math.floor(ms / 10), m = Math.floor(cs / 6000), s = Math.floor(cs / 100) % 60, c = cs % 100;
  return `${m}:${String(s).padStart(2, '0')}.${String(c).padStart(2, '0')}`;
};
const reducedMotion = () => window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
const store = {
  get(k, d) { try { const v = localStorage.getItem('cubestudio.' + k); return v == null ? d : JSON.parse(v); } catch (_) { return d; } },
  set(k, v) { try { localStorage.setItem('cubestudio.' + k, JSON.stringify(v)); } catch (_) { /* storage may be unavailable */ } },
};

const ICONS = {
  play: ['M7 5l12 7-12 7z', 1], pause: ['M7 5h3.6v14H7zM13.4 5H17v14h-3.6z', 1],
  next: ['M6 5l9 7-9 7zM16 5h2.6v14H16z', 1], prev: ['M18 5l-9 7 9 7zM5.4 5H8v14H5.4z', 1],
  first: ['M4 5v5h5M4.6 10A8 8 0 1 1 6 17.3'],
  undo: ['M8 8L4 12l4 4M4 12h10.5a4.5 4.5 0 0 1 0 9H12'], redo: ['M16 8l4 4-4 4M20 12H9.5a4.5 4.5 0 0 0 0 9H12'],
  shuffle: ['M3 7h3.5c5 0 6 10 11 10H21M18 14l3 3-3 3M3 17h3.5c1.6 0 2.8-1 3.8-2.4M13.7 9.4C14.7 8 15.9 7 17.5 7H21M18 4l3 3-3 3'],
  home: ['M12 3v3M12 18v3M3 12h3M18 12h3M12 7.5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9z'],
  flip: ['M4 12a8 8 0 0 1 14-5.3L20 8.5M20 4v4.5h-4.5M20 12a8 8 0 0 1-14 5.3L4 15.5M4 20v-4.5h4.5'],
  map: ['M4 4h16v16H4zM4 9.3h16M4 14.7h16M9.3 4v16M14.7 4v16'],
  sound: ['M4 9.5h3l4-3.5v12l-4-3.5H4zM15 9a4 4 0 0 1 0 6M17.5 6.5a7.5 7.5 0 0 1 0 11'],
  mute: ['M4 9.5h3l4-3.5v12l-4-3.5H4zM15.5 9.5l5 5M20.5 9.5l-5 5'],
  check: ['M5 12.5l4.5 4.5L19 7.5'], back: ['M14.5 6l-6 6 6 6'], fwd: ['M9.5 6l6 6-6 6'],
  bulb: ['M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.3 1 2.1h5c0-.8.4-1.6 1-2.1A6 6 0 0 0 12 3z'],
  camera: ['M4 8.5h3.2L9 6h6l1.8 2.5H20V19H4zM12 10.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z'],
};
const icon = (name) => `<svg class="ic${ICONS[name][1] ? ' solid' : ''}" viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[name][0]}"/></svg>`;

/** A labelled on/off switch. */
function switchEl(label, checked, onchange, id) {
  const input = el('input', { type: 'checkbox', role: 'switch' });
  if (id) input.id = id;
  input.checked = checked;
  input.addEventListener('change', () => onchange(input.checked, input));
  return el('label', { class: 'switch' }, input, el('span', { class: 'track', 'aria-hidden': 'true' }), el('span', { class: 'lbl' }, label));
}

const P3 = puzzle(3);
const SIZES = [2, 3, 4];
const zeros = (P) => new Uint8Array(P.SIZE);

// ---------- settings ----------
const SPEEDS = [900, 720, 560, 440, 340, 260, 200, 150, 110, 80];
const settings = Object.assign({ speed: 340, sound: true, map: true, method: 'fewest', method2: 'fewest', cross: 0, cat: 'oll', focus: true, size: 3, arrows: true }, store.get('settings', {}));
if (!SIZES.includes(settings.size)) settings.size = 3;
const saveSettings = () => store.set('settings', settings);
const learned = new Set(store.get('learned', []));
const COLOR_NAMES = ['white', 'red', 'green', 'yellow', 'orange', 'blue'];

// ---------- solver client: a worker when possible, the page itself otherwise ----------
const solver = (() => {
  let worker = null, seq = 0;
  const pending = new Map();
  const local = (f, opts) => new Promise((res) => setTimeout(() => res(solveCube(f, opts)), 30));
  try {
    const src = $('worker-src').textContent;
    worker = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
    worker.onmessage = (e) => { const p = pending.get(e.data.id); if (p) { pending.delete(e.data.id); p.res(e.data.result); } };
    worker.onerror = () => { worker = null; for (const p of pending.values()) local(p.f, p.opts).then(p.res); pending.clear(); };
    worker.postMessage({ id: 0, cmd: 'warm', opts: { size: settings.size } });
  } catch (_) { worker = null; }
  const warmed = new Set([settings.size]);
  return {
    warm(size) { if (worker && !warmed.has(size)) { warmed.add(size); worker.postMessage({ id: 0, cmd: 'warm', opts: { size } }); } },
    solve(f, opts) {
      if (!worker) return local(f, opts);
      return new Promise((res) => { const id = ++seq; pending.set(id, { res, f, opts }); worker.postMessage({ id, cmd: 'solve', f: Array.from(f), opts }); });
    },
  };
})();

// ---------- state ----------
const mkCtx = (P) => ({ P, f: P.solvedState(), mask: zeros(P), history: [], redo: [], solved: true, work: 0 });
const cubeKey = (n) => (n === 3 ? 'cube' : 'cube' + n);
const mains = new Map();
/** The main cube of each size, kept while you switch, and restored from the last visit. */
function mainFor(n, saved) {
  if (!mains.has(n)) {
    const P = puzzle(n), c = mkCtx(P);
    const f = saved || store.get(cubeKey(n), null);
    if (Array.isArray(f) && f.length === P.SIZE && P.validate(Uint8Array.from(f)).ok) { c.f = Uint8Array.from(f); c.solved = P.isSolved(c.f); }
    mains.set(n, c);
  }
  return mains.get(n);
}
let main = mkCtx(puzzle(settings.size));
const practice = mkCtx(P3);
let ctx = main, tab = 'play', view = null;
let draft = null, draftDirty = false, paintColor = 0;
let solveP = null, learnP = null;
let scrambleText = '';
const solveUI = { status: 'idle', error: '', result: null, chips: [], rows: [], transport: null, banner: null };
const learn = { cat: settings.cat, q: '', open: null, chips: [], transport: null, banner: null };
const thumbs = new Map();

// ---------- sound ----------
const audio = {
  ac: null,
  unlock() {
    if (this.ac || !settings.sound) return;
    try { this.ac = new (window.AudioContext || window.webkitAudioContext)(); } catch (_) { this.ac = null; }
  },
  click() {
    const ac = this.ac;
    if (!settings.sound || !ac) return;
    try {
      if (ac.state === 'suspended') ac.resume().catch(() => {});
      const t = ac.currentTime, len = Math.floor(0.045 * ac.sampleRate), buf = ac.createBuffer(1, len, ac.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
      const src = ac.createBufferSource(), bp = ac.createBiquadFilter(), g = ac.createGain();
      src.buffer = buf; bp.type = 'bandpass'; bp.frequency.value = 1500 + Math.random() * 700; bp.Q.value = 0.9; g.gain.value = 0.2;
      src.connect(bp); bp.connect(g); g.connect(ac.destination); src.start(t);
      const o = ac.createOscillator(), g2 = ac.createGain();
      o.type = 'sine'; o.frequency.setValueAtTime(170, t); o.frequency.exponentialRampToValueAtTime(64, t + 0.06);
      g2.gain.setValueAtTime(0.13, t); g2.gain.exponentialRampToValueAtTime(0.001, t + 0.07);
      o.connect(g2); g2.connect(ac.destination); o.start(t); o.stop(t + 0.08);
    } catch (_) { /* audio is a nicety */ }
  },
};

// ---------- stage furniture ----------
let toastTimer = 0;
function toast(msg, ms = 2600) {
  const t = $('toast');
  t.textContent = msg; t.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), ms);
}
const DEFAULT_CAPTION = { play: 'Drag a face to turn it. Drag the background to look around.', solve: 'Drag a face to turn it. Drag the background to look around.', setup: 'Click a sticker to paint it. Drag to look around.', learn: 'Drag a face to turn it. Drag the background to look around.' };
function showMove(m) {
  const g = $('glyph');
  g.textContent = m.name;
  if (!reducedMotion()) { g.classList.remove('pop'); void g.offsetWidth; g.classList.add('pop'); }
  $('caption').innerHTML = `<b>${m.name}</b>${m.words}`;
  audio.click();
}
function resetCaption() { $('caption').textContent = DEFAULT_CAPTION[tab]; $('glyph').textContent = `${ctx.P.N}×${ctx.P.N}`; }
let miniSvg = null;
function refreshMini() {
  if (!miniSvg) return;
  const want = tab === 'setup' && draft ? main.P.N : ctx.P.N;
  if (+miniSvg.dataset.n !== want) { $('minimap').innerHTML = netSVG({ n: want }); miniSvg = $('minimap').firstElementChild; }
  if (tab === 'setup' && draft) paintNet(miniSvg, draft, null); else paintNet(miniSvg, ctx.f, ctx.mask);
}
function updatePill() {
  const p = $('stagePill');
  if (tab === 'setup') p.innerHTML = '<b>Editing</b> position';
  else if (ctx === practice && learn.open) p.innerHTML = `<b>${learn.open.drill ? 'Drill' : learn.open.item.name}</b>`;
  else if (main.P.isSolved(main.f)) p.innerHTML = '<b>Solved</b>';
  else p.innerHTML = `<b>${main.P.countMoves(main.history)}</b> turns`;
}
function display() {
  if (tab === 'setup' && draft) { view.setPuzzle(main.P); view.setState(draft, zeros(main.P)); } else { view.setPuzzle(ctx.P); view.setState(ctx.f, ctx.mask); }
  refreshMini(); updatePill(); refreshHint();
}

// ---------- timer ----------
const timer = {
  state: 'idle', t0: 0, ms: 0, raf: 0,
  draw() { $('timer').textContent = fmtTime(this.state === 'running' ? performance.now() - this.t0 : this.ms); },
  loop() { cancelAnimationFrame(this.raf); const f = () => { if (this.state !== 'running') return; this.draw(); this.raf = requestAnimationFrame(f); }; f(); },
  arm() { this.state = 'armed'; this.ms = 0; this.draw(); },
  reset() { this.state = 'idle'; this.ms = 0; this.draw(); },
  userMove() { if (this.state === 'armed') { this.state = 'running'; this.t0 = performance.now(); this.loop(); } },
  assist() { if (this.state === 'armed' || this.state === 'running') { this.ms = this.state === 'running' ? performance.now() - this.t0 : 0; this.state = 'assisted'; this.draw(); } },
  finish() {
    if (this.state === 'running') { this.ms = performance.now() - this.t0; this.state = 'done'; this.draw(); return { timed: true, ms: this.ms }; }
    return { timed: false };
  },
};
function updateHud() {
  $('moveCount').textContent = plural(main.P.countMoves(main.history), 'turn');
  const solved = main.P.isSolved(main.f);
  $('playStatus').textContent = { idle: solved ? 'Solved' : 'Free play', armed: 'Timer starts on your first turn', running: 'Solving', assisted: 'Solver helped, timer stopped', done: 'Solved' }[timer.state];
  $('btnUndo').disabled = !main.history.length; $('btnRedo').disabled = !main.redo.length;
  $('scrambleBox').hidden = !scrambleText; $('scrambleText').textContent = scrambleText;
  updatePill();
}

// ---------- the one place the cube changes ----------
/** Apply turns to the active cube. source: user | player | scramble | undo | redo. Resolves when the animation ends. */
function execute(names, { source = 'user', duration, visual = true } = {}) {
  const c = ctx, P = c.P;
  if (c === main) cam.beforeChange(c.f, names);
  let last = Promise.resolve();
  for (const n of names) {
    const m = P.MOVES[n];
    c.f = P.apply(c.f, m); c.mask = P.apply(c.mask, m);
    if (source === 'user' || source === 'player') { c.history.push(n); c.redo.length = 0; if (c.history.length > 4000) c.history.shift(); }
    if (visual) last = view.enqueue(m, c.f, c.mask, duration ?? (source === 'player' ? settings.speed : 165));
    else { view.setState(c.f, c.mask); showMove(m); }
  }
  afterChange(c, source);
  return last;
}
/** Replace a cube's whole state. source 'set' = from outside (invalidates solutions); 'jump' = a player seeking. */
function setCube(c, f, mask, source = 'set') {
  if (c === main) { if (source === 'set') cam.onSet(); else cam.beforeChange(c.f, null); }
  c.f = Uint8Array.from(f); c.mask = Uint8Array.from(mask || zeros(c.P)); c.history = []; c.redo = [];
  if (c === ctx && tab !== 'setup') { view.setPuzzle(c.P); view.setState(c.f, c.mask); }
  afterChange(c, source);
}
function afterChange(c, source) {
  if (c === ctx) refreshMini();
  if (c === main) {
    if (source === 'set') { clearSolution(); timer.reset(); main.solved = main.P.isSolved(main.f); main.work = 0; }
    else {
      if (solveP) solveP.sync();
      if (source === 'user') { if (solveP && solveP.playing) solveP.pause(); timer.userMove(); }
      if (source === 'player' || source === 'jump') timer.assist();
      const s = main.P.isSolved(main.f);
      if (!s && (source === 'user' || source === 'player')) main.work++;
      if (s && !main.solved && source !== 'scramble') {
        const info = timer.finish(); info.turns = main.P.countMoves(main.history);
        // a real solve gets a flourish; turning a face and turning it back does not
        const earned = info.timed || ((source === 'user' || source === 'player') && main.work >= 6);
        if (earned) { const c = main; view.whenIdle().then(() => { if (c === main && main.P.isSolved(main.f)) celebrate(info); }); }
      }
      if (s) main.work = 0;
      main.solved = s;
    }
    updateHud(); persist();
  } else {
    if (source === 'user' && learnP && learnP.playing) learnP.pause();
    if (source !== 'set' && learnP) learnP.sync();
    learnChanged(source);
  }
}
function celebrate(info) {
  if (!reducedMotion()) view.spin();
  toast(info.timed ? `Solved in ${fmtTime(info.ms)} with ${plural(info.turns, 'turn')}` : 'Solved', 3600);
}
function userMove(name) { if (tab !== 'setup' && ctx.P.MOVES[name]) execute([name], { source: 'user' }); }
function undo() {
  const c = ctx; if (tab === 'setup' || !c.history.length) return;
  const n = c.history.pop(); c.redo.push(n);
  execute([c.P.invertMove(n)], { source: 'undo', duration: 140 });
}
function redo() {
  const c = ctx; if (tab === 'setup' || !c.redo.length) return;
  const n = c.redo.pop(); c.history.push(n);
  execute([n], { source: 'redo', duration: 140 });
}
function scramble() {
  if (ctx !== main) return;
  const seq = main.P.randomScramble();
  setCube(main, main.P.solvedState(), null, 'set');
  scrambleText = seq.join(' ');
  execute(seq, { source: 'scramble', duration: main.P.N === 4 ? 50 : 62 });
  timer.arm(); updateHud();
}
function resetCube() { scrambleText = ''; setCube(main, main.P.solvedState(), null, 'set'); resetCaption(); }

let persistTimer = 0;
function persist() { clearTimeout(persistTimer); const c = main; persistTimer = setTimeout(() => store.set(cubeKey(c.P.N), Array.from(c.f)), 400); }

// ---------- sequence player: plays a move list, and follows along when you turn by hand ----------
// A wide turn, a whole-cube turn or a half turn takes more than one drag or key press by hand.
// These are the positions in between, so following along does not count them as mistakes.
const singles = new Map();
function singleFor(P) {
  if (!singles.has(P)) {
    const t = [{}, {}, {}];
    for (const m of Object.values(P.MOVES)) if (m.layers.length === 1 && Math.abs(m.turns) === 1) t[m.axis][m.layers[0] + ',' + m.turns] = m.name;
    singles.set(P, t);
  }
  return singles.get(P);
}
function partWay(P, here, name) {
  const SINGLE = singleFor(P), m = P.MOVES[name], steps = m.amount === 2 ? 2 : 1, out = [];
  for (const dir of m.amount === 2 ? [1, -1] : [Math.sign(m.turns)]) {
    let combos = [[]];
    for (let j = 0; j < m.layers.length; j++) combos = combos.flatMap((c) => Array.from({ length: steps + 1 }, (_, k) => [...c, k]));
    for (const c of combos) {
      if (c.every((k) => k === 0) || c.every((k) => k === steps)) continue;
      let f = here;
      c.forEach((k, j) => { for (let t = 0; t < k; t++) f = P.apply(f, SINGLE[m.axis][m.layers[j] + ',' + dir]); });
      out.push(f);
    }
  }
  return out;
}
class Player {
  constructor(c, moves, onChange) {
    this.c = c; this.moves = moves; this.onChange = onChange || (() => {});
    this.states = [c.f]; this.masks = [c.mask];
    const P = c.P;
    for (const n of moves) { this.states.push(P.apply(this.states[this.states.length - 1], n)); this.masks.push(P.apply(this.masks[this.masks.length - 1], n)); }
    this.index = 0; this.playing = false; this.offPath = false; this.half = false; this.token = 0;
  }
  get length() { return this.moves.length; }
  get stuck() { return this.offPath || this.half; }
  set(i) { this.index = i; this.offPath = false; this.half = false; this.onChange(); }
  /** Work out where the cube is along the sequence after any change. */
  sync() {
    const f = this.c.f, n = this.length, P = this.c.P;
    if (f.length !== this.states[0].length) { this.offPath = true; this.half = false; this.onChange(); return; }
    for (const i of [this.index, this.index + 1, this.index - 1]) if (i >= 0 && i <= n && P.equal(f, this.states[i])) return this.set(i);
    for (let i = 0; i <= n; i++) if (P.equal(f, this.states[i])) return this.set(i);
    const nx = this.moves[this.index];
    this.half = !!nx && partWay(P, this.states[this.index], nx).some((s) => P.equal(f, s));
    this.offPath = !this.half;
    this.onChange();
  }
  step(dir) {
    if (ctx !== this.c || this.stuck) return Promise.resolve();
    if (dir > 0 && this.index < this.length) return execute([this.moves[this.index]], { source: 'player' });
    if (dir < 0 && this.index > 0) return execute([this.c.P.invertMove(this.moves[this.index - 1])], { source: 'player' });
    return Promise.resolve();
  }
  async play() {
    if (this.playing || ctx !== this.c || this.stuck) return;
    if (this.index >= this.length) this.jump(0);
    const my = ++this.token;
    this.playing = true; this.onChange();
    if (this.index === 0) await sleep(220);
    while (this.playing && my === this.token && this.index < this.length && !this.stuck) {
      await this.step(1);
      if (my !== this.token) return;
      await sleep(Math.max(24, settings.speed * 0.16));
    }
    if (my === this.token) { this.playing = false; this.onChange(); }
  }
  pause() { if (!this.playing) return; this.playing = false; this.token++; this.onChange(); }
  jump(i) {
    this.playing = false; this.token++;
    setCube(this.c, this.states[i], this.masks[i], 'jump');
    this.set(i);
  }
}
/** Arrows on the 3D cube for the next turn of whatever sequence is being followed. */
function refreshHint() {
  if (!view || !view.setHint) return;
  const p = activePlayer();
  const show = settings.arrows && p && ctx === p.c && !p.stuck && !p.playing && p.index < p.length;
  view.setHint(show ? p.c.P.MOVES[p.moves[p.index]] : null);
}
const activePlayer = () => (tab === 'solve' ? solveP : tab === 'learn' && learn.open && !(learn.open.drill && (!learn.open.drill.revealed || learn.open.drill.state === 'done')) ? learnP : null);

function makeTransport(host, getP) {
  host.innerHTML = '';
  const bar = el('i'), nextLine = el('div', { class: 'next-line' });
  const btn = (title, ic, fn) => el('button', { class: 'btn icon', type: 'button', title, 'aria-label': title, html: icon(ic), onclick: fn });
  const withP = (fn) => () => { const p = getP(); if (p) fn(p); };
  const bFirst = btn('Back to the start', 'first', withP((p) => p.jump(0)));
  const bPrev = btn('Step back (Left arrow)', 'prev', withP((p) => { p.pause(); p.step(-1); }));
  const bPlay = el('button', { class: 'btn primary grow', type: 'button', onclick: withP((p) => (p.playing ? p.pause() : p.play())) });
  const bNext = btn('Step forward (Right arrow)', 'next', withP((p) => { p.pause(); p.step(1); }));
  const bHint = btn('Show the next turn on the cube', 'bulb', withP((p) => { const n = p.moves[p.index]; if (n && !p.stuck) view.nudge(p.c.P.MOVES[n]); }));
  const speed = el('input', { type: 'range', min: 0, max: SPEEDS.length - 1, step: 1, 'aria-label': 'Playback speed' });
  speed.addEventListener('input', () => { settings.speed = SPEEDS[+speed.value]; saveSettings(); });
  const arrows = switchEl('Arrows on the cube', settings.arrows, (on) => { settings.arrows = on; saveSettings(); for (const t of [solveUI.transport, learn.transport]) if (t) t.update(); refreshHint(); });
  host.append(
    el('div', { class: 'progress-bar' }, bar), nextLine,
    el('div', { class: 'row' }, bFirst, bPrev, bPlay, bNext, bHint),
    el('div', { class: 'speed' }, el('span', {}, 'Slow'), speed, el('span', {}, 'Fast')),
    el('div', { class: 'transport-opts' }, arrows),
  );
  return {
    update() {
      const p = getP(); if (!p) return;
      const end = p.index >= p.length;
      bar.style.width = (p.length ? (p.index / p.length) * 100 : 100) + '%';
      bPlay.innerHTML = p.playing ? icon('pause') + 'Pause' : icon('play') + (end ? 'Replay' : p.index ? 'Continue' : 'Play');
      bPlay.disabled = p.stuck;
      bFirst.disabled = p.index === 0 && !p.stuck;
      bPrev.disabled = p.stuck || p.index === 0;
      bNext.disabled = p.stuck || end; bHint.disabled = p.stuck || end;
      const n = p.moves[p.index], words = n ? p.c.P.describe(n) : '';
      nextLine.innerHTML = p.offPath ? 'Off the sequence.' : p.half ? `<span class="k">Part way</span>Finish the turn:<b>${n}</b>${words}` : end ? `All ${plural(p.length, 'move')} done.` : `<span class="k">Next</span><b>${n}</b>${words}<span class="n">${p.index + 1} / ${p.length}</span>`;
      let si = SPEEDS.indexOf(settings.speed); if (si < 0) si = 4;
      speed.value = si;
      arrows.querySelector('input').checked = settings.arrows;
    },
  };
}

// ---------- Play tab ----------
let padMod = '';
const PAD_GROUPS = {
  2: [['Faces', 'U D L R F B'], ['Rotate', 'x y z']],
  3: [['Faces', 'U D L R F B'], ['Slices', 'M E S'], ['Wide', 'u d l r f b'], ['Rotate', 'x y z']],
  4: [['Faces', 'U D L R F B'], ['Wide', 'Uw Dw Lw Rw Fw Bw'], ['Inner', '2U 2D 2L 2R 2F 2B'], ['Slices', 'M E S'], ['Rotate', 'x y z']],
};
function renderPad() {
  const P = main.P, pad = $('pad');
  pad.innerHTML = '';
  for (const [label, bases] of PAD_GROUPS[P.N]) {
    const row = el('div', { class: 'pad-group' }, el('span', {}, label));
    for (const b of bases.split(' ')) row.append(el('button', { type: 'button', title: P.describe(b).replace(/, clockwise$/, ''), onclick: () => userMove(b + padMod) }, b));
    pad.append(row);
  }
  $('algInput').placeholder = { 2: "R U R' U'  or  (R U R' U')3", 3: "R U R' U'  or  (R U R' U')3", 4: "Rw U2 2R' U2  or  (R U R' U')3" }[P.N];
}
function initPlay() {
  $('btnScramble').innerHTML = icon('shuffle') + 'Scramble';
  $('btnUndo').innerHTML = icon('undo'); $('btnRedo').innerHTML = icon('redo');
  $('btnScramble').onclick = scramble;
  $('btnReset').onclick = resetCube;
  $('btnUndo').onclick = undo; $('btnRedo').onclick = redo;
  $('btnCopyScramble').onclick = async () => {
    try { await navigator.clipboard.writeText(scrambleText); toast('Scramble copied'); } catch (_) { toast('Copy is blocked here. Select the text instead.'); }
  };
  $('padMod').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    padMod = b.dataset.mod;
    for (const x of $('padMod').children) x.setAttribute('aria-pressed', String(x === b));
  });
  renderPad();
  $('algForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const p = main.P.parseAlg($('algInput').value), err = $('algError');
    if (p.error) { err.textContent = p.error; err.hidden = false; return; }
    err.hidden = true;
    if (p.moves.length) execute(p.moves, { source: 'user', duration: Math.min(settings.speed, 260) });
  });
}

// ---------- Solve tab ----------
const METHODS = {
  2: [['fewest', 'Fewest moves'], ['layers', 'Layer by layer']],
  3: [['fewest', 'Fewest moves'], ['cfop', 'CFOP'], ['beginner', 'Beginner']],
  4: [['fewest', 'Fewest moves'], ['cfop', 'CFOP'], ['beginner', 'Beginner']],
};
const METHOD_NOTES = {
  2: {
    fewest: 'The shortest possible route, found from a table of all 3,674,160 positions. Never more than 11 turns.',
    layers: 'The way most people learn: build one layer, turn the top face one colour, then place the top corners. Each step uses an algorithm from the Learn tab. About 27 turns.',
  },
  3: {
    fewest: 'Finds a route of about 20 turns with Kociemba\u2019s two-phase search. As short as it gets, but not something a person could reason out.',
    cfop: 'Solves the way speedcubers do: cross, four corner-edge pairs, one algorithm to orient the top, one to finish. About 55 turns, every stage named.',
    beginner: 'The same layers, but the top uses only the 17 two-look algorithms, the usual first set to learn. About 65 turns.',
  },
  4: {
    fewest: 'Reduction: solve the centres, pair up the edges, fix any 4\u00d74 parity, then finish it like a 3\u00d73 with the two-phase search. About 90 turns.',
    cfop: 'Reduction, then a speedcuber\u2019s CFOP finish: cross, pairs, one top algorithm, one last-layer algorithm. About 120 turns, every stage named.',
    beginner: 'Reduction, then the 3\u00d73 finish with only the two-look algorithms. About 130 turns.',
  },
};
const methodOf = () => (main.P.N === 2 ? (settings.method2 === 'layers' ? 'layers' : 'fewest') : settings.method === 'layers' ? 'fewest' : settings.method);
function clearSolution() {
  if (solveP) solveP.pause();
  solveRun++;
  solveP = null; solveUI.status = 'idle'; solveUI.result = null;
  if (tab === 'solve') renderSolve();
  refreshHint();
}
let solveRun = 0;
async function runSolve() {
  if (main.P.isSolved(main.f)) { clearSolution(); return; }
  if (solveP) solveP.pause();
  solveP = null; solveUI.status = 'working'; renderSolve();
  const snapshot = main.f, run = ++solveRun;
  const res = await solver.solve(main.f, { method: methodOf(), crossColor: settings.cross });
  if (run !== solveRun) return; // a newer request replaced this one
  if (main.f !== snapshot) { // the cube moved on while we were thinking
    if (solveUI.status === 'working') { solveUI.status = 'idle'; if (tab === 'solve') renderSolve(); }
    return;
  }
  if (!res.ok) { solveUI.status = 'error'; solveUI.error = res.error; }
  else {
    solveUI.status = 'ready'; solveUI.result = res;
    solveP = new Player(main, res.moves, updateSolveProgress);
  }
  renderSolve();
}
function renderSolve() {
  const N = main.P.N, method = methodOf(), seg = $('methodSeg');
  if (seg.dataset.n !== String(N)) {
    seg.innerHTML = ''; seg.dataset.n = String(N);
    for (const [id, label] of METHODS[N]) seg.append(el('button', { type: 'button', 'data-method': id }, label));
  }
  for (const b of seg.children) b.setAttribute('aria-pressed', String(b.dataset.method === method));
  $('methodNote').textContent = METHOD_NOTES[N][method];
  $('crossRow').hidden = method === 'fewest';
  $('crossLabel').textContent = N === 2 ? 'Build the first layer in' : 'Build the cross in';
  $('crossSel').value = String(settings.cross);
  const out = $('solveOut');
  out.innerHTML = '';
  solveUI.chips = []; solveUI.rows = []; solveUI.banner = null;
  $('solveTransport').hidden = !(solveUI.status === 'ready' && solveP);
  $('btnSolve').disabled = solveUI.status === 'working';
  $('btnSolve').textContent = solveUI.status === 'ready' ? 'Solve again from this position' : 'Solve from this position';
  if (solveUI.status === 'working') { out.append(el('div', { class: 'empty' }, N === 4 ? 'Working it out\u2026 The first 4\u00d74 solve builds its tables, which takes a few seconds.' : 'Working it out\u2026')); return; }
  if (solveUI.status === 'error') { out.append(el('div', { class: 'banner bad' }, el('span', {}, solveUI.error))); return; }
  if (solveUI.status !== 'ready' || !solveP) {
    out.append(el('div', { class: 'empty' }, main.P.isSolved(main.f)
      ? 'The cube is already solved. Scramble it on the Play tab, or paint your own position on the Set up tab.'
      : 'Press Solve to get a move-by-move route from this exact position. Play it, step through it, or turn the cube yourself and it follows along.'));
    return;
  }
  const res = solveUI.result, turns = main.P.countMoves(res.moves);
  out.append(el('div', { class: 'summary' }, el('strong', {}, plural(turns, 'turn')),
    el('span', { class: 'note' }, `${res.stages.length > 1 ? plural(res.stages.length, 'stage') + ' · ' : ''}found in ${res.ms < 10 ? res.ms.toFixed(1) : Math.round(res.ms)} ms`)));
  solveUI.banner = el('div', { hidden: true });
  out.append(solveUI.banner);
  let i = 0;
  res.stages.forEach((st, k) => {
    const from = i, mvs = el('div', { class: 'mvs' });
    for (const n of st.moves) {
      const idx = i++;
      const chip = el('button', { class: 'mv', type: 'button', title: main.P.describe(n), onclick: () => solveP && solveP.jump(idx) }, n);
      solveUI.chips.push(chip); mvs.append(chip);
    }
    const head = el('div', { class: 'stage-head' }, el('span', { class: 'stage-no' }, String(k + 1)), el('span', { class: 'stage-label' }, st.label), el('span', { class: 'stage-count' }, String(st.moves.length)));
    if (st.ref && ITEMS.has(st.ref)) head.append(el('button', { class: 'btn sm', type: 'button', title: 'Open this algorithm in Learn', onclick: () => { setTab('learn'); openItem(st.ref); } }, 'Practise'));
    const row = el('div', { class: 'stage-row' }, head, st.note ? el('p', { class: 'note' }, st.note) : null, mvs);
    solveUI.rows.push({ row, from, to: i });
    out.append(row);
  });
  if (!solveUI.transport) solveUI.transport = makeTransport($('solveTransport'), () => solveP);
  updateSolveProgress();
}
function updateSolveProgress() {
  const p = solveP;
  if (!p || tab !== 'solve' || solveUI.status !== 'ready') return;
  solveUI.chips.forEach((c, i) => { c.className = 'mv' + (i < p.index ? ' done' : i === p.index && !p.stuck ? ' next' : ''); });
  for (const r of solveUI.rows) r.row.className = 'stage-row' + (p.index >= r.to ? ' past' : p.index >= r.from ? ' now' : '');
  const b = solveUI.banner;
  if (b) {
    b.hidden = false; b.innerHTML = '';
    if (p.offPath) {
      b.className = 'banner warn';
      b.append(el('span', {}, 'That turn isn\u2019t in this solution. Undo it, or solve again from where you are.'),
        el('button', { class: 'btn sm', type: 'button', onclick: undo, disabled: !main.history.length }, 'Undo'),
        el('button', { class: 'btn sm primary', type: 'button', onclick: runSolve }, 'Solve again'));
    } else if (p.index >= p.length) { b.className = 'banner good'; b.append(el('span', {}, 'Solved. Step back through it, or replay from the start.')); }
    else b.hidden = true;
  }
  if (solveUI.transport) solveUI.transport.update();
  const now = solveUI.rows.find((r) => p.index >= r.from && p.index < r.to);
  if (now && p.playing) now.row.scrollIntoView({ block: 'nearest', behavior: reducedMotion() ? 'auto' : 'smooth' });
  refreshHint();
  cam.onProgress();
}
function initSolve() {
  $('methodSeg').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (main.P.N === 2) settings.method2 = b.dataset.method; else settings.method = b.dataset.method;
    saveSettings();
    if (solveUI.status !== 'idle') clearSolution(); else renderSolve();
  });
  $('crossSel').addEventListener('change', () => { settings.cross = +$('crossSel').value; saveSettings(); if (solveUI.status !== 'idle') clearSolution(); });
  $('btnSolve').onclick = runSolve;
}

// ---------- Set up tab ----------
const PALETTE = [0, 3, 2, 5, 1, 4, 6];
let editSvg = null;
function setDraft(f, dirty = true) { draft = Uint8Array.from(f); draftDirty = dirty; renderSetup(); display(); }
function paintAt(i) {
  if (tab !== 'setup' || !draft || i < 0 || i >= draft.length) return;
  if (main.P.isFixedCentre(i)) { toast('Centres are fixed. They decide which colour each face becomes.'); return; }
  if (draft[i] === paintColor) return;
  draft[i] = paintColor; draftDirty = true;
  renderSetup(); display();
}
function renderSetup() {
  if (!draft) return;
  const P = main.P, S = P.S, v = P.validate(draft, COLOR_NAMES);
  if (+editSvg.dataset.n !== P.N) { $('editNet').innerHTML = netSVG({ n: P.N, label: 'Unfolded cube map. Click a sticker to paint it.' }); editSvg = $('editNet').firstElementChild; }
  $('setupNote').textContent = P.N === 3
    ? 'Copy a real cube: pick a colour, then click stickers on the 3D cube or on the map. Centres stay fixed, so hold your cube with the same centres facing you.'
    : `Copy a real cube: pick a colour, then click stickers on the 3D cube or on the map. A ${P.N}\u00d7${P.N} has no fixed centres, so hold it any way up and paint every sticker.`;
  $('edPatternsSec').hidden = P.N !== 3;
  const pal = $('palette');
  pal.innerHTML = '';
  for (const c of PALETTE) {
    const n = c === 6 ? v.blanks : v.counts[c];
    pal.append(el('button', {
      class: 'swatch' + (c < 6 && n === S ? ' full' : c < 6 && n > S ? ' over' : ''), type: 'button', 'aria-pressed': String(paintColor === c),
      title: c === 6 ? 'Blank (eraser)' : COLOR_NAMES[c], 'aria-label': (c === 6 ? 'Blank' : COLOR_NAMES[c]) + `, ${n} used`,
      onclick: () => { paintColor = c; renderSetup(); },
    }, el('i', { style: `background: var(--c${c === 6 ? 'blank' : c})` }), c === 6 ? `${n}` : `${n}/${S}`));
  }
  paintNet(editSvg, draft, null);
  const box = $('validation');
  box.innerHTML = '';
  if (v.ok) box.append(el('div', { class: 'banner good' }, el('span', {}, P.isSolved(draft) ? `This is a solved cube. Paint a position${P.N === 3 ? ', type a scramble, or load a pattern' : ' or type a scramble'}.` : 'This position is valid and can be solved.')));
  else box.append(el('div', { class: 'banner ' + (v.blanks ? 'warn' : 'bad') }, el('ul', {}, v.messages.map((m) => el('li', {}, m)))));
  $('edSolve').disabled = !v.ok || P.isSolved(draft);
  $('edUse').disabled = !v.ok;
}
function commitDraft() {
  scrambleText = '';
  setCube(main, draft, null, 'set');
  draftDirty = false;
}
function initSetup() {
  const host = $('editNet');
  host.innerHTML = netSVG({ n: main.P.N, label: 'Unfolded cube map. Click a sticker to paint it.' });
  editSvg = host.firstElementChild;
  const hit = (e) => { const r = document.elementFromPoint(e.clientX, e.clientY); if (r && r.dataset && r.dataset.i != null && host.contains(r)) paintAt(+r.dataset.i); };
  let painting = false;
  host.addEventListener('pointerdown', (e) => { painting = true; hit(e); });
  host.addEventListener('pointermove', (e) => { if (painting && e.buttons) hit(e); });
  window.addEventListener('pointerup', () => { painting = false; });
  $('edBlank').onclick = () => setDraft(draft.map((c, i) => (main.P.isFixedCentre(i) ? c : 6)));
  $('edSolved').onclick = () => setDraft(main.P.N === 3 ? draft.map((_, i) => draft[((i / 9) | 0) * 9 + 4]) : main.P.solvedState());
  $('edRandom').onclick = () => {
    if (main.P.N !== 3) { setDraft(main.P.randomState()); return; }
    const r = randomState(), centres = [0, 1, 2, 3, 4, 5].map((k) => draft[k * 9 + 4]);
    // keep the painted centres if they are a real set; otherwise use the standard colours
    const ok = new Set(centres).size === 6 && centres.every((c) => c < 6) && P3.validate(P3.solvedState().map((c) => centres[c])).ok;
    setDraft(ok ? r.map((c) => centres[c]) : r);
  };
  $('edRevert').onclick = () => setDraft(main.f, false);
  $('edSolve').onclick = () => { commitDraft(); setTab('solve'); runSolve(); };
  $('edUse').onclick = () => { commitDraft(); setTab('play'); toast('Position loaded'); };
  $('edScrForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const p = main.P.parseAlg($('edScrInput').value), err = $('edScrError');
    if (p.error) { err.textContent = p.error; err.hidden = false; return; }
    err.hidden = true;
    setDraft(main.P.applyAll(main.P.solvedState(), p.moves));
  });
  for (const [, name, alg] of PATTERN_DATA) {
    $('edPatterns').append(el('button', { class: 'chip', type: 'button', onclick: () => { if (main.P.N === 3) setDraft(P3.applyAll(P3.solvedState(), P3.parseAlg(alg).moves)); } }, name));
  }
}

// ---------- Learn tab ----------
function diagram(item) {
  if (thumbs.has(item.id)) return thumbs.get(item.id);
  const s = setupFor(item);
  let svg;
  if (item.diagram === 'oll' || item.diagram === 'eo') svg = topSVG(s.f, { mode: item.diagram });
  else if (item.diagram === 'pll') svg = topSVG(s.f, { mode: 'pll', arrows: topArrows(item) });
  else if (item.kind === 'pattern') svg = isoSVG(s.target, null);
  else svg = isoSVG(s.f, s.mask);
  thumbs.set(item.id, svg);
  return svg;
}
const catLabel = (id) => CATEGORIES.find((c) => c.id === id).label;
function saveLearned() { store.set('learned', [...learned]); }

function renderLearn() {
  $('learnList').hidden = !!learn.open; $('learnDetail').hidden = !learn.open;
  if (learn.open) renderDetail(); else renderList();
  updatePill();
}
function renderList() {
  const chips = $('catChips');
  chips.innerHTML = '';
  for (const c of CATEGORIES) {
    chips.append(el('button', { class: 'chip', type: 'button', 'aria-pressed': String(c.id === learn.cat), onclick: () => { learn.cat = c.id; settings.cat = c.id; saveSettings(); renderList(); } }, c.label));
  }
  const cat = CATEGORIES.find((c) => c.id === learn.cat);
  $('catBlurb').textContent = cat.blurb;
  $('learnSizeNote').hidden = main.P.N === 3;
  $('btnDrill').innerHTML = icon('shuffle') + 'Drill';
  $('btnDrill').hidden = learn.cat === 'patterns';
  const all = itemsIn(learn.cat), done = all.filter((i) => learned.has(i.id)).length;
  $('learnCount').textContent = plural(all.length, learn.cat === 'patterns' ? 'pattern' : 'algorithm');
  $('learnDone').textContent = `${done} learned`;
  $('learnBar').style.width = (all.length ? (done / all.length) * 100 : 0) + '%';
  const q = learn.q.trim().toLowerCase(), host = $('algGroups');
  host.innerHTML = '';
  let shown = 0;
  for (const g of groupsIn(learn.cat)) {
    const items = g.items.filter((it) => !q || `${it.name} ${it.nick || ''} ${g.group} ${it.algs.join(' ')}`.toLowerCase().includes(q));
    if (!items.length) continue;
    shown += items.length;
    const list = el('div', { class: 'alg-list' });
    for (const it of items) {
      list.append(el('button', { class: 'alg-row', type: 'button', onclick: () => openItem(it.id) },
        el('div', { class: 'thumb', html: diagram(it) }),
        el('div', {}, el('div', { class: 'name' }, it.name, it.nick ? el('small', {}, it.nick) : null), el('code', {}, it.alg)),
        el('span', { class: 'tick', html: learned.has(it.id) ? icon('check') : '', title: learned.has(it.id) ? 'Learned' : null })));
    }
    host.append(el('div', { class: 'stack' }, el('div', { class: 'group-head' }, el('h2', {}, g.group), el('span', {}, String(items.length))), list));
  }
  if (!shown) host.append(el('div', { class: 'empty' }, `Nothing in ${cat.label} matches \u201c${learn.q}\u201d.`));
}

function openItem(id, algIndex = 0) {
  const item = ITEMS.get(id); if (!item) return;
  if (!itemsIn(learn.cat).includes(item)) { learn.cat = item.cat; settings.cat = item.cat; saveSettings(); }
  learn.open = { item, algIndex, drill: null };
  ctx = practice;
  resetCase();
  renderLearn();
}
function closeItem() {
  if (learnP) learnP.pause();
  cancelAnimationFrame(drillRaf);
  learn.open = null; learnP = null; ctx = main;
  display(); renderLearn(); resetCaption();
}
function resetCase() {
  const o = learn.open;
  if (learnP) learnP.pause();
  o.setup = setupFor(o.item, { alg: o.item.algs[o.algIndex], focus: settings.focus, auf: o.drill ? o.drill.auf : 0 });
  learnP = null;
  setCube(practice, o.setup.f, o.setup.mask, 'set');
  learnP = new Player(practice, o.setup.moves, updateLearnProgress);
}
function stepItem(delta) {
  const list = itemsIn(learn.cat), i = list.indexOf(learn.open.item);
  const next = list[(i + delta + list.length) % list.length] || list[0];
  openItem(next.id);
}
function algChips(moves) {
  learn.chips = moves.map((n, i) => el('button', { class: 'mv', type: 'button', title: P3.describe(n), onclick: () => learnP && learnP.jump(i) }, n));
  return el('div', { class: 'mvs' }, learn.chips);
}
function renderDetail() {
  const o = learn.open, host = $('learnDetail');
  host.innerHTML = '';
  learn.banner = null; learn.chips = []; learn.transport = null;
  const back = el('button', { class: 'btn sm quiet', type: 'button', html: icon('back') + `All ${catLabel(learn.cat)}`, onclick: closeItem });
  if (o.drill) { renderDrill(host, back); return; }
  const it = o.item, turns = P3.countMoves(o.setup.moves);
  const chk = el('input', { type: 'checkbox', id: 'chkLearned' });
  chk.checked = learned.has(it.id);
  chk.addEventListener('change', () => { if (chk.checked) learned.add(it.id); else learned.delete(it.id); saveLearned(); });
  put(host,
    el('div', { class: 'row' }, back, el('span', { class: 'grow' }),
      el('button', { class: 'btn sm icon', type: 'button', title: 'Previous', 'aria-label': 'Previous', html: icon('back'), onclick: () => stepItem(-1) }),
      el('button', { class: 'btn sm icon', type: 'button', title: 'Next', 'aria-label': 'Next', html: icon('fwd'), onclick: () => stepItem(1) })),
    el('div', { class: 'detail-head' }, el('div', { class: 'thumb', html: diagram(it) }),
      el('div', {}, el('h3', {}, it.nick ? `${it.name} · ${it.nick}` : it.name), el('p', { class: 'meta' }, `${it.group} · ${plural(turns, 'turn')}`),
        el('label', { class: 'check', for: 'chkLearned' }, chk, 'I know this one'))),
    it.note ? el('p', { class: 'note' }, it.note) : null,
    it.kind === 'pattern' ? el('p', { class: 'note' }, 'Starts from a solved cube.') : null,
    algChips(o.setup.moves),
  );
  if (it.algs.length > 1) {
    host.append(el('div', { class: 'stack' }, el('h2', {}, 'Other ways to do it'),
      it.algs.map((a, i) => el('button', { class: 'alt', type: 'button', 'aria-pressed': String(i === o.algIndex), onclick: () => { o.algIndex = i; resetCase(); renderDetail(); } }, a))));
  }
  learn.banner = el('div', { hidden: true });
  const tr = el('div', { class: 'transport' });
  const focusChk = el('input', { type: 'checkbox', id: 'chkFocus' });
  focusChk.checked = settings.focus;
  focusChk.addEventListener('change', () => { settings.focus = focusChk.checked; saveSettings(); resetCase(); updateLearnProgress(); });
  put(host, learn.banner, tr, el('div', { class: 'row wrap' },
    el('button', { class: 'btn sm', type: 'button', onclick: () => { resetCase(); updateLearnProgress(); } }, 'Reset position'),
    it.focus !== 'all' ? el('label', { class: 'check', for: 'chkFocus' }, focusChk, 'Grey out stickers that don\u2019t matter') : null));
  learn.transport = makeTransport(tr, () => learnP);
  updateLearnProgress();
}
function updateLearnProgress() {
  const p = learnP, o = learn.open;
  if (!p || !o || tab !== 'learn') return;
  learn.chips.forEach((c, i) => { c.className = 'mv' + (i < p.index ? ' done' : i === p.index && !p.stuck ? ' next' : ''); });
  const b = learn.banner;
  if (b && !o.drill) {
    b.hidden = false; b.innerHTML = '';
    if (p.offPath) {
      b.className = 'banner warn';
      b.append(el('span', {}, 'That turn isn\u2019t part of this algorithm.'),
        el('button', { class: 'btn sm', type: 'button', onclick: undo, disabled: !practice.history.length }, 'Undo'),
        el('button', { class: 'btn sm', type: 'button', onclick: () => { resetCase(); updateLearnProgress(); } }, 'Reset'));
    } else if (p.index >= p.length) {
      b.className = 'banner good';
      b.append(el('span', {}, o.item.kind === 'pattern' ? 'Pattern made.' : 'Done. Run it again until your hands know it.'),
        el('button', { class: 'btn sm', type: 'button', onclick: () => { resetCase(); updateLearnProgress(); } }, 'Again'),
        el('button', { class: 'btn sm primary', type: 'button', onclick: () => stepItem(1) }, 'Next'));
    } else b.hidden = true;
  }
  if (learn.transport) learn.transport.update();
  refreshHint();
}

// drill: random cases from the current set, timed from the first turn
let drillRaf = 0;
function startDrill() {
  const pool = itemsIn(learn.cat).filter((i) => i.kind === 'case');
  if (!pool.length) return;
  learn.open = { item: pool[0], algIndex: 0, drill: { pool, n: 0, best: null, auf: 0, revealed: false, state: 'ready', t0: 0, ms: 0, onlyLearned: false } };
  ctx = practice;
  nextDrill();
}
function nextDrill() {
  const o = learn.open, d = o.drill;
  let pool = d.onlyLearned ? d.pool.filter((i) => learned.has(i.id)) : d.pool;
  if (!pool.length) pool = d.pool;
  let it;
  do { it = pool[Math.floor(Math.random() * pool.length)]; } while (pool.length > 1 && it === o.item);
  o.item = it; o.algIndex = 0;
  d.auf = it.goal === 'exact' ? 0 : Math.floor(Math.random() * 4);
  d.revealed = false; d.state = 'ready'; d.ms = 0; d.n++;
  cancelAnimationFrame(drillRaf);
  resetCase(); renderLearn(); resetCaption();
}
function renderDrill(host, back) {
  const o = learn.open, d = o.drill, it = o.item;
  const time = el('div', { class: 'timer sm', id: 'drillTime' }, (d.ms / 1000).toFixed(2));
  const only = el('input', { type: 'checkbox', id: 'chkOnly' });
  only.checked = d.onlyLearned;
  only.addEventListener('change', () => { d.onlyLearned = only.checked; });
  host.append(
    el('div', { class: 'row' }, back),
    el('div', { class: 'hud' }, el('div', {}, el('h3', { style: 'font: 700 22px/1.15 var(--font-ui)' }, `${catLabel(learn.cat)} drill`), el('p', { class: 'note' }, `Case ${d.n}${d.best != null ? ` · best ${(d.best / 1000).toFixed(2)} s` : ''}`)), time),
  );
  if (!d.revealed) {
    host.append(el('div', { class: 'empty' },
      el('p', {}, 'Recognise the case and solve it on the cube. The clock starts on your first turn. Lining up the top layer first is part of the job.'),
      el('div', { style: 'margin-top: 12px' }, el('button', { class: 'btn', type: 'button', onclick: () => { d.revealed = true; resetCase(); renderDetail(); } }, 'Show me the algorithm'))));
  } else {
    const done = d.state === 'done';
    const head = el('div', { class: 'detail-head' }, el('div', { class: 'thumb', html: diagram(it) }), el('div', {}, el('h3', {}, it.nick ? `${it.name} · ${it.nick}` : it.name), el('p', { class: 'meta' }, it.group)));
    if (done) {
      put(host, el('div', { class: 'banner good' }, el('span', {}, d.ms ? `Solved in ${(d.ms / 1000).toFixed(2)} s.` : 'Solved.')), head,
        el('div', { class: 'mvs' }, o.setup.moves.map((n) => el('span', { class: 'mv', title: P3.describe(n) }, n))));
    } else {
      const tr = el('div', { class: 'transport' });
      put(host, head, algChips(o.setup.moves), tr);
      learn.transport = makeTransport(tr, () => learnP);
    }
  }
  const again = () => { d.revealed = false; d.state = 'ready'; d.ms = 0; cancelAnimationFrame(drillRaf); resetCase(); renderDetail(); };
  put(host, el('div', { class: 'row wrap' },
    el('button', { class: 'btn primary', type: 'button', onclick: nextDrill }, 'Next case'),
    d.revealed ? el('button', { class: 'btn', type: 'button', onclick: again }, 'Same case again') : null,
    el('label', { class: 'check', for: 'chkOnly' }, only, 'Only ones I know')));
  updateLearnProgress();
}
function learnChanged(source) {
  const o = learn.open;
  if (!o) return;
  const d = o.drill;
  if (d && source !== 'set') {
    if (d.state === 'ready' && source === 'user' && !d.revealed) {
      d.state = 'running'; d.t0 = performance.now();
      const tick = () => { const t = $('drillTime'); if (d.state !== 'running' || !t) return; t.textContent = ((performance.now() - d.t0) / 1000).toFixed(2); drillRaf = requestAnimationFrame(tick); };
      tick();
    }
    if (d.state !== 'done' && goalReached(o.item, practice.f, o.setup.target)) {
      const timed = d.state === 'running';
      d.ms = timed ? performance.now() - d.t0 : 0;
      d.state = 'done';
      if (timed && (d.best == null || d.ms < d.best)) d.best = d.ms;
      d.revealed = true;
      view.whenIdle().then(() => { if (learn.open === o && tab === 'learn') renderDetail(); });
    }
  }
  if (!d || d.revealed) updateLearnProgress();
  updatePill();
}
function initLearn() {
  $('algSearch').addEventListener('input', () => { learn.q = $('algSearch').value; renderList(); });
  $('btnDrill').onclick = startDrill;
}

// ---------- tabs, keys, tools ----------
function setTab(name) {
  if (name === tab) return;
  for (const p of [solveP, learnP]) if (p) p.pause();
  tab = name;
  for (const b of document.querySelectorAll('.tabs button')) b.setAttribute('aria-selected', String(b.dataset.tab === name));
  for (const p of ['play', 'solve', 'setup', 'learn']) $('pane-' + p).hidden = p !== name;
  view.setMode(name === 'setup' ? 'paint' : 'turn');
  ctx = name === 'learn' && learn.open ? practice : main;
  if (name === 'setup') { if (!draftDirty || !draft || draft.length !== main.f.length) { draft = Uint8Array.from(main.f); draftDirty = false; } renderSetup(); }
  if (name === 'solve') renderSolve();
  if (name === 'learn') renderLearn();
  if (name === 'play') updateHud();
  display(); resetCaption();
  refreshHint(); cam.onTab();
  store.set('tab', name);
}

/** Switch to the 2x2, 3x3 or 4x4. Each size keeps its own cube while you are away. */
function setSize(n) {
  if (!SIZES.includes(n) || n === main.P.N) { renderSizeSeg(); return; }
  for (const p of [solveP, learnP]) if (p) p.pause();
  persist();
  clearTimeout(persistTimer); store.set(cubeKey(main.P.N), Array.from(main.f));
  settings.size = n; saveSettings();
  main = mainFor(n);
  if (ctx !== practice) ctx = main;
  scrambleText = ''; timer.reset();
  clearSolution();
  draft = null; draftDirty = false;
  renderPad(); renderSizeSeg();
  if (tab === 'setup') { draft = Uint8Array.from(main.f); renderSetup(); }
  if (tab === 'solve') renderSolve();
  if (tab === 'learn') renderLearn();
  updateHud(); display(); resetCaption();
  solver.warm(n);
  cam.onSize();
}
function renderSizeSeg() {
  for (const b of $('sizeSeg').children) b.setAttribute('aria-pressed', String(+b.dataset.size === main.P.N));
}
function initChrome() {
  document.querySelector('.tabs').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) setTab(b.dataset.tab); });
  $('minimap').innerHTML = netSVG({ n: main.P.N });
  miniSvg = $('minimap').firstElementChild;
  $('sizeSeg').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) setSize(+b.dataset.size); });
  renderSizeSeg();
  const syncTools = () => {
    $('toolMap').setAttribute('aria-pressed', String(settings.map)); $('minimap').hidden = !settings.map;
    $('toolSound').setAttribute('aria-pressed', String(settings.sound)); $('toolSound').innerHTML = icon(settings.sound ? 'sound' : 'mute');
  };
  $('toolMap').innerHTML = icon('map'); $('toolFlip').innerHTML = icon('flip'); $('toolHome').innerHTML = icon('home');
  $('toolMap').onclick = () => { settings.map = !settings.map; saveSettings(); syncTools(); };
  $('toolSound').onclick = () => { settings.sound = !settings.sound; saveSettings(); syncTools(); audio.unlock(); audio.click(); };
  $('toolFlip').onclick = () => view.flipCamera();
  $('toolHome').onclick = () => view.resetCamera();
  syncTools();
  const unlock = () => audio.unlock();
  window.addEventListener('pointerdown', unlock, { passive: true });
  window.addEventListener('keydown', unlock);

  document.addEventListener('keydown', (e) => {
    const t = e.target, k = e.key, low = k.toLowerCase();
    if (t && t.matches && t.matches('input, textarea, select')) return;
    if ((e.ctrlKey || e.metaKey) && low === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
    if ((e.ctrlKey || e.metaKey) && low === 'y') { e.preventDefault(); redo(); return; }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const p = activePlayer();
    if (k === ' ' && p && !(t && t.tagName === 'BUTTON')) { e.preventDefault(); if (p.playing) p.pause(); else p.play(); return; }
    if (k === 'ArrowRight' && p) { e.preventDefault(); p.pause(); p.step(1); return; }
    if (k === 'ArrowLeft' && p) { e.preventDefault(); p.pause(); p.step(-1); return; }
    if (tab === 'setup' || k.length !== 1) return;
    if ('udlrfb'.includes(low)) { e.preventDefault(); userMove(low.toUpperCase() + (e.shiftKey ? "'" : '')); }
    else if ('mes'.includes(low)) { e.preventDefault(); userMove(low.toUpperCase() + (e.shiftKey ? "'" : '')); }
    else if ('xyz'.includes(low)) { e.preventDefault(); userMove(low + (e.shiftKey ? "'" : '')); }
  });

  // keep the shadow in step with the page theme
  const theme = () => {
    const attr = document.documentElement.getAttribute('data-theme');
    const dark = attr ? attr === 'dark' : window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches;
    view.setShadow(dark ? 0.75 : 0.42);
  };
  theme();
  new MutationObserver(theme).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  if (window.matchMedia) matchMedia('(prefers-color-scheme: dark)').addEventListener('change', theme);
}

// ---------- camera: scan a real cube, then follow its turns ----------
const cam = (() => {
  const STILL = 8;            // steady frames (about 0.7 s) before a face is captured
  const SEEN_RUN = 4;         // identical readings before a turn counts
  let camera = null, raf = 0, lastT = 0, sig = '';
  const st = {
    mode: 'off',              // off · starting · scan · follow · setup · learn · error
    error: '', note: '',      // error text; a one-off note for the card
    scan: null,               // the scan in progress
    means: store.get('camColours', null), // this cube's six colours under this light, from the last scan
    seen: null, seenKey: '', seenRun: 0, actedKey: '',
    status: 'look', say: '', synced: false, lostAt: 0,
    trail: [],                // screen states your cube may still be catching up with
    applying: false,
  };
  const P = () => main.P;
  const allowFor = (N) => (N >= 4 ? 2 : N === 3 ? 1 : 0);
  const modeForTab = () => (tab === 'setup' ? 'setup' : tab === 'learn' ? 'learn' : 'follow');
  const errText = (e) => {
    const inFrame = (() => { try { return window.self !== window.top; } catch (_) { return true; } })();
    if (e && (e.name === 'NotAllowedError' || e.name === 'SecurityError' || e.name === 'NotSupported' || e.name === 'InsecureContext')) {
      return inFrame
        ? 'The camera can\u2019t be used while Cube Studio is shown inside another page, such as Claude\u2019s viewer. Open the downloaded copy in Chrome or Edge to use it.'
        : 'Camera access was blocked. Allow the camera for this page in your browser\u2019s site settings, then turn the switch on again.';
    }
    if (e && e.name === 'NotFoundError') return 'No camera was found. Plug one in, then turn the switch on again.';
    if (e && (e.name === 'NotReadableError' || e.name === 'AbortError')) return 'The camera is busy in another app. Close that app, then turn the switch on again.';
    return 'The camera could not start (' + ((e && e.name) || 'unknown error') + ').';
  };

  // ---- on and off ----
  async function turnOn(then) {
    if (camera && camera.on) { if (then) then(); return true; }
    st.mode = 'starting'; st.error = ''; render(true);
    try {
      if (!camera) camera = createCamera($('camVideo'));
      await camera.start();
    } catch (e) {
      st.mode = 'error'; st.error = errText(e); $('camSwitch').checked = false; render(true);
      return false;
    }
    $('camSwitch').checked = true;
    st.mode = modeForTab();
    if (then) then();
    cancelAnimationFrame(raf); raf = requestAnimationFrame(loop);
    render(true);
    return true;
  }
  function turnOff() {
    if (camera) camera.stop();
    cancelAnimationFrame(raf); raf = 0;
    st.mode = 'off'; st.scan = null; st.note = ''; st.error = '';
    $('camSwitch').checked = false;
    refreshHint(); render(true);
  }
  function loop(t) {
    raf = requestAnimationFrame(loop);
    if (t - lastT < 75) return;
    lastT = t;
    tick();
  }

  // ---- one look through the camera ----
  function tick() {
    if (!camera || !camera.ready) return;
    const { w, h } = camera.size;
    const feed = $('camFeed'), ov = $('camOverlay');
    if (ov.width !== w || ov.height !== h) { ov.width = w; ov.height = h; feed.style.setProperty('--ar', `${w} / ${h}`); }
    if (st.mode === 'scan' && st.scan) tickScan();
    else if (st.mode === 'follow') tickFollow();
    else draw(null);
    render();
  }

  // ---- scanning ----
  function startScan() {
    const go = () => {
      st.scan = { N: main.P.N, step: 0, caps: [], prev: null, still: 0, armed: false, hist: [], live: null, flash: 0 };
      st.mode = 'scan'; st.note = '';
      refreshHint(); render(true);
    };
    if (camera && camera.on) go(); else turnOn(go);
  }
  function tickScan() {
    const sc = st.scan, N = sc.N, sample = camera.sample(N);
    if (!sample) return;
    const labs = sample.rgbs.map(rgbToLab);
    const moved = sc.prev ? Math.max(...labs.map((l, i) => dist(l, sc.prev[i]))) : 99;
    sc.prev = labs;
    const flat = sample.rough.filter((r) => r < 70).length >= N * N - 1;
    if (moved < 9 && flat) sc.still++;
    else { sc.still = 0; if (moved > 16) sc.armed = true; }
    sc.hist.push(sample.rgbs); if (sc.hist.length > 4) sc.hist.shift();
    sc.live = readCells(labs, st.means || PROTOS);
    if (sc.armed && sc.still >= STILL && isNewFace(labs)) capture();
    draw(sc.live);
  }
  function isNewFace(labs) {
    const sc = st.scan, S = sc.N * sc.N;
    if (!sc.caps.length) return true;
    const lastLabs = sc.caps[sc.caps.length - 1].labs;
    const differ = labs.filter((l, i) => dist(l, lastLabs[i]) > 20).length;
    if (differ < Math.ceil(S * 0.34)) return false;
    // on a 3x3 every face has its own centre colour
    if (sc.N === 3) return sc.caps.every((c) => dist(c.labs[4], labs[4]) > 16);
    return true;
  }
  function capture() {
    const sc = st.scan;
    if (!sc || sc.step >= 6 || !sc.hist.length) return;
    const k = sc.hist.length, rgbs = sc.hist[0].map((_, i) => [0, 1, 2].map((ch) => Math.round(sc.hist.reduce((a, h) => a + h[i][ch], 0) / k)));
    const step = SCAN_STEPS[sc.step], labs = rgbs.map(rgbToLab);
    sc.caps.push({ rgbs, labs, grid: faceGrid(main.P, step.face, step.up), cells: readCells(labs, st.means || PROTOS) });
    sc.step++; sc.armed = false; sc.still = 0; sc.flash = performance.now();
    audio.click();
    if (sc.step === 6) finishScan(); else render(true);
  }
  function back() {
    const sc = st.scan;
    if (!sc || !sc.caps.length) return;
    sc.caps.pop(); sc.step--; sc.armed = false; sc.still = 0;
    render(true);
  }
  function finishScan() {
    const sc = st.scan, Pz = main.P, rgbs = new Array(Pz.SIZE);
    for (const c of sc.caps) c.grid.forEach((fi, k) => { rgbs[fi] = c.rgbs[k]; });
    const res = classifyCube(rgbs, sc.N, (g) => Pz.validate(g, COLOR_NAMES).ok);
    st.means = res.means; store.set('camColours', res.means);
    st.scan = null;
    st.note = res.valid
      ? 'Scanned. Check the colours against your cube and fix any by painting, then press Solve this position.'
      : 'Scanned, but some colours don\u2019t add up. The list below says what. Fix them by painting, or scan again in brighter, even light.';
    if (tab !== 'setup') setTab('setup');
    st.mode = 'setup';
    setDraft(res.f, true);
    render(true);
  }
  function cancelScan() { st.scan = null; st.mode = modeForTab(); refreshHint(); render(true); }

  // ---- following your turns ----
  function tickFollow() {
    const Pz = main.P, N = Pz.N, sample = camera.sample(N);
    if (!sample) return;
    const cells = readCells(sample.rgbs.map(rgbToLab), st.means || PROTOS);
    const seen = cells.map((c) => (c.sure >= 0.3 ? c.c : -1)), key = seen.join(',');
    st.seen = seen;
    if (key === st.seenKey) st.seenRun++; else { st.seenKey = key; st.seenRun = 1; }
    draw(cells.map((c, i) => ({ c: seen[i], sure: c.sure })));
    const unsure = seen.filter((x) => x < 0).length, allow = allowFor(N);
    if (st.seenRun < SEEN_RUN || unsure > allow) { if (st.seenRun >= SEEN_RUN * 4 && unsure > allow) setStatus('look'); return; }
    if (view.busy || key === st.actedKey) return;
    if (tab === 'solve' && solveUI.status === 'working') return;   // wait for the route before following turns
    st.actedKey = key;
    // is your cube still catching up with a turn made on screen?
    const now = frontColours(Pz, main.f);
    if (st.trail.length && !sameish(seen, now, allow)) {
      const t = st.trail.find((x) => sameish(seen, frontColours(Pz, x.f), allow));
      if (t) { setStatus('behind', t.names); return; }
    }
    const p = tab === 'solve' && solveP && !solveP.stuck && solveP.c === main ? solveP : null;
    const e = explain(Pz, main.f, seen, p ? p.states.slice(p.index) : null, allow);
    if (e.kind === 'same') { st.trail = []; st.synced = true; setStatus('good'); return; }
    if (e.kind === 'path') { apply(p.moves.slice(p.index, p.index + e.to)); setStatus('good'); return; }
    if (e.kind === 'move') { apply([e.name]); setStatus('good'); return; }
    if (e.kind === 'unclear') { setStatus('unclear'); return; }
    if (e.kind === 'turned') { setStatus('turned'); return; }
    st.lostAt = performance.now(); setStatus(st.synced ? 'lost' : 'unsynced');
  }
  const sameish = (seen, want, allow) => { let u = 0; for (let i = 0; i < want.length; i++) { if (seen[i] < 0) { if (++u > allow) return false; } else if (seen[i] !== want[i]) return false; } return true; };
  function apply(names) {
    st.applying = true;
    try { execute(names, { source: 'user' }); } finally { st.applying = false; }
    st.trail = []; st.synced = true;
  }
  function setStatus(kind, extra) { st.status = kind; st.statusExtra = extra || null; render(); }

  // ---- drawing on the video ----
  function draw(cells) {
    const ov = $('camOverlay'), g = ov.getContext('2d'), gd = camera.guide();
    g.clearRect(0, 0, ov.width, ov.height);
    if (!gd.side) return;
    const N = st.mode === 'scan' && st.scan ? st.scan.N : main.P.N, cell = gd.side / N, lw = Math.max(2, gd.side / 140);
    // darken around the square
    g.fillStyle = 'rgba(4, 6, 10, 0.5)';
    g.beginPath(); g.rect(0, 0, ov.width, ov.height); g.roundRect(gd.x, gd.y, gd.side, gd.side, cell * 0.18); g.fill('evenodd');
    // the square and its grid
    const flash = st.scan && performance.now() - st.scan.flash < 350;
    g.lineWidth = lw * (flash ? 2.5 : 1.4); g.strokeStyle = flash ? '#46d08f' : 'rgba(255,255,255,0.95)';
    g.beginPath(); g.roundRect(gd.x, gd.y, gd.side, gd.side, cell * 0.18); g.stroke();
    g.lineWidth = lw * 0.6; g.strokeStyle = 'rgba(255,255,255,0.35)';
    g.beginPath();
    for (let k = 1; k < N; k++) { g.moveTo(gd.x + k * cell, gd.y); g.lineTo(gd.x + k * cell, gd.y + gd.side); g.moveTo(gd.x, gd.y + k * cell); g.lineTo(gd.x + gd.side, gd.y + k * cell); }
    g.stroke();
    // what the camera reads in each cell
    if (cells) cells.forEach((c, i) => {
      const cx = gd.x + (i % N + 0.5) * cell, cy = gd.y + (Math.floor(i / N) + 0.5) * cell, r = cell * 0.13;
      g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2);
      if (c.c >= 0 && c.sure >= 0.3) {
        g.lineWidth = lw * 2.6; g.strokeStyle = 'rgba(8, 10, 14, 0.75)'; g.stroke();
        g.lineWidth = lw * 1.1; g.strokeStyle = '#fff'; g.stroke();
        g.fillStyle = STICKER_HEX[c.c]; g.fill();
      }
      else { g.lineWidth = lw; g.strokeStyle = 'rgba(255,255,255,0.7)'; g.setLineDash([lw * 2, lw * 2]); g.stroke(); g.setLineDash([]); }
    });
    // holding still: a ring fills up until the face is taken
    if (st.mode === 'scan' && st.scan && st.scan.armed && st.scan.still > 1) {
      const f = Math.min(1, st.scan.still / STILL);
      g.lineWidth = lw * 2.2; g.strokeStyle = '#46d08f';
      g.beginPath(); g.arc(gd.x + gd.side - cell * 0.02, gd.y + cell * 0.02, cell * 0.16, -Math.PI / 2, -Math.PI / 2 + f * Math.PI * 2); g.stroke();
    }
    // the next turn, drawn on your own cube
    if (st.mode === 'follow' && settings.arrows) {
      const p = activePlayer();
      if (p && p.c === main && !p.stuck && p.index < p.length) drawArrows(g, gd, N, main.P.MOVES[p.moves[p.index]]);
    }
  }
  function drawArrows(g, gd, N, move) {
    const cell = gd.side / N, cx = gd.x + gd.side / 2, cy = gd.y + gd.side / 2;
    const X = (x) => cx + x * cell, Y = (y) => cy - y * cell;
    for (const it of arrowsFor(main.P, move)) {
      if (it.face !== 2) continue; // only the side facing the camera
      for (const [colour, wide] of [['rgba(255,255,255,0.95)', 1.7], ['#14161d', 1]]) {
        g.strokeStyle = g.fillStyle = colour; g.lineCap = 'round'; g.lineJoin = 'round';
        const w = cell * 0.17 * wide, hw = cell * 0.27 * (wide > 1 ? 1.25 : 1), hl = cell * 0.36 * (wide > 1 ? 1.15 : 1);
        g.lineWidth = w;
        let tip, dir;
        if (it.kind === 'line') {
          const half = N / 2 - 0.3, d = [it.dir[0], -it.dir[1]];
          const a = [X(it.at[0] - it.dir[0] * half), Y(it.at[1] - it.dir[1] * half)];
          tip = [X(it.at[0] + it.dir[0] * half), Y(it.at[1] + it.dir[1] * half)];
          dir = d;
          g.beginPath(); g.moveTo(...a); g.lineTo(tip[0] - d[0] * hl * 0.9, tip[1] - d[1] * hl * 0.9); g.stroke();
        } else {
          const r = Math.max(0.62, N * 0.3) * cell, a0 = 0.42 * Math.PI, a1 = a0 + 1.42 * Math.PI;
          // canvas y points down, so a counter-clockwise turn of the face runs the other way on screen
          const sgn = it.ccw ? -1 : 1, ang = (a) => sgn * a;
          g.beginPath(); g.arc(cx, cy, r, ang(a0), ang(a1 - 0.12), !it.ccw ? false : true); g.stroke();
          const e = ang(a1);
          tip = [cx + r * Math.cos(e), cy + r * Math.sin(e)];
          dir = it.ccw ? [Math.sin(e), -Math.cos(e)] : [-Math.sin(e), Math.cos(e)];
          tip = [tip[0] + dir[0] * hl * 0.55, tip[1] + dir[1] * hl * 0.55];
        }
        const n = [-dir[1], dir[0]], b = [tip[0] - dir[0] * hl, tip[1] - dir[1] * hl];
        g.beginPath(); g.moveTo(...tip); g.lineTo(b[0] + n[0] * hw, b[1] + n[1] * hw); g.lineTo(b[0] - n[0] * hw, b[1] - n[1] * hw); g.closePath(); g.fill();
      }
      if (it.double) { // "2" for a half turn, written the right way round on the mirrored picture
        const at = it.kind === 'arc' ? [cx, cy] : [X(it.at[0] - it.dir[1] * 0.42), Y(it.at[1] + it.dir[0] * 0.42)];
        g.save(); g.translate(at[0], at[1]); g.scale(-1, 1);
        g.fillStyle = '#14161d'; g.beginPath(); g.arc(0, 0, cell * 0.2, 0, Math.PI * 2); g.fill();
        g.fillStyle = '#fff'; g.font = `700 ${Math.round(cell * 0.26)}px system-ui, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('2', 0, cell * 0.02);
        g.restore();
      }
    }
  }

  // ---- the card ----
  const mini = (cols, N) => el('div', { class: 'mini', style: `grid-template-columns: repeat(${N}, 1fr)` }, cols.map((c) => el('i', { class: c == null ? '' : c < 0 ? 'kq' : 'k' + c })));
  function render(force) {
    const box = $('cam');
    const show = st.mode !== 'off';
    const scanning = st.mode === 'scan' && st.scan;
    const sc = st.scan, N = scanning ? sc.N : main.P.N, S = N * N;
    let title = 'Camera', say = '', more = '', dot = '', faces = [], actions = [];
    const btn = (label, fn, cls = 'sm') => el('button', { class: 'btn ' + cls, type: 'button', onclick: fn }, label);
    if (st.mode === 'error') { title = 'Camera off'; say = st.error; dot = 'bad'; actions = [btn('Close', () => { st.mode = 'off'; render(true); })]; }
    else if (st.mode === 'starting') { title = 'Starting the camera\u2026'; say = 'Your browser may ask for permission first.'; }
    else if (scanning) {
      const step = SCAN_STEPS[Math.min(sc.step, 5)];
      title = `Scan · side ${Math.min(sc.step + 1, 6)} of 6`;
      say = step.say;
      more = (sc.step === 0 && !sc.armed ? 'Fill the square with the side, stickers lined up with the grid. ' : '') + step.more + ' It is taken when you hold still.';
      dot = sc.still > 2 ? 'good' : 'warn';
      faces = SCAN_STEPS.map((_, k) => {
        const cap = sc.caps[k], cells = cap ? cap.cells.map((c) => c.c) : k === sc.step && sc.live ? sc.live.map((c) => (c.sure >= 0.3 ? c.c : -1)) : new Array(S).fill(null);
        return el('figure', { class: k === sc.step ? 'now' : '' }, mini(cells, N), el('figcaption', {}, String(k + 1)));
      });
      actions = [btn('Take this side', capture, 'sm primary'), btn('Back', back), btn('Cancel', cancelScan, 'sm quiet')];
      actions[1].disabled = !sc.caps.length;
    } else if (st.mode === 'setup') {
      title = 'Camera';
      say = st.note || `Scan your ${N}\u00d7${N}: show the camera each side in turn and the colours fill in here.`;
      dot = st.note ? 'good' : '';
      actions = [btn('Scan my cube', startScan, 'sm primary')];
    } else if (st.mode === 'learn') {
      say = 'The camera follows your cube on the Play and Solve tabs.';
    } else if (st.mode === 'follow') {
      title = 'Following your cube';
      const p = tab === 'solve' && solveP && solveP.c === main ? solveP : null;
      const next = p && !p.stuck && p.index < p.length ? p.moves[p.index] : null;
      const invisible = next && frontColours(main.P, main.f).join() === frontColours(main.P, p.states[p.index + 1]).join();
      const k = st.status;
      if (k === 'good' || k === 'look') {
        dot = k === 'good' ? 'good' : 'warn';
        if (next) {
          say = `Next <b>${next}</b> ${main.P.describe(next).toLowerCase()}.`;
          more = invisible ? 'The camera can\u2019t see this turn from the front. Press \u2192 or Step forward once you\u2019ve made it.' : 'Make it on your cube; the screen follows.';
        } else if (p && p.half) {
          say = `Part way. Finish the turn: <b>${p.moves[p.index]}</b>.`;
          more = 'Or turn it back, and the screen goes back too.';
        } else if (p && p.offPath) {
          dot = 'warn'; say = 'That turn wasn\u2019t on the route.';
          more = 'Undo it on your cube and the screen follows you back, or press Solve again to get a new route from here.';
        } else if (p && p.index >= p.length) say = 'Solved. Nice work.';
        else say = k === 'good' ? 'In step with your cube. Turn it and the screen turns too.' : 'Hold the front of your cube in the square, top side up.';
        if (k === 'look' && !(p && p.stuck)) more = 'Hold the front of your cube in the square, top side up, like the cube on screen.';
      } else if (k === 'behind') {
        dot = 'warn';
        const names = st.statusExtra;
        say = names && names.length === 1 ? `Make the same turn on your cube: <b>${names[0]}</b>.` : 'The screen is ahead of your cube. Make the same turns on your cube, or scan it again.';
      } else if (k === 'unclear') { dot = 'warn'; say = 'I couldn\u2019t tell which turn that was.'; more = 'Turn it back, or make the same turn on screen.'; }
      else if (k === 'turned') {
        dot = 'warn'; say = 'Your cube is held a different way from the screen.';
        const g = (face) => main.f[faceGrid(main.P, face)[(S - 1) / 2]];
        more = N === 3 ? `Hold it with ${COLOR_NAMES[g(2)]} facing the camera and ${COLOR_NAMES[g(0)]} on top, like the cube on screen.` : 'Turn the whole cube until the side facing the camera matches the Screen picture, top side up.';
      }
      else if (k === 'unsynced') { dot = 'bad'; say = 'The screen doesn\u2019t match your cube yet.'; more = 'Scan your cube so the screen starts from the same position.'; actions = [btn('Scan my cube', startScan, 'sm primary')]; }
      else if (k === 'lost') { dot = 'bad'; say = 'Your cube and the screen differ.'; more = 'Hold it with the same front and top as on screen. If a turn was missed, undo it on your cube, or scan again.'; actions = [btn('Scan again', startScan, 'sm')]; }
      faces = [
        el('figure', {}, mini(frontColours(main.P, main.f), N), el('figcaption', {}, 'Screen')),
        el('figure', {}, mini(st.seen && st.seen.length === S ? st.seen : new Array(S).fill(null), N), el('figcaption', {}, 'Camera')),
      ];
    }
    const key = [st.mode, title, say, more, dot, scanning ? sc.step + ':' + (sc.live || []).map((c) => (c.sure >= 0.3 ? c.c : -1)).join('') : '', st.seen ? st.seen.join('') : '', main.f.join('')].join('|');
    if (!force && key === sig) return;
    sig = key;
    box.hidden = !show;
    box.className = 'cam ' + (scanning ? 'scan' : 'follow');
    box.dataset.status = st.mode === 'follow' ? st.status : '';
    $('camFeed').hidden = !(camera && camera.on) || st.mode === 'error';
    $('camTitle').textContent = title;
    $('camSay').innerHTML = say; $('camMore').textContent = more;
    $('camDot').dataset.state = dot;
    put(Object.assign($('camFaces'), { innerHTML: '' }), faces);
    put(Object.assign($('camActions'), { innerHTML: '' }), actions);
  }

  return {
    state: st,
    get on() { return !!(camera && camera.on); },
    init() {
      $('camSwitch').addEventListener('change', (e) => { if (e.target.checked) turnOn(); else turnOff(); });
      $('edScan').innerHTML = icon('camera') + 'Scan your cube with the camera';
      $('edScan').onclick = startScan;
      render(true);
    },
    startScan, capture, back, cancelScan, turnOn, turnOff, tick,
    beforeChange(prev, names) {
      if (st.applying || !camera || !camera.on) return;
      st.trail.unshift({ f: prev, names: names && names.length === 1 ? names : null });
      st.trail.length = Math.min(st.trail.length, 4);
      st.actedKey = '';
    },
    onSet() { st.trail = []; st.synced = false; st.actedKey = ''; },
    onTab() {
      if (st.mode === 'off' || st.mode === 'error' || st.mode === 'starting') return;
      if (st.mode === 'scan' && st.scan) { render(true); return; }
      st.mode = modeForTab(); st.actedKey = '';
      if (st.mode !== 'setup') st.note = '';
      render(true);
    },
    onSize() { if (st.scan) cancelScan(); st.synced = false; st.trail = []; st.actedKey = ''; st.seen = null; render(true); },
    onProgress() { render(); },
  };
})();

// ---------- boot ----------
// three.js ships beside the page; the CDNs are only a fallback if that copy is missing.
const THREE_FALLBACKS = [
  'https://cdnjs.cloudflare.com/ajax/libs/three.js/0.160.0/three.min.js',
  'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.min.js',
];
async function loadThree() {
  const add = (src) => new Promise((res) => {
    const s = document.createElement('script');
    s.src = src; s.onload = () => res(!!window.THREE); s.onerror = () => res(false);
    document.head.append(s);
  });
  if (window.THREE) return true;
  for (const src of THREE_FALLBACKS) if (await add(src)) return true;
  return false;
}
const hooks = {
  onMoveStart: showMove,
  onUserTurn: (name) => execute([name], { source: 'user', visual: false }),
  onPaint: paintAt,
  onGesture: () => audio.unlock(),
  onGrab: () => { for (const p of [solveP, learnP]) if (p) p.pause(); },
};
const stubView = () => ({
  enqueue: (m) => { showMove(m); return Promise.resolve(); }, flush() {}, setState() {}, whenIdle: () => Promise.resolve(),
  nudge() {}, resetCamera() {}, flipCamera() {}, spin() {}, setMode() {}, setShadow() {}, setPuzzle() {}, setHint() {}, busy: false,
});

async function start(saved) {
  saved = saved || {};
  const size = SIZES.includes(saved.size) ? saved.size : saved.f && saved.f.length === 54 ? 3 : settings.size;
  settings.size = size;
  main = mainFor(size, saved.f && saved.f.length === 6 * size * size ? saved.f : null);
  ctx = main;
  const ok = await loadThree();
  try { if (!ok) throw new Error('three.js did not load'); view = createView($('gl'), hooks); }
  catch (err) { console.error(err); $('nogl').hidden = false; $('gl').hidden = true; view = stubView(); }
  initChrome(); initPlay(); initSolve(); initSetup(); initLearn(); cam.init();
  timer.draw(); updateHud(); display(); resetCaption();
  const wanted = (saved && saved.tab) || 'play';
  if (wanted !== 'play' && ['solve', 'setup', 'learn'].includes(wanted)) setTab(wanted);
  window.cubeStudio = {
    get main() { return main; }, practice, execute, setTab, setSize, openItem, runSolve, settings, timer, solveUI, learn,
    get view() { return view; }, get solveP() { return solveP; }, get learnP() { return learnP; }, get draft() { return draft; }, puzzle, cam,
  };
}

const hot = window.claude && window.claude.hot;
if (hot && hot.snapshot) hot.snapshot(() => ({ f: Array.from(main.f), tab, size: main.P.N }));
if (hot && hot.ready) hot.ready(start); else start((hot && hot.data) || {});
