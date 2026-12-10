import { A, useNavigate, useParams, useSearchParams } from '@solidjs/router';
import { ArrowLeft, Calendar, Pencil, RefreshCw, Trash2 } from 'lucide-solid';
import {
  For,
  Match,
  Show,
  Switch,
  createMemo,
  createResource,
  createSignal,
  onCleanup,
  onMount,
} from 'solid-js';
import { TimeAgoBadge } from '@/components/TimeAgoBadge';
import { BudgetTab } from '@/components/trips/BudgetTab';
import { JournalTab } from '@/components/trips/JournalTab';
import { LogisticsTab } from '@/components/trips/LogisticsTab';
import { PackingTab } from '@/components/trips/PackingTab';
import { PlacesTab } from '@/components/trips/PlacesTab';
import { PunchListTab } from '@/components/trips/PunchListTab';
import { RegenerateTab } from '@/components/trips/RegenerateTab';
import { ReviewTab } from '@/components/trips/ReviewTab';
import {
  buildLodgingBalanceExpenseDraft,
  buildLodgingExpenseDraft,
  buildLodgingSplitExpenseDrafts,
  buildSpotExpenseDraft,
  buildTransitExpenseDraft,
  computeDerivedVariables,
  type ExpenseStatus,
  type Lodging,
  type Spot,
  type Transit,
  type TripEntry,
  type TripStatus,
  type Visit,
} from '@/engine';
import { focusField } from '@/lib/focus';
import {
  createExpense,
  listBudgetCategories,
  listExpenses,
  seedDefaultBudgetCategories,
} from '@/lib/pb-budget';
import { fetchCatalogData, type HouseholdUser } from '@/lib/pb-catalog';
import {
  getProtectedFileToken,
  listJournalEntries,
  listTripPhotos,
} from '@/lib/pb-journal';
import { listLodgings, listTransits } from '@/lib/pb-logistics';
import { listDestinations, listSpots, listVisits } from '@/lib/pb-places';
import {
  addLateTripEntry,
  deleteTrip,
  getTrip,
  listTripEntries,
  listTrips,
  subscribeToTripEntries,
  updateTrip,
  updateTripEntry,
} from '@/lib/pb-trips';
import { currentUser } from '@/lib/pocketbase';

const TRIP_WORKSPACE_TABS = [
  'places',
  'logistics',
  'journal',
  'budget',
  'packing',
  'punch',
  'regenerate',
  'review',
] as const;

type TripWorkspaceTab = (typeof TRIP_WORKSPACE_TABS)[number];

function parseTripWorkspaceTab(raw: string | string[] | undefined): TripWorkspaceTab {
  const val = Array.isArray(raw) ? raw[0] : raw;
  return (TRIP_WORKSPACE_TABS as readonly string[]).includes(val ?? '')
    ? (val as TripWorkspaceTab)
    : 'places';
}

async function fetchTripWorkspace(tripId: string) {
  const [
    trip,
    entries,
    catalogData,
    allTrips,
    destinations,
    spots,
    allVisits,
    lodgings,
    transits,
    journalEntries,
    tripPhotos,
    allBudgetCategories,
    allExpenses,
    fileToken,
  ] = await Promise.all([
    getTrip(tripId),
    listTripEntries(tripId),
    fetchCatalogData(),
    listTrips(),
    listDestinations().catch(() => []),
    listSpots().catch(() => []),
    listVisits().catch(() => []),
    listLodgings(tripId).catch(() => []),
    listTransits(tripId).catch(() => []),
    listJournalEntries(tripId).catch(() => []),
    listTripPhotos(tripId).catch(() => []),
    listBudgetCategories().catch(() => []),
    listExpenses().catch(() => []),
    getProtectedFileToken().catch(() => ''),
  ]);
  return {
    trip,
    entries,
    ...catalogData,
    allTrips,
    destinations,
    spots,
    allVisits,
    lodgings,
    transits,
    journalEntries,
    tripPhotos,
    allBudgetCategories,
    allExpenses,
    fileToken,
  };
}

export function TripDetailPage() {
  const params = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = createMemo<TripWorkspaceTab>(() => parseTripWorkspaceTab(searchParams.tab));
  const setActiveTab = (next: TripWorkspaceTab) => {
    if (activeTab() === next) return;
    setSearchParams({ tab: next === 'places' ? undefined : next });
  };
  const [actionError, setActionError] = createSignal<string | null>(null);

  const [editingDetails, setEditingDetails] = createSignal(false);
  const [editName, setEditName] = createSignal('');
  const [editStatus, setEditStatus] = createSignal<TripStatus>('planning');
  const [editStart, setEditStart] = createSignal('');
  const [editEnd, setEditEnd] = createSignal('');
  const [editMembers, setEditMembers] = createSignal<string[]>([]);
  const [editNotes, setEditNotes] = createSignal('');
  const [savingDetails, setSavingDetails] = createSignal(false);
  const [deletingTrip, setDeletingTrip] = createSignal(false);
  let editNameInput: HTMLInputElement | undefined;

  const [data, { refetch, mutate }] = createResource(() => params.id, fetchTripWorkspace);

  onMount(() => {
    const unsub = subscribeToTripEntries(params.id, () => void refetch());
    onCleanup(unsub);
  });

  const usersById = createMemo(() => {
    const map = new Map<string, HouseholdUser>();
    for (const u of data()?.users ?? []) {
      map.set(u.id, u);
    }
    return map;
  });

  const tripMembers = createMemo(() => {
    const memberIds = new Set(data()?.trip.members ?? []);
    return (data()?.users ?? []).filter((u) => memberIds.has(u.id));
  });

  const setupName = createMemo(() => {
    const id = data()?.trip.setup;
    if (!id) return null;
    return data()?.snapshot.setups.find((s) => s.id === id)?.name ?? null;
  });

  const optimisticPatchEntry = async (
    entry: TripEntry,
    patch: Partial<Pick<TripEntry, 'state' | 'skip_reason' | 'qty' | 'assignee' | 'due'>>,
  ) => {
    setActionError(null);
    const prev = data();
    if (!prev) return;

    const myId = currentUser()?.id ?? entry.updated_by ?? null;
    mutate({
      ...prev,
      entries: prev.entries.map((e) =>
        e.id === entry.id ? { ...e, ...patch, updated_by: myId } : e,
      ),
    });

    try {
      await updateTripEntry(entry.id, patch);
    } catch (err) {
      // Roll back optimistic change on server write failure
      mutate(prev);
      setActionError(err instanceof Error ? err.message : 'Failed to update entry.');
    }
  };

  const openEditDetails = () => {
    const trip = data()?.trip;
    if (!trip) return;
    setEditName(trip.name);
    setEditStatus(trip.status);
    setEditStart(trip.start ?? '');
    setEditEnd(trip.end ?? '');
    setEditMembers([...trip.members]);
    setEditNotes(trip.notes);
    setActionError(null);
    setEditingDetails(true);
    focusField(editNameInput);
  };

  const toggleEditMember = (userId: string) => {
    const me = currentUser()?.id;
    setEditMembers((prev) => {
      if (prev.includes(userId)) {
        if (userId === me) return prev;
        return prev.filter((id) => id !== userId);
      }
      return [...prev, userId];
    });
  };

  const handleSaveDetails = async (e: SubmitEvent) => {
    e.preventDefault();
    setActionError(null);
    if (!editName().trim()) {
      setActionError('Trip name is required.');
      return;
    }
    if (editStart() && editEnd() && editEnd() < editStart()) {
      setActionError('Return date must be on or after departure date.');
      return;
    }
    setSavingDetails(true);
    try {
      await updateTrip(params.id, {
        name: editName().trim(),
        status: editStatus(),
        start: editStart() || null,
        end: editEnd() || null,
        members: editMembers(),
        notes: editNotes().trim(),
      });
      setEditingDetails(false);
      await refetch();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to save trip details.');
    } finally {
      setSavingDetails(false);
    }
  };

  const handleDeleteTrip = async () => {
    const trip = data()?.trip;
    if (!trip) return;
    const confirmed = window.confirm(
      `Delete trip "${trip.name}"? This will permanently remove its packing list, visits, journal entries, and budget.`,
    );
    if (!confirmed) return;
    setActionError(null);
    setDeletingTrip(true);
    try {
      await deleteTrip(trip.id);
      navigate('/trips', { replace: true });
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to delete trip.');
      setDeletingTrip(false);
    }
  };

  const handlePromoteVisitToBudget = async (visit: Visit, spot: Spot) => {
    const loaded = data();
    if (!loaded) return;
    let categories = loaded.allBudgetCategories.filter((c) => c.trip === loaded.trip.id);
    if (categories.length === 0) {
      categories = await seedDefaultBudgetCategories(loaded.trip.id);
    }
    const derived = computeDerivedVariables(
      { start: loaded.trip.start, end: loaded.trip.end, members: loaded.trip.members },
      loaded.trip.answers,
    );
    const draft = buildSpotExpenseDraft(
      spot,
      visit,
      categories,
      derived,
      loaded.trip.home_currency,
    );
    if (!draft || !draft.categoryId) {
      throw new Error('This spot does not have a valid estimated cost.');
    }
    await createExpense({
      trip: loaded.trip.id,
      category: draft.categoryId,
      visit: draft.visit,
      title: draft.title,
      status: draft.status,
      amount: draft.amount,
      currency: draft.currency,
      home_amount: null,
      date: draft.date,
      notes: draft.notes,
    });
    await refetch();
  };

  const handlePromoteLodgingToBudget = async (lodging: Lodging) => {
    const loaded = data();
    if (!loaded) return;
    let categories = loaded.allBudgetCategories.filter((c) => c.trip === loaded.trip.id);
    if (categories.length === 0) {
      categories = await seedDefaultBudgetCategories(loaded.trip.id);
    }
    const draft = buildLodgingExpenseDraft(lodging, categories, loaded.trip.home_currency);
    if (!draft || !draft.categoryId) {
      throw new Error('This lodging does not have a valid estimated cost.');
    }
    await createExpense({
      trip: loaded.trip.id,
      category: draft.categoryId,
      visit: null,
      lodging: draft.lodging,
      transit: null,
      title: draft.title,
      status: draft.status,
      amount: draft.amount,
      currency: draft.currency,
      home_amount: null,
      date: draft.date,
      notes: draft.notes,
    });
    await refetch();
  };

  const handleSplitLodgingToBudget = async (
    lodging: Lodging,
    depositAmount: number,
    depositStatus: ExpenseStatus,
    depositDate: string | null,
  ) => {
    const loaded = data();
    if (!loaded) return;
    let categories = loaded.allBudgetCategories.filter((c) => c.trip === loaded.trip.id);
    if (categories.length === 0) {
      categories = await seedDefaultBudgetCategories(loaded.trip.id);
    }
    const drafts = buildLodgingSplitExpenseDrafts(
      lodging,
      depositAmount,
      depositStatus,
      categories,
      loaded.trip.home_currency,
      depositDate,
    );
    if (!drafts || !drafts[0].categoryId || !drafts[1].categoryId) {
      throw new Error('Deposit must be greater than $0 and less than the total lodging cost.');
    }
    for (const draft of drafts) {
      await createExpense({
        trip: loaded.trip.id,
        category: draft.categoryId!,
        visit: null,
        lodging: draft.lodging,
        transit: null,
        title: draft.title,
        status: draft.status,
        amount: draft.amount,
        currency: draft.currency,
        home_amount: null,
        date: draft.date,
        notes: draft.notes,
      });
    }
    await refetch();
  };

  const handleAddLodgingBalanceToBudget = async (
    lodging: Lodging,
    alreadyBudgetedAmount: number,
  ) => {
    const loaded = data();
    if (!loaded) return;
    let categories = loaded.allBudgetCategories.filter((c) => c.trip === loaded.trip.id);
    if (categories.length === 0) {
      categories = await seedDefaultBudgetCategories(loaded.trip.id);
    }
    const draft = buildLodgingBalanceExpenseDraft(
      lodging,
      alreadyBudgetedAmount,
      categories,
      loaded.trip.home_currency,
    );
    if (!draft || !draft.categoryId) {
      throw new Error('No remaining lodging balance to add.');
    }
    await createExpense({
      trip: loaded.trip.id,
      category: draft.categoryId,
      visit: null,
      lodging: draft.lodging,
      transit: null,
      title: draft.title,
      status: draft.status,
      amount: draft.amount,
      currency: draft.currency,
      home_amount: null,
      date: draft.date,
      notes: draft.notes,
    });
    await refetch();
  };

  const handlePromoteTransitToBudget = async (transit: Transit) => {
    const loaded = data();
    if (!loaded) return;
    let categories = loaded.allBudgetCategories.filter((c) => c.trip === loaded.trip.id);
    if (categories.length === 0) {
      categories = await seedDefaultBudgetCategories(loaded.trip.id);
    }
    const draft = buildTransitExpenseDraft(transit, categories, loaded.trip.home_currency);
    if (!draft || !draft.categoryId) {
      throw new Error('This transit leg does not have a valid estimated cost.');
    }
    await createExpense({
      trip: loaded.trip.id,
      category: draft.categoryId,
      visit: null,
      lodging: null,
      transit: draft.transit,
      title: draft.title,
      status: draft.status,
      amount: draft.amount,
      currency: draft.currency,
      home_amount: null,
      date: draft.date,
      notes: draft.notes,
    });
    await refetch();
  };

  const handleToggleDone = (entry: TripEntry) => {
    const nextState = entry.state === 'done' ? 'pending' : 'done';
    void optimisticPatchEntry(entry, { state: nextState, skip_reason: '' });
  };

  const handleSkip = (entry: TripEntry, reason: string) => {
    void optimisticPatchEntry(entry, { state: 'skipped', skip_reason: reason });
  };

  const handleRestore = (entry: TripEntry) => {
    void optimisticPatchEntry(entry, { state: 'pending', skip_reason: '' });
  };

  const handleReassign = (entry: TripEntry, assigneeId: string | null) => {
    void optimisticPatchEntry(entry, { assignee: assigneeId });
  };

  const handleAddLatePack = async (payload: {
    item: string | null;
    name: string;
    qty: number;
    location_path: string[];
  }) => {
    setActionError(null);
    try {
      await addLateTripEntry({
        trip: params.id,
        item: payload.item,
        name: payload.name,
        kind: 'pack',
        qty: payload.qty,
        location_path: payload.location_path,
      });
      await refetch();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to add late item.');
    }
  };

  const handleAddLateTask = async (payload: {
    name: string;
    due: string | null;
    assignee: string | null;
  }) => {
    setActionError(null);
    try {
      await addLateTripEntry({
        trip: params.id,
        item: null,
        name: payload.name,
        kind: 'task',
        qty: 1,
        location_path: [],
        due: payload.due,
        assignee: payload.assignee,
      });
      await refetch();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to add late task.');
    }
  };

  return (
    <section>
      <div style={{ 'margin-bottom': '12px' }}>
        <A href="/trips" class="back-link">
          <ArrowLeft size={16} />
          All Trips
        </A>
      </div>

      <Show when={data.loading && !data()}>
        <div class="card empty-state">Loading trip workspace…</div>
      </Show>

      <Show when={data.error}>
        <div class="form-error" role="alert">
          Unable to load trip:{' '}
          {data.error instanceof Error ? data.error.message : String(data.error)}
        </div>
      </Show>

      <Show when={data()}>
        {(loaded) => (
          <>
            <header class="page-header">
              <div>
                <div class="list-row-title-line">
                  <h1 class="page-title">{loaded().trip.name}</h1>
                  <span class="badge" style={{ 'margin-bottom': 0 }}>
                    {loaded().trip.status}
                  </span>
                  <Show when={setupName()}>
                    {(sName) => <span class="pill pill-warm">Setup: {sName()}</span>}
                  </Show>
                </div>
                <p class="page-subtitle" style={{ display: 'flex', gap: '12px', 'align-items': 'center', 'flex-wrap': 'wrap' }}>
                  <span class="trip-meta-item">
                    <Calendar size={14} aria-hidden="true" />
                    {loaded().trip.start
                      ? `${loaded().trip.start}${loaded().trip.end ? ` → ${loaded().trip.end}` : ''}`
                      : 'Dates TBD'}
                  </span>
                  <TimeAgoBadge date={loaded().trip.start} endDate={loaded().trip.end} />
                </p>
              </div>

              <div class="header-actions">
                <button
                  type="button"
                  class="btn btn-sm"
                  disabled={data.loading}
                  onClick={() => void refetch()}
                >
                  <RefreshCw size={15} />
                  Sync
                </button>
                <button
                  type="button"
                  class="btn btn-sm"
                  onClick={() =>
                    editingDetails() ? setEditingDetails(false) : openEditDetails()
                  }
                >
                  <Pencil size={15} />
                  {editingDetails() ? 'Close' : 'Edit'}
                </button>
              </div>
            </header>

            <Show when={actionError()}>
              {(msg) => (
                <div class="form-error" role="alert" style={{ 'margin-bottom': '16px' }}>
                  {msg()}
                </div>
              )}
            </Show>

            <Show when={editingDetails()}>
              <form
                class="card editor-card"
                style={{ 'margin-bottom': '16px' }}
                onSubmit={handleSaveDetails}
              >
                <h3 class="card-title">Edit Trip Details</h3>
                <div class="field">
                  <label for="hdr-trip-name">Trip Name</label>
                  <input
                    ref={(el) => {
                      editNameInput = el;
                      focusField(el);
                    }}
                    id="hdr-trip-name"
                    type="text"
                    required
                    value={editName()}
                    onInput={(e) => setEditName(e.currentTarget.value)}
                  />
                </div>
                <div class="editor-grid">
                  <div class="field">
                    <label for="hdr-trip-status">Status</label>
                    <select
                      id="hdr-trip-status"
                      class="select-input"
                      value={editStatus()}
                      onChange={(e) => setEditStatus(e.currentTarget.value as TripStatus)}
                    >
                      <option value="idea">Idea</option>
                      <option value="planning">Planning</option>
                      <option value="active">Active</option>
                      <option value="done">Done</option>
                    </select>
                  </div>
                  <div class="field">
                    <label for="hdr-trip-start">Departure Date</label>
                    <input
                      id="hdr-trip-start"
                      type="date"
                      value={editStart()}
                      onInput={(e) => setEditStart(e.currentTarget.value)}
                    />
                  </div>
                  <div class="field">
                    <label for="hdr-trip-end">Return Date</label>
                    <input
                      id="hdr-trip-end"
                      type="date"
                      value={editEnd()}
                      onInput={(e) => setEditEnd(e.currentTarget.value)}
                    />
                  </div>
                </div>

                <div class="editor-section">
                  <div class="section-label">Trip Members</div>
                  <div class="chip-list">
                    <For each={loaded().users}>
                      {(u) => (
                        <button
                          type="button"
                          class="chip"
                          classList={{ active: editMembers().includes(u.id) }}
                          onClick={() => toggleEditMember(u.id)}
                        >
                          {u.name}
                        </button>
                      )}
                    </For>
                  </div>
                </div>

                <div class="field">
                  <label for="hdr-trip-notes">Notes</label>
                  <textarea
                    id="hdr-trip-notes"
                    class="textarea-input"
                    rows={3}
                    value={editNotes()}
                    onInput={(e) => setEditNotes(e.currentTarget.value)}
                  />
                </div>

                <div class="editor-actions" style={{ 'justify-content': 'space-between' }}>
                  <button
                    type="button"
                    class="btn btn-sm btn-danger"
                    disabled={savingDetails() || deletingTrip()}
                    onClick={() => void handleDeleteTrip()}
                  >
                    <Trash2 size={14} />
                    {deletingTrip() ? 'Deleting…' : 'Delete Trip'}
                  </button>
                  <div style={{ display: 'flex', gap: '8px' }}>
                    <button
                      type="button"
                      class="btn btn-sm"
                      disabled={savingDetails() || deletingTrip()}
                      onClick={() => setEditingDetails(false)}
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      class="btn btn-primary btn-sm"
                      disabled={savingDetails() || deletingTrip()}
                    >
                      {savingDetails() ? 'Saving…' : 'Save Details'}
                    </button>
                  </div>
                </div>
              </form>
            </Show>

            <div class="tabs" role="tablist" aria-label="Trip workspace tabs">
              <button
                type="button"
                role="tab"
                class="tab-btn"
                aria-selected={activeTab() === 'places'}
                classList={{ active: activeTab() === 'places' }}
                onClick={() => setActiveTab('places')}
              >
                Places &amp; Visits
                <span class="tab-count">
                  {loaded().allVisits.filter((v) => v.trip === loaded().trip.id).length}
                </span>
              </button>
              <button
                type="button"
                role="tab"
                class="tab-btn"
                aria-selected={activeTab() === 'logistics'}
                classList={{ active: activeTab() === 'logistics' }}
                onClick={() => setActiveTab('logistics')}
              >
                Stay &amp; Transit
                <span class="tab-count">
                  {loaded().lodgings.length + loaded().transits.length}
                </span>
              </button>
              <button
                type="button"
                role="tab"
                class="tab-btn"
                aria-selected={activeTab() === 'journal'}
                classList={{ active: activeTab() === 'journal' }}
                onClick={() => setActiveTab('journal')}
              >
                Journal
                <span class="tab-count">
                  {loaded().journalEntries.length + loaded().tripPhotos.length}
                </span>
              </button>
              <button
                type="button"
                role="tab"
                class="tab-btn"
                aria-selected={activeTab() === 'budget'}
                classList={{ active: activeTab() === 'budget' }}
                onClick={() => setActiveTab('budget')}
              >
                Budget
                <span class="tab-count">
                  {loaded().allExpenses.filter((e) => e.trip === loaded().trip.id).length}
                </span>
              </button>
              <button
                type="button"
                role="tab"
                class="tab-btn"
                aria-selected={activeTab() === 'packing'}
                classList={{ active: activeTab() === 'packing' }}
                onClick={() => setActiveTab('packing')}
              >
                Packing List
                <span class="tab-count">
                  {loaded().entries.filter((e) => e.kind === 'pack').length}
                </span>
              </button>
              <button
                type="button"
                role="tab"
                class="tab-btn"
                aria-selected={activeTab() === 'punch'}
                classList={{ active: activeTab() === 'punch' }}
                onClick={() => setActiveTab('punch')}
              >
                Punch List
                <span class="tab-count">
                  {loaded().entries.filter((e) => e.kind === 'task').length}
                </span>
              </button>
              <button
                type="button"
                role="tab"
                class="tab-btn"
                aria-selected={activeTab() === 'regenerate'}
                classList={{ active: activeTab() === 'regenerate' }}
                onClick={() => setActiveTab('regenerate')}
              >
                {loaded().entries.length > 0
                  ? 'Order Form & Regenerate'
                  : 'Order Form & Generate'}
              </button>
              <button
                type="button"
                role="tab"
                class="tab-btn"
                aria-selected={activeTab() === 'review'}
                classList={{ active: activeTab() === 'review' }}
                onClick={() => setActiveTab('review')}
              >
                Review
                <span class="tab-count">
                  {loaded().entries.filter((e) => e.added_late || e.state === 'skipped').length}
                </span>
              </button>
            </div>

            <Switch>
              <Match when={activeTab() === 'packing'}>
                <PackingTab
                  entries={loaded().entries}
                  catalogItems={loaded().snapshot.items}
                  usersById={usersById()}
                  onToggleDone={handleToggleDone}
                  onSkip={handleSkip}
                  onRestore={handleRestore}
                  onAddLate={handleAddLatePack}
                  onOpenOrderForm={() => setActiveTab('regenerate')}
                />
              </Match>

              <Match when={activeTab() === 'punch'}>
                <PunchListTab
                  trip={loaded().trip}
                  entries={loaded().entries}
                  members={tripMembers()}
                  usersById={usersById()}
                  onToggleDone={handleToggleDone}
                  onSkip={handleSkip}
                  onRestore={handleRestore}
                  onReassign={handleReassign}
                  onAddLateTask={handleAddLateTask}
                />
              </Match>

              <Match when={activeTab() === 'places'}>
                <PlacesTab
                  trip={loaded().trip}
                  allTrips={loaded().allTrips}
                  destinations={loaded().destinations}
                  spots={loaded().spots}
                  allVisits={loaded().allVisits}
                  lodgings={loaded().lodgings}
                  transits={loaded().transits}
                  photos={loaded().tripPhotos}
                  expenses={loaded().allExpenses.filter((e) => e.trip === loaded().trip.id)}
                  fileToken={loaded().fileToken}
                  onPromoteVisitToBudget={handlePromoteVisitToBudget}
                  onOpenBudget={() => setActiveTab('budget')}
                  onRefresh={async () => {
                    await refetch();
                  }}
                />
              </Match>

              <Match when={activeTab() === 'logistics'}>
                <LogisticsTab
                  trip={loaded().trip}
                  destinations={loaded().destinations}
                  spots={loaded().spots}
                  lodgings={loaded().lodgings}
                  transits={loaded().transits}
                  expenses={loaded().allExpenses.filter((e) => e.trip === loaded().trip.id)}
                  onPromoteLodgingToBudget={handlePromoteLodgingToBudget}
                  onSplitLodgingToBudget={handleSplitLodgingToBudget}
                  onAddLodgingBalanceToBudget={handleAddLodgingBalanceToBudget}
                  onPromoteTransitToBudget={handlePromoteTransitToBudget}
                  onOpenBudget={() => setActiveTab('budget')}
                  onRefresh={async () => {
                    await refetch();
                  }}
                />
              </Match>

              <Match when={activeTab() === 'journal'}>
                <JournalTab
                  trip={loaded().trip}
                  visits={loaded().allVisits.filter((v) => v.trip === loaded().trip.id)}
                  lodgings={loaded().lodgings}
                  transits={loaded().transits}
                  spots={loaded().spots}
                  journalEntries={loaded().journalEntries}
                  photos={loaded().tripPhotos}
                  fileToken={loaded().fileToken}
                  usersById={usersById()}
                  onRefresh={async () => {
                    await refetch();
                  }}
                />
              </Match>

              <Match when={activeTab() === 'budget'}>
                <BudgetTab
                  trip={loaded().trip}
                  allTrips={loaded().allTrips}
                  categories={loaded().allBudgetCategories.filter(
                    (c) => c.trip === loaded().trip.id,
                  )}
                  expenses={loaded().allExpenses.filter((e) => e.trip === loaded().trip.id)}
                  allCategories={loaded().allBudgetCategories}
                  allExpenses={loaded().allExpenses}
                  visits={loaded().allVisits.filter((v) => v.trip === loaded().trip.id)}
                  lodgings={loaded().lodgings}
                  transits={loaded().transits}
                  spots={loaded().spots}
                  fileToken={loaded().fileToken}
                  onRefresh={async () => {
                    await refetch();
                  }}
                />
              </Match>

              <Match when={activeTab() === 'regenerate'}>
                <RegenerateTab
                  trip={loaded().trip}
                  entries={loaded().entries}
                  catalog={loaded().snapshot}
                  users={loaded().users}
                  onApplied={async () => {
                    await refetch();
                    setActiveTab('packing');
                  }}
                />
              </Match>

              <Match when={activeTab() === 'review'}>
                <ReviewTab
                  trip={loaded().trip}
                  entries={loaded().entries}
                  catalog={loaded().snapshot}
                  onCompleted={async () => {
                    await refetch();
                  }}
                />
              </Match>
            </Switch>
          </>
        )}
      </Show>
    </section>
  );
}
