import { evaluateCondition, resolveVisibleQuestions } from './conditions';
import { computeDerivedVariables, computeDueDate } from './derived';
import { buildLocationIndex, resolveLocationChain } from './locations';
import { evaluateQuantityExpr } from './quantity';
import type {
  GeneratedEntry,
  GenerationCatalog,
  GenerationResult,
  Item,
  Module,
  TripInput,
} from './types';

export const AUTO_CONTAINER_SOURCE = 'Auto-included container';

interface AccumulatorEntry {
  item: Item;
  qty: number;
  sources: string[];
}

function addSource(sources: string[], source: string): void {
  if (!sources.includes(source)) {
    sources.push(source);
  }
}

/**
 * Pure, deterministic list generation engine for Haversack.
 * Evaluates derived variables, question visibility, rules, deduplication,
 * setup-aware location paths, automatic container injection, and task due dates.
 */
export function generateTripEntries(
  trip: TripInput,
  catalog: GenerationCatalog,
): GenerationResult {
  // Pass 1: compute date/member derived vars, then resolve visible questions (which may include `people`).
  const baseDerived = computeDerivedVariables(trip);
  const { visibleQuestionKeys, activeAnswers } = resolveVisibleQuestions(
    catalog.questions,
    trip.answers,
    baseDerived,
  );
  const derived = computeDerivedVariables(trip, activeAnswers);

  const itemsById = new Map<string, Item>();
  for (const item of catalog.items) {
    itemsById.set(item.id, item);
  }

  const modulesById = new Map<string, Module>();
  for (const mod of catalog.modules) {
    modulesById.set(mod.id, mod);
  }

  let ruleSetupId: string | null = null;
  const matchedRuleIds: string[] = [];
  const accumulated = new Map<string, AccumulatorEntry>();

  const recordItem = (item: Item, source: string, qtyExpr: string | null) => {
    const qty = evaluateQuantityExpr(qtyExpr ?? item.qty_expr, activeAnswers, derived);
    const existing = accumulated.get(item.id);
    if (existing) {
      existing.qty = Math.max(existing.qty, qty);
      addSource(existing.sources, source);
    } else {
      accumulated.set(item.id, {
        item,
        qty,
        sources: [source],
      });
    }
  };

  for (const rule of catalog.rules) {
    if (!rule.enabled) continue;
    if (!evaluateCondition(rule.when, activeAnswers, derived)) continue;

    matchedRuleIds.push(rule.id);

    if (rule.set_setup && ruleSetupId === null) {
      ruleSetupId = rule.set_setup;
    }

    if (rule.include_module) {
      const mod = modulesById.get(rule.include_module);
      if (mod) {
        for (const itemId of mod.items) {
          const item = itemsById.get(itemId);
          if (item) {
            recordItem(item, mod.name, rule.qty_override);
          }
        }
      }
    }

    if (rule.include_item) {
      const item = itemsById.get(rule.include_item);
      if (item) {
        const sourceLabel = rule.name?.trim() || 'Rule';
        recordItem(item, sourceLabel, rule.qty_override);
      }
    }
  }

  const setupId = trip.setup_override !== undefined ? trip.setup_override : ruleSetupId;

  // Resolve locations for all pack items and auto-inject any intermediate containers.
  const locationIndex = buildLocationIndex(
    catalog.items,
    catalog.locations,
    catalog.item_locations,
  );

  const resolvedPaths = new Map<string, string[]>();
  const queue = Array.from(accumulated.values()).map((entry) => entry.item);

  while (queue.length > 0) {
    const currentItem = queue.shift()!;
    if (currentItem.kind !== 'pack') {
      resolvedPaths.set(currentItem.id, []);
      continue;
    }

    const chain = resolveLocationChain(currentItem, setupId, locationIndex);
    resolvedPaths.set(currentItem.id, chain.path);

    for (const containerId of chain.containerIds) {
      if (!accumulated.has(containerId)) {
        const containerItem = itemsById.get(containerId);
        if (containerItem) {
          const qty = evaluateQuantityExpr(containerItem.qty_expr, activeAnswers, derived);
          accumulated.set(containerId, {
            item: containerItem,
            qty,
            sources: [AUTO_CONTAINER_SOURCE],
          });
          queue.push(containerItem);
        }
      }
    }
  }

  const entries: GeneratedEntry[] = Array.from(accumulated.values()).map(({ item, qty, sources }) => {
    if (item.kind === 'task') {
      return {
        item: item.id,
        name: item.name,
        kind: 'task',
        qty,
        location_path: [],
        sources,
        assignee: item.default_assignee ?? null,
        due: computeDueDate(trip, item.due_anchor, item.due_offset_days),
      };
    }

    return {
      item: item.id,
      name: item.name,
      kind: 'pack',
      qty,
      location_path: resolvedPaths.get(item.id) ?? [],
      sources,
      assignee: item.default_assignee ?? null,
      due: null,
    };
  });

  return {
    setupId,
    derived,
    visibleQuestionKeys,
    activeAnswers,
    matchedRuleIds,
    entries,
  };
}
