/**
 * forks.js - when the move choices show and in what order (pure; P-054).
 */

/** Practice and coach show the choices until the learner folds them; assess never. `open` = the learner's own toggle, or null. */
export function forkShown(mode, open = null) {
  if (mode === 'assess') return false;
  return open ?? true;
}

/**
 * The order in practice and coach. Authors write the right move first, so
 * with the choices always on screen "tap the first" would win: the right move takes a seeded
 * place that shifts by one at each step. Stable across renders and reloads.
 */
export function moveOrder(choices, seed, k) {
  const list = [...choices];
  const at = list.findIndex((c) => c?.correct === true);
  if (at < 0 || list.length < 2) return list;
  let h = 0;
  for (const ch of String(seed)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const [right] = list.splice(at, 1);
  list.splice((h + k) % (list.length + 1), 0, right);
  return list;
}
