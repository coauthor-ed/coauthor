/**
 * Adds the `calibrationEvents` store: one append-only row per metacognitive
 * act (a POE guess, a stake on an answer, an `ask` beat, a fork taken, a
 * self-mark, a plan, a module check). Keyed by [profileId, eventKey]
 * (eventKey is unique per row). Rows are never edited or deleted.
 * Written only through core/metacog/calibration.js.
 */
export function migration014(db) {
  const store = db.createObjectStore('calibrationEvents', {
    keyPath: ['profileId', 'eventKey'],
  });
  store.createIndex('by_profile', 'profileId');
  store.createIndex('by_profile_kind', ['profileId', 'kind']);
}
