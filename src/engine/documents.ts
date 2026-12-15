export type TripDocumentCategory =
  | 'boarding_pass'
  | 'lodging'
  | 'transport'
  | 'ticket'
  | 'insurance'
  | 'map'
  | 'other';

export interface TripDocument {
  id: string;
  collectionId: string;
  collectionName: string;
  trip: string;
  lodgings: string[];
  transits: string[];
  visits: string[];
  title: string;
  category: TripDocumentCategory;
  confirmation_code: string;
  file: string | null;
  file_hash: string | null;
  notes: string;
  created: string;
}

/**
 * Normalizes a PocketBase relation field (which may be a legacy single string,
 * an array of IDs, or empty/null) into a deduplicated string[].
 */
export function normalizeDocumentRelationIds(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    const out: string[] = [];
    for (const entry of raw) {
      if (typeof entry === 'string' && entry.trim() && !out.includes(entry.trim())) {
        out.push(entry.trim());
      }
    }
    return out;
  }
  if (typeof raw === 'string' && raw.trim()) {
    return [raw.trim()];
  }
  return [];
}

export function documentsForLodging(docs: TripDocument[], lodgingId: string): TripDocument[] {
  return docs.filter((d) => d.lodgings.includes(lodgingId));
}

export function documentsForTransit(docs: TripDocument[], transitId: string): TripDocument[] {
  return docs.filter((d) => d.transits.includes(transitId));
}

export function documentsForVisit(docs: TripDocument[], visitId: string): TripDocument[] {
  return docs.filter((d) => d.visits.includes(visitId));
}

export const DOCUMENT_CATEGORIES: readonly TripDocumentCategory[] = [
  'boarding_pass',
  'lodging',
  'transport',
  'ticket',
  'insurance',
  'map',
  'other',
];

export const DOCUMENT_CATEGORY_LABELS: Record<TripDocumentCategory, string> = {
  boarding_pass: 'Boarding Passes',
  lodging: 'Lodging',
  transport: 'Transport & Rentals',
  ticket: 'Tickets & Events',
  insurance: 'Travel Insurance',
  map: 'Maps & Guides',
  other: 'Other',
};

export function isPdfDocumentFile(filename: string | null | undefined): boolean {
  return Boolean(filename && filename.toLowerCase().endsWith('.pdf'));
}

/**
 * Filters trip documents by optional category and case-insensitive search query
 * matching title, confirmation_code, or notes.
 */
export function filterTripDocuments(
  docs: TripDocument[],
  query: string,
  category: TripDocumentCategory | 'all' = 'all',
): TripDocument[] {
  const q = query.trim().toLowerCase();
  return docs.filter((doc) => {
    if (category !== 'all' && doc.category !== category) return false;
    if (!q) return true;
    return (
      doc.title.toLowerCase().includes(q) ||
      doc.confirmation_code.toLowerCase().includes(q) ||
      doc.notes.toLowerCase().includes(q)
    );
  });
}

export interface DocumentCategoryGroup {
  category: TripDocumentCategory;
  label: string;
  documents: TripDocument[];
}

/**
 * Groups documents in canonical category order, omitting empty categories.
 */
export function groupTripDocumentsByCategory(docs: TripDocument[]): DocumentCategoryGroup[] {
  const byCat = new Map<TripDocumentCategory, TripDocument[]>();
  for (const doc of docs) {
    const arr = byCat.get(doc.category) ?? [];
    arr.push(doc);
    byCat.set(doc.category, arr);
  }

  const groups: DocumentCategoryGroup[] = [];
  for (const cat of DOCUMENT_CATEGORIES) {
    const list = byCat.get(cat);
    if (list && list.length > 0) {
      groups.push({
        category: cat,
        label: DOCUMENT_CATEGORY_LABELS[cat],
        documents: [...list].sort((a, b) => a.title.localeCompare(b.title)),
      });
    }
  }
  return groups;
}
