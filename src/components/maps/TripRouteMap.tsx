import L from 'leaflet';
import { For, Show, createEffect, createSignal, onCleanup, onMount } from 'solid-js';
import type {
  BaseStayPin,
  Destination,
  MappedRouteStop,
  TripDayRoutesProjection,
  TripWaypoint,
} from '@/engine';
import {
  createBasePinIcon,
  createBasemapLayerGroup,
  createRouteStopIcon,
  createUsgsHistoricalTopoLayer,
  createWaybackTileLayer,
  createWaypointPinIcon,
  escapeHtml,
} from './leaflet-helpers';
import { createBasemapState, MapBasemapControl } from './MapBasemapControl';
import { createHistoricalImageryState, HistoricalImageryBar } from './HistoricalImageryBar';

export interface TripRouteMapProps {
  routes: TripDayRoutesProjection;
  destinationsById: Map<string, Destination>;
  waypoints?: TripWaypoint[];
  pinDropMode?: boolean;
  onOpenDestination: (destinationId: string) => void;
  onMapClickAddWaypoint?: (lat: number, lng: number) => void;
  onMoveWaypointCoords?: (id: string, lat: number, lng: number) => void;
  onConvertWaypointToLodging?: (wp: TripWaypoint) => void;
}

type DayFilter = 'all' | 'bases' | 'unscheduled' | `day:${string}`;

export function TripRouteMap(props: TripRouteMapProps) {
  const basemap = createBasemapState('themed');
  const history = createHistoricalImageryState(basemap);
  const [filter, setFilter] = createSignal<DayFilter>('all');
  const [showWaypoints, setShowWaypoints] = createSignal(true);

  let mapEl: HTMLDivElement | undefined;
  let map: L.Map | null = null;
  let tileLayer: L.LayerGroup | null = null;
  let waybackLayer: L.TileLayer | null = null;
  let historicalLayerKey: string | null = null;
  let layerGroup: L.LayerGroup | null = null;
  let hasFittedOnce = false;
  let shouldFitBounds = false;
  let skipNextFitBounds = false;

  const waypoints = () => props.waypoints ?? [];

  const hasCommittedMappedPoints = () =>
    props.routes.bases.length > 0 ||
    props.routes.transitLegs.length > 0 ||
    props.routes.days.some((d) => d.stops.length > 0 || d.polyline.length > 0) ||
    props.routes.undatedStops.length > 0;

  const hasAnyMappedPoints = () =>
    hasCommittedMappedPoints() || waypoints().length > 0 || Boolean(props.pinDropMode);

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
    const destLinkHtml = base.destination
      ? `<button type="button" class="hs-popup-link" data-dest="${escapeHtml(base.destination.id)}">View Place →</button>`
      : '';
    marker.bindPopup(`
      <div class="hs-popup">
        <div class="hs-popup-title">Lodging: ${escapeHtml(base.lodging.name)}</div>
        <div class="hs-popup-meta">${spanText} · ${escapeHtml(base.lodging.status)}</div>
        ${destLinkHtml}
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
    const overrideHtml = stop.isVisitOverride
      ? `<div class="hs-popup-meta">Using visit-specific pin override</div>`
      : '';

    marker.bindPopup(`
      <div class="hs-popup">
        <div class="hs-popup-title">#${stop.stopNumber} ${escapeHtml(stop.destination.name)}</div>
        <div class="hs-popup-meta">${escapeHtml(dayLabel)}${timePart} · ${escapeHtml(stop.visit.status)}${verdictHtml}</div>
        ${overrideHtml}
        <button type="button" class="hs-popup-link" data-dest="${escapeHtml(stop.destination.id)}">
          View Place →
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

    // Route Sketch waypoints overlay (always shown when pinDropMode is on or showWaypoints is true)
    const wps = waypoints();
    if (wps.length > 0 && (showWaypoints() || props.pinDropMode)) {
      const wpCoords: [number, number][] = [];
      wps.forEach((wp, idx) => {
        const pos: [number, number] = [wp.latitude, wp.longitude];
        wpCoords.push(pos);
        bounds.push(pos);
        const isDraggable = Boolean(props.onMoveWaypointCoords);
        const marker = L.marker(pos, {
          icon: createWaypointPinIcon(idx + 1),
          zIndexOffset: 150,
          draggable: isDraggable,
        });
        if (isDraggable) {
          marker.on('dragend', () => {
            const ll = marker.getLatLng();
            skipNextFitBounds = true;
            props.onMoveWaypointCoords?.(
              wp.id,
              Number(ll.lat.toFixed(6)),
              Number(ll.lng.toFixed(6)),
            );
          });
        }
        const nightsPart =
          wp.approx_nights && wp.approx_nights > 0
            ? ` · ~${wp.approx_nights} night${wp.approx_nights === 1 ? '' : 's'}`
            : '';
        const dragHint = isDraggable ? ' · Drag pin to move' : '';
        const notesHtml = wp.notes
          ? `<div class="hs-popup-meta">${escapeHtml(wp.notes)}</div>`
          : '';
        const convertBtnHtml = props.onConvertWaypointToLodging
          ? `<button type="button" class="hs-popup-link" data-wp-lodging="${escapeHtml(wp.id)}">Turn into Lodging →</button>`
          : '';
        marker.bindPopup(`
          <div class="hs-popup">
            <div class="hs-popup-title">W${idx + 1} · ${escapeHtml(wp.label)}</div>
            <div class="hs-popup-meta">Route Sketch${nightsPart}${dragHint}</div>
            ${notesHtml}
            ${convertBtnHtml}
          </div>
        `);
        layerGroup!.addLayer(marker);
      });

      if (wpCoords.length > 1) {
        L.polyline(wpCoords, {
          color: '#d9a05b',
          weight: 3,
          opacity: 0.85,
          dashArray: '8, 7',
        }).addTo(layerGroup);
      }
    }

    map.addLayer(layerGroup);

    // Only auto-fit on initial load or when the user explicitly changes the day/base filter,
    // so panning around (e.g. browsing historical imagery) never jumps back to Home Base.
    if (skipNextFitBounds) {
      skipNextFitBounds = false;
      shouldFitBounds = false;
    } else if (!hasFittedOnce || shouldFitBounds) {
      if (bounds.length === 1) {
        map.setView(bounds[0], 10);
        hasFittedOnce = true;
        shouldFitBounds = false;
      } else if (bounds.length > 1) {
        map.fitBounds(L.latLngBounds(bounds), { padding: [36, 36], maxZoom: 14 });
        hasFittedOnce = true;
        shouldFitBounds = false;
      }
    }
  };

  const mountMap = () => {
    if (!mapEl || map) return;
    map = L.map(mapEl, {
      center: [39.5, -96.5],
      zoom: 4,
    });

    tileLayer = createBasemapLayerGroup(basemap.effectiveStyle(), {
      showLabels: basemap.showLabels(),
      isOnline: basemap.isOnline(),
    }).addTo(map);

    map.on('click', (e: L.LeafletMouseEvent) => {
      if (!props.pinDropMode || !props.onMapClickAddWaypoint) return;
      props.onMapClickAddWaypoint(e.latlng.lat, e.latlng.lng);
    });
    map.on('moveend', () => {
      if (!map) return;
      const c = map.getCenter();
      history.updateViewport(c.lat, c.lng, map.getZoom());
    });

    const handlePopupClick = (e: MouseEvent) => {
      const target = (e.target as HTMLElement | null)?.closest<HTMLElement>(
        '[data-dest], [data-wp-lodging]',
      );
      if (target?.dataset.dest) {
        props.onOpenDestination(target.dataset.dest);
      } else if (target?.dataset.wpLodging && props.onConvertWaypointToLodging) {
        const wp = waypoints().find((w) => w.id === target.dataset.wpLodging);
        if (wp) props.onConvertWaypointToLodging(wp);
      }
    };
    mapEl.addEventListener('click', handlePopupClick);
    (mapEl as HTMLDivElement & { _hsPopupHandler?: (e: MouseEvent) => void })._hsPopupHandler =
      handlePopupClick;

    renderRoute();
    requestAnimationFrame(() => map?.invalidateSize());
  };

  const unmountMap = () => {
    if (mapEl) {
      const handler = (mapEl as HTMLDivElement & { _hsPopupHandler?: (e: MouseEvent) => void })
        ._hsPopupHandler;
      if (handler) {
        mapEl.removeEventListener('click', handler);
        delete (mapEl as HTMLDivElement & { _hsPopupHandler?: (e: MouseEvent) => void })
          ._hsPopupHandler;
      }
    }
    map?.remove();
    map = null;
    layerGroup = null;
    tileLayer = null;
    waybackLayer = null;
    historicalLayerKey = null;
    hasFittedOnce = false;
    shouldFitBounds = false;
  };

  onMount(() => {
    if (hasAnyMappedPoints()) {
      mountMap();
    }
    onCleanup(unmountMap);
  });

  createEffect(() => {
    const visible = hasAnyMappedPoints();
    props.routes;
    props.waypoints;
    props.pinDropMode;
    showWaypoints();
    filter();
    if (!visible) {
      if (map) unmountMap();
      return;
    }
    if (!map) {
      queueMicrotask(() => {
        mountMap();
        renderRoute();
      });
      return;
    }
    renderRoute();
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
    <div style={{ display: 'flex', 'flex-direction': 'column', gap: '10px' }}>
      <div class="toolbar">
        <div class="chip-list">
          <button
            type="button"
            class="chip"
            classList={{ active: filter() === 'all' }}
            onClick={() => {
              shouldFitBounds = true;
              setFilter('all');
            }}
          >
            All Days
          </button>
          <Show when={props.routes.bases.length > 0}>
            <button
              type="button"
              class="chip"
              classList={{ active: filter() === 'bases' }}
              onClick={() => {
                shouldFitBounds = true;
                setFilter('bases');
              }}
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
                onClick={() => {
                  shouldFitBounds = true;
                  setFilter(`day:${day.date}`);
                }}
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
              onClick={() => {
                shouldFitBounds = true;
                setFilter('unscheduled');
              }}
            >
              Unscheduled ({props.routes.undatedStops.length})
            </button>
          </Show>
          <Show when={waypoints().length > 0 && hasCommittedMappedPoints()}>
            <button
              type="button"
              class="chip"
              classList={{ active: showWaypoints() }}
              onClick={() => setShowWaypoints((v) => !v)}
              title="Toggle rough route sketch overlay"
            >
              <span class="legend-dot" style={{ background: '#d9a05b' }} />
              Route Sketch ({waypoints().length})
            </button>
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

      <Show when={history.active() && hasAnyMappedPoints()}>
        <HistoricalImageryBar state={history} onRefreshHere={handleRefreshHistoryHere} />
      </Show>

      <Show
        when={hasAnyMappedPoints()}
        fallback={
          <div class="empty-state" style={{ padding: '16px' }}>
            Add Route Sketch waypoints above, or add coordinates to your trip&apos;s Lodging or
            Places to visualize the route map.
          </div>
        }
      >
        <div
          ref={mapEl}
          class="map-canvas map-route-canvas"
          classList={{ 'map-pin-drop-active': Boolean(props.pinDropMode) }}
        />
      </Show>

      <Show when={props.routes.unmappedVisits.length > 0}>
        <div class="list-row-sub">
          <strong>Not mapped (no coordinates):</strong>{' '}
          <For each={props.routes.unmappedVisits}>
            {(v, idx) => (
              <span>
                {idx() > 0 ? ', ' : ''}
                {props.destinationsById.get(v.destination)?.name ?? 'Place'}
              </span>
            )}
          </For>
        </div>
      </Show>
    </div>
  );
}
