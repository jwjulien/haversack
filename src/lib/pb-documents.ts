import type { RecordModel } from 'pocketbase';
import {
  DOCUMENT_CATEGORIES,
  isPdfDocumentFile,
  type TripDocument,
  type TripDocumentCategory,
} from '@/engine';
import { preparePhotoForUpload } from './pb-journal';
import { pb } from './pocketbase';

function mapTripDocument(rec: RecordModel): TripDocument {
  const category = DOCUMENT_CATEGORIES.includes(rec.category as TripDocumentCategory)
    ? (rec.category as TripDocumentCategory)
    : 'other';

  return {
    id: rec.id,
    collectionId: rec.collectionId,
    collectionName: rec.collectionName,
    trip: String(rec.trip ?? ''),
    lodging: typeof rec.lodging === 'string' && rec.lodging ? rec.lodging : null,
    transit: typeof rec.transit === 'string' && rec.transit ? rec.transit : null,
    visit: typeof rec.visit === 'string' && rec.visit ? rec.visit : null,
    title: String(rec.title ?? ''),
    category,
    confirmation_code: typeof rec.confirmation_code === 'string' ? rec.confirmation_code : '',
    file: typeof rec.file === 'string' && rec.file ? rec.file : null,
    notes: typeof rec.notes === 'string' ? rec.notes : '',
    created: String(rec.created ?? ''),
  };
}

export async function listTripDocuments(tripId: string): Promise<TripDocument[]> {
  const recs = await pb.collection('trip_documents').getFullList({
    filter: `trip = "${tripId}"`,
    sort: 'category,title',
    requestKey: null,
  });
  return recs.map(mapTripDocument);
}

export interface CreateTripDocumentPayload {
  trip: string;
  lodging?: string | null;
  transit?: string | null;
  visit?: string | null;
  title: string;
  category: TripDocumentCategory;
  confirmation_code?: string;
  notes?: string;
}

export async function createTripDocument(
  payload: CreateTripDocumentPayload,
  file?: File | null,
): Promise<TripDocument> {
  const title = payload.title.trim();
  if (!title) throw new Error('Document title is required.');

  const form = new FormData();
  form.append('trip', payload.trip);
  if (payload.lodging) form.append('lodging', payload.lodging);
  if (payload.transit) form.append('transit', payload.transit);
  if (payload.visit) form.append('visit', payload.visit);
  form.append('title', title);
  form.append('category', payload.category);
  form.append('confirmation_code', payload.confirmation_code?.trim() ?? '');
  form.append('notes', payload.notes?.trim() ?? '');

  if (file) {
    const prepared =
      file.type === 'application/pdf' || isPdfDocumentFile(file.name)
        ? file
        : await preparePhotoForUpload(file, 2048);
    form.append('file', prepared);
  }

  const rec = await pb.collection('trip_documents').create(form, { requestKey: null });
  return mapTripDocument(rec);
}

export async function updateTripDocument(
  id: string,
  patch: Partial<Omit<CreateTripDocumentPayload, 'trip'>>,
  options: { file?: File | null; removeFile?: boolean } = {},
): Promise<TripDocument> {
  const form = new FormData();
  if (patch.title !== undefined) {
    const trimmed = patch.title.trim();
    if (!trimmed) throw new Error('Document title cannot be empty.');
    form.append('title', trimmed);
  }
  if (patch.category !== undefined) form.append('category', patch.category);
  if (patch.lodging !== undefined) form.append('lodging', patch.lodging ?? '');
  if (patch.transit !== undefined) form.append('transit', patch.transit ?? '');
  if (patch.visit !== undefined) form.append('visit', patch.visit ?? '');
  if (patch.confirmation_code !== undefined) {
    form.append('confirmation_code', patch.confirmation_code.trim());
  }
  if (patch.notes !== undefined) form.append('notes', patch.notes.trim());

  if (options.file) {
    const prepared =
      options.file.type === 'application/pdf' || isPdfDocumentFile(options.file.name)
        ? options.file
        : await preparePhotoForUpload(options.file, 2048);
    form.append('file', prepared);
  } else if (options.removeFile) {
    form.append('file', '');
  }

  const rec = await pb.collection('trip_documents').update(id, form, { requestKey: null });
  return mapTripDocument(rec);
}

export async function deleteTripDocument(id: string): Promise<void> {
  await pb.collection('trip_documents').delete(id, { requestKey: null });
}

export function getDocumentFileUrl(
  doc: TripDocument,
  token: string,
  thumb?: '300x300' | '1200x0',
): string {
  if (!doc.file) return '';
  return pb.files.getURL(
    {
      id: doc.id,
      collectionId: doc.collectionId,
      collectionName: doc.collectionName,
    },
    doc.file,
    {
      token,
      ...(thumb && !isPdfDocumentFile(doc.file) ? { thumb } : {}),
    },
  );
}
