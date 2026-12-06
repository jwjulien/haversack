import { describe, expect, it } from 'vitest';
import type { Spot, Visit } from './places';
import { buildTripTimeline, type JournalEntry } from './timeline';

describe('buildTripTimeline', () => {
  const spotsById = new Map<string, Spot>([
    [
      's_camp',
      {
        id: 's_camp',
        destination: 'd1',
        name: 'Burt Lake Campground',
        category: 'lodging',
        stance: 'recommended',
        recommended_by: '',
        url: '',
        address: '',
        latitude: null,
        longitude: null,
        estimated_cost: null,
        estimated_cost_currency: 'USD',
        estimated_cost_unit: null,
        attributes: {},
        notes: '',
      },
    ],
    [
      's_kayak',
      {
        id: 's_kayak',
        destination: 'd1',
        name: 'Sturgeon River',
        category: 'activity',
        stance: 'recommended',
        recommended_by: '',
        url: '',
        address: '',
        latitude: null,
        longitude: null,
        estimated_cost: null,
        estimated_cost_currency: 'USD',
        estimated_cost_unit: null,
        attributes: {},
        notes: '',
      },
    ],
  ]);

  it('interleaves visits and journal entries chronologically and spans multi-night stays', () => {
    const visits: Visit[] = [
      {
        id: 'v_camp',
        trip: 't1',
        spot: 's_camp',
        status: 'visited',
        date: '2026-07-24',
        end_date: '2026-07-26',
        time: '15:00',
        sort_order: 1,
        verdict: 'repeat',
        notes: 'Checked into site 44.',
      },
      {
        id: 'v_kayak',
        trip: 't1',
        spot: 's_kayak',
        status: 'visited',
        date: '2026-07-25',
        end_date: null,
        time: '10:30',
        sort_order: 2,
        verdict: 'repeat',
        notes: 'Great paddle.',
      },
      {
        id: 'v_undated',
        trip: 't1',
        spot: 's_kayak',
        status: 'planned',
        date: null,
        end_date: null,
        time: null,
        sort_order: 3,
        verdict: null,
        notes: 'Maybe later.',
      },
    ];

    const journal: JournalEntry[] = [
      {
        id: 'j1',
        trip: 't1',
        date: '2026-07-25',
        time: '08:15',
        sort_order: 1,
        title: 'Morning Coffee',
        body: 'Fog over the lake.',
        author: 'u_jared',
      },
      {
        id: 'j2',
        trip: 't1',
        date: '2026-07-25',
        time: '18:00',
        sort_order: 2,
        title: 'Campfire',
        body: 'Smores time.',
        author: 'u_lani',
      },
    ];

    const days = buildTripTimeline(
      { start: '2026-07-24', end: '2026-07-26' },
      visits,
      spotsById,
      journal,
    );

    // 3 dated days + 1 undated bucket
    expect(days.map((d) => d.date)).toEqual(['2026-07-24', '2026-07-25', '2026-07-26', null]);
    expect(days[0].dayNumber).toBe(1);
    expect(days[0].stayingAt).toHaveLength(0);

    // Day 2 has stayingAt banner + Morning Coffee (08:15) -> Sturgeon River (10:30) -> Campfire (18:00)
    expect(days[1].stayingAt.map((s) => s.visit.id)).toEqual(['v_camp']);
    expect(
      days[1].items.map((item) =>
        item.kind === 'journal' ? `j:${item.entry.id}` : `v:${item.visit.id}`,
      ),
    ).toEqual(['j:j1', 'v:v_kayak', 'j:j2']);

    // Day 3 also has stayingAt banner
    expect(days[2].stayingAt.map((s) => s.visit.id)).toEqual(['v_camp']);

    // Undated bucket has v_undated
    expect(days[3].items).toHaveLength(1);
  });
});
