/// <reference path="../pb_data/types.d.ts" />

/**
 * Create user-scoped `ai_settings` (server-only BYOK keys) and `ai_sessions`
 * (per-user synced chat history) collections for the AI Planning Assistant.
 */
migrate(
  (app) => {
    const users = app.findCollectionByNameOrId('users');
    const OWNER_ONLY = "@request.auth.id != '' && user = @request.auth.id";
    const OWNER_CREATE = "@request.auth.id != '' && @request.body.user = @request.auth.id";

    // 1. ai_settings — locked from direct client API access; managed exclusively by pb_hooks
    const settings = new Collection({
      type: 'base',
      name: 'ai_settings',
      listRule: null,
      viewRule: null,
      createRule: null,
      updateRule: null,
      deleteRule: null,
    });
    settings.fields.add(
      new RelationField({
        name: 'user',
        collectionId: users.id,
        required: true,
        cascadeDelete: true,
        maxSelect: 1,
      }),
    );
    settings.fields.add(
      new SelectField({
        name: 'provider',
        required: true,
        maxSelect: 1,
        values: ['gemini'],
      }),
    );
    settings.fields.add(new TextField({ name: 'api_key', max: 500 }));
    settings.fields.add(new TextField({ name: 'model', max: 120 }));
    settings.fields.add(new AutodateField({ name: 'created', onCreate: true, onUpdate: false }));
    settings.fields.add(new AutodateField({ name: 'updated', onCreate: true, onUpdate: true }));
    settings.indexes = ['CREATE UNIQUE INDEX idx_ai_settings_user ON ai_settings (user)'];
    app.save(settings);

    // 2. ai_sessions — owner-scoped chat threads synced across user's devices
    const sessions = new Collection({
      type: 'base',
      name: 'ai_sessions',
      listRule: OWNER_ONLY,
      viewRule: OWNER_ONLY,
      createRule: OWNER_CREATE,
      updateRule: OWNER_ONLY,
      deleteRule: OWNER_ONLY,
    });
    sessions.fields.add(
      new RelationField({
        name: 'user',
        collectionId: users.id,
        required: true,
        cascadeDelete: true,
        maxSelect: 1,
      }),
    );
    sessions.fields.add(new TextField({ name: 'title', required: true, max: 200 }));
    sessions.fields.add(new JSONField({ name: 'messages', required: true, maxSize: 2097152 }));
    sessions.fields.add(new AutodateField({ name: 'created', onCreate: true, onUpdate: false }));
    sessions.fields.add(new AutodateField({ name: 'updated', onCreate: true, onUpdate: true }));
    sessions.indexes = ['CREATE INDEX idx_ai_sessions_user_updated ON ai_sessions (user, updated)'];
    app.save(sessions);
  },
  (app) => {
    for (const name of ['ai_sessions', 'ai_settings']) {
      try {
        const col = app.findCollectionByNameOrId(name);
        app.delete(col);
      } catch {
        // ignore if already deleted
      }
    }
  },
);
