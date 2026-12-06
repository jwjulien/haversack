import { A, useSearchParams } from '@solidjs/router';
import {
  AlertTriangle,
  Calendar,
  ExternalLink,
  List,
  Map as MapIcon,
  MapPin,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-solid';
import {
  For,
  Show,
  createEffect,
  createMemo,
  createResource,
  createSignal,
  onCleanup,
  onMount,
} from 'solid-js';
import { CoordinatePicker } from '@/components/maps/CoordinatePicker';
import { DestinationsMap } from '@/components/maps/DestinationsMap';
import { DestinationSpotsMap } from '@/components/maps/DestinationSpotsMap';
import { PhotoStrip } from '@/components/media/PhotoStrip';
import {
  buildDestinationMapPins,
  buildDestinationSpotPins,
  parseCoordinatePair,
  suggestAttributeKeys,
  type Destination,
  type EstimatedCostUnit,
  type Spot,
  type SpotCategory,
  type SpotStance,
} from '@/engine';
import { focusField } from '@/lib/focus';
import { getProtectedFileToken, listTripPhotos } from '@/lib/pb-journal';
import {
  createDestination,
  createSpot,
  deleteDestination,
  deleteSpot,
  listDestinations,
  listSpots,
  listVisits,
  subscribeToPlaces,
  updateDestination,
  updateSpot,
} from '@/lib/pb-places';
import { listTrips } from '@/lib/pb-trips';

const CATEGORIES: SpotCategory[] = [
  'activity',
  'restaurant',
  'lodging',
  'park',
  'shop',
  'tip',
  'other',
];

async function fetchPlacesLibrary() {
  const [destinations, spots, visits, trips, photos, fileToken] = await Promise.all([
    listDestinations(),
    listSpots(),
    listVisits(),
    listTrips(),
    listTripPhotos().catch(() => []),
    getProtectedFileToken().catch(() => ''),
  ]);
  return { destinations, spots, visits, trips, photos, fileToken };
}

export function DestinationsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [data, { refetch }] = createResource(fetchPlacesLibrary);
  const [viewMode, setViewMode] = createSignal<'list' | 'map'>('list');
  const [selectedDestId, setSelectedDestId] = createSignal<string | null>(null);
  const [highlightedSpotId, setHighlightedSpotId] = createSignal<string | null>(null);
  const [destSearch, setDestSearch] = createSignal('');

  // Destination form
  const [showDestForm, setShowDestForm] = createSignal(false);
  const [editingDestId, setEditingDestId] = createSignal<string | null>(null);
  const [destName, setDestName] = createSignal('');
  const [destCoordsText, setDestCoordsText] = createSignal('');
  const [destNotes, setDestNotes] = createSignal('');
  let destNameInput: HTMLInputElement | undefined;

  // Spot filters
  const [spotSearch, setSpotSearch] = createSignal('');
  const [categoryFilter, setCategoryFilter] = createSignal<'all' | SpotCategory>('all');
  const [stanceFilter, setStanceFilter] = createSignal<'all' | SpotStance>('all');
  const [attrKeyFilter, setAttrKeyFilter] = createSignal('');
  const [attrValFilter, setAttrValFilter] = createSignal('');

  // Spot form
  const [showSpotForm, setShowSpotForm] = createSignal(false);
  const [editingSpotId, setEditingSpotId] = createSignal<string | null>(null);
  const [spotName, setSpotName] = createSignal('');
  const [spotCategory, setSpotCategory] = createSignal<SpotCategory>('activity');
  const [spotStance, setSpotStance] = createSignal<SpotStance>('recommended');
  const [spotRecBy, setSpotRecBy] = createSignal('');
  const [spotUrl, setSpotUrl] = createSignal('');
  const [spotAddress, setSpotAddress] = createSignal('');
  const [spotCoordsText, setSpotCoordsText] = createSignal('');
  const [spotCost, setSpotCost] = createSignal('');
  const [spotCostUnit, setSpotCostUnit] = createSignal<EstimatedCostUnit | ''>('');
  const [spotAttrs, setSpotAttrs] = createSignal<Array<{ key: string; value: string }>>([]);
  const [spotNotes, setSpotNotes] = createSignal('');
  let spotNameInput: HTMLInputElement | undefined;

  const [error, setError] = createSignal<string | null>(null);
  const [busy, setBusy] = createSignal(false);

  onMount(() => {
    const unsub = subscribeToPlaces(() => void refetch());
    onCleanup(unsub);
  });

  // Support deep links: /destinations?dest=<id>&spot=<id>
  createEffect(() => {
    const destParam = typeof searchParams.dest === 'string' ? searchParams.dest : null;
    const spotParam = typeof searchParams.spot === 'string' ? searchParams.spot : null;
    if (destParam) {
      setSelectedDestId(destParam);
      setViewMode('list');
    }
    if (spotParam) {
      setHighlightedSpotId(spotParam);
      requestAnimationFrame(() => {
        document
          .getElementById(`spot-row-${spotParam}`)
          ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      });
    }
  });

  const focusSpot = (spotId: string) => {
    setHighlightedSpotId(spotId);
    const dest = selectedDestination();
    if (dest) {
      setSearchParams({ dest: dest.id, spot: spotId });
    }
    requestAnimationFrame(() => {
      document
        .getElementById(`spot-row-${spotId}`)
        ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  };

  const globalPins = createMemo(() => {
    const d = data();
    if (!d) return [];
    return buildDestinationMapPins(d.destinations, d.spots, d.trips);
  });

  const unpinnedDestinationsCount = createMemo(() => {
    const total = data()?.destinations.length ?? 0;
    return Math.max(0, total - globalPins().length);
  });

  const filteredDestinations = createMemo(() => {
    const q = destSearch().trim().toLowerCase();
    return (data()?.destinations ?? []).filter(
      (d) => !q || d.name.toLowerCase().includes(q) || d.notes.toLowerCase().includes(q),
    );
  });

  const selectedDestination = createMemo<Destination | null>(() => {
    const list = filteredDestinations();
    if (list.length === 0) return null;
    const id = selectedDestId();
    return list.find((d) => d.id === id) ?? list[0];
  });

  const selectedDestSpotPins = createMemo(() => {
    const dest = selectedDestination();
    if (!dest) return [];
    return buildDestinationSpotPins(dest.id, data()?.spots ?? []);
  });

  const tripsById = createMemo(() => new Map((data()?.trips ?? []).map((t) => [t.id, t])));

  const destSpots = createMemo(() => {
    const dest = selectedDestination();
    if (!dest) return [];
    return (data()?.spots ?? []).filter((s) => s.destination === dest.id);
  });

  const filteredSpots = createMemo(() => {
    const q = spotSearch().trim().toLowerCase();
    const cat = categoryFilter();
    const st = stanceFilter();
    const ak = attrKeyFilter().trim().toLowerCase();
    const av = attrValFilter().trim().toLowerCase();

    return destSpots().filter((s) => {
      if (cat !== 'all' && s.category !== cat) return false;
      if (st !== 'all' && s.stance !== st) return false;
      if (ak) {
        const matchedEntry = Object.entries(s.attributes).find(
          ([k, v]) => k.toLowerCase() === ak && (!av || v.toLowerCase().includes(av)),
        );
        if (!matchedEntry) return false;
      }
      if (!q) return true;
      if (s.name.toLowerCase().includes(q)) return true;
      if (s.notes.toLowerCase().includes(q)) return true;
      if (s.recommended_by.toLowerCase().includes(q)) return true;
      if (Object.entries(s.attributes).some(([k, v]) => `${k} ${v}`.toLowerCase().includes(q))) {
        return true;
      }
      return false;
    });
  });

  const linkedTrips = createMemo(() => {
    const dest = selectedDestination();
    if (!dest) return [];
    return (data()?.trips ?? [])
      .filter((t) => t.destinations.includes(dest.id))
      .sort((a, b) => (b.start ?? '').localeCompare(a.start ?? ''));
  });

  const suggestedAttrKeys = createMemo(() =>
    suggestAttributeKeys(data()?.spots ?? [], spotCategory()),
  );

  const allAttrKeysInDest = createMemo(() => suggestAttributeKeys(destSpots()));

  const visitsForSpot = (spotId: string) =>
    (data()?.visits ?? []).filter((v) => v.spot === spotId);

  const photosForSpot = (spotId: string) => {
    const visitIds = new Set(visitsForSpot(spotId).map((v) => v.id));
    if (visitIds.size === 0) return [];
    return (data()?.photos ?? []).filter((p) => p.visit !== null && visitIds.has(p.visit));
  };

  const openCreateDest = () => {
    setEditingDestId(null);
    setDestName('');
    setDestCoordsText('');
    setDestNotes('');
    setError(null);
    setShowDestForm(true);
    focusField(destNameInput);
  };

  const openEditDest = (d: Destination) => {
    setEditingDestId(d.id);
    setDestName(d.name);
    setDestCoordsText(
      d.latitude !== null && d.longitude !== null ? `${d.latitude}, ${d.longitude}` : '',
    );
    setDestNotes(d.notes);
    setError(null);
    setShowDestForm(true);
    focusField(destNameInput);
  };

  const parseCoordsInput = (raw: string): { latitude: number | null; longitude: number | null } => {
    const trimmed = raw.trim();
    if (!trimmed) return { latitude: null, longitude: null };
    const parsed = parseCoordinatePair(trimmed);
    if (!parsed) {
      throw new Error('Coordinates must be a valid "latitude, longitude" pair (e.g. 45.4744, -84.6669).');
    }
    return parsed;
  };

  const handleSaveDest = async (e: SubmitEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const coords = parseCoordsInput(destCoordsText());
      const id = editingDestId();
      if (id) {
        await updateDestination({
          id,
          name: destName().trim(),
          latitude: coords.latitude,
          longitude: coords.longitude,
          notes: destNotes(),
        });
      } else {
        const created = await createDestination({
          name: destName().trim(),
          latitude: coords.latitude,
          longitude: coords.longitude,
          notes: destNotes(),
        });
        setSelectedDestId(created.id);
      }
      setShowDestForm(false);
      await refetch();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save destination.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteDest = async (d: Destination) => {
    setError(null);
    setBusy(true);
    try {
      const spotCount = (data()?.spots ?? []).filter((s) => s.destination === d.id).length;
      const tripCount = (data()?.trips ?? []).filter((t) => t.destinations.includes(d.id)).length;
      await deleteDestination(d.id, spotCount, tripCount);
      if (selectedDestId() === d.id) setSelectedDestId(null);
      await refetch();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete destination.');
    } finally {
      setBusy(false);
    }
  };

  const openCreateSpot = () => {
    setEditingSpotId(null);
    setSpotName('');
    setSpotCategory('activity');
    setSpotStance('recommended');
    setSpotRecBy('');
    setSpotUrl('');
    setSpotAddress('');
    setSpotCoordsText('');
    setSpotCost('');
    setSpotCostUnit('');
    setSpotAttrs([]);
    setSpotNotes('');
    setError(null);
    setShowSpotForm(true);
    focusField(spotNameInput);
  };

  const openEditSpot = (s: Spot) => {
    setEditingSpotId(s.id);
    setSpotName(s.name);
    setSpotCategory(s.category);
    setSpotStance(s.stance);
    setSpotRecBy(s.recommended_by);
    setSpotUrl(s.url);
    setSpotAddress(s.address);
    setSpotCoordsText(
      s.latitude !== null && s.longitude !== null ? `${s.latitude}, ${s.longitude}` : '',
    );
    setSpotCost(s.estimated_cost !== null ? String(s.estimated_cost) : '');
    setSpotCostUnit(s.estimated_cost_unit ?? '');
    setSpotAttrs(Object.entries(s.attributes).map(([key, value]) => ({ key, value })));
    setSpotNotes(s.notes);
    setError(null);
    setShowSpotForm(true);
    focusField(spotNameInput);
  };

  const handleSaveSpot = async (e: SubmitEvent) => {
    e.preventDefault();
    const dest = selectedDestination();
    if (!dest) return;
    setError(null);
    setBusy(true);
    try {
      const coords = parseCoordsInput(spotCoordsText());
      const attributes: Record<string, string> = {};
      for (const row of spotAttrs()) {
        if (row.key.trim()) {
          attributes[row.key.trim()] = row.value.trim();
        }
      }
      const parsedCost = spotCost().trim() === '' ? null : Number(spotCost());

      const payload = {
        destination: dest.id,
        name: spotName().trim(),
        category: spotCategory(),
        stance: spotStance(),
        recommended_by: spotRecBy(),
        url: spotUrl(),
        address: spotAddress(),
        latitude: coords.latitude,
        longitude: coords.longitude,
        estimated_cost:
          parsedCost !== null && Number.isFinite(parsedCost) && parsedCost >= 0
            ? parsedCost
            : null,
        estimated_cost_currency: 'USD',
        estimated_cost_unit: spotCostUnit() ? (spotCostUnit() as EstimatedCostUnit) : null,
        attributes,
        notes: spotNotes(),
      };

      const id = editingSpotId();
      if (id) {
        await updateSpot({ id, ...payload });
      } else {
        await createSpot(payload);
      }
      setShowSpotForm(false);
      await refetch();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save spot.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteSpot = async (s: Spot) => {
    setError(null);
    setBusy(true);
    try {
      await deleteSpot(s.id, visitsForSpot(s.id).length);
      await refetch();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete spot.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section>
      <header class="page-header">
        <div>
          <h1 class="page-title">Destinations &amp; Spots</h1>
          <p class="page-subtitle">
            Capture places you want to visit, friend recommendations, campsite attributes, and
            warnings—ready whenever you plan a trip.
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
          Unable to load destinations (make sure the latest PocketBase migration is applied):{' '}
          {data.error instanceof Error ? data.error.message : String(data.error)}
        </div>
      </Show>

      <Show when={showDestForm()}>
        <form
          class="card editor-card"
          style={{ 'margin-bottom': '16px' }}
          onSubmit={handleSaveDest}
        >
          <h3 class="card-title">
            {editingDestId() ? 'Edit Destination' : 'New Destination'}
          </h3>
          <div class="editor-grid">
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
          </div>
          <CoordinatePicker
            id="dest-coords"
            label='Destination Coordinates (optional "lat, lng")'
            coordsText={destCoordsText()}
            onChangeText={setDestCoordsText}
          />
          <div class="field">
            <label for="dest-notes">Evergreen Notes</label>
            <textarea
              id="dest-notes"
              class="textarea-input"
              rows={10}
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
              {busy() ? 'Saving…' : 'Save Destination'}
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
                  onSelectDestination={(destId) => {
                    setSelectedDestId(destId);
                    setSearchParams({ dest: destId, spot: undefined });
                    setViewMode('list');
                  }}
                />
              }
            >
              <div class="split-layout">
              <div style={{ display: 'flex', 'flex-direction': 'column', gap: '10px' }}>
                <div class="search-wrap">
                  <Search size={15} aria-hidden="true" />
                  <input
                    type="search"
                    class="search-input"
                    placeholder="Search destinations…"
                    value={destSearch()}
                    onInput={(e) => setDestSearch(e.currentTarget.value)}
                  />
                </div>

                <div class="list-stack">
                  <For each={filteredDestinations()}>
                    {(dest) => {
                      const spotCount = () =>
                        loaded().spots.filter((s) => s.destination === dest.id).length;
                      const isSelected = () => selectedDestination()?.id === dest.id;
                      return (
                        <div
                          class="list-row selectable-row"
                          classList={{ selected: isSelected() }}
                          onClick={() => setSelectedDestId(dest.id)}
                        >
                          <div class="list-row-main">
                            <div class="list-row-title-line">
                              <MapPin size={15} class="kind-icon" aria-hidden="true" />
                              <span class="list-row-title">{dest.name}</span>
                            </div>
                            <div class="list-row-sub">
                              {spotCount()} spot{spotCount() === 1 ? '' : 's'}
                              {dest.latitude !== null ? ' · Pin set' : ''}
                            </div>
                          </div>
                          <div class="list-row-actions">
                            <button
                              type="button"
                              class="icon-btn"
                              title="Edit destination"
                              aria-label={`Edit ${dest.name}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                openEditDest(dest);
                              }}
                            >
                              <Pencil size={15} />
                            </button>
                            <button
                              type="button"
                              class="icon-btn"
                              title="Delete destination"
                              aria-label={`Delete ${dest.name}`}
                              disabled={busy()}
                              onClick={(e) => {
                                e.stopPropagation();
                                void handleDeleteDest(dest);
                              }}
                            >
                              <Trash2 size={15} />
                            </button>
                          </div>
                        </div>
                      );
                    }}
                  </For>
                </div>
              </div>

              <Show when={selectedDestination()}>
                {(dest) => (
                  <div class="card detail-panel">
                    <div class="toolbar">
                      <div>
                        <h2 class="card-title" style={{ margin: 0 }}>
                          {dest().name}
                        </h2>
                        <Show when={dest().latitude !== null && dest().longitude !== null}>
                          <div class="list-row-sub" style={{ 'margin-top': '4px' }}>
                            {dest().latitude}, {dest().longitude}
                          </div>
                        </Show>
                      </div>
                      <button
                        type="button"
                        class="btn btn-primary btn-sm"
                        onClick={openCreateSpot}
                      >
                        <Plus size={15} />
                        Add Spot
                      </button>
                    </div>

                    <Show when={dest().notes}>
                      <p class="card-body" style={{ 'white-space': 'pre-wrap' }}>
                        {dest().notes}
                      </p>
                    </Show>

                    <Show when={selectedDestSpotPins().length > 0}>
                      <DestinationSpotsMap
                        destination={dest()}
                        spotPins={selectedDestSpotPins()}
                        onSelectSpot={focusSpot}
                      />
                    </Show>

                    <Show when={showSpotForm()}>
                      <form class="card editor-card" onSubmit={handleSaveSpot}>
                        <h3 class="card-title">
                          {editingSpotId() ? 'Edit Spot' : `New Spot in ${dest().name}`}
                        </h3>

                        <div class="editor-grid">
                          <div class="field">
                            <label for="spot-name">Spot Name</label>
                            <input
                              ref={(el) => {
                                spotNameInput = el;
                                focusField(el);
                              }}
                              id="spot-name"
                              type="text"
                              required
                              placeholder="e.g. Ardbeg Distillery, Site 64W"
                              value={spotName()}
                              onInput={(e) => setSpotName(e.currentTarget.value)}
                            />
                          </div>

                          <div class="field">
                            <label for="spot-cat">Category</label>
                            <select
                              id="spot-cat"
                              class="select-input"
                              value={spotCategory()}
                              onChange={(e) =>
                                setSpotCategory(e.currentTarget.value as SpotCategory)
                              }
                            >
                              <For each={CATEGORIES}>
                                {(c) => <option value={c}>{c}</option>}
                              </For>
                            </select>
                          </div>

                          <div class="field">
                            <label for="spot-stance">Stance</label>
                            <select
                              id="spot-stance"
                              class="select-input"
                              value={spotStance()}
                              onChange={(e) =>
                                setSpotStance(e.currentTarget.value as SpotStance)
                              }
                            >
                              <option value="recommended">Recommended</option>
                              <option value="neutral">Neutral / Info</option>
                              <option value="avoid">Avoid (Warning)</option>
                            </select>
                          </div>

                          <div class="field">
                            <label for="spot-recby">Recommended By (optional)</label>
                            <input
                              id="spot-recby"
                              type="text"
                              placeholder="e.g. Dave, Our 2024 trip"
                              value={spotRecBy()}
                              onInput={(e) => setSpotRecBy(e.currentTarget.value)}
                            />
                          </div>

                          <div class="field">
                            <label for="spot-url">URL (optional)</label>
                            <input
                              id="spot-url"
                              type="url"
                              placeholder="https://…"
                              value={spotUrl()}
                              onInput={(e) => setSpotUrl(e.currentTarget.value)}
                            />
                          </div>

                          <div class="field">
                            <label for="spot-cost">Estimated Cost (USD, optional)</label>
                            <input
                              id="spot-cost"
                              type="number"
                              min={0}
                              step="0.01"
                              placeholder="e.g. 45"
                              value={spotCost()}
                              onInput={(e) => setSpotCost(e.currentTarget.value)}
                            />
                          </div>

                          <div class="field">
                            <label for="spot-cost-unit">Cost Unit</label>
                            <select
                              id="spot-cost-unit"
                              class="select-input"
                              value={spotCostUnit()}
                              onChange={(e) =>
                                setSpotCostUnit(e.currentTarget.value as EstimatedCostUnit | '')
                              }
                            >
                              <option value="">Unspecified</option>
                              <option value="total">Total</option>
                              <option value="per_person">Per Person</option>
                              <option value="per_night">Per Night</option>
                            </select>
                          </div>
                        </div>

                        <div class="field">
                          <label for="spot-addr">Address / Directions (optional)</label>
                          <input
                            id="spot-addr"
                            type="text"
                            value={spotAddress()}
                            onInput={(e) => setSpotAddress(e.currentTarget.value)}
                          />
                        </div>

                        <CoordinatePicker
                          id="spot-coords"
                          label='Spot Coordinates (optional "lat, lng" — falls back to Destination)'
                          coordsText={spotCoordsText()}
                          initialCenter={
                            dest().latitude !== null && dest().longitude !== null
                              ? { latitude: dest().latitude!, longitude: dest().longitude! }
                              : null
                          }
                          onChangeText={setSpotCoordsText}
                        />

                        <div class="editor-section">
                          <div class="toolbar" style={{ 'margin-bottom': '8px' }}>
                            <span class="section-label" style={{ margin: 0 }}>
                              Attributes (key / value)
                            </span>
                            <button
                              type="button"
                              class="btn btn-sm"
                              onClick={() =>
                                setSpotAttrs((prev) => [...prev, { key: '', value: '' }])
                              }
                            >
                              <Plus size={14} />
                              Add Attribute
                            </button>
                          </div>

                          <datalist id="spot-attr-suggestions">
                            <For each={suggestedAttrKeys()}>
                              {(k) => <option value={k} />}
                            </For>
                          </datalist>

                          <div class="condition-rows">
                            <For each={spotAttrs()}>
                              {(row, idx) => (
                                <div class="inline-form">
                                  <input
                                    type="text"
                                    class="text-input compact-input"
                                    list="spot-attr-suggestions"
                                    placeholder="Key (e.g. Shade, Hammocks, Site)"
                                    value={row.key}
                                    onInput={(e) => {
                                      const val = e.currentTarget.value;
                                      setSpotAttrs((prev) =>
                                        prev.map((r, i) => (i === idx() ? { ...r, key: val } : r)),
                                      );
                                    }}
                                  />
                                  <input
                                    type="text"
                                    class="text-input compact-input"
                                    placeholder="Value (e.g. Full, Yes, 64W)"
                                    value={row.value}
                                    onInput={(e) => {
                                      const val = e.currentTarget.value;
                                      setSpotAttrs((prev) =>
                                        prev.map((r, i) =>
                                          i === idx() ? { ...r, value: val } : r,
                                        ),
                                      );
                                    }}
                                  />
                                  <button
                                    type="button"
                                    class="icon-btn"
                                    aria-label="Remove attribute"
                                    onClick={() =>
                                      setSpotAttrs((prev) => prev.filter((_, i) => i !== idx()))
                                    }
                                  >
                                    <X size={15} />
                                  </button>
                                </div>
                              )}
                            </For>
                          </div>
                        </div>

                        <div class="field">
                          <label for="spot-notes">Notes</label>
                          <textarea
                            id="spot-notes"
                            class="textarea-input"
                            rows={3}
                            placeholder="Booking lead times, menu tips, cautions…"
                            value={spotNotes()}
                            onInput={(e) => setSpotNotes(e.currentTarget.value)}
                          />
                        </div>

                        <div class="editor-actions">
                          <button
                            type="button"
                            class="btn btn-sm"
                            onClick={() => setShowSpotForm(false)}
                          >
                            Cancel
                          </button>
                          <button type="submit" class="btn btn-primary btn-sm" disabled={busy()}>
                            {busy() ? 'Saving…' : 'Save Spot'}
                          </button>
                        </div>
                      </form>
                    </Show>

                    <div class="editor-section">
                      <div class="section-label">Spots ({filteredSpots().length})</div>

                      <div class="toolbar" style={{ 'margin-bottom': '10px' }}>
                        <div class="search-wrap">
                          <Search size={15} aria-hidden="true" />
                          <input
                            type="search"
                            class="search-input"
                            placeholder="Search spots, notes, attributes…"
                            value={spotSearch()}
                            onInput={(e) => setSpotSearch(e.currentTarget.value)}
                          />
                        </div>

                        <select
                          class="select-input compact-select"
                          aria-label="Filter by category"
                          value={categoryFilter()}
                          onChange={(e) =>
                            setCategoryFilter(e.currentTarget.value as 'all' | SpotCategory)
                          }
                        >
                          <option value="all">All categories</option>
                          <For each={CATEGORIES}>
                            {(c) => <option value={c}>{c}</option>}
                          </For>
                        </select>

                        <select
                          class="select-input compact-select"
                          aria-label="Filter by stance"
                          value={stanceFilter()}
                          onChange={(e) =>
                            setStanceFilter(e.currentTarget.value as 'all' | SpotStance)
                          }
                        >
                          <option value="all">All stances</option>
                          <option value="recommended">Recommended</option>
                          <option value="neutral">Neutral</option>
                          <option value="avoid">Avoid</option>
                        </select>
                      </div>

                      <Show when={allAttrKeysInDest().length > 0}>
                        <div class="inline-form" style={{ 'margin-bottom': '10px' }}>
                          <select
                            class="select-input compact-select"
                            aria-label="Filter by attribute key"
                            value={attrKeyFilter()}
                            onChange={(e) => setAttrKeyFilter(e.currentTarget.value)}
                          >
                            <option value="">Filter by attribute…</option>
                            <For each={allAttrKeysInDest()}>
                              {(k) => <option value={k}>{k}</option>}
                            </For>
                          </select>
                          <Show when={attrKeyFilter()}>
                            <input
                              type="text"
                              class="text-input compact-input"
                              placeholder={`Value for ${attrKeyFilter()}…`}
                              value={attrValFilter()}
                              onInput={(e) => setAttrValFilter(e.currentTarget.value)}
                            />
                          </Show>
                        </div>
                      </Show>

                      <Show
                        when={filteredSpots().length > 0}
                        fallback={
                          <p class="card-body">
                            {destSpots().length === 0
                              ? 'No spots saved for this destination yet.'
                              : 'No spots match your current filters.'}
                          </p>
                        }
                      >
                        <div class="list-stack">
                          <For each={filteredSpots()}>
                            {(spot) => {
                              const history = () => visitsForSpot(spot.id);
                              return (
                                <div
                                  id={`spot-row-${spot.id}`}
                                  class="list-row"
                                  classList={{
                                    'spot-avoid': spot.stance === 'avoid',
                                    'spot-highlight': highlightedSpotId() === spot.id,
                                  }}
                                >
                                  <div class="list-row-main">
                                    <div class="list-row-title-line">
                                      <Show when={spot.stance === 'avoid'}>
                                        <AlertTriangle
                                          size={15}
                                          style={{ color: 'var(--danger)' }}
                                          aria-hidden="true"
                                        />
                                      </Show>
                                      <span class="list-row-title">{spot.name}</span>
                                      <span class="pill">{spot.category}</span>
                                      <Show when={spot.stance === 'avoid'}>
                                        <span class="pill pill-danger">Avoid</span>
                                      </Show>
                                      <Show when={spot.estimated_cost !== null}>
                                        <span class="pill">
                                          ${spot.estimated_cost}
                                          {spot.estimated_cost_unit
                                            ? ` / ${spot.estimated_cost_unit.replace('_', ' ')}`
                                            : ''}
                                        </span>
                                      </Show>
                                      <Show when={spot.url}>
                                        <a
                                          href={spot.url}
                                          target="_blank"
                                          rel="noreferrer"
                                          class="icon-btn"
                                          title="Open link"
                                          aria-label={`Open ${spot.name} website`}
                                        >
                                          <ExternalLink size={14} />
                                        </a>
                                      </Show>
                                    </div>

                                    <Show when={spot.recommended_by || spot.address}>
                                      <div class="list-row-sub">
                                        {spot.recommended_by ? `By ${spot.recommended_by}` : ''}
                                        {spot.recommended_by && spot.address ? ' · ' : ''}
                                        {spot.address}
                                      </div>
                                    </Show>

                                    <Show when={Object.keys(spot.attributes).length > 0}>
                                      <div class="chip-list" style={{ 'margin-top': '4px' }}>
                                        <For each={Object.entries(spot.attributes)}>
                                          {([k, v]) => (
                                            <span class="pill">
                                              {k}: {v}
                                            </span>
                                          )}
                                        </For>
                                      </div>
                                    </Show>

                                    <Show when={spot.notes}>
                                      <div
                                        class="list-row-sub"
                                        style={{ 'margin-top': '4px', 'white-space': 'pre-wrap' }}
                                      >
                                        {spot.notes}
                                      </div>
                                    </Show>

                                    <Show when={history().length > 0}>
                                      <div class="chip-list" style={{ 'margin-top': '6px' }}>
                                        <For each={history()}>
                                          {(v) => (
                                            <span class="pill pill-warm">
                                              {tripsById().get(v.trip)?.name ?? 'Trip'}
                                              {v.verdict ? ` · ${v.verdict}` : ` · ${v.status}`}
                                            </span>
                                          )}
                                        </For>
                                      </div>
                                    </Show>

                                    <Show when={photosForSpot(spot.id).length > 0}>
                                      <div style={{ 'margin-top': '8px' }}>
                                        <PhotoStrip
                                          photos={photosForSpot(spot.id)}
                                          fileToken={loaded().fileToken}
                                        />
                                      </div>
                                    </Show>
                                  </div>

                                  <div class="list-row-actions">
                                    <button
                                      type="button"
                                      class="icon-btn"
                                      title="Edit spot"
                                      aria-label={`Edit ${spot.name}`}
                                      onClick={() => openEditSpot(spot)}
                                    >
                                      <Pencil size={15} />
                                    </button>
                                    <button
                                      type="button"
                                      class="icon-btn"
                                      title="Delete spot"
                                      aria-label={`Delete ${spot.name}`}
                                      disabled={busy()}
                                      onClick={() => void handleDeleteSpot(spot)}
                                    >
                                      <Trash2 size={15} />
                                    </button>
                                  </div>
                                </div>
                              );
                            }}
                          </For>
                        </div>
                      </Show>
                    </div>

                    <div class="editor-section">
                      <div class="section-label">Linked Trips ({linkedTrips().length})</div>
                      <Show
                        when={linkedTrips().length > 0}
                        fallback={
                          <p class="card-body">No trips linked to this destination yet.</p>
                        }
                      >
                        <div class="list-stack">
                          <For each={linkedTrips()}>
                            {(trip) => (
                              <A href={`/trips/${trip.id}`} class="list-row selectable-row">
                                <div class="list-row-main">
                                  <div class="list-row-title-line">
                                    <span class="list-row-title">{trip.name}</span>
                                    <span class="pill">{trip.status}</span>
                                  </div>
                                  <div class="list-row-sub">
                                    <Calendar size={12} style={{ 'margin-right': '4px' }} />
                                    {trip.start
                                      ? `${trip.start}${trip.end ? ` → ${trip.end}` : ''}`
                                      : 'Dates TBD'}
                                  </div>
                                </div>
                              </A>
                            )}
                          </For>
                        </div>
                      </Show>
                    </div>
                  </div>
                )}
              </Show>
            </div>
            </Show>
          </Show>
        )}
      </Show>
    </section>
  );
}
