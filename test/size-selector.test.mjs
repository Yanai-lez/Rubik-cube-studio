import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const css = fs.readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');
const html = fs.readFileSync(new URL('../src/index.template.html', import.meta.url), 'utf8');

test('all eight puzzles are in the size selector', () => {
  const seg = html.match(/id="sizeSeg"[\s\S]*?<\/div>/)[0];
  assert.equal((seg.match(/data-size=/g) || []).length, 8);
  assert.match(seg, /Pyraminx/);
});

test('phone size selector is a 4x2 grid with no sideways scroll', () => {
  assert.doesNotMatch(css, /\.size-seg \{[^}]*flex-wrap: nowrap/);
  const phone = css.slice(css.indexOf('All eight puzzles visible'));
  assert.match(phone, /grid-template-columns: repeat\(4, minmax\(0, 1fr\)\)/);
  assert.match(phone, /overflow: visible/);
});

test('phone size selector rows are compact', () => {
  const phone = css.slice(css.indexOf('All eight puzzles visible'));
  assert.match(phone, /min-height: 25px; height: 25px/);
  assert.match(phone, /font-size: 10\.5px/);
  assert.match(phone, /padding: 1px; border-radius: 13px/);
});

test('15s inspection timer is removed', () => {
  const app = fs.readFileSync(new URL('../src/app.js', import.meta.url), 'utf8');
  assert.doesNotMatch(html, /btnInspect|15s Inspection/);
  assert.doesNotMatch(app, /inspecting|inspect0|15s WCA/);
});

test('big timer and stats cards are removed, compact status remains', () => {
  const app = fs.readFileSync(new URL('../src/app.js', import.meta.url), 'utf8');
  assert.doesNotMatch(html, /hudCard|statsCard|id="timer"|0:00\.00/);
  assert.match(html, /class="play-status"/);
  assert.match(html, /id="moveCount"/);
  assert.doesNotMatch(app, /renderStats|recordSolve|timer\.(arm|reset|draw)/);
});
