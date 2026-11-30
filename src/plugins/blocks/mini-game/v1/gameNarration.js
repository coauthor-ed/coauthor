/**
 * mini-game@1 narration helpers (P-014), pure so node tests can pin them.
 * - isBoardFocusCue: a focus cue meant for the board; [[show.card]] and
 *   [[show.options]] stay the pacer's own card cues (NarrationPacer
 *   PROMPT_SHOW_CUE), never parts of a game.
 * - gameCoverSpec: the narrationCover spec for a beat's step id.
 * - gameFocusState: the focus contract state at beat time ms.
 */
import { parseFocusCue, focusAt } from '../../../../core/narration/narrationModel.js';

const CARD_CUE_IDS = new Set(['card', 'options']);

export function isBoardFocusCue(id) {
  const f = parseFocusCue(id);
  return !!f && !(f.ids.length && f.ids.every((i) => CARD_CUE_IDS.has(i)));
}

/** `cover` = the block's narrationCover. Its step id wins, then "prompt";
 *  with no step known yet (the hold comes before the beat's segment), the
 *  only spec there is. Null when none fits. */
export function gameCoverSpec(cover, step) {
  if (!cover || typeof cover !== 'object') return null;
  if (step && cover[step]) return cover[step];
  if (cover.prompt) return cover.prompt;
  const all = Object.values(cover).filter((v) => v && typeof v === 'object' && v.src);
  return !step && all.length === 1 ? all[0] : null;
}

/** { narrated, on, held, tagged } at beat time ms. `played`: the learner has
 *  moved a piece this beat, so the board is theirs and the light is off.
 *  `tagged`: the beat carries board focus cues at all. */
export function gameFocusState(seg, ms, { narrated = false, played = false } = {}) {
  const cues = narrated && !played ? (seg?.cues || []).filter((c) => isBoardFocusCue(c?.id)) : [];
  const f = cues.length ? focusAt(cues, Number.isFinite(ms) ? ms : 0) : { on: [], held: [], rest: false };
  return { narrated: !!narrated, on: f.rest ? ['narr-rest'] : f.on, held: f.held, tagged: cues.length > 0 };
}
