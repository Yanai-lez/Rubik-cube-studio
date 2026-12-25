// guide.js — interactive step-by-step cube tutorials for Beginner (Daisy), CFOP, and Roux.
// Every lesson computes a real, legal 3x3 starting state from cube.js, optional visual focus mask,
// animated walkthrough moves, and a live goal predicate so learners can practise by hand on the 3D cube.

import { FACELETS, solvedState, apply, applyAll, parseAlg, invert, isSolved, equal, CORNER_FACELETS, EDGE_FACELETS } from './cube.js';

const YELLOW_UP = applyAll(solvedState(), ['z2']); // D = white (0), U = yellow (3), F = green (2), R = orange (4), L = red (1), B = blue (5)
const AUF = ['', 'U', "U'", 'U2'];

// ---------- mask helpers (1 = dimmed, 0 = highlighted) ----------
const allLit = () => new Uint8Array(54);
const maskOnly = (predicate) => {
  const m = new Uint8Array(54).fill(1);
  FACELETS.forEach((fl, i) => { if (predicate(fl, i)) m[i] = 0; });
  return m;
};
const isCentre = (fl) => (Math.abs(fl.p[0]) + Math.abs(fl.p[1]) + Math.abs(fl.p[2])) === 1;
const isEdge = (fl) => (Math.abs(fl.p[0]) + Math.abs(fl.p[1]) + Math.abs(fl.p[2])) === 2;
const isCorner = (fl) => (Math.abs(fl.p[0]) + Math.abs(fl.p[1]) + Math.abs(fl.p[2])) === 3;

/** Highlight centres + every cubie containing any sticker matching `piecePred(colors, facelets)`. */
function maskByPieces(f, { keepCentres = true, keepEdges = null, keepCorners = null, keepFacelets = null } = {}) {
  const m = new Uint8Array(54).fill(1);
  if (keepCentres) for (let k = 0; k < 6; k++) m[k * 9 + 4] = 0;
  if (keepFacelets) for (const i of keepFacelets) m[i] = 0;
  if (keepEdges) {
    for (const pair of EDGE_FACELETS) {
      const cols = [f[pair[0]], f[pair[1]]];
      if (keepEdges(cols, pair)) { m[pair[0]] = 0; m[pair[1]] = 0; }
    }
  }
  if (keepCorners) {
    for (const tri of CORNER_FACELETS) {
      const cols = [f[tri[0]], f[tri[1]], f[tri[2]]];
      if (keepCorners(cols, tri)) { m[tri[0]] = 0; m[tri[1]] = 0; m[tri[2]] = 0; }
    }
  }
  return m;
}

// ---------- reusable cubing goal predicates (orientation-aware through centres) ----------
const bottomCrossSolved = (f) => {
  const d = f[31];
  if (![28, 30, 32, 34].every((i) => f[i] === d)) return false;
  return [1, 2, 4, 5].every((s) => f[s * 9 + 7] === f[s * 9 + 4]);
};
const firstLayerSolved = (f) => {
  const d = f[31];
  for (let i = 27; i < 36; i++) if (f[i] !== d) return false;
  return [1, 2, 4, 5].every((s) => [6, 7, 8].every((k) => f[s * 9 + k] === f[s * 9 + 4]));
};
const f2lSolved = (f) => {
  const d = f[31];
  for (let i = 27; i < 36; i++) if (f[i] !== d) return false;
  return [1, 2, 4, 5].every((s) => [3, 4, 5, 6, 7, 8].every((k) => f[s * 9 + k] === f[s * 9 + 4]));
};
const topCrossSolved = (f) => f2lSolved(f) && [1, 3, 5, 7].every((i) => f[i] === f[4]);
const topEdgesMatched = (f) => topCrossSolved(f) && [1, 2, 4, 5].every((s) => f[s * 9 + 1] === f[s * 9 + 4]);
const topFaceOriented = (f) => f2lSolved(f) && [0, 1, 2, 3, 5, 6, 7, 8].every((i) => f[i] === f[4]);
const topCornersPositioned = (f) => {
  if (!topEdgesMatched(f)) return false;
  // Each of the 4 top corners (indices 0..3) must hold the 3 centre colours of the 3 faces it touches
  return [0, 1, 2, 3].every((ci) => {
    const facelets = CORNER_FACELETS[ci];
    const have = new Set(facelets.map((fi) => f[fi]));
    const want = new Set(facelets.map((fi) => f[((fi / 9) | 0) * 9 + 4]));
    return have.size === 3 && [...want].every((c) => have.has(c));
  });
};
const isDaisy = (f) => {
  // Yellow centre on U (3) surrounded by 4 white edge petals (0) on U1, U3, U5, U7
  return f[4] === 3 && [1, 3, 5, 7].every((i) => f[i] === 0);
};
const leftBlockSolved = (f) => {
  // Roux 1x2x3 block on L: L middle+bottom rows (39..44), D left column (27,30,33), F left mid+bot (21,24), B right mid+bot (50,53)
  const l = f[40], d = f[31], fr = f[22], bk = f[49];
  return [39, 40, 41, 42, 43, 44].every((i) => f[i] === l)
    && [27, 30, 33].every((i) => f[i] === d)
    && [21, 24].every((i) => f[i] === fr)
    && [50, 53].every((i) => f[i] === bk);
};
const bothBlocksSolved = (f) => {
  if (!leftBlockSolved(f)) return false;
  const r = f[13], d = f[31], fr = f[22], bk = f[49];
  return [12, 13, 14, 15, 16, 17].every((i) => f[i] === r)
    && [29, 32, 35].every((i) => f[i] === d)
    && [23, 26].every((i) => f[i] === fr)
    && [48, 51].every((i) => f[i] === bk);
};
const cmllSolved = (f) => {
  if (!bothBlocksSolved(f)) return false;
  return AUF.some((a) => {
    const g = a ? apply(f, a) : f;
    return [0, 2, 6, 8].every((i) => g[i] === g[4])
      && [9, 11].every((i) => g[i] === g[13])
      && [18, 20].every((i) => g[i] === g[22])
      && [36, 38].every((i) => g[i] === g[40])
      && [45, 47].every((i) => g[i] === g[49]);
  });
};

// Base Daisy state: Yellow on U, White on D, all 4 white edges lifted cleanly onto U
const DAISY_BASE = applyAll(YELLOW_UP, ['F2', 'R2', 'B2', 'L2']);

// ---------- Guided method definitions ----------
export const GUIDE_METHODS = [
  {
    id: 'beginner',
    label: 'Beginner',
    badge: 'Daisy method',
    summary: 'The easiest way to solve your very first Rubik\u2019s cube. Build a Daisy, flip it into a White Cross, finish two layers, then solve the Yellow top step by step.',
    steps: [
      {
        id: 'beg-anatomy',
        short: 'Cube anatomy',
        title: 'Meet the Cube: Centres, Edges & Corners',
        goalText: 'Tap the piece filters below to inspect Centres, Edges, and Corners, then run the 4-move Right Trigger.',
        why: 'A Rubik\u2019s cube is made of 3 piece types that can never trade places. The 6 centre caps are bolted to the core, so they permanently define each face\u2019s colour (White is always opposite Yellow, Green opposite Blue, Red opposite Orange).',
        tip: 'Use the piece buttons below to light up each group on the 3D cube, then press Play to see how the Right Trigger (R U R\u2019 U\u2019) moves edges and corners while centres stay fixed.',
        anatomy: true,
        variants: [
          { label: 'Right Trigger', alg: "R U R' U'", base: solvedState() },
          { label: 'Left Trigger', alg: "L' U' L U", base: solvedState() },
        ],
        makeMask: () => allLit(),
        check: (f, target) => equal(f, target),
      },
      {
        id: 'beg-daisy',
        short: 'The Daisy',
        title: 'Build the White Daisy on Yellow',
        goalText: 'Surround the Yellow centre on top with 4 White edge petals (ignore corners and side colours).',
        why: 'Building the Daisy first lets you collect all 4 White edges without worrying about matching side colours yet. Hold the Yellow centre on top and bring every White edge sticker up around it.',
        tip: 'If a White edge sits in the middle layer, turn that side up into an open top spot (turn U first if another White petal is blocking the slot). If it is flipped in front, push it to the middle with F, clear the top with U, and lift it up.',
        variants: [
          { label: 'Side edges', alg: "R U L'", base: DAISY_BASE },
          { label: 'Flipped front edge', alg: "F U' R", base: DAISY_BASE },
          { label: 'Bottom edge lift', alg: "U' F2 R", base: DAISY_BASE },
        ],
        makeMask: (f) => maskByPieces(f, {
          keepCentres: false,
          keepFacelets: [4], // yellow centre
          keepEdges: (cols) => cols.includes(0), // all 4 white edges
        }),
        check: isDaisy,
      },
      {
        id: 'beg-cross',
        short: 'White Cross',
        title: 'Match Centres & Flip into the White Cross',
        goalText: 'Line each White petal\u2019s side colour up with its matching side centre, then turn that face 180\u00b0 (twice) to the bottom.',
        why: 'A true White Cross isn\u2019t just 4 White stickers on the bottom—each edge\u2019s side colour must ALSO match its side centre. Starting from the Daisy makes this effortless.',
        tip: 'Pick one White petal on top, spin U until its side sticker matches the centre directly below it, then do a half turn (F2, R2, B2, or L2) to send it home to the White centre on the bottom.',
        variants: [
          { label: 'All 4 petals', alg: "U R2 U' F2 U' B2 U L2", base: YELLOW_UP },
          { label: 'Last 2 petals', alg: "U R2 U' F2", base: YELLOW_UP },
        ],
        makeMask: (f) => maskByPieces(f, {
          keepCentres: true,
          keepEdges: (cols) => cols.includes(0),
        }),
        check: bottomCrossSolved,
      },
      {
        id: 'beg-corners',
        short: 'White Corners',
        title: 'Finish Layer 1 with White Corners',
        goalText: 'Drop every White corner into the bottom layer so the White face and bottom ring match their centres.',
        why: 'Once the White Cross is on the bottom, only 4 White corners remain. Put a White corner in the top layer directly above its matching two side centres, then repeat the Right Trigger (R U R\u2019 U\u2019) until it clicks in.',
        tip: 'Count your triggers: 1 trigger if White faces right, 3 triggers if White faces straight up, or 5 triggers if White faces you (or use U R U\u2019 R\u2019 for a 1-shot front insert!).',
        variants: [
          { label: 'White facing right (1\u00d7)', alg: "R U R' U'", base: YELLOW_UP },
          { label: 'White facing up (3\u00d7)', alg: "R U R' U' R U R' U' R U R' U'", base: YELLOW_UP },
          { label: 'Front insert shortcut', alg: "U R U' R'", base: YELLOW_UP },
        ],
        makeMask: (f) => maskByPieces(f, {
          keepCentres: true,
          keepEdges: (cols) => cols.includes(0),
          keepCorners: (cols) => cols.includes(0),
        }),
        check: firstLayerSolved,
      },
      {
        id: 'beg-middle',
        short: 'Middle Layer',
        title: 'Insert the Middle Layer Edges (Layer 2)',
        goalText: 'Move edges without Yellow from the top layer into their left or right middle-layer slots.',
        why: 'With Layer 1 solved on the bottom, look for a top edge with NO Yellow. Spin U until its front sticker matches the front centre (forming an upside-down T), then check whether its top colour goes to the right or left centre.',
        tip: 'Memory trick: push the edge AWAY from its target side first, pull the corner out with a 4-move trigger, then re-insert the pair together from the adjacent face.',
        variants: [
          { label: 'Insert Right', alg: "U R U' R' U' F' U F", base: YELLOW_UP },
          { label: 'Insert Left', alg: "U' L' U L U F U' F'", base: YELLOW_UP },
        ],
        makeMask: (f) => maskByPieces(f, {
          keepCentres: true,
          keepEdges: (cols) => !cols.includes(3),
          keepCorners: (cols) => cols.includes(0),
        }),
        check: f2lSolved,
      },
      {
        id: 'beg-ycross',
        short: 'Yellow Cross',
        title: 'Build the Yellow Cross on Top',
        goalText: 'Flip top edges until all 4 Yellow edge stickers face up (forming a Yellow Cross).',
        why: 'Only 4 patterns can ever appear on the top edges: a Dot (0 edges), an L-Hook (hold at 9 o\u2019clock: back & left), a Horizontal Bar, or a finished Cross. One 6-move algorithm advances you through every shape.',
        tip: 'Learn the rhythm: F, then the Right Trigger (R U R\u2019 U\u2019), then undo F\u2019. Hold a Horizontal Bar left-to-right, or hold an L-Hook at the top-left (9 o\u2019clock).',
        variants: [
          { label: 'Horizontal Bar (1\u00d7)', alg: "F R U R' U' F'", base: YELLOW_UP },
          { label: '9 o\u2019clock Hook', alg: "F U R U' R' F'", base: YELLOW_UP },
          { label: 'Centre Dot (2 steps)', alg: "F R U R' U' F' U2 F U R U' R' F'", base: YELLOW_UP },
        ],
        makeMask: (f) => maskByPieces(f, {
          keepCentres: true,
          keepEdges: () => true,
          keepCorners: (cols) => cols.includes(0),
        }),
        check: topCrossSolved,
      },
      {
        id: 'beg-yedges',
        short: 'Yellow Edges',
        title: 'Match Yellow Cross Edges to Side Centres',
        goalText: 'Line up all 4 Yellow Cross edges so every side colour matches its centre.',
        why: 'Spin U until at least two top edges match their side centres. Hold one matching edge at the BACK and the other on the RIGHT, then run Sune (R U R\u2019 U R U2 R\u2019) plus U to swap the front and left edges.',
        tip: 'Notice Sune only uses R and U turns—it preserves your Yellow Cross and first two layers while cycling the top edges into order.',
        variants: [
          { label: 'Swap Front & Left', alg: "R U R' U R U2 R' U", base: YELLOW_UP },
        ],
        makeMask: (f) => maskByPieces(f, {
          keepCentres: true,
          keepEdges: () => true,
          keepCorners: (cols) => cols.includes(0),
        }),
        check: topEdgesMatched,
      },
      {
        id: 'beg-ycorners-pos',
        short: 'Place Corners',
        title: 'Move Yellow Corners to Their Home Spots',
        goalText: 'Cycle the top corners until every corner sits between its 3 matching centre colours (orientation comes last!).',
        why: 'Check each top corner: does it contain the 3 colours of the 3 centres next to it? Hold one already-correct corner at Front-Right, and run Niklas (U R U\u2019 L\u2019 U R\u2019 U\u2019 L) to cycle the other three.',
        tip: 'If NO corner is in the right spot yet, run the sequence once from any side—one corner will land in the right spot, then put that corner at Front-Right and repeat.',
        variants: [
          { label: 'Cycle 3 corners', alg: "U R U' L' U R' U' L", base: YELLOW_UP },
        ],
        makeMask: () => allLit(),
        check: topCornersPositioned,
      },
      {
        id: 'beg-ycorners-twist',
        short: 'Final Twist!',
        title: 'Twist Yellow Corners & Solve the Cube',
        goalText: 'Flip Yellow to the bottom and repeat (R U R\u2019 U\u2019) on each twisted corner, turning ONLY D between corners!',
        why: 'Because every corner is already in the right spot, repeating the Right Trigger twists the Front-Right bottom corner in place. The upper layers look messy midway—keep going and they magically snap back solved!',
        tip: 'Golden rule: ALWAYS finish the 4th move (U\u2019) of each trigger, and NEVER rotate the whole cube between corners—turn ONLY the bottom face (D) to bring the next unsolved corner to Front-Right.',
        variants: [
          { label: '2 twisted corners', alg: "R U R' U' R U R' U' D R U R' U' R U R' U' R U R' U' R U R' U' D'", base: solvedState() },
        ],
        makeMask: () => allLit(),
        check: isSolved,
      },
    ],
  },
  {
    id: 'cfop',
    label: 'CFOP',
    badge: 'Sub-30s speed',
    summary: 'The world-record speedcubing method: Direct Cross on bottom, First Two Layers in pairs (F2L), Orient Last Layer (OLL), and Permute Last Layer (PLL).',
    steps: [
      {
        id: 'cfop-cross',
        short: 'Direct Cross',
        title: 'Stage 1 · Build the Cross Directly on Bottom',
        goalText: 'Solve all 4 White cross edges directly on D in 5 moves—skipping the Daisy completely.',
        why: 'Instead of lifting edges to Yellow and flipping them down, speedcubers insert edges directly onto the bottom while maintaining the clockwise colour ring (Green \u2192 Orange \u2192 Blue \u2192 Red when White is down), then align all 4 with one D turn.',
        tip: 'Plan all 4 cross pieces before your first turn—almost every cross takes 8 moves or fewer.',
        variants: [
          { label: '5-move Cross', alg: "R' F R D' L", base: YELLOW_UP },
          { label: 'Offset & align D', alg: "F' L' R D", base: YELLOW_UP },
        ],
        makeMask: (f) => maskByPieces(f, {
          keepCentres: true,
          keepEdges: (cols) => cols.includes(0),
        }),
        check: bottomCrossSolved,
      },
      {
        id: 'cfop-f2l',
        short: 'F2L Pairing',
        title: 'Stage 2 · Pair Corner & Edge Together (F2L)',
        goalText: 'Form a matching White corner + middle edge pair on top and drop both into the Front-Right slot at once.',
        why: 'F2L cuts your move count nearly in half compared to solving White corners and Middle edges separately. Learn 3 core triggers—no memorising 41 cases needed to start!',
        tip: 'Look at the two top stickers of the corner and edge: if they are DIFFERENT colours, they pair up cleanly in 3 moves; if they are the SAME colour, hide the corner in the bottom while moving the edge beside it.',
        variants: [
          { label: '3-move insert', alg: "U R U' R'", base: YELLOW_UP },
          { label: 'Pair & insert', alg: "U' F' U F U2 R U R'", base: YELLOW_UP },
          { label: 'Split & pair', alg: "R U R' U' R U R'", base: YELLOW_UP },
        ],
        makeMask: (f) => maskByPieces(f, {
          keepCentres: true,
          keepEdges: (cols) => !cols.includes(3),
          keepCorners: (cols) => cols.includes(0),
        }),
        check: f2lSolved,
      },
      {
        id: 'cfop-oll',
        short: 'OLL',
        title: 'Stage 3 · Orient the Entire Yellow Face (OLL)',
        goalText: 'Turn all 9 top stickers Yellow in one smooth algorithm.',
        why: 'Start with 2-Look OLL (10 easy algorithms: make the Yellow Cross, then use one of 7 corner cases like Sune), and gradually upgrade to full 57-case 1-Look OLL in the Learn tab.',
        tip: 'Sune (R U R\u2019 U R U2 R\u2019) is the single most useful algorithm in speedcubing—look for one Yellow corner sticker at Front-Left with a Yellow sticker facing you at Front-Right.',
        variants: [
          { label: 'Sune (OLL 27)', alg: "R U R' U R U2 R'", base: YELLOW_UP },
          { label: 'Antisune (OLL 26)', alg: "R U2 R' U' R U' R'", base: YELLOW_UP },
          { label: 'T-Shape (OLL 45)', alg: "F R U R' U' F'", base: YELLOW_UP },
        ],
        makeMask: (f) => maskByPieces(f, {
          keepCentres: true,
          keepEdges: (cols) => !cols.includes(3),
          keepCorners: (cols) => cols.includes(0),
          keepFacelets: [0, 1, 2, 3, 4, 5, 6, 7, 8],
        }),
        check: topFaceOriented,
      },
      {
        id: 'cfop-pll',
        short: 'PLL',
        title: 'Stage 4 · Permute Last Layer to Finish (PLL)',
        goalText: 'Solve the final top-layer pieces in one algorithm without disturbing the Yellow face.',
        why: 'With Yellow solid on top, only 21 PLL cases exist (or just 6 for 2-Look PLL). Spot "headlights" (two matching side corner stickers on one face) to recognise cases instantly.',
        tip: 'T-Perm swaps the two right corners and the left/right edges—hold headlights on the Left! Ua-Perm cycles 3 edges while keeping your solved bar at the Back.',
        variants: [
          { label: 'T-Perm', alg: "R U R' U' R' F R2 U' R' U' R U R' F'", base: YELLOW_UP },
          { label: 'Ua-Perm (3-edge)', alg: "R U' R U R U R U' R' U' R2", base: YELLOW_UP },
          { label: 'H-Perm (M-slices)', alg: "M2 U M2 U2 M2 U M2", base: YELLOW_UP },
        ],
        makeMask: () => allLit(),
        check: (f) => AUF.some((a) => isSolved(a ? apply(f, a) : f)),
      },
    ],
  },
  {
    id: 'roux',
    label: 'Roux',
    badge: 'Block building',
    summary: 'An ultra-efficient block-building method with almost no cube rotations and low move counts: First Block, Second Block, CMLL corners, and pure M+U Last Six Edges.',
    steps: [
      {
        id: 'roux-fb',
        short: 'First Block',
        title: 'Stage 1 · Build the Left 1\u00d72\u00d73 Block',
        goalText: 'Assemble a complete 1\u00d72\u00d73 block on the Left face (DL edge + front-left & back-left pairs).',
        why: 'Roux skips the cross! Building a 1\u00d72\u00d73 block on the Left face gives you complete freedom to turn R, U, M, and F without breaking anything you already solved.',
        tip: 'Start by placing the bottom-left edge (DL) attached to the Left centre, then pair and drop the front-left and back-left corner-edge blocks beside it.',
        variants: [
          { label: 'Front-Left pair', alg: "U' L' U L", base: YELLOW_UP },
          { label: 'Back-Left pair', alg: "U L U' L'", base: YELLOW_UP },
          { label: 'Left edge + pair', alg: "F U' F' U' L' U L", base: YELLOW_UP },
        ],
        makeMask: (f) => maskByPieces(f, {
          keepCentres: true,
          keepFacelets: [27, 30, 33, 39, 40, 41, 42, 43, 44, 21, 24, 50, 53],
          keepEdges: (cols) => cols.includes(1) && (cols.includes(0) || cols.includes(2) || cols.includes(5)),
          keepCorners: (cols) => cols.includes(1) && cols.includes(0),
        }),
        check: leftBlockSolved,
      },
      {
        id: 'roux-sb',
        short: 'Second Block',
        title: 'Stage 2 · Build the Right 1\u00d72\u00d73 Block',
        goalText: 'Complete the mirror 1\u00d72\u00d73 block on the Right using only R, r, U, and M moves.',
        why: 'Because the Left block never moves during R, r, U, and M turns, you can build the entire Right block fast and rotationless—leaving just the U layer and M slice!',
        tip: 'Place the bottom-right edge (DR) first with an M/r move, then insert the front-right and back-right F2L-style pairs smoothly.',
        variants: [
          { label: 'Front-Right block', alg: "U R U' R'", base: YELLOW_UP },
          { label: 'Wide-r pair setup', alg: "r U R' U' M", base: YELLOW_UP },
        ],
        makeMask: (f) => maskByPieces(f, {
          keepCentres: true,
          keepEdges: (cols) => !cols.includes(3) && !(cols.includes(0) && (cols.includes(2) || cols.includes(5))),
          keepCorners: (cols) => cols.includes(0),
        }),
        check: bothBlocksSolved,
      },
      {
        id: 'roux-cmll',
        short: 'CMLL Corners',
        title: 'Stage 3 · Solve All 4 Top Corners (CMLL)',
        goalText: 'Orient and permute the 4 top corners in one step—ignore what happens to the middle M-slice!',
        why: 'Since you haven\u2019t solved the M-slice edges yet, CMLL algorithms can freely scramble the middle slice—making them shorter and faster than CFOP last-layer algorithms.',
        tip: 'As a beginner to Roux, do CMLL in 2 easy looks: orient corners with Sune (R U R\u2019 U R U2 R\u2019), then swap adjacent corners with T-Perm (or opposite corners with Y-Perm).',
        variants: [
          { label: 'Sune corner orient', alg: "R U R' U R U2 R'", base: YELLOW_UP },
          { label: 'Adjacent swap (T-Perm)', alg: "R U R' U' R' F R2 U' R' U' R U R' F'", base: YELLOW_UP },
        ],
        makeMask: (f) => maskByPieces(f, {
          keepCentres: true,
          keepCorners: () => true,
          keepEdges: (cols) => !cols.includes(3) && !(cols.includes(0) && (cols.includes(2) || cols.includes(5))),
        }),
        check: cmllSolved,
      },
      {
        id: 'roux-lse',
        short: 'Last 6 Edges',
        title: 'Stage 4 · Last Six Edges (Pure M & U!)',
        goalText: 'Solve the final 6 edges using ONLY M-slice and U turns—the signature Roux speed finish.',
        why: 'With both 1\u00d72\u00d73 blocks and all 4 top corners solved, the entire remainder of the cube is solved in the 2-gen <M, U> group: orient the 6 edges (EO), insert UL & UR edges, then cycle the final 4 M-slice edges!',
        tip: 'Keep your thumbs ready for M\u2019 and U flicks: the classic 4-flip trigger (M\u2019 U M\u2019) orients 4 bad edges at once, and M2 U2 M2 finishes the final M-slice!',
        variants: [
          { label: '4-edge flip + finish', alg: "M' U M' U2 M' U M'", base: YELLOW_UP },
          { label: 'M-slice 4c cycle', alg: "M2 U M2 U2 M2 U M2", base: YELLOW_UP },
          { label: 'UL/UR + 4c finish', alg: "U2 M2 U M2 U2 M2 U' M2", base: YELLOW_UP },
        ],
        makeMask: () => allLit(),
        check: (f) => AUF.some((a) => isSolved(a ? apply(f, a) : f)),
      },
    ],
  },
];

export const GUIDE_METHOD_MAP = new Map(GUIDE_METHODS.map((m) => [m.id, m]));

/** Compute the live 3D starting position, focus mask, moves, and target for a guide step + variant. */
export function setupGuideStep(step, { variantIndex = 0, focus = true, anatomyPart = 'all', P = null } = {}) {
  const v = step.variants[Math.min(variantIndex, step.variants.length - 1)] || step.variants[0];
  if (P && P.tower) {
    // Special puzzles (tower/Pyramorphix/Pyraminx): invert the sequence from
    // solved on the real model, so the guided moves reach the step goal.
    const moves = P.parseAlg(v.alg).moves;
    const f = P.applyAll(P.solvedState(), P.invert(moves));
    return { f, mask: new Uint8Array(P.stateSize || P.SIZE), moves, target: P.solvedState(), variant: v };
  }
  const moves = parseAlg(v.alg).moves;
  const base = v.base || YELLOW_UP;
  let f, target;
  if (step.anatomy) {
    f = Uint8Array.from(base);
    target = applyAll(f, moves);
  } else {
    f = applyAll(base, invert(moves));
    target = applyAll(f, moves);
  }
  let mask = allLit();
  if (step.anatomy) {
    if (anatomyPart === 'centres') mask = maskOnly((fl) => isCentre(fl));
    else if (anatomyPart === 'edges') mask = maskOnly((fl) => isEdge(fl));
    else if (anatomyPart === 'corners') mask = maskOnly((fl) => isCorner(fl));
  } else if (focus && step.makeMask) {
    mask = step.makeMask(f);
  }
  return { f, mask, moves, target, variant: v };
}

export function guideStepReached(step, f, target, P = null) {
  return step.check ? step.check(f, target, P) : equal(f, target);
}
