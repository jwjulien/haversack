import { describe, expect, it } from 'vitest';
import {
  buildLegacyImportPlan,
  computeEndDate,
  extractAttributesFromNotes,
  parsePhpMyAdminPlacesJson,
} from './legacy-import';

describe('legacy places JSON importer', () => {
  it('treats legacy visits.length as nights (0/null = day stop, >= 1 = checkout date + length)', () => {
    expect(computeEndDate('2024-09-21', null)).toBeNull();
    expect(computeEndDate('2024-09-21', '')).toBeNull();
    expect(computeEndDate('2024-09-21', 0)).toBeNull();
    expect(computeEndDate('2024-09-21', '0')).toBeNull();
    expect(computeEndDate('2024-09-21', 1)).toBe('2024-09-22');
    expect(computeEndDate('2024-09-19', '2')).toBe('2024-09-21');
    expect(computeEndDate('2026-08-21', 5)).toBe('2026-08-26');
    expect(computeEndDate(null, 3)).toBeNull();
  });

  it('extracts both leading Key: Value headers and Markdown definition lists without losing prose', () => {
    const kvNote =
      'Site: 64W\r\nAccess: Walk To\r\nHammocks: No\r\n\r\nFirst camp site we stayed at.';
    const kvResult = extractAttributesFromNotes(kvNote);
    expect(kvResult.attributes).toEqual({
      Site: '64W',
      Access: 'Walk To',
      Hammocks: 'No',
    });
    expect(kvResult.cleanedNotes).toBe('First camp site we stayed at.');

    const defNote =
      'Great wide open site.\r\n\r\nShade\r\n:    Partial\r\n\r\nPrivate\r\n:    Yes';
    const defResult = extractAttributesFromNotes(defNote);
    expect(defResult.attributes).toEqual({
      Shade: 'Partial',
      Private: 'Yes',
    });
    expect(defResult.cleanedNotes).toBe('Great wide open site.');
  });

  it('parses phpMyAdmin JSON, groups Au Sable sites, skips migrated rows, and maps photos with activity fallback', () => {
    const sampleExport = JSON.stringify([
      { type: 'header', version: '5.3.0-dev' },
      {
        type: 'table',
        name: 'places',
        data: [
          {
            id: '1',
            title: 'Au Sable Camping',
            description: 'Dispersed river camping.',
            latitude: '44.4681',
            longitude: '-83.5879',
          },
          {
            id: '2',
            title: '***Migrated*** Au Sable Camping - 67D',
            description: '',
            latitude: '44.4717',
            longitude: '-83.5951',
          },
          {
            id: '3',
            title: 'Au Sable Camping - 88D',
            description: 'Huge site.\r\n\r\nShade\r\n:    Partial',
            latitude: '44.4669',
            longitude: '-83.537',
          },
          {
            id: '14',
            title: 'Burt Lake State Park',
            description: 'Great beach.',
            latitude: '45.4744',
            longitude: '-84.6669',
          },
        ],
      },
      {
        type: 'table',
        name: 'trips',
        data: [{ id: '1', title: 'Summer Camping 2024', notes: 'Annual trip.' }],
      },
      {
        type: 'table',
        name: 'visits',
        data: [
          {
            id: '10',
            idPlace: '3',
            date: '2011-07-28',
            length: '3',
            notes: 'Fun weekend.',
            idTrip: null,
            latitude: '44.4669',
            longitude: '-83.537',
            time: null,
          },
          {
            id: '20',
            idPlace: '14',
            date: '2024-07-24',
            length: '4',
            notes: 'Warm weather.',
            idTrip: '1',
            latitude: '45.4744',
            longitude: '-84.6669',
            time: null,
          },
        ],
      },
      {
        type: 'table',
        name: 'activities',
        data: [
          {
            id: '1',
            idVisit: '20',
            title: 'Kayak the River',
            description: 'Smooth paddle.',
            date: '2024-07-25',
          },
          {
            id: '2',
            idVisit: '20',
            title: 'Old Entry *Migrated*',
            description: 'Skip me.',
            date: '2024-07-25',
          },
        ],
      },
      {
        type: 'table',
        name: 'images',
        data: [
          {
            id: '100',
            idVisit: '20',
            idActivity: '1',
            filename: '20240725_120000.jpeg',
            caption: 'On the river',
          },
          {
            id: '101',
            idVisit: '20',
            idActivity: '2', // points to skipped *Migrated* activity -> falls back to visit 20
            filename: '20240725_130000.jpeg',
            caption: 'Beach shot',
          },
          {
            id: '102',
            idVisit: '10',
            idActivity: null,
            filename: '20110728_180000.jpeg',
            caption: '',
          },
        ],
      },
    ]);

    const dataset = parsePhpMyAdminPlacesJson(sampleExport);
    const plan = buildLegacyImportPlan(dataset, {
      skipMigrated: true,
      groupAuSableSites: true,
      importStandaloneVisits: true,
    });

    expect(plan.skippedMigratedPlaces).toBe(1);
    expect(plan.skippedMigratedActivities).toBe(1);
    expect(plan.photos).toHaveLength(3);

    // Activity photo links to activity visit; skipped-activity photo falls back to parent visit
    expect(plan.photos.find((p) => p.filename === '20240725_120000.jpeg')?.visitKey).toBe(
      'visit:activity:1',
    );
    expect(plan.photos.find((p) => p.filename === '20240725_130000.jpeg')?.visitKey).toBe(
      'visit:legacy:20',
    );
    expect(plan.photos.find((p) => p.filename === '20110728_180000.jpeg')?.visitKey).toBe(
      'visit:legacy:10',
    );

    // 3 flat places: Au Sable Camping + Burt Lake State Park + flattened activity "Kayak the River"
    expect(plan.destinations.map((d) => d.name)).toEqual([
      'Au Sable Camping',
      'Burt Lake State Park',
      'Kayak the River',
    ]);
    const kayakPlace = plan.destinations.find((d) => d.name === 'Kayak the River');
    expect(kayakPlace).toMatchObject({
      category: 'activity',
      tags: ['Burt Lake State Park'],
    });

    // Site 88D grouped under Au Sable Camping with campsite coordinates & site label on the Visit
    const visit88 = plan.visits.find((v) => v.key === 'visit:legacy:10');
    expect(visit88).toMatchObject({
      destinationKey: 'dest:au_sable_camping',
      latitude: 44.4669,
      longitude: -83.537,
    });
    expect(visit88?.notes).toContain('Site 88D');

    // 2 trips: Summer Camping 2024 (4 nights: 07-24 -> 07-28) + standalone 2011-07-28
    expect(plan.trips).toHaveLength(2);
    const summer = plan.trips.find((t) => t.name === 'Summer Camping 2024');
    expect(summer?.start).toBe('2024-07-24');
    expect(summer?.end).toBe('2024-07-28');

    // 3 visits: 88D standalone + Burt Lake + Kayak the River activity
    expect(plan.visits).toHaveLength(3);
  });

  it('attaches overlapping orphan visits to legacy trips and clusters nearby standalone visits', () => {
    const dataset = parsePhpMyAdminPlacesJson(
      JSON.stringify([
        {
          type: 'table',
          name: 'places',
          data: [
            { id: '1', title: 'Muskallonge State Park', description: '', latitude: null, longitude: null },
            { id: '2', title: 'Straits State Park', description: '', latitude: null, longitude: null },
            { id: '3', title: 'Tahquamenon Falls', description: '', latitude: null, longitude: null },
            { id: '4', title: 'Brockway Mountain', description: '', latitude: null, longitude: null },
            { id: '5', title: 'Hungarian Falls', description: '', latitude: null, longitude: null },
            { id: '6', title: 'Presque Isle Falls', description: '', latitude: null, longitude: null },
            { id: '7', title: 'Torch Lake', description: '', latitude: null, longitude: null },
          ],
        },
        {
          type: 'table',
          name: 'trips',
          data: [{ id: '2', title: 'Summer Camping 2023', notes: '' }],
        },
        {
          type: 'table',
          name: 'visits',
          data: [
            // Explicit trip visit: 2023-08-06..2023-08-12
            { id: '78', idPlace: '1', date: '2023-08-06', length: '6', notes: '', idTrip: '2', latitude: null, longitude: null, time: null },
            // Orphan 1 night before Muskallonge (2023-08-05..06) -> attaches to Summer Camping 2023
            { id: '81', idPlace: '2', date: '2023-08-05', length: '1', notes: '', idTrip: null, latitude: null, longitude: null, time: null },
            // Orphan day stop during Muskallonge (2023-08-09) -> attaches to Summer Camping 2023
            { id: '79', idPlace: '3', date: '2023-08-09', length: null, notes: '', idTrip: null, latitude: null, longitude: null, time: null },
            // Standalone cluster: 2017-05-19..2017-05-20 (3 stops -> 1 clustered trip)
            { id: '40', idPlace: '4', date: '2017-05-19', length: null, notes: '', idTrip: null, latitude: null, longitude: null, time: null },
            { id: '42', idPlace: '5', date: '2017-05-19', length: null, notes: '', idTrip: null, latitude: null, longitude: null, time: null },
            { id: '126', idPlace: '6', date: '2017-05-20', length: '0', notes: '', idTrip: null, latitude: null, longitude: null, time: null },
            // Unrelated standalone visit in another year
            { id: '35', idPlace: '7', date: '2016-07-10', length: null, notes: '', idTrip: null, latitude: null, longitude: null, time: null },
          ],
        },
        { type: 'table', name: 'activities', data: [] },
        { type: 'table', name: 'images', data: [] },
      ]),
    );

    const plan = buildLegacyImportPlan(dataset, {
      skipMigrated: true,
      groupAuSableSites: true,
      importStandaloneVisits: true,
      attachOrphansToTrips: true,
      clusterStandaloneVisits: true,
      clusterGapDays: 1,
    });

    expect(plan.attachedOrphanVisitsCount).toBe(2);
    // 3 trips total: Summer Camping 2023 (3 visits) + 2017-05-19 cluster (3 visits) + 2016-07-10 Torch Lake (1 visit)
    expect(plan.trips).toHaveLength(3);

    const summer2023 = plan.trips.find((t) => t.name === 'Summer Camping 2023')!;
    expect(summer2023.start).toBe('2023-08-05');
    expect(summer2023.end).toBe('2023-08-12');
    expect(summer2023.visitCount).toBe(3);

    const keweenaw = plan.trips.find((t) => t.isClustered)!;
    expect(keweenaw.start).toBe('2017-05-19');
    expect(keweenaw.end).toBe('2017-05-20');
    expect(keweenaw.visitCount).toBe(3);
    expect(keweenaw.name).toBe('2017-05-19 – Brockway Mountain (+2 more)');

    // Chronological sort_order on Summer Camping 2023: Straits (08-05) -> Muskallonge (08-06) -> Tahquamenon (08-09)
    const summerVisits = plan.visits
      .filter((v) => v.tripKey === summer2023.key)
      .sort((a, b) => a.sort_order - b.sort_order);
    expect(summerVisits.map((v) => v.date)).toEqual(['2023-08-05', '2023-08-06', '2023-08-09']);
  });
});
