// view3d.js — the 3D cube: rendering, turn animation, drag-to-turn, orbit and zoom.
// The cube is always drawn from a facelet array: after each turn the pieces snap back to their
// home positions and are recoloured, so the picture can never drift from the logical state.

import { puzzle } from './nxn.js';
import { arrowsFor } from './arrows.js';
import { faceFrame } from './vision.js';

export const STICKER_HEX = ['#f5f5f2', '#e2223a', '#10b15a', '#ffd60a', '#ff8412', '#1c5fe6'];
const HALF_PI = Math.PI / 2;
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const easeOut = (t) => 1 - Math.pow(1 - t, 3);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** 3x3 name of the turn made by rotating layer `layer` of `axis` by q quarter turns about the positive axis. */
export function turnName(axis, layer, q) { return puzzle(3).turnName(axis, layer, q); }

export function createView(canvas, hooks = {}) {
  const T = window.THREE;
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = T.NoToneMapping; // keeps the six colours true; the lighting below is balanced to stay under clipping

  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(30, 1, 0.5, 80);

  // ---- studio lighting: a small room of soft boxes, baked into an environment map ----
  {
    const env = new T.Scene();
    const box = new T.BoxGeometry(1, 1, 1);
    const lum = (v, tint = [1, 1, 1]) => new T.MeshBasicMaterial({ color: new T.Color(v * tint[0], v * tint[1], v * tint[2]), side: T.DoubleSide });
    const room = new T.Mesh(box, lum(0.13, [0.95, 0.98, 1.06]));
    room.scale.set(30, 30, 30); env.add(room);
    const panel = (v, pos, scale, tint) => { const m = new T.Mesh(box, lum(v, tint)); m.position.set(...pos); m.scale.set(...scale); env.add(m); };
    panel(3.3, [0, 12, 2], [12, 0.2, 12]);                   // overhead soft box
    panel(3.1, [-12, 3, 5], [0.2, 9, 9], [1, 0.97, 0.93]);   // warm key, camera left
    panel(2.2, [12, 2, 3], [0.2, 7, 8], [0.92, 0.96, 1]);    // cool fill, camera right
    panel(2.4, [3, 4, 13], [10, 7, 0.2]);                    // behind the camera
    panel(0.6, [0, -12, 0], [14, 0.2, 14]);                  // floor bounce
    const pmrem = new T.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(env, 0.03).texture;
    pmrem.dispose();
  }
  const key = new T.DirectionalLight(0xffffff, 1.9);
  key.position.set(5, 9, 7);
  scene.add(key);

  // ---- geometry ----
  function roundedBox(size, radius, k) {
    const seg = 2 * k + 1, g = new T.BoxGeometry(size, size, size, seg, seg, seg);
    const pos = g.attributes.position, nor = g.attributes.normal, h = size / 2 - radius;
    const remap = (v) => {
      const i = Math.round((v / size + 0.5) * seg);
      if (i <= k) return -(h + radius * Math.tan((Math.PI / 4) * (1 - i / k)));
      if (i >= seg - k) return h + radius * Math.tan((Math.PI / 4) * (1 - (seg - i) / k));
      return -h + (2 * h * (i - k)) / (seg - 2 * k);
    };
    const v = new T.Vector3(), c = new T.Vector3(), n = new T.Vector3();
    for (let i = 0; i < pos.count; i++) {
      v.set(remap(pos.getX(i)), remap(pos.getY(i)), remap(pos.getZ(i)));
      c.set(clamp(v.x, -h, h), clamp(v.y, -h, h), clamp(v.z, -h, h));
      n.subVectors(v, c);
      if (n.lengthSq() < 1e-10) n.set(nor.getX(i), nor.getY(i), nor.getZ(i)); else n.normalize();
      pos.setXYZ(i, c.x + n.x * radius, c.y + n.y * radius, c.z + n.z * radius);
      nor.setXYZ(i, n.x, n.y, n.z);
    }
    return g;
  }
  function tileGeometry(w, r) {
    const s = new T.Shape(), h = w / 2;
    s.moveTo(-h + r, -h); s.lineTo(h - r, -h); s.absarc(h - r, -h + r, r, -HALF_PI, 0, false);
    s.lineTo(h, h - r); s.absarc(h - r, h - r, r, 0, HALF_PI, false);
    s.lineTo(-h + r, h); s.absarc(-h + r, h - r, r, HALF_PI, Math.PI, false);
    s.lineTo(-h, -h + r); s.absarc(-h + r, -h + r, r, Math.PI, Math.PI * 1.5, false);
    const g = new T.ExtrudeGeometry(s, { depth: 0.012, bevelEnabled: true, bevelThickness: 0.016, bevelSize: 0.016, bevelSegments: 4, curveSegments: 10 });
    g.translate(0, 0, 0.008);
    return g;
  }

  const BODY = 0.985;
  const bodyGeo = roundedBox(BODY, 0.085, 4);
  const tileGeo = tileGeometry(0.8, 0.13);
  const bodyMat = new T.MeshPhysicalMaterial({ color: 0x0b0c0f, roughness: 0.38, metalness: 0, clearcoat: 0.25, clearcoatRoughness: 0.35 });
  const tileMats = STICKER_HEX.map((hex) => new T.MeshPhysicalMaterial({ color: hex, roughness: 0.32, metalness: 0, clearcoat: 0.55, clearcoatRoughness: 0.22 }));
  const blankMat = new T.MeshStandardMaterial({ color: 0x565c69, roughness: 0.85, metalness: 0 });
  const dimMat = new T.MeshStandardMaterial({ color: 0x2c3039, roughness: 0.7, metalness: 0 });

  const root = new T.Group(), pivot = new T.Group();
  root.add(pivot); scene.add(root);
  let P = null, N = 3, H = 1; // the puzzle shown, its size, and the coordinate of its outer layers
  let cubies = [], tiles = [];
  const NORMALS = [[0, 1, 0], [1, 0, 0], [0, 0, 1], [0, -1, 0], [-1, 0, 0], [0, 0, -1]];
  const zAxis = new T.Vector3(0, 0, 1);
  /** Build the pieces for a puzzle of another size (only the ones you can see: a 4x4 has no core). */
  function build(puz) {
    for (const c of cubies) c.parent && c.parent.remove(c);
    pivot.quaternion.identity();
    P = puz; N = puz.N; H = (N - 1) / 2;
    cubies = []; tiles = new Array(P.SIZE);
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) for (let k = 0; k < N; k++) {
      if (i > 0 && i < N - 1 && j > 0 && j < N - 1 && k > 0 && k < N - 1) continue;
      const c = [i - H, j - H, k - H];
      const g = new T.Group();
      g.position.set(...c);
      g.userData.c = c;
      g.add(new T.Mesh(bodyGeo, bodyMat));
      NORMALS.forEach((n, face) => {
        if (n[0] * c[0] + n[1] * c[1] + n[2] * c[2] !== H) return;
        const tile = new T.Mesh(tileGeo, blankMat);
        tile.position.set(n[0], n[1], n[2]).multiplyScalar(BODY / 2);
        tile.quaternion.setFromUnitVectors(zAxis, new T.Vector3(n[0], n[1], n[2]));
        tiles[P.faceletAtView(c, face)] = tile;
        g.add(tile);
      });
      root.add(g); cubies.push(g);
    }
    hitBox.geometry.dispose();
    hitBox.geometry = new T.BoxGeometry(N, N, N);
    shadow.scale.setScalar(N / 3); shadow.position.y = -2.3 * (N / 3);
    shownF = new Uint8Array(P.SIZE).fill(6); shownMask = new Uint8Array(P.SIZE);
    if (width > 1) resize();
  }

  // soft contact shadow under the floating cube
  const shadowCanvas = document.createElement('canvas');
  shadowCanvas.width = shadowCanvas.height = 256;
  {
    const g = shadowCanvas.getContext('2d'), grd = g.createRadialGradient(128, 128, 8, 128, 128, 128);
    grd.addColorStop(0, 'rgba(0,0,0,0.62)'); grd.addColorStop(0.45, 'rgba(0,0,0,0.26)'); grd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grd; g.fillRect(0, 0, 256, 256);
  }
  const shadowMat = new T.MeshBasicMaterial({ map: new T.CanvasTexture(shadowCanvas), transparent: true, depthWrite: false, toneMapped: false, opacity: 0.5 });
  const shadow = new T.Mesh(new T.PlaneGeometry(8.4, 8.4), shadowMat);
  shadow.rotation.x = -HALF_PI; shadow.position.y = -2.3; shadow.renderOrder = -1;
  scene.add(shadow);

  // picking uses one big box: exact flat faces, no gaps between pieces
  const hitBox = new T.Mesh(new T.BoxGeometry(3, 3, 3), new T.MeshBasicMaterial());
  hitBox.updateMatrixWorld();
  const raycaster = new T.Raycaster(), ndc = new T.Vector2();

  // ---- state ----
  let shownF = null, shownMask = null;
  function paint(f, mask) {
    if (f.length !== tiles.length) return; // a state for another size: ignore it
    shownF = f; shownMask = mask;
    for (let i = 0; i < tiles.length; i++) tiles[i].material = mask && mask[i] ? dimMat : f[i] > 5 ? blankMat : tileMats[f[i]];
  }

  // ---- turn arrows: "this layer, this way", drawn on the stickers ----
  const hint = new T.Group();
  scene.add(hint);
  const inkMat = new T.MeshBasicMaterial({ color: 0x14161d, side: T.DoubleSide, toneMapped: false });
  const haloMat = new T.MeshBasicMaterial({ color: 0xffffff, side: T.DoubleSide, toneMapped: false, transparent: true, opacity: 0.94, depthWrite: false });
  let hintMove = null, badgeTex = null;
  function lineShape(len, w, hw, hl, tail = 0, tip = 0) {
    const s = new T.Shape(), x0 = -len / 2 - tail, xh = len / 2 - hl, x1 = len / 2 + tip;
    s.moveTo(x0, -w / 2); s.lineTo(xh, -w / 2); s.lineTo(xh, -hw / 2); s.lineTo(x1, 0);
    s.lineTo(xh, hw / 2); s.lineTo(xh, w / 2); s.lineTo(x0, w / 2); s.closePath();
    return s;
  }
  function arcShape(r, w, hw, hl, tail = 0, tip = 0) {
    const s = new T.Shape(), a0 = 0.42 * Math.PI - tail / r, a1 = a0 + 1.42 * Math.PI + tail / r, steps = 40;
    const at = (rad, a) => [rad * Math.cos(a), rad * Math.sin(a)];
    s.moveTo(...at(r + w / 2, a0));
    for (let i = 1; i <= steps; i++) s.lineTo(...at(r + w / 2, a0 + ((a1 - a0) * i) / steps));
    const [cx, cy] = at(r, a1), tx = -Math.sin(a1), ty = Math.cos(a1);
    s.lineTo(...at(r + hw / 2, a1)); s.lineTo(cx + tx * (hl + tip), cy + ty * (hl + tip)); s.lineTo(...at(r - hw / 2, a1));
    for (let i = steps; i >= 0; i--) s.lineTo(...at(r - w / 2, a0 + ((a1 - a0) * i) / steps));
    s.closePath();
    return s;
  }
  function badge() {
    if (!badgeTex) {
      const c = document.createElement('canvas'); c.width = c.height = 128;
      const g = c.getContext('2d');
      g.fillStyle = '#ffffff'; g.beginPath(); g.arc(64, 64, 62, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#14161d'; g.beginPath(); g.arc(64, 64, 52, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#ffffff'; g.font = '700 70px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('2', 64, 69);
      badgeTex = new T.CanvasTexture(c);
    }
    const sp = new T.Sprite(new T.SpriteMaterial({ map: badgeTex, toneMapped: false }));
    sp.scale.setScalar(0.38);
    return sp;
  }
  function clearHint() {
    while (hint.children.length) { const o = hint.children.pop(); if (o.geometry) o.geometry.dispose(); if (o.isSprite) o.material.dispose(); }
  }
  /** Show arrows for the turn `move` (null hides them). */
  function setHint(move) {
    if (move === hintMove) return;
    hintMove = move;
    clearHint();
    if (move && P) {
      const len = N - 0.8, e = 0.045, lift = H + 0.555, r = Math.max(0.6, N * 0.27);
      const SW = 0.15, HW = 0.44, HL = 0.36;
      let badged = false;
      const items = arrowsFor(P, move), front = (x) => x.face <= 2; // U, R and F face you in the usual view
      const first = items.find((x) => x.kind === 'arc' && front(x)) || items.find(front) || items[0];
      for (const it of items) {
        const { n, up, right } = faceFrame(it.face), V = (v) => new T.Vector3(...v);
        const base = new T.Matrix4().makeBasis(V(right), V(up), V(n)).setPosition(V(n).multiplyScalar(lift));
        const local = new T.Matrix4();
        let halo, ink, badgeAt;
        if (it.kind === 'line') {
          const ang = Math.atan2(it.dir[1], it.dir[0]);
          local.makeRotationZ(ang).setPosition(it.at[0], it.at[1], 0);
          halo = lineShape(len, SW + 2 * e, HW + 2.6 * e, HL, e, 1.5 * e); ink = lineShape(len, SW, HW, HL);
          badgeAt = [it.at[0] - Math.sin(ang) * 0.42, it.at[1] + Math.cos(ang) * 0.42];
        } else {
          if (!it.ccw) local.makeScale(1, -1, 1);
          halo = arcShape(r, SW + 2 * e, HW + 2.6 * e, HL, e, 1.5 * e); ink = arcShape(r, SW, HW, HL);
          badgeAt = [0, 0];
        }
        const m = base.clone().multiply(local);
        const hm = new T.Mesh(new T.ShapeGeometry(halo), haloMat), im = new T.Mesh(new T.ShapeGeometry(ink), inkMat);
        hm.applyMatrix4(m); im.applyMatrix4(new T.Matrix4().makeTranslation(...V(n).multiplyScalar(0.006).toArray()).multiply(m));
        hm.renderOrder = 4; im.renderOrder = 5;
        hint.add(hm, im);
        // one "2" per half turn, in the middle of the round arrow when there is one
        if (it.double && !badged && it === first) {
          badged = true;
          const b = badge(), p = V(right).multiplyScalar(badgeAt[0]).add(V(up).multiplyScalar(badgeAt[1])).add(V(n).multiplyScalar(lift + 0.14));
          b.position.copy(p); b.renderOrder = 6; hint.add(b);
        }
      }
    }
    invalidate();
  }

  // ---- camera ----
  const HOME = { theta: 0.66, phi: 1.12, zoom: 1 };
  const orbit = { ...HOME, vTheta: 0, vPhi: 0, base: 12, tween: null };
  let width = 1, height = 1;
  function placeCamera() {
    const r = orbit.base * orbit.zoom, sp = Math.sin(orbit.phi);
    camera.position.set(r * sp * Math.sin(orbit.theta), r * Math.cos(orbit.phi), r * sp * Math.cos(orbit.theta));
    camera.lookAt(0, -0.34 * (N / 3), 0);
  }
  function resize() {
    const rect = canvas.getBoundingClientRect();
    width = Math.max(1, rect.width); height = Math.max(1, rect.height);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    const vHalf = (camera.fov * Math.PI) / 360, hHalf = Math.atan(Math.tan(vHalf) * camera.aspect);
    orbit.base = (3.45 * (N / 3)) / Math.sin(Math.min(vHalf, hHalf));
    camera.updateProjectionMatrix();
    invalidate();
  }

  // ---- animation queue ----
  const queue = [];
  let anim = null, idleWaiters = [];
  const axisVec = [new T.Vector3(1, 0, 0), new T.Vector3(0, 1, 0), new T.Vector3(0, 0, 1)];
  function grab(axis, layers) { for (const c of cubies) if (layers.includes(c.userData.c[axis])) pivot.add(c); }
  function release() {
    while (pivot.children.length) root.add(pivot.children[0]);
    pivot.quaternion.identity();
  }
  function settleIdle() { if (!anim && !queue.length) { const w = idleWaiters; idleWaiters = []; w.forEach((fn) => fn()); } }
  function startNext() {
    if (anim || !queue.length) { settleIdle(); return; }
    const it = queue.shift();
    const hurry = queue.length > 1 ? Math.max(0.3, 2.2 / (queue.length + 1)) : 1;
    const span = Math.abs(it.move.turns) === 2 ? 1.45 : 1;
    grab(it.move.axis, it.move.layers);
    anim = { kind: 'move', it, axis: it.move.axis, from: 0, to: it.move.turns * HALF_PI, t0: performance.now(), dur: Math.max(1, it.duration * hurry * span), ease: easeInOut };
    hooks.onMoveStart && hooks.onMoveStart(it.move);
    invalidate();
  }
  function finishAnim() {
    const a = anim; anim = null;
    release();
    if (a.kind === 'move') { paint(a.it.f, a.it.mask); a.it.resolve(); }
    if (a.kind === 'settle') a.done();
    startNext();
  }
  /** Animate one turn, then show state f. Resolves when that turn has finished. */
  function enqueue(move, f, mask, duration) {
    cancelTurnDrag();
    return new Promise((resolve) => { queue.push({ move, f, mask, duration, resolve }); startNext(); });
  }
  /** A half-dragged layer goes back where it was: something else is about to move the cube. */
  function cancelTurnDrag() {
    if (!drag || (drag.type !== 'turn' && drag.type !== 'pending')) return;
    if (drag.type === 'turn') release();
    drag = null;
  }
  /** Finish everything pending at once. */
  function flush() {
    let last = null;
    if (anim) { const a = anim; anim = null; release(); if (a.kind === 'move') { last = a.it; a.it.resolve(); } if (a.kind === 'settle') a.done(); }
    while (queue.length) { last = queue.shift(); last.resolve(); }
    if (last) paint(last.f, last.mask);
    cancelTurnDrag();
    settleIdle(); invalidate();
  }
  function setState(f, mask) { flush(); paint(f, mask); invalidate(); }
  function whenIdle() { return new Promise((res) => { if (!anim && !queue.length) res(); else idleWaiters.push(res); }); }
  /** Wiggle the layer of a move without turning it: "this one, this way". */
  function nudge(move) {
    if (anim || queue.length || drag) return;
    grab(move.axis, move.layers);
    anim = { kind: 'nudge', axis: move.axis, amp: Math.sign(move.turns) * 0.3, t0: performance.now(), dur: 900 };
    invalidate();
  }

  // ---- pointer interaction ----
  let mode = 'turn', drag = null;
  const pointers = new Map();
  function pick(e) {
    const rect = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    const hit = raycaster.intersectObject(hitBox, false)[0];
    if (!hit) return null;
    const n = [Math.round(hit.face.normal.x), Math.round(hit.face.normal.y), Math.round(hit.face.normal.z)];
    const na = n[0] ? 0 : n[1] ? 1 : 2, pt = [hit.point.x, hit.point.y, hit.point.z];
    const c = pt.map((v, k) => (k === na ? n[k] * H : clamp(Math.floor(v + N / 2), 0, N - 1) - H));
    const face = n[1] === 1 ? 0 : n[0] === 1 ? 1 : n[2] === 1 ? 2 : n[1] === -1 ? 3 : n[0] === -1 ? 4 : 5;
    return { n, na, c, point: hit.point.clone(), facelet: P.faceletAtView(c, face) };
  }
  const toScreen = (v) => { const p = v.clone().project(camera); return [(p.x * 0.5 + 0.5) * width, (-p.y * 0.5 + 0.5) * height]; };

  function beginTurn(g, dx, dy) {
    // which of the two directions along the face is the pointer following?
    const cand = [0, 1, 2].filter((k) => k !== g.hit.na).map((k) => {
      const a = toScreen(g.hit.point), b = toScreen(g.hit.point.clone().addScaledVector(axisVec[k], 0.5));
      const sx = b[0] - a[0], sy = b[1] - a[1], len = Math.hypot(sx, sy) || 1;
      return { k, ux: sx / len, uy: sy / len, pxPerUnit: len / 0.5, score: Math.abs((dx * sx + dy * sy) / len) };
    });
    const t = cand[0].score >= cand[1].score ? cand[0] : cand[1];
    const axis = 3 - g.hit.na - t.k; // the remaining axis is the one the layer turns about
    const nV = new T.Vector3(...g.hit.n), sign = Math.sign(nV.cross(axisVec[t.k]).getComponent(axis)) || 1;
    const layer = g.hit.c[axis];
    grab(axis, [layer]);
    drag = { type: 'turn', axis, layer, sign, t, x0: g.x0, y0: g.y0, angle: 0 };
  }
  function endTurn() {
    const d = drag; drag = null;
    const mag = Math.abs(d.angle);
    const q = mag < 0.3 ? 0 : Math.sign(d.angle) * Math.max(1, Math.min(2, Math.round(mag / HALF_PI)));
    const to = q * HALF_PI;
    anim = {
      kind: 'settle', axis: d.axis, from: d.angle, to, t0: performance.now(), dur: 70 + 150 * Math.min(1, Math.abs(to - d.angle) / HALF_PI), ease: easeOut,
      done: () => { if (q !== 0 && hooks.onUserTurn) hooks.onUserTurn(P.turnName(d.axis, d.layer, q)); },
    };
    invalidate();
  }

  canvas.addEventListener('pointerdown', (e) => {
    hooks.onGesture && hooks.onGesture();
    try { canvas.setPointerCapture(e.pointerId); } catch (_) { /* older browsers */ }
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    orbit.tween = null; orbit.vTheta = orbit.vPhi = 0;
    if (pointers.size === 2) {
      if (drag && drag.type === 'turn') { release(); }
      const [a, b] = [...pointers.values()];
      drag = { type: 'pinch', d0: Math.hypot(a.x - b.x, a.y - b.y), zoom0: orbit.zoom, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
      return;
    }
    const hit = e.button === 0 && !e.shiftKey ? pick(e) : null;
    if (hit && mode === 'turn') { hooks.onGrab && hooks.onGrab(); flush(); drag = { type: 'pending', hit, x0: e.clientX, y0: e.clientY }; }
    else if (hit && mode === 'paint') drag = { type: 'tap', hit, x0: e.clientX, y0: e.clientY };
    else drag = { type: 'orbit', x: e.clientX, y: e.clientY };
    canvas.style.cursor = drag.type === 'orbit' ? 'grabbing' : '';
  });
  canvas.addEventListener('pointermove', (e) => {
    const p = pointers.get(e.pointerId);
    if (!p) { // hover
      const hit = pick(e);
      canvas.style.cursor = hit ? (mode === 'paint' ? 'crosshair' : 'grab') : 'default';
      return;
    }
    p.x = e.clientX; p.y = e.clientY;
    if (!drag) return;
    if (drag.type === 'pinch' && pointers.size >= 2) {
      const [a, b] = [...pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y), mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      orbit.zoom = clamp(drag.zoom0 * (drag.d0 / Math.max(20, d)), 0.62, 1.9);
      orbit.theta -= (mx - drag.mx) * 0.007; orbit.phi = clamp(orbit.phi - (my - drag.my) * 0.007, 0.12, Math.PI - 0.12);
      drag.mx = mx; drag.my = my;
      invalidate(); return;
    }
    if (drag.type === 'pending' || drag.type === 'tap') {
      const dx = e.clientX - drag.x0, dy = e.clientY - drag.y0;
      if (Math.hypot(dx, dy) < 7) return;
      if (drag.type === 'tap') drag = { type: 'orbit', x: e.clientX, y: e.clientY };
      else beginTurn(drag, dx, dy);
    }
    if (drag.type === 'turn') {
      const along = (e.clientX - drag.x0) * drag.t.ux + (e.clientY - drag.y0) * drag.t.uy;
      drag.angle = clamp((drag.sign * along) / drag.t.pxPerUnit / 1.25, -Math.PI, Math.PI);
      pivot.quaternion.setFromAxisAngle(axisVec[drag.axis], drag.angle);
      invalidate();
    } else if (drag.type === 'orbit') {
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      drag.x = e.clientX; drag.y = e.clientY;
      orbit.vTheta = -dx * 0.0075; orbit.vPhi = -dy * 0.0075;
      orbit.theta += orbit.vTheta; orbit.phi = clamp(orbit.phi + orbit.vPhi, 0.12, Math.PI - 0.12);
      invalidate();
    }
  });
  const up = (e) => {
    if (!pointers.has(e.pointerId)) return;
    pointers.delete(e.pointerId);
    canvas.style.cursor = '';
    if (!drag) return;
    if (drag.type === 'pinch') { drag = null; return; }
    if (drag.type === 'turn') endTurn();
    else if (drag.type === 'tap') { const d = drag; drag = null; if (e.type === 'pointerup' && hooks.onPaint) hooks.onPaint(d.hit.facelet); }
    else { drag = null; invalidate(); }
  };
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    orbit.zoom = clamp(orbit.zoom * Math.exp(e.deltaY * 0.0012), 0.62, 1.9);
    invalidate();
  }, { passive: false });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  function tweenCamera(to, dur = 520) {
    orbit.vTheta = orbit.vPhi = 0;
    orbit.tween = { from: { theta: orbit.theta, phi: orbit.phi, zoom: orbit.zoom }, to, t0: performance.now(), dur };
    invalidate();
  }
  function resetCamera() {
    const turns = Math.round((orbit.theta - HOME.theta) / (2 * Math.PI));
    tweenCamera({ theta: HOME.theta + turns * 2 * Math.PI, phi: HOME.phi, zoom: HOME.zoom });
  }
  /** Swing round to the three hidden faces, or back. */
  function flipCamera() { tweenCamera({ theta: orbit.theta + Math.PI, phi: Math.PI - orbit.phi, zoom: orbit.zoom }, 700); }
  function spin() { tweenCamera({ theta: orbit.theta + 2 * Math.PI, phi: orbit.phi, zoom: orbit.zoom }, 1700); }

  // ---- render loop (runs only while something is moving) ----
  let raf = 0;
  function invalidate() { if (!raf) raf = requestAnimationFrame(frame); }
  function frame(now) {
    raf = 0;
    let busy = false;
    if (anim) {
      const t = clamp((now - anim.t0) / anim.dur, 0, 1);
      if (anim.kind === 'nudge') {
        pivot.quaternion.setFromAxisAngle(axisVec[anim.axis], anim.amp * Math.sin(Math.PI * easeInOut(t)));
        if (t >= 1) finishAnim();
      } else {
        pivot.quaternion.setFromAxisAngle(axisVec[anim.axis], anim.from + (anim.to - anim.from) * anim.ease(t));
        if (t >= 1) finishAnim();
      }
      busy = true;
    }
    if (orbit.tween) {
      const tw = orbit.tween, t = clamp((now - tw.t0) / tw.dur, 0, 1), e = easeInOut(t);
      for (const k of ['theta', 'phi', 'zoom']) orbit[k] = tw.from[k] + (tw.to[k] - tw.from[k]) * e;
      if (t >= 1) orbit.tween = null;
      busy = true;
    } else if (!drag && (Math.abs(orbit.vTheta) > 0.0004 || Math.abs(orbit.vPhi) > 0.0004)) {
      orbit.theta += orbit.vTheta; orbit.phi = clamp(orbit.phi + orbit.vPhi, 0.12, Math.PI - 0.12);
      orbit.vTheta *= 0.92; orbit.vPhi *= 0.92;
      busy = true;
    }
    placeCamera();
    hint.visible = !(anim && anim.kind === 'move') && !queue.length && !(drag && drag.type === 'turn');
    renderer.render(scene, camera);
    if (busy || anim || queue.length) invalidate();
  }

  build(puzzle(3));
  const ro = new ResizeObserver(resize);
  ro.observe(canvas);
  resize();

  /** Show a puzzle of another size. Anything still animating is finished first. */
  function setPuzzle(puz) {
    if (puz === P) return;
    flush(); drag = null;
    setHint(null);
    build(puz);
    invalidate();
  }

  return {
    enqueue, flush, setState, whenIdle, nudge, resetCamera, flipCamera, spin, resize, setPuzzle, setHint,
    get hintMove() { return hintMove; },
    get size() { return N; },
    setMode(m) { mode = m; },
    setShadow(opacity) { shadowMat.opacity = opacity; invalidate(); },
    get busy() { return !!anim || queue.length > 0; },
    get dragging() { return !!drag && drag.type === 'turn'; },
    render() { placeCamera(); renderer.render(scene, camera); },
    debug: { T, renderer, scene, camera, key, orbit, pivot, get turnName() { return P.turnName; }, toScreen, mats: [bodyMat, blankMat, dimMat, ...tileMats], bodyMat, tileMats },
  };
}
