import type { Condition, GenerationCatalog, Item, TripEntry } from '@/engine';
import { dispatchCatalogCommand, type CatalogGateway } from './dispatch';
import { CommandValidationError, type CatalogCommand } from './types';
import { validateCatalogCommand, type CatalogSnapshot } from './validators';

export type ChangeSetSource =
  | 'user'
  | 'post_trip_review'
  | 'ai_assistant'
  | 'document_intake'
  | 'mcp';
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
    case 'spot.create':
      return {
        ...command,
        payload: {
          ...command.payload,
          destination: resolveTempId(command.payload.destination, tempMap)!,
        },
      };
    case 'trip.create':
      return {
        ...command,
        payload: {
          ...command.payload,
          destinations: command.payload.destinations?.map(
            (id) => resolveTempId(id, tempMap)!,
          ),
        },
      };
    case 'lodging.create':
      return {
        ...command,
        payload: {
          ...command.payload,
          trip: resolveTempId(command.payload.trip, tempMap)!,
          spot: resolveTempId(command.payload.spot ?? null, tempMap),
          destination: resolveTempId(command.payload.destination ?? null, tempMap),
        },
      };
    case 'transit.create':
      return {
        ...command,
        payload: {
          ...command.payload,
          trip: resolveTempId(command.payload.trip, tempMap)!,
          from_lodging: resolveTempId(command.payload.from_lodging ?? null, tempMap),
          to_lodging: resolveTempId(command.payload.to_lodging ?? null, tempMap),
        },
      };
    case 'tripDocument.update':
      return {
        ...command,
        payload: {
          ...command.payload,
          trip: command.payload.trip
            ? resolveTempId(command.payload.trip, tempMap)!
            : undefined,
          lodgings: command.payload.lodgings?.map((id) => resolveTempId(id, tempMap)!),
          transits: command.payload.transits?.map((id) => resolveTempId(id, tempMap)!),
          visits: command.payload.visits?.map((id) => resolveTempId(id, tempMap)!),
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

    case 'destination.create': {
      const p = command.payload;
      const existing = snapshot.destinations ?? [];
      return {
        ...snapshot,
        destinations: [
          ...existing,
          {
            id: createdId ?? p.tempId ?? `virtual_dest_${existing.length}`,
            name: p.name.trim(),
            latitude: p.latitude ?? null,
            longitude: p.longitude ?? null,
            notes: p.notes?.trim() ?? '',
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
  const rollbacks: Array<() => Promise<void>> = [];

    for (let i = 0; i < activeCommands.length; i++) {
      const rawCommand = activeCommands[i];
      const resolved = substituteTempIds(rawCommand, tempMap);

          // Capture pre-mutation state for reversible module updates
          const prevModule =
            resolved.type === 'module.addItem' || resolved.type === 'module.removeItem'
              ? liveSnapshot.modules.find((m) => m.id === resolved.payload.moduleId)
              : resolved.type === 'module.update'
                ? liveSnapshot.modules.find((m) => m.id === resolved.payload.id)
                : undefined;

          try {
            const result = await dispatchCatalogCommand(resolved, liveSnapshot, gateway);

            const createdId =
              result && typeof result === 'object' && 'id' in result
                ? String((result as { id: string }).id)
                : undefined;

            if (createdId) {
              if (
                (resolved.type === 'item.create' ||
                  resolved.type === 'destination.create' ||
                  resolved.type === 'spot.create' ||
                  resolved.type === 'trip.create' ||
                  resolved.type === 'lodging.create' ||
                  resolved.type === 'transit.create') &&
                resolved.payload.tempId
              ) {
                tempMap.set(resolved.payload.tempId, createdId);
              }

              switch (resolved.type) {
                case 'item.create':
                  rollbacks.push(() => gateway.deleteItem(createdId));
                  break;
                case 'module.create':
                  rollbacks.push(() => gateway.deleteModule(createdId));
                  break;
                case 'rule.create':
                  rollbacks.push(() => gateway.deleteRule(createdId));
                  break;
                case 'question.create':
                  rollbacks.push(() => gateway.deleteQuestion(createdId));
                  break;
                case 'location.create':
                  rollbacks.push(() => gateway.deleteLocation(createdId));
                  break;
                case 'setup.create':
                  rollbacks.push(() => gateway.deleteSetup(createdId));
                  break;
                case 'destination.create':
                  if (gateway.deleteDestination) {
                    rollbacks.push(() => gateway.deleteDestination!(createdId));
                  }
                  break;
                case 'spot.create':
                  if (gateway.deleteSpot) {
                    rollbacks.push(() => gateway.deleteSpot!(createdId));
                  }
                  break;
                case 'trip.create':
                  if (gateway.deleteTrip) {
                    rollbacks.push(() => gateway.deleteTrip!(createdId));
                  }
                  break;
                case 'lodging.create':
                  if (gateway.deleteLodging) {
                    rollbacks.push(() => gateway.deleteLodging!(createdId));
                  }
                  break;
                case 'transit.create':
                  if (gateway.deleteTransit) {
                    rollbacks.push(() => gateway.deleteTransit!(createdId));
                  }
                  break;
              }
            }

            if (prevModule) {
              const snapshotMod = { ...prevModule, items: [...prevModule.items] };
              rollbacks.push(async () => {
                await gateway.updateModule({
                  id: snapshotMod.id,
                  name: snapshotMod.name,
                  description: snapshotMod.description,
                  items: snapshotMod.items,
                });
              });
            }

            liveSnapshot = projectCommandIntoSnapshot(resolved, liveSnapshot, createdId);
          } catch (err) {
            // Roll back any earlier commands in reverse order so Change Set apply is all-or-nothing
            for (let r = rollbacks.length - 1; r >= 0; r--) {
              try {
                await rollbacks[r]();
              } catch {
                // Best-effort rollback; preserve original error
              }
            }
            throw err;
          }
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

      export interface ChangeSetDryRunResult {
        valid: boolean;
        /** Top-level error (e.g. ChangeSet is already applied/discarded or empty). */
        bundleError: string | null;
        /** Validation error messages keyed by original command index in `changeSet.commands`. */
        commandErrors: Map<number, string>;
      }

      /**
       * Dry-run validates every selected command in a ChangeSet against a projected snapshot
       * without mutating anything, returning per-command errors for review UIs.
       */
      export function dryRunValidateChangeSet(
        changeSet: ChangeSet,
        snapshot: CatalogSnapshot,
        selectedIndices?: Set<number>,
      ): ChangeSetDryRunResult {
        const commandErrors = new Map<number, string>();

        if (changeSet.status !== 'proposed') {
          return {
            valid: false,
            bundleError: `Change set "${changeSet.title}" is already ${changeSet.status} and cannot be applied.`,
            commandErrors,
          };
        }

        let selectedCount = 0;
        let projected = snapshot;

        for (let i = 0; i < changeSet.commands.length; i++) {
          if (selectedIndices && !selectedIndices.has(i)) continue;
          selectedCount++;
          const cmd = changeSet.commands[i];
          try {
            validateCatalogCommand(cmd, projected);
            projected = projectCommandIntoSnapshot(cmd, projected);
          } catch (err) {
            commandErrors.set(i, err instanceof Error ? err.message : String(err));
          }
        }

        if (selectedCount === 0) {
          return {
            valid: false,
            bundleError: 'Select at least one command to apply.',
            commandErrors,
          };
        }

        return {
          valid: commandErrors.size === 0,
          bundleError: null,
          commandErrors,
        };
      }

      export function describeChangeSetSource(source: ChangeSetSource): string {
        switch (source) {
          case 'ai_assistant':
            return 'AI Assistant';
          case 'document_intake':
            return 'Document Intake';
          case 'mcp':
            return 'MCP';
          case 'post_trip_review':
            return 'Post-Trip Review';
          case 'user':
            return 'User';
        }
      }

      export function describeCommandType(type: CatalogCommand['type']): string {
        switch (type) {
          case 'setup.create':
            return 'Create Setup';
          case 'setup.update':
            return 'Update Setup';
          case 'setup.delete':
            return 'Delete Setup';
          case 'location.create':
            return 'Create Location';
          case 'location.update':
            return 'Update Location';
          case 'location.delete':
            return 'Delete Location';
          case 'item.create':
            return 'Create Item';
          case 'item.update':
            return 'Update Item';
          case 'item.delete':
            return 'Delete Item';
          case 'itemLocation.set':
            return 'Set Item Location';
          case 'module.create':
            return 'Create Module';
          case 'module.update':
            return 'Update Module';
          case 'module.delete':
            return 'Delete Module';
          case 'module.addItem':
            return 'Add to Module';
          case 'module.removeItem':
            return 'Remove from Module';
          case 'question.create':
            return 'Create Question';
          case 'question.update':
            return 'Update Question';
          case 'question.delete':
            return 'Delete Question';
          case 'rule.create':
            return 'Create Rule';
          case 'rule.update':
            return 'Update Rule';
          case 'rule.delete':
            return 'Delete Rule';
          case 'destination.create':
            return 'Create Destination';
          case 'spot.create':
            return 'Create Spot';
          case 'trip.create':
            return 'Create Trip';
          case 'lodging.create':
            return 'Create Lodging';
          case 'lodging.update':
            return 'Update Lodging';
          case 'transit.create':
            return 'Create Transit';
          case 'transit.update':
            return 'Update Transit';
          case 'tripDocument.update':
            return 'Link Document';
        }
      }

      /**
       * Produces human-readable detail lines for a Command so reviewers can inspect
       * exact parameters before applying a Change Set.
       */
      export function formatCommandDetails(
        command: CatalogCommand,
        snapshot: CatalogSnapshot,
      ): string[] {
        const itemById = new Map(snapshot.items.map((i) => [i.id, i.name]));
        const modById = new Map(snapshot.modules.map((m) => [m.id, m.name]));
        const setupById = new Map(snapshot.setups.map((s) => [s.id, s.name]));
        const destById = new Map((snapshot.destinations ?? []).map((d) => [d.id, d.name]));

        switch (command.type) {
          case 'item.create':
          case 'item.update': {
            const p = command.payload;
            const lines = [`Name: ${p.name}`, `Kind: ${p.kind}`];
            if (p.qty_expr) lines.push(`Quantity: ${p.qty_expr}`);
            if (p.is_container) lines.push('Container: yes');
            if (p.tags && p.tags.length > 0) lines.push(`Tags: ${p.tags.join(', ')}`);
            if (p.notes) lines.push(`Notes: ${p.notes}`);
            return lines;
          }
          case 'module.addItem':
          case 'module.removeItem': {
            const modName = modById.get(command.payload.moduleId) ?? command.payload.moduleId;
            const itemName = itemById.get(command.payload.itemId) ?? command.payload.itemId;
            return [`Module: ${modName}`, `Item: ${itemName}`];
          }
          case 'module.create':
          case 'module.update': {
            const p = command.payload;
            const lines = [`Module: ${p.name}`];
            if (p.description) lines.push(`Description: ${p.description}`);
            if (p.items && p.items.length > 0) {
              const names = p.items.map((id) => itemById.get(id) ?? id);
              lines.push(`Items (${names.length}): ${names.join(', ')}`);
            }
            return lines;
          }
          case 'rule.create':
          case 'rule.update': {
            const p = command.payload;
            const lines: string[] = [];
            if (p.name) lines.push(`Rule: ${p.name}`);
            if (p.include_module) {
              lines.push(`Include module: ${modById.get(p.include_module) ?? p.include_module}`);
            }
            if (p.include_item) {
              lines.push(`Include item: ${itemById.get(p.include_item) ?? p.include_item}`);
            }
            if (p.set_setup) {
              lines.push(`Set setup: ${setupById.get(p.set_setup) ?? p.set_setup}`);
            }
            if (p.qty_override) lines.push(`Qty override: ${p.qty_override}`);
            if (p.when) lines.push(`Condition: ${JSON.stringify(p.when)}`);
            else lines.push('Condition: always');
            return lines;
          }
          case 'question.create':
          case 'question.update': {
            const p = command.payload;
            const lines = [`Key: ${p.key}`, `Label: ${p.label}`, `Type: ${p.type}`];
            if (p.options && p.options.length > 0) {
              lines.push(`Options: ${p.options.map((o) => o.label).join(', ')}`);
            }
            return lines;
          }
          case 'destination.create': {
            const p = command.payload;
            const lines = [`Name: ${p.name}`];
            if (p.latitude !== undefined && p.latitude !== null && p.longitude !== undefined && p.longitude !== null) {
              lines.push(`Coordinates: ${p.latitude}, ${p.longitude}`);
            }
            if (p.notes) lines.push(`Notes: ${p.notes}`);
            return lines;
          }
          case 'spot.create': {
            const p = command.payload;
            const destName = destById.get(p.destination) ?? p.destination;
            const lines = [`Name: ${p.name}`, `Destination: ${destName}`, `Category: ${p.category}`];
            if (p.stance) lines.push(`Stance: ${p.stance}`);
            if (p.address) lines.push(`Address: ${p.address}`);
            if (p.url) lines.push(`URL: ${p.url}`);
            if (p.estimated_cost !== undefined && p.estimated_cost !== null) {
              lines.push(`Est. cost: ${p.estimated_cost_currency ?? 'USD'} ${p.estimated_cost}`);
            }
            if (p.notes) lines.push(`Notes: ${p.notes}`);
            return lines;
          }
          case 'trip.create': {
            const p = command.payload;
            const lines = [`Name: ${p.name}`];
            if (p.start || p.end) {
              lines.push(`Dates: ${p.start ?? 'TBD'} → ${p.end ?? 'TBD'}`);
            }
            if (p.destinations && p.destinations.length > 0) {
              const names = p.destinations.map((id) => destById.get(id) ?? id);
              lines.push(`Destinations: ${names.join(', ')}`);
            }
            if (p.setup) lines.push(`Setup: ${setupById.get(p.setup) ?? p.setup}`);
            if (p.answers && Object.keys(p.answers).length > 0) {
              lines.push(`Answers: ${JSON.stringify(p.answers)}`);
            }
            lines.push(`Generate packing & punch lists: ${p.generate_list === false ? 'no' : 'yes'}`);
            if (p.notes) lines.push(`Notes: ${p.notes}`);
            return lines;
          }
          case 'lodging.create': {
            const p = command.payload;
            const lines = [
              `Name: ${p.name}`,
              `Kind: ${p.kind}`,
              `Dates: ${p.check_in} → ${p.check_out}`,
            ];
            if (p.status) lines.push(`Status: ${p.status}`);
            if (p.check_in_time || p.check_out_time) {
              lines.push(`Times: in ${p.check_in_time ?? '—'} / out ${p.check_out_time ?? '—'}`);
            }
            if (p.confirmation_number) lines.push(`Confirmation #: ${p.confirmation_number}`);
            if (p.address) lines.push(`Address: ${p.address}`);
            if (p.estimated_cost !== undefined && p.estimated_cost !== null) {
              lines.push(`Est. cost: ${p.currency ?? 'USD'} ${p.estimated_cost}`);
            }
            if (p.notes) lines.push(`Notes: ${p.notes}`);
            return lines;
          }
          case 'lodging.update': {
            const p = command.payload;
            const lines: string[] = [];
            if (p.name) lines.push(`Name: ${p.name}`);
            if (p.status) lines.push(`Status: ${p.status}`);
            if (p.check_in || p.check_out) {
              lines.push(`Dates: ${p.check_in ?? '(unchanged)'} → ${p.check_out ?? '(unchanged)'}`);
            }
            if (p.check_in_time || p.check_out_time) {
              lines.push(`Times: in ${p.check_in_time ?? '—'} / out ${p.check_out_time ?? '—'}`);
            }
            if (p.confirmation_number) lines.push(`Confirmation #: ${p.confirmation_number}`);
            if (p.address) lines.push(`Address: ${p.address}`);
            if (p.estimated_cost !== undefined && p.estimated_cost !== null) {
              lines.push(`Est. cost: ${p.currency ?? 'USD'} ${p.estimated_cost}`);
            }
            if (p.notes) lines.push(`Notes: ${p.notes}`);
            return lines.length > 0 ? lines : [`Update lodging ${p.id}`];
          }
          case 'transit.create': {
            const p = command.payload;
            const lines = [`Title: ${p.title}`, `Mode: ${p.mode}`];
            if (p.status) lines.push(`Status: ${p.status}`);
            if (p.departure_date || p.arrival_date) {
              lines.push(
                `Dates: ${p.departure_date ?? 'TBD'}${p.departure_time ? ` ${p.departure_time}` : ''} → ${p.arrival_date ?? p.departure_date ?? 'TBD'}${p.arrival_time ? ` ${p.arrival_time}` : ''}`,
              );
            }
            if (p.origin_name || p.destination_name) {
              lines.push(`Route: ${p.origin_name ?? '—'} → ${p.destination_name ?? '—'}`);
            }
            if (p.carrier) lines.push(`Carrier: ${p.carrier}`);
            if (p.reference_number) lines.push(`Reference #: ${p.reference_number}`);
            if (p.estimated_cost !== undefined && p.estimated_cost !== null) {
              lines.push(`Est. cost: ${p.currency ?? 'USD'} ${p.estimated_cost}`);
            }
            if (p.notes) lines.push(`Notes: ${p.notes}`);
            return lines;
          }
          case 'transit.update': {
            const p = command.payload;
            const lines: string[] = [];
            if (p.title) lines.push(`Title: ${p.title}`);
            if (p.status) lines.push(`Status: ${p.status}`);
            if (p.departure_date || p.departure_time) {
              lines.push(`Departure: ${p.departure_date ?? ''} ${p.departure_time ?? ''}`.trim());
            }
            if (p.arrival_date || p.arrival_time) {
              lines.push(`Arrival: ${p.arrival_date ?? ''} ${p.arrival_time ?? ''}`.trim());
            }
            if (p.carrier) lines.push(`Carrier: ${p.carrier}`);
            if (p.reference_number) lines.push(`Reference #: ${p.reference_number}`);
            if (p.estimated_cost !== undefined && p.estimated_cost !== null) {
              lines.push(`Est. cost: ${p.currency ?? 'USD'} ${p.estimated_cost}`);
            }
            if (p.notes) lines.push(`Notes: ${p.notes}`);
            return lines.length > 0 ? lines : [`Update transit ${p.id}`];
          }
          case 'tripDocument.update': {
            const p = command.payload;
            const lines: string[] = [];
            if (p.title) lines.push(`Title: ${p.title}`);
            if (p.category) lines.push(`Category: ${p.category}`);
            if (p.confirmation_code) lines.push(`Confirmation #: ${p.confirmation_code}`);
            if (p.lodgings && p.lodgings.length > 0) {
              lines.push(`Linked lodgings: ${p.lodgings.length}`);
            }
            if (p.transits && p.transits.length > 0) {
              lines.push(`Linked transits: ${p.transits.length}`);
            }
            if (p.visits && p.visits.length > 0) {
              lines.push(`Linked visits: ${p.visits.length}`);
            }
            return lines.length > 0 ? lines : [`Update document ${p.id}`];
          }
          default:
            return [JSON.stringify(command.payload)];
        }
      }
