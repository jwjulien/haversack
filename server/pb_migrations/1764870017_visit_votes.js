/// <reference path="../pb_data/types.d.ts" />

/**
 * Collaborative Spot Voting:
 * - Creates `visit_votes` collection storing per-(visit, user) votes
 *   (`must_do`, `nice_to_have`, `skip`) and an optional short `note`.
 * - Allows all trip members (`owner`, `editor`, and `viewer`, whether direct or
 *   via shared households) to read all votes on a Trip and cast/update/clear
 *   their own votes without requiring write access to `visits`.
 */
migrate(
  (app) => {
    const trips = app.findCollectionByNameOrId('trips');
    const visits = app.findCollectionByNameOrId('visits');
    const users = app.findCollectionByNameOrId('users');

    const TRIP_CHILD_READ =
      "@request.auth.id != '' && (" +
      'trip.household.members.id ?= @request.auth.id || ' +
      'trip.owners.id ?= @request.auth.id || ' +
      'trip.editors.id ?= @request.auth.id || ' +
      'trip.viewers.id ?= @request.auth.id || ' +
      'trip.shared_editor_households.members.id ?= @request.auth.id || ' +
      'trip.shared_viewer_households.members.id ?= @request.auth.id)';

    const visitVotes = new Collection({
      type: 'base',
      name: 'visit_votes',
      listRule: TRIP_CHILD_READ,
      viewRule: TRIP_CHILD_READ,
      createRule:
        `${TRIP_CHILD_READ} && ` +
        '@request.body.user = @request.auth.id && ' +
        'visit.trip = trip',
      updateRule:
        `${TRIP_CHILD_READ} && ` +
        'user = @request.auth.id && ' +
        '(@request.body.user:isset = false || @request.body.user = @request.auth.id) && ' +
        '(@request.body.trip:isset = false || @request.body.trip = trip) && ' +
        '(@request.body.visit:isset = false || @request.body.visit = visit)',
      deleteRule: `${TRIP_CHILD_READ} && user = @request.auth.id`,
    });

    visitVotes.fields.add(
      new RelationField({
        name: 'trip',
        collectionId: trips.id,
        required: true,
        cascadeDelete: true,
        maxSelect: 1,
      }),
    );
    visitVotes.fields.add(
      new RelationField({
        name: 'visit',
        collectionId: visits.id,
        required: true,
        cascadeDelete: true,
        maxSelect: 1,
      }),
    );
    visitVotes.fields.add(
      new RelationField({
        name: 'user',
        collectionId: users.id,
        required: true,
        cascadeDelete: true,
        maxSelect: 1,
      }),
    );
    visitVotes.fields.add(
      new SelectField({
        name: 'vote',
        required: true,
        maxSelect: 1,
        values: ['must_do', 'nice_to_have', 'skip'],
      }),
    );
    visitVotes.fields.add(new TextField({ name: 'note', max: 500 }));
    visitVotes.fields.add(new AutodateField({ name: 'created', onCreate: true, onUpdate: false }));
    visitVotes.fields.add(new AutodateField({ name: 'updated', onCreate: true, onUpdate: true }));

    visitVotes.indexes = [
      'CREATE UNIQUE INDEX idx_visit_votes_visit_user ON visit_votes (visit, user)',
      'CREATE INDEX idx_visit_votes_trip ON visit_votes (trip)',
    ];

    app.save(visitVotes);
  },
  (app) => {
    try {
      const visitVotes = app.findCollectionByNameOrId('visit_votes');
      app.delete(visitVotes);
    } catch {
      // ignore if collection absent
    }
  },
);
