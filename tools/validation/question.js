import { validateAgainstSchema } from '../../src/core/schemaCheck.js';

const DIFFICULTY_LEVELS = ['easy', 'medium', 'hard', 'olympiad'];

/**
 * Enum and array-size checks against a plugin's static schema (`enum`, `minItems`, `maxItems`),
 * recursing like validateAgainstSchema(). Used by the decision-problem@1 branch only, so no
 * existing plugin gains new errors.
 */
function validateEnums(data, schema, path, errors) {
  if (!schema || typeof schema !== 'object' || data === undefined) return;
  if (Array.isArray(schema.enum) && !schema.enum.includes(data)) {
    errors.push(`Invalid value at ${path || '(root)'}: ${JSON.stringify(data)} (must be one of ${schema.enum.join(', ')})`);
  }
  if (schema.type === 'array' && Array.isArray(data)) {
    if (Number.isFinite(schema.minItems) && data.length < schema.minItems) errors.push(`${path} needs at least ${schema.minItems} item(s) (has ${data.length})`);
    if (Number.isFinite(schema.maxItems) && data.length > schema.maxItems) errors.push(`${path} allows at most ${schema.maxItems} item(s) (has ${data.length})`);
    if (schema.items) data.forEach((item, i) => validateEnums(item, schema.items, `${path}[${i}]`, errors));
  }
  if (schema.properties && data && typeof data === 'object' && !Array.isArray(data)) {
    for (const [key, sub] of Object.entries(schema.properties)) validateEnums(data[key], sub, path ? `${path}.${key}` : key, errors);
  }
}

/**
 * decision-problem@1 (P-125): the schema's enums and counts (when the plugin loaded), then the
 * scene-free FAIL / WARN rules of the shared lint core, decisionPath.itemProblems(item). The scene
 * rules (dp-method, dp-outcome, dp-kind, dp-lever) need the scene class: the kit thinking-lint runs those.
 */
async function validateDecisionProblem(questionData, schema, errors, warnings) {
  if (schema) validateEnums(questionData, schema, '', errors);
  try {
    const { itemProblems } = await import(new URL('../../src/core/metacog/decisionPath.js', import.meta.url).href);
    for (const p of itemProblems(questionData)) (p.level === 'FAIL' ? errors : warnings).push(`${p.code}: ${p.msg}`);
  } catch (e) {
    warnings.push(`decision-problem@1: lint core not loaded (${e.message})`);
  }
}

export async function validateQuestion(questionData, registry, curriculum = null) {
  const errors = [];
  const warnings = [];
  // grade is optional: a number (9) or a non-empty string ("UG").
  if (questionData.grade !== undefined && questionData.grade !== null &&
      !((typeof questionData.grade === 'number' && Number.isFinite(questionData.grade)) || (typeof questionData.grade === 'string' && questionData.grade.trim()))) {
    errors.push('Invalid grade: must be a number or a non-empty string');
  }
  if (!questionData.id) errors.push('Missing question id');
  if (!questionData.type) errors.push('Missing question type');

  // Both optional — most questions (lesson-embedded ones especially) will
  // never set them. Only validated when present, same "tag what you use"
  // spirit as chapterId below. Formalizes the informal difficulty
  // convention already seen in real content (questions/bank/*.json) so a
  // question-bank@1 index (tools/validation/questionBank.js) can trust it.
  if (questionData.difficulty !== undefined && !DIFFICULTY_LEVELS.includes(questionData.difficulty)) {
    errors.push(`Invalid difficulty: "${questionData.difficulty}" (must be one of ${DIFFICULTY_LEVELS.join(', ')})`);
  }
  if (questionData.estimatedTimeSec !== undefined &&
      (typeof questionData.estimatedTimeSec !== 'number' || questionData.estimatedTimeSec <= 0)) {
    errors.push('Invalid estimatedTimeSec: must be a positive number of seconds');
  }
  if (questionData.skills !== undefined) {
    const SKILL_RE = /^[a-z][a-z0-9-]*(\.[a-z][a-z0-9-]*)+$/;
    if (!Array.isArray(questionData.skills) || questionData.skills.some((s) => typeof s !== 'string' || !SKILL_RE.test(s))) {
      errors.push('Invalid skills: must be an array of dotted skill IDs (e.g. "mixtures.visibility-limit")');
    }
  }
  // A short `explanation` one-liner isn't enough at this difficulty — a
  // hard/olympiad question needs a real worked solution a student can
  // actually learn from on review (see content-authoring-guide.md's
  // Question Banks section). Machine-enforced rather than left as prose an
  // author can skip under time pressure.
  if ((questionData.difficulty === 'hard' || questionData.difficulty === 'olympiad') && !questionData.explanationSlide) {
    errors.push(`"${questionData.difficulty}" questions require an explanationSlide (a short "explanation" alone is not enough)`);
  }

  // Topic tagging was deliberately removed from the data model — see
  // docs/HighLevelDesign.md. Book/chapter were reinstated as optional tags,
  // so chapterId is only validated when present.
  // Curriculum cross-references are warnings only, and only when ids are present.
  if (curriculum && questionData.subject) {
    const subject = (curriculum.subjects || []).find(s => s.id === questionData.subject);
    if (!subject) warnings.push(`Unknown subject: ${questionData.subject} (not in curriculum.json)`);
    else {
      if (questionData.grade != null && Array.isArray(subject.grades) && !subject.grades.includes(questionData.grade)) {
        warnings.push(`Invalid grade: subject ${questionData.subject} has no grade ${questionData.grade}`);
      }
      if (questionData.chapterId) {
        const chapter = (subject.chapters || []).find(c => c.id === questionData.chapterId);
        if (!chapter) {
          warnings.push(`Unknown chapterId: ${questionData.chapterId} not found in subject ${questionData.subject}`);
        } else if (questionData.grade != null && chapter.grade !== questionData.grade) {
          warnings.push(`Invalid chapterId: ${questionData.chapterId} belongs to grade ${chapter.grade}, not ${questionData.grade}`);
        }
      }
    }
  }

  const entry = registry[questionData.type];
  if (!entry) {
    errors.push(`Unknown question type: ${questionData.type}`);
    return { valid: false, errors, warnings };
  }

  let pluginSchema = null;
  try {
    // In browser, this would use absolute path, in node it might need file://
    // Registry entries are either a bare path string or { path, summaryKeys }.
    const modulePath = typeof entry === 'string' ? entry : entry.path;
    const mod = await import(modulePath);
    // Plugins export their custom-element class under their own name (e.g.
    // `MCQSingle`, `FillBlankQuestion`), not a fixed `QuestionComponent`
    // symbol — find whichever export carries the static `schema`.
    const ComponentClass = mod.QuestionComponent
      || Object.values(mod).find(v => typeof v === 'function' && v.schema);
    if (ComponentClass && ComponentClass.schema) {
      pluginSchema = ComponentClass.schema;
      // Structural validation against plugin schema — recurses into
      // array-of-objects properties too, see validateAgainstSchema() in src/core/schemaCheck.js. Type, enum and size problems are warnings (live content), missing fields errors.
      validateAgainstSchema(questionData, ComponentClass.schema, '', errors, warnings);
    } else {
      console.warn(`Plugin ${questionData.type} missing static schema`);
    }
  } catch (e) {
    errors.push(`Failed to load plugin for type ${questionData.type}: ${e.message}`);
  }

  if (questionData.type === 'decision-problem@1') await validateDecisionProblem(questionData, pluginSchema, errors, warnings);

  return { valid: errors.length === 0, errors, warnings };
}
