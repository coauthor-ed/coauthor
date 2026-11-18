import { readCourseMeta } from './courseMeta.js';
import { ENGINE_VERSION } from './engineVersion.js';
import { PACK_LIMITS } from './feedbackPack.js';

/**
 * Learner slide feedback (W4). Pure helpers plus thin ProgressStore wrappers.
 *
 * SAFETY: `text` and `beatExcerpt` are stored as PLAIN TEXT, never HTML.
 * Every renderer (flag sheet, outbox) must escape them before innerHTML
 * (invariant 6). Nothing here sends anything: the parent opens the URL.
 * Output never contains profileId or any learner name.
 */

// 'general' (Q-131 F7): a comment on a whole lesson (lessonId set) or a whole
// course (no lessonId), not tied to one slide.
export const KINDS = ['typo', 'confusing', 'wrong', 'broken', 'idea', 'general'];
export const SLIDE_KINDS = KINDS.filter((k) => k !== 'general');
export const STATUSES = ['draft', 'sent', 'dismissed'];
// 'file': sent as a feedback pack (shared or saved as a file).
export const VIAS = ['github', 'email', 'copy', 'file'];
export const MAX_SHOTS = PACK_LIMITS.shotsPerItem;
export const SHOT_MAX_SIDE = 1280;
export const SHOT_QUALITY = 0.8;
export { buildPack, scopeOf, PACK_LIMITS } from './feedbackPack.js';
export const MAX_TEXT = 1000;
export const MAX_EXCERPT = 160;
export const MAX_TITLE = 120;

// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g;

const clean = (v, max) => String(v ?? '').replace(CONTROL, '').replace(/\s+/g, ' ').trim().slice(0, max);
const orNull = (v) => (typeof v === 'string' && v.trim() ? v.trim() : null);
const isBlob = (b) => typeof Blob !== 'undefined' && b instanceof Blob;

/** Pictures kept on a row: re-encoded JPEG Blobs only, at most MAX_SHOTS.
 *  Anything else (a backup restored from JSON turns a Blob into {}) is dropped. */
export function cleanShots(shots) {
  if (!Array.isArray(shots)) return [];
  return shots.filter((s) => s && isBlob(s.blob) && s.type === 'image/jpeg')
    .slice(0, MAX_SHOTS)
    .map((s) => ({ type: 'image/jpeg', w: Number.isInteger(s.w) ? s.w : 0, h: Number.isInteger(s.h) ? s.h : 0, blob: s.blob }));
}

const CTX_MODES = ['text', 'narrated', 'focus'];
/** The view the learner was in (F3). Every field optional, all short strings. */
export function cleanContext(c) {
  if (!c || typeof c !== 'object') return null;
  const out = {
    mode: CTX_MODES.includes(c.mode) ? c.mode : null,
    lessonMode: clean(c.lessonMode, 20) || null,
    look: clean(c.look, 40) || null,
    theme: c.theme === 'light' || c.theme === 'dark' ? c.theme : null,
    viewport: /^\d{2,5}x\d{2,5}$/.test(String(c.viewport || '')) ? c.viewport : null,
    browser: clean(c.browser, 20) || null,
  };
  return Object.values(out).some((v) => v != null) ? out : null;
}

/** Browser family from a user agent string (no version, nothing identifying). */
export function browserFamily(ua = '') {
  const u = String(ua);
  if (/SamsungBrowser/i.test(u)) return 'samsung';
  if (/Edg\//.test(u)) return 'edge';
  if (/OPR\/|Opera/.test(u)) return 'opera';
  if (/Firefox\/|FxiOS/.test(u)) return 'firefox';
  if (/Chrome\/|CriOS|Chromium/.test(u)) return 'chrome';
  if (/Safari\//.test(u)) return 'safari';
  return 'other';
}

/** Look, theme, viewport and browser of this page now; `mode` comes from the lesson. */
export function captureContext(extra = {}) {
  const doc = typeof document !== 'undefined' ? document.documentElement : null;
  const win = typeof window !== 'undefined' ? window : null;
  return cleanContext({
    ...extra,
    look: doc?.getAttribute('data-look') || null,
    theme: doc?.getAttribute('data-theme') || null,
    viewport: win ? `${Math.round(win.innerWidth)}x${Math.round(win.innerHeight)}` : null,
    browser: browserFamily(typeof navigator !== 'undefined' ? navigator.userAgent : ''),
  });
}

/** Validate and build a feedback row (not yet saved). Throws on bad input. */
export function buildRow(input = {}) {
  if (!input.profileId) throw new Error('feedback: profileId required');
  if (!KINDS.includes(input.kind)) throw new Error('feedback: bad kind');
  const text = String(input.text ?? '').replace(CONTROL, '').trim().slice(0, MAX_TEXT);
  return {
    profileId: input.profileId,
    feedbackId: `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
    bundleId: orNull(input.bundleId),
    lessonId: orNull(input.lessonId),
    blockId: orNull(input.blockId),
    blockRef: orNull(input.blockRef),
    beatIndex: Number.isInteger(input.beatIndex) && input.beatIndex >= 0 ? input.beatIndex : null,
    beatExcerpt: clean(input.beatExcerpt, MAX_EXCERPT),
    // Human-readable context for the outbox and the issue title (additive,
    // optional: rows saved before these existed simply lack them).
    lessonTitle: clean(input.lessonTitle, MAX_TITLE) || null,
    slideNumber: Number.isInteger(input.slideNumber) && input.slideNumber > 0 ? input.slideNumber : null,
    kind: input.kind,
    text,
    // Q-131: the view at flag time, and optional pictures (Blobs; see cleanShots).
    context: cleanContext(input.context),
    shots: cleanShots(input.shots),
    contentVersion: orNull(input.contentVersion),
    engineVersion: ENGINE_VERSION,
    createdAt: new Date().toISOString(),
    status: 'draft',
    sentAt: null,
    sentVia: null,
  };
}

/** Validate, sanitise and save. Resolves to the saved row. */
export async function submit(input) {
  const row = buildRow(input);
  const { ProgressStore } = await import('./ProgressStore.js');
  return ProgressStore.addFeedback(row);
}

export async function list(profileId, opts) {
  const { ProgressStore } = await import('./ProgressStore.js');
  return ProgressStore.listFeedback(profileId, opts);
}

export async function markSent(profileId, ids, via) {
  const { ProgressStore } = await import('./ProgressStore.js');
  for (const id of ids) await ProgressStore.updateFeedbackStatus(profileId, id, 'sent', via);
}

/** Replace a row's pictures (the outbox "remove picture" button). */
export async function setShots(profileId, id, shots) {
  const { ProgressStore } = await import('./ProgressStore.js');
  return ProgressStore.setFeedbackShots(profileId, id, cleanShots(shots));
}

export async function dismiss(profileId, id) {
  const { ProgressStore } = await import('./ProgressStore.js');
  return ProgressStore.updateFeedbackStatus(profileId, id, 'dismissed', null);
}

export async function remove(profileId, id) {
  const { ProgressStore } = await import('./ProgressStore.js');
  return ProgressStore.deleteFeedback(profileId, id);
}

/** @returns {Map<string, object[]>} rows grouped by bundleId ('' for none), order kept. */
export function groupOutbox(rows) {
  const out = new Map();
  for (const r of rows || []) {
    const k = r.bundleId || '';
    if (!out.has(k)) out.set(k, []);
    out.get(k).push(r);
  }
  return out;
}

/** Where a course's feedback can go. Either may be null. */
export function routeFor(manifest, sourceUrl = '') {
  const meta = readCourseMeta(manifest, sourceUrl);
  return {
    github: meta.repository.issues || null,
    email: meta.authors.find((a) => a.email)?.email || null,
  };
}

// Minimal markdown hardening: neutralise mentions, HTML and link syntax.
const md = (s) => String(s ?? '')
  .replace(CONTROL, '')
  .replace(/[\\`*_<>[\]]/g, (c) => `\\${c}`)
  .replace(/@/g, '@​')
  .replace(/#(?=\d)/g, '#​');

const slideLabel = (it) => {
  const id = it.blockId || it.blockRef || '';
  const beat = Number.isInteger(it.beatIndex) ? `beat ${it.beatIndex + 1}` : '';
  return [id, beat].filter(Boolean).join(', ') || 'unknown';
};

function itemMarkdown(it) {
  const lines = [`- **${md(it.kind)}** - lesson: ${md(it.lessonId || 'unknown')}; slide: ${md(slideLabel(it))}`];
  if (it.beatExcerpt) lines.push(`  > ${md(it.beatExcerpt)}`);
  if (it.text) lines.push(`  ${md(it.text).replace(/\n+/g, ' ')}`);
  lines.push(`  (content ${md(it.contentVersion || 'n/a')}, engine ${md(it.engineVersion || 'n/a')})`);
  return lines.join('\n');
}

function issueTitle(items) {
  const ids = [...new Set(items.map((i) => i.lessonTitle || i.lessonId).filter(Boolean))];
  const what = ids.length === 1 ? ids[0] : ids.length ? `${ids.length} lessons` : 'course';
  return `Learner feedback: ${clean(what, 80)} (${items.length} item${items.length === 1 ? '' : 's'})`;
}

const issueUrl = (base, items) => `${base.replace(/\/+$/, '')}/new?title=${encodeURIComponent(issueTitle(items))}&body=${encodeURIComponent(items.map(itemMarkdown).join('\n\n'))}`;

/**
 * GitHub new-issue URLs for `items`, split so each stays within maxUrlLength.
 * A single item longer than the limit gets its own URL with text trimmed to fit.
 * @returns {{url: string, items: object[]}[]}
 */
export function buildIssueUrls(issuesUrl, items, { maxUrlLength = 7000 } = {}) {
  if (!issuesUrl || !items?.length) return [];
  const out = [];
  let cur = [];
  const flush = () => { if (cur.length) { out.push({ url: issueUrl(issuesUrl, cur), items: cur }); cur = []; } };
  for (const it of items) {
    let item = it;
    if (issueUrl(issuesUrl, [item]).length > maxUrlLength) {
      let t = item.text || '';
      while (t.length > 20 && issueUrl(issuesUrl, [{ ...item, text: t, beatExcerpt: '' }]).length > maxUrlLength) t = t.slice(0, Math.floor(t.length * 0.8));
      item = { ...item, text: t, beatExcerpt: '' };
    }
    if (cur.length && issueUrl(issuesUrl, [...cur, item]).length > maxUrlLength) flush();
    cur.push(item);
  }
  flush();
  return out;
}

/** Plain text for copy / email. */
export function buildPlainText(items) {
  return (items || []).map((it, i) => {
    const parts = [`${i + 1}. [${it.kind}] lesson: ${it.lessonId || 'unknown'}; slide: ${slideLabel(it)}`];
    if (it.beatExcerpt) parts.push(`   "${it.beatExcerpt}"`);
    if (it.text) parts.push(`   ${it.text}`);
    parts.push(`   (content ${it.contentVersion || 'n/a'}, engine ${it.engineVersion || 'n/a'})`);
    return parts.join('\n');
  }).join('\n\n');
}

/** mailto: link; body truncated so the link stays usable. */
export function buildMailto(email, items, { maxLength = 1800 } = {}) {
  if (!email) return null;
  const subject = `Learner feedback (${(items || []).length} item${(items || []).length === 1 ? '' : 's'})`;
  const head = `mailto:${encodeURIComponent(email).replace(/%40/g, '@')}?subject=${encodeURIComponent(subject)}&body=`;
  let body = buildPlainText(items);
  while (body && head.length + encodeURIComponent(body).length > maxLength) {
    body = `${body.slice(0, Math.floor(body.length * 0.85)).trimEnd()}...`;
    if (body.length < 10) break;
  }
  return head + encodeURIComponent(body);
}

/* ---- Pictures (browser only) ---------------------------------------- */

/**
 * Re-encode a picked image: decode, draw on an opaque canvas (a transparent
 * PNG would turn black in JPEG), scale to SHOT_MAX_SIDE on the long side and
 * save as JPEG at SHOT_QUALITY. The original bytes are never kept, which also
 * drops EXIF and GPS. Uses createImageBitmap (no blob: URL: the app CSP has
 * no blob: in img-src). Resolves to {type, w, h, blob}; throws when the file
 * is not a readable image.
 */
export async function reencodeImage(file, { maxSide = SHOT_MAX_SIDE, quality = SHOT_QUALITY } = {}) {
  if (!isBlob(file) || (file.type && !/^image\//.test(file.type))) throw new Error('feedback: not an image');
  const bmp = await createImageBitmap(file);
  try {
    const k = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
    const w = Math.max(1, Math.round(bmp.width * k));
    const h = Math.max(1, Math.round(bmp.height * k));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const g = canvas.getContext('2d');
    // Canvas paint, not a theme colour: JPEG has no alpha, white is the
    // neutral matte for a screenshot with transparent parts.
    g.fillStyle = 'white';
    g.fillRect(0, 0, w, h);
    g.drawImage(bmp, 0, 0, w, h);
    const blob = await new Promise((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error('feedback: encode failed'))), 'image/jpeg', quality));
    return { type: 'image/jpeg', w, h, blob };
  } finally {
    bmp.close?.();
  }
}

/** Blob -> data: URL (thumbnails and the pack; the app CSP allows data: images). */
export function blobToDataUrl(blob) {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result));
    r.onerror = () => rej(r.error || new Error('read failed'));
    r.readAsDataURL(blob);
  });
}
