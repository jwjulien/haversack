import { A, useNavigate, useSearchParams } from '@solidjs/router';
import {
  ChevronRight,
  List,
  Map as MapIcon,
  MapPin,
  Plus,
  RefreshCw,
  Search,
} from 'lucide-solid';
import { For, Show, createMemo, createResource, createSignal, onCleanup, onMount } from 'solid-js';
import { CoordinatePicker } from '@/components/maps/CoordinatePicker';
import { DestinationsMap } from '@/components/maps/DestinationsMap';
import {
  buildDestinationMapPins,
  computeDestinationLastVisited,
  DEFAULT_DESTINATION_RADIUS_M,
  DESTINATION_RADIUS_PRESETS_M,
  formatRelativeDate,
  parseCoordinatePair,
  sortDestinations,
  stripMarkdown,
  type DestinationSortMode,
} from '@/engine';
import { focusField } from '@/lib/focus';
import { listOfflinePlacesData } from '@/lib/offline-packs';
import { listLodgings } from '@/lib/pb-logistics';
import {
  createDestination,
  listDestinations,
  listSpots,
  listVisits,
  subscribeToPlaces,
} from '@/lib/pb-places';
import { listTrips } from '@/lib/pb-trips';
import {
  createFormDirtyTracker,
  guardNavigation,
  registerUnsavedForm,
} from '@/lib/unsaved-guard';

async function fetchPlacesIndex() {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    const offline = await listOfflinePlacesData();
    return { ...offline, lodgings: [] };
  }
  try {
    const [destinations, spots, trips, visits, lodgings] = await Promise.all([
      listDestinations(),
      listSpots(),
      listTrips(),
      listVisits().catch(() => []),
      listLodgings().catch(() => []),
    ]);
    return { destinations, spots, trips, visits, lodgings };
  } catch (err) {
    const offline = await listOfflinePlacesData().catch(() => null);
    if (offline && offline.destinations.length > 0) {
      return { ...offline, lodgings: [] };
    }
    throw err;
  }
}

export function DestinationsPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [data, { refetch }] = createResource(fetchPlacesIndex);

  const [destSearch, setDestSearch] = createSignal('');
  const [showDestForm, setShowDestForm] = createSignal(false);
  const [destName, setDestName] = createSignal('');
  const [destCoordsText, setDestCoordsText] = createSignal('');
  const [destRadiusM, setDestRadiusM] = createSignal<number | null>(null);
  const [destNotes, setDestNotes] = createSignal('');
  const [error, setError] = createSignal<string | null>(null);
  const [busy, setBusy] = createSignal(false);
  let destNameInput: HTMLInputElement | undefined;

  onMount(() => {
    const unsub = subscribeToPlaces(() => void refetch());
    onCleanup(unsub);
  });

  // Sync view mode with ?view=map so browser Back returns to the Map if you came from it
  const viewMode = () => (searchParams.view === 'map' ? 'map' : 'list');
  const setViewMode = (mode: 'list' | 'map') => {
    setSearchParams({ view: mode === 'map' ? 'map' : undefined });
  };

  const sortMode = (): DestinationSortMode => {
    if (searchParams.sort === 'last_visited' || searchParams.sort === 'first_visited') {
      return searchParams.sort;
    }
    return 'name';
  };
  const setSortMode = (mode: DestinationSortMode) => {
    setSearchParams({ sort: mode === 'name' ? undefined : mode });
  };

  const lastVisitedByDestId = createMemo(() => {
    const d = data();
    if (!d) return new Map();
    return computeDestinationLastVisited(
      d.destinations,
      d.spots,
      d.visits,
      d.trips,
      d.lodgings,
    );
  });

  const filteredDestinations = createMemo(() => {
    const q = destSearch().trim().toLowerCase();
    const matched = (data()?.destinations ?? []).filter(
      (d) => !q || d.name.toLowerCase().includes(q) || d.notes.toLowerCase().includes(q),
    );
    return sortDestinations(matched, lastVisitedByDestId(), sortMode());
  });

  const globalPins = createMemo(() => {
    const d = data();
    if (!d) return [];
    return buildDestinationMapPins(d.destinations, d.spots, d.trips);
  });

  const unpinnedDestinationsCount = createMemo(() => {
    const total = data()?.destinations.length ?? 0;
    return Math.max(0, total - globalPins().length);
  });

  const destDirty = createFormDirtyTracker(() => ({
    name: destName(),
    coords: destCoordsText(),
    radiusM: destRadiusM(),
    notes: destNotes(),
  }));

  const closeDestForm = () => {
    setShowDestForm(false);
    destDirty.clearBaseline();
  };

  const openCreateDest = () => {
    guardNavigation(() => {
      setDestName('');
      setDestCoordsText('');
      setDestRadiusM(null);
      setDestNotes('');
      setError(null);
      setShowDestForm(true);
      destDirty.captureBaseline();
      focusField(destNameInput);
    });
  };

  const saveNewDest = async (): Promise<boolean> => {
    setError(null);
    if (!destName().trim()) {
      setError('Destination name is required.');
      return false;
    }
    setBusy(true);
    try {
      const trimmedCoords = destCoordsText().trim();
      let latitude: number | null = null;
      let longitude: number | null = null;
      if (trimmedCoords) {
        const parsed = parseCoordinatePair(trimmedCoords);
        if (!parsed) {
          throw new Error(
            'Coordinates must be a valid "latitude, longitude" pair (e.g. 45.4744, -84.6669).',
          );
        }
        latitude = parsed.latitude;
        longitude = parsed.longitude;
      }

      const created = await createDestination({
        name: destName().trim(),
        latitude,
        longitude,
        radius_m: latitude !== null && longitude !== null ? destRadiusM() : null,
        notes: destNotes(),
      });
      closeDestForm();
      navigate(`/destinations/${created.id}`);
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create destination.');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const handleCreateDest = async (e: SubmitEvent) => {
    e.preventDefault();
    await saveNewDest();
  };

  registerUnsavedForm({
    label: () => 'New Destination',
    isDirty: () => showDestForm() && destDirty.isDirty(),
    save: saveNewDest,
    discard: closeDestForm,
  });

  return (
    <section>
      <header class="page-header">
        <div>
          <h1 class="page-title">Destinations &amp; Spots</h1>
          <p class="page-subtitle">
            Browse your places on the map or list, then open any destination to see its map,
            evergreen notes, spots, and trip history.
          </p>
        </div>
        <div class="header-actions">
          <div class="filter-group" role="group" aria-label="Places view mode">
            <button
              type="button"
              class="chip"
              classList={{ active: viewMode() === 'list' }}
              onClick={() => setViewMode('list')}
            >
              <List size={14} style={{ 'margin-right': '4px' }} />
              List
            </button>
            <button
              type="button"
              class="chip"
              classList={{ active: viewMode() === 'map' }}
              onClick={() => setViewMode('map')}
            >
              <MapIcon size={14} style={{ 'margin-right': '4px' }} />
              Map
            </button>
          </div>
          <button
            type="button"
            class="btn btn-sm"
            disabled={data.loading}
            onClick={() => void refetch()}
          >
            <RefreshCw size={15} />
            Refresh
          </button>
          <button type="button" class="btn btn-primary btn-sm" onClick={openCreateDest}>
            <Plus size={16} />
            New Destination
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
          Unable to load destinations:{' '}
          {data.error instanceof Error ? data.error.message : String(data.error)}
        </div>
      </Show>

      <Show when={showDestForm()}>
        <form
          class="card editor-card"
          style={{ 'margin-bottom': '16px' }}
          onSubmit={handleCreateDest}
        >
          <h3 class="card-title">New Destination</h3>
          <div class="field">
            <label for="dest-name">Name</label>
            <input
              ref={(el) => {
                destNameInput = el;
                focusField(el);
              }}
              id="dest-name"
              type="text"
              required
              placeholder="e.g. Burt Lake State Park, Islay, Key West"
              value={destName()}
              onInput={(e) => setDestName(e.currentTarget.value)}
            />
          </div>
          <CoordinatePicker
            id="dest-coords"
            label='Destination Coordinates (optional "lat, lng")'
            coordsText={destCoordsText()}
            onChangeText={setDestCoordsText}
            enableRadius
            radiusMeters={destRadiusM()}
            defaultRadiusMeters={DEFAULT_DESTINATION_RADIUS_M}
            radiusPresets={DESTINATION_RADIUS_PRESETS_M}
            minRadiusMeters={500}
            maxRadiusMeters={50_000}
            onChangeRadius={setDestRadiusM}
          />
          <div class="field">
            <label for="dest-notes">Evergreen Notes</label>
            <textarea
              id="dest-notes"
              class="textarea-input"
              rows={3}
              placeholder="Best season, favorite campsites, ferry tips…"
              value={destNotes()}
              onInput={(e) => setDestNotes(e.currentTarget.value)}
            />
          </div>
          <div class="editor-actions">
            <button type="button" class="btn btn-sm" onClick={() => setShowDestForm(false)}>
              Cancel
            </button>
            <button type="submit" class="btn btn-primary btn-sm" disabled={busy()}>
              {busy() ? 'Creating…' : 'Create Destination'}
            </button>
          </div>
        </form>
      </Show>

      <Show when={data.loading && !data()}>
        <div class="card empty-state">Loading destinations…</div>
      </Show>

      <Show when={data()}>
        {(loaded) => (
          <Show
            when={loaded().destinations.length > 0}
            fallback={
              <div class="card empty-state">
                No destinations yet. Add your first destination (e.g. Burt Lake State Park or
                Islay).
              </div>
            }
          >
            <Show
              when={viewMode() === 'list'}
              fallback={
                <DestinationsMap
                  pins={globalPins()}
                  unpinnedCount={unpinnedDestinationsCount()}
                  onSelectDestination={(destId) => navigate(`/destinations/${destId}`)}
                />
              }
            >
              <div class="tab-panel">
                <div class="toolbar">
                  <div class="search-wrap">
                    <Search size={15} aria-hidden="true" />
                    <input
                      type="search"
                      class="search-input"
                      placeholder={`Search ${loaded().destinations.length} destinations…`}
                      value={destSearch()}
                      onInput={(e) => setDestSearch(e.currentTarget.value)}
                    />
                  </div>
                  <div class="filter-group" role="group" aria-label="Sort destinations">
                    <button
                      type="button"
                      class="chip"
                      classList={{ active: sortMode() === 'name' }}
                      onClick={() => setSortMode('name')}
                    >
                      A–Z
                    </button>
                    <button
                      type="button"
                      class="chip"
                      classList={{ active: sortMode() === 'last_visited' }}
                      onClick={() => setSortMode('last_visited')}
                    >
                      Last Visited
                    </button>
                    <button
                      type="button"
                      class="chip"
                      classList={{ active: sortMode() === 'first_visited' }}
                      onClick={() => setSortMode('first_visited')}
                    >
                      First Visited
                    </button>
                  </div>
                </div>

                <Show
                  when={filteredDestinations().length > 0}
                  fallback={
                    <div class="card empty-state">No destinations match your search.</div>
                  }
                >
                  <div class="list-stack">
                    <For each={filteredDestinations()}>
                      {(dest) => {
                        const spotCount = () =>
                          loaded().spots.filter((s) => s.destination === dest.id).length;
                        const tripCount = () =>
                          loaded().trips.filter((t) => t.destinations.includes(dest.id)).length;
                        const lastVisited = () => lastVisitedByDestId().get(dest.id);
                        const isFirstMode = () => sortMode() === 'first_visited';
                        const activeVisitStart = () => {
                          const lv = lastVisited();
                          if (!lv?.visited) return null;
                          return isFirstMode() ? lv.firstStartDate : lv.startDate;
                        };
                        const activeVisitEnd = () => {
                          const lv = lastVisited();
                          if (!lv?.visited) return null;
                          return isFirstMode() ? lv.firstEndDate : lv.endDate;
                        };
                        const visitRel = () => {
                          const start = activeVisitStart();
                          if (!start) return null;
                          return formatRelativeDate(start, activeVisitEnd());
                        };
                        const visitTitle = () => {
                          const start = activeVisitStart();
                          const end = activeVisitEnd();
                          if (!start) return undefined;
                          return end && end !== start ? `${start} → ${end}` : start;
                        };
                        return (
                          <A
                            href={`/destinations/${dest.id}`}
                            class="list-row selectable-row"
                          >
                            <div class="list-row-main">
                              <div class="list-row-title-line">
                                <MapPin size={15} class="kind-icon" aria-hidden="true" />
                                <span class="list-row-title">{dest.name}</span>
                                <Show
                                  when={lastVisited()?.visited}
                                  fallback={<span class="pill pill-timeago">Not visited</span>}
                                >
                                  <span
                                    class="pill pill-timeago"
                                    title={visitTitle()}
                                  >
                                    {visitRel()
                                      ? `${isFirstMode() ? 'First' : 'Last'} visited: ${visitRel()}`
                                      : 'Visited'}
                                  </span>
                                </Show>
                                <Show when={dest.latitude !== null}>
                                  <span class="pill">Pinned</span>
                                </Show>
                              </div>
                              <div class="list-row-sub">
                                {spotCount()} spot{spotCount() === 1 ? '' : 's'} · {tripCount()}{' '}
                                trip{tripCount() === 1 ? '' : 's'}
                                {dest.notes.trim() ? ` · ${stripMarkdown(dest.notes).slice(0, 90)}` : ''}
                              </div>
                            </div>
                            <ChevronRight
                              size={16}
                              style={{ color: 'var(--text-muted)', 'flex-shrink': 0 }}
                              aria-hidden="true"
                            />
                          </A>
                        );
                      }}
                    </For>
                  </div>
                </Show>
              </div>
            </Show>
          </Show>
        )}
      </Show>
    </section>
  );
}
