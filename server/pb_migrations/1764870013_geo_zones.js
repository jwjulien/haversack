/// <reference path="../pb_data/types.d.ts" />

/**
 * Adds optional geographic zone radius (`radius_m`, canonical meters) to
 * `destinations` and `spots`. PocketBase stores empty optional numbers as 0;
 * the client maps `<= 0` to `null` (falling back to category defaults).
 */
migrate(
  (app) => {
    for (const name of ['destinations', 'spots']) {
      const col = app.findCollectionByNameOrId(name);
      if (!col.fields.getByName('radius_m')) {
        col.fields.add(new NumberField({ name: 'radius_m', min: 0 }));
        app.save(col);
      }
    }
  },
  (app) => {
    for (const name of ['destinations', 'spots']) {
      try {
        const col = app.findCollectionByNameOrId(name);
        const existing = col.fields.getByName('radius_m');
        if (existing) {
          col.fields.removeById(existing.id);
          app.save(col);
        }
      } catch {
        // Ignore if collection does not exist
      }
    }
  },
);
