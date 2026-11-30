/**
 * Shared pieces of plugin static schemas (assignment spec 4.5). Pure data.
 * I18N is the learner-facing string shape { en, hi? }. The walker in schemaCheck.js
 * also reads { $ref: '#i18n' } as this part.
 */
export function i18nPart(maxLength = 2000) {
  return {
    type: 'object',
    required: ['en'],
    properties: { en: { type: 'string', maxLength }, hi: { type: 'string' } },
    additionalProperties: false,
  };
}

export const I18N = i18nPart();
