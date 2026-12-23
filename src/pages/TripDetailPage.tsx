import { A, useNavigate, useParams, useSearchParams } from '@solidjs/router';
import { ArrowLeft, Calendar, Compass, Copy, HeartPulse, Pencil, RefreshCw, Share2, Trash2, X } from 'lucide-solid';
import {
  For,
  Match,
  Show,
  Switch,
  createEffect,
  createMemo,
  createResource,
  createSignal,
  onCleanup,
  onMount,
} from 'solid-js';
import { TimeAgoBadge } from '@/components/TimeAgoBadge';
import { ChangeSetReviewDrawer } from '@/components/changes/ChangeSetReviewDrawer';
import { BudgetTab } from '@/components/trips/BudgetTab';
import { CloneTripModal } from '@/components/trips/CloneTripModal';
import { DocumentIntakeModal } from '@/components/trips/DocumentIntakeModal';
import { DocumentsTab } from '@/components/trips/DocumentsTab';
import { EmergencyVaultView } from '@/components/trips/EmergencyVaultView';
import {
  ITINERARY_SECTIONS,
  ItineraryTab,
  type ItinerarySection,
} from '@/components/trips/ItineraryTab';
import { OfflineTripControl } from '@/components/trips/OfflineTripControl';
import { ReviewTab } from '@/components/trips/ReviewTab';
import { TodayModeView } from '@/components/trips/TodayModeView';
import { TripSharingModal } from '@/components/trips/TripSharingModal';
import {
  TRIP_LIST_SECTIONS,
  TripListsTab,
  type TripListSection,
} from '@/components/trips/TripListsTab';
import {
  applyOutboxToTripData,
  buildLodgingBalanceExpenseDraft,
  buildLodgingExpenseDraft,
  buildLodgingSplitExpenseDrafts,
  buildSpotExpenseDraft,
  buildTransitExpenseDraft,
  canEditTrip,
  canManageTripSharing,
  canVoteOnTrip,
  computeClimateFingerprint,
  computeDerivedVariables,
  isClimateCacheValid,
  isSharedTrip,
  isTodayWithinTripDates,
  isTripActiveNow,
  resolveClimateBaseTargets,
  resolveTripEmergencyProfiles,
  resolveTripRole,
  type BookingReminderSuggestion,
  type Destination,
  type EmergencyFacility,
  type EmergencyProfile,
  type ExpenseStatus,
  type GenerationCatalog,
  type IntakeDocumentTypeHint,
  type Lodging,
  type Transit,
  type TripClimateCache,
  type TripEmergencyAttachment,
  type TripEntry,
  type TripStatus,
  type Visit,
} from '@/engine';
import {
  acceptBookingReminder,
  dismissBookingReminder,
  syncBookingRemindersOnTripDateChange,
} from '@/lib/booking-sync';
import { confirmDialog } from '@/lib/confirm-dialog';
import { focusField } from '@/lib/focus';
import { getAiSettings } from '@/lib/pb-ai';
import type { ChangeSetRecord } from '@/lib/pb-change-sets';
import { createOnlineStatus } from '@/lib/network';
import {
  getOfflineTripPack,
  refreshOfflinePackSnapshotIfPinned,
} from '@/lib/offline-packs';
import { outboxItems, syncVersion } from '@/lib/offline-sync';
import {
  createFormDirtyTracker,
  guardNavigation,
  registerUnsavedForm,
} from '@/lib/unsaved-guard';
import {
  createExpense,
  listBudgetCategories,
  listExpenses,
  seedDefaultBudgetCategories,
} from '@/lib/pb-budget';
import { fetchCatalogData, type HouseholdUser } from '@/lib/pb-catalog';
import { listTripDocuments } from '@/lib/pb-documents';
import {
  listEmergencyProfiles,
  listTripEmergencyAttachments,
  listTripEmergencyFacilities,
} from '@/lib/pb-emergency';
import {
  getProtectedFileToken,
  listJournalEntries,
  listTripPhotos,
} from '@/lib/pb-journal';
import { listLodgings, listTransits, updateLodging, updateTransit } from '@/lib/pb-logistics';
import { listDestinations, listTripVisitVotes, listVisits } from '@/lib/pb-places';
import { activeHouseholdId, myHouseholdIds } from '@/lib/pb-households';
import {
  addLateTripEntry,
  deleteTrip,
  getTrip,
  getTripListConfig,
  listTripEntries,
  listTrips,
  subscribeToTripEntries,
  updateTrip,
  updateTripClimateCache,
  updateTripEntry,
  updateTripWaypoints,
} from '@/lib/pb-trips';
import { currentUser } from '@/lib/pocketbase';
import { fetchTripHistoricalClimate, readCachedTripClimate } from '@/lib/weather';

const TRIP_WORKSPACE_TABS = ['itinerary', 'documents', 'budget', 'lists', 'review'] as const;

type TripWorkspaceTab = (typeof TRIP_WORKSPACE_TABS)[number];

function parseTripWorkspaceTab(raw: string | string[] | undefined): TripWorkspaceTab {
  const val = Array.isArray(raw) ? raw[0] : raw;
  if (val === 'places' || val === 'logistics' || val === 'journal') return 'itinerary';
  if (val === 'packing' || val === 'punch' || val === 'regenerate') return 'lists';
  return (TRIP_WORKSPACE_TABS as readonly string[]).includes(val ?? '')
    ? (val as TripWorkspaceTab)
    : 'itinerary';
}

function parseItinerarySection(
  rawSection: string | string[] | undefined,
  rawTab: string | string[] | undefined,
): ItinerarySection {
  const sec = Array.isArray(rawSection) ? rawSection[0] : rawSection;
  if ((ITINERARY_SECTIONS as readonly string[]).includes(sec ?? '')) {
    return sec as ItinerarySection;
  }
  const tab = Array.isArray(rawTab) ? rawTab[0] : rawTab;
  if (tab === 'places') return 'places';
  if (tab === 'logistics') return 'lodging';
  if (tab === 'journal') return 'journal';
  return 'overview';
}

function parseTripListSection(
  rawSection: string | string[] | undefined,
  rawTab: string | string[] | undefined,
): TripListSection {
  const sec = Array.isArray(rawSection) ? rawSection[0] : rawSection;
  if ((TRIP_LIST_SECTIONS as readonly string[]).includes(sec ?? '')) {
    return sec as TripListSection;
  }
  const tab = Array.isArray(rawTab) ? rawTab[0] : rawTab;
  if (tab === 'punch') return 'punch';
  if (tab === 'regenerate') return 'order';
  return 'packing';
}

const EMPTY_SNAPSHOT = {
  items: [],
  locations: [],
  setups: [],
  item_locations: [],
  questions: [],
  rules: [],
  modules: [],
};

async function loadTripFromOfflinePack(tripId: string) {
  const pack = await getOfflineTripPack(tripId);
  if (!pack) {
    throw new Error(
      'This trip is not saved for offline use. Reconnect to open it or download it before going offline.',
    );
  }
  return {
    trip: pack.trip,
    entries: pack.entries,
    snapshot: EMPTY_SNAPSHOT,
    users: pack.users,
    allTrips: [pack.trip],
    destinations: pack.destinations,
    allVisits: pack.visits,
    visitVotes: pack.visitVotes ?? [],
    lodgings: pack.lodgings,
    transits: pack.transits,
    journalEntries: pack.journalEntries,
    tripPhotos: pack.tripPhotos,
    documents: pack.documents ?? [],
    allEmergencyProfiles: pack.emergencyProfiles ?? [],
    emergencyAttachments: [] as TripEmergencyAttachment[],
    offlineEmergencyProfiles: pack.emergencyProfiles ?? [],
    emergencyFacilities: pack.emergencyFacilities ?? [],
    allBudgetCategories: pack.budgetCategories,
    allExpenses: pack.expenses,
    fileToken: '',
  };
}

async function fetchTripWorkspace(tripId: string) {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return loadTripFromOfflinePack(tripId);
  }

  try {
    const [
      rawTrip,
      listConfig,
      entries,
      catalogData,
      allTrips,
      destinations,
      allVisits,
      visitVotes,
      lodgings,
      transits,
      journalEntries,
      tripPhotos,
      documents,
      allEmergencyProfiles,
      emergencyAttachments,
      emergencyFacilities,
      allBudgetCategories,
      allExpenses,
      fileToken,
    ] = await Promise.all([
      getTrip(tripId),
      getTripListConfig(tripId).catch(() => null),
      listTripEntries(tripId),
      fetchCatalogData(),
      listTrips(),
      listDestinations().catch(() => []),
      listVisits().catch(() => []),
      listTripVisitVotes(tripId).catch(() => []),
      listLodgings(tripId).catch(() => []),
      listTransits(tripId).catch(() => []),
      listJournalEntries(tripId).catch(() => []),
      listTripPhotos(tripId).catch(() => []),
      listTripDocuments(tripId).catch(() => []),
      listEmergencyProfiles().catch(() => [] as EmergencyProfile[]),
      listTripEmergencyAttachments(tripId).catch(() => [] as TripEmergencyAttachment[]),
      listTripEmergencyFacilities(tripId).catch(() => [] as EmergencyFacility[]),
      listBudgetCategories().catch(() => []),
      listExpenses().catch(() => []),
      getProtectedFileToken().catch(() => ''),
    ]);

    // Merge the active household's private Order Form answers & setup onto the Trip view
    const trip = listConfig
      ? { ...rawTrip, answers: listConfig.answers, setup: listConfig.setup }
      : rawTrip.household && activeHouseholdId() && rawTrip.household !== activeHouseholdId()
        ? { ...rawTrip, answers: {}, setup: null }
        : rawTrip;

    const resolvedEmergencyProfiles = resolveTripEmergencyProfiles(
      allEmergencyProfiles,
      emergencyAttachments,
      trip.members,
    );

    // Opportunistically keep any pinned offline snapshot fresh when viewing online
    void refreshOfflinePackSnapshotIfPinned(tripId, {
      trip,
      entries,
      lodgings,
      transits,
      visits: allVisits.filter((v) => v.trip === tripId),
      visitVotes,
      journalEntries,
      tripPhotos,
      documents,
      emergencyProfiles: resolvedEmergencyProfiles,
      emergencyFacilities,
      budgetCategories: allBudgetCategories.filter((c) => c.trip === tripId),
      expenses: allExpenses.filter((e) => e.trip === tripId),
      allDestinations: destinations,
      users: catalogData.users,
    });

    return {
      trip,
      entries,
      ...catalogData,
      allTrips,
      destinations,
      allVisits,
      visitVotes,
      lodgings,
      transits,
      journalEntries,
      tripPhotos,
      documents,
      allEmergencyProfiles,
      emergencyAttachments,
      offlineEmergencyProfiles: resolvedEmergencyProfiles,
      emergencyFacilities,
      allBudgetCategories,
      allExpenses,
      fileToken,
    };
  } catch (err) {
    const pack = await getOfflineTripPack(tripId).catch(() => null);
    if (pack) {
      return loadTripFromOfflinePack(tripId);
    }
    throw err;
  }
}

export function TripDetailPage() {
  const params = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = createMemo<TripWorkspaceTab>(() => parseTripWorkspaceTab(searchParams.tab));
  const isTodayMode = createMemo(() => {
    const raw = Array.isArray(searchParams.view) ? searchParams.view[0] : searchParams.view;
    return raw === 'today';
  });
  const setViewMode = (mode: 'today' | 'workspace') => {
    guardNavigation(() => {
      setSearchParams({
        view: mode === 'today' ? 'today' : undefined,
      });
    });
  };
  const [showSharingModal, setShowSharingModal] = createSignal(false);
  const [showCloneModal, setShowCloneModal] = createSignal(false);
  const [showEmergencyModal, setShowEmergencyModal] = createSignal(false);
  const [aiConfigured, setAiConfigured] = createSignal(false);
  const [intakeOpen, setIntakeOpen] = createSignal(false);
  const [intakeHint, setIntakeHint] = createSignal<IntakeDocumentTypeHint>('auto');
  const [reviewDrawerState, setReviewDrawerState] = createSignal<{
    changeSet: ChangeSetRecord;
    catalog: GenerationCatalog;
  } | null>(null);

  onMount(() => {
    void getAiSettings()
      .then((s) => setAiConfigured(s.configured))
      .catch(() => setAiConfigured(false));
  });

  const openAiImport = (hint: IntakeDocumentTypeHint = 'auto') => {
    setIntakeHint(hint);
    setIntakeOpen(true);
  };
  const activeItinerarySection = createMemo<ItinerarySection>(() =>
    parseItinerarySection(searchParams.section, searchParams.tab),
  );
  const activeListSection = createMemo<TripListSection>(() =>
    parseTripListSection(searchParams.section, searchParams.tab),
  );
  const setActiveTab = (next: TripWorkspaceTab) => {
    if (next === activeTab()) return;
    guardNavigation(() => {
      setSearchParams({
        tab: next === 'itinerary' ? undefined : next,
        section: undefined,
      });
    });
  };
  const setItinerarySection = (next: ItinerarySection) => {
    if (next === activeItinerarySection() && activeTab() === 'itinerary') return;
    guardNavigation(() => {
      setSearchParams({
        tab: undefined,
        section: next === 'overview' ? undefined : next,
      });
    });
  };
  const setListSection = (next: TripListSection) => {
    if (next === activeListSection() && activeTab() === 'lists') return;
    guardNavigation(() => {
      setSearchParams({
        tab: 'lists',
        section: next === 'packing' ? undefined : next,
      });
    });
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

  const isOnline = createOnlineStatus();
  const [data, { refetch, mutate }] = createResource(() => params.id, fetchTripWorkspace);

    createEffect(() => {
      const tripId = params.id;
      if (!tripId) return;
      const unsub = subscribeToTripEntries(tripId, () => void refetch());
      onCleanup(unsub);
    });

    // Refetch when offline outbox finishes syncing while online
    let lastSeenSync = syncVersion();
    createEffect(() => {
      const next = syncVersion();
      if (next !== lastSeenSync) {
        lastSeenSync = next;
        if (isOnline()) {
          void refetch();
        }
      }
    });

    const mergedOutbox = createMemo(() => {
      const loaded = data();
      if (!loaded) return null;
      const tripVisits = loaded.allVisits.filter((v) => v.trip === loaded.trip.id);
      const otherVisits = loaded.allVisits.filter((v) => v.trip !== loaded.trip.id);
      const tripExpenses = loaded.allExpenses.filter((e) => e.trip === loaded.trip.id);
      const otherExpenses = loaded.allExpenses.filter((e) => e.trip !== loaded.trip.id);
      const overlaid = applyOutboxToTripData(
        loaded.trip.id,
        {
          visits: tripVisits,
          journalEntries: loaded.journalEntries,
          tripPhotos: loaded.tripPhotos,
          expenses: tripExpenses,
        },
        outboxItems(),
      );
      return {
        allVisits: [...otherVisits, ...overlaid.visits],
        tripVisits: overlaid.visits,
        journalEntries: overlaid.journalEntries,
        tripPhotos: overlaid.tripPhotos,
        tripExpenses: overlaid.expenses,
        allExpenses: [...otherExpenses, ...overlaid.expenses],
        pendingIds: overlaid.pendingIds,
      };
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

    const [climateOverride, setClimateOverride] = createSignal<TripClimateCache | null>(null);
    const [climateLoading, setClimateLoading] = createSignal(false);
    const [climateError, setClimateError] = createSignal<string | null>(null);
    let lastAttemptedClimateFp: string | null = null;

    const climateTargets = createMemo(() => {
      const loaded = data();
      if (!loaded) return [];
      const tripVisits =
        mergedOutbox()?.tripVisits ??
        loaded.allVisits.filter((v) => v.trip === loaded.trip.id);
      return resolveClimateBaseTargets(
        loaded.trip,
        loaded.lodgings,
        tripVisits,
        loaded.destinations,
        loaded.trip.waypoints ?? [],
      );
    });

    const climateFingerprint = createMemo(() => {
      const loaded = data();
      if (!loaded) return '';
      const targets = climateTargets();
      if (targets.length === 0) return '';
      return computeClimateFingerprint(loaded.trip, targets);
    });

    const activeClimate = createMemo<TripClimateCache | null>(() => {
      const loaded = data();
      if (!loaded) return null;
      const fp = climateFingerprint();
      const override = climateOverride();
      if (override && (!fp || override.fingerprint === fp)) {
        return override;
      }
      if (loaded.trip.climate_cache) {
        return loaded.trip.climate_cache;
      }
      return readCachedTripClimate(loaded.trip.id);
    });

    const runClimateFetch = async (force = false) => {
      const loaded = data();
      const targets = climateTargets();
      const fp = climateFingerprint();
      if (!loaded || targets.length === 0 || !fp || !isOnline()) return;

      const existing = activeClimate();
      if (!force && isClimateCacheValid(existing, fp)) return;
      if (!force && lastAttemptedClimateFp === fp) return;

      lastAttemptedClimateFp = fp;
      setClimateLoading(true);
      setClimateError(null);
      try {
        const fetched = await fetchTripHistoricalClimate(loaded.trip, targets);
        setClimateOverride(fetched);
        const role = resolveTripRole(loaded.trip, currentUser()?.id, myHouseholdIds());
        if (canEditTrip(role)) {
          await updateTripClimateCache(loaded.trip.id, fetched).catch(() => {});
        }
      } catch (err) {
        setClimateError(
          err instanceof Error ? err.message : 'Unable to load historical climate from Open-Meteo.',
        );
      } finally {
        setClimateLoading(false);
      }
    };

    createEffect(() => {
      const loaded = data();
      const fp = climateFingerprint();
      const online = isOnline();
      if (!loaded || !fp || !online) return;
      const existing = activeClimate();
      if (isClimateCacheValid(existing, fp)) return;
      if (lastAttemptedClimateFp === fp) return;
      void runClimateFetch(false);
    });

    const optimisticPatchEntry = async (
      entry: TripEntry,
      patch: Partial<Pick<TripEntry, 'state' | 'skip_reason' | 'qty' | 'assignee' | 'due'>>,
    ) => {
      setActionError(null);
      if (!isOnline()) {
        setActionError('Packing and punch lists are read-only while offline.');
        return;
      }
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

    const detailsDirtyTracker = createFormDirtyTracker(() => ({
      name: editName(),
      status: editStatus(),
      start: editStart(),
      end: editEnd(),
      members: editMembers(),
      notes: editNotes(),
    }));

    const closeEditDetails = () => {
      setEditingDetails(false);
      detailsDirtyTracker.clearBaseline();
    };

    const openEditDetails = () => {
      const trip = data()?.trip;
      if (!trip) return;
      guardNavigation(() => {
        setEditName(trip.name);
        setEditStatus(trip.status);
        setEditStart(trip.start ?? '');
        setEditEnd(trip.end ?? '');
        setEditMembers([...trip.members]);
        setEditNotes(trip.notes);
        setActionError(null);
        setEditingDetails(true);
        detailsDirtyTracker.captureBaseline();
        focusField(editNameInput);
      });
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

    const saveDetails = async (): Promise<boolean> => {
      setActionError(null);
      if (!editName().trim()) {
        setActionError('Trip name is required.');
        return false;
      }
      if (editStart() && editEnd() && editEnd() < editStart()) {
        setActionError('Return date must be on or after departure date.');
        return false;
      }
      setSavingDetails(true);
      try {
        const prevStart = data()?.trip.start ?? null;
        const nextStart = editStart() || null;
        const updatedTrip = await updateTrip(params.id, {
          name: editName().trim(),
          status: editStatus(),
          start: nextStart,
          end: editEnd() || null,
          members: editMembers(),
          notes: editNotes().trim(),
        });
        const loadedNow = data();
        if (loadedNow && prevStart !== nextStart) {
          const destsById = new Map(loadedNow.destinations.map((d) => [d.id, d]));
          const tripVisits = loadedNow.allVisits.filter((v) => v.trip === updatedTrip.id);
          await syncBookingRemindersOnTripDateChange(
            updatedTrip,
            loadedNow.lodgings,
            loadedNow.transits,
            tripVisits,
            destsById,
            loadedNow.entries,
          ).catch(() => {});
        }
        closeEditDetails();
        await refetch();
        return true;
      } catch (err) {
        setActionError(err instanceof Error ? err.message : 'Failed to save trip details.');
        return false;
      } finally {
        setSavingDetails(false);
      }
    };

    const handleSaveDetails = async (e: SubmitEvent) => {
      e.preventDefault();
      await saveDetails();
    };

    registerUnsavedForm({
      label: () => 'Edit Trip Details',
      isDirty: () => editingDetails() && detailsDirtyTracker.isDirty(),
      save: saveDetails,
      discard: closeEditDetails,
    });

    const handleAcceptBookingReminder = async (suggestion: BookingReminderSuggestion) => {
      await acceptBookingReminder(params.id, suggestion);
      await refetch();
    };

    const handleDismissBookingReminder = async (suggestion: BookingReminderSuggestion) => {
      await dismissBookingReminder(suggestion.kind, suggestion.entityId);
      await refetch();
    };

    const handleMarkBookingEntityBooked = async (
      kind: 'lodging' | 'transit',
      entityId: string,
      confirmationNumber: string,
    ) => {
      if (kind === 'lodging') {
        await updateLodging(entityId, {
          status: 'booked',
          ...(confirmationNumber ? { confirmation_number: confirmationNumber } : {}),
        });
      } else {
        await updateTransit(entityId, {
          status: 'booked',
          ...(confirmationNumber ? { reference_number: confirmationNumber } : {}),
        });
      }
      await refetch();
    };

    const handleDeleteTrip = async () => {
      const trip = data()?.trip;
      if (!trip) return;
      const confirmed = await confirmDialog({
        title: 'Delete Trip',
        message: `Delete trip "${trip.name}"? This will permanently remove its packing list, visits, journal entries, and budget.`,
        confirmLabel: 'Delete Trip',
      });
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

    const handlePromoteVisitToBudget = async (visit: Visit, destination: Destination) => {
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
        destination,
        visit,
        categories,
        derived,
        loaded.trip.home_currency,
      );
      if (!draft || !draft.categoryId) {
        throw new Error('This place does not have a valid estimated cost.');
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
      assignee?: string | null;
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
          assignee: payload.assignee ?? null,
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
          {(loaded) => {
            const tripRole = () =>
              resolveTripRole(loaded().trip, currentUser()?.id, myHouseholdIds());
            const canEdit = () => canEditTrip(tripRole());
            const canVote = () => canVoteOnTrip(tripRole());
            const canShare = () => canManageTripSharing(tripRole());
            const shared = () => isSharedTrip(loaded().trip, activeHouseholdId());

            return (
            <>
              <Show when={showEmergencyModal()}>
                <div
                  class="modal-backdrop"
                  role="dialog"
                  aria-modal="true"
                  aria-label="Emergency and Medical Vault"
                  onClick={() => setShowEmergencyModal(false)}
                >
                  <div
                    class="card editor-card modal-card"
                    style={{ 'max-width': '720px', width: '100%' }}
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div class="row-between">
                      <h2 class="card-title" style={{ display: 'flex', 'align-items': 'center', gap: '8px', color: '#e05a47' }}>
                        <HeartPulse size={20} aria-hidden="true" />
                        Emergency &amp; Medical Vault
                      </h2>
                      <button
                        type="button"
                        class="icon-btn"
                        aria-label="Close Emergency Vault"
                        onClick={() => setShowEmergencyModal(false)}
                      >
                        <X size={18} />
                      </button>
                    </div>
                    <EmergencyVaultView
                      trip={loaded().trip}
                      lodgings={loaded().lodgings}
                      visits={
                        mergedOutbox()?.tripVisits ??
                        loaded().allVisits.filter((v) => v.trip === loaded().trip.id)
                      }
                      destinations={loaded().destinations}
                      allHouseholdProfiles={loaded().allEmergencyProfiles}
                      attachments={loaded().emergencyAttachments}
                      offlineResolvedProfiles={loaded().offlineEmergencyProfiles}
                      facilities={loaded().emergencyFacilities}
                      insuranceDocuments={loaded().documents.filter(
                        (d) => d.category === 'insurance',
                      )}
                      fileToken={loaded().fileToken}
                      isOnline={isOnline()}
                      canEditTrip={canEdit()}
                      onRefresh={async () => {
                        if (isOnline()) await refetch();
                      }}
                    />
                  </div>
                </div>
              </Show>

              <Show
                when={!isTodayMode()}
                fallback={
                  <TodayModeView
                    trip={loaded().trip}
                    lodgings={loaded().lodgings}
                    transits={loaded().transits}
                    visits={
                      mergedOutbox()?.tripVisits ??
                      loaded().allVisits.filter((v) => v.trip === loaded().trip.id)
                    }
                    destinations={loaded().destinations}
                    documents={loaded().documents}
                    entries={loaded().entries}
                    journalEntries={mergedOutbox()?.journalEntries ?? loaded().journalEntries}
                    photos={mergedOutbox()?.tripPhotos ?? loaded().tripPhotos}
                    budgetCategories={loaded().allBudgetCategories.filter(
                      (c) => c.trip === loaded().trip.id,
                    )}
                    fileToken={loaded().fileToken}
                    isOnline={isOnline()}
                    canEdit={canEdit()}
                    pendingIds={mergedOutbox()?.pendingIds ?? new Set<string>()}
                    onToggleDone={handleToggleDone}
                    onOpenFullWorkspace={() => setViewMode('workspace')}
                    onOpenEmergency={() => setShowEmergencyModal(true)}
                    onRefresh={async () => {
                      if (isOnline()) await refetch();
                    }}
                  />
                }
              >
              <header class="page-header">
                <div>
                  <div class="list-row-title-line">
                    <h1 class="page-title">{loaded().trip.name}</h1>
                    <span class="badge" style={{ 'margin-bottom': 0 }}>
                      {loaded().trip.status}
                    </span>
                    <Show when={shared()}>
                      <span class="pill">
                        Shared{tripRole() === 'viewer' ? ' · View Only' : tripRole() === 'editor' ? ' · Editor' : ''}
                      </span>
                    </Show>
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
                  <Show when={loaded().trip.status === 'active'}>
                    {(() => {
                      const withinDates = () => isTodayWithinTripDates(loaded().trip);
                      const disabledTitle = () =>
                        loaded().trip.start
                          ? `Available during trip dates (${loaded().trip.start}${loaded().trip.end ? ` – ${loaded().trip.end}` : ''})`
                          : 'Set trip dates covering today to open Today Mode';
                      return (
                        <button
                          type="button"
                          class="btn btn-sm"
                          classList={{ 'btn-primary': withinDates() }}
                          disabled={!withinDates()}
                          title={withinDates() ? 'Open Today Mode' : disabledTitle()}
                          onClick={() => setViewMode('today')}
                        >
                          <Compass size={15} aria-hidden="true" />
                          Today Mode
                        </button>
                      );
                    })()}
                  </Show>
                  <Show when={isTripActiveNow(loaded().trip)}>
                    <button
                      type="button"
                      class="btn btn-sm btn-emergency"
                      onClick={() => setShowEmergencyModal(true)}
                    >
                      <HeartPulse size={15} aria-hidden="true" />
                      Emergency
                    </button>
                  </Show>
                  <OfflineTripControl
                    tripId={loaded().trip.id}
                    isOnline={isOnline}
                    destinations={(() => {
                      const visitDestIds = new Set(
                        (
                          mergedOutbox()?.tripVisits ??
                          loaded().allVisits.filter((v) => v.trip === loaded().trip.id)
                        ).map((v) => v.destination),
                      );
                      for (const l of loaded().lodgings) {
                        if (l.destination) visitDestIds.add(l.destination);
                      }
                      return loaded().destinations.filter((d) => visitDestIds.has(d.id));
                    })()}
                    visits={
                      mergedOutbox()?.tripVisits ??
                      loaded().allVisits.filter((v) => v.trip === loaded().trip.id)
                    }
                    lodgings={loaded().lodgings}
                    transits={loaded().transits}
                    photoCount={(mergedOutbox()?.tripPhotos ?? loaded().tripPhotos).length}
                    documentCount={loaded().documents.length}
                  />
                  <Show when={canShare()}>
                    <button
                      type="button"
                      class="btn btn-sm"
                      disabled={!isOnline()}
                      onClick={() => setShowSharingModal(true)}
                    >
                      <Share2 size={15} />
                      Share
                    </button>
                  </Show>
                  <button
                    type="button"
                    class="btn btn-sm"
                    disabled={!isOnline()}
                    title="Clone this trip to a new date or as an idea"
                    onClick={() => setShowCloneModal(true)}
                  >
                    <Copy size={15} />
                    Clone
                  </button>
                  <button
                    type="button"
                    class="btn btn-sm"
                    disabled={data.loading || !isOnline()}
                    onClick={() => void refetch()}
                  >
                    <RefreshCw size={15} />
                    Sync
                  </button>
                  <Show when={canEdit()}>
                    <button
                      type="button"
                      class="btn btn-sm"
                      disabled={!isOnline()}
                      onClick={() =>
                        editingDetails() ? setEditingDetails(false) : openEditDetails()
                      }
                    >
                      <Pencil size={15} />
                      {editingDetails() ? 'Close' : 'Edit'}
                    </button>
                  </Show>
                </div>
              </header>

              <Show when={showSharingModal() && canShare()}>
                <TripSharingModal
                  trip={loaded().trip}
                  onClose={() => setShowSharingModal(false)}
                  onSaved={async () => {
                    await refetch();
                  }}
                />
              </Show>

              <CloneTripModal
                open={showCloneModal()}
                source={{
                  trip: loaded().trip,
                  visits:
                    mergedOutbox()?.tripVisits ??
                    loaded().allVisits.filter((v) => v.trip === loaded().trip.id),
                  lodgings: loaded().lodgings,
                  transits: loaded().transits,
                  budgetCategories: loaded().allBudgetCategories.filter(
                    (c) => c.trip === loaded().trip.id,
                  ),
                }}
                onClose={() => setShowCloneModal(false)}
              />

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
                        onClick={() => closeEditDetails()}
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
                  aria-selected={activeTab() === 'itinerary'}
                  classList={{ active: activeTab() === 'itinerary' }}
                  onClick={() => setActiveTab('itinerary')}
                >
                  Itinerary
                  <span class="tab-count">
                    {loaded().lodgings.length +
                      loaded().transits.length +
                      loaded().allVisits.filter((v) => v.trip === loaded().trip.id).length}
                  </span>
                </button>
                <button
                  type="button"
                  role="tab"
                  class="tab-btn"
                  aria-selected={activeTab() === 'documents'}
                  classList={{ active: activeTab() === 'documents' }}
                  onClick={() => setActiveTab('documents')}
                >
                  Documents
                  <span class="tab-count">{loaded().documents.length}</span>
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
                  aria-selected={activeTab() === 'lists'}
                  classList={{ active: activeTab() === 'lists' }}
                  onClick={() => setActiveTab('lists')}
                >
                  Lists
                  <span class="tab-count">{loaded().entries.length}</span>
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
                <Match when={activeTab() === 'lists'}>
                  <TripListsTab
                    section={activeListSection()}
                    onSelectSection={setListSection}
                    trip={loaded().trip}
                    entries={loaded().entries}
                    catalog={loaded().snapshot}
                    lodgings={loaded().lodgings}
                    transits={loaded().transits}
                    visits={mergedOutbox()?.tripVisits ?? loaded().allVisits.filter((v) => v.trip === loaded().trip.id)}
                    destinations={loaded().destinations}
                    members={tripMembers()}
                    usersById={usersById()}
                    isOnline={isOnline()}
                    canEdit={canEdit()}
                    climate={activeClimate()}
                    climateHasCoords={climateTargets().length > 0}
                    climateLoading={climateLoading()}
                    climateError={climateError()}
                    onRefreshClimate={() => void runClimateFetch(true)}
                    onToggleDone={handleToggleDone}
                    onSkip={handleSkip}
                    onRestore={handleRestore}
                    onReassign={handleReassign}
                    onAcceptBookingReminder={handleAcceptBookingReminder}
                    onDismissBookingReminder={handleDismissBookingReminder}
                    onMarkBookingEntityBooked={handleMarkBookingEntityBooked}
                    onAddLatePack={handleAddLatePack}
                    onAddLateTask={handleAddLateTask}
                    onOrderApplied={async () => {
                      await refetch();
                    }}
                  />
                </Match>

                <Match when={activeTab() === 'itinerary'}>
                  <ItineraryTab
                    section={activeItinerarySection()}
                    onSelectSection={setItinerarySection}
                    trip={loaded().trip}
                    allTrips={loaded().allTrips}
                    destinations={loaded().destinations}
                    allVisits={mergedOutbox()?.allVisits ?? loaded().allVisits}
                    visitVotes={loaded().visitVotes}
                    lodgings={loaded().lodgings}
                    transits={loaded().transits}
                    journalEntries={mergedOutbox()?.journalEntries ?? loaded().journalEntries}
                    photos={mergedOutbox()?.tripPhotos ?? loaded().tripPhotos}
                    documents={loaded().documents}
                    expenses={mergedOutbox()?.tripExpenses ?? loaded().allExpenses.filter((e) => e.trip === loaded().trip.id)}
                    entries={loaded().entries}
                    fileToken={loaded().fileToken}
                    usersById={usersById()}
                    pendingIds={mergedOutbox()?.pendingIds ?? new Set<string>()}
                    isOnline={isOnline()}
                    canEdit={canEdit()}
                    canVote={canVote()}
                    climate={activeClimate()}
                    climateHasCoords={climateTargets().length > 0}
                    climateLoading={climateLoading()}
                    climateError={climateError()}
                    onRefreshClimate={() => void runClimateFetch(true)}
                    onAcceptBookingReminder={handleAcceptBookingReminder}
                    onDismissBookingReminder={handleDismissBookingReminder}
                    onMarkBookingDone={handleToggleDone}
                    onOpenPunchList={() => {
                      setActiveTab('lists');
                      setListSection('punch');
                    }}
                    onPromoteVisitToBudget={handlePromoteVisitToBudget}
                    onPromoteLodgingToBudget={handlePromoteLodgingToBudget}
                    onSplitLodgingToBudget={handleSplitLodgingToBudget}
                    onAddLodgingBalanceToBudget={handleAddLodgingBalanceToBudget}
                    onPromoteTransitToBudget={handlePromoteTransitToBudget}
                    onOpenBudget={() => setActiveTab('budget')}
                    onUpdateWaypoints={async (nextWaypoints) => {
                      const updated = await updateTripWaypoints(loaded().trip.id, nextWaypoints);
                      mutate((prev) => (prev ? { ...prev, trip: { ...prev.trip, waypoints: updated.waypoints } } : prev));
                    }}
                    onOpenAiImport={aiConfigured() && isOnline() && canEdit() ? openAiImport : undefined}
                    onRefresh={async () => {
                      if (isOnline()) await refetch();
                    }}
                  />
                </Match>

                <Match when={activeTab() === 'documents'}>
                  <DocumentsTab
                    trip={loaded().trip}
                    documents={loaded().documents}
                    lodgings={loaded().lodgings}
                    transits={loaded().transits}
                    visits={
                      mergedOutbox()?.tripVisits ??
                      loaded().allVisits.filter((v) => v.trip === loaded().trip.id)
                    }
                    destinations={loaded().destinations}
                    fileToken={loaded().fileToken}
                    isOnline={isOnline()}
                    canEditTrip={canEdit()}
                    allEmergencyProfiles={loaded().allEmergencyProfiles}
                    emergencyAttachments={loaded().emergencyAttachments}
                    offlineEmergencyProfiles={loaded().offlineEmergencyProfiles}
                    emergencyFacilities={loaded().emergencyFacilities}
                    onOpenAiImport={
                      aiConfigured() && isOnline() && canEdit()
                        ? () => openAiImport('auto')
                        : undefined
                    }
                    onRefresh={async () => {
                      if (isOnline()) await refetch();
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
                    expenses={mergedOutbox()?.tripExpenses ?? loaded().allExpenses.filter((e) => e.trip === loaded().trip.id)}
                    allCategories={loaded().allBudgetCategories}
                    allExpenses={mergedOutbox()?.allExpenses ?? loaded().allExpenses}
                    visits={mergedOutbox()?.tripVisits ?? loaded().allVisits.filter((v) => v.trip === loaded().trip.id)}
                    allVisits={mergedOutbox()?.allVisits ?? loaded().allVisits}
                    lodgings={loaded().lodgings}
                    transits={loaded().transits}
                    destinations={loaded().destinations}
                    fileToken={loaded().fileToken}
                    pendingIds={mergedOutbox()?.pendingIds ?? new Set<string>()}
                    onRefresh={async () => {
                      if (isOnline()) await refetch();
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
              </Show>

              <DocumentIntakeModal
                open={intakeOpen()}
                fixedTrip={loaded().trip}
                defaultTypeHint={intakeHint()}
                existingLodgings={loaded().lodgings}
                existingTransits={loaded().transits}
                existingDocuments={loaded().documents}
                destinations={loaded().destinations}
                onClose={() => setIntakeOpen(false)}
                onChangeSetCreated={(changeSet, catalog) => {
                  setReviewDrawerState({ changeSet, catalog });
                }}
                onDocumentAttachedOnly={async () => {
                  if (isOnline()) await refetch();
                }}
              />

              <ChangeSetReviewDrawer
                changeSet={reviewDrawerState()?.changeSet ?? null}
                catalog={reviewDrawerState()?.catalog ?? loaded().snapshot}
                isOnline={isOnline()}
                onClose={() => setReviewDrawerState(null)}
                onApplied={async () => {
                  if (isOnline()) await refetch();
                }}
                onDiscarded={async () => {
                  if (isOnline()) await refetch();
                }}
              />
            </>
            );
          }}
        </Show>
      </section>
    );
  }
