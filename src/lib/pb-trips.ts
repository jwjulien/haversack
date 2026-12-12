import type { RecordModel } from 'pocketbase';
import type {
  AnswersMap,
  GeneratedEntry,
  ItemKind,
  RegenerateDiff,
  TripEntry,
  TripEntryState,
  TripExchangeRates,
  TripStatus,
} from '@/engine';
import { DEFAULT_HOME_CURRENCY } from '@/engine';
import { pb } from './pocketbase';

export interface TripRecord {
  id: string;
  name: string;
  start: string | null;
  end: string | null;
  destinations: string[];
  members: string[];
  answers: AnswersMap;
  setup: string | null;
  status: TripStatus;
  home_currency: string;
  exchange_rates: TripExchangeRates;
  notes: string;
}

export interface CreateTripPayload {
  name: string;
  start: string | null;
  end: string | null;
  destinations?: string[];
  members: string[];
  answers: AnswersMap;
  setup: string | null;
  status: TripStatus;
  home_currency?: string;
  exchange_rates?: TripExchangeRates;
  notes?: string;
}

export interface AddLateEntryPayload {
  trip: string;
  item: string | null;
  name: string;
  kind: ItemKind;
  qty: number;
  location_path: string[];
  assignee?: string | null;
  due?: string | null;
}

function mapTrip(rec: RecordModel): TripRecord {
  return {
    id: rec.id,
    name: String(rec.name ?? ''),
    start: typeof rec.start === 'string' && rec.start ? rec.start : null,
    end: typeof rec.end === 'string' && rec.end ? rec.end : null,
    destinations: Array.isArray(rec.destinations) ? rec.destinations.map(String) : [],
    members: Array.isArray(rec.members) ? rec.members.map(String) : [],
    answers:
      rec.answers && typeof rec.answers === 'object' ? (rec.answers as AnswersMap) : {},
    setup: typeof rec.setup === 'string' && rec.setup ? rec.setup : null,
    status: (['idea', 'planning', 'active', 'done'].includes(String(rec.status))
      ? rec.status
      : 'planning') as TripStatus,
    home_currency:
      typeof rec.home_currency === 'string' && rec.home_currency.trim()
        ? rec.home_currency.trim().toUpperCase()
        : DEFAULT_HOME_CURRENCY,
    exchange_rates: parseExchangeRates(rec.exchange_rates),
    notes: typeof rec.notes === 'string' ? rec.notes : '',
  };
}

function parseExchangeRates(raw: unknown): TripExchangeRates {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const result: TripExchangeRates = {};
  for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
    const code = key.trim().toUpperCase();
    const num = typeof val === 'number' ? val : Number(val);
    if (code && Number.isFinite(num) && num > 0) {
      result[code] = num;
    }
  }
  return result;
}

function mapTripEntry(rec: RecordModel): TripEntry {
  return {
    id: rec.id,
    trip: String(rec.trip ?? ''),
    item: typeof rec.item === 'string' && rec.item ? rec.item : null,
    name: String(rec.name ?? ''),
    kind: (rec.kind === 'task' ? 'task' : 'pack') as ItemKind,
    qty: typeof rec.qty === 'number' && rec.qty >= 1 ? rec.qty : 1,
    location_path: Array.isArray(rec.location_path) ? rec.location_path.map(String) : [],
    sources: Array.isArray(rec.sources) ? rec.sources.map(String) : [],
    state: (['pending', 'done', 'skipped'].includes(String(rec.state))
      ? rec.state
      : 'pending') as TripEntryState,
    added_late: Boolean(rec.added_late),
    skip_reason: typeof rec.skip_reason === 'string' ? rec.skip_reason : '',
    assignee: typeof rec.assignee === 'string' && rec.assignee ? rec.assignee : null,
    due: typeof rec.due === 'string' && rec.due ? rec.due : null,
    updated_by: typeof rec.updated_by === 'string' && rec.updated_by ? rec.updated_by : null,
  };
}

export async function listTrips(): Promise<TripRecord[]> {
  const recs = await pb.collection('trips').getFullList({ sort: '-start,-created' });
  return recs.map(mapTrip);
}

export async function getTrip(tripId: string): Promise<TripRecord> {
  const rec = await pb.collection('trips').getOne(tripId);
  return mapTrip(rec);
}

export async function listTripEntries(tripId: string): Promise<TripEntry[]> {
  const recs = await pb.collection('trip_entries').getFullList({
    filter: `trip = "${tripId}"`,
    sort: 'name',
  });
  return recs.map(mapTripEntry);
}

export async function createTripWithEntries(
  payload: CreateTripPayload,
  generatedEntries: GeneratedEntry[],
): Promise<TripRecord> {
  const tripRec = await pb.collection('trips').create({
    name: payload.name.trim(),
    start: payload.start ?? '',
    end: payload.end ?? '',
    destinations: payload.destinations ?? [],
    members: payload.members,
    answers: payload.answers,
    setup: payload.setup ?? '',
    status: payload.status,
    home_currency: payload.home_currency?.trim().toUpperCase() || DEFAULT_HOME_CURRENCY,
    exchange_rates: payload.exchange_rates ?? {},
    notes: payload.notes?.trim() ?? '',
  });

  for (const entry of generatedEntries) {
    await pb.collection('trip_entries').create({
      trip: tripRec.id,
      item: entry.item,
      name: entry.name,
      kind: entry.kind,
      qty: entry.qty,
      location_path: entry.location_path,
      sources: entry.sources,
      state: 'pending',
      added_late: false,
      skip_reason: '',
      assignee: entry.assignee ?? '',
      due: entry.due ?? '',
    });
  }

  return mapTrip(tripRec);
}

export async function updateTrip(
  tripId: string,
  patch: Partial<CreateTripPayload>,
): Promise<TripRecord> {
  const body: Record<string, unknown> = {};
  if (patch.name !== undefined) body.name = patch.name.trim();
  if (patch.start !== undefined) body.start = patch.start ?? '';
  if (patch.end !== undefined) body.end = patch.end ?? '';
  if (patch.destinations !== undefined) body.destinations = patch.destinations;
  if (patch.members !== undefined) body.members = patch.members;
  if (patch.answers !== undefined) body.answers = patch.answers;
  if (patch.setup !== undefined) body.setup = patch.setup ?? '';
  if (patch.status !== undefined) body.status = patch.status;
  if (patch.home_currency !== undefined) {
    body.home_currency = patch.home_currency.trim().toUpperCase() || DEFAULT_HOME_CURRENCY;
  }
  if (patch.exchange_rates !== undefined) body.exchange_rates = patch.exchange_rates;
  if (patch.notes !== undefined) body.notes = patch.notes;

  const rec = await pb.collection('trips').update(tripId, body);
  return mapTrip(rec);
}

export async function deleteTrip(tripId: string): Promise<void> {
  await pb.collection('trips').delete(tripId);
}

export async function addLateTripEntry(payload: AddLateEntryPayload): Promise<TripEntry> {
  const rec = await pb.collection('trip_entries').create({
    trip: payload.trip,
    item: payload.item ?? '',
    name: payload.name.trim(),
    kind: payload.kind,
    qty: Math.max(1, Math.trunc(payload.qty) || 1),
    location_path: payload.location_path,
    sources: ['Added late'],
    state: 'pending',
    added_late: true,
    skip_reason: '',
    assignee: payload.assignee ?? '',
    due: payload.due ?? '',
  });
  return mapTripEntry(rec);
}

export async function updateTripEntry(
  entryId: string,
  patch: Partial<Pick<TripEntry, 'state' | 'skip_reason' | 'qty' | 'assignee' | 'due'>>,
): Promise<TripEntry> {
  const body: Record<string, unknown> = {};
  if (patch.state !== undefined) body.state = patch.state;
  if (patch.skip_reason !== undefined) body.skip_reason = patch.skip_reason;
  if (patch.qty !== undefined) body.qty = Math.max(1, Math.trunc(patch.qty) || 1);
  if (patch.assignee !== undefined) body.assignee = patch.assignee ?? '';
  if (patch.due !== undefined) body.due = patch.due ?? '';

  const rec = await pb.collection('trip_entries').update(entryId, body);
  return mapTripEntry(rec);
}

export async function deleteTripEntry(entryId: string): Promise<void> {
  await pb.collection('trip_entries').delete(entryId);
}

export async function applyRegenerateDiff(
  tripId: string,
  diff: RegenerateDiff,
): Promise<void> {
  for (const entry of diff.toAdd) {
    await pb.collection('trip_entries').create({
      trip: tripId,
      item: entry.item,
      name: entry.name,
      kind: entry.kind,
      qty: entry.qty,
      location_path: entry.location_path,
      sources: entry.sources,
      state: 'pending',
      added_late: false,
      skip_reason: '',
      assignee: entry.assignee ?? '',
      due: entry.due ?? '',
    });
  }

  for (const { existing, next } of diff.toUpdate) {
    await pb.collection('trip_entries').update(existing.id, {
      name: next.name,
      qty: next.qty,
      location_path: next.location_path,
      sources: next.sources,
      assignee: next.assignee ?? '',
      due: next.due ?? '',
    });
  }

  for (const entry of diff.toRemove) {
    await pb.collection('trip_entries').delete(entry.id);
  }
}

export function subscribeToTrips(onChange: () => void): () => void {
  let disposed = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let unsub: (() => Promise<void>) | null = null;

  const schedule = () => {
    if (disposed) return;
    if (timer !== null) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      if (!disposed) onChange();
    }, 150);
  };

  void pb
    .collection('trips')
    .subscribe('*', () => schedule())
    .then((fn) => {
      if (disposed) void fn();
      else unsub = fn;
    })
    .catch((err) => console.warn('Trips realtime subscribe failed:', err));

  const onOnline = () => schedule();
  window.addEventListener('online', onOnline);

  return () => {
    disposed = true;
    window.removeEventListener('online', onOnline);
    if (timer !== null) clearTimeout(timer);
    if (unsub) void unsub().catch(() => {});
  };
}

export function subscribeToTripEntries(tripId: string, onChange: () => void): () => void {
  let disposed = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const unsubs: Array<() => Promise<void>> = [];

  const schedule = () => {
    if (disposed) return;
    if (timer !== null) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      if (!disposed) onChange();
    }, 120);
  };

  void pb
    .collection('trip_entries')
    .subscribe('*', (event) => {
      if (event.record?.trip === tripId) {
        schedule();
      }
    })
    .then((fn) => {
      if (disposed) void fn();
      else unsubs.push(fn);
    })
    .catch((err) => console.warn('Trip entries realtime subscribe failed:', err));

  void pb
    .collection('trips')
    .subscribe(tripId, () => schedule())
    .then((fn) => {
      if (disposed) void fn();
      else unsubs.push(fn);
    })
    .catch((err) => console.warn('Trip realtime subscribe failed:', err));

  void pb
    .collection('visits')
    .subscribe('*', (event) => {
      if (event.record?.trip === tripId) {
        schedule();
      }
    })
    .then((fn) => {
      if (disposed) void fn();
      else unsubs.push(fn);
    })
    .catch((err) => console.warn('Visits realtime subscribe failed:', err));

  for (const colName of [
    'journal_entries',
    'trip_photos',
    'budget_categories',
    'expenses',
    'lodgings',
    'transits',
    'trip_documents',
  ] as const) {
    void pb
      .collection(colName)
      .subscribe('*', (event) => {
        if (event.record?.trip === tripId) {
          schedule();
        }
      })
      .then((fn) => {
        if (disposed) void fn();
        else unsubs.push(fn);
      })
      .catch(() => {
        // Ignore if migration hasn't been applied yet
      });
  }

  const onOnline = () => schedule();
  window.addEventListener('online', onOnline);

  return () => {
    disposed = true;
    window.removeEventListener('online', onOnline);
    if (timer !== null) clearTimeout(timer);
    for (const fn of unsubs) {
      void fn().catch(() => {});
    }
  };
}
