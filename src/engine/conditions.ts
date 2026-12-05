import type {
  AnswersMap,
  AnswerValue,
  Condition,
  DerivedVariables,
  Question,
  QuestionCondition,
  VariableCondition,
} from './types';

function isNullish(value: unknown): value is null | undefined {
  return value === null || value === undefined;
}

function evaluateComparison(
  actual: AnswerValue,
  cond: QuestionCondition | VariableCondition,
): boolean {
  if ('is_true' in cond && cond.is_true) {
    return actual === true;
  }

  if ('is_false' in cond && cond.is_false) {
    return actual === false;
  }

  if ('eq' in cond && cond.eq !== undefined) {
    return actual === cond.eq;
  }

  if ('neq' in cond && cond.neq !== undefined) {
    if (isNullish(actual)) return false;
    return actual !== cond.neq;
  }

  if ('in' in cond && cond.in !== undefined) {
    if (isNullish(actual)) return false;
    if (Array.isArray(actual)) {
      return actual.some((entry) => (cond.in as AnswerValue[]).includes(entry));
    }
    return (cond.in as AnswerValue[]).includes(actual);
  }

  if ('not_in' in cond && cond.not_in !== undefined) {
    if (isNullish(actual)) return false;
    if (Array.isArray(actual)) {
      return actual.every((entry) => !(cond.not_in as AnswerValue[]).includes(entry));
    }
    return !(cond.not_in as AnswerValue[]).includes(actual);
  }

  if ('contains' in cond && cond.contains !== undefined) {
    if (Array.isArray(actual)) {
      return actual.includes(String(cond.contains));
    }
    if (typeof actual === 'string') {
      return actual.includes(String(cond.contains));
    }
    return false;
  }

  if ('gt' in cond && cond.gt !== undefined) {
    return typeof actual === 'number' && actual > cond.gt;
  }

  if ('gte' in cond && cond.gte !== undefined) {
    return typeof actual === 'number' && actual >= cond.gte;
  }

  if ('lt' in cond && cond.lt !== undefined) {
    return typeof actual === 'number' && actual < cond.lt;
  }

  if ('lte' in cond && cond.lte !== undefined) {
    return typeof actual === 'number' && actual <= cond.lte;
  }

  return false;
}

/**
 * Evaluates a Condition AST against active order-form answers and derived variables.
 * A null condition always evaluates to true ("always match").
 */
export function evaluateCondition(
  condition: Condition | null,
  answers: AnswersMap,
  derived: DerivedVariables,
): boolean {
  if (condition === null) return true;

  if ('all' in condition) {
    return condition.all.every((child) => evaluateCondition(child, answers, derived));
  }

  if ('any' in condition) {
    return condition.any.some((child) => evaluateCondition(child, answers, derived));
  }

  if ('not' in condition) {
    return !evaluateCondition(condition.not, answers, derived);
  }

  if ('var' in condition) {
    const actual = derived[condition.var];
    return evaluateComparison(actual, condition);
  }

  if ('q' in condition) {
    const actual = answers[condition.q];
    return evaluateComparison(actual, condition);
  }

  return false;
}

/**
 * Resolves which questions are visible via `show_when` and returns only answers for
 * visible questions (plus any answers for keys not bound to a hidden question).
 * Hidden questions have their answers stripped so they never trigger rules.
 */
export function resolveVisibleQuestions(
  questions: Question[],
  rawAnswers: AnswersMap,
  derived: DerivedVariables,
): { visibleQuestionKeys: string[]; activeAnswers: AnswersMap } {
  const ordered = [...questions].sort((a, b) => a.order - b.order);
  const questionKeySet = new Set(ordered.map((q) => q.key));

  // Start with a fixed-point pass so chained show_when dependencies resolve deterministically.
  let activeAnswers: AnswersMap = {};
  for (const [key, value] of Object.entries(rawAnswers)) {
    if (!questionKeySet.has(key)) {
      activeAnswers[key] = value;
    }
  }

  let visibleKeys: string[] = [];
  const maxPasses = Math.max(1, ordered.length + 1);

  for (let pass = 0; pass < maxPasses; pass++) {
    const nextVisible: string[] = [];
    const nextAnswers: AnswersMap = {};

    for (const [key, value] of Object.entries(rawAnswers)) {
      if (!questionKeySet.has(key)) {
        nextAnswers[key] = value;
      }
    }

    for (const question of ordered) {
      const visible = evaluateCondition(question.show_when, activeAnswers, derived);
      if (visible) {
        nextVisible.push(question.key);
        if (question.key in rawAnswers && rawAnswers[question.key] !== undefined) {
          nextAnswers[question.key] = rawAnswers[question.key];
        } else if (question.default_value !== undefined) {
          nextAnswers[question.key] = question.default_value;
        }
      }
    }

    const sameVisible =
      nextVisible.length === visibleKeys.length &&
      nextVisible.every((k, idx) => k === visibleKeys[idx]);

    visibleKeys = nextVisible;
    activeAnswers = nextAnswers;

    if (sameVisible && pass > 0) {
      break;
    }
  }

  return { visibleQuestionKeys: visibleKeys, activeAnswers };
}
