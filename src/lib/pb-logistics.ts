import type { RecordModel } from 'pocketbase';
import {
  DEFAULT_HOME_CURRENCY,
  validateCoordinates,
  type Lodging,
  type LodgingKind,
  type LodgingStatus,
  type Transit,
  type TransitMode,
  type TransitStatus,
} from '@/engine';
import {
  discoverNearbyFacilitiesForLodging,
  listEmergencyProfiles,
  listTripEmergencyAttachments,
} from './pb-emergency';
import { pb } from './pocketbase';

const LODGING_KINDS: readonly LodgingKind[] = [
  'hotel',
  'campground',
  'rental',
  'resort',
  'hostel',
  'friends_family',
  'other',
];

const LODGING_STATUSES: readonly LodgingStatus[] = [
  'planned',
  'booked',
  'stayed',
  'cancelled',
];

const TRANSIT_MODES: readonly TransitMode[] = [
  'drive',
  'flight',
  'ferry',
  'train',
  'bus',
  'rental_car',
  'shuttle',
  'parking',
  'other',
];

const TRANSIT_STATUSES: readonly TransitStatus[] = [
  'planned',
  'booked',
  'completed',
  'cancelled',
];

function mapCoordPair(
  lat: unknown,
  lng: unknown,
): { latitude: number | null; longitude: number | null } {
  const nLat = typeof lat === 'number' && Number.isFinite(lat) ? lat : null;
  const nLng = typeof lng === 'number' && Number.isFinite(lng) ? lng : null;
  if (nLat === null || nLng === null || (nLat === 0 && nLng === 0)) {
    return { latitude: null, longitude: null };
  }
  return { latitude: nLat, longitude: nLng };
}

function normalizeAttributes(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const key = k.trim();
    const val = String(v ?? '').trim();
    if (key && val) out[key] = val;
  }
  return out;
}

function mapLodging(rec: RecordModel): Lodging {
  const coords = mapCoordPair(rec.latitude, rec.longitude);
  const rawCost =
    typeof rec.estimated_cost === 'number' && Number.isFinite(rec.estimated_cost) && rec.estimated_cost > 0
      ? rec.estimated_cost
      : null;

  return {
    id: rec.id,
    trip: String(rec.trip ?? ''),
    spot: typeof rec.spot === 'string' && rec.spot ? rec.spot : null,
    destination: typeof rec.destination === 'string' && rec.destination ? rec.destination : null,
    name: String(rec.name ?? ''),
    kind: (LODGING_KINDS.includes(rec.kind as LodgingKind) ? rec.kind : 'hotel') as LodgingKind,
    status: (LODGING_STATUSES.includes(rec.status as LodgingStatus)
      ? rec.status
      : 'planned') as LodgingStatus,
    check_in: String(rec.check_in ?? ''),
    check_out: String(rec.check_out ?? ''),
    check_in_time: typeof rec.check_in_time === 'string' && rec.check_in_time ? rec.check_in_time : null,
    check_out_time: typeof rec.check_out_time === 'string' && rec.check_out_time ? rec.check_out_time : null,
    address: typeof rec.address === 'string' ? rec.address : '',
    url: typeof rec.url === 'string' ? rec.url : '',
    confirmation_number:
      typeof rec.confirmation_number === 'string' ? rec.confirmation_number : '',
    latitude: coords.latitude,
    longitude: coords.longitude,
    estimated_cost: rawCost,
    currency:
      typeof rec.currency === 'string' && rec.currency.trim()
        ? rec.currency.trim().toUpperCase()
        : DEFAULT_HOME_CURRENCY,
    attributes: normalizeAttributes(rec.attributes),
    notes: typeof rec.notes === 'string' ? rec.notes : '',
  };
}

function mapTransit(rec: RecordModel): Transit {
  const origin = mapCoordPair(rec.origin_lat, rec.origin_lng);
  const dest = mapCoordPair(rec.destination_lat, rec.destination_lng);
  const rawCost =
    typeof rec.estimated_cost === 'number' && Number.isFinite(rec.estimated_cost) && rec.estimated_cost > 0
      ? rec.estimated_cost
      : null;

  return {
    id: rec.id,
    trip: String(rec.trip ?? ''),
    household: typeof rec.household === 'string' && rec.household ? rec.household : null,
    mode: (TRANSIT_MODES.includes(rec.mode as TransitMode) ? rec.mode : 'drive') as TransitMode,
    title: String(rec.title ?? ''),
    status: (TRANSIT_STATUSES.includes(rec.status as TransitStatus)
      ? rec.status
      : 'planned') as TransitStatus,
    departure_date:
      typeof rec.departure_date === 'string' && rec.departure_date ? rec.departure_date : null,
    departure_time:
      typeof rec.departure_time === 'string' && rec.departure_time ? rec.departure_time : null,
    arrival_date:
      typeof rec.arrival_date === 'string' && rec.arrival_date ? rec.arrival_date : null,
    arrival_time:
      typeof rec.arrival_time === 'string' && rec.arrival_time ? rec.arrival_time : null,
    sort_order: typeof rec.sort_order === 'number' ? rec.sort_order : 0,
    from_lodging:
      typeof rec.from_lodging === 'string' && rec.from_lodging ? rec.from_lodging : null,
    to_lodging: typeof rec.to_lodging === 'string' && rec.to_lodging ? rec.to_lodging : null,
    origin_name: typeof rec.origin_name === 'string' ? rec.origin_name : '',
    origin_lat: origin.latitude,
    origin_lng: origin.longitude,
    destination_name: typeof rec.destination_name === 'string' ? rec.destination_name : '',
    destination_lat: dest.latitude,
    destination_lng: dest.longitude,
    carrier: typeof rec.carrier === 'string' ? rec.carrier : '',
    reference_number: typeof rec.reference_number === 'string' ? rec.reference_number : '',
    url: typeof rec.url === 'string' ? rec.url : '',
    estimated_cost: rawCost,
    currency:
      typeof rec.currency === 'string' && rec.currency.trim()
        ? rec.currency.trim().toUpperCase()
        : DEFAULT_HOME_CURRENCY,
    attributes: normalizeAttributes(rec.attributes),
    notes: typeof rec.notes === 'string' ? rec.notes : '',
  };
}

export async function listLodgings(tripId?: string): Promise<Lodging[]> {
  const recs = await pb.collection('lodgings').getFullList({
    ...(tripId ? { filter: `trip = "${tripId}"` } : {}),
    sort: 'check_in,check_out,name',
    requestKey: null,
  });
  return recs.map(mapLodging);
}

export async function createLodging(payload: Omit<Lodging, 'id'>): Promise<Lodging> {
  const name = payload.name.trim();
  if (!name) throw new Error('Lodging name is required.');
  if (!payload.check_in || !payload.check_out) {
    throw new Error('Check-in and check-out dates are required.');
  }
  if (payload.check_out < payload.check_in) {
    throw new Error('Check-out date must be on or after check-in date.');
  }
  const coordErr = validateCoordinates(payload.latitude, payload.longitude);
  if (coordErr) throw new Error(coordErr);

  const rec = await pb.collection('lodgings').create(
    {
      trip: payload.trip,
      spot: payload.spot ?? '',
      destination: payload.destination ?? '',
      name,
      kind: payload.kind,
      status: payload.status,
      check_in: payload.check_in,
      check_out: payload.check_out,
      check_in_time: payload.check_in_time ?? '',
      check_out_time: payload.check_out_time ?? '',
      address: payload.address.trim(),
      url: payload.url.trim(),
      confirmation_number: payload.confirmation_number.trim(),
      latitude: payload.latitude ?? null,
      longitude: payload.longitude ?? null,
      estimated_cost: payload.estimated_cost ?? 0,
      currency: payload.currency.trim().toUpperCase() || DEFAULT_HOME_CURRENCY,
      attributes: normalizeAttributes(payload.attributes),
      notes: payload.notes.trim(),
    },
    { requestKey: null },
  );
  const mapped = mapLodging(rec);
  if (mapped.latitude !== null && mapped.longitude !== null) {
    void triggerAutoFacilityDiscovery(mapped.trip, mapped);
  }
  return mapped;
}

async function triggerAutoFacilityDiscovery(tripId: string, lodging: Lodging): Promise<void> {
  try {
    const [profiles, attachments] = await Promise.all([
      listEmergencyProfiles().catch(() => []),
      listTripEmergencyAttachments(tripId).catch(() => []),
    ]);
    const hasAttachedPet = profiles.some(
      (p) => p.kind === 'pet' && attachments.some((a) => a.profile === p.id && a.included),
    );
    await discoverNearbyFacilitiesForLodging(tripId, lodging, hasAttachedPet);
  } catch {
    // Non-blocking: Lodging save always succeeds even if Overpass is unreachable
  }
}

export async function updateLodging(
  id: string,
  patch: Partial<Omit<Lodging, 'id' | 'trip'>>,
): Promise<Lodging> {
  if (patch.check_in && patch.check_out && patch.check_out < patch.check_in) {
    throw new Error('Check-out date must be on or after check-in date.');
  }
  if (patch.latitude !== undefined || patch.longitude !== undefined) {
    const coordErr = validateCoordinates(patch.latitude ?? null, patch.longitude ?? null);
    if (coordErr) throw new Error(coordErr);
  }

  const body: Record<string, unknown> = {};
  if (patch.spot !== undefined) body.spot = patch.spot ?? '';
  if (patch.destination !== undefined) body.destination = patch.destination ?? '';
  if (patch.name !== undefined) {
    const trimmed = patch.name.trim();
    if (!trimmed) throw new Error('Lodging name cannot be empty.');
    body.name = trimmed;
  }
  if (patch.kind !== undefined) body.kind = patch.kind;
  if (patch.status !== undefined) body.status = patch.status;
  if (patch.check_in !== undefined) body.check_in = patch.check_in;
  if (patch.check_out !== undefined) body.check_out = patch.check_out;
  if (patch.check_in_time !== undefined) body.check_in_time = patch.check_in_time ?? '';
  if (patch.check_out_time !== undefined) body.check_out_time = patch.check_out_time ?? '';
  if (patch.address !== undefined) body.address = patch.address.trim();
  if (patch.url !== undefined) body.url = patch.url.trim();
  if (patch.confirmation_number !== undefined) {
    body.confirmation_number = patch.confirmation_number.trim();
  }
  if (patch.latitude !== undefined) body.latitude = patch.latitude ?? null;
  if (patch.longitude !== undefined) body.longitude = patch.longitude ?? null;
  if (patch.estimated_cost !== undefined) body.estimated_cost = patch.estimated_cost ?? 0;
  if (patch.currency !== undefined) {
    body.currency = patch.currency.trim().toUpperCase() || DEFAULT_HOME_CURRENCY;
  }
  if (patch.attributes !== undefined) {
    body.attributes = normalizeAttributes(patch.attributes);
  }
  if (patch.notes !== undefined) body.notes = patch.notes.trim();

  const rec = await pb.collection('lodgings').update(id, body, { requestKey: null });
  const mapped = mapLodging(rec);
  if (
    (patch.latitude !== undefined || patch.longitude !== undefined) &&
    mapped.latitude !== null &&
    mapped.longitude !== null
  ) {
    void triggerAutoFacilityDiscovery(mapped.trip, mapped);
  }
  return mapped;
}

export async function deleteLodging(id: string): Promise<void> {
  await pb.collection('lodgings').delete(id, { requestKey: null });
}

export async function listTransits(tripId?: string): Promise<Transit[]> {
  const recs = await pb.collection('transits').getFullList({
    ...(tripId ? { filter: `trip = "${tripId}"` } : {}),
    sort: 'departure_date,sort_order,created',
    requestKey: null,
  });
  return recs.map(mapTransit);
}

export async function createTransit(payload: Omit<Transit, 'id'>): Promise<Transit> {
  const title = payload.title.trim();
  if (!title) throw new Error('Transit title is required.');
  if (
    payload.departure_date &&
    payload.arrival_date &&
    payload.arrival_date < payload.departure_date
  ) {
    throw new Error('Arrival date must be on or after departure date.');
  }
  const oErr = validateCoordinates(payload.origin_lat, payload.origin_lng);
  if (oErr) throw new Error(`Origin: ${oErr}`);
  const dErr = validateCoordinates(payload.destination_lat, payload.destination_lng);
  if (dErr) throw new Error(`Destination: ${dErr}`);

  const rec = await pb.collection('transits').create(
    {
      trip: payload.trip,
      household: payload.household ?? '',
      mode: payload.mode,
      title,
      status: payload.status,
      departure_date: payload.departure_date ?? '',
      departure_time: payload.departure_time ?? '',
      arrival_date: payload.arrival_date ?? '',
      arrival_time: payload.arrival_time ?? '',
      sort_order: payload.sort_order,
      from_lodging: payload.from_lodging ?? '',
      to_lodging: payload.to_lodging ?? '',
      origin_name: payload.origin_name.trim(),
      origin_lat: payload.origin_lat ?? null,
      origin_lng: payload.origin_lng ?? null,
      destination_name: payload.destination_name.trim(),
      destination_lat: payload.destination_lat ?? null,
      destination_lng: payload.destination_lng ?? null,
      carrier: payload.carrier.trim(),
      reference_number: payload.reference_number.trim(),
      url: payload.url.trim(),
      estimated_cost: payload.estimated_cost ?? 0,
      currency: payload.currency.trim().toUpperCase() || DEFAULT_HOME_CURRENCY,
      attributes: normalizeAttributes(payload.attributes),
      notes: payload.notes.trim(),
    },
    { requestKey: null },
  );
  return mapTransit(rec);
}

export async function updateTransit(
  id: string,
  patch: Partial<Omit<Transit, 'id' | 'trip'>>,
): Promise<Transit> {
  if (
    patch.departure_date &&
    patch.arrival_date &&
    patch.arrival_date < patch.departure_date
  ) {
    throw new Error('Arrival date must be on or after departure date.');
  }
  if (patch.origin_lat !== undefined || patch.origin_lng !== undefined) {
    const oErr = validateCoordinates(patch.origin_lat ?? null, patch.origin_lng ?? null);
    if (oErr) throw new Error(`Origin: ${oErr}`);
  }
  if (patch.destination_lat !== undefined || patch.destination_lng !== undefined) {
    const dErr = validateCoordinates(patch.destination_lat ?? null, patch.destination_lng ?? null);
    if (dErr) throw new Error(`Destination: ${dErr}`);
  }

  const body: Record<string, unknown> = {};
  if (patch.household !== undefined) body.household = patch.household ?? '';
  if (patch.mode !== undefined) body.mode = patch.mode;
  if (patch.title !== undefined) {
    const trimmed = patch.title.trim();
    if (!trimmed) throw new Error('Transit title cannot be empty.');
    body.title = trimmed;
  }
  if (patch.status !== undefined) body.status = patch.status;
  if (patch.departure_date !== undefined) body.departure_date = patch.departure_date ?? '';
  if (patch.departure_time !== undefined) body.departure_time = patch.departure_time ?? '';
  if (patch.arrival_date !== undefined) body.arrival_date = patch.arrival_date ?? '';
  if (patch.arrival_time !== undefined) body.arrival_time = patch.arrival_time ?? '';
  if (patch.sort_order !== undefined) body.sort_order = patch.sort_order;
  if (patch.from_lodging !== undefined) body.from_lodging = patch.from_lodging ?? '';
  if (patch.to_lodging !== undefined) body.to_lodging = patch.to_lodging ?? '';
  if (patch.origin_name !== undefined) body.origin_name = patch.origin_name.trim();
  if (patch.origin_lat !== undefined) body.origin_lat = patch.origin_lat ?? null;
  if (patch.origin_lng !== undefined) body.origin_lng = patch.origin_lng ?? null;
  if (patch.destination_name !== undefined) body.destination_name = patch.destination_name.trim();
  if (patch.destination_lat !== undefined) body.destination_lat = patch.destination_lat ?? null;
  if (patch.destination_lng !== undefined) body.destination_lng = patch.destination_lng ?? null;
  if (patch.carrier !== undefined) body.carrier = patch.carrier.trim();
  if (patch.reference_number !== undefined) body.reference_number = patch.reference_number.trim();
  if (patch.url !== undefined) body.url = patch.url.trim();
  if (patch.estimated_cost !== undefined) body.estimated_cost = patch.estimated_cost ?? 0;
  if (patch.currency !== undefined) {
    body.currency = patch.currency.trim().toUpperCase() || DEFAULT_HOME_CURRENCY;
  }
  if (patch.attributes !== undefined) {
    body.attributes = normalizeAttributes(patch.attributes);
  }
  if (patch.notes !== undefined) body.notes = patch.notes.trim();

  const rec = await pb.collection('transits').update(id, body, { requestKey: null });
  return mapTransit(rec);
}

export async function deleteTransit(id: string): Promise<void> {
  await pb.collection('transits').delete(id, { requestKey: null });
}
