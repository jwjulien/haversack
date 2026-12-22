import { A, useNavigate, useSearchParams } from '@solidjs/router';
import {
  AlertTriangle,
  ChevronRight,
  Compass,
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
import { DiscoverMapWorkspace } from '@/components/places/DiscoverMapWorkspace';
import { PlaceLookupBar } from '@/components/places/PlaceLookupBar';
import {
  PLACE_RADIUS_PRESETS_M,
  buildDestinationMapPins,
  computeDestinationLastVisited,
  formatCurrency,
  formatRelativeDate,
  getDefaultPlaceRadiusMeters,
  normalizePlaceTags,
  parseCoordinatePair,
  sortDestinations,
  stripMarkdown,
  type DestinationSortMode,
  type DiscoveredPlaceDraft,
  type PlaceCategory,
  type PlaceStance,
} from '@/engine';
import { focusField } from '@/lib/focus';
import { listOfflinePlacesData } from '@/lib/offline-packs';
import { listLodgings } from '@/lib/pb-logistics';
import {
  createDestination,
  listDestinations,
  listVisits,
  subscribeToPlaces,
} from '@/lib/pb-places';
import { listTrips } from '@/lib/pb-trips';
import {
  createFormDirtyTracker,
  guardNavigation,
  registerUnsavedForm,
} from '@/lib/unsaved-guard';

const CATEGORIES: PlaceCategory[] = [
  'area',
  'activity',
  'restaurant',
  'lodging',
  'park',
  'shop',
  'tip',
  'other',
];

async function fetchPlacesIndex() {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    const offline = await listOfflinePlacesData();
    return { ...offline, lodgings: [] };
  }
  try {
    const [destinations, trips, visits, lodgings] = await Promise.all([
      listDestinations(),
      listTrips(),
      listVisits().catch(() => []),
      listLodgings().catch(() => []),
    ]);
    return { destinations, trips, visits, lodgings };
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

  const firstParam = (val: string | string[] | undefined): string =>
    Array.isArray(val) ? (val[0] ?? '') : (val ?? '');

  const destSearch = () => firstParam(searchParams.q);
  const setDestSearch = (val: string) => {
    setSearchParams({ q: val.trim() ? val : undefined }, { replace: true });
  };

  const categoryFilter = (): 'all' | PlaceCategory => {
    const raw = firstParam(searchParams.category) as PlaceCategory;
    return CATEGORIES.includes(raw) ? raw : 'all';
  };
  const setCategoryFilter = (val: 'all' | PlaceCategory) => {
    setSearchParams({ category: val === 'all' ? undefined : val }, { replace: true });
  };

  const tagFilter = () => firstParam(searchParams.tag) || 'all';
  const setTagFilter = (val: string) => {
    setSearchParams({ tag: val === 'all' ? undefined : val }, { replace: true });
  };

  const stanceFilter = (): 'all' | PlaceStance => {
    const raw = firstParam(searchParams.stance);
    if (raw === 'recommended' || raw === 'neutral' || raw === 'avoid') return raw;
    return 'all';
  };
  const setStanceFilter = (val: 'all' | PlaceStance) => {
    setSearchParams({ stance: val === 'all' ? undefined : val }, { replace: true });
  };

  const [showDestForm, setShowDestForm] = createSignal(false);
  const [destName, setDestName] = createSignal('');
  const [destCategory, setDestCategory] = createSignal<PlaceCategory>('activity');
  const [destStance, setDestStance] = createSignal<PlaceStance>('recommended');
  const [destTagsText, setDestTagsText] = createSignal('');
  const [destAddress, setDestAddress] = createSignal('');
  const [destUrl, setDestUrl] = createSignal('');
  const [destRecommendedBy, setDestRecommendedBy] = createSignal('');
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

  const viewMode = (): 'list' | 'map' | 'discover' => {
    if (searchParams.view === 'discover' || searchParams.tab === 'discover') return 'discover';
    if (searchParams.view === 'map') return 'map';
    return 'list';
  };
  const setViewMode = (mode: 'list' | 'map' | 'discover') => {
    setSearchParams({
      view: mode === 'list' ? undefined : mode,
      tab: undefined,
      ...(mode !== 'discover' ? { dp: undefined, ds: undefined, dg: undefined } : {}),
    });
  };

  const discoverInitialCenter = createMemo(() => {
    const lat = Number(searchParams.lat);
    const lng = Number(searchParams.lng);
    if (Number.isFinite(lat) && Number.isFinite(lng) && searchParams.lat && searchParams.lng) {
      return { latitude: lat, longitude: lng };
    }
    return null;
  });

  const discoverInitialRadiusM = createMemo(() => {
    const r = Number(searchParams.radius);
    return Number.isFinite(r) && r > 0 ? r : null;
  });

  const sortMode = (): DestinationSortMode => {
    if (searchParams.sort === 'last_visited' || searchParams.sort === 'first_visited') {
      return searchParams.sort;
    }
    return 'name';
  };
  const setSortMode = (mode: DestinationSortMode) => {
    setSearchParams({ sort: mode === 'name' ? undefined : mode });
  };

  const allTags = createMemo(() => {
    const set = new Set<string>();
    for (const d of data()?.destinations ?? []) {
      for (const t of d.tags ?? []) set.add(t);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  });

  const lastVisitedByDestId = createMemo(() => {
    const d = data();
    if (!d) return new Map();
    return computeDestinationLastVisited(d.destinations, d.visits, d.trips, d.lodgings);
  });

  const visitCountByDestId = createMemo(() => {
    const counts = new Map<string, number>();
    for (const v of data()?.visits ?? []) {
      counts.set(v.destination, (counts.get(v.destination) ?? 0) + 1);
    }
    return counts;
  });

  const filteredDestinations = createMemo(() => {
    const q = destSearch().trim().toLowerCase();
    const cat = categoryFilter();
    const tag = tagFilter();
    const st = stanceFilter();
    const matched = (data()?.destinations ?? []).filter((d) => {
      if (cat !== 'all' && d.category !== cat) return false;
      if (st !== 'all' && d.stance !== st) return false;
      if (tag !== 'all' && !(d.tags ?? []).some((t) => t.toLowerCase() === tag.toLowerCase())) {
        return false;
      }
      if (!q) return true;
      return (
        d.name.toLowerCase().includes(q) ||
        d.notes.toLowerCase().includes(q) ||
        d.address.toLowerCase().includes(q) ||
        (d.tags ?? []).some((t) => t.toLowerCase().includes(q))
      );
    });
    return sortDestinations(matched, lastVisitedByDestId(), sortMode());
  });

  const globalPins = createMemo(() => {
    const d = data();
    if (!d) return [];
    return buildDestinationMapPins(filteredDestinations(), d.visits, d.trips);
  });

  const unpinnedDestinationsCount = createMemo(() => {
    return Math.max(0, filteredDestinations().length - globalPins().length);
  });

  const destDirty = createFormDirtyTracker(() => ({
    name: destName(),
    category: destCategory(),
    stance: destStance(),
    tags: destTagsText(),
    address: destAddress(),
    url: destUrl(),
    recommendedBy: destRecommendedBy(),
    coords: destCoordsText(),
    radiusM: destRadiusM(),
    notes: destNotes(),
  }));

  const closeDestForm = () => {
    setShowDestForm(false);
    destDirty.clearBaseline();
  };

  const applyLookupDraft = (draft: DiscoveredPlaceDraft) => {
    setDestName(draft.name);
    setDestCategory(draft.category);
    setDestTagsText(draft.tags.join(', '));
    setDestAddress(draft.address);
    setDestUrl(draft.url);
    setDestCoordsText(`${draft.latitude.toFixed(5)}, ${draft.longitude.toFixed(5)}`);
    setDestNotes(draft.notes);
  };

  const openCreateDest = (prefill?: DiscoveredPlaceDraft) => {
    guardNavigation(() => {
      setDestName(prefill?.name ?? '');
      setDestCategory(prefill?.category ?? 'activity');
      setDestStance('recommended');
      setDestTagsText(prefill ? prefill.tags.join(', ') : '');
      setDestAddress(prefill?.address ?? '');
      setDestUrl(prefill?.url ?? '');
      setDestRecommendedBy('');
      setDestCoordsText(
        prefill ? `${prefill.latitude.toFixed(5)}, ${prefill.longitude.toFixed(5)}` : '',
      );
      setDestRadiusM(null);
      setDestNotes(prefill?.notes ?? '');
      setError(null);
      setShowDestForm(true);
      destDirty.captureBaseline();
      focusField(destNameInput);
    });
  };

  const saveNewDest = async (): Promise<boolean> => {
    setError(null);
    if (!destName().trim()) {
      setError('Place name is required.');
      return false;
    }

    let latitude: number | null = null;
    let longitude: number | null = null;
    const rawCoords = destCoordsText().trim();
    if (rawCoords) {
      const parsed = parseCoordinatePair(rawCoords);
      if (!parsed) {
        setError('Invalid coordinates. Enter "lat, lng" (e.g. 45.4744, -84.6669) or pick on the map.');
        return false;
      }
      latitude = parsed.latitude;
      longitude = parsed.longitude;
    }

    setBusy(true);
    try {
      const created = await createDestination({
        name: destName().trim(),
        category: destCategory(),
        stance: destStance(),
        tags: normalizePlaceTags(destTagsText()),
        recommended_by: destRecommendedBy().trim(),
        url: destUrl().trim(),
        address: destAddress().trim(),
        latitude,
        longitude,
        radius_m: latitude !== null && longitude !== null ? destRadiusM() : null,
        notes: destNotes().trim(),
      });
      closeDestForm();
      await refetch();
      navigate(`/destinations/${created.id}`);
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create place.');
      return false;
    } finally {
      setBusy(false);
    }
  };

  registerUnsavedForm({
    label: () => 'New Place',
    isDirty: () => showDestForm() && destDirty.isDirty(),
    save: saveNewDest,
    discard: closeDestForm,
  });

  const parsedFormCoords = () => parseCoordinatePair(destCoordsText());
  void parsedFormCoords;

  return (
    <section>
      <header class="page-header">
        <div>
          <h1 class="page-title">Places</h1>
          <p class="page-subtitle">
            Flat library of destinations, attractions, campgrounds, restaurants, and tips across all
            trips.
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
          <button
            type="button"
            class="btn btn-primary btn-sm"
            onClick={() => (showDestForm() ? guardNavigation(closeDestForm) : openCreateDest())}
          >
            <Plus size={15} />
            {showDestForm() ? 'Close' : 'Add Place'}
          </button>
        </div>
      </header>

      <div class="tabs" role="tablist" aria-label="Places views" style={{ 'margin-bottom': '16px' }}>
        <button
          type="button"
          role="tab"
          class="tab-btn"
          aria-selected={viewMode() === 'list'}
          classList={{ active: viewMode() === 'list' }}
          onClick={() => setViewMode('list')}
        >
          <List size={15} aria-hidden="true" />
          <span>List</span>
          <span class="tab-count">{data()?.destinations.length ?? 0}</span>
        </button>
        <button
          type="button"
          role="tab"
          class="tab-btn"
          aria-selected={viewMode() === 'map'}
          classList={{ active: viewMode() === 'map' }}
          onClick={() => setViewMode('map')}
        >
          <MapIcon size={15} aria-hidden="true" />
          <span>Map</span>
        </button>
        <button
          type="button"
          role="tab"
          class="tab-btn"
          aria-selected={viewMode() === 'discover'}
          classList={{ active: viewMode() === 'discover' }}
          onClick={() => setViewMode('discover')}
        >
          <Compass size={15} aria-hidden="true" />
          <span>Discover</span>
        </button>
      </div>

      <Show when={error()}>
        {(msg) => (
          <div class="form-error" role="alert" style={{ 'margin-bottom': '16px' }}>
            {msg()}
          </div>
        )}
      </Show>

      <Show when={showDestForm()}>
        <form
          class="card editor-card"
          style={{ 'margin-bottom': '18px' }}
          onSubmit={(e) => {
            e.preventDefault();
            void saveNewDest();
          }}
        >
          <h3 class="card-title">New Place</h3>
          <PlaceLookupBar
            existingDestinations={data()?.destinations ?? []}
            onPrefill={applyLookupDraft}
            onSelectExisting={(existing) => {
              closeDestForm();
              navigate(`/destinations/${existing.id}`);
            }}
          />
          <div class="editor-grid">
            <div class="field">
              <label for="new-place-name">Name</label>
              <input
                ref={(el) => {
                  destNameInput = el;
                  focusField(el);
                }}
                id="new-place-name"
                type="text"
                required
                placeholder="e.g. Theater of the Sea, Burt Lake State Park, Edinburgh"
                value={destName()}
                onInput={(e) => setDestName(e.currentTarget.value)}
              />
            </div>
            <div class="field">
              <label for="new-place-cat">Category</label>
              <select
                id="new-place-cat"
                class="select-input"
                value={destCategory()}
                onChange={(e) => setDestCategory(e.currentTarget.value as PlaceCategory)}
              >
                <For each={CATEGORIES}>
                  {(cat) => (
                    <option value={cat} selected={destCategory() === cat}>
                      {cat}
                    </option>
                  )}
                </For>
              </select>
            </div>
            <div class="field">
              <label for="new-place-stance">Stance</label>
              <select
                id="new-place-stance"
                class="select-input"
                value={destStance()}
                onChange={(e) => setDestStance(e.currentTarget.value as PlaceStance)}
              >
                <option value="recommended" selected={destStance() === 'recommended'}>
                  Recommended
                </option>
                <option value="neutral" selected={destStance() === 'neutral'}>
                  Neutral
                </option>
                <option value="avoid" selected={destStance() === 'avoid'}>
                  Avoid / Warning
                </option>
              </select>
            </div>
          </div>

          <div class="editor-grid">
            <div class="field">
              <label for="new-place-tags">Tags (comma-separated, optional)</label>
              <input
                id="new-place-tags"
                type="text"
                placeholder="e.g. Florida Keys, Islamorada"
                value={destTagsText()}
                onInput={(e) => setDestTagsText(e.currentTarget.value)}
              />
            </div>
            <div class="field">
              <label for="new-place-rec">Recommended by (optional)</label>
              <input
                id="new-place-rec"
                type="text"
                placeholder="e.g. Dave, Our 2024 trip"
                value={destRecommendedBy()}
                onInput={(e) => setDestRecommendedBy(e.currentTarget.value)}
              />
            </div>
          </div>

          <div class="editor-grid">
            <div class="field">
              <label for="new-place-addr">Address (optional)</label>
              <input
                id="new-place-addr"
                type="text"
                placeholder="Street address or directions"
                value={destAddress()}
                onInput={(e) => setDestAddress(e.currentTarget.value)}
              />
            </div>
            <div class="field">
              <label for="new-place-url">Website URL (optional)</label>
              <input
                id="new-place-url"
                type="url"
                placeholder="https://…"
                value={destUrl()}
                onInput={(e) => setDestUrl(e.currentTarget.value)}
              />
            </div>
          </div>

          <CoordinatePicker
            id="new-place-coords"
            label="Coordinates (optional — paste lat, lng or click map)"
            coordsText={destCoordsText()}
            onChangeText={setDestCoordsText}
            enableRadius
            radiusMeters={destRadiusM()}
            defaultRadiusMeters={getDefaultPlaceRadiusMeters(destCategory())}
            radiusPresets={PLACE_RADIUS_PRESETS_M}
            onChangeRadius={setDestRadiusM}
          />

          <div class="field">
            <label for="new-place-notes">Notes (Markdown)</label>
            <textarea
              id="new-place-notes"
              class="textarea-input"
              rows={4}
              placeholder="Best season, tips, cautions, booking info…"
              value={destNotes()}
              onInput={(e) => setDestNotes(e.currentTarget.value)}
            />
          </div>

          <div class="editor-actions">
            <button type="button" class="btn btn-sm" onClick={() => guardNavigation(closeDestForm)}>
              Cancel
            </button>
            <button type="submit" class="btn btn-primary btn-sm" disabled={busy()}>
              Save Place
            </button>
          </div>
        </form>
      </Show>

      <Show
        when={viewMode() === 'discover'}
        fallback={
          <div class="card editor-card">
        <div class="toolbar">
          <div class="search-wrap">
            <Search size={15} aria-hidden="true" />
            <input
              type="search"
              class="search-input"
              placeholder="Search places, tags, or notes…"
              value={destSearch()}
              onInput={(e) => setDestSearch(e.currentTarget.value)}
            />
          </div>
          <div class="header-actions">
            <select
              class="select-input compact-select"
              aria-label="Filter by category"
              value={categoryFilter()}
              onChange={(e) => setCategoryFilter(e.currentTarget.value as 'all' | PlaceCategory)}
            >
              <option value="all" selected={categoryFilter() === 'all'}>
                All categories
              </option>
              <For each={CATEGORIES}>
                {(cat) => (
                  <option value={cat} selected={categoryFilter() === cat}>
                    {cat}
                  </option>
                )}
              </For>
            </select>

            <Show when={allTags().length > 0}>
              <select
                class="select-input compact-select"
                aria-label="Filter by tag"
                value={tagFilter()}
                onChange={(e) => setTagFilter(e.currentTarget.value)}
              >
                <option value="all" selected={tagFilter() === 'all'}>
                  All tags
                </option>
                <For each={allTags()}>
                  {(t) => (
                    <option value={t} selected={tagFilter() === t}>
                      {t}
                    </option>
                  )}
                </For>
              </select>
            </Show>

            <select
              class="select-input compact-select"
              aria-label="Filter by stance"
              value={stanceFilter()}
              onChange={(e) => setStanceFilter(e.currentTarget.value as 'all' | PlaceStance)}
            >
              <option value="all" selected={stanceFilter() === 'all'}>
                All stances
              </option>
              <option value="recommended" selected={stanceFilter() === 'recommended'}>
                Recommended
              </option>
              <option value="neutral" selected={stanceFilter() === 'neutral'}>
                Neutral
              </option>
              <option value="avoid" selected={stanceFilter() === 'avoid'}>
                Avoid
              </option>
            </select>

            <select
              class="select-input compact-select"
              aria-label="Sort places"
              value={sortMode()}
              onChange={(e) => setSortMode(e.currentTarget.value as DestinationSortMode)}
            >
              <option value="name" selected={sortMode() === 'name'}>
                A–Z
              </option>
              <option value="last_visited" selected={sortMode() === 'last_visited'}>
                Recently visited
              </option>
              <option value="first_visited" selected={sortMode() === 'first_visited'}>
                Earliest visited
              </option>
            </select>
          </div>
        </div>

        <Show when={data.loading && !data()}>
          <p class="card-body">Loading places…</p>
        </Show>

        <Show when={data()}>
          <Show
            when={viewMode() === 'list'}
            fallback={
              <div style={{ 'margin-top': '12px' }}>
                <DestinationsMap
                  pins={globalPins()}
                  unpinnedCount={unpinnedDestinationsCount()}
                  onSelectDestination={(id) => navigate(`/destinations/${id}`)}
                />
              </div>
            }
          >
            <Show
              when={filteredDestinations().length > 0}
              fallback={
                <p class="card-body">
                  No matching places found. Click <strong>Add Place</strong> above to save one.
                </p>
              }
            >
              <div class="list-stack" style={{ 'margin-top': '8px' }}>
                <For each={filteredDestinations()}>
                  {(dest) => {
                    const last = () => lastVisitedByDestId().get(dest.id);
                    const rel = () =>
                      last()?.visited
                        ? formatRelativeDate(last()?.startDate, last()?.endDate)
                        : null;
                    const vCount = () => visitCountByDestId().get(dest.id) ?? 0;
                    const snippet = () => stripMarkdown(dest.notes).slice(0, 140);
                    return (
                      <A
                        href={`/destinations/${dest.id}`}
                        class="list-row list-row-link"
                        classList={{ 'spot-avoid': dest.stance === 'avoid' }}
                      >
                        <div class="list-row-main">
                          <div class="list-row-title-line">
                            <Show when={dest.stance === 'avoid'}>
                              <AlertTriangle
                                size={15}
                                style={{ color: 'var(--danger)' }}
                                aria-hidden="true"
                              />
                            </Show>
                            <span class="list-row-title">{dest.name}</span>
                            <span class="pill">{dest.category}</span>
                            <For each={(dest.tags ?? []).slice(0, 3)}>
                              {(t) => <span class="pill">{t}</span>}
                            </For>
                            <Show when={dest.latitude !== null && dest.longitude !== null}>
                              <span class="pill" title="Mapped coordinates">
                                <MapPin size={11} aria-hidden="true" />
                              </span>
                            </Show>
                            <Show when={dest.estimated_cost && dest.estimated_cost > 0}>
                              <span class="pill">
                                ~
                                {formatCurrency(
                                  dest.estimated_cost!,
                                  dest.estimated_cost_currency || 'USD',
                                )}
                              </span>
                            </Show>
                            <Show when={vCount() > 0}>
                              <span class="pill pill-accent">
                                {vCount()} visit{vCount() === 1 ? '' : 's'}
                              </span>
                            </Show>
                            <Show when={rel()}>
                              {(r) => <span class="pill pill-warm">Last: {r()}</span>}
                            </Show>
                          </div>
                          <Show when={snippet()}>
                            <div class="list-row-sub">{snippet()}</div>
                          </Show>
                        </div>
                        <ChevronRight size={16} class="row-chevron" aria-hidden="true" />
                      </A>
                    );
                  }}
                </For>
              </div>
            </Show>
          </Show>
        </Show>
      </div>
        }
      >
        <DiscoverMapWorkspace
          mode="global"
          destinations={data()?.destinations ?? []}
          allVisits={data()?.visits ?? []}
          trips={data()?.trips ?? []}
          initialCenter={discoverInitialCenter()}
          initialRadiusM={discoverInitialRadiusM()}
          autoSearchOnMount={Boolean(discoverInitialCenter())}
          onCustomizeDraft={(draft) => openCreateDest(draft)}
          onChanged={async () => {
            await refetch();
          }}
        />
      </Show>
    </section>
  );
}
