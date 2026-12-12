import { resolveLodgingAttributes, type Lodging, type Transit } from './logistics';
import type { Spot, Visit } from './places';
import type {
  AnswersMap,
  AnswerValue,
  AttributeMatchOp,
  Question,
  QuestionSuggestionRule,
} from './types';

export interface TripItineraryContext {
  lodgings: Lodging[];
  transits: Transit[];
  visits: Visit[];
  spots: Spot[];
}

export interface ItinerarySuggestion {
  questionKey: string;
  suggestedValue: AnswerValue;
  reasons: string[];
}

const FALSY_ATTRIBUTE_VALUES = new Set([
  '',
  'no',
  'false',
  'none',
  '0',
  'n/a',
  'na',
  'unavailable',
  'not available',
]);

/**
 * Evaluates whether a free-text Place/Lodging attribute value represents an available/affirmative trait.
 * Examples: "Yes", "On-site", "In-unit", "Easy launch" → true; "No", "None", "N/A", "" → false.
 */
export function isTruthyAttributeValue(raw: string | null | undefined): boolean {
  const norm = String(raw ?? '').trim().toLowerCase();
  return norm.length > 0 && !FALSY_ATTRIBUTE_VALUES.has(norm);
}

function matchesAttributeValue(value: string, op: AttributeMatchOp, match?: string): boolean {
  if (op === 'truthy') {
    return isTruthyAttributeValue(value);
  }
  const normVal = value.trim().toLowerCase();
  const normMatch = String(match ?? '').trim().toLowerCase();
  if (!normMatch) return false;
  if (op === 'equals') return normVal === normMatch;
  if (op === 'contains') return normVal.includes(normMatch);
  return false;
}

function findAttributeEntry(
  attrs: Record<string, string>,
  targetKey: string,
): { key: string; value: string } | null {
  const normKey = targetKey.trim().toLowerCase();
  if (!normKey) return null;
  for (const [k, v] of Object.entries(attrs)) {
    if (k.trim().toLowerCase() === normKey) {
      return { key: k.trim(), value: String(v ?? '').trim() };
    }
  }
  return null;
}

function evaluateRuleMatches(
  rule: QuestionSuggestionRule,
  activeLodgings: Array<{ lodging: Lodging; attrs: Record<string, string> }>,
  activeVisits: Array<{ visit: Visit; spot: Spot }>,
  activeTransits: Transit[],
): string[] {
  const reasons: string[] = [];

  if (rule.source === 'attribute') {
    if (rule.scope === 'any' || rule.scope === 'lodging') {
      for (const { lodging, attrs } of activeLodgings) {
        const entry = findAttributeEntry(attrs, rule.key);
        if (entry && matchesAttributeValue(entry.value, rule.op, rule.match)) {
          reasons.push(`${lodging.name} (${entry.key}: ${entry.value})`);
        }
      }
    }

    if (rule.scope === 'any' || rule.scope === 'visit') {
      for (const { spot } of activeVisits) {
        const entry = findAttributeEntry(spot.attributes ?? {}, rule.key);
        if (entry && matchesAttributeValue(entry.value, rule.op, rule.match)) {
          reasons.push(`${spot.name} (${entry.key}: ${entry.value})`);
        }
      }
    }
  } else if (rule.source === 'lodging_kind') {
    const targetKind = rule.kind.trim().toLowerCase();
    for (const { lodging } of activeLodgings) {
      if (lodging.kind.toLowerCase() === targetKind) {
        reasons.push(`${lodging.name} (${lodging.kind.replace('_', ' ')})`);
      }
    }
  } else if (rule.source === 'transit_mode') {
    const targetMode = rule.mode.trim().toLowerCase();
    for (const transit of activeTransits) {
      if (transit.mode.toLowerCase() === targetMode) {
        const label = transit.title.trim() || transit.mode.replace('_', ' ');
        reasons.push(`${label} (${transit.mode.replace('_', ' ')})`);
      }
    }
  }

  return Array.from(new Set(reasons));
}

/**
 * Inspects a trip's active Lodgings (inheriting linked Spot attributes), non-skipped Visits,
 * and active Transits to compute provenance-backed suggestions for Order Form questions.
 */
export function computeItinerarySuggestions(
  questions: Question[],
  itinerary: TripItineraryContext,
): ItinerarySuggestion[] {
  const spotsById = new Map<string, Spot>();
  for (const spot of itinerary.spots) {
    spotsById.set(spot.id, spot);
  }

  const activeLodgings = itinerary.lodgings
    .filter((l) => l.status !== 'cancelled')
    .map((lodging) => ({
      lodging,
      attrs: resolveLodgingAttributes(lodging, lodging.spot ? spotsById.get(lodging.spot) : null),
    }));

  const activeVisits = itinerary.visits
    .filter((v) => v.status !== 'skipped')
    .map((visit) => {
      const spot = spotsById.get(visit.spot);
      return spot ? { visit, spot } : null;
    })
    .filter((entry): entry is { visit: Visit; spot: Spot } => entry !== null);

  const activeTransits = itinerary.transits.filter((t) => t.status !== 'cancelled');

  const suggestions: ItinerarySuggestion[] = [];

  for (const question of questions) {
    const rules = question.suggest_from ?? [];
    if (rules.length === 0) continue;
    if (question.type === 'number') continue;

    if (question.type === 'bool') {
      const allReasons: string[] = [];
      let suggestedBool: boolean | null = null;
      for (const rule of rules) {
        const reasons = evaluateRuleMatches(rule, activeLodgings, activeVisits, activeTransits);
        if (reasons.length > 0) {
          if (suggestedBool === null) {
            suggestedBool = typeof rule.suggest === 'boolean' ? rule.suggest : true;
          }
          for (const r of reasons) {
            if (!allReasons.includes(r)) allReasons.push(r);
          }
        }
      }
      if (suggestedBool !== null && allReasons.length > 0) {
        suggestions.push({
          questionKey: question.key,
          suggestedValue: suggestedBool,
          reasons: allReasons,
        });
      }
      continue;
    }

    if (question.type === 'single') {
      const optionSet = new Set((question.options ?? []).map((o) => o.value));
      for (const rule of rules) {
        const val = String(rule.suggest);
        if (optionSet.size > 0 && !optionSet.has(val)) continue;
        const reasons = evaluateRuleMatches(rule, activeLodgings, activeVisits, activeTransits);
        if (reasons.length > 0) {
          suggestions.push({
            questionKey: question.key,
            suggestedValue: val,
            reasons,
          });
          break;
        }
      }
      continue;
    }

    if (question.type === 'multi') {
      const optionSet = new Set((question.options ?? []).map((o) => o.value));
      const matchedValues: string[] = [];
      const allReasons: string[] = [];

      for (const rule of rules) {
        const val = String(rule.suggest);
        if (optionSet.size > 0 && !optionSet.has(val)) continue;
        const reasons = evaluateRuleMatches(rule, activeLodgings, activeVisits, activeTransits);
        if (reasons.length > 0) {
          if (!matchedValues.includes(val)) matchedValues.push(val);
          for (const r of reasons) {
            if (!allReasons.includes(r)) allReasons.push(r);
          }
        }
      }

      if (matchedValues.length > 0) {
        suggestions.push({
          questionKey: question.key,
          suggestedValue: matchedValues,
          reasons: allReasons,
        });
      }
    }
  }

  return suggestions;
}

/**
 * Checks whether a suggestion is already reflected in the user's current Order Form answers.
 */
export function isSuggestionApplied(
  question: Question,
  answers: AnswersMap,
  suggestion: ItinerarySuggestion,
): boolean {
  const current = answers[question.key];
  if (question.type === 'bool') {
    return current === suggestion.suggestedValue;
  }
  if (question.type === 'single') {
    return current === suggestion.suggestedValue;
  }
  if (question.type === 'multi') {
    const curArr = Array.isArray(current) ? current : [];
    const sugArr = Array.isArray(suggestion.suggestedValue) ? suggestion.suggestedValue : [];
    return sugArr.every((v) => curArr.includes(v));
  }
  return true;
}

/**
 * Applies a suggestion to the current answers map. For `multi` questions, unions suggested
 * options into existing selections so manual picks are preserved.
 */
export function applySuggestionToAnswers(
  question: Question,
  answers: AnswersMap,
  suggestion: ItinerarySuggestion,
): AnswersMap {
  if (question.type === 'multi') {
    const curArr = Array.isArray(answers[question.key])
      ? [...(answers[question.key] as string[])]
      : [];
    const sugArr = Array.isArray(suggestion.suggestedValue) ? suggestion.suggestedValue : [];
    for (const v of sugArr) {
      if (!curArr.includes(v)) curArr.push(v);
    }
    return { ...answers, [question.key]: curArr };
  }

  return {
    ...answers,
    [question.key]: suggestion.suggestedValue,
  };
}

/**
 * Formats a concise human-readable summary of a QuestionSuggestionRule for the Questions editor.
 */
export function formatSuggestionRuleSummary(
  rule: QuestionSuggestionRule,
  question?: Pick<Question, 'type' | 'options'>,
): string {
  const targetLabel = (() => {
    if (typeof rule.suggest === 'boolean') return rule.suggest ? 'Yes' : 'No';
    const opt = question?.options?.find((o) => o.value === rule.suggest);
    return opt ? opt.label : String(rule.suggest);
  })();

  if (rule.source === 'attribute') {
    const scopeLabel =
      rule.scope === 'lodging'
        ? 'Lodging'
        : rule.scope === 'visit'
          ? 'Visit'
          : 'Place/Lodging';
    const opLabel =
      rule.op === 'truthy'
        ? 'is available'
        : rule.op === 'equals'
          ? `= "${rule.match ?? ''}"`
          : `contains "${rule.match ?? ''}"`;
    return `${scopeLabel} "${rule.key}" ${opLabel} → ${targetLabel}`;
  }

  if (rule.source === 'lodging_kind') {
    return `Lodging kind = ${rule.kind.replace('_', ' ')} → ${targetLabel}`;
  }

  return `Transit mode = ${rule.mode.replace('_', ' ')} → ${targetLabel}`;
}
