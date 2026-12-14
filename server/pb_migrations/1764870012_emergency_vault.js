/// <reference path="../pb_data/types.d.ts" />

/**
 * Emergency and Medical Vault collections:
 * - `emergency_profiles`: Household-private per-traveler (person/pet) medical & emergency cards,
 *   supporting an optional revocable `share_token` served via `pb_hooks` for caregivers/boarders.
 * - `trip_emergency_profiles`: Per-trip household attachment overrides (auto-includes trip members,
 *   lets users toggle non-account companions like pets/children per trip).
 * - `trip_emergency_facilities`: Nearby hospital, urgent care, pharmacy, and vet pins per Trip/Lodging.
 */
migrate(
  (app) => {
    const users = app.findCollectionByNameOrId('users');
    const households = app.findCollectionByNameOrId('households');
    const trips = app.findCollectionByNameOrId('trips');
    const lodgings = app.findCollectionByNameOrId('lodgings');

    const HH_OWNED = "@request.auth.id != '' && household.members.id ?= @request.auth.id";
    const TRIP_HH_RULE =
      "@request.auth.id != '' && household.members.id ?= @request.auth.id && (" +
      'trip.household.members.id ?= @request.auth.id || ' +
      'trip.owners.id ?= @request.auth.id || ' +
      'trip.editors.id ?= @request.auth.id || ' +
      'trip.viewers.id ?= @request.auth.id || ' +
      'trip.shared_editor_households.members.id ?= @request.auth.id || ' +
      'trip.shared_viewer_households.members.id ?= @request.auth.id)';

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

    // 1. emergency_profiles
    const profiles = new Collection({
      type: 'base',
      name: 'emergency_profiles',
      listRule: HH_OWNED,
      viewRule: HH_OWNED,
      createRule: HH_OWNED,
      updateRule: HH_OWNED,
      deleteRule: HH_OWNED,
    });
    profiles.fields.add(
      new RelationField({
        name: 'household',
        collectionId: households.id,
        required: true,
        cascadeDelete: true,
        maxSelect: 1,
      }),
    );
    profiles.fields.add(
      new RelationField({
        name: 'user',
        collectionId: users.id,
        maxSelect: 1,
      }),
    );
    profiles.fields.add(new TextField({ name: 'name', required: true, max: 120 }));
    profiles.fields.add(
      new SelectField({
        name: 'kind',
        required: true,
        maxSelect: 1,
        values: ['person', 'pet'],
      }),
    );
    profiles.fields.add(new TextField({ name: 'date_of_birth', max: 10 }));
    profiles.fields.add(new TextField({ name: 'blood_type', max: 16 }));
    profiles.fields.add(new TextField({ name: 'allergies', max: 2000 }));
    profiles.fields.add(new TextField({ name: 'medications', max: 4000 }));
    profiles.fields.add(new TextField({ name: 'conditions', max: 2000 }));
    profiles.fields.add(new TextField({ name: 'primary_provider', max: 500 }));
    profiles.fields.add(new TextField({ name: 'emergency_clinic', max: 500 }));
    profiles.fields.add(new TextField({ name: 'pharmacy', max: 500 }));
    profiles.fields.add(new TextField({ name: 'insurance_provider', max: 200 }));
    profiles.fields.add(new TextField({ name: 'insurance_policy', max: 160 }));
    profiles.fields.add(new TextField({ name: 'insurance_phone', max: 60 }));
    profiles.fields.add(new JSONField({ name: 'emergency_contacts' }));
    profiles.fields.add(new TextField({ name: 'share_token', max: 128 }));
    profiles.fields.add(new TextField({ name: 'share_expires_at', max: 40 }));
    profiles.fields.add(new TextField({ name: 'notes', max: 8000 }));
    profiles.fields.add(new AutodateField({ name: 'created', onCreate: true, onUpdate: false }));
    profiles.fields.add(new AutodateField({ name: 'updated', onCreate: true, onUpdate: true }));
    profiles.indexes = [
      'CREATE INDEX idx_emergency_profiles_household ON emergency_profiles (household)',
      'CREATE INDEX idx_emergency_profiles_share_token ON emergency_profiles (share_token)',
    ];
    app.save(profiles);

    // 2. trip_emergency_profiles
    const tripProfiles = new Collection({
      type: 'base',
      name: 'trip_emergency_profiles',
      listRule: TRIP_HH_RULE,
      viewRule: TRIP_HH_RULE,
      createRule: TRIP_HH_RULE,
      updateRule: TRIP_HH_RULE,
      deleteRule: TRIP_HH_RULE,
    });
    tripProfiles.fields.add(
      new RelationField({
        name: 'trip',
        collectionId: trips.id,
        required: true,
        cascadeDelete: true,
        maxSelect: 1,
      }),
    );
    tripProfiles.fields.add(
      new RelationField({
        name: 'household',
        collectionId: households.id,
        required: true,
        cascadeDelete: true,
        maxSelect: 1,
      }),
    );
    tripProfiles.fields.add(
      new RelationField({
        name: 'profile',
        collectionId: profiles.id,
        required: true,
        cascadeDelete: true,
        maxSelect: 1,
      }),
    );
    tripProfiles.fields.add(new BoolField({ name: 'included' }));
    tripProfiles.fields.add(
      new AutodateField({ name: 'created', onCreate: true, onUpdate: false }),
    );
    tripProfiles.fields.add(
      new AutodateField({ name: 'updated', onCreate: true, onUpdate: true }),
    );
    tripProfiles.indexes = [
      'CREATE UNIQUE INDEX idx_trip_emergency_profiles_trip_profile ON trip_emergency_profiles (trip, profile)',
    ];
    app.save(tripProfiles);

    // 3. trip_emergency_facilities
    const facilities = new Collection({
      type: 'base',
      name: 'trip_emergency_facilities',
      listRule: TRIP_CHILD_READ,
      viewRule: TRIP_CHILD_READ,
      createRule: TRIP_CHILD_EDIT,
      updateRule: TRIP_CHILD_EDIT,
      deleteRule: TRIP_CHILD_EDIT,
    });
    facilities.fields.add(
      new RelationField({
        name: 'trip',
        collectionId: trips.id,
        required: true,
        cascadeDelete: true,
        maxSelect: 1,
      }),
    );
    facilities.fields.add(
      new RelationField({
        name: 'lodging',
        collectionId: lodgings.id,
        cascadeDelete: false,
        maxSelect: 1,
      }),
    );
    facilities.fields.add(new TextField({ name: 'name', required: true, max: 200 }));
    facilities.fields.add(
      new SelectField({
        name: 'kind',
        required: true,
        maxSelect: 1,
        values: ['hospital', 'urgent_care', 'pharmacy', 'vet', 'ranger_station', 'other'],
      }),
    );
    facilities.fields.add(new TextField({ name: 'address', max: 300 }));
    facilities.fields.add(new TextField({ name: 'phone', max: 60 }));
    facilities.fields.add(new NumberField({ name: 'latitude', min: -90, max: 90 }));
    facilities.fields.add(new NumberField({ name: 'longitude', min: -180, max: 180 }));
    facilities.fields.add(new NumberField({ name: 'distance_km', min: 0 }));
    facilities.fields.add(new BoolField({ name: 'auto_discovered' }));
    facilities.fields.add(new TextField({ name: 'notes', max: 2000 }));
    facilities.fields.add(new AutodateField({ name: 'created', onCreate: true, onUpdate: false }));
    facilities.fields.add(new AutodateField({ name: 'updated', onCreate: true, onUpdate: true }));
    facilities.indexes = [
      'CREATE INDEX idx_trip_emergency_facilities_trip_lodging ON trip_emergency_facilities (trip, lodging)',
    ];
    app.save(facilities);
  },
  (app) => {
    for (const name of [
      'trip_emergency_facilities',
      'trip_emergency_profiles',
      'emergency_profiles',
    ]) {
      try {
        app.delete(app.findCollectionByNameOrId(name));
      } catch {
        // ignore
      }
    }
  },
);
