// view3d.js — the 3D cube: rendering, tactile magnetic turn physics, drag-to-turn,
// studio finishes, exploded view, hover highlight, 3D confetti burst, orbit and zoom.
// Cubes are drawn from a facelet array: after each turn the pieces snap back to their home
// positions and are recoloured. The 2x2x4 tower is drawn from its piece state instead, so
// its pieces really leave the box when it shape-shifts.

import { puzzle } from './nxn.js';
import { arrowsFor } from './arrows.js';
import { faceFrame } from './vision.js';
import { towerTileColour } from './scheme.js';

export const STICKER_HEX = ['#f5f5f2', '#e2223a', '#10b15a', '#ffd60a', '#ff8412', '#1c5fe6'];
const CYBER_HEX = ['#f4f7ff', '#ff2e55', '#00e58b', '#ffe11a', '#ff8c1a', '#2979ff'];
const HALF_PI = Math.PI / 2;
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const easeOut = (t) => 1 - Math.pow(1 - t, 3);
// Tactile magnetic speedcube snap: decisive acceleration with a subtle ~2.2% detent settle
const easeMagnetic = (t) => {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  const c1 = 1.15;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
};
const easeSpringOut = (t) => {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  return 1 - Math.exp(-7 * t) * Math.cos(t * Math.PI * 2.2);
};
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const prefersReducedMotion = () => typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export const FINISHES = [
  { id: 'matte', label: 'Studio Matte', desc: 'Classic satin speedcube' },
  { id: 'glossy', label: 'UV Glossy', desc: 'Flagship mirror clearcoat' },
  { id: 'stickerless', label: 'Stickerless', desc: 'Sculpted pro bright core' },
  { id: 'carbon', label: 'Carbon Fiber', desc: 'Woven dark carbon tiles' },
  { id: 'cyber', label: 'Midnight Cyber', desc: 'Luminous metallic finish' },
];

/** 3x3 name of the turn made by rotating layer `layer` of `axis` by q quarter turns about the positive axis. */
export function turnName(axis, layer, q) { return puzzle(3).turnName(axis, layer, q); }

export function createView(canvas, hooks = {}) {
  const T = window.THREE;
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = T.NoToneMapping; // keeps the six colours true; lighting below is balanced under clipping

  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(30, 1, 0.5, 90);

  // ---- studio lighting: glare-free softbox room baked into PMREM (no lamp in top-face mirror cone) ----
  {
    const env = new T.Scene();
    const box = new T.BoxGeometry(1, 1, 1);
    const envMats = [];
    const lum = (v, tint = [1, 1, 1]) => {
      const m = new T.MeshBasicMaterial({ color: new T.Color(v * tint[0], v * tint[1], v * tint[2]), side: T.DoubleSide });
      envMats.push(m);
      return m;
    };
    const room = new T.Mesh(box, lum(0.15, [0.95, 0.98, 1.05]));
    room.scale.set(30, 30, 30); env.add(room);
    const panel = (v, pos, scale, tint) => { const m = new T.Mesh(box, lum(v, tint)); m.position.set(...pos); m.scale.set(...scale); env.add(m); };
    panel(2.9, [0, 12, 3], [11, 0.2, 10], [1, 0.99, 0.98]);   // overhead softbox (forward of mirror reflection)
    panel(2.8, [-12, 3, 5.5], [0.2, 9, 9], [1, 0.97, 0.93]);  // warm key, camera left
    panel(2.2, [12, 2, 3], [0.2, 7, 8], [0.92, 0.96, 1]);     // cool fill, camera right
    panel(2.3, [3, 4, 13], [10, 7, 0.2]);                      // behind the camera
    panel(0.7, [0, -12, 0], [14, 0.2, 14]);                    // floor bounce
    const pmrem = new T.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(env, 0.032).texture;
    pmrem.dispose();
    box.dispose();
    envMats.forEach((m) => m.dispose());
  }

  const key = new T.DirectionalLight(0xffffff, 1.85);
  key.position.set(5, 9, 7);
  scene.add(key);

  // ---- procedural carbon-fiber texture per sticker colour ----
  function makeCarbonTexture(hex) {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d');
    // vibrant outer color border
    g.fillStyle = hex;
    g.fillRect(0, 0, 128, 128);
    // dark carbon-fiber inner pad
    const pad = 14;
    g.fillStyle = '#14171f';
    g.beginPath();
    g.roundRect(pad, pad, 128 - pad * 2, 128 - pad * 2, 14);
    g.fill();
    g.save();
    g.beginPath();
    g.roundRect(pad, pad, 128 - pad * 2, 128 - pad * 2, 14);
    g.clip();
    // diagonal carbon weave
    for (let y = 0; y < 128; y += 8) {
      for (let x = 0; x < 128; x += 8) {
        const alt = ((x + y) / 8) % 2 === 0;
        g.fillStyle = alt ? '#232836' : '#10131a';
        g.fillRect(x, y, 8, 4);
        g.fillStyle = alt ? '#181c26' : '#2a3040';
        g.fillRect(x, y + 4, 8, 4);
      }
    }
    // subtle color sheen tint inside weave
    g.globalAlpha = 0.3;
    g.fillStyle = hex;
    g.fillRect(pad, pad, 128 - pad * 2, 128 - pad * 2);
    g.restore();
    const tex = new T.CanvasTexture(c);
    tex.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy ? renderer.capabilities.getMaxAnisotropy() : 1);
    if ('colorSpace' in tex && T.SRGBColorSpace) tex.colorSpace = T.SRGBColorSpace;
    return tex;
  }
  const carbonTextures = STICKER_HEX.map(makeCarbonTexture);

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
    const g = new T.ExtrudeGeometry(s, { depth: 0.012, bevelEnabled: true, bevelThickness: 0.017, bevelSize: 0.017, bevelSegments: 4, curveSegments: 10 });
    g.translate(0, 0, 0.008);
    // Normalize UV to 0..1 across tile face for carbon-fiber mapping
    const uv = g.attributes.uv, pos = g.attributes.position, span = w + 0.034;
    for (let i = 0; i < pos.count; i++) {
      uv.setXY(i, clamp(pos.getX(i) / span + 0.5, 0, 1), clamp(pos.getY(i) / span + 0.5, 0, 1));
    }
    uv.needsUpdate = true;
    return g;
  }

  const BODY = 0.985;
  const bodyGeo = roundedBox(BODY, 0.088, 4);
  const tileGeo = tileGeometry(0.805, 0.132);
  const bodyMat = new T.MeshPhysicalMaterial({ color: 0x0b0c10, roughness: 0.36, metalness: 0.02, clearcoat: 0.28, clearcoatRoughness: 0.34, envMapIntensity: 1.0 });
  const tileMats = STICKER_HEX.map((hex) => new T.MeshPhysicalMaterial({ color: hex, roughness: 0.36, metalness: 0, clearcoat: 0.42, clearcoatRoughness: 0.26, envMapIntensity: 0.88, specularIntensity: 0.55 }));
  const blankMat = new T.MeshStandardMaterial({ color: 0x565c69, roughness: 0.85, metalness: 0 });
  const dimMat = new T.MeshStandardMaterial({ color: 0x2c3039, roughness: 0.7, metalness: 0 });

  let currentFinish = 'matte';
  function applyFinish(name) {
    const id = FINISHES.some((f) => f.id === name) ? name : 'matte';
    currentFinish = id;
    if (id === 'matte') {
      bodyMat.color.setHex(0x0b0c10);
      bodyMat.roughness = 0.38; bodyMat.metalness = 0.02; bodyMat.clearcoat = 0.26; bodyMat.clearcoatRoughness = 0.34; bodyMat.envMapIntensity = 1.0;
      tileMats.forEach((m, i) => {
        m.map = null; m.color.set(STICKER_HEX[i]); m.emissive.set(STICKER_HEX[i]); m.emissiveIntensity = 0.06;
        m.roughness = 0.36; m.metalness = 0; m.clearcoat = 0.42; m.clearcoatRoughness = 0.26;
        m.envMapIntensity = 0.88; m.specularIntensity = 0.55; m.needsUpdate = true;
      });
    } else if (id === 'glossy') {
      bodyMat.color.setHex(0x080a0f);
      bodyMat.roughness = 0.16; bodyMat.metalness = 0.06; bodyMat.clearcoat = 0.95; bodyMat.clearcoatRoughness = 0.1; bodyMat.envMapIntensity = 1.1;
      tileMats.forEach((m, i) => {
        m.map = null; m.color.set(STICKER_HEX[i]); m.emissive.set(STICKER_HEX[i]); m.emissiveIntensity = 0.06;
        m.roughness = 0.2; m.metalness = 0; m.clearcoat = 0.88; m.clearcoatRoughness = 0.14;
        m.envMapIntensity = 0.92; m.specularIntensity = 0.7; m.needsUpdate = true;
      });
    } else if (id === 'stickerless') {
      bodyMat.color.setHex(0xe2e6f0);
      bodyMat.roughness = 0.28; bodyMat.metalness = 0; bodyMat.clearcoat = 0.52; bodyMat.clearcoatRoughness = 0.22; bodyMat.envMapIntensity = 0.72;
      tileMats.forEach((m, i) => {
        m.map = null; m.color.set(STICKER_HEX[i]); m.emissive.set(STICKER_HEX[i]); m.emissiveIntensity = 0.06;
        m.roughness = 0.26; m.metalness = 0; m.clearcoat = 0.62; m.clearcoatRoughness = 0.2;
        m.envMapIntensity = 0.88; m.specularIntensity = 0.6; m.needsUpdate = true;
      });
    } else if (id === 'carbon') {
      bodyMat.color.setHex(0x11141c);
      bodyMat.roughness = 0.34; bodyMat.metalness = 0.22; bodyMat.clearcoat = 0.48; bodyMat.clearcoatRoughness = 0.24; bodyMat.envMapIntensity = 0.95;
      tileMats.forEach((m, i) => {
        m.map = carbonTextures[i]; m.color.setHex(0xffffff); m.emissive.setHex(0x000000); m.emissiveIntensity = 0;
        m.roughness = 0.32; m.metalness = 0.16; m.clearcoat = 0.56; m.clearcoatRoughness = 0.2;
        m.envMapIntensity = 0.9; m.specularIntensity = 0.62; m.needsUpdate = true;
      });
    } else if (id === 'cyber') {
      bodyMat.color.setHex(0x0c101b);
      bodyMat.roughness = 0.22; bodyMat.metalness = 0.48; bodyMat.clearcoat = 0.85; bodyMat.clearcoatRoughness = 0.14; bodyMat.envMapIntensity = 1.05;
      tileMats.forEach((m, i) => {
        m.map = null; m.color.set(CYBER_HEX[i]); m.emissive.set(CYBER_HEX[i]); m.emissiveIntensity = i === 0 ? 0.02 : 0.12;
        m.roughness = 0.22; m.metalness = 0.24; m.clearcoat = 0.82; m.clearcoatRoughness = 0.16;
        m.envMapIntensity = 0.92; m.specularIntensity = 0.68; m.needsUpdate = true;
      });
    }
    bodyMat.needsUpdate = true;
    styleDuoMats(id); // Pyramorphix tiles have their own materials; finish must reach them too
    const tScale = id === 'stickerless' ? (P && P.tetra ? 1.03 : 1.085) : 1.0;
    for (const tile of tiles) if (tile) tile.scale.set(tScale, tScale, 1);
    invalidate();
  }

  const root = new T.Group(), pivot = new T.Group();
  root.add(pivot); scene.add(root);
  let P = null, N = 3, dims = [3, 3, 3], H = [1, 1, 1]; // N: the longest side
  // The user's own colour scheme for tower/Morphix: internal standard colour -> painted colour.
  // Painting drafts are already in painted colours, so only piece states go through this map;
  // without it a mirrored scheme (Yanai's blue/green) swapped colours on commit.
  let scheme = null;
  const mapCol = (c) => (scheme && c < 6 ? scheme[c] : c);
  let cubies = [], tiles = [];
  const NORMALS = [[0, 1, 0], [1, 0, 0], [0, 0, 1], [0, -1, 0], [-1, 0, 0], [0, 0, -1]];
  const zAxis = new T.Vector3(0, 0, 1);

  // ---- exploded view & build pop-in spring state ----
  let explodeTarget = 0, explodeCur = 0;
  let buildAnim = null; // { t0, dur }
  function positionCubies(now) {
    const spread = 1 + explodeCur * 0.36; // radial from centre for every puzzle; 0 = solid, pieces only separate as the slider rises
    let building = false;
    let prog = 1;
    if (buildAnim) {
      prog = clamp((now - buildAnim.t0) / buildAnim.dur, 0, 1);
      if (prog >= 1) buildAnim = null; else building = true;
    }
    for (const g of cubies) {
      const c = g.userData.pos || g.userData.c;
      if (g.userData.quat) g.quaternion.copy(g.userData.quat);
      if (building) {
        const delay = g.userData.stagger || 0;
        const lt = clamp((prog - delay) / Math.max(0.25, 1 - delay), 0, 1);
        const s = Math.max(0.01, easeSpringOut(lt));
        g.scale.setScalar(s);
        const burst = 1 + (1 - easeOut(lt)) * 0.16;
        g.position.set(c[0] * spread * burst, c[1] * spread * burst, c[2] * spread * burst);
      } else {
        g.scale.setScalar(1);
        g.position.set(c[0] * spread, c[1] * spread, c[2] * spread);
      }
    }
    return building;
  }

  /** Build the pieces for a puzzle of another size (only the ones you can see: a 4x4 has no core). */
  function build(puz, animateIntro = false) {
    for (const c of cubies) c.parent && c.parent.remove(c);
    pivot.quaternion.identity();
    P = puz; dims = puz.dims || [puz.N, puz.N, puz.N]; N = Math.max(...dims); H = dims.map((d) => (d - 1) / 2);
    if (puz.tetra) { dims = [3, 3, 3]; N = 3; H = [1, 1, 1]; return buildDuo(animateIntro); }
    if (puz.tower) return buildTower(animateIntro);
    cubies = []; tiles = new Array(P.SIZE);
    const tScale = currentFinish === 'stickerless' ? 1.085 : 1.0;
    for (let i = 0; i < dims[0]; i++) for (let j = 0; j < dims[1]; j++) for (let k = 0; k < dims[2]; k++) {
      if (i > 0 && i < dims[0] - 1 && j > 0 && j < dims[1] - 1 && k > 0 && k < dims[2] - 1) continue;
      const c = [i - H[0], j - H[1], k - H[2]];
      const g = new T.Group();
      g.position.set(...c);
      g.userData.c = c;
      g.userData.stagger = Math.min(0.32, Math.hypot(c[0], c[1], c[2]) * 0.09);
      g.add(new T.Mesh(bodyGeo, bodyMat));
      NORMALS.forEach((n, face) => {
        if (n[0] * c[0] + n[1] * c[1] + n[2] * c[2] !== H[n[0] ? 0 : n[1] ? 1 : 2]) return;
        const tile = new T.Mesh(tileGeo, blankMat);
        tile.position.set(n[0], n[1], n[2]).multiplyScalar(BODY / 2);
        tile.quaternion.setFromUnitVectors(zAxis, new T.Vector3(n[0], n[1], n[2]));
        tile.scale.set(tScale, tScale, 1);
        tiles[P.faceletAtView(c, face)] = tile;
        g.add(tile);
      });
      root.add(g); cubies.push(g);
    }
    hitBox.geometry.dispose();
    hitBox.geometry = new T.BoxGeometry(...dims);
    hitBox.updateMatrixWorld();
    shadow.scale.setScalar(N / 3); shadow.position.y = -2.3 * (N / 3);
    stageRing.scale.setScalar(N / 3); stageRing.position.y = -2.32 * (N / 3);
    shownF = new Uint8Array(P.SIZE).fill(6); shownMask = new Uint8Array(P.SIZE);
    if (animateIntro && !prefersReducedMotion()) {
      buildAnim = { t0: performance.now(), dur: 440 };
    } else {
      buildAnim = null;
      positionCubies(performance.now());
    }
    if (width > 1) resize();
    rebuildSliceBand();
  }

  // ---- the 2x2x4 tower: 16 real pieces that leave the box ----
  let towerTiles = []; // per piece: [{ tile, facelet, color }]
  function buildTower(animateIntro = false) {
    cubies = []; tiles = new Array(P.SIZE); towerTiles = [];
    const tScale = currentFinish === 'stickerless' ? 1.085 : 1.0;
    for (const piece of P.PIECES) {
      const c = piece.home.map((v) => v / 2);
      const g = new T.Group();
      g.position.set(...c);
      g.userData.c = c;
      g.userData.pos = [...c];
      g.userData.coord = [...piece.home];
      g.userData.pieceId = piece.id;
      g.userData.quat = new T.Quaternion();
      g.userData.stagger = Math.min(0.32, Math.hypot(c[0], c[1], c[2]) * 0.09);
      const body = new T.Mesh(bodyGeo, bodyMat);
      body.userData.pieceId = piece.id;
      g.add(body);
      const list = [];
      for (const st of piece.stickers) {
        const tile = new T.Mesh(tileGeo, tileMats[st.color]);
        tile.position.set(st.n[0], st.n[1], st.n[2]).multiplyScalar(BODY / 2);
        tile.quaternion.setFromUnitVectors(zAxis, new T.Vector3(st.n[0], st.n[1], st.n[2]));
        tile.scale.set(tScale, tScale, 1);
        tile.userData.pieceId = piece.id;
        const face = NORMALS.findIndex((n) => n[0] === st.n[0] && n[1] === st.n[1] && n[2] === st.n[2]);
        const facelet = P.faceletAtView(c, face);
        tiles[facelet] = tile;
        list.push({ tile, facelet, color: st.color, n: st.n });
        g.add(tile);
      }
      towerTiles[piece.id] = list;
      root.add(g); cubies.push(g);
    }
    hitBox.geometry.dispose();
    hitBox.geometry = new T.BoxGeometry(...dims);
    hitBox.updateMatrixWorld();
    shadow.scale.setScalar(N / 3); shadow.position.y = -2.3 * (N / 3);
    stageRing.scale.setScalar(N / 3); stageRing.position.y = -2.32 * (N / 3);
    shownF = P.solvedState(); shownMask = new Uint8Array(P.STATE_SIZE);
    if (animateIntro && !prefersReducedMotion()) buildAnim = { t0: performance.now(), dur: 440 };
    else { buildAnim = null; positionCubies(performance.now()); }
    if (width > 1) resize();
    rebuildSliceBand();
  }
  /** Place tower pieces from an encoded state (64 bytes), or paint a draft (40 facelets). */
  function paintTower(f, mask) {
    shownF = f; shownMask = mask;
    if (f.length === P.SIZE) {
      // painting draft: box shape, colours from the draft
      for (const g of cubies) {
        g.userData.pos = [...g.userData.c];
        g.userData.coord = g.userData.c.map((v) => Math.round(v * 2));
        g.userData.quat.identity();
        g.position.set(...g.userData.pos);
        g.quaternion.identity();
      }
      for (const list of towerTiles) for (const { tile, facelet } of list) {
        tile.material = f[facelet] > 5 ? blankMat : tileMats[f[facelet]];
      }
      positionCubies(performance.now()); // keep exploded-view spread
      return;
    }
    const pieces = P.decode(f);
    const fl = P.facelets(f); // in box shape, 3D colours come from the net's own facelets
    for (const pc of pieces) {
      const g = cubies[pc.id];
      if (!g) continue;
      g.userData.pos = pc.p.map((v) => v / 2);
      g.userData.coord = [...pc.p];
      const basis = new T.Matrix4().makeBasis(
        new T.Vector3(...pc.o[0]), new T.Vector3(...pc.o[1]), new T.Vector3(...pc.o[2]),
      );
      g.userData.quat.setFromRotationMatrix(basis);
      g.position.set(...g.userData.pos);
      g.quaternion.copy(g.userData.quat);
      for (const item of towerTiles[pc.id]) item.tile.material = tileMats[mapCol(towerTileColour(P, pc, item, fl))];
    }
    positionCubies(performance.now()); // keep exploded-view spread
  }


  // ---- the Pyramorphix: a tetrahedron apex-up, 8 pieces, 16 tiles ----
  // A 2x2 mechanism in a tetrahedron: 4 corner pieces (3 colours) at the
  // vertices and 4 flat pieces (1 colour) at the face centres. A move turns one
  // section — half the puzzle — by a quarter/half turn about an axis through
  // opposite edge midpoints, so the shape shifts like Yanai's photos. Piece
  // bodies are the medial subdivision (corner tetrahedra + flat pyramids);
  // tiles are the 4-large-triangles tiling of each face.
  const DUO_SCALE = 2.3;
  // Duo tiles get their own saturated materials: the shared studio finish washes
  // the big flat triangles out to pastel under the softbox environment.
  const duoTileMats = STICKER_HEX.map((hex) => new T.MeshPhysicalMaterial({
    color: hex, emissive: hex, emissiveIntensity: 0.16,
    roughness: 0.42, metalness: 0, clearcoat: 0.25, clearcoatRoughness: 0.4,
    envMapIntensity: 0.85, specularIntensity: 0.35,
  }));
  // No translucent shell over the moving half: it washed every visible face
  // pale cyan, including the still half behind it. Instead the moving half's
  // stickers keep their own saturated colour and glow in that same colour,
  // while the still half keeps its colours, only dimmed.
  const duoTileMatsGlow = STICKER_HEX.map((hex) => new T.MeshPhysicalMaterial({
    color: hex,
    emissive: hex, emissiveIntensity: 0.5,
    roughness: 0.35, metalness: 0, clearcoat: 0.25, clearcoatRoughness: 0.4,
    envMapIntensity: 0.85, specularIntensity: 0.35,
  }));
  const duoTileMatsDim = STICKER_HEX.map((hex) => new T.MeshPhysicalMaterial({
    color: new T.Color(hex).multiplyScalar(0.78),
    roughness: 0.65, metalness: 0, envMapIntensity: 0.5, specularIntensity: 0.2,
  }));
  /** Apply a studio finish to the Pyramorphix tile materials (normal, glowing
   *  moving half, dimmed still half), with a touch of own-colour emissive so big flat faces angled
   *  away from the key light stay saturated bright, not olive/navy. */
  function styleDuoMats(id) {
    const conf = {
      matte:       { hex: STICKER_HEX, rough: 0.42, metal: 0,    clear: 0.25, clearRough: 0.4,  env: 0.85, spec: 0.35, glow: 0.16 },
      glossy:      { hex: STICKER_HEX, rough: 0.12, metal: 0,    clear: 0.95, clearRough: 0.1,  env: 0.95, spec: 0.85, glow: 0.14 },
      stickerless: { hex: STICKER_HEX, rough: 0.26, metal: 0,    clear: 0.62, clearRough: 0.2,  env: 0.85, spec: 0.6,  glow: 0.16 },
      carbon:      { hex: STICKER_HEX, rough: 0.32, metal: 0.16, clear: 0.56, clearRough: 0.2,  env: 0.8,  spec: 0.62, glow: 0.06, carbon: true },
      cyber:       { hex: CYBER_HEX,   rough: 0.22, metal: 0.24, clear: 0.82, clearRough: 0.16, env: 0.85, spec: 0.68, glow: 0.24 },
    }[id] || null;
    if (!conf) return;
    const sets = [
      [duoTileMats, 1, conf.glow],
      [duoTileMatsGlow, 1, Math.max(0.5, conf.glow)],
      [duoTileMatsDim, 0.78, 0.08],
    ];
    for (const [mats, dim, glow] of sets) mats.forEach((m, i) => {
      m.map = conf.carbon ? carbonTextures[i] : null;
      if (conf.carbon) m.color.setScalar(dim); else m.color.set(conf.hex[i]).multiplyScalar(dim);
      m.emissive.set(conf.hex[i]);
      m.emissiveIntensity = i === 0 && conf.glow ? glow * 0.2 : glow;
      m.roughness = dim < 1 ? Math.min(0.85, conf.rough + 0.25) : conf.rough;
      m.metalness = conf.metal; m.clearcoat = conf.clear; m.clearcoatRoughness = conf.clearRough;
      m.envMapIntensity = conf.env * (dim < 1 ? 0.55 : 1); m.specularIntensity = conf.spec;
      m.needsUpdate = true;
    });
  }
  function roundedTriShape(pts, r, PathClass = T.Shape) {
    const s = new PathClass();
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i], prev = pts[(i + pts.length - 1) % pts.length], next = pts[(i + 1) % pts.length];
      const toward = (q) => {
        const dx = q[0] - p[0], dy = q[1] - p[1], L = Math.hypot(dx, dy) || 1;
        return [p[0] + (dx / L) * r, p[1] + (dy / L) * r];
      };
      const a = toward(prev), b = toward(next);
      if (i === 0) s.moveTo(a[0], a[1]); else s.lineTo(a[0], a[1]);
      s.quadraticCurveTo(p[0], p[1], b[0], b[1]);
    }
    s.closePath();
    return s;
  }
  /** Flat-shaded solid from vertices + triangular faces, wound outward from `centre`. */
  function solidGeometry(verts, faces, centre) {
    const pos = [];
    for (const [a, b, c] of faces) {
      let tri = [verts[a], verts[b], verts[c]];
      const u = tri[1].clone().sub(tri[0]), v = tri[2].clone().sub(tri[0]);
      const nrm = new T.Vector3().crossVectors(u, v);
      const fc = tri[0].clone().add(tri[1]).add(tri[2]).multiplyScalar(1 / 3).sub(centre);
      if (nrm.dot(fc) < 0) tri = [tri[0], tri[2], tri[1]];
      for (const q of tri) pos.push(q.x, q.y, q.z);
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new T.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
    g.computeVertexNormals();
    return g;
  }
  function buildDuo(animateIntro = false) {
    cubies = []; tiles = new Array(P.SIZE); towerTiles = [];
    const tScale = currentFinish === 'stickerless' ? 1.03 : 1.0;
    const V3 = (a) => new T.Vector3(a[0], a[1], a[2]);
    const solved = P.facelets(P.solvedState());
    for (const piece of P.PIECES) {
      const solid = P.PIECE_SOLIDS[piece.id];
      const verts = solid.vertices.map((v) => V3(v).multiplyScalar(DUO_SCALE));
      const centre = verts.reduce((a, q) => a.add(q), new T.Vector3()).multiplyScalar(1 / verts.length);
      const g = new T.Group();
      g.position.copy(centre);
      g.userData.c = [centre.x, centre.y, centre.z];
      g.userData.pos = [...g.userData.c];
      g.userData.pieceId = piece.id;
      g.userData.quat = new T.Quaternion();
      g.userData.stagger = Math.min(0.32, centre.length() * 0.09);
      // Slight shrink towards the piece centre so the deep-cut faces read as a seam and
      // the rotating side clears the stationary side mid-turn.
      const shrunk = verts.map((q) => q.clone().sub(centre).multiplyScalar(0.998));
      const tris = [];
      for (const f of solid.faces) for (let k = 1; k + 1 < f.polygon.length; k++) tris.push([f.polygon[0], f.polygon[k], f.polygon[k + 1]]);
      const body = new T.Mesh(solidGeometry(shrunk, tris, new T.Vector3()), bodyMat);
      body.userData.pieceId = piece.id;
      g.add(body);
      for (const i of piece.slots) {
        const poly = P.FACELET_POLYGONS[i].map((v) => V3(v).multiplyScalar(DUO_SCALE));
        const n = V3(P.FACELETS[i].n).normalize();
        const centroid = poly.reduce((a, q) => a.add(q), new T.Vector3()).multiplyScalar(1 / poly.length);
        const u = poly[1].clone().sub(poly[0]).normalize();
        const w = new T.Vector3().crossVectors(n, u); // u x w = n
        // Clear black plastic between stickers, like the physical puzzles:
        // Pyraminx triangles are a third the size, so they need a much
        // stronger shrink or same-colour stickers merge into one face.
        // The solid black body underneath fills the gap (no vertex chips).
        const small = P.SIZE > 16;
        const pts2 = poly.map((q) => {
          const d = q.clone().sub(centroid).multiplyScalar(small ? 0.90 : 0.94);
          return [d.dot(u), d.dot(w)];
        });
        const geo = new T.ExtrudeGeometry(roundedTriShape(pts2, small ? 0.012 : 0.018),
          { depth: 0.022, bevelEnabled: true, bevelThickness: small ? 0.007 : 0.014, bevelSize: small ? 0.006 : 0.013, bevelSegments: 3, curveSegments: 6 });
        geo.translate(0, 0, 0.004);
        const uv = geo.attributes.uv, gp = geo.attributes.position;
        for (let k = 0; k < gp.count; k++) {
          uv.setXY(k, clamp(gp.getX(k) / 1.7 + 0.5, 0, 1), clamp(gp.getY(k) / 1.7 + 0.5, 0, 1));
        }
        uv.needsUpdate = true;
        const tile = new T.Mesh(geo, duoTileMats[solved[i]]);
        tile.position.copy(centroid).addScaledVector(n, 0.015).sub(centre);
        tile.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(u, w, n));
        tile.scale.set(tScale, tScale, 1);
        tile.userData.facelet = i;
        tile.userData.colour = solved[i];
        tile.userData.pieceId = piece.id;
        tile.userData.centroid = [centroid.x, centroid.y, centroid.z];
        // Thin frame hugging this sticker's own edge (pts2 is already the
        // sticker polygon, shrunk for its black border).
        const hoverShape = roundedTriShape(pts2.map(([x, y]) => [x * 1.015, y * 1.015]), 0.03);
        hoverShape.holes.push(roundedTriShape(pts2.map(([x, y]) => [x * 0.93, y * 0.93]), 0.025, T.Path));
        tile.userData.hoverGeo = new T.ShapeGeometry(hoverShape, 6);
        tiles[i] = tile;
        g.add(tile);
      }
      root.add(g); cubies.push(g);
    }
    hitBox.geometry.dispose();
    hitBox.geometry = new T.BoxGeometry(3, 3, 3);
    hitBox.updateMatrixWorld();
    shadow.position.y = -1.42; stageRing.position.y = -1.44;
    shownF = P.solvedState(); shownMask = new Uint8Array(P.STATE_SIZE);
    if (animateIntro && !prefersReducedMotion()) buildAnim = { t0: performance.now(), dur: 440 };
    else { buildAnim = null; positionCubies(performance.now()); }
    if (width > 1) resize();
    rebuildSliceBand();
  }
  /** Show a Pyramorphix state (24 bytes: pieces placed/oriented, tile colours
   *  fixed to their pieces), or a painting draft (16 facelets, home shape). */
  function paintDuo(f, mask) {
    shownF = f; shownMask = mask;
    if (f.length === P.SIZE) {
      for (const g of cubies) {
        g.userData.pos = [...g.userData.c];
        g.userData.quat.identity();
        g.position.set(...g.userData.pos);
        g.quaternion.identity();
      }
      for (let i = 0; i < tiles.length; i++) {
        if (tiles[i]) { tiles[i].userData.colour = f[i]; tiles[i].material = f[i] > 5 ? blankMat : duoTileMats[f[i]]; }
      }
      positionCubies(performance.now()); // keep exploded-view spread
      refreshSectionGlow();
      return;
    }
    for (const pc of P.decode(f)) {
      const g = cubies[pc.id];
      if (!g) continue;
      const pos = pc.p.map((v) => v * DUO_SCALE);
      g.userData.pos = pos;
      const basis = new T.Matrix4().makeBasis(
        new T.Vector3(...pc.o[0]), new T.Vector3(...pc.o[1]), new T.Vector3(...pc.o[2]),
      );
      g.userData.quat.setFromRotationMatrix(basis);
      g.position.set(...pos);
      g.quaternion.copy(g.userData.quat);
      const piece = P.PIECES[pc.id];
      piece.slots.forEach((slot, k) => { if (tiles[slot]) { const col = mapCol(pc.colours[k]); tiles[slot].userData.colour = col; tiles[slot].material = duoTileMats[col]; } });
    }
    positionCubies(performance.now()); // keep exploded-view spread
    refreshSectionGlow();
  }

  // ---- soft contact shadow + studio pedestal halo ring under the cube ----
  const shadowCanvas = document.createElement('canvas');
  shadowCanvas.width = shadowCanvas.height = 256;
  {
    const g = shadowCanvas.getContext('2d'), grd = g.createRadialGradient(128, 128, 8, 128, 128, 128);
    grd.addColorStop(0, 'rgba(0,0,0,0.62)'); grd.addColorStop(0.45, 'rgba(0,0,0,0.26)'); grd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grd; g.fillRect(0, 0, 256, 256);
  }
  const shadowMat = new T.MeshBasicMaterial({ map: new T.CanvasTexture(shadowCanvas), transparent: true, depthWrite: false, toneMapped: false, opacity: 0.45 });
  const shadow = new T.Mesh(new T.PlaneGeometry(8.4, 8.4), shadowMat);
  shadow.rotation.x = -HALF_PI; shadow.position.y = -2.3; shadow.renderOrder = -1;
  scene.add(shadow);

  const ringCanvas = document.createElement('canvas');
  ringCanvas.width = ringCanvas.height = 256;
  {
    const g = ringCanvas.getContext('2d');
    const grd = g.createRadialGradient(128, 128, 72, 128, 128, 124);
    grd.addColorStop(0, 'rgba(110,140,255,0)');
    grd.addColorStop(0.55, 'rgba(110,140,255,0.22)');
    grd.addColorStop(0.68, 'rgba(110,140,255,0.06)');
    grd.addColorStop(1, 'rgba(110,140,255,0)');
    g.fillStyle = grd; g.fillRect(0, 0, 256, 256);
  }
  const ringMat = new T.MeshBasicMaterial({ map: new T.CanvasTexture(ringCanvas), transparent: true, depthWrite: false, toneMapped: false, opacity: 0.4 });
  const stageRing = new T.Mesh(new T.PlaneGeometry(7.2, 7.2), ringMat);
  stageRing.rotation.x = -HALF_PI; stageRing.position.y = -2.32; stageRing.renderOrder = -2;
  scene.add(stageRing);

  // ---- subtle 3D atmospheric studio depth motes ----
  const MOTE_COUNT = 56;
  const moteGeo = new T.BufferGeometry();
  const motePos = new Float32Array(MOTE_COUNT * 3);
  for (let i = 0; i < MOTE_COUNT; i++) {
    const rad = 4.6 + Math.random() * 5.8;
    const th = Math.random() * Math.PI * 2;
    const ph = Math.acos(2 * Math.random() - 1);
    motePos[i * 3] = rad * Math.sin(ph) * Math.cos(th);
    motePos[i * 3 + 1] = rad * Math.cos(ph) * 0.72;
    motePos[i * 3 + 2] = rad * Math.sin(ph) * Math.sin(th);
  }
  moteGeo.setAttribute('position', new T.BufferAttribute(motePos, 3));
  const moteCanvas = document.createElement('canvas');
  moteCanvas.width = moteCanvas.height = 32;
  {
    const g = moteCanvas.getContext('2d'), grd = g.createRadialGradient(16, 16, 0, 16, 16, 16);
    grd.addColorStop(0, 'rgba(255,255,255,0.9)'); grd.addColorStop(0.45, 'rgba(160,185,255,0.45)'); grd.addColorStop(1, 'rgba(160,185,255,0)');
    g.fillStyle = grd; g.fillRect(0, 0, 32, 32);
  }
  const moteMat = new T.PointsMaterial({ map: new T.CanvasTexture(moteCanvas), size: 0.18, transparent: true, opacity: 0.35, depthWrite: false, color: 0x5c77ff });
  const motes = new T.Points(moteGeo, moteMat);
  scene.add(motes);

  // ---- 3D WebGL celebration confetti burst (single InstancedMesh draw call) ----
  const CONFETTI_N = 110;
  const confettiGeo = new T.BoxGeometry(0.16, 0.16, 0.03);
  const confettiMat = new T.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.25, metalness: 0.1, clearcoat: 0.7 });
  const confettiMesh = new T.InstancedMesh(confettiGeo, confettiMat, CONFETTI_N);
  confettiMesh.visible = false;
  confettiMesh.frustumCulled = false;
  scene.add(confettiMesh);
  const confettiParts = [];
  const cDummy = new T.Object3D();
  const cColor = new T.Color();
  let confettiActive = false, confettiT0 = 0;
  function burst() {
    if (prefersReducedMotion()) return;
    confettiParts.length = 0;
    const palette = currentFinish === 'cyber' ? CYBER_HEX : STICKER_HEX;
    for (let i = 0; i < CONFETTI_N; i++) {
      const th = Math.random() * Math.PI * 2;
      const up = 0.25 + Math.random() * 0.95;
      const spd = 3.2 + Math.random() * 5.2;
      const r0 = 0.6 + Math.random() * (N * 0.35);
      confettiParts.push({
        x: Math.cos(th) * r0, y: (Math.random() - 0.3) * r0, z: Math.sin(th) * r0,
        vx: Math.cos(th) * spd * (0.65 + Math.random() * 0.55),
        vy: up * spd * 1.15,
        vz: Math.sin(th) * spd * (0.65 + Math.random() * 0.55),
        rx: Math.random() * 6, ry: Math.random() * 6, rz: Math.random() * 6,
        vrx: (Math.random() - 0.5) * 14, vry: (Math.random() - 0.5) * 14, vrz: (Math.random() - 0.5) * 14,
        sc: 0.7 + Math.random() * 0.85,
      });
      cColor.set(palette[i % palette.length]);
      confettiMesh.setColorAt(i, cColor);
    }
    if (confettiMesh.instanceColor) confettiMesh.instanceColor.needsUpdate = true;
    confettiActive = true;
    confettiT0 = performance.now();
    confettiMesh.visible = true;
    invalidate();
  }
  function updateConfetti(now, dt) {
    if (!confettiActive) return false;
    const elapsed = (now - confettiT0) / 1000;
    if (elapsed > 2.3) {
      confettiActive = false;
      confettiMesh.visible = false;
      return false;
    }
    const fade = elapsed > 1.5 ? Math.max(0, 1 - (elapsed - 1.5) / 0.8) : 1;
    const dragF = Math.pow(0.28, dt);
    for (let i = 0; i < CONFETTI_N; i++) {
      const p = confettiParts[i];
      p.vx *= dragF; p.vz *= dragF;
      p.vy = p.vy * Math.pow(0.55, dt) - 6.8 * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      p.rx += p.vrx * dt; p.ry += p.vry * dt; p.rz += p.vrz * dt;
      cDummy.position.set(p.x, p.y, p.z);
      cDummy.rotation.set(p.rx, p.ry, p.rz);
      cDummy.scale.setScalar(p.sc * fade);
      cDummy.updateMatrix();
      confettiMesh.setMatrixAt(i, cDummy.matrix);
    }
    confettiMesh.instanceMatrix.needsUpdate = true;
    return true;
  }

  // ---- hover highlight glow frame + full rotating slice-line band ----
  function roundedRectShape(w, h, r) {
    const s = new T.Shape(), hw = w / 2, hh = h / 2, cr = Math.min(r, hw, hh);
    s.moveTo(-hw + cr, -hh); s.lineTo(hw - cr, -hh); s.absarc(hw - cr, -hh + cr, cr, -HALF_PI, 0, false);
    s.lineTo(hw, hh - cr); s.absarc(hw - cr, hh - cr, cr, 0, HALF_PI, false);
    s.lineTo(-hw + cr, hh); s.absarc(-hw + cr, hh - cr, cr, HALF_PI, Math.PI, false);
    s.lineTo(-hw, -hh + cr); s.absarc(-hw + cr, -hh + cr, cr, Math.PI, Math.PI * 1.5, false);
    return s;
  }
  function roundedFrameShape(w, h, r, t) {
    const s = roundedRectShape(w, h, r);
    const iw = Math.max(0.05, w - t * 2), ih = Math.max(0.05, h - t * 2);
    const ir = Math.max(0.02, Math.min(r - t * 0.75, iw / 2, ih / 2));
    const hw = iw / 2, hh = ih / 2, hole = new T.Path();
    hole.moveTo(-hw + ir, -hh); hole.lineTo(hw - ir, -hh); hole.absarc(hw - ir, -hh + ir, ir, -HALF_PI, 0, false);
    hole.lineTo(hw, hh - ir); hole.absarc(hw - ir, hh - ir, ir, 0, HALF_PI, false);
    hole.lineTo(-hw + ir, hh); hole.absarc(-hw + ir, hh - ir, ir, HALF_PI, Math.PI, false);
    hole.lineTo(-hw, -hh + ir); hole.absarc(-hw + ir, -hh + ir, ir, Math.PI, Math.PI * 1.5, false);
    s.holes.push(hole);
    return s;
  }
  const hoverShape = new T.ShapeGeometry(roundedFrameShape(0.88, 0.88, 0.14, 0.065));
  const hoverMat = new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.72, side: T.DoubleSide, depthWrite: false, toneMapped: false });
  const hoverMesh = new T.Mesh(hoverShape, hoverMat);
  hoverMesh.visible = false;
  hoverMesh.renderOrder = 4;
  // Subtle bidirectional drag chevrons inside the hovered tile showing which line will rotate
  const hoverTicks = (() => {
    const g = new T.Group();
    const mkChev = (dir) => {
      const s = new T.Shape();
      s.moveTo(dir * 0.34, 0);
      s.lineTo(dir * 0.23, 0.095);
      s.lineTo(dir * 0.255, 0);
      s.lineTo(dir * 0.23, -0.095);
      s.closePath();
      return s;
    };
    const darkMat = new T.MeshBasicMaterial({ color: 0x070b16, transparent: true, opacity: 0.52, side: T.DoubleSide, depthWrite: false, toneMapped: false });
    const liteMat = new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.96, side: T.DoubleSide, depthWrite: false, toneMapped: false });
    for (const dir of [-1, 1]) {
      const geo = new T.ShapeGeometry(mkChev(dir));
      const d = new T.Mesh(geo, darkMat); d.scale.setScalar(1.24); d.position.z = 0.001; d.renderOrder = 4;
      const l = new T.Mesh(geo, liteMat); l.position.z = 0.003; l.renderOrder = 5;
      g.add(d, l);
    }
    return g;
  })();
  hoverMesh.add(hoverTicks);
  scene.add(hoverMesh);
  // Hover frame for the Duo: each tile carries its own outline geometry (centre triangle
  // or corner quadrilateral) in its local frame; this mesh adopts it on hover.
  const hoverTriMat = new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.75, side: T.DoubleSide, depthWrite: false, toneMapped: false });
  const hoverTri = (() => {
    const s = DUO_SCALE * Math.sqrt(2 / 3), h = (s * Math.sqrt(3)) / 2; // tile side / height
    const corners = [[-s / 2, -h / 3], [s / 2, -h / 3], [0, (2 * h) / 3]];
    const shape = roundedTriShape(corners.map(([x, y]) => [x * 0.97, y * 0.97]), 0.1);
    shape.holes.push(roundedTriShape(corners.map(([x, y]) => [x * 0.8, y * 0.8]), 0.08, T.Path));
    const mesh = new T.Mesh(new T.ShapeGeometry(shape, 6), hoverTriMat);
    mesh.visible = false;
    mesh.renderOrder = 4;
    scene.add(mesh);
    return mesh;
  })();

  // Full 3D wrapping highlight band for the entire rotating slice line
  const sliceBand = new T.Group();
  sliceBand.visible = false;
  root.add(sliceBand);
  const sliceDarkMat = new T.MeshBasicMaterial({ color: 0x070b16, transparent: true, opacity: 0.46, side: T.DoubleSide, depthWrite: false, toneMapped: false });
  const sliceFillMat = new T.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.14, side: T.DoubleSide, depthWrite: false, toneMapped: false });
  const sliceRimMat = new T.MeshBasicMaterial({ color: 0xe8f9ff, transparent: true, opacity: 0.9, side: T.DoubleSide, depthWrite: false, toneMapped: false });
  const sliceCapFillMat = new T.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.06, side: T.DoubleSide, depthWrite: false, toneMapped: false });
  const sliceCapRimMat = new T.MeshBasicMaterial({ color: 0xe8f9ff, transparent: true, opacity: 0.36, side: T.DoubleSide, depthWrite: false, toneMapped: false });
  let sliceStrips = [], sliceCap = null, sliceBandKey = '';

  function rebuildSliceBand() {
    while (sliceBand.children.length) {
      const ch = sliceBand.children.pop();
      ch.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
    }
    sliceStrips = [];
    sliceBandKey = '';
    const stripDarkGeo = new T.ShapeGeometry(roundedFrameShape(N - 0.01, 0.97, 0.16, 0.095));
    const stripFillGeo = new T.ShapeGeometry(roundedRectShape(N - 0.07, 0.91, 0.13));
    const stripRimGeo = new T.ShapeGeometry(roundedFrameShape(N - 0.05, 0.93, 0.14, 0.056));
    for (let i = 0; i < 4; i++) {
      const g = new T.Group();
      const dm = new T.Mesh(stripDarkGeo, sliceDarkMat); dm.position.z = -0.002; dm.renderOrder = 2;
      const fm = new T.Mesh(stripFillGeo, sliceFillMat); fm.position.z = 0; fm.renderOrder = 2;
      const rm = new T.Mesh(stripRimGeo, sliceRimMat); rm.position.z = 0.002; rm.renderOrder = 3;
      g.add(dm, fm, rm);
      sliceStrips.push(g);
      sliceBand.add(g);
    }
    sliceCap = new T.Group();
    const cf = new T.Mesh(new T.ShapeGeometry(roundedRectShape(N - 0.08, N - 0.08, 0.15)), sliceCapFillMat); cf.renderOrder = 2;
    const cr = new T.Mesh(new T.ShapeGeometry(roundedFrameShape(N - 0.05, N - 0.05, 0.16, 0.044)), sliceCapRimMat); cr.position.z = 0.002; cr.renderOrder = 3;
    sliceCap.add(cf, cr);
    sliceBand.add(sliceCap);
    sliceBand.visible = false;
  }

  function positionSliceBand(axis, layer) {
    const key = `${N}|${axis}|${layer}`;
    if (key === sliceBandKey) return;
    sliceBandKey = key;
    const a = axis === 0 ? [1, 0, 0] : axis === 1 ? [0, 1, 0] : [0, 0, 1];
    const lift = H[0] + BODY / 2 + 0.043;
    let si = 0, hasCap = false;
    for (let face = 0; face < 6; face++) {
      const { n, right, up } = faceFrame(face);
      const nV = new T.Vector3(...n), rV = new T.Vector3(...right), upV = new T.Vector3(...up);
      const dotN = n[0] * a[0] + n[1] * a[1] + n[2] * a[2];
      if (dotN === 0) {
        const st = sliceStrips[si++];
        if (!st) continue;
        const alongR = right[0] * a[0] + right[1] * a[1] + right[2] * a[2];
        const alongU = up[0] * a[0] + up[1] * a[1] + up[2] * a[2];
        const basis = alongR !== 0
          ? new T.Matrix4().makeBasis(upV, rV.clone().negate(), nV)
          : new T.Matrix4().makeBasis(rV, upV, nV);
        st.quaternion.setFromRotationMatrix(basis);
        st.position.copy(nV).multiplyScalar(lift).addScaledVector(rV, alongR * layer).addScaledVector(upV, alongU * layer);
      } else if (Math.abs(layer - dotN * H[axis]) < 1e-4 && sliceCap) {
        hasCap = true;
        const basis = new T.Matrix4().makeBasis(rV, upV, nV);
        sliceCap.quaternion.setFromRotationMatrix(basis);
        sliceCap.position.copy(nV).multiplyScalar(lift);
      }
    }
    if (sliceCap) sliceCap.visible = hasCap;
  }

  let hoveredHit = null, hoverSlice = null, lastHoverPt = null;
  const hoverMotion = { dx: 0, dy: 0 };

  function resolveHoverSlice(hit) {
    if (!hit || mode !== 'turn' || (P && P.tetra)) return null;
    const cands = [0, 1, 2].filter((k) => k !== hit.na).map((k) => {
      const a = toScreen(hit.point), b = toScreen(hit.point.clone().addScaledVector(axisVec[k], 0.5));
      const sx = b[0] - a[0], sy = b[1] - a[1], len = Math.hypot(sx, sy) || 1;
      const ux = sx / len, uy = sy / len;
      const axis = 3 - hit.na - k;
      const layer = hit.c[axis];
      const score = Math.abs(hoverMotion.dx * ux + hoverMotion.dy * uy);
      return { k, axis, layer, ux, uy, score, outer: Math.abs(Math.abs(layer) - H[axis]) < 1e-4 };
    });
    const hi = cands[0].score >= cands[1].score ? cands[0] : cands[1];
    const lo = hi === cands[0] ? cands[1] : cands[0];
    let chosen;
    if (hi.score > 2.2 && hi.score > lo.score * 1.25) {
      chosen = hi;
    } else if (hoverSlice && hoverSlice.na === hit.na && hoverSlice.axis !== hit.na) {
      chosen = cands.find((c) => c.axis === hoverSlice.axis) || hi;
    } else if (hintMove && !hintMove.isRotation && hintMove.axis !== hit.na && hintMove.layers.includes(hit.c[hintMove.axis])) {
      chosen = cands.find((c) => c.axis === hintMove.axis) || hi;
    } else if (cands[0].outer !== cands[1].outer) {
      chosen = cands[0].outer ? cands[0] : cands[1];
    } else {
      chosen = Math.abs(cands[0].ux) >= Math.abs(cands[1].ux) ? cands[0] : cands[1];
    }
    return { axis: chosen.axis, layer: chosen.layer, tAxis: chosen.k, na: hit.na, facelet: hit.facelet };
  }

  function updateHoverMesh() {
    hoverTri.visible = false;
    const draggingTurn = mode === 'turn' && drag && drag.type === 'turn' && explodeCur <= 0.02;
    const hoveringSlice = mode === 'turn' && hoverSlice && !anim && !queue.length && (!drag || drag.type === 'pending') && explodeCur <= 0.02;
    if (draggingTurn) {
      if (sliceBand.parent !== pivot) pivot.add(sliceBand);
      if (!P.tower) positionSliceBand(drag.axis, drag.layer);
      sliceFillMat.opacity = 0.22;
      sliceRimMat.opacity = 0.96;
      sliceBand.visible = !P.tower;
      hoverMesh.visible = false;
      return;
    }
    if (sliceBand.parent !== root) root.add(sliceBand);
    if (hoveringSlice && !P.tower) {
      positionSliceBand(hoverSlice.axis, hoverSlice.layer);
      sliceFillMat.opacity = 0.14;
      sliceRimMat.opacity = 0.9;
      sliceBand.visible = true;
    } else {
      sliceBand.visible = false;
    }

    if (!hoveredHit || anim || queue.length || drag || explodeCur > 0.02) {
      hoverMesh.visible = false;
      return;
    }
    const { c, n } = hoveredHit;
    if (P.tetra) {
      hoverMesh.visible = false;
      // Just above the sticker surface: floating higher shifts the frame
      // sideways by parallax at an angle, off the sticker it outlines.
      hoverTri.position.set(c[0] + n[0] * 0.045, c[1] + n[1] * 0.045, c[2] + n[2] * 0.045);
      if (hoveredHit.hoverGeo) hoverTri.geometry = hoveredHit.hoverGeo;
      if (hoveredHit.quat) hoverTri.quaternion.copy(hoveredHit.quat);
      hoverTriMat.color.setHex(mode === 'paint' ? 0x5d82ff : 0xffffff);
      hoverTriMat.opacity = mode === 'paint' ? 0.92 : 0.75;
      hoverTri.visible = true;
      return;
    }
    hoverMesh.position.set(c[0] + n[0] * (BODY / 2 + 0.045), c[1] + n[1] * (BODY / 2 + 0.045), c[2] + n[2] * (BODY / 2 + 0.045));
    if (mode === 'turn' && hoverSlice) {
      const nV = new T.Vector3(n[0], n[1], n[2]);
      const tV = axisVec[hoverSlice.tAxis].clone();
      const perpV = new T.Vector3().crossVectors(nV, tV);
      hoverMesh.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(tV, perpV, nV));
      hoverTicks.visible = true;
      hoverMat.color.setHex(0xffffff);
      hoverMat.opacity = 0.85;
    } else {
      hoverMesh.quaternion.setFromUnitVectors(zAxis, new T.Vector3(n[0], n[1], n[2]));
      hoverTicks.visible = false;
      hoverMat.color.setHex(mode === 'paint' ? 0x5d82ff : 0xffffff);
      hoverMat.opacity = mode === 'paint' ? 0.92 : 0.6;
    }
    hoverMesh.visible = true;
  }

  // picking uses one big box: exact flat faces, no gaps between pieces
  const hitBox = new T.Mesh(new T.BoxGeometry(3, 3, 3), new T.MeshBasicMaterial());
  hitBox.updateMatrixWorld();
  const raycaster = new T.Raycaster(), ndc = new T.Vector2();

  // ---- state ----
  let shownF = null, shownMask = null;
  function paint(f, mask) {
    if (P && P.tetra) return paintDuo(f, mask);
    if (P && P.tower) return paintTower(f, mask);
    if (f.length !== tiles.length) return;
    shownF = f; shownMask = mask;
    for (let i = 0; i < tiles.length; i++) tiles[i].material = mask && mask[i] ? dimMat : f[i] > 5 ? blankMat : tileMats[f[i]];
  }

  // ---- premium 3D sculpted turn arrows with flowing luminous energy wave & kinetic pulse ----
  const hint = new T.Group();
  scene.add(hint);
  let hintMove = null, hintBadge = null, hintKey = '';
  let hintRevealT0 = 0, wasHintVisible = false;
  const badgeCache = new Map();
  let hintItems = []; // { group, kind, dir, ccw, n, basePos, baseQuat, badge }
  // Pyramorphix: which half glows. Priority: animating > dragging > pad
  // preview > solver hint. The glowing half is always the half that moves.
  let previewMoveName = null, animMoveName = null, tempHint = false;
  function refreshSectionGlow() {
    if (!P || !P.tetra) return;
    const name = animMoveName || (drag && drag.duo ? drag.base : null) || previewMoveName || (hintMove && hintMove.name);
    const ids = name && shownF && shownF.length === P.STATE_SIZE ? new Set(P.movePieces(shownF, name)) : null;
    for (const tile of tiles) {
      if (!tile) continue;
      const col = tile.userData.colour;
      if (col == null || col > 5) continue;
      tile.material = !ids ? duoTileMats[col]
        : ids.has(tile.userData.pieceId) ? duoTileMatsGlow[col] : duoTileMatsDim[col];
    }
    invalidate();
  }
  /** Pad hover/focus preview: glow the half + show its arrow before any turn. */
  function previewMove(name) {
    previewMoveName = name || null;
    if (P && P.tetra && !anim && !(drag && drag.type === 'turn')) {
      if (name && P.MOVES[name]) { setHint(P.MOVES[name]); tempHint = true; }
      else if (tempHint) { tempHint = false; setHint(null); hooks.onPreviewEnd && hooks.onPreviewEnd(); }
    }
    refreshSectionGlow();
  }

  // Seamless flowing electric sapphire -> cyan -> luminous pulse texture (scrolls tail -> tip)
  const arrowFlowTex = (() => {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 64;
    const g = c.getContext('2d');
    const grd = g.createLinearGradient(0, 0, 256, 0);
    grd.addColorStop(0.0, '#1e40e8');
    grd.addColorStop(0.28, '#2f6bff');
    grd.addColorStop(0.46, '#00d8ff');
    grd.addColorStop(0.55, '#d8fbff');
    grd.addColorStop(0.65, '#00d8ff');
    grd.addColorStop(0.82, '#2f6bff');
    grd.addColorStop(1.0, '#1e40e8');
    g.fillStyle = grd;
    g.fillRect(0, 0, 256, 64);
    // subtle glossy top sheen band along ribbon width
    const gloss = g.createLinearGradient(0, 0, 0, 64);
    gloss.addColorStop(0, 'rgba(255,255,255,0.28)');
    gloss.addColorStop(0.45, 'rgba(255,255,255,0.0)');
    gloss.addColorStop(1, 'rgba(0,10,40,0.22)');
    g.fillStyle = gloss;
    g.fillRect(0, 0, 256, 64);
    const tex = new T.CanvasTexture(c);
    tex.wrapS = T.RepeatWrapping;
    tex.wrapT = T.ClampToEdgeWrapping;
    if ('colorSpace' in tex && T.SRGBColorSpace) tex.colorSpace = T.SRGBColorSpace;
    return tex;
  })();

  const arrowCoreMat = new T.MeshPhysicalMaterial({
    map: arrowFlowTex,
    emissive: new T.Color(0x1e88ff),
    emissiveMap: arrowFlowTex,
    emissiveIntensity: 0.72,
    roughness: 0.18,
    metalness: 0.08,
    clearcoat: 1.0,
    clearcoatRoughness: 0.1,
    envMapIntensity: 0.9,
    side: T.DoubleSide,
  });
  const arrowRimMat = new T.MeshBasicMaterial({
    color: 0xe6f8ff,
    side: T.DoubleSide,
    toneMapped: false,
    transparent: true,
    opacity: 0.88,
    depthWrite: false,
  });
  const arrowShadowMat = new T.MeshBasicMaterial({
    color: 0x070b16,
    side: T.DoubleSide,
    toneMapped: false,
    transparent: true,
    opacity: 0.68,
    depthWrite: false,
  });

  // Electric violet-magenta energy palette for WHOLE-CUBE rotations (visually unmistakable vs blue layer turns)
  const rotFlowTex = (() => {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 64;
    const g = c.getContext('2d');
    const grd = g.createLinearGradient(0, 0, 256, 0);
    grd.addColorStop(0.0, '#6d28d9');
    grd.addColorStop(0.28, '#9333ea');
    grd.addColorStop(0.47, '#e879f9');
    grd.addColorStop(0.55, '#fdf4ff');
    grd.addColorStop(0.64, '#e879f9');
    grd.addColorStop(0.82, '#9333ea');
    grd.addColorStop(1.0, '#6d28d9');
    g.fillStyle = grd;
    g.fillRect(0, 0, 256, 64);
    const gloss = g.createLinearGradient(0, 0, 0, 64);
    gloss.addColorStop(0, 'rgba(255,255,255,0.32)');
    gloss.addColorStop(0.45, 'rgba(255,255,255,0.0)');
    gloss.addColorStop(1, 'rgba(20,0,48,0.24)');
    g.fillStyle = gloss;
    g.fillRect(0, 0, 256, 64);
    const tex = new T.CanvasTexture(c);
    tex.wrapS = T.RepeatWrapping;
    tex.wrapT = T.ClampToEdgeWrapping;
    if ('colorSpace' in tex && T.SRGBColorSpace) tex.colorSpace = T.SRGBColorSpace;
    return tex;
  })();
  const rotCoreMat = new T.MeshPhysicalMaterial({
    map: rotFlowTex,
    emissive: new T.Color(0xa855f7),
    emissiveMap: rotFlowTex,
    emissiveIntensity: 0.78,
    roughness: 0.16,
    metalness: 0.1,
    clearcoat: 1.0,
    clearcoatRoughness: 0.1,
    envMapIntensity: 0.9,
    side: T.DoubleSide,
  });
  const rotRimMat = new T.MeshBasicMaterial({
    color: 0xf7e8ff,
    side: T.DoubleSide,
    toneMapped: false,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
  });
  const rotTrackMat = new T.MeshBasicMaterial({
    color: 0xb768ff,
    transparent: true,
    opacity: 0.52,
    toneMapped: false,
    depthWrite: false,
  });
  const rotTrackShadowMat = new T.MeshBasicMaterial({
    color: 0x0b071c,
    transparent: true,
    opacity: 0.34,
    toneMapped: false,
    depthWrite: false,
  });

  /** Tapered aerodynamic straight arrow with swept-back chevron head. */
  function lineShape(len, w, hw, hl, tail = 0, tip = 0) {
    const s = new T.Shape();
    const x0 = -len / 2 - tail;
    const xh = len / 2 - hl;
    const xNotch = xh - hl * 0.16;
    const x1 = len / 2 + tip;
    const tw = w * 0.56; // sleek narrower tail tapering smoothly outward
    s.moveTo(x0, -tw / 2);
    s.quadraticCurveTo(x0 - tw * 0.45, 0, x0, tw / 2);
    s.lineTo(xh, w / 2);
    s.lineTo(xNotch, hw / 2);
    s.lineTo(x1, 0);
    s.lineTo(xNotch, -hw / 2);
    s.lineTo(xh, -w / 2);
    s.closePath();
    return s;
  }

  /** Sculpted crescent arc arrow tapering from slender tail to swept chevron tip. */
  function arcShape(r, w, hw, hl, tail = 0, tip = 0) {
    const s = new T.Shape();
    const a0 = 0.44 * Math.PI - tail / r;
    const a1 = a0 + 1.38 * Math.PI + tail / r;
    const steps = 48;
    const at = (rad, a) => [rad * Math.cos(a), rad * Math.sin(a)];
    const wAt = (f) => w * (0.42 + 0.58 * Math.pow(f, 0.65));
    s.moveTo(...at(r + wAt(0) / 2, a0));
    for (let i = 1; i <= steps; i++) {
      const f = i / steps;
      s.lineTo(...at(r + wAt(f) / 2, a0 + (a1 - a0) * f));
    }
    const [cx, cy] = at(r, a1), tx = -Math.sin(a1), ty = Math.cos(a1);
    const back = hl * 0.14;
    const [ox, oy] = at(r + hw / 2, a1);
    const [ix, iy] = at(r - hw / 2, a1);
    s.lineTo(ox - tx * back, oy - ty * back);
    s.lineTo(cx + tx * (hl + tip), cy + ty * (hl + tip));
    s.lineTo(ix - tx * back, iy - ty * back);
    for (let i = steps; i >= 0; i--) {
      const f = i / steps;
      s.lineTo(...at(r - wAt(f) / 2, a0 + (a1 - a0) * f));
    }
    s.closePath();
    return s;
  }

  /** Sculpted curved orbital arrow segment for whole-cube rotation rings. */
  function orbitArcShape(r, aStart, aSpan, w, hw, hl, tail = 0, tip = 0) {
    const s = new T.Shape();
    const a0 = aStart - tail / r;
    const a1 = aStart + aSpan + tail / r;
    const steps = 28;
    const at = (rad, a) => [rad * Math.cos(a), rad * Math.sin(a)];
    const wAt = (f) => w * (0.42 + 0.58 * Math.pow(f, 0.68));
    s.moveTo(...at(r + wAt(0) / 2, a0));
    for (let i = 1; i <= steps; i++) {
      const f = i / steps;
      s.lineTo(...at(r + wAt(f) / 2, a0 + (a1 - a0) * f));
    }
    const [cx, cy] = at(r, a1), tx = -Math.sin(a1), ty = Math.cos(a1);
    const back = hl * 0.15;
    const [ox, oy] = at(r + hw / 2, a1);
    const [ix, iy] = at(r - hw / 2, a1);
    s.lineTo(ox - tx * back, oy - ty * back);
    s.lineTo(cx + tx * (hl + tip), cy + ty * (hl + tip));
    s.lineTo(ix - tx * back, iy - ty * back);
    for (let i = steps; i >= 0; i--) {
      const f = i / steps;
      s.lineTo(...at(r - wAt(f) / 2, a0 + (a1 - a0) * f));
    }
    s.closePath();
    return s;
  }

  function mapOrbitUV(geo, aStart, aSpan, r) {
    const pos = geo.attributes.position, uv = geo.attributes.uv;
    const TWO_PI = Math.PI * 2;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i);
      let da = (Math.atan2(y, x) - aStart) % TWO_PI;
      if (da < -0.35) da += TWO_PI;
      const u = clamp(da / (aSpan + 0.28), 0, 1);
      const rad = Math.hypot(x, y);
      const v = clamp((rad - (r - 0.3)) / 0.6, 0, 1);
      uv.setXY(i, u, v);
    }
    uv.needsUpdate = true;
    return geo;
  }

  /** Map UV.x linearly 0..1 from tail to tip so the luminous energy wave flows along the arrow. */
  function mapArrowUV(geo, kind, len, r) {
    const pos = geo.attributes.position, uv = geo.attributes.uv;
    const a0 = 0.44 * Math.PI, span = 1.38 * Math.PI;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i);
      if (kind === 'line') {
        const u = clamp((x + len * 0.55) / (len * 1.15), 0, 1);
        const v = clamp(y / 0.5 + 0.5, 0, 1);
        uv.setXY(i, u, v);
      } else {
        let ang = Math.atan2(y, x);
        if (ang < a0 - 0.35) ang += Math.PI * 2;
        const u = clamp((ang - a0) / (span + 0.3), 0, 1);
        const rad = Math.hypot(x, y);
        const v = clamp((rad - (r - 0.25)) / 0.5, 0, 1);
        uv.setXY(i, u, v);
      }
    }
    uv.needsUpdate = true;
    return geo;
  }

  function badge(label = '2') {
    const key = String(label);
    let tex = badgeCache.get(key);
    if (!tex) {
      const c = document.createElement('canvas'); c.width = c.height = 256;
      const g = c.getContext('2d');
      const isOne = key === '1';
      // outer aura: emerald-mint glow for countdown '1', electric sapphire-cyan for '2'
      const glow = g.createRadialGradient(128, 128, 66, 128, 128, 124);
      if (isOne) {
        glow.addColorStop(0, 'rgba(52, 245, 165, 0.65)');
        glow.addColorStop(0.55, 'rgba(16, 185, 129, 0.34)');
        glow.addColorStop(1, 'rgba(16, 185, 129, 0)');
      } else {
        glow.addColorStop(0, 'rgba(0, 216, 255, 0.55)');
        glow.addColorStop(0.55, 'rgba(44, 107, 255, 0.28)');
        glow.addColorStop(1, 'rgba(44, 107, 255, 0)');
      }
      g.fillStyle = glow; g.fillRect(0, 0, 256, 256);
      // dark contrast bezel + luminous rim
      g.fillStyle = isOne ? '#061812' : '#090e1c'; g.beginPath(); g.arc(128, 128, 92, 0, Math.PI * 2); g.fill();
      g.strokeStyle = isOne ? '#e0fff3' : '#d8fbff'; g.lineWidth = 8; g.beginPath(); g.arc(128, 128, 86, 0, Math.PI * 2); g.stroke();
      // glossy jewel core disc
      const core = g.createLinearGradient(64, 52, 192, 204);
      if (isOne) {
        core.addColorStop(0, '#34f5a5'); core.addColorStop(0.5, '#0fb978'); core.addColorStop(1, '#065f46');
      } else {
        core.addColorStop(0, '#4a85ff'); core.addColorStop(0.5, '#1e42e8'); core.addColorStop(1, '#0e1d6e');
      }
      g.fillStyle = core; g.beginPath(); g.arc(128, 128, 78, 0, Math.PI * 2); g.fill();
      // glass top highlight
      g.fillStyle = 'rgba(255,255,255,0.24)'; g.beginPath(); g.ellipse(128, 84, 54, 24, 0, 0, Math.PI * 2); g.fill();
      // crisp bold numeral
      g.fillStyle = '#ffffff'; g.font = '800 108px "Rubik", system-ui, sans-serif';
      g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(key, isOne ? 125 : 128, 134);
      tex = new T.CanvasTexture(c);
      if ('colorSpace' in tex && T.SRGBColorSpace) tex.colorSpace = T.SRGBColorSpace;
      badgeCache.set(key, tex);
    }
    const sp = new T.Sprite(new T.SpriteMaterial({ map: tex, toneMapped: false, transparent: true }));
    sp.scale.setScalar(0.52);
    return sp;
  }

  function clearHint() {
    while (hint.children.length) {
      const o = hint.children.pop();
      o.traverse((child) => {
        if (child.geometry) child.geometry.dispose();
        if (child.isSprite && child.material) child.material.dispose();
      });
    }
    hintItems = [];
  }

  /** Show sculpted 3D holographic arrows for the turn `move` (null hides them). Optional `badgeText` overrides the numeric badge (e.g. '1' for countdown). */
  function setHint(move, badgeText = null) {
    const nextBadge = badgeText != null ? String(badgeText) : null;
    const nextKey = move ? `${move.name}|${move.axis}|${move.layers.join(',')}|${move.turns}|${nextBadge || ''}|${P && P.tower && shownF && shownF.length === P.STATE_SIZE && !P.isInShape(shownF) ? 'out' : 'in'}` : '';
    if (nextKey === hintKey) return;
    hintKey = nextKey;
    hintMove = move || null;
    hintBadge = nextBadge;
    refreshSectionGlow();
    hintRevealT0 = performance.now();
    clearHint();
    if (move && P) {
      const e = 0.044, liftOf = (v) => H[v[0] ? 0 : v[1] ? 1 : 2] + 0.585;
      const SW = 0.155, HW = 0.45, HL = 0.37;
      const badgeLabel = nextBadge || (Math.abs(move.turns) === 2 ? '2' : null);

      if (move.isRotation || (P.tower && shownF && shownF.length === P.STATE_SIZE && !P.isInShape(shownF))) {
        // Whole-cube rotation: sculpted violet-magenta 3D orbital halo ring circling OUTSIDE the entire cube
        const faceIdx = move.axis === 0 ? 1 : move.axis === 1 ? 0 : 2; // +X (R), +Y (U), +Z (F)
        const { n, up, right } = faceFrame(faceIdx), V = (v) => new T.Vector3(...v);
        const nV = V(n), upV = V(up), rV = V(right);
        const g = new T.Group();
        const basis = new T.Matrix4().makeBasis(rV, upV, nV);
        g.quaternion.setFromRotationMatrix(basis);

        const rOrb = N * 0.75 + 0.34;
        const ccw = Math.sign(move.turns) > 0;
        const trackShadow = new T.Mesh(new T.TorusGeometry(rOrb, 0.056, 10, 96), rotTrackShadowMat);
        trackShadow.renderOrder = 2;
        const track = new T.Mesh(new T.TorusGeometry(rOrb, 0.032, 12, 96), rotTrackMat);
        track.renderOrder = 3;
        g.add(trackShadow, track);

        const sub = new T.Group();
        if (!ccw) sub.scale.set(1, -1, 1);
        const aSpan = 0.35 * Math.PI, baseA = -0.14 * Math.PI;
        const oSW = 0.17, oHW = 0.48, oHL = 0.40;
        for (let k = 0; k < 3; k++) {
          const a0 = baseA + (k * Math.PI * 2) / 3;
          const shMesh = new T.Mesh(new T.ShapeGeometry(orbitArcShape(rOrb, a0, aSpan, oSW + 3.4 * e, oHW + 3.6 * e, oHL, e * 1.4, 2.2 * e)), arrowShadowMat);
          shMesh.position.z = -0.044;
          shMesh.renderOrder = 3;
          const rimMesh = new T.Mesh(new T.ShapeGeometry(orbitArcShape(rOrb, a0, aSpan, oSW + 1.8 * e, oHW + 2.2 * e, oHL, e * 0.8, 1.3 * e)), rotRimMat);
          rimMesh.position.z = -0.026;
          rimMesh.renderOrder = 4;
          const coreGeo = mapOrbitUV(
            new T.ExtrudeGeometry(orbitArcShape(rOrb, a0, aSpan, oSW, oHW, oHL), { depth: 0.044, bevelEnabled: true, bevelThickness: 0.016, bevelSize: 0.012, bevelSegments: 3, curveSegments: 12 }),
            a0, aSpan, rOrb,
          );
          const coreMesh = new T.Mesh(coreGeo, rotCoreMat);
          coreMesh.position.z = -0.022;
          coreMesh.renderOrder = 5;
          sub.add(shMesh, rimMesh, coreMesh);
        }
        g.add(sub);
        hint.add(g);

        let badgeObj = null;
        if (badgeLabel) {
          badgeObj = badge(badgeLabel);
          badgeObj.position.copy(nV).multiplyScalar(liftOf(n) + 0.24);
          badgeObj.userData.basePos = badgeObj.position.clone();
          badgeObj.userData.nV = nV.clone();
          badgeObj.userData.label = badgeLabel;
          badgeObj.renderOrder = 6;
          hint.add(badgeObj);
        }
        hintItems.push({
          group: g, sub, kind: 'orbit', ccw, nV, moveDirLocal: null,
          baseSubPos: sub.position.clone(), basePos: g.position.clone(), badge: badgeObj,
        });
      } else if (P.tetra && move.axisVector) {
        // Corner twist: an arc arrow ringed around the corner, in the plane across its axis.
        const axisV = new T.Vector3(...move.axisVector).normalize();
        const ref = Math.abs(axisV.y) < 0.9 ? new T.Vector3(0, 1, 0) : new T.Vector3(1, 0, 0);
        const uV = new T.Vector3().crossVectors(ref, axisV).normalize();
        const vV = new T.Vector3().crossVectors(axisV, uV); // uV x vV = axisV
        const g = new T.Group();
        g.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(uV, vV, axisV));
        g.position.copy(axisV).multiplyScalar(DUO_SCALE * (move.arrowAt || 0.55));
        const ccw = move.angle > 0, r = 1.32;
        const sub = new T.Group();
        if (!ccw) sub.scale.set(1, -1, 1);
        const shMesh = new T.Mesh(new T.ShapeGeometry(arcShape(r, SW + 3.4 * e, HW + 3.6 * e, HL, e * 1.4, 2.2 * e)), arrowShadowMat);
        shMesh.position.z = -0.022; shMesh.renderOrder = 3;
        const rimMesh = new T.Mesh(new T.ShapeGeometry(arcShape(r, SW + 1.8 * e, HW + 2.2 * e, HL, e * 0.8, 1.3 * e)), arrowRimMat);
        rimMesh.position.z = -0.006; rimMesh.renderOrder = 4;
        const coreGeo = mapArrowUV(
          new T.ExtrudeGeometry(arcShape(r, SW, HW, HL), { depth: 0.024, bevelEnabled: true, bevelThickness: 0.013, bevelSize: 0.011, bevelSegments: 3, curveSegments: 12 }),
          'arc', 0, r);
        const coreMesh = new T.Mesh(coreGeo, arrowCoreMat);
        coreMesh.position.z = 0.002; coreMesh.renderOrder = 5;
        sub.add(shMesh, rimMesh, coreMesh);
        g.add(sub);
        hint.add(g);
        let badgeObj = null;
        if (badgeLabel) {
          badgeObj = badge(badgeLabel);
          badgeObj.position.copy(axisV).multiplyScalar(DUO_SCALE * (move.arrowAt || 0.55) + 0.55);
          badgeObj.userData.basePos = badgeObj.position.clone();
          badgeObj.userData.nV = axisV.clone();
          badgeObj.userData.label = badgeLabel;
          badgeObj.renderOrder = 6;
          hint.add(badgeObj);
        }
        hintItems.push({
          group: g, sub, kind: 'arc', ccw, nV: axisV, moveDirLocal: null,
          baseSubPos: sub.position.clone(), basePos: g.position.clone(), badge: badgeObj,
        });
      } else {
        let badged = false;
        const items = arrowsFor(P, move), front = (x) => x.face <= 2;
        const first = items.find((x) => x.kind === 'arc' && front(x)) || items.find(front) || items[0];
        for (const it of items) {
          const { n, up, right } = faceFrame(it.face), V = (v) => new T.Vector3(...v);
          const nV = V(n), upV = V(up), rV = V(right);
          const g = new T.Group();
          const basis = new T.Matrix4().makeBasis(rV, upV, nV);
          g.quaternion.setFromRotationMatrix(basis);
          const lift = liftOf(n);
          g.position.copy(nV).multiplyScalar(lift);
          // arrows are sized to the face they lie on (the tower's faces are not all alike)
          const across = (v) => dims[v[0] ? 0 : v[1] ? 1 : 2];
          const len = (it.kind === 'line' && Math.abs(it.dir[0]) < 0.5 ? across(up) : across(right)) - 0.88;
          const r = Math.max(0.62, Math.min(across(up), across(right)) * 0.275);

          const sub = new T.Group();
          let shadowShape, rimShape, coreShape, badgeAt, moveDirLocal = null;
          if (it.kind === 'line') {
            const ang = Math.atan2(it.dir[1], it.dir[0]);
            sub.position.set(it.at[0], it.at[1], 0);
            sub.rotation.z = ang;
            moveDirLocal = new T.Vector3(it.dir[0], it.dir[1], 0).normalize();
            shadowShape = lineShape(len, SW + 3.4 * e, HW + 3.6 * e, HL, e * 1.4, 2.2 * e);
            rimShape = lineShape(len, SW + 1.8 * e, HW + 2.2 * e, HL, e * 0.8, 1.3 * e);
            coreShape = lineShape(len, SW, HW, HL);
            // Offset badge inward toward face centre so it never clips off outer cube edges
            let px = -Math.sin(ang), py = Math.cos(ang);
            if (it.at[0] * px + it.at[1] * py > 0) { px = -px; py = -py; }
            badgeAt = [it.at[0] + px * 0.46, it.at[1] + py * 0.46];
          } else {
            if (!it.ccw) sub.scale.set(1, -1, 1);
            shadowShape = arcShape(r, SW + 3.4 * e, HW + 3.6 * e, HL, e * 1.4, 2.2 * e);
            rimShape = arcShape(r, SW + 1.8 * e, HW + 2.2 * e, HL, e * 0.8, 1.3 * e);
            coreShape = arcShape(r, SW, HW, HL);
            badgeAt = [0, 0];
          }

          // 1) Grounded dark contrast under-shadow (makes arrows pop on White & Yellow!)
          const shMesh = new T.Mesh(new T.ShapeGeometry(shadowShape), arrowShadowMat);
          shMesh.position.z = -0.022;
          shMesh.renderOrder = 3;

          // 2) Luminous cyan-white halo rim (makes arrows pop on Blue, Red, Green, & Dark mode!)
          const rimMesh = new T.Mesh(new T.ShapeGeometry(rimShape), arrowRimMat);
          rimMesh.position.z = -0.006;
          rimMesh.renderOrder = 4;

          // 3) Sculpted 3D beveled energy-ribbon arrow mesh
          const coreGeo = mapArrowUV(
            new T.ExtrudeGeometry(coreShape, { depth: 0.024, bevelEnabled: true, bevelThickness: 0.013, bevelSize: 0.011, bevelSegments: 3, curveSegments: 12 }),
            it.kind, len, r,
          );
          const coreMesh = new T.Mesh(coreGeo, arrowCoreMat);
          coreMesh.position.z = 0.002;
          coreMesh.renderOrder = 5;

          sub.add(shMesh, rimMesh, coreMesh);
          g.add(sub);
          hint.add(g);

          let badgeObj = null;
          if (badgeLabel && !badged && it === first) {
            badged = true;
            badgeObj = badge(badgeLabel);
            badgeObj.position.copy(rV).multiplyScalar(badgeAt[0]).addScaledVector(upV, badgeAt[1]).addScaledVector(nV, lift + 0.18);
            badgeObj.userData.basePos = badgeObj.position.clone();
            badgeObj.userData.nV = nV.clone();
            badgeObj.userData.label = badgeLabel;
            badgeObj.renderOrder = 6;
            hint.add(badgeObj);
          }
          hintItems.push({
            group: g, sub, kind: it.kind, ccw: !!it.ccw, nV, moveDirLocal,
            baseSubPos: sub.position.clone(), basePos: g.position.clone(), badge: badgeObj,
          });
        }
      }
    }
    refreshSectionGlow();
    invalidate();
  }

  // ---- camera ----
  const HOME = { theta: 0.66, phi: 1.12, zoom: 1 };
  const home = () => (P && P.tetra ? { theta: 0.82, phi: 1.18, zoom: 1 } : HOME); // Duo: apex up, three-quarter view (face-on reads as flat paper)
  const orbit = { ...HOME, vTheta: 0, vPhi: 0, base: 12, tween: null };
  let autoOrbit = false;
  let width = 1, height = 1;
  function placeCamera() {
    const r = orbit.base * orbit.zoom, sp = Math.sin(orbit.phi);
    camera.position.set(r * sp * Math.sin(orbit.theta), r * Math.cos(orbit.phi), r * sp * Math.cos(orbit.theta));
    camera.lookAt(0, P && P.tetra ? 0.02 : -0.34 * (N / 3), 0);
  }
  function resize() {
    const rect = canvas.getBoundingClientRect();
    width = Math.max(1, rect.width); height = Math.max(1, rect.height);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    const vHalf = (camera.fov * Math.PI) / 360, hHalf = Math.atan(Math.tan(vHalf) * camera.aspect);
    orbit.base = ((P && P.tetra ? 3.0 : 3.45) * (N / 3)) / Math.sin(Math.min(vHalf, hHalf));
    camera.updateProjectionMatrix();
    invalidate();
  }

  // ---- animation queue ----
  const queue = [];
  let anim = null, idleWaiters = [];
  const axisVec = [new T.Vector3(1, 0, 0), new T.Vector3(0, 1, 0), new T.Vector3(0, 0, 1)];
  function grab(axis, layers) { for (const c of cubies) if (layers.includes(c.userData.c[axis])) pivot.add(c); }
  const moveAxisVec = (move) => (move.axisVector ? new T.Vector3(...move.axisVector).normalize() : axisVec[move.axis]);
  const moveAngle = (move) => (move.angle != null ? move.angle : move.turns * HALF_PI);
  function grabMove(move) {
    if (P && P.tower && shownF && shownF.length === P.STATE_SIZE) {
      const ids = new Set(P.movePieces(shownF, move.name));
      for (const c of cubies) if (ids.has(c.userData.pieceId)) pivot.add(c);
    } else grab(move.axis, move.layers);
  }
  function release() {
    while (pivot.children.length) root.add(pivot.children[0]);
    pivot.quaternion.identity();
  }
  function settleIdle() { if (!anim && !queue.length) { const w = idleWaiters; idleWaiters = []; w.forEach((fn) => fn()); } }
  function startNext() {
    if (anim || !queue.length) { settleIdle(); return; }
    const it = queue.shift();
    const hurry = queue.length > 1 ? Math.max(0.3, 2.2 / (queue.length + 1)) : 1;
    const span = it.move.axisVector ? 1.3 : Math.abs(it.move.turns) === 2 ? 1.42 : 1;
    let dur = Math.max(1, it.duration * hurry * span);
    if (P && P.tetra && queue.length === 0) {
      dur = Math.max(dur, 950); // one clear turn: glow + arrow stay up while the half rotates
      animMoveName = it.move.name;
      if (!hintMove || hintMove.name !== it.move.name) { setHint(it.move); tempHint = true; }
    }
    grabMove(it.move);
    refreshSectionGlow();
    const useMagnetic = !prefersReducedMotion() && dur >= 105 && queue.length === 0;
    anim = { kind: 'move', it, axis: it.move.axis, axisVec: moveAxisVec(it.move), from: 0, to: moveAngle(it.move), t0: performance.now(), dur, ease: useMagnetic ? easeMagnetic : easeInOut };
    hooks.onMoveStart && hooks.onMoveStart(it.move);
    invalidate();
  }
  function finishAnim() {
    const a = anim; anim = null;
    animMoveName = null;
    release();
    if (tempHint && !queue.length) { tempHint = false; setHint(null); hooks.onPreviewEnd && hooks.onPreviewEnd(); }
    refreshSectionGlow();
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
    refreshSectionGlow();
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
    if (P && P.tetra) animMoveName = move.name;
    grabMove(move);
    refreshSectionGlow();
    anim = { kind: 'nudge', axis: move.axis, axisVec: moveAxisVec(move), amp: Math.sign(moveAngle(move)) * 0.32, t0: performance.now(), dur: 880 };
    invalidate();
  }

  // ---- pointer interaction ----
  let mode = 'turn', drag = null;
  const pointers = new Map();
  function pick(e) {
    if (P && P.tetra) return pickDuo(e);
    if (P && P.tower) return pickTower(e);
    const rect = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    const hit = raycaster.intersectObject(hitBox, false)[0];
    if (!hit) return null;
    const n = [Math.round(hit.face.normal.x), Math.round(hit.face.normal.y), Math.round(hit.face.normal.z)];
    const na = n[0] ? 0 : n[1] ? 1 : 2, pt = [hit.point.x, hit.point.y, hit.point.z];
    const c = pt.map((v, k) => (k === na ? n[k] * H[k] : clamp(Math.floor(v + dims[k] / 2), 0, dims[k] - 1) - H[k]));
    const face = n[1] === 1 ? 0 : n[0] === 1 ? 1 : n[2] === 1 ? 2 : n[1] === -1 ? 3 : n[0] === -1 ? 4 : 5;
    return { n, na, c, point: hit.point.clone(), facelet: P.faceletAtView(c, face) };
  }
  function pickTower(e) {
    const rect = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    const hit = raycaster.intersectObjects(cubies, true)[0];
    if (!hit) return null;
    let g = hit.object;
    while (g && g.userData.pieceId == null) g = g.parent;
    if (!g) return null;
    const piece = cubies.find((c) => c.userData.pieceId === g.userData.pieceId);
    if (!piece) return null;
    const nrm = hit.face.normal.clone().transformDirection(hit.object.matrixWorld);
    const n = [Math.round(nrm.x), Math.round(nrm.y), Math.round(nrm.z)];
    const na = n[0] ? 0 : n[1] ? 1 : 2;
    const face = n[1] === 1 ? 0 : n[0] === 1 ? 1 : n[2] === 1 ? 2 : n[1] === -1 ? 3 : n[0] === -1 ? 4 : 5;
    const c = [...piece.userData.pos];
    return {
      n, na, c, point: hit.point.clone(), pieceId: piece.userData.pieceId,
      coord: [...piece.userData.coord], facelet: P.faceletAtView(c, face),
    };
  }
  function pickDuo(e) {
    const rect = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    root.updateMatrixWorld(true);
    // Pick piece bodies as well as tiles: out of shape, the square face's
    // diagonal seam and black frame are body, and grabbing there must turn
    // the section, not orbit the whole puzzle (Yanai's square-face photos).
    const hit = raycaster.intersectObjects(cubies, true)[0];
    if (!hit) return null;
    let obj = hit.object;
    while (obj && obj.userData.pieceId == null) obj = obj.parent;
    if (!obj) return null;
    const pieceId = obj.userData.pieceId;
    let tile = hit.object.userData.facelet != null ? hit.object : null;
    if (!tile) { // body hit: nearest tile of this piece (for painting/hover)
      let bestD = Infinity;
      for (const t of tiles) {
        if (!t || t.userData.pieceId !== pieceId) continue;
        const wp = new T.Vector3(); t.getWorldPosition(wp);
        const d = wp.distanceToSquared(hit.point);
        if (d < bestD) { bestD = d; tile = t; }
      }
    }
    const quat = new T.Quaternion();
    (tile || hit.object).getWorldQuaternion(quat);
    // The hover outline is centred on the sticker, so `c`/`n` must be the
    // sticker's own centre and normal — not the cursor point. Using
    // hit.point made the white triangle follow the mouse across the face,
    // overlapping neighbouring stickers (Yanai's screenshot, 2026-12-24).
    const centre = new T.Vector3();
    if (tile) tile.getWorldPosition(centre); else centre.copy(hit.point);
    const nrm = new T.Vector3(0, 0, 1).applyQuaternion(quat);
    return {
      facelet: tile ? tile.userData.facelet : -1, point: hit.point.clone(), n: [nrm.x, nrm.y, nrm.z],
      c: [centre.x, centre.y, centre.z], na: -1,
      pieceId, quat, hoverGeo: tile ? tile.userData.hoverGeo : null,
    };
  }
  const toScreen = (v) => { const p = v.clone().project(camera); return [(p.x * 0.5 + 0.5) * width, (-p.y * 0.5 + 0.5) * height]; };

  /**
   * Angle of the pointer ray around `axis`, measured where the ray crosses the plane
   * through the grabbed point. (The plane through the centre is on the far side of the
   * puzzle from the camera, which flips the angle's direction.)
   */
  function pointerAngle(e, axis, through = 0) {
    const rect = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    const plane = new T.Plane(axisVec[axis], -through);
    const pt = new T.Vector3();
    if (!raycaster.ray.intersectPlane(plane, pt)) return null;
    const u = axisVec[(axis + 1) % 3], v = axisVec[(axis + 2) % 3];
    if (Math.hypot(pt.dot(u), pt.dot(v)) < 0.25) return null;
    return Math.atan2(pt.dot(v), pt.dot(u));
  }
  /** Pointer angle about an arbitrary axis line through the centre, measured on the plane
   *  across the axis at the grabbed point. Increases with +rotation about `axisV`. */
  function pointerAngleVec(e, axisV, throughPoint) {
    const rect = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    const plane = new T.Plane(axisV, -axisV.dot(throughPoint));
    const pt = new T.Vector3();
    if (!raycaster.ray.intersectPlane(plane, pt)) return null;
    const ref = Math.abs(axisV.y) < 0.9 ? new T.Vector3(0, 1, 0) : new T.Vector3(1, 0, 0);
    const u = new T.Vector3().crossVectors(ref, axisV).normalize();
    const v = new T.Vector3().crossVectors(axisV, u); // u x v = axisV
    if (Math.hypot(pt.dot(u), pt.dot(v)) < 0.22) return null;
    return Math.atan2(pt.dot(v), pt.dot(u));
  }
  /** Pyramorphix drag: candidate sections are the three section turns carrying
   *  the grabbed piece (one per axis, the side its slot is on); the drag
   *  direction picks the one whose tangent best matches. */
  function beginDuoTurn(g, dx, dy, e) {
    const bases = P.dragCandidates(shownF, g.hit.pieceId);
    let best = null;
    for (const base of bases) {
      const axisV = new T.Vector3(...P.MOVES[base].axisVector).normalize();
      const tangent = new T.Vector3().crossVectors(axisV, g.hit.point);
      const a = toScreen(g.hit.point), b = toScreen(g.hit.point.clone().add(tangent));
      const sx = b[0] - a[0], sy = b[1] - a[1], len = Math.hypot(sx, sy) || 1;
      // Alignment first; tangent screen length breaks ties towards the
      // section whose rotation actually moves the grabbed point most
      // (the square-face section, whose axis faces the camera).
      const score = Math.abs((dx * sx + dy * sy) / len) + Math.min(len, 400) * 1e-4;
      if (!best || score > best.score) best = { base, axisV, score, ux: sx / len, uy: sy / len, pxPerUnit: len };
    }
    grabMove(P.MOVES[best.base]);
    setHint(P.MOVES[best.base]); tempHint = true;
    hooks.onDragPreview && hooks.onDragPreview(best.base);
    drag = {
      type: 'turn', duo: true, base: best.base, axisVec: best.axisV, angle: 0,
      x0: g.x0, y0: g.y0, sign: 1,
      t: { ux: best.ux, uy: best.uy, pxPerUnit: best.pxPerUnit },
      throughPoint: g.hit.point.clone(),
      // Measure from where the finger landed, not from where the pending
      // threshold tripped: the first ~9px were being thrown away, so a
      // short tip drag never reached the commit angle (live check,
      // 2026-12-25). The pointermove that begins the turn then adds the
      // whole initial segment at once.
      lastA: pointerAngleVec({ clientX: g.x0, clientY: g.y0 }, best.axisV, g.hit.point),
    };
  }
  function beginTurn(g, dx, dy, e) {
    if (P.tetra) return beginDuoTurn(g, dx, dy, e);
    const cand = [0, 1, 2].filter((k) => k !== g.hit.na).map((k) => {
      const a = toScreen(g.hit.point), b = toScreen(g.hit.point.clone().addScaledVector(axisVec[k], 0.5));
      const sx = b[0] - a[0], sy = b[1] - a[1], len = Math.hypot(sx, sy) || 1;
      return { k, ux: sx / len, uy: sy / len, pxPerUnit: len / 0.5, score: Math.abs((dx * sx + dy * sy) / len) };
    });
    const t = cand[0].score >= cand[1].score ? cand[0] : cand[1];
    const axis = 3 - g.hit.na - t.k;
    const nV = new T.Vector3(...g.hit.n), sign = Math.sign(nV.cross(axisVec[t.k]).getComponent(axis)) || 1;
    const layer = g.hit.c[axis];
    let base = null, coord = null;
    if (P.tower && shownF && shownF.length === P.STATE_SIZE && g.hit.coord) {
      coord = g.hit.coord[axis];
      const name = P.dragMove(shownF, axis, coord, 1) || P.dragMove(shownF, axis, coord, -1);
      base = name ? name.replace(/['2]$/, '') : null;
      if (base) grabMove(P.MOVES[base]);
    } else {
      grab(axis, P.dragLayers ? P.dragLayers(axis, layer) : [layer]);
    }
    const through = g.hit.point.getComponent(axis);
    drag = { type: 'turn', axis, layer, sign, t, x0: g.x0, y0: g.y0, angle: 0, base, coord, through, lastA: e ? pointerAngle(e, axis, through) : null };
  }
  function endTurn() {
    const d = drag; drag = null;
    if (d.duo) {
      animMoveName = d.base; // glow stays on the half while it settles
      refreshSectionGlow();
      const { q, to } = P.dragSnap(d.angle);
      anim = {
        kind: 'settle', axisVec: d.axisVec, from: d.angle, to, t0: performance.now(),
        dur: 120 + 380 * Math.min(1, Math.abs(to - d.angle) / (Math.PI / 2)), ease: easeOut,
        done: () => {
          if (q && hooks.onUserTurn) hooks.onUserTurn(P.dragName(d.base, q));
        },
      };
      invalidate();
      return;
    }
    const mag = Math.abs(d.angle);
    const q = mag < 0.3 ? 0 : Math.sign(d.angle) * Math.max(1, Math.min(2, Math.round(mag / HALF_PI)));
    const to = q * HALF_PI;
    anim = {
      kind: 'settle', axis: d.axis, from: d.angle, to, t0: performance.now(), dur: 70 + 150 * Math.min(1, Math.abs(to - d.angle) / HALF_PI), ease: easeOut,
      done: () => {
        if (q === 0 || !hooks.onUserTurn) return;
        if (P.tower && d.coord != null && shownF && shownF.length === P.STATE_SIZE) {
          const name = P.dragMove(shownF, d.axis, d.coord, q);
          if (name) hooks.onUserTurn(name);
        } else hooks.onUserTurn(P.turnName(d.axis, d.layer, q));
      },
    };
    invalidate();
  }

  canvas.addEventListener('pointerdown', (e) => {
    hooks.onGesture && hooks.onGesture();
    hoveredHit = null;
    try { canvas.setPointerCapture(e.pointerId); } catch (_) { /* older browsers */ }
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    orbit.tween = null; orbit.vTheta = orbit.vPhi = 0;
    if (pointers.size >= 2) {
      if (drag && drag.type === 'turn') { release(); }
      const [a, b] = [...pointers.values()];
      drag = { type: 'pinch', d0: Math.hypot(a.x - b.x, a.y - b.y), zoom0: orbit.zoom, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
      invalidate();
      return;
    }
    let hit = e.button === 0 && !e.shiftKey ? pick(e) : null;
    if (!hit && mode === 'turn' && e.button === 0 && !e.shiftKey) {
      // Touch-friendly grab: a fingertip starting just off a small piece
      // (a Pyraminx tip in Guide, say) must still turn that piece, not
      // orbit the camera (Yanai's video, 2026-12-25). Probe a ring of
      // nearby points; far background still orbits.
      for (const r of [14, 26, 38]) {
        for (let k = 0; k < 12 && !hit; k++) {
          const a = (k / 12) * Math.PI * 2;
          hit = pick({ clientX: e.clientX + Math.cos(a) * r, clientY: e.clientY + Math.sin(a) * r });
        }
        if (hit) break;
      }
    }
    if (hit && mode === 'turn') { hooks.onGrab && hooks.onGrab(); flush(); if (!hoverSlice) hoverSlice = resolveHoverSlice(hit); drag = { type: 'pending', hit, x0: e.clientX, y0: e.clientY }; }
    else if (hit && mode === 'paint') { hoverSlice = null; drag = { type: 'tap', hit, x0: e.clientX, y0: e.clientY }; }
    else { hoverSlice = null; drag = { type: 'orbit', x: e.clientX, y: e.clientY }; }
    canvas.style.cursor = drag.type === 'orbit' ? 'grabbing' : '';
  });
  canvas.addEventListener('pointermove', (e) => {
    const p = pointers.get(e.pointerId);
    if (!p) { // hover highlight + direction-aware slice line preview
      if (lastHoverPt) {
        hoverMotion.dx = hoverMotion.dx * 0.62 + (e.clientX - lastHoverPt.x);
        hoverMotion.dy = hoverMotion.dy * 0.62 + (e.clientY - lastHoverPt.y);
      }
      lastHoverPt = { x: e.clientX, y: e.clientY };
      const hit = pick(e);
      canvas.style.cursor = hit ? (mode === 'paint' ? 'crosshair' : 'grab') : 'default';
      const prevF = hoveredHit ? hoveredHit.facelet : -1;
      const prevA = hoverSlice ? hoverSlice.axis : -1;
      const prevL = hoverSlice ? hoverSlice.layer : 99;
      hoveredHit = hit;
      hoverSlice = hit ? resolveHoverSlice(hit) : null;
      const nextF = hit ? hit.facelet : -1;
      const nextA = hoverSlice ? hoverSlice.axis : -1;
      const nextL = hoverSlice ? hoverSlice.layer : 99;
      if (prevF !== nextF || prevA !== nextA || prevL !== nextL) invalidate();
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
      // Pyramorphix: wait for a clearer direction before choosing among the
      // three candidate sections, so a square-face twist is not misread.
      const pendingPx = P.tetra && drag.type === 'pending'
        ? (P.dragCandidates(shownF, drag.hit.pieceId).length <= 1 ? 5 : 8) : 7;
      if (Math.hypot(dx, dy) < pendingPx) return;
      if (drag.type === 'tap') drag = { type: 'orbit', x: e.clientX, y: e.clientY };
      else beginTurn(drag, dx, dy, e);
    }
    if (drag.type === 'turn') {
      const a = drag.duo ? pointerAngleVec(e, drag.axisVec, drag.throughPoint) : P.tower ? pointerAngle(e, drag.axis, drag.through) : null;
      if (a != null && drag.lastA != null) {
        let da = a - drag.lastA;
        while (da > Math.PI) da -= 2 * Math.PI;
        while (da < -Math.PI) da += 2 * Math.PI;
        if (drag.duo && Math.abs(da) > 0.65) da = 0; // ray crossing the axis plane: no jump
        drag.angle = clamp(drag.angle + da, -Math.PI, Math.PI);
        drag.lastA = a;
      } else {
        if (a != null) drag.lastA = a;
        const along = (e.clientX - drag.x0) * drag.t.ux + (e.clientY - drag.y0) * drag.t.uy;
        drag.angle = clamp((drag.sign * along) / drag.t.pxPerUnit, -Math.PI, Math.PI);
      }
      pivot.quaternion.setFromAxisAngle(drag.axisVec || axisVec[drag.axis], drag.angle);
      if (drag.duo) {
        // Show, live, which half is turning and which way it will land.
        const name = drag.base + (drag.angle > 0.15 ? "'" : '');
        if (drag.shownName !== name) {
          drag.shownName = name;
          setHint(P.MOVES[name]); tempHint = true;
          hooks.onDragPreview && hooks.onDragPreview(name);
        }
        refreshSectionGlow();
      }
      invalidate();
    } else if (drag.type === 'orbit') {
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      drag.x = e.clientX; drag.y = e.clientY;
      orbit.vTheta = -dx * 0.0075; orbit.vPhi = -dy * 0.0075;
      orbit.theta += orbit.vTheta; orbit.phi = clamp(orbit.phi + orbit.vPhi, 0.12, Math.PI - 0.12);
      invalidate();
    }
  });
  canvas.addEventListener('pointerleave', () => {
    lastHoverPt = null; hoverMotion.dx = hoverMotion.dy = 0;
    if (hoveredHit || hoverSlice) { hoveredHit = null; hoverSlice = null; invalidate(); }
  });
  const up = (e) => {
    if (!pointers.has(e.pointerId)) return;
    pointers.delete(e.pointerId);
    canvas.style.cursor = '';
    if (!drag) return;
    if (drag.type === 'pinch') { drag = null; return; }
    if (drag.type === 'turn') { hoverSlice = null; endTurn(); }
    else if (drag.type === 'tap') { const d = drag; drag = null; if (e.type === 'pointerup' && hooks.onPaint) hooks.onPaint(d.hit.facelet); }
    else { hoverSlice = null; drag = null; invalidate(); }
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
    const h = home();
    const turns = Math.round((orbit.theta - h.theta) / (2 * Math.PI));
    tweenCamera({ theta: h.theta + turns * 2 * Math.PI, phi: h.phi, zoom: h.zoom });
  }
  /** Swing round to the three hidden faces, or back. */
  function flipCamera() { tweenCamera({ theta: orbit.theta + Math.PI, phi: Math.PI - orbit.phi, zoom: orbit.zoom }, 700); }
  function spin() { tweenCamera({ theta: orbit.theta + 2 * Math.PI, phi: orbit.phi, zoom: orbit.zoom }, 1700); }

  // ---- render loop (runs only while something is moving) ----
  let raf = 0, lastNow = performance.now();
  function invalidate() { if (!raf) raf = requestAnimationFrame(frame); }
  function frame(now) {
    raf = 0;
    const dt = Math.min(0.05, Math.max(0.001, (now - lastNow) / 1000));
    lastNow = now;
    let busy = false;

    // explode interpolation
    if (Math.abs(explodeTarget - explodeCur) > 0.001) {
      explodeCur += (explodeTarget - explodeCur) * Math.min(1, dt * 11);
      if (Math.abs(explodeTarget - explodeCur) <= 0.001) explodeCur = explodeTarget;
      positionCubies(now);
      busy = true;
    } else if (buildAnim) {
      if (positionCubies(now)) busy = true;
    }

    if (anim) {
      const t = clamp((now - anim.t0) / anim.dur, 0, 1);
      if (anim.kind === 'nudge') {
        pivot.quaternion.setFromAxisAngle(anim.axisVec || axisVec[anim.axis], anim.amp * Math.sin(Math.PI * easeInOut(t)));
        if (t >= 1) finishAnim();
      } else {
        pivot.quaternion.setFromAxisAngle(anim.axisVec || axisVec[anim.axis], anim.from + (anim.to - anim.from) * anim.ease(t));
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
    } else if (autoOrbit && !drag && !prefersReducedMotion()) {
      orbit.theta += dt * 0.42;
      motes.rotation.y += dt * 0.08;
      busy = true;
    }

    if (updateConfetti(now, dt)) busy = true;

    // subtle stage shadow breathing during explode / turns
    const shScale = (N / 3) * (1 + explodeCur * 0.18 + (anim && anim.kind === 'move' ? 0.035 : 0));
    shadow.scale.setScalar(shScale);
    stageRing.scale.setScalar((N / 3) * (1 + explodeCur * 0.22));
    if (busy) motes.rotation.y += dt * 0.05;

    placeCamera();
    updateHoverMesh();
    const hintShow = (P && P.tetra) || (!(anim && anim.kind === 'move') && !queue.length && !(drag && drag.type === 'turn'));
    hint.visible = hintShow && hint.children.length > 0;
    if (hint.visible && !wasHintVisible) hintRevealT0 = now;
    wasHintVisible = hint.visible;
    hint.scale.setScalar(1 + explodeCur * 0.28);
    if (hint.visible && !prefersReducedMotion()) {
      const t = now * 0.001;
      const age = Math.max(0, (now - hintRevealT0) / 1000);
      const pop = age < 0.28
        ? (age < 0.14 ? 0.66 + (age / 0.14) * 0.50 : 1.16 - ((age - 0.14) / 0.14) * 0.16)
        : 1;
      // Flowing energy pulse racing from tail -> tip along every arrow
      arrowFlowTex.offset.x = -(t * 0.85) % 1;
      arrowCoreMat.emissiveIntensity = 0.62 + 0.22 * Math.sin(t * 4.2);
      arrowRimMat.opacity = 0.78 + 0.16 * Math.sin(t * 4.2);
      rotFlowTex.offset.x = -(t * 0.92) % 1;
      rotCoreMat.emissiveIntensity = 0.68 + 0.22 * Math.sin(t * 4.2);
      rotRimMat.opacity = 0.80 + 0.16 * Math.sin(t * 4.2);
      const wave = Math.sin(t * 3.4);
      const liftPulse = 0.016 * (0.5 + 0.5 * Math.sin(t * 3.4 - 0.6));
      for (const h of hintItems) {
        if (h.kind === 'orbit') {
          h.sub.rotation.z = (h.ccw ? 1 : -1) * (t * 0.48);
        } else {
          h.group.position.copy(h.basePos).addScaledVector(h.nV, liftPulse);
          if (h.kind === 'line' && h.moveDirLocal) {
            h.sub.position.copy(h.baseSubPos).addScaledVector(h.moveDirLocal, wave * 0.065);
          } else if (h.kind === 'arc') {
            h.sub.rotation.z = (h.ccw ? 1 : -1) * wave * 0.085;
          }
        }
        if (h.badge) {
          const pulse = h.badge.userData.label === '1' ? 1 + 0.045 * Math.sin(t * 5.2) : 1;
          h.badge.scale.setScalar(0.52 * pop * pulse);
          h.badge.position.copy(h.badge.userData.basePos).addScaledVector(h.badge.userData.nV, liftPulse * 1.4);
        }
      }
      busy = true;
    }

    renderer.render(scene, camera);
    if (busy || anim || queue.length) invalidate();
  }

  build(puzzle(3), false);
  const ro = new ResizeObserver(resize);
  ro.observe(canvas);
  resize();

  /** Show a puzzle of another size. Anything still animating is finished first. */
  function setPuzzle(puz) {
    if (puz === P) return;
    flush(); drag = null; hoveredHit = null; hoverSlice = null; lastHoverPt = null;
    setHint(null);
    build(puz, true);
    invalidate();
  }

  return {
    enqueue, flush, setState, whenIdle, nudge, previewMove, resetCamera, flipCamera, spin, burst, resize, setPuzzle, setHint,
    setFinish: applyFinish,
    setScheme(perm) { scheme = Array.isArray(perm) && perm.length === 6 ? [...perm] : null; if (shownF && shownMask) paint(shownF, shownMask); invalidate(); },
    get finish() { return currentFinish; },
    setExplode(v) { explodeTarget = clamp(Number(v) || 0, 0, 1); invalidate(); },
    get explode() { return explodeTarget; },
    setAutoOrbit(on) { autoOrbit = !!on; invalidate(); },
    get autoOrbit() { return autoOrbit; },
    setTheme(dark) {
      shadowMat.opacity = dark ? 0.72 : 0.42;
      ringMat.opacity = dark ? 0.55 : 0.28;
      moteMat.opacity = dark ? 0.48 : 0.28;
      moteMat.color.setHex(dark ? 0x89a4ff : 0x4560e8);
      invalidate();
    },
    get hintMove() { return hintMove; },
    get hintBadge() { return hintBadge; },
    get hoverSlice() { return hoverSlice ? { axis: hoverSlice.axis, layer: hoverSlice.layer, facelet: hoverSlice.facelet } : null; },
    get size() { return N; },
    setMode(m) { mode = m; if (m !== 'turn') hoverSlice = null; invalidate(); },
    setShadow(opacity) { shadowMat.opacity = opacity; invalidate(); },
    get busy() { return !!anim || queue.length > 0; },
    get dragging() { return !!drag && drag.type === 'turn'; },
    render() { placeCamera(); renderer.render(scene, camera); },
    debug: { T, renderer, scene, camera, key, orbit, pivot, get turnName() { return P.turnName; }, toScreen, mats: [bodyMat, blankMat, dimMat, ...tileMats], bodyMat, tileMats },
  };
}
