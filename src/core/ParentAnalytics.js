import { ProgressStore } from './ProgressStore.js';
import { PracticeTestBuilder } from './PracticeTestBuilder.js';
import { ContentLoader } from './ContentLoader.js';
import { CourseSourceManager } from './CourseSourceManager.js';
import { LookManager } from './LookManager.js';
import { Calibration } from './metacog/calibration.js';
import { thinkingSummary } from './metacog/measure.js';
import { DeviceRole, lastActivity } from './deviceRole.js';
import { loadAnswerHistory } from './practice/history.js';

/**
 * Read-only progress summaries for the parent portal (src/ui/ParentDashboard.js
 * and src/ui/components/parent/*). Moved out of ParentDashboard.js so the UI
 * only renders (invariant 8). Nothing here writes: in particular the streak is
 * read with readStreak(), which never advances or resets it (P4.4).
 *
 * Data sources (all existing stores, no schema change):
 *   profiles, lessonProgress (completed, stars, timeSpentMs, lastAccessedAt),
 *   testAttempts (totalScore/maxScore, completedAt), xpEvents (per-day XP),
 *   meta streak_<profileId>, practiceTests (titles for practice attempts),
 *   practiceTests + courseSources (the subject of a practice attempt).
 *
 * Honesty fixes over the old in-component version (owner review item):
 *   - lessons done counted `status === 'completed'`, a field that does not
 *     exist, so it always showed 0; it reads `completed` now;
 *   - a test with no duration no longer counts a made-up 8 minutes;
 *   - the weekly chart was a constant (every minute on "Sun", "Total: 365
 *     mins"); it is XP earned per day over the last 7 days now;
 *   - the fixed "/ 18 modules", "Top Performer" and "Grade 9 syllabus" labels
 *     are gone (no data behind them).
 */


/** 'social-science' -> 'Social Science', the spelling of content/subjects.json labels. */
const SUBJECT_ALIASES = { sst: 'Social Science', maths: 'Mathematics', math: 'Mathematics', evs: 'Environmental Studies' };
const subjectLabel = (s) => SUBJECT_ALIASES[String(s).toLowerCase()]
  || String(s).split(/[-_\s]+/).filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');

/**
 * The subject of a practice attempt: that of the courses its questions come
 * from (P-056). Its id is random, so it must never reach guessSubject().
 * The questions are the test's, else (a deleted test) the attempt's answer
 * records', else a practice walk's own items.
 * @param att testAttempts row
 * @param from { tests: Map testId -> practiceTests row, answered: Map testId -> Set bundleId,
 *   subjects: Map bundleId -> subject label }
 */
export function practiceSubject(att, { tests, answered, subjects }) {
  const questions = tests.get(att.testId)?.questions || att.items || [];
  const bundles = questions.length ? questions.map((q) => q.bundleId) : [...(answered.get(att.testId) || [])];
  const found = new Set(bundles.map((id) => subjects.get(id)).filter(Boolean));
  if (found.size > 1) return 'Mixed subjects';
  return found.size ? [...found][0] : 'Practice tests';
}

/** Last-resort subject from a test id, for an attempt whose test JSON and
 *  course manifest are both unavailable (offline, removed course). It used
 *  to default to 'English', so e.g. a Science test in a course named
 *  "tissues" was reported as English; an unknown id is 'Other' now. */
function guessSubject(att) {
  const id = String(att.testId || '').toLowerCase();
  if (id.includes('math')) return 'Mathematics';
  if (id.includes('atom') || id.includes('chem')) return 'Chemistry';
  if (id.includes('motion') || id.includes('phys')) return 'Physics';
  if (id.includes('cell') || id.includes('bio')) return 'Biology';
  if (id.includes('english')) return 'English';
  return 'Other';
}

const prettifyId = (id) => {
  const base = String(id || '').split('/').pop().replace(/\.json$/i, ''); if (/^practice:asg-/.test(base)) return 'Homework';
  const words = base.replace(/^practice:/, '').replace(/[-_]+/g, ' ').trim();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : 'Untitled';
};

const docCache = new Map();
/** { title, subject } of a lesson / test / module JSON, loaded once per
 *  session; nulls when it cannot be loaded (offline or removed course). */
function docMeta(path) {
  if (docCache.has(path)) return docCache.get(path);
  const p = (async () => {
    try {
      const ref = String(path).startsWith('/') ? path : `/${path}`;
      const json = await ContentLoader.loadJSON(ref);
      const t = json?.title?.en || json?.title;
      const subj = json?.subject;
      return {
        title: typeof t === 'string' && t.trim() ? t.trim() : null,
        subject: typeof subj === 'string' && subj.trim() ? subj.trim() : null,
      };
    } catch { return { title: null, subject: null }; }
  })();
  docCache.set(path, p);
  return p;
}

/** Best-effort lesson title, falling back to a readable form of its file name. */
// Showcase mini-lessons (the first screen's try-<card> examples, D59) are
// samples, not lessons of a course: a parent must not read "1 lesson done"
// for a 3-slide example. Their rows stay in the store; reports skip them.
const SHOWCASE_LESSON_RE = /(^|\/)coauthor-showcase\//;
function realLessons(rows) {
  return (rows || []).filter((l) => !SHOWCASE_LESSON_RE.test(String(l?.lessonId || '')));
}

async function lessonTitle(lessonId) {
  return (await docMeta(lessonId)).title || prettifyId(lessonId);
}

const BUCKETS = new Set(['Other', 'Mixed subjects', 'Practice tests']);
const isPracticeId = (id) => /^practice(-run)?:/.test(String(id || ''));

/**
 * sourceId -> Set of bundleIds answered under it: raw questionAttempts rows
 * plus the compacted days' sources (P-143, answerDays). For practiceSubject.
 */
export function answeredSources(answers = [], days = []) {
  const m = new Map();
  const add = (sid, b) => { if (sid && b) (m.get(sid) || m.set(sid, new Set()).get(sid)).add(b); };
  for (const a of answers || []) add(a?.sourceId, a?.bundleId);
  for (const d of days || []) for (const [sid, bs] of Object.entries(d?.sources || {})) for (const b of bs || []) add(sid, b);
  return m;
}

/**
 * Title and subject of every finished attempt, keyed by attemptId.
 * Test attempts carry neither field (TestEngine writes only scores), so a
 * course test's title and subject come from its own JSON, then from its
 * course's manifest subject, then from the bundles its answers came from;
 * a practice attempt's subject from its questions (practiceSubject).
 */
async function attemptLabels(tests, { practice, sources, answers, days = [] }) {
  const ptTitles = new Map(practice.map((p) => [`practice:${p.practiceTestId}`, p.title?.en || p.title]));
  const from = { tests: new Map(practice.map((p) => [`practice:${p.practiceTestId}`, p])), answered: answeredSources(answers, days), subjects: new Map() };
  for (const s of sources) {
    const subject = s.manifest?.subject || s.manifest?.subjects?.[0];
    if (typeof subject === 'string' && subject) from.subjects.set(s.bundleId, subjectLabel(subject));
  }
  const out = new Map();
  await Promise.all(tests.map(async (a) => {
    const id = String(a.testId || '');
    let subject = a.subject ? subjectLabel(a.subject) : null;
    let title = a.title || ptTitles.get(id) || null;
    if (isPracticeId(id)) {
      // A walk's answers are recorded under practice:<planId>, its run under practice-run:<planId>.
      if (!subject) subject = practiceSubject(id.startsWith('practice-run:') ? { ...a, testId: id.replace('practice-run:', 'practice:') } : a, from);
    } else {
      const meta = await docMeta(id);
      title = title || meta.title;
      if (!subject && meta.subject) subject = subjectLabel(meta.subject);
      if (!subject) {
        const bundles = new Set([CourseSourceManager.deriveBundleId(id), ...(from.answered.get(id) || [])].filter(Boolean));
        const found = new Set([...bundles].map((b) => from.subjects.get(b)).filter(Boolean));
        if (found.size === 1) subject = [...found][0];
        else if (found.size > 1) subject = 'Mixed subjects';
      }
      if (!subject) subject = guessSubject(a);
    }
    out.set(a.attemptId, { title: title || prettifyId(id), subject });
  }));
  return out;
}

const MAX_RUN_MS = 3 * 3600e3;
/** Minutes spent on one finished attempt, or 0 when unknown. activeMs is
 *  written by TestEngine (idle-capped active time); a practice run has
 *  startedAt + completedAt, trusted only when under 3 hours (a walk left
 *  open overnight is not 12 hours of work). */
function attemptMs(a) {
  if (Number.isFinite(a.activeMs) && a.activeMs > 0) return a.activeMs;
  if (Number.isFinite(a.durationMins) && a.durationMins > 0) return a.durationMins * 60e3;
  const start = typeof a.startedAt === 'number' ? a.startedAt : Date.parse(a.startedAt);
  const span = Number.isFinite(start) && a.completedAt ? a.completedAt - start : 0;
  return span > 0 && span < MAX_RUN_MS ? span : 0;
}
const attemptMins = (a) => { const ms = attemptMs(a); return ms ? Math.max(1, Math.round(ms / 60e3)) : null; };

/** Local calendar day key, DST-safe (never arithmetic on 86400e3). */
const dayKey = (t) => { const d = new Date(t); return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`; };
const toMs = (t) => (typeof t === 'number' ? t : t ? Date.parse(t) || 0 : 0);

const pct = (score, max) => (max > 0 ? Math.round((score / max) * 100) : 0);

export const ParentAnalytics = {
  /** Every profile on this device, active one first. */
  async listProfiles() {
    const db = await ProgressStore.getDB();
    const profiles = (await db.getAll('profiles')) || [];
    const active = (await ProgressStore.get('meta', 'active_profile'))?.value;
    return profiles
      .map((p) => ({ ...p, profileId: p.profileId || p.id }))
      .sort((a, b) => (b.profileId === active) - (a.profileId === active) || (a.createdAt || 0) - (b.createdAt || 0));
  },

  /**
   * Freshness for one child (parent-device design sec 6.1):
   *   lastActivity  newest time over the child's synced rows (epoch ms) or null
   *   seen          { deviceId, deviceName, via, at } when rows for this child
   *                 last came from another device (meta sync_child_seen),
   *                 only while this device is paired (or for a sync file);
   *                 null otherwise
   */
  async freshness(profile) {
    const pid = profile?.profileId;
    if (!pid) return { lastActivity: null, seen: null };
    const get = (s) => ProgressStore.getAllFromIndex(s, 'by_profile', pid).catch(() => []);
    const [lessonProgress, testAttempts, questionAttempts, answerSummaries, xpEvents, calibrationEvents, seenAll, pairing] = await Promise.all([
      get('lessonProgress'), get('testAttempts'), get('questionAttempts'), get('answerSummaries'), get('xpEvents'), get('calibrationEvents'),
      DeviceRole.seen(), ProgressStore.get('meta', 'sync_pairing').catch(() => null),
    ]);
    const last = lastActivity({ lessonProgress, testAttempts, questionAttempts, answerSummaries, xpEvents, calibrationEvents });
    let seen = profile.personId ? seenAll[profile.personId] || null : null;
    if (seen && seen.via !== 'file' && !pairing?.value) seen = null;
    return { lastActivity: last || null, seen };
  },

  /**
   * At-a-glance numbers plus a short recent-activity list for one child.
   * started is false for a profile with no lesson or test at all (the
   * Overview folds those into one "Not started yet" row).
   * @returns {Promise<{started, lessonsDone, lessonsStarted, stars, threeStar, streak,
   *   xp, timeMs, lastActive, testsTaken, avgScore, recent: Array}>}
   */
  async summary(profileId) {
    const [lessons, attempts, xp, streak, practice, sources] = await Promise.all([
      ProgressStore.getAllFromIndex('lessonProgress', 'by_profile', profileId).catch(() => []),
      ProgressStore.getAllFromIndex('testAttempts', 'by_profile', profileId).catch(() => []),
      ProgressStore.getTotalXP(profileId).catch(() => 0),
      ProgressStore.readStreak(profileId).catch(() => ({ streak: 0 })),
      PracticeTestBuilder.listPracticeTests(profileId).catch(() => []),
      CourseSourceManager.listSources().catch(() => []),
    ]).then(([l, ...rest]) => [realLessons(l), ...rest]);
    const done = lessons.filter((l) => l.completed);
    const tests = attempts.filter((a) => a.completedAt);
    const timeMs = lessons.reduce((s, l) => s + (l.timeSpentMs || 0), 0) + tests.reduce((s, a) => s + attemptMs(a), 0);
    const lastActive = Math.max(0, ...lessons.map((l) => l.lastAccessedAt || l.lastUpdated || 0),
      ...attempts.map((a) => a.lastAccessedAt || a.lastUpdated || a.completedAt || 0));
    const avgScore = tests.length ? Math.round(tests.reduce((s, a) => s + pct(a.totalScore || 0, a.maxScore || 0), 0) / tests.length) : null;

    const recentLessons = [...lessons]
      .sort((a, b) => (b.lastAccessedAt || 0) - (a.lastAccessedAt || 0))
      .slice(0, 3);
    const recentTests = [...tests].sort((a, b) => b.completedAt - a.completedAt).slice(0, 3);
    const labels = await attemptLabels(recentTests, { practice, sources, answers: [] });
    const recent = [
      ...(await Promise.all(recentLessons.map(async (l) => ({
        kind: 'lesson',
        title: await lessonTitle(l.lessonId),
        at: l.completed ? (l.completedAt || l.lastAccessedAt) : l.lastAccessedAt,
        completed: !!l.completed,
        stars: l.stars || 0,
      })))),
      ...recentTests.map((a) => ({
        kind: 'test',
        title: labels.get(a.attemptId)?.title || prettifyId(a.testId),
        at: a.completedAt,
        score: a.totalScore || 0,
        max: a.maxScore || 0,
        pct: pct(a.totalScore || 0, a.maxScore || 0),
      })),
    ].filter((r) => r.at).sort((a, b) => b.at - a.at).slice(0, 3);

    return {
      started: lessons.length > 0 || attempts.length > 0,
      lessonsDone: done.length,
      lessonsStarted: lessons.length,
      stars: done.reduce((s, l) => s + (l.stars || 0), 0),
      threeStar: done.filter((l) => l.stars === 3).length,
      streak: streak?.streak || 0,
      xp: xp || 0,
      timeMs,
      lastActive: lastActive || null,
      testsTaken: tests.length,
      avgScore,
      recent,
    };
  },

  /**
   * The Progress tab: tests (each with its subject), subjects, the last 7
   * days, lessons and a few plain-language notes. Tests and lessons are the
   * full lists, newest first.
   */
  async details(profileId, childName = 'Your child') {
    const [lessons, attempts, practice, xpEvents, streak, sources, hist] = await Promise.all([
      ProgressStore.getAllFromIndex('lessonProgress', 'by_profile', profileId).catch(() => []),
      ProgressStore.getAllFromIndex('testAttempts', 'by_profile', profileId).catch(() => []),
      PracticeTestBuilder.listPracticeTests(profileId).catch(() => []),
      ProgressStore.getAllFromIndex('xpEvents', 'by_profile', profileId).catch(() => []),
      ProgressStore.readStreak(profileId).catch(() => ({ streak: 0 })),
      CourseSourceManager.listSources().catch(() => []),
      loadAnswerHistory(profileId, ProgressStore),
    ]).then(([l, ...rest]) => [realLessons(l), ...rest]);
    const answers = hist.attempts;
    const tests = attempts.filter((a) => a.completedAt).sort((a, b) => b.completedAt - a.completedAt);
    const labels = await attemptLabels(tests, { practice, sources, answers, days: hist.days });
    const subjectOf = (a) => labels.get(a.attemptId)?.subject || 'Other';

    // Full lists (no cap): the Progress tab pages them itself and prints
    // every row. Titles come from cached JSON (docCache above), so a long
    // history costs one fetch per lesson or test, once per session.
    const testRows = tests.map((a) => ({
      subject: subjectOf(a),
      title: labels.get(a.attemptId)?.title || prettifyId(a.testId),
      at: a.completedAt,
      score: a.totalScore || 0,
      max: a.maxScore || 0,
      pct: pct(a.totalScore || 0, a.maxScore || 0),
      durationMins: attemptMins(a),
    }));

    const bySubject = new Map();
    for (const a of tests) {
      const k = subjectOf(a);
      const e = bySubject.get(k) || { total: 0, count: 0 };
      e.total += pct(a.totalScore || 0, a.maxScore || 0);
      e.count += 1;
      bySubject.set(k, e);
    }
    const subjects = [...bySubject].map(([subject, e]) => ({ subject, score: Math.round(e.total / e.count), count: e.count }))
      .sort((a, b) => b.score - a.score);

    // Last 7 days, oldest first, today last. Local calendar days, matched by
    // date (not by 24-hour steps, which slip a day across a DST change).
    const startOfToday = new Date(); startOfToday.setHours(0, 0, 0, 0);
    const week = Array.from({ length: 7 }, (_, i) => {
      const d = new Date(startOfToday); d.setDate(d.getDate() - (6 - i));
      return { start: d.getTime(), label: d.toLocaleDateString(undefined, { weekday: 'short' }), xp: 0, active: false, today: i === 6 };
    });
    const byDay = new Map(week.map((d) => [dayKey(d.start), d]));
    const slot = (t) => (t > 0 ? byDay.get(dayKey(t)) || null : null);
    for (const e of xpEvents) { const d = slot(e.timestamp || 0); if (d) { d.xp += Math.round(e.points) || 0; d.active = true; } }
    for (const l of lessons) for (const t of new Set([l.lastAccessedAt, l.completedAt])) { const d = slot(t || 0); if (d) d.active = true; }
    for (const a of attempts) for (const t of new Set([a.lastAccessedAt, a.lastUpdated, a.completedAt])) { const d = slot(t || 0); if (d) d.active = true; }
    for (const q of answers) { const d = slot(toMs(q.at)); if (d) d.active = true; }

    const lessonRows = await Promise.all([...lessons]
      .sort((a, b) => (b.lastAccessedAt || 0) - (a.lastAccessedAt || 0))
      .map(async (l) => ({
        title: await lessonTitle(l.lessonId),
        completed: !!l.completed,
        stars: l.stars || 0,
        at: l.completed ? (l.completedAt || l.lastAccessedAt) : l.lastAccessedAt,
        timeMs: l.timeSpentMs || 0,
      })));

    const notes = [];
    // Catch-all buckets are no subject to praise or worry about.
    const named = subjects.filter((x) => !BUCKETS.has(x.subject));
    if (named.length) {
      const best = named[0];
      const worst = named[named.length - 1];
      notes.push({ tone: 'good', title: `Strongest: ${best.subject} (${best.score}%)`, text: `${childName}'s best average across ${best.count} test${best.count === 1 ? '' : 's'}.` });
      if (named.length > 1 && worst.score < 70) {
        notes.push({ tone: 'focus', title: `Worth a look: ${worst.subject} (${worst.score}%)`, text: 'A short practice test on this subject could help.' });
      }
    }
    const activeDays = week.filter((d) => d.active).length;
    if (lessons.length || tests.length) {
      notes.push({ tone: 'info', title: `${activeDays} active day${activeDays === 1 ? '' : 's'} this week`, text: !LookManager.gamificationVisible() ? '' : (streak?.streak || 0) > 0 ? `Current streak: ${streak.streak} day${streak.streak === 1 ? '' : 's'} in a row.` : 'No streak running right now.' });
    }

    const [thinking, ideas, surprises] = await Promise.all([ParentAnalytics.thinking(profileId), ParentAnalytics.ideas(profileId), ParentAnalytics.surprises(profileId)]);
    // C1: one line per chapter checked (the latest 2-minute check), numbers only.
    let checks = [];
    try { checks = (await import('./metacog/checkRun.js')).parentCheckLines(attempts, practice); } catch { /* none */ }
    return { tests: testRows, subjects, week, lessons: lessonRows, notes, activeDays, thinking, ideas, surprises, checks };
  },

  /**
   * C2: the surprise jar this week, counts only (core/metacog/surprise.js
   * weekCounts): { found, cracked, any }. Never the questions themselves.
   * Never throws.
   */
  async surprises(profileId) {
    try {
      const [{ weekCounts }, events] = await Promise.all([import('./metacog/surprise.js'), Calibration.list(profileId, { kind: 'surprise' })]);
      return weekCounts(events);
    } catch { return { found: 0, cracked: 0, any: false }; }
  },

  /**
   * "Ideas being worked on" (P-086): per subject, how many wrong ideas are
   * held / being tested / retired, held vs retired at the end of each of the
   * last 6 weeks, and the top 3 held ideas in plain words (kit list labels,
   * never raw ids). From the misconception record (core/metacog/misconceptions.js).
   * Never throws: [] when there is nothing.
   */
  async ideas(profileId) {
    try {
      const { IdeaService } = await import('./IdeaService.js');
      return await IdeaService.forParent(profileId);
    } catch { return []; }
  },

  /**
   * Thinking-layer measurement (Q-135a S3), local only: delayed accuracy by
   * arm, module entry vs end check, calibration gap. See core/metacog/measure.js.
   * Each module carries its title (from its JSON, else its file name) so
   * several module checks are told apart.
   * Never throws: a profile with no calibrationEvents gets { hasData: false }.
   */
  async thinking(profileId) {
    try {
      const [events, hist] = await Promise.all([
        Calibration.list(profileId),
        loadAnswerHistory(profileId, ProgressStore),
      ]);
      const t = thinkingSummary(events, hist.attempts, hist.seeds);
      t.modules = await Promise.all((t.modules || []).map(async (m) => ({ ...m, title: (await docMeta(m.moduleId)).title || prettifyId(m.moduleId) })));
      return t;
    } catch {
      return { hasData: false, arms: null, modules: [], gap: null };
    }
  },
};
