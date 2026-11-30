import { html, css } from 'lit';
import { QuestionBase } from '../../../../core/components/QuestionBase.js';
import { scoreFuzzyDescriptive } from './scoring.js';
import { I18N } from '../../../../core/schemaParts.js';
import { btn3dStyles, choiceSurfaceStyles, feedbackAnimStyles } from '../../../../ui/sharedStyles.js';

/**
 * <fuzzy-descriptive-v1> — Free-text descriptive answer question plugin.
 *
 * Extends QuestionBase for shared value/feedback lifecycle.
 * Provides a resizable `<textarea>` and keyword-matching scoring.
 */
export class FuzzyDescriptive extends QuestionBase {
  static styles = [btn3dStyles, feedbackAnimStyles, 
    QuestionBase.styles,
    css`
      textarea {
        width: 100%;
        min-height: 120px;
        padding: 12px;
        font-size: 1rem;
        font-family: inherit;
        border: 2px solid var(--border-color);
        border-radius: var(--radius-xs);
        outline: none;
        resize: vertical;
        transition: border-color 0.2s;
        box-sizing: border-box;
      }
      textarea:focus   { border-color: var(--primary-color); }
      textarea:disabled {
        background: var(--bg-base);
        color: var(--text-muted);
      }
    `,
  ];

  static schema = {
    $id: "fuzzy-descriptive@1",
    type: "object",
    required: ["id", "type", "stem"],
    properties: {
      id: { type: "string" },
      type: { const: "fuzzy-descriptive@1" },
      stem: I18N, // { en: "..." }
      explanation: I18N, // optional model answer / worked solution, shown at the end
      requiredKeywords: { type: "array", items: { type: "string" } },
      minMatchCount: { type: "integer", minimum: 0 },
      allowPartial: { type: "boolean" },
      correctFeedback: { type: "string" },
      incorrectFeedback: { type: "string" },
      partialFeedback: { type: "string" },
      placeholder: { type: "string" },
      // Assignment spec 4.6: when present, marking uses points (scoring.js), not requiredKeywords.
      points: {
        type: "array",
        minItems: 1,
        maxItems: 6,
        items: {
          type: "object",
          required: ["id", "keywords"],
          properties: {
            id: { type: "string" },
            text: I18N, // what a good answer says (shown to the teacher and at the end)
            keywords: { type: "array", minItems: 1, maxItems: 6, items: { type: "string", maxLength: 80 } }
          }
        }
      }
    }
  };

  // Teacher-made questions (assignment spec 4.1, 4.4): data only, read by core/assignment/build.js.
  static editor = {
    v: 1,
    forms: [{
      id: 'long', label: { en: 'Long answer' }, help: { en: 'The student writes in their own words. List the points a good answer must have.' },
      fields: [
        { key: 'stem', widget: 'text', to: 'stem', label: { en: 'Question' }, lines: 3, max: 600, required: true },
        { key: 'points', widget: 'points', to: 'points', label: { en: 'Points a good answer has' }, min: 1, max: 6, each: 80, required: true },
        { key: 'model', widget: 'text', to: 'explanation', label: { en: 'Model answer (shown at the end)' }, lines: 4, max: 600 },
      ],
      fixed: { allowPartial: true }, marks: { default: 'points', max: 6 },
      example: {
        stem: 'Why does a metal spoon feel colder than a wooden one at the same temperature?',
        points: [
          { text: 'Metal conducts heat well', accept: ['conductor', 'conducts heat', 'good conductor'] },
          { text: 'Heat leaves the hand quickly', accept: ['heat leaves', 'takes heat away', 'heat flows from the hand'] },
        ],
        model: 'Metal conducts heat away from the hand faster than wood, so it feels colder.',
      },
    }],
  };

  /** Renders the textarea input control */
  renderInput() {
    return html`
      <textarea
        .value=${this._value}
        @input=${this._onInput}
        ?disabled=${this._isRevealed}
        aria-label="Enter your descriptive answer"
        placeholder=${this._data?.placeholder || 'Type your answer here...'}
      ></textarea>
    `;
  }

  /** Static scoring — keyword matching, pure function, testable without DOM */
  static score(itemData, response) {
    // matched / matchedPoints ride on the result (assignment spec 4.6).
    const { isCorrect, score, feedback, matched, matchedPoints } = scoreFuzzyDescriptive(itemData, response);
    return matchedPoints ? { isCorrect, score, feedback, matched, matchedPoints } : { isCorrect, score, feedback, matched };
  }
}

customElements.define('fuzzy-descriptive-v1', FuzzyDescriptive);
