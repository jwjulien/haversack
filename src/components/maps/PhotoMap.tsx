import L from 'leaflet';
import { MarkerClusterGroup } from 'leaflet.markercluster';
import { Show, createEffect, createSignal, onCleanup, onMount } from 'solid-js';
import type { PhotoMapLocation } from '@/engine';
import { getPhotoUrl } from '@/lib/pb-journal';
import { createTileLayer, escapeHtml, type MapTileStyle } from './leaflet-helpers';

export interface PhotoMapProps {
  locations: PhotoMapLocation[];
  mappedPhotoCount: number;
  unmappedPhotoCount: number;
  fileToken: string;
  onOpenLocationPhotos: (location: PhotoMapLocation, startIndex?: number) => void;
  onNavigate: (href: string) => void;
}

function createPhotoPinIcon(thumbUrl: string, count: number): L.DivIcon {
  const badgeHtml =
    count > 1 ? `<span class="hs-photo-pin-badge">${count > 99 ? '99+' : count}</span>` : '';
  return L.divIcon({
    className: 'hs-photo-pin-wrap',
    html: `<div class="hs-photo-pin"><img src="${escapeHtml(thumbUrl)}" alt="" loading="lazy" />${badgeHtml}</div>`,
    iconSize: [46, 46],
    iconAnchor: [23, 23],
    popupAnchor: [0, -24],
  });
}

export function PhotoMap(props: PhotoMapProps) {
  const [tileStyle, setTileStyle] = createSignal<MapTileStyle>('themed');
  let mapEl: HTMLDivElement | undefined;
  let map: L.Map | null = null;
  let tileLayer: L.TileLayer | null = null;
  let clusterGroup: MarkerClusterGroup | null = null;

  const locationByKey = new Map<string, PhotoMapLocation>();

  const renderMarkers = () => {
    if (!map) return;
    if (clusterGroup) {
      map.removeLayer(clusterGroup as unknown as L.Layer);
    }

    locationByKey.clear();
    clusterGroup = new MarkerClusterGroup({
      showCoverageOnHover: false,
      maxClusterRadius: 52,
    });

    const bounds: L.LatLngExpression[] = [];

    for (const loc of props.locations) {
      locationByKey.set(loc.key, loc);
      const coverUrl = getPhotoUrl(loc.coverPhoto.photo, props.fileToken, '300x300');
      const marker = L.marker([loc.latitude, loc.longitude], {
        icon: createPhotoPinIcon(coverUrl, loc.photos.length),
      });

      const previewThumbsHtml = loc.photos
        .slice(0, 4)
        .map((item, idx) => {
          const url = getPhotoUrl(item.photo, props.fileToken, '300x300');
          return `<button type="button" class="hs-popup-thumb-btn" data-loc-key="${escapeHtml(loc.key)}" data-photo-idx="${idx}" title="${escapeHtml(item.photo.caption || loc.label)}"><img src="${escapeHtml(url)}" alt="" /></button>`;
        })
        .join('');

      const destLinkHtml = loc.destinationId
        ? `<button type="button" class="hs-popup-link" data-nav-href="${escapeHtml(
            loc.spotId ? `/destinations/${loc.destinationId}?spot=${loc.spotId}` : `/destinations/${loc.destinationId}`,
          )}">Open Place →</button>`
        : '';

      const popupHtml = `
        <div class="hs-popup">
          <div class="hs-popup-title">${escapeHtml(loc.label)}</div>
          <div class="hs-popup-meta">
            ${loc.photos.length} photo${loc.photos.length === 1 ? '' : 's'}${
              loc.tripNames.length > 0 ? ` · ${escapeHtml(loc.tripNames.slice(0, 2).join(', '))}` : ''
            }
          </div>
          <div class="hs-popup-thumbs">${previewThumbsHtml}</div>
          <div class="hs-popup-actions">
            <button type="button" class="hs-popup-link" data-loc-key="${escapeHtml(loc.key)}" data-photo-idx="0">
              View ${loc.photos.length === 1 ? 'Photo' : `All ${loc.photos.length}`}
            </button>
            ${destLinkHtml}
          </div>
        </div>
      `;

      marker.bindPopup(popupHtml, { maxWidth: 280 });
      clusterGroup.addLayer(marker);
      bounds.push([loc.latitude, loc.longitude]);
    }

    map.addLayer(clusterGroup as unknown as L.Layer);

    if (bounds.length === 1) {
      map.setView(bounds[0], 11);
    } else if (bounds.length > 1) {
      map.fitBounds(L.latLngBounds(bounds), { padding: [40, 40], maxZoom: 12 });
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
      const target = e.target as HTMLElement | null;
      const photoTrigger = target?.closest<HTMLElement>('[data-loc-key]');
      if (photoTrigger?.dataset.locKey) {
        const loc = locationByKey.get(photoTrigger.dataset.locKey);
        if (loc) {
          const idx = Number(photoTrigger.dataset.photoIdx ?? '0');
          props.onOpenLocationPhotos(loc, Number.isFinite(idx) ? idx : 0);
        }
        return;
      }

      const navTrigger = target?.closest<HTMLElement>('[data-nav-href]');
      if (navTrigger?.dataset.navHref) {
        props.onNavigate(navTrigger.dataset.navHref);
      }
    };
    mapEl.addEventListener('click', handlePopupClick);

    renderMarkers();
    requestAnimationFrame(() => map?.invalidateSize());

    onCleanup(() => {
      mapEl?.removeEventListener('click', handlePopupClick);
      map?.remove();
      map = null;
      clusterGroup = null;
      tileLayer = null;
    });
  });

  createEffect(() => {
    props.locations;
    props.fileToken;
    renderMarkers();
  });

  createEffect(() => {
    const style = tileStyle();
    if (!map) return;
    if (tileLayer) map.removeLayer(tileLayer);
    tileLayer = createTileLayer(style).addTo(map);
  });

  return (
    <div class="card detail-panel">
      <div class="toolbar">
        <div class="chip-list">
          <span class="pill pill-warm">
            {props.mappedPhotoCount} mapped photo{props.mappedPhotoCount === 1 ? '' : 's'} across{' '}
            {props.locations.length} location{props.locations.length === 1 ? '' : 's'}
          </span>
          <Show when={props.unmappedPhotoCount > 0}>
            <span class="pill">
              {props.unmappedPhotoCount} photo{props.unmappedPhotoCount === 1 ? '' : 's'} without
              coordinates
            </span>
          </Show>
        </div>
        <button
          type="button"
          class="btn btn-sm"
          onClick={() => setTileStyle((s) => (s === 'themed' ? 'osm' : 'themed'))}
        >
          {tileStyle() === 'themed' ? 'OSM Color' : 'Themed Map'}
        </button>
      </div>
      <div ref={mapEl} class="map-canvas map-global-canvas" />
    </div>
  );
}
