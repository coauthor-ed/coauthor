import {
  scoreFullAnswer, fastAcceptedMatch, acceptedList, cosineSim, splitIntoSentences, buildWindows,
} from 'core/evaluators/semanticSimilarityEvaluator.js';

/**
 * scoreFullAnswer() with one guard: an accepted term that the question's own
 * prompt already contains is not evidence for that rubric point.
 *
 * The literal fast path credits a point at 1.0 as soon as any accepted term
 * appears in the answer. When that term is the question's topic word
 * ("cells" for "State the Cell Theory."), every on-topic answer contains it,
 * so "Cells are very small." was "Nailed it" for "All organisms are made of
 * cells". For such prompt-echo terms only, the literal match is skipped and
 * the point is scored by the embedding tier against the filled sentence
 * (level2Template with the term), exactly as the evaluator already does for
 * every non-literal answer. A verbatim filled sentence still scores 1.0.
 * Points with no prompt-echo term, and items without a usable prompt or
 * level2Template, score exactly as before.
 */
export async function scoreFullAnswerNoEcho(embed, text, rubric, promptText, options = {}) {
  const list = Array.isArray(rubric) ? rubric : [];
  const prompt = typeof promptText === 'string' ? promptText : '';
  const split = new Map();
  if (prompt.trim()) {
    for (const r of list) {
      const tpl = r && typeof r.level2Template === 'string' ? r.level2Template
        : (r?.level2Template && typeof r.level2Template.en === 'string' ? r.level2Template.en : '');
      if (!tpl.includes('___')) continue;
      const acc = acceptedList(r.accepted, 'scoreFullAnswerNoEcho');
      const echo = acc.filter((a) => fastAcceptedMatch(prompt, [a]));
      if (!echo.length) continue;
      split.set(r.id, {
        rest: { ...r, accepted: acc.filter((a) => !echo.includes(a)) },
        targets: echo.map((a) => tpl.replace('___', a)),
      });
    }
  }
  if (!split.size) return scoreFullAnswer(embed, text, list, options);
  const plain = list.filter((r) => !split.has(r.id));
  const rest = [...split.values()].map((s) => s.rest).filter((r) => r.accepted.length || r.expectedMath);
  // Sequential on purpose: one shared embed cache, one model session.
  const a = plain.length ? await scoreFullAnswer(embed, text, plain, options) : {};
  const b = rest.length ? await scoreFullAnswer(embed, text, rest, options) : {};
  const c = await embedOnly(embed, text, split);
  const out = {};
  for (const r of list) {
    if (!split.has(r.id)) { out[r.id] = a[r.id]; continue; }
    const x = b[r.id];
    const y = c[r.id];
    out[r.id] = x && (!y || x.score >= y.score) ? x : y;
  }
  return out;
}

/** Embedding tier only (no literal fast path), same windows and display rule
 *  as scoreFullAnswer: best cosine of any 1-3 sentence window against each
 *  filled target sentence. */
async function embedOnly(embed, text, split) {
  const sentences = splitIntoSentences(text);
  const windows = buildWindows(sentences, 3);
  const vecs = [];
  for (const w of windows) vecs.push(await embed(w.text));
  const out = {};
  for (const [id, s] of split) {
    let best = -1;
    let win = null;
    for (const t of s.targets) {
      const pv = await embed(t);
      windows.forEach((w, i) => {
        const v = cosineSim(pv, vecs[i]);
        if (v > best) { best = v; win = w; }
      });
    }
    let displayText = win ? win.text : '';
    if (win && win.len === 1 && win.start > 0) displayText = `${sentences[win.start - 1]} ${win.text}`;
    out[id] = { score: best, displayText, numericMismatch: false, start: win ? win.start : null, len: win ? win.len : 0 };
  }
  return out;
}
