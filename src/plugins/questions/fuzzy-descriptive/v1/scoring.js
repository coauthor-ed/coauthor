/**
 * Pure scoring logic for fuzzy-descriptive@1, shared between the runtime
 * plugin (index.js) and the authoring-app editor's scoring-preview sandbox.
 */
export function scoreFuzzyDescriptive(itemData, response) {
  if (!response || response.trim() === '') {
    return { isCorrect: false, score: 0, feedback: 'No answer provided.', matched: [] };
  }

  // Assignment spec 4.6: when points[] is present, a point is met when any of its keywords
  // appears in the answer; score = met / points.length. requiredKeywords is not read then.
  if (Array.isArray(itemData.points) && itemData.points.length > 0) return scorePoints(itemData, response);

  const answerText       = response.toLowerCase();
  const requiredKeywords = itemData.requiredKeywords || [];
  const minMatchCount    = itemData.minMatchCount || requiredKeywords.length;

  if (requiredKeywords.length === 0) {
    return { isCorrect: true, score: 1, feedback: itemData.correctFeedback || 'Thank you for your response.', matched: [] };
  }

  const matched   = requiredKeywords.filter(kw => answerText.includes(kw.toLowerCase()));
  const isCorrect = matched.length >= minMatchCount;
  let   score     = isCorrect ? 1 : 0;

  if (!isCorrect && matched.length > 0 && itemData.allowPartial) {
    score = matched.length / requiredKeywords.length;
  }

  let feedback = isCorrect ? itemData.correctFeedback : itemData.incorrectFeedback;
  if (score > 0 && score < 1 && itemData.partialFeedback) feedback = itemData.partialFeedback;

  return { isCorrect, score, feedback, matched };
}

const norm = (t) => String(t).toLowerCase().replace(/\s+/g, ' ').trim();

function scorePoints(itemData, response) {
  const answer = norm(response);
  const matchedPoints = [];
  const matched = [];
  for (const pt of itemData.points) {
    const hit = (pt.keywords || []).map(norm).filter(Boolean).find((kw) => answer.includes(kw));
    if (hit !== undefined) { matchedPoints.push(pt.id); matched.push(hit); }
  }
  const score = matchedPoints.length / itemData.points.length;
  const isCorrect = score === 1;
  let feedback = isCorrect ? itemData.correctFeedback : itemData.incorrectFeedback;
  if (score > 0 && score < 1 && itemData.partialFeedback) feedback = itemData.partialFeedback;
  return { isCorrect, score, feedback, matched, matchedPoints };
}
