/// <reference path="../pb_data/types.d.ts" />

/**
 * Create `change_sets` collection for persisting proposed, applied, and discarded
 * Change Sets from Post-Trip Review, the AI Planning Assistant, and MCP integrations.
 */
migrate(
  (app) => {
    const AUTH_ONLY = "@request.auth.id != ''";
    const users = app.findCollectionByNameOrId('users');

    const col = new Collection({
      type: 'base',
      name: 'change_sets',
      listRule: AUTH_ONLY,
      viewRule: AUTH_ONLY,
      createRule: AUTH_ONLY,
      updateRule: AUTH_ONLY,
      deleteRule: AUTH_ONLY,
    });

    col.fields.add(new TextField({ name: 'title', required: true, max: 200 }));
    col.fields.add(
      new SelectField({
        name: 'source',
        required: true,
        maxSelect: 1,
        values: ['user', 'post_trip_review', 'ai_assistant', 'mcp'],
      }),
    );
    col.fields.add(new JSONField({ name: 'commands', required: true }));
    col.fields.add(
      new SelectField({
        name: 'status',
        required: true,
        maxSelect: 1,
        values: ['proposed', 'applied', 'discarded'],
      }),
    );
    col.fields.add(
      new RelationField({
        name: 'created_by',
        collectionId: users.id,
        maxSelect: 1,
      }),
    );
    col.fields.add(
      new RelationField({
        name: 'applied_by',
        collectionId: users.id,
        maxSelect: 1,
      }),
    );
    col.fields.add(new AutodateField({ name: 'created', onCreate: true, onUpdate: false }));
    col.fields.add(new AutodateField({ name: 'updated', onCreate: true, onUpdate: true }));

    app.save(col);
  },
  (app) => {
    try {
      const col = app.findCollectionByNameOrId('change_sets');
      app.delete(col);
    } catch {
      // ignore if already deleted
    }
  },
);
