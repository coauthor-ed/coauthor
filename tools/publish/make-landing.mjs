#!/usr/bin/env node
// make-landing.mjs: write a showcase index.html into each staged course repo
// (task Q-53a, spec docs/sprints/wip/november-plan/specs/W-share.md).
//
// The page is the link a teacher shares (WhatsApp, a class group): it shows the
// course, lists its modules, and sends the learner into the engine with the
// add-course deep link
//   <engine>#/add?src=<encodeURIComponent(bundle base URL)>[&module=<moduleId>]
// and, as a second action on the hero and on every module card, the try-first link
//   <engine>#/taste?src=<encodeURIComponent(bundle base URL)>&module=<moduleId>
// It is one self-contained file: inline CSS, inline fonts (SIL OFL, from the
// engine's vendor/fonts), an inline SVG QR of its own URL drawn at build time
// (qr-encode.mjs, MIT), and a few lines of inline script for Share / Copy. It
// makes no request outside the course repo. The raw JSON hosting is untouched.
//
// Inputs per folder: bundle-manifest.json, each source's manifest.json and its
// module JSON files. Optional landing fields (bundle-manifest.json first, else
// the first course manifest that has them; paths relative to that file):
//   blurb {en}, description {en}, highlights [{en}], screenshots [path], screencast path, cover path
// Derived from the content (src/core/showcaseMeta.js, shared with Discover): Narrated, the syllabus line.
// A bundle of several courses also uses each course's own cover, captioned screenshots and estHours
// (module cards, the hero mosaic, the rail). Missing fields fall back to a generated description and cover.
// Tokens and stylesheet: landing-style.mjs.
//
// Usage:
//   node coauthor/tools/publish/make-landing.mjs                 # the 6 default folders
//   node coauthor/tools/publish/make-landing.mjs --root DIR a b  # named folders under DIR
//   options: --origin https://coauthor-ed.github.io  --engine <url>  --no-fonts  --dry-run  --no-cover-jpg
// A folder with no cover of its own also gets cover.jpg (1200x630, <=150 KB):
// the generated cover drawn by Playwright, used as og:image so a WhatsApp
// link shows a picture. --no-cover-jpg skips it (the page then has no og:image).
// Rerun after every staging (stage-all.sh rewrites the folders but keeps index.html).

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { qrSvg } from './qr-encode.mjs';
// Store-page fields and derived facts, shared with the engine's Discover (Q-47).
import { tokens, CSS as PAGE_CSS, themeColor } from './landing-style.mjs';
import { readShowcase, deriveFacts, syllabusAlignment, INDEPENDENCE_NOTE } from '../../src/core/showcaseMeta.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ENGINE_ROOT = path.resolve(HERE, '..', '..');
const DEFAULT_FOLDERS = ['cbse-grade9-science', 'cbse-grade9-science-advanced', 'cbse-grade9-maths', 'cbse-grade9-maths-advanced', 'cbse-grade9-sst', 'college-epidemiology', 'flame-and-seed', 'meaning-map', 'curiosity-arcade'];

// ---------- args ----------
const args = process.argv.slice(2);
const opt = { root: '/workspace/untracked/publish-staging', origin: 'https://coauthor-ed.github.io', engine: null, fonts: true, dry: false, coverJpg: true, folders: [] };
for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if (a === '--root') opt.root = args[++i];
  else if (a === '--origin') opt.origin = args[++i].replace(/\/+$/, '');
  else if (a === '--engine') opt.engine = args[++i];
  else if (a === '--no-fonts') opt.fonts = false;
  else if (a === '--dry-run') opt.dry = true;
  else if (a === '--no-cover-jpg') opt.coverJpg = false;
  else if (a === '-h' || a === '--help') { console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(1, 28).join('\n')); process.exit(0); }
  else opt.folders.push(a);
}
if (!opt.engine) opt.engine = `${opt.origin}/coauthor/`;
if (!opt.folders.length) opt.folders = DEFAULT_FOLDERS;

// ---------- helpers ----------
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Learner-facing text from an i18n field ({en}) or a plain string; anything else is ignored.
const t = (v) => (v && typeof v === 'object' ? (typeof v.en === 'string' ? v.en : '') : typeof v === 'string' ? v : '').trim();
const readJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const tryJson = (p) => { try { return readJson(p); } catch { return null; } };
// Non-ASCII -> numeric entity, so the written file is ASCII-clean.
const asciiOnly = (html) => html.replace(/[^\x00-\x7f]/gu, (c) => `&#x${c.codePointAt(0).toString(16)};`);
const hash = (s) => { let h = 2166136261; for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
const trunc = (s, n) => (s.length <= n ? s : s.slice(0, n - 1).replace(/\s+\S*$/, '') + '...');

// A bundle-relative asset path: no scheme, no "..", no leading slash, safe characters only.
function safeAsset(p, kinds) {
  if (typeof p !== 'string') return null;
  const s = p.trim().replace(/^\.\//, '');
  if (!s || s.startsWith('/') || /^[a-z]+:/i.test(s) || s.split('/').includes('..')) return null;
  if (!/^[A-Za-z0-9._\-/]+$/.test(s)) return null;
  if (!kinds.test(s)) return null;
  return s;
}
const IMG = /\.(jpe?g|png|webp)$/i;
const VID = /\.(mp4|webm)$/i;

// Pixel size of a local image or clip, read from its header (JPEG SOF, PNG IHDR,
// WebM PixelWidth/PixelHeight, MP4 tkhd). Null when unknown. Used to give each
// "A look inside" tile its real aspect, so a portrait phone screencast is shown
// as a phone-sized tile, not stretched to the page width (Q-100e).
function mediaSize(file) {
  let b;
  try { const fd = fs.openSync(file, 'r'); b = Buffer.alloc(65536); const n = fs.readSync(fd, b, 0, b.length, 0); fs.closeSync(fd); b = b.subarray(0, n); } catch { return null; }
  const ok = (w, h) => (w > 0 && h > 0 ? { w, h } : null);
  if (b[0] === 0x89 && b.toString('latin1', 1, 4) === 'PNG') return ok(b.readUInt32BE(16), b.readUInt32BE(20));
  if (b[0] === 0xff && b[1] === 0xd8) {
    for (let i = 2; i + 9 < b.length;) {
      if (b[i] !== 0xff) { i++; continue; }
      const m = b[i + 1];
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return ok(b.readUInt16BE(i + 7), b.readUInt16BE(i + 5));
      i += 2 + b.readUInt16BE(i + 2);
    }
    return null;
  }
  if (b.readUInt32BE(0) === 0x1a45dfa3) { // EBML (WebM): first video track's PixelWidth (B0) / PixelHeight (BA)
    const num = (id) => { const i = b.indexOf(Buffer.from([id])); for (let j = i; j >= 0 && j + 2 < b.length; j = b.indexOf(Buffer.from([id]), j + 1)) { const len = b[j + 1]; if (len >= 0x81 && len <= 0x84) { let v = 0; for (let k = 0; k < len - 0x80; k++) v = v * 256 + b[j + 2 + k]; if (v > 0 && v < 10000) return v; } } return 0; };
    return ok(num(0xb0), num(0xba));
  }
  const tk = b.indexOf('tkhd'); // MP4: the first track header with a non-zero size
  for (let i = tk; i > 0; i = b.indexOf('tkhd', i + 4)) {
    const v1 = b[i + 4] === 1; const at = i + 4 + (v1 ? 88 : 76);
    if (at + 8 <= b.length) { const r = ok(b.readUInt32BE(at) >>> 16, b.readUInt32BE(at + 4) >>> 16); if (r) return r; }
  }
  return null;
}

// ---------- data ----------
const SUBJECT_NAMES = { science: 'Science', mathematics: 'Mathematics', maths: 'Mathematics', 'social-science': 'Social Science', sst: 'Social Science', epidemiology: 'Epidemiology', computing: 'Computing', chemistry: 'Chemistry', biology: 'Biology', physics: 'Physics' };
// Spellings of one subject -> the key its glyph and accent are filed under.
const SUBJECT_KEYS = { maths: 'mathematics', sst: 'social-science', physics: 'science' };

function loadFolder(dir) {
  const bm = readJson(path.join(dir, 'bundle-manifest.json'));
  const courses = [];
  for (const src of bm.sources || []) {
    const rel = String(src.manifestUrl || '');
    if (/^[a-z]+:/i.test(rel)) continue; // only bundle-local sources are described
    const mp = path.join(dir, rel);
    const m = tryJson(mp);
    if (!m) { console.warn(`  ! cannot read ${rel}`); continue; }
    const cdir = path.dirname(mp);
    const sc = readShowcase(m);
    const cbase = path.relative(dir, cdir).split(path.sep).join('/');
    // A path from this course's manifest, as a bundle-relative path; null when the file is not there.
    const own = (p) => { const full = p ? (cbase ? cbase + '/' : '') + p : null; return full && fs.existsSync(path.join(dir, full)) ? full : null; };
    const subject = (m.subjects || [])[0] || m.subject || '';
    const modules = [];
    for (const modRel of m.modules || []) {
      const mod = tryJson(path.join(cdir, modRel));
      if (!mod || !mod.id) continue;
      const lessonJsons = (mod.lessons || []).map((l) => (l.lessonRef ? tryJson(path.join(cdir, l.lessonRef)) : null));
      const lessons = (mod.lessons || []).map((l, i) => t(l.title) || t((lessonJsons[i] || {}).title)).filter(Boolean);
      const facts = deriveFacts(lessonJsons);
      const alignment = syllabusAlignment(facts.chapterIds, { board: m.board, grade: m.grade, subject: (m.subjects || [])[0] || m.subject });
      modules.push({ id: String(mod.id), title: t(mod.title) || t(m.title), description: t(mod.description), lessons, look: mod.look || null,
        blurb: sc.blurb, subject: SUBJECT_KEYS[subject] || subject, tasteCount: sc.taste ? (sc.taste.byModule[String(mod.id)] || sc.taste.all).length : 0, narrated: facts.narrated, chapterIds: facts.chapterIds, alignment });
    }
    // The course's cover, hours and blurb describe a module only when it is the course's only module;
    // with several, repeating one blurb on every card says nothing (the module's own description shows instead).
    if (modules.length === 1) { modules[0].cover = own(sc.cover); modules[0].hours = sc.estHours; }
    else for (const mm of modules) mm.blurb = '';
    courses.push({ rel, dir: cbase, m, sc, own, modules, hasSims: fs.existsSync(path.join(cdir, 'simulations')) });
  }
  // Optional landing fields: bundle manifest first, else the first course that has them.
  // A store field of one course stands for the bundle only when it is the only course (Q-47:
  // every module now carries its own cover and shots); description keeps the old first-course fallback.
  const pick = (key) => {
    if (bm[key] !== undefined) return { v: bm[key], base: '' };
    if (courses.length > 1 && key !== 'description') return { v: undefined, base: '' };
    for (const c of courses) if (c.m[key] !== undefined) return { v: c.m[key], base: c.dir ? c.dir + '/' : '' };
    return { v: undefined, base: '' };
  };
  const asset = (key, kinds) => {
    const { v: raw, base } = pick(key);
    const v = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw.src : raw; // { src, poster } form
    const s = safeAsset(v, kinds);
    if (v !== undefined && !s) console.warn(`  ! ${key}: ignored unsafe or unsupported path ${JSON.stringify(v)}`);
    if (!s) return null;
    const full = base + s;
    if (!fs.existsSync(path.join(dir, full))) { console.warn(`  ! ${key}: ${full} not found, skipped`); return null; }
    return full;
  };
  // The clip's own poster ({ src, poster } form), when it has one and it exists.
  const castPoster = () => {
    const { v: raw, base } = pick('screencast');
    const p = raw && typeof raw === 'object' && !Array.isArray(raw) ? safeAsset(raw.poster, IMG) : null;
    return p && fs.existsSync(path.join(dir, base + p)) ? base + p : null;
  };
  const shotsField = pick('screenshots');
  const shots = (Array.isArray(shotsField.v) ? shotsField.v : []).map((p) => {
    const s = safeAsset(p && typeof p === 'object' ? p.src : p, IMG); // path or { src, caption }
    if (!s) { console.warn(`  ! screenshots: ignored ${JSON.stringify(p)}`); return null; }
    const full = shotsField.base + s;
    if (!fs.existsSync(path.join(dir, full))) { console.warn(`  ! screenshots: ${full} not found, skipped`); return null; }
    return { src: full, caption: p && typeof p === 'object' ? t(p.caption) : '', from: '' };
  }).filter(Boolean).slice(0, 12);
  // No list for the bundle: show the courses' own captioned shots, the first of each
  // (then the second of each while there are fewer than 6), named after their module.
  if (!shots.length && courses.length > 1) {
    for (let k = 0; k < 2 && shots.length < (k ? 6 : 10); k++) for (const c of courses) {
      const sh = c.sc.screenshots[k];
      const full = sh ? c.own(sh.src) : null;
      if (full && shots.length < 10) shots.push({ src: full, caption: sh.caption, from: c.modules.length === 1 ? c.modules[0].title : t(c.m.title) });
    }
  }
  // Hours for the whole bundle: its own figure, else the sum, only when every course gives one.
  const perCourse = courses.map((c) => c.sc.estHours);
  const hours = Number.isFinite(bm.estHours) && bm.estHours > 0 ? bm.estHours
    : perCourse.length && perCourse.every((h) => h > 0) ? perCourse.reduce((a, b) => a + b, 0) : null;
  const hl = pick('highlights').v;
  const highlights = (Array.isArray(hl) ? hl : []).map(t).filter(Boolean).slice(0, 8);

  const first = (courses[0] || {}).m || {};
  const modules = courses.flatMap((c) => c.modules);
  const lessonCount = modules.reduce((n, m) => n + m.lessons.length, 0);
  const audience = courses.some((c) => c.m.audience === 'college') ? 'college' : 'school';
  const look = audience === 'college' || modules.some((m) => m.look === 'plain') ? 'plain' : 'quill';
  const subjects = [...new Set(courses.flatMap((c) => c.m.subjects || (c.m.subject ? [c.m.subject] : [])))];
  const subject = subjects[0] || '';
  const grade = first.grade;
  const board = first.board || '';
  const repo = (first.repository && typeof first.repository.url === 'string' && /^https:\/\//.test(first.repository.url)) ? first.repository : null;
  return {
    bm, courses, modules, lessonCount, audience, look, subject, subjects, grade, board, repo,
    title: t(bm.title) || t(first.title) || path.basename(dir),
    blurb: t(pick('blurb').v),
    narrated: modules.some((m) => m.narrated),
    alignment: syllabusAlignment(modules.flatMap((m) => m.chapterIds), { board: first.board, grade: first.grade, subject: subjects[0] }),
    description: t(pick('description').v),
    highlights, shots, hours,
    screencast: asset('screencast', VID),
    screencastPoster: castPoster(),
    cover: asset('cover', IMG),
    license: typeof first.license === 'string' ? first.license : '',
    version: typeof first.version === 'string' ? first.version : '',
    updatedAt: typeof first.updatedAt === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(first.updatedAt) ? first.updatedAt : '',
    accent: typeof first.accent === 'string' ? first.accent : 'blue',
    features: {
      sims: courses.some((c) => c.hasSims),
      practice: courses.some((c) => c.m.features && c.m.features.practice),
      games: courses.some((c) => c.m.features && c.m.features.games),
      tests: courses.some((c) => Array.isArray(c.m.tests) && c.m.tests.length),
    },
  };
}

function audienceLabel(d) {
  if (d.audience === 'college') return 'College and university';
  const parts = [];
  if (d.board) parts.push(d.board);
  if (d.grade !== undefined && d.grade !== null && d.grade !== '') parts.push(`Class ${d.grade}`);
  return parts.join(' ') || 'School';
}

function makeDescription(d) {
  if (d.description) return d.description;
  if (d.modules.length === 1 && d.modules[0].description) return d.modules[0].description;
  const subj = SUBJECT_NAMES[d.subject] || d.subject;
  const bits = [];
  if (d.features.sims) bits.push('interactive simulations');
  if (d.features.practice) bits.push('practice questions');
  if (d.features.tests) bits.push('chapter tests');
  if (d.features.games && d.look === 'quill') bits.push('quick review games');
  const list = bits.length > 1 ? `${bits.slice(0, -1).join(', ')} and ${bits[bits.length - 1]}` : bits[0] || 'clear explanations';
  const who = d.audience === 'college' ? '' : ` for ${audienceLabel(d)}`;
  return `${subj ? subj + ' lessons' : 'Lessons'}${who}, with ${list}.`;
}

// ---------- art ----------
const ICONS = {
  // 48x48 line glyphs, stroke = currentColor. Chunky, round caps.
  science: '<path d="M18 5h12M21 5v13L9.5 37.5A4.5 4.5 0 0 0 13.4 44h21.2a4.5 4.5 0 0 0 3.9-6.5L27 18V5"/><path class="fill" d="M13.6 31h20.8l3.6 6.7a2.4 2.4 0 0 1-2.1 3.5H12.1a2.4 2.4 0 0 1-2.1-3.5z"/><circle class="fill" cx="21" cy="25" r="1.8"/><circle class="fill" cx="27" cy="21" r="1.4"/>',
  mathematics: '<path d="M8 14h12M14 8v12M28 14h12M9 30l10 10M19 30L9 40M28 32h12M28 39h12"/>',
  'social-science': '<circle cx="24" cy="24" r="18"/><path d="M6 24h36M24 6c-6 5-8.5 11-8.5 18S18 37 24 42M24 6c6 5 8.5 11 8.5 18S30 37 24 42M9 14.5h30M9 33.5h30"/>',
  epidemiology: '<path d="M6 42h36M10 42V30M17 42V20M24 42V12M31 42V22M38 42V33"/><path d="M8 26C14 22 18 10 24 8s11 12 16 20" stroke-dasharray="0.1 5"/>',
  computing: '<circle cx="12" cy="13" r="4"/><circle cx="36" cy="11" r="4"/><circle cx="24" cy="25" r="5"/><circle cx="12" cy="38" r="4"/><circle cx="36" cy="37" r="4"/><path d="M15 16l5.500 5.500M33 14l-5.500 7M20.500 29L15 35M28 28.500l5.500 5.500"/>',
  chemistry: '<path d="M24 5c2 8 11 12 11 23a11 11 0 0 1-22 0c0-5 2.500-8 5-11 1 3 2.500 4.500 4 5 .5-6-.5-11 2-17z"/><path class="fill" d="M24 40c-2.800 0-4.500-2-4.500-4.500 0-2.500 2.200-4 4.500-7 2.300 3 4.500 4.500 4.500 7 0 2.500-1.700 4.500-4.500 4.500z"/>',
  biology: '<path d="M24 43V22M24 31c-9 1-14-4-15-13 9-1 14 4 15 13zM24 24c0-9 5-14 14-14 0 9-5 14-14 14z"/>',
  default: '<path d="M24 12c-5-4-11-5-18-4v29c7-1 13 0 18 4 5-4 11-5 18-4V8c-7-1-13 0-18 4zM24 12v29"/>',
};
const icon = (subject, cls = '') => `<svg class="glyph ${cls}" viewBox="0 0 48 48" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round">${ICONS[subject] || ICONS.default}</svg>`;

// Quill: a small lit world. A shelf of books (one per module) and the subject's
// emblem as the hero; sun by day, moon and stars by night (tokens flip).
function quillCover(d) {
  const h = hash(d.bm.bundleManifestId || d.title);
  const n = Math.max(4, Math.min(8, d.modules.length));
  const books = [];
  let x = 36;
  for (let i = 0; i < n; i++) {
    const r = (h >>> (i * 3)) & 7;
    const w = 26 + (r % 3) * 6;
    const ht = 118 + ((r * 19 + i * 23) % 70);
    const col = `var(--s${(i % 6) + 1})`;
    const lean = i === n - 1;
    const y = 300 - ht;
    const g = `<g class="book"${lean ? ` transform="rotate(14 ${x + w} 300)"` : ''}>`
      + `<rect x="${x}" y="${y}" width="${w}" height="${ht}" rx="6" style="fill:${col};stroke:color-mix(in srgb, ${col} 62%, var(--lip-ink))" stroke-width="3"/>`
      + `<rect x="${x + 5}" y="${y + 6}" width="5" height="${ht - 12}" rx="2.5" style="fill:var(--on-fill)" opacity=".28"/>`
      + `<rect x="${x + 3}" y="${y + 18}" width="${w - 6}" height="5" rx="2" style="fill:color-mix(in srgb, ${col} 55%, var(--on-fill))"/>`
      + `<rect x="${x + 3}" y="${y + ht - 26}" width="${w - 6}" height="5" rx="2" style="fill:color-mix(in srgb, ${col} 55%, var(--on-fill))"/>`
      + '</g>';
    books.push(g);
    x += w + (lean ? 12 : 3);
  }
  const stars = [[150, 60], [228, 40], [300, 96], [376, 34], [520, 70], [556, 150], [262, 150], [180, 128]]
    .map(([sx, sy], i) => `<circle cx="${sx}" cy="${sy}" r="${i % 3 ? 2 : 3}"/>`).join('');
  const glyph = (ICONS[d.subject] || ICONS.default).replace(/<path class="fill"/g, '<path class="fill" fill="currentColor" stroke="none"').replace(/<circle class="fill"/g, '<circle class="fill" fill="currentColor" stroke="none"');
  const grade = d.grade !== undefined && d.grade !== null && d.grade !== '' ? `Class ${d.grade}` : (SUBJECT_NAMES[d.subject] || '');
  return `<svg class="cover-art" viewBox="0 0 600 400" preserveAspectRatio="xMidYMid slice" role="img" aria-label="${esc(d.title)}">
<defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:var(--sky-top)"/><stop offset="1" style="stop-color:var(--sky-bottom)"/></linearGradient>
<radialGradient id="glow" cx=".5" cy=".5" r=".5"><stop offset="0" style="stop-color:var(--sun)" stop-opacity=".55"/><stop offset="1" style="stop-color:var(--sun)" stop-opacity="0"/></radialGradient></defs>
<rect width="600" height="400" fill="url(#sky)"/>
<g class="stars" style="fill:var(--star)">${stars}</g>
<g class="clouds" style="fill:var(--cloud)"><rect x="196" y="70" width="92" height="26" rx="13"/><rect x="220" y="56" width="44" height="30" rx="15"/><rect x="470" y="118" width="70" height="20" rx="10"/></g>
<circle cx="92" cy="86" r="78" fill="url(#glow)"/>
<circle cx="92" cy="86" r="32" style="fill:var(--sun)"/>
<circle class="moon-cut" cx="108" cy="76" r="27" style="fill:var(--sky-top)"/>
<ellipse cx="300" cy="352" rx="290" ry="26" style="fill:var(--floor-shade)"/>
<rect x="20" y="300" width="560" height="26" rx="10" style="fill:var(--shelf)"/>
<rect x="20" y="318" width="560" height="10" rx="5" style="fill:var(--shelf-lip)"/>
<rect x="34" y="304" width="532" height="5" rx="2.5" style="fill:var(--on-fill)" opacity=".22"/>
${books.join('\n')}
<g transform="translate(436 188)">
<circle r="112" style="fill:var(--sun)" opacity=".18"/>
<circle r="96" style="fill:var(--emblem);stroke:var(--emblem-rim)" stroke-width="6"/>
<circle r="80" style="fill:var(--emblem-face)"/>
<path d="M-62 -38 A 74 74 0 0 1 -14 -72" fill="none" style="stroke:var(--on-fill)" stroke-width="7" stroke-linecap="round" opacity=".55"/>
<g transform="translate(-48 -58) scale(2)" style="color:var(--primary)" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round">${glyph}</g>
<g class="em-label" transform="translate(0 66)"><rect x="-56" y="-18" width="112" height="40" rx="20" style="fill:var(--primary-lip)"/><rect x="-56" y="-22" width="112" height="38" rx="19" style="fill:var(--primary)"/><text y="5" text-anchor="middle" class="cover-pill">${esc(grade)}</text></g>
</g>
</svg>`;
}

// Plain: an editorial cover. Navy field, brass rules, serif title, and a
// small data motif (an epidemic-curve histogram) hashed from the bundle id.
function plainCover(d) {
  const h = hash(d.bm.bundleManifestId || d.title);
  const bars = [];
  const N = 22;
  for (let i = 0; i < N; i++) {
    const p = (i + 0.5) / N;
    const base = Math.exp(-Math.pow((p - 0.38) / 0.17, 2)) * 0.85 + Math.exp(-Math.pow((p - 0.74) / 0.1, 2)) * 0.35;
    const jitter = (((h >>> (i % 24)) & 7) - 3.5) * 0.025;
    const v = Math.max(0.05, Math.min(1, base + jitter + 0.05));
    bars.push(`<rect x="${(i * 18 + 2).toFixed(1)}" y="${(120 - v * 110).toFixed(1)}" width="14" height="${(v * 110).toFixed(1)}"${i === 8 ? ' class="mark"' : ''}/>`);
  }
  return `<div class="cover-plain" role="img" aria-label="${esc(d.title)}">
<div class="cp-frame"></div>
<p class="cp-kicker">${esc(SUBJECT_NAMES[d.subject] || 'Course')}</p>
<p class="cp-title">${esc(d.title)}</p>
<p class="cp-sub">${esc(plural(d.lessonCount, 'lesson'))} &middot; CoAuthor</p>
<svg class="cp-chart" viewBox="0 0 396 132" preserveAspectRatio="none" aria-hidden="true"><line x1="0" y1="121" x2="396" y2="121" class="axis"/><g class="bars">${bars.join('')}</g><line x1="153" y1="0" x2="153" y2="121" class="annot"/></svg>
</div>`;
}

// ---------- fonts ----------
function fontFaces(look) {
  if (!opt.fonts) return '';
  const f = (fam, file, weight, fmt) => {
    const p = path.join(ENGINE_ROOT, 'vendor', 'fonts', file);
    if (!fs.existsSync(p)) { console.warn(`  ! font ${file} not found; using system fallback`); return ''; }
    return `@font-face{font-family:'${fam}';font-style:normal;font-weight:${weight};font-display:swap;src:url(data:font/${fmt};base64,${fs.readFileSync(p).toString('base64')}) format('${fmt === 'ttf' ? 'truetype' : 'woff2'}')}`;
  };
  if (look === 'plain') return f('Antic Didone', 'antic-didone/antic-didone-regular.ttf', '400', 'ttf');
  return f('Fredoka', 'fredoka/Fredoka-latin.woff2', '400 700', 'woff2') + '\n' + f('Nunito', 'nunito/Nunito-latin.woff2', '400 900', 'woff2');
}

// ---------- page ----------
const ICON_CHECK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12.5l5 5L20 6.5"/></svg>';
const ICON_SHARE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="18" cy="5" r="2.6"/><circle cx="6" cy="12" r="2.6"/><circle cx="18" cy="19" r="2.6"/><path d="M8.3 10.8l7.4-4.4M8.3 13.2l7.4 4.4"/></svg>';
const ICON_ARROW = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';
const ICON_PLUS = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';
const ICON_BOOK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 6c-2.5-2-5.5-2.5-9-2v14c3.5-.5 6.5 0 9 2 2.5-2 5.5-2.5 9-2V4c-3.5-.5-6.5 0-9 2zM12 6v14"/></svg>';
const ICON_OFFLINE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v11M7.5 9.5L12 14l4.5-4.5M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/></svg>';
const ICON_OPEN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>';
const ICON_PLAY = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.500v13a1 1 0 0 0 1.520.850l10.400-6.500a1 1 0 0 0 0-1.700L9.520 4.650A1 1 0 0 0 8 5.500z"/></svg>';
const BRAND_MARK = '<svg class="brand-mark" viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="9"/><path d="M10 22c4-1 9-6 12-13-5 1.5-9 5.5-11 10M10 22l-1.5 2.5" fill="none" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';

export function deepLink(engine, bundleBase, moduleId) {
  return `${engine}#/add?src=${encodeURIComponent(bundleBase)}${moduleId ? `&module=${encodeURIComponent(moduleId)}` : ''}`;
}

export function tasteLink(engine, bundleBase, moduleId) {
  return `${engine}#/taste?src=${encodeURIComponent(bundleBase)}&module=${encodeURIComponent(moduleId)}`;
}

// One hidden sprite per page: the subject glyphs and three quiet patterns, each a
// <symbol> drawn in currentColor, so a card recolours them through its own --mc.
const glyphKey = (s) => (ICONS[s] ? s : 'default');
const symId = (s) => 'g-' + glyphKey(s).replace(/[^a-z]/g, '');
const solidGlyph = (s) => ICONS[glyphKey(s)].replace(/ class="fill"/g, ' fill="currentColor" stroke="none"');
function sprite(subjects) {
  const keys = [...new Set(subjects.map(glyphKey))];
  const glyphs = keys.map((k) => `<symbol id="${symId(k)}" viewBox="0 0 48 48"><g fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round">${solidGlyph(k)}</g></symbol>`).join('');
  let dots = '';
  for (let y = 0; y < 6; y++) for (let x = 0; x < 10; x++) dots += `<circle cx="${16 + x * 32 + (y % 2) * 16}" cy="${15 + y * 30}" r="3.2"/>`;
  let stripes = '';
  for (let k = -5; k < 9; k++) stripes += `<path d="M${k * 40} 180l180-180"/>`;
  let rings = '';
  for (let r = 40; r <= 320; r += 40) rings += `<circle cx="300" cy="0" r="${r}"/>`;
  return `<svg class="sprite" aria-hidden="true" focusable="false"><defs>${glyphs}`
    + `<symbol id="pat0" viewBox="0 0 320 180"><g fill="currentColor">${dots}</g></symbol>`
    + `<symbol id="pat1" viewBox="0 0 320 180"><g fill="none" stroke="currentColor" stroke-width="7">${stripes}</g></symbol>`
    + `<symbol id="pat2" viewBox="0 0 320 180"><g fill="none" stroke="currentColor" stroke-width="5">${rings}</g></symbol>`
    + '</defs></svg>';
}
// Generated art for a module with no cover of its own: tinted panel, one of the
// three patterns (hashed from the module id) and the subject glyph on a disc.
function moduleArt(m) {
  const k = hash(m.id) % 3;
  const left = (hash(m.id) >>> 4) % 2 === 0;
  const cx = left ? 96 : 224;
  return `<svg viewBox="0 0 320 180" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><rect class="mart-bg" width="320" height="180"/><use class="mart-pat" href="#pat${k}" width="320" height="180"/><circle class="mart-disc" cx="${cx}" cy="94" r="48"/><use class="mart-glyph" href="#${symId(m.subject)}" x="${cx - 29}" y="65" width="58" height="58"/></svg>`;
}
const hrs = (h) => String(h < 10 ? Math.round(h * 2) / 2 : Math.round(h));
const imgTag = (src, size, alt, lazy) => `<img src="${esc(src)}" alt="${esc(alt)}" width="${size ? size.w : 1344}" height="${size ? size.h : 768}"${lazy ? ' loading="lazy"' : ''} decoding="async">`;

function render(folder, d) {
  const base = `${opt.origin}/${folder}/`;
  const allLink = deepLink(opt.engine, base, null);
  const tryLink = d.modules.length ? tasteLink(opt.engine, base, d.modules[0].id) : '';
  const desc = makeDescription(d);
  const aud = audienceLabel(d);
  const subjName = (s) => SUBJECT_NAMES[s] || '';
  const subj = d.subjects.slice(0, 2).map(subjName).filter(Boolean).join(' and ');
  const plain = d.look === 'plain';
  const single = d.modules.length === 1;
  const compact = d.modules.length > 16;
  const ogImage = d.cover ? base + d.cover.split('/').map(encodeURIComponent).join('/') : d.ogCover ? base + d.ogCover : '';
  const pageTitle = `${d.title} - CoAuthor`;
  // The hero carries one short line; a longer description moves to the strip under it.
  const lede = d.blurb || (desc.length > 170 ? trunc(desc, 150) : desc);
  const aboutText = desc !== lede ? desc : '';

  const kicker = [`<li class="chip c1">${esc(aud)}</li>`];
  if (subj && !d.title.toLowerCase().includes(subj.toLowerCase())) kicker.push(`<li class="chip">${esc(subj)}</li>`);
  if (d.narrated) kicker.push('<li class="chip">Narrated</li>');

  const stats = [];
  if (!single) stats.push([d.modules.length, 'modules']);
  stats.push([d.lessonCount, d.lessonCount === 1 ? 'lesson' : 'lessons']);
  if (d.hours) stats.push([hrs(d.hours), d.hours === 1 ? 'hour (about)' : 'hours (about)']);
  const trust = ['Free', 'No ads', 'No account', 'Works offline'];

  const facts = [];
  if (d.alignment) facts.push(`<li>${ICON_BOOK}<span>${esc(d.alignment.text)}</span></li>`);
  if (d.license) facts.push(`<li>${ICON_CHECK}<span>Free to use (${esc(d.license.replace(/-/g, ' '))})</span></li>`);
  facts.push(`<li>${ICON_OFFLINE}<span>Saved on your device once added, so it opens without internet</span></li>`);
  const about = `<section class="about band" aria-label="About this course"><div class="wrap about-grid">
${aboutText ? `<p>${esc(aboutText)}</p>` : ''}
<ul class="facts">${facts.join('')}</ul>
</div></section>`;

  // Hero art: the bundle cover; else a mosaic of real module covers; else a drawn cover.
  const covers = d.modules.filter((m) => m.cover);
  let coverHtml;
  let coverAr = '';
  if (d.cover) {
    coverHtml = imgTag(d.cover, d.coverSize, '', false);
    if (d.coverSize) coverAr = ` style="--car:${Math.min(16 / 9, Math.max(4 / 3, d.coverSize.w / d.coverSize.h)).toFixed(3)}"`;
  }
  else if (covers.length >= 2) {
    const n = covers.length;
    const picks = n >= 3 ? [covers[0], covers[Math.floor(n / 2)], covers[n - 1]] : covers.slice(0, 2);
    const cells = picks.map((m) => `<div>${imgTag(m.cover, m.coverSize, '', false)}</div>`);
    const spare = n < 3 ? d.modules.find((m) => !m.cover) : null;
    if (spare) cells.push(`<div style="--mc:var(--s${(d.modules.indexOf(spare) % 6) + 1})">${moduleArt(spare)}</div>`);
    coverHtml = `<div class="mosaic${cells.length === 2 ? ' two' : ''}">${cells.join('')}</div>`;
  } else coverHtml = plain ? plainCover(d) : quillCover(d);

  const card = (m, i) => {
    const pills = [`<li class="pill">${esc(plural(m.lessons.length, 'lesson'))}</li>`];
    if (m.narrated) pills.push('<li class="pill">Narrated</li>');
    if (m.hours) pills.push(`<li class="pill">About ${hrs(m.hours)} ${m.hours === 1 ? 'hour' : 'hours'}</li>`);
    if (m.tasteCount) pills.push(`<li class="pill hi">${esc(plural(m.tasteCount, 'slide'))} to try</li>`);
    const text = m.blurb || m.description;
    const descP = text && text !== desc && text !== d.blurb ? `<p class="desc">${esc(trunc(text, compact ? 130 : 220))}</p>` : '';
    const syl = !compact && !single && m.alignment ? `<p class="syl">${ICON_BOOK}<span>${esc(m.alignment.text)}</span></p>` : '';
    const art = compact || (single && (!m.cover || m.cover === d.cover)) ? '' : (m.cover ? imgTag(m.cover, m.coverSize, '', true) : moduleArt(m));
    const num = single ? '' : `<span class="num" aria-hidden="true">${plain ? String(i + 1).padStart(2, '0') : i + 1}</span>`;
    const lessons = m.lessons.length
      ? `<details class="lessons"${single ? ' open' : ''}><summary>${single ? 'Lessons' : `See the ${esc(plural(m.lessons.length, 'lesson'))}`}</summary><ol>${m.lessons.map((l) => `<li>${esc(l)}</li>`).join('')}</ol></details>`
      : '';
    return `<li class="mod" style="--mc:var(--s${(i % 6) + 1})">
${art ? `<div class="mod-art">${art}${num}</div>` : ''}
<div class="mod-body">
<div class="mod-title">${art ? '' : num}<h3>${esc(m.title)}</h3></div>
<ul class="pills">${pills.join('')}</ul>
${descP}${syl}
${lessons}
<div class="mod-foot"><a class="btn btn-tint btn-small" href="${esc(deepLink(opt.engine, base, m.id))}">Add this module</a><a class="btn btn-ghost btn-small" href="${esc(tasteLink(opt.engine, base, m.id))}">Try a few slides</a></div>
</div>
</li>`;
  };
  const cards = d.modules.map(card);
  const modsClass = `mods${single ? ' single' : ''}${compact ? ' compact' : ''}`;
  const modList = compact
    ? `<ul class="${modsClass}">\n${cards.slice(0, 9).join('\n')}\n</ul>
<details class="more"><summary><span class="when-closed">Show all ${d.modules.length} modules</span><span class="when-open">Show only the first 9</span></summary><ul class="${modsClass}">\n${cards.slice(9).join('\n')}\n</ul><button class="btn btn-ghost fold" type="button" data-fold hidden>Show only the first 9</button></details>`
    : `<ul class="${modsClass}">\n${cards.join('\n')}\n</ul>`;

  const highlights = d.highlights.length ? `<section class="block" aria-labelledby="hl-h"><div class="wrap">
<div class="sec-head"><h2 id="hl-h">Why learners like it</h2></div>
<ul class="hl-list">${d.highlights.map((h) => `<li>${ICON_CHECK}<span>${esc(h)}</span></li>`).join('')}</ul>
</div></section>` : '';

  // "A look inside": one rail, each tile at its own aspect with its caption under
  // it; a landscape shot is a wide tile, a phone shot a narrow one. A portrait
  // clip is the first tile; a landscape clip gets its own player above the rail.
  // An unknown clip size is taken as a phone screencast (390x844).
  const cs = d.castSize || { w: 390, h: 844 };
  const castPortrait = cs.h >= cs.w;
  const poster = d.screencastPoster || (d.shots[0] || {}).src || '';
  const video = d.screencast ? `<video controls preload="none" playsinline${poster ? ` poster="${esc(poster)}"` : ''} width="${cs.w}" height="${cs.h}" aria-label="A short clip from ${esc(d.title)}"><source src="${esc(d.screencast)}" type="video/${d.screencast.toLowerCase().endsWith('.webm') ? 'webm' : 'mp4'}">Your browser cannot play this video.</video>` : '';
  const ar = (z) => (z ? ` style="--ar:${z.w}/${z.h}"` : '');
  const tall = (z) => (z && z.h > z.w ? ' tall' : '');
  const items = d.shots.map((s, i) => {
    const cap = s.caption || s.from ? `<figcaption>${s.caption ? `<b>${esc(s.caption)}</b>` : ''}${s.from ? `<span>${esc(s.from)}</span>` : ''}</figcaption>` : '';
    return { tall: tall(s.size), ar: ar(s.size), inner: `<figure>${imgTag(s.src, s.size, s.caption || `Screen ${i + 1} from ${s.from || d.title}`, true)}${cap}</figure>` };
  });
  if (video && castPortrait) items.unshift({ tall: ' tall', ar: ar(cs), inner: video });
  // A rail with both shapes: two landscape tiles stack into one column, so the
  // column stands about as high as a phone tile and no half of the rail is empty.
  const mixed = items.some((x) => x.tall) && items.some((x) => !x.tall);
  const tiles = [];
  for (let i = 0; i < items.length; i++) {
    const a = items[i], b = items[i + 1];
    if (mixed && !a.tall && b && !b.tall) { tiles.push(`<li class="shot pair"><div${a.ar}>${a.inner}</div><div${b.ar}>${b.inner}</div></li>`); i++; }
    else tiles.push(`<li class="shot${a.tall}"${a.ar}>${a.inner}</li>`);
  }
  const shots = tiles.length || video ? `<section class="block" aria-labelledby="sh-h"><div class="wrap">
<div class="sec-head"><h2 id="sh-h">A look inside</h2>${tiles.length > 2 ? '<p data-rail-hint><span class="h-touch">Swipe to see more</span><span class="h-fine">Scroll sideways to see more</span></p>' : ''}</div>
${video && !castPortrait ? `<div class="cast-wide"${ar(cs)}>${video}</div>` : ''}
${tiles.length ? `<ul class="rail" tabindex="0" aria-label="Screens from the course">${tiles.join('')}</ul>` : ''}
</div></section>` : '';

  const qr = qrSvg(base, { ecl: 'M', quiet: 2, dark: 'var(--qr-dark)', light: 'var(--qr-light)', title: `QR code for ${base}` });
  const manifestUrl = `${base}bundle-manifest.json`;
  const meta = [
    ['description', trunc(desc, 200)],
  ];
  const og = [
    ['og:type', 'website'], ['og:site_name', 'CoAuthor'], ['og:title', d.title], ['og:description', trunc(desc, 200)], ['og:url', base], ['og:locale', 'en_IN'],
  ];
  if (ogImage) og.push(['og:image', ogImage], ['og:image:alt', d.title]);
  const tw = [['twitter:card', ogImage ? 'summary_large_image' : 'summary'], ['twitter:title', d.title], ['twitter:description', trunc(desc, 200)]];
  if (ogImage) tw.push(['twitter:image', ogImage]);

  const footBits = [];
  if (d.repo) footBits.push(`<a href="${esc(d.repo.url)}">Source on GitHub</a>`);
  if (d.repo && typeof d.repo.issues === 'string' && /^https:\/\//.test(d.repo.issues)) footBits.push(`<a href="${esc(d.repo.issues)}">Report a problem</a>`);
  footBits.push(`<a href="${esc(opt.engine)}">About CoAuthor</a>`);
  const footMeta = [d.license && `Licence ${esc(d.license)}`, d.version && `Version ${esc(d.version)}`, d.updatedAt && `Updated ${esc(d.updatedAt)}`].filter(Boolean).join(' &middot; ');
  const tryBtn = (cls) => (tryLink ? `<a class="btn ${cls}" href="${esc(tryLink)}">${ICON_PLAY}Try a few slides</a>` : '');

  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(pageTitle)}</title>
${meta.map(([k, v]) => `<meta name="${k}" content="${esc(v)}">`).join('\n')}
${og.map(([k, v]) => `<meta property="${k}" content="${esc(v)}">`).join('\n')}
${tw.map(([k, v]) => `<meta name="${k}" content="${esc(v)}">`).join('\n')}
<link rel="canonical" href="${esc(base)}">
<meta name="theme-color" content="${themeColor(d.look)}">
<!-- Generated by coauthor/tools/publish/make-landing.mjs. Do not edit by hand; rerun the tool.
     The QR below is drawn at build time by tools/publish/qr-encode.mjs (MIT License, after Project Nayuki's QR Code generator).
     Fonts: ${plain ? 'Antic Didone' : 'Fredoka and Nunito'}, SIL Open Font License 1.1, embedded from the CoAuthor engine's vendor/fonts. -->
<style>
${fontFaces(d.look)}
${tokens({ look: d.look, accent: d.accent, subjectKey: SUBJECT_KEYS[d.subject] || d.subject })}
${PAGE_CSS}
</style>
</head>
<body class="look-${d.look}">
${sprite([d.subject, ...d.modules.map((m) => m.subject)])}
<header class="wrap top">
<a class="brand" href="${esc(opt.engine)}">${BRAND_MARK}<span>CoAuthor</span></a>
<button class="btn btn-ghost btn-small" type="button" data-share>${ICON_SHARE}Share</button>
</header>
<main>
<section class="hero"><div class="wrap hero-grid">
<div class="hero-art"><div class="cover"${coverAr}>${coverHtml}</div><span class="stamp" aria-hidden="true"><svg viewBox="0 0 48 48"><use href="#${symId(d.subject)}"/></svg></span></div>
<div class="hero-text">
<ul class="kicker">${kicker.join('')}</ul>
<h1>${esc(d.title)}</h1>
<p class="lede">${esc(lede)}</p>
<div class="cta-row"><a class="btn btn-primary" href="${esc(allLink)}">Add to CoAuthor${ICON_ARROW}</a>${tryBtn('btn-ghost')}</div>
<ul class="trust">${trust.map((x) => `<li>${ICON_CHECK}${x}</li>`).join('')}</ul>
<p class="inapp" data-inapp>Opened inside another app? For the best result, open this page in Chrome or Safari: use the menu (the three dots or the share icon) and choose <b>Open in browser</b>.</p>
<ul class="stats">${stats.map(([n, label]) => `<li><b>${esc(n)}</b><span>${esc(label)}</span></li>`).join('')}</ul>
<p class="cta-note">Add to CoAuthor opens the free CoAuthor app in your browser and saves this course on your device.${tryLink ? ' Try a few slides shows a short sample first, with nothing to set up.' : ''}</p>
</div>
</div></section>
${about}
${shots}
<section class="block" id="modules" aria-labelledby="mod-h"><div class="wrap">
<div class="sec-head"><h2 id="mod-h">${single ? 'What you will learn' : 'Modules in this course'}</h2><p>${single ? '' : esc(plural(d.modules.length, 'module')) + ' &middot; '}${esc(plural(d.lessonCount, 'lesson'))}</p></div>
${modList}
</div></section>
${highlights}
<section class="block band" aria-labelledby="how-h"><div class="wrap">
<div class="sec-head"><h2 id="how-h">How it works</h2></div>
<div class="how-grid">
<div>
<ol class="steps">
<li><div><b>Open CoAuthor</b><span>The button opens the free CoAuthor app in your browser. There is nothing to download from a store.</span></div></li>
<li><div><b>Add the course</b><span>Say yes to add this course. You can also add only the modules you need.</span></div></li>
<li><div><b>Learn anywhere</b><span>CoAuthor keeps the lessons on your device, so they work without internet. Install it to your home screen if asked.</span></div></li>
</ol>
<details class="manual"><summary>Add it by hand instead</summary>
<ol><li>Open <a href="${esc(opt.engine)}">${esc(opt.engine)}</a>.</li><li>Open the Parent area, then Settings, then Course sources.</li><li>Add this address:</li></ol>
<div class="addr"><code>${esc(manifestUrl)}</code><button class="btn btn-ghost btn-small" type="button" data-copy="${esc(manifestUrl)}">Copy</button></div>
</details>
</div>
<aside class="qr" aria-label="Open on your phone"><div class="qr-box">${qr}</div><p>Scan to open this page on your phone</p><p class="qr-url">${esc(base)}</p></aside>
</div>
</div></section>
<section class="close" aria-labelledby="go-h"><div class="wrap">
<h2 id="go-h">Start with ${esc(d.title)}</h2>
<p>Add it once. After that it opens on this device without internet.</p>
<div class="cta-row"><a class="btn btn-gold" href="${esc(allLink)}">Add to CoAuthor${ICON_ARROW}</a>${tryBtn('btn-ghost')}</div>
</div></section>
</main>
<footer class="foot"><div class="wrap">${d.alignment ? `<span>${esc(INDEPENDENCE_NOTE)}</span>` : ''}${footMeta ? `<span>${footMeta}</span>` : ''}<span class="links">${footBits.join('')}</span></div></footer>
<div class="toast" role="status" aria-live="polite" data-toast></div>
<script>
(function () {
  var toast = document.querySelector('[data-toast]');
  function say(msg) { toast.textContent = msg; toast.classList.add('show'); clearTimeout(say.t); say.t = setTimeout(function () { toast.classList.remove('show'); }, 2200); }
  function copy(text) {
    if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text).then(function () { say('Link copied'); }, function () { say(text); });
    var ta = document.createElement('textarea'); ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); say('Link copied'); } catch (e) { say(text); }
    document.body.removeChild(ta);
  }
  var url = document.querySelector('link[rel=canonical]').href;
  document.querySelectorAll('[data-share]').forEach(function (b) {
    b.addEventListener('click', function () {
      if (navigator.share) navigator.share({ title: document.title, url: url }).catch(function () {});
      else copy(url);
    });
  });
  document.querySelectorAll('[data-copy]').forEach(function (b) { b.addEventListener('click', function () { copy(b.getAttribute('data-copy')); }); });
  document.querySelectorAll('[data-fold]').forEach(function (b) {
    b.hidden = false;
    b.addEventListener('click', function () { var d = b.parentNode, s = d.querySelector('summary'); d.open = false; s.scrollIntoView({ block: 'center' }); s.focus(); });
  });
  var rail = document.querySelector('.rail'), hint = document.querySelector('[data-rail-hint]');
  function fits() { if (rail && hint) hint.hidden = rail.scrollWidth <= rail.clientWidth + 8; }
  fits(); window.addEventListener('resize', fits); window.addEventListener('load', fits);
  var ua = navigator.userAgent || '';
  if (/FBAN|FBAV|FB_IAB|Instagram|Line\\/|WhatsApp|Snapchat|; wv\\)/.test(ua)) document.querySelector('[data-inapp]').classList.add('show');
})();
</script>
</body>
</html>
`;
  return asciiOnly(html);
}

// ---------- cover.jpg (og:image for a generated cover) ----------
let _browser = null;
async function browser() {
  if (_browser) return _browser;
  let pw = null;
  const req = createRequire(import.meta.url);
  const roots = [];
  try { roots.push(execSync('npm root -g', { encoding: 'utf8' }).trim()); } catch { /* no npm */ }
  if (process.env.HOME) roots.push(path.join(process.env.HOME, '.local', 'lib', 'node_modules'));
  for (const p of (process.env.NODE_PATH || '').split(path.delimiter)) if (p) roots.push(p);
  try { pw = req('playwright'); } catch {
    for (const r of roots) { try { pw = req(path.join(r, 'playwright')); break; } catch { /* next */ } }
  }
  if (!pw) return null;
  _browser = await pw.chromium.launch();
  return _browser;
}

// Draws the page's own generated cover (light scheme) at 600x315 CSS px,
// 2x, so 1200x630; lowers JPEG quality until the file is at most 150 KB.
async function writeCoverJpg(htmlFile, outFile) {
  const b = await browser();
  if (!b) return 'playwright not found';
  const page = await b.newPage({ viewport: { width: 600, height: 315 }, deviceScaleFactor: 2, colorScheme: 'light' });
  try {
    await page.goto(pathToFileURL(htmlFile).href);
    const ok = await page.evaluate(() => {
      const c = document.querySelector('.cover');
      if (!c) return false;
      const box = document.createElement('div');
      box.className = 'cover';
      box.setAttribute('style', 'position:fixed;inset:0;width:600px;height:315px;max-width:none;aspect-ratio:auto;margin:0;border:0;border-radius:0;box-shadow:none;z-index:2147483647');
      box.innerHTML = c.innerHTML;
      // A cover made of pictures carries no words, so the WhatsApp preview gets the course title on a band.
      if (!box.querySelector('.cover-plain')) {
        const band = document.createElement('div');
        band.className = 'og-band';
        const k = document.createElement('span');
        k.textContent = [...document.querySelectorAll('.kicker li')].slice(0, 2).map((li) => li.textContent).join(', ');
        const b = document.createElement('b');
        b.textContent = document.querySelector('h1').textContent;
        band.append(k, b);
        box.appendChild(band);
        // the band names the class and subject, so the emblem label it would cut is dropped
        const lab = box.querySelector('.em-label'); if (lab) lab.remove();
      }
      document.body.appendChild(box);
      return true;
    });
    // Only the pictures inside the box: lazy images further down the page would never settle here.
    await page.evaluate(() => Promise.all([...document.querySelectorAll('body > .cover img')].map((i) => i.decode().catch(() => {}))));
    if (!ok) return 'no .cover on the page';
    await page.evaluate(() => document.fonts.ready);
    let q = 90;
    let buf = null;
    for (; q >= 40; q -= 6) {
      buf = await page.screenshot({ type: 'jpeg', quality: q, clip: { x: 0, y: 0, width: 600, height: 315 } });
      if (buf.length <= 150 * 1024) break;
    }
    fs.writeFileSync(outFile, buf);
    return `${(buf.length / 1024).toFixed(0)} KB q${q}`;
  } finally { await page.close(); }
}

// ---------- main ----------
let failed = 0;
for (const folder of opt.folders) {
  const dir = path.join(opt.root, folder);
  if (!/^[A-Za-z0-9._-]+$/.test(folder) || !fs.existsSync(path.join(dir, 'bundle-manifest.json'))) {
    console.error(`x ${folder}: no bundle-manifest.json under ${dir}`); failed++; continue;
  }
  console.log(`- ${folder}`);
  const d = loadFolder(dir);
  d.castSize = d.screencast ? mediaSize(path.join(dir, d.screencast)) : null;
  for (const sh of d.shots) sh.size = mediaSize(path.join(dir, sh.src));
  d.coverSize = d.cover ? mediaSize(path.join(dir, d.cover)) : null;
  for (const m of d.modules) m.coverSize = m.cover ? mediaSize(path.join(dir, m.cover)) : null;
  if (!d.cover && opt.coverJpg && !opt.dry) d.ogCover = 'cover.jpg';
  let html = render(folder, d);
  const out = path.join(dir, 'index.html');
  if (!opt.dry) fs.writeFileSync(out, html);
  if (d.ogCover) {
    let r;
    try { r = await writeCoverJpg(out, path.join(dir, 'cover.jpg')); } catch (e) { r = `failed: ${e.message}`; }
    if (!fs.existsSync(path.join(dir, 'cover.jpg')) || !/KB/.test(r)) {
      console.warn(`  ! cover.jpg not written (${r}); page has no og:image`);
      delete d.ogCover;
      html = render(folder, d);
      fs.writeFileSync(out, html);
    } else console.log(`  cover.jpg ${r}`);
  }
  console.log(`  ${opt.dry ? '(dry run) ' : ''}${out}  ${(Buffer.byteLength(html) / 1024).toFixed(1)} KB  look=${d.look}  modules=${d.modules.length}  lessons=${d.lessonCount}  cover=${d.cover || 'generated'}  highlights=${d.highlights.length}  screenshots=${d.shots.length}`);
}
if (_browser) await _browser.close();
process.exit(failed ? 1 : 0);
