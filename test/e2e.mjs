// End-to-end checks: drives the built page (dist/index.html) in headless Chromium with real mouse and keyboard input.
// Run with: node test/e2e.mjs [section ...]      sections: boot play drag solve setup learn misc sizes camera
import { createRequire } from 'node:module';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { MOVES, FACELETS, solvedState, apply, applyAll, equal, isSolved, parseAlg, invert, randomState, validate } from '../src/cube.js';
import { CATEGORIES, ITEMS, itemsIn, setupFor, goalReached } from '../src/algs.js';
import { puzzle } from '../src/nxn.js';
import { SCAN_STEPS, faceGrid, frontColours, explain } from '../src/vision.js';

const { chromium } = createRequire(import.meta.url)('playwright');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SHOTS = process.env.SHOTS || path.join(os.tmpdir(), 'cube-shots');
fs.mkdirSync(SHOTS, { recursive: true });
const THREE_LOCAL = path.join(ROOT, 'node_modules/three/build/three.min.js');

const results = [];
let section = '';
function check(name, ok, detail = '') {
  results.push({ section, name, ok: !!ok, detail });
  console.log(`${ok ? '  ok  ' : '  FAIL'} ${section}: ${name}${!ok && detail ? '  -> ' + detail : ''}`);
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const alg = (s) => parseAlg(s).moves;
const N = [[0, 1, 0], [1, 0, 0], [0, 0, 1], [0, -1, 0], [-1, 0, 0], [0, 0, -1]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

let browser;
async function open({ width = 1360, height = 860, dark = false, scale = 1, init = null, touch = false, cdnFail = false, keepStorage = null } = {}) {
  const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;
  if (!browser) browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'], proxy: proxy ? { server: proxy } : undefined });
  const ctx = keepStorage || await browser.newContext({ viewport: { width, height }, deviceScaleFactor: scale, colorScheme: dark ? 'dark' : 'light', ignoreHTTPSErrors: true, hasTouch: touch, isMobile: touch });
  const page = await ctx.newPage();
  const logs = [];
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/deprecated|ReadPixels|GPU stall|Failed to load resource/.test(m.text())) logs.push(m.type() + ': ' + m.text()); });
  page.on('pageerror', (e) => logs.push('PAGEERROR: ' + e.message + ' ' + (e.stack || '').split('\n').slice(1, 3).join(' | ')));
  if (init) await page.addInitScript(init);
  await page.route('**/three.min.js', (r) => {
    if (cdnFail && !r.request().url().includes('jsdelivr')) return r.abort(); // its own copy and the first CDN both gone
    return r.fulfill({ path: THREE_LOCAL, contentType: 'text/javascript' });
  });
  await page.goto('file://' + ROOT + '/dist/index.html');
  await page.waitForFunction(() => window.cubeStudio, null, { timeout: 20000 });
  await page.waitForTimeout(700);
  return { ctx, page, logs, shot: (name) => page.screenshot({ path: path.join(SHOTS, name + '.png') }) };
}
const mainF = (page) => page.evaluate(() => Array.from(cubeStudio.main.f)).then((a) => Uint8Array.from(a));
const practiceF = (page) => page.evaluate(() => Array.from(cubeStudio.practice.f)).then((a) => Uint8Array.from(a));
const idle = async (page) => { await page.evaluate(() => cubeStudio.view.whenIdle()); await page.waitForTimeout(40); };
const text = (page, sel) => page.locator(sel).first().innerText();
const visible = (page, sel) => page.locator(sel).first().isVisible();
const KEY = (name) => { // keyboard presses for a single-layer move name
  const m = MOVES[name], base = m.base, k = 'xyz'.includes(base) ? base : base.toLowerCase();
  if ('udlrfb'.includes(base)) return null; // wide moves have no key
  return m.amount === 2 ? [k, k] : m.amount === 3 ? ['Shift+' + k.toUpperCase()] : [k];
};
async function typeMove(page, name) { for (const k of KEY(name)) await page.keyboard.press(k); }
async function setSpeedMax(page, host) {
  await page.evaluate((h) => { const r = document.querySelector(h + ' input[type=range]'); r.value = r.max; r.dispatchEvent(new Event('input', { bubbles: true })); }, host);
}
async function resetAll(page) { await page.click('#tab-play'); await page.click('#btnReset'); await idle(page); }

// ---------------------------------------------------------------- boot
async function boot() {
  section = 'boot';
  const { ctx, page, logs, shot } = await open();
  check('page starts without errors', logs.length === 0, logs.join(' || '));
  check('3D view is running (no fallback notice)', !(await visible(page, '#nogl')));
  check('WebGL actually drew the cube', (await page.evaluate(() => cubeStudio.view.debug.renderer.info.render.triangles)) > 1000);
  check('solver runs in a background worker', page.workers().length === 1);
  check('fonts loaded', await page.evaluate(() => document.fonts.check('16px Rubik') && document.fonts.check('16px "Martian Mono"')));
  check('starts solved on the Play tab', isSolved(await mainF(page)) && (await page.getAttribute('#tab-play', 'aria-selected')) === 'true');
  check('page title set', (await page.title()).length > 3);
  const over = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1 || document.documentElement.scrollHeight > innerHeight + 1);
  check('no page-level scrollbars at desktop size', !over);
  await shot('e2e-boot');
  await ctx.close();
}

// ---------------------------------------------------------------- play tab
async function play() {
  section = 'play';
  const { ctx, page, logs } = await open();
  // keyboard: every key, plain and shifted
  let bad = [];
  for (const base of 'UDLRFBMESxyz') {
    for (const prime of [false, true]) {
      await resetAll(page);
      const k = 'xyz'.includes(base) ? base : base.toLowerCase();
      await page.keyboard.press(prime ? 'Shift+' + k.toUpperCase() : k);
      await idle(page);
      const want = apply(solvedState(), base + (prime ? "'" : ''));
      if (!equal(await mainF(page), want)) bad.push(base + (prime ? "'" : ''));
    }
  }
  check('keyboard: 12 keys, plain and with Shift, make the right turn', bad.length === 0, bad.join(' '));

  // turn pad: 18 buttons x 3 modifiers
  bad = [];
  for (const [mod, label] of [['', 'Clockwise'], ["'", 'Counter'], ['2', 'Half turn']]) {
    await page.locator('#padMod button', { hasText: label }).click();
    for (const base of 'UDLRFBMESudlrfbxyz') {
      await resetAll(page);
      await page.locator('#pad button', { hasText: new RegExp('^' + base + '$') }).click();
      await idle(page);
      if (!equal(await mainF(page), apply(solvedState(), base + mod))) bad.push(base + mod);
    }
  }
  check('turn pad: all 54 turns (18 buttons x clockwise / counter / half)', bad.length === 0, bad.join(' '));
  await page.locator('#padMod button', { hasText: 'Clockwise' }).click();

  // undo / redo
  await resetAll(page);
  check('undo and redo start disabled', (await page.isDisabled('#btnUndo')) && (await page.isDisabled('#btnRedo')));
  for (const k of ['r', 'u', 'Shift+F']) await page.keyboard.press(k);
  await idle(page);
  const s3 = applyAll(solvedState(), ['R', 'U', "F'"]);
  check('three turns applied in order', equal(await mainF(page), s3));
  check('turn counter shows 3', (await text(page, '#moveCount')).startsWith('3 '));
  await page.click('#btnUndo'); await idle(page);
  check('undo button takes one turn back', equal(await mainF(page), applyAll(solvedState(), ['R', 'U'])));
  await page.keyboard.press('Control+z'); await idle(page);
  check('Ctrl+Z undoes', equal(await mainF(page), applyAll(solvedState(), ['R'])));
  await page.keyboard.press('Control+y'); await idle(page);
  await page.click('#btnRedo'); await idle(page);
  check('Ctrl+Y and redo button bring them back', equal(await mainF(page), s3));
  check('redo is disabled when there is nothing to redo', await page.isDisabled('#btnRedo'));
  await page.keyboard.press('Control+z'); await idle(page);
  await page.keyboard.press('d'); await idle(page);
  check('a new turn after undo clears redo', (await page.isDisabled('#btnRedo')) && equal(await mainF(page), applyAll(solvedState(), ['R', 'U', 'D'])));

  // run a sequence
  await resetAll(page);
  await page.fill('#algInput', "R U R' U'"); await page.keyboard.press('Enter'); await idle(page);
  check('sequence box runs typed notation', equal(await mainF(page), applyAll(solvedState(), alg("R U R' U'"))));
  check('typing in a text box does not turn the cube', (await text(page, '#moveCount')).startsWith('4 '));
  await page.fill('#algInput', "(R U R' U')5"); await page.click('#algForm button[type=submit]'); await idle(page);
  check('repeat groups work: six sexy moves return to solved', isSolved(await mainF(page)));
  await page.fill('#algInput', 'R Q2 U'); await page.keyboard.press('Enter');
  check('bad notation shows a message instead of moving', (await visible(page, '#algError')) && (await text(page, '#algError')).length > 5 && isSolved(await mainF(page)));
  await page.fill('#algInput', "Rw M2 x y' u'"); await page.keyboard.press('Enter'); await idle(page);
  check('wide, slice and whole-cube notation accepted', equal(await mainF(page), applyAll(solvedState(), ['r', 'M2', 'x', "y'", "u'"])) && !(await visible(page, '#algError')));
  await page.locator('#algInput').blur();

  // scramble, timer, solving by hand
  await resetAll(page);
  await page.click('#btnScramble'); await idle(page);
  const scr = (await text(page, '#scrambleText')).trim().split(/\s+/);
  const scrambled = await mainF(page);
  check('scramble: 25 turns, shown on screen, cube matches them', scr.length === 25 && equal(scrambled, applyAll(solvedState(), scr)) && !isSolved(scrambled));
  check('scramble does not count as your turns', (await text(page, '#moveCount')).startsWith('0 ') && (await text(page, '#timer')) === '0:00.00');
  check('timer waits for your first turn', /first turn/.test(await text(page, '#playStatus')));
  await page.click('#btnCopyScramble'); await page.waitForTimeout(150);
  check('copy button answers either way', /copied|blocked/i.test(await text(page, '#toast')));
  const back = invert(scr);
  await typeMove(page, back[0]); await page.waitForTimeout(450);
  const t1 = await text(page, '#timer');
  await page.waitForTimeout(300);
  check('timer runs after the first turn', t1 !== '0:00.00' && (await text(page, '#timer')) !== t1 && /Solving/.test(await text(page, '#playStatus')));
  for (const m of back.slice(1)) await typeMove(page, m);
  await idle(page); await page.waitForTimeout(250);
  check('undoing the scramble by hand solves the cube', isSolved(await mainF(page)));
  const toast = await text(page, '#toast');
  check('solved message reports time and turn count', /Solved in \d+:\d\d\.\d\d with \d+ turns/.test(toast), toast);
  const tDone = await text(page, '#timer'); await page.waitForTimeout(300);
  check('timer stops when solved', (await text(page, '#timer')) === tDone && tDone !== '0:00.00');
  check('status pill says Solved', /Solved/.test(await text(page, '#stagePill')));
  await page.click('#btnReset'); await idle(page);
  check('reset clears timer and scramble', (await text(page, '#timer')) === '0:00.00' && !(await visible(page, '#scrambleBox')) && isSolved(await mainF(page)));

  // stage tools
  await page.click('#toolMap');
  check('map button hides the unfolded map', !(await visible(page, '#minimap')));
  await page.click('#toolMap');
  check('and shows it again', await visible(page, '#minimap'));
  await page.keyboard.press('r'); await idle(page);
  const mini = await page.evaluate(() => [...document.querySelectorAll('#minimap rect[data-i]')].map((r) => +r.getAttribute('class').match(/s(\d)/)[1]));
  check('unfolded map mirrors the cube', equal(Uint8Array.from(mini), apply(solvedState(), 'R')));
  await page.click('#toolSound'); await page.click('#toolSound'); await page.keyboard.press('u'); await idle(page);
  check('sound toggle works without errors', logs.length === 0, logs.join(' || '));
  check('no errors during the whole Play run', logs.length === 0, logs.join(' || '));
  await ctx.close();
}

// ---------------------------------------------------------------- dragging the 3D cube
async function dragInfo(page, i, k, s) {
  return page.evaluate(([p, n, k, s]) => {
    const d = cubeStudio.view.debug, T = d.T, r = document.getElementById('gl').getBoundingClientRect();
    const pt = new T.Vector3(p[0] + n[0] * 0.5, p[1] + n[1] * 0.5, p[2] + n[2] * 0.5);
    const facing = new T.Vector3().subVectors(d.camera.position, pt).normalize().dot(new T.Vector3(n[0], n[1], n[2]));
    const a = d.toScreen(pt), e = new T.Vector3(); e.setComponent(k, s * 0.5);
    const b = d.toScreen(pt.clone().add(e));
    return { x: r.left + a[0], y: r.top + a[1], dx: b[0] - a[0], dy: b[1] - a[1], facing };
  }, [FACELETS[i].p, N[FACELETS[i].face], k, s]);
}
function expectedDrag(i, k, s, quarter = 1) {
  const fl = FACELETS[i], n = N[fl.face], t = [0, 0, 0]; t[k] = s;
  const a = cross(n, t), axis = a.findIndex((v) => v !== 0), q = a[axis] * quarter;
  const want = ((q % 4) + 4) % 4;
  return Object.values(MOVES).find((m) => m.axis === axis && m.layers.length === 1 && m.layers[0] === fl.p[axis] && ((m.turns % 4) + 4) % 4 === want);
}
async function dragTurn(page, i, k, s, quarter = 1, frac = 1) {
  const g = await dragInfo(page, i, k, s);
  const len = Math.hypot(g.dx, g.dy), dist = (Math.PI / 2) * quarter * 1.25 * (len / 0.5) * frac;
  await page.mouse.move(g.x, g.y); await page.mouse.down();
  await page.mouse.move(g.x + (g.dx / len) * dist, g.y + (g.dy / len) * dist, { steps: 6 });
  await page.mouse.up();
  await page.waitForTimeout(60); await idle(page);
}
async function dragSweep(page, label) {
  const bad = []; let n = 0;
  for (let i = 0; i < 54; i++) {
    const probe = await dragInfo(page, i, (N[FACELETS[i].face].findIndex((v) => v !== 0) + 1) % 3, 1);
    if (probe.facing < 0.2) continue; // on a face turned away from the camera
    const na = N[FACELETS[i].face].findIndex((v) => v !== 0);
    for (const k of [0, 1, 2].filter((x) => x !== na)) for (const s of [1, -1]) {
      const before = await mainF(page);
      await dragTurn(page, i, k, s);
      const want = expectedDrag(i, k, s), got = await mainF(page);
      n++;
      if (!equal(got, apply(before, want))) bad.push(`sticker ${i} dir ${'xyz'[k]}${s > 0 ? '+' : '-'} wanted ${want.name}`);
    }
  }
  check(`${label}: ${n} drags, each turns the layer under the pointer the way it was pulled`, n === 108 && bad.length === 0, `${bad.length} wrong: ${bad.slice(0, 6).join('; ')}`);
}
async function drag() {
  section = 'drag';
  const { ctx, page, logs } = await open();
  // turning a face and turning it straight back is not a solve
  await page.keyboard.press('r'); await page.keyboard.press('Shift+R'); await idle(page); await page.waitForTimeout(300);
  const calm = await page.evaluate(() => ({ tween: !!cubeStudio.view.debug.orbit.tween, toast: document.getElementById('toast').classList.contains('show') }));
  check('a turn and its undo do not set off the solved flourish', !calm.tween && !calm.toast, JSON.stringify(calm));
  await page.fill('#algInput', "R U2 F' L D B2 U' R2 F"); await page.keyboard.press('Enter'); await page.locator('#algInput').blur(); await idle(page);
  await dragSweep(page, 'front view (top, right, front faces)');
  await page.click('#toolFlip'); await page.waitForTimeout(900);
  await dragSweep(page, 'flipped view (bottom, left, back faces)');
  await page.click('#toolHome'); await page.waitForTimeout(700);
  await resetAll(page);

  // half turn by dragging further, and a short tug that springs back
  let before = await mainF(page);
  await dragTurn(page, 8, 0, 1, 2);
  check('a long drag makes a half turn', equal(await mainF(page), apply(before, expectedDrag(8, 0, 1, 2))), expectedDrag(8, 0, 1, 2).name);
  before = await mainF(page);
  await dragTurn(page, 8, 0, 1, 1, 0.12);
  check('a short tug springs back without turning', equal(await mainF(page), before));
  const cnt = await text(page, '#moveCount');
  check('dragged turns are counted and can be undone', cnt.startsWith('1 '), cnt);
  await page.click('#btnUndo'); await idle(page);
  check('undo after a drag restores the cube', isSolved(await mainF(page)));

  // orbit, zoom, camera buttons
  const cam = () => page.evaluate(() => ({ ...cubeStudio.view.debug.orbit, tween: null }));
  const c0 = await cam();
  await page.mouse.move(60, 400); await page.mouse.down(); await page.mouse.move(260, 330, { steps: 6 }); await page.mouse.up();
  await page.waitForTimeout(500);
  const c1 = await cam();
  check('dragging the background orbits the camera and never turns the cube', Math.abs(c1.theta - c0.theta) > 0.5 && Math.abs(c1.phi - c0.phi) > 0.1 && isSolved(await mainF(page)));
  await page.mouse.move(450, 400); await page.mouse.wheel(0, 400); await page.waitForTimeout(200);
  const c2 = await cam();
  await page.mouse.wheel(0, -900); await page.waitForTimeout(200);
  const c3 = await cam();
  check('mouse wheel zooms out and in, within limits', c2.zoom > c1.zoom && c3.zoom < c2.zoom && c3.zoom >= 0.62 && c2.zoom <= 1.9);
  await page.click('#toolHome'); await page.waitForTimeout(750);
  const c4 = await cam();
  check('home button restores the starting view', Math.abs(c4.phi - 1.12) < 0.01 && Math.abs(c4.zoom - 1) < 0.01 && Math.abs(Math.sin(c4.theta - 0.66)) < 0.01);
  await page.click('#toolFlip'); await page.waitForTimeout(900);
  const c5 = await cam();
  check('flip button swings to the hidden faces', Math.abs(c5.theta - c4.theta - Math.PI) < 0.01);
  await page.click('#toolHome'); await page.waitForTimeout(750);
  // Shift+drag on the cube orbits instead of turning
  const g = await dragInfo(page, 4, 0, 1);
  await page.keyboard.down('Shift'); await page.mouse.move(g.x, g.y); await page.mouse.down(); await page.mouse.move(g.x + 120, g.y, { steps: 5 }); await page.mouse.up(); await page.keyboard.up('Shift');
  await page.waitForTimeout(300);
  check('Shift+drag on the cube orbits instead of turning', isSolved(await mainF(page)) && Math.abs((await cam()).theta - 0.66) > 0.3);
  await page.click('#toolHome'); await page.waitForTimeout(750);

  // turning while keys are also being pressed must not corrupt the picture or the state
  await resetAll(page);
  const gi = await dragInfo(page, 8, 0, 1), len = Math.hypot(gi.dx, gi.dy);
  await page.mouse.move(gi.x, gi.y); await page.mouse.down();
  await page.mouse.move(gi.x + (gi.dx / len) * 60, gi.y + (gi.dy / len) * 60, { steps: 4 });
  await page.keyboard.press('u');
  await page.mouse.up(); await idle(page); await page.waitForTimeout(250);
  const mixed = await mainF(page);
  check('a key pressed mid-drag cancels the drag cleanly', equal(mixed, apply(solvedState(), 'U')) && (await page.evaluate(() => cubeStudio.view.debug.pivot.children.length)) === 0);
  check('no errors during the whole drag run', logs.length === 0, logs.join(' || '));
  await ctx.close();
}

// ---------------------------------------------------------------- solve tab
async function playToEnd(page, which, host) {
  await setSpeedMax(page, host);
  await page.locator(host + ' .btn.primary').first().click();
  await page.waitForFunction((w) => { const p = cubeStudio[w]; return p && p.index >= p.length && !p.playing && !cubeStudio.view.busy; }, which, { timeout: 60000 });
  await page.waitForTimeout(80);
}
async function solve() {
  section = 'solve';
  const { ctx, page, logs, shot } = await open();
  await page.click('#tab-solve');
  check('solved cube: explains there is nothing to solve', /already solved/i.test(await text(page, '#solveOut')));
  await page.click('#btnSolve'); await page.waitForTimeout(200);
  check('pressing Solve on a solved cube does nothing harmful', /already solved/i.test(await text(page, '#solveOut')) && !(await page.isDisabled('#btnSolve')));

  await page.click('#tab-play'); await page.click('#btnScramble'); await idle(page);
  const f0 = await mainF(page);
  await page.click('#tab-solve');
  check('scrambled cube: invites you to solve', /Press Solve/i.test(await text(page, '#solveOut')));

  const lens = {};
  for (const method of ['fewest', 'cfop', 'beginner']) {
    section = 'solve/' + method;
    await page.click(`#methodSeg [data-method="${method}"]`);
    await page.click('#btnSolve');
    await page.waitForSelector('#solveOut .summary', { timeout: 20000 });
    const moves = await page.evaluate(() => cubeStudio.solveP.moves.slice());
    lens[method] = moves.filter((m) => !MOVES[m].isRotation).length;
    check('solution really solves this position', isSolved(applyAll(f0, moves)), moves.join(' '));
    check('every move is shown as a chip, grouped in stages', (await page.locator('#solveOut .mv').count()) === moves.length && (await page.locator('#solveOut .stage-row').count()) >= 1);
    check('headline turn count matches', (await text(page, '#solveOut .summary strong')).startsWith(lens[method] + ' '));
    check('player controls appear', await visible(page, '#solveTransport'));
    // step forward and back with the arrow keys
    for (let i = 0; i < 4; i++) { await page.keyboard.press('ArrowRight'); await idle(page); }
    check('Right arrow steps forward one move at a time', equal(await mainF(page), applyAll(f0, moves.slice(0, 4))) && (await page.evaluate(() => cubeStudio.solveP.index)) === 4);
    check('finished chips are marked, the next one highlighted', (await page.locator('#solveOut .mv.done').count()) === 4 && (await text(page, '#solveOut .mv.next')) === moves[4]);
    for (let i = 0; i < 2; i++) { await page.keyboard.press('ArrowLeft'); await idle(page); }
    check('Left arrow steps back', equal(await mainF(page), applyAll(f0, moves.slice(0, 2))));
    await page.locator('#solveTransport button[title^="Step forward"]').click(); await idle(page);
    await page.locator('#solveTransport button[title^="Step back"]').click(); await idle(page);
    check('step buttons do the same', equal(await mainF(page), applyAll(f0, moves.slice(0, 2))));
    // jump by clicking a chip
    const j = Math.min(9, moves.length - 2);
    await page.locator('#solveOut .mv').nth(j).click(); await idle(page);
    check('clicking a chip jumps straight to that point', equal(await mainF(page), applyAll(f0, moves.slice(0, j))) && (await page.evaluate(() => cubeStudio.solveP.index)) === j);
    // hint
    await page.locator('#solveTransport button[title^="Show the next turn"]').click(); await page.waitForTimeout(1000); await idle(page);
    check('hint wiggles the layer without changing the cube', equal(await mainF(page), applyAll(f0, moves.slice(0, j))));
    // back to start, then auto-play to the end
    await page.locator('#solveTransport button[title="Back to the start"]').click(); await idle(page);
    check('back-to-start returns to the scrambled position', equal(await mainF(page), f0));
    await playToEnd(page, 'solveP', '#solveTransport');
    check('auto-play runs the whole solution and the cube ends solved', isSolved(await mainF(page)));
    check('finished banner and Replay button', /Solved/.test(await text(page, '#solveOut .banner.good')) && /Replay/.test(await text(page, '#solveTransport .btn.primary')));
    check('timer reports the solver helped', await page.evaluate(() => cubeStudio.timer.state === 'assisted'));
    if (method === 'cfop') await shot('e2e-solve-cfop-done');
    // pause mid-way with Space
    await page.locator('#solveTransport button[title="Back to the start"]').click(); await idle(page);
    await page.evaluate(() => { cubeStudio.settings.speed = 340; });
    await page.locator('#gl').focus().catch(() => {});
    await page.evaluate(() => document.activeElement && document.activeElement.blur());
    await page.keyboard.press(' '); await page.waitForTimeout(1500); await page.keyboard.press(' '); await idle(page); await page.waitForTimeout(150);
    const mid = await page.evaluate(() => ({ i: cubeStudio.solveP.index, playing: cubeStudio.solveP.playing }));
    check('Space starts and pauses playback part-way', mid.i > 0 && mid.i < moves.length && !mid.playing && equal(await mainF(page), applyAll(f0, moves.slice(0, mid.i))), JSON.stringify(mid));
    await page.locator('#solveTransport button[title="Back to the start"]').click(); await idle(page);
  }
  section = 'solve';
  check('fewest-moves route is short; layer methods are human-length', lens.fewest <= 23 && lens.cfop <= 75 && lens.beginner <= 90, JSON.stringify(lens));

  // follow along by hand (fewest: face turns only)
  await page.click('#methodSeg [data-method="fewest"]'); await page.click('#btnSolve');
  await page.waitForSelector('#solveOut .summary');
  let moves = await page.evaluate(() => cubeStudio.solveP.moves.slice());
  let sawPart = moves.slice(0, 6).every((m) => MOVES[m].amount !== 2);
  for (let i = 0; i < 6; i++) {
    const keys = KEY(moves[i]);
    await page.keyboard.press(keys[0]); await idle(page);
    if (keys.length === 2) {
      if (/part way/i.test(await text(page, '#solveTransport .next-line')) && (await page.evaluate(() => cubeStudio.solveP.index)) === i) sawPart = true;
      await page.keyboard.press(keys[1]); await idle(page);
    }
  }
  check('turning the cube yourself advances the solution', (await page.evaluate(() => cubeStudio.solveP.index)) === 6 && equal(await mainF(page), applyAll(f0, moves.slice(0, 6))));
  check('half of a double turn is recognised as part-way, not a mistake', sawPart);
  // a wrong turn
  const nx = MOVES[moves[6]], wrong = 'UDLRFB'.split('').find((b) => MOVES[b].axis !== nx.axis);
  await page.keyboard.press(wrong.toLowerCase()); await idle(page);
  check('a wrong turn is flagged', (await visible(page, '#solveOut .banner.warn')) && /isn.t in this solution/.test(await text(page, '#solveOut .banner.warn')) && /Off the sequence/.test(await text(page, '#solveTransport .next-line')));
  check('player buttons lock while off the route', (await page.locator('#solveTransport .btn.primary').isDisabled()) && (await page.locator('#solveTransport button[title^="Step forward"]').isDisabled()));
  await page.locator('#solveOut .banner.warn button', { hasText: 'Undo' }).click(); await idle(page);
  check('Undo puts you back on the route', !(await visible(page, '#solveOut .banner.warn')) && (await page.evaluate(() => cubeStudio.solveP.index)) === 6);
  await page.keyboard.press(wrong.toLowerCase()); await idle(page);
  const offState = await mainF(page);
  await page.locator('#solveOut .banner.warn button', { hasText: 'Solve again' }).click();
  await page.waitForFunction(() => cubeStudio.solveUI.status === 'ready' && cubeStudio.solveP && cubeStudio.solveP.index === 0, null, { timeout: 20000 });
  moves = await page.evaluate(() => cubeStudio.solveP.moves.slice());
  check('Solve again finds a new route from where you are', isSolved(applyAll(offState, moves)) && equal(await mainF(page), offState));
  await playToEnd(page, 'solveP', '#solveTransport');
  check('and it plays to solved', isSolved(await mainF(page)));

  // wide moves and whole-cube turns done by hand in parts (CFOP)
  await page.click('#tab-play'); await page.click('#btnScramble'); await idle(page);
  await page.keyboard.press('x'); await page.keyboard.press('Shift+Y'); await idle(page);
  const f1 = await mainF(page);
  await page.click('#tab-solve');
  check('turning the cube clears the old solution', /Press Solve/i.test(await text(page, '#solveOut')));
  await page.click('#methodSeg [data-method="fewest"]'); await page.click('#btnSolve'); await page.waitForSelector('#solveOut .summary');
  moves = await page.evaluate(() => cubeStudio.solveP.moves.slice());
  check('fewest-moves works on a cube held in another orientation', isSolved(applyAll(f1, moves)));
  await page.click('#methodSeg [data-method="cfop"]');
  check('changing method clears the old solution', /Press Solve/i.test(await text(page, '#solveOut')));
  await page.selectOption('#crossSel', '3');
  await page.click('#btnSolve'); await page.waitForSelector('#solveOut .summary');
  moves = await page.evaluate(() => cubeStudio.solveP.moves.slice());
  const stageText = await text(page, '#solveOut');
  check('cross colour choice is respected (yellow cross)', /yellow/i.test(stageText) && isSolved(applyAll(f1, moves)), stageText.slice(0, 200));
  for (const want of [2, 3]) {
  const wi = moves.findIndex((m) => MOVES[m].layers.length === want);
  if (wi >= 0) {
    await page.locator('#solveOut .mv').nth(wi).click(); await idle(page);
    const m = MOVES[moves[wi]];
    const singles = m.layers.map((L) => Object.values(MOVES).find((x) => x.axis === m.axis && x.layers.length === 1 && x.layers[0] === L && x.turns === Math.sign(m.turns)));
    const reps = m.amount === 2 ? 2 : 1;
    let part = true, k = 0;
    for (const sgl of singles) for (let r = 0; r < reps; r++) {
      await typeMove(page, sgl.name); await idle(page); k++;
      if (k < singles.length * reps) part = part && /part way/i.test(await text(page, '#solveTransport .next-line')) && !(await visible(page, '#solveOut .banner.warn'));
    }
    check(`${want === 2 ? 'wide' : 'whole-cube'} turn (${moves[wi]}) made one layer at a time is followed, not flagged`, part && (await page.evaluate(() => cubeStudio.solveP.index)) === wi + 1);
  } else console.log(`  note  solve: no ${want}-layer move in this particular solution`);
  }
  // Practise link
  const pr = page.locator('#solveOut .stage-row button', { hasText: 'Practise' });
  check('last-layer stages link to their algorithm', (await pr.count()) >= 1);
  if (await pr.count()) {
    await pr.last().click(); await page.waitForTimeout(300);
    const head = await text(page, '#learnDetail h3'), backTxt = await text(page, '#learnDetail .btn.sm.quiet');
    const item = await page.evaluate(() => ({ id: cubeStudio.learn.open.item.id, cat: cubeStudio.learn.cat }));
    check('Practise opens that algorithm in Learn, in its own set', (await page.getAttribute('#tab-learn', 'aria-selected')) === 'true' && head.length > 2 && itemsIn(item.cat).some((it) => it.id === item.id) && backTxt.includes(CATEGORIES.find((c) => c.id === item.cat).label), `${head} / ${backTxt}`);
    await page.click('#tab-solve'); await page.waitForTimeout(150);
    check('coming back, the solution is still there', (await page.locator('#solveOut .mv').count()) === moves.length);
  }
  // racing the solver
  await page.click('#methodSeg [data-method="fewest"]');
  await page.click('#btnSolve'); await page.keyboard.press('u');
  await page.waitForTimeout(1800);
  check('turning the cube while the solver thinks does not leave it stuck', !(await page.isDisabled('#btnSolve')) && !/Working it out/.test(await text(page, '#solveOut')));
  check('no errors during the whole Solve run', logs.length === 0, logs.join(' || '));
  await ctx.close();
}

// ---------------------------------------------------------------- set up tab
const COLOR_TITLES = ['white', 'red', 'green', 'yellow', 'orange', 'blue', 'Blank (eraser)'];
const draftF = (page) => page.evaluate(() => Array.from(cubeStudio.draft)).then((a) => Uint8Array.from(a));
async function pickColor(page, c) { await page.locator(`#palette .swatch[title="${COLOR_TITLES[c]}"]`).click(); }
async function paintNet(page, i, c) { await pickColor(page, c); await page.locator(`#editNet rect[data-i="${i}"]`).click(); }
async function setup() {
  section = 'setup';
  const { ctx, page, logs, shot } = await open();
  await page.click('#tab-setup');
  check('opens on the current cube, valid', isSolved(await draftF(page)) && /solved cube/i.test(await text(page, '#validation')));
  check('Solve is disabled for an already-solved position', await page.isDisabled('#edSolve'));
  check('palette shows 9 of each colour', (await page.locator('#palette .swatch.full').count()) === 6);

  // invalid positions are explained
  await paintNet(page, 5, 1); await paintNet(page, 10, 0);
  check('flipped edge is named', /edge is flipped/i.test(await text(page, '#validation')) && (await page.isDisabled('#edSolve')) && (await page.isDisabled('#edUse')), await text(page, '#validation'));
  await page.click('#edSolved');
  await paintNet(page, 8, 1); await paintNet(page, 9, 2); await paintNet(page, 20, 0);
  check('twisted corner is named', /corner is twisted/i.test(await text(page, '#validation')), await text(page, '#validation'));
  await page.click('#edSolved');
  await paintNet(page, 5, 2); await paintNet(page, 10, 0); await paintNet(page, 7, 1); await paintNet(page, 19, 0);
  check('two swapped pieces are named', /swapped/i.test(await text(page, '#validation')), await text(page, '#validation'));
  await page.click('#edSolved');
  await paintNet(page, 0, 1);
  check('wrong colour counts are named and the swatch warns', /too many red/i.test(await text(page, '#validation')) && (await page.locator('#palette .swatch.over').count()) === 1, await text(page, '#validation'));
  await paintNet(page, 4, 1); await page.waitForTimeout(100);
  check('centres cannot be repainted', /Centres are fixed/.test(await text(page, '#toast')) && (await draftF(page))[4] === 0);
  await page.click('#edBlank');
  const blank = await draftF(page);
  check('Blank clears everything but the centres', blank.every((c, i) => (i % 9 === 4 ? c === ((i / 9) | 0) : c === 6)) && /48 stickers are still blank/.test(await text(page, '#validation')), await text(page, '#validation'));

  // paint a whole position by hand on the map
  const target = randomState();
  for (let c = 0; c < 6; c++) {
    await pickColor(page, c);
    for (let i = 0; i < 54; i++) if (i % 9 !== 4 && target[i] === c) await page.locator(`#editNet rect[data-i="${i}"]`).click();
  }
  check('painting all 48 stickers on the map builds exactly that position', equal(await draftF(page), target));
  check('a hand-painted legal position is accepted', /valid and can be solved/.test(await text(page, '#validation')) && !(await page.isDisabled('#edSolve')));
  await shot('e2e-setup-painted');
  check('the 3D cube shows the draft while editing, the real cube is untouched', isSolved(await mainF(page)));
  await page.click('#edSolve');
  await page.waitForSelector('#solveOut .summary', { timeout: 20000 });
  check('Solve this position: loads it and opens a solution', (await page.getAttribute('#tab-solve', 'aria-selected')) === 'true' && equal(await mainF(page), target));
  await playToEnd(page, 'solveP', '#solveTransport');
  check('the painted position plays through to solved', isSolved(await mainF(page)));

  // painting on the 3D cube
  await page.click('#tab-setup');
  check('reopening shows the current cube again', isSolved(await draftF(page)));
  let ok3d = true, tried = 0;
  for (const i of [0, 2, 6, 8, 1, 9, 11, 15, 17, 12, 18, 20, 24, 26, 23]) {
    const g = await dragInfo(page, i, (N[FACELETS[i].face].findIndex((v) => v !== 0) + 1) % 3, 1);
    await pickColor(page, 6);
    await page.mouse.click(g.x, g.y); await page.waitForTimeout(30);
    const d = await draftF(page); tried++;
    if (d[i] !== 6 || d.filter((c) => c === 6).length !== tried) ok3d = false;
  }
  check('clicking stickers on the 3D cube paints exactly the sticker clicked (15 tried)', ok3d);
  const g4 = await dragInfo(page, 13, 1, 1);
  await page.mouse.click(g4.x, g4.y); await page.waitForTimeout(80);
  check('clicking a centre on the 3D cube is refused', (await draftF(page))[13] === 1 && /Centres are fixed/.test(await text(page, '#toast')));
  const before = await draftF(page), th0 = await page.evaluate(() => cubeStudio.view.debug.orbit.theta);
  const g5 = await dragInfo(page, 22, 0, 1);
  await page.mouse.move(g5.x, g5.y); await page.mouse.down(); await page.mouse.move(g5.x + 140, g5.y + 10, { steps: 6 }); await page.mouse.up(); await page.waitForTimeout(300);
  check('dragging in paint mode looks around instead of painting or turning', equal(await draftF(page), before) && Math.abs((await page.evaluate(() => cubeStudio.view.debug.orbit.theta)) - th0) > 0.3);
  await page.keyboard.press('r'); await idle(page);
  check('turn keys are off while editing', equal(await draftF(page), before) && isSolved(await mainF(page)));
  await page.click('#toolHome'); await page.waitForTimeout(700);
  // drag-painting across the map
  await page.click('#edSolved'); await pickColor(page, 6);
  const r0 = await page.locator('#editNet rect[data-i="0"]').boundingBox(), r2 = await page.locator('#editNet rect[data-i="2"]').boundingBox();
  await page.mouse.move(r0.x + r0.width / 2, r0.y + r0.height / 2); await page.mouse.down();
  await page.mouse.move(r2.x + r2.width / 2, r2.y + r2.height / 2, { steps: 8 }); await page.mouse.up();
  const dp = await draftF(page);
  check('dragging across the map paints a run of stickers', dp[0] === 6 && dp[1] === 6 && dp[2] === 6 && dp.filter((c) => c === 6).length === 3);

  // other ways in
  await page.click('#edRandom');
  const rnd = await draftF(page);
  check('Random gives a legal scrambled position', validate(rnd).ok && !isSolved(rnd) && !(await page.isDisabled('#edSolve')));
  await page.click('#tab-play'); await page.click('#tab-setup');
  check('an unfinished draft survives switching tabs', equal(await draftF(page), rnd));
  await page.click('#edRevert');
  check('Revert goes back to the real cube', equal(await draftF(page), await mainF(page)));
  await page.fill('#edScrInput', "D2 L' B2 U F2 R2 D' F"); await page.keyboard.press('Enter');
  check('typed scramble sets the position', equal(await draftF(page), applyAll(solvedState(), alg("D2 L' B2 U F2 R2 D' F"))));
  await page.fill('#edScrInput', 'R U Zz'); await page.keyboard.press('Enter');
  check('a typo in the scramble is reported', (await visible(page, '#edScrError')) && equal(await draftF(page), applyAll(solvedState(), alg("D2 L' B2 U F2 R2 D' F"))));
  await page.locator('#edScrInput').blur();
  const chips = await page.locator('#edPatterns .chip').count();
  await page.locator('#edPatterns .chip', { hasText: 'Superflip' }).click();
  const sf = await draftF(page);
  check('pattern buttons load a pattern (superflip: all 12 edges flipped)', chips >= 10 && validate(sf).ok && [[1, 46], [3, 37], [5, 10], [7, 19]].every(([a, b]) => sf[a] === ((b / 9) | 0) && sf[b] === 0), `${chips} patterns`);
  await page.click('#edUse'); await page.waitForTimeout(150);
  check('Load it to play: the cube becomes that position on the Play tab', (await page.getAttribute('#tab-play', 'aria-selected')) === 'true' && equal(await mainF(page), sf) && /0 turns/.test(await text(page, '#moveCount')));
  await page.keyboard.press('r'); await idle(page);
  check('and it turns normally afterwards', equal(await mainF(page), apply(sf, 'R')));
  // a position set up on a cube that was rotated first
  await resetAll(page);
  await page.keyboard.press('z'); await page.keyboard.press('y'); await idle(page);
  await page.click('#tab-setup'); await page.click('#edRandom');
  const rot = await draftF(page);
  check('works with any face on top (centres follow the cube)', validate(rot).ok && [4, 13, 22, 31, 40, 49].every((i) => rot[i] === (applyAll(solvedState(), ['z', 'y']))[i]));
  await page.click('#edSolve'); await page.waitForSelector('#solveOut .summary', { timeout: 20000 });
  await playToEnd(page, 'solveP', '#solveTransport');
  check('and solves from there', isSolved(await mainF(page)));
  check('no errors during the whole Set up run', logs.length === 0, logs.join(' || '));
  await ctx.close();
}

// ---------------------------------------------------------------- learn tab
async function learn() {
  section = 'learn';
  const { ctx, page, logs, shot } = await open();
  await page.click('#tab-play'); await page.keyboard.press('r'); await page.keyboard.press('u'); await idle(page);
  const mainBefore = await mainF(page);
  await page.click('#tab-learn');
  // every set lists everything
  let listOk = true, detail = [];
  for (const c of CATEGORIES) {
    await page.locator('#catChips .chip', { hasText: new RegExp('^' + c.label + '$') }).click();
    const want = itemsIn(c.id).length, rows = await page.locator('#algGroups .alg-row').count(), svgs = await page.locator('#algGroups .alg-row .thumb svg').count();
    const cnt = parseInt(await text(page, '#learnCount'), 10);
    detail.push(`${c.label} ${rows}`);
    if (rows !== want || svgs !== want || cnt !== want) listOk = false;
  }
  check('each set lists all its algorithms with a diagram: ' + detail.join(', '), listOk);
  check('the full sets are complete: 41 F2L, 57 OLL, 21 PLL, 17 two-look', itemsIn('f2l').length === 41 && itemsIn('oll').length === 57 && itemsIn('pll').length === 21 && itemsIn('twolook').length === 17);
  await shot('e2e-learn-list');
  // search
  await page.locator('#catChips .chip', { hasText: /^OLL$/ }).click();
  await page.fill('#algSearch', 'sune');
  const sune = await page.locator('#algGroups .alg-row').count();
  await page.fill('#algSearch', 'zzzz');
  const none = /Nothing in OLL matches/.test(await text(page, '#algGroups'));
  await page.fill('#algSearch', '');
  check('search narrows the list and says when nothing matches', sune >= 1 && sune < 57 && none && (await page.locator('#algGroups .alg-row').count()) === 57, `sune: ${sune}`);
  await page.locator('#algSearch').blur();

  // open every algorithm: right start position, and running it reaches the goal
  let openBad = [], n = 0;
  for (const c of CATEGORIES) {
    await page.locator('#catChips .chip', { hasText: new RegExp('^' + c.label + '$') }).click();
    const items = itemsIn(c.id);
    for (let k = 0; k < items.length; k++) {
      const it = items[k];
      await page.locator('#algGroups .alg-row').nth(k).click();
      const s = setupFor(it, { focus: true });
      const st = await page.evaluate(() => ({ f: Array.from(cubeStudio.practice.f), mask: Array.from(cubeStudio.practice.mask), moves: cubeStudio.learnP.moves.slice(), id: cubeStudio.learn.open.item.id, body: document.getElementById('learnDetail').innerText, chips: document.querySelectorAll('#learnDetail .mvs .mv').length }));
      let why = '';
      if (st.id !== it.id) why = 'wrong item';
      else if (!equal(Uint8Array.from(st.f), s.f) || !equal(Uint8Array.from(st.mask), s.mask)) why = 'wrong start position';
      else if (st.moves.join(' ') !== s.moves.join(' ') || st.chips !== s.moves.length) why = 'wrong moves';
      else if (/null|undefined|NaN/.test(st.body)) why = 'stray text: ' + st.body.match(/.{0,20}(null|undefined|NaN).{0,20}/)[0];
      else if (!st.body.includes(it.name)) why = 'name missing';
      else {
        await page.evaluate(() => cubeStudio.learnP.jump(cubeStudio.learnP.length));
        const end = await practiceF(page);
        if (!goalReached(it, end, s.target)) why = 'does not reach its goal';
        else if (!(await visible(page, '#learnDetail .banner.good'))) why = 'no finished banner';
      }
      if (why) openBad.push(`${it.id}: ${why}`);
      n++;
      await page.locator('#learnDetail .btn.sm.quiet').click();
    }
  }
  check(`all ${n} cards open on the right position and their algorithm reaches the goal`, n >= 160 && openBad.length === 0, openBad.slice(0, 8).join('; '));
  check('closing a card gives the real cube back untouched', equal(await mainF(page), mainBefore));

  // really play a sample through the UI
  let playBad = [];
  for (const id of ['OLL-27', 'OLL-2', 'PLL-T', 'PLL-Ga', 'F2L-1', 'F2L-37', itemsIn('beginner')[0].id, itemsIn('beginner')[5].id, itemsIn('twolook')[0].id, itemsIn('patterns')[0].id, itemsIn('patterns')[4].id]) {
    await page.evaluate((id) => cubeStudio.openItem(id), id);
    const it = ITEMS.get(id), s = setupFor(it, { focus: true });
    await playToEnd(page, 'learnP', '#learnDetail .transport');
    const end = await practiceF(page), banner = await text(page, '#learnDetail .banner.good').catch(() => '');
    if (!equal(end, s.target) || !goalReached(it, end, s.target)) playBad.push(id + ' wrong end');
    else if (!(it.kind === 'pattern' ? /Pattern made/ : /Done/).test(banner)) playBad.push(id + ' banner: ' + banner);
    if (id === 'PLL-T') await shot('e2e-learn-done');
  }
  check('auto-play on 11 sample cards (every set) ends on the goal with the finished message', playBad.length === 0, playBad.join('; '));
  // Again / Next
  await page.evaluate(() => cubeStudio.openItem('OLL-27'));
  await playToEnd(page, 'learnP', '#learnDetail .transport');
  await page.locator('#learnDetail .banner.good button', { hasText: 'Again' }).click(); await idle(page);
  check('Again resets the case', equal(await practiceF(page), setupFor(ITEMS.get('OLL-27'), { focus: true }).f) && (await page.evaluate(() => cubeStudio.learnP.index)) === 0);
  const order = itemsIn('oll'), at = order.findIndex((i) => i.id === 'OLL-27');
  await page.locator('#learnDetail button[title="Next"]').click();
  const nxt = await page.evaluate(() => cubeStudio.learn.open.item.id);
  await page.locator('#learnDetail button[title="Previous"]').click(); await page.locator('#learnDetail button[title="Previous"]').click();
  const prv = await page.evaluate(() => cubeStudio.learn.open.item.id);
  check('Next and Previous walk through the set in order', nxt === order[at + 1].id && prv === order[at - 1].id);

  // alternatives
  const withAlt = [...ITEMS.values()].find((i) => i.cat === 'pll' && i.algs.length > 1) || [...ITEMS.values()].find((i) => i.algs.length > 1);
  await page.evaluate((id) => cubeStudio.openItem(id), withAlt.id);
  const alts = await page.locator('#learnDetail .alt').count();
  await page.locator('#learnDetail .alt').nth(1).click();
  const altMoves = await page.evaluate(() => cubeStudio.learnP.moves.join(' '));
  await playToEnd(page, 'learnP', '#learnDetail .transport');
  const sAlt = setupFor(withAlt, { alg: withAlt.algs[1], focus: true });
  check(`alternative algorithms can be chosen and played (${withAlt.id})`, alts === withAlt.algs.length && altMoves === sAlt.moves.join(' ') && goalReached(withAlt, await practiceF(page), sAlt.target));

  // follow along by hand: T perm, typed
  await page.evaluate(() => cubeStudio.openItem('PLL-T'));
  const tp = ITEMS.get('PLL-T'), tMoves = setupFor(tp).moves;
  for (const m of tMoves.slice(0, 5)) { await typeMove(page, m); await idle(page); }
  check('typing the algorithm advances the chips', (await page.evaluate(() => cubeStudio.learnP.index)) === 5 && (await page.locator('#learnDetail .mv.done').count()) === 5);
  const wrongKey = MOVES[tMoves[5]].axis === 1 ? 'r' : 'u';
  await page.keyboard.press(wrongKey); await idle(page);
  check('a wrong turn is flagged with a way back', /isn.t part of this algorithm/.test(await text(page, '#learnDetail .banner.warn')));
  await page.locator('#learnDetail .banner.warn button', { hasText: 'Undo' }).click(); await idle(page);
  for (const m of tMoves.slice(5)) { await typeMove(page, m); await idle(page); }
  check('finishing it by hand shows Done', /Done/.test(await text(page, '#learnDetail .banner.good')) && goalReached(tp, await practiceF(page), null));
  // by dragging: first move of the T perm is R; drag the right face up
  await page.locator('#learnDetail .banner.good button', { hasText: 'Again' }).click(); await idle(page);
  // U-top yellow, green front: R is still the +x layer. Sticker 20 is the front face's top-right; pull it up (+y).
  await dragTurn(page, 20, 1, 1);
  check('dragging the cube also follows the algorithm', (await page.evaluate(() => cubeStudio.learnP.index)) === (tMoves[0] === 'R' ? 1 : 0) || tMoves[0] !== 'R', tMoves[0]);

  // wide move done in two parts (OLL 2 starts with r... find a wide first move)
  const wideItem = [...ITEMS.values()].find((i) => i.kind === 'case' && MOVES[i.moves[0]].layers.length === 2 && MOVES[i.moves[0]].amount !== 2);
  await page.evaluate((id) => cubeStudio.openItem(id), wideItem.id);
  const wm = MOVES[wideItem.moves[0]];
  const parts = wm.layers.map((L) => Object.values(MOVES).find((x) => x.axis === wm.axis && x.layers.length === 1 && x.layers[0] === L && x.turns === wm.turns));
  await typeMove(page, parts[0].name); await idle(page);
  const partLine = await text(page, '#learnDetail .transport .next-line');
  await typeMove(page, parts[1].name); await idle(page);
  check(`a wide turn (${wideItem.moves[0]}) made as two separate layers is accepted`, /part way/i.test(partLine) && (await page.evaluate(() => cubeStudio.learnP.index)) === 1, partLine);

  // learned + focus
  await page.evaluate(() => cubeStudio.openItem('OLL-27'));
  const maskOn = await page.evaluate(() => cubeStudio.practice.mask.reduce((a, b) => a + b, 0));
  await page.locator('#chkFocus').uncheck();
  const maskOff = await page.evaluate(() => cubeStudio.practice.mask.reduce((a, b) => a + b, 0));
  await page.locator('#chkFocus').check();
  check('grey-out option hides and shows the stickers that do not matter', maskOn > 0 && maskOff === 0 && (await page.evaluate(() => cubeStudio.practice.mask.reduce((a, b) => a + b, 0))) === maskOn);
  await page.locator('#chkLearned').check();
  await page.locator('#learnDetail .btn.sm.quiet').click();
  check('ticking "I know this one" updates the progress count', /^1 learned/.test(await text(page, '#learnDone')) && (await page.locator('#algGroups .alg-row .tick svg').count()) === 1);

  // drill
  section = 'learn/drill';
  await page.locator('#catChips .chip', { hasText: /^PLL$/ }).click();
  await page.click('#btnDrill'); await idle(page);
  check('drill starts on a random case with the answer hidden', /PLL drill/.test(await text(page, '#learnDetail')) && /Case 1/.test(await text(page, '#learnDetail')) && (await page.locator('#learnDetail .mvs').count()) === 0 && /Drill/.test(await text(page, '#stagePill')));
  const d0 = await practiceF(page);
  await page.keyboard.press('ArrowRight'); await page.keyboard.press(' '); await page.waitForTimeout(400); await idle(page);
  check('player keys cannot leak the answer while it is hidden', equal(await practiceF(page), d0));
  let dm = await page.evaluate(() => cubeStudio.learnP.moves.slice());
  await page.evaluate((m) => cubeStudio.execute([m], { source: 'user' }), dm[0]); await idle(page);
  await page.waitForTimeout(350);
  const run1 = parseFloat(await text(page, '#drillTime'));
  for (const m of dm.slice(1)) { await page.evaluate((m) => cubeStudio.execute([m], { source: 'user' }), m); }
  await idle(page); await page.waitForTimeout(300);
  const doneTxt = await text(page, '#learnDetail');
  check('drill clock starts on the first turn and stops when the case is solved', run1 > 0.2 && /Solved in \d+\.\d\d s/.test(doneTxt), doneTxt.slice(0, 120));
  check('the answer is revealed afterwards', (await page.locator('#learnDetail .mvs .mv').count()) === dm.length && !/null|undefined/.test(doneTxt));
  await page.locator('#learnDetail button', { hasText: 'Next case' }).click(); await idle(page);
  const id2 = await page.evaluate(() => cubeStudio.learn.open.item.id);
  check('Next case deals a new case and keeps the best time', /Case 2/.test(await text(page, '#learnDetail')) && /best \d+\.\d\d s/.test(await text(page, '#learnDetail')) && !goalReached(ITEMS.get(id2), await practiceF(page), null));
  await page.locator('#learnDetail button', { hasText: 'Show me the algorithm' }).click(); await idle(page);
  check('Show me the algorithm reveals it with the player', (await page.locator('#learnDetail .mvs .mv').count()) > 0 && (await visible(page, '#learnDetail .transport')));
  await playToEnd(page, 'learnP', '#learnDetail .transport');
  check('playing the revealed answer solves the case', goalReached(ITEMS.get(id2), await practiceF(page), null));
  await page.locator('#learnDetail button', { hasText: 'Same case again' }).click(); await idle(page);
  check('Same case again hides the answer and resets', (await page.locator('#learnDetail .mvs').count()) === 0 && !goalReached(ITEMS.get(id2), await practiceF(page), null) && (await page.evaluate(() => cubeStudio.learn.open.item.id)) === id2);
  // every set that offers a drill can run one
  let drillOk = true;
  for (const c of CATEGORIES) {
    if (await visible(page, '#learnDetail .btn.sm.quiet')) await page.locator('#learnDetail .btn.sm.quiet').click();
    await page.locator('#catChips .chip', { hasText: new RegExp('^' + c.label + '$') }).click();
    if (c.id === 'patterns') { if (await visible(page, '#btnDrill')) drillOk = false; continue; }
    await page.click('#btnDrill'); await idle(page);
    for (let r = 0; r < 4; r++) {
      const st = await page.evaluate(() => ({ id: cubeStudio.learn.open.item.id, moves: cubeStudio.learnP.moves.slice(), f: Array.from(cubeStudio.practice.f) }));
      const it = ITEMS.get(st.id);
      if (goalReached(it, Uint8Array.from(st.f), applyAll(Uint8Array.from(st.f), st.moves)) || !goalReached(it, applyAll(Uint8Array.from(st.f), st.moves), applyAll(Uint8Array.from(st.f), st.moves))) drillOk = false;
      await page.locator('#learnDetail button', { hasText: 'Next case' }).click(); await idle(page);
    }
  }
  check('drills in every set deal unsolved cases whose answer solves them', drillOk);
  if (await visible(page, '#learnDetail .btn.sm.quiet')) await page.locator('#learnDetail .btn.sm.quiet').click();
  section = 'learn';
  check('leaving Learn gives the real cube back untouched', equal(await mainF(page), mainBefore) && (await page.locator('#learnList').isVisible()));
  await page.click('#tab-play');
  check('Play tab shows the real cube again', /2 turns/.test(await text(page, '#moveCount')));
  check('no errors during the whole Learn run', logs.length === 0, logs.join(' || '));
  await ctx.close();
}

// ---------------------------------------------------------------- everything else
async function misc() {
  section = 'misc';
  // persistence across reloads
  {
    const { ctx, page, logs } = await open();
    await page.click('#btnScramble'); await idle(page);
    const f = await mainF(page);
    await page.click('#tab-solve'); await page.click('#methodSeg [data-method="beginner"]');
    await page.click('#tab-learn'); await page.evaluate(() => cubeStudio.openItem('PLL-H')); await page.locator('#chkLearned').check();
    await page.waitForTimeout(700);
    await page.reload(); await page.waitForFunction(() => window.cubeStudio); await page.waitForTimeout(600);
    check('the cube position survives a reload', equal(await mainF(page), f));
    await page.click('#tab-solve');
    check('so do your settings', (await page.getAttribute('#methodSeg [data-method="beginner"]', 'aria-pressed')) === 'true');
    await page.click('#tab-learn');
    await page.locator('#catChips .chip', { hasText: /^PLL$/ }).click();
    check('and what you have learned', /^1 learned/.test(await text(page, '#learnDone')));
    check('no errors', logs.length === 0, logs.join(' || '));
    await ctx.close();
  }
  // without a worker
  {
    const { ctx, page, logs } = await open({ init: () => { window.Worker = undefined; } });
    await page.click('#btnScramble'); await idle(page);
    const f = await mainF(page);
    await page.click('#tab-solve'); await page.click('#btnSolve'); await page.waitForSelector('#solveOut .summary', { timeout: 30000 });
    check('solver still works where background workers are blocked', page.workers().length === 0 && isSolved(applyAll(f, await page.evaluate(() => cubeStudio.solveP.moves.slice()))) && logs.length === 0, logs.join(' || '));
    await ctx.close();
  }
  // a worker that dies
  {
    const { ctx, page, logs } = await open({ init: () => { const W = window.Worker; window.Worker = function (u) { const w = new W(u); setTimeout(() => w.terminate(), 0); const fake = { postMessage() { setTimeout(() => fake.onerror && fake.onerror(new Event('error')), 50); }, terminate() {} }; return fake; }; } });
    await page.click('#btnScramble'); await idle(page);
    const f = await mainF(page);
    await page.click('#tab-solve'); await page.click('#btnSolve'); await page.waitForSelector('#solveOut .summary', { timeout: 30000 });
    check('solver recovers if its worker fails', isSolved(applyAll(f, await page.evaluate(() => cubeStudio.solveP.moves.slice()))), logs.join(' || '));
    await ctx.close();
  }
  // three.js from the fallback CDN
  {
    const { ctx, page, logs } = await open({ cdnFail: true });
    check('3D library falls back to a CDN if its own copy and the first CDN are unreachable', !(await visible(page, '#nogl')) && (await page.evaluate(() => cubeStudio.view.debug.renderer.info.render.triangles)) > 1000, logs.join(' || '));
    await ctx.close();
  }
  // no WebGL at all
  {
    const { ctx, page, logs, shot } = await open({ init: () => { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (t, ...a) { return /webgl/.test(t) ? null : g.call(this, t, ...a); }; } });
    await page.click('#btnScramble'); await page.waitForTimeout(300);
    const f = await mainF(page);
    await page.click('#tab-solve'); await page.click('#btnSolve'); await page.waitForSelector('#solveOut .summary', { timeout: 30000 });
    await playToEnd(page, 'solveP', '#solveTransport');
    const pageErrors = logs.filter((l) => l.startsWith('PAGEERROR'));
    check('without WebGL: says so, and the map, solver and player still work', (await visible(page, '#nogl')) && !isSolved(f) && isSolved(await mainF(page)) && pageErrors.length === 0, pageErrors.join(' || '));
    await shot('e2e-nogl');
    await ctx.close();
  }
  // dark theme
  {
    const { ctx, page, logs, shot } = await open({ dark: true });
    await page.click('#btnScramble'); await idle(page);
    const bg = await page.evaluate(() => getComputedStyle(document.querySelector('.panel')).backgroundColor.match(/\d+/g).slice(0, 3).map(Number));
    const ink = await page.evaluate(() => getComputedStyle(document.body).color.match(/\d+/g).slice(0, 3).map(Number));
    check('dark theme: dark panel, light text', bg.reduce((a, b) => a + b) < 180 && ink.reduce((a, b) => a + b) > 540, `${bg} / ${ink}`);
    await shot('e2e-dark-play');
    await page.click('#tab-learn'); await page.evaluate(() => cubeStudio.openItem('PLL-Ua')); await page.waitForTimeout(300);
    await shot('e2e-dark-learn');
    check('no errors', logs.length === 0, logs.join(' || '));
    await ctx.close();
  }
  // phone
  {
    const { ctx, page, logs, shot } = await open({ width: 390, height: 844, touch: true, scale: 2 });
    const lay = await page.evaluate(() => { const s = document.getElementById('stage').getBoundingClientRect(), p = document.querySelector('.panel').getBoundingClientRect(); return { sw: s.width, sh: s.height, pt: p.top, pw: p.width, over: document.documentElement.scrollWidth > innerWidth + 1 }; });
    check('phone layout: cube on top, panel underneath, nothing wider than the screen', lay.sw >= 380 && lay.pt >= lay.sh - 2 && lay.pw >= 380 && !lay.over && lay.sh >= 300, JSON.stringify(lay));
    await shot('e2e-phone-play');
    // touch: drag a sticker to turn
    const cdp = await ctx.newCDPSession(page);
    const g = await dragInfo(page, 8, 0, 1), len = Math.hypot(g.dx, g.dy), dist = (Math.PI / 2) * 1.25 * (len / 0.5);
    const tp = (x, y) => [{ x, y, id: 1 }];
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: tp(g.x, g.y) });
    for (let s = 1; s <= 6; s++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: tp(g.x + (g.dx / len) * dist * s / 6, g.y + (g.dy / len) * dist * s / 6) });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.waitForTimeout(400); await idle(page);
    check('touch: swiping a sticker turns that layer', equal(await mainF(page), apply(solvedState(), expectedDrag(8, 0, 1))), expectedDrag(8, 0, 1).name);
    const scrolled = await page.evaluate(() => window.scrollY);
    check('touch on the cube does not scroll the page', scrolled === 0);
    // pinch to zoom
    const z0 = await page.evaluate(() => cubeStudio.view.debug.orbit.zoom);
    const two = (d) => [{ x: 195 - d, y: 200, id: 1 }, { x: 195 + d, y: 200, id: 2 }];
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [two(40)[0]] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: two(40) });
    for (const d of [55, 75, 95, 110]) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: two(d) });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.waitForTimeout(250);
    const z1 = await page.evaluate(() => cubeStudio.view.debug.orbit.zoom);
    check('touch: pinching zooms and does not turn the cube', z1 < z0 - 0.1 && equal(await mainF(page), apply(solvedState(), expectedDrag(8, 0, 1))), `${z0} -> ${z1}`);
    for (const t of ['solve', 'setup', 'learn']) { await page.tap('#tab-' + t); await page.waitForTimeout(250); await shot('e2e-phone-' + t); }
    const lay2 = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
    check('phone: every tab fits the width', !lay2);
    check('no errors', logs.length === 0, logs.join(' || '));
    await ctx.close();
  }
  // resizing the window
  {
    const { ctx, page, logs } = await open();
    await page.setViewportSize({ width: 900, height: 600 }); await page.waitForTimeout(300);
    await page.setViewportSize({ width: 1600, height: 1000 }); await page.waitForTimeout(300);
    const fit = await page.evaluate(() => { const c = document.getElementById('gl'), r = c.getBoundingClientRect(); return Math.abs(c.width / (window.devicePixelRatio || 1) - r.width) < 2 && Math.abs(c.height / (window.devicePixelRatio || 1) - r.height) < 2; });
    await dragTurn(page, 8, 0, 1);
    check('resizing keeps the picture sharp and the picking accurate', fit && equal(await mainF(page), apply(solvedState(), expectedDrag(8, 0, 1))) && logs.length === 0, logs.join(' || '));
    await ctx.close();
  }
}

// ---------------------------------------------------------------- 2x2 and 4x4
function expectedDragN(P, i, k, s, quarter = 1) {
  const fl = P.FACELETS[i], n = N[fl.face], t = [0, 0, 0]; t[k] = s;
  const a = cross(n, t), axis = a.findIndex((v) => v !== 0), want = (((a[axis] * quarter) % 4) + 4) % 4;
  return Object.values(P.MOVES).find((m) => m.axis === axis && m.layers.length === 1 && m.layers[0] === fl.p[axis] / 2 && ((m.turns % 4) + 4) % 4 === want);
}
async function dragInfoN(page, P, i, k, s) {
  const fl = P.FACELETS[i];
  return page.evaluate(([p, n, k, s]) => {
    const d = cubeStudio.view.debug, T = d.T, r = document.getElementById('gl').getBoundingClientRect();
    const pt = new T.Vector3(p[0] + n[0] * 0.5, p[1] + n[1] * 0.5, p[2] + n[2] * 0.5);
    const facing = new T.Vector3().subVectors(d.camera.position, pt).normalize().dot(new T.Vector3(n[0], n[1], n[2]));
    const a = d.toScreen(pt), e = new T.Vector3(); e.setComponent(k, s * 0.5);
    const b = d.toScreen(pt.clone().add(e));
    return { x: r.left + a[0], y: r.top + a[1], dx: b[0] - a[0], dy: b[1] - a[1], facing };
  }, [fl.p.map((v) => v / 2), N[fl.face], k, s]);
}
async function dragTurnN(page, P, i, k, s, quarter = 1) {
  const g = await dragInfoN(page, P, i, k, s);
  const len = Math.hypot(g.dx, g.dy), dist = (Math.PI / 2) * quarter * 1.25 * (len / 0.5);
  await page.mouse.move(g.x, g.y); await page.mouse.down();
  await page.mouse.move(g.x + (g.dx / len) * dist, g.y + (g.dy / len) * dist, { steps: 6 });
  await page.mouse.up();
  await page.waitForTimeout(60); await idle(page);
}
async function dragSweepN(page, P, label) {
  const bad = []; let n = 0;
  for (let i = 0; i < P.SIZE; i++) {
    const na = N[P.FACELETS[i].face].findIndex((v) => v !== 0);
    const probe = await dragInfoN(page, P, i, (na + 1) % 3, 1);
    if (probe.facing < 0.2) continue;
    for (const k of [0, 1, 2].filter((x) => x !== na)) for (const s of [1, -1]) {
      const before = await mainF(page);
      await dragTurnN(page, P, i, k, s);
      const want = expectedDragN(P, i, k, s), got = await mainF(page);
      n++;
      if (!want || !P.equal(got, P.apply(before, want))) bad.push(`sticker ${i} dir ${'xyz'[k]}${s > 0 ? '+' : '-'} wanted ${want && want.name}`);
    }
  }
  check(`${P.N}x${P.N} ${label}: ${n} drags, each turns the layer under the pointer`, n === 12 * P.S && bad.length === 0, `${bad.length} wrong: ${bad.slice(0, 6).join('; ')}`);
}
async function sizes() {
  section = 'sizes';
  const { ctx, page, logs, shot } = await open();
  // a 3x3 position to come back to
  await page.fill('#algInput', "R U F'"); await page.keyboard.press('Enter'); await page.locator('#algInput').blur(); await idle(page);
  const kept3 = await mainF(page);
  for (const n of [2, 4]) {
    const P = puzzle(n), S0 = P.solvedState();
    section = `sizes/${n}x${n}`;
    await page.click(`#sizeSeg button[data-size="${n}"]`); await idle(page);
    const info = await page.evaluate(() => ({ N: cubeStudio.main.P.N, view: cubeStudio.view.size, glyph: document.getElementById('glyph').textContent, mini: document.querySelectorAll('#minimap rect').length, pressed: document.querySelector('#sizeSeg [aria-pressed="true"]').dataset.size, tri: cubeStudio.view.debug.renderer.info.render.triangles }));
    check('size button switches the model, the 3D cube, the readout and the map', info.N === n && info.view === n && info.glyph === `${n}×${n}` && info.mini === 6 * n * n && info.pressed === String(n) && info.tri > 1000, JSON.stringify(info));
    check('starts solved', P.isSolved(await mainF(page)) && (await mainF(page)).length === P.SIZE);
    // keyboard
    let bad = [];
    const keys = n === 2 ? 'UDLRFBxyz' : 'UDLRFBMESxyz';
    for (const base of keys) for (const prime of [false, true]) {
      await resetAll(page);
      const k = 'xyz'.includes(base) ? base : base.toLowerCase();
      await page.keyboard.press(prime ? 'Shift+' + k.toUpperCase() : k); await idle(page);
      if (!P.equal(await mainF(page), P.apply(S0, base + (prime ? "'" : '')))) bad.push(base + (prime ? "'" : ''));
    }
    check(`keyboard: ${keys.length} keys, plain and with Shift`, bad.length === 0, bad.join(' '));
    // turn pad
    bad = [];
    const padNames = await page.evaluate(() => [...document.querySelectorAll('#pad button')].map((b) => b.textContent));
    for (const [mod, label] of [['', 'Clockwise'], ["'", 'Counter'], ['2', 'Half turn']]) {
      await page.locator('#padMod button', { hasText: label }).click();
      for (const base of padNames) {
        await resetAll(page);
        await page.locator('#pad button', { hasText: new RegExp('^' + base + '$') }).click(); await idle(page);
        if (!P.equal(await mainF(page), P.apply(S0, base + mod))) bad.push(base + mod);
      }
    }
    await page.locator('#padMod button', { hasText: 'Clockwise' }).click();
    check(`turn pad: ${padNames.length} buttons x 3 directions (${padNames.join(' ')})`, bad.length === 0 && padNames.length === (n === 2 ? 9 : 24), bad.join(' '));
    // sequence box with this size's notation
    await resetAll(page);
    const seq = n === 2 ? "R U R' U' F2" : "Rw U2 2R' 3Fw M x' (R U)2";
    await page.fill('#algInput', seq); await page.keyboard.press('Enter'); await page.locator('#algInput').blur(); await idle(page);
    check(`sequence box runs ${n}x${n} notation`, P.equal(await mainF(page), P.applyAll(S0, P.parseAlg(seq).moves)));
    await page.fill('#algInput', n === 2 ? 'Rw' : 'R Q'); await page.keyboard.press('Enter');
    check('and rejects moves this size does not have', await visible(page, '#algError'), await text(page, '#algError'));
    await page.fill('#algInput', ''); await page.locator('#algInput').blur();
    // dragging
    await page.fill('#algInput', n === 2 ? "R U2 F' L D B2" : "R Uw2 F' 2L D Bw2 2U' R2"); await page.keyboard.press('Enter'); await page.locator('#algInput').blur(); await idle(page);
    await dragSweepN(page, P, 'front view');
    await page.click('#toolFlip'); await page.waitForTimeout(900);
    await dragSweepN(page, P, 'flipped view');
    await page.click('#toolHome'); await page.waitForTimeout(750);
    // scramble
    await resetAll(page);
    await page.click('#btnScramble'); await idle(page);
    const scr = await text(page, '#scrambleText'), f0 = await mainF(page);
    check(`scramble: ${scr.split(' ').length} turns, shown and applied`, !P.isSolved(f0) && P.equal(f0, P.applyAll(S0, P.parseAlg(scr).moves)) && scr.split(' ').length === (n === 2 ? 11 : 40), scr);
    check('timer is armed for the scramble', /Timer starts/.test(await text(page, '#playStatus')));
    if (n === 4) await shot('e2e-4x4-scrambled');
    // solve with every method
    await page.click('#tab-solve');
    const labels = await page.evaluate(() => [...document.querySelectorAll('#methodSeg button')].map((b) => b.dataset.method));
    check('methods offered for this size', JSON.stringify(labels) === JSON.stringify(n === 2 ? ['fewest', 'layers'] : ['fewest', 'cfop', 'beginner']), labels.join());
    for (const method of labels) {
      section = `sizes/${n}x${n}/${method}`;
      await page.click(`#methodSeg [data-method="${method}"]`);
      check('crossing colour picker shown only when it applies', (await visible(page, '#crossRow')) === (method !== 'fewest'));
      if (method !== 'fewest') await page.selectOption('#crossSel', '2');
      await page.click('#btnSolve');
      await page.waitForSelector('#solveOut .summary', { timeout: 40000 });
      const res = await page.evaluate(() => ({ moves: cubeStudio.solveP.moves.slice(), stages: cubeStudio.solveUI.result.stages.map((s) => ({ id: s.id, label: s.label, n: s.moves.length })) }));
      check(`solution solves it (${P.countMoves(res.moves)} turns, ${res.stages.length} stages)`, P.isSolved(P.applyAll(f0, res.moves)), res.moves.join(' '));
      if (n === 2 && method === 'fewest') check('2x2 shortest route is 11 turns or fewer', res.moves.length <= 11);
      if (n === 2 && method === 'layers') check('layer by layer names its steps', res.stages.some((s) => /First layer · green/.test(s.label)), res.stages.map((s) => s.label).join(' | '));
      if (n === 4) check('4x4 shows centres, edge pairing and a 3x3 finish', res.stages.some((s) => s.id === 'centres1') && res.stages.some((s) => s.id === 'edges') && res.stages.length >= 5, res.stages.map((s) => s.label).join(' | '));
      check('every move is a chip', (await page.locator('#solveOut .mv').count()) === res.moves.length);
      for (let i = 0; i < 3; i++) { await page.keyboard.press('ArrowRight'); await idle(page); }
      check('Right arrow steps through it', P.equal(await mainF(page), P.applyAll(f0, res.moves.slice(0, 3))));
      // follow along by hand: do the next move with the pad
      const nx = res.moves[3];
      if (nx && !P.MOVES[nx].isRotation) {
        const base = P.MOVES[nx].base, mod = nx.slice(base.length);
        if (padNames.includes(base)) {
          await page.click('#tab-play');
          await page.locator('#padMod button', { hasText: mod === '' ? 'Clockwise' : mod === "'" ? 'Counter' : 'Half turn' }).click();
          await page.locator('#pad button', { hasText: new RegExp('^' + base + '$') }).click(); await idle(page);
          await page.locator('#padMod button', { hasText: 'Clockwise' }).click();
          await page.click('#tab-solve');
          check('turning the next move by hand moves the solution along', (await page.evaluate(() => cubeStudio.solveP && cubeStudio.solveP.index)) === 4);
        }
      }
      await playToEnd(page, 'solveP', '#solveTransport');
      check('auto-play finishes the cube', P.isSolved(await mainF(page)));
      if (n === 4 && method === 'fewest') await shot('e2e-4x4-solve-done');
      await page.locator('#solveTransport button[title="Back to the start"]').click(); await idle(page);
    }
    section = `sizes/${n}x${n}`;
    // set up
    await page.click('#tab-setup');
    const pal = await page.evaluate(() => [...document.querySelectorAll('#palette .swatch')].map((b) => b.textContent));
    check('palette counts each colour out of ' + n * n, pal.slice(0, 6).every((t) => t === `${n * n}/${n * n}`), pal.join(' '));
    check(`edit map has ${6 * n * n} stickers and no fixed centres`, (await page.locator('#editNet rect').count()) === 6 * n * n && (await page.locator('#editNet rect.ctr').count()) === 0);
    check('patterns are only offered on the 3x3', !(await visible(page, '#edPatternsSec')));
    await page.click('#edBlank');
    check('Blank clears every sticker', /still blank/.test(await text(page, '#validation')) && (await page.evaluate(() => [...cubeStudio.draft].every((c) => c === 6))));
    await page.click('#edSolved');
    check('Solved fills it back in', P.isSolved(Uint8Array.from(await page.evaluate(() => [...cubeStudio.draft]))));
    // paint one sticker: two colours now wrong
    await page.locator('#palette .swatch[title="red"]').click();
    await page.locator('#editNet rect[data-i="0"]').click();
    check('painting a sticker updates the counts and explains the problem', /exactly \d+ stickers/.test(await text(page, '#validation')) && (await page.isDisabled('#edSolve')));
    await page.click('#edRandom');
    const rnd = Uint8Array.from(await page.evaluate(() => [...cubeStudio.draft]));
    check('Random makes a valid position', P.validate(rnd).ok && /valid/.test(await text(page, '#validation')));
    // twist one corner of it
    const cf = P.CORNER_FACELETS[0], tw = [rnd[cf[1]], rnd[cf[2]], rnd[cf[0]]];
    for (let k = 0; k < 3; k++) {
      await page.locator(`#palette .swatch[title="${['white', 'red', 'green', 'yellow', 'orange', 'blue'][tw[k]]}"]`).click();
      await page.locator(`#editNet rect[data-i="${cf[k]}"]`).click();
    }
    check('a twisted corner is caught', /twisted/.test(await text(page, '#validation')), await text(page, '#validation'));
    await page.click('#edRandom');
    const pos = Uint8Array.from(await page.evaluate(() => [...cubeStudio.draft]));
    if (n === 4) await shot('e2e-4x4-setup');
    await page.click('#edSolve');
    await page.waitForSelector('#solveOut .summary', { timeout: 40000 });
    const mv = await page.evaluate(() => cubeStudio.solveP.moves.slice());
    check('Solve this position solves the painted cube', P.equal(await mainF(page), pos) && P.isSolved(P.applyAll(pos, mv)));
    // learn borrows a 3x3, then gives the cube back
    await page.click('#tab-learn');
    check('Learn says its algorithms are for the 3x3', await visible(page, '#learnSizeNote'));
    await page.locator('#algGroups .alg-row').first().click(); await idle(page);
    check('practice uses a 3x3', (await page.evaluate(() => cubeStudio.view.size)) === 3);
    await page.locator('#learnDetail .btn.sm.quiet').first().click(); await idle(page);
    check('closing the card brings this cube back', (await page.evaluate(() => cubeStudio.view.size)) === n && P.equal(await mainF(page), pos));
    await page.click('#tab-play');
  }
  section = 'sizes';
  // each size keeps its own cube
  const f4 = await mainF(page);
  await page.click('#sizeSeg button[data-size="3"]'); await idle(page);
  check('back on the 3x3, its position is as it was', equal(await mainF(page), kept3));
  await page.click('#sizeSeg button[data-size="4"]'); await idle(page);
  check('and the 4x4 kept its own', puzzle(4).equal(await mainF(page), f4));
  await page.waitForTimeout(600); // the save is debounced
  const ctx2 = ctx;
  const page2 = await ctx2.newPage();
  await page2.route('**/three.min.js', (r) => r.fulfill({ path: THREE_LOCAL, contentType: 'text/javascript' }));
  await page2.goto('file://' + ROOT + '/dist/index.html');
  await page2.waitForFunction(() => window.cubeStudio, null, { timeout: 20000 }); await page2.waitForTimeout(500);
  check('reloading keeps the size and the cube', (await page2.evaluate(() => cubeStudio.main.P.N)) === 4 && puzzle(4).equal(await mainF(page2), f4));
  await page2.click('#sizeSeg button[data-size="3"]'); await page2.waitForTimeout(300);
  check('and the 3x3 saved separately', equal(await mainF(page2), kept3));
  await page2.close();
  check('no errors or warnings', logs.length === 0, logs.join(' || '));
  await ctx.close();
  // a phone
  const ph = await open({ width: 390, height: 844, scale: 2, touch: true });
  await ph.page.click('#sizeSeg button[data-size="4"]'); await idle(ph.page);
  await ph.page.click('#btnScramble'); await idle(ph.page);
  const fits = await ph.page.evaluate(() => { const r = document.getElementById('sizeSeg').getBoundingClientRect(), p = document.getElementById('stagePill').getBoundingClientRect(); return r.right <= p.left && r.left >= 0 && document.documentElement.scrollWidth <= innerWidth + 1; });
  check('phone: size switch fits beside the counter', fits);
  await ph.shot('e2e-4x4-phone');
  await ph.ctx.close();
}

// ---------------------------------------------------------------- camera
// A fake webcam (test/fakecam.js) shows the test's own cube; the page reads it like a real one.
const FAKECAM = { path: path.join(ROOT, 'test/fakecam.js') };
async function cameraFlow(n) {
  section = `camera ${n}x${n}`;
  const { ctx, page, logs, shot } = await open({ width: 1440, height: 900, init: FAKECAM });
  const wait = (fn, arg, t = 15000) => page.waitForFunction(fn, arg, { timeout: t }).then(() => true, () => false);
  await page.click(`#sizeSeg button[data-size="${n}"]`); await idle(page);
  const P = puzzle(n), f = P.randomState();
  // scan: six sides, each taken when held still
  await page.click('#tab-setup');
  await page.click('#edScan');
  check('Scan your cube starts the camera and the scan', await wait(() => cubeStudio.cam.state.mode === 'scan'));
  check('the camera switch shows on', await page.locator('#camSwitch').isChecked());
  let taken = 0;
  for (let k = 0; k < 6; k++) {
    const st = SCAN_STEPS[k], cells = Array.from(faceGrid(P, st.face, st.up), (i) => f[i]);
    await page.evaluate(() => __fakeCam.hide()); await page.waitForTimeout(350);
    await page.evaluate(([c, nn, sh]) => __fakeCam.show(c, nn, { shade: sh, jitter: 4 }), [cells, n, [1, 0.85, 0.75, 0.9, 1.1, 0.8][k]]);
    if (await wait((w) => !cubeStudio.cam.state.scan || cubeStudio.cam.state.scan.step >= w, k + 1)) taken++;
    if (k === 1) await shot(`e2e-camera-scan-${n}`);
  }
  check('all six sides are taken when held still', taken === 6, `${taken} of 6`);
  check('after six sides the scan lands in Set up', await wait(() => cubeStudio.cam.state.mode === 'setup' && cubeStudio.draft));
  const draft = await page.evaluate(() => Array.from(cubeStudio.draft));
  const wrong = draft.filter((c, i) => c !== f[i]).length;
  check('the scanned cube matches the real one', wrong === 0, `${wrong} stickers differ`);
  // solve; you are still holding the last side (the bottom) to the camera
  await page.click('#edSolve');
  check('Solve this position gives a route and the camera follows', await wait(() => cubeStudio.solveP && cubeStudio.cam.state.mode === 'follow', null, 30000));
  const turned = await wait(() => cubeStudio.cam.state.status === 'turned', null, 8000);
  check('holding the cube another way is spotted, not taken as a turn', turned, turned ? '' : JSON.stringify(await page.evaluate((ff) => {
    const c = cubeStudio.cam.state, p = cubeStudio.solveP;
    return { status: c.status, mode: c.mode, seen: (c.seen || []).join(''), p: p && { index: p.index, half: p.half, off: p.offPath, playing: p.playing, first: p.moves.slice(0, 3) }, screenIsScanned: cubeStudio.main.f.join('') === ff.join(''), tab: document.querySelector('.tabs [aria-selected=true]')?.id, solve: document.getElementById('solveOut').innerText.slice(0, 80) };
  }, Array.from(f))) + ' D view ' + Array.from(faceGrid(P, 3, 2), (i) => f[i]).join(''));
  check('and the route is kept', await page.evaluate(() => !!cubeStudio.solveP && cubeStudio.solveP.index === 0));
  if (n === 3) check('it says which way to hold it', /green facing the camera and white on top/.test(await text(page, '#camMore')), await text(page, '#camMore'));
  const moves = await page.evaluate(() => cubeStudio.solveP.moves.slice());
  let state = f;
  await page.evaluate(([c, nn]) => __fakeCam.show(c, nn, { jitter: 2 }), [frontColours(P, state), n]);
  check('held the right way, it sees the cube is in step', await wait(() => cubeStudio.cam.state.status === 'good'));
  check('arrows show the first turn on the 3D cube', await page.evaluate(() => !!cubeStudio.view.hintMove && cubeStudio.view.hintMove.name === cubeStudio.solveP.moves[0]));
  await shot(`e2e-camera-follow-${n}`);
  // make turns on the "real" cube; the screen follows (turns the camera can't see are caught by the next one)
  const steps = Math.min(10, moves.length);
  for (let k = 0; k < steps; k++) {
    state = P.apply(state, P.MOVES[moves[k]]);
    await page.evaluate(() => __fakeCam.hide()); await page.waitForTimeout(150);
    await page.evaluate(([c, nn]) => __fakeCam.show(c, nn, { jitter: 3 }), [frontColours(P, state), n]);
    if (frontColours(P, state).join() === frontColours(P, P.apply(state, P.MOVES[P.invertMove(moves[k])])).join()) continue;
    await wait((idx) => cubeStudio.solveP && cubeStudio.solveP.index >= idx, k + 1, 8000);
  }
  const idx = await page.evaluate(() => cubeStudio.solveP.index);
  check('the screen follows turns made on the real cube', idx >= steps - 1, `${idx} of ${steps}`);
  // a wrong turn (one the camera can tell apart) is followed and flagged; undoing it puts things back
  const at = Uint8Array.from(await page.evaluate(() => Array.from(cubeStudio.main.f)));
  const ahead = [at]; for (const m of moves.slice(idx)) ahead.push(P.apply(ahead[ahead.length - 1], P.MOVES[m]));
  // (not the faces of the turns either side: U when U2 is next counts as half of it, and U after U' is a step back)
  const near = [moves[idx - 1], moves[idx]].filter(Boolean).map((m) => m[0]);
  const wrongMove = ['U', 'R', 'L', 'D', "U'", "R'", "L'", "D'"].find((m) => !near.includes(m[0]) && (() => { const e = explain(P, at, frontColours(P, P.apply(at, P.MOVES[m])), ahead); return e.kind === 'move' && e.name === m; })());
  await page.evaluate(([c, nn]) => __fakeCam.show(c, nn), [frontColours(P, P.apply(at, P.MOVES[wrongMove])), n]);
  const flagged = await wait(() => cubeStudio.solveP && cubeStudio.solveP.offPath, null, 8000);
  check(`a wrong turn (${wrongMove}) is followed and flagged off the route`, flagged, flagged ? '' : JSON.stringify(await page.evaluate(() => ({ status: cubeStudio.cam.state.status, extra: cubeStudio.cam.state.statusExtra, index: cubeStudio.solveP && cubeStudio.solveP.index, next: cubeStudio.solveP && cubeStudio.solveP.moves.slice(cubeStudio.solveP.index, cubeStudio.solveP.index + 3), say: document.getElementById('camSay').textContent, trail: cubeStudio.cam.state.trail.length }))) + ` test idx ${idx}`);
  check('the camera card says the turn was off the route', /wasn.t on the route/.test(await text(page, '#camSay')), await text(page, '#camSay'));
  await page.evaluate(([c, nn]) => __fakeCam.show(c, nn), [frontColours(P, at), n]);
  check('undoing it on the real cube puts the screen back on the route', await wait(() => cubeStudio.solveP && !cubeStudio.solveP.offPath, null, 8000));
  // the switch
  await page.click('.cam-switch');
  check('the switch turns the camera off and hides it', await wait(() => cubeStudio.cam.state.mode === 'off' && document.getElementById('cam').hidden));
  check('no errors or warnings', logs.length === 0, logs.join(' || '));
  await ctx.close();
}
async function camera() {
  for (const n of (process.env.CAM_SIZES || '3,2,4').split(',').map(Number)) await cameraFlow(n);
  section = 'camera';
  // a blocked camera (as inside Claude's viewer, or when access is refused)
  const b = await open({ init: FAKECAM });
  await b.page.evaluate(() => { window.__camBlocked = true; });
  await b.page.click('.cam-switch');
  check('a blocked camera turns the switch back off', await b.page.waitForFunction(() => cubeStudio.cam.state.mode === 'error', null, { timeout: 5000 }).then(() => true, () => false) && !(await b.page.locator('#camSwitch').isChecked()));
  check('and says why', /blocked/i.test(await text(b.page, '#camSay')), await text(b.page, '#camSay'));
  await b.ctx.close();
  // without camera support at all
  const u = await open({ init: () => { Object.defineProperty(navigator, 'mediaDevices', { value: undefined }); } });
  await u.page.click('.cam-switch');
  check('no camera support: explained, switch back off', await u.page.waitForFunction(() => cubeStudio.cam.state.mode === 'error', null, { timeout: 5000 }).then(() => true, () => false) && !(await u.page.locator('#camSwitch').isChecked()), await text(u.page, '#camSay'));
  await u.ctx.close();
  // arrows switch on the Solve tab
  const a = await open();
  await a.page.click('#btnScramble'); await idle(a.page);
  await a.page.click('#tab-solve'); await a.page.click('#btnSolve');
  await a.page.waitForFunction(() => cubeStudio.solveP, null, { timeout: 30000 });
  check('arrows show the next turn', await a.page.evaluate(() => cubeStudio.view.hintMove && cubeStudio.view.hintMove.name === cubeStudio.solveP.moves[0]));
  await a.page.locator('#solveTransport .transport-opts .switch').click();
  check('the Arrows switch hides them', await a.page.evaluate(() => !cubeStudio.view.hintMove));
  await a.page.locator('#solveTransport .transport-opts .switch').click();
  await a.page.click('#solveTransport button[title^="Step forward"]');
  await idle(a.page);
  check('and back on, they move on with each step', await a.page.evaluate(() => cubeStudio.solveP.index === 1 && cubeStudio.view.hintMove && cubeStudio.view.hintMove.name === cubeStudio.solveP.moves[1]));
  check('no errors or warnings (arrows)', a.logs.length === 0, a.logs.join(' || '));
  await a.ctx.close();
  // a phone: the scan card stays below the top bar, nothing spills sideways
  const ph = await open({ width: 390, height: 844, scale: 2, touch: true, init: FAKECAM });
  await ph.page.click('#tab-setup'); await ph.page.click('#edScan');
  await ph.page.waitForFunction(() => cubeStudio.cam.state.mode === 'scan');
  await ph.page.evaluate(() => __fakeCam.show([0, 1, 2, 3, 4, 5, 0, 1, 2], 3));
  await ph.page.waitForTimeout(400);
  const lay = await ph.page.evaluate(() => { const r = (s) => document.querySelector(s).getBoundingClientRect(); return { card: r('#cam').top, bar: r('.cam-switch').bottom, wide: document.documentElement.scrollWidth, vw: innerWidth }; });
  check('phone: the scan card sits below the camera switch', lay.card >= lay.bar, JSON.stringify(lay));
  check('phone: nothing spills sideways', lay.wide <= lay.vw + 1, JSON.stringify(lay));
  await ph.shot('e2e-camera-phone');
  await ph.ctx.close();
}

const SECTIONS = { boot, play, drag, solve, setup, learn, misc, sizes, camera };
const want = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(SECTIONS);
const t0 = Date.now();
for (const s of want) {
  try { await SECTIONS[s](); }
  catch (e) { section = s; check('section ran to the end', false, e.message.split('\n').slice(0, 3).join(' | ')); }
}
if (browser) await browser.close();
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length} passed, ${failed.length} failed (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
process.exit(failed.length ? 1 : 0);
