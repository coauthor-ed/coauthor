import { I18N } from './schemaParts.js';

/**
 * Recursively checks `data` against a plugin's static schema, descending
 * into array-of-objects properties (e.g. match-categorize@1's
 * `chips[].correctCategoryId`, statement-judgment@1's `statements[].isTrue`)
 * instead of only the top-level `required` list. A real bank shipped 8
 * questions using the wrong nested field names (`categoryId`/`isCorrect`
 * instead of `correctCategoryId`/`isTrue`) that a top-level-only check can't
 * see, and which silently scored every attempt as 0 regardless of what the
 * student answered.
 *
 * Moved here from tools/validation/question.js (the runtime does not ship tools/).
 * Checks: required, type, enum, minimum/maximum, minItems/maxItems, maxLength, $ref '#i18n'.
 * Missing `required` fields always go to `errors`. The newer shape checks (type, enum,
 * sizes, maxLength) go to `softErrors` when given (so live content only warns), else to `errors`.
 */
const TYPE_OK = {
  object: (v) => v !== null && typeof v === 'object' && !Array.isArray(v),
  array: Array.isArray,
  string: (v) => typeof v === 'string',
  number: (v) => typeof v === 'number' && Number.isFinite(v),
  integer: (v) => Number.isInteger(v),
  boolean: (v) => typeof v === 'boolean',
};

export function validateAgainstSchema(data, schema, path, errors, softErrors) {
  if (schema && schema.$ref === '#i18n') schema = I18N;
  if (!schema || typeof schema !== 'object') return;
  const soft = softErrors || errors;
  const here = path || '(root)';
  // A primitive where an object is expected is a type problem (soft), not a pile of missing fields.
  const primitive = data !== null && data !== undefined && typeof data !== 'object';
  for (const req of primitive ? [] : (schema.required || [])) {
    if (data == null || data[req] === undefined) {
      errors.push(`Missing required field from schema: ${path ? `${path}.${req}` : req}`);
    }
  }
  if (typeof schema.type === 'string' && TYPE_OK[schema.type] && data !== undefined && !TYPE_OK[schema.type](data)) {
    soft.push(`Wrong type at ${here}: expected ${schema.type}`);
    return;
  }
  if (Array.isArray(schema.enum) && data !== undefined && !schema.enum.includes(data)) {
    soft.push(`Invalid value at ${here}: ${JSON.stringify(data)} (must be one of ${schema.enum.join(', ')})`);
  }
  if (typeof data === 'string' && Number.isFinite(schema.maxLength) && data.length > schema.maxLength) {
    soft.push(`${here} is too long (${data.length} > ${schema.maxLength})`);
  }
  if (typeof data === 'number' && Number.isFinite(schema.minimum) && data < schema.minimum) soft.push(`${here} must be at least ${schema.minimum}`);
  if (typeof data === 'number' && Number.isFinite(schema.maximum) && data > schema.maximum) soft.push(`${here} must be at most ${schema.maximum}`);
  if (Array.isArray(data)) {
    if (Number.isFinite(schema.minItems) && data.length < schema.minItems) soft.push(`${here} needs at least ${schema.minItems} item(s) (has ${data.length})`);
    if (Number.isFinite(schema.maxItems) && data.length > schema.maxItems) soft.push(`${here} allows at most ${schema.maxItems} item(s) (has ${data.length})`);
  }
  if (schema.properties && data && typeof data === 'object') {
    for (const [key, subSchema] of Object.entries(schema.properties)) {
      if (data[key] !== undefined) {
        validateAgainstSchema(data[key], subSchema, path ? `${path}.${key}` : key, errors, softErrors);
      }
    }
  }
  if (schema.type === 'array' && schema.items && Array.isArray(data)) {
    data.forEach((item, i) => validateAgainstSchema(item, schema.items, `${path}[${i}]`, errors, softErrors));
  }
}

/** Pure check for the assignment builder: all problems are errors. -> string[] */
export function schemaCheck(data, schema) {
  const errors = [];
  validateAgainstSchema(data, schema, '', errors);
  return errors;
}
