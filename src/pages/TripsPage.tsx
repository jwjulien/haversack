import { A, useNavigate } from '@solidjs/router';
import { Calendar, CheckCircle2, ChevronRight, Copy, Plus, RefreshCw, Search, Sparkles, Users } from 'lucide-solid';
import { For, Show, createMemo, createResource, createSignal, onCleanup, onMount } from 'solid-js';
import { TimeAgoBadge } from '@/components/TimeAgoBadge';
import { ChangeSetReviewDrawer } from '@/components/changes/ChangeSetReviewDrawer';
import { ActiveTripHeroCard } from '@/components/trips/ActiveTripHeroCard';
import { CloneTripModal } from '@/components/trips/CloneTripModal';
import { DestinationPicker } from '@/components/trips/DestinationPicker';
import { DocumentIntakeModal } from '@/components/trips/DocumentIntakeModal';
import type { GenerationCatalog, TripStatus } from '@/engine';
import { focusField } from '@/lib/focus';
import { createOnlineStatus } from '@/lib/network';
import { getAiSettings } from '@/lib/pb-ai';
import type { ChangeSetRecord } from '@/lib/pb-change-sets';
import {
  isTripSavedOffline,
  listOfflinePlacesData,
  listOfflineTripRecords,
} from '@/lib/offline-packs';
import { fetchCatalogData } from '@/lib/pb-catalog';
import { createVisit, listDestinations } from '@/lib/pb-places';
import {
  createTripWithEntries,
  listTrips,
  subscribeToTrips,
  type TripRecord,
} from '@/lib/pb-trips';
import { currentUser } from '@/lib/pocketbase';
import {
  createFormDirtyTracker,
  guardNavigation,
  registerUnsavedForm,
} from '@/lib/unsaved-guard';

const EMPTY_CATALOG_SNAPSHOT = {
  items: [],
  locations: [],
  setups: [],
  item_locations: [],
  questions: [],
  rules: [],
  modules: [],
};

async function fetchTripsAndCatalog() {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    const [trips, places] = await Promise.all([listOfflineTripRecords(), listOfflinePlacesData()]);
    return {
      trips,
      snapshot: EMPTY_CATALOG_SNAPSHOT,
      users: [],
      destinations: places.destinations,
    };
  }
  try {
    const [trips, catalogData, destinations] = await Promise.all([
      listTrips(),
      fetchCatalogData(),
      listDestinations().catch(() => []),
    ]);
    return { trips, ...catalogData, destinations };
  } catch (err) {
    const offlineTrips = await listOfflineTripRecords().catch(() => []);
    if (offlineTrips.length > 0) {
      const places = await listOfflinePlacesData().catch(() => ({ destinations: [] }));
      return {
        trips: offlineTrips,
        snapshot: EMPTY_CATALOG_SNAPSHOT,
        users: [],
        destinations: places.destinations,
      };
    }
    throw err;
  }
}

export function TripsPage() {
  const navigate = useNavigate();
  const isOnline = createOnlineStatus();
  const [data, { refetch }] = createResource(fetchTripsAndCatalog);
  const [aiConfigured, setAiConfigured] = createSignal(false);
  const [intakeOpen, setIntakeOpen] = createSignal(false);
  const [cloneTripId, setCloneTripId] = createSignal<string | null>(null);
  const [reviewDrawerState, setReviewDrawerState] = createSignal<{
    changeSet: ChangeSetRecord;
    catalog: GenerationCatalog;
  } | null>(null);

  onMount(() => {
    const unsub = subscribeToTrips(() => void refetch());
    void getAiSettings()
      .then((s) => setAiConfigured(s.configured))
      .catch(() => setAiConfigured(false));
    onCleanup(unsub);
  });

  const [statusFilter, setStatusFilter] = createSignal<'upcoming' | 'idea' | 'done' | 'all'>('all');
  const [tripSearch, setTripSearch] = createSignal('');
  const [showNewForm, setShowNewForm] = createSignal(false);
  const [name, setName] = createSignal('');
  const [status, setStatus] = createSignal<TripStatus>('planning');
  const [start, setStart] = createSignal('');
  const [end, setEnd] = createSignal('');
  const [selectedDestinations, setSelectedDestinations] = createSignal<string[]>([]);
  const [members, setMembers] = createSignal<string[]>([]);
  const [notes, setNotes] = createSignal('');
  const [error, setError] = createSignal<string | null>(null);
  const [busy, setBusy] = createSignal(false);
  let nameInput: HTMLInputElement | undefined;

  const newTripDirty = createFormDirtyTracker(() => ({
    name: name(),
    status: status(),
    start: start(),
    end: end(),
    destinations: selectedDestinations(),
    members: members(),
    notes: notes(),
  }));

  const closeNewTrip = () => {
    setShowNewForm(false);
    newTripDirty.clearBaseline();
  };

  const openNewTrip = () => {
    guardNavigation(() => {
      const me = currentUser()?.id;
      setName('');
      setStatus('planning');
      setStart('');
      setEnd('');
      setSelectedDestinations([]);
      setMembers(me ? [me] : []);
      setNotes('');
      setError(null);
      setShowNewForm(true);
      newTripDirty.captureBaseline();
      focusField(nameInput);
    });
  };

  const addDestinationId = (destId: string) => {
    setSelectedDestinations((prev) => (prev.includes(destId) ? prev : [...prev, destId]));
  };

  const removeDestinationId = (destId: string) => {
    setSelectedDestinations((prev) => prev.filter((id) => id !== destId));
  };

  const toggleMember = (userId: string) => {
    const me = currentUser()?.id;
    setMembers((prev) => {
      if (prev.includes(userId)) {
        if (userId === me) return prev; // creator must remain a member
        return prev.filter((id) => id !== userId);
      }
      return [...prev, userId];
    });
  };

  const saveNewTrip = async (): Promise<boolean> => {
    setError(null);

    if (!name().trim()) {
      setError('Trip name is required.');
      return false;
    }
    if (start() && end() && end() < start()) {
      setError('Return date must be on or after departure date.');
      return false;
    }

    const me = currentUser()?.id;
    const memberIds = members().length > 0 ? members() : me ? [me] : [];
    if (memberIds.length === 0) {
      setError('At least one trip member is required.');
      return false;
    }

    setBusy(true);
    try {
      const created = await createTripWithEntries(
        {
          name: name().trim(),
          start: start() || null,
          end: end() || null,
          members: memberIds,
          answers: {},
          setup: null,
          status: status(),
          notes: notes().trim(),
        },
        [],
      );
      const initialPlaces = selectedDestinations();
      for (let i = 0; i < initialPlaces.length; i++) {
        await createVisit({
          trip: created.id,
          destination: initialPlaces[i],
          status: 'planned',
          date: null,
          time: null,
          sort_order: i + 1,
          verdict: null,
          notes: '',
        });
      }
      closeNewTrip();
      navigate(`/trips/${created.id}`);
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create trip.');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const handleCreateTrip = async (e: SubmitEvent) => {
    e.preventDefault();
    await saveNewTrip();
  };

  registerUnsavedForm({
    label: () => 'New Trip',
    isDirty: () => showNewForm() && newTripDirty.isDirty(),
    save: saveNewTrip,
    discard: closeNewTrip,
  });

  const setupNameFor = (setupId: string | null) => {
    if (!setupId) return null;
    return data()?.snapshot.setups.find((s) => s.id === setupId)?.name ?? null;
  };

  const filteredTrips = createMemo(() => {
    const trips = data()?.trips ?? [];
    const f = statusFilter();
    const q = tripSearch().trim().toLowerCase();
    return trips.filter((t) => {
      if (f === 'upcoming' && t.status !== 'planning' && t.status !== 'active') return false;
      if (f !== 'all' && f !== 'upcoming' && t.status !== f) return false;
      if (q && !t.name.toLowerCase().includes(q) && !t.notes.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  });

  const groupedTrips = createMemo(() => {
    const groups = new Map<string, TripRecord[]>();
    for (const trip of filteredTrips()) {
      const yearMatch = /^(\d{4})/.exec(trip.start ?? '');
      const label = yearMatch ? yearMatch[1] : 'Undated / Ideas';
      const arr = groups.get(label) ?? [];
      arr.push(trip);
      groups.set(label, arr);
    }
    return Array.from(groups.entries()).map(([label, trips]) => ({ label, trips }));
  });

  return (
    <section>
      <header class="page-header">
        <div>
          <h1 class="page-title">Trips</h1>
          <p class="page-subtitle">
            Create trips anytime—even as ideas—then generate or reconcile packing and punch lists
            whenever your Order Form and rules are ready.
          </p>
        </div>
        <div class="header-actions">
          <Show when={aiConfigured() && isOnline()}>
            <button
              type="button"
              class="btn btn-sm"
              onClick={() => setIntakeOpen(true)}
            >
              <Sparkles size={15} />
              Import Travel Doc (AI)
            </button>
          </Show>
          <button
            type="button"
            class="btn btn-sm"
            disabled={data.loading}
            onClick={() => void refetch()}
          >
            <RefreshCw size={15} />
            Refresh
          </button>
          <button type="button" class="btn btn-primary btn-sm" onClick={openNewTrip}>
            <Plus size={16} />
            New Trip
          </button>
        </div>
      </header>

      <Show when={error()}>
        {(msg) => (
          <div class="form-error" role="alert" style={{ 'margin-bottom': '16px' }}>
            {msg()}
          </div>
        )}
      </Show>

      <Show when={data.error}>
        <div class="form-error" role="alert" style={{ 'margin-bottom': '16px' }}>
          Unable to load trips:{' '}
          {data.error instanceof Error ? data.error.message : String(data.error)}
        </div>
      </Show>

      <Show when={showNewForm() && data()}>
        {(loaded) => (
          <form
            class="card editor-card"
            style={{ 'margin-bottom': '20px' }}
            onSubmit={handleCreateTrip}
          >
            <div>
              <h2 class="card-title" style={{ margin: 0 }}>
                New Trip
              </h2>
              <p class="card-body" style={{ 'margin-top': '4px' }}>
                Start with the basics—you can fill out the Order Form and generate lists inside the
                trip workspace whenever you&apos;re ready.
              </p>
            </div>

            <div class="editor-grid">
              <div class="field">
                <label for="trip-name">Trip Name</label>
                <input
                  ref={(el) => {
                    nameInput = el;
                    focusField(el);
                  }}
                  id="trip-name"
                  type="text"
                  required
                  placeholder="e.g. 2026 Burt Lake Camping"
                  value={name()}
                  onInput={(e) => setName(e.currentTarget.value)}
                />
              </div>

              <div class="field">
                <label for="trip-status">Status</label>
                <select
                  id="trip-status"
                  class="select-input"
                  value={status()}
                  onChange={(e) => setStatus(e.currentTarget.value as TripStatus)}
                >
                  <option value="planning">Planning</option>
                  <option value="idea">Idea (no committed dates)</option>
                  <option value="active">Active</option>
                  <option value="done">Done</option>
                </select>
              </div>

              <div class="field">
                <label for="trip-start">Departure Date (optional)</label>
                <input
                  id="trip-start"
                  type="date"
                  value={start()}
                  onInput={(e) => setStart(e.currentTarget.value)}
                />
              </div>

              <div class="field">
                <label for="trip-end">Return Date (optional)</label>
                <input
                  id="trip-end"
                  type="date"
                  value={end()}
                  onInput={(e) => setEnd(e.currentTarget.value)}
                />
              </div>
            </div>

            <Show when={loaded().destinations.length > 0}>
              <div class="editor-section">
                <div class="section-label">Destinations (optional)</div>
                <DestinationPicker
                  allDestinations={loaded().destinations}
                  selectedIds={selectedDestinations()}
                  disabled={busy()}
                  onAdd={addDestinationId}
                  onRemove={removeDestinationId}
                />
              </div>
            </Show>

            <div class="editor-section">
              <div class="section-label">Trip Members</div>
              <div class="chip-list">
                <For each={loaded().users}>
                  {(u) => (
                    <button
                      type="button"
                      class="chip"
                      classList={{ active: members().includes(u.id) }}
                      onClick={() => toggleMember(u.id)}
                    >
                      {u.name}
                    </button>
                  )}
                </For>
              </div>
            </div>

            <div class="field">
              <label for="trip-notes">Notes (optional)</label>
              <textarea
                id="trip-notes"
                class="textarea-input"
                rows={2}
                placeholder="Initial ideas, destination notes, or logistics…"
                value={notes()}
                onInput={(e) => setNotes(e.currentTarget.value)}
              />
            </div>

            <div class="editor-actions">
              <button type="button" class="btn btn-sm" onClick={() => setShowNewForm(false)}>
                Cancel
              </button>
              <button type="submit" class="btn btn-primary btn-sm" disabled={busy()}>
                {busy() ? 'Creating…' : 'Create Trip'}
              </button>
            </div>
          </form>
        )}
      </Show>

      <Show when={data.loading && !data()}>
        <div class="card empty-state">Loading trips…</div>
      </Show>

      <Show when={data()}>
        {(loaded) => (
          <Show
            when={loaded().trips.length > 0}
            fallback={
              <div class="card empty-state">
                No trips yet. Click <strong>New Trip</strong> to get started.
              </div>
            }
          >
            <ActiveTripHeroCard
              trips={loaded().trips}
              destinations={loaded().destinations}
            />

            <div class="toolbar" style={{ 'margin-bottom': '16px' }}>
              <div class="search-wrap">
                <Search size={15} aria-hidden="true" />
                <input
                  type="search"
                  class="search-input"
                  placeholder={`Search ${loaded().trips.length} trips…`}
                  value={tripSearch()}
                  onInput={(e) => setTripSearch(e.currentTarget.value)}
                />
              </div>
              <div class="filter-group" role="group" aria-label="Filter trips by status">
                <button
                  type="button"
                  class="chip"
                  classList={{ active: statusFilter() === 'all' }}
                  onClick={() => setStatusFilter('all')}
                >
                  All ({loaded().trips.length})
                </button>
                <button
                  type="button"
                  class="chip"
                  classList={{ active: statusFilter() === 'upcoming' }}
                  onClick={() => setStatusFilter('upcoming')}
                >
                  Planning &amp; Active (
                  {loaded().trips.filter((t) => t.status === 'planning' || t.status === 'active').length}
                  )
                </button>
                <button
                  type="button"
                  class="chip"
                  classList={{ active: statusFilter() === 'idea' }}
                  onClick={() => setStatusFilter('idea')}
                >
                  Ideas ({loaded().trips.filter((t) => t.status === 'idea').length})
                </button>
                <button
                  type="button"
                  class="chip"
                  classList={{ active: statusFilter() === 'done' }}
                  onClick={() => setStatusFilter('done')}
                >
                  Past / Done ({loaded().trips.filter((t) => t.status === 'done').length})
                </button>
              </div>
            </div>

            <Show
              when={filteredTrips().length > 0}
              fallback={<div class="card empty-state">No trips match your current filter.</div>}
            >
              <div class="trip-year-stack">
                <For each={groupedTrips()}>
                  {(group) => (
                    <section class="trip-year-group">
                      <div class="section-label">
                        {group.label} ({group.trips.length})
                      </div>
                      <div class="list-stack">
                        <For each={group.trips}>
                          {(trip) => (
                            <A href={`/trips/${trip.id}`} class="list-row selectable-row">
                              <div class="list-row-main">
                                <div class="list-row-title-line">
                                  <span class="list-row-title">{trip.name}</span>
                                  <span
                                    class="pill"
                                    classList={{
                                      'pill-accent':
                                        trip.status === 'planning' || trip.status === 'active',
                                      'pill-warm': trip.status === 'idea',
                                    }}
                                  >
                                    {trip.status}
                                  </span>
                                  <Show when={setupNameFor(trip.setup)}>
                                    {(sName) => <span class="pill pill-warm">Setup: {sName()}</span>}
                                  </Show>
                                  <Show when={isTripSavedOffline(trip.id)}>
                                    <span class="pill pill-offline" title="Saved for offline use">
                                      <CheckCircle2 size={11} aria-hidden="true" />
                                      Offline
                                    </span>
                                  </Show>
                                </div>
                                <div class="list-row-sub trip-row-meta">
                                  <span class="trip-meta-item">
                                    <Calendar size={13} aria-hidden="true" />
                                    {trip.start
                                      ? `${trip.start}${trip.end ? ` → ${trip.end}` : ''}`
                                      : 'Dates TBD'}
                                  </span>
                                  <TimeAgoBadge date={trip.start} endDate={trip.end} />
                                  <span class="trip-meta-item">
                                    <Users size={13} aria-hidden="true" />
                                    {trip.members.length} member{trip.members.length === 1 ? '' : 's'}
                                  </span>
                                </div>
                              </div>
                              <div class="trip-row-actions">
                                <Show when={isOnline()}>
                                  <button
                                    type="button"
                                    class="trip-row-clone-btn"
                                    title={`Clone ${trip.name}`}
                                    aria-label={`Clone ${trip.name}`}
                                    onClick={(e) => {
                                      e.preventDefault();
                                      e.stopPropagation();
                                      setCloneTripId(trip.id);
                                    }}
                                  >
                                    <Copy size={14} aria-hidden="true" />
                                  </button>
                                </Show>
                                <ChevronRight
                                  size={16}
                                  style={{ color: 'var(--text-muted)', 'flex-shrink': 0 }}
                                  aria-hidden="true"
                                />
                              </div>
                            </A>
                          )}
                        </For>
                      </div>
                    </section>
                  )}
                </For>
              </div>
            </Show>
          </Show>
        )}
      </Show>

      <DocumentIntakeModal
        open={intakeOpen()}
        onClose={() => setIntakeOpen(false)}
        onChangeSetCreated={(changeSet, catalog) => {
          setReviewDrawerState({ changeSet, catalog });
        }}
        onDocumentAttachedOnly={async () => {
          await refetch();
        }}
      />

      <ChangeSetReviewDrawer
        changeSet={reviewDrawerState()?.changeSet ?? null}
        catalog={reviewDrawerState()?.catalog ?? EMPTY_CATALOG_SNAPSHOT}
        isOnline={isOnline()}
        onClose={() => setReviewDrawerState(null)}
        onApplied={async () => {
          await refetch();
        }}
        onDiscarded={async () => {
          await refetch();
        }}
      />

      <CloneTripModal
        open={cloneTripId() !== null}
        tripId={cloneTripId()}
        onClose={() => setCloneTripId(null)}
      />
    </section>
  );
}
