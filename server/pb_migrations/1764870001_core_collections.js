/// <reference path="../pb_data/types.d.ts" />

/**
 * Create Haversack core V1 collections:
 * - Shared catalog (all authenticated users): setups, locations, items, item_locations, modules, questions, rules
 * - Member-scoped trips: trips, trip_entries
 */
migrate(
  (app) => {
    const AUTH_ONLY = "@request.auth.id != ''";
    const TRIP_MEMBER = "@request.auth.id != '' && members.id ?= @request.auth.id";
    const TRIP_ENTRY_MEMBER = "@request.auth.id != '' && trip.members.id ?= @request.auth.id";

    const users = app.findCollectionByNameOrId('users');

    // 1. setups
    const setups = new Collection({
      type: 'base',
      name: 'setups',
      listRule: AUTH_ONLY,
      viewRule: AUTH_ONLY,
      createRule: AUTH_ONLY,
      updateRule: AUTH_ONLY,
      deleteRule: AUTH_ONLY,
      fields: [
        new TextField({ name: 'name', required: true, max: 120 }),
        new TextField({ name: 'description', max: 1000 }),
      ],
      indexes: ['CREATE UNIQUE INDEX idx_setups_name ON setups (name)'],
    });
    app.save(setups);

    // 2. locations (self-referential parent added after initial save)
    const locations = new Collection({
      type: 'base',
      name: 'locations',
      listRule: AUTH_ONLY,
      viewRule: AUTH_ONLY,
      createRule: AUTH_ONLY,
      updateRule: AUTH_ONLY,
      deleteRule: AUTH_ONLY,
      fields: [
        new TextField({ name: 'name', required: true, max: 120 }),
        new NumberField({ name: 'sort_order' }),
      ],
    });
    app.save(locations);

    locations.fields.add(
      new RelationField({
        name: 'parent',
        collectionId: locations.id,
        maxSelect: 1,
      }),
    );
    app.save(locations);

    // 3. items (self-referential default_container added after initial save)
    const items = new Collection({
      type: 'base',
      name: 'items',
      listRule: AUTH_ONLY,
      viewRule: AUTH_ONLY,
      createRule: AUTH_ONLY,
      updateRule: AUTH_ONLY,
      deleteRule: AUTH_ONLY,
      fields: [
        new TextField({ name: 'name', required: true, max: 160 }),
        new SelectField({
          name: 'kind',
          required: true,
          maxSelect: 1,
          values: ['pack', 'task'],
        }),
        new RelationField({
          name: 'default_location',
          collectionId: locations.id,
          maxSelect: 1,
        }),
        new BoolField({ name: 'is_container' }),
        new TextField({ name: 'qty_expr', max: 120 }),
        new TextField({ name: 'notes', max: 2000 }),
        new JSONField({ name: 'tags' }),
        new NumberField({ name: 'due_offset_days' }),
        new SelectField({
          name: 'due_anchor',
          maxSelect: 1,
          values: ['departure', 'return'],
        }),
        new RelationField({
          name: 'default_assignee',
          collectionId: users.id,
          maxSelect: 1,
        }),
      ],
    });
    app.save(items);

    items.fields.add(
      new RelationField({
        name: 'default_container',
        collectionId: items.id,
        maxSelect: 1,
      }),
    );
    app.save(items);

    // 4. item_locations (setup-aware overrides pointing to either a location or a container item)
    const itemLocations = new Collection({
      type: 'base',
      name: 'item_locations',
      listRule: AUTH_ONLY,
      viewRule: AUTH_ONLY,
      createRule: AUTH_ONLY,
      updateRule: AUTH_ONLY,
      deleteRule: AUTH_ONLY,
      fields: [
        new RelationField({
          name: 'item',
          collectionId: items.id,
          required: true,
          cascadeDelete: true,
          maxSelect: 1,
        }),
        new RelationField({
          name: 'setup',
          collectionId: setups.id,
          required: true,
          cascadeDelete: true,
          maxSelect: 1,
        }),
        new RelationField({
          name: 'target_location',
          collectionId: locations.id,
          maxSelect: 1,
        }),
        new RelationField({
          name: 'target_container',
          collectionId: items.id,
          maxSelect: 1,
        }),
      ],
      indexes: [
        'CREATE UNIQUE INDEX idx_item_locations_item_setup ON item_locations (item, setup)',
      ],
    });
    app.save(itemLocations);

    // 5. modules
    const modules = new Collection({
      type: 'base',
      name: 'modules',
      listRule: AUTH_ONLY,
      viewRule: AUTH_ONLY,
      createRule: AUTH_ONLY,
      updateRule: AUTH_ONLY,
      deleteRule: AUTH_ONLY,
      fields: [
        new TextField({ name: 'name', required: true, max: 160 }),
        new TextField({ name: 'description', max: 1000 }),
        new RelationField({
          name: 'items',
          collectionId: items.id,
          maxSelect: 999,
        }),
      ],
      indexes: ['CREATE UNIQUE INDEX idx_modules_name ON modules (name)'],
    });
    app.save(modules);

    // 6. questions
    const questions = new Collection({
      type: 'base',
      name: 'questions',
      listRule: AUTH_ONLY,
      viewRule: AUTH_ONLY,
      createRule: AUTH_ONLY,
      updateRule: AUTH_ONLY,
      deleteRule: AUTH_ONLY,
      fields: [
        new TextField({
          name: 'key',
          required: true,
          max: 80,
          pattern: '^[a-z][a-z0-9_]*$',
        }),
        new TextField({ name: 'label', required: true, max: 200 }),
        new SelectField({
          name: 'type',
          required: true,
          maxSelect: 1,
          values: ['bool', 'single', 'multi', 'number'],
        }),
        new JSONField({ name: 'options' }),
        new JSONField({ name: 'default_value' }),
        new NumberField({ name: 'order' }),
        new JSONField({ name: 'show_when' }),
      ],
      indexes: ['CREATE UNIQUE INDEX idx_questions_key ON questions (key)'],
    });
    app.save(questions);

    // 7. rules
    const rules = new Collection({
      type: 'base',
      name: 'rules',
      listRule: AUTH_ONLY,
      viewRule: AUTH_ONLY,
      createRule: AUTH_ONLY,
      updateRule: AUTH_ONLY,
      deleteRule: AUTH_ONLY,
      fields: [
        new TextField({ name: 'name', max: 160 }),
        new JSONField({ name: 'when' }),
        new RelationField({
          name: 'include_module',
          collectionId: modules.id,
          maxSelect: 1,
        }),
        new RelationField({
          name: 'include_item',
          collectionId: items.id,
          maxSelect: 1,
        }),
        new RelationField({
          name: 'set_setup',
          collectionId: setups.id,
          maxSelect: 1,
        }),
        new TextField({ name: 'qty_override', max: 120 }),
        new BoolField({ name: 'enabled' }),
        new NumberField({ name: 'sort_order' }),
      ],
    });
    app.save(rules);

    // 8. trips (member-scoped)
    const trips = new Collection({
      type: 'base',
      name: 'trips',
      listRule: TRIP_MEMBER,
      viewRule: TRIP_MEMBER,
      createRule:
        "@request.auth.id != '' && @request.body.members:isset = true && @request.body.members ?= @request.auth.id",
      updateRule: TRIP_MEMBER,
      deleteRule: TRIP_MEMBER,
      fields: [
        new TextField({ name: 'name', required: true, max: 200 }),
        new TextField({ name: 'start', max: 10 }),
        new TextField({ name: 'end', max: 10 }),
        new RelationField({
          name: 'members',
          collectionId: users.id,
          required: true,
          maxSelect: 50,
        }),
        new JSONField({ name: 'answers' }),
        new RelationField({
          name: 'setup',
          collectionId: setups.id,
          maxSelect: 1,
        }),
        new SelectField({
          name: 'status',
          required: true,
          maxSelect: 1,
          values: ['idea', 'planning', 'active', 'done'],
        }),
        new TextField({ name: 'notes', max: 20000 }),
      ],
    });
    app.save(trips);

    // 9. trip_entries (member-scoped via parent trip)
    const tripEntries = new Collection({
      type: 'base',
      name: 'trip_entries',
      listRule: TRIP_ENTRY_MEMBER,
      viewRule: TRIP_ENTRY_MEMBER,
      createRule: TRIP_ENTRY_MEMBER,
      updateRule: TRIP_ENTRY_MEMBER,
      deleteRule: TRIP_ENTRY_MEMBER,
      fields: [
        new RelationField({
          name: 'trip',
          collectionId: trips.id,
          required: true,
          cascadeDelete: true,
          maxSelect: 1,
        }),
        new RelationField({
          name: 'item',
          collectionId: items.id,
          maxSelect: 1,
        }),
        new TextField({ name: 'name', required: true, max: 200 }),
        new SelectField({
          name: 'kind',
          required: true,
          maxSelect: 1,
          values: ['pack', 'task'],
        }),
        new NumberField({ name: 'qty', required: true, min: 1 }),
        new JSONField({ name: 'location_path' }),
        new JSONField({ name: 'sources' }),
        new SelectField({
          name: 'state',
          required: true,
          maxSelect: 1,
          values: ['pending', 'done', 'skipped'],
        }),
        new BoolField({ name: 'added_late' }),
        new TextField({ name: 'skip_reason', max: 500 }),
        new RelationField({
          name: 'assignee',
          collectionId: users.id,
          maxSelect: 1,
        }),
        new TextField({ name: 'due', max: 10 }),
        new RelationField({
          name: 'updated_by',
          collectionId: users.id,
          maxSelect: 1,
        }),
      ],
      indexes: ['CREATE INDEX idx_trip_entries_trip_kind ON trip_entries (trip, kind)'],
    });
    app.save(tripEntries);
  },
  (app) => {
    const names = [
      'trip_entries',
      'trips',
      'rules',
      'questions',
      'modules',
      'item_locations',
      'items',
      'locations',
      'setups',
    ];
    for (const name of names) {
      try {
        const col = app.findCollectionByNameOrId(name);
        app.delete(col);
      } catch {
        // ignore if already deleted
      }
    }
  },
);
