/**
 * SimDataTable - Flagship interactive SQL Pipeline + Relational PK/FK Schema
 * & Pandas DataFrame/Series visual workbench (matching SimCodeTrace / SimPanel
 * visual craft: on-stage tactile toolbar, SVG PK->FK arrows, side-by-side
 * .loc vs .iloc slice extraction, and visual Series index-alignment lines).
 *
 * Strictly CSS custom properties (zero hardcoded hex/rgb); ASCII-only.
 */
import { sqlPipelineSpec, pandasSpec, sqlMid, sqlInstr, sqlLike } from './SimDataTableSpec.js';

export { sqlPipelineSpec, pandasSpec, sqlMid, sqlInstr, sqlLike };

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[m]));

export const DATA_TABLE_CSS = `
.sdt-wrap { display: flex; flex-direction: column; gap: 10px; padding: 11px 13px; color: var(--sim-label); font-family: var(--sim-font, 'Nunito', system-ui, sans-serif); box-sizing: border-box; width: 100%; }
.sdt-bar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; padding: 8px 12px; border-radius: calc(13px * var(--look-radius, 1)); background: var(--sim-bg-surface); border: calc(2px * var(--look-rim, 1)) solid var(--sim-stroke); box-shadow: 0 calc(3px * var(--look-lip, 1)) 0 color-mix(in oklab, var(--sim-stroke) 42%, transparent); }
.sdt-btns { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.sdt-btn { font-family: var(--sim-font-display, var(--sim-font, system-ui, sans-serif)); font-size: 14px; font-weight: 700; padding: 6px 12px; border-radius: calc(9px * var(--look-radius, 1)); background: var(--sim-bg-surface); color: var(--sim-label); border: calc(2px * var(--look-rim, 1)) solid var(--sim-stroke); cursor: pointer; }
.sdt-btn:hover { border-color: var(--sim-accent); }
.sdt-btn--pri { background: var(--sim-accent); color: var(--sim-bg-deep); border-color: var(--sim-accent); }
.sdt-btn--good { background: var(--sim-good); color: var(--sim-bg-deep); border-color: var(--sim-good); }
.sdt-schema-row { display: grid; grid-template-columns: 1fr 48px 1fr; align-items: center; gap: 6px; }
.sim-dom-root--portrait .sdt-schema-row { grid-template-columns: minmax(0, 1fr); }
.sim-dom-root--portrait .sdt-schema-row svg { display: none; }
.sdt-schema-card { background: var(--sim-bg-surface); border: calc(2px * var(--look-rim, 1)) solid var(--sim-stroke); border-radius: calc(11px * var(--look-radius, 1)); padding: 8px 10px; font-family: var(--sim-font-mono, monospace); font-size: 14px; display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.sdt-schema-name { font-family: var(--sim-font-display, var(--sim-font, sans-serif)); font-weight: 800; color: var(--sim-label); margin-right: 4px; }
.sdt-col-tag { padding: 2px 7px; border-radius: 6px; background: var(--sim-bg-surface); border: 1.5px solid var(--sim-stroke); font-weight: 700; color: var(--sim-label); }
.sdt-pipe { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.sdt-step { font-family: var(--sim-font-mono, monospace); font-size: 14px; font-weight: 800; padding: 4px 10px; border-radius: var(--look-pill, 999px); background: var(--sim-bg-surface); border: 2px solid var(--sim-stroke); color: var(--sim-label-muted); cursor: pointer; }
.sdt-step--done { border-color: var(--sim-accent); color: var(--sim-label); }
.sdt-step--active { background: var(--sim-accent); border-color: var(--sim-accent); color: var(--sim-bg-deep); }
.sdt-card { background: var(--sim-bg-surface); border: calc(2px * var(--look-rim, 1)) solid var(--sim-stroke); border-radius: calc(13px * var(--look-radius, 1)); padding: 10px 12px; display: flex; flex-direction: column; gap: 8px; overflow-x: auto; box-shadow: 0 calc(3px * var(--look-lip, 1)) 0 color-mix(in oklab, var(--sim-stroke) 38%, transparent); }
.sdt-banner { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 6px; padding-bottom: 6px; border-bottom: 1.5px solid color-mix(in oklab, var(--sim-stroke) 50%, transparent); }
.sdt-code { font-family: var(--sim-font-mono, monospace); font-size: 15px; font-weight: 800; color: var(--sim-label); }
.sdt-pill { font-size: 14px; font-weight: 800; padding: 3px 10px; border-radius: var(--look-pill, 999px); background: color-mix(in oklab, var(--sim-good) 16%, var(--sim-bg-surface)); border: 2px solid var(--sim-good); color: var(--sim-label); }
.sdt-pill--warn { background: color-mix(in oklab, var(--sim-warning) 16%, var(--sim-bg-surface)); border-color: var(--sim-warning); color: var(--sim-label); }
.sdt-tbl { width: 100%; border-collapse: collapse; font-family: var(--sim-font-mono, monospace); font-size: 14px; }
.sdt-tbl th { text-align: left; padding: 6px 8px; border-bottom: 2px solid var(--sim-stroke); color: var(--sim-label); font-weight: 800; white-space: nowrap; }
.sdt-tbl td { padding: 6px 8px; border-bottom: 1px solid color-mix(in oklab, var(--sim-stroke) 48%, transparent); white-space: nowrap; }
.sdt-row--drop { opacity: 0.4; text-decoration: line-through; background: color-mix(in oklab, var(--sim-series-6) 12%, var(--sim-bg-surface)); }
.sdt-row--pick { background: color-mix(in oklab, var(--sim-good) 16%, var(--sim-bg-surface)); font-weight: 800; }
.sdt-row--stop { border-bottom: 2.5px dashed var(--sim-warning); }
.sdt-null { display: inline-block; padding: 1px 7px; border-radius: 6px; font-size: 14px; font-weight: 800; background: color-mix(in oklab, var(--sim-series-6) 16%, var(--sim-bg-surface)); color: var(--sim-label); border: 2px solid var(--sim-series-6); }
.sdt-pk { font-size: 14px; font-weight: 800; padding: 1px 6px; border-radius: 5px; background: color-mix(in oklab, var(--sim-series-2) 16%, var(--sim-bg-surface)); color: var(--sim-label); border: 2px solid var(--sim-series-2); margin-left: 4px; }
.sdt-fk { font-size: 14px; font-weight: 800; padding: 1px 6px; border-radius: 5px; background: color-mix(in oklab, var(--sim-series-1) 16%, var(--sim-bg-surface)); color: var(--sim-label); border: 2px solid var(--sim-series-1); margin-left: 4px; }
.sdt-split { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 10px; align-items: start; }
.sdt-caption { padding: 9px 12px; border-radius: 11px; background: var(--sim-bg-surface); border: 2px solid var(--sim-stroke); font-size: 14px; font-weight: 700; line-height: 1.4; color: var(--sim-label); }
.sdt-idx-col { color: var(--sim-series-2-ink, var(--sim-label)); font-weight: 800; }
.sdt-pos-col { color: var(--sim-label-muted); font-size: 14px; }
.sdt-align-grid { display: grid; grid-template-columns: 1fr 1fr 24px 1.2fr; gap: 6px; align-items: center; font-family: var(--sim-font-mono, monospace); font-size: 14px; }
.sdt-align-cell { padding: 6px 8px; border-radius: 8px; background: var(--sim-bg-surface); border: 2px solid var(--sim-stroke); display: flex; justify-content: space-between; font-weight: 800; color: var(--sim-label); }
.sdt-align-cell--ok { border-color: var(--sim-good); background: color-mix(in oklab, var(--sim-good) 16%, var(--sim-bg-surface)); }
.sdt-align-cell--nan { border-color: var(--sim-series-6); background: color-mix(in oklab, var(--sim-series-6) 16%, var(--sim-bg-surface)); }
.sdt-align-cell--drop { opacity: 0.38; text-decoration: line-through; }
`;

function fmtCell(v) {
  if (v == null) return '<span class="sdt-null">NULL</span>';
  return esc(v);
}

export function renderSqlPipelineHtml(spec, activeIdx = 0) {
  const idx = Math.max(0, Math.min(spec.stages.length - 1, activeIdx));
  const st = spec.stages[idx];
  const baseTbl = spec.tables[spec.query.from];
  const pkCol = baseTbl?.pk;
  const fkCols = new Set((baseTbl?.fk || []).map((f) => f.col));

  const pipeHtml = spec.stages.map((s, i) =>
    `<button type="button" class="sdt-step ${i === idx ? 'sdt-step--active' : i < idx ? 'sdt-step--done' : ''}" data-sql-stage="${i}">${i + 1}. ${esc(s.id)}</button>`
  ).join('<span style="color:var(--sim-label-muted);font-weight:800">\u2192</span>');

  const headHtml = st.cols.map((col) => {
    const tag = col === pkCol ? '<span class="sdt-pk">PK</span>' : fkCols.has(col) ? '<span class="sdt-fk">FK</span>' : '';
    return `<th>${esc(col)}${tag}</th>`;
  }).join('');

  const rowsHtml = st.rows.map((r) => {
    const cls = r.__dropped ? 'sdt-row--drop' : '';
    const tds = st.cols.map((col) => `<td>${fmtCell(r[col])}</td>`).join('');
    return `<tr class="${cls}">${tds}</tr>`;
  }).join('');

  return `<div class="sdt-wrap">
    <div class="sdt-bar">
      <div class="sdt-btns">
        <button type="button" class="sdt-btn" data-act="sqlPrev">\u2190 Prev</button>
        <button type="button" class="sdt-btn sdt-btn--pri" data-act="sqlNext">Next Clause \u2192</button>
        <button type="button" class="sdt-btn" data-act="sqlReset">Reset</button>
      </div>
      <span class="sdt-pill ${st.droppedCount ? 'sdt-pill--warn' : ''}">Clause ${idx + 1}/${spec.stages.length}: ${esc(st.id)}</span>
    </div>
    <div class="sdt-schema-row">
      <div class="sdt-schema-card"><span class="sdt-schema-name">Student</span><span class="sdt-col-tag">Roll<span class="sdt-pk">PK</span></span><span class="sdt-col-tag">DeptId<span class="sdt-fk">FK</span></span><span class="sdt-col-tag">Marks</span></div>
      <svg viewBox="0 0 48 24" style="width:48px;height:24px"><defs><marker id="sdt-fk-a" viewBox="0 0 8 8" refX="6" refY="4" markerWidth="5" markerHeight="5" orient="auto"><path d="M0,1 L7,4 L0,7 Z" fill="var(--sim-warning)"/></marker></defs><path d="M 44 12 C 30 3, 18 21, 5 12" fill="none" stroke="var(--sim-warning)" stroke-width="2" stroke-dasharray="4 2" marker-end="url(#sdt-fk-a)"/></svg>
      <div class="sdt-schema-card"><span class="sdt-schema-name">Dept</span><span class="sdt-col-tag">DeptId<span class="sdt-pk">PK</span></span><span class="sdt-col-tag">Lab</span></div>
    </div>
    <div class="sdt-pipe">${pipeHtml}</div>
    <div class="sdt-card">
      <div class="sdt-banner">
        <span class="sdt-code">${esc(st.label)}</span>
        <span class="sdt-pill ${st.droppedCount ? 'sdt-pill--warn' : ''}">${esc(st.note)}</span>
      </div>
      <table class="sdt-tbl">
        <thead><tr>${headHtml}</tr></thead>
        <tbody>${rowsHtml || '<tr><td colspan="6">0 rows</td></tr>'}</tbody>
      </table>
    </div>
    <div class="sdt-caption">SQL executes FROM/JOIN \u2192 WHERE (NULL \u2260 0!) \u2192 GROUP BY \u2192 HAVING \u2192 SELECT \u2192 ORDER BY. Watch Dev (Marks = NULL) get excluded!</div>
  </div>`;
}

export function renderPandasHtml(spec) {
  if (spec.op === 'loc' || spec.op === 'iloc' || spec.op === 'boolean-mask') {
    const picked = new Set(spec.pickedPos);
    const ths = `<th>pos</th><th>idx</th>${spec.columns.map((c) => `<th>${esc(c)}</th>`).join('')}`;
    const trs = spec.data.map((row, i) => {
      const hit = picked.has(i);
      const isStop = spec.op === 'iloc' && i === 2;
      return `<tr class="${hit ? 'sdt-row--pick' : ''} ${isStop ? 'sdt-row--stop' : ''}">
        <td class="sdt-pos-col">${i}</td>
        <td class="sdt-idx-col">'${esc(spec.index[i])}'</td>
        ${row.map((v) => `<td>${fmtCell(v)}</td>`).join('')}
      </tr>`;
    }).join('');

    const outRows = spec.resultRows.map((rr) =>
      `<tr class="sdt-row--pick"><td class="sdt-idx-col">'${esc(rr.label)}'</td>${rr.row.map((v) => `<td>${fmtCell(v)}</td>`).join('')}</tr>`
    ).join('');

    return `<div class="sdt-wrap">
      <div class="sdt-bar">
        <div class="sdt-btns">
          <button type="button" class="sdt-btn ${spec.op === 'iloc' ? 'sdt-btn--pri' : ''}" data-act="pdOp" data-val="iloc">df.iloc[1:3] (Exclusive)</button>
          <button type="button" class="sdt-btn ${spec.op === 'loc' ? 'sdt-btn--good' : ''}" data-act="pdOp" data-val="loc">df.loc['B':'D'] (Inclusive!)</button>
          <button type="button" class="sdt-btn ${spec.op === 'boolean-mask' ? 'sdt-btn--pri' : ''}" data-act="pdOp" data-val="boolean-mask">df['TempC'] &gt; 25</button>
        </div>
        <span class="sdt-pill ${spec.op === 'loc' ? '' : 'sdt-pill--warn'}">${spec.resultRows.length} rows returned</span>
      </div>
      <div class="sdt-split">
        <div class="sdt-card">
          <div class="sdt-banner"><span class="sdt-code">Source DataFrame (df)</span><span class="sdt-pill ${spec.op === 'loc' ? '' : 'sdt-pill--warn'}">${spec.op === 'loc' ? 'Includes end label' : spec.op === 'iloc' ? 'Stops before pos 3' : 'Row filter'}</span></div>
          <table class="sdt-tbl"><thead><tr>${ths}</tr></thead><tbody>${trs}</tbody></table>
        </div>
        <div class="sdt-card">
          <div class="sdt-banner"><span class="sdt-code">${esc(spec.expr)}</span><span class="sdt-pill">${spec.resultRows.length} rows</span></div>
          <table class="sdt-tbl"><thead><tr><th>idx</th>${spec.columns.map((c) => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>${outRows}</tbody></table>
        </div>
      </div>
      <div class="sdt-caption">${spec.op === 'loc' ? "LABEL-INCLUSIVE: df.loc['B':'D'] includes 'B', 'C', AND 'D' (3 rows)!" : spec.op === 'iloc' ? 'POSITION-EXCLUSIVE: df.iloc[1:3] takes positions 1 and 2, stopping BEFORE 3 (2 rows)!' : 'Boolean mask evaluates TempC > 25 row-by-row and keeps True rows.'}</div>
    </div>`;
  }

  // Beat 3: Visual Series Index-Alignment Joiner
  const rowsHtml = spec.rows.map((r) => {
    const cls = r.dropped ? 'sdt-align-cell--drop' : r.result == null ? 'sdt-align-cell--nan' : 'sdt-align-cell--ok';
    return `<div class="sdt-align-cell"><span class="sdt-idx-col">'${esc(r.key)}'</span><span>${r.v1 == null ? '<span class="sdt-null">---</span>' : r.v1}</span></div>
      <div class="sdt-align-cell"><span class="sdt-idx-col">'${esc(r.key)}'</span><span>${r.v2 == null ? '<span class="sdt-null">---</span>' : r.v2}</span></div>
      <div style="text-align:center;font-weight:900;color:${r.result == null ? 'var(--sim-series-6)' : 'var(--sim-good)'}">\u2192</div>
      <div class="sdt-align-cell ${cls}"><span class="sdt-idx-col">'${esc(r.key)}'</span><span>${r.result == null ? '<span class="sdt-null">NaN</span>' : r.result}${r.filled ? ' (filled)' : ''}</span></div>`;
  }).join('');

  return `<div class="sdt-wrap">
    <div class="sdt-bar">
      <div class="sdt-btns">
        <button type="button" class="sdt-btn ${spec.op === 'align-add' ? 'sdt-btn--pri' : ''}" data-act="nanOp" data-val="align-add">s1 + s2 (Raw NaN)</button>
        <button type="button" class="sdt-btn ${spec.op === 'fillna' ? 'sdt-btn--good' : ''}" data-act="nanOp" data-val="fillna">.fillna(0)</button>
        <button type="button" class="sdt-btn ${spec.op === 'dropna' ? 'sdt-btn--good' : ''}" data-act="nanOp" data-val="dropna">.dropna()</button>
      </div>
      <span class="sdt-pill ${spec.nanCount > 0 ? 'sdt-pill--warn' : ''}">${spec.nanCount > 0 ? `${spec.nanCount} NaN cells` : '0 NaN left!'}</span>
    </div>
    <div class="sdt-card">
      <div class="sdt-banner"><span class="sdt-code">${esc(spec.expr)}</span><span class="sdt-pill">Aligned by Index Label</span></div>
      <div class="sdt-align-grid">
        <strong style="color:var(--sim-accent)">Series s1</strong>
        <strong style="color:var(--sim-accent)">Series s2</strong>
        <span></span>
        <strong style="color:var(--sim-good)">Output Series</strong>
        ${rowsHtml}
      </div>
    </div>
    <div class="sdt-caption">Pandas matches keys by label ('B'+'B'=25, 'C'+'C'=45). Missing keys ('A', 'D') propagate NaN until fixed via .fillna(0) or .dropna().</div>
  </div>`;
}

export function mountDataTable(host, spec, o = {}) {
  if (!host) return;
  if (spec.kind === 'sql-pipeline') host.innerHTML = renderSqlPipelineHtml(spec, o.stageIdx ?? 0);
  else host.innerHTML = renderPandasHtml(spec);
}
