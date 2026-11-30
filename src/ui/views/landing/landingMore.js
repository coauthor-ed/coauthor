import { html } from 'lit';
import { appUrl } from '../../../core/basePath.js';
import { iconArrowRight, iconGuide, iconNib, iconCompass } from '../../icons/uiIcons.js';
import { DAWN_STARS, sparkle } from './landingArt.js';

/**
 * <landing-view>'s night footer. Template only; the small state it reads
 * (busy, startLearning, orgUrl) lives on the view and comes in as `v`.
 */

// -- the footer: the night again -------------------------------------------------------------

export function footer(v) {
  return html`
    <footer class="foot" data-sec aria-labelledby="lv-foot">
      <div class="foot-sky" aria-hidden="true">
        <svg viewBox="0 0 1440 520" preserveAspectRatio="xMidYMax slice"><path class="stars" d="${DAWN_STARS}"></path>
          <g class="tw"><g transform="translate(240 120)">${sparkle('spk')}</g><g transform="translate(1180 80) scale(1.2)">${sparkle('spk')}</g><g transform="translate(860 200) scale(0.8)">${sparkle('spk')}</g></g>
        </svg>
      </div>
      <div class="wrap foot-main" data-rv>
        <div class="foot-quill rv" aria-hidden="true">
          <quill-mascot class="fq" size="sm" .idle=${false} expression="heart"></quill-mascot>
          <span class="foot-floe"></span>
        </div>
        <div class="foot-copy">
          <h2 id="lv-foot" class="display rv" style="--i:1">See you <span class="key">in the first lesson.</span></h2>
          <div class="actions rv" style="--i:2">
            <button class="cta big" ?disabled=${v.busy} @click=${v.startLearning}>${v.busy ? 'Opening...' : html`Start learning ${iconArrowRight}`}</button>
          </div>
          <p class="foot-note rv" style="--i:3">No set-up needed. You can add your name later.</p>
        </div>
      </div>
      <div class="wrap foot-base">
        <nav aria-label="Other ways in">
          <a href="#/start">${iconCompass} Set up a profile first</a>
          <a href="#/guides?for=student">${iconGuide} Student guides</a>
          <a href=${v.orgUrl}>${iconNib} Parent or teacher?</a>
        </nav>
        <p class="fine">CoAuthor is free and open source under the <a href="${appUrl('LICENSE')}" target="_blank" rel="noopener">MIT licence</a>. Published courses are shared under CC BY-SA 4.0. No ads, no accounts, no tracking.</p>
        <p class="fine">Fonts: Nunito, Fredoka and Dela Gothic One (SIL Open Font License). Where a course shows maps of India, the boundary comes from the Survey of India.</p>
      </div>
    </footer>`;
}
