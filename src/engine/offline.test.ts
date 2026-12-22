import { describe, expect, it } from 'vitest';
import {
  applyOutboxToTripData,
  clusterGeoPoints,
  coalesceVisitPatch,
  computeTripTilePlan,
  formatByteSize,
  latLngToTile,
  type OutboxItem,
} from './offline';
import type { Visit } from './places';

describe('offline tile math & planner', () => {
  it('converts WGS84 coordinates to expected Slippy Map tiles', () => {
    expect(latLngToTile(0, 0, 0)).toEqual({ x: 0, y: 0 });
    expect(latLngToTile(0, 0, 1)).toEqual({ x: 1, y: 1 });
    // Islamorada, FL (~24.9243, -80.6278) at zoom 12
    const t = latLngToTile(24.9243, -80.6278, 12);
    expect(t.x).toBe(1130);
    expect(t.y).toBe(1755);
  });

  it('clusters far-apart hubs separately so intermediate empty space is not downloaded', () => {
    const mbs = { lat: 43.5329, lng: -84.0796 }; // Saginaw, MI
    const islamorada = { lat: 24.9243, lng: -80.6278 }; // Florida Keys
    const keyLargo = { lat: 25.0865, lng: -80.4473 }; // ~25 km from Islamorada? Actually ~25.5 km

    const clusters = clusterGeoPoints([mbs, islamorada, keyLargo], 30);
    expect(clusters).toHaveLength(2);

    const plan = computeTripTilePlan([mbs, islamorada], {
      minZoom: 10,
      maxZoom: 12,
      bufferKm: 8,
      maxTiles: 500,
    });
    expect(plan.clusterCount).toBe(2);
    expect(plan.truncated).toBe(false);
    // Should be a small handful of tiles around the two hubs, NOT thousands across the eastern US
    expect(plan.tiles.length).toBeGreaterThan(6);
    expect(plan.tiles.length).toBeLessThan(80);
  });

  it('deduplicates tiles for overlapping pins and respects maxTiles cap', () => {
    const p1 = { lat: 24.9243, lng: -80.6278 };
    const p2 = { lat: 24.925, lng: -80.628 };

    const planSingle = computeTripTilePlan([p1], { minZoom: 10, maxZoom: 13, bufferKm: 6 });
    const planPair = computeTripTilePlan([p1, p2], { minZoom: 10, maxZoom: 13, bufferKm: 6 });
    expect(planPair.tiles.length).toBe(planSingle.tiles.length);

    const capped = computeTripTilePlan([p1], {
      minZoom: 10,
      maxZoom: 15,
      bufferKm: 10,
      maxTiles: 25,
    });
    expect(capped.truncated).toBe(true);
    expect(capped.tiles.length).toBe(25);
    // Lower zooms should come first
    expect(capped.tiles[0].z).toBe(10);
  });
});

describe('offline outbox merge & helpers', () => {
  it('overlays pending journal entries, photos, visit patches, and expenses', () => {
    const baseVisit: Visit = {
      id: 'v1',
      trip: 't1',
      destination: 'd1',
      date: '2027-02-27',
      time: null,
      sort_order: 0,
      status: 'planned',
      verdict: null,
      notes: 'Original note',
    };

    const outbox: OutboxItem[] = [
      {
        id: 'ob1',
        tripId: 't1',
        kind: 'journal.create',
        createdAt: '2027-02-27T18:00:00Z',
        status: 'pending',
        tempId: 'local:j1',
        payload: {
          date: '2027-02-27',
          time: '18:00',
          sort_order: 0,
          title: 'Sunset at the dock',
          body: 'Pelicans everywhere.',
          author: 'u1',
        },
      },
      {
        id: 'ob2',
        tripId: 't1',
        kind: 'photo.upload',
        createdAt: '2027-02-27T18:05:00Z',
        status: 'pending',
        tempId: 'local:p1',
        payload: {
          visit: null,
          journal_entry: 'local:j1',
          caption: 'Dock view',
          blobKey: 'outbox:ob2',
          fileName: 'dock.jpg',
          mimeType: 'image/jpeg',
          uploaded_by: 'u1',
        },
      },
      {
        id: 'ob3',
        tripId: 't1',
        kind: 'visit.update',
        createdAt: '2027-02-27T19:00:00Z',
        status: 'pending',
        visitId: 'v1',
        patch: { status: 'visited', verdict: 'repeat', notes: 'Great kayaking launch' },
      },
      {
        id: 'ob4',
        tripId: 't1',
        kind: 'expense.create',
        createdAt: '2027-02-27T19:30:00Z',
        status: 'pending',
        tempId: 'local:e1',
        payload: {
          category: 'cat1',
          visit: 'v1',
          lodging: null,
          transit: null,
          title: 'Fish tacos',
          status: 'spent',
          amount: 42.5,
          currency: 'USD',
          home_amount: 42.5,
          date: '2027-02-27',
          notes: '',
        },
        receiptBlobs: [{ blobKey: 'outbox:ob4:0', fileName: 'rcpt.jpg', mimeType: 'image/jpeg' }],
      },
      // Unrelated trip should be ignored
      {
        id: 'ob5',
        tripId: 'other-trip',
        kind: 'journal.create',
        createdAt: '2027-02-27T20:00:00Z',
        status: 'pending',
        tempId: 'local:j2',
        payload: {
          date: '2027-02-27',
          time: null,
          sort_order: 0,
          title: 'Other',
          body: '',
          author: null,
        },
      },
    ];

    const merged = applyOutboxToTripData(
      't1',
      { visits: [baseVisit], journalEntries: [], tripPhotos: [], expenses: [] },
      outbox,
    );

    expect(merged.journalEntries).toHaveLength(1);
    expect(merged.journalEntries[0].id).toBe('local:j1');
    expect(merged.tripPhotos).toHaveLength(1);
    expect(merged.tripPhotos[0].journal_entry).toBe('local:j1');
    expect(merged.visits[0].status).toBe('visited');
    expect(merged.visits[0].verdict).toBe('repeat');
    expect(merged.visits[0].notes).toBe('Great kayaking launch');
    expect(merged.expenses).toHaveLength(1);
    expect(merged.expenses[0].receipts).toEqual(['outbox:ob4:0']);
    expect(merged.pendingIds.has('local:j1')).toBe(true);
    expect(merged.pendingIds.has('local:p1')).toBe(true);
    expect(merged.pendingIds.has('v1')).toBe(true);
    expect(merged.pendingIds.has('local:e1')).toBe(true);
    expect(merged.pendingIds.has('local:j2')).toBe(false);
  });

  it('coalesces consecutive visit patches', () => {
    const merged = coalesceVisitPatch(
      { status: 'visited', notes: 'First' },
      { verdict: 'repeat', notes: 'Updated' },
    );
    expect(merged).toEqual({ status: 'visited', verdict: 'repeat', notes: 'Updated' });
  });

  it('formats byte sizes cleanly', () => {
    expect(formatByteSize(0)).toBe('0 KB');
    expect(formatByteSize(512)).toBe('512 B');
    expect(formatByteSize(24 * 1024)).toBe('24 KB');
    expect(formatByteSize(2.5 * 1024 * 1024)).toBe('2.5 MB');
  });
});
