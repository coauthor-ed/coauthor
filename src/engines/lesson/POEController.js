/**
 * POEController - the "small shared service" docs/HighLevelDesign.md section 8
 * describes for the Predict-Observe-Explain cycle, now also the lesson
 * session's ANSWER BOOK (Q-135a): every answer a block records is kept keyed
 * by BLOCK ID, so a later slide can recall it wherever it sits (a detour
 * shifts indices; ids do not move).
 *
 * One instance per LessonEngine/lesson session, passed to each mounted block
 * via the `mountPlugin(..., ctx)` extra-arg mechanism.
 *
 * Two ways to recall:
 *   - explicit: `recall(blockIndex, fromId)` / `answerOf(fromId)` - the block
 *     (or a `{{recall:<blockId>}}` slot in prose) names the block it recalls;
 *   - legacy: `recall(blockIndex)` with no id - the prediction made by the
 *     block immediately before `blockIndex` (what every `poeRole` block
 *     authored so far relies on). Resolved through a blockIndex -> blockId
 *     table, so it behaves exactly as the old single-slot adjacency check.
 *
 * Answers live only for the session (the lesson re-mounts from the start of
 * the spine on resume); the durable log is `calibrationEvents`.
 */
export class POEController {
  constructor() {
    this._byId = new Map();      // blockId -> payload
    this._idAtIndex = new Map(); // blockIndex -> blockId (predictions only)
  }

  /** Called by poe-predict@1 on submit. payload.blockId is the key. */
  recordPrediction(payload) {
    if (!payload) return;
    // A predict block with no authored id still has to be recallable by adjacency.
    const id = payload.blockId != null && payload.blockId !== '' ? payload.blockId
      : (Number.isInteger(payload.blockIndex) ? `#index-${payload.blockIndex}` : null);
    if (id == null) return;
    this.recordAnswer(id, payload);
    if (Number.isInteger(payload.blockIndex)) this._idAtIndex.set(payload.blockIndex, id);
  }

  /** Keep any block's answer by id. `value` is whatever the block wants recalled. */
  recordAnswer(blockId, value) {
    if (blockId == null || blockId === '') return;
    this._byId.set(String(blockId), value);
  }

  /** The answer a block recorded, or null. */
  answerOf(blockId) {
    if (blockId == null) return null;
    return this._byId.get(String(blockId)) ?? null;
  }

  /**
   * Called by a `poeRole`-tagged block on mount. With `fromId`, that block's
   * answer. Without, the prediction made by the block immediately before
   * `blockIndex`, so a stray or older prediction never surfaces elsewhere.
   */
  recall(blockIndex, fromId) {
    if (fromId != null && fromId !== '') return this.answerOf(fromId);
    if (blockIndex == null) return null;
    const id = this._idAtIndex.get(blockIndex - 1);
    return id == null ? null : this.answerOf(id);
  }

  /** The text a `{{recall:id}}` slot shows: the learner's own words, plain text. */
  recallText(blockId) {
    const a = this.answerOf(blockId);
    if (a == null) return null;
    if (typeof a === 'string' || typeof a === 'number') return String(a);
    return a.predictionText || a.text || (a.prediction != null ? String(a.prediction) : null) || (a.value != null ? String(a.value) : null);
  }
}
