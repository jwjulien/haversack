import { describe, expect, it } from 'vitest';
import { resolveClimateBaseTargets } from './climate';
import { buildTripRoutePolyline, resolveTripDiscoveryAnchors } from './discovery';
import {
  computeWaypointRouteSummary,
  createTripWaypoint,
  parseTripWaypoints,
  reorderTripWaypoints,
  type TripWaypoint,
} from './waypoints';

const sampleWaypoints: TripWaypoint[] = [
  createTripWaypoint({
    id: 'wp1',
    label: 'Bay City, MI',
    latitude: 43.5945,
    longitude: -83.8889,
    approx_nights: null,
    notes: 'Start',
  }),
  createTripWaypoint({
    id: 'wp2',
    label: 'Finger Lakes, NY',
    latitude: 42.444,
    longitude: -76.5019,
    approx_nights: 2,
    notes: 'Wineries & gorges',
  }),
  createTripWaypoint({
    id: 'wp3',
    label: 'Burlington, VT',
    latitude: 44.4759,
    longitude: -73.2121,
    approx_nights: 2,
  }),
  createTripWaypoint({
    id: 'wp4',
    label: 'Bar Harbor, ME',
    latitude: 44.3876,
    longitude: -68.2039,
    approx_nights: 3,
    notes: 'Acadia',
  }),
];

describe('Trip Route Sketch Waypoints', () => {
  it('parses valid waypoints defensively and discards malformed entries', () => {
    const parsed = parseTripWaypoints([
      { id: 'a', label: ' Bay City, MI ', latitude: 43.5945, longitude: -83.8889, approx_nights: 0, notes: ' Start ' },
      { id: 'a', label: '', latitude: '44.3876', longitude: '-68.2039', approx_nights: 3.4 },
      { id: 'bad', label: 'Invalid', latitude: 999, longitude: 0 },
      null,
      'not-an-object',
    ]);
    expect(parsed).toHaveLength(2);
    expect(parsed[0]).toEqual({
      id: 'a',
      label: 'Bay City, MI',
      latitude: 43.5945,
      longitude: -83.8889,
      approx_nights: 0,
      notes: 'Start',
    });
    expect(parsed[1].id).not.toBe('a');
    expect(parsed[1].label).toBe('Waypoint 2');
    expect(parsed[1].approx_nights).toBe(3);
  });

  it('reorders waypoints cleanly without mutating the original array', () => {
    const reordered = reorderTripWaypoints(sampleWaypoints, 2, 1);
    expect(reordered.map((w) => w.id)).toEqual(['wp1', 'wp3', 'wp2', 'wp4']);
    expect(sampleWaypoints.map((w) => w.id)).toEqual(['wp1', 'wp2', 'wp3', 'wp4']);
  });

  it('computes total nights and straight-line leg distances', () => {
    const summary = computeWaypointRouteSummary(sampleWaypoints);
    expect(summary.count).toBe(4);
    expect(summary.hasNightEstimates).toBe(true);
    expect(summary.totalNights).toBe(7);
    expect(summary.legs).toHaveLength(3);
    expect(summary.totalMiles).toBeGreaterThan(700);
    expect(summary.totalMiles).toBeLessThan(1200);
  });

  it('feeds waypoints into Discovery anchors and Along-the-Route fallback polyline', () => {
    const anchors = resolveTripDiscoveryAnchors([], [], [], sampleWaypoints);
    expect(anchors).toHaveLength(4);
    expect(anchors[0].kind).toBe('waypoint');
    expect(anchors[1].subtitle).toContain('~2 nights');

    const polyline = buildTripRoutePolyline([], [], [], sampleWaypoints);
    expect(polyline).toHaveLength(4);
    expect(polyline[0]).toEqual([43.5945, -83.8889]);
    expect(polyline[3]).toEqual([44.3876, -68.2039]);
  });

  it('falls back to sampled waypoints for Annual Climate Guide when no lodgings or visits exist', () => {
    const targets = resolveClimateBaseTargets(
      { start: null, end: null },
      [],
      [],
      [],
      sampleWaypoints,
    );
    expect(targets).toHaveLength(4);
    expect(targets.every((t) => t.kind === 'waypoint')).toBe(true);
    expect(targets[0].startDate).toBeNull();
  });
});
