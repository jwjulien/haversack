import type { Condition, Question } from './types';

const DERIVED_LABELS: Record<string, string> = {
  duration_days: 'duration_days',
  nights: 'nights',
  people: 'people',
  month: 'month',
  departure_weekday: 'departure_weekday',
};

/**
 * Extracts all question keys referenced anywhere inside a Condition AST.
 */
export function extractReferencedQuestionKeys(condition: Condition | null): Set<string> {
  const keys = new Set<string>();
  if (!condition) return keys;

  const visit = (node: Condition) => {
    if ('all' in node) {
      for (const child of node.all) visit(child);
    } else if ('any' in node) {
      for (const child of node.any) visit(child);
    } else if ('not' in node) {
      visit(node.not);
    } else if ('q' in node) {
      keys.add(node.q);
    }
  };

  visit(condition);
  return keys;
}

function formatValue(val: unknown): string {
  if (Array.isArray(val)) {
    return `[${val.map((v) => formatValue(v)).join(', ')}]`;
  }
  if (typeof val === 'string') return `"${val}"`;
  return String(val);
}

/**
 * Renders a Condition AST as a readable plain-English summary for the Rules list.
 */
export function formatConditionSummary(
  condition: Condition | null,
  questions: Question[] = [],
): string {
  if (!condition) return 'Always';

  const qByKey = new Map(questions.map((q) => [q.key, q]));

  const render = (node: Condition): string => {
    if ('all' in node) {
      if (node.all.length === 0) return 'Always';
      return node.all.map((c) => render(c)).join(' AND ');
    }
    if ('any' in node) {
      if (node.any.length === 0) return 'Never';
      const inner = node.any.map((c) => render(c)).join(' OR ');
      return node.any.length > 1 ? `(${inner})` : inner;
    }
    if ('not' in node) {
      return `NOT (${render(node.not)})`;
    }

    const label =
      'var' in node
        ? (DERIVED_LABELS[node.var] ?? node.var)
        : (qByKey.get(node.q)?.key ?? node.q);

    if ('is_true' in node && node.is_true) return `${label} is true`;
    if ('is_false' in node && node.is_false) return `${label} is false`;
    if ('eq' in node && node.eq !== undefined) return `${label} = ${formatValue(node.eq)}`;
    if ('neq' in node && node.neq !== undefined) return `${label} ≠ ${formatValue(node.neq)}`;
    if ('in' in node && node.in !== undefined) return `${label} in ${formatValue(node.in)}`;
    if ('not_in' in node && node.not_in !== undefined) {
      return `${label} not in ${formatValue(node.not_in)}`;
    }
    if ('contains' in node && node.contains !== undefined) {
      return `${label} contains ${formatValue(node.contains)}`;
    }
    if ('gt' in node && node.gt !== undefined) return `${label} > ${node.gt}`;
    if ('gte' in node && node.gte !== undefined) return `${label} ≥ ${node.gte}`;
    if ('lt' in node && node.lt !== undefined) return `${label} < ${node.lt}`;
    if ('lte' in node && node.lte !== undefined) return `${label} ≤ ${node.lte}`;

    return label;
  };

  return render(condition);
}
