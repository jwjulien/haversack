import {
  buildLocationIndex,
  DOCUMENT_CATEGORIES,
  extractReferencedQuestionKeys,
  parseIsoDateUtc,
  validateCoordinates,
  wouldCreateLocationCycle,
  type Destination,
  type GenerationCatalog,
  type Item,
  type Location,
  type LocationRef,
  type LodgingKind,
  type LodgingStatus,
  type TransitMode,
  type TransitStatus,
} from '@/engine';
import { CommandValidationError, type CatalogCommand } from './types';

const VALID_LODGING_KINDS: readonly LodgingKind[] = [
  'hotel',
  'campground',
  'rental',
  'resort',
  'hostel',
  'friends_family',
  'other',
];
const VALID_LODGING_STATUSES: readonly LodgingStatus[] = [
  'planned',
  'booked',
  'stayed',
  'cancelled',
];
const VALID_TRANSIT_MODES: readonly TransitMode[] = [
  'drive',
  'flight',
  'ferry',
  'train',
  'bus',
  'rental_car',
  'shuttle',
  'parking',
  'other',
];
const VALID_TRANSIT_STATUSES: readonly TransitStatus[] = [
  'planned',
  'booked',
  'completed',
  'cancelled',
];

export type CatalogSnapshot = GenerationCatalog & {
  destinations?: Destination[];
};

const QUESTION_KEY_RE = /^[a-z][a-z0-9_]*$/;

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

    case 'module.create': {
      const name = command.payload.name.trim();
      if (!name) throw new CommandValidationError('Module name is required.');
      const dup = snapshot.modules.find((m) => m.name.toLowerCase() === name.toLowerCase());
      if (dup) throw new CommandValidationError(`A module named "${name}" already exists.`);
      return;
    }

    case 'module.update': {
      const name = command.payload.name.trim();
      if (!name) throw new CommandValidationError('Module name is required.');
      const dup = snapshot.modules.find(
        (m) => m.id !== command.payload.id && m.name.toLowerCase() === name.toLowerCase(),
      );
      if (dup) throw new CommandValidationError(`A module named "${name}" already exists.`);
      return;
    }

    case 'module.delete': {
      const usedByRules = snapshot.rules.filter((r) => r.include_module === command.payload.id);
      if (usedByRules.length > 0) {
        throw new CommandValidationError(
          `Cannot delete module because ${usedByRules.length} rule(s) reference it.`,
        );
      }
      return;
    }

    case 'module.addItem':
    case 'module.removeItem': {
      const mod = snapshot.modules.find((m) => m.id === command.payload.moduleId);
      if (!mod) throw new CommandValidationError('Module does not exist.');
      if (command.type === 'module.addItem' && !itemsById.has(command.payload.itemId)) {
        throw new CommandValidationError('Selected item does not exist.');
      }
      return;
    }

    case 'question.create':
    case 'question.update': {
      const p = command.payload;
      const key = p.key.trim();
      if (!key || !QUESTION_KEY_RE.test(key)) {
        throw new CommandValidationError(
          'Question key must start with a lowercase letter and use only lowercase letters, numbers, and underscores.',
        );
      }
      if (!p.label.trim()) {
        throw new CommandValidationError('Question label is required.');
      }
      const dup = snapshot.questions.find(
        (q) => q.key === key && (command.type === 'question.create' || q.id !== command.payload.id),
      );
      if (dup) {
        throw new CommandValidationError(`A question with key "${key}" already exists.`);
      }
      if ((p.type === 'single' || p.type === 'multi') && (!p.options || p.options.length === 0)) {
        throw new CommandValidationError(
          'Single-choice and multi-choice questions require at least one option.',
        );
      }
      if (p.suggest_from && p.suggest_from.length > 0) {
        if (p.type === 'number') {
          throw new CommandValidationError(
            'Itinerary auto-suggestions are supported for boolean, single-choice, and multi-choice questions only.',
          );
        }
        const optionValues = new Set((p.options ?? []).map((o) => o.value));
        for (const rule of p.suggest_from) {
          if (rule.source === 'attribute') {
            if (!rule.key.trim()) {
              throw new CommandValidationError(
                'Attribute auto-suggestion rules require an attribute key.',
              );
            }
            if ((rule.op === 'equals' || rule.op === 'contains') && !rule.match?.trim()) {
              throw new CommandValidationError(
                `Attribute auto-suggestion rule for "${rule.key}" requires a match value.`,
              );
            }
          } else if (rule.source === 'lodging_kind' && !rule.kind.trim()) {
            throw new CommandValidationError('Lodging kind auto-suggestion requires a lodging kind.');
          } else if (rule.source === 'transit_mode' && !rule.mode.trim()) {
            throw new CommandValidationError('Transit mode auto-suggestion requires a transit mode.');
          } else if (rule.source === 'climate') {
            if (
              rule.metric !== 'expected_low_f' &&
              rule.metric !== 'expected_high_f' &&
              rule.metric !== 'rain_chance_pct'
            ) {
              throw new CommandValidationError('Climate auto-suggestion requires a valid metric.');
            }
            if (
              rule.op !== 'lt' &&
              rule.op !== 'lte' &&
              rule.op !== 'gt' &&
              rule.op !== 'gte'
            ) {
              throw new CommandValidationError('Climate auto-suggestion requires a valid comparison operator.');
            }
            if (typeof rule.threshold !== 'number' || !Number.isFinite(rule.threshold)) {
              throw new CommandValidationError('Climate auto-suggestion requires a numeric threshold.');
            }
          }
          if (p.type === 'single' || p.type === 'multi') {
            if (typeof rule.suggest !== 'string' || !optionValues.has(rule.suggest)) {
              throw new CommandValidationError(
                `Auto-suggestion target "${String(rule.suggest)}" must match one of the question's options.`,
              );
            }
          }
        }
      }
      if (command.type === 'question.update') {
        const existing = snapshot.questions.find((q) => q.id === command.payload.id);
        if (existing && existing.key !== key) {
          const refsInRules = snapshot.rules.filter((r) =>
            extractReferencedQuestionKeys(r.when).has(existing.key),
          );
          const refsInQuestions = snapshot.questions.filter(
            (q) =>
              q.id !== existing.id && extractReferencedQuestionKeys(q.show_when).has(existing.key),
          );
          if (refsInRules.length + refsInQuestions.length > 0) {
            throw new CommandValidationError(
              `Cannot rename key "${existing.key}" while ${refsInRules.length} rule(s) and ${refsInQuestions.length} question(s) reference it.`,
            );
          }
        }
      }
      return;
    }

    case 'question.delete': {
      const existing = snapshot.questions.find((q) => q.id === command.payload.id);
      if (!existing) return;
      const refsInRules = snapshot.rules.filter((r) =>
        extractReferencedQuestionKeys(r.when).has(existing.key),
      );
      const refsInQuestions = snapshot.questions.filter(
        (q) =>
          q.id !== existing.id && extractReferencedQuestionKeys(q.show_when).has(existing.key),
      );
      if (refsInRules.length + refsInQuestions.length > 0) {
        throw new CommandValidationError(
          `Cannot delete question "${existing.key}" because ${refsInRules.length} rule(s) and ${refsInQuestions.length} question(s) reference it.`,
        );
      }
      return;
    }

    case 'rule.create':
    case 'rule.update': {
      const p = command.payload;
      if (!p.include_module && !p.include_item && !p.set_setup) {
        throw new CommandValidationError(
          'A rule must specify at least one outcome (include a module, include an item, or set a setup).',
        );
      }
      return;
    }

    case 'rule.delete':
      return;

    case 'destination.create': {
      const name = command.payload.name.trim();
      if (!name) throw new CommandValidationError('Destination name is required.');
      const coordErr = validateCoordinates(
        command.payload.latitude ?? null,
        command.payload.longitude ?? null,
      );
      if (coordErr) throw new CommandValidationError(coordErr);
      const dup = (snapshot.destinations ?? []).find(
        (d) => d.name.trim().toLowerCase() === name.toLowerCase(),
      );
      if (dup) {
        throw new CommandValidationError(`A destination named "${name}" already exists.`);
      }
      return;
    }

    case 'spot.create': {
      const p = command.payload;
      if (!p.name.trim()) throw new CommandValidationError('Spot name is required.');
      if (!p.destination.trim()) {
        throw new CommandValidationError('Spot must reference a destination.');
      }
      if (snapshot.destinations) {
        const destExists = snapshot.destinations.some((d) => d.id === p.destination);
        if (!destExists) {
          throw new CommandValidationError(
            `Destination "${p.destination}" does not exist.`,
          );
        }
      }
      const coordErr = validateCoordinates(p.latitude ?? null, p.longitude ?? null);
      if (coordErr) throw new CommandValidationError(coordErr);
      if (p.estimated_cost !== undefined && p.estimated_cost !== null && p.estimated_cost < 0) {
        throw new CommandValidationError('Estimated cost cannot be negative.');
      }
      return;
    }

    case 'trip.create': {
      const p = command.payload;
      if (!p.name.trim()) throw new CommandValidationError('Trip name is required.');
      const start = p.start?.trim() || null;
      const end = p.end?.trim() || null;
      if (start && !parseIsoDateUtc(start)) {
        throw new CommandValidationError(`Invalid trip start date "${start}" (expected YYYY-MM-DD).`);
      }
      if (end && !parseIsoDateUtc(end)) {
        throw new CommandValidationError(`Invalid trip end date "${end}" (expected YYYY-MM-DD).`);
      }
      if (start && end && end < start) {
        throw new CommandValidationError('Trip end date cannot be earlier than start date.');
      }
      if (p.setup && !snapshot.setups.some((s) => s.id === p.setup)) {
        throw new CommandValidationError(`Setup "${p.setup}" does not exist.`);
      }
      if (p.destinations && snapshot.destinations) {
        for (const destId of p.destinations) {
          if (!snapshot.destinations.some((d) => d.id === destId)) {
            throw new CommandValidationError(`Destination "${destId}" does not exist.`);
          }
        }
      }
      return;
    }

    case 'lodging.create': {
      const p = command.payload;
      if (!p.trip?.trim()) throw new CommandValidationError('Lodging must reference a trip.');
      if (!p.name?.trim()) throw new CommandValidationError('Lodging name is required.');
      if (!VALID_LODGING_KINDS.includes(p.kind)) {
        throw new CommandValidationError(`Invalid lodging kind "${String(p.kind)}".`);
      }
      if (p.status && !VALID_LODGING_STATUSES.includes(p.status)) {
        throw new CommandValidationError(`Invalid lodging status "${String(p.status)}".`);
      }
      if (!p.check_in || !parseIsoDateUtc(p.check_in)) {
        throw new CommandValidationError(`Invalid check-in date "${String(p.check_in)}" (expected YYYY-MM-DD).`);
      }
      if (!p.check_out || !parseIsoDateUtc(p.check_out)) {
        throw new CommandValidationError(`Invalid check-out date "${String(p.check_out)}" (expected YYYY-MM-DD).`);
      }
      if (p.check_out < p.check_in) {
        throw new CommandValidationError('Lodging check-out date cannot be earlier than check-in date.');
      }
      const coordErr = validateCoordinates(p.latitude ?? null, p.longitude ?? null);
      if (coordErr) throw new CommandValidationError(coordErr);
      if (p.estimated_cost !== undefined && p.estimated_cost !== null && p.estimated_cost < 0) {
        throw new CommandValidationError('Estimated cost cannot be negative.');
      }
      return;
    }

    case 'lodging.update': {
      const p = command.payload;
      if (!p.id?.trim()) throw new CommandValidationError('Lodging ID is required for update.');
      if (p.name !== undefined && !p.name.trim()) {
        throw new CommandValidationError('Lodging name cannot be empty.');
      }
      if (p.kind !== undefined && !VALID_LODGING_KINDS.includes(p.kind)) {
        throw new CommandValidationError(`Invalid lodging kind "${String(p.kind)}".`);
      }
      if (p.status !== undefined && !VALID_LODGING_STATUSES.includes(p.status)) {
        throw new CommandValidationError(`Invalid lodging status "${String(p.status)}".`);
      }
      if (p.check_in !== undefined && !parseIsoDateUtc(p.check_in)) {
        throw new CommandValidationError(`Invalid check-in date "${String(p.check_in)}".`);
      }
      if (p.check_out !== undefined && !parseIsoDateUtc(p.check_out)) {
        throw new CommandValidationError(`Invalid check-out date "${String(p.check_out)}".`);
      }
      if (p.check_in && p.check_out && p.check_out < p.check_in) {
        throw new CommandValidationError('Lodging check-out date cannot be earlier than check-in date.');
      }
      if (p.latitude !== undefined || p.longitude !== undefined) {
        const coordErr = validateCoordinates(p.latitude ?? null, p.longitude ?? null);
        if (coordErr) throw new CommandValidationError(coordErr);
      }
      if (p.estimated_cost !== undefined && p.estimated_cost !== null && p.estimated_cost < 0) {
        throw new CommandValidationError('Estimated cost cannot be negative.');
      }
      return;
    }

    case 'transit.create': {
      const p = command.payload;
      if (!p.trip?.trim()) throw new CommandValidationError('Transit leg must reference a trip.');
      if (!p.title?.trim()) throw new CommandValidationError('Transit title is required.');
      if (!VALID_TRANSIT_MODES.includes(p.mode)) {
        throw new CommandValidationError(`Invalid transit mode "${String(p.mode)}".`);
      }
      if (p.status && !VALID_TRANSIT_STATUSES.includes(p.status)) {
        throw new CommandValidationError(`Invalid transit status "${String(p.status)}".`);
      }
      if (p.departure_date && !parseIsoDateUtc(p.departure_date)) {
        throw new CommandValidationError(`Invalid departure date "${p.departure_date}".`);
      }
      if (p.arrival_date && !parseIsoDateUtc(p.arrival_date)) {
        throw new CommandValidationError(`Invalid arrival date "${p.arrival_date}".`);
      }
      if (p.departure_date && p.arrival_date && p.arrival_date < p.departure_date) {
        throw new CommandValidationError('Transit arrival date cannot be earlier than departure date.');
      }
      const origErr = validateCoordinates(p.origin_lat ?? null, p.origin_lng ?? null);
      if (origErr) throw new CommandValidationError(origErr);
      const destErr = validateCoordinates(p.destination_lat ?? null, p.destination_lng ?? null);
      if (destErr) throw new CommandValidationError(destErr);
      if (p.estimated_cost !== undefined && p.estimated_cost !== null && p.estimated_cost < 0) {
        throw new CommandValidationError('Estimated cost cannot be negative.');
      }
      return;
    }

    case 'transit.update': {
      const p = command.payload;
      if (!p.id?.trim()) throw new CommandValidationError('Transit ID is required for update.');
      if (p.title !== undefined && !p.title.trim()) {
        throw new CommandValidationError('Transit title cannot be empty.');
      }
      if (p.mode !== undefined && !VALID_TRANSIT_MODES.includes(p.mode)) {
        throw new CommandValidationError(`Invalid transit mode "${String(p.mode)}".`);
      }
      if (p.status !== undefined && !VALID_TRANSIT_STATUSES.includes(p.status)) {
        throw new CommandValidationError(`Invalid transit status "${String(p.status)}".`);
      }
      if (p.departure_date && !parseIsoDateUtc(p.departure_date)) {
        throw new CommandValidationError(`Invalid departure date "${p.departure_date}".`);
      }
      if (p.arrival_date && !parseIsoDateUtc(p.arrival_date)) {
        throw new CommandValidationError(`Invalid arrival date "${p.arrival_date}".`);
      }
      if (p.departure_date && p.arrival_date && p.arrival_date < p.departure_date) {
        throw new CommandValidationError('Transit arrival date cannot be earlier than departure date.');
      }
      if (p.origin_lat !== undefined || p.origin_lng !== undefined) {
        const origErr = validateCoordinates(p.origin_lat ?? null, p.origin_lng ?? null);
        if (origErr) throw new CommandValidationError(origErr);
      }
      if (p.destination_lat !== undefined || p.destination_lng !== undefined) {
        const destErr = validateCoordinates(p.destination_lat ?? null, p.destination_lng ?? null);
        if (destErr) throw new CommandValidationError(destErr);
      }
      if (p.estimated_cost !== undefined && p.estimated_cost !== null && p.estimated_cost < 0) {
        throw new CommandValidationError('Estimated cost cannot be negative.');
      }
      return;
    }

    case 'tripDocument.update': {
      const p = command.payload;
      if (!p.id?.trim()) throw new CommandValidationError('TripDocument ID is required for update.');
      if (p.title !== undefined && !p.title.trim()) {
        throw new CommandValidationError('Document title cannot be empty.');
      }
      if (p.category !== undefined && !DOCUMENT_CATEGORIES.includes(p.category)) {
        throw new CommandValidationError(`Invalid document category "${String(p.category)}".`);
      }
      return;
    }
  }
}
