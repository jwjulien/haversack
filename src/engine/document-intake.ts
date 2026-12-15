import { z } from 'zod';
import type {
  CatalogCommand,
  CommandDiffMeta,
  CommandFieldConflict,
  LodgingCreateCommandPayload,
  LodgingUpdateCommandPayload,
  TransitCreateCommandPayload,
  TransitUpdateCommandPayload,
} from '@/commands';
import { DEFAULT_HOME_CURRENCY } from './budget';
import { parseIsoDateUtc } from './derived';
import { DOCUMENT_CATEGORIES, type TripDocument, type TripDocumentCategory } from './documents';
import type { Lodging, LodgingKind, Transit, TransitMode } from './logistics';
import type { Destination, Spot } from './places';

export type IntakeDocumentTypeHint =
  | 'auto'
  | 'lodging'
  | 'flight'
  | 'rental_car'
  | 'transit'
  | 'ticket'
  | 'other';

export const INTAKE_DOCUMENT_TYPE_LABELS: Record<IntakeDocumentTypeHint, string> = {
  auto: 'Auto-detect',
  lodging: 'Lodging / Hotel / Resort',
  flight: 'Flight Itinerary / Boarding Pass',
  rental_car: 'Rental Car',
  transit: 'Other Transit (Train / Ferry / Shuttle / Parking)',
  ticket: 'Event / Activity Ticket',
  other: 'Other Travel Document',
};

const LODGING_KINDS = [
  'hotel',
  'campground',
  'rental',
  'resort',
  'hostel',
  'friends_family',
  'other',
] as const satisfies readonly LodgingKind[];

const TRANSIT_MODES = [
  'drive',
  'flight',
  'ferry',
  'train',
  'bus',
  'rental_car',
  'shuttle',
  'parking',
  'other',
] as const satisfies readonly TransitMode[];

function normalizeIsoDate(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed) && parseIsoDateUtc(trimmed)) {
    return trimmed;
  }
  // Fallback for YYYY-MM-DDTHH:MM...
  const isoPrefix = /^(\d{4}-\d{2}-\d{2})/.exec(trimmed);
  if (isoPrefix && parseIsoDateUtc(isoPrefix[1])) {
    return isoPrefix[1];
  }
  return null;
}

function normalizeTime24(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const hhmm = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(trimmed);
  if (hhmm) {
    const h = Number(hhmm[1]);
    const m = Number(hhmm[2]);
    if (h >= 0 && h <= 23 && m >= 0 && m <= 59) {
      return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
    }
  }
  const ampm = /^(\d{1,2}):(\d{2})\s*(am|pm)$/i.exec(trimmed);
  if (ampm) {
    let h = Number(ampm[1]);
    const m = Number(ampm[2]);
    const period = ampm[3].toLowerCase();
    if (h >= 1 && h <= 12 && m >= 0 && m <= 59) {
      if (period === 'pm' && h < 12) h += 12;
      if (period === 'am' && h === 12) h = 0;
      return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
    }
  }
  return null;
}

function normalizePositiveCost(raw: unknown): number | null {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
    return Math.round(raw * 100) / 100;
  }
  if (typeof raw === 'string') {
    const cleaned = raw.replace(/[^0-9.]/g, '');
    const parsed = Number(cleaned);
    if (Number.isFinite(parsed) && parsed > 0) {
      return Math.round(parsed * 100) / 100;
    }
  }
  return null;
}

function normalizeCurrency(raw: unknown): string {
  if (typeof raw === 'string' && /^[A-Za-z]{3}$/.test(raw.trim())) {
    return raw.trim().toUpperCase();
  }
  return DEFAULT_HOME_CURRENCY;
}

function cleanStr(raw: unknown): string {
  return typeof raw === 'string' ? raw.trim() : '';
}

const rawLodgingSchema = z.object({
  name: z.string().min(1),
  kind: z.string().optional(),
  check_in: z.string().nullable().optional(),
  check_out: z.string().nullable().optional(),
  check_in_time: z.string().nullable().optional(),
  check_out_time: z.string().nullable().optional(),
  address: z.string().nullable().optional(),
  url: z.string().nullable().optional(),
  confirmation_number: z.string().nullable().optional(),
  estimated_cost: z.union([z.number(), z.string()]).nullable().optional(),
  currency: z.string().nullable().optional(),
  notes: z.string().nullable().optional(),
  location_hint: z.string().nullable().optional(),
});

const rawTransitSchema = z.object({
  mode: z.string().optional(),
  title: z.string().min(1),
  departure_date: z.string().nullable().optional(),
  departure_time: z.string().nullable().optional(),
  arrival_date: z.string().nullable().optional(),
  arrival_time: z.string().nullable().optional(),
  sort_order: z.number().int().optional(),
  origin_name: z.string().nullable().optional(),
  destination_name: z.string().nullable().optional(),
  carrier: z.string().nullable().optional(),
  reference_number: z.string().nullable().optional(),
  url: z.string().nullable().optional(),
  estimated_cost: z.union([z.number(), z.string()]).nullable().optional(),
  currency: z.string().nullable().optional(),
  notes: z.string().nullable().optional(),
});

const rawDocumentPayloadSchema = z.object({
  detected_type: z.string().optional(),
  confidence: z.enum(['high', 'medium', 'low']).optional(),
  document: z
    .object({
      title: z.string().optional(),
      category: z.string().optional(),
      confirmation_code: z.string().nullable().optional(),
      notes: z.string().nullable().optional(),
    })
    .optional(),
  lodgings: z.array(rawLodgingSchema).optional().default([]),
  transits: z.array(rawTransitSchema).optional().default([]),
});

export interface ExtractedLodging {
  name: string;
  kind: LodgingKind;
  check_in: string;
  check_out: string;
  check_in_time: string | null;
  check_out_time: string | null;
  address: string;
  url: string;
  confirmation_number: string;
  estimated_cost: number | null;
  currency: string;
  notes: string;
  location_hint: string;
}

export interface ExtractedTransit {
  mode: TransitMode;
  title: string;
  departure_date: string | null;
  departure_time: string | null;
  arrival_date: string | null;
  arrival_time: string | null;
  sort_order: number;
  origin_name: string;
  destination_name: string;
  carrier: string;
  reference_number: string;
  url: string;
  estimated_cost: number | null;
  currency: string;
  notes: string;
}

export interface ExtractedDocumentPayload {
  detected_type: Exclude<IntakeDocumentTypeHint, 'auto'>;
  confidence: 'high' | 'medium' | 'low';
  document: {
    title: string;
    category: TripDocumentCategory;
    confirmation_code: string;
    notes: string;
  };
  lodgings: ExtractedLodging[];
  transits: ExtractedTransit[];
}

function normalizeDetectedType(
  raw: string | undefined,
  lodgingsCount: number,
  transits: ExtractedTransit[],
): Exclude<IntakeDocumentTypeHint, 'auto'> {
  const val = (raw ?? '').trim().toLowerCase();
  if (val === 'lodging' || val === 'hotel' || val === 'resort' || val === 'campground') {
    return 'lodging';
  }
  if (val === 'flight' || val === 'boarding_pass') return 'flight';
  if (val === 'rental_car' || val === 'car_rental') return 'rental_car';
  if (val === 'transit' || val === 'transport') return 'transit';
  if (val === 'ticket' || val === 'event') return 'ticket';
  if (lodgingsCount > 0 && transits.length === 0) return 'lodging';
  if (transits.some((t) => t.mode === 'flight')) return 'flight';
  if (transits.some((t) => t.mode === 'rental_car')) return 'rental_car';
  if (transits.length > 0) return 'transit';
  return 'other';
}

function normalizeDocumentCategory(
  raw: string | undefined,
  detectedType: Exclude<IntakeDocumentTypeHint, 'auto'>,
): TripDocumentCategory {
  const val = (raw ?? '').trim().toLowerCase() as TripDocumentCategory;
  if (DOCUMENT_CATEGORIES.includes(val)) return val;
  switch (detectedType) {
    case 'lodging':
      return 'lodging';
    case 'flight':
    case 'rental_car':
    case 'transit':
      return 'transport';
    case 'ticket':
      return 'ticket';
    default:
      return 'other';
  }
}

/**
 * Validates and normalizes raw JSON returned by Gemini into a clean
 * ExtractedDocumentPayload, enforcing multi-leg cost attribution so total fare
 * is never duplicated across legs sharing a confirmation number.
 */
export function parseExtractedDocument(
  raw: unknown,
  fallbackTitle = 'Travel Confirmation',
): ExtractedDocumentPayload {
  const parsed = rawDocumentPayloadSchema.parse(raw);

  const lodgings: ExtractedLodging[] = [];
  for (const item of parsed.lodgings) {
    const checkIn = normalizeIsoDate(item.check_in);
    const checkOut = normalizeIsoDate(item.check_out) ?? checkIn;
    if (!checkIn || !checkOut) continue;
    const validKind = LODGING_KINDS.includes(item.kind as LodgingKind)
      ? (item.kind as LodgingKind)
      : 'hotel';
    lodgings.push({
      name: item.name.trim(),
      kind: validKind,
      check_in: checkIn,
      check_out: checkOut >= checkIn ? checkOut : checkIn,
      check_in_time: normalizeTime24(item.check_in_time),
      check_out_time: normalizeTime24(item.check_out_time),
      address: cleanStr(item.address),
      url: cleanStr(item.url),
      confirmation_number: cleanStr(item.confirmation_number),
      estimated_cost: normalizePositiveCost(item.estimated_cost),
      currency: normalizeCurrency(item.currency),
      notes: cleanStr(item.notes),
      location_hint: cleanStr(item.location_hint),
    });
  }

  const transits: ExtractedTransit[] = parsed.transits.map((item, idx) => {
    const validMode = TRANSIT_MODES.includes(item.mode as TransitMode)
      ? (item.mode as TransitMode)
      : 'other';
    const depDate = normalizeIsoDate(item.departure_date);
    const rawArrDate = normalizeIsoDate(item.arrival_date);
    const arrDate = rawArrDate && depDate && rawArrDate < depDate ? depDate : rawArrDate;
    return {
      mode: validMode,
      title: item.title.trim(),
      departure_date: depDate,
      departure_time: normalizeTime24(item.departure_time),
      arrival_date: arrDate,
      arrival_time: normalizeTime24(item.arrival_time),
      sort_order: typeof item.sort_order === 'number' ? item.sort_order : idx,
      origin_name: cleanStr(item.origin_name),
      destination_name: cleanStr(item.destination_name),
      carrier: cleanStr(item.carrier),
      reference_number: cleanStr(item.reference_number),
      url: cleanStr(item.url),
      estimated_cost: normalizePositiveCost(item.estimated_cost),
      currency: normalizeCurrency(item.currency),
      notes: cleanStr(item.notes),
    };
  });

  // Defensive guard: if multiple legs share the same reference_number and identical
  // estimated_cost, keep cost on the first leg only and note subsequent legs.
  const seenRefCost = new Map<string, number>();
  for (const leg of transits) {
    const refKey = leg.reference_number.trim().toUpperCase();
    if (!refKey || leg.estimated_cost === null) continue;
    const prevCost = seenRefCost.get(refKey);
    if (prevCost !== undefined && Math.abs(prevCost - leg.estimated_cost) < 0.01) {
      leg.estimated_cost = null;
      if (!/included in/i.test(leg.notes)) {
        leg.notes = leg.notes
          ? `${leg.notes}\nIncluded in multi-leg fare.`
          : 'Included in multi-leg fare.';
      }
    } else if (prevCost === undefined) {
      seenRefCost.set(refKey, leg.estimated_cost);
    }
  }

  const detectedType = normalizeDetectedType(parsed.detected_type, lodgings.length, transits);
  const category = normalizeDocumentCategory(parsed.document?.category, detectedType);
  const firstRef =
    cleanStr(parsed.document?.confirmation_code) ||
    lodgings.find((l) => l.confirmation_number)?.confirmation_number ||
    transits.find((t) => t.reference_number)?.reference_number ||
    '';

  const derivedTitle =
    cleanStr(parsed.document?.title) ||
    (lodgings[0] ? `${lodgings[0].name} Confirmation` : '') ||
    (transits[0] ? `${transits[0].carrier || transits[0].title} Confirmation` : '') ||
    fallbackTitle;

  return {
    detected_type: detectedType,
    confidence: parsed.confidence ?? 'medium',
    document: {
      title: derivedTitle,
      category,
      confirmation_code: firstRef,
      notes: cleanStr(parsed.document?.notes),
    },
    lodgings,
    transits,
  };
}

export interface TripMatchCandidate {
  id: string;
  name: string;
  start: string | null;
  end: string | null;
  destinations: string[];
  status: string;
}

export interface RankedTripMatch {
  trip: TripMatchCandidate;
  score: number;
  reasons: string[];
}

function dateRangeFromExtraction(extracted: ExtractedDocumentPayload): {
  minDate: string | null;
  maxDate: string | null;
} {
  const dates: string[] = [];
  for (const l of extracted.lodgings) {
    if (l.check_in) dates.push(l.check_in);
    if (l.check_out) dates.push(l.check_out);
  }
  for (const t of extracted.transits) {
    if (t.departure_date) dates.push(t.departure_date);
    if (t.arrival_date) dates.push(t.arrival_date);
  }
  if (dates.length === 0) return { minDate: null, maxDate: null };
  dates.sort();
  return { minDate: dates[0], maxDate: dates[dates.length - 1] };
}

function daysBetweenIso(a: string, b: string): number {
  const da = parseIsoDateUtc(a);
  const db = parseIsoDateUtc(b);
  if (da === null || db === null) return 9999;
  return Math.round((db - da) / 86_400_000);
}

function normalizeTextTokens(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((t) => t.length >= 3),
  );
}

/**
 * Deterministically ranks existing Trips for a parsed travel confirmation
 * based on date overlap, date proximity, and destination/location name match.
 */
export function rankTripsForExtraction(
  extracted: ExtractedDocumentPayload,
  trips: TripMatchCandidate[],
  destinations: Destination[] = [],
): RankedTripMatch[] {
  const { minDate, maxDate } = dateRangeFromExtraction(extracted);
  const destById = new Map(destinations.map((d) => [d.id, d.name]));

  const docText = [
    extracted.document.title,
    ...extracted.lodgings.flatMap((l) => [l.name, l.address, l.location_hint]),
    ...extracted.transits.flatMap((t) => [t.title, t.origin_name, t.destination_name]),
  ]
    .filter(Boolean)
    .join(' ');
  const docTokens = normalizeTextTokens(docText);

  const ranked: RankedTripMatch[] = trips.map((trip) => {
    let score = 0;
    const reasons: string[] = [];

    if (minDate && maxDate && trip.start && trip.end) {
      const overlaps = minDate <= trip.end && maxDate >= trip.start;
      if (overlaps) {
        const overlapStart = minDate > trip.start ? minDate : trip.start;
        const overlapEnd = maxDate < trip.end ? maxDate : trip.end;
        const overlapDays = Math.max(1, daysBetweenIso(overlapStart, overlapEnd) + 1);
        score += 60 + Math.min(25, overlapDays * 3);
        reasons.push(`Dates overlap (${trip.start} → ${trip.end})`);
      } else {
        const gapBefore = daysBetweenIso(maxDate, trip.start);
        const gapAfter = daysBetweenIso(trip.end, minDate);
        const gap = Math.min(
          gapBefore >= 0 ? gapBefore : 9999,
          gapAfter >= 0 ? gapAfter : 9999,
        );
        if (gap <= 2) {
          score += 35 - gap * 8;
          reasons.push(`Within ${gap} day${gap === 1 ? '' : 's'} of trip dates`);
        }
      }
    }

    const tripNameTokens = normalizeTextTokens(
      [trip.name, ...trip.destinations.map((id) => destById.get(id) ?? '')].join(' '),
    );
    let tokenHits = 0;
    for (const tok of tripNameTokens) {
      if (docTokens.has(tok)) tokenHits++;
    }
    if (tokenHits > 0) {
      score += Math.min(30, tokenHits * 12);
      reasons.push('Location/name match');
    }

    if (trip.status === 'planning' || trip.status === 'packing' || trip.status === 'active') {
      score += 5;
    }

    return { trip, score, reasons };
  });

  ranked.sort((a, b) => b.score - a.score);
  return ranked;
}

function normalizeNameForMatch(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\b(hotel|resort|marina|inn|motel|suites|campground|state park|the|and)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function namesSimilar(a: string, b: string): boolean {
  const na = normalizeNameForMatch(a);
  const nb = normalizeNameForMatch(b);
  if (!na || !nb) return false;
  if (na === nb || na.includes(nb) || nb.includes(na)) return true;
  const tokA = new Set(na.split(' ').filter((w) => w.length >= 3));
  const tokB = new Set(nb.split(' ').filter((w) => w.length >= 3));
  if (tokA.size === 0 || tokB.size === 0) return false;
  let overlap = 0;
  for (const w of tokA) {
    if (tokB.has(w)) overlap++;
  }
  return overlap / Math.min(tokA.size, tokB.size) >= 0.6;
}

/**
 * Attempts to match an extracted Lodging name to an existing saved Spot,
 * preferring spots within the Trip's destinations.
 */
export function matchSpotForLodging(
  lodgingName: string,
  spots: Spot[],
  tripDestinationIds: string[] = [],
): Spot | null {
  const destSet = new Set(tripDestinationIds);
  const inTripSpots = spots.filter((s) => destSet.has(s.destination));
  for (const spot of inTripSpots) {
    if (namesSimilar(lodgingName, spot.name)) return spot;
  }
  for (const spot of spots) {
    if (namesSimilar(lodgingName, spot.name)) return spot;
  }
  return null;
}

function mergeNotes(existing: string, incoming: string): string | null {
  const inc = incoming.trim();
  if (!inc) return null;
  const cur = existing.trim();
  if (!cur) return inc;
  if (cur.toLowerCase().includes(inc.toLowerCase())) return null;

  // Append only lines not already present in existing notes
  const existingLower = cur.toLowerCase();
  const newLines = inc
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !existingLower.includes(line.toLowerCase()));
  if (newLines.length === 0) return null;
  return `${cur}\n\n${newLines.join('\n')}`;
}

function normalizeCode(code: string | null | undefined): string {
  return (code ?? '').trim().toUpperCase().replace(/[\s-]+/g, '');
}

function findMatchingLodging(
  ext: ExtractedLodging,
  existing: Lodging[],
  usedIds: Set<string>,
): Lodging | null {
  const extCode = normalizeCode(ext.confirmation_number);
  if (extCode) {
    const byCode = existing.find(
      (l) => !usedIds.has(l.id) && normalizeCode(l.confirmation_number) === extCode,
    );
    if (byCode) return byCode;
  }

  // Match by overlapping dates + similar name (including planned placeholders)
  return (
    existing.find((l) => {
      if (usedIds.has(l.id) || l.status === 'cancelled') return false;
      const datesOverlap = l.check_in <= ext.check_out && l.check_out >= ext.check_in;
      return datesOverlap && namesSimilar(l.name, ext.name);
    }) ?? null
  );
}

function extractFlightNumber(text: string): string | null {
  const m = /\b([A-Z]{2})\s*(\d{2,4})\b/.exec(text.toUpperCase());
  return m ? `${m[1]}${m[2]}` : null;
}

function findMatchingTransit(
  ext: ExtractedTransit,
  existing: Transit[],
  usedIds: Set<string>,
): Transit | null {
  const extCode = normalizeCode(ext.reference_number);
  const extFlightNo = extractFlightNumber(ext.title);
  const extOrig = ext.origin_name.trim().toUpperCase();
  const extDest = ext.destination_name.trim().toUpperCase();

  // 1. Flight match: same reference + date + (flight number OR origin/dest route)
  if (ext.mode === 'flight') {
    const exact = existing.find((t) => {
      if (usedIds.has(t.id) || t.status === 'cancelled' || t.mode !== 'flight') return false;
      const sameDate = !ext.departure_date || !t.departure_date || t.departure_date === ext.departure_date;
      if (!sameDate) return false;
      const tFlightNo = extractFlightNumber(t.title);
      if (extFlightNo && tFlightNo && extFlightNo === tFlightNo) return true;
      const sameRoute =
        Boolean(extOrig && extDest) &&
        t.origin_name.trim().toUpperCase() === extOrig &&
        t.destination_name.trim().toUpperCase() === extDest;
      if (sameRoute) {
        const tCode = normalizeCode(t.reference_number);
        return !extCode || !tCode || tCode === extCode;
      }
      return false;
    });
    if (exact) return exact;
  }

  // 2. Non-flight (rental car, ferry, train, parking, etc.): same reference_number + mode
  if (extCode) {
    const byCode = existing.find(
      (t) =>
        !usedIds.has(t.id) &&
        t.status !== 'cancelled' &&
        t.mode === ext.mode &&
        normalizeCode(t.reference_number) === extCode,
    );
    if (byCode) return byCode;
  }

  // 3. Fallback: same mode + same departure_date + similar carrier/title/route (e.g. planned placeholder)
  return (
    existing.find((t) => {
      if (usedIds.has(t.id) || t.status === 'cancelled' || t.mode !== ext.mode) return false;
      if (ext.departure_date && t.departure_date && t.departure_date !== ext.departure_date) {
        return false;
      }
      const sameRoute =
        Boolean(extOrig && extDest) &&
        t.origin_name.trim().toUpperCase() === extOrig &&
        t.destination_name.trim().toUpperCase() === extDest;
      return sameRoute || namesSimilar(t.title, ext.title);
    }) ?? null
  );
}

function smartMergeField<T>(
  field: string,
  existingVal: T,
  incomingVal: T,
  patch: Record<string, unknown>,
  before: Record<string, unknown>,
  conflicts: Record<string, CommandFieldConflict>,
): void {
  const isEmpty = (v: unknown) =>
    v === null || v === undefined || (typeof v === 'string' && v.trim() === '');
  if (isEmpty(incomingVal)) return;

  if (isEmpty(existingVal)) {
    patch[field] = incomingVal;
    before[field] = existingVal ?? null;
    return;
  }

  const same =
    typeof existingVal === 'string' && typeof incomingVal === 'string'
      ? existingVal.trim().toLowerCase() === incomingVal.trim().toLowerCase()
      : existingVal === incomingVal;

  if (!same) {
    // Flag conflict and propose the new value so user can toggle keep-existing vs accept-new
    patch[field] = incomingVal;
    before[field] = existingVal;
    conflicts[field] = { existing: existingVal, proposed: incomingVal };
  }
}

export interface ReconcileIntakeInput {
  tripId: string;
  extracted: ExtractedDocumentPayload;
  existingLodgings: Lodging[];
  existingTransits: Transit[];
  existingDocuments?: TripDocument[];
  spots?: Spot[];
  tripDestinationIds?: string[];
  /** Existing uploaded TripDocument ID to link on Apply (optional during preview before upload). */
  documentId?: string | null;
  /** Optional SHA-256 hash of the uploaded file for duplicate-file detection. */
  fileHash?: string | null;
}

export interface ReconcileIntakeResult {
  commands: CatalogCommand[];
  isNoOp: boolean;
  duplicateFileDocument: TripDocument | null;
  createdCount: number;
  updatedCount: number;
  unchangedCount: number;
  conflictCount: number;
  linkedLodgingRefs: string[];
  linkedTransitRefs: string[];
  suggestedTitle: string;
}

/**
 * Reconciles an ExtractedDocumentPayload against a Trip's existing Lodgings,
 * Transits, and Documents, producing a reviewable list of typed Commands with
 * smart-merge diffs, conflict metadata, and multi-relation document linking.
 */
export function reconcileDocumentIntake(input: ReconcileIntakeInput): ReconcileIntakeResult {
  const {
    tripId,
    extracted,
    existingLodgings,
    existingTransits,
    existingDocuments = [],
    spots = [],
    tripDestinationIds = [],
    documentId = null,
    fileHash = null,
  } = input;

  const duplicateFileDocument =
    fileHash
      ? existingDocuments.find(
          (d) => d.file_hash && d.file_hash.toLowerCase() === fileHash.toLowerCase(),
        ) ?? null
      : null;

  const commands: CatalogCommand[] = [];
  const usedLodgingIds = new Set<string>();
  const usedTransitIds = new Set<string>();
  const linkedLodgingRefs: string[] = [];
  const linkedTransitRefs: string[] = [];

  let createdCount = 0;
  let updatedCount = 0;
  let unchangedCount = 0;
  let conflictCount = 0;
  let tempLodgingIdx = 1;
  let tempTransitIdx = 1;

  // 1. Reconcile Lodgings
  for (const ext of extracted.lodgings) {
    const matched = findMatchingLodging(ext, existingLodgings, usedLodgingIds);
    if (matched) {
      usedLodgingIds.add(matched.id);
      linkedLodgingRefs.push(matched.id);

      const patch: Record<string, unknown> = {};
      const before: Record<string, unknown> = {};
      const conflicts: Record<string, CommandFieldConflict> = {};

      if (matched.status === 'planned') {
        patch.status = 'booked';
        before.status = 'planned';
      }

      smartMergeField('check_in', matched.check_in, ext.check_in, patch, before, conflicts);
      smartMergeField('check_out', matched.check_out, ext.check_out, patch, before, conflicts);
      smartMergeField('check_in_time', matched.check_in_time, ext.check_in_time, patch, before, conflicts);
      smartMergeField('check_out_time', matched.check_out_time, ext.check_out_time, patch, before, conflicts);
      smartMergeField('address', matched.address, ext.address, patch, before, conflicts);
      smartMergeField('url', matched.url, ext.url, patch, before, conflicts);
      smartMergeField(
        'confirmation_number',
        matched.confirmation_number,
        ext.confirmation_number,
        patch,
        before,
        conflicts,
      );
      smartMergeField('estimated_cost', matched.estimated_cost, ext.estimated_cost, patch, before, conflicts);
      if (patch.estimated_cost !== undefined && ext.currency) {
        patch.currency = ext.currency;
      }

      if (!matched.spot) {
        const spot = matchSpotForLodging(ext.name, spots, tripDestinationIds);
        if (spot) {
          patch.spot = spot.id;
          before.spot = null;
        }
      }

      const mergedNotes = mergeNotes(matched.notes, ext.notes);
      if (mergedNotes !== null) {
        patch.notes = mergedNotes;
        before.notes = matched.notes;
      }

      if (Object.keys(patch).length > 0) {
        const meta: CommandDiffMeta = {
          before,
          conflicts: Object.keys(conflicts).length > 0 ? conflicts : undefined,
          targetLabel: matched.name,
        };
        conflictCount += Object.keys(conflicts).length;
        updatedCount++;
        const payload: LodgingUpdateCommandPayload = {
          id: matched.id,
          trip: tripId,
          ...(patch as Partial<LodgingUpdateCommandPayload>),
          _meta: meta,
        };
        commands.push({
          type: 'lodging.update',
          payload,
          summary: `Update lodging "${matched.name}"`,
        });
      } else {
        unchangedCount++;
      }
    } else {
      const tempId = `$lodging_${tempLodgingIdx++}`;
      linkedLodgingRefs.push(tempId);
      createdCount++;
      const matchedSpot = matchSpotForLodging(ext.name, spots, tripDestinationIds);
      const payload: LodgingCreateCommandPayload = {
        tempId,
        trip: tripId,
        spot: matchedSpot?.id ?? null,
        destination: matchedSpot?.destination ?? null,
        name: ext.name,
        kind: ext.kind,
        status: 'booked',
        check_in: ext.check_in,
        check_out: ext.check_out,
        check_in_time: ext.check_in_time,
        check_out_time: ext.check_out_time,
        address: ext.address,
        url: ext.url,
        confirmation_number: ext.confirmation_number,
        estimated_cost: ext.estimated_cost,
        currency: ext.currency,
        notes: ext.notes,
      };
      commands.push({
        type: 'lodging.create',
        payload,
        summary: `Add lodging "${ext.name}" (${ext.check_in} → ${ext.check_out})`,
      });
    }
  }

  // 2. Reconcile Transits
  const baseSortOrder =
    existingTransits.length > 0
      ? Math.max(...existingTransits.map((t) => t.sort_order ?? 0)) + 1
      : 0;

  for (let i = 0; i < extracted.transits.length; i++) {
    const ext = extracted.transits[i];
    const matched = findMatchingTransit(ext, existingTransits, usedTransitIds);
    if (matched) {
      usedTransitIds.add(matched.id);
      linkedTransitRefs.push(matched.id);

      const patch: Record<string, unknown> = {};
      const before: Record<string, unknown> = {};
      const conflicts: Record<string, CommandFieldConflict> = {};

      if (matched.status === 'planned') {
        patch.status = 'booked';
        before.status = 'planned';
      }

      smartMergeField('departure_date', matched.departure_date, ext.departure_date, patch, before, conflicts);
      smartMergeField('departure_time', matched.departure_time, ext.departure_time, patch, before, conflicts);
      smartMergeField('arrival_date', matched.arrival_date, ext.arrival_date, patch, before, conflicts);
      smartMergeField('arrival_time', matched.arrival_time, ext.arrival_time, patch, before, conflicts);
      smartMergeField('origin_name', matched.origin_name, ext.origin_name, patch, before, conflicts);
      smartMergeField(
        'destination_name',
        matched.destination_name,
        ext.destination_name,
        patch,
        before,
        conflicts,
      );
      smartMergeField('carrier', matched.carrier, ext.carrier, patch, before, conflicts);
      smartMergeField(
        'reference_number',
        matched.reference_number,
        ext.reference_number,
        patch,
        before,
        conflicts,
      );
      smartMergeField('url', matched.url, ext.url, patch, before, conflicts);
      smartMergeField('estimated_cost', matched.estimated_cost, ext.estimated_cost, patch, before, conflicts);
      if (patch.estimated_cost !== undefined && ext.currency) {
        patch.currency = ext.currency;
      }

      const mergedNotes = mergeNotes(matched.notes, ext.notes);
      if (mergedNotes !== null) {
        patch.notes = mergedNotes;
        before.notes = matched.notes;
      }

      if (Object.keys(patch).length > 0) {
        const meta: CommandDiffMeta = {
          before,
          conflicts: Object.keys(conflicts).length > 0 ? conflicts : undefined,
          targetLabel: matched.title,
        };
        conflictCount += Object.keys(conflicts).length;
        updatedCount++;
        const payload: TransitUpdateCommandPayload = {
          id: matched.id,
          trip: tripId,
          ...(patch as Partial<TransitUpdateCommandPayload>),
          _meta: meta,
        };
        commands.push({
          type: 'transit.update',
          payload,
          summary: `Update transit "${matched.title}"`,
        });
      } else {
        unchangedCount++;
      }
    } else {
      const tempId = `$transit_${tempTransitIdx++}`;
      linkedTransitRefs.push(tempId);
      createdCount++;
      const payload: TransitCreateCommandPayload = {
        tempId,
        trip: tripId,
        mode: ext.mode,
        title: ext.title,
        status: 'booked',
        departure_date: ext.departure_date,
        departure_time: ext.departure_time,
        arrival_date: ext.arrival_date,
        arrival_time: ext.arrival_time,
        sort_order: baseSortOrder + i,
        origin_name: ext.origin_name,
        destination_name: ext.destination_name,
        carrier: ext.carrier,
        reference_number: ext.reference_number,
        url: ext.url,
        estimated_cost: ext.estimated_cost,
        currency: ext.currency,
        notes: ext.notes,
      };
      commands.push({
        type: 'transit.create',
        payload,
        summary: `Add ${ext.mode.replace('_', ' ')} "${ext.title}"`,
      });
    }
  }

  const isNoOp = commands.length === 0;

  // 3. Link uploaded TripDocument to all created/matched Lodgings and Transits
  if (!isNoOp && documentId) {
    commands.push({
      type: 'tripDocument.update',
      payload: {
        id: documentId,
        trip: tripId,
        title: extracted.document.title,
        category: extracted.document.category,
        confirmation_code: extracted.document.confirmation_code,
        notes: extracted.document.notes,
        lodgings: linkedLodgingRefs,
        transits: linkedTransitRefs,
      },
      summary: `Link document "${extracted.document.title}" to ${linkedLodgingRefs.length + linkedTransitRefs.length} record(s)`,
    });
  }

  const suggestedTitle = `Import: ${extracted.document.title}`;

  return {
    commands,
    isNoOp,
    duplicateFileDocument,
    createdCount,
    updatedCount,
    unchangedCount,
    conflictCount,
    linkedLodgingRefs,
    linkedTransitRefs,
    suggestedTitle,
  };
}
