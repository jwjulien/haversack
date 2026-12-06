import L from 'leaflet';
import { createEffect, createSignal, onCleanup, onMount } from 'solid-js';
import type { Destination, SpotMapPin } from '@/engine';
import {
  createDestinationPinIcon,
  createSpotPinIcon,
  createTileLayer,
  escapeHtml,
  type MapTileStyle,
} from './leaflet-helpers';

export interface DestinationSpotsMapProps {
  destination: Destination;
  spotPins: SpotMapPin[];
  onSelectSpot: (spotId: string) => void;
}

export function DestinationSpotsMap(props: DestinationSpotsMapProps) {
  const [tileStyle, setTileStyle] = createSignal<MapTileStyle>('themed');
  let mapEl: HTMLDivElement | undefined;
  let map: L.Map | null = null;
  let tileLayer: L.TileLayer | null = null;
  let layerGroup: L.LayerGroup | null = null;

  const renderMarkers = () => {
    if (!map) return;
    if (layerGroup) map.removeLayer(layerGroup);
    layerGroup = L.layerGroup();

    const bounds: L.LatLngExpression[] = [];

    if (props.destination.latitude !== null && props.destination.longitude !== null) {
      const centerPin = L.marker([props.destination.latitude, props.destination.longitude], {
        icon: createDestinationPinIcon(false),
      });
      centerPin.bindPopup(
        `<div class="hs-popup"><div class="hs-popup-title">${escapeHtml(props.destination.name)}</div><div class="hs-popup-meta">Destination center</div></div>`,
      );
      layerGroup.addLayer(centerPin);
      bounds.push([props.destination.latitude, props.destination.longitude]);
    }

    for (const pin of props.spotPins) {
      const marker = L.marker([pin.latitude, pin.longitude], {
        icon: createSpotPinIcon(pin.spot.stance),
      });

      const recHtml = pin.spot.recommended_by
        ? `<div class="hs-popup-meta">By ${escapeHtml(pin.spot.recommended_by)}</div>`
        : '';

      marker.bindPopup(`
        <div class="hs-popup">
          <div class="hs-popup-title">${escapeHtml(pin.spot.name)}</div>
          <div class="hs-popup-meta">${escapeHtml(pin.spot.category)} · ${escapeHtml(pin.spot.stance)}</div>
          ${recHtml}
          <button type="button" class="hs-popup-link" data-spot-id="${escapeHtml(pin.spot.id)}">
            View Spot →
          </button>
        </div>
      `);

      layerGroup.addLayer(marker);
      bounds.push([pin.latitude, pin.longitude]);
    }

    map.addLayer(layerGroup);

    if (bounds.length === 1) {
      map.setView(bounds[0], 13);
    } else if (bounds.length > 1) {
      map.fitBounds(L.latLngBounds(bounds), { padding: [32, 32], maxZoom: 15 });
    }
  };

  onMount(() => {
    if (!mapEl) return;
    map = L.map(mapEl, {
      center: [42.5, -84.5],
      zoom: 11,
    });

    tileLayer = createTileLayer(tileStyle()).addTo(map);

    const handlePopupClick = (e: MouseEvent) => {
      const target = (e.target as HTMLElement | null)?.closest<HTMLElement>('[data-spot-id]');
      if (target?.dataset.spotId) {
        props.onSelectSpot(target.dataset.spotId);
      }
    };
    mapEl.addEventListener('click', handlePopupClick);

    renderMarkers();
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
    props.destination;
    props.spotPins;
    renderMarkers();
  });

  createEffect(() => {
    const style = tileStyle();
    if (!map) return;
    if (tileLayer) map.removeLayer(tileLayer);
    tileLayer = createTileLayer(style).addTo(map);
  });

  return (
    <div style={{ display: 'flex', 'flex-direction': 'column', gap: '8px' }}>
      <div class="toolbar">
        <span class="section-label" style={{ margin: 0 }}>
          Spots Map ({props.spotPins.length} pinned spot{props.spotPins.length === 1 ? '' : 's'})
        </span>
        <button
          type="button"
          class="chip"
          classList={{ active: tileStyle() === 'osm' }}
          onClick={() => setTileStyle((s) => (s === 'themed' ? 'osm' : 'themed'))}
        >
          {tileStyle() === 'osm' ? 'OSM Trails' : 'Themed Map'}
        </button>
      </div>
      <div ref={mapEl} class="map-canvas map-spots-canvas" />
    </div>
  );
}
