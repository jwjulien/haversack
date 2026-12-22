import { describe, expect, it, vi } from 'vitest';
import type { CatalogSnapshot } from '@/commands';
import type { HaversackDataSource, McpChangeSetRecord, McpTripRecord } from './data';
import { createHaversackMcpTools } from './tools';

function makeMockDataSource(): {
  ds: HaversackDataSource;
  proposeSpy: ReturnType<typeof vi.fn>;
} {
  const snapshot: CatalogSnapshot = {
    setups: [{ id: 's_trailer', name: 'Trailer' }],
    locations: [{ id: 'l_garage', name: 'Garage', parent: null, sort_order: 1 }],
    items: [
      {
        id: 'i_raincoat',
        name: 'Rain Coat',
        kind: 'pack',
        default_location: { kind: 'location', id: 'l_garage' },
        is_container: false,
        qty_expr: 'people',
        tags: ['weather'],
        due_offset_days: null,
        due_anchor: null,
        default_assignee: null,
      },
      {
        id: 'i_board_dog',
        name: 'Confirm dog boarding',
        kind: 'task',
        default_location: null,
        is_container: false,
        qty_expr: null,
        tags: ['pet'],
        due_offset_days: -7,
        due_anchor: 'departure',
        default_assignee: null,
      },
    ],
    item_locations: [],
    modules: [{ id: 'm_core', name: 'Core Gear', items: ['i_raincoat'] }],
    questions: [
      {
        id: 'q_dog',
        key: 'dog',
        label: 'Dog plan',
        type: 'single',
        options: [
          { value: 'none', label: 'No dog' },
          { value: 'boarding', label: 'Boarding' },
        ],
        order: 1,
        show_when: null,
      },
    ],
    rules: [
      {
        id: 'r_core',
        name: 'Always core',
        when: null,
        include_module: 'm_core',
        include_item: null,
        set_setup: 's_trailer',
        qty_override: null,
        enabled: true,
      },
      {
        id: 'r_dog_board',
        name: 'Board dog task',
        when: { q: 'dog', eq: 'boarding' },
        include_module: null,
        include_item: 'i_board_dog',
        set_setup: null,
        qty_override: null,
        enabled: true,
      },
    ],
    destinations: [
      {
        id: 'd_burt',
        name: 'Burt Lake State Park',
        category: 'park',
        stance: 'recommended',
        tags: [],
        recommended_by: '',
        url: '',
        address: '',
        latitude: 45.47,
        longitude: -84.68,
        estimated_cost: null,
        estimated_cost_currency: 'USD',
        estimated_cost_unit: null,
        attributes: {},
        notes: '',
      },
    ],
  };

  const trip: McpTripRecord = {
    id: 't_1',
    name: '2026 Burt Lake',
    start: '2026-07-24',
    end: '2026-07-28',
    members: ['u_1', 'u_2'],
    answers: { dog: 'boarding' },
    setup: 's_trailer',
    status: 'done',
    notes: '',
    created: '2026-07-01T00:00:00Z',
    updated: '2026-07-29T00:00:00Z',
  };

  const entries = [
    {
      id: 'e_1',
      trip: 't_1',
      item: 'i_raincoat',
      name: 'Rain Coat',
      kind: 'pack' as const,
      qty: 2,
      location_path: ['Garage'],
      sources: ['Core Gear'],
      state: 'skipped' as const,
      skip_reason: 'Dry forecast',
      added_late: false,
      assignee: null,
      due: null,
    },
    {
      id: 'e_2',
      trip: 't_1',
      item: null,
      name: 'Bug Spray',
      kind: 'pack' as const,
      qty: 1,
      location_path: [],
      sources: ['Added late'],
      state: 'done' as const,
      added_late: true,
      assignee: null,
      due: null,
    },
  ];

  const proposeSpy = vi.fn(async (input): Promise<McpChangeSetRecord> => ({
    id: 'cs_new_1',
    title: input.title,
    source: input.source ?? 'mcp',
    commands: input.commands,
    status: 'proposed',
    created_by: 'u_1',
    applied_by: null,
    created: '2026-12-12T17:00:00Z',
    updated: '2026-12-12T17:00:00Z',
  }));

  const ds: HaversackDataSource = {
    getCatalogSnapshot: async () => snapshot,
    listUsers: async () => [
      { id: 'u_1', name: 'Jared', email: 'jared@example.com' },
      { id: 'u_2', name: 'Lani', email: 'lani@example.com' },
    ],
    listDestinations: async () => snapshot.destinations ?? [],
    listTrips: async () => [trip],
    listAllTripEntries: async () => entries,
    listAllVisits: async () => [],
    getTripDetail: async (id) =>
      id === 't_1'
        ? {
            trip,
            entries,
            visits: [],
            lodgings: [],
            transits: [],
            expenses: [],
            budgetCategories: [],
            journalEntries: [],
            documents: [],
          }
        : null,
    listChangeSets: async () => [],
    proposeChangeSet: proposeSpy,
  };

  return { ds, proposeSpy };
}

describe('Haversack MCP Tools', () => {
  it('supports read-only catalog search, entry explanation, review findings, and dry-run generation', async () => {
    const { ds } = makeMockDataSource();
    const tools = new Map(createHaversackMcpTools(ds).map((t) => [t.name, t]));

    // search_catalog
    const searchRes = await tools.get('search_catalog')!.handler({ query: 'rain' });
    expect(searchRes.isError).toBeUndefined();
    const searchData = JSON.parse(searchRes.content[0].text);
    expect(searchData.matched_count).toBe(1);
    expect(searchData.items[0].name).toBe('Rain Coat');
    expect(searchData.items[0].default_location_path).toEqual(['Garage']);

    // explain_trip_entry
    const explainRes = await tools
      .get('explain_trip_entry')!
      .handler({ trip_id: 't_1', entry_name: 'Rain Coat' });
    const explainData = JSON.parse(explainRes.content[0].text);
    expect(explainData.explanations[0].matching_rules_under_current_catalog).toHaveLength(1);
    expect(explainData.explanations[0].matching_rules_under_current_catalog[0].via).toBe(
      'module:Core Gear',
    );

    // list_past_review_findings
    const findingsRes = await tools.get('list_past_review_findings')!.handler({});
    const findingsData = JSON.parse(findingsRes.content[0].text);
    expect(findingsData.frequently_added_late[0].name).toBe('Bug Spray');
    expect(findingsData.frequently_skipped[0].reasons).toEqual(['Dry forecast']);

    // preview_trip_generation
    const previewRes = await tools.get('preview_trip_generation')!.handler({
      start: '2027-07-10',
      end: '2027-07-15',
      answers: { dog: 'boarding' },
      member_count: 2,
    });
    const previewData = JSON.parse(previewRes.content[0].text);
    expect(previewData.pack_count).toBe(1);
    expect(previewData.task_count).toBe(1);
    expect(previewData.resolved_setup).toBe('s_trailer');
  });

  it('propose_change_set rejects invalid commands without writing and accepts valid chained proposals', async () => {
    const { ds, proposeSpy } = makeMockDataSource();
    const propose = createHaversackMcpTools(ds).find((t) => t.name === 'propose_change_set')!;

    // 1. Duplicate destination should fail dry-run validation and never call proposeChangeSet
    const badRes = await propose.handler({
      title: 'Duplicate destination',
      commands: [
        {
          type: 'destination.create',
          payload: { name: 'Burt Lake State Park' },
          summary: 'Create duplicate destination',
        },
      ],
    });
    expect(badRes.isError).toBe(true);
    expect(badRes.content[0].text).toContain('already exists');
    expect(proposeSpy).not.toHaveBeenCalled();

    // 2. Valid chained destination -> trip -> lodging proposal succeeds with source = 'mcp'
    const okRes = await propose.handler({
      title: 'Draft 2027 Glacier Trip',
      commands: [
        {
          type: 'destination.create',
          payload: { tempId: '$d1', name: 'Apgar Campground', category: 'lodging', tags: ['Glacier National Park'] },
          summary: 'Create Apgar Campground',
        },
        {
          type: 'trip.create',
          payload: {
            tempId: '$t1',
            name: '2027 Glacier',
            start: '2027-07-10',
            end: '2027-07-17',
          },
          summary: 'Create 2027 Glacier trip',
        },
        {
          type: 'lodging.create',
          payload: {
            trip: '$t1',
            destination: '$d1',
            name: 'Apgar Campground',
            kind: 'campground',
            status: 'planned',
            check_in: '2027-07-10',
            check_out: '2027-07-17',
          },
          summary: 'Add Apgar Campground stay',
        },
      ],
    });
    expect(okRes.isError).toBeUndefined();
    expect(proposeSpy).toHaveBeenCalledTimes(1);
    const created = JSON.parse(okRes.content[0].text);
    expect(created.status).toBe('proposed');
    expect(created.source).toBe('mcp');
    expect(created.command_count).toBe(3);
  });
});
