import { describe, expect, it } from 'vitest';
import type { Destination, Visit } from './places';
import {
  buildRecapDays,
  buildRecapSavePlan,
  computeVisitRecapPatch,
  findNextRecapDay,
  getEarlierUnrecappedDays,
} from './recap';
import type { JournalEntry } from './timeline';

const PLACE_A: Destination = {
  id: 'dest-a',
  name: 'Tahquamenon Falls',
  category: 'park',
  stance: 'recommended',
  tags: [],
  recommended_by: '',
  url: '',
  address: '',
  latitude: 46.577,
  longitude: -85.255,
  estimated_cost: null,
  estimated_cost_currency: null,
  estimated_cost_unit: null,
  attributes: {},
  notes: '',
};

const PLACE_B: Destination = {
  ...PLACE_A,
  id: 'dest-b',
  name: 'Oswalds Bear Ranch',
  category: 'activity',
};

function makeVisit(overrides: Partial<Visit> = {}): Visit {
  return {
    id: 'v1',
    trip: 'trip-1',
    destination: 'dest-a',
    status: 'planned',
    date: '2026-07-10',
    time: '10:00',
    sort_order: 1,
    verdict: null,
    notes: '',
    ...overrides,
  };
}

describe('buildRecapDays & catch-up detection', () => {
  it('caps active trips at todayIso and flags planned or unreviewed visited stops', () => {
    const visits: Visit[] = [
      // Day 1: planned -> needs recap
      makeVisit({ id: 'v1', date: '2026-07-10', status: 'planned' }),
      // Day 2: visited with verdict -> fully recapped
      makeVisit({ id: 'v2', date: '2026-07-11', status: 'visited', verdict: 'repeat' }),
      // Day 3: visited without verdict/notes -> needs recap
      makeVisit({ id: 'v3', date: '2026-07-12', status: 'visited', verdict: null, notes: '' }),
      // Day 4 (today): skipped -> resolved
      makeVisit({ id: 'v4', date: '2026-07-13', status: 'skipped' }),
      // Day 5 (future): excluded on active trip
      makeVisit({ id: 'v5', date: '2026-07-14', status: 'planned' }),
    ];

    const days = buildRecapDays({
      trip: { start: '2026-07-10', end: '2026-07-14', status: 'active' },
      visits,
      destinations: [PLACE_A, PLACE_B],
      journalEntries: [],
      photos: [],
      todayIso: '2026-07-13',
    });

    expect(days.map((d) => d.date)).toEqual([
      '2026-07-10',
      '2026-07-11',
      '2026-07-12',
      '2026-07-13',
    ]);
    expect(days[0].needsRecap).toBe(true);
    expect(days[0].plannedVisitCount).toBe(1);
    expect(days[1].needsRecap).toBe(false);
    expect(days[2].needsRecap).toBe(true);
    expect(days[2].unreviewedVisitedCount).toBe(1);
    expect(days[3].needsRecap).toBe(false);
    expect(days[3].isToday).toBe(true);

    const earlier = getEarlierUnrecappedDays(days, '2026-07-13');
    expect(earlier.map((d) => d.date)).toEqual(['2026-07-10', '2026-07-12']);
  });

  it('includes all trip days when trip status is done', () => {
    const days = buildRecapDays({
      trip: { start: '2026-07-10', end: '2026-07-12', status: 'done' },
      visits: [],
      destinations: [],
      journalEntries: [],
      photos: [],
      todayIso: '2026-07-10',
    });

    expect(days.map((d) => d.date)).toEqual(['2026-07-10', '2026-07-11', '2026-07-12']);
    expect(days.every((d) => !d.needsRecap)).toBe(true);
  });

  it('findNextRecapDay prefers the next un-recapped day, else falls back to the next day', () => {
    const visits: Visit[] = [
      makeVisit({ id: 'v1', date: '2026-07-10', status: 'planned' }),
      makeVisit({ id: 'v2', date: '2026-07-11', status: 'visited', verdict: 'once' }),
      makeVisit({ id: 'v3', date: '2026-07-12', status: 'planned' }),
    ];
    const days = buildRecapDays({
      trip: { start: '2026-07-10', end: '2026-07-13', status: 'done' },
      visits,
      destinations: [PLACE_A],
      journalEntries: [],
      photos: [],
      todayIso: '2026-07-14',
    });

    // From Day 1, skips already-recapped Day 2 and jumps to un-recapped Day 3
    expect(findNextRecapDay(days, '2026-07-10')?.date).toBe('2026-07-12');
    // From Day 3, no later un-recapped days -> falls back to Day 4
    expect(findNextRecapDay(days, '2026-07-12')?.date).toBe('2026-07-13');
    // From Day 4 (last) -> null
    expect(findNextRecapDay(days, '2026-07-13')).toBeNull();
  });
});

describe('computeVisitRecapPatch & buildRecapSavePlan', () => {
  it('returns null patch for unchanged visits and minimal patch for changed fields', () => {
    const orig = makeVisit({ status: 'planned', verdict: null, notes: 'bring bug spray' });
    expect(
      computeVisitRecapPatch(orig, {
        status: 'planned',
        verdict: null,
        notes: '  bring bug spray  ',
      }),
    ).toBeNull();

    expect(
      computeVisitRecapPatch(orig, {
        status: 'visited',
        verdict: 'repeat',
        notes: 'bring bug spray',
      }),
    ).toEqual({
      status: 'visited',
      verdict: 'repeat',
    });
  });

  it('skips blank highlight and unchanged visits so no empty records are created', () => {
    const v1 = makeVisit({ id: 'v1', status: 'planned', verdict: null, notes: '' });
    const plan = buildRecapSavePlan({
      date: '2026-07-10',
      originalVisits: [v1],
      visitDrafts: {
        v1: { status: 'planned', verdict: null, notes: '   ' },
      },
      highlightTitle: 'Day 1',
      highlightBody: '   ',
      highlightTime: '20:30',
      photos: [],
    });

    expect(plan.hasChanges).toBe(false);
    expect(plan.visitPatches).toEqual([]);
    expect(plan.journalEntry).toBeNull();
    expect(plan.photos).toEqual([]);
  });

  it('links photos to highlight when body is provided, or to visit when targeted', () => {
    const v1 = makeVisit({ id: 'v1', status: 'planned' });
    const fakeFileA = new File(['a'], 'a.jpg', { type: 'image/jpeg' });
    const fakeFileB = new File(['b'], 'b.jpg', { type: 'image/jpeg' });

    const plan = buildRecapSavePlan({
      date: '2026-07-10',
      originalVisits: [v1],
      visitDrafts: {
        v1: { status: 'visited', verdict: 'repeat', notes: 'Great trail!' },
      },
      highlightTitle: 'Sunset at the falls',
      highlightBody: 'Water level was huge after the rain.',
      highlightTime: '21:00',
      photos: [
        { id: 'p1', file: fakeFileA, caption: 'Upper falls', target: 'v1' },
        { id: 'p2', file: fakeFileB, caption: 'Campfire', target: 'highlight' },
      ],
    });

    expect(plan.hasChanges).toBe(true);
    expect(plan.visitPatches).toHaveLength(1);
    expect(plan.journalEntry).toEqual({
      date: '2026-07-10',
      time: '21:00',
      title: 'Sunset at the falls',
      body: 'Water level was huge after the rain.',
    });
    expect(plan.photos[0]).toMatchObject({
      visitId: 'v1',
      attachToHighlight: false,
      caption: 'Upper falls',
    });
    expect(plan.photos[1]).toMatchObject({
      visitId: null,
      attachToHighlight: true,
      caption: 'Campfire',
    });
  });

  it('falls back to trip-level photo when highlight target is chosen with blank body', () => {
    const fakeFile = new File(['x'], 'x.jpg', { type: 'image/jpeg' });
    const plan = buildRecapSavePlan({
      date: '2026-07-10',
      originalVisits: [],
      visitDrafts: {},
      highlightTitle: '',
      highlightBody: '',
      highlightTime: null,
      photos: [{ id: 'p1', file: fakeFile, caption: '', target: 'highlight' }],
    });

    expect(plan.hasChanges).toBe(true);
    expect(plan.journalEntry).toBeNull();
    expect(plan.photos[0]).toMatchObject({
      visitId: null,
      attachToHighlight: false,
    });
  });

  it('counts journal entries per day in buildRecapDays', () => {
    const entries: JournalEntry[] = [
      {
        id: 'j1',
        trip: 'trip-1',
        date: '2026-07-10',
        time: '21:00',
        sort_order: 1,
        title: 'Recap',
        body: 'Great day',
        author: null,
      },
    ];
    const days = buildRecapDays({
      trip: { start: '2026-07-10', end: '2026-07-10', status: 'active' },
      visits: [],
      destinations: [],
      journalEntries: entries,
      photos: [],
      todayIso: '2026-07-10',
    });
    expect(days[0].journalCount).toBe(1);
  });
});
