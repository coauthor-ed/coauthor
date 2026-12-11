/**
 * Pure shelf model (no DOM, no IndexedDB).
 * Powers HomeDashboard's Study, Library and Practice tabs (Invariant 8):
 * grouping, hero + LRU ranking, search with match reasons and tiers,
 * declarative facets with live counts, practice sections and bank pools.
 */

/* ── Subjects ─────────────────────────────────────────────────────────── */
export const SUBJECTS = {
  science:          { label: 'Science',        tone: 'teal',   icon: 'science' },
  physics:          { label: 'Physics',        tone: 'blue',   icon: 'physics' },
  chemistry:        { label: 'Chemistry',      tone: 'amber',  icon: 'chemistry' },
  biology:          { label: 'Biology',        tone: 'teal',   icon: 'biology' },
  mathematics:      { label: 'Maths',          tone: 'violet', icon: 'math' },
  math:             { label: 'Maths',          tone: 'violet', icon: 'math' },
  'social-science': { label: 'Social science', tone: 'coral',  icon: 'globe' },
};

export function subjectOf(id) {
  const raw = String(id || '').trim();
  const lc = raw.toLowerCase();
  if (SUBJECTS[lc]) return SUBJECTS[lc];
  if (lc.includes('bio')) return SUBJECTS.biology;
  if (lc.includes('phys')) return SUBJECTS.physics;
  if (lc.includes('chem')) return SUBJECTS.chemistry;
  if (lc.includes('math')) return SUBJECTS.mathematics;
  if (lc.includes('social') || lc.includes('hist') || lc.includes('geog')) return SUBJECTS['social-science'];
  if (lc.includes('sci')) return SUBJECTS.science;
  return { label: raw ? raw[0].toUpperCase() + raw.slice(1) : 'Other', tone: 'blue', icon: 'book' };
}

/* ── Small helpers ────────────────────────────────────────────────────── */
export const textOf = (v) => (v && typeof v === 'object' ? String(v.en || '') : String(v ?? ''));

/** "I.5 The patterns…" -> { code: 'I.5', title: 'The patterns…' } */
export function splitCode(title) {
  const m = /^([A-Z0-9]+\.\d+)\s+(.*)$/.exec(String(title || '').trim());
  return m ? { code: m[1], title: m[2] } : { code: '', title: String(title || '') };
}

export function statusOf(done, total, touched = false) {
  if (total > 0 && done >= total) return 'finished';
  if (done > 0 || touched) return 'in_progress';
  return 'not_started';
}

/** Epoch-ms timestamp -> short human recency. */
export function relTime(ts, now = Date.now()) {
  if (!ts) return '';
  const min = Math.max(0, (now - ts) / 60000);
  if (min < 2) return 'Just now';
  if (min < 60) return `${Math.round(min)} min ago`;
  const h = min / 60;
  if (h < 20) return `${Math.round(h)}h ago`;
  const d = h / 24;
  if (d < 1.6) return 'Yesterday';
  if (d < 7) return `${Math.round(d)} days ago`;
  const w = d / 7;
  return w < 1.6 ? 'Last week' : `${Math.round(w)} weeks ago`;
}

const ROMAN = /^(I|II|III|IV|V|VI|VII|VIII|IX|X|XI|XII)$/;

/**
 * Derive collapsible unit groups for a multi-part course when the manifest
 * does not explicitly supply `units`. Uses the code prefix (`I.5` -> `I`).
 */
export function deriveUnits(parts, manifestUnits = null) {
  if (Array.isArray(manifestUnits) && manifestUnits.length) {
    return manifestUnits.map((u) => ({
      code: String(u.code || ''),
      label: textOf(u.label) || String(u.code || ''),
      title: textOf(u.title) || '',
    }));
  }
  if (!Array.isArray(parts) || parts.length < 4) return [];
  const seen = new Map();
  for (const p of parts) {
    const prefix = p.unit || (p.code ? p.code.split('.')[0] : '');
    if (!prefix || seen.has(prefix)) continue;
    let label = `Unit ${prefix}`;
    if (prefix === 'P' || prefix === '0') label = 'Prologue';
    else if (prefix === 'E') label = 'Epilogue';
    else if (ROMAN.test(prefix)) label = `Book ${prefix}`;
    seen.set(prefix, { code: prefix, label, title: '' });
  }
  return seen.size >= 2 ? [...seen.values()] : [];
}

/* ── Parts (modules) and courses ──────────────────────────────────────── */
/**
 * Builds normalized parts and course entries from shelf entries (`groupShelf`
 * output), lesson progress records, covers, and optional bank metadata.
 *
 * @param {object[]} shelfEntries - output of groupShelf() (course or module entries)
 * @param {object} opts
 * @param {object} opts.progressByRef - { [normLessonRef]: lessonProgressRow }
 * @param {function} opts.bundleOf - (item) => bundleId
 * @param {function} opts.expandRef - (ref, bundleId) => expandedPath
 * @param {object} [opts.coversByBundle] - { [bundleId]: { cover, coverFallback } }
 * @param {object} [opts.banksByBundle] - { [bundleId]: { count, questions, chapters } }
 * @param {object} [opts.unitsByBundle] - { [bundleId]: [{ code, label, title }] }
 * @param {string|null} [opts.triedLessonId] - D56 tried lesson ref
 * @param {function} [opts.needsUpdate] - (item) => boolean
 */
export function buildShelfModel(shelfEntries, opts = {}) {
  const {
    progressByRef = {},
    bundleOf = () => '',
    expandRef = (r) => r,
    coversByBundle = {},
    banksByBundle = {},
    unitsByBundle = {},
    triedLessonId = null,
    needsUpdate = () => false,
  } = opts;

  const parts = [];
  const courses = [];

  for (const entry of shelfEntries || []) {
    const isCourse = entry.type === 'course';
    const bundleId = isCourse ? entry.bundleId : (bundleOf(entry) || entry.path);
    const rawMods = isCourse ? (entry.modules || []) : [entry];
    const multi = rawMods.length > 1;
    const courseTitle = textOf(entry.title) || String(entry.path || '').split('/').pop().replace(/\.json$/i, '') || bundleId;
    const coverInfo = coversByBundle[bundleId] || {};
    const bankInfo = banksByBundle[bundleId] || null;
    const courseParts = [];

    rawMods.forEach((m, index) => {
      const mBundle = bundleOf(m) || bundleId;
      const moduleId = m.id || String(m.path || '').split('/').pop().replace(/\.json$/i, '') || `mod-${index}`;
      const rawTitle = textOf(m.title) || moduleId;
      const { code, title } = splitCode(rawTitle);
      const unit = m.unit || (code ? code.split('.')[0] : '');

      const lessons = (m.lessons || []).map((l, li) => {
        const ref = String(expandRef(l.lessonRef || l, mBundle)).replace(/^\//, '');
        const rec = progressByRef[ref] || null;
        return {
          ref,
          title: textOf(l.title) || `Lesson ${li + 1}`,
          completed: !!rec?.completed,
          currentIndex: rec?.currentIndex || 0,
          lastAccessedAt: rec?.lastAccessedAt || 0,
        };
      });

      const total = lessons.length;
      const done = lessons.filter((l) => l.completed).length;
      let lastAccessedAt = 0;
      for (const l of lessons) {
        if (l.lastAccessedAt > lastAccessedAt) lastAccessedAt = l.lastAccessedAt;
      }

      const firstOpenIdx = lessons.findIndex((l) => !l.completed);
      const nextLessonIdx = total ? (firstOpenIdx >= 0 ? firstOpenIdx : 0) : -1;
      const nextLesson = nextLessonIdx >= 0 ? lessons[nextLessonIdx] : null;
      const bankCh = bankInfo?.byModuleId?.[moduleId] || null;

      const part = {
        key: `${bundleId}/${moduleId}`,
        courseId: bundleId,
        moduleId,
        path: m.path,
        href: `#/module/${m.path}`,
        index,
        code,
        title: multi ? title : courseTitle,
        rawTitle,
        unit,
        lessons,
        lessonTitles: lessons.map((l) => l.title),
        done,
        total,
        status: statusOf(done, total, lastAccessedAt > 0),
        lastAccessedAt,
        nextLessonIdx,
        nextLesson,
        nextLessonHref: nextLesson ? `#/lesson/${nextLesson.ref}?module=${encodeURIComponent(m.path)}` : `#/module/${m.path}`,
        subject: m.subject || entry.subject || '',
        grade: m.grade ?? entry.grade ?? null,
        courseTitle,
        cover: coverInfo.cover || null,
        coverFallback: coverInfo.coverFallback || null,
        multi,
        needsUpdate: !!needsUpdate(m),
        bankQ: bankCh?.q || 0,
        bankPath: bankCh?.path || null,
        raw: m,
      };
      courseParts.push(part);
      parts.push(part);
    });

    const units = deriveUnits(courseParts, unitsByBundle[bundleId]);
    if (units.length) {
      for (const p of courseParts) {
        if (!p.unit && p.code) p.unit = p.code.split('.')[0];
      }
    }

    const lessonsDone = courseParts.reduce((a, p) => a + p.done, 0);
    const lessonsTotal = courseParts.reduce((a, p) => a + p.total, 0);
    const partsDone = courseParts.filter((p) => p.status === 'finished').length;
    const lastAccessedAt = courseParts.reduce((mx, p) => Math.max(mx, p.lastAccessedAt), 0);
    const status = statusOf(lessonsDone, lessonsTotal, lastAccessedAt > 0);

    // Continue target: most recently touched unfinished part, else first
    // unfinished part in manifest order, respecting D56 tried_lesson when fresh.
    const recentOpen = courseParts
      .filter((p) => p.lastAccessedAt > 0 && p.status !== 'finished')
      .sort((a, b) => b.lastAccessedAt - a.lastAccessedAt)[0];
    let nextPart = recentOpen || courseParts.find((p) => p.status !== 'finished') || courseParts[0] || null;
    let nextLessonIdx = nextPart ? nextPart.nextLessonIdx : -1;

    if (triedLessonId && !lessonsDone) {
      const normTried = String(triedLessonId).replace(/^\//, '');
      const hitPart = courseParts.find((p) => p.lessons.some((l) => l.ref === normTried));
      if (hitPart) {
        nextPart = hitPart;
        nextLessonIdx = hitPart.lessons.findIndex((l) => l.ref === normTried);
      }
    }

    const nextLesson = nextPart && nextLessonIdx >= 0 ? nextPart.lessons[nextLessonIdx] : null;
    const continueVerb = status === 'finished'
      ? 'Review'
      : (nextLesson?.currentIndex > 0 || lessonsDone > 0 ? 'Continue' : 'Start');

    courses.push({
      id: bundleId,
      path: entry.path,
      type: isCourse ? 'course' : 'module',
      href: isCourse ? `#/course/${encodeURIComponent(bundleId)}` : `#/module/${entry.path}`,
      title: courseTitle,
      subject: entry.subject || courseParts[0]?.subject || '',
      grade: entry.grade ?? courseParts[0]?.grade ?? null,
      cover: coverInfo.cover || null,
      coverFallback: coverInfo.coverFallback || null,
      blurb: textOf(entry.description),
      units,
      multi,
      parts: courseParts,
      lessonsDone,
      lessonsTotal,
      partsDone,
      partsTotal: courseParts.length,
      lastAccessedAt,
      status,
      progress: lessonsTotal ? lessonsDone / lessonsTotal : 0,
      nextPart,
      nextLessonIdx,
      nextLesson,
      nextLessonHref: nextPart && nextLesson
        ? `#/lesson/${nextLesson.ref}?module=${encodeURIComponent(nextPart.path)}`
        : (isCourse ? `#/course/${encodeURIComponent(bundleId)}` : `#/module/${entry.path}`),
      continueVerb,
      needsUpdate: !!needsUpdate(entry) || courseParts.some((p) => p.needsUpdate),
      bankCount: bankInfo?.count || 0,
      bankQ: bankInfo?.questions ?? null,
      raw: entry,
    });
  }

  return { parts, courses };
}

/* ── Study: hero + LRU ────────────────────────────────────────────────── */
/**
 * Recently active = unfinished courses that were touched + paused tests,
 * newest first. The hero takes the newest COURSE and is removed from the
 * list (no duplicates). A brand-new learner with no touched course gets
 * the first not-started course as a "Start here" hero.
 */
export function studyModel(courseEntries, tests = [], { cap = 4, now = Date.now() } = {}) {
  const active = (courseEntries || [])
    .filter((c) => c.status === 'in_progress' && (c.lastAccessedAt > 0 || c.lessonsDone > 0))
    .map((c) => ({ kind: 'course', at: c.lastAccessedAt || 1, course: c }));

  const paused = (tests || [])
    .filter((t) => {
      if (t.status !== 'paused' || t.missingCourse) return false;
      // 2-minute chapter checks stay on the Continue rail for 2 days, then drop off.
      if (t.isCheck && t.lastAccessedAt && (now - t.lastAccessedAt > 2 * 864e5)) return false;
      return true;
    })
    .map((t) => ({ kind: 'test', at: t.lastAccessedAt || 0, test: t }));

  const all = [...active, ...paused].sort((a, b) => b.at - a.at);
  const heroIdx = all.findIndex((e) => e.kind === 'course');
  const hero = heroIdx >= 0 ? all[heroIdx].course : null;
  const rest = all.filter((_, i) => i !== heroIdx);
  const notStarted = (courseEntries || []).filter((c) => c.status === 'not_started');
  const starter = !hero && notStarted.length ? notStarted[0] : null;
  const fallback = !hero && !starter && (courseEntries || []).length ? courseEntries[0] : null;

  return {
    hero: hero || starter || fallback,
    heroIsStarter: !!starter,
    recent: rest.slice(0, cap),
    recentTotal: rest.length,
    waiting: notStarted.filter((c) => c !== starter),
  };
}

/* ── Search with match reasons ────────────────────────────────────────── */
export const norm = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '');

/** Returns null (no match) or { score, field, text } — the reason shown under the row. */
export function matchPart(part, q) {
  const n = norm(q).trim();
  if (!n) return { score: 0 };
  if (part.code && norm(part.code) === n) return { score: 100, field: 'code', text: part.code };
  const nt = norm(part.title);
  if (nt.includes(n)) {
    const escaped = n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const score = nt.startsWith(n) ? 90 : (new RegExp(`\\b${escaped}`).test(nt) ? 85 : 80);
    return { score, field: 'title' };
  }
  if (part.code && norm(part.code).startsWith(n)) return { score: 70, field: 'code', text: part.code };
  const lessonList = part.lessonTitles || (part.lessons || []).map((l) => (typeof l === 'string' ? l : l.title));
  const li = lessonList.findIndex((l) => norm(l).includes(n));
  if (li >= 0) return { score: 60, field: 'lesson', text: lessonList[li], index: li };
  if (norm(part.courseTitle).includes(n)) return { score: 40, field: 'course', text: part.courseTitle };
  if (norm(part.moduleId).includes(n)) return { score: 30, field: 'id', text: part.moduleId };
  return null;
}

/* ── Declarative facets ───────────────────────────────────────────────── */
const uniq = (a) => [...new Set(a.filter(Boolean))];
const uniqBy = (a, f) => {
  const s = new Set();
  return a.filter((x) => (s.has(f(x)) ? false : s.add(f(x))));
};
const isOn = (facet, v) => (facet.single ? !!v : Array.isArray(v) && v.length > 0);

export const LIBRARY_FACETS = [
  {
    id: 'status', label: 'Progress', primary: true, single: true,
    options: [
      { id: '', label: 'All' },
      { id: 'in_progress', label: 'In progress' },
      { id: 'not_started', label: 'Not started' },
      { id: 'finished', label: 'Finished' },
    ],
    test: (p, v) => p.status === v,
  },
  {
    id: 'subject', label: 'Subject',
    optionsFrom: (items) => uniq(items.map((p) => p.subject)).map((id) => ({
      id, label: subjectOf(id).label, icon: subjectOf(id).icon, tone: subjectOf(id).tone,
    })),
    test: (p, vs) => vs.includes(p.subject),
  },
  {
    id: 'course', label: 'Course',
    optionsFrom: (items) => uniqBy(items, (p) => p.courseId).map((p) => ({
      id: p.courseId, label: p.courseTitle, cover: p.cover, coverFallback: p.coverFallback, subject: p.subject,
    })),
    test: (p, vs) => vs.includes(p.courseId),
  },
];

export const PRACTICE_FACETS = [
  {
    id: 'type', label: 'Show', primary: true, single: true,
    options: [
      { id: '', label: 'All' },
      { id: 'practice', label: 'Practice tests' },
      { id: 'mock', label: 'Mock exams' },
      { id: 'bank', label: 'Question banks' },
    ],
    test: (x, v) => x.type === v,
  },
  {
    id: 'subject', label: 'Subject',
    optionsFrom: (items) => uniq(items.map((x) => x.subject)).map((id) => ({
      id, label: subjectOf(id).label, icon: subjectOf(id).icon, tone: subjectOf(id).tone,
    })),
    test: (x, vs) => vs.includes(x.subject),
  },
];

/** Apply every active facet except `skipId` (for faceted counts). */
export function applyFacets(items, facets, sel = {}, skipId = null) {
  return items.filter((x) => facets.every((f) => f.id === skipId || !isOn(f, sel[f.id]) || f.test(x, sel[f.id])));
}

/**
 * Options with live counts: each count respects the OTHER facets.
 * `countKey` dedupes what is counted (e.g. courses in By-course view).
 */
export function facetOptions(items, facets, sel = {}, countKey = null) {
  const out = {};
  const count = (xs) => (countKey ? new Set(xs.map(countKey)).size : xs.length);
  for (const f of facets) {
    const pool = applyFacets(items, facets, sel, f.id);
    const opts = f.options || f.optionsFrom(items);
    out[f.id] = opts.map((o) => ({
      ...o,
      count: o.id === '' ? count(pool) : count(pool.filter((x) => f.test(x, f.single ? o.id : [o.id]))),
    }));
  }
  return out;
}

export function activeFacetCount(facets, sel = {}, { includePrimary = false } = {}) {
  return facets.reduce(
    (n, f) => n + (!includePrimary && f.primary ? 0 : f.single ? (sel[f.id] ? 1 : 0) : (sel[f.id] || []).length),
    0,
  );
}

/* ── Library ──────────────────────────────────────────────────────────── */
export const CAP_PER_COURSE = 3;

const PART_FIELDS = new Set(['title', 'code']);

export function searchTiers(rows, courseEntries) {
  const rank = { in_progress: 0, not_started: 1, finished: 2 };
  const tier = (rs) => {
    const by = new Map();
    for (const r of rs) {
      if (!by.has(r.part.courseId)) by.set(r.part.courseId, []);
      by.get(r.part.courseId).push(r);
    }
    return [...by.entries()]
      .map(([id, list]) => ({
        course: courseEntries.find((c) => c.id === id),
        rows: list.sort((a, b) => b.match.score - a.match.score || a.part.index - b.part.index),
        best: Math.max(...list.map((r) => r.match.score)),
      }))
      .filter((g) => g.course)
      .sort((a, b) => (b.best - a.best)
        || (Number(a.course.multi) - Number(b.course.multi))
        || (rank[a.course.status] - rank[b.course.status])
        || (a.rows.length - b.rows.length));
  };
  return [
    { id: 'parts', title: 'Parts', groups: tier(rows.filter((r) => PART_FIELDS.has(r.match.field))) },
    { id: 'inside', title: 'Found inside lessons', groups: tier(rows.filter((r) => !PART_FIELDS.has(r.match.field))) },
  ].filter((t) => t.groups.length);
}

export function libraryModel(parts, courseEntries, { query = '', sel = {}, sort = 'recent', view = 'course' } = {}) {
  const q = String(query || '').trim();
  let rows = parts.map((p) => ({ part: p, match: matchPart(p, q) })).filter((r) => r.match);
  const facetsBase = rows.map((r) => r.part);
  const byCourses = view === 'course' && !q;
  const options = facetOptions(facetsBase, LIBRARY_FACETS, sel, byCourses ? (p) => p.courseId : null);
  rows = rows.filter((r) => applyFacets([r.part], LIBRARY_FACETS, sel).length);
  if (q) rows.sort((a, b) => b.match.score - a.match.score);

  const byCourse = new Map();
  for (const r of rows) {
    if (!byCourse.has(r.part.courseId)) byCourse.set(r.part.courseId, []);
    byCourse.get(r.part.courseId).push(r);
  }
  const groups = [...byCourse.entries()]
    .map(([id, rs]) => ({ course: courseEntries.find((c) => c.id === id), rows: rs }))
    .filter((g) => g.course);

  const rank = { in_progress: 0, not_started: 1, finished: 2 };
  if (sort === 'az') {
    groups.sort((a, b) => a.course.title.localeCompare(b.course.title));
  } else {
    groups.sort((a, b) => (rank[a.course.status] - rank[b.course.status])
      || ((b.course.lastAccessedAt || 0) - (a.course.lastAccessedAt || 0))
      || a.course.title.localeCompare(b.course.title));
  }

  const flat = rows.slice();
  if (!q) {
    if (sort === 'az') {
      flat.sort((a, b) => a.part.title.localeCompare(b.part.title));
    } else {
      flat.sort((a, b) => ((b.part.lastAccessedAt || 0) - (a.part.lastAccessedAt || 0))
        || (rank[a.part.status] - rank[b.part.status])
        || a.part.courseTitle.localeCompare(b.part.courseTitle)
        || (a.part.index - b.part.index));
    }
  }

  return {
    rows,
    groups,
    flat,
    options,
    total: parts.length,
    unit: byCourses ? 'course' : 'part',
    tiers: q ? searchTiers(rows, courseEntries) : [],
  };
}

/** Units for a multi-part course, with their matching rows and overall progress. */
export function unitsOf(course, rows) {
  if (!course?.units?.length) return [{ unit: null, rows }];
  const mapped = course.units
    .map((u) => {
      const all = course.parts.filter((p) => p.unit === u.code);
      return {
        unit: u,
        rows: rows.filter((r) => r.part.unit === u.code),
        done: all.filter((p) => p.status === 'finished').length,
        total: all.length,
      };
    })
    .filter((g) => g.rows.length);
  const covered = new Set(course.units.map((u) => u.code));
  const rest = rows.filter((r) => !covered.has(r.part.unit));
  if (rest.length) {
    const allRest = course.parts.filter((p) => !covered.has(p.unit));
    mapped.push({
      unit: { code: 'Other', label: 'Other', title: '' },
      rows: rest,
      done: allRest.filter((p) => p.status === 'finished').length,
      total: allRest.length,
    });
  }
  return mapped;
}

/* ── Practice ─────────────────────────────────────────────────────────── */
/**
 * Builds Practice tab sections (Paused / Ready / Finished) and bank pools.
 * `pools` is an array of { id, bundleId, title, subject, cover, coverFallback,
 * status, lastAccessedAt, bankCount, questions, chapters: [{ id, path, code,
 * title, unit, q, status }] }.
 */
export function practiceModel(tests = [], pools = [], { query = '', sel = {}, now = Date.now() } = {}) {
  const q = norm(query).trim();
  const weekAgo = now - 7 * 864e5;
  // Hidden as today: 2-minute chapter checks, and auto daily/weekly plan rows
  // unless they have a completed attempt from the last 7 days.
  const visible = tests.filter((t) => {
    if (t.isCheck) return false;
    if (t.autoPlan) return t.status === 'finished' && (t.updatedAt || 0) >= weekAgo;
    return true;
  });

  const testItems = visible.map((t) => ({ ...t, kind: 'test' }));
  const rankP = { in_progress: 0, finished: 1, not_started: 2 };
  const poolItems = [...pools]
    .map((p) => ({ ...p, kind: 'pool', type: 'bank' }))
    .sort((a, b) => (rankP[a.status || 'not_started'] - rankP[b.status || 'not_started'])
      || ((b.lastAccessedAt || 0) - (a.lastAccessedAt || 0))
      || a.title.localeCompare(b.title));

  const all = [...testItems, ...poolItems];
  const options = facetOptions(all, PRACTICE_FACETS, sel);

  const shown = applyFacets(all, PRACTICE_FACETS, sel).map((x) => {
    if (!q) return x;
    if (x.kind === 'test') {
      return norm(x.title).includes(q) || norm(subjectOf(x.subject).label).includes(q) ? x : null;
    }
    const poolHit = norm(x.title).includes(q) || norm(subjectOf(x.subject).label).includes(q);
    const hits = (x.chapters || []).filter((ch) => norm(ch.title).includes(q) || (ch.code && norm(ch.code) === q));
    return poolHit || hits.length ? { ...x, hits: poolHit ? [] : hits } : null;
  }).filter(Boolean);

  const tShown = shown.filter((x) => x.kind === 'test');
  return {
    options,
    paused: tShown.filter((t) => t.status === 'paused').sort((a, b) => (b.lastAccessedAt || 0) - (a.lastAccessedAt || 0)),
    ready: tShown.filter((t) => t.status === 'ready').sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)),
    finished: tShown.filter((t) => t.status === 'finished').sort((a, b) => (b.completedAt || b.updatedAt || 0) - (a.completedAt || a.updatedAt || 0)),
    pools: shown.filter((x) => x.kind === 'pool'),
    empty: !shown.length,
  };
}

/**
 * Topic-balanced sampling of up to `count` questions from a question pool
 * (for BankPicker's 10 / 20 / 30 Qs quick-start). Pure.
 */
export function samplePoolByCount(pool, count = 10, seed = Date.now()) {
  if (!Array.isArray(pool) || !pool.length || count <= 0) return [];
  // Simple deterministic LCG shuffle when seed is provided
  let s = (Number(seed) >>> 0) || 1;
  const rand = () => { s = (Math.imul(1664525, s) + 1013904223) >>> 0; return s / 0x100000000; };
  const shuffle = (arr) => {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };
  const byBucket = new Map();
  for (const q of pool) {
    const key = q.bankPath || q.topicId || '__all__';
    if (!byBucket.has(key)) byBucket.set(key, []);
    byBucket.get(key).push(q);
  }
  const queues = shuffle([...byBucket.values()].map(shuffle));
  const out = [];
  let took = true;
  while (took && out.length < count) {
    took = false;
    for (const q of queues) {
      if (q.length && out.length < count) {
        out.push(q.shift());
        took = true;
      }
    }
  }
  return out;
}
