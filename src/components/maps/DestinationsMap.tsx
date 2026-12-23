import L from 'leaflet';
import { MarkerClusterGroup } from 'leaflet.markercluster';
import { Show, createEffect, onCleanup, onMount } from 'solid-js';
import type { DestinationMapPin } from '@/engine';
import {
  createBasemapLayerGroup,
  createDestinationPinIcon,
  createUsgsHistoricalTopoLayer,
  createWaybackTileLayer,
  escapeHtml,
} from './leaflet-helpers';
import { createBasemapState, MapBasemapControl } from './MapBasemapControl';
import { createHistoricalImageryState, HistoricalImageryBar } from './HistoricalImageryBar';

export interface DestinationsMapProps {
  pins: DestinationMapPin[];
  unpinnedCount: number;
  onSelectDestination: (destId: string) => void;
}

export function DestinationsMap(props: DestinationsMapProps) {
  const basemap = createBasemapState('themed');
  const history = createHistoricalImageryState(basemap);
  let mapEl: HTMLDivElement | undefined;
  let map: L.Map | null = null;
  let tileLayer: L.LayerGroup | null = null;
  let waybackLayer: L.TileLayer | null = null;
  let historicalLayerKey: string | null = null;
  let clusterGroup: MarkerClusterGroup | null = null;
  let hasFittedOnce = false;

  const renderMarkers = () => {
    if (!map) return;
    if (clusterGroup) {
      map.removeLayer(clusterGroup as unknown as L.Layer);
    }

      clusterGroup = new MarkerClusterGroup({
        showCoverageOnHover: false,
        maxClusterRadius: 48,
      });

      const bounds: L.LatLngExpression[] = [];

      for(const pin of props.pins) {
      const marker = L.marker([pin.latitude, pin.longitude], {
        icon: createDestinationPinIcon(pin.isVisited),
      });

      const tripsHtml =
        pin.linkedTrips.length > 0
          ? `<ul class="hs-popup-list">${pin.linkedTrips
            .slice(0, 4)
            .map(
              (t) =>
                `<li><strong>${escapeHtml(t.name)}</strong>${t.start ? ` (${escapeHtml(t.start)})` : ''} · ${escapeHtml(t.status)}</li>`,
            )
            .join('')}</ul>`
          : '<div class="hs-popup-meta">No trips linked yet</div>';

      const popupHtml = `
        <div class="hs-popup">
          <div class="hs-popup-title">${escapeHtml(pin.destination.name)}</div>
          <div class="hs-popup-meta">
            ${pin.isVisited ? 'Visited' : 'Wishlist / Planned'} · ${pin.visitCount} visit${pin.visitCount === 1 ? '' : 's'}
          </div>
          ${tripsHtml}
          <button type="button" class="hs-popup-link" data-dest-id="${escapeHtml(pin.destination.id)}">
            Open Destination →
          </button>
        </div>
      `;

      marker.bindPopup(popupHtml);
      clusterGroup.addLayer(marker);
      bounds.push([pin.latitude, pin.longitude]);
    }

    map.addLayer(clusterGroup as unknown as L.Layer);

    if (!hasFittedOnce) {
      if (bounds.length === 1) {
        map.setView(bounds[0], 10);
        hasFittedOnce = true;
      } else if (bounds.length > 1) {
        map.fitBounds(L.latLngBounds(bounds), { padding: [36, 36], maxZoom: 12 });
        hasFittedOnce = true;
      }
    }
  };

  onMount(() => {
    if (!mapEl) return;
    map = L.map(mapEl, {
      center: [39.5, -96.5],
      zoom: 4,
    });

    tileLayer = createBasemapLayerGroup(basemap.effectiveStyle(), {
      showLabels: basemap.showLabels(),
      isOnline: basemap.isOnline(),
    }).addTo(map);

    const handlePopupClick = (e: MouseEvent) => {
      const target = (e.target as HTMLElement | null)?.closest<HTMLElement>('[data-dest-id]');
      if (target?.dataset.destId) {
        props.onSelectDestination(target.dataset.destId);
      }
    };
    mapEl.addEventListener('click', handlePopupClick);
    map.on('moveend', () => {
      if (!map) return;
      const c = map.getCenter();
      history.updateViewport(c.lat, c.lng, map.getZoom());
    });

    renderMarkers();
    requestAnimationFrame(() => map?.invalidateSize());

    onCleanup(() => {
      mapEl?.removeEventListener('click', handlePopupClick);
      map?.remove();
      map = null;
      clusterGroup = null;
      tileLayer = null;
      waybackLayer = null;
      historicalLayerKey = null;
    });
  });

  createEffect(() => {
    // Re-render markers whenever pins change
    props.pins;
    renderMarkers();
  });

  createEffect(() => {
    const style = basemap.effectiveStyle();
    const showLabels = basemap.showLabels();
    const isOnline = basemap.isOnline();
    if (!map) return;
    if (tileLayer) map.removeLayer(tileLayer);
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
    history.toggle(center?.lat ?? 39.5, center?.lng ?? -96.5, map?.getZoom() ?? 4);
  };

  const handleRefreshHistoryHere = () => {
    const center = map?.getCenter();
    if (!center || !map) return;
    void history.refreshLocalChanges(center.lat, center.lng, map.getZoom());
  };

  return (
    <div class="card detail-panel">
      <div class="toolbar">
        <div class="chip-list">
          <span class="pill">
            <span class="legend-dot legend-visited" /> Visited
          </span>
          <span class="pill">
            <span class="legend-dot legend-wishlist" /> Wishlist / Planned
          </span>
          <Show when={props.unpinnedCount > 0}>
            <span class="pill">
              {props.unpinnedCount} destination{props.unpinnedCount === 1 ? '' : 's'} without
              coordinates
            </span>
          </Show>
        </div>

        <MapBasemapControl
          style={basemap.style()}
          effectiveStyle={basemap.effectiveStyle()}
          onChangeStyle={basemap.setStyle}
          showLabels={basemap.showLabels()}
          onToggleLabels={basemap.setShowLabels}
          isOnline={basemap.isOnline()}
          showHistoryToggle
          historyActive={history.active()}
          onToggleHistory={handleToggleHistory}
        />
      </div>

      <Show when={history.active()}>
        <HistoricalImageryBar state={history} onRefreshHere={handleRefreshHistoryHere} />
      </Show>

      <div ref={mapEl} class="map-canvas map-global-canvas" />
    </div>
  );
}
