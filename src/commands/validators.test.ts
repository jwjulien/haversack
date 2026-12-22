import { describe, expect, it, vi } from 'vitest';
import { formatConditionSummary } from '@/engine';
import { dispatchCatalogCommand, type CatalogGateway } from './dispatch';
import { CommandValidationError } from './types';
import { validateCatalogCommand, type CatalogSnapshot } from './validators';

function makeSnapshot(): CatalogSnapshot {
  return {
    setups: [
      { id: 's_trailer', name: 'Trailer' },
      { id: 's_fly', name: 'Fly' },
    ],
    locations: [
      { id: 'loc_truck', name: 'Truck', parent: null, sort_order: 1 },
      { id: 'loc_backseat', name: 'Back Seat', parent: 'loc_truck', sort_order: 1 },
      { id: 'loc_underseat', name: 'Under Seat', parent: 'loc_backseat', sort_order: 1 },
    ],
    items: [
      {
        id: 'i_carryon',
        name: 'Carry-on',
        kind: 'pack',
        default_location: null,
        is_container: true,
        qty_expr: null,
        due_offset_days: null,
        due_anchor: null,
        default_assignee: null,
      },
      {
        id: 'i_shavekit',
        name: 'Shave Kit',
        kind: 'pack',
        default_location: { kind: 'item', id: 'i_carryon' },
        is_container: true,
        qty_expr: null,
        due_offset_days: null,
        due_anchor: null,
        default_assignee: null,
      },
      {
        id: 'i_toothbrush',
        name: 'Toothbrush',
        kind: 'pack',
        default_location: { kind: 'item', id: 'i_shavekit' },
        is_container: false,
        qty_expr: 'people',
        due_offset_days: null,
        due_anchor: null,
        default_assignee: null,
      },
    ],
    item_locations: [
      {
        id: 'il_1',
        item: 'i_toothbrush',
        setup: 's_trailer',
        target: { kind: 'location', id: 'loc_underseat' },
      },
    ],
    modules: [{ id: 'm_1', name: 'Personal Essentials', items: ['i_toothbrush'] }],
    questions: [
      {
        id: 'q_lodging',
        key: 'lodging',
        label: 'Lodging',
        type: 'single',
        options: [
          { value: 'trailer', label: 'Trailer' },
          { value: 'tent', label: 'Tent' },
        ],
        order: 1,
        show_when: null,
      },
    ],
    rules: [
      {
        id: 'r_1',
        when: { q: 'lodging', eq: 'trailer' },
        include_module: 'm_1',
        include_item: null,
        set_setup: 's_trailer',
        qty_override: null,
        enabled: true,
      },
    ],
  };
}

describe('catalog command validation', () => {
  it('rejects duplicate setup names and deleting referenced setups', () => {
    const snap = makeSnapshot();

    expect(() =>
      validateCatalogCommand(
        { type: 'setup.create', payload: { name: 'trailer' }, summary: 'Create trailer' },
        snap,
      ),
    ).toThrow(CommandValidationError);

    expect(() =>
      validateCatalogCommand(
        { type: 'setup.delete', payload: { id: 's_trailer' }, summary: 'Delete trailer' },
        snap,
      ),
    ).toThrow(/rule/i);

    // Unused setup can be deleted
    expect(() =>
      validateCatalogCommand(
        { type: 'setup.delete', payload: { id: 's_fly' }, summary: 'Delete fly' },
        snap,
      ),
    ).not.toThrow();
  });

  it('rejects cycles when reparenting locations and blocks deleting parent/referenced locations', () => {
    const snap = makeSnapshot();

    expect(() =>
      validateCatalogCommand(
        {
          type: 'location.update',
          payload: { id: 'loc_truck', name: 'Truck', parent: 'loc_underseat', sort_order: 1 },
          summary: 'Move Truck inside Under Seat',
        },
        snap,
      ),
    ).toThrow(/descendants/i);

    expect(() =>
      validateCatalogCommand(
        { type: 'location.delete', payload: { id: 'loc_truck' }, summary: 'Delete Truck' },
        snap,
      ),
    ).toThrow(/child location/i);

    expect(() =>
      validateCatalogCommand(
        { type: 'location.delete', payload: { id: 'loc_underseat' }, summary: 'Delete Under Seat' },
        snap,
      ),
    ).toThrow(/item location assignment/i);
  });

  it('rejects container cycles and non-container targets', () => {
    const snap = makeSnapshot();

    // Carry-on -> Shave Kit creates a cycle
    expect(() =>
      validateCatalogCommand(
        {
          type: 'itemLocation.set',
          payload: {
            item: 'i_carryon',
            setup: 's_fly',
            target: { kind: 'item', id: 'i_shavekit' },
          },
          summary: 'Cycle container',
        },
        snap,
      ),
    ).toThrow(/descendants/i);

    // Toothbrush is not a container
    expect(() =>
      validateCatalogCommand(
        {
          type: 'item.create',
          payload: {
            name: 'Floss',
            kind: 'pack',
            default_location: { kind: 'item', id: 'i_toothbrush' },
            is_container: false,
            qty_expr: null,
            due_offset_days: null,
            due_anchor: null,
            default_assignee: null,
          },
          summary: 'Invalid container target',
        },
        snap,
      ),
    ).toThrow(/not marked as a Container/i);
  });

  it('blocks deleting items referenced by modules or holding child items', () => {
    const snap = makeSnapshot();

    expect(() =>
      validateCatalogCommand(
        { type: 'item.delete', payload: { id: 'i_toothbrush' }, summary: 'Delete Toothbrush' },
        snap,
      ),
    ).toThrow(/Personal Essentials/);

    expect(() =>
      validateCatalogCommand(
        { type: 'item.delete', payload: { id: 'i_shavekit' }, summary: 'Delete Shave Kit' },
        snap,
      ),
    ).toThrow(/stored inside it/i);
  });

  it('dispatches valid commands to the gateway after validation', async () => {
    const snap = makeSnapshot();
    const createSetup = vi.fn().mockResolvedValue({ id: 's_tent', name: 'Tent' });
    const gateway = { createSetup } as unknown as CatalogGateway;

    const result = await dispatchCatalogCommand(
      { type: 'setup.create', payload: { name: 'Tent' }, summary: 'Create Tent' },
      snap,
      gateway,
    );

    expect(createSetup).toHaveBeenCalledWith({ name: 'Tent' });
    expect(result).toEqual({ id: 's_tent', name: 'Tent' });
  });

  it('validates modules, questions, rules, and formats condition summaries', () => {
    const snap = makeSnapshot();

    // Deleting a module referenced by a rule is blocked
    expect(() =>
      validateCatalogCommand(
        { type: 'module.delete', payload: { id: 'm_1' }, summary: 'Delete module' },
        snap,
      ),
    ).toThrow(/rule/i);

    // Deleting or renaming a question key referenced by a rule is blocked
    expect(() =>
      validateCatalogCommand(
        { type: 'question.delete', payload: { id: 'q_lodging' }, summary: 'Delete lodging' },
        snap,
      ),
    ).toThrow(/reference it/i);

    expect(() =>
      validateCatalogCommand(
        {
          type: 'question.create',
          payload: {
            key: 'Bad Key!',
            label: 'Bad',
            type: 'bool',
            order: 2,
            show_when: null,
          },
          summary: 'Bad key',
        },
        snap,
      ),
    ).toThrow(/lowercase/i);

    // Rule must specify at least one outcome
    expect(() =>
      validateCatalogCommand(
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
          summary: 'Empty rule',
        },
        snap,
      ),
    ).toThrow(/at least one outcome/i);

    // Human-readable condition summary
    expect(formatConditionSummary(null, snap.questions)).toBe('Always');
    expect(
      formatConditionSummary(
        { all: [{ q: 'lodging', eq: 'trailer' }, { var: 'duration_days', gt: 4 }] },
        snap.questions,
      ),
    ).toBe('lodging = "trailer" AND duration_days > 4');

    // Valid and invalid question auto-suggestion rules
    expect(() =>
      validateCatalogCommand(
        {
          type: 'question.create',
          payload: {
            key: 'laundry',
            label: 'Laundry available?',
            type: 'bool',
            order: 2,
            show_when: null,
            suggest_from: [
              { source: 'attribute', scope: 'lodging', key: 'Laundry', op: 'truthy', suggest: true },
            ],
          },
          summary: 'Create laundry question',
        },
        snap,
      ),
    ).not.toThrow();

    expect(() =>
      validateCatalogCommand(
        {
          type: 'question.create',
          payload: {
            key: 'bad_suggest',
            label: 'Bad suggest',
            type: 'single',
            options: [{ value: 'a', label: 'A' }],
            order: 3,
            show_when: null,
            suggest_from: [{ source: 'lodging_kind', kind: 'hotel', suggest: 'nonexistent' }],
          },
          summary: 'Bad suggest target',
        },
        snap,
      ),
    ).toThrow(/match one of the question's options/i);

    expect(() =>
      validateCatalogCommand(
        {
          type: 'question.create',
          payload: {
            key: 'rain_gear',
            label: 'Rain Gear',
            type: 'bool',
            order: 4,
            show_when: null,
            suggest_from: [
              { source: 'climate', metric: 'rain_chance_pct', op: 'gte', threshold: 40, suggest: true },
            ],
          },
          summary: 'Valid climate suggest rule',
        },
        snap,
      ),
    ).not.toThrow();

    expect(() =>
      validateCatalogCommand(
        {
          type: 'question.create',
          payload: {
            key: 'bad_climate',
            label: 'Bad Climate',
            type: 'bool',
            order: 5,
            show_when: null,
            suggest_from: [
              { source: 'climate', metric: 'expected_low_f', op: 'lt', threshold: Number.NaN, suggest: true },
            ],
          },
          summary: 'Invalid climate threshold',
        },
        snap,
      ),
    ).toThrow(/numeric threshold/i);
  });
});
