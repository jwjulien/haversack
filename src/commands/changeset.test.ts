import { describe, expect, it, vi } from 'vitest';
import type { GenerationCatalog, TripEntry } from '@/engine';
import {
  applyChangeSet,
  buildPostTripReviewCommands,
  dryRunValidateChangeSet,
  formatCommandDetails,
  validateChangeSet,
  type ChangeSet,
} from './changeset';
import type { CatalogGateway } from './dispatch';
import { CommandValidationError } from './types';

function makeCatalog(): GenerationCatalog {
  return {
    setups: [{ id: 's_trailer', name: 'Trailer' }],
    locations: [],
    items: [
      {
        id: 'i_raincoat',
        name: 'Rain Coat',
        kind: 'pack',
        default_location: null,
        is_container: false,
        qty_expr: null,
        due_offset_days: null,
        due_anchor: null,
        default_assignee: null,
      },
    ],
    item_locations: [],
    modules: [{ id: 'm_core', name: 'Trailer Core', items: ['i_raincoat'] }],
    questions: [],
    rules: [],
  };
}

describe('Change Sets and Post-Trip Review', () => {
  it('promotes a freeform late item into catalog + module and removes a skipped item from its module', async () => {
    const catalog = makeCatalog();
    const entries: TripEntry[] = [
      {
        id: 'e_late',
        trip: 't1',
        item: null,
        name: 'Bug Spray',
        kind: 'pack',
        qty: 2,
        location_path: [],
        sources: ['Added late'],
        state: 'done',
        added_late: true,
        assignee: null,
        due: null,
      },
      {
        id: 'e_skip',
        trip: 't1',
        item: 'i_raincoat',
        name: 'Rain Coat',
        kind: 'pack',
        qty: 1,
        location_path: [],
        sources: ['Trailer Core'],
        state: 'skipped',
        added_late: false,
        skip_reason: 'Forecast is dry',
        assignee: null,
        due: null,
      },
    ];

    const commands = buildPostTripReviewCommands(
      entries,
      { e_late: { action: 'add_to_module', moduleId: 'm_core' } },
      { e_skip: { action: 'remove_from_module', moduleId: 'm_core' } },
      catalog,
    );

    expect(commands.map((c) => c.type)).toEqual([
      'item.create',
      'module.addItem',
      'module.removeItem',
    ]);

    const createItem = vi.fn().mockResolvedValue({
      id: 'i_bugspray_real',
      name: 'Bug Spray',
      kind: 'pack',
      default_location: null,
      is_container: false,
      qty_expr: '2',
      due_offset_days: null,
      due_anchor: null,
      default_assignee: null,
    });
    const updateModule = vi.fn().mockImplementation(async (payload) => payload);
    const gateway = { createItem, updateModule } as unknown as CatalogGateway;

    const cs: ChangeSet = {
      title: 'Post-Trip Review: Burt Lake',
      source: 'post_trip_review',
      commands,
      status: 'proposed',
    };

    const applied = await applyChangeSet(cs, catalog, gateway);
    expect(applied).toHaveLength(3);
    expect(createItem).toHaveBeenCalledTimes(1);

    // Temp ID from item.create was resolved to the real created ID in module.addItem
    expect(updateModule).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        id: 'm_core',
        items: ['i_raincoat', 'i_bugspray_real'],
      }),
    );

    // module.removeItem then removed i_raincoat while keeping i_bugspray_real
    expect(updateModule).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        id: 'm_core',
        items: ['i_bugspray_real'],
      }),
    );
  });

  it('rejects already-applied ChangeSets and aborts before mutating if any command is invalid', async () => {
    const catalog = makeCatalog();
    const createItem = vi.fn();
    const gateway = { createItem } as unknown as CatalogGateway;

    expect(() =>
      validateChangeSet(
        {
          title: 'Already done',
          source: 'post_trip_review',
          commands: [],
          status: 'applied',
        },
        catalog,
      ),
    ).toThrow(CommandValidationError);

    // Second command is invalid (empty rule) -> first command must NOT execute
    const invalidBundle: ChangeSet = {
      title: 'Invalid bundle',
      source: 'post_trip_review',
      status: 'proposed',
      commands: [
        {
          type: 'item.create',
          payload: {
            name: 'Flashlight',
            kind: 'pack',
            default_location: null,
            is_container: false,
            qty_expr: null,
            due_offset_days: null,
            due_anchor: null,
            default_assignee: null,
          },
          summary: 'Create Flashlight',
        },
        {
          type: 'rule.create',
          payload: {
            when: null,
            include_module: null,
            include_item: null,
            set_setup: null,
            qty_override: null,
            enabled: true,
          },
          summary: 'Invalid empty rule',
        },
      ],
    };

    await expect(applyChangeSet(invalidBundle, catalog, gateway)).rejects.toThrow(
      CommandValidationError,
    );
    expect(createItem).not.toHaveBeenCalled();
  });

  it('dry-run validates per-command errors and allows applying when invalid commands are deselected', () => {
    const catalog = makeCatalog();
    const bundle: ChangeSet = {
      title: 'Mixed bundle',
      source: 'ai_assistant',
      status: 'proposed',
      commands: [
        {
          type: 'item.create',
          payload: {
            name: 'Headlamp',
            kind: 'pack',
            default_location: null,
            is_container: false,
            qty_expr: '1',
            due_offset_days: null,
            due_anchor: null,
            default_assignee: null,
          },
          summary: 'Create Headlamp',
        },
        {
          type: 'rule.create',
          payload: {
            when: null,
            include_module: null,
            include_item: null,
            set_setup: null,
            qty_override: null,
            enabled: true,
          },
          summary: 'Invalid empty rule',
        },
      ],
    };

    const allResult = dryRunValidateChangeSet(bundle, catalog);
    expect(allResult.valid).toBe(false);
    expect(allResult.bundleError).toBeNull();
    expect(allResult.commandErrors.has(0)).toBe(false);
    expect(allResult.commandErrors.has(1)).toBe(true);

    const onlyValidResult = dryRunValidateChangeSet(bundle, catalog, new Set([0]));
    expect(onlyValidResult.valid).toBe(true);
    expect(onlyValidResult.commandErrors.size).toBe(0);

    const emptySelection = dryRunValidateChangeSet(bundle, catalog, new Set());
    expect(emptySelection.valid).toBe(false);
    expect(emptySelection.bundleError).toMatch(/Select at least one command/i);

    const details = formatCommandDetails(bundle.commands[0], catalog);
    expect(details).toContain('Name: Headlamp');
    expect(details).toContain('Kind: pack');
  });

  it('chains destination.create -> trip.create -> lodging.create with tempId resolution', async () => {
    const catalog = { ...makeCatalog(), destinations: [] };
    const createDestination = vi.fn().mockResolvedValue({
      id: 'd_glacier_real',
      name: 'Apgar Campground',
      category: 'lodging',
      stance: 'recommended',
      tags: ['Glacier National Park'],
      recommended_by: '',
      url: '',
      address: '',
      latitude: 48.7596,
      longitude: -113.787,
      estimated_cost: null,
      estimated_cost_currency: 'USD',
      estimated_cost_unit: null,
      attributes: {},
      notes: '',
    });
    const createTrip = vi.fn().mockResolvedValue({
      id: 't_glacier_real',
      name: '2027 Glacier National Park',
    });
    const createLodging = vi.fn().mockResolvedValue({
      id: 'l_glacier_real',
      trip: 't_glacier_real',
      destination: 'd_glacier_real',
      name: 'Apgar Campground',
      kind: 'campground',
      status: 'planned',
      check_in: '2027-07-10',
      check_out: '2027-07-17',
    });

    const gateway = {
      createDestination,
      createTrip,
      createLodging,
    } as unknown as CatalogGateway;

    const cs: ChangeSet = {
      title: 'Draft 2027 Glacier Trip',
      source: 'mcp',
      status: 'proposed',
      commands: [
        {
          type: 'destination.create',
          payload: {
            tempId: '$dest_glacier',
            name: 'Apgar Campground',
            category: 'lodging',
            tags: ['Glacier National Park'],
            latitude: 48.7596,
            longitude: -113.787,
          },
          summary: 'Create place "Apgar Campground"',
        },
        {
          type: 'trip.create',
          payload: {
            tempId: '$trip_glacier',
            name: '2027 Glacier National Park',
            start: '2027-07-10',
            end: '2027-07-17',
            answers: { lodging: 'tent' },
            generate_list: true,
          },
          summary: 'Create trip "2027 Glacier National Park"',
        },
        {
          type: 'lodging.create',
          payload: {
            trip: '$trip_glacier',
            destination: '$dest_glacier',
            name: 'Apgar Campground',
            kind: 'campground',
            status: 'planned',
            check_in: '2027-07-10',
            check_out: '2027-07-17',
          },
          summary: 'Add Apgar Campground lodging',
        },
      ],
    };

    const dryRun = dryRunValidateChangeSet(cs, catalog);
    expect(dryRun.valid).toBe(true);

    const applied = await applyChangeSet(cs, catalog, gateway);
    expect(applied).toHaveLength(3);
    expect(createLodging).toHaveBeenCalledWith(
      expect.objectContaining({
        trip: 't_glacier_real',
        destination: 'd_glacier_real',
      }),
    );
  });

  it('rolls back earlier created records in reverse order when a later command fails', async () => {
    const catalog = { ...makeCatalog(), destinations: [] };
    const callOrder: string[] = [];

    const createDestination = vi.fn().mockImplementation(async () => {
      callOrder.push('createDestination');
      return {
        id: 'd_1',
        name: 'South Rim',
        category: 'park',
        stance: 'recommended',
        tags: ['Grand Canyon'],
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
      };
    });
    const deleteDestination = vi.fn().mockImplementation(async (id: string) => {
      callOrder.push(`deleteDestination:${id}`);
    });
    const createTrip = vi.fn().mockImplementation(async () => {
      callOrder.push('createTrip');
      return { id: 't_1', name: 'Grand Canyon 2027' };
    });
    const deleteTrip = vi.fn().mockImplementation(async (id: string) => {
      callOrder.push(`deleteTrip:${id}`);
    });
    const createLodging = vi.fn().mockRejectedValue(new Error('Simulated lodging failure'));

    const gateway = {
      createDestination,
      deleteDestination,
      createTrip,
      deleteTrip,
      createLodging,
    } as unknown as CatalogGateway;

    const cs: ChangeSet = {
      title: 'Grand Canyon Road Trip',
      source: 'ai_assistant',
      status: 'proposed',
      commands: [
        {
          type: 'destination.create',
          payload: { tempId: '$d1', name: 'South Rim', category: 'park' },
          summary: 'Create South Rim',
        },
        {
          type: 'trip.create',
          payload: { tempId: '$t1', name: 'Grand Canyon 2027' },
          summary: 'Create Grand Canyon 2027',
        },
        {
          type: 'lodging.create',
          payload: {
            trip: '$t1',
            destination: '$d1',
            name: 'South Rim Lodge',
            kind: 'hotel',
            status: 'planned',
            check_in: '2027-07-10',
            check_out: '2027-07-12',
          },
          summary: 'Add South Rim Lodge',
        },
      ],
    };

    await expect(applyChangeSet(cs, catalog, gateway)).rejects.toThrow('Simulated lodging failure');
    expect(callOrder).toEqual([
      'createDestination',
      'createTrip',
      'deleteTrip:t_1',
      'deleteDestination:d_1',
    ]);
  });

  it('chains lodging.create, transit.create, and tripDocument.update with tempId resolution and strips _meta', async () => {
    const catalog = makeCatalog();
    const createLodging = vi.fn().mockResolvedValue({ id: 'lodg_real_1' });
    const createTransit = vi
      .fn()
      .mockResolvedValueOnce({ id: 'tr_real_1' })
      .mockResolvedValueOnce({ id: 'tr_real_2' });
    const updateLodging = vi.fn().mockResolvedValue({ id: 'lodg_existing' });
    const updateTripDocument = vi.fn().mockResolvedValue({ id: 'doc_1' });

    const gateway = {
      createLodging,
      updateLodging,
      createTransit,
      updateTripDocument,
    } as unknown as CatalogGateway;

    const cs: ChangeSet = {
      title: 'Import Flight & Resort Confirmation',
      source: 'document_intake',
      status: 'proposed',
      commands: [
        {
          type: 'lodging.create',
          payload: {
            tempId: '$lodg_1',
            trip: 'trip_1',
            name: 'Coral Bay Resort',
            kind: 'resort',
            status: 'booked',
            check_in: '2027-02-27',
            check_out: '2027-03-06',
          },
          summary: 'Add Coral Bay Resort',
        },
        {
          type: 'transit.create',
          payload: {
            tempId: '$tr_1',
            trip: 'trip_1',
            mode: 'flight',
            title: 'SA 101 (AAA → BBB)',
            departure_date: '2027-02-26',
            to_lodging: '$lodg_1',
          },
          summary: 'Add outbound flight',
        },
        {
          type: 'transit.create',
          payload: {
            tempId: '$tr_2',
            trip: 'trip_1',
            mode: 'flight',
            title: 'SA 202 (BBB → AAA)',
            departure_date: '2027-03-06',
            from_lodging: '$lodg_1',
          },
          summary: 'Add return flight',
        },
        {
          type: 'lodging.update',
          payload: {
            id: 'lodg_existing',
            status: 'booked',
            confirmation_number: 'CONF-123',
            _meta: { before: { status: 'planned' } },
          },
          summary: 'Update existing stay',
        },
        {
          type: 'tripDocument.update',
          payload: {
            id: 'doc_1',
            title: 'Flight & Resort PDF',
            category: 'transport',
            lodgings: ['$lodg_1', 'lodg_existing'],
            transits: ['$tr_1', '$tr_2'],
          },
          summary: 'Link document to created records',
        },
      ],
    };

    await applyChangeSet(cs, catalog, gateway);

    expect(createTransit).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ to_lodging: 'lodg_real_1' }),
    );
    expect(createTransit).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ from_lodging: 'lodg_real_1' }),
    );
    expect(updateLodging).toHaveBeenCalledWith({
      id: 'lodg_existing',
      status: 'booked',
      confirmation_number: 'CONF-123',
    });
    expect(updateTripDocument).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'doc_1',
        lodgings: ['lodg_real_1', 'lodg_existing'],
        transits: ['tr_real_1', 'tr_real_2'],
      }),
    );
  });
});
