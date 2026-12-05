import { A, useNavigate } from '@solidjs/router';
import { Calendar, Plus, RefreshCw, Trash2, Users } from 'lucide-solid';
import { For, Show, createMemo, createResource, createSignal, onCleanup, onMount } from 'solid-js';
import { OrderFormFields } from '@/components/trips/OrderFormFields';
import { generateTripEntries, type AnswersMap, type TripStatus } from '@/engine';
import { fetchCatalogData } from '@/lib/pb-catalog';
import {
  createTripWithEntries,
  deleteTrip,
  listTrips,
  subscribeToTrips,
  type TripRecord,
} from '@/lib/pb-trips';
import { currentUser } from '@/lib/pocketbase';

async function fetchTripsAndCatalog() {
  const [trips, catalogData] = await Promise.all([listTrips(), fetchCatalogData()]);
  return { trips, ...catalogData };
}

export function TripsPage() {
  const navigate = useNavigate();
  const [data, { refetch }] = createResource(fetchTripsAndCatalog);

  onMount(() => {
    const unsub = subscribeToTrips(() => void refetch());
    onCleanup(unsub);
  });

  const [showNewForm, setShowNewForm] = createSignal(false);
  const [name, setName] = createSignal('');
  const [status, setStatus] = createSignal<TripStatus>('planning');
  const [start, setStart] = createSignal('');
  const [end, setEnd] = createSignal('');
  const [members, setMembers] = createSignal<string[]>([]);
  const [answers, setAnswers] = createSignal<AnswersMap>({});
  const [error, setError] = createSignal<string | null>(null);
  const [busy, setBusy] = createSignal(false);

  const openNewTrip = () => {
    const me = currentUser()?.id;
    setName('');
    setStatus('planning');
    setStart('');
    setEnd('');
    setMembers(me ? [me] : []);
    setAnswers({});
    setError(null);
    setShowNewForm(true);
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

  const preview = createMemo(() => {
    const snap = data()?.snapshot;
    if (!snap) return null;
    return generateTripEntries(
      {
        name: name() || 'New Trip',
        start: start() || null,
        end: end() || null,
        members: members().length > 0 ? members() : ['self'],
        answers: answers(),
      },
      snap,
    );
  });

  const resolvedSetupName = createMemo(() => {
    const setupId = preview()?.setupId;
    if (!setupId) return 'Default Locations';
    return data()?.snapshot.setups.find((s) => s.id === setupId)?.name ?? setupId;
  });

  const packCount = createMemo(
    () => preview()?.entries.filter((e) => e.kind === 'pack').length ?? 0,
  );
  const taskCount = createMemo(
    () => preview()?.entries.filter((e) => e.kind === 'task').length ?? 0,
  );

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

    const gen = preview();
    if (!gen) return;

    setBusy(true);
    try {
      const created = await createTripWithEntries(
        {
          name: name().trim(),
          start: start() || null,
          end: end() || null,
          members: members(),
          answers: gen.activeAnswers,
          setup: gen.setupId,
          status: status(),
        },
        gen.entries,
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

  return (
    <section>
      <header class="page-header">
        <div>
          <h1 class="page-title">Trips</h1>
          <p class="page-subtitle">
            Plan trips from your Order Form, check off packing and punch lists in real time, and
            regenerate safely if plans change.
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
            <div class="toolbar">
              <h2 class="card-title" style={{ margin: 0 }}>
                New Trip
              </h2>
              <div class="chip-list">
                <span class="pill pill-warm">Setup: {resolvedSetupName()}</span>
                <span class="pill">{packCount()} pack items</span>
                <span class="pill">{taskCount()} tasks</span>
              </div>
            </div>

            <div class="editor-grid">
              <div class="field">
                <label for="trip-name">Trip Name</label>
                <input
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
                <label for="trip-start">Departure Date</label>
                <input
                  id="trip-start"
                  type="date"
                  value={start()}
                  onInput={(e) => setStart(e.currentTarget.value)}
                />
              </div>

              <div class="field">
                <label for="trip-end">Return Date</label>
                <input
                  id="trip-end"
                  type="date"
                  value={end()}
                  onInput={(e) => setEnd(e.currentTarget.value)}
                />
              </div>
            </div>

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

            <div class="editor-section">
              <div class="section-label">Order Form</div>
              <OrderFormFields
                questions={loaded().snapshot.questions}
                visibleKeys={preview()?.visibleQuestionKeys ?? []}
                answers={answers()}
                onChange={setAnswers}
              />
            </div>

            <div class="editor-actions">
              <button type="button" class="btn btn-sm" onClick={() => setShowNewForm(false)}>
                Cancel
              </button>
              <button type="submit" class="btn btn-primary btn-sm" disabled={busy()}>
                {busy() ? 'Generating…' : 'Generate Lists'}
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
                No trips yet. Click <strong>New Trip</strong> to fill out your Order Form and
                generate a packing list.
              </div>
            }
          >
            <div class="card-grid">
              <For each={loaded().trips}>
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
        )}
      </Show>
    </section>
  );
}
