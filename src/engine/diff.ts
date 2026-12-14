import type {
  EntryUpdateDiff,
  GeneratedEntry,
  PreservedEntryNote,
  RegenerateDiff,
  TripEntry,
} from './types';

function stringArraysEqual(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function computeChangedFields(
  existing: TripEntry,
  next: GeneratedEntry,
): EntryUpdateDiff['changedFields'] {
  const changed: EntryUpdateDiff['changedFields'] = [];

  if (existing.name !== next.name) changed.push('name');
  if (existing.qty !== next.qty) changed.push('qty');
  if (!stringArraysEqual(existing.location_path, next.location_path)) {
    changed.push('location_path');
  }
  if (!stringArraysEqual(existing.sources, next.sources)) {
    changed.push('sources');
  }
  if (existing.due !== next.due) changed.push('due');
  if (existing.assignee !== next.assignee) changed.push('assignee');

  return changed;
}

/**
 * Computes a safe regenerate diff between existing trip entries and a freshly generated snapshot.
 * Never deletes `done`, `skipped`, or `added_late` entries.
 */
export function diffRegenerate(
  existingEntries: TripEntry[],
  generatedEntries: GeneratedEntry[],
): RegenerateDiff {
  const generatedByItemId = new Map<string, GeneratedEntry>();
  for (const entry of generatedEntries) {
    generatedByItemId.set(entry.item, entry);
  }

  const matchedExistingItemIds = new Set<string>();
  const toUpdate: EntryUpdateDiff[] = [];
  const toRemove: TripEntry[] = [];
  const preserved: PreservedEntryNote[] = [];

  for (const existing of existingEntries) {
    const next = existing.item ? generatedByItemId.get(existing.item) : undefined;
    if (existing.item && next) {
      matchedExistingItemIds.add(existing.item);
    }

    // Never mutate or delete itinerary-linked booking tasks, `added_late`, `done`, or `skipped` entries.
    if (existing.booking_source_id) {
      preserved.push({
        existing,
        reason: 'booking_linked',
      });
      continue;
    }

    if (existing.added_late) {
      preserved.push({
        existing,
        reason: 'added_late',
        expectedQty: next && next.qty > existing.qty ? next.qty : undefined,
      });
      continue;
    }

    if (existing.state === 'done') {
      preserved.push({
        existing,
        reason: 'done',
        expectedQty: next && next.qty > existing.qty ? next.qty : undefined,
      });
      continue;
    }

    if (existing.state === 'skipped') {
      preserved.push({
        existing,
        reason: 'skipped',
      });
      continue;
    }

    // Pending generated entry: either update or remove.
    if (!next) {
      toRemove.push(existing);
    } else {
      const changedFields = computeChangedFields(existing, next);
      if (changedFields.length > 0) {
        toUpdate.push({ existing, next, changedFields });
      }
    }
  }

  const toAdd: GeneratedEntry[] = [];
  for (const generated of generatedEntries) {
    if (!matchedExistingItemIds.has(generated.item)) {
      toAdd.push(generated);
    }
  }

  return {
    toAdd,
    toUpdate,
    toRemove,
    preserved,
  };
}
