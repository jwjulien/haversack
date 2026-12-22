import type { AnswersMap } from './types';

export type AccessRole = 'owner' | 'editor' | 'viewer' | null;

export interface Household {
  id: string;
  name: string;
  members: string[];
  created_by: string | null;
  home_label: string;
  home_latitude: number | null;
  home_longitude: number | null;
}

export interface DirectoryUser {
  id: string;
  name: string;
  email: string;
}

export interface DirectoryHousehold {
  id: string;
  name: string;
  member_ids: string[];
}

export interface SharingDirectory {
  users: DirectoryUser[];
  households: DirectoryHousehold[];
}

export interface TripListConfig {
  id: string;
  trip: string;
  household: string;
  answers: AnswersMap;
  setup: string | null;
}

export interface TripAccessShape {
  household?: string;
  owners?: string[];
  editors?: string[];
  viewers?: string[];
  shared_editor_households?: string[];
  shared_viewer_households?: string[];
  members?: string[];
}

export interface DestinationAccessShape {
  household?: string;
  shared_editor_households?: string[];
  shared_viewer_households?: string[];
  shared_editors?: string[];
  shared_viewers?: string[];
}

export interface TransitHomeShape {
  origin_name?: string;
  origin_lat: number | null;
  origin_lng: number | null;
  destination_name?: string;
  destination_lat: number | null;
  destination_lng: number | null;
}

/**
 * Resolves the effective access role for `userId` (belonging to `userHouseholdIds`)
 * on a Trip. Precedence: owner > editor > viewer > null.
 *
 * For legacy/offline trips lacking `household`/`owners`/`editors`/`viewers` metadata,
 * falls back to treating `members` as owners so pre-migration offline packs remain usable.
 */
export function resolveTripRole(
  trip: TripAccessShape,
  userId: string | null | undefined,
  userHouseholdIds: readonly string[],
): AccessRole {
  if (!userId) return null;
  const hhSet = new Set(userHouseholdIds.filter(Boolean));

  const hasHouseholdMeta =
    Boolean(trip.household) ||
    (trip.owners && trip.owners.length > 0) ||
    (trip.editors && trip.editors.length > 0) ||
    (trip.viewers && trip.viewers.length > 0) ||
    (trip.shared_editor_households && trip.shared_editor_households.length > 0) ||
    (trip.shared_viewer_households && trip.shared_viewer_households.length > 0);

  if (!hasHouseholdMeta) {
    return trip.members?.includes(userId) ? 'owner' : null;
  }

  if (trip.household && hhSet.has(trip.household)) return 'owner';
  if (trip.owners?.includes(userId)) return 'owner';

  if (trip.editors?.includes(userId)) return 'editor';
  if (trip.shared_editor_households?.some((id) => hhSet.has(id))) return 'editor';

  if (trip.viewers?.includes(userId)) return 'viewer';
  if (trip.shared_viewer_households?.some((id) => hhSet.has(id))) return 'viewer';

  return null;
}

/**
 * Resolves the effective access role for `userId` (belonging to `userHouseholdIds`)
 * on a Destination (and its child Spots). Precedence: owner > editor > viewer > null.
 */
export function resolveDestinationRole(
  dest: DestinationAccessShape,
  userId: string | null | undefined,
  userHouseholdIds: readonly string[],
): AccessRole {
  if (!userId) return null;
  const hhSet = new Set(userHouseholdIds.filter(Boolean));

  if (!dest.household) {
    // Legacy/offline destination without household metadata
    return 'owner';
  }

  if (hhSet.has(dest.household)) return 'owner';

  if (dest.shared_editors?.includes(userId)) return 'editor';
  if (dest.shared_editor_households?.some((id) => hhSet.has(id))) return 'editor';

  if (dest.shared_viewers?.includes(userId)) return 'viewer';
  if (dest.shared_viewer_households?.some((id) => hhSet.has(id))) return 'viewer';

  return null;
}

export function canEditTrip(role: AccessRole): boolean {
  return role === 'owner' || role === 'editor';
}

export function canVoteOnTrip(role: AccessRole): boolean {
  return role === 'owner' || role === 'editor' || role === 'viewer';
}

export function canManageTripSharing(role: AccessRole): boolean {
  return role === 'owner';
}

export function canEditDestination(role: AccessRole): boolean {
  return role === 'owner' || role === 'editor';
}

export function canManageDestinationSharing(role: AccessRole): boolean {
  return role === 'owner';
}

export function isSharedTrip(
  trip: TripAccessShape,
  activeHouseholdId: string | null | undefined,
): boolean {
  if (activeHouseholdId && trip.household && trip.household !== activeHouseholdId) {
    return true;
  }
  return Boolean(
    (trip.shared_editor_households && trip.shared_editor_households.length > 0) ||
      (trip.shared_viewer_households && trip.shared_viewer_households.length > 0) ||
      (trip.editors && trip.editors.length > 0) ||
      (trip.viewers && trip.viewers.length > 0),
  );
}

export function isSharedDestination(
  dest: DestinationAccessShape,
  activeHouseholdId: string | null | undefined,
): boolean {
  if (activeHouseholdId && dest.household && dest.household !== activeHouseholdId) {
    return true;
  }
  return Boolean(
    (dest.shared_editor_households && dest.shared_editor_households.length > 0) ||
      (dest.shared_viewer_households && dest.shared_viewer_households.length > 0) ||
      (dest.shared_editors && dest.shared_editors.length > 0) ||
      (dest.shared_viewers && dest.shared_viewers.length > 0),
  );
}

/**
 * Resolves origin or destination coordinates for a Transit leg, using explicit
 * coordinates on the leg first and falling back to the viewing user's Household
 * home coordinates only when `fallbackToHome` is requested and the leg lacks coordinates.
 */
export function resolveTransitEndpointCoords(
  endpoint: 'origin' | 'destination',
  transit: TransitHomeShape,
  household: Pick<Household, 'home_label' | 'home_latitude' | 'home_longitude'> | null | undefined,
  fallbackToHome = false,
): { label: string; latitude: number; longitude: number; fromHome: boolean } | null {
  const lat = endpoint === 'origin' ? transit.origin_lat : transit.destination_lat;
  const lng = endpoint === 'origin' ? transit.origin_lng : transit.destination_lng;
  const name = (endpoint === 'origin' ? transit.origin_name : transit.destination_name) ?? '';

  if (lat !== null && lng !== null) {
    return { label: name, latitude: lat, longitude: lng, fromHome: false };
  }

  if (
    fallbackToHome &&
    household &&
    household.home_latitude !== null &&
    household.home_longitude !== null
  ) {
    return {
      label: name || household.home_label || 'Home',
      latitude: household.home_latitude,
      longitude: household.home_longitude,
      fromHome: true,
    };
  }

  return null;
}
