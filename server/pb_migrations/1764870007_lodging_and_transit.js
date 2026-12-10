/// <reference path="../pb_data/types.d.ts" />

/**
 * Create member-scoped `lodgings` and `transits` collections, extend `expenses`
 * with optional `lodging` and `transit` links, and backfill existing multi-night
 * or `lodging`-spot Visits into `lodgings` (re-linking expenses and preserving photos).
 */
migrate(
  (app) => {
    const TRIP_MEMBER = "@request.auth.id != '' && trip.members.id ?= @request.auth.id";

    const trips = app.findCollectionByNameOrId('trips');
    const destinations = app.findCollectionByNameOrId('destinations');
    const spots = app.findCollectionByNameOrId('spots');
    const visits = app.findCollectionByNameOrId('visits');
    const expenses = app.findCollectionByNameOrId('expenses');

    // 1. lodgings
    const lodgings = new Collection({
      type: 'base',
      name: 'lodgings',
      listRule: TRIP_MEMBER,
      viewRule: TRIP_MEMBER,
      createRule: TRIP_MEMBER,
      updateRule: TRIP_MEMBER,
      deleteRule: TRIP_MEMBER,
    });
    lodgings.fields.add(
      new RelationField({
        name: 'trip',
        collectionId: trips.id,
        required: true,
        cascadeDelete: true,
        maxSelect: 1,
      }),
    );
    lodgings.fields.add(
      new RelationField({
        name: 'spot',
        collectionId: spots.id,
        cascadeDelete: false,
        maxSelect: 1,
      }),
    );
    lodgings.fields.add(
      new RelationField({
        name: 'destination',
        collectionId: destinations.id,
        cascadeDelete: false,
        maxSelect: 1,
      }),
    );
    lodgings.fields.add(new TextField({ name: 'name', required: true, max: 200 }));
    lodgings.fields.add(
      new SelectField({
        name: 'kind',
        required: true,
        maxSelect: 1,
        values: ['hotel', 'campground', 'rental', 'resort', 'hostel', 'friends_family', 'other'],
      }),
    );
    lodgings.fields.add(
      new SelectField({
        name: 'status',
        required: true,
        maxSelect: 1,
        values: ['planned', 'booked', 'stayed', 'cancelled'],
      }),
    );
    lodgings.fields.add(new TextField({ name: 'check_in', required: true, max: 10 }));
    lodgings.fields.add(new TextField({ name: 'check_out', required: true, max: 10 }));
    lodgings.fields.add(new TextField({ name: 'check_in_time', max: 40 }));
    lodgings.fields.add(new TextField({ name: 'check_out_time', max: 40 }));
    lodgings.fields.add(new TextField({ name: 'address', max: 300 }));
    lodgings.fields.add(new TextField({ name: 'url', max: 500 }));
    lodgings.fields.add(new TextField({ name: 'confirmation_number', max: 120 }));
    lodgings.fields.add(new NumberField({ name: 'latitude', min: -90, max: 90 }));
    lodgings.fields.add(new NumberField({ name: 'longitude', min: -180, max: 180 }));
    lodgings.fields.add(new NumberField({ name: 'estimated_cost', min: 0 }));
    lodgings.fields.add(new TextField({ name: 'currency', max: 8 }));
    lodgings.fields.add(new TextField({ name: 'notes', max: 20000 }));
    lodgings.fields.add(new AutodateField({ name: 'created', onCreate: true, onUpdate: false }));
    lodgings.fields.add(new AutodateField({ name: 'updated', onCreate: true, onUpdate: true }));
    lodgings.indexes = [
      'CREATE INDEX idx_lodgings_trip_checkin ON lodgings (trip, check_in)',
      'CREATE INDEX idx_lodgings_spot ON lodgings (spot)',
    ];
    app.save(lodgings);

    // 2. transits
    const transits = new Collection({
      type: 'base',
      name: 'transits',
      listRule: TRIP_MEMBER,
      viewRule: TRIP_MEMBER,
      createRule: TRIP_MEMBER,
      updateRule: TRIP_MEMBER,
      deleteRule: TRIP_MEMBER,
    });
    transits.fields.add(
      new RelationField({
        name: 'trip',
        collectionId: trips.id,
        required: true,
        cascadeDelete: true,
        maxSelect: 1,
      }),
    );
    transits.fields.add(
      new SelectField({
        name: 'mode',
        required: true,
        maxSelect: 1,
        values: [
          'drive',
          'flight',
          'ferry',
          'train',
          'bus',
          'rental_car',
          'shuttle',
          'parking',
          'other',
        ],
      }),
    );
    transits.fields.add(new TextField({ name: 'title', required: true, max: 200 }));
    transits.fields.add(
      new SelectField({
        name: 'status',
        required: true,
        maxSelect: 1,
        values: ['planned', 'booked', 'completed', 'cancelled'],
      }),
    );
    transits.fields.add(new TextField({ name: 'departure_date', max: 10 }));
    transits.fields.add(new TextField({ name: 'departure_time', max: 40 }));
    transits.fields.add(new TextField({ name: 'arrival_date', max: 10 }));
    transits.fields.add(new TextField({ name: 'arrival_time', max: 40 }));
    transits.fields.add(new NumberField({ name: 'sort_order' }));
    transits.fields.add(
      new RelationField({
        name: 'from_lodging',
        collectionId: lodgings.id,
        cascadeDelete: false,
        maxSelect: 1,
      }),
    );
    transits.fields.add(
      new RelationField({
        name: 'to_lodging',
        collectionId: lodgings.id,
        cascadeDelete: false,
        maxSelect: 1,
      }),
    );
    transits.fields.add(new TextField({ name: 'origin_name', max: 200 }));
    transits.fields.add(new NumberField({ name: 'origin_lat', min: -90, max: 90 }));
    transits.fields.add(new NumberField({ name: 'origin_lng', min: -180, max: 180 }));
    transits.fields.add(new TextField({ name: 'destination_name', max: 200 }));
    transits.fields.add(new NumberField({ name: 'destination_lat', min: -90, max: 90 }));
    transits.fields.add(new NumberField({ name: 'destination_lng', min: -180, max: 180 }));
    transits.fields.add(new TextField({ name: 'carrier', max: 120 }));
    transits.fields.add(new TextField({ name: 'reference_number', max: 120 }));
    transits.fields.add(new TextField({ name: 'url', max: 500 }));
    transits.fields.add(new NumberField({ name: 'estimated_cost', min: 0 }));
    transits.fields.add(new TextField({ name: 'currency', max: 8 }));
    transits.fields.add(new TextField({ name: 'notes', max: 20000 }));
    transits.fields.add(new AutodateField({ name: 'created', onCreate: true, onUpdate: false }));
    transits.fields.add(new AutodateField({ name: 'updated', onCreate: true, onUpdate: true }));
    transits.indexes = [
      'CREATE INDEX idx_transits_trip_dep ON transits (trip, departure_date, sort_order)',
    ];
    app.save(transits);

    // 3. Extend expenses with optional lodging and transit links
    expenses.fields.add(
      new RelationField({
        name: 'lodging',
        collectionId: lodgings.id,
        cascadeDelete: false,
        maxSelect: 1,
      }),
    );
    expenses.fields.add(
      new RelationField({
        name: 'transit',
        collectionId: transits.id,
        cascadeDelete: false,
        maxSelect: 1,
      }),
    );
    expenses.indexes = [
      ...(expenses.indexes || []),
      'CREATE INDEX idx_expenses_lodging ON expenses (lodging)',
      'CREATE INDEX idx_expenses_transit ON expenses (transit)',
    ];
    app.save(expenses);

    // 4. Backfill existing multi-night or lodging-category visits into lodgings
    const addOneDayIso = (iso) => {
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
      if (!m) return iso || '';
      const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + 1));
      return d.toISOString().slice(0, 10);
    };

    try {
      const allVisits = app.findAllRecords(visits);
      const spotCache = {};
      const getSpot = (spotId) => {
        if (!spotId) return null;
        if (spotCache[spotId] !== undefined) return spotCache[spotId];
        try {
          spotCache[spotId] = app.findRecordById(spots, spotId);
        } catch {
          spotCache[spotId] = null;
        }
        return spotCache[spotId];
      };

      for (const v of allVisits) {
        const vDate = String(v.get('date') || '').trim();
        const vEnd = String(v.get('end_date') || '').trim();
        const spot = getSpot(String(v.get('spot') || ''));
        const isMultiNight = Boolean(vDate && vEnd && vEnd > vDate);
        const isLodgingSpot = Boolean(spot && String(spot.get('category')) === 'lodging');
        if (!vDate || (!isMultiNight && !isLodgingSpot)) continue;

        const name = spot ? String(spot.get('name') || 'Lodging') : 'Lodging';
        const lowerName = name.toLowerCase();
        const kind =
          lowerName.includes('camp') ||
          lowerName.includes('state park') ||
          lowerName.includes('site ')
            ? 'campground'
            : lowerName.includes('resort')
              ? 'resort'
              : 'hotel';

        const vStatus = String(v.get('status') || 'planned');
        const status =
          vStatus === 'visited' ? 'stayed' : vStatus === 'skipped' ? 'cancelled' : 'planned';

        const checkOut = vEnd && vEnd >= vDate ? vEnd : addOneDayIso(vDate);

        const rec = new Record(lodgings);
        rec.set('trip', v.get('trip'));
        if (spot) {
          rec.set('spot', spot.id);
          rec.set('destination', spot.get('destination'));
          rec.set('address', spot.get('address') || '');
          rec.set('url', spot.get('url') || '');
          rec.set('latitude', spot.get('latitude') || 0);
          rec.set('longitude', spot.get('longitude') || 0);
          rec.set('estimated_cost', spot.get('estimated_cost') || 0);
          rec.set('currency', spot.get('estimated_cost_currency') || 'USD');
        }
        rec.set('name', name);
        rec.set('kind', kind);
        rec.set('status', status);
        rec.set('check_in', vDate);
        rec.set('check_out', checkOut);
        rec.set('check_in_time', v.get('time') || '');
        rec.set('notes', v.get('notes') || '');
        app.save(rec);

        // Re-link any expenses referencing this visit -> new lodging
        try {
          const linkedExpenses = app.findAllRecords(
            expenses,
            $dbx.exp('visit = {:vid}', { vid: v.id }),
          );
          for (const exp of linkedExpenses) {
            exp.set('lodging', rec.id);
            exp.set('visit', '');
            app.save(exp);
          }
        } catch {
          // ignore if none
        }

        // Preserve any trip_photos attached to this visit before deleting the visit
        try {
          const photosCol = app.findCollectionByNameOrId('trip_photos');
          const linkedPhotos = app.findAllRecords(
            photosCol,
            $dbx.exp('visit = {:vid}', { vid: v.id }),
          );
          for (const photo of linkedPhotos) {
            photo.set('visit', '');
            app.save(photo);
          }
        } catch {
          // ignore if none
        }

        app.delete(v);
      }
    } catch {
      // ignore backfill errors on empty databases
    }
  },
  (app) => {
    try {
      const expenses = app.findCollectionByNameOrId('expenses');
      expenses.fields.removeByName('lodging');
      expenses.fields.removeByName('transit');
      expenses.indexes = (expenses.indexes || []).filter(
        (idx) => !idx.includes('idx_expenses_lodging') && !idx.includes('idx_expenses_transit'),
      );
      app.save(expenses);
    } catch {
      // ignore
    }
    for (const name of ['transits', 'lodgings']) {
      try {
        const col = app.findCollectionByNameOrId(name);
        app.delete(col);
      } catch {
        // ignore
      }
    }
  },
);
