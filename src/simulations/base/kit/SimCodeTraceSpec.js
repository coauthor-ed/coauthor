/**
 * SimCodeTraceSpec - pure, deterministic, zero-eval execution trace validator
 * and analyzer for Python / algorithm steppers (script or REPL mode, call stack,
 * heap object id() aliasing & mutability, try/except/finally unwind, file
 * seek/tell cursor buffer, and operator-precedence trees).
 *
 * CSP Invariant: never dynamically executes strings or uses Function constructors.
 * Zero DOM/Canvas; Node-testable. ASCII only.
 */

const VALID_MODES = new Set(['script', 'repl']);
const VALID_TYPES = new Set(['int', 'float', 'str', 'bool', 'list', 'tuple', 'dict', 'set', 'None', 'file', 'obj']);
const VALID_EXC_PHASES = new Set(['raise', 'except', 'finally']);

function defaultMutable(type) {
  return type === 'list' || type === 'dict' || type === 'set' || type === 'obj' || type === 'file';
}

/**
 * Validate and normalize a deterministic Python/algorithm trace spec.
 * Throws descriptive errors on out-of-range line numbers, dangling stack->heap
 * references, duplicate heap IDs, or out-of-bounds file cursors.
 */
export function codeTraceSpec(cfg = {}) {
  const mode = VALID_MODES.has(cfg.mode) ? cfg.mode : 'script';
  const code = Array.isArray(cfg.code) ? cfg.code.map(String) : [];
  if (code.length === 0) {
    throw new Error('SimCodeTraceSpec: cfg.code must be a non-empty string[] of 1-indexed lines.');
  }
  const rawSteps = Array.isArray(cfg.steps) ? cfg.steps : [];
  if (rawSteps.length === 0) {
    throw new Error('SimCodeTraceSpec: cfg.steps must contain at least one step.');
  }

  const steps = rawSteps.map((st, idx) => {
    const line = Number(st.line);
    if (!Number.isInteger(line) || line < 1 || line > code.length) {
      throw new Error(`SimCodeTraceSpec: Step ${idx} has invalid 1-indexed line ${st.line} (code has ${code.length} lines).`);
    }

    const heapIds = new Set();
    const heap = (st.heap || []).map((obj, hi) => {
      const id = String(obj.id ?? '').trim();
      if (!id) throw new Error(`SimCodeTraceSpec: Step ${idx} heap[${hi}] is missing an id.`);
      if (heapIds.has(id)) throw new Error(`SimCodeTraceSpec: Step ${idx} has duplicate heap id "${id}".`);
      heapIds.add(id);
      const type = VALID_TYPES.has(obj.type) ? obj.type : 'obj';
      return {
        id,
        type,
        value: obj.value,
        mutable: obj.mutable != null ? Boolean(obj.mutable) : defaultMutable(type),
        changed: Boolean(obj.changed),
        addr: obj.addr ? String(obj.addr) : `0x${(1000 + hi * 16).toString(16)}`,
      };
    });

    const stack = (st.stack || []).map((fr, fi) => {
      const fn = String(fr.fn || '<module>');
      const locals = {};
      for (const [varName, objId] of Object.entries(fr.locals || {})) {
        const ref = String(objId);
        if (!heapIds.has(ref)) {
          throw new Error(`SimCodeTraceSpec: Step ${idx} frame "${fn}" local "${varName}" references missing heap id "${ref}".`);
        }
        locals[varName] = ref;
      }
      return { fn, locals, active: fr.active ?? (fi === (st.stack || []).length - 1) };
    });

    let exc = null;
    if (st.exc) {
      const phase = VALID_EXC_PHASES.has(st.exc.phase) ? st.exc.phase : 'raise';
      exc = {
        type: String(st.exc.type || 'Exception'),
        msg: String(st.exc.msg || ''),
        phase,
      };
    }

    let fileBuf = null;
    if (st.fileBuf) {
      const bytes = Array.isArray(st.fileBuf.bytes) ? st.fileBuf.bytes.map(String) : [];
      const cursor = Number(st.fileBuf.cursor ?? 0);
      if (!Number.isInteger(cursor) || cursor < 0 || cursor > bytes.length) {
        throw new Error(`SimCodeTraceSpec: Step ${idx} fileBuf.cursor (${st.fileBuf.cursor}) out of range 0..${bytes.length}.`);
      }
      fileBuf = {
        name: String(st.fileBuf.name || 'data.txt'),
        mode: String(st.fileBuf.mode || 'r'),
        bytes,
        cursor,
        flushed: Boolean(st.fileBuf.flushed ?? true),
        lastOp: st.fileBuf.lastOp ? String(st.fileBuf.lastOp) : '',
      };
    }

    return {
      index: idx,
      line,
      stack,
      heap,
      stdout: st.stdout != null ? String(st.stdout) : '',
      exc,
      fileBuf,
      note: st.note != null ? String(st.note) : '',
      replPrompt: st.replPrompt != null ? String(st.replPrompt) : null,
    };
  });

  /** Identify heap objects referenced by 2+ stack variables at stepIdx (Python aliasing). */
  function aliasGroupsAt(stepIdx) {
    const st = steps[Math.max(0, Math.min(steps.length - 1, stepIdx))];
    const refMap = new Map();
    for (const fr of st.stack) {
      for (const [v, id] of Object.entries(fr.locals)) {
        if (!refMap.has(id)) refMap.set(id, []);
        refMap.get(id).push(`${fr.fn}:${v}`);
      }
    }
    const aliases = [];
    for (const [id, refs] of refMap.entries()) {
      if (refs.length >= 2) aliases.push({ id, refs });
    }
    return aliases;
  }

  return {
    title: cfg.title ? String(cfg.title) : '',
    mode,
    code,
    steps,
    stepCount: steps.length,
    exprTree: cfg.exprTree || null,
    aliasGroupsAt,
  };
}
