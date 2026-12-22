import { A, useNavigate, useParams } from '@solidjs/router';
import { confirmDialog } from '@/lib/confirm-dialog';
import {
  AlertTriangle,
  ArrowLeft,
  BookmarkPlus,
  Calendar,
  CalendarClock,
  ChevronDown,
  ChevronRight,
  Compass,
  ExternalLink,
  Loader2,
  MapPin,
  Pencil,
  Plus,
  RefreshCw,
  Share2,
  Trash2,
  X,
} from 'lucide-solid';
import {
  For,
  Index,
  Show,
  createMemo,
  createResource,
  createSignal,
  onCleanup,
  onMount,
} from 'solid-js';
import { MarkdownContent } from '@/components/MarkdownContent';
import { TimeAgoBadge } from '@/components/TimeAgoBadge';
import { CoordinatePicker } from '@/components/maps/CoordinatePicker';
import { PhotoStrip } from '@/components/media/PhotoStrip';
import { DestinationSharingModal } from '@/components/places/DestinationSharingModal';
import {
  DISCOVERY_SOURCE_LABELS,
  PLACE_RADIUS_PRESETS_M,
  annotateDiscoveredPlaces,
  canEditDestination,
  canManageDestinationSharing,
  destinationHref,
  discoveredPlaceToDraft,
  findSavedPlacesNearby,
  formatCurrency,
  formatDiscoveryDistance,
  formatLeadTimeSummary,
  formatRadiusLabel,
  getDefaultPlaceRadiusMeters,
  isSharedDestination,
  milesToMeters,
  normalizePlaceTags,
  parseCoordinatePair,
  resolveDestinationRole,
  resolveEffectiveRadiusMeters,
  suggestAttributeKeys,
  suggestAttributeValues,
  type BookingLeadUnit,
  type DiscoveredPlace,
  type EstimatedCostUnit,
  type PlaceCategory,
  type PlaceStance,
} from '@/engine';
import { focusField } from '@/lib/focus';
import { listOfflinePlacesData } from '@/lib/offline-packs';
import { fetchDiscoverNearby } from '@/lib/pb-discovery';
import { activeHouseholdId, myHouseholdIds } from '@/lib/pb-households';
import { getProtectedFileToken, listTripPhotos } from '@/lib/pb-journal';
import {
  createDestination,
  createVisit,
  deleteDestination,
  listDestinations,
  listVisits,
  subscribeToPlaces,
  updateDestination,
} from '@/lib/pb-places';
import { listTrips } from '@/lib/pb-trips';
import { currentUser } from '@/lib/pocketbase';
import {
  createFormDirtyTracker,
  guardNavigation,
  registerUnsavedForm,
} from '@/lib/unsaved-guard';

const CATEGORIES: PlaceCategory[] = [
  'area',
  'activity',
  'restaurant',
  'lodging',
  'park',
  'shop',
  'tip',
  'other',
];

async function fetchDestinationDetailData() {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    const offline = await listOfflinePlacesData();
    return { ...offline, fileToken: '' };
  }
  try {
    const [destinations, visits, trips, photos, fileToken] = await Promise.all([
      listDestinations(),
      listVisits(),
      listTrips(),
      listTripPhotos().catch(() => []),
      getProtectedFileToken().catch(() => ''),
    ]);
    return { destinations, visits, trips, photos, fileToken };
  } catch (err) {
    const offline = await listOfflinePlacesData().catch(() => null);
    if (offline && offline.destinations.length > 0) {
      return { ...offline, fileToken: '' };
    }
    throw err;
  }
}

export function DestinationDetailPage() {
  const params = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [data, { refetch }] = createResource(fetchDestinationDetailData);

  const [showSharingModal, setShowSharingModal] = createSignal(false);
  const [editing, setEditing] = createSignal(false);
  const [name, setName] = createSignal('');
  const [category, setCategory] = createSignal<PlaceCategory>('activity');
  const [stance, setStance] = createSignal<PlaceStance>('recommended');
  const [tagsText, setTagsText] = createSignal('');
  const [recommendedBy, setRecommendedBy] = createSignal('');
  const [address, setAddress] = createSignal('');
  const [url, setUrl] = createSignal('');
  const [coordsText, setCoordsText] = createSignal('');
  const [radiusM, setRadiusM] = createSignal<number | null>(null);
  const [estCost, setEstCost] = createSignal('');
  const [estCurrency, setEstCurrency] = createSignal('USD');
  const [estUnit, setEstUnit] = createSignal<EstimatedCostUnit | ''>('');
  const [requiresRes, setRequiresRes] = createSignal(false);
  const [leadVal, setLeadVal] = createSignal('');
  const [leadUnit, setLeadUnit] = createSignal<BookingLeadUnit>('days');
  const [openTime, setOpenTime] = createSignal('');
  const [bookingUrl, setBookingUrl] = createSignal('');
  const [bookingNotes, setBookingNotes] = createSignal('');
  const [attrRows, setAttrRows] = createSignal<Array<{ key: string; value: string }>>([]);
  const [notes, setNotes] = createSignal('');
  const [error, setError] = createSignal<string | null>(null);
  const [busy, setBusy] = createSignal(false);
  let nameInput: HTMLInputElement | undefined;

  onMount(() => {
    const unsub = subscribeToPlaces(() => void refetch());
    onCleanup(unsub);
  });

  const place = createMemo(
    () => (data()?.destinations ?? []).find((d) => d.id === params.id) ?? null,
  );

  const role = createMemo(() => {
    const p = place();
    if (!p) return null;
    return resolveDestinationRole(p, currentUser()?.id, myHouseholdIds());
  });
  const canEdit = () => canEditDestination(role());
  const canShare = () => canManageDestinationSharing(role());

  const placeVisits = createMemo(() => {
    const id = params.id;
    return (data()?.visits ?? [])
      .filter((v) => v.destination === id)
      .sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''));
  });

  const tripsById = createMemo(() => new Map((data()?.trips ?? []).map((t) => [t.id, t])));

  const attrKeySuggestions = createMemo(() =>
    suggestAttributeKeys(data()?.destinations ?? [], category()),
  );

  const dirty = createFormDirtyTracker(() => ({
    name: name(),
    category: category(),
    stance: stance(),
    tags: tagsText(),
    recommendedBy: recommendedBy(),
    address: address(),
    url: url(),
    coords: coordsText(),
    radiusM: radiusM(),
    estCost: estCost(),
    estCurrency: estCurrency(),
    estUnit: estUnit(),
    requiresRes: requiresRes(),
    leadVal: leadVal(),
    leadUnit: leadUnit(),
    openTime: openTime(),
    bookingUrl: bookingUrl(),
    bookingNotes: bookingNotes(),
    attrs: attrRows(),
    notes: notes(),
  }));

  const closeEdit = () => {
    setEditing(false);
    dirty.clearBaseline();
  };

  const openEdit = () => {
    const p = place();
    if (!p) return;
    guardNavigation(() => {
      setName(p.name);
      setCategory(p.category);
      setStance(p.stance);
      setTagsText((p.tags ?? []).join(', '));
      setRecommendedBy(p.recommended_by);
      setAddress(p.address);
      setUrl(p.url);
      setCoordsText(
        p.latitude !== null && p.longitude !== null
          ? `${p.latitude.toFixed(5)}, ${p.longitude.toFixed(5)}`
          : '',
      );
      setRadiusM(p.radius_m ?? null);
      setEstCost(p.estimated_cost !== null && p.estimated_cost > 0 ? String(p.estimated_cost) : '');
      setEstCurrency(p.estimated_cost_currency || 'USD');
      setEstUnit(p.estimated_cost_unit ?? '');
      setRequiresRes(Boolean(p.requires_reservation));
      setLeadVal(p.booking_lead_value ? String(p.booking_lead_value) : '');
      setLeadUnit(p.booking_lead_unit ?? 'days');
      setOpenTime(p.booking_open_time ?? '');
      setBookingUrl(p.booking_url ?? '');
      setBookingNotes(p.booking_notes ?? '');
      setAttrRows(Object.entries(p.attributes ?? {}).map(([key, value]) => ({ key, value })));
      setNotes(p.notes);
      setError(null);
      setEditing(true);
      dirty.captureBaseline();
      focusField(nameInput);
    });
  };

  const saveEdit = async (): Promise<boolean> => {
    const p = place();
    if (!p) return false;
    setError(null);
    if (!name().trim()) {
      setError('Place name is required.');
      return false;
    }

    let latitude: number | null = null;
    let longitude: number | null = null;
    const rawCoords = coordsText().trim();
    if (rawCoords) {
      const parsed = parseCoordinatePair(rawCoords);
      if (!parsed) {
        setError('Invalid coordinates. Enter "lat, lng" or pick on the map.');
        return false;
      }
      latitude = parsed.latitude;
      longitude = parsed.longitude;
    }

    const parsedCost = estCost().trim() === '' ? null : Number(estCost());
    const validCost =
      parsedCost !== null && Number.isFinite(parsedCost) && parsedCost > 0 ? parsedCost : null;

    const parsedLead = leadVal().trim() === '' ? null : Math.trunc(Number(leadVal()));
    const validLead =
      parsedLead !== null && Number.isFinite(parsedLead) && parsedLead > 0 ? parsedLead : null;

    const attributes: Record<string, string> = {};
    for (const row of attrRows()) {
      const k = row.key.trim();
      const v = row.value.trim();
      if (k && v) attributes[k] = v;
    }

    setBusy(true);
    try {
      await updateDestination({
        ...p,
        name: name().trim(),
        category: category(),
        stance: stance(),
        tags: normalizePlaceTags(tagsText()),
        recommended_by: recommendedBy().trim(),
        address: address().trim(),
        url: url().trim(),
        latitude,
        longitude,
        radius_m: latitude !== null && longitude !== null ? radiusM() : null,
        estimated_cost: validCost,
        estimated_cost_currency: estCurrency().trim().toUpperCase() || 'USD',
        estimated_cost_unit: validCost ? (estUnit() || null) : null,
        attributes,
        notes: notes().trim(),
        requires_reservation: requiresRes(),
        booking_lead_value: validLead,
        booking_lead_unit: validLead ? leadUnit() : null,
        booking_open_time: openTime().trim() || null,
        booking_url: bookingUrl().trim(),
        booking_notes: bookingNotes().trim(),
      });
      closeEdit();
      await refetch();
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save place.');
      return false;
    } finally {
      setBusy(false);
    }
  };

  registerUnsavedForm({
    label: () => 'Edit Place',
    isDirty: () => editing() && dirty.isDirty(),
    save: saveEdit,
    discard: closeEdit,
  });

  const handleDelete = async () => {
    const p = place();
    if (!p) return;
    if (
      !(await confirmDialog({
        title: 'Delete Place',
        message: `Delete "${p.name}"? This cannot be undone.`,
        confirmLabel: 'Delete',
      }))
    ) {
      return;
    }
    setError(null);
    setBusy(true);
    try {
      await deleteDestination(p.id, placeVisits().length);
      navigate('/destinations');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete place.');
    } finally {
      setBusy(false);
    }
  };

  const parsedFormCoords = () => parseCoordinatePair(coordsText());
  void parsedFormCoords;

  // Contextual Nearby Places state
  const [nearbyOpen, setNearbyOpen] = createSignal(false);
  const [nearbyExternal, setNearbyExternal] = createSignal<DiscoveredPlace[]>([]);
  const [nearbyLoading, setNearbyLoading] = createSignal(false);
  const [nearbyLoadedForId, setNearbyLoadedForId] = createSignal<string | null>(null);
  const [nearbyWarning, setNearbyWarning] = createSignal<string | null>(null);
  const [savingNearbyId, setSavingNearbyId] = createSignal<string | null>(null);

  // Add this Place to an Idea / Planning Trip
  const [selectedTripId, setSelectedTripId] = createSignal('');
  const [addingToTrip, setAddingToTrip] = createSignal(false);
  const [addedTripNotice, setAddedTripNotice] = createSignal<string | null>(null);

  const plannableTrips = createMemo(() => {
    const trips = data()?.trips ?? [];
    return trips
      .filter((t) => t.status === 'idea' || t.status === 'planning')
      .sort((a, b) => {
        if (a.status !== b.status) return a.status === 'planning' ? -1 : 1;
        return (a.start ?? '9999-99-99').localeCompare(b.start ?? '9999-99-99');
      });
  });

  const linkedTripIds = createMemo(() => new Set(placeVisits().map((v) => v.trip)));

  const handleAddToTrip = async () => {
    const p = place();
    const tripId = selectedTripId();
    if (!p || !tripId) return;
    setError(null);
    setAddedTripNotice(null);
    setAddingToTrip(true);
    try {
      const existingOnTrip = (data()?.visits ?? []).filter((v) => v.trip === tripId);
      await createVisit({
        trip: tripId,
        destination: p.id,
        status: 'planned',
        date: null,
        time: null,
        sort_order: existingOnTrip.length + 1,
        verdict: null,
        notes: '',
      });
      const targetTrip = plannableTrips().find((t) => t.id === tripId);
      setSelectedTripId('');
      setAddedTripNotice(targetTrip ? `Added to "${targetTrip.name}"` : 'Added to trip');
      await refetch();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add place to trip.');
    } finally {
      setAddingToTrip(false);
    }
  };

  const savedNearby = createMemo(() => {
    const p = place();
    const d = data();
    if (!p || !d || p.latitude === null || p.longitude === null) return [];
    return findSavedPlacesNearby(
      { latitude: p.latitude, longitude: p.longitude },
      d.destinations,
      d.visits,
      {
        radiusM: milesToMeters(15),
        excludeDestinationIds: new Set([p.id]),
        limit: 8,
      },
    );
  });

  const annotatedNearbyExternal = createMemo(() => {
    const d = data();
    if (!d) return [];
    return annotateDiscoveredPlaces(nearbyExternal(), d.destinations, d.visits).slice(0, 8);
  });

  const loadExternalNearby = async () => {
    const p = place();
    if (!p || p.latitude === null || p.longitude === null) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setNearbyWarning('Offline — showing your saved places nearby only.');
      return;
    }
    setNearbyLoading(true);
    setNearbyWarning(null);
    try {
      const res = await fetchDiscoverNearby({
        lat: p.latitude,
        lng: p.longitude,
        radiusM: milesToMeters(15),
        lens: 'all',
      });
      setNearbyExternal(res.items);
      setNearbyLoadedForId(p.id);
      if (res.warnings.length > 0) setNearbyWarning(res.warnings.join(' '));
    } catch (err) {
      setNearbyWarning(err instanceof Error ? err.message : 'Unable to fetch nearby places.');
    } finally {
      setNearbyLoading(false);
    }
  };

  const handleSaveNearbyCandidate = async (candidate: DiscoveredPlace) => {
    setSavingNearbyId(candidate.externalId);
    try {
      const draft = discoveredPlaceToDraft(candidate);
      await createDestination({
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
      await refetch();
    } finally {
      setSavingNearbyId(null);
    }
  };

  return (
    <section>
      <div style={{ 'margin-bottom': '12px' }}>
        <A href="/destinations" class="back-link">
          <ArrowLeft size={16} />
          All Places
        </A>
      </div>

      <Show when={data.loading && !data()}>
        <div class="card empty-state">Loading place…</div>
      </Show>

      <Show when={data() && !place()}>
        <div class="card empty-state">Place not found.</div>
      </Show>

      <Show when={place()}>
        {(p) => {
          const effRadius = () => resolveEffectiveRadiusMeters(p());
          const shared = () => isSharedDestination(p(), activeHouseholdId());
          return (
            <>
              <header class="page-header">
                <div>
                  <div class="list-row-title-line">
                    <Show when={p().stance === 'avoid'}>
                      <AlertTriangle size={20} style={{ color: 'var(--danger)' }} />
                    </Show>
                    <h1 class="page-title">{p().name}</h1>
                    <span class="pill">{p().category}</span>
                    <Show when={p().stance !== 'recommended'}>
                      <span class="pill" classList={{ 'pill-danger': p().stance === 'avoid' }}>
                        {p().stance}
                      </span>
                    </Show>
                    <Show when={shared()}>
                      <span class="pill">Shared</span>
                    </Show>
                  </div>
                  <Show when={(p().tags ?? []).length > 0}>
                    <div class="chip-list" style={{ 'margin-top': '6px' }}>
                      <For each={p().tags ?? []}>{(t) => <span class="pill">{t}</span>}</For>
                    </div>
                  </Show>
                </div>

                <div class="header-actions">
                  <Show when={canShare()}>
                    <button
                      type="button"
                      class="btn btn-sm"
                      onClick={() => setShowSharingModal(true)}
                    >
                      <Share2 size={15} />
                      Share
                    </button>
                  </Show>
                  <button
                    type="button"
                    class="btn btn-sm"
                    disabled={data.loading}
                    onClick={() => void refetch()}
                  >
                    <RefreshCw size={15} />
                    Refresh
                  </button>
                  <Show when={canEdit()}>
                    <button
                      type="button"
                      class="btn btn-sm"
                      onClick={() => (editing() ? guardNavigation(closeEdit) : openEdit())}
                    >
                      <Pencil size={15} />
                      {editing() ? 'Close' : 'Edit'}
                    </button>
                  </Show>
                </div>
              </header>

              <Show when={showSharingModal() && canShare()}>
                <DestinationSharingModal
                  destination={p()}
                  onClose={() => setShowSharingModal(false)}
                  onSaved={async () => {
                    await refetch();
                  }}
                />
              </Show>

              <Show when={error()}>
                {(msg) => (
                  <div class="form-error" role="alert" style={{ 'margin-bottom': '16px' }}>
                    {msg()}
                  </div>
                )}
              </Show>

              <Show when={editing()}>
                <form
                  class="card editor-card"
                  style={{ 'margin-bottom': '18px' }}
                  onSubmit={(e) => {
                    e.preventDefault();
                    void saveEdit();
                  }}
                >
                  <h3 class="card-title">Edit Place</h3>
                  <div class="editor-grid">
                    <div class="field">
                      <label for="edit-place-name">Name</label>
                      <input
                        ref={(el) => {
                          nameInput = el;
                          focusField(el);
                        }}
                        id="edit-place-name"
                        type="text"
                        required
                        value={name()}
                        onInput={(e) => setName(e.currentTarget.value)}
                      />
                    </div>
                    <div class="field">
                      <label for="edit-place-cat">Category</label>
                      <select
                        id="edit-place-cat"
                        class="select-input"
                        value={category()}
                        onChange={(e) => setCategory(e.currentTarget.value as PlaceCategory)}
                      >
                        <For each={CATEGORIES}>
                          {(cat) => (
                            <option value={cat} selected={category() === cat}>
                              {cat}
                            </option>
                          )}
                        </For>
                      </select>
                    </div>
                    <div class="field">
                      <label for="edit-place-stance">Stance</label>
                      <select
                        id="edit-place-stance"
                        class="select-input"
                        value={stance()}
                        onChange={(e) => setStance(e.currentTarget.value as PlaceStance)}
                      >
                        <option value="recommended" selected={stance() === 'recommended'}>
                          Recommended
                        </option>
                        <option value="neutral" selected={stance() === 'neutral'}>
                          Neutral
                        </option>
                        <option value="avoid" selected={stance() === 'avoid'}>
                          Avoid / Warning
                        </option>
                      </select>
                    </div>
                  </div>

                  <div class="editor-grid">
                    <div class="field">
                      <label for="edit-place-tags">Tags (comma-separated)</label>
                      <input
                        id="edit-place-tags"
                        type="text"
                        placeholder="e.g. Florida Keys, Islamorada"
                        value={tagsText()}
                        onInput={(e) => setTagsText(e.currentTarget.value)}
                      />
                    </div>
                    <div class="field">
                      <label for="edit-place-rec">Recommended by</label>
                      <input
                        id="edit-place-rec"
                        type="text"
                        value={recommendedBy()}
                        onInput={(e) => setRecommendedBy(e.currentTarget.value)}
                      />
                    </div>
                  </div>

                  <div class="editor-grid">
                    <div class="field">
                      <label for="edit-place-addr">Address</label>
                      <input
                        id="edit-place-addr"
                        type="text"
                        value={address()}
                        onInput={(e) => setAddress(e.currentTarget.value)}
                      />
                    </div>
                    <div class="field">
                      <label for="edit-place-url">URL</label>
                      <input
                        id="edit-place-url"
                        type="url"
                        value={url()}
                        onInput={(e) => setUrl(e.currentTarget.value)}
                      />
                    </div>
                  </div>

                  <div class="editor-grid">
                    <div class="field">
                      <label for="edit-place-cost">Estimated Cost</label>
                      <input
                        id="edit-place-cost"
                        type="number"
                        step="0.01"
                        min="0"
                        value={estCost()}
                        onInput={(e) => setEstCost(e.currentTarget.value)}
                      />
                    </div>
                    <div class="field">
                      <label for="edit-place-cur">Currency</label>
                      <input
                        id="edit-place-cur"
                        type="text"
                        maxLength={6}
                        value={estCurrency()}
                        onInput={(e) => setEstCurrency(e.currentTarget.value)}
                      />
                    </div>
                    <div class="field">
                      <label for="edit-place-unit">Cost Unit</label>
                      <select
                        id="edit-place-unit"
                        class="select-input"
                        value={estUnit()}
                        onChange={(e) => setEstUnit(e.currentTarget.value as EstimatedCostUnit | '')}
                      >
                        <option value="" selected={estUnit() === ''}>
                          Total
                        </option>
                        <option value="total" selected={estUnit() === 'total'}>
                          Total
                        </option>
                        <option value="per_person" selected={estUnit() === 'per_person'}>
                          Per person
                        </option>
                        <option value="per_night" selected={estUnit() === 'per_night'}>
                          Per night
                        </option>
                      </select>
                    </div>
                  </div>

                  <CoordinatePicker
                    id="edit-place-coords"
                    label="Coordinates (paste lat, lng or click map)"
                    coordsText={coordsText()}
                    onChangeText={setCoordsText}
                    enableRadius
                    radiusMeters={radiusM()}
                    defaultRadiusMeters={getDefaultPlaceRadiusMeters(category())}
                    radiusPresets={PLACE_RADIUS_PRESETS_M}
                    onChangeRadius={setRadiusM}
                  />

                  <div class="booking-window-section">
                    <div class="booking-window-header">
                      <label class="checkbox-label">
                        <input
                          type="checkbox"
                          checked={requiresRes()}
                          onChange={(e) => setRequiresRes(e.currentTarget.checked)}
                        />
                        <span>Requires Advance Reservation (default for trips)</span>
                      </label>
                    </div>
                    <Show when={requiresRes()}>
                      <div class="editor-grid" style={{ 'margin-top': '10px' }}>
                        <div class="field">
                          <label>Lead Time</label>
                          <div class="inline-form">
                            <input
                              type="number"
                              min="1"
                              max="3650"
                              class="text-input compact-input"
                              placeholder="e.g. 6"
                              value={leadVal()}
                              onInput={(e) => setLeadVal(e.currentTarget.value)}
                            />
                            <select
                              class="select-input compact-select"
                              value={leadUnit()}
                              onChange={(e) => setLeadUnit(e.currentTarget.value as BookingLeadUnit)}
                            >
                              <option value="days" selected={leadUnit() === 'days'}>
                                days prior
                              </option>
                              <option value="months" selected={leadUnit() === 'months'}>
                                months prior
                              </option>
                            </select>
                          </div>
                        </div>
                        <div class="field">
                          <label>Opening Time</label>
                          <input
                            type="time"
                            value={openTime()}
                            onInput={(e) => setOpenTime(e.currentTarget.value)}
                          />
                        </div>
                        <div class="field">
                          <label>Booking URL</label>
                          <input
                            type="url"
                            value={bookingUrl()}
                            onInput={(e) => setBookingUrl(e.currentTarget.value)}
                          />
                        </div>
                      </div>
                      <div class="field" style={{ 'margin-top': '8px' }}>
                        <label>Booking Notes</label>
                        <input
                          type="text"
                          value={bookingNotes()}
                          onInput={(e) => setBookingNotes(e.currentTarget.value)}
                        />
                      </div>
                    </Show>
                  </div>

                  <div class="editor-section">
                    <div class="toolbar">
                      <span class="section-label" style={{ margin: 0 }}>
                        Attributes (key / value traits)
                      </span>
                      <button
                        type="button"
                        class="btn btn-sm"
                        onClick={() => setAttrRows((prev) => [...prev, { key: '', value: '' }])}
                      >
                        <Plus size={13} />
                        Add Attribute
                      </button>
                    </div>
                    <datalist id="place-attr-keys">
                      <For each={attrKeySuggestions()}>{(k) => <option value={k} />}</For>
                    </datalist>
                    <div class="list-stack">
                      <Index each={attrRows()}>
                        {(row, idx) => (
                          <div class="inline-form">
                            <input
                              type="text"
                              class="text-input"
                              list="place-attr-keys"
                              placeholder="Key (e.g. Hammocks)"
                              value={row().key}
                              onInput={(e) =>
                                setAttrRows((prev) =>
                                  prev.map((r, i) =>
                                    i === idx ? { ...r, key: e.currentTarget.value } : r,
                                  ),
                                )
                              }
                            />
                            <input
                              type="text"
                              class="text-input"
                              list={`place-attr-vals-${idx}`}
                              placeholder="Value (e.g. Yes)"
                              value={row().value}
                              onInput={(e) =>
                                setAttrRows((prev) =>
                                  prev.map((r, i) =>
                                    i === idx ? { ...r, value: e.currentTarget.value } : r,
                                  ),
                                )
                              }
                            />
                            <datalist id={`place-attr-vals-${idx}`}>
                              <For
                                each={suggestAttributeValues(row().key, [], data()?.destinations ?? [])}
                              >
                                {(v) => <option value={v} />}
                              </For>
                            </datalist>
                            <button
                              type="button"
                              class="icon-btn"
                              aria-label="Remove attribute"
                              onClick={() =>
                                setAttrRows((prev) => prev.filter((_, i) => i !== idx))
                              }
                            >
                              <X size={14} />
                            </button>
                          </div>
                        )}
                      </Index>
                    </div>
                  </div>

                  <div class="field">
                    <label for="edit-place-notes">Notes (Markdown)</label>
                    <textarea
                      id="edit-place-notes"
                      class="textarea-input"
                      rows={6}
                      value={notes()}
                      onInput={(e) => setNotes(e.currentTarget.value)}
                    />
                  </div>

                  <div class="editor-actions" style={{ 'justify-content': 'space-between' }}>
                    <button
                      type="button"
                      class="btn btn-sm btn-danger"
                      disabled={busy()}
                      onClick={() => void handleDelete()}
                    >
                      <Trash2 size={14} />
                      Delete Place
                    </button>
                    <div style={{ display: 'flex', gap: '8px' }}>
                      <button
                        type="button"
                        class="btn btn-sm"
                        onClick={() => guardNavigation(closeEdit)}
                      >
                        Cancel
                      </button>
                      <button type="submit" class="btn btn-primary btn-sm" disabled={busy()}>
                        Save Changes
                      </button>
                    </div>
                  </div>
                </form>
              </Show>

              <div class="card editor-card" style={{ 'margin-bottom': '18px' }}>
                <div class="chip-list">
                  <Show when={p().recommended_by}>
                    <span class="pill">By {p().recommended_by}</span>
                  </Show>
                  <Show when={p().estimated_cost && p().estimated_cost! > 0}>
                    <span class="pill">
                      ~{formatCurrency(p().estimated_cost!, p().estimated_cost_currency || 'USD')}
                      {p().estimated_cost_unit === 'per_person'
                        ? '/person'
                        : p().estimated_cost_unit === 'per_night'
                          ? '/night'
                          : ''}
                    </span>
                  </Show>
                  <Show when={p().requires_reservation}>
                    <span class="pill pill-warm">
                      <CalendarClock size={12} style={{ 'margin-right': '4px' }} />
                      {formatLeadTimeSummary(
                        p().booking_lead_value,
                        p().booking_lead_unit,
                        p().booking_open_time,
                      ) ?? 'Reservation required'}
                    </span>
                  </Show>
                  <Show when={p().latitude !== null && p().longitude !== null}>
                    <span class="pill">
                      <MapPin size={12} style={{ 'margin-right': '4px' }} />
                      {p().latitude!.toFixed(4)}, {p().longitude!.toFixed(4)} (zone{' '}
                      {formatRadiusLabel(effRadius().radiusM)})
                    </span>
                  </Show>
                  <Show when={p().address}>
                    <span class="pill">{p().address}</span>
                  </Show>
                  <Show when={p().url}>
                    <a
                      href={p().url}
                      target="_blank"
                      rel="noopener noreferrer"
                      class="pill pill-link"
                    >
                      Website <ExternalLink size={11} style={{ 'margin-left': '3px' }} />
                    </a>
                  </Show>
                </div>

                <Show when={Object.keys(p().attributes ?? {}).length > 0}>
                  <div class="chip-list" style={{ 'margin-top': '10px' }}>
                    <For each={Object.entries(p().attributes ?? {})}>
                      {([k, v]) => (
                        <span class="pill">
                          <strong>{k}:</strong> {v}
                        </span>
                      )}
                    </For>
                  </div>
                </Show>

                <Show when={p().notes.trim()}>
                  <div style={{ 'margin-top': '12px' }}>
                    <MarkdownContent content={p().notes} />
                  </div>
                </Show>
              </div>

              <div class="card editor-card">
                <div class="toolbar" style={{ 'margin-bottom': '10px' }}>
                  <h3 class="card-title" style={{ margin: 0 }}>
                    Visit History ({placeVisits().length})
                  </h3>
                  <Show when={plannableTrips().length > 0}>
                    <div class="inline-form" style={{ gap: '6px' }}>
                      <select
                        class="select-input compact-select"
                        aria-label="Add this place to an idea or planning trip"
                        value={selectedTripId()}
                        onChange={(e) => {
                          setSelectedTripId(e.currentTarget.value);
                          setAddedTripNotice(null);
                        }}
                      >
                        <option value="" selected={selectedTripId() === ''}>
                          Add to trip…
                        </option>
                        <For each={plannableTrips()}>
                          {(t) => (
                            <option value={t.id} selected={t.id === selectedTripId()}>
                              {t.name} ({t.status}
                              {linkedTripIds().has(t.id) ? ' · already added' : ''})
                            </option>
                          )}
                        </For>
                      </select>
                      <button
                        type="button"
                        class="btn btn-sm btn-primary"
                        disabled={!selectedTripId() || addingToTrip()}
                        onClick={() => void handleAddToTrip()}
                      >
                        <Plus size={13} aria-hidden="true" />
                        {addingToTrip() ? 'Adding…' : 'Add to Trip'}
                      </button>
                    </div>
                  </Show>
                </div>
                <Show when={addedTripNotice()}>
                  {(msg) => (
                    <div class="pill pill-accent" style={{ 'margin-bottom': '10px', width: 'fit-content' }}>
                      {msg()}
                    </div>
                  )}
                </Show>
                <Show
                  when={placeVisits().length > 0}
                  fallback={
                    <p class="card-body">
                      No visits logged yet. Pick an idea or planning trip above to add this place,
                      or add it from a Trip&apos;s <strong>Places &amp; Visits</strong> tab.
                    </p>
                  }
                >
                  <div class="list-stack">
                    <For each={placeVisits()}>
                      {(v) => {
                        const trip = () => tripsById().get(v.trip);
                        const visitPhotos = () =>
                          (data()?.photos ?? []).filter((ph) => ph.visit === v.id);
                        return (
                          <div class="visit-row">
                            <div class="visit-row-header">
                              <div class="list-row-title-line">
                                <Show
                                  when={trip()}
                                  fallback={<span class="list-row-title">Trip</span>}
                                >
                                  {(t) => (
                                    <A
                                      href={`/trips/${t().id}?tab=itinerary&section=places`}
                                      class="list-row-title inline-place-link"
                                    >
                                      {t().name}
                                    </A>
                                  )}
                                </Show>
                                <span class="pill">{v.status}</span>
                                <Show when={v.verdict}>
                                  <span class="pill pill-accent">{v.verdict}</span>
                                </Show>
                                <Show when={v.date}>
                                  <span class="pill pill-warm">
                                    <Calendar size={11} style={{ 'margin-right': '3px' }} />
                                    {v.date}
                                    {v.time ? ` · ${v.time}` : ''}
                                  </span>
                                  <TimeAgoBadge date={v.date} />
                                </Show>
                                <Show when={v.latitude != null && v.longitude != null}>
                                  <span class="pill" title="Visit-specific pin override">
                                    <MapPin size={11} style={{ 'margin-right': '3px' }} />
                                    {v.latitude!.toFixed(4)}, {v.longitude!.toFixed(4)}
                                  </span>
                                </Show>
                              </div>
                            </div>
                            <Show when={v.notes.trim()}>
                              <MarkdownContent content={v.notes} class="visit-row-notes" />
                            </Show>
                            <Show when={visitPhotos().length > 0}>
                              <PhotoStrip
                                photos={visitPhotos()}
                                fileToken={data()?.fileToken ?? ''}
                              />
                            </Show>
                          </div>
                        );
                      }}
                    </For>
                  </div>
                </Show>
              </div>

              <Show when={p().latitude !== null && p().longitude !== null}>
                <div class="card editor-card" style={{ 'margin-top': '16px' }}>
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
                      Nearby Places (within 15 mi)
                      <Show when={savedNearby().length > 0}>
                        <span class="pill" style={{ 'margin-left': '6px' }}>
                          {savedNearby().length} saved
                        </span>
                      </Show>
                    </button>
                    <A
                      href={`/destinations?view=discover&lat=${p().latitude}&lng=${p().longitude}`}
                      class="btn btn-sm"
                    >
                      <Compass size={13} aria-hidden="true" />
                      Explore on Discover Map →
                    </A>
                  </div>

                  <Show when={nearbyOpen()}>
                    <div style={{ 'margin-top': '12px', display: 'flex', 'flex-direction': 'column', gap: '14px' }}>
                      <div>
                        <div class="section-label">Your Saved Places Nearby</div>
                        <Show
                          when={savedNearby().length > 0}
                          fallback={
                            <p class="field-hint" style={{ margin: '4px 0 0' }}>
                              No other saved places within 15 miles yet.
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
                                  </div>
                                </div>
                              )}
                            </For>
                          </div>
                        </Show>
                      </div>

                      <div>
                        <div class="toolbar">
                          <div class="section-label" style={{ margin: 0 }}>
                            Discover New Nearby (Wikipedia &amp; OpenStreetMap)
                          </div>
                          <button
                            type="button"
                            class="btn btn-sm"
                            disabled={nearbyLoading()}
                            onClick={() => void loadExternalNearby()}
                          >
                            <Show
                              when={!nearbyLoading()}
                              fallback={<Loader2 size={13} class="spin" aria-hidden="true" />}
                            >
                              <RefreshCw size={13} aria-hidden="true" />
                            </Show>
                            {nearbyLoadedForId() === p().id ? 'Refresh' : 'Find Nearby'}
                          </button>
                        </div>

                        <Show when={nearbyWarning()}>
                          {(msg) => <p class="field-hint" style={{ margin: '6px 0 0' }}>{msg()}</p>}
                        </Show>

                        <Show when={annotatedNearbyExternal().length > 0}>
                          <div class="list-stack" style={{ 'margin-top': '8px' }}>
                            <For each={annotatedNearbyExternal()}>
                              {(item) => (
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
                                          <span class="pill pill-accent">Already Saved</span>
                                        </Show>
                                      </div>
                                      <Show when={item.place.summary}>
                                        <div class="list-row-sub">{item.place.summary}</div>
                                      </Show>
                                    </div>
                                    <Show when={!item.existingDestination}>
                                      <button
                                        type="button"
                                        class="btn btn-sm btn-primary"
                                        disabled={savingNearbyId() === item.place.externalId}
                                        onClick={() => void handleSaveNearbyCandidate(item.place)}
                                      >
                                        <BookmarkPlus size={13} />
                                        {savingNearbyId() === item.place.externalId
                                          ? 'Saving…'
                                          : 'Save'}
                                      </button>
                                    </Show>
                                  </div>
                                </div>
                              )}
                            </For>
                          </div>
                        </Show>
                      </div>
                    </div>
                  </Show>
                </div>
              </Show>
            </>
          );
        }}
      </Show>
    </section>
  );
}
