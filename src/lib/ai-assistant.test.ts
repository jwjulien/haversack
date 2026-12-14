import { describe, expect, it, vi } from 'vitest';
import type { CatalogSnapshot } from '@/commands';
import type { HaversackDataSource, McpChangeSetRecord } from '@/mcp/data';
import { createHaversackMcpTools } from '@/mcp/tools';
import {
  buildGeminiToolDeclarations,
  deriveSessionTitle,
  extractPageContext,
  runAssistantTurn,
} from './ai-assistant';

function makeMockDataSource(): {
  ds: HaversackDataSource;
  proposeSpy: ReturnType<typeof vi.fn>;
  updateSpy: ReturnType<typeof vi.fn>;
} {
  const snapshot: CatalogSnapshot = {
    setups: [{ id: 's_1', name: 'Trailer' }],
    locations: [],
    items: [
      {
        id: 'i_1',
        name: 'Headlamp',
        kind: 'pack',
        default_location: null,
        is_container: false,
        qty_expr: '1',
        due_offset_days: null,
        due_anchor: null,
        default_assignee: null,
      },
    ],
    item_locations: [],
    modules: [{ id: 'm_1', name: 'Essentials', items: ['i_1'] }],
    questions: [],
    rules: [],
    destinations: [],
  };

  const proposeSpy = vi.fn(async (input): Promise<McpChangeSetRecord> => ({
    id: 'cs_ai_1',
    title: input.title,
    source: input.source ?? 'mcp',
    commands: input.commands,
    status: 'proposed',
    created_by: 'u_1',
    applied_by: null,
    created: '2026-12-12T17:30:00Z',
    updated: '2026-12-12T17:30:00Z',
  }));

  const updateSpy = vi.fn(async (id: string, input): Promise<McpChangeSetRecord> => ({
    id,
    title: input.title,
    source: 'ai_assistant',
    commands: input.commands,
    status: 'proposed',
    created_by: 'u_1',
    applied_by: null,
    created: '2026-12-12T17:30:00Z',
    updated: '2026-12-12T17:35:00Z',
  }));

  const ds: HaversackDataSource = {
    getCatalogSnapshot: async () => snapshot,
    listUsers: async () => [{ id: 'u_1', name: 'Jared', email: 'jared@example.com' }],
    listDestinations: async () => [],
    listSpots: async () => [],
    listTrips: async () => [],
    listAllTripEntries: async () => [],
    listAllVisits: async () => [],
    getTripDetail: async () => null,
    listChangeSets: async () => [],
    proposeChangeSet: proposeSpy,
    updateChangeSet: updateSpy,
  };

  return { ds, proposeSpy, updateSpy };
}

describe('AI Planning Assistant', () => {
  it('converts all 11 Haversack MCP tools into clean Gemini FunctionDeclarations', () => {
    const { ds } = makeMockDataSource();
    const tools = createHaversackMcpTools(ds);
    const decls = buildGeminiToolDeclarations(tools);

    expect(decls).toHaveLength(11);
    for (const d of decls) {
      expect(d.name).toBeTruthy();
      expect(d.description).toBeTruthy();
      expect(d.parameters.type).toBe('object');
      expect('$schema' in d.parameters).toBe(false);
      expect('additionalProperties' in d.parameters).toBe(false);
    }
  });

  it('executes multi-step tool calls and extracts proposed Change Set cards', async () => {
    const { ds, proposeSpy } = makeMockDataSource();

    const generateFn = vi
      .fn()
      // Round 1: Gemini calls search_catalog
      .mockResolvedValueOnce({
        candidates: [
          {
            content: {
              role: 'model',
              parts: [{ functionCall: { name: 'search_catalog', args: { query: 'headlamp' } } }],
            },
          },
        ],
      })
      // Round 2: Gemini calls propose_change_set
      .mockResolvedValueOnce({
        candidates: [
          {
            content: {
              role: 'model',
              parts: [
                {
                  functionCall: {
                    name: 'propose_change_set',
                    args: {
                      title: 'Add Bear Spray',
                      commands: [
                        {
                          type: 'item.create',
                          payload: {
                            name: 'Bear Spray',
                            kind: 'pack',
                            default_location: null,
                            is_container: false,
                            qty_expr: '1',
                            due_offset_days: null,
                            due_anchor: null,
                            default_assignee: null,
                          },
                          summary: 'Create Bear Spray',
                        },
                      ],
                    },
                  },
                },
              ],
            },
          },
        ],
      })
      // Round 3: Gemini returns final text reply
      .mockResolvedValueOnce({
        candidates: [
          {
            content: {
              role: 'model',
              parts: [
                {
                  text: 'I created a proposed Change Set to add **Bear Spray** to your catalog.',
                },
              ],
            },
          },
        ],
      });

    const result = await runAssistantTurn({
      history: [],
      userText: 'Add Bear Spray to my catalog',
      pageContext: extractPageContext('/trips/t_123'),
      dataSource: ds,
      generateFn,
    });

    expect(generateFn).toHaveBeenCalledTimes(3);
    expect(proposeSpy).toHaveBeenCalledTimes(1);
    expect(result.toolTraces.map((t) => t.name)).toEqual([
      'search_catalog',
      'propose_change_set',
    ]);
    expect(result.proposedChangeSets).toEqual([
      { id: 'cs_ai_1', title: 'Add Bear Spray', command_count: 1 },
    ]);
    expect(result.text).toContain('Bear Spray');
  });

  it('derives session titles and extracts trip/destination page context', () => {
    expect(deriveSessionTitle('   Help me plan a 5-day hike-in trip   ')).toBe(
      'Help me plan a 5-day hike-in trip',
    );
    expect(extractPageContext('/trips/abc123')).toEqual({
      pathname: '/trips/abc123',
      tripId: 'abc123',
      destinationId: null,
    });
    expect(extractPageContext('/destinations/d99')).toEqual({
      pathname: '/destinations/d99',
      tripId: null,
      destinationId: 'd99',
    });
  });

  it('updates an open proposed Change Set in-place instead of creating a duplicate', async () => {
    const { ds, proposeSpy, updateSpy } = makeMockDataSource();
    ds.listChangeSets = async () => [
      {
        id: 'cs_open_1',
        title: 'Add Bear Spray',
        source: 'ai_assistant',
        commands: [],
        status: 'proposed',
        created_by: 'u_1',
        applied_by: null,
        created: '2026-12-12T17:30:00Z',
        updated: '2026-12-12T17:30:00Z',
      },
    ];

    const generateFn = vi
      .fn()
      .mockResolvedValueOnce({
        candidates: [
          {
            content: {
              role: 'model',
              parts: [
                {
                  functionCall: {
                    name: 'propose_change_set',
                    args: {
                      title: 'Add Bear Spray & Whistle',
                      commands: [
                        {
                          type: 'item.create',
                          payload: {
                            name: 'Bear Spray',
                            kind: 'pack',
                            default_location: null,
                            is_container: false,
                            qty_expr: '1',
                            due_offset_days: null,
                            due_anchor: null,
                            default_assignee: null,
                          },
                          summary: 'Create Bear Spray',
                        },
                      ],
                    },
                  },
                },
              ],
            },
          },
        ],
      })
      .mockResolvedValueOnce({
        candidates: [
          {
            content: {
              role: 'model',
              parts: [{ text: 'Updated your open plan.' }],
            },
          },
        ],
      });

    const result = await runAssistantTurn({
      history: [
        {
          id: 'm1',
          role: 'assistant',
          text: 'Created plan.',
          createdAt: '2026-12-12T17:30:00Z',
          proposedChangeSets: [{ id: 'cs_open_1', title: 'Add Bear Spray', command_count: 1 }],
        },
      ],
      userText: 'Also add a whistle',
      dataSource: ds,
      generateFn,
    });

    expect(updateSpy).toHaveBeenCalledTimes(1);
    expect(updateSpy).toHaveBeenCalledWith(
      'cs_open_1',
      expect.objectContaining({ title: 'Add Bear Spray & Whistle' }),
    );
    expect(proposeSpy).not.toHaveBeenCalled();
    expect(result.proposedChangeSets).toEqual([
      { id: 'cs_open_1', title: 'Add Bear Spray & Whistle', command_count: 1 },
    ]);
  });
});
