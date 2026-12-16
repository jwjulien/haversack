import { describe, expect, it } from 'vitest';
import { AUTO_CONTAINER_SOURCE, generateTripEntries } from './generate';
import { buildLocationIndex, wouldCreateLocationCycle } from './locations';
import type { GenerationCatalog, Item, Location } from './types';

function makeItem(overrides: Partial<Item> & Pick<Item, 'id' | 'name'>): Item {
  return {
    kind: 'pack',
    default_location: null,
    is_container: false,
    qty_expr: null,
    due_offset_days: null,
    due_anchor: null,
    default_assignee: null,
    ...overrides,
  };
}

function makeCatalog(): GenerationCatalog {
  const locations: Location[] = [
    { id: 'loc_truck', name: 'Truck', parent: null, sort_order: 1 },
    { id: 'loc_backseat', name: 'Back Seat', parent: 'loc_truck', sort_order: 1 },
    { id: 'loc_trailer', name: 'Trailer', parent: null, sort_order: 2 },
    { id: 'loc_bath', name: 'Bathroom Cabinet', parent: 'loc_trailer', sort_order: 1 },
  ];

  const items: Item[] = [
    makeItem({
      id: 'item_carryon',
      name: 'Carry-on',
      is_container: true,
    }),
    makeItem({
      id: 'item_shavekit',
      name: 'Shave Kit',
      is_container: true,
      default_location: { kind: 'item', id: 'item_carryon' },
    }),
    makeItem({
      id: 'item_toothbrush',
      name: 'Toothbrush',
      qty_expr: 'people',
      default_location: { kind: 'item', id: 'item_shavekit' },
    }),
    makeItem({
      id: 'item_socks',
      name: 'Socks',
      qty_expr: 'nights + 1',
    }),
    makeItem({
      id: 'item_dogbag',
      name: 'Dog Bag',
      is_container: true,
      default_location: { kind: 'location', id: 'loc_backseat' },
    }),
    makeItem({
      id: 'item_poobags',
      name: 'Poo Bags',
      default_location: { kind: 'item', id: 'item_dogbag' },
    }),
    makeItem({
      id: 'item_backcountry_stove',
      name: 'Backcountry Stove',
    }),
    makeItem({
      id: 'task_mail_hold',
      name: 'Schedule Mail Hold',
      kind: 'task',
      due_anchor: 'departure',
      due_offset_days: -7,
      default_assignee: 'u_jared',
    }),
    makeItem({
      id: 'task_dump_tanks',
      name: 'Dump Holding Tanks',
      kind: 'task',
      due_anchor: 'return',
      due_offset_days: 0,
      default_assignee: 'u_jared',
    }),
  ];

  return {
    items,
    locations,
    setups: [
      { id: 'setup_trailer', name: 'Trailer' },
      { id: 'setup_fly', name: 'Fly' },
    ],
    item_locations: [
      {
        id: 'il_tb_trailer',
        item: 'item_toothbrush',
        setup: 'setup_trailer',
        target: { kind: 'location', id: 'loc_bath' },
      },
    ],
    modules: [
      { id: 'mod_essentials', name: 'Personal Essentials', items: ['item_toothbrush', 'item_socks'] },
      { id: 'mod_extra_socks', name: 'Cold Weather', items: ['item_socks'] },
      { id: 'mod_dog', name: 'Dog – Traveling', items: ['item_poobags'] },
      { id: 'mod_trailer', name: 'Trailer Core', items: ['task_dump_tanks'] },
      { id: 'mod_hike_in', name: 'Hike-in Gear', items: ['item_backcountry_stove'] },
    ],
    questions: [
      { id: 'q1', key: 'lodging', label: 'Lodging', type: 'single', order: 1, show_when: null },
      {
        id: 'q2',
        key: 'camp_access',
        label: 'Camp Access',
        type: 'single',
        order: 2,
        show_when: { q: 'lodging', eq: 'tent' },
      },
      { id: 'q3', key: 'dog', label: 'Dog', type: 'single', order: 3, show_when: null },
    ],
    rules: [
      {
        id: 'r_always',
        name: 'Always essentials',
        when: null,
        include_module: 'mod_essentials',
        include_item: null,
        set_setup: null,
        qty_override: null,
        enabled: true,
      },
      {
        id: 'r_cold_socks',
        name: 'Extra socks',
        when: { q: 'cold', is_true: true },
        include_module: 'mod_extra_socks',
        include_item: null,
        set_setup: null,
        qty_override: 'nights + 3',
        enabled: true,
      },
      {
        id: 'r_trailer',
        name: 'Trailer setup',
        when: { q: 'lodging', eq: 'trailer' },
        include_module: 'mod_trailer',
        include_item: null,
        set_setup: 'setup_trailer',
        qty_override: null,
        enabled: true,
      },
      {
        id: 'r_fly',
        name: 'Fly setup',
        when: { q: 'lodging', eq: 'fly' },
        include_module: null,
        include_item: null,
        set_setup: 'setup_fly',
        qty_override: null,
        enabled: true,
      },
      {
        id: 'r_dog',
        name: 'Dog traveling',
        when: { q: 'dog', eq: 'travel' },
        include_module: 'mod_dog',
        include_item: null,
        set_setup: null,
        qty_override: null,
        enabled: true,
      },
      {
        id: 'r_hike_in',
        name: 'Hike-in',
        when: { q: 'camp_access', eq: 'hike_in' },
        include_module: 'mod_hike_in',
        include_item: null,
        set_setup: null,
        qty_override: null,
        enabled: true,
      },
      {
        id: 'r_mail_hold',
        name: 'Long Trip Mail Hold',
        when: { var: 'duration_days', gt: 4 },
        include_module: null,
        include_item: 'task_mail_hold',
        set_setup: null,
        qty_override: null,
        enabled: true,
      },
      {
        id: 'r_disabled',
        name: 'Disabled rule',
        when: null,
        include_module: 'mod_hike_in',
        include_item: null,
        set_setup: null,
        qty_override: null,
        enabled: false,
      },
    ],
  };
}

describe('generateTripEntries', () => {
  it('deduplicates items across modules, merges sources, keeps max qty, and skips hidden questions and disabled rules', () => {
    const catalog = makeCatalog();
    const result = generateTripEntries(
      {
        name: '2026 Burt Lake',
        start: '2026-07-24',
        end: '2026-07-28',
        members: ['u_jared', 'u_lani'],
        answers: {
          lodging: 'trailer',
          camp_access: 'hike_in', // hidden because lodging != 'tent'
          dog: 'travel',
          cold: true,
        },
      },
      catalog,
    );

    expect(result.setupId).toBe('setup_trailer');

    // Hidden question & disabled rule must not include Backcountry Stove
    expect(result.entries.find((e) => e.item === 'item_backcountry_stove')).toBeUndefined();

    // Socks included by both Personal Essentials (nights + 1 = 5) and Cold Weather (nights + 3 = 7)
    const socks = result.entries.find((e) => e.item === 'item_socks');
    expect(socks).toMatchObject({
      qty: 7,
      sources: ['Personal Essentials', 'Cold Weather'],
    });

    // Toothbrush uses setup_trailer override -> Trailer > Bathroom Cabinet
    const toothbrush = result.entries.find((e) => e.item === 'item_toothbrush');
    expect(toothbrush).toMatchObject({
      qty: 2,
      location_path: ['Trailer', 'Bathroom Cabinet'],
    });

    // Poo Bags -> Dog Bag -> Truck > Back Seat, and Dog Bag is auto-injected
    const pooBags = result.entries.find((e) => e.item === 'item_poobags');
    expect(pooBags?.location_path).toEqual(['Truck', 'Back Seat', 'Dog Bag']);

    const dogBag = result.entries.find((e) => e.item === 'item_dogbag');
    expect(dogBag).toMatchObject({
      qty: 1,
      location_path: ['Truck', 'Back Seat'],
      sources: [AUTO_CONTAINER_SOURCE],
    });

    // Tasks get computed due dates and default assignee
    const mailHold = result.entries.find((e) => e.item === 'task_mail_hold');
    expect(mailHold).toMatchObject({
      kind: 'task',
      due: '2026-07-17',
      assignee: 'u_jared',
      sources: ['Long Trip Mail Hold'],
    });

    const dumpTanks = result.entries.find((e) => e.item === 'task_dump_tanks');
    expect(dumpTanks).toMatchObject({
      kind: 'task',
      due: '2026-07-28',
      assignee: 'u_jared',
    });
  });

  it('recursively injects nested containers when using default_location fallback', () => {
    const catalog = makeCatalog();
    const result = generateTripEntries(
      {
        name: 'Fly Trip',
        start: '2026-09-10',
        end: '2026-09-12',
        members: ['u_jared'],
        answers: { lodging: 'fly' },
      },
      catalog,
    );

    expect(result.setupId).toBe('setup_fly');

    const toothbrush = result.entries.find((e) => e.item === 'item_toothbrush');
    expect(toothbrush?.location_path).toEqual(['Carry-on', 'Shave Kit']);

    const shaveKit = result.entries.find((e) => e.item === 'item_shavekit');
    expect(shaveKit).toMatchObject({
      location_path: ['Carry-on'],
      sources: [AUTO_CONTAINER_SOURCE],
    });

    const carryOn = result.entries.find((e) => e.item === 'item_carryon');
    expect(carryOn).toMatchObject({
      location_path: [],
      sources: [AUTO_CONTAINER_SOURCE],
    });
  });

  it('detects potential container location cycles', () => {
    const catalog = makeCatalog();
    const index = buildLocationIndex(catalog.items, catalog.locations, catalog.item_locations);

    // Carry-on -> Shave Kit would cycle because Shave Kit -> Carry-on
    expect(
      wouldCreateLocationCycle(
        'item_carryon',
        { kind: 'item', id: 'item_shavekit' },
        'setup_fly',
        index,
      ),
    ).toBe(true);

    // Self-containment is a cycle
    expect(
      wouldCreateLocationCycle(
        'item_shavekit',
        { kind: 'item', id: 'item_shavekit' },
        'setup_fly',
        index,
      ),
    ).toBe(true);
  });

  it('propagates default_assignee from catalog pack items onto generated TripEntries', () => {
    const catalog = makeCatalog();
    catalog.items = catalog.items.map((item) =>
      item.id === 'item_toothbrush' ? { ...item, default_assignee: 'user_jared' } : item,
    );

    const result = generateTripEntries(
      {
        name: 'Quick Trip',
        start: '2026-08-01',
        end: '2026-08-03',
        members: ['user_jared', 'user_lani'],
        answers: { lodging: 'fly' },
      },
      catalog,
    );

    const toothbrush = result.entries.find((e) => e.item === 'item_toothbrush');
    const socks = result.entries.find((e) => e.item === 'item_socks');
    expect(toothbrush?.assignee).toBe('user_jared');
    expect(socks?.assignee).toBeNull();
  });
});
