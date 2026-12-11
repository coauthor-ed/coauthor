import { html, css, nothing } from 'lit';
import { LookManager } from '../../../core/LookManager.js';
import { CourseSourceManager } from '../../../core/CourseSourceManager.js';
import { comicPanels, mediaAt, pageSpans, pageRows, comicSideW, COMIC_SIDE_CAP_MAX } from '../../../core/comic/comicPanels.js';

/**
 * content-block@1 under the comic look (Q-106, look pack comic; owner D44 +
 * D46). Story mode only. A story slide is drawn as comic panels: the
 * narrator's words in a caption box at the panel's top-left, every SAY line
 * a speech (or thought, or shout) bubble inside the panel near its speaker,
 * the art (a crop of the slide image, a cast cutout or pose) in the room
 * left under them. The words are the slide's prose itself (markdown-renderer,
 * in beat order), so screen readers and Focus word lighting read them where
 * they are; the caption overlay stays silent (narrationStage inPlace).
 *
 *   - wide (story mode): every panel of the slide on one page, revealed beat
 *     by beat; a simulation stays the theatre (StoryTheatre) framed as the
 *     Lens panel, with its beats' panels in the story column;
 *   - Focus (narrated, no audio): one panel per beat, holding only that
 *     beat's caption or bubble, sized to the view; on a simulation beat the
 *     line is the caption overlay, styled as a caption box by look.css.
 *
 * Panels come from core/comic/comicPanels.js (derived from SAY markers,
 * reveal.focus rects and the media, polished by the block's optional `comic`
 * field). Every rule is keyed on :host([data-look="comic"]); colours are
 * --comic-* tokens only (src/ui/theme.css).
 */

const NAME_FALLBACK = { quill: 'Quill' };

/** Comic panels for this block: the comic look, in story mode, with beats. */
export function comicOn(cb) {
  return cb.look === 'comic' && cb.isStoryMode && Array.isArray(cb._steps) && cb._steps.length > 0;
}

/** The slide's panel model, recomputed when its data, beats or cast change. */
export function comicModel(cb) {
  const data = cb._data || {};
  const cast = LookManager.cast();
  const memo = cb._cxMemo;
  if (memo && memo.data === data && memo.steps === cb._steps && memo.cast === cast) return memo.model;
  const model = comicPanels({
    steps: cb._steps,
    hasImage: !!data.image?.src,
    hasSim: !!data.simulation?.src,
    mediaStep: data.mediaStep,
    simulationStep: data.simulationStep,
    focus: data.reveal?.focus || null,
    hint: data.comic || null,
    cast,
  });
  cb._cxMemo = { data, steps: cb._steps, cast, model };
  return model;
}

function mediaOf(cb, i) {
  const d = cb._data || {};
  return mediaAt(i, { hasImage: !!d.image?.src, hasSim: !!d.simulation?.src, mediaStep: d.mediaStep, simulationStep: d.simulationStep });
}

/** Is the current beat shown with the live scene (the theatre)? */
export function comicSimBeat(cb) {
  return mediaOf(cb, cb._step) === 'sim';
}

const focusOn = (cb) => !!cb.focusMode && !!cb.narrated;
/**
 * Columns on the page (r3, owner: never cramped): four only where a column is
 * at least COL_MIN wide, else two (a narrow laptop window, a tablet either
 * way); a phone without Focus is one column (CSS). A hint's own cols counts
 * on a wide page only.
 */
const COL_MIN = 360;
function pageCols(cb, hinted = null) {
  const w = cb?.clientWidth || (typeof window !== 'undefined' ? window.innerWidth - 80 : 1200);
  return w >= COL_MIN * 4 ? (hinted || 4) : 2;
}
const reduced = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
// The whole-picture switch (r6): four corners out (whole), four corners in (close-up).
const ICON_WHOLE = html`<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>`;
const ICON_CLOSE_UP = html`<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/></svg>`;
const portrait = () => typeof window !== 'undefined' && window.innerHeight > window.innerWidth;
const landscape = () => typeof window !== 'undefined' && window.innerWidth > window.innerHeight && window.innerHeight <= 500;
/** Focus on a desktop or tablet (D54, Q-106 r4): neither phone layout. One panel of comic proportions, centred. */
const desk = () => typeof window !== 'undefined' && window.innerWidth > 600 && window.innerHeight > 500;

function nameOf(who) {
  const ch = LookManager.cast()?.chars?.[who];
  return ch?.label || NAME_FALLBACK[who] || who || '';
}

/**
 * The speaker's figure for a bubble (owner r11: on a desk the character
 * stands beside the words, as Quill does in Focus): the cast's element for
 * them, one per character, kept across renders; null when the cast has none.
 */
function speakerFig(cb, who, mood) {
  const tag = LookManager.cast()?.tags?.[who];
  if (!tag || typeof document === 'undefined') return null;
  const m = (cb._cxSpk ||= new Map());
  let el = m.get(who);
  if (!el || el.localName !== tag) {
    el = document.createElement(tag);
    el.setAttribute('aria-hidden', 'true');
    m.set(who, el);
  }
  const want = mood || '';
  if ((el.getAttribute('mood') || '') !== want) { if (want) el.setAttribute('mood', want); else el.removeAttribute('mood'); }
  return el;
}

/** One beat's words: caption box, bubble or lettering. figure: a bubble stands with its speaker left of it. */
function line(cb, b, { shown, current, side = 'left', figure = false }) {
  const mathColors = cb._data?.mathColors || null;
  const bundle = cb._ctx?.bundleId;
  const md = html`<markdown-renderer .content=${b.md} .mathColors=${mathColors} .glossaryBundle=${bundle}></markdown-renderer>`;
  const state = `${current ? 'rv-current' : ''} ${shown ? '' : 'cx-later'}`;
  const hide = shown ? nothing : 'true';
  // An ask beat (Q-135a): the question and its tappable options in a caption box.
  const step = cb._steps?.[b.index];
  if (step?.ask) {
    return html`<div class="cx-line cx-cap cx-ask ${state}" aria-hidden=${hide} ?inert=${!shown} data-beat=${b.index}>${cb._renderAskBeat(step, b.index)}</div>`;
  }
  if (b.kind === 'say') {
    const who = nameOf(b.who);
    const verb = b.mood === 'think' ? 'thinks' : b.shape === 'shout' ? 'shouts' : 'says';
    const fig = figure === 'ghost' ? html`<span class="cx-spk-blank"></span>` : figure ? speakerFig(cb, b.who, b.mood) : null;
    const bubble = html`<div class="cx-line cx-bubble ${b.shape || ''} tail-${fig ? 'side' : side} ${state}" role="group" aria-label="${who} ${verb}"
      aria-hidden=${hide} ?inert=${!shown} data-beat=${b.index}>
      <span class="cx-tag" aria-hidden="true">${who}${b.mood === 'think' ? ' thinks' : ''}</span>${md}</div>`;
    return fig ? html`<div class="cx-said"><span class="cx-spk" aria-hidden="true">${fig}</span>${bubble}</div>` : bubble;
  }
  if (b.kind === 'title') {
    return html`<div class="cx-line cx-title ${state}" aria-hidden=${hide} ?inert=${!shown} data-beat=${b.index}>${md}</div>`;
  }
  return html`<div class="cx-line cx-cap ${b.kind === 'lens' ? 'lens' : ''} ${state}" aria-hidden=${hide} ?inert=${!shown} data-beat=${b.index}>
    ${b.kind === 'lens' ? html`<span class="cx-kick">The Lens says</span>` : ''}${md}</div>`;
}

function artHtml(cb, p, a = p.art) {
  if (!a || a.type === 'sim') return '';
  if (a.type === 'crop') {
    const img = a.img || cb._data?.image;
    if (!img?.src) return '';
    const src = CourseSourceManager.resolveRef(img.src, cb._ctx?.bundleId);
    const r = a.rect;
    return html`<div class="cx-art-box"><div class="cx-crop" role="img" aria-label=${img.alt || ''}
      data-src=${src} data-rect=${r ? `${r.x},${r.y},${r.w},${r.h}` : '0,0,1,1'}><i class="cx-img" aria-hidden="true"></i></div></div>`;
  }
  if (a.type === 'props') {
    const bundle = cb._ctx?.bundleId;
    const two = a.srcs.length > 1;
    return html`<div class="cx-art-box" role="img" aria-label=${a.label || nothing}>${a.srcs.map((src, k) => html`<img class="cx-art cut prop ${two ? (k ? 'at-right' : 'at-left') : 'at-center'}"
      src=${CourseSourceManager.resolveRef(src, bundle)} alt="" decoding="async">`)}</div>`;
  }
  if (a.type === 'cast') {
    return html`<div class="cx-art-box"><img class="cx-art at-${a.at} ${a.cutout ? 'cut' : 'pose'}" src=${a.src} alt=${a.label} decoding="async"></div>`;
  }
  return '';
}

function sfxHtml(p) {
  return p.sfx.map((t, k) => html`<span class="cx-sfx ${k % 2 ? 'alt' : ''} n${k} ${p.sfxAt?.[k] ? `at-${p.sfxAt[k]}` : ''}" aria-hidden="true">${t}</span>`);
}

/** The silent reply: an empty bubble after the panel's last line (hint silence). */
function silenceHtml(p, shown, side) {
  if (!p.silence) return '';
  return html`<div class="cx-line cx-bubble silence tail-${side} ${shown ? '' : 'cx-later'}" role="group" aria-label="You say nothing"
    aria-hidden=${shown ? nothing : 'true'}><span aria-hidden="true">. . .</span></div>`;
}

function panelHtml(cb, p, k, { beats, only = null, revealed, page, focus = false }) {
  const model = comicModel(cb);
  // On the page, only beats told without the live scene; the rest read beside it later.
  const ids = only != null ? [only] : page ? p.beats.filter((i) => mediaOf(cb, i) !== 'sim') : p.beats;
  // Focus shows one panel at a time: a picture-period panel with no art of
  // its own keeps the slide's picture in view.
  const art = p.art || (focus && p.media === 'image' ? { type: 'crop', rect: null } : null);
  const side = p.art?.type === 'cast' && p.art.at === 'right' ? 'right' : 'left';
  const shownPanel = p.beats[0] <= revealed;
  const lines = ids.map((i) => line(cb, model.beats[i], { shown: i <= revealed, current: i === cb._step, side }));
  const last = p.beats[p.beats.length - 1];
  const silent = (only == null || only === last) && ids.includes(last) && silenceHtml(p, last <= revealed, side);
  const cls = [
    'cx-panel', `tone-${p.tone}`, p.burst ? 'burst' : '', p.glow ? 'glow' : '', p.title ? 'lettering' : '',
    art ? `art-${art.type}` : 'art-none', shownPanel ? '' : 'cx-ahead', p.beats.includes(cb._step) ? 'cx-now' : '',
  ].filter(Boolean).join(' ');
  const style = page ? `grid-column: span ${page.span}` : '';
  // A panel the story has not reached is drawn (art in place, muted) but holds no words yet.
  return html`<section class=${cls} style=${style} aria-label="Panel ${k + 1}" aria-hidden=${shownPanel ? nothing : 'true'} ?inert=${!shownPanel}>
    <div class="cx-lines">${lines}${silent || ''}</div>${artHtml(cb, p, art)}${sfxHtml(p)}${shownPanel ? '' : html`<i class="cx-veil" aria-hidden="true"></i>`}</section>`;
}

/**
 * The page (wide) or the one Focus panel, for a beat with no live scene.
 * null when the current beat is a simulation beat: the theatre takes over.
 */
export function renderComicPage(cb) {
  if (comicSimBeat(cb)) {
    // The next picture beat enters fresh (a fade, the camera placed, not flown).
    if (cb._cxCam) cb._cxCam.step = null;
    return null;
  }
  const model = comicModel(cb);
  const revealed = cb._step;
  if (focusOn(cb)) return renderGuided(cb, model);
  // The whole page from beat 1: panels told beside the live scene later are
  // drawn here too (muted, no words), unless their art is the scene itself
  // or the page is two columns (an upright tablet has no rows to spare).
  const cols = pageCols(cb, model.cols);
  const list = model.panels.map((p, k) => [p, k]).filter(([p]) => p.media !== 'sim' || (cols > 2 && p.art && p.art.type !== 'sim'));
  cb._cxCols = cols;
  const spans = pageSpans(list.map(([p]) => p), cols);
  const rows = pageRows(spans, cols);
  return html`<div class="cx-page" style="--cx-cols:${cols};--cx-rows:${rows}">
    ${list.map(([p, k], j) => panelHtml(cb, p, k, { beats: model.beats, revealed, page: { span: spans[j] } }))}
  </div>`;
}

// -- Focus: the guided view (r3, owner: like a comic reader's guided view) --
//
// One panel at a time. Going on, the words leave, the camera moves over the
// picture to the next panel's crop and settles, then the next words come.
// Two panels of the same picture are one camera move over it (the art layer's
// DOM is kept and its image's transform eases); another picture cross-fades
// with a short slide (back: from the other side). Words, art and SFX each sit
// in two slots that take turns (Lit has no keyed directive here): the slot
// that holds the outgoing beat is left in place, marked out, and emptied once
// the move is over. prefers-reduced-motion: an instant swap.

/** A panel's art in Focus: a picture-period panel with no art of its own keeps the slide's picture. */
function focusArt(p) {
  return p.art || (p.media === 'image' ? { type: 'crop', rect: null } : null);
}
/**
 * A camera-reveal picture slide (`reveal.focusMode: "camera"`, owner r6): in
 * Focus every picture beat shows the picture whole in a panel of its own
 * shape; a beat with a focus rect moves the camera to show all of that rect.
 */
export function comicCamPic(cb) {
  const d = cb._data;
  return d?.reveal?.focusMode === 'camera' && !!d.image?.src;
}
function rectOk(r) {
  if (!r || typeof r !== 'object') return null;
  const n = ['x', 'y', 'w', 'h'].map((k) => Number(r[k]));
  return n.every(Number.isFinite) && n[2] > 0 && n[3] > 0 ? { x: n[0], y: n[1], w: n[2], h: n[3] } : null;
}
/** Beat i's picture: the block's image with any reveal.images entry for that beat on top. */
function beatImage(cb, i) {
  const base = cb._data?.image;
  const id = cb._steps?.[i]?.id;
  const o = id ? cb._data?.reveal?.images?.[id] : null;
  return o ? { ...base, ...o } : base;
}
/** The art a Focus beat shows: on a camera-reveal picture beat, its picture and its own rect (none: whole). */
function beatArt(cb, p, i) {
  if (comicCamPic(cb) && p?.media === 'image') {
    const id = cb._steps?.[i]?.id;
    return { type: 'crop', rect: rectOk(id ? cb._data?.reveal?.focus?.[id] : null), img: beatImage(cb, i) };
  }
  return focusArt(p);
}
function artKey(p, a) {
  if (!a) return `none:${p.tone}`;
  if (a.type === 'crop') return `crop:${a.img?.src || ''}`;
  if (a.type === 'cast') return `cast:${a.src}`;
  if (a.type === 'props') return `props:${a.srcs.join('|')}`;
  return a.type;
}

const MOVE_MS = 900; // the outgoing slots are emptied after the whole move (CSS below: ~760 ms)

/** Two slots taking turns: `key` the same as the current slot's updates it in place. */
function turn(pair, key, value, fresh) {
  if (fresh) { pair.v = [{ key, value }, null]; pair.cur = 0; return; }
  const now = pair.v[pair.cur];
  if (now && now.key === key) { pair.v[pair.cur] = { key, value }; pair.v[1 - pair.cur] = null; return; }
  pair.cur = 1 - pair.cur;
  pair.v[pair.cur] = { key, value };
}

function camState(cb, model) {
  const st = cb._cxCam || (cb._cxCam = { step: null, words: { v: [null, null], cur: 0 }, art: { v: [null, null], cur: 0 }, fx: { v: [null, null], cur: 0 }, mode: 'enter', dir: 'fwd', gen: 0 });
  if (st.step === cb._step) return st;
  const k = model.panelOf[cb._step];
  const p = model.panels[k];
  const fresh = st.step == null || reduced();
  const key = artKey(p, beatArt(cb, p, cb._step));
  const prevArt = st.art.v[st.art.cur];
  const prevFx = st.fx.v[st.fx.cur];
  st.mode = st.step == null ? 'enter' : reduced() ? 'swap' : prevArt?.key !== key ? 'cut' : prevFx?.key !== k ? 'pan' : 'still';
  st.dir = st.step != null && cb._step < st.step ? 'back' : 'fwd';
  turn(st.words, cb._step, cb._step, fresh);
  turn(st.art, key, { k, i: cb._step }, fresh);
  turn(st.fx, k, k, fresh);
  // The establishing shot (r6): entering the slide, the whole picture first.
  clearTimeout(st.estabTimer);
  st.estabTimer = null;
  st.estab = st.mode === 'enter' ? 'wait' : 'done';
  cb._cxWhole = false;
  st.step = cb._step;
  st.gen++;
  clearTimeout(st.timer);
  if (!fresh) {
    st.timer = setTimeout(() => {
      for (const pr of [st.words, st.art, st.fx]) pr.v[1 - pr.cur] = null;
      st.mode = 'rest';
      if (cb.isConnected) cb.requestUpdate();
    }, MOVE_MS);
  }
  return st;
}

function renderGuided(cb, model) {
  const k = model.panelOf[cb._step];
  const p = model.panels[k];
  if (!p) return null;
  const st = camState(cb, model);
  // Earlier beats stay in the DOM, in order, for screen readers (Focus shows one).
  const mathColors = cb._data?.mathColors || null;
  const past = model.beats.filter((b) => b.index < cb._step);
  const sr = past.length ? html`<div class="cx-sr">${past.map((b) => html`<markdown-renderer .content=${b.md} .mathColors=${mathColors}></markdown-renderer>`)}</div>` : '';
  const sideOf = (q) => (q.art?.type === 'cast' && q.art.at === 'right' ? 'right' : 'left');
  const wordsSlot = (j) => {
    const s = st.words.v[j];
    if (!s) return html`<div class="cx-fl gone"></div>`;
    const now = j === st.words.cur;
    const i = s.value;
    const b = model.beats[i];
    const q = model.panels[model.panelOf[i]];
    const last = q.beats[q.beats.length - 1];
    const a = focusArt(q);
    const cls = `cx-fl ${now ? 'in' : 'out'} ${q.title ? 'lettering' : ''} ${a ? '' : 'mid'}`;
    // Owner r7: only the step shown (a phrase, a list item with its marker);
    // the outgoing slot keeps the last step it showed, never the whole beat.
    let lb = b;
    let lastPart = true;
    if (now && i === cb._step && b.kind !== 'title') {
      const part = cb.focusPartNow?.();
      if (part) {
        lb = partBeat(b, part);
        const all = cb._focusPartsNow?.();
        lastPart = !all || part === all[all.length - 1];
      }
      cb._cxLastLine = { i, lb, lastPart };
    } else if (!now && cb._cxLastLine?.i === i) ({ lb, lastPart } = cb._cxLastLine);
    // A camera-reveal picture on a desk (owner r11): the speaker stands beside the bubble, over the picture's band.
    const figure = desk() && comicCamPic(cb) && q.media === 'image';
    return html`<div class=${cls} aria-hidden=${now ? nothing : 'true'} ?inert=${!now}>
      <div class="cx-lines">${line(cb, lb, { shown: true, current: now, side: sideOf(q), figure })}${i === last && lastPart ? silenceHtml(q, true, sideOf(q)) : ''}</div></div>`;
  };
  const artSlot = (j) => {
    const s = st.art.v[j];
    if (!s) return html`<div class="cx-layer gone"></div>`;
    const q = model.panels[s.value.k];
    const cls = `cx-layer ${j === st.art.cur ? 'in' : 'out'} tone-${q.tone} ${q.burst ? 'burst' : ''} ${q.glow ? 'glow' : ''}`;
    return html`<div class=${cls}>${artHtml(cb, q, beatArt(cb, q, s.value.i))}</div>`;
  };
  // A camera-reveal picture (r6): the panel takes the picture's shape, the
  // words sit above it, and a quiet corner button (or a tap on the picture)
  // shows the whole picture and back.
  const pic = comicCamPic(cb) && p.media === 'image';
  const hasRect = pic && !!beatArt(cb, p, cb._step).rect;
  const toggleWhole = () => {
    cb._cxWhole = !cb._cxWhole;
    if (cb._cxCam) cb._cxCam.ease = true;
    cb.requestUpdate();
  };
  const whole = hasRect ? html`<button type="button" class="cx-whole" aria-pressed=${cb._cxWhole ? 'true' : 'false'}
      aria-label=${cb._cxWhole ? 'Back to the close-up' : 'Show the whole picture'} title=${cb._cxWhole ? 'Back to the close-up' : 'Whole picture'}
      @click=${toggleWhole}>${cb._cxWhole ? ICON_CLOSE_UP : ICON_WHOLE}</button>` : '';
  const fxSlot = (j) => {
    const s = st.fx.v[j];
    if (!s) return html`<div class="cx-fx gone"></div>`;
    const q = model.panels[s.value];
    return html`<div class="cx-fx ${j === st.fx.cur ? 'in' : 'out'} ${focusArt(q)?.type === 'crop' ? 'over-crop' : ''}" aria-hidden="true">${sfxHtml(q)}</div>`;
  };
  const cls = `cx-focus ${landscape() ? 'land' : ''} ${desk() ? 'desk' : ''} ${pic ? 'pic' : ''} mv-${st.mode} dir-${st.dir}`;
  return html`${sr}<div class=${cls}>
    <section class="cx-panel cx-fpanel tone-${p.tone}" aria-label="Panel ${k + 1}">
      <div class="cx-cam" @click=${hasRect ? toggleWhole : null}>${artSlot(0)}${artSlot(1)}</div>${fxSlot(0)}${fxSlot(1)}${wordsSlot(0)}${wordsSlot(1)}${whole}
    </section></div>`;
}

/**
 * The story column beside the live scene (theatre narration, or the text
 * column of a stacked layout): the panels that hold simulation beats, after
 * the earlier beats as "The story so far". In Focus the current line reads in
 * the lesson's caption overlay (a comic caption box or bubble by its look
 * tokens, placed off the scene by NarrationCaptions), so only the earlier
 * beats stay here.
 */
export function renderComicStrip(cb) {
  const model = comicModel(cb);
  const revealed = cb._step;
  const strip = model.panels.map((p, k) => [p, k]).filter(([p]) => p.beats.some((i) => mediaOf(cb, i) === 'sim'));
  const first = strip.length ? Math.min(...strip[0][0].beats) : model.beats.length;
  const past = model.beats.filter((b) => b.index < Math.min(first, revealed + 1));
  const mathColors = cb._data?.mathColors || null;
  const soFar = past.length ? html`<details class="so-far cx-so-far">
      <summary><span class="so-far-caret" aria-hidden="true"></span>The story so far</summary>
      <div class="scroll-paper">${past.map((b) => html`<div class="old-beat"><markdown-renderer .content=${b.md} .mathColors=${mathColors}></markdown-renderer></div>`)}</div>
    </details>` : '';
  if (focusOn(cb) && comicSimBeat(cb)) return html`<div class="cx-strip-sr">${soFar}</div>`;
  return html`<div class="cx-strip">${strip.filter(([p]) => p.beats[0] <= revealed).map(([p, k]) => panelHtml(cb, p, k, { beats: model.beats, revealed }))}</div>${soFar}`;
}

/**
 * Focus on an upright phone, a simulation beat: the line reads inside the
 * Lens panel, a caption box (or bubble) at its top-left above the scene
 * (StoryTheatre's in-window caption row, counted in the scene's fit). A
 * short landscape screen keeps the railed side column (NarrationCaptions).
 */
export function comicLensOn(cb) {
  return comicOn(cb) && focusOn(cb) && comicSimBeat(cb) && (portrait() || desk());
}
/** The Lens on an upright phone (pilot 2026-11-26): a letterboxed panel, the line a caption box on its top edge (StoryTheatre .th.lbx). */
export function comicLensPhone(cb) {
  // Owner r4: a desk view reads the same panel (centred, capped), no caption column.
  return comicLensOn(cb);
}
/** Comic Focus on a phone, either way up, a scene beat: the scene's strip folds into one button (StoryTheatre._fold). */
export function comicFoldHead(cb) {
  return comicOn(cb) && focusOn(cb) && comicSimBeat(cb) && (landscape() || portrait() || desk());
}
/**
 * Comic Focus on a phone held sideways (owner r10): the slide has a side
 * column right of its panel (picture, words or scene) where the line reads
 * and the lesson's nav row sits (LessonSession side-nav). A card the learner
 * works (an ask beat, a game, a full-width scene) has none.
 */
export function comicSideCol(cb) {
  return comicOn(cb) && focusOn(cb) && landscape() && !cb.focusCard?.();
}
/**
 * The scene's controls outside its frame (owner r11, 2026-11-26): 'col' at
 * the top of the side column (a phone held sideways), 'beside' a card right
 * of the panel (a desk), '' inside the window as before (an upright phone:
 * under the panel, attached). StoryTheatre falls back to under the scene
 * when the column has no room for them.
 */
export function comicCtrlOut(cb) {
  if (!comicOn(cb) || !focusOn(cb) || !comicSimBeat(cb)) return '';
  if (comicSideCol(cb)) return 'col';
  if (comicLensOn(cb) && desk()) return 'beside';
  return '';
}
/** How far a scene may stretch on one axis to fill the room its aspect leaves (owner r11: +/- 10-15 %); 1 = none. */
export const COMIC_STRETCH = 1.15;
/** Comic Focus, an upright phone's panel: a control a beat hides keeps its room in the bar (r11), so nothing shifts as beats step. */
export function comicKeepCtrlRoom(cb) {
  return comicLensOn(cb) && !desk();
}
export function comicStretch(cb) {
  if (!comicOn(cb) || !focusOn(cb) || !comicSimBeat(cb) || cb.focusCard?.()) return 1;
  return comicSideCol(cb) || (portrait() && !desk()) || (desk() && comicLensOn(cb)) ? COMIC_STRETCH : 1;
}
/** Comic Focus letters this beat's words itself (a panel's caption or bubble, the Lens line); only a scene beat sideways reads in the lesson's caption overlay. */
export function comicOwnWords(cb) {
  return comicOn(cb) && focusOn(cb) && (!comicSimBeat(cb) || comicLensOn(cb));
}
/** Comic Focus on a phone, either way up (owner r5): a beat steps phrase by phrase, not sentence by sentence. */
export function comicPhrases(cb) {
  return comicOn(cb) && focusOn(cb) && !desk();
}
/** A Focus step drawn as a beat of its own: a SAY step its speaker's bubble, else the beat's caption (or Lens) box. */
function partBeat(b, part) {
  const say = part.kind === 'say' && !!part.who;
  return { index: b.index, id: b.id, md: part.md, kind: say ? 'say' : b.kind === 'lens' ? 'lens' : 'cap', who: say ? part.who : null, mood: say ? part.mood : null, shape: say ? (part.shout ? 'shout' : part.mood === 'think' ? 'think' : null) : null };
}
/**
 * Every step this scene's panel will show, laid unseen under the one shown
 * (owner r11, "jerky Next"): the caption cell keeps the tallest step's
 * height for the whole slide, so the panel never moves as steps change.
 * A speaker's figure is a blank of its size here (the real one is in use).
 */
function lensGhosts(cb, model, cls) {
  const key = `${cb._steps?.length}|${!!cb.narrated}|${cls}|${model.beats.length}`;
  if (cb._cxGhosts?.model === model && cb._cxGhosts.key === key) return cb._cxGhosts.tpl;
  const out = [];
  const figure = desk() ? 'ghost' : false;
  for (const b of model.beats) {
    const st = cb._steps?.[b.index];
    if (!st || st.ask) continue;
    const md = String(cb._fillRecall ? cb._fillRecall(st.md || '') : st.md || '').replace(/^[ \t]{0,3}#{1,6}[ \t]+[^\n]*$/gm, '').trim();
    const parts = cb.narrated ? cb.focusPartsOf?.(md) : null;
    for (const x of parts ? parts.map((pt) => partBeat(b, pt)) : [b]) {
      out.push(html`<div class="cx-in-lens cx-ghost ${cls}" aria-hidden="true" inert>${line(cb, x, { shown: true, current: false, side: 'left', figure })}</div>`);
    }
  }
  cb._cxGhosts = { model, key, tpl: out };
  return out;
}

export function comicLensCaption(cb) {
  if (!comicLensOn(cb)) return '';
  const model = comicModel(cb);
  const b = model.beats[cb._step];
  if (!b) return '';
  const cls = desk() ? 'desk' : portrait() ? 'phone' : '';
  return html`<div class="cx-stack">${lensGhosts(cb, model, cls)}${lensNow(cb, model, b)}</div>`;
}

function lensNow(cb, model, b) {
  const p = model.panels[model.panelOf[cb._step]];
  const last = p ? p.beats[p.beats.length - 1] : -1;
  // Silent Focus steps the beat (pilot 2026-11-26): only the step shown, a SAY as its speaker's bubble.
  const part = cb.focusPartNow?.();
  // The scene's Lens card already says this step (lensCover.js): the box is not shown. It keeps
  // its room, so the scene never moves between steps, and its words stay for a screen reader
  // (and keep the line "in place", so the caption overlay does not step in).
  if (part?.covered) {
    return html`<div class="cx-in-lens cx-covered ${desk() ? 'desk' : portrait() ? 'phone' : ''}">${line(cb, { ...partBeat(b, part), kind: b.kind === 'lens' ? 'lens' : 'cap' }, { shown: true, current: true, side: 'left' })}</div>`;
  }
  // A desk (owner r11): a bubble's speaker stands beside it, above the panel.
  const figure = desk();
  if (part) {
    const pb = partBeat(b, part);
    return html`<div class="cx-in-lens ${desk() ? 'desk' : portrait() ? 'phone' : ''}">${line(cb, pb, { shown: true, current: true, side: 'left', figure })}</div>`;
  }
  return html`<div class="cx-in-lens ${desk() ? 'desk' : portrait() ? 'phone' : ''}">${line(cb, b, { shown: true, current: true, side: 'left', figure })}${p && last === cb._step ? silenceHtml(p, true, 'left') : ''}</div>`;
}

/** The Lens on a desk (D54, r5): the scene's window hugs what it shows now (its live aspect), not its fullest beat. */
export function comicLiveAspect(cb) {
  // ...and sideways (owner r9b): a fit scene's frame hugs its content, not its tallest beat's box.
  return (comicLensOn(cb) && desk()) || (comicOn(cb) && focusOn(cb) && comicSimBeat(cb) && landscape());
}

/**
 * The Lens on a wide desk view: the line reads in a column beside the scene
 * (as Focus's words do on a phone held sideways), so a long line takes width,
 * not the scene's height. An upright tablet keeps the line in a band above.
 */
// 700, not 880: a short landscape window (900x600, slot ~860) with the line
// in a band left a 230 px scene and an overflowing list (r5).
const CAP_BESIDE_MIN = 700;
export function comicCapBesideW(cb, slotW) {
  // Owner r4: no caption column on a desk view (the Lens panel takes the
  // caption on its edge; a cabinet reads it in the band above).
  void cb; void slotW; void CAP_BESIDE_MIN;
  return 0;
}

/**
 * The Lens window on a wide desk view stays near the picture panels around
 * it (fitDesk's rule for the same room): it holds a caption column and
 * often a controls column beside the scene, so it may be wider, but a cap
 * keeps a big screen from turning it into a long strip. At 1.2 the scene
 * itself fell well under the picture art's size (1440: 469 px wide).
 */
const LENS_OVER_PICTURE = 1.4;
export function comicLensWinMax(cb, slotW, slotH) {
  if (!comicLensOn(cb) || !desk() || !(slotW > slotH) || !(slotH > 0)) return 0;
  const pic = Math.min(slotW, Math.round(slotH * (slotH < 620 ? 1.75 : 1.4)), DESK_MAX);
  return Math.round(pic * LENS_OVER_PICTURE);
}

/** Does the slide show its own words in a panel right now (no caption overlay needed)? */
export function comicInPlace(cb) {
  if (!comicOn(cb)) return false;
  const el = cb.shadowRoot?.querySelector('.cx-line.rv-current');
  if (!el) return false;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0;
}

// ── Sizing and crops, after each render ─────────────────────────────────────

const _dims = new Map(); // image src -> Promise<{ w, h }>
function dimsOf(src) {
  if (!_dims.has(src)) {
    _dims.set(src, new Promise((resolve) => {
      const im = new Image();
      im.onload = () => resolve({ w: im.naturalWidth || 1, h: im.naturalHeight || 1 });
      im.onerror = () => resolve(null);
      im.src = src;
    }));
  }
  return _dims.get(src);
}

/** Each crop covers its box with its focus rect, centred where the box allows. */
function placeCrop(el, d, cb) {
  if (el.closest('.cx-focus')) { placeCam(el, d, cb); return; }
  const [x, y, w, h] = (el.dataset.rect || '0,0,1,1').split(',').map(Number);
  const pw = el.clientWidth;
  const ph = el.clientHeight;
  if (!pw || !ph || !d) return;
  const s = Math.max(pw / (w * d.w), ph / (h * d.h));
  const W = d.w * s;
  const H = d.h * s;
  const cx = (x + w / 2) * W;
  const cy = (y + h / 2) * H;
  // On the page the words cover the panel's top: aim at the room below them.
  const words = el.closest('.cx-page') ? (el.closest('.cx-panel')?.querySelector('.cx-lines')?.offsetHeight || 0) : 0;
  const under = Math.min(words, ph * 0.6);
  const left = Math.min(0, Math.max(pw - W, pw / 2 - cx));
  const top = Math.min(0, Math.max(ph - H, under + (ph - under) / 2 - cy));
  el.style.backgroundImage = `url("${el.dataset.src.replace(/"/g, '%22')}")`;
  el.style.backgroundSize = `${Math.round(W)}px ${Math.round(H)}px`;
  el.style.backgroundPosition = `${Math.round(left)}px ${Math.round(top)}px`;
}

/** The view's free height under the box: between it and the action bar. */
function availBelow(box, slack) {
  const de = document.documentElement;
  const bottom = parseFloat(getComputedStyle(de).getPropertyValue('--lesson-chrome-bottom')) || 0;
  const top = box.getBoundingClientRect().top + window.scrollY;
  return Math.floor(window.innerHeight - top - bottom - slack);
}

/**
 * Focus: the panel fills the view. The page (r3, owner: it must breathe at
 * every width): when every row gets at least ROW_MIN, the page is exactly the
 * view's height; else rows take a comfortable height of their own and the
 * page scrolls (the panel being read is scrolled into view, showPanel).
 */
const ROW_MIN = 270;
const WORDS_SHARE = 0.42; // the most of an art panel its words may cover
function fitHeight(cb) {
  const root = cb.shadowRoot;
  const box = root?.querySelector('.cx-page, .cx-focus');
  if (!box || typeof window === 'undefined') return;
  const focus = box.classList.contains('cx-focus');
  const avail = Math.max(300, availBelow(box, focus ? 10 : 18));
  box.style.setProperty('--cx-h', `${avail}px`);
  if (focus) {
    if (box.classList.contains('pic')) { box.style.setProperty('--cx-pw', `${Math.min(DESK_MAX, Math.max(240, box.clientWidth - 4))}px`); box.style.setProperty('--cx-ph', `${avail - 4}px`); return; }
    if (box.classList.contains('desk')) fitDesk(box, avail);
    // Sideways (owner r10): art with no shape of its own (a cast pose, a cover crop) fills the room left of the side column.
    else if (box.classList.contains('land')) fitLand(box, null);
    return;
  }
  if (window.innerWidth <= 600) return;
  const rows = parseInt(box.style.getPropertyValue('--cx-rows'), 10) || 2;
  const gap = parseFloat(getComputedStyle(box).rowGap) || 14;
  const rowFit = (avail - 12 - (rows - 1) * gap) / rows;
  const scroll = rowFit < ROW_MIN;
  const rowH = scroll ? Math.max(300, Math.min(avail * 0.62, box.clientWidth * 0.42, 520)) : rowFit;
  box.classList.toggle('cx-scroll', scroll);
  box.style.setProperty('--cx-rowh', `${Math.floor(rowH)}px`);
  fitWords(box, avail, rowH);
}

/**
 * Focus on a desktop or tablet (D54): one panel centred in the free view, of
 * comic proportions rather than the whole box. A landscape window: the view's
 * height, about 7:5 wide (7:4 on a short one), never wider than DESK_MAX. An
 * upright tablet: the full width, at most DESK_TALL times as tall. Words and
 * lettering scale with the panel's height (CSS, --cx-ph).
 */
const DESK_MAX = 1240;
const DESK_TALL = 1.45;
function fitDesk(box, avail) {
  const W0 = Math.max(240, box.clientWidth - 4);
  let w = W0;
  let h = avail;
  if (W0 >= avail) {
    w = Math.min(W0, Math.round(avail * (avail < 620 ? 1.75 : 1.4)), DESK_MAX);
    if (w === W0) h = Math.min(avail, Math.round(w / 1.2));
  } else {
    h = Math.min(avail, Math.round(W0 * DESK_TALL));
  }
  box.style.setProperty('--cx-pw', `${w}px`);
  box.style.setProperty('--cx-ph', `${h}px`);
}

/**
 * Every panel's words leave its art in view: they cover at most WORDS_SHARE
 * of a panel with art. The lettering steps down (to 90 %) until they do; a
 * panel whose words still need more grows taller (its row with it, the page
 * scrolls), never the words cut or the art buried.
 * The words of beats not reached yet hold their place (visibility), so this
 * runs once per slide and size, not per beat.
 */
function fitWords(box, h, rowH) {
  const key = `${h}|${rowH}|${box.clientWidth}|${box.childElementCount}`;
  if (box._cxFit === key) return;
  box._cxFit = key;
  const panels = [...box.querySelectorAll(':scope > .cx-panel')];
  for (const p of panels) p.style.removeProperty('min-height');
  const share = (p) => (p.querySelector('.cx-art-box') && !p.classList.contains('lettering') ? WORDS_SHARE : 1);
  const need = (p) => {
    const lines = p.querySelector('.cx-lines');
    return lines ? Math.ceil(lines.offsetHeight / share(p)) : 0;
  };
  const tight = () => panels.some((p) => need(p) > p.clientHeight + 1);
  box.classList.remove('cx-grow');
  let f = 1;
  box.style.setProperty('--cx-fit', '1');
  while (tight() && f > 0.91) {
    f = Math.round((f - 0.05) * 100) / 100;
    box.style.setProperty('--cx-fit', String(f));
  }
  if (!tight()) return;
  box.classList.add('cx-grow');
  for (const p of panels) {
    const n = need(p);
    if (n > rowH) p.style.minHeight = `${n}px`;
  }
}

/** The page scrolls: the panel being read comes into view when the beat changes (smoothly, the least distance). */
function showPanel(cb) {
  if (cb._cxShown === cb._step) return;
  cb._cxShown = cb._step;
  const now = cb.shadowRoot?.querySelector('.cx-page > .cx-panel.cx-now');
  if (!now || typeof window === 'undefined') return;
  requestAnimationFrame(() => {
    const cs = getComputedStyle(document.documentElement);
    const top = (parseFloat(cs.getPropertyValue('--lesson-sticky-header-h')) || 0) + 8;
    const bottom = window.innerHeight - (parseFloat(cs.getPropertyValue('--lesson-chrome-bottom')) || 0) - 12;
    const r = now.getBoundingClientRect();
    let dy = 0;
    if (r.bottom > bottom) dy = Math.min(r.bottom - bottom, r.top - top);
    else if (r.top < top) dy = r.top - top;
    if (Math.abs(dy) > 2) window.scrollBy({ top: dy, behavior: reduced() ? 'instant' : 'smooth' });
  });
}

/**
 * Focus: the camera over the picture. The image (natural size, one element)
 * is moved and scaled by a transform, so a move between two crops of the same
 * picture eases on the compositor. It aims below the words over the panel's
 * top (upright); beside them (landscape) the whole box is art. Snapped, not
 * flown: the first placement, a new picture, a resize, reduced motion.
 */
function placeCam(el, d, cb) {
  if (!d || el.closest('.cx-layer.out')) return;
  const img = el.querySelector('.cx-img');
  const pw = el.clientWidth;
  const ph = el.clientHeight;
  if (!img || !pw || !ph) return;
  const focus = el.closest('.cx-focus');
  const st0 = cb?._cxCam;
  if (focus.classList.contains('pic')) { placePic(el, d, cb, focus, st0); return; }
  const [x, y, w, h] = (el.dataset.rect || '0,0,1,1').split(',').map(Number);
  let under = 0;
  if (!focus.classList.contains('land')) {
    const ln = focus.querySelector('.cx-fl.in .cx-lines');
    if (ln) under = Math.min(ln.offsetTop + ln.offsetHeight, ph * 0.5);
  }
  // The crop fills the room under the words, and the picture always covers the whole panel (no bare band).
  const s = Math.max(pw / (w * d.w), (ph - under) / (h * d.h), ph / d.h, pw / d.w);
  const W = d.w * s;
  const H = d.h * s;
  const left = Math.min(0, Math.max(pw - W, pw / 2 - (x + w / 2) * W));
  const top = Math.min(0, Math.max(ph - H, under + (ph - under) / 2 - (y + h / 2) * H));
  const st = cb?._cxCam;
  const gen = st?.gen ?? 0;
  // A second placement during this move (the words settled) re-aims the move; after it, a resize snaps.
  const moving = el._cxGen === gen && performance.now() - (el._cxAt || 0) < 700;
  const snap = el._cxGen == null || (el._cxGen === gen && !moving) || !st || st.mode === 'enter' || st.mode === 'swap' || reduced();
  el.style.backgroundImage = 'none';
  const url = `url("${el.dataset.src.replace(/"/g, '%22')}")`;
  if (img.style.backgroundImage !== url) img.style.backgroundImage = url;
  img.style.width = `${d.w}px`;
  img.style.height = `${d.h}px`;
  const t = `translate(${left.toFixed(1)}px, ${top.toFixed(1)}px) scale(${s.toFixed(5)})`;
  // The same place again (any later render in this move): leave the move alone.
  if (el._cxT === t) { el._cxGen = gen; return; }
  el._cxT = t;
  if (snap) img.classList.add('snap');
  img.style.transform = t;
  if (snap) { void img.offsetWidth; img.classList.remove('snap'); } else if (el._cxGen !== gen) el._cxAt = performance.now();
  el._cxGen = gen;
}

/**
 * Focus on a phone held sideways (owner r8 to r10): one composition for every
 * panel. The art's frame (.cx-cam) stands at the left at the view's full
 * height; the beat's line reads in the side column right of it, joined to
 * the frame's edge and centred in the room above the lesson's nav row, which
 * sits at the column's foot (LessonSession side-nav, --lesson-side-nav-h).
 * The column is as narrow as one phrase reads well (comicSideW), so the art
 * is as large as the view allows:
 *   - a picture with its own shape (aspect a, a camera-reveal picture):
 *     the full height at that shape; a picture too wide for that keeps the
 *     column and is centred in the height;
 *   - other art (a cast pose, a cover crop, a title): the whole room left of
 *     the column.
 * A column wider than the line needs (COMIC_SIDE_CAP_MAX) centres the group.
 * Placed on the panel's vars (--cx-cam-*, --cx-band-*), read by CSS.
 */
const LAND_SHADOW = 5; // the frame's print shadow (--comic-offset), kept inside the box
function fitLand(focus, a, force = false) {
  const panel = focus.querySelector('.cx-fpanel');
  if (!panel || typeof window === 'undefined') return;
  const W = panel.clientWidth;
  const H = panel.clientHeight;
  if (!W || !H) return;
  const pr = panel.getBoundingClientRect();
  const nav = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--lesson-side-nav-h')) || 0;
  const key = `${W}|${H}|${a ? a.toFixed(4) : 'fill'}|${nav}|${window.innerWidth}|${Math.round(pr.right)}|${Math.round(pr.top)}`;
  if (!force && panel._cxLandKey === key) return;
  panel._cxLandKey = key;
  const set = (k, v) => panel.style.setProperty(k, `${Math.round(v)}px`);
  const join = 3; // the line's box overlaps the frame's border only, never the art
  // The column's least width, measured from the view's right edge (the nav row hugs that corner).
  const minCol = Math.max(160, comicSideW(window.innerWidth) - Math.max(0, window.innerWidth - pr.right));
  let h = H - LAND_SHADOW;
  let w;
  if (a) {
    w = h * a;
    if (w > W - minCol + join) { w = W - minCol + join; h = w / a; }
  } else {
    w = W - Math.max(minCol, Math.min(280, Math.round(W * 0.3))) + join;
  }
  const col = W - w + join;
  const capW = Math.min(col, COMIC_SIDE_CAP_MAX);
  const left = Math.max(0, (col - capW) / 2);
  const top = Math.max(0, (H - LAND_SHADOW - h) / 2);
  // The line: centred on the frame, in the room above the nav row.
  const navTop = nav ? Math.max(80, window.innerHeight - nav - 14 - pr.top) : H;
  const bandBot = Math.min(top + h, navTop);
  set('--cx-cam-l', left); set('--cx-cam-t', top); set('--cx-cam-w', w); set('--cx-cam-h', h);
  set('--cx-band-l', left + w - join); set('--cx-band-w', capW); set('--cx-band-t', top); set('--cx-band-h', Math.max(80, bandBot - top));
  set('--cx-band-b', H - bandBot);
}

/**
 * A camera-reveal picture in Focus (owner r6). The panel takes the picture's
 * own shape at the largest size the view allows once the words' band is
 * kept above it (beside it on a phone held sideways), the same size for
 * every beat of the slide (the band is the slide's longest words, estimated),
 * and the group is centred in the free height. Placed on the panel's vars
 * (--cx-cam-*, --cx-band-*), read by CSS.
 */
function fitPic(cb, focus, d) {
  const panel = focus.querySelector('.cx-fpanel');
  if (!panel || !d) return;
  const W = panel.clientWidth;
  const H = panel.clientHeight;
  if (!W || !H) return;
  const a = d.w / d.h;
  if (focus.classList.contains('land')) { panel._cxPicKey = ''; fitLand(focus, a); return; }
  const key = `${W}|${H}|${a.toFixed(4)}|${cb._step >= 0}|${window.innerWidth}`;
  if (panel._cxPicKey === key) return;
  panel._cxPicKey = key;
  const set = (k, v) => panel.style.setProperty(k, `${Math.round(v)}px`);
  // The band: the slide's longest picture beat, at the caption size, wrapped to the words' width.
  const fs = parseFloat(getComputedStyle(focus).getPropertyValue('--cx-cap-size')) || 17;
  const lineW = Math.min(W - 24, fs * 34) - 30;
  const model = comicModel(cb);
  let need = 0;
  const texts = [];
  for (const b of model.beats) {
    if (mediaOf(cb, b.index) !== 'image') continue;
    // Focus shows one step at a time (r7): the longest step sets the band.
    const parts = cb._steps?.[b.index]?.ask ? null : cb.focusPartsOf?.(String(cb._steps?.[b.index]?.md || '').replace(/^[ \t]{0,3}#{1,6}[ \t]+[^\n]*$/gm, '').trim());
    if (parts) for (const pt of parts) texts.push({ md: pt.md, kind: pt.kind === 'say' && pt.who ? 'say' : 'cap' });
    else texts.push(b);
  }
  // A bubble's speaker stands beside it on a desk (r11): narrower words, and the band at least the figure's height.
  const fig = desk() ? SPK_DESK + SPK_GAP : 0;
  for (const b of texts) {
    const txt = String(b.md || '').replace(/<!--[\s\S]*?-->/g, '').replace(/[*_`#>[\]]/g, '');
    const say = b.kind === 'say';
    const w = lineW - (say ? fig : 0);
    let lines = 0;
    let paras = 0;
    for (const para of txt.split(/\n+/)) if (para.trim()) { paras++; lines += Math.ceil((para.trim().length * fs * 0.56) / Math.max(120, w - (/^\s*[-*+]\s/.test(para) ? 24 : 0))); }
    need = Math.max(need, lines * fs * 1.4 + paras * 4 + 34 + (say ? fs * 1.3 + 38 : 0), say && fig ? SPK_DESK + 14 : 0);
  }
  const overlap = 6;
  const band = Math.round(Math.min(Math.max(need, 56), H * 0.38));
  const w = Math.min(W - 8, (H - band + overlap) * a);
  const h = w / a;
  const top = Math.max(0, (H - (band - overlap + h)) / 2);
  const left = (W - w) / 2;
  set('--cx-cam-l', left); set('--cx-cam-t', top + band - overlap); set('--cx-cam-w', w); set('--cx-cam-h', h);
  // The words: bottom-aligned in the band, from the panel's left edge (a little outside it).
  const bl = Math.max(0, left - 8);
  set('--cx-band-l', bl); set('--cx-band-w', Math.min(W - bl, Math.max(w + 8, Math.min(W, fs * 34)))); set('--cx-band-b', H - (top + band)); set('--cx-band-h', band);
}

/** The camera over a camera-reveal picture (r6): the rect contain-fit (all of it shows), else the whole picture. */
function placePic(el, d, cb, focus, st) {
  fitPic(cb, focus, d);
  const img = el.querySelector('.cx-img');
  const pw = el.clientWidth;
  const ph = el.clientHeight;
  if (!img || !pw || !ph) return;
  let [x, y, w, h] = (el.dataset.rect || '0,0,1,1').split(',').map(Number);
  const now = el.closest('.cx-layer.in') && !el.closest('.cx-layer.out');
  // Entering the slide: the whole picture for a beat's time, then the camera eases in.
  if (now && st && st.estab === 'wait' && !(x === 0 && y === 0 && w === 1 && h === 1)) {
    if (!st.estabTimer) {
      st.estabTimer = setTimeout(() => {
        st.estab = 'done';
        st.estabTimer = null;
        st.ease = 'slow';
        if (el.isConnected) placePic(el, d, cb, focus, st);
      }, ESTAB_MS);
    }
    [x, y, w, h] = [0, 0, 1, 1];
  }
  if (now && cb._cxWhole) [x, y, w, h] = [0, 0, 1, 1];
  const s0 = Math.min(pw / d.w, ph / d.h);
  const s = Math.max(s0, Math.min(pw / (w * d.w), ph / (h * d.h)));
  const W = d.w * s;
  const H = d.h * s;
  const left = W <= pw ? (pw - W) / 2 : Math.min(0, Math.max(pw - W, pw / 2 - (x + w / 2) * W));
  const top = H <= ph ? (ph - H) / 2 : Math.min(0, Math.max(ph - H, ph / 2 - (y + h / 2) * H));
  const gen = st?.gen ?? 0;
  const ease = !!st?.ease && !reduced();
  const moving = el._cxGen === gen && performance.now() - (el._cxAt || 0) < 700;
  const snap = !ease && (el._cxGen == null || (el._cxGen === gen && !moving) || !st || st.mode === 'enter' || st.mode === 'swap' || reduced());
  const url = `url("${el.dataset.src.replace(/"/g, '%22')}")`;
  el.style.backgroundImage = 'none';
  if (img.style.backgroundImage !== url) img.style.backgroundImage = url;
  img.style.width = `${d.w}px`;
  img.style.height = `${d.h}px`;
  const t = `translate(${left.toFixed(1)}px, ${top.toFixed(1)}px) scale(${s.toFixed(5)})`;
  if (el._cxT === t) { el._cxGen = gen; return; }
  el._cxT = t;
  img.classList.toggle('slow', st?.ease === 'slow');
  if (st) st.ease = null;
  if (snap) img.classList.add('snap');
  img.style.transform = t;
  if (snap) { void img.offsetWidth; img.classList.remove('snap'); } else el._cxAt = performance.now();
  el._cxGen = gen;
}
const ESTAB_MS = 1800;
// The speaker beside a desk bubble (r11): its figure's width, and the room between it and the bubble (the tail).
const SPK_DESK = 112;
const SPK_GAP = 26;

/** Focus places its camera once the incoming words have their height. */
async function placeFocus(cb) {
  const root = cb.shadowRoot;
  const mds = [...(root?.querySelectorAll('.cx-focus .cx-fl.in markdown-renderer') || [])];
  await Promise.all(mds.map((m) => m.updateComplete).filter(Boolean));
  if (!cb.isConnected) return;
  for (const el of root.querySelectorAll('.cx-focus .cx-crop')) dimsOf(el.dataset.src).then((d) => placeCrop(el, d, cb));
}

/** In a scrolling story column, keep the panel being read in view (column only, never the page). */
function showNow(cb) {
  const now = cb.shadowRoot?.querySelector('.cx-panel.cx-now');
  if (!now || now.closest('.cx-page')) return;
  let box = now.parentElement;
  while (box && box !== cb.shadowRoot) {
    if (box.scrollHeight > box.clientHeight + 1 && /(auto|scroll)/.test(getComputedStyle(box).overflowY)) break;
    box = box.parentElement;
  }
  if (!box || box === cb.shadowRoot) return;
  const r = now.getBoundingClientRect();
  const b = box.getBoundingClientRect();
  const over = r.bottom - b.bottom + 8;
  if (over > 0) box.scrollTop += Math.min(over, Math.max(0, r.top - b.top - 8));
}

/** Which Focus layout the window asks for (phone upright, phone beside, desk, or the Lens's upright check). */
const shapeOf = () => `${landscape()}|${desk()}|${portrait()}`;

/**
 * Focus words in a box that scrolls (the Lens line, the guided panel's words):
 * never clipped silently. While more lies below, the box fades at its foot
 * and its holder shows a chevron (.cx-ovf); scrolling to the end clears it.
 */
function markOverflow(cb) {
  const root = cb.shadowRoot;
  if (!root) return;
  // The unseen steps under the one being read (lensGhosts) never mark the holder.
  for (const el of root.querySelectorAll('.cx-in-lens:not(.cx-ghost), .cx-fl .cx-lines')) {
    const check = () => {
      const more = el.scrollHeight - el.scrollTop - el.clientHeight > 4;
      el.classList.toggle('ovf', more);
      const box = el.closest('.th-cap') || el.parentElement;
      box?.classList.toggle('cx-ovf', more);
      if (more && box) box.style.setProperty('--cx-ovf-b', `${Math.max(0, box.clientHeight - el.offsetTop - el.offsetHeight)}px`);
    };
    if (!el._cxOvf) {
      el._cxOvf = true;
      el.addEventListener('scroll', check, { passive: true });
      if (typeof ResizeObserver !== 'undefined') new ResizeObserver(check).observe(el);
    }
    requestAnimationFrame(check);
  }
}

export function comicUpdated(cb) {
  if (!comicOn(cb)) return;
  fitHeight(cb);
  // Lettering measured before the comic fonts arrive is measured again after.
  if (!cb._cxFonts && typeof document !== 'undefined' && document.fonts?.ready) {
    cb._cxFonts = true;
    const refit = () => {
      const box = cb.shadowRoot?.querySelector('.cx-page');
      if (box) box._cxFit = null;
      if (comicOn(cb) && cb.isConnected) fitHeight(cb);
    };
    document.fonts.ready.then(refit);
    document.fonts.addEventListener?.('loadingdone', refit);
    cb._cxFontsOff = () => document.fonts.removeEventListener?.('loadingdone', refit);
  }
  showNow(cb);
  showPanel(cb);
  markOverflow(cb);
  const crops = cb.shadowRoot?.querySelectorAll('.cx-page .cx-crop, .cx-strip .cx-crop') || [];
  for (const el of crops) {
    dimsOf(el.dataset.src).then((d) => placeCrop(el, d, cb));
  }
  placeFocus(cb);
  cb._cxShape ??= shapeOf();
  if (!cb._cxResize && typeof ResizeObserver !== 'undefined') {
    const onResize = () => {
      if (!comicOn(cb)) return;
      if (cb._cxCols && cb._cxCols !== pageCols(cb, comicModel(cb).cols) && cb.shadowRoot?.querySelector('.cx-page')) { cb.requestUpdate(); return; }
      // Rotating or resizing Focus: a different layout (upright, beside, desk) re-renders; the camera snaps.
      const shape = shapeOf();
      if (shape !== cb._cxShape) { cb._cxShape = shape; cb.requestUpdate(); return; }
      fitHeight(cb);
      cb.shadowRoot?.querySelectorAll('.cx-crop').forEach((el) => dimsOf(el.dataset.src).then((d) => placeCrop(el, d, cb)));
    };
    cb._cxResize = new ResizeObserver(onResize);
    cb._cxResize.observe(cb);
    // A window resized in height only leaves the block's own box as it is: the view's height still sizes the panel.
    let raf = 0;
    cb._cxWinResize = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(onResize); };
    window.addEventListener('resize', cb._cxWinResize);
  }
}

export function comicDisconnected(cb) {
  clearTimeout(cb._cxCam?.timer);
  cb._cxCam = null;
  cb._cxFontsOff?.();
  cb._cxFontsOff = null;
  cb._cxFonts = false;
  cb._cxResize?.disconnect();
  cb._cxResize = null;
  if (cb._cxWinResize) window.removeEventListener('resize', cb._cxWinResize);
  cb._cxWinResize = null;
  cb._cxShape = null;
}

// ── Styles ─────────────────────────────────────────────────────────────────

export const comicLookStyles = css`
  :host([data-look="comic"]) { --cx-cap-size: 15px; --cx-bubble-size: 16.5px; }

  /* The page: a grid of panels exactly the view's height (fitHeight sets
     --cx-h; fitWords steps the lettering down to fit, --cx-fit, and only if
     that is not enough lets the page grow, cx-grow). */
  .cx-page {
    display: grid; gap: var(--comic-gutter); box-sizing: border-box;
    grid-template-columns: repeat(var(--cx-cols, 4), minmax(0, 1fr));
    grid-template-rows: repeat(var(--cx-rows, 2), minmax(0, 1fr));
    height: var(--cx-h, 480px);
    padding: 2px 8px 10px 2px;
  }
  /* Rows of their own height (a narrow page, or words that needed a taller
     panel): the page grows past the view and scrolls. */
  .cx-page.cx-scroll, .cx-page.cx-grow {
    height: auto; grid-template-rows: none;
    grid-auto-rows: minmax(var(--cx-rowh, 300px), auto);
  }
  /* Words keep to a reading measure at the panel's top-left; the art shows beside them. */
  .cx-page .cx-cap { max-width: min(100%, 36em); }
  .cx-page .cx-bubble { max-width: min(calc(100% - 22px), 30em); }

  /* A panel: ink rim, offset print shadow, tone fill, halftone in one corner. */
  .cx-panel {
    position: relative; overflow: hidden; min-width: 0; min-height: 0; isolation: isolate;
    display: flex; flex-direction: column;
    background: var(--cx-tone, var(--comic-paper));
    border: var(--comic-ink-w) solid var(--comic-ink);
    box-shadow: var(--comic-offset) 0 var(--comic-shadow);
    color: var(--comic-text);
  }
  .cx-panel::before {
    content: ''; position: absolute; inset: 0; z-index: 0; pointer-events: none;
    background-image: radial-gradient(circle, var(--cx-dot, var(--comic-tone-dot)) 32%, transparent 36%);
    background-size: var(--comic-dot) var(--comic-dot);
    -webkit-mask-image: linear-gradient(150deg, transparent 18%, black 95%);
    mask-image: linear-gradient(150deg, transparent 18%, black 95%);
  }
  .cx-panel.tone-paper { --cx-tone: var(--comic-paper); }
  .cx-panel.tone-gold { --cx-tone: var(--comic-tone-gold); }
  .cx-panel.tone-sage { --cx-tone: var(--comic-tone-sage); }
  .cx-panel.tone-sky { --cx-tone: var(--comic-tone-sky); }
  .cx-panel.tone-rose { --cx-tone: var(--comic-tone-rose); }
  .cx-panel.tone-night { --cx-tone: var(--comic-tone-night); --cx-dot: var(--comic-tone-dot-night); }
  .cx-panel.burst::after {
    content: ''; position: absolute; inset: -40%; z-index: 0; pointer-events: none;
    background: repeating-conic-gradient(from 0deg at 72% 70%, var(--comic-tone-dot) 0deg 3deg, transparent 3deg 12deg);
  }
  .cx-panel.glow::after {
    content: ''; position: absolute; inset: 0; z-index: 0; pointer-events: none;
    background: radial-gradient(circle at 60% 80%, var(--comic-glow) 0, transparent 62%);
  }
  /* Not reached yet: drawn, art in place under a page-coloured veil, no words. */
  .cx-veil { position: absolute; inset: 0; z-index: 5; background: var(--comic-ahead-veil); pointer-events: none; }
  .cx-panel.cx-ahead { box-shadow: 3px 3px 0 var(--comic-shadow); }
  .cx-panel.cx-ahead .cx-sfx { visibility: hidden; }

  /* Words first (top-left, comic convention), art in the room left below. */
  .cx-lines { position: relative; z-index: 3; flex: none; display: flex; flex-direction: column; align-items: flex-start; gap: 10px; padding: 0 12px 6px 0; min-width: 0; max-width: 100%; }
  .cx-line.cx-later { visibility: hidden; }
  .cx-line markdown-renderer { display: block; margin-bottom: -1rem; } /* its last paragraph's own 1rem */
  .cx-panel.art-none .cx-lines { flex: 1 1 auto; justify-content: center; padding: 12px 16px 12px 0; }
  .cx-art-box { position: relative; z-index: 1; flex: 1 1 auto; min-height: 0; }
  .cx-strip .cx-art-box, .cx-focus .cx-art-box { min-height: 64px; }
  /* On the page the art fills the panel and the words sit over its top-left. */
  .cx-page .cx-art-box { position: absolute; inset: 0; }
  .cx-page .cx-art.cut { height: 74%; }
  .cx-page .cx-art.cut.at-center { height: 66%; }
  .cx-page .cx-art.prop { height: 48%; bottom: 6%; }
  .cx-art { position: absolute; bottom: 0; height: 100%; max-width: 92%; object-fit: contain; object-position: bottom; pointer-events: none; }
  .cx-art.at-left { left: 6%; }
  .cx-art.at-right { right: 5%; }
  .cx-art.at-center { left: 50%; transform: translateX(-50%); }
  .cx-art.pose { height: min(100%, 220px); }
  .cx-crop { position: absolute; inset: 8px 0 0; background-repeat: no-repeat; border-top: var(--comic-ink-w-thin) solid var(--comic-ink); }
  .cx-art.prop { height: 72%; max-width: 46%; }
  .cx-art.prop.at-left { left: 7%; } .cx-art.prop.at-right { right: 7%; bottom: 4%; }
  .cx-panel.art-crop .cx-crop { inset: 0; }

  /* The narrator's caption box: square, ink rule on two sides, at the edge. */
  .cx-cap {
    margin: 0; max-width: 100%; box-sizing: border-box;
    background: var(--comic-caption-fill); color: var(--comic-caption-ink);
    border: var(--comic-ink-w-thin) solid var(--comic-ink); border-top: 0; border-left: 0;
    box-shadow: 3px 3px 0 var(--comic-shadow);
    padding: 8px 12px 9px;
    font: 600 calc(var(--cx-cap-size) * var(--cx-fit, 1))/1.45 var(--comic-font-body);
    --narr-word-next: var(--comic-caption-next);
    --narr-word-now-ink: var(--comic-caption-ink);
    --narr-word-sweep: var(--comic-word-sweep);
    --text-main: var(--comic-caption-ink);
    --text-soft: var(--comic-caption-ink);
  }
  .cx-cap.lens { background: var(--comic-lens-rim); color: var(--comic-lens-rim-ink); --text-main: var(--comic-lens-rim-ink); --text-soft: var(--comic-lens-rim-ink); }
  .cx-kick { display: block; font: 800 11px/1.3 var(--comic-font-body); letter-spacing: 0.12em; text-transform: uppercase; margin-bottom: 2px; }
  .cx-cap markdown-renderer, .cx-bubble markdown-renderer { font: inherit; color: inherit; }

  /* Speech bubble: paper in both themes (D46), tailed toward the speaker. */
  .cx-bubble {
    position: relative; box-sizing: border-box; max-width: calc(100% - 22px);
    margin: 14px 0 22px 12px;
    background: var(--comic-bubble-fill); color: var(--comic-bubble-text);
    border: 2.5px solid var(--comic-bubble-line); border-radius: var(--comic-radius-bubble);
    box-shadow: 2px 3px 0 var(--comic-shadow);
    padding: 15px 16px 11px;
    font: 600 calc(var(--cx-bubble-size) * var(--cx-fit, 1))/1.34 var(--comic-font-letter);
    --text-main: var(--comic-bubble-text);
    --text-soft: var(--comic-bubble-text);
    --narr-word-next: var(--comic-bubble-next);
    --narr-word-now-ink: var(--comic-bubble-text);
    --narr-word-sweep: var(--comic-word-sweep);
  }
  .cx-bubble::before, .cx-bubble::after { content: ''; position: absolute; top: 100%; width: 26px; height: 20px; pointer-events: none; }
  .cx-bubble.tail-left::before { left: 30px; background: var(--comic-bubble-line); clip-path: polygon(0 0, 100% 0, 14% 100%); }
  .cx-bubble.tail-left::after { left: 32px; top: calc(100% - 2.5px); background: var(--comic-bubble-fill); clip-path: polygon(3px 0, calc(100% - 7px) 0, 16% calc(100% - 7px)); }
  .cx-bubble.tail-right { margin-left: auto; align-self: flex-end; }
  .cx-bubble.tail-right::before { right: 34px; background: var(--comic-bubble-line); clip-path: polygon(0 0, 100% 0, 86% 100%); }
  .cx-bubble.tail-right::after { right: 36px; top: calc(100% - 2.5px); background: var(--comic-bubble-fill); clip-path: polygon(7px 0, calc(100% - 3px) 0, 84% calc(100% - 7px)); }
  /* think: a cloud, the tail two puffs */
  .cx-bubble.think { border-radius: 999px; padding: 16px 24px 12px; }
  .cx-bubble.think::before, .cx-bubble.think::after { clip-path: none; background: var(--comic-bubble-fill); border: 2.5px solid var(--comic-bubble-line); border-radius: 50%; }
  .cx-bubble.think::before { width: 15px; height: 12px; top: calc(100% + 3px); }
  .cx-bubble.think::after { width: 9px; height: 8px; top: calc(100% + 18px); }
  .cx-bubble.think.tail-left::before { left: 40px; } .cx-bubble.think.tail-left::after { left: 30px; }
  .cx-bubble.think.tail-right::before { right: 44px; } .cx-bubble.think.tail-right::after { right: 34px; }
  /* shout: heavier line, a tilt, bolder letters */
  .cx-bubble.shout { border-width: 3.5px; transform: rotate(-1deg); font-weight: 700; }
  /* the silent reply: an empty bubble, three dots */
  .cx-bubble.silence { min-width: 120px; font: 800 22px/1 var(--comic-font-letter); letter-spacing: 0.1em; padding: 12px 22px 14px; }
  /* A bubble with its speaker beside it (desk, r11): the figure stands at the
     bubble's foot, the tail points at them from the bubble's left edge. */
  .cx-said { display: flex; align-items: flex-end; gap: 26px; max-width: 100%; min-width: 0; }
  .cx-said > .cx-spk { flex: none; width: 112px; line-height: 0; }
  .cx-said > .cx-spk > * { width: 100%; }
  .cx-said > .cx-bubble { flex: 0 1 auto; min-width: 0; margin: 16px 0 10px 0; max-width: none; }
  .cx-bubble.tail-side::before { top: auto; bottom: 12px; left: -21px; width: 24px; height: 22px; clip-path: polygon(100% 0, 100% 100%, 0 82%); }
  .cx-bubble.tail-side::after { top: auto; bottom: 14.5px; left: -16px; width: 19px; height: 16px; clip-path: polygon(100% 0, 100% 100%, 0 80%); background: var(--comic-bubble-fill); }
  .cx-bubble.tail-side::before { background: var(--comic-bubble-line); }
  .cx-bubble.think.tail-side::before { clip-path: none; background: var(--comic-bubble-fill); left: -20px; bottom: 16px; width: 15px; height: 12px; }
  .cx-bubble.think.tail-side::after { clip-path: none; background: var(--comic-bubble-fill); left: -34px; bottom: 8px; width: 9px; height: 8px; }
  .cx-tag {
    position: absolute; top: -12px; left: 14px;
    background: var(--comic-tag-fill); color: var(--comic-tag-ink);
    font: 800 11px/1 var(--comic-font-body); letter-spacing: 0.14em; text-transform: uppercase;
    padding: 5px 8px 4px; transform: rotate(-2deg);
  }
  .cx-bubble.tail-right .cx-tag { left: auto; right: 14px; transform: rotate(2deg); }

  /* lettering: the key line is the panel */
  .cx-title { padding: 18px 16px 4px; font: 400 calc(clamp(22px, 2.3vw, 32px) * var(--cx-fit, 1))/1.08 var(--comic-font-display); color: var(--comic-title-ink); --text-main: var(--comic-title-ink); }
  .cx-title markdown-renderer { font: inherit; color: inherit; }
  .cx-panel.lettering .cx-lines { flex: 1 1 auto; justify-content: center; }

  .cx-sfx {
    position: absolute; z-index: 4; pointer-events: none; left: 8%; bottom: 10%;
    font: 400 clamp(20px, 2.2vw, 30px)/0.9 var(--comic-font-display);
    color: var(--comic-sfx-fill); -webkit-text-stroke: 2px var(--comic-sfx-stroke); paint-order: stroke fill;
    text-shadow: 3px 4px 0 var(--comic-sfx-stroke); white-space: nowrap; transform: rotate(-8deg);
  }
  .cx-sfx.alt { color: var(--comic-sfx-alt); }
  .cx-sfx.n1 { left: auto; right: 8%; bottom: 40%; transform: rotate(6deg); }
  .cx-sfx.n2 { left: 40%; bottom: 62%; }
  .cx-panel.art-crop .cx-sfx.n0 { bottom: auto; top: calc(var(--cx-sfx-top, 40%)); }
  .cx-panel[class] .cx-sfx.at-top { top: 30%; bottom: auto; left: 44%; right: auto; transform: rotate(-6deg); }
  .cx-panel[class] .cx-sfx.at-bottom { top: auto; bottom: 9%; left: 6%; right: auto; transform: rotate(-10deg); }

  /* Motion: a panel springs in, a bubble pops; transform and opacity only, then rest. */
  @media (prefers-reduced-motion: no-preference) {
    .cx-panel.cx-now { animation: cx-panel-in 0.42s var(--comic-spring) both; }
    .cx-line.rv-current.cx-bubble { animation: cx-pop 0.36s var(--comic-spring) both; transform-origin: 30px 100%; }
    .cx-line.rv-current.cx-bubble.shout { animation-name: cx-pop-shout; }
    /* Focus moves as a whole (the guided view below), not panel by panel. */
    .cx-focus .cx-line.rv-current.cx-bubble { animation: none; }
    @keyframes cx-panel-in { from { transform: translateY(4px) scale(0.985); } to { transform: none; } }
    @keyframes cx-pop { from { opacity: 0; transform: scale(0.85); } to { opacity: 1; transform: none; } }
    @keyframes cx-pop-shout { from { opacity: 0; transform: rotate(-1deg) scale(0.85); } to { opacity: 1; transform: rotate(-1deg); } }
  }

  /* The story column beside the live scene. */
  .cx-strip { display: flex; flex-direction: column; gap: var(--comic-gutter); padding: 4px 10px 10px 2px; }
  .cx-strip .cx-panel { flex-direction: row; min-height: 150px; }
  .cx-strip .cx-lines { flex: 1 1 auto; padding-bottom: 10px; }
  .cx-strip .cx-art-box { flex: 0 0 34%; min-height: 0; }
  .cx-strip .cx-panel.art-none .cx-art-box, .cx-strip .cx-panel:not(:has(.cx-art-box)) { min-height: 0; }
  .cx-so-far { margin-top: 12px; }

  /* The Lens: the theatre's window as a panel. */
  :host([data-look="comic"]) .th-win { border: var(--comic-ink-w) solid var(--comic-ink); box-shadow: var(--comic-offset) 0 var(--comic-shadow); border-radius: 0; background: var(--comic-lens-fill); }
  :host([data-look="comic"]) .th-win > .cb-stage-head { background: var(--comic-lens-rim); color: var(--comic-lens-rim-ink); }
  /* One frame only (r3): the Lens panel's ink rim. The theatre's own rounded
     frame inside it (head, stage, controls) gives way. Its border widths stay,
     transparent, because StoryTheatre's fit maths reads them (--th-rule). */
  :host([data-look="comic"]) .th-win > .cb-stage-head,
  :host([data-look="comic"]) .th-win > .th-stage,
  :host([data-look="comic"]) .th-win .th-ctrls.side,
  :host([data-look="comic"]) .th-win .th-ctrls:not(.tray):not(.side) .cb-sim-controls {
    border-color: transparent; border-radius: 0; box-shadow: none;
  }
  :host([data-look="comic"]) .th-win .th-ctrls:not(.tray):not(.side) .cb-sim-controls { border-top-style: solid; border-top-color: var(--comic-ink); }
  :host([data-look="comic"]) .th-win .th-ctrls.side { border-left-style: solid; border-left-color: var(--comic-ink); }
  :host([data-look="comic"]) .th-win.ctrl-side, :host([data-look="comic"]) .th-win.floating { border-radius: 0; }
  :host([data-look="comic"]) .th-ctrls.tray.open { border-radius: 0; border-color: var(--comic-ink); box-shadow: var(--comic-offset) 0 var(--comic-shadow); }
  /* The scene's controls outside the panel (r11): a small printed card of their own. */
  :host([data-look="comic"]) .th-win[data-ctrl-out] > .th-ctrls.out {
    background: var(--comic-paper); color: var(--comic-text);
    border: var(--comic-ink-w-thin) solid var(--comic-ink); border-radius: 0; box-shadow: 3px 3px 0 var(--comic-shadow);
    padding: 8px 10px 10px;
  }
  :host([data-look="comic"]) .th-win[data-ctrl-out] > .th-ctrls.out .cb-sim-controls { padding: 0; background: none; gap: 8px; }
  :host([data-look="comic"]) .th-win:not([data-ctrl-out]) > .th-ctrls.out { border: var(--th-rule) solid var(--comic-ink); border-top: 0; border-radius: 0; background: var(--comic-lens-fill); }
  /* The world lever's row (a phone): a strip of the same panel, ruled off from the scene in ink. */
  :host([data-look="comic"]) .cb-lever-row { background: var(--comic-lens-fill); border-color: var(--comic-ink); border-bottom: var(--comic-ink-w-thin) solid var(--comic-ink); }
  :host([data-look="comic"]) .th-lever { border-inline-color: transparent; }
  :host([data-look="comic"]) .cb-sim-wrap > .cb-lever-row:first-child { border-radius: 0; }
  :host([data-look="comic"]) .cb-sim-wrap > .cb-lever-row + .sim-host-container { border-radius: 0; border-top-width: 0; }
  /* A scene outside the theatre (the page layout): one square ink frame. */
  :host([data-look="comic"]) .cb-sim-wrap .sim-host-container:not(.sim-host-container--frameless) {
    border-radius: 0; border-color: var(--comic-ink); box-shadow: var(--comic-offset) 0 var(--comic-shadow);
  }
  :host([data-look="comic"]) .cb-sim-wrap .cb-stage-head { border-radius: 0; border-color: var(--comic-ink); }
  /* Focus, upright phone, a simulation beat: the line at the Lens panel's top-left, above the scene. */
  .th-win:has(.cx-in-lens) > .cb-stage-head { order: 0; }
  .th-win:has(.cx-in-lens) > .th-cap { order: 1; margin: 0; padding: 0; max-width: none; }
  .th-win:has(.cx-in-lens) > .th-lever, .th-win:has(.cx-in-lens) > .th-stage { order: 2; }
  .th-win:has(.cx-in-lens) > .th-ctrls, .th-win:has(.cx-in-lens) > .th-ctrls > * { order: 3; }
  /* Controls beside the scene (desk, D54): they span the line's row and the scene's, so a short line leaves no band. */
  .th-win.ctrl-side:has(.cx-in-lens) > .th-ctrls.side { grid-row: 2 / span 2; }
  .th-win.ctrl-side.has-lever:has(.cx-in-lens) { grid-template-rows: auto auto auto auto; }
  .th-win.ctrl-side.has-lever:has(.cx-in-lens) > .th-cap { grid-column: 1 / -1; grid-row: 2; }
  .th-win.ctrl-side.has-lever:has(.cx-in-lens) > .th-lever { grid-row: 3; }
  .th-win.ctrl-side.has-lever:has(.cx-in-lens) > .th-stage, .th-win.ctrl-side.has-lever:has(.cx-in-lens) > .th-ctrls.side { grid-row: 4; }
  /* The line being read never calms away with the chrome. */
  :host([narr-calm]) .th-cap:has(.cx-in-lens) { opacity: 1; }
  .cx-in-lens { --cx-cap-size: 15.5px; --cx-bubble-size: 16.5px; display: flex; flex-direction: column; align-items: flex-start; max-height: 34vh; overflow-y: auto; overscroll-behavior: contain; background: var(--comic-lens-fill); padding-bottom: 4px; }
  .cx-in-lens .cx-bubble { margin: 16px 10px 22px 12px; padding: 12px 14px 9px; }
  .cx-in-lens .cx-bubble.think { margin-bottom: 30px; }
  /* The phone page layout's scene frame is the Lens panel too. */
  :host([data-look="comic"]) .cb-sim-wrap > .cb-stage-head { background: var(--comic-lens-rim); color: var(--comic-lens-rim-ink); border-color: var(--comic-ink); border-radius: 0; }
  :host([data-look="comic"]) .cb-sim-wrap > .cb-stage-head + .cx-stack + .sim-host-container,
  :host([data-look="comic"]) .cb-sim-wrap > .cb-stage-head + .sim-host-container { border-radius: 0; border-color: var(--comic-ink); }
  /* The page layout of a tall scene on a phone: the line sits in the frame, so no band above it. */
  :host([data-look="comic"]) [class*="cb-layout-"] > .cb-sim-wrap:has(.cx-in-lens) { margin-top: 0; }
  .cb-sim-wrap > .cx-stack > .cx-in-lens { border-inline: var(--comic-ink-w) solid var(--comic-ink); }
  .cb-sim-wrap > .cx-stack:first-child > .cx-in-lens { border-top: var(--comic-ink-w) solid var(--comic-ink); }
  /* Every step of the panel, stacked in one cell, only the one being read seen (owner r11):
     the cell is the tallest step's, so the panel never shifts between steps. */
  .cx-stack { display: grid; min-width: 0; }
  /* A control this beat hides, and a bar with none to show: their room kept, unseen (r11). */
  .cb-ctrl-kept { display: contents; visibility: hidden; }
  .cb-sim-controls.all-kept { visibility: hidden; }
  .cx-stack > .cx-in-lens { grid-area: 1 / 1; align-self: end; min-width: 0; }
  .cx-stack > .cx-ghost { visibility: hidden; pointer-events: none; }
  .cx-spk-blank { display: block; width: 100%; aspect-ratio: 1 / 1; }

  /* The Lens on an upright phone (pilot 2026-11-26, StoryTheatre .th.lbx):
     the panel's ink frame moves to the stage, which hugs the scene's aspect;
     the line is a caption box over the panel's top-left edge, the strip one
     button at its top-right, and the group sits centred in the slot. */
  :host([data-look="comic"][narrated]) .th.lbx > .th-slot { justify-content: center; }
  :host([data-look="comic"]) .th.lbx .th-win { border-color: transparent; box-shadow: none; background: none; padding: 0 5px 5px 0; }
  :host([data-look="comic"]) .th.lbx .th-win > .th-stage {
    flex: none; min-height: 0;
    border: var(--th-rule) solid var(--comic-ink); box-shadow: var(--comic-offset) 0 var(--comic-shadow);
    background: var(--comic-lens-fill);
  }
  /* Sideways (owner r8): the tools button leaves the scene for the top of the words' column beside it. */
  .th.fold:not(.lbx) .th-win { overflow: visible; }
  .th.fold:not(.lbx) .th-win > .cb-stage-head { top: 0; right: auto; left: calc(100% + 4px); align-items: flex-start; }
  .th.fold:not(.lbx) .th-more-row { justify-content: flex-start; }
  .th.fold .th-win > .cb-stage-head {
    position: absolute; top: 0; right: 5px; z-index: 6; width: auto; min-height: 0; padding: 0; gap: 0;
    background: none; border: 0; overflow: visible; flex-direction: column; align-items: flex-end;
  }
  .th.fold .th-win > .cb-stage-head > :not(.th-hb.more):not(.th-more-row) { display: none; }
  .th.fold .th-hb.more, .th.fold .th-more-row .th-hb {
    width: 40px; height: 40px; border-radius: 0;
    background: var(--comic-paper); color: var(--comic-ink);
    border: var(--comic-ink-w-thin) solid var(--comic-ink); box-shadow: 2px 2px 0 var(--comic-shadow);
  }
  .th.fold .th-hb.more[aria-pressed="true"] { background: var(--comic-caption-fill); color: var(--comic-caption-ink); }
  .th.fold .th-hb.more svg, .th.fold .th-more-row .th-hb svg { width: 18px; height: 18px; }
  .th.fold .th-more-row { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 6px; margin-top: 6px; max-width: 240px; }
  .th.fold .th-win .th-more-row > .th-sep { display: none; }
  /* Opened from the lesson's More menu (owner r10): the row alone at the column's top, its own Close last. */
  .th.fold .th-more-row.nav { margin-top: 0; width: 190px; max-width: 190px; justify-content: flex-start; }
  .th.fold .th-more-row .th-hb.more-close { background: var(--comic-caption-fill); color: var(--comic-caption-ink); }
  .th.fold .th-more-row .th-hb.rotate { width: auto; padding: 0 10px; gap: 6px; }
  .th.fold .th-more-row .th-hb.rotate .lbl { display: inline; }
  :host([data-look="comic"]) .th.lbx .th-win .th-ctrls:not(.tray):not(.side) .cb-sim-controls { border: var(--th-rule) solid var(--comic-ink); border-top: 0; box-shadow: var(--comic-offset) 0 var(--comic-shadow); }
  .th.lbx .th-win > .th-cap { position: relative; z-index: 4; align-self: flex-start; margin: 0; max-width: calc(100% - 52px); }
  /* Each step's own tuck over the panel's edge (a box overlaps it, lettering keeps a gap),
     set on the step in the stack so the cell, and the panel, stay put. */
  .th.lbx .cx-stack > .cx-in-lens { margin-bottom: -12px; }
  /* A caption box is the stack's full width on a phone: one box size for the slide. */
  .th.lbx .cx-stack > .cx-in-lens.phone > .cx-cap { align-self: stretch; }
  .th.lbx .cx-in-lens.phone { background: none; padding: 0 5px 5px 0; max-height: 32vh; overflow-y: auto; }
  .th.lbx .cx-in-lens.phone > .cx-cap { border: var(--comic-ink-w-thin) solid var(--comic-ink); }
  /* 16 px over a bubble: its speaker's tag stands 12 px above it, inside this scrolling box (r11: it was clipped). */
  .th.lbx .cx-in-lens.phone > .cx-bubble { margin: 16px 6px 22px 8px; }
  .th.lbx .cx-in-lens.phone > .cx-bubble.think { margin-bottom: 30px; }
  /* Lettering (a key line, no box) never touches the panel (r11): a clear gap, not the caption box's overlap. */
  .th.lbx .cx-stack > .cx-in-lens:has(> .cx-title) { margin-bottom: 14px; }
  .th.lbx .cx-in-lens > .cx-title { padding: 6px 12px 2px 14px; }
  .th.lbx .cx-stack > .cx-in-lens:has(> .cx-bubble) { margin-bottom: -16px; }
  /* Desk (owner r4): the same panel, centred; the caption box keeps a
     reading width over the top-left edge instead of a column beside. */
  .th.lbx .th-win > .th-stage, .th.lbx .th-win > .th-ctrls:not(.out) { width: var(--lbx-panel-w, auto); align-self: center; box-sizing: border-box; }
  .th.lbx .th-win > .cb-stage-head:has(~ .th-cap .cx-in-lens.desk) { top: calc(var(--lbx-cap-max, 0px) - 18px); right: calc(var(--lbx-inset-r, var(--lbx-inset, 0px)) - 6px); }
  .th.lbx .th-win > .th-cap:has(.cx-in-lens.desk) { max-width: min(calc(100% - var(--lbx-inset, 0px) - 40px), 600px); margin-left: calc(var(--lbx-inset, 0px) - 12px); display: flex; flex-direction: column; justify-content: flex-end; box-sizing: border-box; }
  .th.lbx .cx-stack > .cx-in-lens.desk:has(> .cx-bubble) { margin-bottom: -24px; }
  .th.lbx .cx-in-lens.desk { background: none; padding: 0 5px 5px 0; max-height: calc(var(--lbx-cap-max, 30vh) + 48px); align-items: flex-start; }
  .th.lbx .cx-in-lens.desk > .cx-cap { border: var(--comic-ink-w-thin) solid var(--comic-ink); }
  .th.lbx .cx-in-lens.desk > .cx-bubble { margin: 16px 6px 22px 8px; }
  .th.lbx .cx-in-lens.desk > .cx-bubble.think { margin-bottom: 30px; }
  .th.lbx .cx-stack > .cx-in-lens.desk:has(> .cx-bubble.think) { margin-bottom: -32px; }
  .th.lbx .cx-stack > .cx-in-lens.desk:has(> .cx-title) { margin-bottom: 16px; }
  /* A bubble with its speaker standing beside it: the figure's feet stay off the panel. */
  .th.lbx .cx-stack > .cx-in-lens.desk:has(> .cx-said) { margin-bottom: 8px; }

  /* More words below (markOverflow): a fade at the box's foot and a chevron chip. */
  .cx-in-lens.ovf, .cx-fl .cx-lines.ovf {
    -webkit-mask-image: linear-gradient(to bottom, black calc(100% - 40px), transparent);
    mask-image: linear-gradient(to bottom, black calc(100% - 40px), transparent);
  }
  .th-cap.cx-ovf { position: relative; } /* .cx-fl is already absolute (r6: relative left it 0 px tall) */
  .th-cap.cx-ovf::after, .cx-fl.cx-ovf::after {
    content: ''; position: absolute; z-index: 7; left: 50%; bottom: calc(var(--cx-ovf-b, 0px) + 2px); width: 30px; height: 22px; margin-left: -15px;
    pointer-events: none; box-sizing: border-box;
    background: var(--comic-paper); border: var(--comic-ink-w-thin) solid var(--comic-ink); box-shadow: 2px 2px 0 var(--comic-shadow);
    -webkit-mask: none; mask: none;
  }
  .th-cap.cx-ovf::before, .cx-fl.cx-ovf::before {
    content: ''; position: absolute; z-index: 8; left: 50%; bottom: calc(var(--cx-ovf-b, 0px) + 11px); width: 7px; height: 7px; margin-left: -5px;
    border-right: 2.5px solid var(--comic-ink); border-bottom: 2.5px solid var(--comic-ink); transform: rotate(45deg);
    pointer-events: none;
  }
  @media (prefers-reduced-motion: no-preference) {
    .th-cap.cx-ovf::before, .cx-fl.cx-ovf::before { animation: cx-nudge 1.4s ease-in-out 3; }
    @keyframes cx-nudge { 50% { translate: 0 3px; } }
  }

  .cx-sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
  /* A line hidden for the scene's Lens card: unseen, in its place (nothing moves), still read by a screen reader. */
  .cx-in-lens.cx-covered { opacity: 0; pointer-events: none; }
  /* Focus, the guided view: one panel, the whole view. The art fills it
     (.cx-cam, one or two layers), the words sit over its top (upright) or in
     a column beside it (landscape), so the art never changes size with them. */
  .cx-focus { height: var(--cx-h, 560px); display: flex; padding: 0 4px 4px 0; box-sizing: border-box; --cx-cap-size: 17px; --cx-bubble-size: 18.5px; --cx-wcol: min(50%, 420px); }
  .cx-focus .cx-fpanel { flex: 1 1 auto; display: block; transition: background-color 0.3s ease; }
  .cx-cam { position: absolute; inset: 0; z-index: 1; overflow: hidden; }
  .cx-layer { position: absolute; inset: 0; background: var(--cx-tone, var(--comic-paper)); }
  .cx-layer::before {
    content: ''; position: absolute; inset: 0; z-index: 0; pointer-events: none;
    background-image: radial-gradient(circle, var(--cx-dot, var(--comic-tone-dot)) 32%, transparent 36%);
    background-size: var(--comic-dot) var(--comic-dot);
    -webkit-mask-image: linear-gradient(150deg, transparent 18%, black 95%);
    mask-image: linear-gradient(150deg, transparent 18%, black 95%);
  }
  .cx-layer.tone-paper { --cx-tone: var(--comic-paper); }
  .cx-layer.tone-gold { --cx-tone: var(--comic-tone-gold); }
  .cx-layer.tone-sage { --cx-tone: var(--comic-tone-sage); }
  .cx-layer.tone-sky { --cx-tone: var(--comic-tone-sky); }
  .cx-layer.tone-rose { --cx-tone: var(--comic-tone-rose); }
  .cx-layer.tone-night { --cx-tone: var(--comic-tone-night); --cx-dot: var(--comic-tone-dot-night); }
  .cx-layer.burst::after { content: ''; position: absolute; inset: -40%; z-index: 0; pointer-events: none; background: repeating-conic-gradient(from 0deg at 72% 70%, var(--comic-tone-dot) 0deg 3deg, transparent 3deg 12deg); }
  .cx-layer.glow::after { content: ''; position: absolute; inset: 0; z-index: 0; pointer-events: none; background: radial-gradient(circle at 60% 80%, var(--comic-glow) 0, transparent 62%); }
  .cx-layer .cx-art-box { position: absolute; inset: 0; min-height: 0; }
  .cx-layer .cx-crop { inset: 0; border-top: 0; overflow: hidden; }
  .cx-img { position: absolute; left: 0; top: 0; transform-origin: 0 0; background-repeat: no-repeat; background-size: 100% 100%; will-change: transform; }
  .cx-page .cx-img, .cx-strip .cx-img { display: none; }
  .cx-focus .cx-art { height: 58%; }
  .cx-focus .cx-art.prop { height: 40%; bottom: 6%; }
  .cx-focus.land .cx-art { height: 90%; }
  .cx-focus.land .cx-art.prop { height: 60%; }
  .cx-fl { position: absolute; inset: 0; z-index: 3; pointer-events: none; }
  .cx-fx { position: absolute; inset: 0; z-index: 4; pointer-events: none; }
  .cx-fl.gone, .cx-fx.gone, .cx-layer.gone { display: none; }
  .cx-fl .cx-lines { position: absolute; top: 0; left: 0; right: 0; max-height: 46%; overflow-y: auto; overscroll-behavior: contain; pointer-events: auto; padding: 0 12px 6px 0; }
  .cx-fl.mid .cx-lines, .cx-fl.lettering .cx-lines { bottom: 0; max-height: none; justify-content: center; padding: 14px 18px 14px 0; }
  .cx-focus .cx-title { font-size: clamp(26px, 8vw, 36px); padding: 22px 18px; }
  /* A phone held sideways (owner r10, fitLand): the art's frame (.cx-cam at
     --cx-cam-*) at the left, full height; the line in the side column right
     of it (--cx-band-*), joined to the frame's edge; the page shows round
     them and the lesson's nav row sits at the column's foot. */
  .cx-focus.land { --cx-cap-size: 17px; --cx-bubble-size: 18.5px; padding: 0; }
  .cx-focus.land .cx-fpanel { background: none; border: 0; box-shadow: none; overflow: visible; }
  .cx-focus.land .cx-fpanel::before, .cx-focus.land .cx-fpanel::after { display: none; }
  .cx-focus.land .cx-fpanel .cx-cam, .cx-focus.land .cx-fpanel .cx-fx {
    inset: auto; left: var(--cx-cam-l, 0); top: var(--cx-cam-t, 0); width: var(--cx-cam-w, 70%); height: var(--cx-cam-h, 100%); right: auto; bottom: auto;
  }
  .cx-focus.land .cx-cam { box-sizing: border-box; border: var(--comic-ink-w) solid var(--comic-ink); box-shadow: var(--comic-offset) 0 var(--comic-shadow); background: var(--comic-paper); }
  .cx-focus.land .cx-fpanel .cx-fl .cx-lines {
    inset: auto; left: var(--cx-band-l, 70%); top: var(--cx-band-t, 0); width: var(--cx-band-w, 30%); height: var(--cx-band-h, 100%);
    max-height: none; justify-content: center; padding: 0; box-sizing: border-box; overflow-y: auto;
  }
  .cx-focus.land .cx-fpanel .cx-fl .cx-lines:has(.cx-bubble) { padding: 0 0 14px 6px; }
  .cx-focus.land .cx-fl .cx-cap { border: var(--comic-ink-w-thin) solid var(--comic-ink); padding: 9px 12px 10px; }
  .cx-focus.land .cx-fl .cx-bubble { margin: 14px 0 22px 8px; max-width: calc(100% - 12px); padding: 14px 14px 10px; }
  /* A title, or a panel with no art: the lettering is the panel, centred in the frame. */
  .cx-focus.land .cx-fpanel .cx-fl.mid .cx-lines, .cx-focus.land .cx-fpanel .cx-fl.lettering .cx-lines {
    left: var(--cx-cam-l, 0); top: var(--cx-cam-t, 0); width: var(--cx-cam-w, 70%); height: var(--cx-cam-h, 100%);
    align-items: center; padding: 14px 18px; text-align: center;
  }
  .cx-focus.land .cx-fpanel .cx-fl.mid .cx-cap, .cx-focus.land .cx-fpanel .cx-fl.lettering .cx-cap { max-width: min(100%, 26em); text-align: left; }
  /* A camera-reveal picture (owner r6): the frame is the picture's own shape
     (.cx-cam at --cx-cam-*); the words read in the band above it (beside it
     sideways), overlapping only its top edge; the page shows round them. */
  .cx-focus.pic .cx-fpanel { background: none; border: 0; box-shadow: none; overflow: visible; }
  .cx-focus.pic .cx-fpanel::before, .cx-focus.pic .cx-fpanel::after { display: none; }
  .cx-focus.pic .cx-fpanel .cx-cam, .cx-focus.pic .cx-fpanel .cx-fx {
    inset: auto; left: var(--cx-cam-l, 0); top: var(--cx-cam-t, 0); width: var(--cx-cam-w, 100%); height: var(--cx-cam-h, 100%); right: auto; bottom: auto;
  }
  .cx-focus.pic .cx-cam { box-sizing: border-box; border: var(--comic-ink-w) solid var(--comic-ink); box-shadow: var(--comic-offset) 0 var(--comic-shadow); background: var(--comic-paper); }
  .cx-focus.pic .cx-cam:has(~ .cx-whole) { cursor: zoom-in; }
  .cx-focus.pic .cx-cam:has(~ .cx-whole[aria-pressed="true"]) { cursor: zoom-out; }
  .cx-focus.pic .cx-fpanel .cx-fl .cx-lines {
    top: auto; right: auto; left: var(--cx-band-l, 0); bottom: var(--cx-band-b, auto); width: var(--cx-band-w, 100%);
    max-height: var(--cx-band-h, 46%); justify-content: flex-start; padding: 0 6px 0 0; box-sizing: border-box;
  }
  .cx-focus.pic.land .cx-fpanel .cx-fl .cx-lines { justify-content: center; padding: 0; top: var(--cx-band-t, var(--cx-cam-t, 0)); bottom: auto; height: var(--cx-band-h, 100%); }
  .cx-focus.pic.land .cx-fpanel .cx-fl .cx-lines:has(.cx-bubble) { padding: 0 0 14px 6px; }
  .cx-focus.pic .cx-fl .cx-cap { border: var(--comic-ink-w-thin) solid var(--comic-ink); }
  .cx-focus.pic .cx-fl .cx-bubble { margin-bottom: 4px; }
  .cx-focus.pic .cx-fpanel .cx-fl .cx-lines:has(.cx-bubble) { padding-bottom: 20px; }
  .cx-whole {
    position: absolute; z-index: 5; width: 34px; height: 34px; padding: 0; display: grid; place-items: center; cursor: pointer;
    top: calc(var(--cx-cam-t, 0px) + 8px); left: calc(var(--cx-cam-l, 0px) + var(--cx-cam-w, 100%) - 46px);
    background: var(--comic-paper); color: var(--comic-ink); border: var(--comic-ink-w-thin) solid var(--comic-ink); border-radius: 0;
    box-shadow: 2px 2px 0 var(--comic-shadow); opacity: 0.88;
  }
  .cx-whole:hover, .cx-whole:focus-visible { opacity: 1; }
  .cx-whole:focus-visible { outline: var(--focus-ring); outline-offset: 2px; }
  .cx-whole[aria-pressed="true"] { background: var(--comic-caption-fill); color: var(--comic-caption-ink); }
  @media (pointer: coarse) { .cx-whole { width: 40px; height: 40px; left: calc(var(--cx-cam-l, 0px) + var(--cx-cam-w, 100%) - 50px); } }
  /* Focus on a desktop or tablet (D54): one panel, sized by fitDesk, centred
     in the view; the words grow with it (17 to 22 px captions, 18.5 to 24 px bubbles). */
  .cx-focus.desk {
    justify-content: center; align-items: center;
    --cx-cap-size: clamp(17px, calc(var(--cx-ph, 600px) * 0.027), 22px);
    --cx-bubble-size: clamp(18.5px, calc(var(--cx-ph, 600px) * 0.03), 24px);
  }
  .cx-focus.desk .cx-fpanel { flex: 0 0 var(--cx-pw, 100%); height: var(--cx-ph, 100%); box-sizing: border-box; }
  .cx-focus.desk .cx-fl .cx-lines { max-height: 40%; padding: 0 16px 8px 0; }
  .cx-focus.desk .cx-cap { max-width: min(100%, 34em); }
  .cx-focus.desk .cx-bubble { max-width: min(calc(100% - 22px), 28em); }
  .cx-focus.desk .cx-title { font-size: clamp(30px, calc(var(--cx-ph, 600px) * 0.06), 48px); padding: 28px 26px; }
  /* An ask beat (Q-135a): the caption box holds the question, its options and
     the reply, so its words may take the whole panel (scrolling if long),
     never the caption band's share. */
  .cx-cap.cx-ask { width: min(100%, 34em); padding: 10px 14px 12px; }
  .cx-cap.cx-ask .ask-beat { gap: 10px; }
  .cx-fl .cx-lines:has(> .cx-ask), .cx-focus.desk .cx-fl .cx-lines:has(> .cx-ask) { bottom: 0; max-height: none; justify-content: flex-start; }
  .cx-in-lens.desk { --cx-cap-size: 17px; --cx-bubble-size: 18.5px; max-height: 36vh; }
  /* Desk, upright tablet: the line is a band the panel's full width. */
  .cx-in-lens.desk { align-items: stretch; }
  .cx-in-lens.desk > .cx-cap { max-width: none; border-inline: 0; }
  .cx-in-lens.desk > .cx-bubble { align-self: flex-start; }
  /* Desk, wide (r5): the line is a column beside the scene, the whole
     scene's height, its words centred (StoryTheatre sets --th-capw and
     data-cap-side, and counts the column in the scene's width). */
  .th:not(.max) .th-win[data-cap-side] { display: grid; grid-template-columns: var(--th-capw) minmax(0, 1fr); grid-template-rows: auto auto; }
  .th:not(.max) .th-win[data-cap-side].ctrl-side { grid-template-columns: var(--th-capw) minmax(0, 1fr) var(--ctrl-w, 240px); }
  .th:not(.max) .th-win[data-cap-side] > .cb-stage-head { grid-column: 1 / -1; grid-row: 1; }
  .th:not(.max) .th-win[data-cap-side] > .th-cap { grid-column: 1; grid-row: 2; display: flex; min-height: 0; border-right: var(--comic-ink-w) solid var(--comic-ink); }
  .th:not(.max) .th-win[data-cap-side] > .th-stage { grid-column: 2; grid-row: 2; }
  .th:not(.max) .th-win[data-cap-side] > .th-ctrls.side { grid-column: 3; grid-row: 2; }
  .th:not(.max) .th-win[data-cap-side] > .th-ctrls:not(.side):not(.tray) > * { grid-column: 1 / -1; }
  .th:not(.max) .th-win[data-cap-side] .cx-in-lens { flex: 1 1 auto; max-height: none; padding: 0; box-sizing: border-box;
    --cx-cap-size: clamp(17px, calc(var(--th-capw, 300px) * 0.055), 22px); --cx-bubble-size: clamp(18px, calc(var(--th-capw, 300px) * 0.058), 23px); }
  /* The caption fills the column, its words centred: no box beside dead space. */
  .th:not(.max) .th-win[data-cap-side] .cx-in-lens > .cx-cap { flex: 1 0 auto; display: flex; flex-direction: column; justify-content: center; border: 0; box-shadow: none; padding: 18px 20px; }
  .th:not(.max) .th-win[data-cap-side] .cx-in-lens > .cx-bubble { margin: auto 14px; align-self: center; max-width: calc(100% - 28px); box-sizing: border-box; }
  .th:not(.max) .th-win[data-cap-side] .cx-in-lens > .cx-bubble + .cx-bubble { margin-top: 0; }

  /* The move (about 0.75 s): words out (0.16 s), the camera eases to the next
     crop of the same picture, or the next picture slides in over the last
     (0.12 to 0.56 s), then the words come (0.5 s on). Back slides the other way.
     A beat in the same panel only swaps the words. Reduced motion: none of it. */
  @media (prefers-reduced-motion: no-preference) {
    .cx-img { transition: transform 0.44s cubic-bezier(0.45, 0, 0.2, 1) 0.12s; }
    .cx-img.snap { transition: none; }
    .cx-img.slow { transition: transform 0.9s cubic-bezier(0.45, 0, 0.2, 1); }
    .cx-focus { --cx-dx: 28px; }
    .cx-focus.dir-back { --cx-dx: -28px; }
    .cx-fl.out, .cx-fx.out { animation: cx-w-out 0.16s ease-in both; }
    .cx-fl.in, .cx-fx.in { animation: cx-w-in 0.24s var(--comic-spring) 0.5s both; }
    .cx-focus.mv-still .cx-fl.in, .cx-focus.mv-still .cx-fx.in { animation-delay: 0.16s; }
    .cx-focus.mv-enter .cx-fl.in, .cx-focus.mv-enter .cx-fx.in { animation: cx-fade 0.26s ease-out both; }
    .cx-focus.mv-enter .cx-layer.in { animation: cx-fade 0.26s ease-out both; }
    .cx-focus.mv-cut .cx-layer.in { animation: cx-l-in 0.42s cubic-bezier(0.2, 0.7, 0.2, 1) 0.12s both; }
    .cx-focus.mv-cut .cx-layer.out { animation: cx-l-out 0.36s ease 0.12s both; }
    .cx-focus.mv-rest .cx-fl.in, .cx-focus.mv-rest .cx-fx.in, .cx-focus.mv-rest .cx-layer.in { animation: none; }
    @keyframes cx-w-out { to { opacity: 0; transform: translateY(-6px); } }
    @keyframes cx-w-in { from { opacity: 0; transform: translateY(8px) scale(0.98); } to { opacity: 1; transform: none; } }
    @keyframes cx-fade { from { opacity: 0; } to { opacity: 1; } }
    @keyframes cx-l-in { from { opacity: 0; transform: translateX(var(--cx-dx)) scale(1.03); } to { opacity: 1; transform: none; } }
    @keyframes cx-l-out { to { opacity: 0; transform: translateX(calc(var(--cx-dx) * -0.5)); } }
    /* Into a scene beat (the Lens), a quick fade, not a cut. */
    :host([data-look="comic"][focus-mode][narrated]) .th { animation: cx-fade 0.3s ease-out both; }
  }
  .cx-layer.out { z-index: 0; }
  .cx-layer.in { z-index: 1; }
  @media (max-width: 600px) {
    :host([data-look="comic"]) { --cx-cap-size: 16px; --cx-bubble-size: 17px; }
    /* A phone without Focus: one column of panels, each its own height. */
    .cx-page { grid-template-columns: minmax(0, 1fr); grid-template-rows: none; grid-auto-rows: auto; height: auto; }
    .cx-page > .cx-panel { grid-column: auto !important; min-height: 240px; }
    .cx-page > .cx-panel.cx-ahead { display: none; }
  }
`;
