/// <reference path="../pb_data/types.d.ts" />

/**
 * Create member-scoped `trip_documents` collection with protected PDF/image
 * file storage and optional links to `lodgings`, `transits`, and `visits`.
 */
migrate(
  (app) => {
    const TRIP_MEMBER = "@request.auth.id != '' && trip.members.id ?= @request.auth.id";

    const trips = app.findCollectionByNameOrId('trips');
    const lodgings = app.findCollectionByNameOrId('lodgings');
    const transits = app.findCollectionByNameOrId('transits');
    const visits = app.findCollectionByNameOrId('visits');

    const docs = new Collection({
      type: 'base',
      name: 'trip_documents',
      listRule: TRIP_MEMBER,
      viewRule: TRIP_MEMBER,
      createRule: TRIP_MEMBER,
      updateRule: TRIP_MEMBER,
      deleteRule: TRIP_MEMBER,
    });

    docs.fields.add(
      new RelationField({
        name: 'trip',
        collectionId: trips.id,
        required: true,
        cascadeDelete: true,
        maxSelect: 1,
      }),
    );
    docs.fields.add(
      new RelationField({
        name: 'lodging',
        collectionId: lodgings.id,
        cascadeDelete: false,
        maxSelect: 1,
      }),
    );
    docs.fields.add(
      new RelationField({
        name: 'transit',
        collectionId: transits.id,
        cascadeDelete: false,
        maxSelect: 1,
      }),
    );
    docs.fields.add(
      new RelationField({
        name: 'visit',
        collectionId: visits.id,
        cascadeDelete: false,
        maxSelect: 1,
      }),
    );
    docs.fields.add(new TextField({ name: 'title', required: true, max: 200 }));
    docs.fields.add(
      new SelectField({
        name: 'category',
        required: true,
        maxSelect: 1,
        values: ['boarding_pass', 'lodging', 'transport', 'ticket', 'insurance', 'map', 'other'],
      }),
    );
    docs.fields.add(new TextField({ name: 'confirmation_code', max: 120 }));
    docs.fields.add(
      new FileField({
        name: 'file',
        protected: true,
        maxSelect: 1,
        maxSize: 20971520,
        mimeTypes: [
          'application/pdf',
          'image/jpeg',
          'image/png',
          'image/webp',
          'image/gif',
          'image/heic',
          'image/heif',
        ],
        thumbs: ['300x300', '1200x0'],
      }),
    );
    docs.fields.add(new TextField({ name: 'notes', max: 4000 }));
    docs.fields.add(new AutodateField({ name: 'created', onCreate: true, onUpdate: false }));
    docs.fields.add(new AutodateField({ name: 'updated', onCreate: true, onUpdate: true }));

    docs.indexes = [
      'CREATE INDEX idx_trip_documents_trip_cat ON trip_documents (trip, category)',
    ];

    app.save(docs);
  },
  (app) => {
    try {
      const docs = app.findCollectionByNameOrId('trip_documents');
      app.delete(docs);
    } catch {
      // ignore if already removed
    }
  },
);
