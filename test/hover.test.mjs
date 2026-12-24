import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const view = readFileSync(new URL('../src/view3d.js', import.meta.url), 'utf8');

// Yanai, 2026-12-24: hovering the Pyramorphix showed a white triangle in the
// middle of the blue face, overlapping stickers — the outline was centred on
// the cursor point instead of the hovered sticker.
test('Pyramorphix hover outline is centred on the sticker, not the cursor', () => {
  const pick = view.slice(view.indexOf('function pickDuo'), view.indexOf('const toScreen'));
  assert.match(pick, /tile\.getWorldPosition\(centre\)/);
  assert.match(pick, /c: \[centre\.x, centre\.y, centre\.z\]/);
  assert.doesNotMatch(pick, /c: \[hit\.point\.x/);
  // normal comes from the sticker's own orientation, so a body hit near a
  // seam still outlines the nearest sticker flat on its face
  assert.match(pick, /new T\.Vector3\(0, 0, 1\)\.applyQuaternion\(quat\)/);
});

test('hover frame hugs the sticker edge and sits just above its surface', () => {
  assert.match(view, /x \* 1\.015/);
  assert.match(view, /x \* 0\.93/);
  assert.match(view, /n\[0\] \* 0\.045/);
  assert.doesNotMatch(view, /n\[0\] \* 0\.09/);
});

// Yanai, 2026-12-24: Pyraminx sticker lines were barely visible and
// same-colour triangles merged; Morphix needs a clear but thinner gap.
test('tetrahedral stickers have clear black gaps', () => {
  assert.match(view, /small \? 0\.90 : 0\.94/);
  assert.doesNotMatch(view, /small \? 0\.988 : 0\.972/);
});

test('cube/tower hover frame is centred on the cubie, sized to the tile', () => {
  // tile is 0.805 wide; the 0.88 frame around the cubie centre outlines it
  assert.match(view, /roundedFrameShape\(0\.88, 0\.88/);
  assert.match(view, /hoverMesh\.position\.set\(c\[0\]/);
});
