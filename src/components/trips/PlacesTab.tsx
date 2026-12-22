import { A } from '@solidjs/router';
import { confirmDialog } from '@/lib/confirm-dialog';
import {
  ArrowDown,
  ArrowUp,
  BookmarkPlus,
  ChevronDown,
  ChevronRight,
  Compass,
  DollarSign,
  Loader2,
  MapPin,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-solid';
import { For, Show, createEffect, createMemo, createSignal } from 'solid-js';
import { Portal } from 'solid-js/web';
import { MarkdownContent } from '@/components/MarkdownContent';
import { TimeAgoBadge } from '@/components/TimeAgoBadge';
import { TripDatePicker } from '@/components/TripDatePicker';
import { CoordinatePicker } from '@/components/maps/CoordinatePicker';
import { PhotoStrip } from '@/components/media/PhotoStrip';
import { DiscoverMapWorkspace } from '@/components/places/DiscoverMapWorkspace';
import { BookingRemindersBanner } from '@/components/trips/BookingRemindersBanner';
import { DocumentQuickBadges } from '@/components/trips/DocumentQuickBadges';
import { VisitVoteBar } from '@/components/trips/VisitVoteBar';
import {
  DISCOVERY_RADIUS_PRESETS_MI,
  DISCOVERY_SOURCE_LABELS,
  VISIT_RADIUS_PRESETS_M,
  annotateDiscoveredPlaces,
  buildTripRoutePolyline,
  computeBookingReminderSuggestions,
  countVisitsNeedingMyVote,
  destinationHref,
  discoveredPlaceToDraft,
  filterAndSortVisitsByVotes,
  findSavedPlacesAlongRoute,
  findSavedPlacesNearby,
  formatCurrency,
  formatDiscoveryDistance,
  formatLeadTimeSummary,
  groupVotesByVisit,
  isCandidateVisit,
  isVotingTripStatus,
  mergeCorridorDiscoveredPlaces,
  milesToMeters,
  parseCoordinatePair,
  resolveTripDiscoveryAnchors,
  resolveVisitCoordinates,
  sampleRouteCorridorPoints,
  searchDestinationsForTrip,
  type BookingLeadUnit,
  type BookingReminderSuggestion,
  type CandidateVoteFilter,
  type CandidateVoteSort,
  type Destination,
  type DiscoveredPlace,
  type Expense,
  type Lodging,
  type TripDocument,
  type TripEntry,
  type TripPhoto,
  type Visit,
  type VisitStatus,
  type VisitVerdict,
  type VisitVote,
} from '@/engine';
import { syncBookingReminderForEntity } from '@/lib/booking-sync';
import { enqueueVisitUpdate } from '@/lib/offline-sync';
import type { HouseholdUser } from '@/lib/pb-catalog';
import { fetchDiscoverNearby } from '@/lib/pb-discovery';
import {
  createDestination,
  createVisit,
  deleteVisit,
  updateVisit,
} from '@/lib/pb-places';
import type { TripRecord } from '@/lib/pb-trips';
import { currentUser } from '@/lib/pocketbase';
import {
  createFormDirtyTracker,
  guardNavigation,
  registerUnsavedForm,
} from '@/lib/unsaved-guard';

export interface PlacesTabProps {
  trip: TripRecord;
  allTrips: TripRecord[];
  destinations: Destination[];
  lodgings?: Lodging[];
  allVisits: Visit[];
  visitVotes: VisitVote[];
  usersById: Map<string, HouseholdUser>;
  photos: TripPhoto[];
  documents?: TripDocument[];
  expenses: Expense[];
  entries?: TripEntry[];
  canEdit?: boolean;
  canVote?: boolean;
  isOnline?: boolean;
  fileToken: string;
  pendingIds?: Set<string>;
  onAcceptBookingReminder?: (suggestion: BookingReminderSuggestion) => Promise<void>;
  onDismissBookingReminder?: (suggestion: BookingReminderSuggestion) => Promise<void>;
  onPromoteVisitToBudget: (visit: Visit, destination: Destination) => Promise<void>;
  onOpenBudget: () => void;
  onOpenOverview?: () => void;
  discoverAnchorPrefill?: string | null;
  onDiscoverAnchorPrefillConsumed?: () => void;
  onRefresh: () => Promise<void>;
}

export function PlacesTab(props: PlacesTabProps) {
  const [editingVisitId, setEditingVisitId] = createSignal<string | null>(null);
  const [visitDate, setVisitDate] = createSignal('');
  const [visitTime, setVisitTime] = createSignal('');
  const [visitNotes, setVisitNotes] = createSignal('');
  const [visitLat, setVisitLat] = createSignal<number | null>(null);
  const [visitLng, setVisitLng] = createSignal<number | null>(null);
  const [visitCoordsText, setVisitCoordsText] = createSignal('');
  const [visitRadiusM, setVisitRadiusM] = createSignal<number | null>(null);
  const [visitRequiresRes, setVisitRequiresRes] = createSignal(false);
  const [visitLeadVal, setVisitLeadVal] = createSignal('');
  const [visitLeadUnit, setVisitLeadUnit] = createSignal<BookingLeadUnit>('days');
  const [visitOpenTime, setVisitOpenTime] = createSignal('');
  const [visitBookBy, setVisitBookBy] = createSignal('');

  const [quickQuery, setQuickQuery] = createSignal('');
  const [quickOpen, setQuickOpen] = createSignal(false);
  const [voteFilter, setVoteFilter] = createSignal<CandidateVoteFilter>('all');
  const [voteSort, setVoteSort] = createSignal<CandidateVoteSort>('default');
  const [error, setError] = createSignal<string | null>(null);
  const [busy, setBusy] = createSignal(false);

  // Trip-anchored Discovery state
  const [nearbyOpen, setNearbyOpen] = createSignal(false);
  const [nearbyMapOpen, setNearbyMapOpen] = createSignal(false);
  const [nearbyAnchorId, setNearbyAnchorId] = createSignal('');
  const [nearbyRadiusMi, setNearbyRadiusMi] = createSignal<number>(15);
  const [onlyUnvisited, setOnlyUnvisited] = createSignal(props.trip.status !== 'done');
  const [nearbyExternal, setNearbyExternal] = createSignal<DiscoveredPlace[]>([]);
  const [nearbyLoading, setNearbyLoading] = createSignal(false);
  const [nearbyWarning, setNearbyWarning] = createSignal<string | null>(null);
  const [nearbyHasFetched, setNearbyHasFetched] = createSignal(false);
  const [nearbyActionId, setNearbyActionId] = createSignal<string | null>(null);

  createEffect(() => {
    const prefill = props.discoverAnchorPrefill;
    if (prefill) {
      setNearbyAnchorId(prefill);
      setNearbyOpen(true);
      setNearbyExternal([]);
      setNearbyHasFetched(false);
      props.onDiscoverAnchorPrefillConsumed?.();
    }
  });

  const isDoneTrip = () => props.trip.status === 'done';

  const canEditTripFlag = () => props.canEdit !== false;
  const canVoteTripFlag = () => props.canVote ?? canEditTripFlag();
  const isOnlineFlag = () => props.isOnline !== false;
  const currentUserId = () => currentUser()?.id ?? null;

  const destsById = createMemo(() => new Map(props.destinations.map((d) => [d.id, d])));
  const budgetedVisitIds = createMemo(
    () => new Set(props.expenses.map((e) => e.visit).filter((v): v is string => Boolean(v))),
  );

  const formatPlaceCost = (place: Destination | undefined): string | null => {
    if (!place || place.estimated_cost === null || place.estimated_cost <= 0) return null;
    const base = formatCurrency(
      place.estimated_cost,
      place.estimated_cost_currency || props.trip.home_currency || 'USD',
    );
    if (place.estimated_cost_unit === 'per_person') return `~${base}/person`;
    if (place.estimated_cost_unit === 'per_night') return `~${base}/night`;
    return `~${base}`;
  };

  const handlePromoteToBudget = async (visit: Visit, destination: Destination) => {
    setError(null);
    setBusy(true);
    try {
      await props.onPromoteVisitToBudget(visit, destination);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add place cost to budget.');
    } finally {
      setBusy(false);
    }
  };

  const tripVisits = createMemo(() =>
    props.allVisits
      .filter((v) => v.trip === props.trip.id)
      .sort(
        (a, b) =>
          (a.date ?? '9999').localeCompare(b.date ?? '9999') || a.sort_order - b.sort_order,
      ),
  );

  const visitDestIds = createMemo(() => new Set(tripVisits().map((v) => v.destination)));

  const votesByVisit = createMemo(() => groupVotesByVisit(props.visitVotes));

  const hasCandidateVisits = createMemo(() => tripVisits().some((v) => isCandidateVisit(v)));

  const showVotingToolbar = createMemo(
    () =>
      isVotingTripStatus(props.trip.status) &&
      (hasCandidateVisits() || props.visitVotes.length > 0),
  );

  const needsMyVoteCount = createMemo(() =>
    countVisitsNeedingMyVote(tripVisits(), votesByVisit(), currentUserId()),
  );

  const displayedVisits = createMemo(() =>
    filterAndSortVisitsByVotes(tripVisits(), votesByVisit(), {
      currentUserId: currentUserId(),
      filter: showVotingToolbar() ? voteFilter() : 'all',
      sort: showVotingToolbar() ? voteSort() : 'default',
    }),
  );

  const isCustomOrderActive = () =>
    showVotingToolbar() && (voteFilter() !== 'all' || voteSort() !== 'default');

  const visitBookingSuggestions = createMemo(() =>
    computeBookingReminderSuggestions(
      props.trip,
      [],
      [],
      tripVisits(),
      destsById(),
      props.entries ?? [],
    ),
  );

  const quickSearchResults = createMemo(() =>
    searchDestinationsForTrip(quickQuery(), props.destinations, visitDestIds()),
  );

  const moveVisit = async (index: number, delta: -1 | 1) => {
    const list = tripVisits();
    const targetIdx = index + delta;
    if (targetIdx < 0 || targetIdx >= list.length) return;
    const current = list[index];
    const swap = list[targetIdx];
    setError(null);
    setBusy(true);
    try {
      const nextCurrentOrder =
        swap.sort_order === current.sort_order ? targetIdx + 1 : swap.sort_order;
      const nextSwapOrder =
        swap.sort_order === current.sort_order ? index + 1 : current.sort_order;
      await Promise.all([
        updateVisit(current.id, { sort_order: nextCurrentOrder }),
        updateVisit(swap.id, { sort_order: nextSwapOrder }),
      ]);
      await props.onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to reorder visits.');
    } finally {
      setBusy(false);
    }
  };

  const handleAddVisitForPlace = async (dest: Destination) => {
    setError(null);
    setBusy(true);
    try {
      await createVisit({
        trip: props.trip.id,
        destination: dest.id,
        status: 'planned',
        date: null,
        time: null,
        sort_order: tripVisits().length + 1,
        verdict: null,
        latitude: null,
        longitude: null,
        radius_m: null,
        notes: '',
      });
      await props.onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add place to trip.');
    } finally {
      setBusy(false);
    }
  };

  const handleQuickSelectPlace = async (dest: Destination) => {
    setQuickQuery('');
    setQuickOpen(false);
    await handleAddVisitForPlace(dest);
  };

  const handleQuickCreateAndAddPlace = async () => {
    const trimmed = quickQuery().trim();
    if (!trimmed) return;
    setQuickQuery('');
    setQuickOpen(false);
    setError(null);
    setBusy(true);
    try {
      const created = await createDestination({
        name: trimmed,
        category: 'activity',
        stance: 'recommended',
        tags: [],
        latitude: null,
        longitude: null,
        notes: '',
      });
      await createVisit({
        trip: props.trip.id,
        destination: created.id,
        status: 'planned',
        date: null,
        time: null,
        sort_order: tripVisits().length + 1,
        verdict: null,
        latitude: null,
        longitude: null,
        radius_m: null,
        notes: '',
      });
      await props.onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create and add place.');
    } finally {
      setBusy(false);
    }
  };

  const handlePatchVisit = async (
    visit: Visit,
    patch: Partial<Omit<Visit, 'id' | 'trip' | 'destination'>>,
  ) => {
    setError(null);
    setBusy(true);
    const offline = typeof navigator !== 'undefined' && !navigator.onLine;
    try {
      if (offline) {
        const offlinePatch: Partial<Pick<Visit, 'status' | 'verdict' | 'notes' | 'date' | 'time'>> =
          {};
        if (patch.status !== undefined) offlinePatch.status = patch.status;
        if (patch.verdict !== undefined) offlinePatch.verdict = patch.verdict;
        if (patch.notes !== undefined) offlinePatch.notes = patch.notes;
        if (patch.date !== undefined) offlinePatch.date = patch.date;
        if (patch.time !== undefined) offlinePatch.time = patch.time;
        await enqueueVisitUpdate(props.trip.id, visit.id, offlinePatch);
      } else {
        const updated = await updateVisit(visit.id, patch);
        const linkedPlace = destsById().get(updated.destination) ?? null;
        await syncBookingReminderForEntity(
          props.trip,
          'visit',
          updated,
          linkedPlace,
          props.entries,
        ).catch(() => {});
        await props.onRefresh();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update visit.');
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveVisit = async (visit: Visit) => {
    const placeName = destsById().get(visit.destination)?.name ?? 'this place';
    if (
      !(await confirmDialog({
        title: 'Remove Visit',
        message: `Remove "${placeName}" from this trip?`,
        confirmLabel: 'Remove',
      }))
    ) {
      return;
    }
    setError(null);
    setBusy(true);
    try {
      await deleteVisit(visit.id);
      if (editingVisitId() === visit.id) setEditingVisitId(null);
      await props.onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove visit.');
    } finally {
      setBusy(false);
    }
  };

  const visitDirty = createFormDirtyTracker(() => ({
    date: visitDate(),
    time: visitTime(),
    notes: visitNotes(),
    lat: visitLat(),
    lng: visitLng(),
    radius: visitRadiusM(),
    requiresRes: visitRequiresRes(),
    leadVal: visitLeadVal(),
    leadUnit: visitLeadUnit(),
    openTime: visitOpenTime(),
    bookBy: visitBookBy(),
  }));

  const closeVisitDetails = () => {
    setEditingVisitId(null);
    visitDirty.clearBaseline();
  };

  const openVisitDetails = (v: Visit) => {
    guardNavigation(() => {
      setEditingVisitId(v.id);
      setVisitDate(v.date ?? '');
      setVisitTime(v.time ?? '');
      setVisitNotes(v.notes);
      setVisitLat(v.latitude ?? null);
      setVisitLng(v.longitude ?? null);
      setVisitCoordsText(
        v.latitude != null && v.longitude != null
          ? `${v.latitude.toFixed(5)}, ${v.longitude.toFixed(5)}`
          : '',
      );
      setVisitRadiusM(v.radius_m ?? null);
      setVisitRequiresRes(Boolean(v.requires_reservation));
      setVisitLeadVal(v.booking_lead_value ? String(v.booking_lead_value) : '');
      setVisitLeadUnit(v.booking_lead_unit ?? 'days');
      setVisitOpenTime(v.booking_open_time ?? '');
      setVisitBookBy(v.book_by ?? '');
      visitDirty.captureBaseline();
    });
  };

  const saveVisitDetailsFor = async (v: Visit): Promise<boolean> => {
    const parsedLead = visitLeadVal().trim() === '' ? null : Math.trunc(Number(visitLeadVal()));
    const validLead =
      parsedLead !== null && Number.isFinite(parsedLead) && parsedLead > 0 ? parsedLead : null;
    await handlePatchVisit(v, {
      date: visitDate() || null,
      time: visitTime().trim() || null,
      notes: visitNotes().trim(),
      latitude: visitLat(),
      longitude: visitLng(),
      radius_m: visitLat() !== null && visitLng() !== null ? visitRadiusM() : null,
      requires_reservation: visitRequiresRes(),
      booking_lead_value: validLead,
      booking_lead_unit: validLead ? visitLeadUnit() : null,
      booking_open_time: visitOpenTime().trim() || null,
      book_by: visitBookBy().trim() || null,
    });
    if (error()) return false;
    closeVisitDetails();
    return true;
  };

  const saveVisitDetails = async (v: Visit, e: SubmitEvent) => {
    e.preventDefault();
    await saveVisitDetailsFor(v);
  };

  registerUnsavedForm({
    label: () => 'Visit Details',
    isDirty: () => editingVisitId() !== null && visitDirty.isDirty(),
    save: async () => {
      const id = editingVisitId();
      const v = id ? tripVisits().find((item) => item.id === id) : undefined;
      if (!v) return true;
      return saveVisitDetailsFor(v);
    },
    discard: closeVisitDetails,
  });

  // Trip Discovery memos & handlers
  const ROUTE_ANCHOR_ID = '__route__';
  const tripDestIdSet = createMemo(() => new Set(tripVisits().map((v) => v.destination)));
  const discoveryAnchors = createMemo(() =>
    resolveTripDiscoveryAnchors(
      props.lodgings ?? [],
      tripVisits(),
      props.destinations,
      props.trip.waypoints ?? [],
    ),
  );
  const routePolyline = createMemo(() =>
    buildTripRoutePolyline(
      props.lodgings ?? [],
      tripVisits(),
      props.destinations,
      props.trip.waypoints ?? [],
    ),
  );
  const hasRouteCorridor = () => routePolyline().length >= 2;
  const isRouteMode = () => hasRouteCorridor() && nearbyAnchorId() === ROUTE_ANCHOR_ID;
  const activeAnchor = createMemo(() => {
    const anchors = discoveryAnchors();
    if (anchors.length === 0) return null;
    const id = nearbyAnchorId();
    if (id === ROUTE_ANCHOR_ID) return anchors[0];
    return anchors.find((a) => a.id === id) ?? anchors[0];
  });
  const selectedAnchorValue = () =>
    isRouteMode() ? ROUTE_ANCHOR_ID : (activeAnchor()?.id ?? '');

  const savedNearby = createMemo(() => {
    if (isRouteMode()) {
      return findSavedPlacesAlongRoute(
        routePolyline(),
        props.destinations,
        props.allVisits,
        {
          corridorWidthM: milesToMeters(nearbyRadiusMi()),
          excludeDestinationIds: tripDestIdSet(),
          onlyUnvisited: onlyUnvisited(),
          limit: 10,
        },
      );
    }
    const anchor = activeAnchor();
    if (!anchor) return [];
    return findSavedPlacesNearby(
      { latitude: anchor.latitude, longitude: anchor.longitude },
      props.destinations,
      props.allVisits,
      {
        radiusM: milesToMeters(nearbyRadiusMi()),
        excludeDestinationIds: tripDestIdSet(),
        onlyUnvisited: onlyUnvisited(),
        limit: 10,
      },
    );
  });

  const annotatedExternalNearby = createMemo(() => {
    const all = annotateDiscoveredPlaces(
      nearbyExternal(),
      props.destinations,
      props.allVisits,
      tripDestIdSet(),
    );
    return all
      .filter((item) => {
        if (item.alreadyOnTrip) return false;
        if (onlyUnvisited() && (item.isVisited || item.isAvoided)) return false;
        return true;
      })
      .slice(0, 10);
  });

  const handleLoadTripNearby = async () => {
    const anchor = activeAnchor();
    if (!anchor && !isRouteMode()) return;
    if (!isOnlineFlag()) {
      setNearbyWarning('Offline — showing your saved places nearby only.');
      return;
    }
    setNearbyLoading(true);
    setNearbyWarning(null);
    try {
      const radiusM = milesToMeters(nearbyRadiusMi());
      if (isRouteMode()) {
        const polyline = routePolyline();
        const samples = sampleRouteCorridorPoints(polyline, 4);
        const responses = await Promise.all(
          samples.map((s) =>
            fetchDiscoverNearby({
              lat: s.latitude,
              lng: s.longitude,
              radiusM,
              lens: 'all',
            }),
          ),
        );
        const merged = mergeCorridorDiscoveredPlaces(
          responses.map((r) => r.items),
          polyline,
          radiusM,
        );
        const uniqueWarnings = Array.from(
          new Set(responses.flatMap((r) => r.warnings).filter(Boolean)),
        );
        setNearbyExternal(merged);
        setNearbyHasFetched(true);
        if (uniqueWarnings.length > 0) setNearbyWarning(uniqueWarnings.join(' '));
      } else if (anchor) {
        const res = await fetchDiscoverNearby({
          lat: anchor.latitude,
          lng: anchor.longitude,
          radiusM,
          lens: 'all',
        });
        setNearbyExternal(res.items);
        setNearbyHasFetched(true);
        if (res.warnings.length > 0) setNearbyWarning(res.warnings.join(' '));
      }
    } catch (err) {
      setNearbyWarning(err instanceof Error ? err.message : 'Unable to fetch nearby places.');
    } finally {
      setNearbyLoading(false);
    }
  };

  const handleNearbyDiscoveredAction = async (
    candidate: DiscoveredPlace,
    existingDest: Destination | null,
    mode: 'add_to_trip' | 'bookmark',
  ) => {
    setError(null);
    setNearbyActionId(candidate.externalId);
    try {
      let destId = existingDest?.id ?? null;
      if (!destId) {
        const draft = discoveredPlaceToDraft(candidate, {
          extraNote:
            mode === 'bookmark' && isDoneTrip()
              ? `Spotted near ${props.trip.name} — bookmark for a future trip.`
              : undefined,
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
      if (mode === 'add_to_trip' && destId) {
        await createVisit({
          trip: props.trip.id,
          destination: destId,
          status: isDoneTrip() ? 'visited' : 'planned',
          date: null,
          time: null,
          sort_order: tripVisits().length + 1,
          verdict: null,
          notes: '',
        });
      }
      await props.onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save place.');
    } finally {
      setNearbyActionId(null);
    }
  };

  return (
    <div class="tab-panel">
      <Show when={error()}>
        {(msg) => (
          <div class="form-error" role="alert">
            {msg()}
          </div>
        )}
      </Show>

      <Show when={props.onAcceptBookingReminder && props.onDismissBookingReminder}>
        <BookingRemindersBanner
          suggestions={visitBookingSuggestions()}
          canEdit={props.canEdit}
          onAcceptSuggestion={(s) => props.onAcceptBookingReminder!(s)}
          onDismissSuggestion={(s) => props.onDismissBookingReminder!(s)}
        />
      </Show>

      <div class="card editor-card">
        <div class="toolbar">
          <h3 class="card-title" style={{ margin: 0 }}>
            Places &amp; Visits ({tripVisits().length})
          </h3>
          <A href="/destinations" class="btn btn-sm">
            Places Library
          </A>
        </div>

        <Show when={canEditTripFlag()}>
          <div class="dest-search-container quick-place-add">
            <div class="search-wrap" style={{ 'min-height': '40px' }}>
              <Search size={15} aria-hidden="true" />
              <input
                type="text"
                class="search-input"
                placeholder="Search saved places to add, or type a new place name…"
                disabled={busy()}
                value={quickQuery()}
                onFocus={() => setQuickOpen(true)}
                onBlur={() => setTimeout(() => setQuickOpen(false), 160)}
                onInput={(e) => {
                  setQuickQuery(e.currentTarget.value);
                  setQuickOpen(true);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    const res = quickSearchResults();
                    if (res.matches.length > 0) {
                      void handleQuickSelectPlace(res.matches[0].destination);
                    } else if (quickQuery().trim() && !res.exactMatchExists) {
                      void handleQuickCreateAndAddPlace();
                    }
                  } else if (e.key === 'Escape') {
                    setQuickOpen(false);
                  }
                }}
              />
              <Show when={quickQuery()}>
                <button
                  type="button"
                  class="icon-btn"
                  aria-label="Clear search"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    setQuickQuery('');
                  }}
                >
                  <X size={14} />
                </button>
              </Show>
            </div>

            <Show
              when={
                quickOpen() &&
                (quickSearchResults().matches.length > 0 ||
                  (quickQuery().trim() && !quickSearchResults().exactMatchExists))
              }
            >
              <div class="dest-dropdown quick-place-dropdown" role="listbox">
                <For each={quickSearchResults().matches}>
                  {(item) => (
                    <button
                      type="button"
                      role="option"
                      class="dest-dropdown-item quick-place-option"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        void handleQuickSelectPlace(item.destination);
                      }}
                    >
                      <Plus size={14} class="kind-icon" aria-hidden="true" />
                      <span class="quick-place-option-name">{item.destination.name}</span>
                      <span class="pill">{item.destination.category}</span>
                      <For each={(item.destination.tags ?? []).slice(0, 2)}>
                        {(tag) => <span class="pill">{tag}</span>}
                      </For>
                      <Show when={item.alreadyOnTrip}>
                        <span class="pill pill-accent">On trip</span>
                      </Show>
                    </button>
                  )}
                </For>

                <Show when={quickQuery().trim() && !quickSearchResults().exactMatchExists}>
                  <button
                    type="button"
                    class="dest-dropdown-item dest-dropdown-create"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      void handleQuickCreateAndAddPlace();
                    }}
                  >
                    <Plus size={14} aria-hidden="true" />
                    <span>Create &amp; add &ldquo;{quickQuery().trim()}&rdquo; to this trip</span>
                  </button>
                </Show>
              </div>
            </Show>
          </div>
        </Show>

        <Show when={showVotingToolbar()}>
          <div class="vote-toolbar" role="region" aria-label="Candidate visit voting filters and sort">
            <div class="chip-list">
              <button
                type="button"
                class="chip"
                classList={{ active: voteFilter() === 'all' }}
                onClick={() => setVoteFilter('all')}
              >
                All ({tripVisits().length})
              </button>
              <Show when={canVoteTripFlag() && currentUserId()}>
                <button
                  type="button"
                  class="chip"
                  classList={{ active: voteFilter() === 'needs_my_vote' }}
                  onClick={() => setVoteFilter('needs_my_vote')}
                >
                  Needs My Vote ({needsMyVoteCount()})
                </button>
              </Show>
            </div>
            <div class="vote-sort-group">
              <label class="list-row-sub" for="visits-vote-sort">
                Sort
              </label>
              <select
                id="visits-vote-sort"
                class="select-input compact-select"
                value={voteSort()}
                onChange={(e) => setVoteSort(e.currentTarget.value as CandidateVoteSort)}
              >
                <option value="default" selected={voteSort() === 'default'}>
                  Default order
                </option>
                <option value="consensus" selected={voteSort() === 'consensus'}>
                  Top Voted (Must-Do first)
                </option>
              </select>
            </div>
          </div>
        </Show>

        <Show
          when={tripVisits().length > 0}
          fallback={
            <p class="card-body">
              No places added yet. Search above to pick an existing Place or type a new name to add
              it in one click.
            </p>
          }
        >
          <Show
            when={displayedVisits().length > 0}
            fallback={
              <div
                class="card-body"
                style={{ display: 'flex', 'align-items': 'center', gap: '10px', 'flex-wrap': 'wrap' }}
              >
                <span>You&apos;ve voted on every candidate visit.</span>
                <button type="button" class="btn btn-sm" onClick={() => setVoteFilter('all')}>
                  Show all visits
                </button>
              </div>
            }
          >
            <div class="list-stack">
              <For each={displayedVisits()}>
                {(visit, idx) => {
                  const place = () => destsById().get(visit.destination);
                  const resolvedCoords = () => resolveVisitCoordinates(visit, place());
                  return (
                    <div class="visit-row">
                      <div class="visit-row-header">
                        <div class="list-row-main" style={{ flex: 1 }}>
                          <div class="list-row-title-line">
                            <Show
                              when={place()}
                              fallback={<span class="list-row-title">Place</span>}
                            >
                              {(p) => (
                                <A
                                  href={destinationHref(p().id)}
                                  class="list-row-title inline-place-link"
                                  title={`Open ${p().name} in Places`}
                                >
                                  {p().name}
                                </A>
                              )}
                            </Show>
                            <Show when={place()?.category}>
                              {(cat) => <span class="pill">{cat()}</span>}
                            </Show>
                            <Show when={resolvedCoords()?.isOverride}>
                              <span class="pill pill-accent" title="Custom pin set on this Visit">
                                <MapPin size={11} aria-hidden="true" style={{ 'margin-right': '3px' }} />
                                Custom pin
                              </span>
                            </Show>
                            <Show when={props.pendingIds?.has(visit.id)}>
                              <span class="pending-sync-badge">Pending sync</span>
                            </Show>
                            <Show when={visit.date}>
                              <span class="pill pill-warm">
                                {visit.date}
                                {visit.time ? ` · ${visit.time}` : ''}
                              </span>
                              <TimeAgoBadge date={visit.date} />
                            </Show>
                            <Show when={formatPlaceCost(place())}>
                              {(costLabel) => <span class="pill">{costLabel()}</span>}
                            </Show>
                            <Show when={budgetedVisitIds().has(visit.id)}>
                              <button
                                type="button"
                                class="pill budget-pill-spent"
                                style={{ cursor: 'pointer', border: 'none' }}
                                onClick={() => props.onOpenBudget()}
                                title="View in Budget tab"
                              >
                                In Budget
                              </button>
                            </Show>
                          </div>
                        </div>

                        <Show when={canEditTripFlag()}>
                          <div class="review-controls">
                            <button
                              type="button"
                              class="icon-btn"
                              title={
                                isCustomOrderActive()
                                  ? 'Switch to Default order to manually reorder visits'
                                  : 'Move stop earlier'
                              }
                              aria-label="Move stop earlier"
                              disabled={busy() || isCustomOrderActive() || idx() === 0}
                              onClick={() => void moveVisit(idx(), -1)}
                            >
                              <ArrowUp size={14} />
                            </button>
                            <button
                              type="button"
                              class="icon-btn"
                              title={
                                isCustomOrderActive()
                                  ? 'Switch to Default order to manually reorder visits'
                                  : 'Move stop later'
                              }
                              aria-label="Move stop later"
                              disabled={
                                busy() || isCustomOrderActive() || idx() === tripVisits().length - 1
                              }
                              onClick={() => void moveVisit(idx(), 1)}
                            >
                              <ArrowDown size={14} />
                            </button>
                            <select
                              class="select-input compact-select"
                              aria-label={`Status for ${place()?.name ?? 'visit'}`}
                              value={visit.status}
                              disabled={busy()}
                              onChange={(e) =>
                                void handlePatchVisit(visit, {
                                  status: e.currentTarget.value as VisitStatus,
                                })
                              }
                            >
                              <option value="planned" selected={visit.status === 'planned'}>
                                Planned
                              </option>
                              <option value="visited" selected={visit.status === 'visited'}>
                                Visited
                              </option>
                              <option value="skipped" selected={visit.status === 'skipped'}>
                                Skipped
                              </option>
                            </select>

                            <select
                              class="select-input compact-select"
                              aria-label={`Verdict for ${place()?.name ?? 'visit'}`}
                              value={visit.verdict ?? ''}
                              disabled={busy()}
                              onChange={(e) =>
                                void handlePatchVisit(visit, {
                                  verdict: (e.currentTarget.value || null) as VisitVerdict | null,
                                })
                              }
                            >
                              <option value="" selected={(visit.verdict ?? '') === ''}>
                                No verdict
                              </option>
                              <option value="repeat" selected={visit.verdict === 'repeat'}>
                                Repeat (Favorite)
                              </option>
                              <option value="once" selected={visit.verdict === 'once'}>
                                Once (Glad we did)
                              </option>
                              <option
                                value="skip_next_time"
                                selected={visit.verdict === 'skip_next_time'}
                              >
                                Skip next time
                              </option>
                            </select>

                            <Show
                              when={
                                place() &&
                                place()!.estimated_cost !== null &&
                                place()!.estimated_cost! > 0 &&
                                !budgetedVisitIds().has(visit.id)
                              }
                            >
                              <button
                                type="button"
                                class="btn btn-sm"
                                title="Add estimated cost to Trip Budget"
                                disabled={busy()}
                                onClick={() => void handlePromoteToBudget(visit, place()!)}
                              >
                                <DollarSign size={13} />
                                Add to Budget
                              </button>
                            </Show>

                            <button
                              type="button"
                              class="btn btn-sm"
                              onClick={() =>
                                editingVisitId() === visit.id
                                  ? guardNavigation(closeVisitDetails)
                                  : openVisitDetails(visit)
                              }
                            >
                              {editingVisitId() === visit.id ? 'Close' : 'Details'}
                            </button>
                          </div>
                        </Show>
                      </div>

                      <VisitVoteBar
                        tripId={props.trip.id}
                        tripStatus={props.trip.status}
                        visit={visit}
                        votes={votesByVisit().get(visit.id) ?? []}
                        usersById={props.usersById}
                        currentUserId={currentUserId()}
                        canVote={canVoteTripFlag()}
                        isOnline={isOnlineFlag()}
                        onChanged={props.onRefresh}
                      />

                      <DocumentQuickBadges
                        documents={(props.documents ?? []).filter((d) =>
                          d.visits.includes(visit.id),
                        )}
                        fileToken={props.fileToken}
                      />

                      <Show when={visit.notes.trim() && editingVisitId() !== visit.id}>
                        <MarkdownContent content={visit.notes} class="visit-row-notes" />
                      </Show>

                      <Show when={editingVisitId() === visit.id}>
                        <form
                          class="editor-card"
                          style={{ width: '100%' }}
                          onSubmit={(e) => void saveVisitDetails(visit, e)}
                        >
                          <div class="editor-grid">
                            <div class="field">
                              <label>Date</label>
                              <TripDatePicker
                                ariaLabel="Visit Date"
                                value={visitDate()}
                                onChange={setVisitDate}
                                tripStart={props.trip.start}
                                tripEnd={props.trip.end}
                              />
                            </div>
                            <div class="field">
                              <label>Time (optional)</label>
                              <input
                                type="text"
                                placeholder="e.g. 10:30 or Evening"
                                value={visitTime()}
                                onInput={(e) => setVisitTime(e.currentTarget.value)}
                              />
                            </div>
                          </div>

                          <div class="booking-window-section">
                            <div class="booking-window-header">
                              <span class="section-label" style={{ margin: 0 }}>
                                Specific Pin Override (optional — e.g. campsite or trailhead)
                              </span>
                              <Show
                                when={visitLat() !== null && visitLng() !== null}
                                fallback={
                                  <span class="list-row-sub">
                                    {place()?.latitude !== null && place()?.longitude !== null
                                      ? `Inheriting pin from ${place()?.name}`
                                      : 'No pin set yet'}
                                  </span>
                                }
                              >
                                <button
                                  type="button"
                                  class="btn btn-sm"
                                  onClick={() => {
                                    setVisitLat(null);
                                    setVisitLng(null);
                                    setVisitCoordsText('');
                                    setVisitRadiusM(null);
                                  }}
                                >
                                  Clear Visit Pin
                                </button>
                              </Show>
                            </div>
                            <div style={{ 'margin-top': '8px' }}>
                              <CoordinatePicker
                                coordsText={visitCoordsText()}
                                initialCenter={
                                  place()?.latitude !== null &&
                                  place()?.longitude !== null &&
                                  place()
                                    ? { latitude: place()!.latitude!, longitude: place()!.longitude! }
                                    : null
                                }
                                onChangeText={(txt) => {
                                  setVisitCoordsText(txt);
                                  const parsed = parseCoordinatePair(txt);
                                  setVisitLat(parsed?.latitude ?? null);
                                  setVisitLng(parsed?.longitude ?? null);
                                  if (!parsed) setVisitRadiusM(null);
                                }}
                                enableRadius
                                radiusMeters={visitRadiusM()}
                                defaultRadiusMeters={100}
                                radiusPresets={VISIT_RADIUS_PRESETS_M}
                                onChangeRadius={(next) => setVisitRadiusM(next)}
                              />
                            </div>
                          </div>

                          <div class="booking-window-section">
                            <div class="booking-window-header">
                              <label class="checkbox-label">
                                <input
                                  type="checkbox"
                                  checked={visitRequiresRes()}
                                  onChange={(e) => setVisitRequiresRes(e.currentTarget.checked)}
                                />
                                <span>Requires Advance Reservation / Booking Reminder</span>
                              </label>
                              <Show when={place()?.requires_reservation}>
                                <span class="pill pill-warm">
                                  Place default:{' '}
                                  {formatLeadTimeSummary(
                                    place()?.booking_lead_value,
                                    place()?.booking_lead_unit,
                                    place()?.booking_open_time,
                                  ) ?? 'Reservation required'}
                                </span>
                              </Show>
                            </div>
                            <Show
                              when={
                                visitRequiresRes() ||
                                Boolean(place()?.requires_reservation) ||
                                Boolean(visitBookBy())
                              }
                            >
                              <div class="editor-grid" style={{ 'margin-top': '10px' }}>
                                <div class="field">
                                  <label>Lead Time Override (optional)</label>
                                  <div class="inline-form">
                                    <input
                                      type="number"
                                      min="1"
                                      max="3650"
                                      step="1"
                                      class="text-input compact-input"
                                      placeholder="e.g. 30"
                                      value={visitLeadVal()}
                                      onInput={(e) => setVisitLeadVal(e.currentTarget.value)}
                                    />
                                    <select
                                      class="select-input compact-select"
                                      aria-label="Visit booking lead unit"
                                      value={visitLeadUnit()}
                                      onChange={(e) =>
                                        setVisitLeadUnit(e.currentTarget.value as BookingLeadUnit)
                                      }
                                    >
                                      <option value="days" selected={visitLeadUnit() === 'days'}>
                                        days prior
                                      </option>
                                      <option value="months" selected={visitLeadUnit() === 'months'}>
                                        months prior
                                      </option>
                                    </select>
                                  </div>
                                </div>
                                <div class="field">
                                  <label>Opening Time (optional)</label>
                                  <input
                                    type="time"
                                    value={visitOpenTime()}
                                    onInput={(e) => setVisitOpenTime(e.currentTarget.value)}
                                  />
                                </div>
                                <div class="field">
                                  <label>Explicit Book-By Date (overrides lead time)</label>
                                  <TripDatePicker
                                    ariaLabel="Explicit Book-By Date"
                                    value={visitBookBy()}
                                    onChange={setVisitBookBy}
                                    tripStart={props.trip.start}
                                    tripEnd={props.trip.end}
                                  />
                                </div>
                              </div>
                            </Show>
                          </div>
                          <div class="field">
                            <label>Visit Notes</label>
                            <textarea
                              class="textarea-input"
                              rows={6}
                              placeholder="What you did, ordered, campsite number, or learned…"
                              value={visitNotes()}
                              onInput={(e) => setVisitNotes(e.currentTarget.value)}
                            />
                          </div>
                          <div class="field">
                            <label>Photos</label>
                            <PhotoStrip
                              photos={props.photos.filter((p) => p.visit === visit.id)}
                              fileToken={props.fileToken}
                              uploadTarget={{ tripId: props.trip.id, visitId: visit.id }}
                              onChanged={props.onRefresh}
                            />
                          </div>
                          <div
                            class="editor-actions"
                            style={{ 'justify-content': 'space-between' }}
                          >
                            <button
                              type="button"
                              class="btn btn-sm btn-danger"
                              disabled={busy()}
                              onClick={() => void handleRemoveVisit(visit)}
                            >
                              <Trash2 size={14} />
                              Remove Visit
                            </button>
                            <div style={{ display: 'flex', gap: '8px' }}>
                              <button
                                type="button"
                                class="btn btn-sm"
                                onClick={() => setEditingVisitId(null)}
                              >
                                Cancel
                              </button>
                              <button type="submit" class="btn btn-primary btn-sm" disabled={busy()}>
                                Save Visit
                              </button>
                            </div>
                          </div>
                        </form>
                      </Show>
                    </div>
                  );
                }}
              </For>
            </div>
          </Show>
        </Show>
      </div>

      {/* Trip-Anchored Discover Nearby Panel */}
      <div class="card editor-card">
        <div class="toolbar">
          <button
            type="button"
            class="btn btn-sm btn-ghost"
            style={{ padding: '4px 6px', 'font-weight': 700 }}
            onClick={() => setNearbyOpen((v) => !v)}
          >
            <Show when={nearbyOpen()} fallback={<ChevronRight size={15} />}>
              <ChevronDown size={15} />
            </Show>
            <Compass size={15} aria-hidden="true" />
            {isDoneTrip() ? 'Explore What Was Nearby (Bookmark for Later)' : 'Discover Nearby'}
            <Show when={savedNearby().length > 0}>
              <span class="pill" style={{ 'margin-left': '6px' }}>
                {savedNearby().length} saved nearby
              </span>
            </Show>
          </button>

          <Show when={discoveryAnchors().length > 0}>
            <button
              type="button"
              class="btn btn-sm"
              onClick={() => setNearbyMapOpen(true)}
            >
              <Compass size={13} aria-hidden="true" />
              Open Discover Map
            </button>
          </Show>
        </div>

        <Show when={nearbyOpen()}>
          <Show
            when={activeAnchor()}
            fallback={
              <p class="field-hint" style={{ margin: '10px 0 0' }}>
                <Show when={props.onOpenOverview}>
                  {(openOverview) => (
                    <>
                      <button
                        type="button"
                        class="btn btn-sm btn-primary"
                        style={{ 'margin-right': '8px' }}
                        onClick={() => openOverview()()}
                      >
                        Sketch a Route first →
                      </button>
                      or add{' '}
                    </>
                  )}
                </Show>
                <Show when={!props.onOpenOverview}>Add </Show>
                coordinates to a Lodging base or Place on this trip to discover nearby stops, or{' '}
                <A href="/destinations?view=discover" class="inline-place-link">
                  explore on the global Discover Map
                </A>
                .
              </p>
            }
          >
            {(anchor) => (
              <div style={{ 'margin-top': '12px', display: 'flex', 'flex-direction': 'column', gap: '12px' }}>
                <div class="toolbar">
                  <div class="discover-trip-anchors">
                    <Show when={discoveryAnchors().length > 1 || hasRouteCorridor()}>
                      <select
                        class="select-input compact-select"
                        aria-label="Nearby search anchor"
                        value={selectedAnchorValue()}
                        onChange={(e) => {
                          setNearbyAnchorId(e.currentTarget.value);
                          setNearbyExternal([]);
                          setNearbyHasFetched(false);
                        }}
                      >
                        <For each={discoveryAnchors()}>
                          {(a) => (
                            <option value={a.id} selected={a.id === selectedAnchorValue()}>
                              {a.kind === 'lodging' ? 'Base: ' : 'Visit: '}
                              {a.label}
                            </option>
                          )}
                        </For>
                        <Show when={hasRouteCorridor()}>
                          <option
                            value={ROUTE_ANCHOR_ID}
                            selected={selectedAnchorValue() === ROUTE_ANCHOR_ID}
                          >
                            Along the Route ({routePolyline().length} stops)
                          </option>
                        </Show>
                      </select>
                    </Show>
                    <div class="filter-group" role="group" aria-label="Nearby radius">
                      <For each={DISCOVERY_RADIUS_PRESETS_MI}>
                        {(mi) => (
                          <button
                            type="button"
                            class="chip"
                            classList={{ active: nearbyRadiusMi() === mi }}
                            onClick={() => setNearbyRadiusMi(mi)}
                          >
                            {mi} mi
                          </button>
                        )}
                      </For>
                    </div>
                  </div>

                  <label class="checkbox-label" style={{ 'font-size': '0.84rem' }}>
                    <input
                      type="checkbox"
                      checked={onlyUnvisited()}
                      onChange={(e) => setOnlyUnvisited(e.currentTarget.checked)}
                    />
                    <span>Haven&apos;t visited yet</span>
                  </label>
                </div>

                {/* Bucket 1: Your Saved Places Nearby (100% offline) */}
                <div>
                  <div class="section-label">
                    Your Saved Places Nearby ({savedNearby().length})
                  </div>
                  <Show
                    when={savedNearby().length > 0}
                    fallback={
                      <p class="field-hint" style={{ margin: '4px 0 0' }}>
                        {isRouteMode() ? (
                          <>
                            No matching saved places within {nearbyRadiusMi()} miles of your trip
                            route.
                          </>
                        ) : (
                          <>
                            No matching saved places within {nearbyRadiusMi()} miles of{' '}
                            <strong>{anchor().label}</strong>.
                          </>
                        )}
                      </p>
                    }
                  >
                    <div class="list-stack" style={{ 'margin-top': '6px' }}>
                      <For each={savedNearby()}>
                        {(item) => (
                          <div class="visit-row">
                            <div class="visit-row-header">
                              <div class="list-row-title-line">
                                <A
                                  href={destinationHref(item.destination.id)}
                                  class="list-row-title inline-place-link"
                                >
                                  {item.destination.name}
                                </A>
                                <span class="pill">{item.destination.category}</span>
                                <span class="pill pill-warm">
                                  {formatDiscoveryDistance(item.distanceM)}
                                </span>
                                <Show when={item.isVisited}>
                                  <span class="pill pill-accent">Visited</span>
                                </Show>
                              </div>
                              <Show when={canEditTripFlag()}>
                                <button
                                  type="button"
                                  class="btn btn-sm btn-primary"
                                  disabled={busy()}
                                  onClick={() => void handleQuickSelectPlace(item.destination)}
                                >
                                  <Plus size={13} />
                                  {isDoneTrip() ? 'Add Retroactive Visit' : 'Add to Trip'}
                                </button>
                              </Show>
                            </div>
                          </div>
                        )}
                      </For>
                    </div>
                  </Show>
                </div>

                {/* Bucket 2: Discover New Nearby (Keyless Wikipedia + OSM) */}
                <div>
                  <div class="toolbar">
                    <div class="section-label" style={{ margin: 0 }}>
                      Discover New Nearby (Wikipedia &amp; OpenStreetMap)
                    </div>
                    <button
                      type="button"
                      class="btn btn-sm"
                      disabled={nearbyLoading() || !isOnlineFlag()}
                      onClick={() => void handleLoadTripNearby()}
                    >
                      <Show
                        when={!nearbyLoading()}
                        fallback={<Loader2 size={13} class="spin" aria-hidden="true" />}
                      >
                        <RefreshCw size={13} aria-hidden="true" />
                      </Show>
                      {nearbyHasFetched() ? 'Refresh Nearby' : `Search within ${nearbyRadiusMi()} mi`}
                    </button>
                  </div>

                  <Show when={nearbyWarning()}>
                    {(msg) => <p class="field-hint" style={{ margin: '6px 0 0' }}>{msg()}</p>}
                  </Show>

                  <Show when={annotatedExternalNearby().length > 0}>
                    <div class="list-stack" style={{ 'margin-top': '8px' }}>
                      <For each={annotatedExternalNearby()}>
                        {(item) => {
                          const isBusy = () => nearbyActionId() === item.place.externalId;
                          return (
                            <div class="visit-row">
                              <div class="visit-row-header">
                                <div class="list-row-main" style={{ flex: 1 }}>
                                  <div class="list-row-title-line">
                                    <span class="list-row-title">{item.place.name}</span>
                                    <span class="pill">{item.place.category}</span>
                                    <span class="pill">
                                      {DISCOVERY_SOURCE_LABELS[item.place.source]}
                                    </span>
                                    <Show when={item.place.distanceM !== null}>
                                      <span class="pill pill-warm">
                                        {formatDiscoveryDistance(item.place.distanceM)}
                                      </span>
                                    </Show>
                                    <Show when={item.existingDestination}>
                                      <span class="pill pill-accent">In Places</span>
                                    </Show>
                                  </div>
                                  <Show when={item.place.summary}>
                                    <div class="list-row-sub">{item.place.summary}</div>
                                  </Show>
                                </div>

                                <div class="list-row-actions">
                                  <Show
                                    when={isDoneTrip()}
                                    fallback={
                                      <>
                                        <Show when={canEditTripFlag()}>
                                          <button
                                            type="button"
                                            class="btn btn-sm btn-primary"
                                            disabled={isBusy()}
                                            onClick={() =>
                                              void handleNearbyDiscoveredAction(
                                                item.place,
                                                item.existingDestination,
                                                'add_to_trip',
                                              )
                                            }
                                          >
                                            <Plus size={13} />
                                            {isBusy() ? 'Adding…' : 'Add to Trip'}
                                          </button>
                                        </Show>
                                        <Show when={!item.existingDestination}>
                                          <button
                                            type="button"
                                            class="btn btn-sm"
                                            disabled={isBusy()}
                                            onClick={() =>
                                              void handleNearbyDiscoveredAction(
                                                item.place,
                                                item.existingDestination,
                                                'bookmark',
                                              )
                                            }
                                          >
                                            <BookmarkPlus size={13} />
                                            Bookmark
                                          </button>
                                        </Show>
                                      </>
                                    }
                                  >
                                    <Show when={!item.existingDestination}>
                                      <button
                                        type="button"
                                        class="btn btn-sm btn-primary"
                                        disabled={isBusy()}
                                        onClick={() =>
                                          void handleNearbyDiscoveredAction(
                                            item.place,
                                            item.existingDestination,
                                            'bookmark',
                                          )
                                        }
                                      >
                                        <Sparkles size={13} />
                                        {isBusy() ? 'Saving…' : 'Bookmark for Later'}
                                      </button>
                                    </Show>
                                  </Show>
                                </div>
                              </div>
                            </div>
                          );
                        }}
                      </For>
                    </div>
                  </Show>
                </div>
              </div>
            )}
          </Show>
        </Show>
      </div>

      {/* Full Trip Discover Map Modal */}
      <Show when={nearbyMapOpen()}>
        <Portal>
          <div
            class="modal-backdrop"
            role="dialog"
            aria-modal="true"
            aria-label="Trip Discover Map"
            onClick={() => setNearbyMapOpen(false)}
          >
            <div
              class="card discover-modal-card"
              onClick={(e) => e.stopPropagation()}
            >
              <div class="row-between" style={{ 'margin-bottom': '10px' }}>
                <h2 class="card-title" style={{ margin: 0, display: 'flex', 'align-items': 'center', gap: '8px' }}>
                  <Compass size={18} aria-hidden="true" />
                  {isDoneTrip()
                    ? `Explore Nearby · ${props.trip.name} (Bookmark Mode)`
                    : `Discover Nearby · ${props.trip.name}`}
                </h2>
                <button
                  type="button"
                  class="icon-btn"
                  aria-label="Close Discover Map"
                  onClick={() => setNearbyMapOpen(false)}
                >
                  <X size={18} />
                </button>
              </div>
              <DiscoverMapWorkspace
                mode="trip"
                destinations={props.destinations}
                allVisits={props.allVisits}
                trip={props.trip}
                tripAnchors={discoveryAnchors()}
                routePolyline={routePolyline()}
                initialAnchorId={selectedAnchorValue()}
                tripDestinationIds={tripDestIdSet()}
                canEditTrip={canEditTripFlag()}
                initialCenter={
                  activeAnchor()
                    ? { latitude: activeAnchor()!.latitude, longitude: activeAnchor()!.longitude }
                    : null
                }
                initialRadiusM={milesToMeters(nearbyRadiusMi())}
                autoSearchOnMount={true}
                onChanged={props.onRefresh}
              />
            </div>
          </div>
        </Portal>
      </Show>
    </div>
  );
}
