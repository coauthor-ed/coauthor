/**
 * Which Lamp Trail screen a route shows (pure, so node tests can check it).
 *
 * D56: on the first visit the prologue plays first. It used to play on
 * #/practice/map and end with go('#/practice/map'): the same hash, so the
 * view's screen did not change and the story stayed on screen until a
 * reload. Now the view also re-shows on a hashchange to its own screen
 * (screenOfHash; never a walk), and the prologue ends where the learner was
 * going: the walk when they pressed Start, else the map.
 */

/** The practice screen named by a location hash ('#/practice/<screen>[?k=v]'), or null. */
export function screenOfHash(hash) {
  const m = /^#\/practice(?:\/([^?]*))?(?:\?.*)?$/.exec(String(hash || ''));
  return m ? (m[1] || '') : null;
}

/**
 * The trail screen for route `name`. While the prologue is unseen it comes
 * first on the map; the home card's Start opens it directly
 * (#/practice/prologue?then=run) so it ends on today's walk. A walk opened
 * any other way (Continue, D55) is never held up by the story.
 * `then` is where the prologue ends: the walk or the map, nothing else.
 * @returns {{ name: string, then?: string }}
 */
export function trailScreen(name, { prologueSeen, query = {} }) {
  const MAP = '#/practice/map';
  if (name === 'prologue') return { name, then: query.then === 'run' ? '#/practice/run' : MAP };
  if (name === '' || name === 'map') return prologueSeen ? { name: 'map' } : { name: 'prologue', then: MAP };
  return { name };
}

/** The home card's Start: today's walk, through the prologue on a first visit. */
export const startHref = (prologueSeen) => (prologueSeen ? '#/practice/run' : '#/practice/prologue?then=run');

/** Screens a same-hash navigation must never remount (a walk in progress). */
export const isWalk = (screen) => ['run', 'fog', 'review', 'surprise'].includes(String(screen).split('/')[0]);
