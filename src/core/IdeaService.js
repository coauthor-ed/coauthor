import { record, ideasCard, parentIdeas, catalogFromLists } from './metacog/misconceptions.js';
import { bundleEvents } from './metacog/museum.js';

/**
 * IdeaService - I/O for the misconception record (core/metacog/misconceptions.js,
 * P-086). Read only: the record is computed from calibrationEvents on read.
 *
 *   catalog(bundleId?)              -> Promise<Map>  id -> { label, subject }
 *        kit lists (engine copy of content-repo-template/docs/*.json, when the
 *        engine serves it) first, then the bundle's misconceptions.json. Any
 *        file missing is skipped; labels then fall back to the id as words.
 *   events(profileId)               -> Promise<rows>  one profile, all bundles
 *   forBundle(profileId, bundleId)  -> Promise<card|null>  ideasCard() of one bundle
 *   forParent(profileId)            -> Promise<Array>  parentIdeas(), all subjects
 */
const KIT = [
  ['science', 'misconceptions-science.json'],
  ['sst', 'misconceptions-sst.json'],
  ['maths', 'math-mistakes.json'],
];
let _kit = null;
const _bundle = new Map();

async function getJson(url) {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    return await res.json();
  } catch { return null; }
}

function kitLists() {
  if (!_kit) {
    _kit = Promise.all(KIT.map(async ([subject, f]) => ({
      subject, raw: await getJson(new URL(`../../content-repo-template/docs/${f}`, import.meta.url).href),
    })));
  }
  return _kit;
}

async function bundleList(bundleId) {
  if (!bundleId) return null;
  if (!_bundle.has(bundleId)) {
    _bundle.set(bundleId, (async () => {
      try {
        const { CourseSourceManager } = await import('./CourseSourceManager.js');
        await CourseSourceManager.init();
        return { subject: null, raw: await getJson(CourseSourceManager.resolveRef('misconceptions.json', bundleId)) };
      } catch { return null; }
    })());
  }
  return _bundle.get(bundleId);
}

export const IdeaService = {
  async catalog(bundleId = null) {
    const lists = [...await kitLists()];
    const b = await bundleList(bundleId);
    if (b) lists.push(b);
    return catalogFromLists(lists);
  },

  async events(profileId) {
    if (!profileId) return [];
    try {
      const { Calibration } = await import('./metacog/calibration.js');
      return await Calibration.list(profileId);
    } catch { return []; }
  },

  async forBundle(profileId, bundleId, now = new Date()) {
    if (!profileId || !bundleId) return null;
    const [rows, catalog] = await Promise.all([this.events(profileId), this.catalog(bundleId)]);
    const rec = record(bundleEvents(rows, bundleId), now, { catalog });
    return ideasCard(rec, now);
  },

  async forParent(profileId, now = new Date()) {
    if (!profileId) return [];
    try {
      const [rows, catalog] = await Promise.all([this.events(profileId), this.catalog()]);
      return parentIdeas(record(rows, now, { catalog }), { catalog, now });
    } catch { return []; }
  },
};
