import { describe, expect, it } from 'vitest';
import { diffRegenerate } from './diff';
import type { GeneratedEntry, TripEntry } from './types';

function makeExisting(overrides: Partial<TripEntry> & Pick<TripEntry, 'id' | 'name'>): TripEntry {
  return {
    trip: 'trip_1',
    item: null,
    kind: 'pack',
    qty: 1,
    location_path: [],
    sources: ['Personal Essentials'],
    state: 'pending',
    added_late: false,
    assignee: null,
    due: null,
    ...overrides,
  };
}

describe('diffRegenerate', () => {
  it('adds new items, updates changed pending items, removes obsolete pending items, and preserves done/skipped/added_late', () => {
    const existing: TripEntry[] = [
      makeExisting({
        id: 'e_socks',
        item: 'item_socks',
        name: 'Socks',
        qty: 4,
        state: 'pending',
      }),
      makeExisting({
        id: 'e_toothbrush',
        item: 'item_toothbrush',
        name: 'Toothbrush',
        qty: 1,
        state: 'done',
      }),
      makeExisting({
        id: 'e_leash',
        item: 'item_leash',
        name: 'Retractable Leash',
        state: 'pending',
      }),
      makeExisting({
        id: 'e_lifevest',
        item: 'item_lifevest',
        name: 'Dog Life Vest',
        state: 'skipped',
        skip_reason: 'No water nearby',
      }),
      makeExisting({
        id: 'e_late',
        item: null,
        name: 'Extra Bug Spray',
        state: 'pending',
        added_late: true,
        sources: ['Added late'],
      }),
    ];

    const next: GeneratedEntry[] = [
      {
        item: 'item_socks',
        name: 'Socks',
        kind: 'pack',
        qty: 6,
        location_path: [],
        sources: ['Personal Essentials'],
        assignee: null,
        due: null,
      },
      {
        item: 'item_toothbrush',
        name: 'Toothbrush',
        kind: 'pack',
        qty: 2, // increased while already done
        location_path: ['Trailer', 'Bathroom Cabinet'],
        sources: ['Personal Essentials'],
        assignee: null,
        due: null,
      },
      {
        item: 'item_boarding_food',
        name: 'Dog Boarding Food',
        kind: 'pack',
        qty: 5,
        location_path: [],
        sources: ['Dog – Boarding Kit'],
        assignee: null,
        due: null,
      },
    ];

    const diff = diffRegenerate(existing, next);

    expect(diff.toAdd.map((e) => e.item)).toEqual(['item_boarding_food']);
    expect(diff.toRemove.map((e) => e.id)).toEqual(['e_leash']);

    expect(diff.toUpdate).toHaveLength(1);
    expect(diff.toUpdate[0].existing.id).toBe('e_socks');
    expect(diff.toUpdate[0].changedFields).toEqual(['qty']);

    expect(diff.preserved).toEqual([
      expect.objectContaining({
        existing: expect.objectContaining({ id: 'e_toothbrush' }),
        reason: 'done',
        expectedQty: 2,
      }),
      expect.objectContaining({
        existing: expect.objectContaining({ id: 'e_lifevest' }),
        reason: 'skipped',
      }),
      expect.objectContaining({
        existing: expect.objectContaining({ id: 'e_late' }),
        reason: 'added_late',
      }),
    ]);
  });

  it('preserves itinerary-linked booking tasks during regeneration even if added_late is false', () => {
    const existing: TripEntry[] = [
      makeExisting({
        id: 'e_booking',
        item: null,
        kind: 'task',
        name: 'Book Burt Lake State Park (opens 8:00 AM)',
        state: 'pending',
        added_late: false,
        sources: ['Booking reminder'],
        due: '2026-01-24',
        booking_source_kind: 'lodging',
        booking_source_id: 'lodg_1',
      }),
    ];

    const diff = diffRegenerate(existing, []);
    expect(diff.toRemove).toEqual([]);
    expect(diff.preserved).toEqual([
      expect.objectContaining({
        existing: expect.objectContaining({ id: 'e_booking' }),
        reason: 'booking_linked',
      }),
    ]);
  });
});
