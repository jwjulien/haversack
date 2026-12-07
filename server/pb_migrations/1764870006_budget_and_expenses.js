/// <reference path="../pb_data/types.d.ts" />

/**
 * Add per-trip currency fields (`home_currency`, `exchange_rates`) and create
 * member-scoped `budget_categories` and `expenses` collections (with protected
 * `receipts` files).
 */
migrate(
  (app) => {
    const TRIP_MEMBER = "@request.auth.id != '' && trip.members.id ?= @request.auth.id";

    const trips = app.findCollectionByNameOrId('trips');
    const visits = app.findCollectionByNameOrId('visits');

    // 1. Extend trips with optional home_currency and exchange_rates
    trips.fields.add(new TextField({ name: 'home_currency', max: 8 }));
    trips.fields.add(new JSONField({ name: 'exchange_rates' }));
    app.save(trips);

    // 2. budget_categories
    const categories = new Collection({
      type: 'base',
      name: 'budget_categories',
      listRule: TRIP_MEMBER,
      viewRule: TRIP_MEMBER,
      createRule: TRIP_MEMBER,
      updateRule: TRIP_MEMBER,
      deleteRule: TRIP_MEMBER,
    });
    categories.fields.add(
      new RelationField({
        name: 'trip',
        collectionId: trips.id,
        required: true,
        cascadeDelete: true,
        maxSelect: 1,
      }),
    );
    categories.fields.add(new TextField({ name: 'name', required: true, max: 100 }));
    categories.fields.add(
      new SelectField({
        name: 'allowance_mode',
        required: true,
        maxSelect: 1,
        values: ['none', 'flat', 'per_day', 'per_night', 'per_person_day'],
      }),
    );
    categories.fields.add(new NumberField({ name: 'allowance_amount', min: 0 }));
    categories.fields.add(new NumberField({ name: 'sort_order' }));
    categories.fields.add(new AutodateField({ name: 'created', onCreate: true, onUpdate: false }));
    categories.fields.add(new AutodateField({ name: 'updated', onCreate: true, onUpdate: true }));
    categories.indexes = [
      'CREATE INDEX idx_budget_categories_trip ON budget_categories (trip, sort_order)',
    ];
    app.save(categories);

    // 3. expenses (with protected receipts)
    const expenses = new Collection({
      type: 'base',
      name: 'expenses',
      listRule: TRIP_MEMBER,
      viewRule: TRIP_MEMBER,
      createRule: TRIP_MEMBER,
      updateRule: TRIP_MEMBER,
      deleteRule: TRIP_MEMBER,
    });
    expenses.fields.add(
      new RelationField({
        name: 'trip',
        collectionId: trips.id,
        required: true,
        cascadeDelete: true,
        maxSelect: 1,
      }),
    );
    expenses.fields.add(
      new RelationField({
        name: 'category',
        collectionId: categories.id,
        required: true,
        cascadeDelete: false,
        maxSelect: 1,
      }),
    );
    expenses.fields.add(
      new RelationField({
        name: 'visit',
        collectionId: visits.id,
        cascadeDelete: false,
        maxSelect: 1,
      }),
    );
    expenses.fields.add(new TextField({ name: 'title', required: true, max: 200 }));
    expenses.fields.add(
      new SelectField({
        name: 'status',
        required: true,
        maxSelect: 1,
        values: ['estimated', 'booked', 'spent'],
      }),
    );
    expenses.fields.add(new NumberField({ name: 'amount', required: true, min: 0 }));
    expenses.fields.add(new TextField({ name: 'currency', required: true, max: 8 }));
    expenses.fields.add(new NumberField({ name: 'home_amount', min: 0 }));
    expenses.fields.add(new TextField({ name: 'date', max: 10 }));
    expenses.fields.add(
      new FileField({
        name: 'receipts',
        protected: true,
        maxSelect: 10,
        maxSize: 15728640, // 15 MB per file
        mimeTypes: [
          'image/jpeg',
          'image/png',
          'image/webp',
          'image/gif',
          'image/heic',
          'image/heif',
          'application/pdf',
        ],
        thumbs: ['300x300', '1200x0'],
      }),
    );
    expenses.fields.add(new TextField({ name: 'notes', max: 4000 }));
    expenses.fields.add(new AutodateField({ name: 'created', onCreate: true, onUpdate: false }));
    expenses.fields.add(new AutodateField({ name: 'updated', onCreate: true, onUpdate: true }));
    expenses.indexes = [
      'CREATE INDEX idx_expenses_trip_date ON expenses (trip, date)',
      'CREATE INDEX idx_expenses_category ON expenses (category)',
      'CREATE INDEX idx_expenses_visit ON expenses (visit)',
    ];
    app.save(expenses);
  },
  (app) => {
    for (const name of ['expenses', 'budget_categories']) {
      try {
        const col = app.findCollectionByNameOrId(name);
        app.delete(col);
      } catch {
        // ignore
      }
    }
    try {
      const trips = app.findCollectionByNameOrId('trips');
      trips.fields.removeByName('home_currency');
      trips.fields.removeByName('exchange_rates');
      app.save(trips);
    } catch {
      // ignore
    }
  },
);
