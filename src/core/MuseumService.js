import { CourseSourceManager } from './CourseSourceManager.js';
import { catalogOf, museum, bundleEvents, showMuseum } from './metacog/museum.js';

/**
 * MuseumService - the Museum of Retired Theories for one course bundle
 * (Q-135c S4). A bundle may ship `misconceptions.json` at its root (same shape
 * as the kit's docs/misconceptions-*.json); it is looked up by name once per
 * bundle, like glossary.json (GlossaryService), and a 404 means "no museum".
 *
 *   load(bundleId)              -> Promise<Map|null>   the card catalog
 *   forBundle(profileId, bundleId, now?) -> Promise<{ data, show }|null>
 *                                  data = museum() (core/metacog/museum.js)
 *   markSeen(profileId, bundleId, now?)  a visit: later retirements are `fresh`
 *
 * The last-visit time lives in localStorage (per profile and bundle); it only
 * decides whether the retire moment plays, so losing it is harmless.
 */
const _byBundle = new Map(); // bundleId -> Promise<Map|null>
const seenKey = (p, b) => `coauthor.museum.seen.${p}.${b}`;

export const MuseumService = {
  load(bundleId) {
    if (!bundleId) return Promise.resolve(null);
    if (!_byBundle.has(bundleId)) {
      _byBundle.set(bundleId, (async () => {
        try {
          await CourseSourceManager.init();
          const res = await fetch(CourseSourceManager.resolveRef('misconceptions.json', bundleId));
          if (!res.ok) return null;
          const cat = catalogOf(await res.json());
          return cat.size ? cat : null;
        } catch { return null; } // no file, or unreadable: the course works without a museum
      })());
    }
    return _byBundle.get(bundleId);
  },

  seenAt(profileId, bundleId) {
    try { return globalThis.localStorage?.getItem(seenKey(profileId, bundleId)) || null; } catch { return null; }
  },

  markSeen(profileId, bundleId, now = new Date()) {
    try { globalThis.localStorage?.setItem(seenKey(profileId, bundleId), now.toISOString()); } catch { /* private mode */ }
  },

  /** The shelf data for a profile in a bundle, or null when the bundle has no museum. */
  async forBundle(profileId, bundleId, now = new Date()) {
    const cat = await this.load(bundleId);
    if (!cat) return null;
    let events = [];
    if (profileId) {
      try {
        const { Calibration } = await import('./metacog/calibration.js');
        events = bundleEvents(await Calibration.list(profileId), bundleId);
      } catch { events = []; }
    }
    const data = museum(events, cat, now, { seenAt: profileId ? this.seenAt(profileId, bundleId) : null });
    return { data, show: showMuseum(data) };
  },
};
