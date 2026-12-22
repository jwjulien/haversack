/// <reference path="../pb_data/types.d.ts" />

/**
 * Historical Climate and Weather Suggestions:
 * - Adds `climate_cache` JSON field to `trips` so a one-time 5-year Open-Meteo
 *   historical climate summary (per-base window + 12-month annual profile) is
 *   shared across all trip members and persisted into offline snapshots.
 */
migrate(
  (app) => {
    const trips = app.findCollectionByNameOrId('trips');
    if (!trips.fields.getByName('climate_cache')) {
      trips.fields.add(
        new JSONField({
          name: 'climate_cache',
          maxSize: 131072,
        }),
      );
      app.save(trips);
    }
  },
  (app) => {
    try {
      const trips = app.findCollectionByNameOrId('trips');
      const field = trips.fields.getByName('climate_cache');
      if (field) {
        trips.fields.removeById(field.id);
        app.save(trips);
      }
    } catch {
      // ignore if collection absent
    }
  },
);
