/**
 * selfCheck.js - M4 self-check with fading (Q-135b, maths spec section 3). Pure.
 * Everything comes from calibrationEvents rows (kind 'math-move'), no extra store:
 *   { move: 'self-check', prompted, method, ok, topic }   a check the learner did
 *   { move: 'final', selfChecked, correct, topic }          one graded answer of an item that has selfCheck
 * The prompt fades when the learner checks unprompted on FADE_AT of the last
 * WINDOW checks in the topic. It comes back when the last RETURN_AT finals
 * were both wrong with no check.
 */
export const WINDOW = 4;
export const FADE_AT = 2;
export const RETURN_AT = 2;

const mm = (events, move, topic) => (events || [])
  .filter((e) => e && e.kind === 'math-move' && e.data && e.data.move === move && (!topic || !e.data.topic || e.data.topic === topic))
  .sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));

/** { prompt: boolean, faded: boolean, returned: boolean } */
export function selfCheckState(events, topic) {
  const checks = mm(events, 'self-check', topic).slice(-WINDOW);
  const faded = checks.filter((e) => e.data.prompted === false).length >= FADE_AT;
  if (!faded) return { prompt: true, faded: false, returned: false };
  const finals = mm(events, 'final', topic).slice(-RETURN_AT);
  const returned = finals.length >= RETURN_AT && finals.every((e) => !e.data.selfChecked && !e.data.correct);
  return { prompt: returned, faded: true, returned };
}

/** Did the check catch a slip? (the check found a problem and the answer was in fact wrong) */
export const caught = (checkOk, finalCorrect) => checkOk === false && finalCorrect === false;
