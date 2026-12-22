import { A } from '@solidjs/router';
import {
  ArrowDown,
  ArrowUp,
  BedDouble,
  CheckCircle2,
  Compass,
  Crosshair,
  Loader2,
  MapPin,
  Search,
  Trash2,
  X,
} from 'lucide-solid';
import { For, Show, createEffect, createSignal } from 'solid-js';
import {
  createTripWaypoint,
  destinationHref,
  normalizeApproxNights,
  type Destination,
  type DiscoveredPlace,
  type Lodging,
  type TripWaypoint,
  type Visit,
} from '@/engine';
import { fetchDiscoverSearch } from '@/lib/pb-discovery';

export interface WaypointAddBarProps {
  isOnline?: boolean;
  pinDropMode: boolean;
  onTogglePinDropMode: (active: boolean) => void;
  onAddWaypoint: (wp: TripWaypoint) => Promise<void>;
}

/**
 * Compact waypoint search + map pin-drop bar embedded directly inside the
 * Itinerary & Route Map card.
 */
export function WaypointAddBar(props: WaypointAddBarProps) {
  const [searchQuery, setSearchQuery] = createSignal('');
  const [searchResults, setSearchResults] = createSignal<DiscoveredPlace[]>([]);
  const [searching, setSearching] = createSignal(false);
  const [searchError, setSearchError] = createSignal<string | null>(null);

  const isOnline = () => props.isOnline !== false;

  const handleSearch = async (e?: Event) => {
    e?.preventDefault();
    const q = searchQuery().trim();
    if (!q) {
      setSearchResults([]);
      setSearchError(null);
      return;
    }
    if (!isOnline()) {
      setSearchError('Online connection required to search towns and regions.');
      return;
    }
    setSearching(true);
    setSearchError(null);
    try {
      const res = await fetchDiscoverSearch({ query: q });
      const results = res.items.slice(0, 6);
      setSearchResults(results);
      if (results.length === 0) {
        setSearchError(
          `No matches found for "${q}". Try a town, park, or region — or drop a pin on the map.`,
        );
      }
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : 'Place search failed.');
      setSearchResults([]);
    } finally {
      setSearching(false);
    }
  };

  const handleSelect = async (place: DiscoveredPlace) => {
    const wp = createTripWaypoint({
      label: place.name,
      latitude: place.latitude,
      longitude: place.longitude,
      approx_nights: null,
      notes: '',
    });
    setSearchQuery('');
    setSearchResults([]);
    setSearchError(null);
    await props.onAddWaypoint(wp);
  };

  return (
    <div class="map-waypoint-add-bar">
      <div class="route-sketch-add-bar">
        <form class="route-sketch-search-form" onSubmit={handleSearch}>
          <div class="route-sketch-search-wrap">
            <Search size={14} class="route-sketch-search-icon" aria-hidden="true" />
            <input
              type="text"
              class="input route-sketch-search-input"
              placeholder="Sketch a route stop (e.g. Bay City, MI or Bar Harbor, ME)…"
              value={searchQuery()}
              onInput={(e) => {
                setSearchQuery(e.currentTarget.value);
                if (!e.currentTarget.value.trim()) {
                  setSearchResults([]);
                  setSearchError(null);
                }
              }}
            />
            <Show when={searchQuery()}>
              <button
                type="button"
                class="icon-btn"
                aria-label="Clear waypoint search"
                onClick={() => {
                  setSearchQuery('');
                  setSearchResults([]);
                  setSearchError(null);
                }}
              >
                <X size={13} />
              </button>
            </Show>
          </div>
          <button
            type="submit"
            class="btn btn-primary btn-sm"
            disabled={searching() || !searchQuery().trim()}
          >
            <Show when={searching()} fallback="Add Stop">
              <Loader2 size={13} class="spin" />
            </Show>
          </button>
        </form>

        <button
          type="button"
          class="chip"
          classList={{ active: props.pinDropMode }}
          onClick={() => props.onTogglePinDropMode(!props.pinDropMode)}
          title="Click anywhere on the map below to drop a rough waypoint"
        >
          <Crosshair size={13} />
          <span>{props.pinDropMode ? 'Done dropping pins' : 'Drop pin on map'}</span>
        </button>
      </div>

      <Show when={props.pinDropMode}>
        <div class="route-sketch-pindrop-banner">
          <Crosshair size={14} />
          <span>
            Click anywhere on the map below to drop a rough waypoint. Click &ldquo;Done dropping
            pins&rdquo; when finished.
          </span>
        </div>
      </Show>

      <Show when={searchError()}>
        {(msg) => (
          <div class="list-row-sub" style={{ color: 'var(--accent-warm)' }}>
            {msg()}
          </div>
        )}
      </Show>

      <Show when={searchResults().length > 0}>
        <div class="route-sketch-results">
          <For each={searchResults()}>
            {(place) => (
              <button
                type="button"
                class="route-sketch-result-item"
                onClick={() => void handleSelect(place)}
              >
                <MapPin size={14} class="kind-icon" />
                <div class="route-sketch-result-text">
                  <span class="route-sketch-result-name">{place.name}</span>
                  <Show when={place.address}>
                    <span class="list-row-sub">{place.address}</span>
                  </Show>
                </div>
                <span class="pill pill-accent">+ Add</span>
              </button>
            )}
          </For>
        </div>
      </Show>
    </div>
  );
}

export interface WaypointChapterCardProps {
  waypoint: TripWaypoint;
  index: number;
  totalWaypoints: number;
  legMilesFromPrev: number | null;
  visits: Array<{ visit: Visit; destination: Destination | null }>;
  coveredByLodging: Lodging | null;
  canEdit: boolean;
  busy: boolean;
  onPatchWaypoint: (
    id: string,
    patch: Partial<Pick<TripWaypoint, 'label' | 'approx_nights' | 'notes'>>,
  ) => Promise<void>;
  onMove: (index: number, delta: -1 | 1) => Promise<void>;
  onRemove: (id: string) => Promise<void>;
  onDiscoverNear: (wp: TripWaypoint) => void;
  onConvertToLodging: (wp: TripWaypoint) => void;
}

/**
 * First-class rough-stop chapter rendered directly inside the By Home Base itinerary flow,
 * grouping nearby unscheduled Visits and offering 1-click Discovery and Lodging graduation.
 */
export function WaypointChapterCard(props: WaypointChapterCardProps) {
  const [label, setLabel] = createSignal(props.waypoint.label);
  const [nights, setNights] = createSignal<string>(
    props.waypoint.approx_nights !== null ? String(props.waypoint.approx_nights) : '',
  );
  const [notes, setNotes] = createSignal(props.waypoint.notes);

  createEffect(() => {
    setLabel(props.waypoint.label);
    setNights(props.waypoint.approx_nights !== null ? String(props.waypoint.approx_nights) : '');
    setNotes(props.waypoint.notes);
  });

  const commitIfChanged = async () => {
    const trimmedLabel = label().trim() || `Waypoint ${props.index + 1}`;
    const trimmedNotes = notes().trim();
    const parsedNights = nights().trim() === '' ? null : normalizeApproxNights(nights());
    if (
      trimmedLabel === props.waypoint.label &&
      trimmedNotes === props.waypoint.notes &&
      parsedNights === props.waypoint.approx_nights
    ) {
      return;
    }
    await props.onPatchWaypoint(props.waypoint.id, {
      label: trimmedLabel,
      approx_nights: parsedNights,
      notes: trimmedNotes,
    });
  };

  return (
    <>
      <Show when={props.legMilesFromPrev !== null && props.legMilesFromPrev > 0}>
        <div class="route-sketch-leg-connector">
          <span>↓ ~{props.legMilesFromPrev!.toLocaleString()} mi straight-line</span>
        </div>
      </Show>

      <div class="card editor-card itinerary-chapter itinerary-waypoint-chapter">
        <div class="itinerary-waypoint-header">
          <div class="itinerary-waypoint-title-group">
            <span
              class="route-sketch-badge"
              title={`${props.waypoint.latitude.toFixed(4)}, ${props.waypoint.longitude.toFixed(4)}`}
            >
              W{props.index + 1}
            </span>

            <Show
              when={props.canEdit}
              fallback={
                <div class="route-sketch-readonly">
                  <h3 class="card-title" style={{ margin: 0 }}>
                    {props.waypoint.label}
                  </h3>
                  <span class="pill pill-warm">Rough Stop</span>
                  <Show when={props.waypoint.approx_nights && props.waypoint.approx_nights > 0}>
                    <span class="pill">~{props.waypoint.approx_nights}n</span>
                  </Show>
                  <Show when={props.waypoint.notes}>
                    <span class="list-row-sub">{props.waypoint.notes}</span>
                  </Show>
                </div>
              }
            >
              <input
                type="text"
                class="input route-sketch-label-input"
                aria-label={`Waypoint ${props.index + 1} name`}
                value={label()}
                onInput={(e) => setLabel(e.currentTarget.value)}
                onBlur={() => void commitIfChanged()}
              />

              <label class="route-sketch-nights-wrap" title="Optional rough stay length">
                <span>~</span>
                <input
                  type="number"
                  min="0"
                  max="99"
                  class="input route-sketch-nights-input"
                  placeholder="0"
                  aria-label={`Approximate nights at ${props.waypoint.label}`}
                  value={nights()}
                  onInput={(e) => setNights(e.currentTarget.value)}
                  onBlur={() => void commitIfChanged()}
                />
                <span>n</span>
              </label>

              <input
                type="text"
                class="input route-sketch-notes-input"
                placeholder="Optional note…"
                aria-label={`Notes for ${props.waypoint.label}`}
                value={notes()}
                onInput={(e) => setNotes(e.currentTarget.value)}
                onBlur={() => void commitIfChanged()}
              />
            </Show>
          </div>

          <div class="route-sketch-actions">
            <button
              type="button"
              class="btn btn-sm"
              title="Discover nearby places anchored to this stop"
              onClick={() => props.onDiscoverNear(props.waypoint)}
            >
              <Compass size={13} />
              <span>Discover</span>
            </button>

            <Show when={props.canEdit}>
              <button
                type="button"
                class="btn btn-sm"
                title="Create a Lodging stay prefilled with this waypoint's name and coordinates"
                onClick={() => props.onConvertToLodging(props.waypoint)}
              >
                <BedDouble size={13} />
                <span>Add Lodging</span>
              </button>
              <button
                type="button"
                class="icon-btn"
                title="Move up"
                aria-label={`Move ${props.waypoint.label} up`}
                disabled={props.index === 0 || props.busy}
                onClick={() => void props.onMove(props.index, -1)}
              >
                <ArrowUp size={13} />
              </button>
              <button
                type="button"
                class="icon-btn"
                title="Move down"
                aria-label={`Move ${props.waypoint.label} down`}
                disabled={props.index === props.totalWaypoints - 1 || props.busy}
                onClick={() => void props.onMove(props.index, 1)}
              >
                <ArrowDown size={13} />
              </button>
              <button
                type="button"
                class="icon-btn icon-btn-danger"
                title="Remove waypoint"
                aria-label={`Remove ${props.waypoint.label}`}
                disabled={props.busy}
                onClick={() => void props.onRemove(props.waypoint.id)}
              >
                <Trash2 size={13} />
              </button>
            </Show>
          </div>
        </div>

        <Show when={props.coveredByLodging}>
          {(lodging) => (
            <div class="itinerary-waypoint-covered">
              <div class="readiness-text">
                <CheckCircle2 size={14} aria-hidden="true" />
                <span>
                  Covered by booked/planned stay <strong>{lodging().name}</strong> nearby.
                </span>
              </div>
              <Show when={props.canEdit}>
                <button
                  type="button"
                  class="btn btn-sm"
                  disabled={props.busy}
                  onClick={() => void props.onRemove(props.waypoint.id)}
                >
                  Dismiss waypoint
                </button>
              </Show>
            </div>
          )}
        </Show>

        <Show
          when={props.visits.length > 0}
          fallback={
            <p class="list-row-sub" style={{ margin: 0 }}>
              No places saved near this stop yet — use <strong>Discover</strong> to find things to
              do around {props.waypoint.label}.
            </p>
          }
        >
          <div class="itinerary-item-list">
            <For each={props.visits}>
              {(item) => (
                <div class="itinerary-item-row">
                  <MapPin size={14} class="kind-icon" aria-hidden="true" />
                  <Show
                    when={item.destination}
                    fallback={<span class="itinerary-item-title">Place Visit</span>}
                  >
                    {(d) => (
                      <A
                        href={destinationHref(d().id)}
                        class="itinerary-item-title inline-place-link"
                        title={`Open ${d().name} in Places`}
                      >
                        {d().name}
                      </A>
                    )}
                  </Show>
                  <span class="pill" classList={{ 'pill-accent': item.visit.status === 'visited' }}>
                    {item.visit.status}
                  </span>
                  <Show when={item.visit.verdict}>
                    <span class="pill pill-warm">{item.visit.verdict}</span>
                  </Show>
                </div>
              )}
            </For>
          </div>
        </Show>
      </div>
    </>
  );
}
