import { A, useNavigate, useParams, useSearchParams } from '@solidjs/router';
import { confirmDialog } from '@/lib/confirm-dialog';
import {
  AlertTriangle,
  ArrowLeft,
  Calendar,
  CalendarClock,
  ExternalLink,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Share2,
  Trash2,
  X,
} from 'lucide-solid';
import {
  For,
  Index,
  Show,
  createEffect,
  createMemo,
  createResource,
  createSignal,
  onCleanup,
  onMount,
} from 'solid-js';
import { MarkdownContent } from '@/components/MarkdownContent';
import { TimeAgoBadge } from '@/components/TimeAgoBadge';
import { CoordinatePicker } from '@/components/maps/CoordinatePicker';
import { DestinationSpotsMap } from '@/components/maps/DestinationSpotsMap';
import { PhotoStrip } from '@/components/media/PhotoStrip';
import { DestinationSharingModal } from '@/components/places/DestinationSharingModal';
import {
  buildDestinationSpotPins,
  canEditDestination,
  canManageDestinationSharing,
  DEFAULT_DESTINATION_RADIUS_M,
  DESTINATION_RADIUS_PRESETS_M,
  formatLeadTimeSummary,
  formatRadiusLabel,
  formatRelativeDate,
  getDefaultSpotRadiusMeters,
  isSharedDestination,
  parseCoordinatePair,
  resolveDestinationRole,
  SPOT_RADIUS_PRESETS_M,
  suggestAttributeKeys,
  suggestAttributeValues,
  type BookingLeadUnit,
  type EstimatedCostUnit,
  type Spot,
  type SpotCategory,
  type SpotStance,
} from '@/engine';
import { activeHouseholdId, myHouseholdIds } from '@/lib/pb-households';
import { currentUser } from '@/lib/pocketbase';
import { focusField } from '@/lib/focus';
import { listOfflinePlacesData } from '@/lib/offline-packs';
import { getProtectedFileToken, listTripPhotos } from '@/lib/pb-journal';
import {
  createSpot,
  deleteDestination,
  deleteSpot,
  listDestinations,
  listSpots,
  listVisits,
  subscribeToPlaces,
  updateDestination,
  updateSpot,
} from '@/lib/pb-places';
import { listTrips } from '@/lib/pb-trips';
import {
  createFormDirtyTracker,
  guardNavigation,
  registerUnsavedForm,
} from '@/lib/unsaved-guard';

const CATEGORIES: SpotCategory[] = [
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
    const [destinations, spots, visits, trips, photos, fileToken] = await Promise.all([
      listDestinations(),
      listSpots(),
      listVisits(),
      listTrips(),
      listTripPhotos().catch(() => []),
      getProtectedFileToken().catch(() => ''),
    ]);
    return { destinations, spots, visits, trips, photos, fileToken };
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
  const [searchParams, setSearchParams] = useSearchParams();
  const [data, { refetch }] = createResource(fetchDestinationDetailData);

  const [highlightedSpotId, setHighlightedSpotId] = createSignal<string | null>(null);
  const [showSharingModal, setShowSharingModal] = createSignal(false);

  // Edit Destination form
  const [editingDest, setEditingDest] = createSignal(false);
  const [destName, setDestName] = createSignal('');
  const [destCoordsText, setDestCoordsText] = createSignal('');
  const [destRadiusM, setDestRadiusM] = createSignal<number | null>(null);
  const [destNotes, setDestNotes] = createSignal('');
  let destNameInput: HTMLInputElement | undefined;

  // Spot filters
  const [spotSearch, setSpotSearch] = createSignal('');
  const [categoryFilter, setCategoryFilter] = createSignal<'all' | SpotCategory>('all');
  const [stanceFilter, setStanceFilter] = createSignal<'all' | SpotStance>('all');
  const [attrKeyFilter, setAttrKeyFilter] = createSignal('');
  const [attrValFilter, setAttrValFilter] = createSignal('');

  // Spot form
  const [showSpotForm, setShowSpotForm] = createSignal(false);
  const [editingSpotId, setEditingSpotId] = createSignal<string | null>(null);
  const [spotName, setSpotName] = createSignal('');
  const [spotCategory, setSpotCategory] = createSignal<SpotCategory>('activity');
  const [spotStance, setSpotStance] = createSignal<SpotStance>('recommended');
  const [spotRecBy, setSpotRecBy] = createSignal('');
  const [spotUrl, setSpotUrl] = createSignal('');
  const [spotAddress, setSpotAddress] = createSignal('');
  const [spotCoordsText, setSpotCoordsText] = createSignal('');
  const [spotCost, setSpotCost] = createSignal('');
  const [spotCostUnit, setSpotCostUnit] = createSignal<EstimatedCostUnit | ''>('');
  const [spotAttrs, setSpotAttrs] = createSignal<Array<{ key: string; value: string }>>([]);
  const [spotNotes, setSpotNotes] = createSignal('');
  let spotNameInput: HTMLInputElement | undefined;

  const [error, setError] = createSignal<string | null>(null);
  const [busy, setBusy] = createSignal(false);

  onMount(() => {
    const unsub = subscribeToPlaces(() => void refetch());
    onCleanup(unsub);
  });

  // Highlight and scroll to ?spot=<id> when deep-linked
  createEffect(() => {
    const spotParam = typeof searchParams.spot === 'string' ? searchParams.spot : null;
    const loaded = data();
    if (spotParam) {
      setHighlightedSpotId(spotParam);
      if (loaded) {
        requestAnimationFrame(() => {
          document
            .getElementById(`spot-row-${spotParam}`)
            ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        });
      }
    }
  });

  const destination = createMemo(
    () => (data()?.destinations ?? []).find((d) => d.id === params.id) ?? null,
  );

  const tripsById = createMemo(() => new Map((data()?.trips ?? []).map((t) => [t.id, t])));

  const destSpots = createMemo(() =>
    (data()?.spots ?? []).filter((s) => s.destination === params.id),
  );

  const spotPins = createMemo(() =>
    buildDestinationSpotPins(params.id, data()?.spots ?? []),
  );

  const shouldShowMap = createMemo(() => {
    const d = destination();
    if (!d) return false;
    return (d.latitude !== null && d.longitude !== null) || spotPins().length > 0;
  });

  const filteredSpots = createMemo(() => {
    const q = spotSearch().trim().toLowerCase();
    const cat = categoryFilter();
    const st = stanceFilter();
    const ak = attrKeyFilter().trim().toLowerCase();
    const av = attrValFilter().trim().toLowerCase();

    return destSpots().filter((s) => {
      if (cat !== 'all' && s.category !== cat) return false;
      if (st !== 'all' && s.stance !== st) return false;
      if (ak) {
        const matchedEntry = Object.entries(s.attributes).find(
          ([k, v]) => k.toLowerCase() === ak && (!av || v.toLowerCase().includes(av)),
        );
        if (!matchedEntry) return false;
      }
      if (!q) return true;
      if (s.name.toLowerCase().includes(q)) return true;
      if (s.notes.toLowerCase().includes(q)) return true;
      if (s.recommended_by.toLowerCase().includes(q)) return true;
      if (Object.entries(s.attributes).some(([k, v]) => `${k} ${v}`.toLowerCase().includes(q))) {
        return true;
      }
      return false;
    });
  });

  const linkedTrips = createMemo(() =>
    (data()?.trips ?? [])
      .filter((t) => t.destinations.includes(params.id))
      .sort((a, b) => (b.start ?? '').localeCompare(a.start ?? '')),
  );

  const suggestedAttrKeys = createMemo(() =>
    suggestAttributeKeys(data()?.spots ?? [], spotCategory()),
  );

  const allAttrKeysInDest = createMemo(() => suggestAttributeKeys(destSpots()));

  const visitsForSpot = (spotId: string) =>
    (data()?.visits ?? []).filter((v) => v.spot === spotId);

  const photosForSpot = (spotId: string) => {
    const visitIds = new Set(visitsForSpot(spotId).map((v) => v.id));
    if (visitIds.size === 0) return [];
    return (data()?.photos ?? []).filter((p) => p.visit !== null && visitIds.has(p.visit));
  };

  const focusSpot = (spotId: string) => {
    setHighlightedSpotId(spotId);
    setSearchParams({ spot: spotId });
    requestAnimationFrame(() => {
      document
        .getElementById(`spot-row-${spotId}`)
        ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  };

  const parseCoordsInput = (raw: string): { latitude: number | null; longitude: number | null } => {
    const trimmed = raw.trim();
    if (!trimmed) return { latitude: null, longitude: null };
    const parsed = parseCoordinatePair(trimmed);
    if (!parsed) {
      throw new Error(
        'Coordinates must be a valid "latitude, longitude" pair (e.g. 45.4744, -84.6669).',
      );
    }
    return parsed;
  };

  const destDirty = createFormDirtyTracker(() => ({
    name: destName(),
    coords: destCoordsText(),
    radiusM: destRadiusM(),
    notes: destNotes(),
  }));

  const closeEditDest = () => {
    setEditingDest(false);
    destDirty.clearBaseline();
  };

  const openEditDest = () => {
    const d = destination();
    if (!d) return;
    guardNavigation(() => {
      setDestName(d.name);
      setDestCoordsText(
        d.latitude !== null && d.longitude !== null ? `${d.latitude}, ${d.longitude}` : '',
      );
      setDestRadiusM(d.radius_m ?? null);
      setDestNotes(d.notes);
      setError(null);
      setEditingDest(true);
      destDirty.captureBaseline();
      focusField(destNameInput);
    });
  };

  const saveDest = async (): Promise<boolean> => {
    const d = destination();
    if (!d) return true;
    setError(null);
    if (!destName().trim()) {
      setError('Destination name is required.');
      return false;
    }
    setBusy(true);
    try {
      const coords = parseCoordsInput(destCoordsText());
      await updateDestination({
        id: d.id,
        name: destName().trim(),
        latitude: coords.latitude,
        longitude: coords.longitude,
        radius_m: coords.latitude !== null && coords.longitude !== null ? destRadiusM() : null,
        notes: destNotes(),
      });
      closeEditDest();
      await refetch();
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save destination.');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const handleSaveDest = async (e: SubmitEvent) => {
    e.preventDefault();
    await saveDest();
  };

  registerUnsavedForm({
    label: () => 'Edit Destination',
    isDirty: () => editingDest() && destDirty.isDirty(),
    save: saveDest,
    discard: closeEditDest,
  });

  const handleDeleteDest = async () => {
    const d = destination();
    if (!d) return;
    if (
      !(await confirmDialog({
        title: 'Delete Destination',
        message: `Delete destination "${d.name}"?`,
        confirmLabel: 'Delete',
      }))
    ) {
      return;
    }
    setError(null);
    setBusy(true);
    try {
      await deleteDestination(d.id, destSpots().length, linkedTrips().length);
      closeEditDest();
      navigate('/destinations', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete destination.');
    } finally {
      setBusy(false);
    }
  };

  const [spotRadiusM, setSpotRadiusM] = createSignal<number | null>(null);
  const [spotRequiresRes, setSpotRequiresRes] = createSignal(false);
  const [spotLeadVal, setSpotLeadVal] = createSignal('');
  const [spotLeadUnit, setSpotLeadUnit] = createSignal<BookingLeadUnit>('months');
  const [spotOpenTime, setSpotOpenTime] = createSignal('');
  const [spotBookingUrl, setSpotBookingUrl] = createSignal('');
  const [spotBookingNotes, setSpotBookingNotes] = createSignal('');

  const spotDirty = createFormDirtyTracker(() => ({
    name: spotName(),
    category: spotCategory(),
    stance: spotStance(),
    recBy: spotRecBy(),
    url: spotUrl(),
    address: spotAddress(),
    coords: spotCoordsText(),
    radiusM: spotRadiusM(),
    cost: spotCost(),
    costUnit: spotCostUnit(),
    attrs: spotAttrs(),
    notes: spotNotes(),
    requiresRes: spotRequiresRes(),
    leadVal: spotLeadVal(),
    leadUnit: spotLeadUnit(),
    openTime: spotOpenTime(),
    bookingUrl: spotBookingUrl(),
    bookingNotes: spotBookingNotes(),
  }));

  const closeSpotForm = () => {
    setShowSpotForm(false);
    setEditingSpotId(null);
    spotDirty.clearBaseline();
  };

  const openCreateSpot = () => {
    guardNavigation(() => {
      setEditingSpotId(null);
      setSpotName('');
      setSpotCategory('activity');
      setSpotStance('recommended');
      setSpotRecBy('');
      setSpotUrl('');
      setSpotAddress('');
      setSpotCoordsText('');
      setSpotRadiusM(null);
      setSpotCost('');
      setSpotCostUnit('');
      setSpotAttrs([]);
      setSpotNotes('');
      setSpotRequiresRes(false);
      setSpotLeadVal('');
      setSpotLeadUnit('months');
      setSpotOpenTime('');
      setSpotBookingUrl('');
      setSpotBookingNotes('');
      setError(null);
      setShowSpotForm(true);
      spotDirty.captureBaseline();
      focusField(spotNameInput);
    });
  };

  const openEditSpot = (s: Spot) => {
    guardNavigation(() => {
      setEditingSpotId(s.id);
      setSpotName(s.name);
      setSpotCategory(s.category);
      setSpotStance(s.stance);
      setSpotRecBy(s.recommended_by);
      setSpotUrl(s.url);
      setSpotAddress(s.address);
      setSpotCoordsText(
        s.latitude !== null && s.longitude !== null ? `${s.latitude}, ${s.longitude}` : '',
      );
      setSpotRadiusM(s.radius_m ?? null);
      setSpotCost(s.estimated_cost !== null ? String(s.estimated_cost) : '');
      setSpotCostUnit(s.estimated_cost_unit ?? '');
      setSpotAttrs(Object.entries(s.attributes).map(([key, value]) => ({ key, value })));
      setSpotNotes(s.notes);
      setSpotRequiresRes(Boolean(s.requires_reservation));
      setSpotLeadVal(s.booking_lead_value ? String(s.booking_lead_value) : '');
      setSpotLeadUnit(s.booking_lead_unit ?? 'months');
      setSpotOpenTime(s.booking_open_time ?? '');
      setSpotBookingUrl(s.booking_url ?? '');
      setSpotBookingNotes(s.booking_notes ?? '');
      setError(null);
      setShowSpotForm(true);
      spotDirty.captureBaseline();
      focusField(spotNameInput);
    });
  };

  const saveSpot = async (): Promise<boolean> => {
    const d = destination();
    if (!d) return true;
    setError(null);
    if (!spotName().trim()) {
      setError('Spot name is required.');
      return false;
    }
    setBusy(true);
    try {
      const coords = parseCoordsInput(spotCoordsText());
      const attributes: Record<string, string> = {};
      for (const row of spotAttrs()) {
        if (row.key.trim()) {
          attributes[row.key.trim()] = row.value.trim();
        }
      }
      const parsedCost = spotCost().trim() === '' ? null : Number(spotCost());

      const parsedLead = spotLeadVal().trim() === '' ? null : Math.trunc(Number(spotLeadVal()));
      const validLead = parsedLead !== null && Number.isFinite(parsedLead) && parsedLead > 0 ? parsedLead : null;

      const payload = {
        destination: d.id,
        name: spotName().trim(),
        category: spotCategory(),
        stance: spotStance(),
        recommended_by: spotRecBy(),
        url: spotUrl(),
        address: spotAddress(),
        latitude: coords.latitude,
        longitude: coords.longitude,
        radius_m: coords.latitude !== null && coords.longitude !== null ? spotRadiusM() : null,
        estimated_cost:
          parsedCost !== null && Number.isFinite(parsedCost) && parsedCost >= 0
            ? parsedCost
            : null,
        estimated_cost_currency: 'USD',
        estimated_cost_unit: spotCostUnit() ? (spotCostUnit() as EstimatedCostUnit) : null,
        attributes,
        notes: spotNotes(),
        requires_reservation: spotRequiresRes(),
        booking_lead_value: spotRequiresRes() ? validLead : null,
        booking_lead_unit: spotRequiresRes() && validLead ? spotLeadUnit() : null,
        booking_open_time: spotRequiresRes() && spotOpenTime().trim() ? spotOpenTime().trim() : null,
        booking_url: spotRequiresRes() ? spotBookingUrl().trim() : '',
        booking_notes: spotRequiresRes() ? spotBookingNotes().trim() : '',
      };

      const id = editingSpotId();
      if (id) {
        await updateSpot({ id, ...payload });
      } else {
        await createSpot(payload);
      }
      closeSpotForm();
      await refetch();
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save spot.');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const handleSaveSpot = async (e: SubmitEvent) => {
    e.preventDefault();
    await saveSpot();
  };

  registerUnsavedForm({
    label: () => (editingSpotId() ? 'Edit Spot' : 'New Spot'),
    isDirty: () => showSpotForm() && spotDirty.isDirty(),
    save: saveSpot,
    discard: closeSpotForm,
  });

  const handleDeleteSpot = async (s: Spot) => {
    setError(null);
    setBusy(true);
    try {
      await deleteSpot(s.id, visitsForSpot(s.id).length);
      await refetch();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete spot.');
    } finally {
      setBusy(false);
    }
  };

  const renderSpotForm = (destName: string, inline: boolean) => (
<form class={inline ? "inline-edit-form" : "card editor-card"} onSubmit={handleSaveSpot}>
                  <h3 class="card-title">
                    {editingSpotId() ? 'Edit Spot' : `New Spot in ${destName}`}
                  </h3>

                  <div class="editor-grid">
                    <div class="field">
                      <label for="spot-name">Spot Name</label>
                      <input
                        ref={(el) => {
                          spotNameInput = el;
                          focusField(el);
                        }}
                        id="spot-name"
                        type="text"
                        required
                        placeholder="e.g. Ardbeg Distillery, Site 64W"
                        value={spotName()}
                        onInput={(e) => setSpotName(e.currentTarget.value)}
                      />
                    </div>

                    <div class="field">
                      <label for="spot-cat">Category</label>
                      <select
                        id="spot-cat"
                        class="select-input"
                        value={spotCategory()}
                        onChange={(e) => setSpotCategory(e.currentTarget.value as SpotCategory)}
                      >
                        <For each={CATEGORIES}>
                          {(c) => <option value={c}>{c}</option>}
                        </For>
                      </select>
                    </div>

                    <div class="field">
                      <label for="spot-stance">Stance</label>
                      <select
                        id="spot-stance"
                        class="select-input"
                        value={spotStance()}
                        onChange={(e) => setSpotStance(e.currentTarget.value as SpotStance)}
                      >
                        <option value="recommended">Recommended</option>
                        <option value="neutral">Neutral / Info</option>
                        <option value="avoid">Avoid (Warning)</option>
                      </select>
                    </div>

                    <div class="field">
                      <label for="spot-recby">Recommended By (optional)</label>
                      <input
                        id="spot-recby"
                        type="text"
                        placeholder="e.g. Dave, Our 2024 trip"
                        value={spotRecBy()}
                        onInput={(e) => setSpotRecBy(e.currentTarget.value)}
                      />
                    </div>

                    <div class="field">
                      <label for="spot-url">URL (optional)</label>
                      <input
                        id="spot-url"
                        type="url"
                        placeholder="https://…"
                        value={spotUrl()}
                        onInput={(e) => setSpotUrl(e.currentTarget.value)}
                      />
                    </div>

                    <div class="field">
                      <label for="spot-cost">Estimated Cost (USD, optional)</label>
                      <input
                        id="spot-cost"
                        type="number"
                        min={0}
                        step="0.01"
                        placeholder="e.g. 45"
                        value={spotCost()}
                        onInput={(e) => setSpotCost(e.currentTarget.value)}
                      />
                    </div>

                    <div class="field">
                      <label for="spot-cost-unit">Cost Unit</label>
                      <select
                        id="spot-cost-unit"
                        class="select-input"
                        value={spotCostUnit()}
                        onChange={(e) =>
                          setSpotCostUnit(e.currentTarget.value as EstimatedCostUnit | '')
                        }
                      >
                        <option value="">Unspecified</option>
                        <option value="total">Total</option>
                        <option value="per_person">Per Person</option>
                        <option value="per_night">Per Night</option>
                      </select>
                    </div>
                  </div>

                  <div class="field">
                    <label for="spot-addr">Address / Directions (optional)</label>
                    <input
                      id="spot-addr"
                      type="text"
                      value={spotAddress()}
                      onInput={(e) => setSpotAddress(e.currentTarget.value)}
                    />
                  </div>

                  <CoordinatePicker
                    id="spot-coords"
                    label='Spot Coordinates (optional "lat, lng" — falls back to Destination)'
                    coordsText={spotCoordsText()}
                    initialCenter={
                      destination()?.latitude != null && destination()?.longitude != null
                        ? {
                            latitude: destination()!.latitude!,
                            longitude: destination()!.longitude!,
                          }
                        : null
                    }
                    onChangeText={setSpotCoordsText}
                    enableRadius
                    radiusMeters={spotRadiusM()}
                    defaultRadiusMeters={getDefaultSpotRadiusMeters(spotCategory())}
                    radiusPresets={SPOT_RADIUS_PRESETS_M}
                    minRadiusMeters={25}
                    maxRadiusMeters={10_000}
                    onChangeRadius={setSpotRadiusM}
                  />

                  <div class="editor-section">
                    <div class="toolbar" style={{ 'margin-bottom': '8px' }}>
                      <span class="section-label" style={{ margin: 0 }}>
                        Attributes (key / value)
                      </span>
                      <button
                        type="button"
                        class="btn btn-sm"
                        onClick={() =>
                          setSpotAttrs((prev) => [...prev, { key: '', value: '' }])
                        }
                      >
                        <Plus size={14} />
                        Add Attribute
                      </button>
                    </div>

                    <datalist id="spot-attr-suggestions">
                      <For each={suggestedAttrKeys()}>
                        {(k) => <option value={k} />}
                      </For>
                    </datalist>

                    <div class="condition-rows">
                      <Index each={spotAttrs()}>
                        {(row, idx) => {
                          const valListId = `spot-attr-val-${idx}`;
                          const suggestedVals = () =>
                            suggestAttributeValues(row().key, [], data()?.spots ?? []);
                          return (
                            <div class="inline-form">
                              <input
                                type="text"
                                class="text-input compact-input"
                                list="spot-attr-suggestions"
                                placeholder="Key (e.g. Shade, Hammocks, Site)"
                                value={row().key}
                                onInput={(e) => {
                                  const val = e.currentTarget.value;
                                  setSpotAttrs((prev) =>
                                    prev.map((r, i) => (i === idx ? { ...r, key: val } : r)),
                                  );
                                }}
                              />
                              <input
                                type="text"
                                class="text-input compact-input"
                                list={valListId}
                                placeholder="Value (e.g. Full, Yes, 64W)"
                                value={row().value}
                                onInput={(e) => {
                                  const val = e.currentTarget.value;
                                  setSpotAttrs((prev) =>
                                    prev.map((r, i) => (i === idx ? { ...r, value: val } : r)),
                                  );
                                }}
                              />
                              <datalist id={valListId}>
                                <For each={suggestedVals()}>
                                  {(v) => <option value={v} />}
                                </For>
                              </datalist>
                              <button
                                type="button"
                                class="icon-btn"
                                aria-label="Remove attribute"
                                onClick={() =>
                                  setSpotAttrs((prev) => prev.filter((_, i) => i !== idx))
                                }
                              >
                                <X size={15} />
                              </button>
                            </div>
                          );
                        }}
                      </Index>
                    </div>
                  </div>

                  <div class="booking-window-section">
                    <label class="checkbox-label">
                      <input
                        type="checkbox"
                        checked={spotRequiresRes()}
                        onChange={(e) => setSpotRequiresRes(e.currentTarget.checked)}
                      />
                      <span>Requires Advance Reservation</span>
                    </label>
                    <Show when={spotRequiresRes()}>
                      <div class="editor-grid" style={{ 'margin-top': '10px' }}>
                        <div class="field">
                          <label for="spot-lead-val">Booking Lead Time</label>
                          <div class="inline-form">
                            <input
                              id="spot-lead-val"
                              type="number"
                              min="1"
                              max="3650"
                              step="1"
                              class="text-input compact-input"
                              placeholder="e.g. 6"
                              value={spotLeadVal()}
                              onInput={(e) => setSpotLeadVal(e.currentTarget.value)}
                            />
                            <select
                              class="select-input compact-select"
                              aria-label="Booking lead time unit"
                              value={spotLeadUnit()}
                              onChange={(e) => setSpotLeadUnit(e.currentTarget.value as BookingLeadUnit)}
                            >
                              <option value="months" selected={spotLeadUnit() === 'months'}>
                                months prior
                              </option>
                              <option value="days" selected={spotLeadUnit() === 'days'}>
                                days prior
                              </option>
                            </select>
                          </div>
                        </div>
                        <div class="field">
                          <label for="spot-open-time">Opening Time (optional)</label>
                          <input
                            id="spot-open-time"
                            type="time"
                            value={spotOpenTime()}
                            onInput={(e) => setSpotOpenTime(e.currentTarget.value)}
                          />
                        </div>
                        <div class="field">
                          <label for="spot-booking-url">Booking URL (optional, defaults to Spot URL)</label>
                          <input
                            id="spot-booking-url"
                            type="url"
                            placeholder="https://midnrreservations.com/..."
                            value={spotBookingUrl()}
                            onInput={(e) => setSpotBookingUrl(e.currentTarget.value)}
                          />
                        </div>
                        <div class="field">
                          <label for="spot-booking-notes">Booking Window Notes (optional)</label>
                          <input
                            id="spot-booking-notes"
                            type="text"
                            placeholder="e.g. Michigan DNR opens 8:00 AM ET sharp"
                            value={spotBookingNotes()}
                            onInput={(e) => setSpotBookingNotes(e.currentTarget.value)}
                          />
                        </div>
                      </div>
                    </Show>
                  </div>

                  <div class="field">
                    <label for="spot-notes">Notes</label>
                    <textarea
                      id="spot-notes"
                      class="textarea-input"
                      rows={3}
                      placeholder="Booking lead times, menu tips, cautions…"
                      value={spotNotes()}
                      onInput={(e) => setSpotNotes(e.currentTarget.value)}
                    />
                  </div>

                  <div class="editor-actions">
                    <button
                      type="button"
                      class="btn btn-sm"
                      onClick={closeSpotForm}
                    >
                      Cancel
                    </button>
                    <button type="submit" class="btn btn-primary btn-sm" disabled={busy()}>
                      {busy() ? 'Saving…' : 'Save Spot'}
                    </button>
                  </div>
                </form>
  );

  return (
    <section>
      <div style={{ 'margin-bottom': '12px' }}>
        <A href="/destinations" class="back-link">
          <ArrowLeft size={16} />
          All Places
        </A>
      </div>

      <Show when={data.loading && !data()}>
        <div class="card empty-state">Loading destination…</div>
      </Show>

      <Show when={data.error}>
        <div class="form-error" role="alert">
          Unable to load destination:{' '}
          {data.error instanceof Error ? data.error.message : String(data.error)}
        </div>
      </Show>

      <Show when={data() && !destination()}>
        <div class="card empty-state">
          Destination not found.{' '}
          <A href="/destinations" style={{ 'text-decoration': 'underline' }}>
            Back to Places
          </A>
        </div>
      </Show>

      <Show when={destination()}>
        {(dest) => {
          const destRole = () =>
            resolveDestinationRole(dest(), currentUser()?.id, myHouseholdIds());
          const canEditDest = () => canEditDestination(destRole());
          const canShareDest = () => canManageDestinationSharing(destRole());
          const sharedDest = () => isSharedDestination(dest(), activeHouseholdId());

          return (
          <div class="tab-panel">
            <header class="page-header" style={{ 'margin-bottom': 0 }}>
              <div>
                <div class="list-row-title-line">
                  <h1 class="page-title">{dest().name}</h1>
                  <Show when={sharedDest()}>
                    <span class="pill">
                      Shared{destRole() === 'viewer' ? ' · View Only' : destRole() === 'editor' ? ' · Editor' : ''}
                    </span>
                  </Show>
                </div>
                <Show when={dest().latitude !== null && dest().longitude !== null}>
                  <p class="page-subtitle">
                    {dest().latitude}, {dest().longitude}
                    <Show when={dest().radius_m}>
                      {(r) => ` · Zone: ${formatRadiusLabel(r(), 'imperial')} (${formatRadiusLabel(r(), 'metric')})`}
                    </Show>
                  </p>
                </Show>
              </div>
              <div class="header-actions">
                <Show when={canShareDest()}>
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
                <Show when={canEditDest()}>
                  <button
                    type="button"
                    class="btn btn-sm"
                    onClick={() => (editingDest() ? guardNavigation(closeEditDest) : openEditDest())}
                  >
                    <Pencil size={15} />
                    {editingDest() ? 'Close' : 'Edit'}
                  </button>
                </Show>
              </div>
            </header>

            <Show when={showSharingModal() && canShareDest()}>
              <DestinationSharingModal
                destination={dest()}
                onClose={() => setShowSharingModal(false)}
                onSaved={async () => {
                  await refetch();
                }}
              />
            </Show>

            <Show when={error()}>
              {(msg) => (
                <div class="form-error" role="alert">
                  {msg()}
                </div>
              )}
            </Show>

            <Show when={editingDest()}>
              <form class="card editor-card" onSubmit={handleSaveDest}>
                <h3 class="card-title">Edit Destination</h3>
                <div class="field">
                  <label for="dest-edit-name">Name</label>
                  <input
                    ref={(el) => {
                      destNameInput = el;
                      focusField(el);
                    }}
                    id="dest-edit-name"
                    type="text"
                    required
                    value={destName()}
                    onInput={(e) => setDestName(e.currentTarget.value)}
                  />
                </div>
                <CoordinatePicker
                  id="dest-edit-coords"
                  label='Destination Coordinates (optional "lat, lng")'
                  coordsText={destCoordsText()}
                  onChangeText={setDestCoordsText}
                  enableRadius
                  radiusMeters={destRadiusM()}
                  defaultRadiusMeters={DEFAULT_DESTINATION_RADIUS_M}
                  radiusPresets={DESTINATION_RADIUS_PRESETS_M}
                  minRadiusMeters={500}
                  maxRadiusMeters={50_000}
                  onChangeRadius={setDestRadiusM}
                />
                <div class="field">
                  <label for="dest-edit-notes">Evergreen Notes</label>
                  <textarea
                    id="dest-edit-notes"
                    class="textarea-input"
                    rows={3}
                    value={destNotes()}
                    onInput={(e) => setDestNotes(e.currentTarget.value)}
                  />
                </div>
                <div class="editor-actions" style={{ 'justify-content': 'space-between' }}>
                  <button
                    type="button"
                    class="btn btn-sm btn-danger"
                    disabled={busy()}
                    onClick={() => void handleDeleteDest()}
                  >
                    <Trash2 size={14} />
                    Delete Destination
                  </button>
                  <div style={{ display: 'flex', gap: '8px' }}>
                    <button type="button" class="btn btn-sm" onClick={closeEditDest}>
                      Cancel
                    </button>
                    <button type="submit" class="btn btn-primary btn-sm" disabled={busy()}>
                      {busy() ? 'Saving…' : 'Save Destination'}
                    </button>
                  </div>
                </div>
              </form>
            </Show>

            <Show when={shouldShowMap()}>
              <div class="card detail-panel">
                <DestinationSpotsMap
                  destination={dest()}
                  spotPins={spotPins()}
                  onSelectSpot={focusSpot}
                />
              </div>
            </Show>

            <Show when={dest().notes.trim()}>
              <div class="card detail-panel">
                <div class="section-label">Evergreen Notes</div>
                <MarkdownContent content={dest().notes} />
              </div>
            </Show>

            <div class="card detail-panel">
              <div class="toolbar">
                <h2 class="card-title" style={{ margin: 0 }}>
                  Spots ({filteredSpots().length})
                </h2>
                <button type="button" class="btn btn-primary btn-sm" onClick={openCreateSpot}>
                  <Plus size={15} />
                  Add Spot
                </button>
              </div>

              <Show when={showSpotForm() && !editingSpotId()}>{renderSpotForm(dest().name, false)}</Show>

              <div class="toolbar">
                <div class="search-wrap">
                  <Search size={15} aria-hidden="true" />
                  <input
                    type="search"
                    class="search-input"
                    placeholder="Search spots, notes, attributes…"
                    value={spotSearch()}
                    onInput={(e) => setSpotSearch(e.currentTarget.value)}
                  />
                </div>

                <select
                  class="select-input compact-select"
                  aria-label="Filter by category"
                  value={categoryFilter()}
                  onChange={(e) =>
                    setCategoryFilter(e.currentTarget.value as 'all' | SpotCategory)
                  }
                >
                  <option value="all">All categories</option>
                  <For each={CATEGORIES}>
                    {(c) => <option value={c}>{c}</option>}
                  </For>
                </select>

                <select
                  class="select-input compact-select"
                  aria-label="Filter by stance"
                  value={stanceFilter()}
                  onChange={(e) => setStanceFilter(e.currentTarget.value as 'all' | SpotStance)}
                >
                  <option value="all">All stances</option>
                  <option value="recommended">Recommended</option>
                  <option value="neutral">Neutral</option>
                  <option value="avoid">Avoid</option>
                </select>
              </div>

              <Show when={allAttrKeysInDest().length > 0}>
                <div class="inline-form">
                  <select
                    class="select-input compact-select"
                    aria-label="Filter by attribute key"
                    value={attrKeyFilter()}
                    onChange={(e) => setAttrKeyFilter(e.currentTarget.value)}
                  >
                    <option value="">Filter by attribute…</option>
                    <For each={allAttrKeysInDest()}>
                      {(k) => <option value={k}>{k}</option>}
                    </For>
                  </select>
                  <Show when={attrKeyFilter()}>
                    <input
                      type="text"
                      class="text-input compact-input"
                      placeholder={`Value for ${attrKeyFilter()}…`}
                      value={attrValFilter()}
                      onInput={(e) => setAttrValFilter(e.currentTarget.value)}
                    />
                  </Show>
                </div>
              </Show>

              <Show
                when={filteredSpots().length > 0}
                fallback={
                  <p class="card-body">
                    {destSpots().length === 0
                      ? 'No spots saved for this destination yet.'
                      : 'No spots match your current filters.'}
                  </p>
                }
              >
                <div class="list-stack">
                  <For each={filteredSpots()}>
                    {(spot) => {
                      const history = () => visitsForSpot(spot.id);
                      const spotPhotos = () => photosForSpot(spot.id);
                      return (
                        <Show when={showSpotForm() && editingSpotId() === spot.id} fallback={
                        <div
                          id={`spot-row-${spot.id}`}
                          class="list-row"
                          classList={{
                            'spot-avoid': spot.stance === 'avoid',
                            'spot-highlight': highlightedSpotId() === spot.id,
                          }}
                        >
                          <div class="list-row-main">
                            <div class="list-row-title-line">
                              <Show when={spot.stance === 'avoid'}>
                                <AlertTriangle
                                  size={15}
                                  style={{ color: 'var(--danger)' }}
                                  aria-hidden="true"
                                />
                              </Show>
                              <span class="list-row-title">{spot.name}</span>
                              <span class="pill">{spot.category}</span>
                              <Show when={spot.stance === 'avoid'}>
                                <span class="pill pill-danger">Avoid</span>
                              </Show>
                              <Show when={spot.requires_reservation}>
                                <span class="pill pill-warm" title={spot.booking_notes || 'Requires advance reservation'}>
                                  <CalendarClock size={11} style={{ 'margin-right': '4px' }} aria-hidden="true" />
                                  {formatLeadTimeSummary(
                                    spot.booking_lead_value,
                                    spot.booking_lead_unit,
                                    spot.booking_open_time,
                                  ) ?? 'Reservation required'}
                                </span>
                              </Show>
                              <Show when={spot.estimated_cost !== null}>
                                <span class="pill">
                                  ${spot.estimated_cost}
                                  {spot.estimated_cost_unit
                                    ? ` / ${spot.estimated_cost_unit.replace('_', ' ')}`
                                    : ''}
                                </span>
                              </Show>
                              <Show when={spot.url}>
                                <a
                                  href={spot.url}
                                  target="_blank"
                                  rel="noreferrer"
                                  class="icon-btn"
                                  title="Open link"
                                  aria-label={`Open ${spot.name} website`}
                                >
                                  <ExternalLink size={14} />
                                </a>
                              </Show>
                            </div>

                            <Show when={spot.recommended_by || spot.address}>
                              <div class="list-row-sub">
                                {spot.recommended_by ? `By ${spot.recommended_by}` : ''}
                                {spot.recommended_by && spot.address ? ' · ' : ''}
                                {spot.address}
                              </div>
                            </Show>

                            <Show when={Object.keys(spot.attributes).length > 0}>
                              <div class="chip-list" style={{ 'margin-top': '4px' }}>
                                <For each={Object.entries(spot.attributes)}>
                                  {([k, v]) => (
                                    <span class="pill">
                                      {k}: {v}
                                    </span>
                                  )}
                                </For>
                              </div>
                            </Show>

                            <Show when={spot.notes.trim()}>
                              <div style={{ 'margin-top': '4px' }}>
                                <MarkdownContent content={spot.notes} class="md-compact" />
                              </div>
                            </Show>

                            <Show when={history().length > 0}>
                              <div class="chip-list" style={{ 'margin-top': '6px' }}>
                                <For each={history()}>
                                  {(v) => {
                                    const trip = () => tripsById().get(v.trip);
                                    const rel = () =>
                                      formatRelativeDate(
                                        v.date ?? trip()?.start,
                                        v.date ? null : trip()?.end,
                                      );
                                    return (
                                      <A
                                        href={`/trips/${v.trip}`}
                                        class="pill pill-warm pill-link"
                                        title="Open trip"
                                      >
                                        {trip()?.name ?? 'Trip'}
                                        {rel() ? ` · ${rel()}` : ''}
                                        {v.verdict ? ` · ${v.verdict}` : ` · ${v.status}`}
                                      </A>
                                    );
                                  }}
                                </For>
                              </div>
                            </Show>

                            <Show when={spotPhotos().length > 0}>
                              <div style={{ 'margin-top': '8px' }}>
                                <PhotoStrip
                                  photos={spotPhotos()}
                                  fileToken={data()?.fileToken ?? ''}
                                />
                              </div>
                            </Show>
                          </div>

                          <div class="list-row-actions">
                            <button
                              type="button"
                              class="icon-btn"
                              title="Edit spot"
                              aria-label={`Edit ${spot.name}`}
                              onClick={() => openEditSpot(spot)}
                            >
                              <Pencil size={15} />
                            </button>
                            <button
                              type="button"
                              class="icon-btn"
                              title="Delete spot"
                              aria-label={`Delete ${spot.name}`}
                              disabled={busy()}
                              onClick={() => void handleDeleteSpot(spot)}
                            >
                              <Trash2 size={15} />
                            </button>
                          </div>
                        </div>
                        }>{renderSpotForm(dest().name, true)}</Show>
                      );
                    }}
                  </For>
                </div>
              </Show>
            </div>

            <div class="card detail-panel">
              <h2 class="card-title" style={{ margin: 0 }}>
                Trips &amp; Visits ({linkedTrips().length})
              </h2>
              <Show
                when={linkedTrips().length > 0}
                fallback={<p class="card-body">No trips linked to this destination yet.</p>}
              >
                <div class="list-stack">
                  <For each={linkedTrips()}>
                    {(trip) => (
                      <A href={`/trips/${trip.id}`} class="list-row selectable-row">
                        <div class="list-row-main">
                          <div class="list-row-title-line">
                            <span class="list-row-title">{trip.name}</span>
                            <span class="pill">{trip.status}</span>
                            <TimeAgoBadge date={trip.start} endDate={trip.end} />
                          </div>
                          <div class="list-row-sub">
                            <Calendar size={12} style={{ 'margin-right': '4px' }} />
                            {trip.start
                              ? `${trip.start}${trip.end ? ` → ${trip.end}` : ''}`
                              : 'Dates TBD'}
                          </div>
                        </div>
                      </A>
                    )}
                  </For>
                </div>
              </Show>
            </div>
          </div>
          );
        }}
      </Show>
    </section>
  );
}
