/**
 * teachQuill.js - teach-Quill quiz resolver (Q-135a S4; fun spec mechanic 1).
 * Deterministic and pure. Quill is the confused one; the learner builds a
 * chain of links. Quill then takes a short quiz using only those links.
 *
 * Authored:
 *   chain: { id, links: [{ id, text:{en} }],
 *            quiz: [{ id, question:{en}, needs:[linkId...], inOrder?:true,
 *                     right:{en}, wrong:{en}, missingNote?:{en}, orderNote?:{en} }] }
 * A quiz item passes only when ALL its `needs` links are in the learner's
 * chain and, with `inOrder: true` (Q-135c), they sit in the chain in the
 * order `needs` lists them (other links may sit between). Quill's answer is
 * the authored right or wrong text. No guessing, no scoring tricks: extra
 * links never help or hurt.
 * Events (kind 'chain'), data: { chainId, step: 'build'|'quiz'|'retake', links:[ids], passed, total }
 */
/**
 * The first adjacent pair of `needs` that the chain has the wrong way round
 * ([a, b]: b is placed before a), or null. Only links present are compared.
 */
export function misorderedPair(needs, present) {
  const pos = new Map((present || []).map((id, i) => [id, i]));
  const seq = (needs || []).filter((id) => pos.has(id));
  for (let i = 1; i < seq.length; i++) if (pos.get(seq[i]) < pos.get(seq[i - 1])) return [seq[i - 1], seq[i]];
  return null;
}

/**
 * @param {object} chain the authored chain
 * @param {string[]} present the learner's links, IN CHAIN ORDER
 * @returns {{ items, passed, total, allPassed, firstMissing, firstMisordered }}
 *   item: { id, question, passed, missing:[ids], misordered:[a,b]|null, answer, missingNote, orderNote }
 */
export function resolveQuiz(chain, present) {
  const have = new Set(present || []);
  const items = (chain && chain.quiz || []).map((q) => {
    const missing = (q.needs || []).filter((id) => !have.has(id));
    const misordered = q.inOrder && missing.length === 0 ? misorderedPair(q.needs, present) : null;
    const ok = missing.length === 0 && !misordered;
    return { id: q.id, question: q.question, passed: ok, missing, misordered, answer: ok ? q.right : q.wrong, missingNote: q.missingNote, orderNote: q.orderNote };
  });
  const passed = items.filter((i) => i.passed).length;
  const fail = items.find((i) => !i.passed);
  const firstMissing = items.find((i) => i.missing.length)?.missing[0] ?? null;
  const firstMisordered = items.find((i) => i.misordered)?.misordered ?? null;
  return { items, passed, total: items.length, allPassed: passed === items.length && items.length > 0, firstMissing: fail ? firstMissing : null, firstMisordered };
}

/** Kit WARN text when a chain's quiz is not the recommended 3 items, else null. */
export const quizCountNote = (chain) => ((chain && chain.quiz || []).length === 3 ? null
  : `chain ${chain && chain.id}: 3 quiz items recommended (has ${(chain && chain.quiz || []).length})`);

/** Link ids that exist in the chain definition; unknown ids are dropped. */
export const validLinks = (chain, ids) => (ids || []).filter((id) => (chain.links || []).some((l) => l.id === id));

/**
 * Authoring checks for a chain (used by the kit lint): every `needs` id must be a link; 1+ quiz items
 * (the schema allows 1+; the fun spec's "3 per chain" is a kit WARN, see quizCountNote).
 */
export function lintChain(chain) {
  const errs = [];
  const ids = new Set((chain.links || []).map((l) => l.id));
  if (!chain.id) errs.push('chain: id missing');
  if (ids.size !== (chain.links || []).length) errs.push(`chain ${chain.id}: link ids must be unique`);
  for (const l of chain.links || []) if (!l.id) errs.push(`chain ${chain.id}: every link needs an id`);
  if (new Set((chain.quiz || []).map((q) => q.id)).size !== (chain.quiz || []).length) errs.push(`chain ${chain.id}: quiz ids must be unique`);
  if (!(chain.quiz || []).length) errs.push(`chain ${chain.id}: needs 1+ quiz items`);
  for (const q of chain.quiz || []) {
    if (!q.needs || !q.needs.length) errs.push(`chain ${chain.id} ${q.id}: needs[] empty`);
    for (const n of q.needs || []) if (!ids.has(n)) errs.push(`chain ${chain.id} ${q.id}: needs unknown link ${n}`);
    if (!q.right || !q.wrong) errs.push(`chain ${chain.id} ${q.id}: right and wrong answers both required`);
    if (q.inOrder != null && typeof q.inOrder !== 'boolean') errs.push(`chain ${chain.id} ${q.id}: inOrder must be true or false`);
    if (q.inOrder && (q.needs || []).length < 2) errs.push(`chain ${chain.id} ${q.id}: inOrder needs 2+ links`);
    if (new Set(q.needs || []).size !== (q.needs || []).length) errs.push(`chain ${chain.id} ${q.id}: needs lists a link twice`);
  }
  return errs;
}
