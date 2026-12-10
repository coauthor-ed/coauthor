/**
 * SimDataTableSpec - Pure SQL logical-order execution pipeline (zero WASM!)
 * and Pandas DataFrame/Series slicing (.loc inclusive vs .iloc exclusive)
 * and index-alignment NaN propagation engine.
 *
 * Enforces standard MySQL rules:
 * - Logical order: FROM/JOIN -> WHERE -> GROUP BY -> HAVING -> SELECT -> DISTINCT -> ORDER BY
 * - NULL != 0 (IS NULL / IS NOT NULL); COUNT(*) includes NULLs, COUNT(col) skips NULLs
 * - 1-based MID()/SUBSTR()/INSTR(), LIKE '%' & '_'
 * - Pandas .loc[a:b] LABEL-INCLUSIVE vs .iloc[a:b] POSITION-EXCLUSIVE
 *
 * Zero DOM, Node-testable, ASCII-only.
 */

/** SQL 1-based MID(str, pos, len) helper. */
export function sqlMid(str, pos, len) {
  if (str == null) return null;
  const s = String(str);
  const start = Math.max(0, Number(pos) - 1);
  return len == null ? s.slice(start) : s.slice(start, start + Number(len));
}

/** SQL 1-based INSTR(str, sub) helper (0 when not found). */
export function sqlInstr(str, sub) {
  if (str == null || sub == null) return null;
  const idx = String(str).indexOf(String(sub));
  return idx < 0 ? 0 : idx + 1;
}

/** SQL LIKE matcher (% = any chars, _ = single char, case-insensitive). */
export function sqlLike(val, pattern) {
  if (val == null) return false;
  const rx = '^' + String(pattern)
    .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    .replace(/%/g, '.*')
    .replace(/_/g, '.') + '$';
  return new RegExp(rx, 'i').test(String(val));
}

function evalCond(row, cond) {
  if (!cond) return true;
  if (typeof cond === 'function') return !!cond(row);
  const v = row[cond.col];
  if (cond.op === 'IS NULL') return v == null;
  if (cond.op === 'IS NOT NULL') return v != null;
  if (v == null) return false; // SQL three-valued logic: NULL != 0 and comparisons with NULL are unknown/false
  if (cond.op === 'LIKE') return sqlLike(v, cond.value);
  if (cond.op === '=') return v === cond.value;
  if (cond.op === '!=' || cond.op === '<>') return v !== cond.value;
  if (cond.op === '>') return Number(v) > Number(cond.value);
  if (cond.op === '>=') return Number(v) >= Number(cond.value);
  if (cond.op === '<') return Number(v) < Number(cond.value);
  if (cond.op === '<=') return Number(v) <= Number(cond.value);
  return true;
}

function evalAgg(rows, expr) {
  if (expr.fn === 'COUNT*') return rows.length;
  const nonNull = rows.map((r) => r[expr.col]).filter((v) => v != null);
  if (expr.fn === 'COUNT') return nonNull.length;
  if (!nonNull.length) return null;
  const nums = nonNull.map(Number);
  if (expr.fn === 'SUM') return nums.reduce((a, b) => a + b, 0);
  if (expr.fn === 'AVG') return +(nums.reduce((a, b) => a + b, 0) / nums.length).toFixed(1);
  if (expr.fn === 'MAX') return Math.max(...nums);
  if (expr.fn === 'MIN') return Math.min(...nums);
  return null;
}

/**
 * Execute a relational query strictly in SQL logical evaluation order,
 * returning an intermediate snapshot at EVERY stage for step-through learning!
 */
export function sqlPipelineSpec({ tables = {}, query = {} } = {}) {
  const stages = [];
  const baseTable = tables[query.from];
  if (!baseTable) return { kind: 'sql-pipeline', tables, query, stages: [], finalRows: [] };

  // Stage 1: FROM (+ optional INNER JOIN)
  let rows = baseTable.rows.map((r, i) => ({ __rid: i, ...r }));
  let cols = baseTable.cols.slice();
  if (query.join && tables[query.join.table]) {
    const jt = tables[query.join.table];
    const joined = [];
    for (const r of rows) {
      for (const jr of jt.rows) {
        if (r[query.join.leftKey] != null && r[query.join.leftKey] === jr[query.join.rightKey]) {
          joined.push({ ...jr, ...r });
        }
      }
    }
    rows = joined;
    cols = [...cols, ...jt.cols.filter((c) => !cols.includes(c))];
  }
  stages.push({
    id: 'FROM',
    label: query.join ? `FROM ${query.from} JOIN ${query.join.table}` : `FROM ${query.from}`,
    cols: cols.slice(),
    rows: rows.map((r) => ({ ...r })),
    droppedCount: 0,
    note: `${rows.length} rows assembled`,
  });

  // Stage 2: WHERE (row filter; preserves NULL != 0 semantics)
  if (query.where) {
    const kept = [];
    const annotated = rows.map((r) => {
      const ok = evalCond(r, query.where);
      if (ok) kept.push(r);
      return { ...r, __dropped: !ok };
    });
    stages.push({
      id: 'WHERE',
      label: `WHERE ${query.where.text || `${query.where.col} ${query.where.op} ${query.where.value ?? ''}`.trim()}`,
      cols: cols.slice(),
      rows: annotated,
      keptRows: kept.map((r) => ({ ...r })),
      droppedCount: rows.length - kept.length,
      note: `${kept.length} kept, ${rows.length - kept.length} filtered out`,
    });
    rows = kept;
  }

  // Stage 3: GROUP BY (+ aggregates)
  if (query.groupBy) {
    const gCol = query.groupBy;
    const map = new Map();
    for (const r of rows) {
      const k = r[gCol] == null ? 'NULL' : String(r[gCol]);
      if (!map.has(k)) map.set(k, []);
      map.get(k).push(r);
    }
    const grouped = [];
    const aggDefs = query.aggs || [];
    const gCols = [gCol, ...aggDefs.map((a) => a.as)];
    for (const [k, gRows] of map.entries()) {
      const out = { [gCol]: k === 'NULL' ? null : gRows[0][gCol], __groupSize: gRows.length };
      for (const a of aggDefs) out[a.as] = evalAgg(gRows, a);
      grouped.push(out);
    }
    stages.push({
      id: 'GROUP BY',
      label: `GROUP BY ${gCol}`,
      cols: gCols,
      rows: grouped.map((r) => ({ ...r })),
      droppedCount: 0,
      note: `${rows.length} rows collapsed into ${grouped.length} groups`,
    });
    rows = grouped;
    cols = gCols;
  }

  // Stage 4: HAVING (group filter)
  if (query.having) {
    const kept = [];
    const annotated = rows.map((r) => {
      const ok = evalCond(r, query.having);
      if (ok) kept.push(r);
      return { ...r, __dropped: !ok };
    });
    stages.push({
      id: 'HAVING',
      label: `HAVING ${query.having.text || `${query.having.col} ${query.having.op} ${query.having.value}`}`,
      cols: cols.slice(),
      rows: annotated,
      keptRows: kept.map((r) => ({ ...r })),
      droppedCount: rows.length - kept.length,
      note: `${kept.length} groups pass HAVING`,
    });
    rows = kept;
  }

  // Stage 5: SELECT (column projection + DISTINCT)
  const selCols = query.select && query.select.length ? query.select : cols;
  let projected = rows.map((r) => {
    const o = {};
    for (const c of selCols) o[c] = r[c];
    return o;
  });
  if (query.distinct) {
    const seen = new Set();
    projected = projected.filter((r) => {
      const k = JSON.stringify(r);
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  }
  stages.push({
    id: 'SELECT',
    label: `SELECT${query.distinct ? ' DISTINCT' : ''} ${selCols.join(', ')}`,
    cols: selCols.slice(),
    rows: projected.map((r) => ({ ...r })),
    droppedCount: 0,
    note: `Projected ${selCols.length} column(s)`,
  });
  rows = projected;
  cols = selCols;

  // Stage 6: ORDER BY
  if (query.orderBy) {
    const { col, dir = 'ASC' } = query.orderBy;
    const mul = String(dir).toUpperCase() === 'DESC' ? -1 : 1;
    rows = rows.slice().sort((a, b) => {
      const va = a[col], vb = b[col];
      if (va == null && vb == null) return 0;
      if (va == null) return 1;
      if (vb == null) return -1;
      return (va > vb ? 1 : va < vb ? -1 : 0) * mul;
    });
    stages.push({
      id: 'ORDER BY',
      label: `ORDER BY ${col} ${dir}`,
      cols: cols.slice(),
      rows: rows.map((r) => ({ ...r })),
      droppedCount: 0,
      note: `Sorted by ${col} ${dir}`,
    });
  }

  return {
    kind: 'sql-pipeline',
    tables,
    query,
    stages,
    finalRows: rows,
    finalCols: cols,
  };
}

/**
 * Pandas Series & DataFrame interactive spec contrasting:
 * - .loc[startLabel:endLabel] -> LABEL-INCLUSIVE!
 * - .iloc[startPos:endPos]    -> POSITION-EXCLUSIVE!
 * - align-add                 -> index alignment with NaN propagation!
 * - fillna / dropna / boolean-mask
 */
export function pandasSpec({ kind = 'dataframe', index = [], columns = [], data = [], op = 'loc', arg = {} } = {}) {
  if (op === 'loc' || op === 'iloc') {
    let pickedPos = [];
    let expr = '';
    if (op === 'loc') {
      const i0 = index.indexOf(arg.start);
      const i1 = index.indexOf(arg.end);
      if (i0 >= 0 && i1 >= 0 && i0 <= i1) {
        for (let i = i0; i <= i1; i++) pickedPos.push(i); // INCLUSIVE of end!
      }
      expr = `df.loc[${JSON.stringify(arg.start)}:${JSON.stringify(arg.end)}]`;
    } else {
      const i0 = Math.max(0, Math.trunc(arg.start ?? 0));
      const i1 = Math.min(index.length, Math.trunc(arg.end ?? index.length));
      for (let i = i0; i < i1; i++) pickedPos.push(i); // EXCLUSIVE of end!
      expr = `df.iloc[${i0}:${i1}]`;
    }
    return {
      kind,
      op,
      expr,
      inclusive: op === 'loc',
      index,
      columns,
      data,
      pickedPos,
      resultRows: pickedPos.map((i) => ({ label: index[i], pos: i, row: data[i] })),
    };
  }

  if (op === 'align-add' || op === 'fillna' || op === 'dropna') {
    const s1 = arg.s1 || { A: 10, B: 20, C: 30 };
    const s2 = arg.s2 || { B: 5, C: 15, D: 25 };
    const allKeys = Array.from(new Set([...Object.keys(s1), ...Object.keys(s2)]));
    let rows = allKeys.map((k) => {
      const v1 = k in s1 ? s1[k] : null;
      const v2 = k in s2 ? s2[k] : null;
      const rawSum = v1 != null && v2 != null ? v1 + v2 : null; // NaN when key missing in either!
      return { key: k, v1, v2, result: rawSum, isNaN: rawSum == null };
    });
    if (op === 'fillna') {
      const fill = arg.fillValue ?? 0;
      rows = rows.map((r) => ({ ...r, result: r.isNaN ? fill : r.result, filled: r.isNaN }));
    } else if (op === 'dropna') {
      rows = rows.map((r) => ({ ...r, dropped: r.isNaN }));
    }
    const nanCount = rows.filter((r) => r.result == null && !r.dropped).length;
    return {
      kind: 'series',
      op,
      expr: op === 'align-add' ? 's1 + s2' : op === 'fillna' ? `(s1 + s2).fillna(${arg.fillValue ?? 0})` : '(s1 + s2).dropna()',
      rows,
      nanCount,
    };
  }

  if (op === 'boolean-mask') {
    const colIdx = Math.max(0, columns.indexOf(arg.col));
    const thr = Number(arg.gt ?? 0);
    const pickedPos = [];
    data.forEach((row, i) => { if (Number(row[colIdx]) > thr) pickedPos.push(i); });
    return {
      kind,
      op,
      expr: `df[df[${JSON.stringify(arg.col)}] > ${thr}]`,
      index,
      columns,
      data,
      pickedPos,
      resultRows: pickedPos.map((i) => ({ label: index[i], pos: i, row: data[i] })),
    };
  }

  return { kind, op, expr: '', index, columns, data, pickedPos: [], resultRows: [] };
}
