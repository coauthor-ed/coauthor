/**
 * params.js - parameterised maths items (Q-135b S2, maths spec 4.1).
 *
 * Pure, DOM-free, no crypto, no eval / Function (CSP). One authored item gives
 * a fresh instance per profile + item + round:
 *
 *   params:      { a: { range: [1, 9], int: true, nonzero: true }, ... }
 *   derive:      { s: "a+b", d: "b^2-4*a*c" }          (optional, in order)
 *   constraints: ["d > 0", "isInt(sqrt(d))"]            (all must hold)
 *   any string:  "Solve $x^2-{{s}}x+{{p}}=0$"           {{name}}  value
 *                "x{{+a}}"                              {{+name}} with sign
 *                "{{=a*b}}"                             {{=expr}} computed
 *
 * Under a key named `params` (a visual's params) a string that is exactly one
 * {{...}} becomes a number; everywhere else it stays text (LaTeX). Expressions: + - * / ^ ( ), comparisons, && ||, ! and the
 * functions abs sqrt floor ceil round min max gcd lcm fact nCr nPr isInt
 * root1 root2 (quadratic a x^2 + b x + c, smaller / larger) frac (reduced
 * latex fraction) neg (latex of a signed term), the list functions sum mean
 * median mode range wmean share (P-085, variadic) and if(test, a, b).
 */

/* ------------------------------------------------------------- seeding */

/** FNV-1a over the joined parts: a non-crypto 32-bit seed. */
export function seedOf(...parts) {
  let h = 0x811c9dc5;
  for (const ch of parts.map((p) => String(p ?? '')).join('|')) {
    h ^= ch.charCodeAt(0);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

function mulberry(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ---------------------------------------------------------- expressions */

const gcd = (a, b) => { a = Math.abs(a); b = Math.abs(b); while (b) [a, b] = [b, a % b]; return a; };
const fact = (n) => { if (!(n >= 0) || n > 170 || !Number.isInteger(n)) return NaN; let r = 1; for (let i = 2; i <= n; i++) r *= i; return r; };
const nPr = (n, r) => { if (!Number.isInteger(n) || !Number.isInteger(r) || r < 0 || r > n) return NaN; let x = 1; for (let i = 0; i < r; i++) x *= n - i; return x; };
const nCr = (n, r) => { if (!Number.isInteger(n) || !Number.isInteger(r) || r < 0 || r > n) return NaN; r = Math.min(r, n - r); let x = 1; for (let i = 1; i <= r; i++) x = (x * (n - r + i)) / i; return Math.round(x); };
const quad = (a, b, c, sign) => { const d = b * b - 4 * a * c; return d < 0 || a === 0 ? NaN : (-b + sign * Math.sqrt(d)) / (2 * a); };

// List functions (P-085), variadic: sum(a, b, c), mean(...), median(...), mode(...), range(...),
// wmean(v1, w1, v2, w2, ...) (weighted mean), share(x, a, b, ...) = x / (a + b + ...).
// mode with no unique mode (a tie, or every value once in a list of 2+) is NaN.
const nums = (xs) => xs.map(Number);
const sum = (...xs) => nums(xs).reduce((t, x) => t + x, 0);
const mean = (...xs) => (xs.length ? sum(...xs) / xs.length : NaN);
const median = (...xs) => {
  const v = nums(xs).sort((a, b) => a - b); const n = v.length;
  return n ? (n % 2 ? v[(n - 1) / 2] : (v[n / 2 - 1] + v[n / 2]) / 2) : NaN;
};
const mode = (...xs) => {
  const v = nums(xs); if (!v.length) return NaN; if (v.length === 1) return v[0];
  const count = new Map(); for (const x of v) count.set(x, (count.get(x) || 0) + 1);
  const top = Math.max(...count.values()); const at = [...count].filter(([, c]) => c === top).map(([x]) => x);
  return top > 1 && at.length === 1 ? at[0] : NaN;
};
const range = (...xs) => (xs.length ? Math.max(...nums(xs)) - Math.min(...nums(xs)) : NaN);
const wmean = (...xs) => {
  if (!xs.length || xs.length % 2) return NaN;
  let t = 0, w = 0; for (let i = 0; i < xs.length; i += 2) { t += Number(xs[i]) * Number(xs[i + 1]); w += Number(xs[i + 1]); }
  return w ? t / w : NaN;
};
const share = (x, ...xs) => { const t = sum(...xs); return xs.length && t ? Number(x) / t : NaN; };

/** A number as plain text: integers whole, others to 6 significant figures, no exponent. */
export function fmtNum(v) {
  if (typeof v === 'string') return v;
  if (!Number.isFinite(v)) return String(v);
  if (Number.isInteger(v)) return String(v);
  return String(Number(v.toPrecision(6)));
}

const FUNCS = {
  abs: Math.abs, sqrt: Math.sqrt, floor: Math.floor, ceil: Math.ceil, round: Math.round,
  min: Math.min, max: Math.max, gcd, lcm: (a, b) => (a && b ? Math.abs(a * b) / gcd(a, b) : 0),
  fact, nCr, nPr, isInt: (v) => (Number.isFinite(v) && Math.abs(v - Math.round(v)) < 1e-9 ? 1 : 0),
  root1: (a, b, c) => quad(a, b, c, -1), root2: (a, b, c) => quad(a, b, c, 1),
  frac: (n, d) => {
    if (!d) return NaN;
    const g = gcd(n, d) || 1; let p = n / g, q = d / g;
    if (q < 0) { p = -p; q = -q; }
    return q === 1 ? String(p) : `${p < 0 ? '-' : ''}\\frac{${Math.abs(p)}}{${q}}`;
  },
  neg: (v) => (v < 0 ? `-${fmtNum(-v)}` : fmtNum(v)),
  sum, mean, median, mode, range, wmean, share,
  // if(test, a, b): a when test holds, else b (both are worked out first).
  if: (c, a, b) => (typeof c === 'number' ? c !== 0 && !Number.isNaN(c) : !!c) ? a : b,
};

function tokenize(src) {
  const out = []; const s = String(src); let i = 0;
  while (i < s.length) {
    const ch = s[i];
    if (/\s/.test(ch)) { i++; continue; }
    const num = /^\d+(\.\d+)?/.exec(s.slice(i));
    if (num) { out.push({ t: 'n', v: parseFloat(num[0]) }); i += num[0].length; continue; }
    const id = /^[A-Za-z_][A-Za-z0-9_]*/.exec(s.slice(i));
    if (id) { out.push({ t: 'i', v: id[0] }); i += id[0].length; continue; }
    const op = /^(<=|>=|==|!=|&&|\|\||[-+*/^()<>!,%])/.exec(s.slice(i));
    if (op) { out.push({ t: 'o', v: op[0] }); i += op[0].length; continue; }
    throw new Error(`bad character "${ch}" in "${src}"`);
  }
  return out;
}

/** Evaluate an expression string against env. Returns a number (booleans are 1/0) or a string (frac / neg). */
export function evalExpr(src, env = {}) {
  const tk = tokenize(src); let p = 0;
  const peek = () => tk[p]; const eat = (v) => { const x = tk[p]; if (!x || (v && x.v !== v)) throw new Error(`expected ${v || 'more'} in "${src}"`); p++; return x; };
  const isOp = (v) => tk[p]?.t === 'o' && tk[p].v === v;
  const num = (x) => (typeof x === 'string' ? NaN : x);
  function or() { let l = and(); while (isOp('||')) { p++; const r = and(); l = l || r ? 1 : 0; } return l; }
  function and() { let l = cmp(); while (isOp('&&')) { p++; const r = cmp(); l = l && r ? 1 : 0; } return l; }
  function cmp() {
    const l = add();
    const o = peek();
    if (o?.t === 'o' && ['<', '>', '<=', '>=', '==', '!='].includes(o.v)) {
      p++; const r = add(); const a = num(l), b = num(r);
      const eq = Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));
      switch (o.v) { case '<': return a < b && !eq ? 1 : 0; case '>': return a > b && !eq ? 1 : 0; case '<=': return a < b || eq ? 1 : 0; case '>=': return a > b || eq ? 1 : 0; case '==': return eq ? 1 : 0; default: return eq ? 0 : 1; }
    }
    return l;
  }
  function add() { let l = mul(); while (isOp('+') || isOp('-')) { const o = tk[p++].v; const r = mul(); l = o === '+' ? num(l) + num(r) : num(l) - num(r); } return l; }
  function mul() { let l = unary(); while (isOp('*') || isOp('/') || isOp('%')) { const o = tk[p++].v; const r = unary(); l = o === '*' ? num(l) * num(r) : o === '/' ? num(l) / num(r) : num(l) % num(r); } return l; }
  function pow() { const b = atom(); if (isOp('^')) { p++; const e = unary(); return Math.pow(num(b), num(e)); } return b; }
  function unary() { if (isOp('-')) { p++; return -num(unary()); } if (isOp('+')) { p++; return num(unary()); } if (isOp('!')) { p++; return num(unary()) ? 0 : 1; } return pow(); }
  function atom() {
    const x = tk[p];
    if (!x) throw new Error(`unexpected end of "${src}"`);
    if (x.t === 'n') { p++; return x.v; }
    if (x.t === 'o' && x.v === '(') { p++; const v = or(); eat(')'); return v; }
    if (x.t === 'i') {
      p++;
      if (isOp('(')) {
        p++; const args = [];
        if (!isOp(')')) { args.push(or()); while (isOp(',')) { p++; args.push(or()); } }
        eat(')');
        const f = FUNCS[x.v]; if (!f) throw new Error(`unknown function ${x.v} in "${src}"`);
        const r = f(...args);
        return typeof r === 'boolean' ? (r ? 1 : 0) : r;
      }
      if (!Object.prototype.hasOwnProperty.call(env, x.v)) throw new Error(`unknown name ${x.v} in "${src}"`);
      return env[x.v];
    }
    throw new Error(`unexpected ${x.v} in "${src}"`);
  }
  const v = or();
  if (p < tk.length) throw new Error(`unexpected ${tk[p].v} in "${src}"`);
  return v;
}

/* ------------------------------------------------------------ sampling */

function drawOne(spec, rng) {
  if (Array.isArray(spec.values) && spec.values.length) return spec.values[Math.floor(rng() * spec.values.length)];
  const [lo, hi] = Array.isArray(spec.range) ? spec.range : [1, 9];
  const step = spec.step > 0 ? spec.step : spec.int === false ? 0 : 1;
  if (step) { const n = Math.floor((hi - lo) / step + 1e-9); return lo + step * Math.floor(rng() * (n + 1)); }
  return lo + rng() * (hi - lo);
}

function derived(item, vals) {
  const env = { ...vals };
  for (const [k, ex] of Object.entries(item.derive || {})) env[k] = evalExpr(ex, env);
  return env;
}

const holds = (item, env) => (item.constraints || []).every((c) => { const v = evalExpr(c, env); return typeof v === 'number' ? v !== 0 && !Number.isNaN(v) : !!v; });

/** Draw one set of param values that meets every constraint; null when 400 tries find none. */
export function sampleValues(item, seed) {
  const specs = item.params || {};
  const names = Object.keys(specs);
  const rng = mulberry(seed);
  for (let tries = 0; tries < 400; tries++) {
    const vals = {};
    let ok = true;
    for (const n of names) {
      const s = specs[n] || {};
      let v = drawOne(s, rng);
      if (s.nonzero) { let k = 0; while (v === 0 && k++ < 20) v = drawOne(s, rng); if (v === 0) { ok = false; break; } }
      vals[n] = v;
    }
    if (!ok) continue;
    try { if (holds(item, derived(item, vals))) return vals; } catch { /* a bad draw (sqrt of a negative, ...) just fails the constraint */ }
  }
  return null;
}

/* ----------------------------------------------------------- templating */

const SLOT = /\{\{\s*([^{}]+?)\s*\}\}/g;

function slotValue(body, env) {
  let b = body, sign = false;
  if (b.startsWith('=')) b = b.slice(1);
  else if (b.startsWith('+')) { sign = true; b = b.slice(1); }
  const v = evalExpr(b, env);
  if (typeof v === 'string') return sign && !/^-/.test(v) ? `+${v}` : v;
  if (sign) return v < 0 ? `-${fmtNum(-v)}` : `+${fmtNum(v)}`;
  return v;
}

function fillString(s, env, typed) {
  const whole = /^\{\{\s*([^{}]+?)\s*\}\}$/.exec(s);
  if (typed && whole && !/^[+]/.test(whole[1])) { const v = slotValue(whole[1], env); return typeof v === 'number' && Number.isFinite(v) ? v : fmtNum(v); }
  return s.replace(SLOT, (_m, body) => fmtNum(slotValue(body, env)));
}

/**
 * Deep-copy `node` with every {{...}} in every string filled from env. Text
 * stays text; under a key named `params` (visual params) a string that is
 * exactly one {{...}} becomes a number. `typed` forces that for a node.
 */
export function fillTemplate(node, env, typed = false) {
  if (typeof node === 'string') return node.includes('{{') ? fillString(node, env, typed) : node;
  if (Array.isArray(node)) return node.map((n) => fillTemplate(n, env, typed));
  if (node && typeof node === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(node)) out[k] = fillTemplate(v, env, typed || k === 'params');
    return out;
  }
  return node;
}

/** Keys that describe the template itself and stay out of an instance. */
const TEMPLATE_KEYS = new Set(['params', 'derive', 'constraints']);

/** The item with values filled in. `values` are the raw param values (derived ones are recomputed). */
export function applyValues(item, values) {
  const env = derived(item, values);
  const out = {};
  for (const [k, v] of Object.entries(item)) {
    if (TEMPLATE_KEYS.has(k)) continue;
    out[k] = k === 'turn' ? fillTurnBase(v, env) : fillTemplate(v, env);
  }
  out.instance = { values: { ...values }, ...(item.derive ? { derive: item.derive } : {}) };
  return { item: out, env };
}

/** `turn` is filled in two stages: the question now, the visual / truth / option tests at the turned value (turnEnv). */
const TURN_LATE = new Set(['visual', 'truth', 'options']);
function fillTurnBase(turn, env) {
  if (!turn || typeof turn !== 'object') return turn;
  const out = {};
  for (const [k, v] of Object.entries(turn)) out[k] = TURN_LATE.has(k) ? v : fillTemplate(v, env);
  if (Array.isArray(turn.options)) out.options = turn.options.map((o) => ({ ...o, label: fillTemplate(o.label, env), ...(o.why ? { why: o.why } : {}) }));
  return out;
}

/** The env at a turned knob: every param and derived value recomputed with `name` = v, plus was_<name> for the originals. */
export function turnEnv(item, name, v) {
  const inst = item?.instance;
  if (!inst) throw new Error('turnEnv: not an instance');
  const tpl = { derive: inst.derive };
  const was = derived(tpl, inst.values);
  const now = derived(tpl, { ...inst.values, [name]: v });
  const env = { ...now };
  for (const [k, x] of Object.entries(was)) env[`was_${k}`] = x;
  return env;
}

/**
 * A fresh instance of a parameterised item. seedParts: profile id, item id,
 * round (anything stringable). Returns { item, values, env } or null when the
 * item has no params. Throws when the constraints can never hold.
 */
export function instantiate(item, ...seedParts) {
  if (!item || !item.params || typeof item.params !== 'object') return null;
  const vals = sampleValues(item, seedOf(item.id, ...seedParts));
  if (!vals) throw new Error(`params: no values meet the constraints of ${item.id || 'item'}`);
  const r = applyValues(item, vals);
  return { item: r.item, values: vals, env: r.env };
}

/** True for an item that carries params (a template, not a ready item). */
export const isTemplate = (item) => !!(item && item.params && typeof item.params === 'object' && !item.instance);

/** `n` instances drawn for the validator (seeds 1..n); entries failing to sample are skipped and counted. */
export function sampleInstances(item, n = 50) {
  const out = []; let failed = 0;
  for (let i = 1; i <= n; i++) {
    const vals = sampleValues(item, seedOf(item.id, 'lint', i));
    if (!vals) { failed++; continue; }
    out.push(applyValues(item, vals));
  }
  return { instances: out, failed };
}

/** Expressions that cannot be read (bad syntax, unknown name or function): [message]. Maths slips (sqrt of a negative) are not errors. */
export function expressionErrors(item) {
  const errs = [];
  const env = {};
  for (const [n, sp] of Object.entries(item.params || {})) env[n] = Array.isArray(sp?.values) ? sp.values[0] : Array.isArray(sp?.range) ? sp.range[0] : 1;
  for (const [k, ex] of Object.entries(item.derive || {})) { try { env[k] = evalExpr(ex, env); } catch (e) { errs.push(`derive.${k}: ${e.message}`); env[k] = 0; } }
  for (const c of item.constraints || []) { try { evalExpr(c, env); } catch (e) { errs.push(`constraint "${c}": ${e.message}`); } }
  return errs;
}
