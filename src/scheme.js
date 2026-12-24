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
