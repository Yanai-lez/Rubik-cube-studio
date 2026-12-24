// scheme.js — the user's own colour scheme for the tower and Pyramorphix.
// Their physical puzzles may be mirrored against the model's standard scheme
// (Yanai's Pyramorphix: blue front / green left, standard is green / blue).
// Painting is accepted in any scheme and the model recolours internally, so
// without this map the colours visibly swapped when a painting was committed.
// A scheme maps internal standard colour -> the user's painted colour.

/** Painted colours through a scheme map (standard -> user's own), blanks untouched. */
export const throughScheme = (f, scheme) =>
  (scheme ? Uint8Array.from(f, (c) => (c < 6 ? scheme[c] : c)) : Uint8Array.from(f));

const NORMALS = [[0, 1, 0], [1, 0, 0], [0, 0, 1], [0, -1, 0], [-1, 0, 0], [0, 0, -1]]; // URFDLB
/**
 * Internal colour a tower tile must show in an encoded state. In box shape it
 * comes from the very facelet the net draws for that slot, so the 3D view can
 * never disagree with the net (live bug: net solved, 3D front second row
 * orange). Out of shape there is no net, so the piece's own sticker colour.
 */
export function towerTileColour(P, pc, sticker, facelets) {
  if (!facelets) return sticker.color;
  const n = [0, 1, 2].map((i) => sticker.n[0] * pc.o[0][i] + sticker.n[1] * pc.o[1][i] + sticker.n[2] * pc.o[2][i]);
  const face = NORMALS.findIndex((m) => m[0] === n[0] && m[1] === n[1] && m[2] === n[2]);
  const slot = face < 0 ? -1 : P.faceletAtView(pc.p.map((v) => v / 2), face);
  return slot >= 0 && facelets[slot] <= 5 ? facelets[slot] : sticker.color;
}

const validScheme = (sch) =>
  Array.isArray(sch) && sch.length === 6 && sch.every((c) => Number.isInteger(c) && c >= 0 && c < 6)
  && new Set(sch).size === 6 ? [...sch] : null;

/** Every face one colour (and a real colour) in these facelets. */
export function uniformFacelets(P, f) {
  if (!f || f.length !== P.SIZE) return false;
  return P.FACE_START.every((start, face) => {
    const n = P.FACE_SHAPE[face].rows * P.FACE_SHAPE[face].cols;
    return f[start] <= 5 && [...f.slice(start, start + n)].every((c) => c === f[start]);
  });
}

/**
 * Solved as the user sees it: the model says solved AND the facelets drawn
 * through the user's scheme are uniform. Status text uses this, so it can
 * never say Solved over a shifted row.
 */
export function displayedSolved(P, state, scheme) {
  if (!P.isSolved(state)) return false;
  const f = P.facelets(state);
  return !!f && uniformFacelets(P, throughScheme(f, validScheme(scheme)));
}

/**
 * Validate/migrate a persisted tower/Pyramorphix state + scheme pair.
 * Old shapes: 40/16 painted facelets (pre-piece-model saves), a state whose
 * scheme no longer matches it, garbage bytes. Anything inconsistent is
 * repaired to solved in the user's scheme instead of loading as a state
 * that claims solved while its net/3D shows a shifted row.
 * Returns { state, scheme, repaired }.
 */
export function repairPersisted(P, saved, scheme) {
  const sch = validScheme(scheme);
  const reset = () => ({ state: P.solvedState(), scheme: sch, repaired: true });
  if (!Array.isArray(saved)) return { state: P.solvedState(), scheme: sch, repaired: false };
  if (saved.length === P.SIZE) { // old save: painted facelets, not a piece state
    if (!saved.every((c) => Number.isInteger(c) && c >= 0 && c <= 5)) return reset();
    const f = Uint8Array.from(saved);
    const state = P.fromFacelets(f);
    if (!state) return reset();
    return { state, scheme: schemeOf(P, f, state) || sch, repaired: true };
  }
  if (saved.length !== (P.stateSize || P.SIZE)
    || !saved.every((c) => Number.isInteger(c) && c >= 0 && c <= 255)) return reset();
  const state = Uint8Array.from(saved);
  if (!P.validate(state).ok) return reset();
  // Tower orientation bytes must name a real orientation; decode() would
  // otherwise silently substitute identity and draw a different puzzle.
  if (P.ORIENTS && state.some((_, i) => i % 4 === 3 && state[i] >= P.ORIENTS.length)) return reset();
  const f = P.facelets(state);
  if (!P.tetra && P.isInShape(state) && !f) return reset(); // in shape but stickers face inward: unreachable (Morphix dual shape legitimately has no facelets)
  const uniform = !!f && uniformFacelets(P, throughScheme(f, sch));
  if (P.isSolved(state) !== uniform && (P.isSolved(state) || f)) return reset();
  // Pyramorphix validate() accepts any well-formed piece bytes, including
  // unreachable twists that load out of shape with no solution. A real
  // position always solves; anything else is a corrupt save.
  if (P.tetra && !P.solve(state)) return reset();
  return { state, scheme: sch, repaired: false };
}

/**
 * Move history that agrees with a loaded state, so the turn counter, the
 * net and the out-of-shape label all describe the same position. A saved
 * history is kept only if replaying it from solved lands exactly on the
 * state. Legacy saves have no history (the counter read 0 over a shifted
 * Pyramorphix), so synthesise one from the solver: the inverse solution
 * reaches the state from solved, and undo walks it back.
 */
export function historyForState(P, state, savedHistory) {
  const replay = (names) => {
    try { return P.applyAll(P.solvedState(), names); } catch (_) { return null; }
  };
  const same = (a, b) => !!a && !!b && a.length === b.length && a.every((v, i) => v === b[i]);
  if (Array.isArray(savedHistory) && savedHistory.length <= 4000
    && savedHistory.every((n) => typeof n === 'string' && P.MOVES[n])
    && same(replay(savedHistory), state)) return [...savedHistory];
  if (same(state, P.solvedState())) return [];
  if (P.solve && P.invert) {
    const sol = P.solve(state);
    if (sol) {
      const hist = P.invert(sol);
      if (same(replay(hist), state)) return hist;
    }
  }
  return [];
}

/** The scheme that makes a committed state display exactly as painted, or null. */
export function schemeOf(P, draft, state) {
  const back = P.facelets(state);
  if (!back || back.length !== draft.length) return null;
  const perm = [-1, -1, -1, -1, -1, -1];
  for (let i = 0; i < draft.length; i++) {
    if (draft[i] > 5 || back[i] > 5) continue;
    if (perm[back[i]] !== -1 && perm[back[i]] !== draft[i]) return null;
    perm[back[i]] = draft[i];
  }
  // Colours the painting never uses still need a slot, so the map stays a bijection.
  const rest = [0, 1, 2, 3, 4, 5].filter((c) => !perm.includes(c));
  for (let c = 0; c < 6; c++) if (perm[c] === -1) perm[c] = rest.shift();
  return new Set(perm).size === 6 ? perm : null;
}
