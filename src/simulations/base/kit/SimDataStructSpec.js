/**
 * SimDataStructSpec - Pure deterministic CS/IP data-structure specifications:
 * - seqTapeSpec: Exact Python 3 slice [start:stop:step] with positive & negative indices
 * - stackQueueSpec: LIFO Stack (incl. Postfix evaluation), FIFO Queue & Deque
 * - sortSearchSpec: Bubble, Selection, Insertion, Binary Search & Modulo Hash Table traces
 * - numpyGridSpec: 2D NumPy matrix shape, ndim, axis=0 (col) vs axis=1 (row) reductions
 *
 * Zero DOM/Canvas, Node-testable, ASCII-only.
 */

/** Exact Python 3 slice index resolver (handles negative indices & negative step reversal). */
export function seqTapeSpec(items = ['P', 'Y', 'T', 'H', 'O', 'N'], opts = {}) {
  const arr = Array.isArray(items) ? items.slice() : String(items).split('');
  const n = arr.length;
  let step = opts.step == null || opts.step === '' ? 1 : Math.trunc(Number(opts.step));
  if (!step) step = 1; // Python raises ValueError on step=0; clamp to 1 safely

  let start;
  if (opts.start == null || opts.start === '') {
    start = step > 0 ? 0 : n - 1;
  } else {
    start = Math.trunc(Number(opts.start));
    if (start < 0) start += n;
    if (step > 0) start = Math.max(0, Math.min(n, start));
    else start = Math.max(-1, Math.min(n - 1, start));
  }

  let stop;
  if (opts.stop == null || opts.stop === '') {
    stop = step > 0 ? n : -1;
  } else {
    stop = Math.trunc(Number(opts.stop));
    if (stop < 0) stop += n;
    if (step > 0) stop = Math.max(0, Math.min(n, stop));
    else stop = Math.max(-1, Math.min(n - 1, stop));
  }

  const pickedIndices = [];
  if (step > 0) {
    for (let i = start; i < stop; i += step) pickedIndices.push(i);
  } else {
    for (let i = start; i > stop; i += step) pickedIndices.push(i);
  }

  const rawStart = opts.start == null || opts.start === '' ? '' : String(Math.trunc(Number(opts.start)));
  const rawStop = opts.stop == null || opts.stop === '' ? '' : String(Math.trunc(Number(opts.stop)));
  const rawStep = opts.step == null || opts.step === '' || Number(opts.step) === 1 ? '' : `:${step}`;
  const expr = `[${rawStart}:${rawStop}${rawStep}]`;

  return {
    kind: 'seq-tape',
    items: arr,
    length: n,
    start: opts.start ?? null,
    stop: opts.stop ?? null,
    step,
    expr,
    showNegIdx: opts.showNegIdx !== false,
    pickedIndices,
    result: pickedIndices.map((i) => arr[i]),
    isReversed: step < 0 && pickedIndices.length === n,
  };
}

/** LIFO Stack, FIFO Queue, or Deque deterministic operation stepper. */
export function stackQueueSpec({ kind = 'stack', initial = [], ops = [] } = {}) {
  const buf = initial.slice();
  const steps = [{ items: buf.slice(), op: 'init', value: null, note: `Initial ${kind} (${buf.length} items)` }];
  for (const raw of ops) {
    const op = typeof raw === 'string' ? { type: raw } : raw;
    let note = '';
    let popped = null;
    if (op.type === 'push' || op.type === 'enqueue' || op.type === 'pushRight') {
      buf.push(op.value);
      note = `${op.type}(${op.value}) -> rear/top`;
    } else if (op.type === 'pushLeft') {
      buf.unshift(op.value);
      note = `pushLeft(${op.value}) -> front`;
    } else if (op.type === 'pop' || op.type === 'popRight') {
      popped = buf.length ? buf.pop() : null;
      note = popped == null ? 'Underflow (empty)' : `pop() -> ${popped} (LIFO top)`;
    } else if (op.type === 'dequeue' || op.type === 'popLeft') {
      popped = buf.length ? buf.shift() : null;
      note = popped == null ? 'Underflow (empty)' : `dequeue() -> ${popped} (FIFO front)`;
    } else if (op.type === 'eval-op') {
      const b = buf.pop();
      const a = buf.pop();
      const res = op.op === '+' ? a + b : op.op === '-' ? a - b : op.op === '*' ? a * b : Math.trunc(a / b);
      buf.push(res);
      note = `Operator '${op.op}': pop ${b}, ${a} -> push ${res}`;
    }
    steps.push({ items: buf.slice(), op: op.type, value: op.value ?? popped, note });
  }
  return { kind, steps, finalItems: buf.slice() };
}

/** Sorting & Searching deterministic step-trace generator. */
export function sortSearchSpec({ algo = 'bubble', data = [42, 17, 63, 29, 8, 51], target = 29, tableSize = 7 } = {}) {
  const arr = data.map(Number);
  const steps = [];

  if (algo === 'bubble') {
    const a = arr.slice();
    const sorted = [];
    let swaps = 0, comps = 0;
    steps.push({ arr: a.slice(), compare: [], swap: null, sorted: [], pass: 0, swaps, comps, note: 'Unsorted array' });
    for (let p = 0; p < a.length - 1; p++) {
      let swapped = false;
      for (let j = 0; j < a.length - 1 - p; j++) {
        comps++;
        const doSwap = a[j] > a[j + 1];
        if (doSwap) { [a[j], a[j + 1]] = [a[j + 1], a[j]]; swaps++; swapped = true; }
        steps.push({
          arr: a.slice(),
          compare: [j, j + 1],
          swap: doSwap ? [j, j + 1] : null,
          sorted: sorted.slice(),
          pass: p + 1,
          swaps,
          comps,
          note: doSwap ? `Pass ${p + 1}: swapped ${a[j + 1]} & ${a[j]}` : `Pass ${p + 1}: ${a[j]} <= ${a[j + 1]} (keep)`,
        });
      }
      sorted.push(a.length - 1 - p);
      if (!swapped) break;
    }
    steps.push({ arr: a.slice(), compare: [], swap: null, sorted: a.map((_, i) => i), pass: a.length, swaps, comps, done: true, note: `Sorted in ${comps} comparisons, ${swaps} swaps` });
  } else if (algo === 'selection') {
    const a = arr.slice();
    const sorted = [];
    let swaps = 0, comps = 0;
    steps.push({ arr: a.slice(), compare: [], swap: null, sorted: [], pass: 0, swaps, comps, note: 'Unsorted array' });
    for (let i = 0; i < a.length - 1; i++) {
      let minIdx = i;
      for (let j = i + 1; j < a.length; j++) {
        comps++;
        if (a[j] < a[minIdx]) minIdx = j;
        steps.push({ arr: a.slice(), compare: [minIdx, j], swap: null, sorted: sorted.slice(), pass: i + 1, swaps, comps, note: `Scan min for slot ${i}: min=${a[minIdx]}` });
      }
      if (minIdx !== i) { [a[i], a[minIdx]] = [a[minIdx], a[i]]; swaps++; }
      sorted.push(i);
      steps.push({ arr: a.slice(), compare: [], swap: minIdx !== i ? [i, minIdx] : null, sorted: sorted.slice(), pass: i + 1, swaps, comps, note: `Placed ${a[i]} at index ${i}` });
    }
    steps.push({ arr: a.slice(), compare: [], swap: null, sorted: a.map((_, i) => i), pass: a.length, swaps, comps, done: true, note: `Sorted (${swaps} swaps)` });
  } else if (algo === 'insertion') {
    const a = arr.slice();
    let swaps = 0, comps = 0;
    steps.push({ arr: a.slice(), compare: [], swap: null, sorted: [0], pass: 0, swaps, comps, note: 'Index 0 is trivially sorted' });
    for (let i = 1; i < a.length; i++) {
      let j = i;
      while (j > 0) {
        comps++;
        if (a[j - 1] > a[j]) {
          [a[j - 1], a[j]] = [a[j], a[j - 1]];
          swaps++;
          steps.push({ arr: a.slice(), compare: [j - 1, j], swap: [j - 1, j], sorted: Array.from({ length: i + 1 }, (_, k) => k), pass: i, swaps, comps, note: `Shift ${a[j - 1]} left into sorted prefix` });
          j--;
        } else {
          steps.push({ arr: a.slice(), compare: [j - 1, j], swap: null, sorted: Array.from({ length: i + 1 }, (_, k) => k), pass: i, swaps, comps, note: `${a[j]} sits after ${a[j - 1]}` });
          break;
        }
      }
    }
    steps.push({ arr: a.slice(), compare: [], swap: null, sorted: a.map((_, i) => i), pass: a.length, swaps, comps, done: true, note: `Insertion sort complete (${comps} comparisons)` });
  } else if (algo === 'binary-search') {
    const a = arr.slice().sort((x, y) => x - y);
    let lo = 0, hi = a.length - 1, pass = 0, foundIdx = -1;
    steps.push({ arr: a.slice(), lo, mid: null, hi, compare: [], sorted: [], pass: 0, target, note: `Search sorted list for ${target}` });
    while (lo <= hi) {
      pass++;
      const mid = Math.floor((lo + hi) / 2);
      if (a[mid] === target) {
        foundIdx = mid;
        steps.push({ arr: a.slice(), lo, mid, hi, compare: [mid], sorted: [mid], pass, target, foundIdx, done: true, note: `Found ${target} at index ${mid} in ${pass} probes!` });
        break;
      }
      if (a[mid] < target) {
        steps.push({ arr: a.slice(), lo, mid, hi, compare: [mid], sorted: [], pass, target, note: `a[${mid}]=${a[mid]} < ${target} -> search right [${mid + 1}..${hi}]` });
        lo = mid + 1;
      } else {
        steps.push({ arr: a.slice(), lo, mid, hi, compare: [mid], sorted: [], pass, target, note: `a[${mid}]=${a[mid]} > ${target} -> search left [${lo}..${mid - 1}]` });
        hi = mid - 1;
      }
    }
    if (foundIdx < 0) {
      steps.push({ arr: a.slice(), lo, mid: null, hi, compare: [], sorted: [], pass, target, foundIdx: -1, done: true, note: `${target} not found after ${pass} probes` });
    }
  } else if (algo === 'hash-mod') {
    const m = Math.max(3, Math.trunc(tableSize));
    const slots = Array(m).fill(null);
    let collisions = 0;
    steps.push({ slots: slots.slice(), m, inserted: null, collisions, pass: 0, note: `Empty hash table (h(k) = k mod ${m})` });
    arr.forEach((key, idx) => {
      const home = ((key % m) + m) % m;
      let pos = home;
      let probed = false;
      while (slots[pos] !== null && pos !== (home + m - 1) % m) {
        collisions++;
        probed = true;
        pos = (pos + 1) % m;
      }
      if (slots[pos] === null) slots[pos] = key;
      steps.push({
        slots: slots.slice(),
        m,
        inserted: key,
        home,
        placed: pos,
        probed,
        collisions,
        pass: idx + 1,
        done: idx === arr.length - 1,
        note: probed ? `${key} mod ${m} = ${home} (collision -> probed slot ${pos})` : `${key} mod ${m} = ${home} -> slot ${pos}`,
      });
    });
  }

  return { kind: 'sort-search', algo, steps, totalSteps: steps.length };
}

/** 2D NumPy array grid with axis=0 (down columns) vs axis=1 (across rows) reductions. */
export function numpyGridSpec(matrix = [[10, 20, 30], [40, 50, 60]], { axis = 0, op = 'sum' } = {}) {
  const rows = matrix.length;
  const cols = matrix[0]?.length || 0;
  const reduce = (vals) => {
    if (op === 'max') return Math.max(...vals);
    if (op === 'mean') return +(vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(1);
    return vals.reduce((a, b) => a + b, 0);
  };
  let result;
  if (axis === 0) {
    result = Array.from({ length: cols }, (_, c) => reduce(matrix.map((r) => r[c])));
  } else {
    result = matrix.map((r) => reduce(r));
  }
  return {
    kind: 'numpy-grid',
    matrix,
    shape: [rows, cols],
    ndim: 2,
    size: rows * cols,
    axis,
    op,
    expr: `arr.${op}(axis=${axis})`,
    result,
  };
}
