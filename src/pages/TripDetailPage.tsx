import { A, useParams } from '@solidjs/router';
import { ArrowLeft, Calendar, RefreshCw } from 'lucide-solid';
import {
  Match,
  Show,
  Switch,
  createMemo,
  createResource,
  createSignal,
  onCleanup,
  onMount,
} from 'solid-js';
import { JournalTab } from '@/components/trips/JournalTab';
import { PackingTab } from '@/components/trips/PackingTab';
import { PlacesTab } from '@/components/trips/PlacesTab';
import { PunchListTab } from '@/components/trips/PunchListTab';
import { RegenerateTab } from '@/components/trips/RegenerateTab';
import { ReviewTab } from '@/components/trips/ReviewTab';
import type { TripEntry } from '@/engine';
import { fetchCatalogData, type HouseholdUser } from '@/lib/pb-catalog';
import {
  getProtectedFileToken,
  listJournalEntries,
  listTripPhotos,
} from '@/lib/pb-journal';
import { listDestinations, listSpots, listVisits } from '@/lib/pb-places';
import {
  addLateTripEntry,
  getTrip,
  listTripEntries,
  listTrips,
  subscribeToTripEntries,
  updateTripEntry,
} from '@/lib/pb-trips';
import { currentUser } from '@/lib/pocketbase';

type TripWorkspaceTab = 'places' | 'journal' | 'packing' | 'punch' | 'regenerate' | 'review';

async function fetchTripWorkspace(tripId: string) {
  const [
    trip,
    entries,
    catalogData,
    allTrips,
    destinations,
    spots,
    allVisits,
    journalEntries,
    tripPhotos,
    fileToken,
  ] = await Promise.all([
    getTrip(tripId),
    listTripEntries(tripId),
    fetchCatalogData(),
    listTrips(),
    listDestinations().catch(() => []),
    listSpots().catch(() => []),
    listVisits().catch(() => []),
    listJournalEntries(tripId).catch(() => []),
    listTripPhotos(tripId).catch(() => []),
    getProtectedFileToken().catch(() => ''),
  ]);
  return {
    trip,
    entries,
    ...catalogData,
    allTrips,
    destinations,
    spots,
    allVisits,
    journalEntries,
    tripPhotos,
    fileToken,
  };
}

export function TripDetailPage() {
  const params = useParams<{ id: string }>();
  const [activeTab, setActiveTab] = createSignal<TripWorkspaceTab>('places');
  const [actionError, setActionError] = createSignal<string | null>(null);

  const [data, { refetch, mutate }] = createResource(() => params.id, fetchTripWorkspace);

  onMount(() => {
    const unsub = subscribeToTripEntries(params.id, () => void refetch());
    onCleanup(unsub);
  });

  const usersById = createMemo(() => {
    const map = new Map<string, HouseholdUser>();
    for (const u of data()?.users ?? []) {
      map.set(u.id, u);
    }
    return map;
  });

  const tripMembers = createMemo(() => {
    const memberIds = new Set(data()?.trip.members ?? []);
    return (data()?.users ?? []).filter((u) => memberIds.has(u.id));
  });

  const setupName = createMemo(() => {
    const id = data()?.trip.setup;
    if (!id) return null;
    return data()?.snapshot.setups.find((s) => s.id === id)?.name ?? null;
  });

  const optimisticPatchEntry = async (
    entry: TripEntry,
    patch: Partial<Pick<TripEntry, 'state' | 'skip_reason' | 'qty' | 'assignee' | 'due'>>,
  ) => {
    setActionError(null);
    const prev = data();
    if (!prev) return;

    const myId = currentUser()?.id ?? entry.updated_by ?? null;
    mutate({
      ...prev,
      entries: prev.entries.map((e) =>
        e.id === entry.id ? { ...e, ...patch, updated_by: myId } : e,
      ),
    });

    try {
      await updateTripEntry(entry.id, patch);
    } catch (err) {
      // Roll back optimistic change on server write failure
      mutate(prev);
      setActionError(err instanceof Error ? err.message : 'Failed to update entry.');
    }
  };

  const handleToggleDone = (entry: TripEntry) => {
    const nextState = entry.state === 'done' ? 'pending' : 'done';
    void optimisticPatchEntry(entry, { state: nextState, skip_reason: '' });
  };

  const handleSkip = (entry: TripEntry, reason: string) => {
    void optimisticPatchEntry(entry, { state: 'skipped', skip_reason: reason });
  };

  const handleRestore = (entry: TripEntry) => {
    void optimisticPatchEntry(entry, { state: 'pending', skip_reason: '' });
  };

  const handleReassign = (entry: TripEntry, assigneeId: string | null) => {
    void optimisticPatchEntry(entry, { assignee: assigneeId });
  };

  const handleAddLatePack = async (payload: {
    item: string | null;
    name: string;
    qty: number;
    location_path: string[];
  }) => {
    setActionError(null);
    try {
      await addLateTripEntry({
        trip: params.id,
        item: payload.item,
        name: payload.name,
        kind: 'pack',
        qty: payload.qty,
        location_path: payload.location_path,
      });
      await refetch();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to add late item.');
    }
  };

  const handleAddLateTask = async (payload: {
    name: string;
    due: string | null;
    assignee: string | null;
  }) => {
    setActionError(null);
    try {
      await addLateTripEntry({
        trip: params.id,
        item: null,
        name: payload.name,
        kind: 'task',
        qty: 1,
        location_path: [],
        due: payload.due,
        assignee: payload.assignee,
      });
      await refetch();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to add late task.');
    }
  };

  return (
    <section>
      <div style={{ 'margin-bottom': '12px' }}>
        <A href="/trips" class="back-link">
          <ArrowLeft size={16} />
          All Trips
        </A>
      </div>

      <Show when={data.loading && !data()}>
        <div class="card empty-state">Loading trip workspace…</div>
      </Show>

      <Show when={data.error}>
        <div class="form-error" role="alert">
          Unable to load trip:{' '}
          {data.error instanceof Error ? data.error.message : String(data.error)}
        </div>
      </Show>

      <Show when={data()}>
        {(loaded) => (
          <>
            <header class="page-header">
              <div>
                <div class="list-row-title-line">
                  <h1 class="page-title">{loaded().trip.name}</h1>
                  <span class="badge" style={{ 'margin-bottom': 0 }}>
                    {loaded().trip.status}
                  </span>
                  <Show when={setupName()}>
                    {(sName) => <span class="pill pill-warm">Setup: {sName()}</span>}
                  </Show>
                </div>
                <p class="page-subtitle" style={{ display: 'flex', gap: '12px', 'align-items': 'center' }}>
                  <span class="trip-meta-item">
                    <Calendar size={14} aria-hidden="true" />
                    {loaded().trip.start
                      ? `${loaded().trip.start}${loaded().trip.end ? ` → ${loaded().trip.end}` : ''}`
                      : 'Dates TBD'}
                  </span>
                </p>
              </div>

              <button
                type="button"
                class="btn btn-sm"
                disabled={data.loading}
                onClick={() => void refetch()}
              >
                <RefreshCw size={15} />
                Sync
              </button>
            </header>

            <Show when={actionError()}>
              {(msg) => (
                <div class="form-error" role="alert" style={{ 'margin-bottom': '16px' }}>
                  {msg()}
                </div>
              )}
            </Show>

            <div class="tabs" role="tablist" aria-label="Trip workspace tabs">
              <button
                type="button"
                role="tab"
                class="tab-btn"
                aria-selected={activeTab() === 'places'}
                classList={{ active: activeTab() === 'places' }}
                onClick={() => setActiveTab('places')}
              >
                Places &amp; Visits
                <span class="tab-count">
                  {loaded().allVisits.filter((v) => v.trip === loaded().trip.id).length}
                </span>
              </button>
              <button
                type="button"
                role="tab"
                class="tab-btn"
                aria-selected={activeTab() === 'journal'}
                classList={{ active: activeTab() === 'journal' }}
                onClick={() => setActiveTab('journal')}
              >
                Journal
                <span class="tab-count">
                  {loaded().journalEntries.length + loaded().tripPhotos.length}
                </span>
              </button>
              <button
                type="button"
                role="tab"
                class="tab-btn"
                aria-selected={activeTab() === 'packing'}
                classList={{ active: activeTab() === 'packing' }}
                onClick={() => setActiveTab('packing')}
              >
                Packing List
                <span class="tab-count">
                  {loaded().entries.filter((e) => e.kind === 'pack').length}
                </span>
              </button>
              <button
                type="button"
                role="tab"
                class="tab-btn"
                aria-selected={activeTab() === 'punch'}
                classList={{ active: activeTab() === 'punch' }}
                onClick={() => setActiveTab('punch')}
              >
                Punch List
                <span class="tab-count">
                  {loaded().entries.filter((e) => e.kind === 'task').length}
                </span>
              </button>
              <button
                type="button"
                role="tab"
                class="tab-btn"
                aria-selected={activeTab() === 'regenerate'}
                classList={{ active: activeTab() === 'regenerate' }}
                onClick={() => setActiveTab('regenerate')}
              >
                {loaded().entries.length > 0
                  ? 'Order Form & Regenerate'
                  : 'Order Form & Generate'}
              </button>
              <button
                type="button"
                role="tab"
                class="tab-btn"
                aria-selected={activeTab() === 'review'}
                classList={{ active: activeTab() === 'review' }}
                onClick={() => setActiveTab('review')}
              >
                Review
                <span class="tab-count">
                  {loaded().entries.filter((e) => e.added_late || e.state === 'skipped').length}
                </span>
              </button>
            </div>

            <Switch>
              <Match when={activeTab() === 'packing'}>
                <PackingTab
                  entries={loaded().entries}
                  catalogItems={loaded().snapshot.items}
                  usersById={usersById()}
                  onToggleDone={handleToggleDone}
                  onSkip={handleSkip}
                  onRestore={handleRestore}
                  onAddLate={handleAddLatePack}
                  onOpenOrderForm={() => setActiveTab('regenerate')}
                />
              </Match>

              <Match when={activeTab() === 'punch'}>
                <PunchListTab
                  trip={loaded().trip}
                  entries={loaded().entries}
                  members={tripMembers()}
                  usersById={usersById()}
                  onToggleDone={handleToggleDone}
                  onSkip={handleSkip}
                  onRestore={handleRestore}
                  onReassign={handleReassign}
                  onAddLateTask={handleAddLateTask}
                />
              </Match>

              <Match when={activeTab() === 'places'}>
                <PlacesTab
                  trip={loaded().trip}
                  allTrips={loaded().allTrips}
                  destinations={loaded().destinations}
                  spots={loaded().spots}
                  allVisits={loaded().allVisits}
                  photos={loaded().tripPhotos}
                  fileToken={loaded().fileToken}
                  onRefresh={async () => {
                    await refetch();
                  }}
                />
              </Match>

              <Match when={activeTab() === 'journal'}>
                <JournalTab
                  trip={loaded().trip}
                  visits={loaded().allVisits.filter((v) => v.trip === loaded().trip.id)}
                  spots={loaded().spots}
                  journalEntries={loaded().journalEntries}
                  photos={loaded().tripPhotos}
                  fileToken={loaded().fileToken}
                  usersById={usersById()}
                  onRefresh={async () => {
                    await refetch();
                  }}
                />
              </Match>

              <Match when={activeTab() === 'regenerate'}>
                <RegenerateTab
                  trip={loaded().trip}
                  entries={loaded().entries}
                  catalog={loaded().snapshot}
                  users={loaded().users}
                  onApplied={async () => {
                    await refetch();
                    setActiveTab('packing');
                  }}
                />
              </Match>

              <Match when={activeTab() === 'review'}>
                <ReviewTab
                  trip={loaded().trip}
                  entries={loaded().entries}
                  catalog={loaded().snapshot}
                  onCompleted={async () => {
                    await refetch();
                  }}
                />
              </Match>
            </Switch>
          </>
        )}
      </Show>
    </section>
  );
}
