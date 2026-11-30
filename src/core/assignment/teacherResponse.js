/**
 * The teacher's own answer to a question, as the plugin's response shape
 * (P-141 spec 5.5). Teach's previews pass it to the plugin's static score()
 * to show how the phone marks the right answer. Pure: no DOM, no storage.
 * Moved out of ui/components/teach/QuestionForm.js (invariant 8).
 * Tests: test/unit/teachAssignment.test.mjs.
 */

const str = (x) => (x === undefined || x === null ? '' : String(x));

/** The teacher's answer as the plugin's response, or null when the type has no known answer key. */
export function teacherResponse(data) {
  if (!data) return null;
  if (data.correctOptionId) return { selectedOptionId: data.correctOptionId };
  if (Array.isArray(data.blanks)) return Object.fromEntries(data.blanks.map((b) => [b.id, (b.expected || [])[0] || '']));
  if (Array.isArray(data.points)) return data.points.map((p) => (p.keywords || [])[0] || '').join('. ');
  if (typeof data.expectedValue === 'number') return String(data.expectedValue);
  return null;
}

/** The same answer in words, for the preview line. */
export function teacherAnswerText(data) {
  if (!data) return '';
  if (data.correctOptionId) {
    const o = (data.options || []).find((x) => x.id === data.correctOptionId);
    const t = o?.text && typeof o.text === 'object' ? o.text.en : o?.text;
    return str(t).replace(/\\(.)/g, '$1');
  }
  if (Array.isArray(data.blanks)) return data.blanks.map((b) => (b.expected || [])[0]).join(', ');
  if (Array.isArray(data.points)) {
    // What a good answer says (each point's text), not the raw keywords.
    return data.points.map((p) => {
      const t = p?.text && typeof p.text === 'object' ? p.text.en : p?.text;
      return str(t).trim() || str((p?.keywords || [])[0]);
    }).filter(Boolean).join('; ');
  }
  if (typeof data.expectedValue === 'number') return `${data.expectedValue}${data.unit ? ' ' + data.unit : ''}`;
  return '';
}

/**
 * static score() of the teacher's answer: { answer, score } with score 0..1,
 * or null when there is no answer key or score() throws.
 */
export function scoreTeacherAnswer(Cls, data) {
  const resp = teacherResponse(data);
  if (resp === null || typeof Cls?.score !== 'function') return null;
  let r = null;
  try { r = Cls.score(data, resp); } catch { return null; }
  const s = Number(r?.score);
  return { answer: teacherAnswerText(data), score: Number.isFinite(s) ? s : 0 };
}
