import { LitElement, html, css, svg, nothing } from 'lit';
import { LookMixin } from '../../core/mixins/LookMixin.js';
import { btn3dStyles } from '../sharedStyles.js';
import { slipText, slipQrUrl, checkCode, HONESTY, DETAILS_LINE, QR_MAX_URL } from '../../core/assignment/slip.js';
import { bestTryIndex } from '../../core/assignment/run.js';
import { qrPath, copyText, openShareSheet } from './ShareSheet.js';
import { iconCheck, iconClose, iconCopy, iconDownload, iconGrid, iconSend, iconShare } from '../icons/uiIcons.js';

/**
 * <assignment-slip-card> - the result slip a student sends to the teacher
 * (P-141 WP2, spec 3.3 and 6.7-6.9). Shows the slip laid out (title,
 * student, date, try, score, marks, check code, honesty line, QR when the
 * slip link fits), the Details addendum with an untick box (A15, default
 * ticked), a try picker when there are several tries (A13, best
 * preselected), and the ways to send: the phone's share menu (text plus the
 * slip picture when files can be shared), else Send on WhatsApp (wa.me), Copy, Save
 * picture and Show QR.
 *
 * Props: tries [{ t, attemptId, at, slip }] (oldest first), seed (the
 * assignment seed, for the check code). Fires 'try-again' when the
 * student asks for a new try. Every string goes through Lit text bindings.
 */

const CHECK = '\u2713';
const CROSS = '\u2717';
const r2 = (v) => Math.round(Number(v) * 100) / 100;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function dateText(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
  return m ? `${Number(m[3])} ${MONTHS[Number(m[2]) - 1] || m[2]} ${m[1]}` : String(iso || '');
}
const sum = (a) => (a || []).reduce((s, v) => s + (Number(v) || 0), 0);

export class AssignmentSlipCard extends LookMixin(LitElement) {
  static properties = {
    tries: { attribute: false },
    seed: { type: Number },
    _pick: { state: true },
    _details: { state: true },
    _qr: { state: true },
    _status: { state: true },
    _busy: { state: true },
  };

  static styles = [btn3dStyles, css`
    :host { display: block; color: var(--text-main); font-family: var(--font-family); }
    *, *::before, *::after { box-sizing: border-box; }
    .card {
      background: var(--bg-surface); border: var(--rule-w-fixed, 2px) solid var(--border-color);
      border-radius: var(--radius-xl); box-shadow: var(--press-2) var(--lip-color, var(--border-color));
      padding: var(--space-5); display: grid; gap: var(--space-4);
      animation: rise var(--motion-slow, 0.4s) var(--ease-spring, ease-out) both;
    }
    @keyframes rise { from { opacity: 0; transform: translateY(12px); } to { opacity: 1; transform: none; } }
    .kicker { margin: 0; font: var(--fw-heavy) max(14px, 0.875rem)/1.3 var(--font-ui); letter-spacing: 0.06em; text-transform: uppercase; color: var(--primary-text, var(--text-muted)); }
    h2 { margin: 2px 0 0; font: var(--fw-heavy) var(--fs-h2, 1.5rem)/var(--lh-tight, 1.2) var(--font-heading); }
    .lead { margin: var(--space-1) 0 0; font-size: 1rem; line-height: 1.45; color: var(--text-soft, var(--text-main)); }

    /* The slip itself: a paper ticket, the same in both themes' structure. */
    .paper {
      background: var(--bg-panel); border: var(--rule-w-fixed, 2px) dashed var(--border-color);
      border-radius: var(--radius-lg); padding: var(--space-4); display: grid; gap: var(--space-3);
    }
    /* The QR sits beside the title AND the facts, so its height never opens a
       gap between them (known fault: the old top row took the QR's height). */
    .paper.has-qr { grid-template-columns: minmax(0, 1fr) auto; column-gap: var(--space-4); }
    .paper.has-qr > * { grid-column: 1 / -1; }
    .paper.has-qr > .head, .paper.has-qr > .facts { grid-column: 1; }
    .paper.has-qr > .qr { grid-column: 2; grid-row: 1 / span 2; align-self: start; }
    .brand { margin: 0; font: var(--fw-heavy) 0.875rem/1.3 var(--font-ui); color: var(--text-muted); letter-spacing: 0.02em; }
    .asg { margin: 2px 0 0; font: var(--fw-heavy) 1.15rem/1.3 var(--font-heading); overflow-wrap: anywhere; }
    .asg-id { font: 0.9rem/1.3 var(--font-mono, ui-monospace, monospace); color: var(--text-muted); }
    .qr { width: 112px; aspect-ratio: 1; background: var(--qr-light); border-radius: var(--radius-md); border: 1px solid var(--border-color); overflow: hidden; }
    .qr svg { display: block; width: 100%; height: 100%; }
    .qr .field { fill: var(--qr-light); }
    .qr .mods { fill: var(--qr-dark); }
    .facts { margin: 0; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--space-2) var(--space-4); }
    .facts div { min-width: 0; }
    .facts dt { font: var(--fw-strong) 0.875rem/1.3 var(--font-ui); color: var(--text-muted); }
    .facts dd { margin: 0; font: var(--fw-heavy) 1rem/1.35 var(--font-family); overflow-wrap: anywhere; }
    .score { margin: 0; display: flex; align-items: baseline; gap: var(--space-2); flex-wrap: wrap; font: var(--fw-strong) 1rem/1.2 var(--font-family); color: var(--text-soft, var(--text-main)); }
    .score b { font: var(--fw-heavy) 2.2rem/1 var(--font-heading); color: var(--text-main); }
    .marks { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(64px, 1fr)); gap: var(--space-2); }
    .marks li {
      display: flex; align-items: center; justify-content: center; gap: 6px; min-height: 40px; padding: 4px 6px;
      border-radius: var(--radius-sm); border: var(--rule-w-fixed, 2px) solid var(--border-color); background: var(--bg-surface);
      font: var(--fw-heavy) 0.95rem/1.1 var(--font-ui);
    }
    .marks .n { color: var(--text-muted); font-size: 0.875rem; }
    /* Drawn icons, not the check/cross characters: the plain look's font has
       no such glyphs and a phone may have no fallback. */
    .marks .ico { display: inline-flex; }
    .marks .ico svg { width: 18px; height: 18px; display: block; }
    .marks .full { background: var(--success-bg); border-color: var(--success-text); color: var(--success-text); }
    .marks .zero { background: var(--error-bg); border-color: var(--error-text); color: var(--error-text); }
    .marks .part { background: var(--warn-bg); border-color: var(--warn-text); color: var(--warn-text); }
    .marks .full .n, .marks .zero .n, .marks .part .n { color: inherit; opacity: 0.8; }
    .code { display: flex; align-items: center; justify-content: space-between; gap: var(--space-3); flex-wrap: wrap;
      padding: var(--space-2) var(--space-3); border-radius: var(--radius-md); background: var(--bg-surface); border: 1px solid var(--border-color); }
    .code .lab { font: var(--fw-strong) 0.9rem/1.3 var(--font-ui); color: var(--text-muted); }
    .code .val { font: var(--fw-heavy) 1.5rem/1.1 var(--font-mono, ui-monospace, monospace); letter-spacing: 0.08em; }
    .honesty { margin: 0; font-size: 0.9rem; line-height: 1.45; color: var(--text-soft, var(--text-main)); font-style: italic; }

    /* Which try (A13). */
    fieldset.tries { margin: 0; padding: 0; border: 0; display: grid; gap: var(--space-2); }
    fieldset.tries legend { padding: 0; margin-bottom: var(--space-2); font: var(--fw-heavy) 1rem/1.3 var(--font-heading); }
    .try-opts { display: flex; flex-wrap: wrap; gap: var(--space-2); }
    .try-opts label {
      display: inline-flex; align-items: center; gap: var(--space-2); min-height: 44px; padding: 8px 14px; cursor: pointer;
      border-radius: var(--radius-pill); border: var(--rule-w-fixed, 2px) solid var(--border-color); background: var(--bg-surface);
      box-shadow: 0 var(--lip-fixed, 3px) 0 var(--border-color); font: var(--fw-strong) 0.95rem/1.2 var(--font-ui);
    }
    .try-opts label.on { border-color: var(--primary-color); box-shadow: 0 var(--lip-fixed, 3px) 0 var(--primary-hover, var(--primary-color)); color: var(--primary-text, var(--text-main)); }
    .try-opts input { width: 20px; height: 20px; margin: 0; accent-color: var(--primary-color); }

    /* Details addendum (A15). */
    .details { border-radius: var(--radius-lg); border: var(--rule-w-fixed, 2px) solid var(--border-color); padding: var(--space-3) var(--space-4); display: grid; gap: var(--space-2); }
    .details.off ul { opacity: 0.5; text-decoration: line-through; }
    .tick { display: flex; align-items: center; gap: var(--space-3); min-height: 44px; cursor: pointer; font: var(--fw-heavy) 1rem/1.3 var(--font-heading); }
    .tick input { width: 24px; height: 24px; margin: 0; flex: none; accent-color: var(--primary-color); }
    .details p { margin: 0; font-size: 0.9rem; line-height: 1.45; color: var(--text-muted); }
    .details ul { margin: 0; padding-left: 1.2em; display: grid; gap: 4px; font-size: 0.95rem; line-height: 1.45; overflow-wrap: anywhere; }

    .actions { display: flex; flex-wrap: wrap; gap: var(--space-3); }
    .actions .btn-3d { flex: 1 1 150px; min-height: 48px; }
    .actions .main { flex-basis: 100%; }
    .send { display: grid; gap: var(--space-2); }
    .send .btn-3d { width: 100%; min-height: 52px; }
    .send-note { margin: 0; font-size: 0.9rem; line-height: 1.45; color: var(--text-muted); }
    .status { min-height: 1.4em; margin: 0; font: var(--fw-strong) 0.95rem/1.4 var(--font-family); color: var(--success-text, var(--text-main)); }
    .again { display: flex; flex-wrap: wrap; gap: var(--space-3); align-items: center; border-top: 1px solid var(--border-color); padding-top: var(--space-4); }
    .again p { margin: 0; flex: 1 1 200px; font-size: 0.95rem; line-height: 1.45; color: var(--text-soft, var(--text-main)); }
    .again .btn-3d { min-height: 48px; }

    @media (max-width: 520px) {
      .card { padding: var(--space-4); border-radius: var(--radius-lg); }
      .paper { padding: var(--space-3); }
      .qr { width: 96px; }
      .paper.has-qr > .facts { grid-column: 1 / -1; }
      .paper.has-qr > .qr { grid-row: 1; }
      .actions .btn-3d { flex-basis: 100%; }
      .again .btn-3d { width: 100%; }
    }
    @media (prefers-reduced-motion: reduce) { .card { animation: none; } }

    /* plain: a marked sheet. Hairline rules, no lip, quiet chips. */
    :host([data-look="plain"]) .card { border-width: 1px; border-radius: var(--radius-lg); box-shadow: var(--card-shadow, none); }
    :host([data-look="plain"]) h2 { font-weight: var(--heading-weight, 600); }
    :host([data-look="plain"]) .kicker { color: var(--card-kicker, var(--text-muted)); letter-spacing: var(--kicker-tracking, 0.1em); font-weight: 600; }
    :host([data-look="plain"]) .paper { border-style: solid; border-width: 1px; border-left: 3px solid var(--primary-color); border-radius: var(--radius-sm); }
    :host([data-look="plain"]) .marks li { border-width: 1px; background: var(--bg-surface); color: var(--text-main); }
    :host([data-look="plain"]) .marks .full { border-top: 3px solid var(--success-text); }
    :host([data-look="plain"]) .marks .zero { border-top: 3px solid var(--error-text); }
    :host([data-look="plain"]) .marks .part { border-top: 3px solid var(--warn-text); }
    :host([data-look="plain"]) .marks .full .n, :host([data-look="plain"]) .marks .zero .n, :host([data-look="plain"]) .marks .part .n { color: var(--text-muted); opacity: 1; }
    :host([data-look="plain"]) .try-opts label { box-shadow: none; border-width: 1px; border-radius: var(--radius-sm); }
    :host([data-look="plain"]) .details { border-width: 1px; }
    :host([data-look="plain"]) .score b { font-weight: 600; }

    /* comic: ink panels with an offset shadow. */
    :host([data-look="comic"]) .card { border: var(--comic-ink-w) solid var(--comic-ink); border-radius: 4px; box-shadow: var(--comic-offset) 0 var(--comic-shadow); background: var(--comic-paper); }
    :host([data-look="comic"]) h2 { font-family: var(--comic-font-display); font-weight: 400; letter-spacing: 0.02em; }
  `];

  constructor() {
    super();
    this.tries = [];
    this.seed = 0;
    this._pick = -1;
    this._details = true;
    this._qr = null;
    this._status = '';
    this._busy = false;
  }

  willUpdate(changed) {
    if (changed.has('tries')) {
      const n = (this.tries || []).length;
      if (this._pick < 0 || this._pick >= n) this._pick = bestTryIndex(this.tries);
    }
  }

  updated(changed) {
    if (changed.has('tries') || changed.has('_pick') || changed.has('seed')) this._drawQr();
  }

  get _try() { return (this.tries || [])[this._pick] || null; }
  get _slip() { return this._try?.slip || null; }
  /** The text "Send" shares (with or without Details). */
  get text() { return this._slip ? slipText(this._slip, { seed: this.seed, details: this._details }) : ''; }
  get _qrUrl() { return this._slip ? slipQrUrl(this._slip, this.seed) : ''; }
  get _qrFits() { const u = this._qrUrl; return !!u && u.length <= QR_MAX_URL; }

  /** The Details lines, exactly as the slip text writes them. */
  _detailLines() {
    if (!this._slip) return [];
    const full = slipText(this._slip, { seed: this.seed, details: true }).split('\n');
    const at = full.indexOf(DETAILS_LINE);
    return at < 0 ? [] : full.slice(at + 1);
  }

  async _drawQr() {
    const url = this._qrFits ? this._qrUrl : '';
    if (url === this._qrFor) return;
    this._qrFor = url;
    this._qr = null;
    if (!url) return;
    try {
      const q = await qrPath(url);
      if (url === this._qrFor) this._qr = q;
    } catch (e) { console.warn('[slip-card] QR not drawn:', e); }
  }

  _say(msg) {
    this._status = msg;
    clearTimeout(this._statusT);
    this._statusT = setTimeout(() => { this._status = ''; }, 3200);
  }

  /* --------------------------------------------------------- send */

  async _share() {
    const text = this.text;
    let files = null;
    try {
      const blob = await this._png();
      const file = blob ? new File([blob], this._fileName(), { type: 'image/png' }) : null;
      if (file && typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) files = [file];
    } catch { /* text only */ }
    try {
      await navigator.share(files ? { title: 'Result slip', text, files } : { title: 'Result slip', text });
      this._say('Sent. Check that your teacher got it.');
    } catch (e) {
      if (e?.name !== 'AbortError') {
        // A share with a picture can be refused; try the text alone once.
        try { if (files) { await navigator.share({ title: 'Result slip', text }); this._say('Sent. Check that your teacher got it.'); } } catch { /* cancelled */ }
      }
    }
  }

  _waHref() { return `https://wa.me/?text=${encodeURIComponent(this.text)}`; }

  async _copy() {
    const ok = await copyText(this.text, this.renderRoot);
    if (ok) { this._say('Slip copied. Paste it in the chat with your teacher.'); return; }
    // Nothing could copy (plain http, older phone): show the text to select by hand.
    openShareSheet({ url: this._qrFits ? this._qrUrl : '', text: this.text, heading: 'Copy your slip', kicker: 'Result slip', copyLabel: 'Copy', note: 'Press and hold the text, then choose Select all and Copy.' });
  }

  _showQr() {
    const s = this._slip;
    if (!s) return;
    openShareSheet({
      url: this._qrUrl, big: true, kicker: 'Result slip', heading: 'Show this to your teacher',
      title: `${s.n || ''}${s.r ? `, roll ${s.r}` : ''}. Try ${s.t}`,
      note: 'Your teacher scans it in the class view or with a phone camera. Details are not in the QR code.',
    });
  }

  _fileName() {
    const s = this._slip;
    return `result-slip-${s?.a || 'homework'}-try-${s?.t || 1}.png`;
  }

  async _savePicture() {
    if (this._busy) return;
    this._busy = true;
    try {
      const blob = await this._png();
      if (!blob) throw new Error('no picture');
      const href = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = href;
      a.download = this._fileName();
      a.rel = 'noopener';
      this.renderRoot.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(href), 4000);
      this._say('Picture saved. Send it from your photos or downloads.');
    } catch (e) {
      console.warn('[slip-card] picture not made:', e);
      this._say('The picture could not be made. Copy the slip instead.');
    } finally {
      this._busy = false;
    }
  }

  /**
   * The slip as a PNG: the slip text (Details as chosen), then the QR when it
   * fits. Dark on light in every theme (the QR tokens), so it prints and
   * scans. Colours come from theme tokens, read at draw time.
   */
  async _png() {
    const text = this.text;
    if (!text) return null;
    const cs = getComputedStyle(this);
    const paper = cs.getPropertyValue('--qr-light').trim() || 'Canvas';
    const ink = cs.getPropertyValue('--qr-dark').trim() || 'CanvasText';
    const muted = cs.getPropertyValue('--text-muted').trim() || ink;
    const font = (cs.getPropertyValue('--font-family').trim() || 'sans-serif');
    const W = 1080, PAD = 64, LH = 44;
    const c = document.createElement('canvas');
    const ctx = c.getContext('2d');
    ctx.font = `600 30px ${font}`;
    const wrap = (line) => {
      const words = line.split(' ');
      const out = [];
      let cur = '';
      for (const w of words) {
        const next = cur ? `${cur} ${w}` : w;
        if (ctx.measureText(next).width > W - PAD * 2 && cur) { out.push(cur); cur = w; } else cur = next;
      }
      out.push(cur);
      return out;
    };
    const lines = text.split('\n').flatMap((l, i) => wrap(l).map((t) => ({ t, head: i === 0, honesty: l === HONESTY })));
    let q = null;
    if (this._qrFits) { try { q = this._qr || await qrPath(this._qrUrl); } catch { q = null; } }
    const qrSize = q ? 360 : 0;
    c.width = W;
    c.height = PAD * 2 + lines.length * LH + (q ? qrSize + 40 : 0);
    ctx.fillStyle = paper;
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.textBaseline = 'top';
    let y = PAD;
    for (const l of lines) {
      ctx.font = l.head ? `800 32px ${font}` : `600 30px ${font}`;
      ctx.fillStyle = l.honesty ? muted : ink;
      this._drawLine(ctx, l.t, PAD, y, ink);
      y += LH;
    }
    if (q) {
      const cell = qrSize / q.n;
      const x0 = (W - qrSize) / 2, y0 = y + 40;
      ctx.fillStyle = paper;
      ctx.fillRect(x0, y0, qrSize, qrSize);
      ctx.fillStyle = ink;
      const QZ = (q.n - q.modules.length) / 2;
      q.modules.forEach((row, my) => row.forEach((on, mx) => { if (on) ctx.fillRect(x0 + (mx + QZ) * cell, y0 + (my + QZ) * cell, Math.ceil(cell), Math.ceil(cell)); }));
    }
    return new Promise((res) => { try { c.toBlob((b) => res(b), 'image/png'); } catch { res(null); } });
  }

  /** One line of the picture. The check and cross are drawn as strokes, not
   *  as characters, so a font without them (the plain look's) never shows a
   *  box. The slip TEXT keeps the characters. */
  _drawLine(ctx, text, x, y, ink) {
    if (!text.includes(CHECK) && !text.includes(CROSS)) { ctx.fillText(text, x, y); return; }
    const S = 22;
    for (const part of text.split(/([\u2713\u2717])/)) {
      if (part !== CHECK && part !== CROSS) { ctx.fillText(part, x, y); x += ctx.measureText(part).width; continue; }
      ctx.save();
      ctx.strokeStyle = ink;
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      const t = y + 6;
      if (part === CHECK) { ctx.moveTo(x + 2, t + S * 0.55); ctx.lineTo(x + S * 0.4, t + S - 2); ctx.lineTo(x + S, t + 2); }
      else { ctx.moveTo(x + 3, t + 3); ctx.lineTo(x + S - 3, t + S - 3); ctx.moveTo(x + S - 3, t + 3); ctx.lineTo(x + 3, t + S - 3); }
      ctx.stroke();
      ctx.restore();
      x += S + 4;
    }
  }

  /* -------------------------------------------------------- render */

  _mark(i, m, x) {
    if (m >= x) return html`<li class="full" aria-label=${`Question ${i + 1}: full marks`}><span class="n">${i + 1}</span><span class="ico" aria-hidden="true">${iconCheck}</span></li>`;
    if (m <= 0) return html`<li class="zero" aria-label=${`Question ${i + 1}: no marks`}><span class="n">${i + 1}</span><span class="ico" aria-hidden="true">${iconClose}</span></li>`;
    return html`<li class="part" aria-label=${`Question ${i + 1}: ${r2(m)} of ${r2(x)} marks`}><span class="n">${i + 1}</span><span>${r2(m)}/${r2(x)}</span></li>`;
  }

  _renderTries() {
    const tries = this.tries || [];
    if (tries.length < 2) return nothing;
    const best = bestTryIndex(tries);
    return html`<fieldset class="tries">
      <legend>Which try to send?</legend>
      <div class="try-opts">
        ${tries.map((tr, i) => html`<label class=${i === this._pick ? 'on' : ''}>
          <input type="radio" name="try" .checked=${i === this._pick} @change=${() => { this._pick = i; }}>
          <span>Try ${tr.t}: ${r2(sum(tr.slip.m))} / ${r2(sum(tr.slip.x))}${i === best ? ' (best)' : ''}</span>
        </label>`)}
      </div>
    </fieldset>`;
  }

  _renderDetails() {
    const lines = this._detailLines();
    if (!lines.length) return nothing;
    return html`<div class="details ${this._details ? '' : 'off'}">
      <label class="tick"><input type="checkbox" .checked=${this._details} @change=${(e) => { this._details = e.target.checked; }}><span>Send the details too</span></label>
      <p>These go after the slip, so your teacher can look at your long answers.</p>
      <ul>${lines.map((l) => html`<li>${l}</li>`)}</ul>
    </div>`;
  }

  render() {
    const s = this._slip;
    if (!s) return html`<div class="card"><p class="lead">Making your result slip...</p></div>`;
    const tries = this.tries || [];
    const many = tries.length > 1;
    const canShare = typeof navigator.share === 'function';
    const q = this._qr;
    const sendLabel = canShare ? (many ? `Send try ${s.t}` : 'Send to teacher') : (many ? `Send try ${s.t} on WhatsApp` : 'Send on WhatsApp');
    return html`<section class="card" aria-labelledby="slip-h">
      <div>
        <p class="kicker">Result slip</p>
        <h2 id="slip-h">Send this to your teacher</h2>
        <p class="lead">Your teacher adds it to the class list. Only this slip leaves your phone.</p>
      </div>
      ${this._renderTries()}
      <div class="send">
        ${canShare
          ? html`<button class="btn-3d btn-primary btn-lg" @click=${() => this._share()}>${iconShare}<span>${sendLabel}</span></button>`
          : html`<a class="btn-3d btn-primary btn-lg" href=${this._waHref()} target="_blank" rel="noopener noreferrer">${iconSend}<span>${sendLabel}</span></a>`}
        <p class="status" role="status" aria-live="polite">${this._status}</p>
      </div>
      <div class="paper ${this._qrFits ? 'has-qr' : ''}" role="group" aria-label="Your result slip">
        <div class="head">
          <p class="brand">CoAuthor result slip</p>
          <p class="asg">${s.title || 'Homework'} <span class="asg-id">(${s.a})</span></p>
        </div>
        ${this._qrFits ? html`<div class="qr" role="img" aria-label="QR code of this slip">${q
          ? html`<svg viewBox="0 0 ${q.n} ${q.n}" shape-rendering="crispEdges" aria-hidden="true">${svg`<rect class="field" width=${q.n} height=${q.n}></rect><path class="mods" d=${q.d}></path>`}</svg>`
          : nothing}</div>` : nothing}
        <dl class="facts">
          <div><dt>Student</dt><dd>${s.n}</dd></div>
          <div><dt>Roll</dt><dd>${s.r || '-'}</dd></div>
          <div><dt>Date</dt><dd>${dateText(s.d)}</dd></div>
          <div><dt>Try</dt><dd>${s.t}</dd></div>
        </dl>
        <p class="score"><b>${r2(sum(s.m))}</b><span>/ ${r2(sum(s.x))} marks</span></p>
        <ol class="marks" aria-label="Marks for each question">${(s.m || []).map((m, i) => this._mark(i, r2(m), r2(s.x[i])))}</ol>
        <div class="code"><span class="lab">Check code</span><span class="val">${checkCode(s, this.seed)}</span></div>
        <p class="honesty">${HONESTY}</p>
      </div>
      ${this._renderDetails()}
      <div class="actions" role="group" aria-label="Other ways to send">
        <button class="btn-3d btn-secondary" @click=${() => this._copy()}>${iconCopy}<span>Copy</span></button>
        <button class="btn-3d btn-secondary" ?disabled=${this._busy} @click=${() => this._savePicture()}>${iconDownload}<span>Save picture</span></button>
        ${this._qrFits ? html`<button class="btn-3d btn-secondary" @click=${() => this._showQr()}>${iconGrid}<span>Show QR</span></button>` : nothing}
      </div>
      <div class="again">
        <p>Want another go? A new try gets its own slip (Try ${tries.reduce((n, t) => Math.max(n, t.t), 0) + 1}). You choose which one to send.</p>
        <button class="btn-3d btn-secondary" @click=${() => this.dispatchEvent(new CustomEvent('try-again', { bubbles: true, composed: true }))}>Try again</button>
      </div>
    </section>`;
  }
}

if (!customElements.get('assignment-slip-card')) customElements.define('assignment-slip-card', AssignmentSlipCard);
