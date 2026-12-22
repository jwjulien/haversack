import { A } from '@solidjs/router';
import { confirmDialog } from '@/lib/confirm-dialog';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  DollarSign,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-solid';
import { For, Show, createMemo, createSignal } from 'solid-js';
import { MarkdownContent } from '@/components/MarkdownContent';
import { TimeAgoBadge } from '@/components/TimeAgoBadge';
import { PhotoStrip } from '@/components/media/PhotoStrip';
import { BookingRemindersBanner } from '@/components/trips/BookingRemindersBanner';
import { DestinationPicker } from '@/components/trips/DestinationPicker';
import { DocumentQuickBadges } from '@/components/trips/DocumentQuickBadges';
import { VisitVoteBar } from '@/components/trips/VisitVoteBar';
import {
  categorizeDestinationSpots,
  computeBookingReminderSuggestions,
  countVisitsNeedingMyVote,
  destinationHref,
  filterAndSortVisitsByVotes,
  formatCurrency,
  formatLeadTimeSummary,
  formatRelativeDate,
  groupVotesByVisit,
  isCandidateVisit,
  isVotingTripStatus,
  spotHref,
  stripMarkdown,
  type BookingLeadUnit,
  type BookingReminderSuggestion,
  type CandidateVoteFilter,
  type CandidateVoteSort,
  type Destination,
  type Expense,
  type Spot,
  type SpotHistoryGroupKey,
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
import {
  createDestination,
  createVisit,
  deleteVisit,
  updateVisit,
} from '@/lib/pb-places';
import { updateTrip, type TripRecord } from '@/lib/pb-trips';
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
  spots: Spot[];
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
  onPromoteVisitToBudget: (visit: Visit, spot: Spot) => Promise<void>;
  onOpenBudget: () => void;
  onRefresh: () => Promise<void>;
}

const GROUP_META: Array<{ key: SpotHistoryGroupKey; label: string }> = [
  { key: 'favorites', label: 'Favorites (Repeat)' },
  { key: 'untried', label: 'Untried Spots' },
  { key: 'done_once', label: 'Done Once' },
  { key: 'warnings', label: 'Warnings (Avoid / Skip Next Time)' },
];

export function PlacesTab(props: PlacesTabProps) {
  const [editingVisitId, setEditingVisitId] = createSignal<string | null>(null);
  const [visitDate, setVisitDate] = createSignal('');
  const [visitTime, setVisitTime] = createSignal('');
  const [visitNotes, setVisitNotes] = createSignal('');
  const [visitRequiresRes, setVisitRequiresRes] = createSignal(false);
  const [visitLeadVal, setVisitLeadVal] = createSignal('');
  const [visitLeadUnit, setVisitLeadUnit] = createSignal<BookingLeadUnit>('days');
  const [visitOpenTime, setVisitOpenTime] = createSignal('');
  const [visitBookBy, setVisitBookBy] = createSignal('');
  const [showSpotPicker, setShowSpotPicker] = createSignal(false);
  const [spotQuery, setSpotQuery] = createSignal('');
  const [hideAddedSpots, setHideAddedSpots] = createSignal(false);
  const [voteFilter, setVoteFilter] = createSignal<CandidateVoteFilter>('all');
  const [voteSort, setVoteSort] = createSignal<CandidateVoteSort>('default');
  const [error, setError] = createSignal<string | null>(null);
  const [busy, setBusy] = createSignal(false);

  const canEditTripFlag = () => props.canEdit !== false;
  const canVoteTripFlag = () => props.canVote ?? canEditTripFlag();
  const isOnlineFlag = () => props.isOnline !== false;
  const currentUserId = () => currentUser()?.id ?? null;

  const spotsById = createMemo(() => new Map(props.spots.map((s) => [s.id, s])));
  const destsById = createMemo(() => new Map(props.destinations.map((d) => [d.id, d])));
  const tripsById = createMemo(() => new Map(props.allTrips.map((t) => [t.id, t])));
  const budgetedVisitIds = createMemo(
    () => new Set(props.expenses.map((e) => e.visit).filter((v): v is string => Boolean(v))),
  );

  const formatSpotCost = (spot: Spot | undefined): string | null => {
    if (!spot || spot.estimated_cost === null || spot.estimated_cost <= 0) return null;
    const base = formatCurrency(
      spot.estimated_cost,
      spot.estimated_cost_currency || props.trip.home_currency || 'USD',
    );
    if (spot.estimated_cost_unit === 'per_person') return `~${base}/person`;
    if (spot.estimated_cost_unit === 'per_night') return `~${base}/night`;
    return `~${base}`;
  };

  const handlePromoteToBudget = async (visit: Visit, spot: Spot) => {
    setError(null);
    setBusy(true);
    try {
      await props.onPromoteVisitToBudget(visit, spot);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add spot cost to budget.');
    } finally {
      setBusy(false);
    }
  };

  const linkedDestSet = createMemo(() => new Set(props.trip.destinations));

  const tripVisits = createMemo(() =>
    props.allVisits
      .filter((v) => v.trip === props.trip.id)
      .sort(
        (a, b) =>
          (a.date ?? '9999').localeCompare(b.date ?? '9999') || a.sort_order - b.sort_order,
      ),
  );

  const votesByVisit = createMemo(() => groupVotesByVisit(props.visitVotes));

  const hasCandidateVisits = createMemo(() =>
    tripVisits().some((v) => isCandidateVisit(v)),
  );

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

  const visitSpotIds = createMemo(() => new Set(tripVisits().map((v) => v.spot)));

  const visitBookingSuggestions = createMemo(() =>
    computeBookingReminderSuggestions(
      props.trip,
      [],
      [],
      tripVisits(),
      spotsById(),
      props.entries ?? [],
    ),
  );

  const priorVisits = createMemo(() =>
    props.allVisits.filter((v) => v.trip !== props.trip.id),
  );

  const spotsForTripDestinations = createMemo(() => {
    const destIds = linkedDestSet();
    if (destIds.size === 0) return [];
    return props.spots.filter((s) => destIds.has(s.destination));
  });

  const filteredPickerSpots = createMemo(() => {
    const q = spotQuery().trim().toLowerCase();
    const added = visitSpotIds();
    const hideAdded = hideAddedSpots();
    return spotsForTripDestinations().filter((s) => {
      if (hideAdded && added.has(s.id)) return false;
      if (!q) return true;
      const destName = destsById().get(s.destination)?.name.toLowerCase() ?? '';
      return (
        s.name.toLowerCase().includes(q) ||
        s.category.toLowerCase().includes(q) ||
        s.notes.toLowerCase().includes(q) ||
        destName.includes(q)
      );
    });
  });

  const categorizedSpots = createMemo(() =>
    categorizeDestinationSpots(filteredPickerSpots(), priorVisits()),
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
      const nextCurrentOrder = swap.sort_order === current.sort_order ? targetIdx + 1 : swap.sort_order;
      const nextSwapOrder = swap.sort_order === current.sort_order ? index + 1 : current.sort_order;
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

  const handleAddDestId = async (destId: string) => {
    if (props.trip.destinations.includes(destId)) return;
    setError(null);
    setBusy(true);
    try {
      await updateTrip(props.trip.id, {
        destinations: [...props.trip.destinations, destId],
      });
      await props.onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to link destination.');
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveDestId = async (destId: string) => {
    setError(null);
    setBusy(true);
    try {
      await updateTrip(props.trip.id, {
        destinations: props.trip.destinations.filter((id) => id !== destId),
      });
      await props.onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to unlink destination.');
    } finally {
      setBusy(false);
    }
  };

  const handleQuickAddDest = async (name: string) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    setError(null);
    setBusy(true);
    try {
      const created = await createDestination({
        name: trimmed,
        latitude: null,
        longitude: null,
        notes: '',
      });
      await updateTrip(props.trip.id, {
        destinations: [...props.trip.destinations, created.id],
      });
      await props.onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create destination.');
    } finally {
      setBusy(false);
    }
  };

  const handleAddVisit = async (spot: Spot) => {
    setError(null);
    setBusy(true);
    try {
      await createVisit({
        trip: props.trip.id,
        spot: spot.id,
        status: 'planned',
        date: null,
        time: null,
        sort_order: tripVisits().length + 1,
        verdict: null,
        notes: '',
      });
      await props.onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add visit.');
    } finally {
      setBusy(false);
    }
  };

  const handlePatchVisit = async (
    visit: Visit,
    patch: Partial<Omit<Visit, 'id' | 'trip' | 'spot'>>,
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
        const linkedSpot = spotsById().get(updated.spot) ?? null;
        await syncBookingReminderForEntity(
          props.trip,
          'visit',
          updated,
          linkedSpot,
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
    const spotName = spotsById().get(visit.spot)?.name ?? 'this spot';
    if (
      !(await confirmDialog({
        title: 'Remove Visit',
        message: `Remove visit to "${spotName}" from this trip?`,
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
            Destinations ({props.trip.destinations.length})
          </h3>
          <span class="list-row-sub">Click a destination to view its full details &amp; past trips</span>
        </div>
        <DestinationPicker
          allDestinations={props.destinations}
          selectedIds={props.trip.destinations}
          disabled={busy() || !canEditTripFlag()}
          linkDestinations
          onAdd={handleAddDestId}
          onRemove={handleRemoveDestId}
          onQuickCreate={handleQuickAddDest}
        />
      </div>

      <div class="card editor-card">
        <div class="toolbar">
          <h3 class="card-title" style={{ margin: 0 }}>
            Visits ({tripVisits().length})
          </h3>
          <Show when={props.trip.destinations.length > 0 && canEditTripFlag()}>
            <div class="header-actions">
              <Show when={showSpotPicker()}>
                <A href="/destinations" class="btn btn-sm">
                  Manage in Places
                </A>
              </Show>
              <button
                type="button"
                class={showSpotPicker() ? 'btn btn-sm' : 'btn btn-primary btn-sm'}
                onClick={() => setShowSpotPicker((v) => !v)}
              >
                <Show
                  when={showSpotPicker()}
                  fallback={
                    <>
                      <Plus size={14} />
                      Add Spots ({spotsForTripDestinations().length})
                    </>
                  }
                >
                  <X size={14} />
                  Done Adding
                </Show>
              </button>
            </div>
          </Show>
        </div>

        <Show when={showSpotPicker() && props.trip.destinations.length > 0}>
          <div class="spot-picker-drawer">
            <Show
              when={spotsForTripDestinations().length > 0}
              fallback={
                <p class="card-body" style={{ margin: 0 }}>
                  No spots saved yet for these destinations. Add spots in{' '}
                  <A href="/destinations" style={{ 'text-decoration': 'underline' }}>
                    Places
                  </A>
                  .
                </p>
              }
            >
              <div class="toolbar">
                <div class="search-wrap">
                  <Search size={14} aria-hidden="true" />
                  <input
                    type="search"
                    class="search-input"
                    placeholder={`Search ${spotsForTripDestinations().length} saved spots…`}
                    value={spotQuery()}
                    onInput={(e) => setSpotQuery(e.currentTarget.value)}
                  />
                </div>
                <Show when={visitSpotIds().size > 0}>
                  <button
                    type="button"
                    class="chip"
                    classList={{ active: hideAddedSpots() }}
                    onClick={() => setHideAddedSpots((v) => !v)}
                  >
                    Hide already on trip
                  </button>
                </Show>
              </div>

              <Show
                when={filteredPickerSpots().length > 0}
                fallback={
                  <p class="card-body" style={{ margin: 0 }}>
                    No matching spots to show.
                  </p>
                }
              >
                <For each={GROUP_META}>
                  {(group) => {
                    const items = () => categorizedSpots()[group.key];
                    return (
                      <Show when={items().length > 0}>
                        <div class="editor-section">
                          <div class="section-label">
                            {group.label} ({items().length})
                          </div>
                          <div class="list-stack">
                            <For each={items()}>
                              {({ spot, priorVisits: history }) => {
                                const alreadyAdded = () => visitSpotIds().has(spot.id);
                                const dest = () => destsById().get(spot.destination);
                                return (
                                  <div
                                    class="list-row"
                                    classList={{ 'spot-avoid': group.key === 'warnings' }}
                                  >
                                    <div class="list-row-main">
                                      <div class="list-row-title-line">
                                        <Show when={group.key === 'warnings'}>
                                          <AlertTriangle
                                            size={15}
                                            style={{ color: 'var(--danger)' }}
                                            aria-hidden="true"
                                          />
                                        </Show>
                                        <A
                                          href={spotHref(spot.destination, spot.id)}
                                          class="list-row-title inline-place-link"
                                          title={`Open ${spot.name} in Places`}
                                        >
                                          {spot.name}
                                        </A>
                                        <Show when={props.trip.destinations.length > 1 && dest()}>
                                          {(d) => <span class="pill">{d().name}</span>}
                                        </Show>
                                        <span class="pill">{spot.category}</span>
                                        <Show when={alreadyAdded()}>
                                          <span class="pill pill-accent">On trip</span>
                                        </Show>
                                        <Show when={formatSpotCost(spot)}>
                                          {(costLabel) => <span class="pill">{costLabel()}</span>}
                                        </Show>
                                        <Show when={spot.recommended_by}>
                                          <span class="pill">By {spot.recommended_by}</span>
                                        </Show>
                                      </div>
                                      <Show when={spot.notes.trim()}>
                                        <MarkdownContent content={spot.notes} class="md-compact" />
                                      </Show>
                                      <Show when={history.length > 0}>
                                        <div class="chip-list" style={{ 'margin-top': '4px' }}>
                                          <For each={history}>
                                            {(hv) => {
                                              const rel = () =>
                                                formatRelativeDate(
                                                  hv.date ?? tripsById().get(hv.trip)?.start,
                                                  hv.date ? null : tripsById().get(hv.trip)?.end,
                                                );
                                              const snippet = () => stripMarkdown(hv.notes).slice(0, 60);
                                              return (
                                                <span class="pill pill-warm">
                                                  {tripsById().get(hv.trip)?.name ?? 'Past trip'}
                                                  {rel() ? ` · ${rel()}` : ''}
                                                  {hv.verdict ? ` · ${hv.verdict}` : ''}
                                                  {snippet() ? `: ${snippet()}` : ''}
                                                </span>
                                              );
                                            }}
                                          </For>
                                        </div>
                                      </Show>
                                    </div>
                                    <button
                                      type="button"
                                      class="btn btn-sm"
                                      disabled={busy()}
                                      onClick={() => void handleAddVisit(spot)}
                                    >
                                      <Plus size={14} />
                                      {alreadyAdded() ? 'Add Again' : 'Add'}
                                    </button>
                                  </div>
                                );
                              }}
                            </For>
                          </div>
                        </div>
                      </Show>
                    );
                  }}
                </For>
              </Show>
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
              <Show
                when={props.trip.destinations.length > 0}
                fallback="Link a destination above, then add spots to plan and log your visits."
              >
                No visits added yet. Click <strong>Add Spots</strong> above to pick stops from your
                linked destinations.
              </Show>
            </p>
          }
        >
          <Show
            when={displayedVisits().length > 0}
            fallback={
              <div class="card-body" style={{ display: 'flex', 'align-items': 'center', gap: '10px', 'flex-wrap': 'wrap' }}>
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
                const spot = () => spotsById().get(visit.spot);
                const dest = () => {
                  const s = spot();
                  return s ? destsById().get(s.destination) : undefined;
                };
                return (
                  <div class="visit-row">
                    <div class="visit-row-header">
                      <div class="list-row-main" style={{ flex: 1 }}>
                        <div class="list-row-title-line">
                          <Show
                            when={spot()}
                            fallback={<span class="list-row-title">Spot</span>}
                          >
                            {(s) => (
                              <A
                                href={spotHref(s().destination, s().id)}
                                class="list-row-title inline-place-link"
                                title={`Open ${s().name} in Places`}
                              >
                                {s().name}
                              </A>
                            )}
                          </Show>
                          <Show when={dest()}>
                            {(d) => (
                              <A
                                href={destinationHref(d().id)}
                                class="pill pill-link"
                                title={`Open ${d().name} in Places`}
                              >
                                {d().name}
                              </A>
                            )}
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
                          <Show when={formatSpotCost(spot())}>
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
                        aria-label={`Status for ${spot()?.name ?? 'visit'}`}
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
                        aria-label={`Verdict for ${spot()?.name ?? 'visit'}`}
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
                        <option value="skip_next_time" selected={visit.verdict === 'skip_next_time'}>
                          Skip next time
                        </option>
                      </select>

                      <Show
                        when={
                          spot() &&
                          spot()!.estimated_cost !== null &&
                          spot()!.estimated_cost! > 0 &&
                          !budgetedVisitIds().has(visit.id)
                        }
                      >
                        <button
                          type="button"
                          class="btn btn-sm"
                          title="Add spot estimated cost to Trip Budget"
                          disabled={busy()}
                          onClick={() => void handlePromoteToBudget(visit, spot()!)}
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
                      documents={(props.documents ?? []).filter((d) => d.visits.includes(visit.id))}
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
                            <input
                              type="date"
                              value={visitDate()}
                              onInput={(e) => setVisitDate(e.currentTarget.value)}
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
                            <label class="checkbox-label">
                              <input
                                type="checkbox"
                                checked={visitRequiresRes()}
                                onChange={(e) => setVisitRequiresRes(e.currentTarget.checked)}
                              />
                              <span>Requires Advance Reservation / Booking Reminder</span>
                            </label>
                            <Show when={spot()?.requires_reservation}>
                              <span class="pill pill-warm">
                                Spot default:{' '}
                                {formatLeadTimeSummary(
                                  spot()?.booking_lead_value,
                                  spot()?.booking_lead_unit,
                                  spot()?.booking_open_time,
                                ) ?? 'Reservation required'}
                              </span>
                            </Show>
                          </div>
                          <Show
                            when={
                              visitRequiresRes() ||
                              Boolean(spot()?.requires_reservation) ||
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
                                <input
                                  type="date"
                                  value={visitBookBy()}
                                  onInput={(e) => setVisitBookBy(e.currentTarget.value)}
                                />
                              </div>
                            </div>
                          </Show>
                        </div>
                        <div class="field">
                          <label>Visit Notes</label>
                          <textarea
                            class="textarea-input"
                            rows={9}
                            placeholder="What you did, ordered, or learned…"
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
                        <div class="editor-actions" style={{ 'justify-content': 'space-between' }}>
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
    </div>
  );
}
