import type { RecordModel } from 'pocketbase';
import { createSignal } from 'solid-js';
import {
  validateCoordinates,
  type Household,
  type SharingDirectory,
} from '@/engine';
import { currentUser, isAuthenticated, pb } from './pocketbase';

const ACTIVE_HH_STORAGE_KEY = 'haversack_active_household_id';

const [householdsSignal, setHouseholdsSignal] = createSignal<Household[]>([]);
const [activeHouseholdIdSignal, setActiveHouseholdIdSignal] = createSignal<string | null>(
  typeof window !== 'undefined' ? window.localStorage.getItem(ACTIVE_HH_STORAGE_KEY) : null,
);
const [householdsReadySignal, setHouseholdsReadySignal] = createSignal(false);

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

function mapHousehold(rec: RecordModel): Household {
  const coords = mapCoordPair(rec.home_latitude, rec.home_longitude);
  return {
    id: rec.id,
    name: String(rec.name ?? 'Household'),
    members: Array.isArray(rec.members) ? rec.members.map(String) : [],
    created_by: typeof rec.created_by === 'string' && rec.created_by ? rec.created_by : null,
    home_label: typeof rec.home_label === 'string' ? rec.home_label : '',
    home_latitude: coords.latitude,
    home_longitude: coords.longitude,
  };
}

export function myHouseholds(): Household[] {
  return householdsSignal();
}

export function myHouseholdIds(): string[] {
  return householdsSignal().map((h) => h.id);
}

export function householdsReady(): boolean {
  return householdsReadySignal();
}

export function activeHouseholdId(): string | null {
  const list = householdsSignal();
  const selected = activeHouseholdIdSignal();
  if (selected && list.some((h) => h.id === selected)) {
    return selected;
  }
  return list[0]?.id ?? null;
}

export function activeHousehold(): Household | null {
  const id = activeHouseholdId();
  if (!id) return null;
  return householdsSignal().find((h) => h.id === id) ?? null;
}

export function setActiveHouseholdId(id: string | null): void {
  setActiveHouseholdIdSignal(id);
  if (typeof window !== 'undefined') {
    if (id) {
      window.localStorage.setItem(ACTIVE_HH_STORAGE_KEY, id);
    } else {
      window.localStorage.removeItem(ACTIVE_HH_STORAGE_KEY);
    }
  }
}

export function requireActiveHouseholdId(): string {
  const id = activeHouseholdId();
  if (!id) {
    throw new Error('No active Household selected. Create or join a Household in Settings first.');
  }
  return id;
}

let inflightLoad: Promise<Household[]> | null = null;

export async function loadMyHouseholds(): Promise<Household[]> {
  if (!isAuthenticated()) {
    setHouseholdsSignal([]);
    setHouseholdsReadySignal(true);
    return [];
  }
  if (inflightLoad) {
    return inflightLoad;
  }
  inflightLoad = (async () => {
    try {
      const recs = await pb.collection('households').getFullList({
        sort: 'created',
        requestKey: null,
      });
      const mapped = recs.map(mapHousehold);
      setHouseholdsSignal(mapped);

      const cur = activeHouseholdIdSignal();
      if (!cur || !mapped.some((h) => h.id === cur)) {
        setActiveHouseholdId(mapped[0]?.id ?? null);
      }
      setHouseholdsReadySignal(true);
      return mapped;
    } catch (err) {
      // Offline or pre-migration fallback: keep whatever was already loaded
      setHouseholdsReadySignal(true);
      throw err;
    } finally {
      inflightLoad = null;
    }
  })();
  return inflightLoad;
}

export async function createHousehold(input: {
  name: string;
  members?: string[];
  home_label?: string;
  home_latitude?: number | null;
  home_longitude?: number | null;
}): Promise<Household> {
  const name = input.name.trim();
  if (!name) throw new Error('Household name is required.');
  const lat = input.home_latitude ?? null;
  const lng = input.home_longitude ?? null;
  const coordErr = validateCoordinates(lat, lng);
  if (coordErr) throw new Error(coordErr);

  const me = currentUser()?.id;
  const memberSet = new Set(input.members ?? []);
  if (me) memberSet.add(me);

  const rec = await pb.collection('households').create(
    {
      name,
      members: Array.from(memberSet),
      created_by: me ?? '',
      home_label: input.home_label?.trim() ?? '',
      home_latitude: lat,
      home_longitude: lng,
    },
    { requestKey: null },
  );
  const created = mapHousehold(rec);
  const next = [...householdsSignal(), created];
  setHouseholdsSignal(next);
  setActiveHouseholdId(created.id);
  return created;
}

export async function updateHousehold(
  id: string,
  patch: Partial<{
    name: string;
    members: string[];
    home_label: string;
    home_latitude: number | null;
    home_longitude: number | null;
  }>,
): Promise<Household> {
  if (patch.home_latitude !== undefined || patch.home_longitude !== undefined) {
    const coordErr = validateCoordinates(patch.home_latitude ?? null, patch.home_longitude ?? null);
    if (coordErr) throw new Error(coordErr);
  }

  const body: Record<string, unknown> = {};
  if (patch.name !== undefined) {
    const trimmed = patch.name.trim();
    if (!trimmed) throw new Error('Household name cannot be empty.');
    body.name = trimmed;
  }
  if (patch.members !== undefined) {
    const me = currentUser()?.id;
    const set = new Set(patch.members);
    if (me) set.add(me);
    body.members = Array.from(set);
  }
  if (patch.home_label !== undefined) body.home_label = patch.home_label.trim();
  if (patch.home_latitude !== undefined) body.home_latitude = patch.home_latitude ?? null;
  if (patch.home_longitude !== undefined) body.home_longitude = patch.home_longitude ?? null;

  const rec = await pb.collection('households').update(id, body, { requestKey: null });
  const updated = mapHousehold(rec);
  setHouseholdsSignal((prev) => prev.map((h) => (h.id === id ? updated : h)));
  return updated;
}

export async function fetchSharingDirectory(): Promise<SharingDirectory> {
  try {
    const data = await pb.send('/api/haversack/sharing/directory', {
      method: 'GET',
      requestKey: null,
    });
    const users = Array.isArray(data?.users)
      ? data.users.map((u: Record<string, unknown>) => ({
          id: String(u.id ?? ''),
          name: String(u.name ?? u.email ?? u.id ?? ''),
          email: String(u.email ?? ''),
        }))
      : [];
    const households = Array.isArray(data?.households)
      ? data.households.map((h: Record<string, unknown>) => ({
          id: String(h.id ?? ''),
          name: String(h.name ?? 'Household'),
          member_ids: Array.isArray(h.member_ids) ? h.member_ids.map(String) : [],
        }))
      : [];
    return { users, households };
  } catch {
    // Graceful fallback if directory route isn't available yet
    const users = await pb
      .collection('users')
      .getFullList({ sort: 'name,email', requestKey: null })
      .catch(() => [] as RecordModel[]);
    return {
      users: users.map((u) => ({
        id: u.id,
        name: typeof u.name === 'string' && u.name.trim() ? u.name : String(u.email ?? u.id),
        email: String(u.email ?? ''),
      })),
      households: householdsSignal().map((h) => ({
        id: h.id,
        name: h.name,
        member_ids: h.members,
      })),
    };
  }
}

pb.authStore.onChange(() => {
  if (!pb.authStore.isValid) {
    setHouseholdsSignal([]);
    setHouseholdsReadySignal(false);
  }
});
