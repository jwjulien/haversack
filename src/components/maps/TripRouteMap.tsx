import L from 'leaflet';
import { For, Show, createEffect, createSignal, onCleanup, onMount } from 'solid-js';
import type {
  BaseStayPin,
  MappedRouteStop,
  Spot,
  TripDayRoutesProjection,
} from '@/engine';
import {
  createBasePinIcon,
  createRouteStopIcon,
  createTileLayer,
  escapeHtml,
  type MapTileStyle,
} from './leaflet-helpers';

export interface TripRouteMapProps {
  routes: TripDayRoutesProjection;
  spotsById: Map<string, Spot>;
  onOpenSpot: (destinationId: string, spotId: string) => void;
}

type DayFilter = 'all' | 'bases' | 'unscheduled' | `day:${string}`;

export function TripRouteMap(props: TripRouteMapProps) {
  const [tileStyle, setTileStyle] = createSignal<MapTileStyle>('themed');
  const [filter, setFilter] = createSignal<DayFilter>('all');

  let mapEl: HTMLDivElement | undefined;
  let map: L.Map | null = null;
  let tileLayer: L.TileLayer | null = null;
  let layerGroup: L.LayerGroup | null = null;

  const hasAnyMappedPoints = () =>
    props.routes.bases.length > 0 ||
    props.routes.transitLegs.length > 0 ||
    props.routes.days.some((d) => d.stops.length > 0 || d.polyline.length > 0) ||
    props.routes.undatedStops.length > 0;

  const addBaseMarker = (
    group: L.LayerGroup,
    base: BaseStayPin,
    bounds: L.LatLngExpression[],
  ) => {
    const pos: [number, number] = [base.latitude, base.longitude];
    bounds.push(pos);
    const marker = L.marker(pos, {
      icon: createBasePinIcon(),
      zIndexOffset: 200,
    });
    const spanText =
      base.checkoutDate > base.startDate
        ? `${escapeHtml(base.startDate)} → ${escapeHtml(base.checkoutDate)}`
        : escapeHtml(base.startDate);
    const spotLinkHtml = base.spot
      ? `<button type="button" class="hs-popup-link" data-dest="${escapeHtml(base.spot.destination)}" data-spot="${escapeHtml(base.spot.id)}">View Spot →</button>`
      : '';
    marker.bindPopup(`
      <div class="hs-popup">
        <div class="hs-popup-title">Lodging: ${escapeHtml(base.lodging.name)}</div>
        <div class="hs-popup-meta">${spanText} · ${escapeHtml(base.lodging.status)}</div>
        ${spotLinkHtml}
      </div>
    `);
    group.addLayer(marker);
  };

  const addStopMarker = (
    group: L.LayerGroup,
    stop: MappedRouteStop,
    color: string,
    dayLabel: string,
    bounds: L.LatLngExpression[],
  ) => {
    const pos: [number, number] = [stop.latitude, stop.longitude];
    bounds.push(pos);
    const marker = L.marker(pos, {
      icon: createRouteStopIcon(stop.stopNumber, stop.visit.status === 'visited', color),
    });

    const timePart = stop.visit.time ? ` · ${escapeHtml(stop.visit.time)}` : '';
    const verdictHtml = stop.visit.verdict
      ? ` · <strong>${escapeHtml(stop.visit.verdict)}</strong>`
      : '';
    const fallbackHtml = stop.inheritedFromDestination
      ? `<div class="hs-popup-meta">Using ${escapeHtml(stop.destination?.name ?? 'destination')} coordinates</div>`
      : '';

    marker.bindPopup(`
      <div class="hs-popup">
        <div class="hs-popup-title">#${stop.stopNumber} ${escapeHtml(stop.spot.name)}</div>
        <div class="hs-popup-meta">${escapeHtml(dayLabel)}${timePart} · ${escapeHtml(stop.visit.status)}${verdictHtml}</div>
        ${fallbackHtml}
        <button type="button" class="hs-popup-link" data-dest="${escapeHtml(stop.spot.destination)}" data-spot="${escapeHtml(stop.spot.id)}">
          View Spot →
        </button>
      </div>
    `);
    group.addLayer(marker);
  };

  const renderRoute = () => {
    if (!map) return;
    if (layerGroup) map.removeLayer(layerGroup);
    layerGroup = L.layerGroup();

    const bounds: L.LatLngExpression[] = [];
    const activeFilter = filter();
    const { bases, baseHopPolyline, transitLegs, days, undatedStops } = props.routes;

    const addTransitLegs = () => {
      for (const leg of transitLegs) {
        for (const pt of leg.polyline) bounds.push(pt);
        const isAirOrSea = leg.transit.mode === 'flight' || leg.transit.mode === 'ferry';
        const line = L.polyline(leg.polyline, {
          color: isAirOrSea ? '#6c9bcf' : '#e0a458',
          weight: isAirOrSea ? 2.5 : 3,
          opacity: 0.85,
          dashArray: isAirOrSea ? '4, 8' : '8, 5',
        });
        line.bindPopup(`
          <div class="hs-popup">
            <div class="hs-popup-title">${escapeHtml(leg.transit.title)}</div>
            <div class="hs-popup-meta">${escapeHtml(leg.originName)} → ${escapeHtml(leg.destinationName)}${leg.transit.departure_date ? ` · ${escapeHtml(leg.transit.departure_date)}` : ''}</div>
          </div>
        `);
        line.addTo(layerGroup!);
      }
    };

    if (activeFilter === 'bases') {
      for (const base of bases) {
        addBaseMarker(layerGroup, base, bounds);
      }
      if (transitLegs.length > 0) {
        addTransitLegs();
      } else if (baseHopPolyline.length > 1) {
        L.polyline(baseHopPolyline, {
          color: '#e0a458',
          weight: 3,
          opacity: 0.9,
          dashArray: '8, 6',
        }).addTo(layerGroup);
      }
    } else if (activeFilter === 'unscheduled') {
      for (const stop of undatedStops) {
        addStopMarker(layerGroup, stop, '#6c9bcf', 'Unscheduled', bounds);
      }
    } else {
      const visibleDays =
        activeFilter === 'all'
          ? days
          : days.filter((d) => `day:${d.date}` === activeFilter);

      const addedBaseIds = new Set<string>();
      const ensureBase = (base: BaseStayPin | null) => {
        if (!base || addedBaseIds.has(base.lodging.id)) return;
        addedBaseIds.add(base.lodging.id);
        addBaseMarker(layerGroup!, base, bounds);
      };

      if (activeFilter === 'all') {
        for (const base of bases) ensureBase(base);
        addTransitLegs();
      }

      for (const day of visibleDays) {
        ensureBase(day.departureBase);
        ensureBase(day.arrivalBase);

        if (day.polyline.length > 1) {
          L.polyline(day.polyline, {
            color: day.color,
            weight: activeFilter === 'all' ? 2.5 : 3.5,
            opacity: activeFilter === 'all' ? 0.78 : 0.95,
            dashArray: '6, 5',
          }).addTo(layerGroup);
        }

        const label = `Day ${day.dayNumber} (${day.date})`;
        for (const stop of day.stops) {
          addStopMarker(layerGroup, stop, day.color, label, bounds);
        }
      }

      if (activeFilter === 'all') {
        for (const stop of undatedStops) {
          addStopMarker(layerGroup, stop, '#6c9bcf', 'Unscheduled', bounds);
        }
      }
    }

    map.addLayer(layerGroup);

    if (bounds.length === 1) {
      map.setView(bounds[0], 11);
    } else if (bounds.length > 1) {
      map.fitBounds(L.latLngBounds(bounds), { padding: [36, 36], maxZoom: 14 });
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
    props.routes;
    filter();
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
          <button
            type="button"
            class="chip"
            classList={{ active: filter() === 'all' }}
            onClick={() => setFilter('all')}
          >
            All Days
          </button>
          <Show when={props.routes.bases.length > 0}>
            <button
              type="button"
              class="chip"
              classList={{ active: filter() === 'bases' }}
              onClick={() => setFilter('bases')}
            >
              ⌂ Bases Only ({props.routes.bases.length})
            </button>
          </Show>
          <For each={props.routes.days}>
            {(day) => (
              <button
                type="button"
                class="chip"
                classList={{ active: filter() === `day:${day.date}` }}
                onClick={() => setFilter(`day:${day.date}`)}
              >
                <span class="legend-dot" style={{ background: day.color }} />
                Day {day.dayNumber} ({day.date.slice(5)})
              </button>
            )}
          </For>
          <Show when={props.routes.undatedStops.length > 0}>
            <button
              type="button"
              class="chip"
              classList={{ active: filter() === 'unscheduled' }}
              onClick={() => setFilter('unscheduled')}
            >
              Unscheduled ({props.routes.undatedStops.length})
            </button>
          </Show>
        </div>

        <button
          type="button"
          class="chip"
          classList={{ active: tileStyle() === 'osm' }}
          onClick={() => setTileStyle((s) => (s === 'themed' ? 'osm' : 'themed'))}
        >
          {tileStyle() === 'osm' ? 'Standard OSM' : 'Dark Map'}
        </button>
      </div>

      <Show
        when={hasAnyMappedPoints()}
        fallback={
          <div class="empty-state" style={{ padding: '16px' }}>
            Add coordinates to your trip&apos;s Destinations or Spots to visualize the route map.
          </div>
        }
      >
        <div ref={mapEl} class="map-canvas map-route-canvas" />
      </Show>

      <Show when={props.routes.unmappedVisits.length > 0}>
        <div class="list-row-sub">
          <strong>Not mapped (no coordinates):</strong>{' '}
          <For each={props.routes.unmappedVisits}>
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
