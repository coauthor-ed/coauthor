/**
 * SimMappingMatrixSpec - Pure mathematical specifications for:
 * - Set-to-Set Function Mapping Classification (injective / one-one, surjective / onto,
 *   bijective, many-one, into)
 * - Composite Function g o f (A -> B -> C) 2-hop path tracer
 * - Matrix Multiplication A (m x k) * B (k x n) -> C (m x n) with step-by-step
 *   row x column dot-product breakdown
 *
 * Pure ES module: zero DOM, zero canvas, zero side effects, ASCII-only.
 */

/**
 * Analyze a function f: domain -> codomain given pairs [[x, y], ...].
 */
export function mappingSpec(o = {}) {
  const domain = Array.isArray(o.domain) && o.domain.length ? o.domain.map(String) : ['1', '2', '3'];
  const codomain = Array.isArray(o.codomain) && o.codomain.length ? o.codomain.map(String) : ['a', 'b', 'c'];
  const rawPairs = Array.isArray(o.pairs) ? o.pairs : [['1', 'a'], ['2', 'a'], ['3', 'b']];

  const outMap = new Map();
  const pairs = [];
  for (const [xRaw, yRaw] of rawPairs) {
    const x = String(xRaw);
    const y = String(yRaw);
    if (!domain.includes(x) || !codomain.includes(y)) continue;
    pairs.push([x, y]);
    if (!outMap.has(x)) outMap.set(x, []);
    outMap.get(x).push(y);
  }

  const isFunction = domain.every((x) => (outMap.get(x)?.length || 0) === 1);
  const inDegree = {};
  for (const y of codomain) inDegree[y] = 0;
  for (const [, y] of pairs) inDegree[y] = (inDegree[y] || 0) + 1;

  const collisions = codomain.filter((y) => inDegree[y] > 1);
  const unhit = codomain.filter((y) => inDegree[y] === 0);
  const imageSet = codomain.filter((y) => inDegree[y] > 0);

  const injective = isFunction && collisions.length === 0;
  const surjective = isFunction && unhit.length === 0;
  const bijective = injective && surjective;
  const manyOne = isFunction && !injective;
  const into = isFunction && !surjective;

  let classification = 'Not a Function';
  if (bijective) classification = 'Bijective (One-One & Onto)';
  else if (injective && into) classification = 'One-One & Into (Injective)';
  else if (manyOne && surjective) classification = 'Many-One & Onto (Surjective)';
  else if (manyOne && into) classification = 'Many-One & Into';

  const ruleText = `{ ${pairs.map(([x, y]) => `(${x}, ${y})`).join(', ')} }`;

  return {
    domain,
    codomain,
    pairs,
    isFunction,
    inDegree,
    collisions,
    unhit,
    imageSet,
    injective,
    surjective,
    bijective,
    manyOne,
    into,
    invertible: bijective,
    classification,
    ruleText,
  };
}

/**
 * Analyze composite function (g o f)(x) = g(f(x)) across 3 sets A -> B -> C.
 */
export function compositeMappingSpec(o = {}) {
  const setA = Array.isArray(o.setA) && o.setA.length ? o.setA.map(String) : ['1', '2', '3'];
  const setB = Array.isArray(o.setB) && o.setB.length ? o.setB.map(String) : ['a', 'b', 'c'];
  const setC = Array.isArray(o.setC) && o.setC.length ? o.setC.map(String) : ['x', 'y', 'z'];

  const f = o.f ? { ...o.f } : { '1': 'b', '2': 'a', '3': 'c' };
  const g = o.g ? { ...o.g } : { a: 'y', b: 'z', c: 'x' };
  if (Array.isArray(o.fPairs)) {
    for (const [a, b] of o.fPairs) f[String(a)] = String(b);
  }
  if (Array.isArray(o.gPairs)) {
    for (const [b, c] of o.gPairs) g[String(b)] = String(c);
  }
  const activeInput = setA.includes(String(o.activeInput)) ? String(o.activeInput) : setA[0];

  const fPairs = setA.map((a) => [a, String(f[a] ?? setB[0])]);
  const gPairs = setB.map((b) => [b, String(g[b] ?? setC[0])]);
  const chains = setA.map((a) => {
    const b = String(f[a] ?? setB[0]);
    const c = String(g[b] ?? setC[0]);
    return { a, b, c };
  });
  const gofPairs = chains.map((ch) => [ch.a, ch.c]);

  const fSpec = mappingSpec({ domain: setA, codomain: setB, pairs: fPairs });
  const gSpec = mappingSpec({ domain: setB, codomain: setC, pairs: gPairs });
  const gofSpec = mappingSpec({ domain: setA, codomain: setC, pairs: gofPairs });

  const activeChain = chains.find((ch) => ch.a === activeInput) || chains[0];

  return {
    setA,
    setB,
    setC,
    fPairs,
    gPairs,
    gofPairs,
    chains,
    activeInput,
    activeChain,
    fSpec,
    gSpec,
    gofSpec,
  };
}

/**
 * Exact Matrix Multiplication A (m x k) * B (k x n) -> C (m x n) with
 * step-by-step row x column dot-product breakdown for every cell C[i][j].
 */
export function matrixMulSpec(o = {}) {
  const A = Array.isArray(o.A) && o.A.length ? o.A : [[2, 1, 3], [0, 4, -1]];
  const B = Array.isArray(o.B) && o.B.length ? o.B : [[1, 2], [3, -1], [2, 0]];

  const m = A.length;
  const kA = A[0]?.length || 0;
  const kB = B.length;
  const n = B[0]?.length || 0;
  const compatible = kA > 0 && kA === kB && n > 0;

  if (!compatible) {
    return {
      A,
      B,
      C: [],
      compatible: false,
      m,
      k: kA,
      kB,
      n,
      activeRow: 0,
      activeCol: 0,
      activeBreakdown: null,
      allBreakdowns: [],
    };
  }

  const k = kA;
  const C = [];
  const allBreakdowns = [];

  for (let i = 0; i < m; i++) {
    const row = [];
    const bdRow = [];
    for (let j = 0; j < n; j++) {
      const terms = [];
      let sum = 0;
      for (let t = 0; t < k; t++) {
        const aVal = Number(A[i][t]) || 0;
        const bVal = Number(B[t][j]) || 0;
        const prod = +(aVal * bVal).toFixed(4);
        sum = +(sum + prod).toFixed(4);
        terms.push({ k: t, aVal, bVal, prod });
      }
      const formula = terms.map((tm) => `(${tm.aVal})(${tm.bVal})`).join(' + ');
      const expanded = terms.map((tm) => (tm.prod < 0 ? `(${tm.prod})` : String(tm.prod))).join(' + ');
      row.push(sum);
      bdRow.push({
        row: i,
        col: j,
        terms,
        formula,
        expanded: `${expanded} = ${sum}`,
        sum,
      });
    }
    C.push(row);
    allBreakdowns.push(bdRow);
  }

  const activeRow = Math.max(0, Math.min(m - 1, Number(o.activeRow ?? 0) || 0));
  const activeCol = Math.max(0, Math.min(n - 1, Number(o.activeCol ?? 0) || 0));
  const activeBreakdown = allBreakdowns[activeRow][activeCol];

  return {
    A,
    B,
    C,
    compatible: true,
    m,
    k,
    n,
    activeRow,
    activeCol,
    activeBreakdown,
    allBreakdowns,
  };
}
