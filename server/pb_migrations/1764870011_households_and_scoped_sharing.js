/// <reference path="../pb_data/types.d.ts" />

/**
 * Multi-User Households and Scoped Sharing:
 * - Creates `households` (with private `home_label`, `home_latitude`, `home_longitude`)
 *   and `trip_list_configs` (per-household Order Form answers & setup on a Trip).
 * - Adds `household` ownership to catalog collections, `change_sets`, `destinations`,
 *   `trips`, `trip_entries`, and optional `household` attribution on `transits`.
 * - Adds live role-based sharing (`owner`, `editor`, `viewer`) on `trips` and `destinations`
 *   (supporting both Household-level and User-level shares).
 * - Automatically backfills existing single-family data into a default "Primary Household"
 *   with zero data loss, and updates unique indexes & PocketBase API rules.
 */
migrate(
  (app) => {
    const users = app.findCollectionByNameOrId('users');
    const setups = app.findCollectionByNameOrId('setups');
    const locations = app.findCollectionByNameOrId('locations');
    const items = app.findCollectionByNameOrId('items');
    const itemLocations = app.findCollectionByNameOrId('item_locations');
    const modules = app.findCollectionByNameOrId('modules');
    const questions = app.findCollectionByNameOrId('questions');
    const rules = app.findCollectionByNameOrId('rules');
    const changeSets = app.findCollectionByNameOrId('change_sets');
    const destinations = app.findCollectionByNameOrId('destinations');
    const spots = app.findCollectionByNameOrId('spots');
    const trips = app.findCollectionByNameOrId('trips');
    const tripEntries = app.findCollectionByNameOrId('trip_entries');
    const visits = app.findCollectionByNameOrId('visits');
    const lodgings = app.findCollectionByNameOrId('lodgings');
    const transits = app.findCollectionByNameOrId('transits');
    const journalEntries = app.findCollectionByNameOrId('journal_entries');
    const tripPhotos = app.findCollectionByNameOrId('trip_photos');
    const budgetCategories = app.findCollectionByNameOrId('budget_categories');
    const expenses = app.findCollectionByNameOrId('expenses');
    const tripDocuments = app.findCollectionByNameOrId('trip_documents');

    const HH_MEMBER = "@request.auth.id != '' && members.id ?= @request.auth.id";
    const HH_OWNED = "@request.auth.id != '' && household.members.id ?= @request.auth.id";

    const DEST_READ =
      "@request.auth.id != '' && (" +
      'household.members.id ?= @request.auth.id || ' +
      'shared_editor_households.members.id ?= @request.auth.id || ' +
      'shared_viewer_households.members.id ?= @request.auth.id || ' +
      'shared_editors.id ?= @request.auth.id || ' +
      'shared_viewers.id ?= @request.auth.id)';
    const DEST_EDIT =
      "@request.auth.id != '' && (" +
      'household.members.id ?= @request.auth.id || ' +
      'shared_editor_households.members.id ?= @request.auth.id || ' +
      'shared_editors.id ?= @request.auth.id)';
    const DEST_OWNER = HH_OWNED;

    const SPOT_READ =
      "@request.auth.id != '' && (" +
      'destination.household.members.id ?= @request.auth.id || ' +
      'destination.shared_editor_households.members.id ?= @request.auth.id || ' +
      'destination.shared_viewer_households.members.id ?= @request.auth.id || ' +
      'destination.shared_editors.id ?= @request.auth.id || ' +
      'destination.shared_viewers.id ?= @request.auth.id)';
    const SPOT_EDIT =
      "@request.auth.id != '' && (" +
      'destination.household.members.id ?= @request.auth.id || ' +
      'destination.shared_editor_households.members.id ?= @request.auth.id || ' +
      'destination.shared_editors.id ?= @request.auth.id)';

    const TRIP_READ =
      "@request.auth.id != '' && (" +
      'household.members.id ?= @request.auth.id || ' +
      'owners.id ?= @request.auth.id || ' +
      'editors.id ?= @request.auth.id || ' +
      'viewers.id ?= @request.auth.id || ' +
      'shared_editor_households.members.id ?= @request.auth.id || ' +
      'shared_viewer_households.members.id ?= @request.auth.id)';
    const TRIP_EDIT =
      "@request.auth.id != '' && (" +
      'household.members.id ?= @request.auth.id || ' +
      'owners.id ?= @request.auth.id || ' +
      'editors.id ?= @request.auth.id || ' +
      'shared_editor_households.members.id ?= @request.auth.id)';
    const TRIP_OWNER =
      "@request.auth.id != '' && (household.members.id ?= @request.auth.id || owners.id ?= @request.auth.id)";

    const TRIP_CHILD_READ =
      "@request.auth.id != '' && (" +
      'trip.household.members.id ?= @request.auth.id || ' +
      'trip.owners.id ?= @request.auth.id || ' +
      'trip.editors.id ?= @request.auth.id || ' +
      'trip.viewers.id ?= @request.auth.id || ' +
      'trip.shared_editor_households.members.id ?= @request.auth.id || ' +
      'trip.shared_viewer_households.members.id ?= @request.auth.id)';
    const TRIP_CHILD_EDIT =
      "@request.auth.id != '' && (" +
      'trip.household.members.id ?= @request.auth.id || ' +
      'trip.owners.id ?= @request.auth.id || ' +
      'trip.editors.id ?= @request.auth.id || ' +
      'trip.shared_editor_households.members.id ?= @request.auth.id)';

    const TRIP_HH_LIST_RULE =
      "@request.auth.id != '' && household.members.id ?= @request.auth.id && (" +
      'trip.household.members.id ?= @request.auth.id || ' +
      'trip.owners.id ?= @request.auth.id || ' +
      'trip.editors.id ?= @request.auth.id || ' +
      'trip.viewers.id ?= @request.auth.id || ' +
      'trip.shared_editor_households.members.id ?= @request.auth.id || ' +
      'trip.shared_viewer_households.members.id ?= @request.auth.id)';

    // 1. Create `households` collection (private to members)
    const households = new Collection({
      type: 'base',
      name: 'households',
      listRule: HH_MEMBER,
      viewRule: HH_MEMBER,
      createRule: "@request.auth.id != ''",
      updateRule: HH_MEMBER,
      deleteRule: null,
    });
    households.fields.add(new TextField({ name: 'name', required: true, max: 120 }));
    households.fields.add(
      new RelationField({
        name: 'members',
        collectionId: users.id,
        required: true,
        maxSelect: 50,
      }),
    );
    households.fields.add(
      new RelationField({
        name: 'created_by',
        collectionId: users.id,
        maxSelect: 1,
      }),
    );
    households.fields.add(new TextField({ name: 'home_label', max: 160 }));
    households.fields.add(new NumberField({ name: 'home_latitude', min: -90, max: 90 }));
    households.fields.add(new NumberField({ name: 'home_longitude', min: -180, max: 180 }));
    households.fields.add(new AutodateField({ name: 'created', onCreate: true, onUpdate: false }));
    households.fields.add(new AutodateField({ name: 'updated', onCreate: true, onUpdate: true }));
    app.save(households);

    // 2. Create default "Primary Household" if any users exist
    let defaultHouseholdId = '';
    try {
      const existingUsers = app.findAllRecords(users);
      if (existingUsers.length > 0) {
        const hhRec = new Record(households);
        hhRec.set('name', 'Primary Household');
        hhRec.set(
          'members',
          existingUsers.map((u) => u.id),
        );
        hhRec.set('created_by', existingUsers[0].id);
        app.save(hhRec);
        defaultHouseholdId = hhRec.id;
      }
    } catch {
      defaultHouseholdId = '';
    }

    // Helper: add optional household relation, backfill all existing records, then mark required
    function addAndBackfillHousehold(col, rulesConfig, indexUpdater) {
      if (!col.fields.getByName('household')) {
        col.fields.add(
          new RelationField({
            name: 'household',
            collectionId: households.id,
            required: false,
            maxSelect: 1,
          }),
        );
        app.save(col);
      }

      if (defaultHouseholdId) {
        try {
          const recs = app.findAllRecords(col);
          for (const rec of recs) {
            if (!rec.getString('household')) {
              rec.set('household', defaultHouseholdId);
              app.save(rec);
            }
          }
        } catch {
          // ignore if empty
        }
      }

      const fresh = app.findCollectionByNameOrId(col.id);
      const hhField = fresh.fields.getByName('household');
      if (hhField) {
        hhField.required = true;
      }
      if (rulesConfig) {
        fresh.listRule = rulesConfig.listRule;
        fresh.viewRule = rulesConfig.viewRule;
        fresh.createRule = rulesConfig.createRule;
        fresh.updateRule = rulesConfig.updateRule;
        fresh.deleteRule = rulesConfig.deleteRule;
      }
      if (indexUpdater) {
        fresh.indexes = indexUpdater(fresh.indexes || []);
      }
      app.save(fresh);
      return fresh;
    }

    const hhOwnedRules = {
      listRule: HH_OWNED,
      viewRule: HH_OWNED,
      createRule: HH_OWNED,
      updateRule: HH_OWNED,
      deleteRule: HH_OWNED,
    };

    // 3. Scope catalog collections + change_sets to household
    addAndBackfillHousehold(setups, hhOwnedRules, (idxs) => [
      ...idxs.filter((i) => !i.includes('idx_setups_name')),
      'CREATE UNIQUE INDEX idx_setups_household_name ON setups (household, name)',
    ]);
    addAndBackfillHousehold(locations, hhOwnedRules, (idxs) => [
      ...idxs,
      'CREATE INDEX idx_locations_household ON locations (household)',
    ]);
    addAndBackfillHousehold(items, hhOwnedRules, (idxs) => [
      ...idxs,
      'CREATE INDEX idx_items_household ON items (household)',
    ]);
    addAndBackfillHousehold(itemLocations, hhOwnedRules, (idxs) => [
      ...idxs,
      'CREATE INDEX idx_item_locations_household ON item_locations (household)',
    ]);
    addAndBackfillHousehold(modules, hhOwnedRules, (idxs) => [
      ...idxs.filter((i) => !i.includes('idx_modules_name')),
      'CREATE UNIQUE INDEX idx_modules_household_name ON modules (household, name)',
    ]);
    addAndBackfillHousehold(questions, hhOwnedRules, (idxs) => [
      ...idxs.filter((i) => !i.includes('idx_questions_key')),
      'CREATE UNIQUE INDEX idx_questions_household_key ON questions (household, key)',
    ]);
    addAndBackfillHousehold(rules, hhOwnedRules, (idxs) => [
      ...idxs,
      'CREATE INDEX idx_rules_household ON rules (household)',
    ]);
    addAndBackfillHousehold(changeSets, hhOwnedRules, (idxs) => [
      ...idxs,
      'CREATE INDEX idx_change_sets_household ON change_sets (household)',
    ]);

    // 4. Destinations & Spots: household ownership + live role-based sharing
    if (!destinations.fields.getByName('shared_editor_households')) {
      destinations.fields.add(
        new RelationField({
          name: 'shared_editor_households',
          collectionId: households.id,
          maxSelect: 50,
        }),
      );
      destinations.fields.add(
        new RelationField({
          name: 'shared_viewer_households',
          collectionId: households.id,
          maxSelect: 50,
        }),
      );
      destinations.fields.add(
        new RelationField({
          name: 'shared_editors',
          collectionId: users.id,
          maxSelect: 50,
        }),
      );
      destinations.fields.add(
        new RelationField({
          name: 'shared_viewers',
          collectionId: users.id,
          maxSelect: 50,
        }),
      );
      app.save(destinations);
    }

    addAndBackfillHousehold(
      app.findCollectionByNameOrId(destinations.id),
      {
        listRule: DEST_READ,
        viewRule: DEST_READ,
        createRule: DEST_OWNER,
        updateRule: DEST_EDIT,
        deleteRule: DEST_OWNER,
      },
      (idxs) => [
        ...idxs.filter((i) => !i.includes('idx_destinations_name')),
        'CREATE UNIQUE INDEX idx_destinations_household_name ON destinations (household, name)',
      ],
    );

    spots.listRule = SPOT_READ;
    spots.viewRule = SPOT_READ;
    spots.createRule = SPOT_EDIT;
    spots.updateRule = SPOT_EDIT;
    spots.deleteRule = SPOT_EDIT;
    app.save(spots);

    // 5. Trips: household ownership + live role-based sharing
    if (!trips.fields.getByName('owners')) {
      trips.fields.add(
        new RelationField({
          name: 'owners',
          collectionId: users.id,
          maxSelect: 50,
        }),
      );
      trips.fields.add(
        new RelationField({
          name: 'editors',
          collectionId: users.id,
          maxSelect: 50,
        }),
      );
      trips.fields.add(
        new RelationField({
          name: 'viewers',
          collectionId: users.id,
          maxSelect: 50,
        }),
      );
      trips.fields.add(
        new RelationField({
          name: 'shared_editor_households',
          collectionId: households.id,
          maxSelect: 50,
        }),
      );
      trips.fields.add(
        new RelationField({
          name: 'shared_viewer_households',
          collectionId: households.id,
          maxSelect: 50,
        }),
      );
      app.save(trips);
    }

    const updatedTrips = addAndBackfillHousehold(
      app.findCollectionByNameOrId(trips.id),
      {
        listRule: TRIP_READ,
        viewRule: TRIP_READ,
        createRule: TRIP_OWNER,
        updateRule: TRIP_EDIT,
        deleteRule: TRIP_OWNER,
      },
      (idxs) => [...idxs, 'CREATE INDEX idx_trips_household ON trips (household)'],
    );

    // Backfill `owners` from existing `members` on trips
    try {
      const allTrips = app.findAllRecords(updatedTrips);
      for (const t of allTrips) {
        const owners = t.getStringSlice('owners');
        if (!owners || owners.length === 0) {
          const members = t.getStringSlice('members');
          if (members && members.length > 0) {
            t.set('owners', members);
            app.save(t);
          }
        }
      }
    } catch {
      // ignore if empty
    }

    // 6. Create `trip_list_configs` (per-household Order Form answers & setup on a Trip)
    const tripListConfigs = new Collection({
      type: 'base',
      name: 'trip_list_configs',
      listRule: TRIP_HH_LIST_RULE,
      viewRule: TRIP_HH_LIST_RULE,
      createRule: TRIP_HH_LIST_RULE,
      updateRule: TRIP_HH_LIST_RULE,
      deleteRule: TRIP_HH_LIST_RULE,
    });
    tripListConfigs.fields.add(
      new RelationField({
        name: 'trip',
        collectionId: updatedTrips.id,
        required: true,
        cascadeDelete: true,
        maxSelect: 1,
      }),
    );
    tripListConfigs.fields.add(
      new RelationField({
        name: 'household',
        collectionId: households.id,
        required: true,
        cascadeDelete: true,
        maxSelect: 1,
      }),
    );
    tripListConfigs.fields.add(new JSONField({ name: 'answers' }));
    tripListConfigs.fields.add(
      new RelationField({
        name: 'setup',
        collectionId: setups.id,
        maxSelect: 1,
      }),
    );
    tripListConfigs.fields.add(
      new AutodateField({ name: 'created', onCreate: true, onUpdate: false }),
    );
    tripListConfigs.fields.add(
      new AutodateField({ name: 'updated', onCreate: true, onUpdate: true }),
    );
    tripListConfigs.indexes = [
      'CREATE UNIQUE INDEX idx_trip_list_configs_trip_household ON trip_list_configs (trip, household)',
    ];
    app.save(tripListConfigs);

    // Backfill `trip_list_configs` from existing trips' `answers` and `setup`
    try {
      const allTrips = app.findAllRecords(updatedTrips);
      for (const t of allTrips) {
        const hhId = t.getString('household') || defaultHouseholdId;
        if (!hhId) continue;
        const cfg = new Record(tripListConfigs);
        cfg.set('trip', t.id);
        cfg.set('household', hhId);
        cfg.set('answers', t.get('answers') || {});
        cfg.set('setup', t.getString('setup') || '');
        app.save(cfg);
      }
    } catch {
      // ignore if empty
    }

    // 7. Scope `trip_entries` per-household
    addAndBackfillHousehold(
      tripEntries,
      {
        listRule: TRIP_HH_LIST_RULE,
        viewRule: TRIP_HH_LIST_RULE,
        createRule: TRIP_HH_LIST_RULE,
        updateRule: TRIP_HH_LIST_RULE,
        deleteRule: TRIP_HH_LIST_RULE,
      },
      (idxs) => [
        ...idxs,
        'CREATE INDEX idx_trip_entries_trip_household_kind ON trip_entries (trip, household, kind)',
      ],
    );

    // 8. Add optional `household` attribution on `transits`
    if (!transits.fields.getByName('household')) {
      transits.fields.add(
        new RelationField({
          name: 'household',
          collectionId: households.id,
          maxSelect: 1,
        }),
      );
    }

    // 9. Update role-based rules on all Trip child collections (`viewer` = read-only)
    for (const child of [
      visits,
      lodgings,
      transits,
      journalEntries,
      tripPhotos,
      budgetCategories,
      expenses,
      tripDocuments,
    ]) {
      child.listRule = TRIP_CHILD_READ;
      child.viewRule = TRIP_CHILD_READ;
      child.createRule = TRIP_CHILD_EDIT;
      child.updateRule = TRIP_CHILD_EDIT;
      child.deleteRule = TRIP_CHILD_EDIT;
      app.save(child);
    }
  },
  (app) => {
    const AUTH_ONLY = "@request.auth.id != ''";
    const TRIP_MEMBER = "@request.auth.id != '' && members.id ?= @request.auth.id";
    const TRIP_CHILD_MEMBER = "@request.auth.id != '' && trip.members.id ?= @request.auth.id";

    // Delete new collections
    for (const name of ['trip_list_configs']) {
      try {
        app.delete(app.findCollectionByNameOrId(name));
      } catch {
        // ignore
      }
    }

    // Restore child collection rules
    for (const name of [
      'visits',
      'lodgings',
      'transits',
      'journal_entries',
      'trip_photos',
      'budget_categories',
      'expenses',
      'trip_documents',
      'trip_entries',
    ]) {
      try {
        const col = app.findCollectionByNameOrId(name);
        col.listRule = TRIP_CHILD_MEMBER;
        col.viewRule = TRIP_CHILD_MEMBER;
        col.createRule = TRIP_CHILD_MEMBER;
        col.updateRule = TRIP_CHILD_MEMBER;
        col.deleteRule = TRIP_CHILD_MEMBER;
        const hh = col.fields.getByName('household');
        if (hh) col.fields.removeById(hh.id);
        col.indexes = (col.indexes || []).filter((i) => !i.includes('household'));
        app.save(col);
      } catch {
        // ignore
      }
    }

    // Restore trips
    try {
      const trips = app.findCollectionByNameOrId('trips');
      for (const f of [
        'household',
        'owners',
        'editors',
        'viewers',
        'shared_editor_households',
        'shared_viewer_households',
      ]) {
        const field = trips.fields.getByName(f);
        if (field) trips.fields.removeById(field.id);
      }
      trips.listRule = TRIP_MEMBER;
      trips.viewRule = TRIP_MEMBER;
      trips.createRule =
        "@request.auth.id != '' && @request.body.members:each ?= @request.auth.id";
      trips.updateRule = TRIP_MEMBER;
      trips.deleteRule = TRIP_MEMBER;
      trips.indexes = (trips.indexes || []).filter((i) => !i.includes('household'));
      app.save(trips);
    } catch {
      // ignore
    }

    // Restore destinations & spots
    try {
      const spots = app.findCollectionByNameOrId('spots');
      spots.listRule = AUTH_ONLY;
      spots.viewRule = AUTH_ONLY;
      spots.createRule = AUTH_ONLY;
      spots.updateRule = AUTH_ONLY;
      spots.deleteRule = AUTH_ONLY;
      app.save(spots);
    } catch {
      // ignore
    }
    try {
      const destinations = app.findCollectionByNameOrId('destinations');
      for (const f of [
        'household',
        'shared_editor_households',
        'shared_viewer_households',
        'shared_editors',
        'shared_viewers',
      ]) {
        const field = destinations.fields.getByName(f);
        if (field) destinations.fields.removeById(field.id);
      }
      destinations.listRule = AUTH_ONLY;
      destinations.viewRule = AUTH_ONLY;
      destinations.createRule = AUTH_ONLY;
      destinations.updateRule = AUTH_ONLY;
      destinations.deleteRule = AUTH_ONLY;
      destinations.indexes = ['CREATE UNIQUE INDEX idx_destinations_name ON destinations (name)'];
      app.save(destinations);
    } catch {
      // ignore
    }

    // Restore catalog collections & change_sets
    for (const [name, restoredIdx] of [
      ['setups', ['CREATE UNIQUE INDEX idx_setups_name ON setups (name)']],
      ['locations', []],
      ['items', []],
      ['item_locations', ['CREATE UNIQUE INDEX idx_item_locations_item_setup ON item_locations (item, setup)']],
      ['modules', ['CREATE UNIQUE INDEX idx_modules_name ON modules (name)']],
      ['questions', ['CREATE UNIQUE INDEX idx_questions_key ON questions (key)']],
      ['rules', []],
      ['change_sets', []],
    ]) {
      try {
        const col = app.findCollectionByNameOrId(name);
        const hh = col.fields.getByName('household');
        if (hh) col.fields.removeById(hh.id);
        col.listRule = AUTH_ONLY;
        col.viewRule = AUTH_ONLY;
        col.createRule = AUTH_ONLY;
        col.updateRule = AUTH_ONLY;
        col.deleteRule = AUTH_ONLY;
        col.indexes = restoredIdx;
        app.save(col);
      } catch {
        // ignore
      }
    }

    try {
      app.delete(app.findCollectionByNameOrId('households'));
    } catch {
      // ignore
    }
  },
);
