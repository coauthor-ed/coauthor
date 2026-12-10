/**
 * SkillService.js - I/O service for bundle skill catalogues (`skills.json`) and
 * Level 0/3/4 mastery projection (`skillMastery.js`). Mirrors `IdeaService.js`.
 */

import { catalogFromSkillJson, skillProjection, skillsCardSummary } from './metacog/skillMastery.js';
import { bundleEvents } from './metacog/museum.js';

const _catalogs = new Map();

async function getJson(url) {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

export const SkillService = {
  async catalog(bundleId) {
    if (!bundleId) return new Map();
    if (!_catalogs.has(bundleId)) {
      _catalogs.set(bundleId, (async () => {
        try {
          const { CourseSourceManager } = await import('./CourseSourceManager.js');
          await CourseSourceManager.init();
          const raw = await getJson(CourseSourceManager.resolveRef('skills.json', bundleId));
          return catalogFromSkillJson(raw);
        } catch {
          return new Map();
        }
      })());
    }
    return _catalogs.get(bundleId);
  },

  async forBundle(profileId, bundleId, opts = {}) {
    if (!profileId || !bundleId) return new Map();
    try {
      const [{ Calibration }, { ProgressStore }, catalog] = await Promise.all([
        import('./metacog/calibration.js'),
        import('./ProgressStore.js'),
        this.catalog(bundleId),
      ]);
      const [allEvents, allAttempts] = await Promise.all([
        Calibration.list(profileId, { kind: 'socratic-evidence' }),
        ProgressStore.listQuestionAttempts(profileId),
      ]);
      const evs = bundleEvents(allEvents, bundleId);
      const attempts = allAttempts.filter((a) => !a.bundleId || a.bundleId === bundleId);
      return skillProjection(evs, attempts, { catalog, ...opts });
    } catch {
      return new Map();
    }
  },

  async summaryForBundle(profileId, bundleId, opts = {}) {
    if (!bundleId) return skillsCardSummary(new Map(), opts);
    try {
      const proj = profileId
        ? await this.forBundle(profileId, bundleId, opts)
        : skillProjection([], [], { catalog: await this.catalog(bundleId), ...opts });
      return skillsCardSummary(proj, opts);
    } catch {
      return skillsCardSummary(new Map(), opts);
    }
  },
};
