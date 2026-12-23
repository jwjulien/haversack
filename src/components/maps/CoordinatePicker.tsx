import L from 'leaflet';
import { CircleDot, MapPin, Search, X } from 'lucide-solid';
import { For, Show, createEffect, createMemo, createSignal, onCleanup, onMount } from 'solid-js';
import {
  formatRadiusLabel,
  parseCoordinatePair,
  PLACE_RADIUS_PRESETS_M,
  type DistanceUnitSystem,
} from '@/engine';
import {
  createBasemapLayerGroup,
  createPickerPinIcon,
  createUsgsHistoricalTopoLayer,
  createWaybackTileLayer,
  searchPlaceNominatim,
} from './leaflet-helpers';
import { createBasemapState, MapBasemapControl } from './MapBasemapControl';
import { createHistoricalImageryState, HistoricalImageryBar } from './HistoricalImageryBar';

export interface CoordinatePickerProps {
  id?: string;
  label?: string;
  coordsText: string;
  initialCenter?: { latitude: number; longitude: number } | null;
  onChangeText: (nextText: string) => void;
  /** Enables the optional Geo-Zone radius slider & live Leaflet circle preview. */
  enableRadius?: boolean;
  /** Explicit radius in meters (`null` = fall back to `defaultRadiusMeters`). */
  radiusMeters?: number | null;
  /** Category-based default radius in meters shown when `radiusMeters` is null. */
  defaultRadiusMeters?: number;
  /** Quick preset values in meters. */
  radiusPresets?: readonly number[];
  /** Min/max slider bounds in meters (logarithmic scale). */
  minRadiusMeters?: number;
  maxRadiusMeters?: number;
  onChangeRadius?: (nextMeters: number | null) => void;
}

const DEFAULT_CENTER: [number, number] = [42.5, -84.5];

function formatPair(lat: number, lng: number): string {
  return `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
}

/** Maps a meter value onto a 0..1000 logarithmic slider position. */
function metersToSlider(meters: number, minM: number, maxM: number): number {
  const clamped = Math.max(minM, Math.min(maxM, meters));
  const ratio = (Math.log(clamped) - Math.log(minM)) / (Math.log(maxM) - Math.log(minM));
  return Math.round(ratio * 1000);
}

/** Maps a 0..1000 logarithmic slider position back to rounded meters. */
function sliderToMeters(pos: number, minM: number, maxM: number): number {
  const ratio = Math.max(0, Math.min(1, pos / 1000));
  const raw = Math.exp(Math.log(minM) + ratio * (Math.log(maxM) - Math.log(minM)));
  if (raw < 200) return Math.round(raw / 10) * 10;
  if (raw < 1_000) return Math.round(raw / 25) * 25;
  if (raw < 5_000) return Math.round(raw / 50) * 50;
  return Math.round(raw / 250) * 250;
}

export function CoordinatePicker(props: CoordinatePickerProps) {
  const basemap = createBasemapState('themed');
  const history = createHistoricalImageryState(basemap);
  const [unitSystem, setUnitSystem] = createSignal<DistanceUnitSystem>('imperial');
  const [searchQuery, setSearchQuery] = createSignal('');
  const [searching, setSearching] = createSignal(false);
  const [searchError, setSearchError] = createSignal<string | null>(null);
  const [showMap, setShowMap] = createSignal(true);

  let mapEl: HTMLDivElement | undefined;
  let map: L.Map | null = null;
  let tileLayer: L.LayerGroup | null = null;
  let waybackLayer: L.TileLayer | null = null;
  let historicalLayerKey: string | null = null;
  let marker: L.Marker | null = null;
  let radiusCircle: L.Circle | null = null;

  const parsedCoords = createMemo(() => parseCoordinatePair(props.coordsText));
  const defaultRadiusM = () => props.defaultRadiusMeters ?? 250;
  const minRadiusM = () => props.minRadiusMeters ?? 25;
  const maxRadiusM = () => props.maxRadiusMeters ?? 15_000;
  const presets = () => props.radiusPresets ?? PLACE_RADIUS_PRESETS_M;

  const effectiveRadiusM = createMemo(() => {
    const custom = props.radiusMeters;
    if (typeof custom === 'number' && Number.isFinite(custom) && custom > 0) {
      return custom;
    }
    return defaultRadiusM();
  });

  const isCustomRadius = createMemo(
    () => typeof props.radiusMeters === 'number' && props.radiusMeters > 0,
  );

  const syncRadiusCircle = (lat: number | null, lng: number | null) => {
    if (!map) return;
    if (!props.enableRadius || lat === null || lng === null) {
      if (radiusCircle) {
        map.removeLayer(radiusCircle);
        radiusCircle = null;
      }
      return;
    }

    const r = effectiveRadiusM();
    const custom = isCustomRadius();
    const style: L.CircleOptions = {
      radius: r,
      color: custom ? '#7fb069' : '#9aa89b',
      weight: custom ? 2 : 1.5,
      dashArray: custom ? undefined : '6 5',
      fillColor: custom ? '#7fb069' : '#9aa89b',
      fillOpacity: custom ? 0.18 : 0.1,
      interactive: false,
    };

    if (!radiusCircle) {
      radiusCircle = L.circle([lat, lng], style).addTo(map);
    } else {
      radiusCircle.setLatLng([lat, lng]);
      radiusCircle.setRadius(r);
      radiusCircle.setStyle(style);
    }
  };

  const setPin = (lat: number, lng: number, panToPin = false) => {
    if (!map) return;
    const latlng: [number, number] = [lat, lng];
    if (!marker) {
      marker = L.marker(latlng, {
        draggable: true,
        icon: createPickerPinIcon(),
      }).addTo(map);
      marker.on('drag', () => {
        const pos = marker?.getLatLng();
        if (pos) syncRadiusCircle(pos.lat, pos.lng);
      });
      marker.on('dragend', () => {
        const pos = marker?.getLatLng();
        if (pos) {
          props.onChangeText(formatPair(pos.lat, pos.lng));
          syncRadiusCircle(pos.lat, pos.lng);
        }
      });
    } else {
      marker.setLatLng(latlng);
    }
    syncRadiusCircle(lat, lng);
    if (panToPin) {
      map.setView(latlng, Math.max(map.getZoom(), 11));
    }
  };

  const clearMarker = () => {
    if (marker && map) {
      map.removeLayer(marker);
      marker = null;
    }
    syncRadiusCircle(null, null);
  };

  onMount(() => {
    if (!mapEl) return;
    const parsed = parseCoordinatePair(props.coordsText);
    const center: [number, number] = parsed
      ? [parsed.latitude, parsed.longitude]
      : props.initialCenter
        ? [props.initialCenter.latitude, props.initialCenter.longitude]
        : DEFAULT_CENTER;
    const zoom = parsed ? 12 : props.initialCenter ? 10 : 4;

    map = L.map(mapEl, {
      center,
      zoom,
      zoomControl: true,
    });

    tileLayer = createBasemapLayerGroup(basemap.effectiveStyle(), {
      showLabels: basemap.showLabels(),
      isOnline: basemap.isOnline(),
    }).addTo(map);

    if (parsed) {
      setPin(parsed.latitude, parsed.longitude, false);
    }

    map.on('click', (e: L.LeafletMouseEvent) => {
      const lat = Number(e.latlng.lat.toFixed(5));
      const lng = Number(e.latlng.lng.toFixed(5));
      setPin(lat, lng, false);
      props.onChangeText(formatPair(lat, lng));
    });
    map.on('moveend', () => {
      if (!map) return;
      const c = map.getCenter();
      history.updateViewport(c.lat, c.lng, map.getZoom());
    });

    // Ensure proper sizing once container lays out
    requestAnimationFrame(() => map?.invalidateSize());

    onCleanup(() => {
      map?.remove();
      map = null;
      marker = null;
      radiusCircle = null;
      tileLayer = null;
    });
  });

  // Sync manual text edits -> marker & circle position
  createEffect(() => {
    const parsed = parsedCoords();
    if (!map) return;
    if (parsed) {
      setPin(parsed.latitude, parsed.longitude, false);
    } else if (props.coordsText.trim() === '') {
      clearMarker();
      if (props.enableRadius && props.radiusMeters !== null && props.radiusMeters !== undefined) {
        props.onChangeRadius?.(null);
      }
    }
  });

  // Sync radius changes -> live Leaflet circle
  createEffect(() => {
    effectiveRadiusM();
    isCustomRadius();
    const parsed = parsedCoords();
    if (parsed) {
      syncRadiusCircle(parsed.latitude, parsed.longitude);
    } else {
      syncRadiusCircle(null, null);
    }
  });

  // Sync tile style toggle
  createEffect(() => {
    const style = basemap.effectiveStyle();
    const showLabels = basemap.showLabels();
    const isOnline = basemap.isOnline();
    if (!map) return;
    if (tileLayer) {
      map.removeLayer(tileLayer);
    }
    tileLayer = createBasemapLayerGroup(style, { showLabels, isOnline }).addTo(map);
  });

  createEffect(() => {
    const active = history.active();
    const mode = history.sourceMode();
    const rel = history.selectedRelease();
    const era = history.topoEra();
    const opacity = history.opacity();
    if (!map) return;

    const nextKey = !active
      ? null
      : mode === 'usgs_topo'
        ? `usgs_topo:${era}`
        : rel
          ? `wayback:${rel.releaseNum}`
          : null;

    if (!nextKey) {
      if (waybackLayer) {
        map.removeLayer(waybackLayer);
        waybackLayer = null;
        historicalLayerKey = null;
      }
      return;
    }
    if (waybackLayer && historicalLayerKey === nextKey) {
      waybackLayer.setOpacity(opacity);
      return;
    }
    if (waybackLayer) map.removeLayer(waybackLayer);
    waybackLayer =
      mode === 'usgs_topo'
        ? createUsgsHistoricalTopoLayer(era, opacity).addTo(map)
        : createWaybackTileLayer(rel!, opacity).addTo(map);
    historicalLayerKey = nextKey;
  });

  const handleToggleHistory = () => {
    const center = map?.getCenter();
    history.toggle(center?.lat ?? DEFAULT_CENTER[0], center?.lng ?? DEFAULT_CENTER[1], map?.getZoom() ?? 12);
  };

  const handleRefreshHistoryHere = () => {
    const center = map?.getCenter();
    if (!center || !map) return;
    void history.refreshLocalChanges(center.lat, center.lng, map.getZoom());
  };

  const handleSearchPlace = async () => {
    const q = searchQuery().trim();
    if (!q) return;
    setSearchError(null);
    setSearching(true);
    try {
      const found = await searchPlaceNominatim(q);
      if (!found) {
        setSearchError('No matching place found. Try a more specific city or park name.');
        return;
      }
      setPin(found.latitude, found.longitude, true);
      props.onChangeText(formatPair(found.latitude, found.longitude));
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : 'Place lookup failed.');
    } finally {
      setSearching(false);
    }
  };

  return (
    <div class="coord-picker">
      <div class="toolbar" style={{ gap: '8px' }}>
        <label
          for={props.id}
          style={{ 'font-size': '0.88rem', 'font-weight': 600, color: 'var(--text-secondary)' }}
        >
          {props.label ?? 'Coordinates (optional "lat, lng")'}
        </label>
        <div class="header-actions">
          <Show when={showMap()}>
            <MapBasemapControl
              style={basemap.style()}
              effectiveStyle={basemap.effectiveStyle()}
              onChangeStyle={basemap.setStyle}
              showLabels={basemap.showLabels()}
              onToggleLabels={basemap.setShowLabels}
              isOnline={basemap.isOnline()}
              compact
              showHistoryToggle
              historyActive={history.active()}
              onToggleHistory={handleToggleHistory}
            />
          </Show>
          <button
            type="button"
            class="chip"
            classList={{ active: showMap() }}
            onClick={() => {
              setShowMap((v) => !v);
              requestAnimationFrame(() => map?.invalidateSize());
            }}
          >
            <MapPin size={13} style={{ 'margin-right': '4px' }} />
            {showMap() ? 'Hide Map' : 'Pick on Map'}
          </button>
        </div>
      </div>

      <div class="inline-form">
        <input
          id={props.id}
          type="text"
          class="text-input compact-input"
          placeholder="Click map or paste e.g. 45.4744, -84.6669"
          value={props.coordsText}
          onInput={(e) => props.onChangeText(e.currentTarget.value)}
        />
        <Show when={props.coordsText.trim()}>
          <button
            type="button"
            class="icon-btn"
            title="Clear coordinates"
            aria-label="Clear coordinates"
            onClick={() => {
              props.onChangeText('');
              props.onChangeRadius?.(null);
              clearMarker();
            }}
          >
            <X size={15} />
          </button>
        </Show>
      </div>

      <div
        style={{
          display: showMap() ? 'flex' : 'none',
          'flex-direction': 'column',
          gap: '8px',
        }}
      >
        <div class="inline-form">
          <div class="search-wrap" style={{ 'min-height': '36px' }}>
            <Search size={14} aria-hidden="true" />
            <input
              type="text"
              class="search-input"
              placeholder="Search a place to drop pin (e.g. Burt Lake State Park, MI)…"
              value={searchQuery()}
              onInput={(e) => setSearchQuery(e.currentTarget.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void handleSearchPlace();
                }
              }}
            />
          </div>
          <button
            type="button"
            class="btn btn-sm"
            disabled={searching()}
            onClick={() => void handleSearchPlace()}
          >
            {searching() ? 'Finding…' : 'Find'}
          </button>
        </div>

        <Show when={searchError()}>
          {(msg) => <div class="form-error">{msg()}</div>}
        </Show>

        <Show when={history.active()}>
          <HistoricalImageryBar state={history} onRefreshHere={handleRefreshHistoryHere} />
        </Show>

        <div ref={mapEl} class="map-canvas map-picker-canvas" />
        <span class="list-row-sub">
          Click anywhere on the map to drop a pin, or drag the pin to fine-tune.
        </span>
      </div>

      <Show when={props.enableRadius && parsedCoords()}>
        <div class="coord-radius-panel">
          <div class="row-between" style={{ gap: '8px', 'flex-wrap': 'wrap' }}>
            <span class="coord-radius-title">
              <CircleDot size={14} aria-hidden="true" />
              Zone Radius:{' '}
              <strong>
                {formatRadiusLabel(effectiveRadiusM(), unitSystem())}
              </strong>
              <span class="field-hint" style={{ 'margin-left': '6px' }}>
                ({formatRadiusLabel(
                  effectiveRadiusM(),
                  unitSystem() === 'imperial' ? 'metric' : 'imperial',
                )}
                {isCustomRadius() ? '' : ' · default'})
              </span>
            </span>
            <button
              type="button"
              class="chip"
              onClick={() =>
                setUnitSystem((u) => (u === 'imperial' ? 'metric' : 'imperial'))
              }
            >
              {unitSystem() === 'imperial' ? 'mi / ft' : 'km / m'}
            </button>
          </div>

          <input
            type="range"
            class="coord-radius-slider"
            min="0"
            max="1000"
            step="5"
            aria-label="Zone radius"
            value={metersToSlider(effectiveRadiusM(), minRadiusM(), maxRadiusM())}
            onInput={(e) => {
              const meters = sliderToMeters(
                Number(e.currentTarget.value),
                minRadiusM(),
                maxRadiusM(),
              );
              props.onChangeRadius?.(meters);
            }}
          />

          <div class="chip-list">
            <button
              type="button"
              class="chip"
              classList={{ active: !isCustomRadius() }}
              onClick={() => props.onChangeRadius?.(null)}
            >
              Default ({formatRadiusLabel(defaultRadiusM(), unitSystem())})
            </button>
            <For each={presets()}>
              {(presetM) => (
                <button
                  type="button"
                  class="chip"
                  classList={{ active: isCustomRadius() && props.radiusMeters === presetM }}
                  onClick={() => props.onChangeRadius?.(presetM)}
                >
                  {formatRadiusLabel(presetM, unitSystem())}
                </button>
              )}
            </For>
          </div>
        </div>
      </Show>
    </div>
  );
}
