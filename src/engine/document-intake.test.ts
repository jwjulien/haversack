import { describe, expect, it } from 'vitest';
import {
  matchDestinationForLodging,
  parseExtractedDocument,
  rankTripsForExtraction,
  reconcileDocumentIntake,
  type TripMatchCandidate,
} from './document-intake';
import type { TripDocument } from './documents';
import type { Lodging, Transit } from './logistics';
import type { Destination } from './places';

function makeLodging(partial: Partial<Lodging>): Lodging {
  return {
    id: partial.id ?? 'lodg_1',
    trip: partial.trip ?? 'trip_1',
    destination: partial.destination ?? null,
    name: partial.name ?? 'Sample Resort',
    kind: partial.kind ?? 'resort',
    status: partial.status ?? 'planned',
    check_in: partial.check_in ?? '2027-02-27',
    check_out: partial.check_out ?? '2027-03-06',
    check_in_time: partial.check_in_time ?? null,
    check_out_time: partial.check_out_time ?? null,
    address: partial.address ?? '',
    url: partial.url ?? '',
    confirmation_number: partial.confirmation_number ?? '',
    latitude: partial.latitude ?? null,
    longitude: partial.longitude ?? null,
    estimated_cost: partial.estimated_cost ?? null,
    currency: partial.currency ?? 'USD',
    attributes: partial.attributes ?? {},
    notes: partial.notes ?? '',
  };
}

function makeTransit(partial: Partial<Transit>): Transit {
  return {
    id: partial.id ?? 'tr_1',
    trip: partial.trip ?? 'trip_1',
    mode: partial.mode ?? 'flight',
    title: partial.title ?? 'Sample Flight',
    status: partial.status ?? 'booked',
    departure_date: partial.departure_date ?? '2027-02-26',
    departure_time: partial.departure_time ?? null,
    arrival_date: partial.arrival_date ?? '2027-02-26',
    arrival_time: partial.arrival_time ?? null,
    sort_order: partial.sort_order ?? 0,
    from_lodging: partial.from_lodging ?? null,
    to_lodging: partial.to_lodging ?? null,
    origin_name: partial.origin_name ?? 'AAA',
    origin_lat: null,
    origin_lng: null,
    destination_name: partial.destination_name ?? 'BBB',
    destination_lat: null,
    destination_lng: null,
    carrier: partial.carrier ?? 'Sample Air',
    reference_number: partial.reference_number ?? 'PNR123',
    url: '',
    estimated_cost: partial.estimated_cost ?? null,
    currency: partial.currency ?? 'USD',
    notes: partial.notes ?? '',
  };
}

describe('document-intake engine', () => {
  it('parses a 4-leg round-trip flight receipt and keeps total cost on primary leg only', () => {
    const extracted = parseExtractedDocument({
      detected_type: 'flight',
      confidence: 'high',
      document: {
        title: 'Sample Air Flight Receipt',
        category: 'transport',
        confirmation_code: 'XYZ789',
      },
      lodgings: [],
      transits: [
        {
          mode: 'flight',
          title: 'Sample Air SA 101 (AAA → BBB)',
          departure_date: '2027-02-26',
          origin_name: 'AAA',
          destination_name: 'BBB',
          carrier: 'Sample Air',
          reference_number: 'XYZ789',
          estimated_cost: 1200.5,
          currency: 'usd',
        },
        {
          mode: 'flight',
          title: 'Sample Air SA 202 (BBB → CCC)',
          departure_date: '2027-02-26',
          origin_name: 'BBB',
          destination_name: 'CCC',
          carrier: 'Sample Air',
          reference_number: 'XYZ789',
          // Simulate model accidentally repeating total price across legs
          estimated_cost: 1200.5,
          currency: 'USD',
        },
        {
          mode: 'flight',
          title: 'Sample Air SA 303 (CCC → BBB)',
          departure_date: '2027-03-06',
          origin_name: 'CCC',
          destination_name: 'BBB',
          carrier: 'Sample Air',
          reference_number: 'XYZ789',
          estimated_cost: 1200.5,
        },
        {
          mode: 'flight',
          title: 'Sample Air SA 404 (BBB → AAA)',
          departure_date: '2027-03-06',
          origin_name: 'BBB',
          destination_name: 'AAA',
          carrier: 'Sample Air',
          reference_number: 'XYZ789',
          estimated_cost: null,
        },
      ],
    });

    expect(extracted.transits).toHaveLength(4);
    expect(extracted.transits[0].estimated_cost).toBe(1200.5);
    expect(extracted.transits[0].currency).toBe('USD');
    expect(extracted.transits[1].estimated_cost).toBeNull();
    expect(extracted.transits[2].estimated_cost).toBeNull();
    expect(extracted.transits[3].estimated_cost).toBeNull();

    const recon = reconcileDocumentIntake({
      tripId: 'trip_1',
      extracted,
      existingLodgings: [],
      existingTransits: [],
      documentId: 'doc_flight_1',
    });

    expect(recon.isNoOp).toBe(false);
    expect(recon.createdCount).toBe(4);
    expect(recon.linkedTransitRefs).toEqual([
      '$transit_1',
      '$transit_2',
      '$transit_3',
      '$transit_4',
    ]);
    const docCmd = recon.commands.find((c) => c.type === 'tripDocument.update');
    expect(docCmd?.type).toBe('tripDocument.update');
    if (docCmd?.type === 'tripDocument.update') {
      expect(docCmd.payload.transits).toEqual([
        '$transit_1',
        '$transit_2',
        '$transit_3',
        '$transit_4',
      ]);
    }
  });

  it('smart-merges a lodging confirmation into an existing planned stay and links matching Place', () => {
    const existing = makeLodging({
      id: 'lodg_existing',
      name: 'Coral Bay Resort',
      status: 'planned',
      check_in: '2027-02-27',
      check_out: '2027-03-06',
      notes: 'Ask for upper floor.',
    });
    const destinations: Destination[] = [
      {
        id: 'dest_coral',
        name: 'Coral Bay Resort & Marina',
        category: 'lodging',
        stance: 'recommended',
        tags: ['Florida Keys'],
        recommended_by: '',
        url: '',
        address: '',
        latitude: 24.9,
        longitude: -80.6,
        estimated_cost: null,
        estimated_cost_currency: 'USD',
        estimated_cost_unit: null,
        attributes: {},
        notes: '',
      },
    ];

    expect(matchDestinationForLodging('Coral Bay Resort', destinations)?.id).toBe('dest_coral');

    const extracted = parseExtractedDocument({
      detected_type: 'lodging',
      confidence: 'high',
      document: {
        title: 'Coral Bay Resort Confirmation',
        category: 'lodging',
        confirmation_code: 'RES-9901',
      },
      lodgings: [
        {
          name: 'Coral Bay Resort',
          kind: 'resort',
          check_in: '2027-02-27',
          check_out: '2027-03-06',
          check_in_time: '3:00 pm',
          check_out_time: '10:30 am',
          confirmation_number: 'RES-9901',
          estimated_cost: 1850.0,
          notes: 'Office hours 8:30 AM - 4:00 PM. Deposit paid: $250.',
        },
      ],
      transits: [],
    });

    const recon = reconcileDocumentIntake({
      tripId: 'trip_1',
      extracted,
      existingLodgings: [existing],
      existingTransits: [],
      destinations,
      documentId: 'doc_lodg_1',
    });

    expect(recon.updatedCount).toBe(1);
    expect(recon.createdCount).toBe(0);
    expect(recon.conflictCount).toBe(0);
    const updateCmd = recon.commands[0];
    expect(updateCmd.type).toBe('lodging.update');
    if (updateCmd.type === 'lodging.update') {
      expect(updateCmd.payload.status).toBe('booked');
      expect(updateCmd.payload.check_in_time).toBe('15:00');
      expect(updateCmd.payload.check_out_time).toBe('10:30');
      expect(updateCmd.payload.confirmation_number).toBe('RES-9901');
      expect(updateCmd.payload.destination).toBe('dest_coral');
      expect(updateCmd.payload.notes).toContain('Ask for upper floor.');
      expect(updateCmd.payload.notes).toContain('Deposit paid: $250.');
    }
  });

  it('enriching an existing flight leg fills missing times and flags conflicting values', () => {
    const existingLeg = makeTransit({
      id: 'tr_leg_1',
      title: 'Sample Air SA 101 (AAA → BBB)',
      departure_date: '2027-02-26',
      departure_time: null,
      arrival_time: null,
      origin_name: 'AAA',
      destination_name: 'BBB',
      reference_number: 'XYZ789',
      carrier: 'Sample Air',
      estimated_cost: 1200.5,
    });

    const boardingPass = parseExtractedDocument({
      detected_type: 'flight',
      confidence: 'high',
      document: {
        title: 'Sample Air Boarding Pass',
        category: 'boarding_pass',
        confirmation_code: 'XYZ789',
      },
      lodgings: [],
      transits: [
        {
          mode: 'flight',
          title: 'Sample Air SA 101 (AAA → BBB)',
          departure_date: '2027-02-26',
          departure_time: '07:15',
          arrival_date: '2027-02-26',
          arrival_time: '08:40',
          origin_name: 'AAA',
          destination_name: 'BBB',
          carrier: 'Sample Air',
          reference_number: 'XYZ789',
          estimated_cost: 1250.0, // conflict with existing 1200.5
          notes: 'Gate B12, Seat 14A',
        },
      ],
    });

    const recon = reconcileDocumentIntake({
      tripId: 'trip_1',
      extracted: boardingPass,
      existingLodgings: [],
      existingTransits: [existingLeg],
      documentId: 'doc_bp_1',
    });

    expect(recon.updatedCount).toBe(1);
    expect(recon.conflictCount).toBe(1);
    const updateCmd = recon.commands[0];
    expect(updateCmd.type).toBe('transit.update');
    if (updateCmd.type === 'transit.update') {
      expect(updateCmd.payload.departure_time).toBe('07:15');
      expect(updateCmd.payload.arrival_time).toBe('08:40');
      expect(updateCmd.payload._meta?.conflicts?.estimated_cost).toEqual({
        existing: 1200.5,
        proposed: 1250,
      });
    }
  });

  it('detects no-op re-uploads and matching file_hash without creating duplicate commands', () => {
    const existingRental = makeTransit({
      id: 'tr_car',
      mode: 'rental_car',
      title: 'Budget Intermediate SUV',
      departure_date: '2027-02-26',
      departure_time: '23:30',
      arrival_date: '2027-03-06',
      arrival_time: '12:00',
      origin_name: 'CCC Airport',
      destination_name: 'CCC Airport',
      carrier: 'Budget',
      reference_number: 'RENT9988',
      estimated_cost: 410.0,
      notes: 'Agency confirmation: AGY-5544',
    });
    const existingDoc: TripDocument = {
      id: 'doc_existing',
      collectionId: 'col',
      collectionName: 'trip_documents',
      trip: 'trip_1',
      lodgings: [],
      transits: ['tr_car'],
      visits: [],
      title: 'Budget Rental Confirmation',
      category: 'transport',
      confirmation_code: 'RENT9988',
      file: 'rental.pdf',
      file_hash: 'abc123deadbeef',
      notes: '',
      created: '2026-12-14T00:00:00Z',
    };

    const extracted = parseExtractedDocument({
      detected_type: 'rental_car',
      confidence: 'high',
      document: {
        title: 'Budget Rental Confirmation',
        category: 'transport',
        confirmation_code: 'RENT9988',
      },
      lodgings: [],
      transits: [
        {
          mode: 'rental_car',
          title: 'Budget Intermediate SUV',
          departure_date: '2027-02-26',
          departure_time: '23:30',
          arrival_date: '2027-03-06',
          arrival_time: '12:00',
          origin_name: 'CCC Airport',
          destination_name: 'CCC Airport',
          carrier: 'Budget',
          reference_number: 'RENT9988',
          estimated_cost: 410.0,
          notes: 'Agency confirmation: AGY-5544',
        },
      ],
    });

    const recon = reconcileDocumentIntake({
      tripId: 'trip_1',
      extracted,
      existingLodgings: [],
      existingTransits: [existingRental],
      existingDocuments: [existingDoc],
      fileHash: 'abc123deadbeef',
    });

    expect(recon.isNoOp).toBe(true);
    expect(recon.commands).toHaveLength(0);
    expect(recon.unchangedCount).toBe(1);
    expect(recon.duplicateFileDocument?.id).toBe('doc_existing');
  });

  it('ranks candidate trips by date overlap and destination match', () => {
    const trips: TripMatchCandidate[] = [
      {
        id: 't_summer',
        name: 'Summer Lake Camping',
        start: '2027-07-10',
        end: '2027-07-18',
        status: 'planning',
      },
      {
        id: 't_keys',
        name: '2027 Florida Keys',
        start: '2027-02-26',
        end: '2027-03-06',
        status: 'planning',
      },
    ];
    const destinations: Destination[] = [
      {
        id: 'd_lake',
        name: 'Northern Michigan',
        category: 'area',
        stance: 'recommended',
        tags: [],
        recommended_by: '',
        url: '',
        address: '',
        latitude: null,
        longitude: null,
        estimated_cost: null,
        estimated_cost_currency: 'USD',
        estimated_cost_unit: null,
        attributes: {},
        notes: '',
      },
      {
        id: 'd_keys',
        name: 'Islamorada, Florida',
        category: 'area',
        stance: 'recommended',
        tags: [],
        recommended_by: '',
        url: '',
        address: '',
        latitude: null,
        longitude: null,
        estimated_cost: null,
        estimated_cost_currency: 'USD',
        estimated_cost_unit: null,
        attributes: {},
        notes: '',
      },
    ];

    const extracted = parseExtractedDocument({
      detected_type: 'lodging',
      confidence: 'high',
      document: { title: 'Coral Bay Resort Confirmation', category: 'lodging' },
      lodgings: [
        {
          name: 'Coral Bay Resort',
          kind: 'resort',
          check_in: '2027-02-27',
          check_out: '2027-03-06',
          location_hint: 'Islamorada, Florida',
        },
      ],
      transits: [],
    });

    const ranked = rankTripsForExtraction(extracted, trips, destinations);
    expect(ranked[0].trip.id).toBe('t_keys');
    expect(ranked[0].score).toBeGreaterThan(ranked[1].score);
    expect(ranked[0].reasons.length).toBeGreaterThan(0);
  });
});
