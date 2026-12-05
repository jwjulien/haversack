import type { Condition, GenerationCatalog, Item, TripEntry } from '@/engine';
import { dispatchCatalogCommand, type CatalogGateway } from './dispatch';
import { CommandValidationError, type CatalogCommand } from './types';
import { validateCatalogCommand, type CatalogSnapshot } from './validators';

export type ChangeSetSource = 'user' | 'post_trip_review' | 'ai_assistant' | 'mcp';
export type ChangeSetStatus = 'proposed' | 'applied' | 'discarded';

export interface ChangeSet {
  id?: string;
  title: string;
  source: ChangeSetSource;
  commands: CatalogCommand[];
  status: ChangeSetStatus;
  created_by?: string | null;
  applied_by?: string | null;
}

export type LateItemDecision =
  | { action: 'ignore' }
  | { action: 'add_to_module'; moduleId: string }
  | { action: 'add_via_rule'; when: Condition | null; ruleName?: string };

export type SkippedItemDecision =
  | { action: 'keep' }
  | { action: 'remove_from_module'; moduleId: string };

function resolveTempId(id: string | null, tempMap: Map<string, string>): string | null {
  if (!id) return id;
  return tempMap.get(id) ?? id;
}

function substituteTempIds(
  command: CatalogCommand,
  tempMap: Map<string, string>,
): CatalogCommand {
  if (tempMap.size === 0) return command;

  switch (command.type) {
    case 'module.addItem':
    case 'module.removeItem':
      return {
        ...command,
        payload: {
          ...command.payload,
          itemId: resolveTempId(command.payload.itemId, tempMap)!,
        },
      };
    case 'rule.create':
      return {
        ...command,
        payload: {
          ...command.payload,
          include_item: resolveTempId(command.payload.include_item, tempMap),
        },
      };
    default:
      return command;
  }
}

function projectCommandIntoSnapshot(
  command: CatalogCommand,
  snapshot: CatalogSnapshot,
  createdId?: string,
): CatalogSnapshot {
  switch (command.type) {
    case 'item.create': {
      const p = command.payload;
      const newItem: Item = {
        id: createdId ?? p.tempId ?? `virtual_item_${snapshot.items.length}`,
        name: p.name.trim(),
        kind: p.kind,
        default_location: p.default_location,
        is_container: p.is_container,
        qty_expr: p.qty_expr,
        notes: p.notes,
        tags: p.tags,
        due_offset_days: p.due_offset_days,
        due_anchor: p.due_anchor,
        default_assignee: p.default_assignee,
      };
      return { ...snapshot, items: [...snapshot.items, newItem] };
    }

    case 'module.addItem': {
      const { moduleId, itemId } = command.payload;
      return {
        ...snapshot,
        modules: snapshot.modules.map((m) =>
          m.id === moduleId && !m.items.includes(itemId)
            ? { ...m, items: [...m.items, itemId] }
            : m,
        ),
      };
    }

    case 'module.removeItem': {
      const { moduleId, itemId } = command.payload;
      return {
        ...snapshot,
        modules: snapshot.modules.map((m) =>
          m.id === moduleId ? { ...m, items: m.items.filter((id) => id !== itemId) } : m,
        ),
      };
    }

    case 'rule.create': {
      const p = command.payload;
      return {
        ...snapshot,
        rules: [
          ...snapshot.rules,
          {
            id: createdId ?? `virtual_rule_${snapshot.rules.length}`,
            name: p.name,
            when: p.when,
            include_module: p.include_module,
            include_item: p.include_item,
            set_setup: p.set_setup,
            qty_override: p.qty_override,
            enabled: p.enabled,
          },
        ],
      };
    }

    default:
      return snapshot;
  }
}

/**
 * Validates every command in a ChangeSet against a projected snapshot before any
 * persistence call runs. Rejects already-applied or discarded ChangeSets.
 */
export function validateChangeSet(changeSet: ChangeSet, snapshot: CatalogSnapshot): void {
  if (changeSet.status !== 'proposed') {
    throw new CommandValidationError(
      `Change set "${changeSet.title}" is already ${changeSet.status} and cannot be applied.`,
    );
  }

  let projected = snapshot;
  for (const command of changeSet.commands) {
    validateCatalogCommand(command, projected);
    projected = projectCommandIntoSnapshot(command, projected);
  }
}

/**
 * Validates and executes all selected commands in a ChangeSet sequentially,
 * resolving temporary item IDs between chained commands.
 */
export async function applyChangeSet(
  changeSet: ChangeSet,
  snapshot: CatalogSnapshot,
  gateway: CatalogGateway,
  selectedIndices?: Set<number>,
): Promise<CatalogCommand[]> {
  const activeCommands = selectedIndices
    ? changeSet.commands.filter((_, idx) => selectedIndices.has(idx))
    : changeSet.commands;

  const filteredChangeSet: ChangeSet = {
    ...changeSet,
    commands: activeCommands,
  };

  validateChangeSet(filteredChangeSet, snapshot);

  const tempMap = new Map<string, string>();
  let liveSnapshot = snapshot;

  for (const rawCommand of activeCommands) {
    const resolved = substituteTempIds(rawCommand, tempMap);
    const result = await dispatchCatalogCommand(resolved, liveSnapshot, gateway);

    let createdId: string | undefined;
    if (resolved.type === 'item.create' && result && typeof result === 'object' && 'id' in result) {
      createdId = String((result as { id: string }).id);
      if (resolved.payload.tempId) {
        tempMap.set(resolved.payload.tempId, createdId);
      }
    }

    liveSnapshot = projectCommandIntoSnapshot(resolved, liveSnapshot, createdId);
  }

  return activeCommands;
}

/**
 * Builds a reviewable list of CatalogCommands from Post-Trip Review decisions.
 * Never mutates the completed trip's own `trip_entries`.
 */
export function buildPostTripReviewCommands(
  entries: TripEntry[],
  lateDecisions: Record<string, LateItemDecision>,
  skippedDecisions: Record<string, SkippedItemDecision>,
  catalog: GenerationCatalog,
): CatalogCommand[] {
  const commands: CatalogCommand[] = [];
  const modulesById = new Map(catalog.modules.map((m) => [m.id, m]));
  let tempCounter = 1;

  for (const entry of entries) {
    if (entry.added_late) {
      const decision = lateDecisions[entry.id];
      if (!decision || decision.action === 'ignore') continue;

      let targetItemId = entry.item;

      if (!targetItemId) {
        const tempId = `$new_item_${tempCounter++}`;
        targetItemId = tempId;
        commands.push({
          type: 'item.create',
          payload: {
            tempId,
            name: entry.name,
            kind: entry.kind,
            default_location: null,
            is_container: false,
            qty_expr: entry.qty > 1 ? String(entry.qty) : null,
            due_offset_days: null,
            due_anchor: null,
            default_assignee: entry.assignee ?? null,
          },
          summary: `Create catalog ${entry.kind} item "${entry.name}"`,
        });
      }

      if (decision.action === 'add_to_module' && decision.moduleId) {
        const modName = modulesById.get(decision.moduleId)?.name ?? decision.moduleId;
        commands.push({
          type: 'module.addItem',
          payload: {
            moduleId: decision.moduleId,
            itemId: targetItemId,
          },
          summary: `Add "${entry.name}" to module "${modName}"`,
        });
      } else if (decision.action === 'add_via_rule') {
        const label = decision.ruleName?.trim() || `Include ${entry.name}`;
        commands.push({
          type: 'rule.create',
          payload: {
            name: label,
            when: decision.when,
            include_module: null,
            include_item: targetItemId,
            set_setup: null,
            qty_override: null,
            enabled: true,
          },
          summary: `Create rule "${label}" for "${entry.name}"`,
        });
      }
    }

    if (entry.state === 'skipped') {
      const decision = skippedDecisions[entry.id];
      if (!decision || decision.action === 'keep') continue;

      if (decision.action === 'remove_from_module' && entry.item && decision.moduleId) {
        const modName = modulesById.get(decision.moduleId)?.name ?? decision.moduleId;
        commands.push({
          type: 'module.removeItem',
          payload: {
            moduleId: decision.moduleId,
            itemId: entry.item,
          },
          summary: `Remove "${entry.name}" from module "${modName}"`,
        });
      }
    }
  }

  return commands;
}
