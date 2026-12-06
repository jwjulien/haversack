/// <reference path="../pb_data/types.d.ts" />

/**
 * Automatically attribute `trip_entries` mutations to the authenticated user
 * so check-offs, skips, and edits always record `updated_by`.
 */
onRecordCreateRequest((e) => {
  if (e.auth && e.record) {
    e.record.set('updated_by', e.auth.id);
  }
  return e.next();
}, 'trip_entries');

onRecordUpdateRequest((e) => {
  if (e.auth && e.record) {
    e.record.set('updated_by', e.auth.id);
  }
  return e.next();
}, 'trip_entries');

onRecordCreateRequest((e) => {
  if (e.auth && e.record && !e.record.getString('author')) {
    e.record.set('author', e.auth.id);
  }
  return e.next();
}, 'journal_entries');

onRecordCreateRequest((e) => {
  if (e.auth && e.record && !e.record.getString('uploaded_by')) {
    e.record.set('uploaded_by', e.auth.id);
  }
  return e.next();
}, 'trip_photos');
