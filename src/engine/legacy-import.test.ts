import { describe, expect, it } from 'vitest';
import {
  buildLegacyImportPlan,
  extractAttributesFromNotes,
  parsePhpMyAdminPlacesJson,
} from './legacy-import';

describe('legacy places JSON importer', () => {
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

  it('parses phpMyAdmin JSON, groups Au Sable sites, skips migrated rows, and synthesizes standalone trips', () => {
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
        data: [{ id: '1' }, { id: '2' }],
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
    expect(plan.deferredImagesCount).toBe(2);

    // 2 destinations: Au Sable Camping + Burt Lake State Park
    expect(plan.destinations.map((d) => d.name)).toEqual([
      'Au Sable Camping',
      'Burt Lake State Park',
    ]);

    // Site 88D grouped under Au Sable Camping with Shade: Partial attribute
    const site88 = plan.spots.find((s) => s.name === 'Site 88D');
    expect(site88).toMatchObject({
      category: 'lodging',
      attributes: { Site: '88D', Shade: 'Partial' },
    });

    // 2 trips: Summer Camping 2024 + standalone 2011-07-28 – Au Sable Camping
    expect(plan.trips).toHaveLength(2);
    const summer = plan.trips.find((t) => t.name === 'Summer Camping 2024');
    expect(summer?.start).toBe('2024-07-24');
    expect(summer?.end).toBe('2024-07-27');

    // 3 visits: 88D standalone + Burt Lake + Kayak the River activity
    expect(plan.visits).toHaveLength(3);
  });
});
