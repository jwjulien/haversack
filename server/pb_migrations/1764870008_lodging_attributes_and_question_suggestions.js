/// <reference path="../pb_data/types.d.ts" />

/**
 * Adds optional sparse `attributes` JSON map to `lodgings` and optional
 * `suggest_from` JSON array of itinerary suggestion rules to `questions`.
 */
migrate(
  (app) => {
    const lodgings = app.findCollectionByNameOrId('lodgings');
    if (!lodgings.fields.getByName('attributes')) {
      lodgings.fields.add(new JSONField({ name: 'attributes', maxSize: 100000 }));
      app.save(lodgings);
    }

    const questions = app.findCollectionByNameOrId('questions');
    if (!questions.fields.getByName('suggest_from')) {
      questions.fields.add(new JSONField({ name: 'suggest_from', maxSize: 100000 }));
      app.save(questions);
    }
  },
  (app) => {
    const lodgings = app.findCollectionByNameOrId('lodgings');
    const lodgingAttr = lodgings.fields.getByName('attributes');
    if (lodgingAttr) {
      lodgings.fields.removeById(lodgingAttr.id);
      app.save(lodgings);
    }

    const questions = app.findCollectionByNameOrId('questions');
    const suggestFrom = questions.fields.getByName('suggest_from');
    if (suggestFrom) {
      questions.fields.removeById(suggestFrom.id);
      app.save(questions);
    }
  },
);
