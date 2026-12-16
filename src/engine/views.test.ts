import { describe, expect, it } from 'vitest';
import type { TripEntry } from './types';
import {
  buildLocationTree,
  countAssigneeBuckets,
  filterEntriesByAssignee,
  groupByModule,
  groupPunchList,
} from './views';

function makeEntry(overrides: Partial<TripEntry> & Pick<TripEntry, 'id' | 'name'>): TripEntry {
  return {
    trip: 't1',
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

describe('trip view grouping helpers', () => {
  it('builds a nested location tree with rolled-up progress counts excluding skipped items', () => {
    const entries: TripEntry[] = [
      makeEntry({
        id: '1',
        name: 'Poo Bags',
        location_path: ['Truck', 'Back Seat', 'Dog Bag'],
        state: 'done',
      }),
      makeEntry({
        id: '2',
        name: 'Leash',
        location_path: ['Truck', 'Back Seat', 'Dog Bag'],
        state: 'pending',
      }),
      makeEntry({
        id: '3',
        name: 'Dog Life Vest',
        location_path: ['Truck', 'Back Seat'],
        state: 'skipped',
      }),
      makeEntry({
        id: '4',
        name: 'Hat',
        location_path: [],
        state: 'pending',
      }),
    ];

    const tree = buildLocationTree(entries);
    expect(tree.map((n) => n.name)).toEqual(['Truck', 'Unassigned']);
    // Truck has 1 done, 1 pending, 1 skipped -> total = 2 (skipped excluded from total)
    expect(tree[0].progress).toEqual({ done: 1, total: 2, skipped: 1 });
    expect(tree[0].children[0].name).toBe('Back Seat');
    expect(tree[0].children[0].children[0].name).toBe('Dog Bag');
    expect(tree[1].entries.map((e) => e.name)).toEqual(['Hat']);
  });

  it('groups packing items by primary module', () => {
    const entries = [
      makeEntry({ id: '1', name: 'Socks', sources: ['Personal Essentials', 'Cold Weather'] }),
      makeEntry({ id: '2', name: 'Leash', sources: ['Dog – Traveling'] }),
    ];

    const groups = groupByModule(entries);
    expect(groups.map((g) => g.name)).toEqual(['Dog – Traveling', 'Personal Essentials']);
  });

  it('groups punch-list tasks into Overdue, Before Departure, After Return, and Unscheduled', () => {
    const tasks: TripEntry[] = [
      makeEntry({
        id: 't1',
        name: 'Schedule Mail Hold',
        kind: 'task',
        due: '2026-07-17',
        state: 'pending',
      }),
      makeEntry({
        id: 't2',
        name: 'Water Flowers',
        kind: 'task',
        due: '2026-07-23',
        state: 'pending',
      }),
      makeEntry({
        id: 't3',
        name: 'Dump Holding Tanks',
        kind: 'task',
        due: '2026-07-28',
        state: 'pending',
      }),
      makeEntry({
        id: 't4',
        name: 'Buy Firewood',
        kind: 'task',
        due: null,
        state: 'pending',
      }),
    ];

    const buckets = groupPunchList(
      tasks,
      { start: '2026-07-24', end: '2026-07-28' },
      '2026-07-20',
    );

    expect(buckets.map((b) => b.key)).toEqual([
      'overdue',
      'before_departure',
      'after_return',
      'unscheduled',
    ]);
    expect(buckets[0].entries.map((e) => e.name)).toEqual(['Schedule Mail Hold']);
    expect(buckets[1].entries.map((e) => e.name)).toEqual(['Water Flowers']);
    expect(buckets[2].entries.map((e) => e.name)).toEqual(['Dump Holding Tanks']);
    expect(buckets[3].entries.map((e) => e.name)).toEqual(['Buy Firewood']);
  });

  it('filters packing entries by stackable Mine/Unassigned/Others buckets and preserves container headers in Location Tree', () => {
    const entries: TripEntry[] = [
      makeEntry({
        id: 'p1',
        name: 'CPAP Machine',
        assignee: 'u_jared',
        state: 'done',
        location_path: ['Carry-on', 'Medical Bag'],
      }),
      makeEntry({
        id: 'p2',
        name: 'Shave Kit',
        assignee: 'u_jared',
        state: 'pending',
        location_path: ['Carry-on'],
      }),
      makeEntry({
        id: 'p3',
        name: 'Sunscreen',
        assignee: null,
        state: 'pending',
        location_path: ['Carry-on'],
      }),
      makeEntry({
        id: 'p4',
        name: 'Reading Glasses',
        assignee: 'u_lani',
        state: 'done',
        location_path: ['Tote Bag'],
      }),
      makeEntry({
        id: 'p5',
        name: 'Kids Headphones',
        assignee: 'u_kid',
        state: 'pending',
        location_path: ['Backpack'],
      }),
    ];

    expect(countAssigneeBuckets(entries, 'u_jared')).toEqual({
      mine: 2,
      unassigned: 1,
      others: 2,
    });

    // All enabled -> all 5 items
    expect(
      filterEntriesByAssignee(
        entries,
        { mine: true, unassigned: true, others: true },
        'u_jared',
      ).map((e) => e.id),
    ).toEqual(['p1', 'p2', 'p3', 'p4', 'p5']);

    // Mine + Unassigned
    expect(
      filterEntriesByAssignee(
        entries,
        { mine: true, unassigned: true, others: false },
        'u_jared',
      ).map((e) => e.id),
    ).toEqual(['p1', 'p2', 'p3']);

    // Mine only -> Location Tree keeps ancestor container headers ("Carry-on" -> "Medical Bag") with accurate progress
    const mineOnly = filterEntriesByAssignee(
      entries,
      { mine: true, unassigned: false, others: false },
      'u_jared',
    );
    expect(mineOnly.map((e) => e.id)).toEqual(['p1', 'p2']);

    const tree = buildLocationTree(mineOnly);
    expect(tree).toHaveLength(1);
    expect(tree[0].name).toBe('Carry-on');
    expect(tree[0].progress).toEqual({ done: 1, total: 2, skipped: 0 });
    expect(tree[0].children).toHaveLength(1);
    expect(tree[0].children[0].name).toBe('Medical Bag');
    expect(tree[0].children[0].progress).toEqual({ done: 1, total: 1, skipped: 0 });

    // Others narrowed to a specific member
    expect(
      filterEntriesByAssignee(
        entries,
        { mine: false, unassigned: false, others: true, otherMemberId: 'u_lani' },
        'u_jared',
      ).map((e) => e.id),
    ).toEqual(['p4']);
  });
});
