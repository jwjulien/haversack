/// <reference path="../pb_data/types.d.ts" />

/**
 * Adds optional EXIF / location override metadata (`latitude`, `longitude`, `taken_at`)
 * to `trip_photos`. PocketBase stores empty optional numbers as 0; the client normalizes
 * `(0, 0)` to `null`.
 */
migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('trip_photos');
    let changed = false;

    if (!col.fields.getByName('latitude')) {
      col.fields.add(new NumberField({ name: 'latitude', min: -90, max: 90 }));
      changed = true;
    }
    if (!col.fields.getByName('longitude')) {
      col.fields.add(new NumberField({ name: 'longitude', min: -180, max: 180 }));
      changed = true;
    }
    if (!col.fields.getByName('taken_at')) {
      col.fields.add(new TextField({ name: 'taken_at', max: 64 }));
      changed = true;
    }

    if (changed) {
      app.save(col);
    }
  },
  (app) => {
    try {
      const col = app.findCollectionByNameOrId('trip_photos');
      let changed = false;
      for (const name of ['latitude', 'longitude', 'taken_at']) {
        const existing = col.fields.getByName(name);
        if (existing) {
          col.fields.removeById(existing.id);
          changed = true;
        }
      }
      if (changed) {
        app.save(col);
      }
    } catch {
      // Ignore if collection does not exist
    }
  },
);
