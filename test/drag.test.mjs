// Drag commit thresholds: a phone drag past ~10° must turn the piece.
// Requiring half a Pyraminx step (60°) made tip drags in Guide feel
// broken — the piece snapped back and the camera seemed to move instead
// (Yanai's video, 2026-12-25).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { PYRAMINX } from '../src/pyraminx.js';
import { DUO } from '../src/pyraminx-duo.js';

test('pyraminx drag commits after a short drag, both ways', () => {
  assert.equal(PYRAMINX.dragSnap(0.1).q, 0);
  assert.equal(PYRAMINX.dragSnap(-0.2).q, 1);
  assert.equal(PYRAMINX.dragSnap(0.2).q, -1);
  assert.equal(PYRAMINX.dragSnap(0.35).q, -1);
  assert.equal(PYRAMINX.dragSnap(-2).q, 1);
});

test('pyramorphix drag commits after a short drag, half turn still possible', () => {
  assert.equal(DUO.dragSnap(0.1).q, 0);
  assert.equal(DUO.dragSnap(-0.2).q, 1);
  assert.equal(DUO.dragSnap(0.35).q, -1);
  assert.equal(DUO.dragSnap(Math.PI).q, -2);
});

test('touch grab probes nearby points before orbiting', () => {
  const src = fs.readFileSync(new URL('../src/view3d.js', import.meta.url), 'utf8');
  assert.match(src, /for \(const r of \[14, 26, 38\]\)/);
  assert.match(src, /dragCandidates\(shownF, drag\.hit\.pieceId\)\.length <= 1 \? 5 : 8/);
  // Angle is measured from pointerdown, so the pending segment counts
  // towards a short drag instead of being thrown away.
  assert.match(src, /pointerAngleVec\(\{ clientX: g\.x0, clientY: g\.y0 \}/);
});
