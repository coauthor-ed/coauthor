import { html, css, nothing } from 'lit';
import { MwSlots } from './slots.js';
import { tableSlots, cellOf, labelOf } from '../lib/table.js';
import { icCheck, icCross } from '../lib/icons.js';

/** <mw-shape-table> - worksheet table (frequency / tally / class-interval).
 *  Fillable cells are slots ("<row>.<col>"); given cells are plain text. */
export class MwShapeTable extends MwSlots {
  static styles = [...MwSlots.styles, css`
    /* The table scrolls inside its own frame on a narrow screen; the page never does. */
    .tbl-wrap { overflow-x: auto; max-width: 100%; border: 2px solid var(--border-color); border-radius: var(--radius-md);
      background: var(--bg-surface); box-shadow: var(--press-1) var(--border-hover); }
    table.ws { border-collapse: separate; border-spacing: 0; width: 100%; min-width: 0; color: var(--text-main); }
    .ws th, .ws td { padding: 6px 8px; text-align: center; border-bottom: 1px solid var(--border-color); vertical-align: middle; }
    .ws tr:last-child > th, .ws tr:last-child > td { border-bottom: none; }
    .ws th + th, .ws th + td, .ws td + td { border-left: 1px solid var(--border-color); }
    .ws thead th { background: color-mix(in srgb, var(--mw-topic, var(--primary-color)) 14%, var(--bg-surface));
      font-family: var(--font-heading); font-weight: var(--fw-heavy); font-size: 0.9rem; white-space: nowrap; }
    .ws tbody th { text-align: left; font-weight: var(--fw-strong); background: var(--bg-panel-2); white-space: nowrap; }
    .ws td.given { color: var(--text-main); white-space: nowrap; font-variant-numeric: tabular-nums; letter-spacing: 0.04em; }
    .ws td.cell { min-width: 96px; }
    .ws td.cell.ok { background: color-mix(in srgb, var(--mw-ok-fill) 14%, var(--bg-surface)); }
    .ws td.cell.bad { background: color-mix(in srgb, var(--warn-bg) 70%, var(--bg-surface)); }
    .ws td .cellrow { display: flex; align-items: center; gap: 4px; justify-content: center; }
    /* A fillable cell reads as a box to type in, not as empty table space. */
    .ws td math-field { flex: 1 1 auto; min-width: 56px; min-height: 40px; padding: 4px 6px; text-align: center;
      border: 2px solid var(--border-hover); border-radius: var(--radius-sm); background: var(--bg-base); }
    .ws td math-field:focus-within { border-color: var(--primary-color); }
    .ws td.cell.ok math-field, .ws td.cell.bad math-field { border-color: transparent; background: transparent; }
    .ws td .status-dot { width: 22px; height: 22px; flex: none; }
    .ws td .status-dot svg { width: 12px; height: 12px; }
    @media (max-width: 520px), (pointer: coarse) { .ws td math-field { min-height: 44px; } }
    @media (max-width: 520px) { .ws th, .ws td { padding: 4px; font-size: 0.9rem; } .ws td.cell { min-width: 76px; } }
  `];

  willUpdate(ch) {
    if (ch.has('part') && this.part && !this.part._tblDerived) {
      this.part = { ...this.part, slots: tableSlots(this.part), _tblDerived: true };
    }
    super.willUpdate(ch);
  }

  render() {
    if (!this.part) return html``;
    const cols = this.part.cols || [];
    const slots = this.part.slots || [];
    const okCount = slots.filter((s) => this._st[s.id]?.status === 'ok').length;
    const msgs = slots.filter((s) => this._st[s.id]?.msg && this.live);
    return html`
      <div class="wrap"><div class="fx-layer"></div><div class="pad">
        ${this.assess ? nothing : html`<div class="progress" aria-label="${okCount} of ${slots.length} right">
          ${slots.map((s) => html`<span class="pip ${this._st[s.id]?.status === 'ok' ? 'on' : ''}"></span>`)}</div>`}
        <div class="tbl-wrap"><table class="ws">
          <thead><tr><th></th>${cols.map((c) => html`<th scope="col">${labelOf(c.label, c.id)}</th>`)}</tr></thead>
          <tbody>${(this.part.rows || []).map((r) => html`<tr><th scope="row">${labelOf(r.label, r.id)}</th>
            ${cols.map((c) => {
              const cell = cellOf(r.cells?.[c.id]);
              const id = `${r.id}.${c.id}`;
              if (cell.answer === undefined || cell.answer === null) return html`<td class="given">${cell.given ?? ''}</td>`;
              const st = this.assess && !this.locked ? '' : (this._st[id]?.status || '');
              return html`<td class="cell ${st}" data-slot="${id}"><div class="cellrow">${this._fields[id]}
                ${st ? html`<span class="status-dot ${st}">${st === 'ok' ? icCheck : icCross}</span>` : nothing}</div></td>`;
            })}</tr>`)}</tbody>
        </table></div>
        ${msgs.map((s) => html`<div class="bubble ${this._st[s.id].quiet ? 'quiet' : 'bad'}" role="status"><strong>${s.label}:</strong> ${this._st[s.id].msg}</div>`)}
        ${this.hintTpl()}
        ${this._done && !this.assess ? this.doneTpl(this._stars, 'Table complete!') : nothing}
      </div></div>`;
  }
}

customElements.define('mw-shape-table', MwShapeTable);
