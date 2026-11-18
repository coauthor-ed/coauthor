/**
 * Feedback pack (Q-131, W-feedback-pack F1/F6): one self-contained .html file
 * holding a set of feedback rows, their pictures and a machine-readable copy.
 *
 * Pure: no DOM, no browser globals, no imports. The caller turns each stored
 * picture Blob into a JPEG data URL first (FeedbackService.blobToDataUrl) and
 * passes the translated labels in, so this module runs under node --test.
 *
 * SAFETY (invariant 6):
 * - Every text value is HTML-escaped before it reaches the markup.
 * - The file has no executable script. The only script element is an inert
 *   application/json block whose text has every < > & and line separator
 *   escaped, so no content can close it.
 * - A CSP meta (default-src 'none'; img-src data:) is a second wall: even an
 *   escaping bug could not run script or load anything from the network.
 * - Pictures must already be re-encoded JPEG data URLs (canvas, which also
 *   drops EXIF/GPS); anything else is refused, never passed through.
 * - Rows are mapped through an explicit allow-list: profileId, learner names
 *   and Blobs never reach the output.
 * Colours: CSS system colours only (Canvas, CanvasText, ...) with
 * color-scheme light dark, since the file cannot load theme.css.
 */

export const PACK_FORMAT = 'coauthor-feedback-pack';
export const PACK_VERSION = 1;
export const PACK_LIMITS = Object.freeze({ shotsPerItem: 3, shotsPerPack: 10, maxBytes: 5 * 1000 * 1000 });
export const PACK_JSON_ID = 'coauthor-feedback';

const JPEG_DATA_URL = /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/;

const LS = String.fromCharCode(0x2028);
const PS = String.fromCharCode(0x2029);
const JSON_UNSAFE = new RegExp(`[<>&${LS}${PS}]`, 'g');
const hex4 = (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`;

const HTML_ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
/** HTML-escape for text nodes and quoted attribute values. */
export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => HTML_ESC[c]);

/** JSON safe to sit inside a script element (no tag can be closed or opened). */
export const safeJson = (obj) => JSON.stringify(obj, null, 1).replace(JSON_UNSAFE, hex4);

// Same control-character rule as FeedbackService (kept local: this module has no imports).
const CONTROL = new RegExp(`[${String.fromCharCode(0)}-${String.fromCharCode(8)}${String.fromCharCode(11)}${String.fromCharCode(12)}${String.fromCharCode(14)}-${String.fromCharCode(31)}${String.fromCharCode(127)}-${String.fromCharCode(159)}]`, 'g');
const txt = (v, max = 2000) => (v == null ? null : String(v).replace(CONTROL, '').slice(0, max));
const int = (v) => (Number.isInteger(v) ? v : null);
const ENUM = (v, list) => (list.includes(v) ? v : null);

const SCOPES = ['slide', 'lesson', 'course'];
const MODES = ['text', 'narrated', 'focus'];

/** Where an item belongs: a slide, a whole lesson, or a whole course. */
export function scopeOf(row) {
  if (row?.kind === 'general') return row.lessonId ? 'lesson' : 'course';
  return 'slide';
}

function cleanContext(c) {
  if (!c || typeof c !== 'object') return null;
  const out = {
    mode: ENUM(c.mode, MODES),
    lessonMode: txt(c.lessonMode, 20),
    look: txt(c.look, 40),
    theme: ENUM(c.theme, ['light', 'dark']),
    viewport: /^\d{2,5}x\d{2,5}$/.test(String(c.viewport || '')) ? c.viewport : null,
    browser: txt(c.browser, 20),
  };
  return Object.values(out).some((v) => v != null) ? out : null;
}

/** One output item from a row (allow-list; profileId and Blobs never copied). */
function itemOf(row, n, courseTitle) {
  return {
    n,
    ref: txt(row.feedbackId, 60),
    scope: ENUM(scopeOf(row), SCOPES),
    kind: txt(row.kind, 20),
    bundleId: txt(row.bundleId, 200),
    courseTitle: txt(courseTitle, 200),
    lessonId: txt(row.lessonId, 300),
    lessonTitle: txt(row.lessonTitle, 200),
    slideNumber: int(row.slideNumber),
    blockId: txt(row.blockId, 200),
    blockRef: txt(row.blockRef, 300),
    beatIndex: int(row.beatIndex),
    beatExcerpt: txt(row.beatExcerpt, 400),
    text: txt(row.text, 2000),
    context: scopeOf(row) === 'course' ? null : cleanContext(row.context),
    contentVersion: txt(row.contentVersion, 40),
    engineVersion: txt(row.engineVersion, 40),
    createdAt: txt(row.createdAt, 40),
    shots: [],
  };
}

const DEFAULT_LABELS = {
  title: 'Course feedback',
  intro: 'Feedback on a CoAuthor course, saved from the app. It holds no learner names. Open it in any browser.',
  forAuthor: 'For the author: run tools/feedback-inbox.mjs on this file to get items.md and the pictures.',
  course: 'Course',
  lesson: 'Lesson',
  slide: 'slide {n}',
  step: 'step {n}',
  wholeLesson: 'whole lesson',
  wholeCourse: 'whole course',
  pictures: 'Pictures',
  context: 'Seen in',
  markdown: 'Same feedback as Markdown (select all and copy)',
  dropped: '{n} picture(s) left out to keep the file small.',
  kinds: { typo: 'Typo', confusing: 'Confusing', wrong: 'Looks wrong', broken: 'Broken', idea: 'Idea', general: 'General comment' },
  modes: { text: 'text', narrated: 'narrated', focus: 'Focus' },
  noCourse: 'Other',
};

const fill = (s, n) => String(s).split('{n}').join(String(n));

// Markdown hardening, as FeedbackService.md: no mentions, HTML or link syntax.
const md = (s) => String(s ?? '')
  .replace(CONTROL, '')
  .replace(/[\\`*_<>[\]]/g, (c) => `\\${c}`)
  .replace(/@/g, '@ ')
  .replace(/#(?=\d)/g, '# ');

function whereText(it, L) {
  if (it.scope === 'course') return L.wholeCourse;
  const lesson = it.lessonTitle || it.lessonId || '';
  if (it.scope === 'lesson') return [lesson, L.wholeLesson].filter(Boolean).join(' - ');
  const slide = it.slideNumber ? fill(L.slide, it.slideNumber) : (it.blockId || '');
  const beat = Number.isInteger(it.beatIndex) ? fill(L.step, it.beatIndex + 1) : '';
  return [lesson, slide, beat].filter(Boolean).join(' - ');
}

function contextText(c, L) {
  if (!c) return '';
  return [c.mode ? (L.modes[c.mode] || c.mode) : null, c.lessonMode, c.look, c.theme, c.viewport, c.browser]
    .filter(Boolean).join(', ');
}

/** Ids for the author: block id, block file, beat; plus versions. */
function idsText(it) {
  const parts = [];
  if (it.lessonId) parts.push(`lesson ${it.lessonId}`);
  if (it.blockId) parts.push(`block ${it.blockId}`);
  if (it.blockRef) parts.push(`file ${it.blockRef}`);
  if (Number.isInteger(it.beatIndex)) parts.push(`beat ${it.beatIndex + 1}`);
  parts.push(`content ${it.contentVersion || 'n/a'}, engine ${it.engineVersion || 'n/a'}`);
  return parts.join('; ');
}

/** The pack as Markdown (also the textarea section of the HTML). */
export function packMarkdown(pack, labels = {}) {
  const L = { ...DEFAULT_LABELS, ...labels, kinds: { ...DEFAULT_LABELS.kinds, ...labels.kinds }, modes: { ...DEFAULT_LABELS.modes, ...labels.modes } };
  const out = [`# ${md(L.title)}`, '', `${pack.createdAt || ''}`];
  for (const c of pack.courses || []) {
    out.push('', `## ${md(c.title || c.bundleId || L.noCourse)}`);
    for (const it of pack.items.filter((i) => (i.bundleId || '') === (c.bundleId || ''))) {
      out.push('', `${it.n}. **${md(L.kinds[it.kind] || it.kind)}** - ${md(whereText(it, L))}`);
      if (it.beatExcerpt) out.push(`   > ${md(it.beatExcerpt)}`);
      if (it.text) out.push(`   ${md(it.text).replace(/\n+/g, ' ')}`);
      const ctx = contextText(it.context, L);
      if (ctx) out.push(`   ${md(L.context)}: ${md(ctx)}`);
      out.push(`   (${md(idsText(it))})`);
      if (it.shots.length) out.push(`   ${md(L.pictures)}: ${it.shots.join(', ')}`);
    }
  }
  return `${out.join('\n')}\n`;
}

const CSS = `
:root { color-scheme: light dark; }
* { box-sizing: border-box; }
body { margin: 0; background: Canvas; color: CanvasText; font: 16px/1.5 system-ui, -apple-system, "Segoe UI", Roboto, "Noto Sans", "Liberation Sans", Arial, sans-serif; }
main { max-width: 860px; margin: 0 auto; padding: 24px 16px 48px; }
h1 { font-size: 1.6rem; margin: 0 0 8px; }
h2 { font-size: 1.25rem; margin: 32px 0 12px; padding-bottom: 6px; border-bottom: 2px solid ButtonBorder; }
h3 { font-size: 1.02rem; margin: 20px 0 8px; color: GrayText; }
.lead { margin: 0 0 4px; }
.meta { margin: 0; color: GrayText; font-size: 0.88rem; }
ol.items { list-style: none; margin: 0; padding: 0; display: grid; gap: 12px; }
li.item { border: 1px solid ButtonBorder; border-radius: 12px; padding: 12px 14px; overflow-wrap: anywhere; }
.top { display: flex; gap: 8px 10px; align-items: baseline; flex-wrap: wrap; }
.num { color: GrayText; font-size: 0.85rem; }
.kind { font-weight: 700; font-size: 0.82rem; padding: 2px 10px; border: 1px solid ButtonBorder; border-radius: 999px; }
.where { color: GrayText; font-size: 0.9rem; }
blockquote { margin: 8px 0; padding: 2px 10px; border-left: 3px solid ButtonBorder; color: GrayText; font-size: 0.92rem; }
.text { margin: 8px 0; white-space: pre-wrap; }
.ctx, .ids { margin: 4px 0 0; color: GrayText; font-size: 0.8rem; }
.shots { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 10px; }
.shots figure { margin: 0; }
.shots img { display: block; max-width: 100%; width: 400px; height: auto; border: 1px solid ButtonBorder; border-radius: 8px; }
.shots figcaption { font-size: 0.75rem; color: GrayText; }
details { margin-top: 32px; }
summary { cursor: pointer; font-weight: 600; }
textarea { width: 100%; min-height: 240px; margin-top: 8px; font: 13px/1.4 ui-monospace, monospace; background: Field; color: FieldText; border: 1px solid ButtonBorder; border-radius: 8px; padding: 8px; }
@media print { .shots img { width: 300px; } details { display: none; } }
`;

function itemHtml(it, shotMap, L) {
  const kind = L.kinds[it.kind] || it.kind || '';
  const ctx = contextText(it.context, L);
  const imgs = it.shots.map((id) => {
    const s = shotMap.get(id);
    return s ? `<figure><img data-shot="${esc(id)}" alt="${esc(`${L.pictures} ${id}`)}" width="${s.w}" height="${s.h}" src="${s.dataUrl}"><figcaption>${esc(id)}</figcaption></figure>` : '';
  }).join('');
  return `<li class="item" id="item-${it.n}">
<div class="top"><span class="num">#${it.n}</span><span class="kind">${esc(kind)}</span><span class="where">${esc(whereText(it, L))}</span></div>
${it.beatExcerpt ? `<blockquote>${esc(it.beatExcerpt)}</blockquote>` : ''}
${it.text ? `<p class="text">${esc(it.text)}</p>` : ''}
${ctx ? `<p class="ctx">${esc(L.context)}: ${esc(ctx)}</p>` : ''}
<p class="ids">${esc(idsText(it))}</p>
${imgs ? `<div class="shots">${imgs}</div>` : ''}
</li>`;
}

/**
 * Build a pack.
 * @param {object} o
 * @param {object[]} o.rows       feedback rows (any extra fields are ignored)
 * @param {Object<string,string>} [o.courseTitles] bundleId -> title
 * @param {Object<string,{dataUrl:string,w:number,h:number}[]>} [o.shots] feedbackId -> pictures (JPEG data URLs)
 * @param {object} [o.labels]     translated strings (see DEFAULT_LABELS)
 * @param {string} [o.createdAt]  ISO time
 * @param {string} [o.engineVersion]
 * @param {object} [o.limits]     overrides PACK_LIMITS (tests)
 * @returns {{html:string, data:object, markdown:string, filename:string, dropped:number, bytes:number}}
 */
export function buildPack({ rows = [], courseTitles = {}, shots = {}, labels = {}, createdAt = new Date().toISOString(), engineVersion = null, limits = {} } = {}) {
  const lim = { ...PACK_LIMITS, ...limits };
  const L = { ...DEFAULT_LABELS, ...labels, kinds: { ...DEFAULT_LABELS.kinds, ...labels.kinds }, modes: { ...DEFAULT_LABELS.modes, ...labels.modes } };

  // Courses in first-seen order; items grouped by course, order kept inside.
  const order = [];
  for (const r of rows) { const b = r?.bundleId || ''; if (!order.includes(b)) order.push(b); }
  const sorted = order.flatMap((b) => rows.filter((r) => (r?.bundleId || '') === b));
  const items = sorted.map((r, i) => itemOf(r, i + 1, courseTitles[r.bundleId || ''] || null));
  const courses = order.map((b) => ({ bundleId: b || null, title: txt(courseTitles[b] || b || L.noCourse, 200) }));

  // Pictures: per item, then per pack, then by size. Invalid data is dropped.
  const shotList = [];
  let dropped = 0;
  let bytes = 0;
  const budget = lim.maxBytes - 40000; // room for the text and markup
  sorted.forEach((r, i) => {
    const pics = Array.isArray(shots[r.feedbackId]) ? shots[r.feedbackId] : [];
    pics.forEach((p, k) => {
      const ok = p && typeof p.dataUrl === 'string' && JPEG_DATA_URL.test(p.dataUrl);
      if (!ok || k >= lim.shotsPerItem || shotList.length >= lim.shotsPerPack || bytes + p.dataUrl.length > budget) { dropped++; return; }
      const id = `s${shotList.length + 1}`;
      const w = Number.isInteger(p.w) && p.w > 0 ? p.w : 0;
      const h = Number.isInteger(p.h) && p.h > 0 ? p.h : 0;
      shotList.push({ id, item: items[i].n, w, h, dataUrl: p.dataUrl });
      items[i].shots.push(id);
      bytes += p.dataUrl.length;
    });
  });

  const data = {
    format: PACK_FORMAT,
    version: PACK_VERSION,
    createdAt: txt(createdAt, 40),
    engineVersion: txt(engineVersion, 40),
    courses,
    items,
    shots: shotList.map(({ id, item, w, h }) => ({ id, item, type: 'image/jpeg', w, h, file: `shots/${id}.jpg` })),
    dropped,
  };
  const markdown = packMarkdown(data, labels);
  const shotMap = new Map(shotList.map((s) => [s.id, s]));

  const sections = courses.map((c) => {
    const its = items.filter((i) => (i.bundleId || '') === (c.bundleId || ''));
    const lessons = [];
    for (const it of its) { const k = it.scope === 'course' ? '' : (it.lessonId || ''); if (!lessons.includes(k)) lessons.push(k); }
    const body = lessons.map((k) => {
      const group = its.filter((it) => (it.scope === 'course' ? '' : (it.lessonId || '')) === k);
      const head = k ? `<h3>${esc(L.lesson)}: ${esc(group[0].lessonTitle || k)}</h3>` : `<h3>${esc(L.wholeCourse)}</h3>`;
      return `${head}\n<ol class="items">${group.map((it) => itemHtml(it, shotMap, L)).join('\n')}</ol>`;
    }).join('\n');
    return `<section>\n<h2>${esc(L.course)}: ${esc(c.title)}</h2>\n${body}\n</section>`;
  }).join('\n');

  const when = String(data.createdAt || '').slice(0, 10);
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<meta name="referrer" content="no-referrer">
<meta name="generator" content="${esc(PACK_FORMAT)}/${PACK_VERSION}">
<title>${esc(L.title)} ${esc(when)}</title>
<style>${CSS}</style>
</head>
<body>
<main>
<h1>${esc(L.title)}</h1>
<p class="lead">${esc(L.intro)}</p>
<p class="meta">${esc(when)} - ${items.length} - ${esc(courses.map((c) => c.title).join(', '))}${dropped ? ` - ${esc(fill(L.dropped, dropped))}` : ''}</p>
${sections}
<details>
<summary>${esc(L.markdown)}</summary>
<textarea readonly rows="16" aria-label="${esc(L.markdown)}">${esc(markdown)}</textarea>
<p class="meta">${esc(L.forAuthor)}</p>
</details>
</main>
<script type="application/json" id="${PACK_JSON_ID}">${safeJson(data)}</script>
</body>
</html>
`;
  const slug = courses.length === 1 && courses[0].bundleId
    ? String(courses[0].bundleId).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40)
    : 'all-courses';
  return { html, data, markdown, filename: `feedback-${slug || 'course'}-${when || 'pack'}.html`, dropped, bytes: html.length };
}
