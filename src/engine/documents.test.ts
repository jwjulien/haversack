import { describe, expect, it } from 'vitest';
import {
  filterTripDocuments,
  groupTripDocumentsByCategory,
  isPdfDocumentFile,
  type TripDocument,
} from './documents';

function makeDoc(partial: Partial<TripDocument>): TripDocument {
  return {
    id: partial.id ?? 'd1',
    collectionId: 'col_docs',
    collectionName: 'trip_documents',
    trip: 't1',
    lodgings: partial.lodgings ?? [],
    transits: partial.transits ?? [],
    visits: partial.visits ?? [],
    title: partial.title ?? 'Doc',
    category: partial.category ?? 'other',
    confirmation_code: partial.confirmation_code ?? '',
    file: partial.file ?? null,
    file_hash: partial.file_hash ?? null,
    notes: partial.notes ?? '',
    created: '2026-12-12T00:00:00Z',
  };
}

describe('trip documents engine', () => {
  const sample: TripDocument[] = [
    makeDoc({
      id: 'd1',
      title: 'Delta MBS -> FLL Boarding Pass',
      category: 'boarding_pass',
      confirmation_code: 'DL8X92',
      file: 'boarding_pass.pdf',
      notes: 'Terminal A, Gate 4',
    }),
    makeDoc({
      id: 'd2',
      title: 'Caloosa Cove Reservation',
      category: 'lodging',
      confirmation_code: 'CC-44109',
      file: 'caloosa.pdf',
      notes: 'Check-in 4 PM',
    }),
    makeDoc({
      id: 'd3',
      title: 'Bahia Honda Trail Map',
      category: 'map',
      file: 'bahia_map.png',
      notes: 'Snorkeling beach on south side',
    }),
  ];

  it('filters by search query across title, confirmation code, and notes', () => {
    expect(filterTripDocuments(sample, 'dl8x92').map((d) => d.id)).toEqual(['d1']);
    expect(filterTripDocuments(sample, 'snorkeling').map((d) => d.id)).toEqual(['d3']);
    expect(filterTripDocuments(sample, 'caloosa').map((d) => d.id)).toEqual(['d2']);
    expect(filterTripDocuments(sample, '', 'map').map((d) => d.id)).toEqual(['d3']);
  });

  it('groups documents in canonical category order', () => {
    const groups = groupTripDocumentsByCategory([sample[2], sample[1], sample[0]]);
    expect(groups.map((g) => g.category)).toEqual(['boarding_pass', 'lodging', 'map']);
    expect(groups[0].label).toBe('Boarding Passes');
  });

  it('detects PDF filenames case-insensitively', () => {
    expect(isPdfDocumentFile('boarding_pass.PDF')).toBe(true);
    expect(isPdfDocumentFile('qr_ticket.png')).toBe(false);
    expect(isPdfDocumentFile(null)).toBe(false);
  });
});
