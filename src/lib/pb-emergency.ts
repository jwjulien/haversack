import type { RecordModel } from 'pocketbase';
import {
  EMERGENCY_FACILITY_KINDS,
  validateCoordinates,
  type EmergencyContact,
  type EmergencyFacility,
  type EmergencyFacilityKind,
  type EmergencyProfile,
  type EmergencyProfileKind,
  type Lodging,
  type SharedEmergencyProfile,
  type TripEmergencyAttachment,
} from '@/engine';
import { activeHouseholdId, requireActiveHouseholdId } from './pb-households';
import { pb } from './pocketbase';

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

function mapContacts(raw: unknown): EmergencyContact[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((c): c is Record<string, unknown> => Boolean(c) && typeof c === 'object')
    .map((c) => ({
      name: String(c.name ?? '').trim(),
      relationship: String(c.relationship ?? '').trim(),
      phone: String(c.phone ?? '').trim(),
    }))
    .filter((c) => c.name || c.phone);
}

function mapProfile(rec: RecordModel): EmergencyProfile {
  return {
    id: rec.id,
    household: String(rec.household ?? ''),
    user: typeof rec.user === 'string' && rec.user ? rec.user : null,
    name: String(rec.name ?? ''),
    kind: (rec.kind === 'pet' ? 'pet' : 'person') as EmergencyProfileKind,
    date_of_birth:
      typeof rec.date_of_birth === 'string' && rec.date_of_birth ? rec.date_of_birth : null,
    blood_type: typeof rec.blood_type === 'string' ? rec.blood_type : '',
    allergies: typeof rec.allergies === 'string' ? rec.allergies : '',
    medications: typeof rec.medications === 'string' ? rec.medications : '',
    conditions: typeof rec.conditions === 'string' ? rec.conditions : '',
    primary_provider: typeof rec.primary_provider === 'string' ? rec.primary_provider : '',
    emergency_clinic: typeof rec.emergency_clinic === 'string' ? rec.emergency_clinic : '',
    pharmacy: typeof rec.pharmacy === 'string' ? rec.pharmacy : '',
    insurance_provider: typeof rec.insurance_provider === 'string' ? rec.insurance_provider : '',
    insurance_policy: typeof rec.insurance_policy === 'string' ? rec.insurance_policy : '',
    insurance_phone: typeof rec.insurance_phone === 'string' ? rec.insurance_phone : '',
    emergency_contacts: mapContacts(rec.emergency_contacts),
    share_token: typeof rec.share_token === 'string' && rec.share_token ? rec.share_token : null,
    share_expires_at:
      typeof rec.share_expires_at === 'string' && rec.share_expires_at
        ? rec.share_expires_at
        : null,
    notes: typeof rec.notes === 'string' ? rec.notes : '',
  };
}

function mapAttachment(rec: RecordModel): TripEmergencyAttachment {
  return {
    id: rec.id,
    trip: String(rec.trip ?? ''),
    household: String(rec.household ?? ''),
    profile: String(rec.profile ?? ''),
    included: Boolean(rec.included),
  };
}

function mapFacility(rec: RecordModel): EmergencyFacility {
  const coords = mapCoordPair(rec.latitude, rec.longitude);
  const rawDist =
    typeof rec.distance_km === 'number' && Number.isFinite(rec.distance_km) && rec.distance_km > 0
      ? rec.distance_km
      : null;
  return {
    id: rec.id,
    trip: String(rec.trip ?? ''),
    lodging: typeof rec.lodging === 'string' && rec.lodging ? rec.lodging : null,
    name: String(rec.name ?? ''),
    kind: (EMERGENCY_FACILITY_KINDS.includes(rec.kind as EmergencyFacilityKind)
      ? rec.kind
      : 'other') as EmergencyFacilityKind,
    address: typeof rec.address === 'string' ? rec.address : '',
    phone: typeof rec.phone === 'string' ? rec.phone : '',
    latitude: coords.latitude,
    longitude: coords.longitude,
    distance_km: rawDist,
    auto_discovered: Boolean(rec.auto_discovered),
    notes: typeof rec.notes === 'string' ? rec.notes : '',
  };
}

export async function listEmergencyProfiles(
  householdId?: string | null,
): Promise<EmergencyProfile[]> {
  const hhId = householdId ?? activeHouseholdId();
  const filter = hhId ? `household = "${hhId}"` : undefined;
  const recs = await pb.collection('emergency_profiles').getFullList({
    ...(filter ? { filter } : {}),
    sort: 'kind,name',
    requestKey: null,
  });
  return recs.map(mapProfile);
}

export async function createEmergencyProfile(
  payload: Omit<EmergencyProfile, 'id' | 'household' | 'share_token' | 'share_expires_at'>,
): Promise<EmergencyProfile> {
  const name = payload.name.trim();
  if (!name) throw new Error('Profile name is required.');

  const rec = await pb.collection('emergency_profiles').create(
    {
      household: requireActiveHouseholdId(),
      user: payload.user ?? '',
      name,
      kind: payload.kind,
      date_of_birth: payload.date_of_birth ?? '',
      blood_type: payload.blood_type.trim(),
      allergies: payload.allergies.trim(),
      medications: payload.medications.trim(),
      conditions: payload.conditions.trim(),
      primary_provider: payload.primary_provider.trim(),
      emergency_clinic: payload.emergency_clinic.trim(),
      pharmacy: payload.pharmacy.trim(),
      insurance_provider: payload.insurance_provider.trim(),
      insurance_policy: payload.insurance_policy.trim(),
      insurance_phone: payload.insurance_phone.trim(),
      emergency_contacts: mapContacts(payload.emergency_contacts),
      share_token: '',
      share_expires_at: '',
      notes: payload.notes.trim(),
    },
    { requestKey: null },
  );
  return mapProfile(rec);
}

export async function updateEmergencyProfile(
  id: string,
  patch: Partial<Omit<EmergencyProfile, 'id' | 'household'>>,
): Promise<EmergencyProfile> {
  const body: Record<string, unknown> = {};
  if (patch.user !== undefined) body.user = patch.user ?? '';
  if (patch.name !== undefined) {
    const trimmed = patch.name.trim();
    if (!trimmed) throw new Error('Profile name cannot be empty.');
    body.name = trimmed;
  }
  if (patch.kind !== undefined) body.kind = patch.kind;
  if (patch.date_of_birth !== undefined) body.date_of_birth = patch.date_of_birth ?? '';
  if (patch.blood_type !== undefined) body.blood_type = patch.blood_type.trim();
  if (patch.allergies !== undefined) body.allergies = patch.allergies.trim();
  if (patch.medications !== undefined) body.medications = patch.medications.trim();
  if (patch.conditions !== undefined) body.conditions = patch.conditions.trim();
  if (patch.primary_provider !== undefined) body.primary_provider = patch.primary_provider.trim();
  if (patch.emergency_clinic !== undefined) body.emergency_clinic = patch.emergency_clinic.trim();
  if (patch.pharmacy !== undefined) body.pharmacy = patch.pharmacy.trim();
  if (patch.insurance_provider !== undefined) {
    body.insurance_provider = patch.insurance_provider.trim();
  }
  if (patch.insurance_policy !== undefined) body.insurance_policy = patch.insurance_policy.trim();
  if (patch.insurance_phone !== undefined) body.insurance_phone = patch.insurance_phone.trim();
  if (patch.emergency_contacts !== undefined) {
    body.emergency_contacts = mapContacts(patch.emergency_contacts);
  }
  if (patch.share_token !== undefined) body.share_token = patch.share_token ?? '';
  if (patch.share_expires_at !== undefined) body.share_expires_at = patch.share_expires_at ?? '';
  if (patch.notes !== undefined) body.notes = patch.notes.trim();

  const rec = await pb.collection('emergency_profiles').update(id, body, { requestKey: null });
  return mapProfile(rec);
}

export async function deleteEmergencyProfile(id: string): Promise<void> {
  await pb.collection('emergency_profiles').delete(id, { requestKey: null });
}

function generateSecureToken(): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export async function createProfileShareLink(
  profileId: string,
  expiresAtIso: string | null,
): Promise<EmergencyProfile> {
  const token = generateSecureToken();
  return updateEmergencyProfile(profileId, {
    share_token: token,
    share_expires_at: expiresAtIso,
  });
}

export async function revokeProfileShareLink(profileId: string): Promise<EmergencyProfile> {
  return updateEmergencyProfile(profileId, {
    share_token: null,
    share_expires_at: null,
  });
}

export async function fetchPublicSharedEmergencyProfile(
  token: string,
): Promise<{ status: number; profile?: SharedEmergencyProfile; message?: string }> {
  const url = `${pb.baseURL.replace(/\/+$/, '')}/api/haversack/emergency-share/${encodeURIComponent(token)}`;
  const res = await fetch(url, { method: 'GET' });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    return {
      status: res.status,
      message:
        typeof data.message === 'string'
          ? data.message
          : res.status === 410
            ? 'This caregiver share link has expired.'
            : 'Emergency share link not found or revoked.',
    };
  }
  return {
    status: 200,
    profile: {
      name: String(data.name ?? ''),
      kind: (data.kind === 'pet' ? 'pet' : 'person') as EmergencyProfileKind,
      date_of_birth:
        typeof data.date_of_birth === 'string' && data.date_of_birth ? data.date_of_birth : null,
      blood_type: String(data.blood_type ?? ''),
      allergies: String(data.allergies ?? ''),
      medications: String(data.medications ?? ''),
      conditions: String(data.conditions ?? ''),
      primary_provider: String(data.primary_provider ?? ''),
      emergency_clinic: String(data.emergency_clinic ?? ''),
      pharmacy: String(data.pharmacy ?? ''),
      insurance_provider: String(data.insurance_provider ?? ''),
      insurance_policy: String(data.insurance_policy ?? ''),
      insurance_phone: String(data.insurance_phone ?? ''),
      emergency_contacts: mapContacts(data.emergency_contacts),
      notes: String(data.notes ?? ''),
      share_expires_at:
        typeof data.share_expires_at === 'string' && data.share_expires_at
          ? data.share_expires_at
          : null,
      updated: String(data.updated ?? ''),
    },
  };
}

export async function listTripEmergencyAttachments(
  tripId: string,
  householdId?: string | null,
): Promise<TripEmergencyAttachment[]> {
  const hhId = householdId ?? activeHouseholdId();
  const filter = hhId
    ? `trip = "${tripId}" && household = "${hhId}"`
    : `trip = "${tripId}"`;
  const recs = await pb.collection('trip_emergency_profiles').getFullList({
    filter,
    requestKey: null,
  });
  return recs.map(mapAttachment);
}

export async function setTripEmergencyProfileIncluded(
  tripId: string,
  profileId: string,
  included: boolean,
): Promise<TripEmergencyAttachment> {
  const household = requireActiveHouseholdId();
  const existing = await pb
    .collection('trip_emergency_profiles')
    .getFullList({
      filter: `trip = "${tripId}" && profile = "${profileId}"`,
      requestKey: null,
    })
    .catch(() => [] as RecordModel[]);

  if (existing.length > 0) {
    const rec = await pb
      .collection('trip_emergency_profiles')
      .update(existing[0].id, { included }, { requestKey: null });
    return mapAttachment(rec);
  }
  const rec = await pb.collection('trip_emergency_profiles').create(
    {
      trip: tripId,
      household,
      profile: profileId,
      included,
    },
    { requestKey: null },
  );
  return mapAttachment(rec);
}

export async function listTripEmergencyFacilities(tripId: string): Promise<EmergencyFacility[]> {
  const recs = await pb.collection('trip_emergency_facilities').getFullList({
    filter: `trip = "${tripId}"`,
    sort: 'auto_discovered,distance_km,name',
    requestKey: null,
  });
  return recs.map(mapFacility);
}

export async function createEmergencyFacility(
  payload: Omit<EmergencyFacility, 'id'>,
): Promise<EmergencyFacility> {
  const name = payload.name.trim();
  if (!name) throw new Error('Facility name is required.');
  const coordErr = validateCoordinates(payload.latitude, payload.longitude);
  if (coordErr) throw new Error(coordErr);

  const rec = await pb.collection('trip_emergency_facilities').create(
    {
      trip: payload.trip,
      lodging: payload.lodging ?? '',
      name,
      kind: payload.kind,
      address: payload.address.trim(),
      phone: payload.phone.trim(),
      latitude: payload.latitude ?? null,
      longitude: payload.longitude ?? null,
      distance_km: payload.distance_km ?? 0,
      auto_discovered: payload.auto_discovered,
      notes: payload.notes.trim(),
    },
    { requestKey: null },
  );
  return mapFacility(rec);
}

export async function deleteEmergencyFacility(id: string): Promise<void> {
  await pb.collection('trip_emergency_facilities').delete(id, { requestKey: null });
}

/**
 * Automatically queries OpenStreetMap Overpass via `pb_hooks` for nearby hospitals,
 * urgent care clinics, and (when `includeVet` is true) emergency vets for a mapped
 * Lodging stay. Replaces previous `auto_discovered` entries for that stay while
 * preserving any user-added manual pins.
 */
export async function discoverNearbyFacilitiesForLodging(
  tripId: string,
  target: { id: string | null; latitude: number | null; longitude: number | null },
  includeVet = false,
): Promise<{ created: EmergencyFacility[]; warning?: string }> {
  if (target.latitude === null || target.longitude === null) return { created: [] };

  const res = await pb.send('/api/haversack/emergency/nearby', {
    method: 'POST',
    body: {
      latitude: target.latitude,
      longitude: target.longitude,
      include_vet: includeVet,
    },
    requestKey: null,
  });

  const warning = typeof res?.warning === 'string' && res.warning ? res.warning : undefined;
  const found = Array.isArray(res?.facilities)
    ? (res.facilities as Array<Record<string, unknown>>)
    : [];
  if (found.length === 0) return { created: [], warning };

  // Clear stale auto_discovered rows for this lodging (or trip-level fallback) without touching manual pins
  const existing = await listTripEmergencyFacilities(tripId).catch(() => [] as EmergencyFacility[]);
  const stale = existing.filter(
    (f) => (f.lodging ?? null) === (target.id ?? null) && f.auto_discovered,
  );
  for (const s of stale) {
    await deleteEmergencyFacility(s.id).catch(() => {});
  }

  const created: EmergencyFacility[] = [];
  for (const item of found) {
    const name = String(item.name ?? '').trim();
    if (!name) continue;
    const kind = (
      EMERGENCY_FACILITY_KINDS.includes(item.kind as EmergencyFacilityKind)
        ? item.kind
        : 'hospital'
    ) as EmergencyFacilityKind;
    const rec = await createEmergencyFacility({
      trip: tripId,
      lodging: target.id,
      name,
      kind,
      address: String(item.address ?? ''),
      phone: String(item.phone ?? ''),
      latitude: typeof item.latitude === 'number' ? item.latitude : null,
      longitude: typeof item.longitude === 'number' ? item.longitude : null,
      distance_km: typeof item.distance_km === 'number' ? item.distance_km : null,
      auto_discovered: true,
      notes: '',
    });
    created.push(rec);
  }
  return { created, warning };
}
