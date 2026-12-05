/// <reference path="../pb_data/types.d.ts" />

/**
 * Fix `trips` createRule to use `:each ?=` when checking that the authenticated user
 * is included in the incoming `@request.body.members` relation array.
 */
migrate(
  (app) => {
    const trips = app.findCollectionByNameOrId('trips');
    trips.createRule =
      "@request.auth.id != '' && @request.body.members:each ?= @request.auth.id";
    app.save(trips);
  },
  (app) => {
    const trips = app.findCollectionByNameOrId('trips');
    trips.createRule =
      "@request.auth.id != '' && @request.body.members:isset = true && @request.body.members ?= @request.auth.id";
    app.save(trips);
  },
);
