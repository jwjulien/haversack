/// <reference path="../pb_data/types.d.ts" />

/**
 * Create member-scoped `journal_entries` and `trip_photos` collections:
 * - Both are restricted to trip members via `trip.members.id ?= @request.auth.id`.
 * - `trip_photos.file` is marked `protected: true` so unauthenticated file requests are rejected.
 */
migrate(
  (app) => {
    const TRIP_MEMBER = "@request.auth.id != '' && trip.members.id ?= @request.auth.id";

    const users = app.findCollectionByNameOrId('users');
    const trips = app.findCollectionByNameOrId('trips');
    const visits = app.findCollectionByNameOrId('visits');

    // 1. journal_entries
    const journal = new Collection({
      type: 'base',
      name: 'journal_entries',
      listRule: TRIP_MEMBER,
      viewRule: TRIP_MEMBER,
      createRule: TRIP_MEMBER,
      updateRule: TRIP_MEMBER,
      deleteRule: TRIP_MEMBER,
    });
    journal.fields.add(
      new RelationField({
        name: 'trip',
        collectionId: trips.id,
        required: true,
        cascadeDelete: true,
        maxSelect: 1,
      }),
    );
    journal.fields.add(new TextField({ name: 'date', required: true, max: 10 }));
    journal.fields.add(new TextField({ name: 'time', max: 20 }));
    journal.fields.add(new NumberField({ name: 'sort_order' }));
    journal.fields.add(new TextField({ name: 'title', max: 200 }));
    journal.fields.add(new TextField({ name: 'body', required: true, max: 20000 }));
    journal.fields.add(
      new RelationField({
        name: 'author',
        collectionId: users.id,
        maxSelect: 1,
      }),
    );
    journal.fields.add(new AutodateField({ name: 'created', onCreate: true, onUpdate: false }));
    journal.fields.add(new AutodateField({ name: 'updated', onCreate: true, onUpdate: true }));
    journal.indexes = [
      'CREATE INDEX idx_journal_entries_trip_date ON journal_entries (trip, date, sort_order)',
    ];
    app.save(journal);

    // 2. trip_photos (protected files)
    const photos = new Collection({
      type: 'base',
      name: 'trip_photos',
      listRule: TRIP_MEMBER,
      viewRule: TRIP_MEMBER,
      createRule: TRIP_MEMBER,
      updateRule: TRIP_MEMBER,
      deleteRule: TRIP_MEMBER,
    });
    photos.fields.add(
      new RelationField({
        name: 'trip',
        collectionId: trips.id,
        required: true,
        cascadeDelete: true,
        maxSelect: 1,
      }),
    );
    photos.fields.add(
      new RelationField({
        name: 'visit',
        collectionId: visits.id,
        cascadeDelete: true,
        maxSelect: 1,
      }),
    );
    photos.fields.add(
      new RelationField({
        name: 'journal_entry',
        collectionId: journal.id,
        cascadeDelete: true,
        maxSelect: 1,
      }),
    );
    photos.fields.add(
      new FileField({
        name: 'file',
        required: true,
        protected: true,
        maxSelect: 1,
        maxSize: 15728640, // 15 MB
        mimeTypes: [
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
    photos.fields.add(new TextField({ name: 'caption', max: 500 }));
    photos.fields.add(
      new RelationField({
        name: 'uploaded_by',
        collectionId: users.id,
        maxSelect: 1,
      }),
    );
    photos.fields.add(new AutodateField({ name: 'created', onCreate: true, onUpdate: false }));
    photos.fields.add(new AutodateField({ name: 'updated', onCreate: true, onUpdate: true }));
    photos.indexes = [
      'CREATE INDEX idx_trip_photos_trip ON trip_photos (trip)',
      'CREATE INDEX idx_trip_photos_visit ON trip_photos (visit)',
      'CREATE INDEX idx_trip_photos_journal ON trip_photos (journal_entry)',
    ];
    app.save(photos);
  },
  (app) => {
    for (const name of ['trip_photos', 'journal_entries']) {
      try {
        const col = app.findCollectionByNameOrId(name);
        app.delete(col);
      } catch {
        // ignore
      }
    }
  },
);
