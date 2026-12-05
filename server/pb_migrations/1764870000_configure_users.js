/// <reference path="../pb_data/types.d.ts" />

/**
 * Configure built-in `users` auth collection for Haversack:
 * - Public self-registration disabled (accounts provisioned by PocketBase admin).
 * - Authenticated household users can list/view each other for trip membership & task assignment.
 */
migrate(
  (app) => {
    const users = app.findCollectionByNameOrId('users');

    users.listRule = "@request.auth.id != ''";
    users.viewRule = "@request.auth.id != ''";
    users.createRule = null;
    users.updateRule = 'id = @request.auth.id';
    users.deleteRule = null;

    app.save(users);
  },
  (app) => {
    try {
      const users = app.findCollectionByNameOrId('users');
      users.listRule = 'id = @request.auth.id';
      users.viewRule = 'id = @request.auth.id';
      users.createRule = '';
      users.updateRule = 'id = @request.auth.id';
      users.deleteRule = 'id = @request.auth.id';
      app.save(users);
    } catch {
      // ignore if users collection does not exist
    }
  },
);
