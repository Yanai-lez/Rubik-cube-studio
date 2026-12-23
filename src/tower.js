// tower.js — the 2×2×4 screen: 3D view, painting, camera scan and step-by-step solution.
import { STICKERS, MOVE_GEOM } from './cuboid.js';
import { FACES, GRID, COLOR_NAMES, heldName, describe, normalize, solvedState, applyAll } from './tower-state.js';
import { initLanguage } from './i18n.js';
import { rgbToLab, dist, PROTOS } from './vision.js';

const $ = (id) => document.getElementById(id);
const HEX = ['#f5f5f2', '#e2223a', '#10b15a', '#ffd60a', '#ff8412', '#1c5fe6'];
const BLANK = '#8a909c';

let state = solvedState();      // what the 3D tower shows
let painted = state.slice();    // the net being edited
let brush = 0;
let solution = null;            // { start, moves, index }
let busy = false, playing = false, version = 0;

// ---------- 3D ----------
let draw = () => {}, animate = async () => {};
function setup3D() {
  const T = window.THREE, canvas = $('gl');
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(30, 1, 0.1, 100);
  camera.position.set(0, 0, 12.5);
  const view = new T.Group(), upright = new T.Group();
  upright.rotation.x = -Math.PI / 2; // model z is up, as held
  view.add(upright); scene.add(view);
  let yaw = -0.6, pitch = 0.42;
  const body = new T.MeshBasicMaterial({ color: 0x101218 });
  const box = new T.BoxGeometry(0.97, 0.97, 0.97), tile = new T.PlaneGeometry(0.82, 0.82);
  const cubies = new Map(), tiles = [];
  STICKERS.forEach((s, i) => {
    const key = s.p.join();
    if (!cubies.has(key)) {
      const g = new T.Group(); g.userData.p = s.p; g.add(new T.Mesh(box, body));
      g.children[0].position.set(s.p[0] / 2, s.p[1] / 2, s.p[2] / 2);
      upright.add(g); cubies.set(key, g);
    }
    const m = new T.Mesh(tile, new T.MeshBasicMaterial({ toneMapped: false }));
    m.position.set(...s.p.map((v, k) => v / 2 + s.n[k] * 0.49));
    m.lookAt(...s.p.map((v, k) => v / 2 + s.n[k] * 2));
    cubies.get(key).add(m); tiles[i] = m;
  });
  const render = () => {
    view.rotation.set(pitch, yaw, 0);
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (canvas.width !== Math.round(w * renderer.getPixelRatio()) || canvas.height !== Math.round(h * renderer.getPixelRatio())) {
      renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
    }
    renderer.render(scene, camera);
  };
  draw = () => { tiles.forEach((m, i) => m.material.color.set(HEX[state[i]] || BLANK)); render(); };
  animate = (name) => new Promise((done) => {
    const g = MOVE_GEOM[name], axis = new T.Vector3().setComponent(g.axis, 1);
    const total = (g.turns === 3 ? -1 : g.turns) * Math.PI / 2;
    const moving = [...cubies.values()].filter((c) => g.slab.includes(c.userData.p[g.axis]));
    const t0 = performance.now(), ms = 420;
    const step = (now) => {
      const k = Math.min(1, (now - t0) / ms);
      moving.forEach((c) => c.quaternion.setFromAxisAngle(axis, total * (k * (2 - k))));
      render();
      if (k < 1) return requestAnimationFrame(step);
      moving.forEach((c) => c.quaternion.identity());
      done();
    };
    requestAnimationFrame(step);
  });
  let last = null;
  canvas.addEventListener('pointerdown', (e) => { last = [e.clientX, e.clientY]; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', (e) => {
    if (!last) return;
    yaw += (e.clientX - last[0]) * 0.012; pitch = Math.max(-1.2, Math.min(1.2, pitch + (e.clientY - last[1]) * 0.012));
    last = [e.clientX, e.clientY]; render();
  });
  canvas.addEventListener('pointerup', () => { last = null; });
  canvas.addEventListener('pointercancel', () => { last = null; });
  addEventListener('resize', render);
}

const say = (text) => { $('status').textContent = text; };

// ---------- solving ----------
const worker = (() => {
  try {
    const src = $('towerWorker').textContent;
    return new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
  } catch (_) { return null; }
})();
let jobs = 0;
const waiting = new Map();
if (worker) {
  worker.onmessage = (e) => { const f = waiting.get(e.data.id); waiting.delete(e.data.id); if (f) f(e.data); };
  worker.onerror = () => { waiting.forEach((f) => f({ error: true })); waiting.clear(); };
  worker.postMessage({ warm: true });
}

/** Every change of the puzzle throws away a solution that belongs to the old one. */
function changed(next) {
  state = next; version++; solution = null; playing = false;
  $('player').hidden = true; $('solve').disabled = false;
  draw();
}

function solve() {
  if (busy) return;
  const n = normalize(state);
  if (n.error) return say(n.error);
  if (!worker) return say('This browser cannot compute a solution.');
  const id = ++jobs, at = version;
  $('solve').disabled = true; say('Computing a solution… The first time takes a few seconds.');
  waiting.set(id, (r) => {
    if (at !== version) return;
    $('solve').disabled = false;
    if (r.error) return say('This position is impossible on a real tower. Check the painting (two squares are probably swapped).');
    if (!r.moves.length) return say('The tower is already solved.');
    solution = { start: state.slice(), moves: r.moves, index: 0 };
    say(`Found a solution of ${r.moves.length} moves${r.optimal ? ' (the shortest)' : ''}. Hold the tower the way you painted it.`);
    $('player').hidden = false; showStep();
  });
  worker.postMessage({ id, state: n.state });
}

function showStep() {
  const { moves, index } = solution, m = moves[index];
  $('moveName').textContent = m ? heldName(m) : '✓';
  $('moveText').textContent = m ? `Move ${index + 1} of ${moves.length}. ${describe(m)}` : 'Solved!';
  $('moves').replaceChildren(...moves.map((x, i) => { const s = document.createElement('span'); s.textContent = heldName(x); if (i === index) s.className = 'now'; return s; }));
  $('prev').disabled = index === 0; $('next').disabled = index === moves.length;
  $('play').textContent = playing ? 'Stop playing' : 'Play moves';
}

async function step(dir) {
  if (busy || !solution) return;
  const s = solution, at = version;
  if ((dir > 0 && s.index >= s.moves.length) || (dir < 0 && s.index === 0)) return;
  busy = true;
  let name = s.moves[dir > 0 ? s.index : s.index - 1];
  if (dir < 0 && !name.endsWith('2')) name = name.endsWith("'") ? name.slice(0, -1) : name + "'";
  await animate(name);
  busy = false;
  if (at !== version) return draw();
  s.index += dir;
  state = applyAll(s.start, s.moves.slice(0, s.index));
  draw(); showStep();
}

async function play() {
  if (!solution) return;
  playing = !playing; showStep();
  const s = solution;
  while (playing && solution === s && s.index < s.moves.length) { await step(1); await new Promise((r) => setTimeout(r, 250)); }
  if (solution === s) { playing = false; showStep(); }
}

// ---------- painting ----------
const cells = [];
function buildNet() {
  const place = { top: [1, 2], left: [2, 1], front: [2, 2], right: [2, 3], back: [2, 4], bottom: [3, 2] };
  for (const f of FACES) {
    const box = document.createElement('div');
    box.className = 'face'; box.style.gridRow = place[f.id][0]; box.style.gridColumn = place[f.id][1];
    const label = document.createElement('b'); label.textContent = f.name; box.append(label);
    GRID[f.id].flat().forEach((i, k) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.onclick = () => { painted[i] = brush; paintNet(); };
      cells[i] = { b, face: f.name, k };
      box.append(b);
    });
    $('net').append(box);
  }
  COLOR_NAMES.forEach((name, c) => {
    const b = document.createElement('button');
    b.type = 'button'; b.style.background = HEX[c]; b.setAttribute('aria-label', name); b.setAttribute('aria-pressed', String(c === brush));
    b.onclick = () => { brush = c; [...$('palette').children].forEach((x, k) => x.setAttribute('aria-pressed', String(k === c))); };
    $('palette').append(b);
  });
  paintNet();
}
function paintNet() {
  cells.forEach(({ b, face, k }, i) => {
    b.style.background = HEX[painted[i]] || BLANK;
    b.setAttribute('aria-label', `${face}, sticker ${k + 1}: ${COLOR_NAMES[painted[i]] || 'empty'}`);
  });
}

// ---------- camera ----------
const SCAN = [
  ['front', 'Hold the tower standing and photograph the face in front of you.'],
  ['right', 'Turn the whole tower so the right face points at the camera (keep it standing).'],
  ['back', 'Keep turning the same way: the back face.'],
  ['left', 'Keep turning: the left face.'],
  ['top', 'Return to the front face, then tip the top of the tower toward the camera.'],
  ['bottom', 'Return to the front face, then tip the bottom of the tower toward the camera.'],
];
let stream = null, shot = 0, labs = [], seen = null, timer = 0, sampleRect = null;
const video = $('video'), grab = document.createElement('canvas');

function faceSpec() { return FACES.find((f) => f.id === SCAN[shot][0]); }
function layoutGuide() {
  const f = faceSpec(), w = video.clientWidth, h = video.clientHeight;
  if (!w || !h) return;
  const cell = Math.min((w * 0.8) / f.cols, (h * 0.86) / f.rows, w * 0.27);
  const gw = cell * f.cols, gh = cell * f.rows, g = $('guide');
  Object.assign(g.style, { left: (w - gw) / 2 + 'px', top: (h - gh) / 2 + 'px', width: gw + 'px', height: gh + 'px', gridTemplateColumns: `repeat(${f.cols}, 1fr)` });
  if (g.children.length !== f.cols * f.rows) g.replaceChildren(...Array.from({ length: f.cols * f.rows }, () => document.createElement('i')));
  const k = video.videoWidth / w;
  sampleRect = { x: ((w - gw) / 2) * k, y: ((h - gh) / 2) * k, w: gw * k, h: gh * k, cols: f.cols, rows: f.rows };
}
/** Median colour of the middle of each cell. */
function sample() {
  if (!stream || !video.videoWidth || !sampleRect) return null;
  const r = sampleRect, S = 24;
  grab.width = r.cols * S; grab.height = r.rows * S;
  const g = grab.getContext('2d', { willReadFrequently: true });
  g.drawImage(video, r.x, r.y, r.w, r.h, 0, 0, grab.width, grab.height);
  const out = [];
  for (let row = 0; row < r.rows; row++) for (let col = 0; col < r.cols; col++) {
    const d = g.getImageData(col * S + 7, row * S + 7, 10, 10).data, ch = [[], [], []];
    for (let p = 0; p < d.length; p += 4) { ch[0].push(d[p]); ch[1].push(d[p + 1]); ch[2].push(d[p + 2]); }
    out.push(ch.map((a) => a.sort((x, y) => x - y)[a.length >> 1]));
  }
  return out;
}
const nearest = (lab) => PROTOS.reduce((best, p, c) => (dist(lab, p) < dist(lab, PROTOS[best]) ? c : best), 0);
function tick() {
  layoutGuide();
  const rgbs = sample();
  seen = rgbs && rgbs.map(rgbToLab);
  if (seen) [...$('guide').children].forEach((i, k) => i.style.setProperty('--seen', HEX[nearest(seen[k])]));
}
async function camStart() {
  if (stream) return;
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { $('scanText').textContent = 'The browser does not allow camera access (a secure site is required).'; return; }
  $('camStart').disabled = true;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
    video.srcObject = stream;
    await video.play().catch(() => {});
  } catch (e) {
    $('scanText').textContent = e.name === 'NotAllowedError' ? 'Camera permission was not given.' : 'Could not open the camera.';
    return;
  } finally { $('camStart').disabled = false; }
  shot = 0; labs = [];
  $('videoWrap').hidden = false; $('shoot').hidden = false; $('camStop').hidden = false; $('camStart').hidden = true;
  $('scanText').textContent = `1 of 6. ${SCAN[0][1]}`;
  timer = setInterval(tick, 200);
}
function camStop(message) {
  clearInterval(timer);
  if (stream) stream.getTracks().forEach((t) => t.stop());
  stream = null; video.srcObject = null; sampleRect = null;
  $('videoWrap').hidden = true; $('shoot').hidden = true; $('camStop').hidden = true; $('camStart').hidden = false;
  if (message) $('scanText').textContent = message;
}
function shoot() {
  tick();
  if (!seen) return;
  GRID[SCAN[shot][0]].flat().forEach((i, k) => { labs[i] = seen[k]; painted[i] = nearest(seen[k]); });
  paintNet();
  shot++;
  if (shot < SCAN.length) { $('guide').replaceChildren(); $('scanText').textContent = `${shot + 1} of 6. ${SCAN[shot][1]}`; return; }
  camStop('The scan is done. Check the painting above, fix wrong squares and tap "Apply to the tower".');
  $('net').scrollIntoView({ behavior: 'smooth', block: 'center' });
}

// ---------- buttons ----------
$('scramble').onclick = () => {
  const names = Object.keys(MOVE_GEOM);
  changed(applyAll(solvedState(), Array.from({ length: 30 }, () => names[(Math.random() * names.length) | 0])));
  painted = state.slice(); paintNet(); say('The tower is scrambled. Tap "Solve it".');
};
$('reset').onclick = () => { changed(solvedState()); painted = state.slice(); paintNet(); say(''); };
$('solve').onclick = solve;
$('prev').onclick = () => { playing = false; step(-1); };
$('next').onclick = () => { playing = false; step(1); };
$('play').onclick = play;
$('blank').onclick = () => { painted = painted.map(() => -1); paintNet(); };
$('apply').onclick = () => {
  const n = normalize(painted);
  if (n.error) { say(n.error); } else { changed(painted.slice()); say('The painting was applied. Tap "Solve it".'); }
  $('status').scrollIntoView({ behavior: 'smooth', block: 'center' });
};
$('camStart').onclick = camStart;
$('shoot').onclick = shoot;
$('camStop').onclick = () => camStop('The scan was stopped.');
addEventListener('pagehide', () => camStop());

initLanguage();
buildNet();
try { setup3D(); draw(); } catch (_) { say('The 3D view did not load. Painting and solving still work.'); }
