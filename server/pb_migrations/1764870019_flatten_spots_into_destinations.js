/// <reference path="../pb_data/types.d.ts" />

/**
 * Unified Flat Places and Visit Pin Overrides:
 * - Enriches `destinations` with all `spots` fields (`category`, `stance`, `tags`,
 *   `recommended_by`, `url`, `address`, `estimated_cost`, `estimated_cost_currency`,
 *   `estimated_cost_unit`, `attributes`, booking lead-time defaults).
 * - Migrates all existing `spots` records into `destinations` (inheriting household,
 *   sharing, and fallback coordinates from their parent destination, and carrying the
 *   parent destination's name into `tags`).
 * - Adds `destination`, `latitude`, `longitude`, and `radius_m` to `visits`, backfills
 *   `visits.destination` from migrated `spots`, converts any `trips.destinations` without
 *   a Visit into a `planned` Visit, and removes `visits.spot`.
 * - Backfills `lodgings.destination` from migrated `lodgings.spot` and removes `lodgings.spot`.
 * - Drops `trips.destinations` and deletes the `spots` collection.
 */
migrate(
  (app) => {
    const destinations = app.findCollectionByNameOrId('destinations');
    const trips = app.findCollectionByNameOrId('trips');
    const visits = app.findCollectionByNameOrId('visits');
    const lodgings = app.findCollectionByNameOrId('lodgings');

    let spots = null;
    try {
      spots = app.findCollectionByNameOrId('spots');
    } catch {
      spots = null;
    }

    // 1. Add unified Place fields to `destinations`
    if (!destinations.fields.getByName('category')) {
      destinations.fields.add(
        new SelectField({
          name: 'category',
          required: false,
          maxSelect: 1,
          values: ['area', 'activity', 'restaurant', 'lodging', 'park', 'shop', 'tip', 'other'],
        }),
      );
    }
    if (!destinations.fields.getByName('stance')) {
      destinations.fields.add(
        new SelectField({
          name: 'stance',
          required: false,
          maxSelect: 1,
          values: ['recommended', 'avoid', 'neutral'],
        }),
      );
    }
    if (!destinations.fields.getByName('tags')) {
      destinations.fields.add(new JSONField({ name: 'tags', maxSize: 32768 }));
    }
    if (!destinations.fields.getByName('recommended_by')) {
      destinations.fields.add(new TextField({ name: 'recommended_by', max: 160 }));
    }
    if (!destinations.fields.getByName('url')) {
      destinations.fields.add(new TextField({ name: 'url', max: 500 }));
    }
    if (!destinations.fields.getByName('address')) {
      destinations.fields.add(new TextField({ name: 'address', max: 300 }));
    }
    if (!destinations.fields.getByName('estimated_cost')) {
      destinations.fields.add(new NumberField({ name: 'estimated_cost', min: 0 }));
    }
    if (!destinations.fields.getByName('estimated_cost_currency')) {
      destinations.fields.add(new TextField({ name: 'estimated_cost_currency', max: 10 }));
    }
    if (!destinations.fields.getByName('estimated_cost_unit')) {
      destinations.fields.add(
        new SelectField({
          name: 'estimated_cost_unit',
          maxSelect: 1,
          values: ['total', 'per_person', 'per_night'],
        }),
      );
    }
    if (!destinations.fields.getByName('attributes')) {
      destinations.fields.add(new JSONField({ name: 'attributes' }));
    }
    if (!destinations.fields.getByName('requires_reservation')) {
      destinations.fields.add(new BoolField({ name: 'requires_reservation' }));
    }
    if (!destinations.fields.getByName('booking_lead_value')) {
      destinations.fields.add(new NumberField({ name: 'booking_lead_value', min: 0, max: 3650 }));
    }
    if (!destinations.fields.getByName('booking_lead_unit')) {
      destinations.fields.add(
        new SelectField({
          name: 'booking_lead_unit',
          maxSelect: 1,
          values: ['days', 'months'],
        }),
      );
    }
    if (!destinations.fields.getByName('booking_open_time')) {
      destinations.fields.add(new TextField({ name: 'booking_open_time', max: 10 }));
    }
    if (!destinations.fields.getByName('booking_url')) {
      destinations.fields.add(new TextField({ name: 'booking_url', max: 500 }));
    }
    if (!destinations.fields.getByName('booking_notes')) {
      destinations.fields.add(new TextField({ name: 'booking_notes', max: 2000 }));
    }
    app.save(destinations);

    const freshDests = app.findCollectionByNameOrId('destinations');

    // 2. Backfill existing `destinations` defaults and index names per household
    const existingDestsById = new Map();
    const usedNamesByHousehold = new Map();
    try {
      const destRecords = app.findAllRecords(freshDests);
      for (const d of destRecords) {
        existingDestsById.set(d.id, d);
        const hh = d.getString('household') || '';
        if (!usedNamesByHousehold.has(hh)) usedNamesByHousehold.set(hh, new Set());
        usedNamesByHousehold.get(hh).add(d.getString('name').trim().toLowerCase());

        let dirty = false;
        if (!d.getString('category')) {
          d.set('category', 'area');
          dirty = true;
        }
        if (!d.getString('stance')) {
          d.set('stance', 'recommended');
          dirty = true;
        }
        if (dirty) app.save(d);
      }
    } catch {
      // empty
    }

    // 3. Migrate all `spots` into `destinations`
    const spotIdToDestId = new Map();
    if (spots) {
      try {
        const spotRecords = app.findAllRecords(spots);
        for (const sp of spotRecords) {
          const parentDest = existingDestsById.get(sp.getString('destination'));
          const hh = parentDest ? parentDest.getString('household') : '';
          if (!usedNamesByHousehold.has(hh)) usedNamesByHousehold.set(hh, new Set());
          const usedSet = usedNamesByHousehold.get(hh);

          let name = sp.getString('name').trim() || 'Place';
          const parentName = parentDest ? parentDest.getString('name').trim() : '';
          if (usedSet.has(name.toLowerCase())) {
            const candidate = parentName ? `${name} (${parentName})` : `${name} (Spot)`;
            name = candidate;
            let suffix = 2;
            while (usedSet.has(name.toLowerCase())) {
              name = `${candidate} ${suffix}`;
              suffix += 1;
            }
          }
          usedSet.add(name.toLowerCase());

          const rec = new Record(freshDests);
          if (hh) rec.set('household', hh);
          if (parentDest) {
            rec.set('shared_editor_households', parentDest.getStringSlice('shared_editor_households'));
            rec.set('shared_viewer_households', parentDest.getStringSlice('shared_viewer_households'));
            rec.set('shared_editors', parentDest.getStringSlice('shared_editors'));
            rec.set('shared_viewers', parentDest.getStringSlice('shared_viewers'));
          }
          rec.set('name', name);
          rec.set('category', sp.getString('category') || 'other');
          rec.set('stance', sp.getString('stance') || 'recommended');
          rec.set('tags', parentName ? [parentName] : []);
          rec.set('recommended_by', sp.getString('recommended_by'));
          rec.set('url', sp.getString('url'));
          rec.set('address', sp.getString('address'));

          const spLat = sp.getFloat('latitude');
          const spLng = sp.getFloat('longitude');
          if (spLat !== 0 || spLng !== 0) {
            rec.set('latitude', spLat);
            rec.set('longitude', spLng);
            rec.set('radius_m', sp.getFloat('radius_m'));
          } else if (parentDest) {
            rec.set('latitude', parentDest.getFloat('latitude'));
            rec.set('longitude', parentDest.getFloat('longitude'));
            rec.set('radius_m', parentDest.getFloat('radius_m'));
          }

          rec.set('estimated_cost', sp.getFloat('estimated_cost'));
          rec.set('estimated_cost_currency', sp.getString('estimated_cost_currency') || 'USD');
          rec.set('estimated_cost_unit', sp.getString('estimated_cost_unit'));
          rec.set('attributes', sp.get('attributes'));
          rec.set('notes', sp.getString('notes'));
          rec.set('requires_reservation', sp.getBool('requires_reservation'));
          rec.set('booking_lead_value', sp.getFloat('booking_lead_value'));
          rec.set('booking_lead_unit', sp.getString('booking_lead_unit'));
          rec.set('booking_open_time', sp.getString('booking_open_time'));
          rec.set('booking_url', sp.getString('booking_url'));
          rec.set('booking_notes', sp.getString('booking_notes'));
          app.save(rec);

          spotIdToDestId.set(sp.id, rec.id);
        }
      } catch {
        // ignore if spots empty
      }
    }

    // 4. Add `destination`, `latitude`, `longitude`, `radius_m` to `visits`
    if (!visits.fields.getByName('destination')) {
      visits.fields.add(
        new RelationField({
          name: 'destination',
          collectionId: freshDests.id,
          required: false,
          maxSelect: 1,
        }),
      );
    }
    if (!visits.fields.getByName('latitude')) {
      visits.fields.add(new NumberField({ name: 'latitude', min: -90, max: 90 }));
    }
    if (!visits.fields.getByName('longitude')) {
      visits.fields.add(new NumberField({ name: 'longitude', min: -180, max: 180 }));
    }
    if (!visits.fields.getByName('radius_m')) {
      visits.fields.add(new NumberField({ name: 'radius_m', min: 0, max: 500000 }));
    }
    app.save(visits);

    const freshVisits = app.findCollectionByNameOrId('visits');
    const tripVisitDestSets = new Map();
    const tripVisitMaxOrder = new Map();
    try {
      const visitRecords = app.findAllRecords(freshVisits);
      for (const v of visitRecords) {
        const tripId = v.getString('trip');
        const oldSpotId = v.getString('spot');
        const mappedDestId = v.getString('destination') || spotIdToDestId.get(oldSpotId) || '';
        if (mappedDestId) {
          v.set('destination', mappedDestId);
          app.save(v);
          if (!tripVisitDestSets.has(tripId)) tripVisitDestSets.set(tripId, new Set());
          tripVisitDestSets.get(tripId).add(mappedDestId);
          const curMax = tripVisitMaxOrder.get(tripId) || 0;
          const ord = v.getFloat('sort_order') || 0;
          if (ord > curMax) tripVisitMaxOrder.set(tripId, ord);
        } else {
          app.delete(v);
        }
      }
    } catch {
      // empty
    }

    // Convert any `trips.destinations` that don't yet have a Visit into a planned Visit
    if (trips.fields.getByName('destinations')) {
      try {
        const tripRecords = app.findAllRecords(trips);
        for (const t of tripRecords) {
          const linkedDestIds = t.getStringSlice('destinations');
          const existingSet = tripVisitDestSets.get(t.id) || new Set();
          let nextOrder = (tripVisitMaxOrder.get(t.id) || 0) + 1;
          for (const dId of linkedDestIds) {
            if (!existingDestsById.has(dId) || existingSet.has(dId)) continue;
            const vRec = new Record(freshVisits);
            vRec.set('trip', t.id);
            vRec.set('destination', dId);
            vRec.set('status', 'planned');
            vRec.set('sort_order', nextOrder);
            vRec.set('notes', '');
            app.save(vRec);
            existingSet.add(dId);
            nextOrder += 1;
          }
        }
      } catch {
        // ignore
      }
    }

    // Finalize `visits`: make `destination` required, remove `spot`, update indexes
    const finalVisits = app.findCollectionByNameOrId('visits');
    const destField = finalVisits.fields.getByName('destination');
    if (destField) destField.required = true;
    if (finalVisits.fields.getByName('spot')) {
      finalVisits.fields.removeByName('spot');
    }
    finalVisits.indexes = [
      ...(finalVisits.indexes || []).filter((i) => !i.includes('idx_visits_spot')),
      'CREATE INDEX idx_visits_destination ON visits (destination)',
    ];
    app.save(finalVisits);

    // 5. Backfill `lodgings.destination` from `lodgings.spot` and remove `lodgings.spot`
    if (lodgings.fields.getByName('spot')) {
      try {
        const lodgingRecords = app.findAllRecords(lodgings);
        for (const l of lodgingRecords) {
          const oldSpotId = l.getString('spot');
          if (oldSpotId && spotIdToDestId.has(oldSpotId)) {
            l.set('destination', spotIdToDestId.get(oldSpotId));
            app.save(l);
          }
        }
      } catch {
        // ignore
      }
      const freshLodgings = app.findCollectionByNameOrId('lodgings');
      freshLodgings.fields.removeByName('spot');
      freshLodgings.indexes = [
        ...(freshLodgings.indexes || []).filter(
          (i) => !i.includes('idx_lodgings_spot') && !i.includes('idx_lodgings_destination'),
        ),
        'CREATE INDEX idx_lodgings_destination ON lodgings (destination)',
      ];
      app.save(freshLodgings);
    }

    // 6. Remove `trips.destinations` and drop `spots` collection
    const freshTrips = app.findCollectionByNameOrId('trips');
    if (freshTrips.fields.getByName('destinations')) {
      freshTrips.fields.removeByName('destinations');
      app.save(freshTrips);
    }

    if (spots) {
      try {
        app.delete(app.findCollectionByNameOrId('spots'));
      } catch {
        // ignore
      }
    }
  },
  () => {
    // Non-destructive down migration placeholder (flattening spots into destinations is irreversible)
  },
);
