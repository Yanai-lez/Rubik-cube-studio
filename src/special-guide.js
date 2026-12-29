// special-guide.js — Guide + Learn content for the three special puzzles:
// the 2x2x4 tower, the Pyramorphix and the Pyraminx. Every practice case is
// built by inverting its sequence from solved (see guide.js setupGuideStep),
// so the guided moves always reach the step goal on the real puzzle model.
// Sequences were verified against the models: tower half side turns keep the
// box shape, Pyramorphix Sune/Antisune end back in pyramid shape, and the
// Pyraminx sledgehammer cycles three edges and nothing else.

const shapeFirst = (f, target, P) => P.isInShape(f);
const solved = (f, target, P) => P.isSolved(f);

export const SPECIAL_GUIDES = {
  224: {
    id: 'tower-guide', label: '2×2×4 Tower', badge: 'Shape first',
    summary: 'Solve the tower in two parts: first bring it back to its rectangular box shape, then solve the colours inside that shape with layer spins and half side turns.',
    steps: [
      {
        id: 'tower-shape', short: 'Box shape', title: 'Step 1 · Bring Back the Box Shape',
        goalText: 'Turn the sticking-out half back until the tower is a neat 2×2×4 box again.',
        why: 'A quarter turn of a side (R, L, F or B) shape-shifts the tower. While it is out of shape the top and bottom layers lock, exactly like the real puzzle, so shape always comes first.',
        tip: 'Look for the flat square face that sticks out and turn that half back the way it came. The glowing half in Play shows what will move.',
        variants: [{ label: 'Side quarter turn', alg: 'R' }, { label: 'Front quarter turn', alg: 'F' }],
        check: shapeFirst,
      },
      {
        id: 'tower-layers', short: 'Four layers', title: 'Step 2 · The Four Layers: U, 2U, 2D, D',
        goalText: 'Spin each of the four layers once: top U, inner 2U, inner 2D and bottom D.',
        why: 'The tower has four horizontal layers. U and D are the outer layers, 2U and 2D are the two inner layers, and Uw or Dw turns an outer layer together with its inner neighbour.',
        tip: 'On the keyboard, J turns 2U and K turns 2D. Layer spins never break the box shape, so they are always safe.',
        variants: [{ label: 'All four layers', alg: "U 2U' 2D D'" }],
        check: solved,
      },
      {
        id: 'tower-box', short: 'Stay in shape', title: 'Step 3 · Half Side Turns Keep the Box',
        goalText: 'Use half side turns (R2, F2) with layer spins, and finish back in box shape, solved.',
        why: 'Inside the box shape, a half turn of a side (180°) keeps the tower rectangular, while a quarter turn breaks it again. Solving inside the shape means: layer spins plus half side turns only.',
        tip: 'If you need a quarter side turn, do it, fix the shape straight away, and only then keep solving colours.',
        variants: [{ label: 'Half turns + spin', alg: 'R2 U F2' }],
        check: solved,
      },
      {
        id: 'tower-solve', short: 'Solve in stages', title: 'Step 4 · Solve in Stages Inside the Box',
        goalText: 'Practise the R2 U R2 U′ pattern: it swaps pieces while the tower stays a box.',
        why: 'A friendly order inside the shape: solve the two end faces (top and bottom) first, then the inner-layer pairs, then the last outer pieces. Short patterns like R2 U R2 U′ move a few pieces without wrecking the rest.',
        tip: 'Stuck on a real scramble? Open Solve: it restores the shape first, then shows a short solution you can follow move by move.',
        variants: [{ label: 'Box pattern', alg: "R2 U R2 U'" }],
        check: solved,
      },
    ],
  },
  220: {
    id: 'morphix-guide', label: 'Pyramorphix', badge: 'Like a 2×2',
    summary: 'The Pyramorphix is a 2×2 cube in a pyramid costume. Restore the pyramid shape first, then solve it with the same ideas as a 2×2.',
    steps: [
      {
        id: 'morphix-shape', short: 'Pyramid shape', title: 'Step 1 · Bring Back the Pyramid Shape',
        goalText: 'Turn the flat square face back until the puzzle is a pyramid again.',
        why: 'A quarter turn of any half shape-shifts the Pyramorphix, just like your real one. Colours only make sense once it is a pyramid again, so shape always comes first.',
        tip: 'Find the square face and turn that half back. A half turn (180°) of the same half also lands back in pyramid shape.',
        variants: [{ label: 'Quarter turn back', alg: 'R' }, { label: 'Front quarter turn', alg: 'F' }],
        check: shapeFirst,
      },
      {
        id: 'morphix-half', short: 'Half turns', title: 'Step 2 · Half Turns Keep the Pyramid',
        goalText: 'This drill starts from a solved pyramid set up with R2 then U2. Undo it with U2 then R2, and finish solved and in pyramid shape.',
        why: 'Half turns (R2, U2, F2…) never break the pyramid shape, so the setup R2 U2 stays a pyramid with mixed colours. Undoing the last turn first (U2, then R2) brings every piece home.',
        tip: 'On your real Pyramorphix, start solved, do R2 then U2 to set it up, then U2 then R2 to undo. Each face has 4 small triangles; solved means every face is one colour.',
        variants: [{ label: 'Set up R2 U2, undo U2 R2', alg: 'U2 R2' }],
        check: solved,
      },
      {
        id: 'morphix-2x2', short: 'Like a 2×2', title: 'Step 3 · Solve It Like a 2×2: Sune',
        goalText: 'Run Sune (R U R′ U R U2 R′) and finish back in pyramid shape, solved.',
        why: 'Under the pyramid skin this is exactly a 2×2, so 2×2 methods work: build one face, then fix the last layer. Sune is the classic last-layer pattern, and it ends back in pyramid shape.',
        tip: 'Build your first face with half turns where you can, and check the shape after every quarter turn.',
        variants: [{ label: 'Sune', alg: "R U R' U R U2 R'" }],
        check: solved,
      },
      {
        id: 'morphix-last', short: 'Last pieces', title: 'Step 4 · Last Pieces: Antisune',
        goalText: 'Run Antisune (R U2 R′ U′ R U′ R′) to finish the last pieces.',
        why: 'Antisune is Sune in the mirror. Between Sune and Antisune you can twist the last-layer pieces into place, exactly like on a 2×2, and the pyramid shape comes back at the end.',
        tip: 'If the shape breaks mid-pattern, do not panic: finish the whole pattern before judging, it returns to a pyramid by itself.',
        variants: [{ label: 'Antisune', alg: "R U2 R' U' R U' R'" }],
        check: solved,
      },
    ],
  },
  221: {
    id: 'pyraminx-guide', label: 'Pyraminx', badge: 'Tips, centres, edges',
    summary: 'The Pyraminx has only three kinds of pieces: 4 tips, 4 centres and 6 edges. Match the centres, place the edges, and twist the tips last.',
    steps: [
      {
        id: 'pyraminx-tips', short: 'Tips', title: 'Step 1 · The Tips Twist Alone',
        goalText: 'Twist each small tip (u, l, r, b) until it matches the face under it.',
        why: 'Lowercase letters (u, l, r, b) turn only the tiny tip at that corner. Tips never affect anything else, so they are free points at the end of a solve.',
        tip: 'Save the tips for last in a real solve. Here, practise twisting all four back into place.',
        variants: [{ label: 'All four tips', alg: "u l' r b'" }],
        check: solved,
      },
      {
        id: 'pyraminx-centres', short: 'Centres', title: 'Step 2 · Layer Turns and Centres',
        goalText: 'Turn whole corner layers (U, L, R, B) and bring every centre home.',
        why: 'Capital letters turn a whole corner layer, tip and all. The 4 centres only twist in place, so first match each centre to the colour of its face, then the edges have a home to go to.',
        tip: 'Hold one corner pointing up: U turns that top layer, and L, R and B turn the other three corners.',
        variants: [{ label: 'Four layer turns', alg: 'U L R B' }],
        check: solved,
      },
      {
        id: 'pyraminx-edges', short: 'Edges', title: 'Step 3 · Cycle Edges: Sledgehammer',
        goalText: 'Run the sledgehammer (R′ L R L′): it cycles three edges and nothing else.',
        why: 'Only the 6 edges really travel. The sledgehammer cycles three of them while tips and centres stay put, which is the main tool for placing the last edges.',
        tip: 'Watch the three edges move and notice that every centre keeps its colour facing the same way.',
        variants: [{ label: 'Sledgehammer', alg: "R' L R L'" }],
        check: solved,
      },
      {
        id: 'pyraminx-finish', short: 'Finish', title: 'Step 4 · Mirror Sledgehammer and Finish',
        goalText: 'Run the mirror sledgehammer (L R′ L′ R), then the puzzle is solved.',
        why: 'The mirror sledgehammer cycles the same three edges the other way. A full solve is: match centres, place edges with sledgehammers, twist tips last. No position needs more than 11 layer turns.',
        tip: 'Stuck? The Solve tab shows a shortest solution, at most 11 layer turns plus tips.',
        variants: [{ label: 'Mirror sledgehammer', alg: "L R' L' R" }],
        check: solved,
      },
    ],
  },
};

/** Learn drills for a special puzzle: one per guide step, reusing its text. */
export function specialLearnItems(n) {
  const g = SPECIAL_GUIDES[n];
  if (!g) return [];
  return g.steps.map((s) => ({
    id: 'learn-' + s.id, special: true, name: s.short, note: s.goalText,
    alg: s.variants[0].alg, step: s,
  }));
}
