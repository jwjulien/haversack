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
  lodging: string | null;
  transit: string | null;
  visit: string | null;
  title: string;
  category: TripDocumentCategory;
  confirmation_code: string;
  file: string | null;
  notes: string;
  created: string;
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
