import type { RecordModel } from 'pocketbase';
import {
  validateCoordinates,
  validateRadiusMeters,
  type BookingLeadUnit,
  type Destination,
  type EstimatedCostUnit,
  type Spot,
  type SpotCategory,
  type SpotStance,
  type Visit,
  type VisitStatus,
  type VisitVerdict,
  type VisitVote,
  type VisitVoteValue,
} from '@/engine';
import { currentUser, pb } from './pocketbase';
import { requireActiveHouseholdId } from './pb-households';

function mapCoordPair(lat: unknown, lng: unknown): { latitude: number | null; longitude: number | null } {
  const nLat = typeof lat === 'number' && Number.isFinite(lat) ? lat : null;
  const nLng = typeof lng === 'number' && Number.isFinite(lng) ? lng : null;
  // PocketBase stores empty optional NumberFields as 0; treat (0, 0) as unset.
  if (nLat === null || nLng === null || (nLat === 0 && nLng === 0)) {
    return { latitude: null, longitude: null };
  }
  return { latitude: nLat, longitude: nLng };
}

function mapRadiusM(raw: unknown): number | null {
  const n = typeof raw === 'number' && Number.isFinite(raw) ? raw : null;
  if (n === null || n <= 0) return null;
  return Math.round(n);
}

function mapLeadValue(raw: unknown): number | null {
  const n = typeof raw === 'number' && Number.isFinite(raw) ? raw : null;
  if (n === null || n <= 0) return null;
  return Math.trunc(n);
}

function mapLeadUnit(raw: unknown): BookingLeadUnit | null {
  return raw === 'days' || raw === 'months' ? raw : null;
}

function mapDestination(rec: RecordModel): Destination {
  const coords = mapCoordPair(rec.latitude, rec.longitude);
  return {
    id: rec.id,
    household: typeof rec.household === 'string' && rec.household ? rec.household : undefined,
    shared_editor_households: Array.isArray(rec.shared_editor_households)
      ? rec.shared_editor_households.map(String)
      : [],
    shared_viewer_households: Array.isArray(rec.shared_viewer_households)
      ? rec.shared_viewer_households.map(String)
      : [],
    shared_editors: Array.isArray(rec.shared_editors) ? rec.shared_editors.map(String) : [],
    shared_viewers: Array.isArray(rec.shared_viewers) ? rec.shared_viewers.map(String) : [],
    name: String(rec.name ?? ''),
    latitude: coords.latitude,
    longitude: coords.longitude,
    radius_m: coords.latitude !== null && coords.longitude !== null ? mapRadiusM(rec.radius_m) : null,
    notes: typeof rec.notes === 'string' ? rec.notes : '',
  };
}

function mapSpot(rec: RecordModel): Spot {
  const coords = mapCoordPair(rec.latitude, rec.longitude);
  const rawAttrs =
    rec.attributes && typeof rec.attributes === 'object' && !Array.isArray(rec.attributes)
      ? (rec.attributes as Record<string, unknown>)
      : {};
  const attributes: Record<string, string> = {};
  for (const [k, v] of Object.entries(rawAttrs)) {
    if (k.trim()) attributes[k.trim()] = String(v ?? '');
  }

  const rawCost =
    typeof rec.estimated_cost === 'number' && Number.isFinite(rec.estimated_cost) && rec.estimated_cost > 0
      ? rec.estimated_cost
      : null;

  return {
    id: rec.id,
    destination: String(rec.destination ?? ''),
    name: String(rec.name ?? ''),
    category: ([
      'activity',
      'restaurant',
      'lodging',
      'park',
      'shop',
      'tip',
      'other',
    ].includes(String(rec.category))
      ? rec.category
      : 'other') as SpotCategory,
    stance: (['recommended', 'avoid', 'neutral'].includes(String(rec.stance))
      ? rec.stance
      : 'recommended') as SpotStance,
    recommended_by: typeof rec.recommended_by === 'string' ? rec.recommended_by : '',
    url: typeof rec.url === 'string' ? rec.url : '',
    address: typeof rec.address === 'string' ? rec.address : '',
    latitude: coords.latitude,
    longitude: coords.longitude,
    radius_m: coords.latitude !== null && coords.longitude !== null ? mapRadiusM(rec.radius_m) : null,
    estimated_cost: rawCost,
    estimated_cost_currency:
      typeof rec.estimated_cost_currency === 'string' && rec.estimated_cost_currency
        ? rec.estimated_cost_currency
        : 'USD',
    estimated_cost_unit: (['total', 'per_person', 'per_night'].includes(
      String(rec.estimated_cost_unit),
    )
      ? rec.estimated_cost_unit
      : null) as EstimatedCostUnit | null,
    attributes,
    notes: typeof rec.notes === 'string' ? rec.notes : '',
    requires_reservation: Boolean(rec.requires_reservation),
    booking_lead_value: mapLeadValue(rec.booking_lead_value),
    booking_lead_unit: mapLeadUnit(rec.booking_lead_unit),
    booking_open_time:
      typeof rec.booking_open_time === 'string' && rec.booking_open_time.trim()
        ? rec.booking_open_time.trim()
        : null,
    booking_url: typeof rec.booking_url === 'string' ? rec.booking_url : '',
    booking_notes: typeof rec.booking_notes === 'string' ? rec.booking_notes : '',
  };
}

function mapVisit(rec: RecordModel): Visit {
  return {
    id: rec.id,
    trip: String(rec.trip ?? ''),
    spot: String(rec.spot ?? ''),
    status: (['planned', 'visited', 'skipped'].includes(String(rec.status))
      ? rec.status
      : 'planned') as VisitStatus,
    date: typeof rec.date === 'string' && rec.date ? rec.date : null,
    time: typeof rec.time === 'string' && rec.time ? rec.time : null,
    sort_order: typeof rec.sort_order === 'number' ? rec.sort_order : 0,
    verdict: (['repeat', 'once', 'skip_next_time'].includes(String(rec.verdict))
      ? rec.verdict
      : null) as VisitVerdict | null,
    notes: typeof rec.notes === 'string' ? rec.notes : '',
    requires_reservation: Boolean(rec.requires_reservation),
    booking_lead_value: mapLeadValue(rec.booking_lead_value),
    booking_lead_unit: mapLeadUnit(rec.booking_lead_unit),
    booking_open_time:
      typeof rec.booking_open_time === 'string' && rec.booking_open_time.trim()
        ? rec.booking_open_time.trim()
        : null,
    book_by: typeof rec.book_by === 'string' && rec.book_by ? rec.book_by : null,
    booking_reminder_dismissed: Boolean(rec.booking_reminder_dismissed),
  };
}

export async function listDestinations(): Promise<Destination[]> {
  const recs = await pb.collection('destinations').getFullList({ sort: 'name' });
  return recs.map(mapDestination);
}

export async function listSpots(): Promise<Spot[]> {
  const recs = await pb.collection('spots').getFullList({ sort: 'name' });
  return recs.map(mapSpot);
}

export async function listVisits(): Promise<Visit[]> {
  const recs = await pb.collection('visits').getFullList({ sort: 'date,sort_order,created' });
  return recs.map(mapVisit);
}

export async function createDestination(payload: Omit<Destination, 'id'>): Promise<Destination> {
  const name = payload.name.trim();
  if (!name) throw new Error('Destination name is required.');
  const coordErr = validateCoordinates(payload.latitude, payload.longitude);
  if (coordErr) throw new Error(coordErr);
  const normalizedRadius =
    payload.latitude !== null && payload.longitude !== null ? (payload.radius_m ?? null) : null;
  const radiusErr = validateRadiusMeters(normalizedRadius, payload.latitude, payload.longitude);
  if (radiusErr) throw new Error(radiusErr);

  const rec = await pb.collection('destinations').create({
    household: payload.household || requireActiveHouseholdId(),
    name,
    latitude: payload.latitude ?? null,
    longitude: payload.longitude ?? null,
    radius_m: normalizedRadius ?? 0,
    notes: payload.notes.trim(),
  });
  return mapDestination(rec);
}

export async function updateDestinationSharing(
  id: string,
  sharing: {
    shared_editor_households: string[];
    shared_viewer_households: string[];
    shared_editors: string[];
    shared_viewers: string[];
  },
): Promise<Destination> {
  const rec = await pb.collection('destinations').update(id, sharing, { requestKey: null });
  return mapDestination(rec);
}

export async function updateDestination(payload: Destination): Promise<Destination> {
  const name = payload.name.trim();
  if (!name) throw new Error('Destination name is required.');
  const coordErr = validateCoordinates(payload.latitude, payload.longitude);
  if (coordErr) throw new Error(coordErr);
  const normalizedRadius =
    payload.latitude !== null && payload.longitude !== null ? (payload.radius_m ?? null) : null;
  const radiusErr = validateRadiusMeters(normalizedRadius, payload.latitude, payload.longitude);
  if (radiusErr) throw new Error(radiusErr);

  const rec = await pb.collection('destinations').update(payload.id, {
    name,
    latitude: payload.latitude ?? null,
    longitude: payload.longitude ?? null,
    radius_m: normalizedRadius ?? 0,
    notes: payload.notes.trim(),
  });
  return mapDestination(rec);
}

export async function deleteDestination(
  id: string,
  spotCount: number,
  tripCount: number,
): Promise<void> {
  if (spotCount > 0 || tripCount > 0) {
    throw new Error(
      `Cannot delete destination while ${spotCount} spot(s) and ${tripCount} trip(s) reference it.`,
    );
  }
  await pb.collection('destinations').delete(id);
}

export async function createSpot(payload: Omit<Spot, 'id'>): Promise<Spot> {
  const name = payload.name.trim();
  if (!name) throw new Error('Spot name is required.');
  if (!payload.destination) throw new Error('A destination is required.');
  const coordErr = validateCoordinates(payload.latitude, payload.longitude);
  if (coordErr) throw new Error(coordErr);
  const normalizedRadius =
    payload.latitude !== null && payload.longitude !== null ? (payload.radius_m ?? null) : null;
  const radiusErr = validateRadiusMeters(normalizedRadius, payload.latitude, payload.longitude);
  if (radiusErr) throw new Error(radiusErr);

  const rec = await pb.collection('spots').create({
    destination: payload.destination,
    name,
    category: payload.category,
    stance: payload.stance,
    recommended_by: payload.recommended_by.trim(),
    url: payload.url.trim(),
    address: payload.address.trim(),
    latitude: payload.latitude ?? null,
    longitude: payload.longitude ?? null,
    radius_m: normalizedRadius ?? 0,
    estimated_cost: payload.estimated_cost ?? null,
    estimated_cost_currency: payload.estimated_cost_currency || 'USD',
    estimated_cost_unit: payload.estimated_cost_unit ?? '',
    attributes: payload.attributes,
    notes: payload.notes.trim(),
    requires_reservation: Boolean(payload.requires_reservation),
    booking_lead_value:
      payload.booking_lead_value && payload.booking_lead_value > 0
        ? Math.trunc(payload.booking_lead_value)
        : 0,
    booking_lead_unit: payload.booking_lead_unit ?? '',
    booking_open_time: payload.booking_open_time?.trim() ?? '',
    booking_url: payload.booking_url?.trim() ?? '',
    booking_notes: payload.booking_notes?.trim() ?? '',
  });
  return mapSpot(rec);
}

export async function updateSpot(payload: Spot): Promise<Spot> {
  const name = payload.name.trim();
  if (!name) throw new Error('Spot name is required.');
  const coordErr = validateCoordinates(payload.latitude, payload.longitude);
  if (coordErr) throw new Error(coordErr);
  const normalizedRadius =
    payload.latitude !== null && payload.longitude !== null ? (payload.radius_m ?? null) : null;
  const radiusErr = validateRadiusMeters(normalizedRadius, payload.latitude, payload.longitude);
  if (radiusErr) throw new Error(radiusErr);

  const rec = await pb.collection('spots').update(payload.id, {
    destination: payload.destination,
    name,
    category: payload.category,
    stance: payload.stance,
    recommended_by: payload.recommended_by.trim(),
    url: payload.url.trim(),
    address: payload.address.trim(),
    latitude: payload.latitude ?? null,
    longitude: payload.longitude ?? null,
    radius_m: normalizedRadius ?? 0,
    estimated_cost: payload.estimated_cost ?? null,
    estimated_cost_currency: payload.estimated_cost_currency || 'USD',
    estimated_cost_unit: payload.estimated_cost_unit ?? '',
    attributes: payload.attributes,
    notes: payload.notes.trim(),
    requires_reservation: Boolean(payload.requires_reservation),
    booking_lead_value:
      payload.booking_lead_value && payload.booking_lead_value > 0
        ? Math.trunc(payload.booking_lead_value)
        : 0,
    booking_lead_unit: payload.booking_lead_unit ?? '',
    booking_open_time: payload.booking_open_time?.trim() ?? '',
    booking_url: payload.booking_url?.trim() ?? '',
    booking_notes: payload.booking_notes?.trim() ?? '',
  });
  return mapSpot(rec);
}

export async function deleteSpot(id: string, visitCount: number): Promise<void> {
  if (visitCount > 0) {
    throw new Error(
      `Cannot delete spot because ${visitCount} trip visit(s) reference it.`,
    );
  }
  await pb.collection('spots').delete(id);
}

export async function createVisit(payload: Omit<Visit, 'id'>): Promise<Visit> {
  const rec = await pb.collection('visits').create({
    trip: payload.trip,
    spot: payload.spot,
    status: payload.status,
    date: payload.date ?? '',
    time: payload.time ?? '',
    sort_order: payload.sort_order,
    verdict: payload.verdict ?? '',
    notes: payload.notes.trim(),
    requires_reservation: Boolean(payload.requires_reservation),
    booking_lead_value:
      payload.booking_lead_value && payload.booking_lead_value > 0
        ? Math.trunc(payload.booking_lead_value)
        : 0,
    booking_lead_unit: payload.booking_lead_unit ?? '',
    booking_open_time: payload.booking_open_time?.trim() ?? '',
    book_by: payload.book_by ?? '',
    booking_reminder_dismissed: Boolean(payload.booking_reminder_dismissed),
  });
  return mapVisit(rec);
}

export async function updateVisit(
  id: string,
  patch: Partial<Omit<Visit, 'id' | 'trip' | 'spot'>>,
): Promise<Visit> {
  const body: Record<string, unknown> = {};
  if (patch.status !== undefined) body.status = patch.status;
  if (patch.date !== undefined) body.date = patch.date ?? '';
  if (patch.time !== undefined) body.time = patch.time ?? '';
  if (patch.sort_order !== undefined) body.sort_order = patch.sort_order;
  if (patch.verdict !== undefined) body.verdict = patch.verdict ?? '';
  if (patch.notes !== undefined) body.notes = patch.notes;
  if (patch.requires_reservation !== undefined) {
    body.requires_reservation = Boolean(patch.requires_reservation);
  }
  if (patch.booking_lead_value !== undefined) {
    body.booking_lead_value =
      patch.booking_lead_value && patch.booking_lead_value > 0
        ? Math.trunc(patch.booking_lead_value)
        : 0;
  }
  if (patch.booking_lead_unit !== undefined) {
    body.booking_lead_unit = patch.booking_lead_unit ?? '';
  }
  if (patch.booking_open_time !== undefined) {
    body.booking_open_time = patch.booking_open_time?.trim() ?? '';
  }
  if (patch.book_by !== undefined) body.book_by = patch.book_by ?? '';
  if (patch.booking_reminder_dismissed !== undefined) {
    body.booking_reminder_dismissed = Boolean(patch.booking_reminder_dismissed);
  }

  const rec = await pb.collection('visits').update(id, body);
  return mapVisit(rec);
}

export async function deleteVisit(id: string): Promise<void> {
  await pb.collection('visits').delete(id);
}

function mapVisitVote(rec: RecordModel): VisitVote {
  return {
    id: rec.id,
    trip: String(rec.trip ?? ''),
    visit: String(rec.visit ?? ''),
    user: String(rec.user ?? ''),
    vote: (['must_do', 'nice_to_have', 'skip'].includes(String(rec.vote))
      ? rec.vote
      : 'nice_to_have') as VisitVoteValue,
    note: typeof rec.note === 'string' ? rec.note : '',
    created: typeof rec.created === 'string' ? rec.created : undefined,
    updated: typeof rec.updated === 'string' ? rec.updated : undefined,
  };
}

export async function listTripVisitVotes(tripId: string): Promise<VisitVote[]> {
  const recs = await pb.collection('visit_votes').getFullList({
    filter: `trip = "${tripId}"`,
    sort: 'created',
    requestKey: null,
  });
  return recs.map(mapVisitVote);
}

export async function upsertVisitVote(input: {
  trip: string;
  visit: string;
  vote: VisitVoteValue;
  note?: string;
  existingVoteId?: string | null;
}): Promise<VisitVote> {
  const me = currentUser()?.id;
  if (!me) {
    throw new Error('You must be signed in to vote on a visit.');
  }
  const trimmedNote = (input.note ?? '').trim().slice(0, 500);

  if (input.existingVoteId) {
    const rec = await pb.collection('visit_votes').update(
      input.existingVoteId,
      {
        vote: input.vote,
        note: trimmedNote,
      },
      { requestKey: null },
    );
    return mapVisitVote(rec);
  }

  try {
    const rec = await pb.collection('visit_votes').create(
      {
        trip: input.trip,
        visit: input.visit,
        user: me,
        vote: input.vote,
        note: trimmedNote,
      },
      { requestKey: null },
    );
    return mapVisitVote(rec);
  } catch (createErr) {
    // Handle concurrent tab race on unique (visit, user) index
    try {
      const existing = await pb
        .collection('visit_votes')
        .getFirstListItem(`visit = "${input.visit}" && user = "${me}"`, { requestKey: null });
      const rec = await pb.collection('visit_votes').update(
        existing.id,
        {
          vote: input.vote,
          note: trimmedNote,
        },
        { requestKey: null },
      );
      return mapVisitVote(rec);
    } catch {
      throw createErr;
    }
  }
}

export async function deleteVisitVote(voteId: string): Promise<void> {
  await pb.collection('visit_votes').delete(voteId, { requestKey: null });
}

export function subscribeToPlaces(onChange: () => void): () => void {
  let disposed = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const unsubs: Array<() => Promise<void>> = [];

  const schedule = () => {
    if (disposed) return;
    if (timer !== null) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      if (!disposed) onChange();
    }, 150);
  };

  for (const name of ['destinations', 'spots', 'visits', 'trips']) {
    void pb
      .collection(name)
      .subscribe('*', () => schedule())
      .then((fn) => {
        if (disposed) void fn();
        else unsubs.push(fn);
      })
      .catch((err) => console.warn(`Realtime subscribe failed for "${name}":`, err));
  }

  return () => {
    disposed = true;
    if (timer !== null) clearTimeout(timer);
    for (const fn of unsubs) {
      void fn().catch(() => {});
    }
  };
}
