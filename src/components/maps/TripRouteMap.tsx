import L from 'leaflet';
import { For, Show, createEffect, createSignal, onCleanup, onMount } from 'solid-js';
import type { MappedRouteStop, Spot, Visit } from '@/engine';
import {
  createRouteStopIcon,
  createTileLayer,
  escapeHtml,
  type MapTileStyle,
} from './leaflet-helpers';

export interface TripRouteMapProps {
  stops: MappedRouteStop[];
  unmappedVisits: Visit[];
  spotsById: Map<string, Spot>;
  onOpenSpot: (destinationId: string, spotId: string) => void;
}

export function TripRouteMap(props: TripRouteMapProps) {
  const [tileStyle, setTileStyle] = createSignal<MapTileStyle>('themed');
  let mapEl: HTMLDivElement | undefined;
  let map: L.Map | null = null;
  let tileLayer: L.TileLayer | null = null;
  let layerGroup: L.LayerGroup | null = null;

  const renderRoute = () => {
    if (!map) return;
    if (layerGroup) map.removeLayer(layerGroup);
    layerGroup = L.layerGroup();

    const latlngs: L.LatLngExpression[] = [];

    for (const stop of props.stops) {
      const pos: [number, number] = [stop.latitude, stop.longitude];
      latlngs.push(pos);

      const marker = L.marker(pos, {
        icon: createRouteStopIcon(stop.stopNumber, stop.visit.status === 'visited'),
      });

      const dateLine = stop.visit.date
        ? `${escapeHtml(stop.visit.date)}${stop.visit.time ? ` · ${escapeHtml(stop.visit.time)}` : ''}`
        : 'Unscheduled';

      const verdictHtml = stop.visit.verdict
        ? ` · <strong>${escapeHtml(stop.visit.verdict)}</strong>`
        : '';

      const fallbackHtml = stop.inheritedFromDestination
        ? `<div class="hs-popup-meta">Using ${escapeHtml(stop.destination?.name ?? 'destination')} coordinates</div>`
        : '';

      marker.bindPopup(`
        <div class="hs-popup">
          <div class="hs-popup-title">#${stop.stopNumber} ${escapeHtml(stop.spot.name)}</div>
          <div class="hs-popup-meta">${dateLine} · ${escapeHtml(stop.visit.status)}${verdictHtml}</div>
          ${fallbackHtml}
          <button type="button" class="hs-popup-link" data-dest="${escapeHtml(stop.spot.destination)}" data-spot="${escapeHtml(stop.spot.id)}">
            View Spot →
          </button>
        </div>
      `);

      layerGroup.addLayer(marker);
    }

    if (latlngs.length > 1) {
      L.polyline(latlngs, {
        color: '#e0a458',
        weight: 3,
        opacity: 0.85,
        dashArray: '6, 6',
      }).addTo(layerGroup);
    }

    map.addLayer(layerGroup);

    if (latlngs.length === 1) {
      map.setView(latlngs[0], 11);
    } else if (latlngs.length > 1) {
      map.fitBounds(L.latLngBounds(latlngs), { padding: [36, 36], maxZoom: 13 });
    }
  };

  onMount(() => {
    if (!mapEl) return;
    map = L.map(mapEl, {
      center: [39.5, -96.5],
      zoom: 4,
    });

    tileLayer = createTileLayer(tileStyle()).addTo(map);

    const handlePopupClick = (e: MouseEvent) => {
      const target = (e.target as HTMLElement | null)?.closest<HTMLElement>('[data-spot]');
      if (target?.dataset.dest && target.dataset.spot) {
        props.onOpenSpot(target.dataset.dest, target.dataset.spot);
      }
    };
    mapEl.addEventListener('click', handlePopupClick);

    renderRoute();
    requestAnimationFrame(() => map?.invalidateSize());

    onCleanup(() => {
      mapEl?.removeEventListener('click', handlePopupClick);
      map?.remove();
      map = null;
      layerGroup = null;
      tileLayer = null;
    });
  });

  createEffect(() => {
    props.stops;
    renderRoute();
  });

  createEffect(() => {
    const style = tileStyle();
    if (!map) return;
    if (tileLayer) map.removeLayer(tileLayer);
    tileLayer = createTileLayer(style).addTo(map);
  });

  return (
    <div style={{ display: 'flex', 'flex-direction': 'column', gap: '10px' }}>
      <div class="toolbar">
        <div class="chip-list">
          <span class="pill">
            <span class="legend-dot legend-visited" /> Visited
          </span>
          <span class="pill">
            <span class="legend-dot legend-wishlist" /> Planned
          </span>
          <span class="pill">{props.stops.length} mapped stop{props.stops.length === 1 ? '' : 's'}</span>
        </div>

        <button
          type="button"
          class="chip"
          classList={{ active: tileStyle() === 'osm' }}
          onClick={() => setTileStyle((s) => (s === 'themed' ? 'osm' : 'themed'))}
        >
          {tileStyle() === 'osm' ? 'OSM Trails' : 'Themed Map'}
        </button>
      </div>

      <Show
        when={props.stops.length > 0}
        fallback={
          <div class="empty-state" style={{ padding: '16px' }}>
            Add coordinates to your trip&apos;s Destinations or Spots to visualize the route map.
          </div>
        }
      >
        <div ref={mapEl} class="map-canvas map-route-canvas" />
      </Show>

      <Show when={props.unmappedVisits.length > 0}>
        <div class="list-row-sub">
          <strong>Not mapped (no coordinates):</strong>{' '}
          <For each={props.unmappedVisits}>
            {(v, idx) => (
              <span>
                {idx() > 0 ? ', ' : ''}
                {props.spotsById.get(v.spot)?.name ?? 'Spot'}
              </span>
            )}
          </For>
        </div>
      </Show>
    </div>
  );
}
