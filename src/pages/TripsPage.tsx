import { A, useNavigate } from '@solidjs/router';
import { Calendar, Plus, RefreshCw, Trash2, Users } from 'lucide-solid';
import { For, Show, createMemo, createResource, createSignal, onCleanup, onMount } from 'solid-js';
import { TimeAgoBadge } from '@/components/TimeAgoBadge';
import { DestinationPicker } from '@/components/trips/DestinationPicker';
import type { TripStatus } from '@/engine';
import { focusField } from '@/lib/focus';
import { fetchCatalogData } from '@/lib/pb-catalog';
import { listDestinations } from '@/lib/pb-places';
import {
  createTripWithEntries,
  deleteTrip,
  listTrips,
  subscribeToTrips,
  type TripRecord,
} from '@/lib/pb-trips';
import { currentUser } from '@/lib/pocketbase';

async function fetchTripsAndCatalog() {
  const [trips, catalogData, destinations] = await Promise.all([
    listTrips(),
    fetchCatalogData(),
    listDestinations().catch(() => []),
  ]);
  return { trips, ...catalogData, destinations };
}

export function TripsPage() {
  const navigate = useNavigate();
  const [data, { refetch }] = createResource(fetchTripsAndCatalog);

  onMount(() => {
    const unsub = subscribeToTrips(() => void refetch());
    onCleanup(unsub);
  });

  const [statusFilter, setStatusFilter] = createSignal<'upcoming' | 'idea' | 'done' | 'all'>('all');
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

  const openNewTrip = () => {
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
    focusField(nameInput);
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

  const handleCreateTrip = async (e: SubmitEvent) => {
    e.preventDefault();
    setError(null);

    if (!name().trim()) {
      setError('Trip name is required.');
      return;
    }
    if (start() && end() && end() < start()) {
      setError('Return date must be on or after departure date.');
      return;
    }

    const me = currentUser()?.id;
    const memberIds = members().length > 0 ? members() : me ? [me] : [];
    if (memberIds.length === 0) {
      setError('At least one trip member is required.');
      return;
    }

    setBusy(true);
    try {
      const created = await createTripWithEntries(
        {
          name: name().trim(),
          start: start() || null,
          end: end() || null,
          destinations: selectedDestinations(),
          members: memberIds,
          answers: {},
          setup: null,
          status: status(),
          notes: notes().trim(),
        },
        [],
      );
      setShowNewForm(false);
      navigate(`/trips/${created.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create trip.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteTrip = async (trip: TripRecord) => {
    setError(null);
    setBusy(true);
    try {
      await deleteTrip(trip.id);
      await refetch();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete trip.');
    } finally {
      setBusy(false);
    }
  };

  const setupNameFor = (setupId: string | null) => {
    if (!setupId) return null;
    return data()?.snapshot.setups.find((s) => s.id === setupId)?.name ?? null;
  };

  const filteredTrips = createMemo(() => {
    const trips = data()?.trips ?? [];
    const f = statusFilter();
    if (f === 'all') return trips;
    if (f === 'upcoming') return trips.filter((t) => t.status === 'planning' || t.status === 'active');
    return trips.filter((t) => t.status === f);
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
            <div class="filter-group" style={{ 'margin-bottom': '16px' }} role="group" aria-label="Filter trips by status">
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

            <Show
              when={filteredTrips().length > 0}
              fallback={<div class="card empty-state">No trips in this category.</div>}
            >
              <div class="card-grid">
                <For each={filteredTrips()}>
                {(trip) => (
                  <article class="card trip-card">
                    <div class="trip-card-top">
                      <span class="badge" style={{ 'margin-bottom': 0 }}>
                        {trip.status}
                      </span>
                      <button
                        type="button"
                        class="icon-btn"
                        title="Delete trip"
                        aria-label={`Delete ${trip.name}`}
                        disabled={busy()}
                        onClick={() => void handleDeleteTrip(trip)}
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>

                    <A href={`/trips/${trip.id}`} class="trip-card-link">
                      <h2 class="card-title">{trip.name}</h2>
                      <div class="trip-meta">
                        <span class="trip-meta-item">
                          <Calendar size={14} aria-hidden="true" />
                          {trip.start
                            ? `${trip.start}${trip.end ? ` → ${trip.end}` : ''}`
                            : 'Dates TBD'}
                          <TimeAgoBadge date={trip.start} endDate={trip.end} />
                        </span>
                        <span class="trip-meta-item">
                          <Users size={14} aria-hidden="true" />
                          {trip.members.length} member{trip.members.length === 1 ? '' : 's'}
                        </span>
                      </div>
                      <Show when={setupNameFor(trip.setup)}>
                        {(sName) => <span class="pill pill-warm">Setup: {sName()}</span>}
                      </Show>
                    </A>
                  </article>
                )}
              </For>
            </div>
            </Show>
          </Show>
        )}
      </Show>
    </section>
  );
}
