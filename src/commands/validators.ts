import {
  buildLocationIndex,
  wouldCreateLocationCycle,
  type GenerationCatalog,
  type Item,
  type Location,
  type LocationRef,
} from '@/engine';
import { CommandValidationError, type CatalogCommand } from './types';

export type CatalogSnapshot = Pick<
  GenerationCatalog,
  'items' | 'locations' | 'setups' | 'item_locations' | 'modules' | 'rules'
>;

/**
 * Returns true if setting `locationId.parent = proposedParentId` would create a cycle
 * in the Location tree.
 */
export function wouldCreateLocationTreeCycle(
  locationId: string,
  proposedParentId: string | null,
  locations: Location[],
): boolean {
  if (!proposedParentId) return false;
  if (proposedParentId === locationId) return true;

  const byId = new Map(locations.map((l) => [l.id, l]));
  const visited = new Set<string>([locationId]);
  let current: string | null = proposedParentId;

  while (current) {
    if (visited.has(current)) return true;
    visited.add(current);
    current = byId.get(current)?.parent ?? null;
  }

  return false;
}

function validateContainerTarget(
  target: LocationRef | null,
  itemsById: Map<string, Item>,
  locationsById: Map<string, Location>,
): void {
  if (!target) return;
  if (target.kind === 'location') {
    if (!locationsById.has(target.id)) {
      throw new CommandValidationError('Selected location does not exist.');
    }
    return;
  }

  const container = itemsById.get(target.id);
  if (!container) {
    throw new CommandValidationError('Selected container item does not exist.');
  }
  if (!container.is_container || container.kind !== 'pack') {
    throw new CommandValidationError(`"${container.name}" is not marked as a Container.`);
  }
}

/**
 * Validates a CatalogCommand against the current catalog snapshot before persistence.
 * Throws CommandValidationError with a clear user-facing message on any invariant violation.
 */
export function validateCatalogCommand(
  command: CatalogCommand,
  snapshot: CatalogSnapshot,
): void {
  const itemsById = new Map(snapshot.items.map((i) => [i.id, i]));
  const locationsById = new Map(snapshot.locations.map((l) => [l.id, l]));

  switch (command.type) {
    case 'setup.create': {
      const name = command.payload.name.trim();
      if (!name) throw new CommandValidationError('Setup name is required.');
      const dup = snapshot.setups.find((s) => s.name.toLowerCase() === name.toLowerCase());
      if (dup) throw new CommandValidationError(`A setup named "${name}" already exists.`);
      return;
    }

    case 'setup.update': {
      const name = command.payload.name.trim();
      if (!name) throw new CommandValidationError('Setup name is required.');
      const dup = snapshot.setups.find(
        (s) => s.id !== command.payload.id && s.name.toLowerCase() === name.toLowerCase(),
      );
      if (dup) throw new CommandValidationError(`A setup named "${name}" already exists.`);
      return;
    }

    case 'setup.delete': {
      const usedByRules = snapshot.rules.filter((r) => r.set_setup === command.payload.id);
      if (usedByRules.length > 0) {
        throw new CommandValidationError(
          `Cannot delete setup because ${usedByRules.length} rule(s) reference it.`,
        );
      }
      const usedByOverrides = snapshot.item_locations.filter(
        (il) => il.setup === command.payload.id,
      );
      if (usedByOverrides.length > 0) {
        throw new CommandValidationError(
          `Cannot delete setup because ${usedByOverrides.length} item location override(s) reference it.`,
        );
      }
      return;
    }

    case 'location.create': {
      const name = command.payload.name.trim();
      if (!name) throw new CommandValidationError('Location name is required.');
      if (command.payload.parent && !locationsById.has(command.payload.parent)) {
        throw new CommandValidationError('Selected parent location does not exist.');
      }
      return;
    }

    case 'location.update': {
      const name = command.payload.name.trim();
      if (!name) throw new CommandValidationError('Location name is required.');
      if (
        wouldCreateLocationTreeCycle(
          command.payload.id,
          command.payload.parent,
          snapshot.locations,
        )
      ) {
        throw new CommandValidationError(
          'Cannot move a location inside itself or one of its descendants.',
        );
      }
      return;
    }

    case 'location.delete': {
      const children = snapshot.locations.filter((l) => l.parent === command.payload.id);
      if (children.length > 0) {
        throw new CommandValidationError(
          `Cannot delete location because it has ${children.length} child location(s). Move or delete them first.`,
        );
      }
      const defaultItems = snapshot.items.filter(
        (i) => i.default_location?.kind === 'location' && i.default_location.id === command.payload.id,
      );
      const overrideItems = snapshot.item_locations.filter(
        (il) => il.target.kind === 'location' && il.target.id === command.payload.id,
      );
      const totalRefs = defaultItems.length + overrideItems.length;
      if (totalRefs > 0) {
        throw new CommandValidationError(
          `Cannot delete location because ${totalRefs} item location assignment(s) reference it.`,
        );
      }
      return;
    }

    case 'item.create':
    case 'item.update': {
      const p = command.payload;
      if (!p.name.trim()) {
        throw new CommandValidationError('Item name is required.');
      }
      if (p.kind === 'task' && p.is_container) {
        throw new CommandValidationError('Only packing items can be marked as containers.');
      }
      if (p.kind === 'pack') {
        validateContainerTarget(p.default_location, itemsById, locationsById);

        if (command.type === 'item.update') {
          const itemId = command.payload.id;
          // If unchecking is_container, verify nothing is currently stored inside this container.
          if (!p.is_container) {
            const storedDefault = snapshot.items.filter(
              (i) => i.default_location?.kind === 'item' && i.default_location.id === itemId,
            );
            const storedOverride = snapshot.item_locations.filter(
              (il) => il.target.kind === 'item' && il.target.id === itemId,
            );
            if (storedDefault.length + storedOverride.length > 0) {
              throw new CommandValidationError(
                'Cannot unmark as container while other items are stored inside it.',
              );
            }
          }

          const locIndex = buildLocationIndex(
            snapshot.items,
            snapshot.locations,
            snapshot.item_locations,
          );
          if (
            p.default_location &&
            wouldCreateLocationCycle(itemId, p.default_location, null, locIndex)
          ) {
            throw new CommandValidationError(
              'Cannot place a container inside itself or one of its descendants.',
            );
          }
          if (p.setup_locations) {
            for (const [setupId, target] of Object.entries(p.setup_locations)) {
              validateContainerTarget(target, itemsById, locationsById);
              if (target && wouldCreateLocationCycle(itemId, target, setupId, locIndex)) {
                throw new CommandValidationError(
                  'Cannot place a container inside itself or one of its descendants for this setup.',
                );
              }
            }
          }
        } else if (p.setup_locations) {
          for (const target of Object.values(p.setup_locations)) {
            validateContainerTarget(target, itemsById, locationsById);
          }
        }
      }
      return;
    }

    case 'item.delete': {
      const id = command.payload.id;
      const usedInModules = snapshot.modules.filter((m) => m.items.includes(id));
      if (usedInModules.length > 0) {
        throw new CommandValidationError(
          `Cannot delete item because it belongs to ${usedInModules.length} module(s): ${usedInModules.map((m) => m.name).join(', ')}.`,
        );
      }
      const usedInRules = snapshot.rules.filter((r) => r.include_item === id);
      if (usedInRules.length > 0) {
        throw new CommandValidationError(
          `Cannot delete item because ${usedInRules.length} rule(s) reference it directly.`,
        );
      }
      const storedChildren =
        snapshot.items.filter((i) => i.default_location?.kind === 'item' && i.default_location.id === id)
          .length +
        snapshot.item_locations.filter((il) => il.target.kind === 'item' && il.target.id === id)
          .length;
      if (storedChildren > 0) {
        throw new CommandValidationError(
          `Cannot delete container because ${storedChildren} item assignment(s) are stored inside it.`,
        );
      }
      return;
    }

    case 'itemLocation.set': {
      const { item, setup, target } = command.payload;
      validateContainerTarget(target, itemsById, locationsById);
      if (target) {
        const locIndex = buildLocationIndex(
          snapshot.items,
          snapshot.locations,
          snapshot.item_locations,
        );
        if (wouldCreateLocationCycle(item, target, setup, locIndex)) {
          throw new CommandValidationError(
            'Cannot place a container inside itself or one of its descendants.',
          );
        }
      }
      return;
    }
  }
}
