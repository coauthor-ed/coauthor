import { createDialogOverlay } from './dialogs.js';
import { KINDS, SLIDE_KINDS, MAX_TEXT, MAX_SHOTS, submit, reencodeImage, blobToDataUrl, captureContext } from '../../core/FeedbackService.js';
import { tr } from '../../core/i18nProvider.js';

/**
 * "Flag this slide" sheet (W4, learner side). A native <dialog> in the
 * document, built the way dialogs.js builds its own (same .aa-dialog-box
 * shell, same .aa-dialog-btn buttons, so both looks and the #aa-shell rule
 * apply unchanged). Every piece of text goes in through textContent, never
 * innerHTML: the beat excerpt is content and the note is learner text
 * (invariant 6). Saves through FeedbackService.submit, which sanitises again.
 *
 *   openSlideFeedback({ profileId, bundleId, lessonId, blockId, blockRef,
 *     beatIndex, beatExcerpt, contentVersion, mode }) -> Promise<row|null>
 *
 * Q-131 additions:
 * - "Add picture": an <input type=file accept=image/*> (gallery or camera,
 *   no permission, works on plain HTTP). Each picture is re-encoded through
 *   a canvas (FeedbackService.reencodeImage) before it is kept; at most
 *   MAX_SHOTS. Thumbnails are data: URLs (the CSP has no blob: images).
 * - The view (mode, look, theme, viewport, browser) is captured with the row.
 * - The "General comment" kind: a note on the whole lesson. With
 *   `general: true` the sheet opens for a course-level comment instead (no
 *   chips; `courses: [{bundleId, title}]` adds a course picker).
 */
const KIND_LABELS = {
  typo: ['feedback.kind.typo', 'Typo'],
  confusing: ['feedback.kind.confusing', 'Confusing'],
  wrong: ['feedback.kind.wrong', 'Looks wrong'],
  broken: ['feedback.kind.broken', 'Broken'],
  idea: ['feedback.kind.idea', 'Idea'],
  general: ['feedback.kind.general', 'General comment'],
};
export const kindLabel = (k) => (KIND_LABELS[k] ? tr(...KIND_LABELS[k]) : k);

const NOTE_MAX = Math.min(500, MAX_TEXT);

function injectCss() {
  if (document.getElementById('sfb-css')) return;
  const style = document.createElement('style');
  style.id = 'sfb-css';
  style.textContent = `
    .aa-dialog-box.sfb { max-width: 460px; gap: var(--space-4); }
    .sfb .sfb-excerpt {
      margin: 0;
      padding: var(--space-2) var(--space-3);
      border-left: var(--rule-w-bold, 3px) solid var(--border-hover);
      background: var(--bg-panel);
      border-radius: var(--radius-xs);
      color: var(--text-muted);
      font-size: 0.88rem;
      line-height: 1.45;
      overflow-wrap: anywhere;
    }
    .sfb .sfb-legend {
      margin: 0 0 var(--space-2);
      padding: 0;
      font-weight: var(--fw-heavy);
      font-size: 0.95rem;
      color: var(--text-main);
    }
    .sfb fieldset { border: 0; margin: 0; padding: 0; min-width: 0; }
    .sfb .sfb-chips { display: flex; flex-wrap: wrap; gap: var(--space-2); }
    .sfb .sfb-chip {
      font-family: var(--font-ui);
      font-weight: var(--fw-strong);
      font-size: 0.9rem;
      min-height: 40px;
      padding: 8px 14px;
      border-radius: var(--radius-pill);
      border: var(--rule-w) solid var(--border-color);
      background: var(--bg-surface);
      color: var(--text-main);
      box-shadow: var(--lip) var(--lip-color);
      cursor: pointer;
      transition: transform var(--motion-fast) var(--ease-settle);
    }
    .sfb .sfb-chip:hover { border-color: var(--border-hover); }
    .sfb .sfb-chip[aria-checked="true"] {
      background: var(--primary-light);
      border-color: var(--primary-color);
      color: var(--primary-text);
      box-shadow: var(--lip) var(--primary-color);
    }
    .sfb .sfb-chip:active { transform: translateY(var(--press-travel-sm, 2px)); box-shadow: none; }
    .sfb .sfb-chip:focus-visible, .sfb textarea:focus-visible { outline: var(--focus-ring); outline-offset: 2px; }
    .sfb label.sfb-legend { display: block; }
    .sfb .sfb-opt { font-weight: var(--fw-medium); color: var(--text-muted); }
    .sfb textarea {
      box-sizing: border-box;
      width: 100%;
      min-height: 84px;
      resize: vertical;
      padding: var(--space-2) var(--space-3);
      border: var(--rule-w) solid var(--border-color);
      border-radius: var(--radius-md);
      background: var(--bg-base);
      color: var(--text-main);
      font: inherit;
      font-size: 0.95rem;
      line-height: 1.45;
    }
    .sfb .sfb-note { margin: 0; color: var(--text-muted); font-size: 0.8rem; line-height: 1.4; }
    .sfb .sfb-err { margin: 0; color: var(--error-text); font-size: 0.85rem; }
    .sfb .aa-dialog-btn:disabled { opacity: 0.5; cursor: not-allowed; }
    .sfb select {
      box-sizing: border-box;
      width: 100%;
      min-height: 44px;
      padding: var(--space-2) var(--space-3);
      border: var(--rule-w) solid var(--border-color);
      border-radius: var(--radius-md);
      background: var(--bg-base);
      color: var(--text-main);
      font: inherit;
    }
    .sfb .sfb-pics { display: flex; flex-wrap: wrap; gap: var(--space-2); align-items: center; }
    .sfb .sfb-thumb {
      position: relative;
      width: 76px;
      height: 76px;
      border-radius: var(--radius-sm);
      border: var(--rule-w) solid var(--border-color);
      background: var(--bg-panel);
      overflow: hidden;
    }
    .sfb .sfb-thumb img { width: 100%; height: 100%; object-fit: cover; display: block; }
    .sfb .sfb-thumb button {
      position: absolute;
      top: 2px;
      right: 2px;
      width: 32px;
      height: 32px;
      display: grid;
      place-items: center;
      border-radius: var(--radius-pill);
      border: var(--rule-w) solid var(--border-color);
      background: var(--bg-surface);
      color: var(--text-main);
      font: inherit;
      font-weight: var(--fw-heavy);
      font-size: 1rem;
      line-height: 1;
      cursor: pointer;
    }
    .sfb .sfb-thumb button:focus-visible, .sfb .sfb-add:focus-visible, .sfb select:focus-visible { outline: var(--focus-ring); outline-offset: 2px; }
    .sfb .sfb-add {
      min-height: 44px;
      padding: 8px 14px;
      border-radius: var(--radius-pill);
      border: var(--rule-w) dashed var(--border-hover);
      background: none;
      color: var(--primary-text);
      font-family: var(--font-ui);
      font-weight: var(--fw-heavy);
      font-size: 0.9rem;
      cursor: pointer;
    }
    .sfb .sfb-add:disabled { opacity: 0.5; cursor: not-allowed; }
    .sfb .sfb-file { position: absolute; width: 1px; height: 1px; opacity: 0; pointer-events: none; }
    @media (max-width: 600px) {
      .aa-dialog-box.sfb {
        width: 100vw;
        max-width: 100vw;
        margin: auto 0 0;
        border-radius: var(--radius-xl) var(--radius-xl) 0 0;
        padding: var(--space-5) var(--space-4) calc(var(--space-4) + env(safe-area-inset-bottom));
        max-height: 92dvh;
        overflow-y: auto;
      }
      .sfb .aa-dialog-actions .aa-dialog-btn { flex: 1; }
    }
    @media (prefers-reduced-motion: reduce) { .sfb .sfb-chip { transition: none; } }
  `;
  document.head.appendChild(style);
}

const el = (tag, attrs = {}, text) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  if (text != null) n.textContent = text;
  return n;
};

const SVG_NS = 'http://www.w3.org/2000/svg';
/** The same cross as uiIcons iconClose, built without innerHTML. */
function crossIcon() {
  const svg = document.createElementNS(SVG_NS, 'svg');
  for (const [k, v] of Object.entries({ viewBox: '0 0 24 24', width: '16', height: '16', fill: 'none', stroke: 'currentColor', 'stroke-width': '2.5', 'stroke-linecap': 'round', 'aria-hidden': 'true' })) svg.setAttribute(k, v);
  const path = document.createElementNS(SVG_NS, 'path');
  path.setAttribute('d', 'M6 6l12 12M18 6 6 18');
  svg.append(path);
  return svg;
}

export function openSlideFeedback(ctx = {}) {
  injectCss();
  return new Promise((resolve) => {
    const dialog = createDialogOverlay();
    dialog.classList.add('sfb');
    dialog.setAttribute('aria-labelledby', 'sfb-title');

    const general = !!ctx.general;
    const title = el('h3', { class: 'aa-dialog-title', id: 'sfb-title' }, general
      ? tr('feedback.sheet.general_title', 'General comment')
      : tr('feedback.sheet.title', 'Flag this slide'));
    dialog.append(title);

    // Course picker for a course-level comment opened outside a course.
    let courseSel = null;
    if (general && Array.isArray(ctx.courses) && ctx.courses.length) {
      const w = el('div');
      w.append(el('label', { class: 'sfb-legend', for: 'sfb-course' }, tr('feedback.sheet.course', 'Which course?')));
      courseSel = el('select', { id: 'sfb-course' });
      for (const c of ctx.courses) {
        const o = el('option', { value: c.bundleId }, c.title || c.bundleId);
        if (c.bundleId === ctx.bundleId) o.selected = true;
        courseSel.append(o);
      }
      w.append(courseSel);
      dialog.append(w);
    } else if (general) {
      dialog.append(el('p', { class: 'sfb-note' }, tr('feedback.sheet.general_note', 'A note about the whole course, not one slide.')));
    }

    if (!general && ctx.beatExcerpt) {
      dialog.append(el('p', { class: 'sfb-excerpt' }, ctx.beatExcerpt.length > 140 ? `${ctx.beatExcerpt.slice(0, 140).trimEnd()}...` : ctx.beatExcerpt));
    }

    const fs = el('fieldset');
    fs.append(el('legend', { class: 'sfb-legend', id: 'sfb-kind-l' }, tr('feedback.sheet.kind', 'What is the matter?')));
    const chips = el('div', { class: 'sfb-chips', role: 'radiogroup', 'aria-labelledby': 'sfb-kind-l' });
    let kind = general ? 'general' : null;
    // In a lesson, "General comment" (last) is a note on the whole lesson.
    const kinds = general ? [] : [...SLIDE_KINDS, 'general'].filter((k) => KINDS.includes(k));
    const chipEls = kinds.map((k, i) => {
      const b = el('button', { type: 'button', class: 'sfb-chip', role: 'radio', 'aria-checked': 'false', tabindex: i === 0 ? '0' : '-1', 'data-kind': k }, kindLabel(k));
      b.addEventListener('click', () => select(k, false));
      chips.append(b);
      return b;
    });
    fs.append(chips);
    if (!general) dialog.append(fs);

    const wrap = el('div');
    const lab = el('label', { class: 'sfb-legend', for: 'sfb-text' }, tr('feedback.sheet.text', 'Tell us more '));
    lab.append(el('span', { class: 'sfb-opt' }, tr('feedback.sheet.optional', '(optional)')));
    const ta = el('textarea', { id: 'sfb-text', maxlength: String(NOTE_MAX), rows: '3' });
    ta.placeholder = tr('feedback.sheet.placeholder', 'One short sentence is plenty.');
    wrap.append(lab, ta);
    dialog.append(wrap);

    // Pictures (F2): pick an OS screenshot or a photo; re-encoded on pick.
    const shots = [];
    let encoding = 0;
    const picWrap = el('div');
    const picLab = el('p', { class: 'sfb-legend', id: 'sfb-pics-l' }, tr('feedback.sheet.pictures', 'Pictures '));
    picLab.append(el('span', { class: 'sfb-opt' }, tr('feedback.sheet.pictures_opt', '(optional, up to {n})', { n: MAX_SHOTS })));
    const pics = el('div', { class: 'sfb-pics', role: 'group', 'aria-labelledby': 'sfb-pics-l' });
    const file = el('input', { type: 'file', accept: 'image/*', multiple: '', class: 'sfb-file', tabindex: '-1', 'aria-hidden': 'true' });
    const add = el('button', { type: 'button', class: 'sfb-add' }, tr('feedback.sheet.add_picture', '+ Add picture'));
    add.addEventListener('click', () => file.click());
    picWrap.append(picLab, pics, file);
    picWrap.append(el('p', { class: 'sfb-note' }, tr('feedback.sheet.pictures_how', 'Take a screenshot first (phone: power + volume down), then add it here. Pictures can show your name, so check them.')));
    dialog.append(picWrap);

    function drawPics() {
      pics.replaceChildren();
      shots.forEach((s, i) => {
        const t = el('div', { class: 'sfb-thumb' });
        const img = el('img', { alt: tr('feedback.sheet.picture_n', 'Picture {n}', { n: i + 1 }), src: s.url });
        const x = el('button', { type: 'button', 'aria-label': tr('feedback.sheet.remove_picture', 'Remove picture {n}', { n: i + 1 }), title: tr('feedback.sheet.remove', 'Remove') });
        x.append(crossIcon());
        x.addEventListener('click', () => { shots.splice(i, 1); drawPics(); add.focus(); });
        t.append(img, x);
        pics.append(t);
      });
      add.disabled = shots.length + encoding >= MAX_SHOTS;
      pics.append(add);
      syncSave();
    }
    file.addEventListener('change', async () => {
      const picked = [...(file.files || [])].slice(0, Math.max(0, MAX_SHOTS - shots.length - encoding));
      const extra = (file.files?.length || 0) - picked.length;
      file.value = '';
      if (extra > 0) err.textContent = tr('feedback.sheet.too_many', 'Up to {n} pictures per note.', { n: MAX_SHOTS });
      encoding += picked.length;
      drawPics();
      for (const f of picked) {
        try {
          const shot = await reencodeImage(f);
          shot.url = await blobToDataUrl(shot.blob);
          if (!done) shots.push(shot);
        } catch (e) {
          console.warn('Picture could not be read:', e);
          err.textContent = tr('feedback.sheet.bad_picture', 'That picture could not be read. Try a screenshot (PNG or JPEG).');
        } finally {
          encoding--;
          if (!done) drawPics();
        }
      }
    });

    dialog.append(el('p', { class: 'sfb-note' }, tr('feedback.sheet.note', 'Saved on this device. A grown-up can send it to the course author later. Your name is not included.')));
    const err = el('p', { class: 'sfb-err', role: 'alert' });
    dialog.append(err);

    const actions = el('div', { class: 'aa-dialog-actions' });
    const cancel = el('button', { type: 'button', class: 'aa-dialog-btn' }, tr('feedback.sheet.cancel', 'Cancel'));
    const save = el('button', { type: 'button', class: 'aa-dialog-btn primary' }, tr('feedback.sheet.save', 'Save'));
    save.disabled = !general;
    actions.append(cancel, save);
    dialog.append(actions);
    const syncSave = () => { save.disabled = !kind || encoding > 0; };
    drawPics();

    function select(k, focus) {
      kind = k;
      chipEls.forEach((b) => {
        const on = b.dataset.kind === k;
        b.setAttribute('aria-checked', on ? 'true' : 'false');
        b.tabIndex = on ? 0 : -1;
        if (on && focus) b.focus();
      });
      syncSave();
      err.textContent = '';
    }
    // Roving radio keys inside the chip group.
    chips.addEventListener('keydown', (e) => {
      const i = Math.max(0, kinds.indexOf(kind ?? document.activeElement?.dataset?.kind));
      let n = null;
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') n = (i + 1) % kinds.length;
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') n = (i - 1 + kinds.length) % kinds.length;
      if (n != null) { e.preventDefault(); select(kinds[n], true); }
    });

    let done = false;
    const close = (result) => {
      if (done) return;
      done = true;
      dialog.close();
      dialog.remove();
      resolve(result);
    };
    cancel.addEventListener('click', () => close(null));
    dialog.addEventListener('cancel', (e) => { e.preventDefault(); close(null); });
    save.addEventListener('click', async () => {
      if (!kind || encoding > 0) return;
      save.disabled = true;
      try {
        const { general: _g, courses: _c, mode, lessonMode, ...rest } = ctx;
        const input = { ...rest, kind, text: ta.value };
        if (general) {
          // Course level: no lesson or slide fields.
          Object.assign(input, { bundleId: courseSel?.value || ctx.bundleId || null, lessonId: null, lessonTitle: null, slideNumber: null, blockId: null, blockRef: null, beatIndex: null, beatExcerpt: '' });
        }
        // A course-level comment is not about any view (Q-131 Q2): no context.
        input.context = general ? null : captureContext({ mode, lessonMode });
        input.shots = shots.map(({ type, w, h, blob }) => ({ type, w, h, blob }));
        const row = await submit(input);
        close(row);
      } catch (e) {
        console.error('Saving slide feedback failed:', e);
        err.textContent = tr('feedback.sheet.error', 'Could not save that. Please try again.');
        save.disabled = false;
      }
    });

    document.body.appendChild(dialog);
    dialog.showModal();
    (chipEls[0] || courseSel || ta).focus();
  });
}
