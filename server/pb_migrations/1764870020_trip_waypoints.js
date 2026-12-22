/// <reference path="../pb_data/types.d.ts" />

/**
 * Trip Route Sketch & Waypoints:
 * - Adds `waypoints` JSON field to `trips` for lightweight, trip-scoped rough route
 *   planning (towns, regions, approximate nights) without cluttering the evergreen
 *   `destinations` library.
 */
migrate(
  (app) => {
    const trips = app.findCollectionByNameOrId('trips');
    if (!trips.fields.getByName('waypoints')) {
      trips.fields.add(
        new JSONField({
          name: 'waypoints',
          maxSize: 65536,
        }),
      );
      app.save(trips);
    }
  },
  (app) => {
    try {
      const trips = app.findCollectionByNameOrId('trips');
      const field = trips.fields.getByName('waypoints');
      if (field) {
        trips.fields.removeById(field.id);
        app.save(trips);
      }
    } catch {
      // ignore if collection absent
    }
  },
);
