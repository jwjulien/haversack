import { A, useSearchParams } from '@solidjs/router';
import L from 'leaflet';
import {
  BookOpen,
  BookmarkPlus,
  Check,
  Compass,
  Crosshair,
  ExternalLink,
  Loader2,
  MapPin,
  Pencil,
  Plus,
  RefreshCw,
  Route,
  Search,
  Sparkles,
  X,
} from 'lucide-solid';
import {
  For,
  Show,
  createEffect,
  createMemo,
  createSignal,
  onCleanup,
  onMount,
} from 'solid-js';
import {
  createBasePinIcon,
  createBasemapLayerGroup,
  createDestinationPinIcon,
  createDiscoverPinIcon,
  createPickerPinIcon,
  createUsgsHistoricalTopoLayer,
  createWaybackTileLayer,
} from '@/components/maps/leaflet-helpers';
import { createBasemapState, MapBasemapControl } from '@/components/maps/MapBasemapControl';
import {
  createHistoricalImageryState,
  HistoricalImageryBar,
} from '@/components/maps/HistoricalImageryBar';
import {
  DISCOVERY_LENS_LABELS,
  DISCOVERY_RADIUS_PRESETS_MI,
  DISCOVERY_SOURCE_LABELS,
  REGION_GUIDE_SECTION_LABELS,
  annotateDiscoveredPlaces,
  buildHouseholdTasteProfile,
  destinationHref,
  discoveredPlaceToDraft,
  formatDiscoveryDistance,
  mergeCorridorDiscoveredPlaces,
  milesToMeters,
  rankAnnotatedPlacesByTaste,
  sampleRouteCorridorPoints,
  type AnnotatedDiscoveredPlace,
  type Destination,
  type DiscoveredPlace,
  type DiscoveredPlaceDraft,
  type DiscoveryLens,
  type RegionGuide,
  type RegionGuideListing,
  type RegionGuideSection,
  type TasteRankedDiscoveredPlace,
  type TripDiscoveryAnchor,
  type Visit,
} from '@/engine';
import { callGeminiProxy, getAiSettings } from '@/lib/pb-ai';
import {
  fetchDiscoverNearby,
  fetchDiscoverRegion,
  fetchDiscoverSearch,
} from '@/lib/pb-discovery';
import { createDestination, createVisit } from '@/lib/pb-places';
import type { TripRecord } from '@/lib/pb-trips';

export interface DiscoverMapWorkspaceProps {
  mode: 'global' | 'trip';
  destinations: Destination[];
  allVisits: Visit[];
  /** Trips list (used in global mode for "Save & Add to Trip…" dropdown). */
  trips?: TripRecord[];
  /** Current trip context when mode === 'trip'. */
  trip?: TripRecord;
  /** Optional trip anchors (Lodging bases / Visits) when mode === 'trip'. */
  tripAnchors?: TripDiscoveryAnchor[];
  /** Optional ordered [lat, lng] trip route polyline for Along-the-Route corridor discovery. */
  routePolyline?: Array<[number, number]>;
  /** Optional initial anchor ID (e.g. '__route__' or a specific lodging/visit anchor). */
  initialAnchorId?: string;
  /** Destination IDs already attached to the current trip. */
  tripDestinationIds?: Set<string>;
  canEditTrip?: boolean;
  initialCenter?: { latitude: number; longitude: number } | null;
  initialRadiusM?: number | null;
  /** When true, immediately runs a nearby search around initialCenter on mount. */
  autoSearchOnMount?: boolean;
  /** Optional callback to open the full Add Place form pre-populated with a draft. */
  onCustomizeDraft?: (draft: DiscoveredPlaceDraft) => void;
  /** Called after a Place or Visit is saved so parent data refreshes. */
  onChanged: () => Promise<void>;
}

const ALL_LENSES: readonly DiscoveryLens[] = ['notable', 'outdoors', 'culture'];
const ROUTE_ANCHOR_ID = '__route__';
const REGION_SECTION_ORDER: readonly RegionGuideSection[] = [
  'see',
  'do',
  'eat',
  'drink',
  'sleep',
  'buy',
];

function normalizePlaceName(name: string): string {
  return name.trim().toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function firstQueryParam(val: string | string[] | undefined): string {
  return Array.isArray(val) ? (val[0] ?? '') : (val ?? '');
}

export function DiscoverMapWorkspace(props: DiscoverMapWorkspaceProps) {
  const [searchParams, setSearchParams] = useSearchParams();
  const basemap = createBasemapState('themed');
  const history = createHistoricalImageryState(basemap);
  const [activeLenses, setActiveLenses] = createSignal<Set<DiscoveryLens>>(
    new Set(['notable', 'outdoors', 'culture']),
  );
  const [showSavedPins, setShowSavedPins] = createSignal(true);
  const [radiusMi, setRadiusMi] = createSignal<number>(
    props.initialRadiusM ? Math.max(2, Math.round(props.initialRadiusM / 1609.344)) : 15,
  );
  const [selectedAnchorId, setSelectedAnchorId] = createSignal<string>(
    props.initialAnchorId || props.tripAnchors?.[0]?.id || '',
  );
  const [inspectMode, setInspectMode] = createSignal(false);
  const [inspectPin, setInspectPin] = createSignal<{ lat: number; lng: number } | null>(null);

  // Jump-to-location search + Wikivoyage Region Guide (Phase 2A)
  const [jumpQuery, setJumpQuery] = createSignal(
    props.mode === 'global' ? firstQueryParam(searchParams.dq) : '',
  );
  const [jumpResults, setJumpResults] = createSignal<DiscoveredPlace[]>([]);
  const [jumpLoading, setJumpLoading] = createSignal(false);
  const [regionGuide, setRegionGuide] = createSignal<RegionGuide | null>(null);
  const [regionLoading, setRegionLoading] = createSignal(false);
  const [localShowRegionGuide, setLocalShowRegionGuide] = createSignal(false);
  const [regionSection, setRegionSection] = createSignal<'all' | RegionGuideSection>('all');

  // Discovery results
  const [rawResults, setRawResults] = createSignal<DiscoveredPlace[]>([]);
  const [warnings, setWarnings] = createSignal<string[]>([]);
  const [searching, setSearching] = createSignal(false);
  const [hasSearched, setHasSearched] = createSignal(false);
  const [viewportDirty, setViewportDirty] = createSignal(false);
  const [localExternalId, setLocalExternalId] = createSignal<string | null>(null);
  const [localSavedId, setLocalSavedId] = createSignal<string | null>(null);

  // In global mode, sync detail/guide selection with URL query params so browser Back
  // closes the detail panel and returns to the discovery list instead of leaving the page.
  const selectedExternalId = () =>
    props.mode === 'global' ? firstQueryParam(searchParams.dp) || null : localExternalId();
  const selectedSavedId = () =>
    props.mode === 'global' ? firstQueryParam(searchParams.ds) || null : localSavedId();
  const showRegionGuide = () =>
    props.mode === 'global' ? firstQueryParam(searchParams.dg) === '1' : localShowRegionGuide();

  const hasOpenDetailPanel = () =>
    Boolean(selectedExternalId() || selectedSavedId() || showRegionGuide());

  const openExternalDetail = (externalId: string) => {
    if (props.mode === 'global') {
      const replace = hasOpenDetailPanel();
      setSearchParams({ dp: externalId, ds: undefined, dg: undefined }, { replace });
    } else {
      setLocalShowRegionGuide(false);
      setLocalSavedId(null);
      setLocalExternalId(externalId);
    }
  };

  const openSavedDetail = (destId: string) => {
    if (props.mode === 'global') {
      const replace = hasOpenDetailPanel();
      setSearchParams({ ds: destId, dp: undefined, dg: undefined }, { replace });
    } else {
      setLocalShowRegionGuide(false);
      setLocalExternalId(null);
      setLocalSavedId(destId);
    }
  };

  const closeDetailPanel = () => {
    if (props.mode === 'global') {
      setSearchParams({ dp: undefined, ds: undefined, dg: undefined }, { replace: true });
    } else {
      setLocalExternalId(null);
      setLocalSavedId(null);
      setLocalShowRegionGuide(false);
    }
  };

  const toggleRegionGuidePanel = () => {
    if (showRegionGuide()) {
      closeDetailPanel();
      return;
    }
    if (props.mode === 'global') {
      const replace = hasOpenDetailPanel();
      setSearchParams({ dg: '1', dp: undefined, ds: undefined }, { replace });
    } else {
      setLocalExternalId(null);
      setLocalSavedId(null);
      setLocalShowRegionGuide(true);
    }
  };

  // Action state
  const [savingId, setSavingId] = createSignal<string | null>(null);
  const [actionError, setActionError] = createSignal<string | null>(null);
  const [actionNotice, setActionNotice] = createSignal<string | null>(null);
  const [bookmarkNote, setBookmarkNote] = createSignal('');
  const [addToTripId, setAddToTripId] = createSignal('');

  // Phase 3: Taste-aware ranking & optional AI Picks
  const [sortMode, setSortMode] = createSignal<'distance' | 'taste'>('distance');
  const [aiConfigured, setAiConfigured] = createSignal(false);
  const [aiRanking, setAiRanking] = createSignal(false);
  const [aiPicks, setAiPicks] = createSignal<Record<string, string>>({});

  const isDoneTrip = () => props.mode === 'trip' && props.trip?.status === 'done';
  const isOnline = () => (typeof navigator === 'undefined' ? true : navigator.onLine);
  const hasRouteCorridor = () =>
    props.mode === 'trip' && (props.routePolyline?.length ?? 0) >= 2;
  const isRouteAnchorSelected = () =>
    hasRouteCorridor() && selectedAnchorId() === ROUTE_ANCHOR_ID;

  const selectedAnchor = createMemo<TripDiscoveryAnchor | null>(() => {
    const id = selectedAnchorId();
    if (id === ROUTE_ANCHOR_ID) return null;
    if (!id || !props.tripAnchors?.length) return null;
    return props.tripAnchors.find((a) => a.id === id) ?? props.tripAnchors[0] ?? null;
  });

  const existingDestByNormName = createMemo(() => {
    const byName = new Map<string, Destination>();
    for (const d of props.destinations) {
      const key = normalizePlaceName(d.name);
      if (key && !byName.has(key)) byName.set(key, d);
    }
    return byName;
  });

  const availableRegionSections = createMemo<RegionGuideSection[]>(() => {
    const guide = regionGuide();
    if (!guide) return [];
    const present = new Set(guide.listings.map((l) => l.section));
    return REGION_SECTION_ORDER.filter((sec) => present.has(sec));
  });

  const filteredRegionListings = createMemo<RegionGuideListing[]>(() => {
    const guide = regionGuide();
    if (!guide) return [];
    const sec = regionSection();
    if (sec === 'all') return guide.listings;
    return guide.listings.filter((l) => l.section === sec);
  });

  const visitedDestIds = createMemo(() => {
    const set = new Set<string>();
    for (const v of props.allVisits) {
      if (v.status === 'visited' && v.destination) set.add(v.destination);
    }
    return set;
  });

  const annotatedResults = createMemo(() =>
    annotateDiscoveredPlaces(
      rawResults(),
      props.destinations,
      props.allVisits,
      props.tripDestinationIds,
    ),
  );

  const visibleResults = createMemo(() => {
    const lenses = activeLenses();
    return annotatedResults().filter((item) => lenses.has(item.place.lens));
  });

  const tasteProfile = createMemo(() =>
    buildHouseholdTasteProfile(props.destinations, props.allVisits),
  );

  const displayedResults = createMemo<TasteRankedDiscoveredPlace[]>(() => {
    const base = visibleResults();
    const picks = aiPicks();
    const ranked: TasteRankedDiscoveredPlace[] =
      sortMode() === 'taste' && tasteProfile().hasSignal
        ? rankAnnotatedPlacesByTaste(base, tasteProfile())
        : base.map((item) => ({ ...item, tasteScore: 0, tasteReasons: [] }));

    if (Object.keys(picks).length === 0) return ranked;
    return [...ranked].sort((a, b) => {
      const aPick = picks[a.place.externalId] ? 1 : 0;
      const bPick = picks[b.place.externalId] ? 1 : 0;
      return bPick - aPick;
    });
  });

  const selectedCandidate = createMemo<AnnotatedDiscoveredPlace | null>(() => {
    const id = selectedExternalId();
    if (!id) return null;
    return annotatedResults().find((r) => r.place.externalId === id) ?? null;
  });

  const selectedSaved = createMemo<Destination | null>(() => {
    const id = selectedSavedId();
    if (!id) return null;
    return props.destinations.find((d) => d.id === id) ?? null;
  });

  const activeTrips = createMemo(() =>
    (props.trips ?? []).filter((t) => t.status !== 'done'),
  );

  let mapEl: HTMLDivElement | undefined;
  let map: L.Map | null = null;
  let tileLayer: L.LayerGroup | null = null;
  let waybackLayer: L.TileLayer | null = null;
  let historicalLayerKey: string | null = null;
  let markersLayer: L.LayerGroup | null = null;
  let overlayLayer: L.LayerGroup | null = null;

  const computeLensParam = (): DiscoveryLens | 'all' => {
    const lenses = activeLenses();
    if (lenses.size === 1) {
      const [only] = lenses;
      return only;
    }
    return 'all';
  };

  const runNearbySearch = async (lat: number, lng: number, radiusM: number) => {
    if (!isOnline()) {
      setWarnings(['You are offline. Saved Places remain visible on the map.']);
      return;
    }
    if (props.mode === 'global') {
      setSearchParams(
        {
          lat: lat.toFixed(5),
          lng: lng.toFixed(5),
          radius: String(Math.round(radiusM)),
        },
        { replace: true },
      );
    }
    setSearching(true);
    setActionError(null);
    setWarnings([]);
    setAiPicks({});
    setViewportDirty(false);
    try {
      const res = await fetchDiscoverNearby({
        lat,
        lng,
        radiusM,
        lens: computeLensParam(),
      });
      setRawResults(res.items);
      setWarnings(res.warnings);
      setHasSearched(true);
    } catch (err) {
      setWarnings([
        err instanceof Error ? err.message : 'Discovery search failed. Please try again.',
      ]);
    } finally {
      setSearching(false);
    }
  };

  const runCorridorSearch = async (polyline: Array<[number, number]>, corridorWidthM: number) => {
    if (!isOnline()) {
      setWarnings(['You are offline. Saved Places remain visible on the map.']);
      return;
    }
    if (polyline.length < 2) return;
    setSearching(true);
    setActionError(null);
    setWarnings([]);
    setAiPicks({});
    setViewportDirty(false);
    try {
      const samples = sampleRouteCorridorPoints(polyline, 4);
      const lens = computeLensParam();
      const responses = await Promise.all(
        samples.map((s) =>
          fetchDiscoverNearby({
            lat: s.latitude,
            lng: s.longitude,
            radiusM: corridorWidthM,
            lens,
          }),
        ),
      );
      const merged = mergeCorridorDiscoveredPlaces(
        responses.map((r) => r.items),
        polyline,
        corridorWidthM,
      );
      const uniqueWarnings = Array.from(
        new Set(responses.flatMap((r) => r.warnings).filter(Boolean)),
      );
      setRawResults(merged);
      setWarnings(uniqueWarnings);
      setHasSearched(true);
    } catch (err) {
      setWarnings([
        err instanceof Error ? err.message : 'Route corridor discovery failed. Please try again.',
      ]);
    } finally {
      setSearching(false);
    }
  };

  const loadRegionGuide = async (query: string) => {
    const trimmed = query.trim();
    if (trimmed.length < 2 || !isOnline()) return;
    setRegionLoading(true);
    try {
      const res = await fetchDiscoverRegion(trimmed);
      if (res.guide && (res.guide.listings.length > 0 || res.guide.summary)) {
        setRegionGuide(res.guide);
        setRegionSection('all');
      } else {
        setRegionGuide(null);
        if (showRegionGuide()) closeDetailPanel();
      }
    } catch {
      setRegionGuide(null);
      if (showRegionGuide()) closeDetailPanel();
    } finally {
      setRegionLoading(false);
    }
  };

  const handleSearchThisArea = () => {
    if (!map) return;
    const center = map.getCenter();
    const bounds = map.getBounds();
    const northCenter = L.latLng(bounds.getNorth(), center.lng);
    const viewRadiusM = Math.max(1000, Math.min(35000, Math.round(center.distanceTo(northCenter))));
    void runNearbySearch(center.lat, center.lng, viewRadiusM);
  };

  const handleJumpSearch = async (e: SubmitEvent) => {
    e.preventDefault();
    const q = jumpQuery().trim();
    if (q.length < 2 || !isOnline()) return;
    if (props.mode === 'global') {
      setSearchParams({ dq: q }, { replace: true });
    }
    setJumpLoading(true);
    void loadRegionGuide(q);
    try {
      const res = await fetchDiscoverSearch({ query: q });
      setJumpResults(res.items);
      if (res.items.length === 1 && map) {
        const first = res.items[0];
        map.setView([first.latitude, first.longitude], first.category === 'area' ? 11 : 13);
        setJumpResults([]);
        void runNearbySearch(first.latitude, first.longitude, milesToMeters(radiusMi()));
      }
    } finally {
      setJumpLoading(false);
    }
  };

  const flyToJumpResult = (item: DiscoveredPlace) => {
    setJumpResults([]);
    setJumpQuery(item.name);
    if (props.mode === 'global') {
      setSearchParams({ dq: item.name }, { replace: true });
    }
    if (map) {
      map.setView([item.latitude, item.longitude], item.category === 'area' ? 11 : 13);
    }
    void runNearbySearch(item.latitude, item.longitude, milesToMeters(radiusMi()));
    void loadRegionGuide(item.name);
  };

  const toggleLens = (lens: DiscoveryLens) => {
    setActiveLenses((prev) => {
      const next = new Set(prev);
      if (next.has(lens)) {
        if (next.size > 1) next.delete(lens);
      } else {
        next.add(lens);
      }
      return next;
    });
  };

  const renderMapLayers = () => {
    if (!map || !markersLayer || !overlayLayer) return;
    markersLayer.clearLayers();
    overlayLayer.clearLayers();

    // Anchor & radius ring or route corridor polyline in trip mode
    const anchor = selectedAnchor();
    if (isRouteAnchorSelected() && props.routePolyline && props.routePolyline.length >= 2) {
      L.polyline(props.routePolyline, {
        color: '#2f6f4e',
        weight: 3,
        dashArray: '8 6',
        opacity: 0.85,
        interactive: false,
      }).addTo(overlayLayer);

      for (const a of props.tripAnchors ?? []) {
        L.marker([a.latitude, a.longitude], {
          icon: createBasePinIcon(),
          zIndexOffset: 600,
        })
          .bindTooltip(a.label, { direction: 'top' })
          .addTo(overlayLayer);
      }
    } else if (props.mode === 'trip' && anchor) {
      L.circle([anchor.latitude, anchor.longitude], {
        radius: milesToMeters(radiusMi()),
        color: '#2f6f4e',
        weight: 1.5,
        dashArray: '6 5',
        fillColor: '#2f6f4e',
        fillOpacity: 0.06,
        interactive: false,
      }).addTo(overlayLayer);

      L.marker([anchor.latitude, anchor.longitude], {
        icon: createBasePinIcon(),
        zIndexOffset: 600,
      })
        .bindTooltip(anchor.label, { direction: 'top' })
        .addTo(overlayLayer);
    }

    // Inspect pin (Drop-a-Pin / photo inspect)
    const iPin = inspectPin();
    if (iPin) {
      L.circle([iPin.lat, iPin.lng], {
        radius: 3000,
        color: '#d97706',
        weight: 1.5,
        dashArray: '4 4',
        fillColor: '#d97706',
        fillOpacity: 0.08,
        interactive: false,
      }).addTo(overlayLayer);

      L.marker([iPin.lat, iPin.lng], {
        icon: createPickerPinIcon(),
        zIndexOffset: 700,
      })
        .bindTooltip('Inspecting nearby (2 mi)', { direction: 'top' })
        .addTo(overlayLayer);
    }

    // Saved places
    if (showSavedPins()) {
      const visited = visitedDestIds();
      for (const d of props.destinations) {
        if (typeof d.latitude !== 'number' || typeof d.longitude !== 'number') continue;
        const marker = L.marker([d.latitude, d.longitude], {
          icon: createDestinationPinIcon(visited.has(d.id)),
          zIndexOffset: selectedSavedId() === d.id ? 500 : 200,
        });
        marker.bindTooltip(d.name, { direction: 'top' });
        marker.on('click', () => {
          openSavedDetail(d.id);
        });
        marker.addTo(markersLayer);
      }
    }

    // Discovered places
    const selExt = selectedExternalId();
    for (const item of visibleResults()) {
      const p = item.place;
      const isSelected = selExt === p.externalId;
      const marker = L.marker([p.latitude, p.longitude], {
        icon: createDiscoverPinIcon(p.lens, isSelected),
        zIndexOffset: isSelected ? 550 : 300,
      });
      marker.bindTooltip(p.name, { direction: 'top' });
      marker.on('click', () => {
        openExternalDetail(p.externalId);
        setBookmarkNote('');
        setActionNotice(null);
        setActionError(null);
      });
      marker.addTo(markersLayer);
    }
  };

  onMount(() => {
    if (!mapEl) return;
    const initCenter =
      props.initialCenter ??
      (selectedAnchor()
        ? { latitude: selectedAnchor()!.latitude, longitude: selectedAnchor()!.longitude }
        : null);

    const startLat = initCenter?.latitude ?? 39.5;
    const startLng = initCenter?.longitude ?? -96.5;
    const startZoom = initCenter ? (props.initialRadiusM && props.initialRadiusM <= 5000 ? 13 : 11) : 4;

    map = L.map(mapEl, {
      center: [startLat, startLng],
      zoom: startZoom,
    });
    tileLayer = createBasemapLayerGroup(basemap.effectiveStyle(), {
      showLabels: basemap.showLabels(),
      isOnline: basemap.isOnline(),
    }).addTo(map);
    overlayLayer = L.layerGroup().addTo(map);
    markersLayer = L.layerGroup().addTo(map);

    map.on('moveend', () => {
      if (hasSearched()) setViewportDirty(true);
      if (map) {
        const c = map.getCenter();
        history.updateViewport(c.lat, c.lng, map.getZoom());
      }
    });

    map.on('click', (ev: L.LeafletMouseEvent) => {
      if (!inspectMode()) return;
      const { lat, lng } = ev.latlng;
      setInspectPin({ lat, lng });
      setInspectMode(false);
      void runNearbySearch(lat, lng, 3200);
    });

    renderMapLayers();
    requestAnimationFrame(() => map?.invalidateSize());

    if (isRouteAnchorSelected() && props.routePolyline && props.routePolyline.length >= 2) {
      map.fitBounds(L.latLngBounds(props.routePolyline), { padding: [36, 36] });
      if (props.autoSearchOnMount !== false) {
        void runCorridorSearch(
          props.routePolyline,
          props.initialRadiusM ?? milesToMeters(radiusMi()),
        );
      }
    } else if (initCenter && props.autoSearchOnMount !== false) {
      if (props.initialRadiusM && props.initialRadiusM <= 4000) {
        setInspectPin({ lat: initCenter.latitude, lng: initCenter.longitude });
      }
      void runNearbySearch(
        initCenter.latitude,
        initCenter.longitude,
        props.initialRadiusM ?? milesToMeters(radiusMi()),
      );
    }
    if (props.mode === 'global' && jumpQuery().trim().length >= 2) {
      void loadRegionGuide(jumpQuery());
    }
    void getAiSettings()
      .then((s) => setAiConfigured(Boolean(s.configured)))
      .catch(() => setAiConfigured(false));

    onCleanup(() => {
      map?.remove();
      map = null;
      tileLayer = null;
      waybackLayer = null;
      historicalLayerKey = null;
      markersLayer = null;
      overlayLayer = null;
    });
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

  createEffect(() => {
    void visibleResults();
    void showSavedPins();
    void selectedExternalId();
    void selectedSavedId();
    void selectedAnchor();
    void selectedAnchorId();
    void props.routePolyline;
    void radiusMi();
    void inspectPin();
    void props.destinations;
    renderMapLayers();
  });

  const handleSavePlace = async (
    item: AnnotatedDiscoveredPlace,
    opts?: { addToTripId?: string | null; extraNote?: string; visitStatus?: 'planned' | 'visited' },
  ) => {
    setActionError(null);
    setActionNotice(null);
    setSavingId(item.place.externalId);
    try {
      let destId = item.existingDestination?.id ?? null;
      if (!destId) {
        const draft = discoveredPlaceToDraft(item.place, {
          extraNote: opts?.extraNote,
        });
        const created = await createDestination({
          name: draft.name,
          category: draft.category,
          stance: 'recommended',
          tags: draft.tags,
          recommended_by: '',
          url: draft.url,
          address: draft.address,
          latitude: draft.latitude,
          longitude: draft.longitude,
          estimated_cost: null,
          estimated_cost_currency: 'USD',
          estimated_cost_unit: null,
          attributes: {},
          notes: draft.notes,
        });
        destId = created.id;
      }

      if (opts?.addToTripId && destId) {
        await createVisit({
          trip: opts.addToTripId,
          destination: destId,
          status: opts.visitStatus ?? 'planned',
          date: null,
          time: null,
          sort_order: 0,
          verdict: null,
          notes: opts.extraNote?.trim() ?? '',
        });
        setActionNotice(`Added "${item.place.name}" to trip!`);
      } else {
        setActionNotice(`Saved "${item.place.name}" to Places!`);
      }
      setBookmarkNote('');
      await props.onChanged();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to save place.');
    } finally {
      setSavingId(null);
    }
  };

  const handleSaveRegionListing = async (
    listing: RegionGuideListing,
    opts?: { addToTripId?: string | null },
  ) => {
    setActionError(null);
    setActionNotice(null);
    const key = `wv:${listing.section}:${listing.name}`;
    setSavingId(key);
    try {
      const existing = existingDestByNormName().get(normalizePlaceName(listing.name)) ?? null;
      let destId = existing?.id ?? null;
      if (!destId) {
        const guide = regionGuide();
        const noteParts: string[] = [];
        if (listing.summary) noteParts.push(listing.summary);
        if (guide) noteParts.push(`Source: Wikivoyage (${guide.title})`);
        const created = await createDestination({
          name: listing.name,
          category: listing.category,
          stance: 'recommended',
          tags: ['wikivoyage', listing.section],
          recommended_by: '',
          url: listing.url || guide?.url || '',
          address: listing.address || '',
          latitude: listing.latitude,
          longitude: listing.longitude,
          estimated_cost: null,
          estimated_cost_currency: 'USD',
          estimated_cost_unit: null,
          attributes: {},
          notes: noteParts.join('\n\n'),
        });
        destId = created.id;
      }

      if (opts?.addToTripId && destId) {
        await createVisit({
          trip: opts.addToTripId,
          destination: destId,
          status: 'planned',
          date: null,
          time: null,
          sort_order: 0,
          verdict: null,
          notes: '',
        });
        setActionNotice(`Added "${listing.name}" to trip!`);
      } else {
        setActionNotice(`Saved "${listing.name}" to Places!`);
      }
      await props.onChanged();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to save listing.');
    } finally {
      setSavingId(null);
    }
  };

  const handleAiRank = async () => {
    const candidates = visibleResults().slice(0, 25);
    if (candidates.length === 0 || aiRanking() || !aiConfigured() || !isOnline()) return;
    setAiRanking(true);
    setActionError(null);
    try {
      const profile = tasteProfile();
      const tripCtx =
        props.mode === 'trip' && props.trip
          ? `Trip: "${props.trip.name}" (${props.trip.status}${props.trip.start ? `, ${props.trip.start} to ${props.trip.end ?? '?'}` : ''}).`
          : 'Global bucket-list discovery.';
      const prompt = [
        'You are helping a household pick the best travel places from a list of nearby discoveries.',
        tripCtx,
        `Household taste profile: favorite categories=[${profile.topCategories.join(', ')}], favorite tags=[${profile.topTags.join(', ')}], loved repeat places=[${profile.favoritePlaceNames.slice(0, 6).join(', ')}], avoided=[${profile.avoidedPlaceNames.slice(0, 5).join(', ')}].`,
        'Choose the top 3 to 5 most compelling places for this household from the candidates below (skip already visited or avoided places unless uniquely compelling).',
        'Return ONLY a valid JSON array of objects: [{"id":"<candidate id>","reason":"<concise 1-sentence reason why they will enjoy it>"}]. No markdown fences or extra text.',
        'Candidates:',
        JSON.stringify(
          candidates.map((c) => ({
            id: c.place.externalId,
            name: c.place.name,
            category: c.place.category,
            summary: c.place.summary.slice(0, 180),
            visited: c.isVisited,
            avoided: c.isAvoided,
          })),
        ),
      ].join('\n');

      const res = await callGeminiProxy({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.3 },
      });
      const rawText = String(
        (res as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> })
          ?.candidates?.[0]?.content?.parts?.[0]?.text ?? '',
      ).trim();
      const cleaned = rawText.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
      const parsed = JSON.parse(cleaned) as Array<{ id?: string; reason?: string }>;
      if (Array.isArray(parsed)) {
        const next: Record<string, string> = {};
        for (const row of parsed) {
          if (row && typeof row.id === 'string' && typeof row.reason === 'string' && row.reason.trim()) {
            next[row.id] = row.reason.trim();
          }
        }
        setAiPicks(next);
        if (Object.keys(next).length > 0) {
          setActionNotice(`Highlighted ${Object.keys(next).length} AI picks for your household!`);
        }
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'AI ranking failed. Please try again.');
    } finally {
      setAiRanking(false);
    }
  };

  const handleSelectAnchor = (anchorId: string) => {
    setSelectedAnchorId(anchorId);
    if (anchorId === ROUTE_ANCHOR_ID && props.routePolyline && props.routePolyline.length >= 2) {
      if (map) {
        map.fitBounds(L.latLngBounds(props.routePolyline), { padding: [36, 36] });
      }
      void runCorridorSearch(props.routePolyline, milesToMeters(radiusMi()));
      return;
    }
    const a = props.tripAnchors?.find((x) => x.id === anchorId);
    if (a && map) {
      map.setView([a.latitude, a.longitude], 11);
      void runNearbySearch(a.latitude, a.longitude, milesToMeters(radiusMi()));
    }
  };

  return (
    <div class="discover-workspace">
      {/* Top Control Bar */}
      <div class="discover-controls card">
        <div class="discover-controls-row">
          <Show
            when={props.mode === 'trip' && (props.tripAnchors?.length ?? 0) > 0}
            fallback={
              <form class="discover-jump-form" onSubmit={(e) => void handleJumpSearch(e)}>
                <div class="place-lookup-input-wrap" style={{ flex: 1 }}>
                  <Search size={14} class="place-lookup-icon" aria-hidden="true" />
                  <input
                    type="text"
                    class="text-input place-lookup-input"
                    placeholder="Jump to a town, park, island, or region (e.g. Islamorada, Isle of Skye)…"
                    value={jumpQuery()}
                    onInput={(e) => setJumpQuery(e.currentTarget.value)}
                  />
                </div>
                <button type="submit" class="btn btn-sm btn-primary" disabled={jumpLoading() || !isOnline()}>
                  {jumpLoading() ? <Loader2 size={14} class="spin" /> : 'Go'}
                </button>
              </form>
            }
          >
            <div class="discover-trip-anchors">
              <select
                class="select-input compact-select"
                aria-label="Discovery anchor"
                value={selectedAnchorId()}
                onChange={(e) => handleSelectAnchor(e.currentTarget.value)}
              >
                <For each={props.tripAnchors ?? []}>
                  {(a) => (
                    <option value={a.id} selected={a.id === selectedAnchorId()}>
                      {a.kind === 'lodging' ? 'Base: ' : 'Visit: '}
                      {a.label}
                    </option>
                  )}
                </For>
                <Show when={hasRouteCorridor()}>
                  <option value={ROUTE_ANCHOR_ID} selected={selectedAnchorId() === ROUTE_ANCHOR_ID}>
                    Along the Route ({props.routePolyline!.length} stops)
                  </option>
                </Show>
              </select>

              <div class="filter-group" role="group" aria-label="Search radius">
                <For each={DISCOVERY_RADIUS_PRESETS_MI}>
                  {(mi) => (
                    <button
                      type="button"
                      class="chip"
                      classList={{ active: radiusMi() === mi }}
                      onClick={() => {
                        setRadiusMi(mi);
                        if (isRouteAnchorSelected() && props.routePolyline) {
                          void runCorridorSearch(props.routePolyline, milesToMeters(mi));
                        } else {
                          const a = selectedAnchor();
                          if (a) void runNearbySearch(a.latitude, a.longitude, milesToMeters(mi));
                        }
                      }}
                    >
                      {mi} mi
                    </button>
                  )}
                </For>
              </div>
            </div>
          </Show>

          <div class="discover-right-actions">
            <Show when={props.mode === 'global' && (regionGuide() || regionLoading())}>
              <button
                type="button"
                class="chip"
                classList={{ active: showRegionGuide() }}
                disabled={regionLoading() && !regionGuide()}
                title="View curated Wikivoyage travel guide for this region"
                onClick={toggleRegionGuidePanel}
              >
                <Show
                  when={!regionLoading()}
                  fallback={<Loader2 size={13} class="spin" aria-hidden="true" />}
                >
                  <BookOpen size={13} aria-hidden="true" />
                </Show>
                <Show when={regionGuide()} fallback="Loading Guide…">
                  {(g) => (
                    <span>
                      Region Guide: {g().title} ({g().listings.length})
                    </span>
                  )}
                </Show>
              </button>
            </Show>
            <button
              type="button"
              class="chip"
              classList={{ active: inspectMode() }}
              title="Click anywhere on the map to see what's right around that spot"
              onClick={() => setInspectMode((v) => !v)}
            >
              <Crosshair size={13} aria-hidden="true" />
              {inspectMode() ? 'Tap map to inspect…' : 'Inspect a spot'}
            </button>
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
        </div>

        <Show when={jumpResults().length > 0}>
          <div class="place-lookup-dropdown" style={{ 'margin-top': '8px' }}>
            <For each={jumpResults()}>
              {(item) => (
                <button
                  type="button"
                  class="place-lookup-row"
                  onClick={() => flyToJumpResult(item)}
                >
                  <div class="place-lookup-row-main">
                    <MapPin size={13} aria-hidden="true" />
                    <div>
                      <div class="place-lookup-row-title">
                        <strong>{item.name}</strong>
                        <span class="pill">{item.category}</span>
                      </div>
                      <Show when={item.address}>
                        <div class="place-lookup-row-sub">{item.address}</div>
                      </Show>
                    </div>
                  </div>
                </button>
              )}
            </For>
          </div>
        </Show>

        {/* Lens Toggles */}
        <div class="discover-lens-bar">
          <For each={ALL_LENSES}>
            {(lens) => (
              <button
                type="button"
                class={`chip discover-lens-chip discover-lens-${lens}`}
                classList={{ active: activeLenses().has(lens) }}
                onClick={() => toggleLens(lens)}
              >
                <span class={`discover-lens-dot hs-discover-pin-${lens}`} />
                {DISCOVERY_LENS_LABELS[lens]}
              </button>
            )}
          </For>
          <button
            type="button"
            class="chip"
            classList={{ active: showSavedPins() }}
            onClick={() => setShowSavedPins((v) => !v)}
          >
            <span class="discover-lens-dot hs-pin-visited" />
            My Saved Places ({props.destinations.filter((d) => d.latitude !== null).length})
          </button>
        </div>
      </div>

      <Show when={history.active()}>
        <HistoricalImageryBar state={history} onRefreshHere={handleRefreshHistoryHere} />
      </Show>

      {/* Main Split Map + Preview Panel */}
      <div class="discover-split">
        <div class="discover-map-pane card">
          <div
            ref={mapEl}
            class="discover-map-canvas"
            classList={{ 'is-inspecting': inspectMode() }}
          />

          <div class="discover-map-floating-top">
            <button
              type="button"
              class="btn btn-sm btn-primary discover-search-area-btn"
              disabled={searching() || !isOnline()}
              onClick={handleSearchThisArea}
            >
              <Show
                when={!searching()}
                fallback={<Loader2 size={14} class="spin" aria-hidden="true" />}
              >
                <RefreshCw size={13} aria-hidden="true" />
              </Show>
              {searching()
                ? 'Searching area…'
                : viewportDirty() || !hasSearched()
                  ? 'Search this area'
                  : 'Refresh area'}
            </button>
            <Show when={inspectMode()}>
              <span class="pill pill-warm">Click anywhere on the map to inspect nearby</span>
            </Show>
          </div>
        </div>

        {/* Side Panel: Preview Card or Results List */}
        <aside class="discover-side-pane card">
          <Show when={actionError()}>
            {(msg) => (
              <div class="form-error" role="alert" style={{ 'margin-bottom': '10px' }}>
                {msg()}
              </div>
            )}
          </Show>
          <Show when={actionNotice()}>
            {(msg) => (
              <div class="pill pill-accent" style={{ 'margin-bottom': '10px', width: 'fit-content' }}>
                <Check size={12} aria-hidden="true" />
                {msg()}
              </div>
            )}
          </Show>
          <Show when={warnings().length > 0}>
            <div class="field-hint" style={{ 'margin-bottom': '10px' }}>
              {warnings().join(' ')}
            </div>
          </Show>

          <Show
            when={showRegionGuide() && regionGuide()}
            fallback={
              <Show
                when={selectedCandidate()}
                fallback={
                  <Show
                    when={selectedSaved()}
                    fallback={
                      <div class="discover-results-list">
                        <div class="toolbar" style={{ 'margin-bottom': '8px', gap: '6px' }}>
                          <strong style={{ 'font-size': '0.92rem' }}>
                            <Show
                              when={isRouteAnchorSelected()}
                              fallback={
                                <Compass
                                  size={14}
                                  style={{ 'vertical-align': '-2px', 'margin-right': '5px' }}
                                />
                              }
                            >
                              <Route
                                size={14}
                                style={{ 'vertical-align': '-2px', 'margin-right': '5px' }}
                              />
                            </Show>
                            {isRouteAnchorSelected()
                              ? `Along the Route (${visibleResults().length})`
                              : `Discovered (${visibleResults().length})`}
                          </strong>
                          <div style={{ display: 'flex', 'align-items': 'center', gap: '4px', 'flex-wrap': 'wrap' }}>
                            <Show when={visibleResults().length > 1 && tasteProfile().hasSignal}>
                              <button
                                type="button"
                                class="chip"
                                classList={{ active: sortMode() === 'taste' }}
                                title="Rank by your household's repeat verdicts and favorite tags"
                                onClick={() =>
                                  setSortMode((m) => (m === 'taste' ? 'distance' : 'taste'))
                                }
                              >
                                <Sparkles size={11} aria-hidden="true" />
                                For You
                              </button>
                            </Show>
                            <Show when={aiConfigured() && visibleResults().length > 0 && isOnline()}>
                              <button
                                type="button"
                                class="chip"
                                classList={{ active: Object.keys(aiPicks()).length > 0 }}
                                disabled={aiRanking()}
                                title="Ask Gemini AI to highlight top picks tailored to your household"
                                onClick={() => void handleAiRank()}
                              >
                                <Show
                                  when={!aiRanking()}
                                  fallback={<Loader2 size={11} class="spin" aria-hidden="true" />}
                                >
                                  <Sparkles size={11} aria-hidden="true" />
                                </Show>
                                {aiRanking() ? 'Picking…' : 'AI Picks'}
                              </button>
                            </Show>
                            <Show when={inspectPin()}>
                              <button
                                type="button"
                                class="btn btn-sm btn-ghost"
                                onClick={() => setInspectPin(null)}
                              >
                                Clear Pin
                              </button>
                            </Show>
                          </div>
                        </div>

                    <Show
                      when={displayedResults().length > 0}
                      fallback={
                        <div class="empty-state" style={{ padding: '20px 12px' }}>
                          {searching()
                            ? 'Looking up notable places, parks, and local spots…'
                            : hasSearched()
                              ? 'No results in this area for the selected lenses. Try zooming out, enabling more lenses, or panning to a new area.'
                              : 'Jump to a region above or pan the map and click "Search this area" to discover places.'}
                        </div>
                      }
                    >
                      <div class="list-stack">
                        <For each={displayedResults()}>
                          {(item) => {
                            const aiReason = () => aiPicks()[item.place.externalId] ?? '';
                            return (
                              <button
                                type="button"
                                class="discover-list-card"
                                onClick={() => {
                                  openExternalDetail(item.place.externalId);
                                  setBookmarkNote('');
                                  map?.panTo([item.place.latitude, item.place.longitude]);
                                }}
                              >
                                <div class="discover-list-card-top">
                                  <span class={`discover-lens-dot hs-discover-pin-${item.place.lens}`} />
                                  <strong class="discover-list-card-name">{item.place.name}</strong>
                                  <Show when={item.place.distanceM !== null}>
                                    <span class="pill" style={{ 'margin-left': 'auto' }}>
                                      {formatDiscoveryDistance(item.place.distanceM)}
                                    </span>
                                  </Show>
                                </div>
                                <div class="chip-list" style={{ 'margin-top': '4px' }}>
                                  <Show when={aiReason()}>
                                    <span class="pill pill-warm">
                                      <Sparkles size={10} style={{ 'margin-right': '3px' }} />
                                      AI Pick
                                    </span>
                                  </Show>
                                  <span class="pill">{item.place.category}</span>
                                  <span class="pill">{DISCOVERY_SOURCE_LABELS[item.place.source]}</span>
                                  <Show when={item.existingDestination}>
                                    <span class="pill pill-accent">
                                      {item.alreadyOnTrip
                                        ? 'On Trip'
                                        : item.isVisited
                                          ? 'Visited'
                                          : 'In Places'}
                                    </span>
                                  </Show>
                                  <Show when={sortMode() === 'taste' && item.tasteReasons.length > 0}>
                                    <span class="pill pill-accent">{item.tasteReasons[0]}</span>
                                  </Show>
                                </div>
                                <Show when={aiReason()}>
                                  <p class="discover-list-card-summary" style={{ color: 'var(--accent-warm)' }}>
                                    {aiReason()}
                                  </p>
                                </Show>
                                <Show when={!aiReason() && item.place.summary}>
                                  <p class="discover-list-card-summary">{item.place.summary}</p>
                                </Show>
                              </button>
                            );
                          }}
                        </For>
                      </div>
                    </Show>
                  </div>
                }
              >
                {(saved) => (
                  <div class="discover-preview-card">
                    <div class="row-between">
                      <span class="pill pill-accent">In Your Places</span>
                      <button
                        type="button"
                        class="icon-btn"
                        aria-label="Back to list"
                        onClick={closeDetailPanel}
                      >
                        <X size={16} />
                      </button>
                    </div>
                    <h3 class="card-title" style={{ margin: '8px 0 4px' }}>
                      {saved().name}
                    </h3>
                    <div class="chip-list" style={{ 'margin-bottom': '10px' }}>
                      <span class="pill">{saved().category}</span>
                      <Show when={visitedDestIds().has(saved().id)}>
                        <span class="pill pill-accent">Visited</span>
                      </Show>
                      <Show when={saved().stance === 'avoid'}>
                        <span class="pill pill-danger">Avoid</span>
                      </Show>
                    </div>
                    <Show when={saved().notes}>
                      <p class="card-body" style={{ 'font-size': '0.88rem' }}>
                        {saved().notes}
                      </p>
                    </Show>
                    <div class="editor-actions" style={{ 'justify-content': 'flex-start', 'margin-top': '12px' }}>
                      <A href={destinationHref(saved().id)} class="btn btn-sm btn-primary">
                        Open in Places
                      </A>
                      <Show
                        when={
                          props.mode === 'trip' &&
                          props.trip &&
                          props.canEditTrip !== false &&
                          !props.tripDestinationIds?.has(saved().id)
                        }
                      >
                        <button
                          type="button"
                          class="btn btn-sm"
                          disabled={savingId() === saved().id}
                          onClick={async () => {
                            setSavingId(saved().id);
                            try {
                              await createVisit({
                                trip: props.trip!.id,
                                destination: saved().id,
                                status: isDoneTrip() ? 'visited' : 'planned',
                                date: null,
                                time: null,
                                sort_order: 0,
                                verdict: null,
                                notes: '',
                              });
                              setActionNotice(`Added "${saved().name}" to trip!`);
                              await props.onChanged();
                            } finally {
                              setSavingId(null);
                            }
                          }}
                        >
                          <Plus size={13} />
                          Add to Trip
                        </button>
                      </Show>
                    </div>
                  </div>
                )}
              </Show>
            }
          >
            {(cand) => {
              const p = () => cand().place;
              const isBusy = () => savingId() === p().externalId;
              return (
                <div class="discover-preview-card">
                  <div class="row-between">
                    <div class="chip-list">
                      <span class="pill">{p().category}</span>
                      <span class="pill">{DISCOVERY_SOURCE_LABELS[p().source]}</span>
                      <Show when={p().distanceM !== null}>
                        <span class="pill">{formatDiscoveryDistance(p().distanceM)}</span>
                      </Show>
                    </div>
                    <button
                      type="button"
                      class="icon-btn"
                      aria-label="Back to list"
                      onClick={closeDetailPanel}
                    >
                      <X size={16} />
                    </button>
                  </div>

                  <Show when={p().thumbnailUrl}>
                    {(thumb) => (
                      <img
                        src={thumb()}
                        alt={p().name}
                        class="discover-preview-thumb"
                        loading="lazy"
                      />
                    )}
                  </Show>

                  <h3 class="card-title" style={{ margin: '10px 0 4px' }}>
                    {p().name}
                  </h3>

                  <Show when={cand().existingDestination}>
                    {(existing) => (
                      <div class="chip-list" style={{ 'margin-bottom': '8px' }}>
                        <span class="pill pill-accent">Already in Places</span>
                        <Show when={cand().isVisited}>
                          <span class="pill pill-warm">
                            Visited{cand().latestVerdict ? ` · ${cand().latestVerdict}` : ''}
                          </span>
                        </Show>
                        <A href={destinationHref(existing().id)} class="pill pill-link">
                          View Saved →
                        </A>
                      </div>
                    )}
                  </Show>

                  <Show when={p().address}>
                    <div class="list-row-sub" style={{ 'margin-bottom': '8px' }}>
                      {p().address}
                    </div>
                  </Show>

                  <Show when={p().summary}>
                    <p class="card-body" style={{ 'font-size': '0.88rem', margin: '0 0 10px' }}>
                      {p().summary}
                    </p>
                  </Show>

                  <div class="chip-list" style={{ 'margin-bottom': '12px' }}>
                    <Show when={p().url}>
                      <a
                        href={p().url}
                        target="_blank"
                        rel="noopener noreferrer"
                        class="pill pill-link"
                      >
                        <ExternalLink size={11} style={{ 'margin-right': '4px' }} />
                        Website
                      </a>
                    </Show>
                    <Show when={p().wikipediaUrl && p().wikipediaUrl !== p().url}>
                      <a
                        href={p().wikipediaUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        class="pill pill-link"
                      >
                        <ExternalLink size={11} style={{ 'margin-right': '4px' }} />
                        Wikipedia
                      </a>
                    </Show>
                  </div>

                  {/* Context-aware Action Bar */}
                  <Show
                    when={props.mode === 'trip' && props.trip}
                    fallback={
                      <div class="discover-actions-stack">
                        <div class="discover-actions-row">
                          <Show when={!cand().existingDestination}>
                            <button
                              type="button"
                              class="btn btn-sm btn-primary"
                              disabled={isBusy()}
                              onClick={() => void handleSavePlace(cand())}
                            >
                              <BookmarkPlus size={14} />
                              {isBusy() ? 'Saving…' : 'Save to Places'}
                            </button>
                            <Show when={props.onCustomizeDraft}>
                              <button
                                type="button"
                                class="btn btn-sm"
                                onClick={() =>
                                  props.onCustomizeDraft?.(discoveredPlaceToDraft(p()))
                                }
                              >
                                <Pencil size={13} />
                                Customize
                              </button>
                            </Show>
                          </Show>
                        </div>

                        <Show when={activeTrips().length > 0}>
                          <div class="discover-add-to-trip-row">
                            <select
                              class="select-input compact-select"
                              aria-label="Choose trip to add place to"
                              value={addToTripId()}
                              onChange={(e) => setAddToTripId(e.currentTarget.value)}
                            >
                              <option value="" selected={addToTripId() === ''}>
                                Add to a trip…
                              </option>
                              <For each={activeTrips()}>
                                {(t) => (
                                  <option value={t.id} selected={t.id === addToTripId()}>
                                    {t.name}
                                  </option>
                                )}
                              </For>
                            </select>
                            <button
                              type="button"
                              class="btn btn-sm"
                              disabled={!addToTripId() || isBusy()}
                              onClick={() =>
                                void handleSavePlace(cand(), { addToTripId: addToTripId() })
                              }
                            >
                              <Plus size={13} />
                              Add
                            </button>
                          </div>
                        </Show>
                      </div>
                    }
                  >
                    <div class="discover-actions-stack">
                      <Show when={isDoneTrip()}>
                        <input
                          type="text"
                          class="text-input"
                          placeholder={`Optional note (e.g. "Saw sign on ${props.trip!.name}")`}
                          value={bookmarkNote()}
                          onInput={(e) => setBookmarkNote(e.currentTarget.value)}
                        />
                      </Show>

                      <div class="discover-actions-row">
                        <Show
                          when={isDoneTrip()}
                          fallback={
                            <>
                              <Show when={props.canEditTrip !== false && !cand().alreadyOnTrip}>
                                <button
                                  type="button"
                                  class="btn btn-sm btn-primary"
                                  disabled={isBusy()}
                                  onClick={() =>
                                    void handleSavePlace(cand(), {
                                      addToTripId: props.trip!.id,
                                      visitStatus: 'planned',
                                    })
                                  }
                                >
                                  <Plus size={14} />
                                  {isBusy() ? 'Adding…' : 'Add to Trip'}
                                </button>
                              </Show>
                              <Show when={!cand().existingDestination}>
                                <button
                                  type="button"
                                  class="btn btn-sm"
                                  disabled={isBusy()}
                                  onClick={() => void handleSavePlace(cand())}
                                >
                                  <BookmarkPlus size={13} />
                                  Bookmark Only
                                </button>
                              </Show>
                            </>
                          }
                        >
                          <Show when={!cand().existingDestination}>
                            <button
                              type="button"
                              class="btn btn-sm btn-primary"
                              disabled={isBusy()}
                              onClick={() =>
                                void handleSavePlace(cand(), {
                                  extraNote:
                                    bookmarkNote().trim() ||
                                    `Spotted near ${props.trip!.name} — bookmark for a future trip.`,
                                })
                              }
                            >
                              <Sparkles size={14} />
                              {isBusy() ? 'Saving…' : 'Bookmark for Later'}
                            </button>
                          </Show>
                          <Show when={props.canEditTrip !== false && !cand().alreadyOnTrip}>
                            <button
                              type="button"
                              class="btn btn-sm"
                              disabled={isBusy()}
                              onClick={() =>
                                void handleSavePlace(cand(), {
                                  addToTripId: props.trip!.id,
                                  visitStatus: 'visited',
                                  extraNote: bookmarkNote().trim(),
                                })
                              }
                            >
                              <Plus size={13} />
                              Add Retroactive Visit
                            </button>
                          </Show>
                        </Show>
                      </div>
                    </div>
                  </Show>
                </div>
              );
            }}
          </Show>
            }
          >
            {(guide) => (
              <div class="discover-region-guide">
                <div class="row-between" style={{ 'margin-bottom': '6px' }}>
                  <div style={{ display: 'flex', 'align-items': 'center', gap: '6px', 'min-width': 0 }}>
                    <BookOpen size={15} aria-hidden="true" />
                    <strong style={{ 'font-size': '0.95rem', overflow: 'hidden', 'text-overflow': 'ellipsis', 'white-space': 'nowrap' }}>
                      {guide().title}
                    </strong>
                  </div>
                  <div style={{ display: 'flex', 'align-items': 'center', gap: '6px' }}>
                    <Show when={guide().url}>
                      <a
                        href={guide().url}
                        target="_blank"
                        rel="noopener noreferrer"
                        class="pill pill-link"
                      >
                        <ExternalLink size={11} style={{ 'margin-right': '3px' }} />
                        Wikivoyage
                      </a>
                    </Show>
                    <button
                      type="button"
                      class="icon-btn"
                      aria-label="Close Region Guide"
                      onClick={closeDetailPanel}
                    >
                      <X size={16} />
                    </button>
                  </div>
                </div>

                <Show when={guide().summary}>
                  <p class="card-body" style={{ 'font-size': '0.84rem', margin: '0 0 10px' }}>
                    {guide().summary}
                  </p>
                </Show>

                <Show when={availableRegionSections().length > 1}>
                  <div class="chip-list" style={{ 'margin-bottom': '10px' }}>
                    <button
                      type="button"
                      class="chip"
                      classList={{ active: regionSection() === 'all' }}
                      onClick={() => setRegionSection('all')}
                    >
                      All ({guide().listings.length})
                    </button>
                    <For each={availableRegionSections()}>
                      {(sec) => (
                        <button
                          type="button"
                          class="chip"
                          classList={{ active: regionSection() === sec }}
                          onClick={() => setRegionSection(sec)}
                        >
                          {REGION_GUIDE_SECTION_LABELS[sec]}
                        </button>
                      )}
                    </For>
                  </div>
                </Show>

                <Show when={activeTrips().length > 0}>
                  <div class="discover-add-to-trip-row" style={{ 'margin-bottom': '10px' }}>
                    <select
                      class="select-input compact-select"
                      aria-label="Optional trip for quick add"
                      value={addToTripId()}
                      onChange={(e) => setAddToTripId(e.currentTarget.value)}
                    >
                      <option value="" selected={addToTripId() === ''}>
                        Save to Places only…
                      </option>
                      <For each={activeTrips()}>
                        {(t) => (
                          <option value={t.id} selected={t.id === addToTripId()}>
                            Also add to: {t.name}
                          </option>
                        )}
                      </For>
                    </select>
                  </div>
                </Show>

                <Show
                  when={filteredRegionListings().length > 0}
                  fallback={
                    <div class="empty-state" style={{ padding: '16px 8px' }}>
                      No structured listings found in this section. Open the Wikivoyage link above
                      to read the full guide.
                    </div>
                  }
                >
                  <div class="list-stack">
                    <For each={filteredRegionListings()}>
                      {(listing) => {
                        const existing = () =>
                          existingDestByNormName().get(normalizePlaceName(listing.name)) ?? null;
                        const key = () => `wv:${listing.section}:${listing.name}`;
                        const isBusy = () => savingId() === key();
                        return (
                          <div class="discover-list-card" style={{ cursor: 'default' }}>
                            <div class="discover-list-card-top">
                              <strong class="discover-list-card-name">{listing.name}</strong>
                              <span class="pill" style={{ 'margin-left': 'auto' }}>
                                {REGION_GUIDE_SECTION_LABELS[listing.section]}
                              </span>
                            </div>
                            <div class="chip-list" style={{ 'margin-top': '4px' }}>
                              <span class="pill">{listing.category}</span>
                              <Show when={existing()}>
                                {(dest) => (
                                  <A href={destinationHref(dest().id)} class="pill pill-accent">
                                    In Places
                                  </A>
                                )}
                              </Show>
                            </div>
                            <Show when={listing.summary}>
                              <p class="discover-list-card-summary">{listing.summary}</p>
                            </Show>
                            <div class="discover-actions-row" style={{ 'margin-top': '8px' }}>
                              <Show when={listing.latitude !== null && listing.longitude !== null}>
                                <button
                                  type="button"
                                  class="btn btn-sm btn-ghost"
                                  onClick={() => {
                                    if (
                                      map &&
                                      listing.latitude !== null &&
                                      listing.longitude !== null
                                    ) {
                                      map.setView([listing.latitude, listing.longitude], 15);
                                    }
                                  }}
                                >
                                  <MapPin size={12} />
                                  Map
                                </button>
                              </Show>
                              <Show when={!existing() || addToTripId()}>
                                <button
                                  type="button"
                                  class="btn btn-sm btn-primary"
                                  disabled={isBusy()}
                                  onClick={() =>
                                    void handleSaveRegionListing(listing, {
                                      addToTripId: addToTripId() || null,
                                    })
                                  }
                                >
                                  <Show when={addToTripId()} fallback={<BookmarkPlus size={12} />}>
                                    <Plus size={12} />
                                  </Show>
                                  {isBusy()
                                    ? 'Saving…'
                                    : addToTripId()
                                      ? 'Add to Trip'
                                      : 'Save to Places'}
                                </button>
                              </Show>
                            </div>
                          </div>
                        );
                      }}
                    </For>
                  </div>
                </Show>
              </div>
            )}
          </Show>
        </aside>
      </div>
    </div>
  );
}
