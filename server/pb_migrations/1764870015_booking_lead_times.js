/// <reference path="../pb_data/types.d.ts" />

/**
 * Adds optional reservation-requirement and booking lead-time metadata to
 * `spots`, `lodgings`, `transits`, `visits`, and itinerary-linked booking
 * metadata to `trip_entries`.
 */
migrate(
  (app) => {
    const addSpotFields = (col) => {
      let changed = false;
      if (!col.fields.getByName('requires_reservation')) {
        col.fields.add(new BoolField({ name: 'requires_reservation' }));
        changed = true;
      }
      if (!col.fields.getByName('booking_lead_value')) {
        col.fields.add(
          new NumberField({ name: 'booking_lead_value', min: 0, max: 3650, onlyInt: true }),
        );
        changed = true;
      }
      if (!col.fields.getByName('booking_lead_unit')) {
        col.fields.add(
          new SelectField({
            name: 'booking_lead_unit',
            values: ['days', 'months'],
            maxSelect: 1,
          }),
        );
        changed = true;
      }
      if (!col.fields.getByName('booking_open_time')) {
        col.fields.add(new TextField({ name: 'booking_open_time', max: 32 }));
        changed = true;
      }
      if (!col.fields.getByName('booking_url')) {
        col.fields.add(new TextField({ name: 'booking_url', max: 2000 }));
        changed = true;
      }
      if (!col.fields.getByName('booking_notes')) {
        col.fields.add(new TextField({ name: 'booking_notes', max: 1000 }));
        changed = true;
      }
      return changed;
    };

    const addTripItemFields = (col) => {
      let changed = false;
      if (!col.fields.getByName('requires_reservation')) {
        col.fields.add(new BoolField({ name: 'requires_reservation' }));
        changed = true;
      }
      if (!col.fields.getByName('booking_lead_value')) {
        col.fields.add(
          new NumberField({ name: 'booking_lead_value', min: 0, max: 3650, onlyInt: true }),
        );
        changed = true;
      }
      if (!col.fields.getByName('booking_lead_unit')) {
        col.fields.add(
          new SelectField({
            name: 'booking_lead_unit',
            values: ['days', 'months'],
            maxSelect: 1,
          }),
        );
        changed = true;
      }
      if (!col.fields.getByName('booking_open_time')) {
        col.fields.add(new TextField({ name: 'booking_open_time', max: 32 }));
        changed = true;
      }
      if (!col.fields.getByName('book_by')) {
        col.fields.add(new TextField({ name: 'book_by', max: 32 }));
        changed = true;
      }
      if (!col.fields.getByName('booking_reminder_dismissed')) {
        col.fields.add(new BoolField({ name: 'booking_reminder_dismissed' }));
        changed = true;
      }
      return changed;
    };

    const spots = app.findCollectionByNameOrId('spots');
    if (addSpotFields(spots)) {
      app.save(spots);
    }

    for (const colName of ['lodgings', 'transits', 'visits']) {
      const col = app.findCollectionByNameOrId(colName);
      if (addTripItemFields(col)) {
        app.save(col);
      }
    }

    const entries = app.findCollectionByNameOrId('trip_entries');
    let entriesChanged = false;
    if (!entries.fields.getByName('booking_source_kind')) {
      entries.fields.add(
        new SelectField({
          name: 'booking_source_kind',
          values: ['lodging', 'transit', 'visit'],
          maxSelect: 1,
        }),
      );
      entriesChanged = true;
    }
    if (!entries.fields.getByName('booking_source_id')) {
      entries.fields.add(new TextField({ name: 'booking_source_id', max: 64 }));
      entriesChanged = true;
    }
    if (!entries.fields.getByName('booking_url')) {
      entries.fields.add(new TextField({ name: 'booking_url', max: 2000 }));
      entriesChanged = true;
    }
    if (!entries.fields.getByName('booking_open_time')) {
      entries.fields.add(new TextField({ name: 'booking_open_time', max: 32 }));
      entriesChanged = true;
    }
    if (entriesChanged) {
      app.save(entries);
    }
  },
  (app) => {
    const removeFields = (colName, fieldNames) => {
      try {
        const col = app.findCollectionByNameOrId(colName);
        let changed = false;
        for (const name of fieldNames) {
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
    };

    removeFields('spots', [
      'requires_reservation',
      'booking_lead_value',
      'booking_lead_unit',
      'booking_open_time',
      'booking_url',
      'booking_notes',
    ]);
    for (const colName of ['lodgings', 'transits', 'visits']) {
      removeFields(colName, [
        'requires_reservation',
        'booking_lead_value',
        'booking_lead_unit',
        'booking_open_time',
        'book_by',
        'booking_reminder_dismissed',
      ]);
    }
    removeFields('trip_entries', [
      'booking_source_kind',
      'booking_source_id',
      'booking_url',
      'booking_open_time',
    ]);
  },
);
