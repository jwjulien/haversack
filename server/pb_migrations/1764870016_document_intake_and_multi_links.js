/// <reference path="../pb_data/types.d.ts" />

/**
 * Upgrades `trip_documents` relation fields (`lodging`, `transit`, `visit`) from
 * single-link (`maxSelect: 1`) to multi-link (`maxSelect: 50`) so a single
 * confirmation PDF (such as a multi-leg flight receipt) can link to every
 * Lodging, Transit, or Visit it covers; adds `file_hash` (SHA-256) for
 * duplicate-upload detection; and adds `document_intake` to `change_sets.source`.
 */
migrate(
  (app) => {
    const docs = app.findCollectionByNameOrId('trip_documents');
    let docsChanged = false;

    for (const fieldName of ['lodging', 'transit', 'visit']) {
      const f = docs.fields.getByName(fieldName);
      if (f && f.maxSelect !== 50) {
        f.maxSelect = 50;
        docsChanged = true;
      }
    }

    if (!docs.fields.getByName('file_hash')) {
      docs.fields.add(new TextField({ name: 'file_hash', max: 128 }));
      docsChanged = true;
    }

    const hashIdx = 'CREATE INDEX idx_trip_documents_trip_hash ON trip_documents (trip, file_hash)';
    if (!docs.indexes.some((idx) => idx.includes('idx_trip_documents_trip_hash'))) {
      docs.indexes = [...docs.indexes, hashIdx];
      docsChanged = true;
    }

    if (docsChanged) {
      app.save(docs);
    }

    const changeSets = app.findCollectionByNameOrId('change_sets');
    const sourceField = changeSets.fields.getByName('source');
    if (sourceField && Array.isArray(sourceField.values) && !sourceField.values.includes('document_intake')) {
      sourceField.values = [...sourceField.values, 'document_intake'];
      app.save(changeSets);
    }
  },
  (app) => {
    try {
      const docs = app.findCollectionByNameOrId('trip_documents');
      let docsChanged = false;

      for (const fieldName of ['lodging', 'transit', 'visit']) {
        const f = docs.fields.getByName(fieldName);
        if (f && f.maxSelect !== 1) {
          f.maxSelect = 1;
          docsChanged = true;
        }
      }

      const hashField = docs.fields.getByName('file_hash');
      if (hashField) {
        docs.fields.removeById(hashField.id);
        docsChanged = true;
      }

      const filteredIndexes = docs.indexes.filter(
        (idx) => !idx.includes('idx_trip_documents_trip_hash'),
      );
      if (filteredIndexes.length !== docs.indexes.length) {
        docs.indexes = filteredIndexes;
        docsChanged = true;
      }

      if (docsChanged) {
        app.save(docs);
      }
    } catch {
      // ignore if collection absent
    }

    try {
      const changeSets = app.findCollectionByNameOrId('change_sets');
      const sourceField = changeSets.fields.getByName('source');
      if (sourceField && Array.isArray(sourceField.values)) {
        sourceField.values = sourceField.values.filter((v) => v !== 'document_intake');
        app.save(changeSets);
      }
    } catch {
      // ignore if collection absent
    }
  },
);
