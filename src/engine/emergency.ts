import type { TripStatus } from './types';

export type EmergencyProfileKind = 'person' | 'pet';

export interface EmergencyContact {
  name: string;
  relationship: string;
  phone: string;
}

export interface EmergencyProfile {
  id: string;
  household: string;
  user: string | null;
  name: string;
  kind: EmergencyProfileKind;
  date_of_birth: string | null;
  blood_type: string;
  allergies: string;
  medications: string;
  conditions: string;
  primary_provider: string;
  emergency_clinic: string;
  pharmacy: string;
  insurance_provider: string;
  insurance_policy: string;
  insurance_phone: string;
  emergency_contacts: EmergencyContact[];
  share_token: string | null;
  share_expires_at: string | null;
  notes: string;
}

export interface SharedEmergencyProfile {
  name: string;
  kind: EmergencyProfileKind;
  date_of_birth: string | null;
  blood_type: string;
  allergies: string;
  medications: string;
  conditions: string;
  primary_provider: string;
  emergency_clinic: string;
  pharmacy: string;
  insurance_provider: string;
  insurance_policy: string;
  insurance_phone: string;
  emergency_contacts: EmergencyContact[];
  notes: string;
  share_expires_at: string | null;
  updated: string;
}

export interface TripEmergencyAttachment {
  id: string;
  trip: string;
  household: string;
  profile: string;
  included: boolean;
}

export type EmergencyFacilityKind =
  | 'hospital'
  | 'urgent_care'
  | 'pharmacy'
  | 'vet'
  | 'ranger_station'
  | 'other';

export const EMERGENCY_FACILITY_KINDS: readonly EmergencyFacilityKind[] = [
  'hospital',
  'urgent_care',
  'vet',
  'pharmacy',
  'ranger_station',
  'other',
];

export const EMERGENCY_FACILITY_LABELS: Record<EmergencyFacilityKind, string> = {
  hospital: 'Hospital / ER',
  urgent_care: 'Urgent Care',
  vet: 'Emergency Vet',
  pharmacy: 'Pharmacy',
  ranger_station: 'Ranger Station',
  other: 'Emergency Service',
};

export interface EmergencyFacility {
  id: string;
  trip: string;
  lodging: string | null;
  name: string;
  kind: EmergencyFacilityKind;
  address: string;
  phone: string;
  latitude: number | null;
  longitude: number | null;
  distance_km: number | null;
  auto_discovered: boolean;
  notes: string;
}

/**
 * Resolves which Household Emergency Profiles apply to a specific Trip:
 * - Profiles linked to a user in `tripMemberIds` are included by default unless
 *   an attachment record explicitly sets `included = false`.
 * - Non-account profiles (pets, children) or non-member profiles are included
 *   only when an attachment record explicitly sets `included = true`.
 */
export function resolveTripEmergencyProfiles(
  householdProfiles: readonly EmergencyProfile[],
  attachments: readonly TripEmergencyAttachment[],
  tripMemberIds: readonly string[],
): EmergencyProfile[] {
  const memberSet = new Set(tripMemberIds.filter(Boolean));
  const byProfileId = new Map<string, TripEmergencyAttachment>();
  for (const att of attachments) {
    byProfileId.set(att.profile, att);
  }

  return householdProfiles.filter((profile) => {
    const override = byProfileId.get(profile.id);
    if (override) {
      return override.included;
    }
    return Boolean(profile.user && memberSet.has(profile.user));
  });
}

/**
 * Sanitizes a phone number string into a safe `tel:` href (or `null` if no digits).
 */
export function buildTelHref(phone: string | null | undefined): string | null {
  const raw = (phone ?? '').trim();
  if (!raw) return null;
  const cleaned = raw.replace(/[^0-9+]/g, '');
  if (!/\d/.test(cleaned)) return null;
  return `tel:${cleaned}`;
}

/**
 * Returns true if the profile currently has an active, non-expired caregiver share token.
 */
export function isShareLinkActive(
  profile: Pick<EmergencyProfile, 'share_token' | 'share_expires_at'>,
  nowMs: number = Date.now(),
): boolean {
  if (!profile.share_token || !profile.share_token.trim()) return false;
  if (!profile.share_expires_at) return true;
  const expMs = Date.parse(profile.share_expires_at);
  if (!Number.isFinite(expMs)) return true;
  return expMs >= nowMs;
}

export function sortFacilitiesByDistance(
  facilities: readonly EmergencyFacility[],
): EmergencyFacility[] {
  return [...facilities].sort((a, b) => {
    if (a.auto_discovered !== b.auto_discovered) {
      return a.auto_discovered ? 1 : -1; // User-pinned facilities first
    }
    const da = a.distance_km ?? Number.POSITIVE_INFINITY;
    const db = b.distance_km ?? Number.POSITIVE_INFINITY;
    if (da !== db) return da - db;
    return a.name.localeCompare(b.name);
  });
}

export function formatDistanceKm(km: number | null | undefined): string | null {
  if (km === null || km === undefined || !Number.isFinite(km) || km < 0) return null;
  const miles = km * 0.621371;
  return `${miles.toFixed(1)} mi (${km.toFixed(1)} km)`;
}

/**
 * Determines whether a Trip is currently active today:
 * - Excludes `done` and `idea` trips.
 * - For dated trips, requires today's local ISO date to fall within `[start, end]`
 *   so ended trips fall off automatically the day after `end` even if still marked `active`.
 * - Undated trips with `status === 'active'` remain active until marked `done`.
 */
export function isTripActiveNow(
  trip: { status: TripStatus; start: string | null; end: string | null },
  todayIso?: string,
): boolean {
  if (trip.status === 'done' || trip.status === 'idea') return false;
  const today =
    todayIso ??
    (() => {
      const d = new Date();
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      return `${y}-${m}-${day}`;
    })();
  const end = trip.end || trip.start;
  if (end && today > end) return false;
  if (trip.status === 'active') {
    return !trip.start || today >= trip.start;
  }
  if (!trip.start) return false;
  return today >= trip.start && today <= end!;
}
