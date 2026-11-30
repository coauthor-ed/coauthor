import { html } from 'lit';
import { iconArrowRight, iconCheck, iconClipboard, iconGuide } from '../../icons/uiIcons.js';
import { SHOWCASE_BUNDLE } from '../../../core/ShowcaseService.js';
import '../../components/TryBlock.js';

/**
 * The explorer stop for long answers (semantic-descriptive@1): a drawn
 * answer sheet that coaches itself, then the real question from the showcase
 * bundle to try. The drawn sheet mirrors what the plugin really does: ONE
 * answer box in the student's own words, a checklist of model points
 * (covered or missing), and a hint for a missing point only.
 */

// The answer is typed word by word, in two goes: the first sentence covers
// one model point, the second is added after the hint.
const A1 = 'Water moves into the raisin by osmosis.';
const A2 = 'There is more water outside the raisin than inside it.';

/** Words that appear one after another from `start` seconds; a *key
 *  phrase* (one or more words) lights up at `checkAt` seconds. */
function typed(text, start, step, checkAt) {
  let i = 0;
  return text.split(/(\*[^*]+\*)/).filter(Boolean).flatMap((seg) => {
    const kw = seg.startsWith('*');
    return seg.replace(/\*/g, '').split(' ').filter(Boolean).map((word) => html`<span class="w ${kw ? 'kw' : ''}" style="--t:${(start + i++ * step).toFixed(2)};--k:${checkAt}">${word}</span> `);
  });
}

const FEATURES = [
  ['Your own words', 'The coach compares the meaning of your answer with the points an examiner looks for. You do not need the textbook wording.'],
  ['See what is missing', 'A checklist shows the points you covered and the points you left out.'],
  ['A hint, not the answer', 'For a point you left out, you get a hint for that point only. Then you fix it yourself.'],
];

/**
 * @param {{ question: object|null, replay: (e: Event) => void }} v
 */
export function stopDescriptive(v) {
  return html`
    <article class="stop desc-stop tall-stop" data-rv>
      <span class="node" aria-hidden="true"></span>
      <div class="copy">
        <span class="num rv" aria-hidden="true">05</span>
        <span class="tag rv" style="--i:1">${iconClipboard} Explain in words</span>
        <h3 class="display rv" style="--i:2">Long answers, <span class="key">coached.</span></h3>
        <p class="lede rv" style="--i:3">Most learning apps only check one-word answers. Here you also practise the <b>3-mark and 5-mark answers</b> from your board exam. The coach compares the meaning of your answer with the model points, right on your phone. Your words are not sent anywhere.</p>
        <ul class="d-feats rv" style="--i:4" role="list">
          ${FEATURES.map(([h, p], i) => html`<li style="--n:${i}"><span class="d-ic" aria-hidden="true">${iconCheck}</span><span><b>${h}</b>${p}</span></li>`)}
        </ul>
        <p class="d-fine rv" style="--i:5">It compares meaning and it can be wrong, so it is a coach, not an examiner. For an important answer, ask a parent or teacher to read it too.</p>
      </div>
      <div class="art rv" style="--i:2">
        <div class="sheet" role="img" aria-label="An answer sheet with one answer box. The student writes one sentence in their own words. A checklist shows one point covered and one point missing, and Quill gives a hint for the missing point. The student adds a sentence, and both points get a tick.">
          <div class="sh-head">
            <p class="sh-q">A dry raisin swells up when you leave it in water. Why?</p>
            <span class="marks" aria-hidden="true"><i class="pip a"></i><i class="pip b"></i><b>2 marks</b></span>
          </div>
          <div class="pt">
            <span class="pt-label">Your answer, in your own words</span>
            <div class="ans-box"><p class="ans">${typed(A1, 0.5, 0.17, 99)}${typed(A2, 4.7, 0.11, 99)}</p></div>
          </div>
          <span class="pt-label pts-label">Points in a full answer</span>
          <ul class="mpts" role="list">
            <li class="p1"><span class="ck">${iconCheck}</span><span class="pt-name">Which way the water moves</span></li>
            <li class="p2"><span class="ck">${iconCheck}</span><span class="pt-name">Why it moves that way</span><span class="miss">Missing</span></li>
          </ul>
          <div class="d-hint">
            <quill-mascot size="mini" .idle=${false} expression="surprised"></quill-mascot>
            <p><b>Hint for the missing point</b>Where is there more water: inside the raisin, or outside it?</p>
          </div>
          <p class="sh-say"><quill-mascot size="mini" .idle=${false} expression="heart"></quill-mascot>Both points covered. Well explained!</p>
          <button class="replay" @click=${v.replay} aria-label="Play the answer sheet again">${iconArrowRight} Play again</button>
        </div>
        ${v.stage || ''}
        <a class="guide-link" href="#/guides/answering-descriptive-questions">${iconGuide} How long answers are checked ${iconArrowRight}</a>
      </div>
    </article>`;
}

/** Restart the sheet's animation from the start. */
export function replaySheet(e) {
  const sheet = e.currentTarget.closest('.sheet');
  if (!sheet) return;
  sheet.classList.add('rs');
  void sheet.offsetWidth;
  sheet.classList.remove('rs');
}
