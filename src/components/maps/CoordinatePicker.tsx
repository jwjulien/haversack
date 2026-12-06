import L from 'leaflet';
import { MapPin, Search, X } from 'lucide-solid';
import { Show, createEffect, createSignal, onCleanup, onMount } from 'solid-js';
import { parseCoordinatePair } from '@/engine';
import {
  createPickerPinIcon,
  createTileLayer,
  searchPlaceNominatim,
  type MapTileStyle,
} from './leaflet-helpers';

export interface CoordinatePickerProps {
  id?: string;
  label?: string;
  coordsText: string;
  initialCenter?: { latitude: number; longitude: number } | null;
  onChangeText: (nextText: string) => void;
}

const DEFAULT_CENTER: [number, number] = [42.5, -84.5];

function formatPair(lat: number, lng: number): string {
  return `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
}

export function CoordinatePicker(props: CoordinatePickerProps) {
  const [tileStyle, setTileStyle] = createSignal<MapTileStyle>('themed');
  const [searchQuery, setSearchQuery] = createSignal('');
  const [searching, setSearching] = createSignal(false);
  const [searchError, setSearchError] = createSignal<string | null>(null);
  const [showMap, setShowMap] = createSignal(true);

  let mapEl: HTMLDivElement | undefined;
  let map: L.Map | null = null;
  let tileLayer: L.TileLayer | null = null;
  let marker: L.Marker | null = null;

  const setPin = (lat: number, lng: number, panToPin = false) => {
    if (!map) return;
    const latlng: [number, number] = [lat, lng];
    if (!marker) {
      marker = L.marker(latlng, {
        draggable: true,
        icon: createPickerPinIcon(),
      }).addTo(map);
      marker.on('dragend', () => {
        const pos = marker?.getLatLng();
        if (pos) {
          props.onChangeText(formatPair(pos.lat, pos.lng));
        }
      });
    } else {
      marker.setLatLng(latlng);
    }
    if (panToPin) {
      map.setView(latlng, Math.max(map.getZoom(), 11));
    }
  };

  const clearMarker = () => {
    if (marker && map) {
      map.removeLayer(marker);
      marker = null;
    }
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

    tileLayer = createTileLayer(tileStyle()).addTo(map);

    if (parsed) {
      setPin(parsed.latitude, parsed.longitude, false);
    }

    map.on('click', (e: L.LeafletMouseEvent) => {
      const lat = Number(e.latlng.lat.toFixed(5));
      const lng = Number(e.latlng.lng.toFixed(5));
      setPin(lat, lng, false);
      props.onChangeText(formatPair(lat, lng));
    });

    // Ensure proper sizing once container lays out
    requestAnimationFrame(() => map?.invalidateSize());

    onCleanup(() => {
      map?.remove();
      map = null;
      marker = null;
      tileLayer = null;
    });
  });

  // Sync manual text edits -> marker position
  createEffect(() => {
    const parsed = parseCoordinatePair(props.coordsText);
    if (!map) return;
    if (parsed) {
      setPin(parsed.latitude, parsed.longitude, false);
    } else if (props.coordsText.trim() === '') {
      clearMarker();
    }
  });

  // Sync tile style toggle
  createEffect(() => {
    const style = tileStyle();
    if (!map) return;
    if (tileLayer) {
      map.removeLayer(tileLayer);
    }
    tileLayer = createTileLayer(style).addTo(map);
  });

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
        <label for={props.id} style={{ 'font-size': '0.88rem', 'font-weight': 600, color: 'var(--text-secondary)' }}>
          {props.label ?? 'Coordinates (optional "lat, lng")'}
        </label>
        <div class="header-actions">
          <button
            type="button"
            class="chip"
            classList={{ active: tileStyle() === 'osm' }}
            onClick={() => setTileStyle((s) => (s === 'themed' ? 'osm' : 'themed'))}
          >
            {tileStyle() === 'osm' ? 'OSM Trails' : 'Themed Map'}
          </button>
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
              clearMarker();
            }}
          >
            <X size={15} />
          </button>
        </Show>
      </div>

      <div style={{ display: showMap() ? 'flex' : 'none', 'flex-direction': 'column', gap: '8px' }}>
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

        <div ref={mapEl} class="map-canvas map-picker-canvas" />
        <span class="list-row-sub">Click anywhere on the map to drop a pin, or drag the pin to fine-tune.</span>
      </div>
    </div>
  );
}
