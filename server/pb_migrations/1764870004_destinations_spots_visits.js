/// <reference path="../pb_data/types.d.ts" />

/**
 * Create `destinations`, `spots`, and `visits` collections and link `trips.destinations`:
 * - `destinations` and `spots` are shared across all authenticated users.
 * - `visits` are member-scoped via `trip.members.id ?= @request.auth.id`.
 */
migrate(
  (app) => {
    const AUTH_ONLY = "@request.auth.id != ''";
    const TRIP_VISIT_MEMBER = "@request.auth.id != '' && trip.members.id ?= @request.auth.id";

    // 1. destinations
    const destinations = new Collection({
      type: 'base',
      name: 'destinations',
      listRule: AUTH_ONLY,
      viewRule: AUTH_ONLY,
      createRule: AUTH_ONLY,
      updateRule: AUTH_ONLY,
      deleteRule: AUTH_ONLY,
    });
    destinations.fields.add(new TextField({ name: 'name', required: true, max: 160 }));
    destinations.fields.add(new NumberField({ name: 'latitude', min: -90, max: 90 }));
    destinations.fields.add(new NumberField({ name: 'longitude', min: -180, max: 180 }));
    destinations.fields.add(new TextField({ name: 'notes', max: 20000 }));
    destinations.fields.add(new AutodateField({ name: 'created', onCreate: true, onUpdate: false }));
    destinations.fields.add(new AutodateField({ name: 'updated', onCreate: true, onUpdate: true }));
    destinations.indexes = ['CREATE UNIQUE INDEX idx_destinations_name ON destinations (name)'];
    app.save(destinations);

    // 2. spots
    const spots = new Collection({
      type: 'base',
      name: 'spots',
      listRule: AUTH_ONLY,
      viewRule: AUTH_ONLY,
      createRule: AUTH_ONLY,
      updateRule: AUTH_ONLY,
      deleteRule: AUTH_ONLY,
    });
    spots.fields.add(
      new RelationField({
        name: 'destination',
        collectionId: destinations.id,
        required: true,
        maxSelect: 1,
      }),
    );
    spots.fields.add(new TextField({ name: 'name', required: true, max: 200 }));
    spots.fields.add(
      new SelectField({
        name: 'category',
        required: true,
        maxSelect: 1,
        values: ['activity', 'restaurant', 'lodging', 'park', 'shop', 'tip', 'other'],
      }),
    );
    spots.fields.add(
      new SelectField({
        name: 'stance',
        required: true,
        maxSelect: 1,
        values: ['recommended', 'avoid', 'neutral'],
      }),
    );
    spots.fields.add(new TextField({ name: 'recommended_by', max: 160 }));
    spots.fields.add(new TextField({ name: 'url', max: 500 }));
    spots.fields.add(new TextField({ name: 'address', max: 300 }));
    spots.fields.add(new NumberField({ name: 'latitude', min: -90, max: 90 }));
    spots.fields.add(new NumberField({ name: 'longitude', min: -180, max: 180 }));
    spots.fields.add(new NumberField({ name: 'estimated_cost', min: 0 }));
    spots.fields.add(new TextField({ name: 'estimated_cost_currency', max: 10 }));
    spots.fields.add(
      new SelectField({
        name: 'estimated_cost_unit',
        maxSelect: 1,
        values: ['total', 'per_person', 'per_night'],
      }),
    );
    spots.fields.add(new JSONField({ name: 'attributes' }));
    spots.fields.add(new TextField({ name: 'notes', max: 20000 }));
    spots.fields.add(new AutodateField({ name: 'created', onCreate: true, onUpdate: false }));
    spots.fields.add(new AutodateField({ name: 'updated', onCreate: true, onUpdate: true }));
    spots.indexes = ['CREATE INDEX idx_spots_destination ON spots (destination)'];
    app.save(spots);

    // 3. Link trips -> destinations
    const trips = app.findCollectionByNameOrId('trips');
    trips.fields.add(
      new RelationField({
        name: 'destinations',
        collectionId: destinations.id,
        maxSelect: 50,
      }),
    );
    app.save(trips);

    // 4. visits (member-scoped via parent trip)
    const visits = new Collection({
      type: 'base',
      name: 'visits',
      listRule: TRIP_VISIT_MEMBER,
      viewRule: TRIP_VISIT_MEMBER,
      createRule: TRIP_VISIT_MEMBER,
      updateRule: TRIP_VISIT_MEMBER,
      deleteRule: TRIP_VISIT_MEMBER,
    });
    visits.fields.add(
      new RelationField({
        name: 'trip',
        collectionId: trips.id,
        required: true,
        cascadeDelete: true,
        maxSelect: 1,
      }),
    );
    visits.fields.add(
      new RelationField({
        name: 'spot',
        collectionId: spots.id,
        required: true,
        maxSelect: 1,
      }),
    );
    visits.fields.add(
      new SelectField({
        name: 'status',
        required: true,
        maxSelect: 1,
        values: ['planned', 'visited', 'skipped'],
      }),
    );
    visits.fields.add(new TextField({ name: 'date', max: 10 }));
    visits.fields.add(new TextField({ name: 'end_date', max: 10 }));
    visits.fields.add(new TextField({ name: 'time', max: 40 }));
    visits.fields.add(new NumberField({ name: 'sort_order' }));
    visits.fields.add(
      new SelectField({
        name: 'verdict',
        maxSelect: 1,
        values: ['repeat', 'once', 'skip_next_time'],
      }),
    );
    visits.fields.add(new TextField({ name: 'notes', max: 20000 }));
    visits.fields.add(new AutodateField({ name: 'created', onCreate: true, onUpdate: false }));
    visits.fields.add(new AutodateField({ name: 'updated', onCreate: true, onUpdate: true }));
    visits.indexes = [
      'CREATE INDEX idx_visits_trip_order ON visits (trip, sort_order)',
      'CREATE INDEX idx_visits_spot ON visits (spot)',
    ];
    app.save(visits);
  },
  (app) => {
    try {
      const visits = app.findCollectionByNameOrId('visits');
      app.delete(visits);
    } catch {
      // ignore
    }
    try {
      const trips = app.findCollectionByNameOrId('trips');
      trips.fields.removeByName('destinations');
      app.save(trips);
    } catch {
      // ignore
    }
    try {
      const spots = app.findCollectionByNameOrId('spots');
      app.delete(spots);
    } catch {
      // ignore
    }
    try {
      const destinations = app.findCollectionByNameOrId('destinations');
      app.delete(destinations);
    } catch {
      // ignore
    }
  },
);
