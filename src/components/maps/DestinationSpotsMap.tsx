import L from 'leaflet';
import { CircleDot } from 'lucide-solid';
import { createEffect, createSignal, onCleanup, onMount } from 'solid-js';
import {
  formatRadiusLabel,
  resolveEffectiveRadiusMeters,
  type Destination,
  type SpotMapPin,
} from '@/engine';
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
  const [showZones, setShowZones] = createSignal(false);
  let mapEl: HTMLDivElement | undefined;
  let map: L.Map | null = null;
  let tileLayer: L.TileLayer | null = null;
  let layerGroup: L.LayerGroup | null = null;
  let zonesLayerGroup: L.LayerGroup | null = null;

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

  const renderZones = () => {
    if (!map) return;
    if (zonesLayerGroup) {
      map.removeLayer(zonesLayerGroup);
      zonesLayerGroup = null;
    }
    if (!showZones()) return;

    zonesLayerGroup = L.layerGroup();

    if (props.destination.latitude !== null && props.destination.longitude !== null) {
      const { radiusM, isDefault } = resolveEffectiveRadiusMeters({
        kind: 'destination',
        entity: props.destination,
      });
      const circle = L.circle([props.destination.latitude, props.destination.longitude], {
        radius: radiusM,
        color: '#6c9bcf',
        weight: isDefault ? 1.5 : 2,
        dashArray: isDefault ? '6 5' : undefined,
        fillColor: '#6c9bcf',
        fillOpacity: 0.08,
      });
      circle.bindTooltip(
        `${props.destination.name} · ${formatRadiusLabel(radiusM, 'imperial')} (${formatRadiusLabel(radiusM, 'metric')}${isDefault ? ' default' : ''})`,
      );
      zonesLayerGroup.addLayer(circle);
    }

    for (const pin of props.spotPins) {
      const { radiusM, isDefault } = resolveEffectiveRadiusMeters({
        kind: 'spot',
        entity: pin.spot,
      });
      const circle = L.circle([pin.latitude, pin.longitude], {
        radius: radiusM,
        color: isDefault ? '#9aa89b' : '#7fb069',
        weight: isDefault ? 1.5 : 2,
        dashArray: isDefault ? '5 4' : undefined,
        fillColor: isDefault ? '#9aa89b' : '#7fb069',
        fillOpacity: isDefault ? 0.1 : 0.18,
      });
      circle.bindTooltip(
        `${pin.spot.name} · ${formatRadiusLabel(radiusM, 'imperial')} (${formatRadiusLabel(radiusM, 'metric')}${isDefault ? ' default' : ''})`,
      );
      zonesLayerGroup.addLayer(circle);
    }

    map.addLayer(zonesLayerGroup);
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
    renderZones();
    requestAnimationFrame(() => map?.invalidateSize());

    onCleanup(() => {
      mapEl?.removeEventListener('click', handlePopupClick);
      map?.remove();
      map = null;
      layerGroup = null;
      zonesLayerGroup = null;
      tileLayer = null;
    });
  });

  createEffect(() => {
    props.destination;
    props.spotPins;
    renderMarkers();
    renderZones();
  });

  createEffect(() => {
    showZones();
    renderZones();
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
        <div class="header-actions">
          <button
            type="button"
            class="chip"
            classList={{ active: showZones() }}
            onClick={() => setShowZones((v) => !v)}
          >
            <CircleDot size={13} style={{ 'margin-right': '4px' }} />
            Show Zones
          </button>
          <button
            type="button"
            class="chip"
            classList={{ active: tileStyle() === 'osm' }}
            onClick={() => setTileStyle((s) => (s === 'themed' ? 'osm' : 'themed'))}
          >
            {tileStyle() === 'osm' ? 'OSM Trails' : 'Themed Map'}
          </button>
        </div>
      </div>
      <div ref={mapEl} class="map-canvas map-spots-canvas" />
    </div>
  );
}
