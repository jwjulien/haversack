import { A } from '@solidjs/router';
import {
  AlertTriangle,
  BedDouble,
  CheckCircle2,
  DollarSign,
  ExternalLink,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-solid';
import { For, Index, Show, createEffect, createMemo, createSignal } from 'solid-js';
import { MarkdownContent } from '@/components/MarkdownContent';
import { TimeAgoBadge } from '@/components/TimeAgoBadge';
import { CoordinatePicker } from '@/components/maps/CoordinatePicker';
import { BookingRemindersBanner } from '@/components/trips/BookingRemindersBanner';
import { DocumentQuickBadges } from '@/components/trips/DocumentQuickBadges';
import {
  computeBookingReminderSuggestions,
  computeLodgingNights,
  computeTripLogisticsCoverage,
  formatCurrency,
  formatLeadTimeSummary,
  formatMoneyInput,
  getCurrencySymbol,
  normalizeCurrency,
  parseCoordinatePair,
  parseMoneyInput,
  resolveLodgingAttributes,
  roundCents,
  sortLodgings,
  spotHref,
  suggestAttributeValues,
  suggestLodgingAttributeKeys,
  type BookingLeadUnit,
  type BookingReminderSuggestion,
  type Destination,
  type Expense,
  type ExpenseStatus,
  type Lodging,
  type LodgingKind,
  type LodgingStatus,
  type Spot,
  type TripDocument,
  type TripEntry,
} from '@/engine';
import { syncBookingReminderForEntity } from '@/lib/booking-sync';
import { confirmDialog } from '@/lib/confirm-dialog';
import { focusField } from '@/lib/focus';
import { createLodging, deleteLodging, updateLodging } from '@/lib/pb-logistics';
import type { TripRecord } from '@/lib/pb-trips';
import {
  createFormDirtyTracker,
  guardNavigation,
  registerUnsavedForm,
} from '@/lib/unsaved-guard';

export interface LodgingPrefill {
  check_in?: string;
  check_out?: string;
}

export interface LodgingTabProps {
  trip: TripRecord;
  destinations: Destination[];
  spots: Spot[];
  lodgings: Lodging[];
  expenses: Expense[];
  entries?: TripEntry[];
  canEdit?: boolean;
  documents?: TripDocument[];
  fileToken?: string;
  prefill?: LodgingPrefill | null;
  onPrefillConsumed?: () => void;
  onAcceptBookingReminder?: (suggestion: BookingReminderSuggestion) => Promise<void>;
  onDismissBookingReminder?: (suggestion: BookingReminderSuggestion) => Promise<void>;
  onPromoteLodgingToBudget: (lodging: Lodging) => Promise<void>;
  onSplitLodgingToBudget: (
    lodging: Lodging,
    depositAmount: number,
    depositStatus: ExpenseStatus,
    depositDate: string | null,
  ) => Promise<void>;
  onAddLodgingBalanceToBudget: (
    lodging: Lodging,
    alreadyBudgetedAmount: number,
  ) => Promise<void>;
  onOpenBudget: () => void;
  onOpenAiImport?: () => void;
  onRefresh: () => Promise<void>;
}

const COMMON_CURRENCIES = ['USD', 'GBP', 'EUR', 'CAD', 'MXN', 'JPY', 'AUD', 'CHF', 'NZD', 'ISK'];

export const LODGING_KIND_LABELS: Record<LodgingKind, string> = {
  hotel: 'Hotel / Motel',
  campground: 'Campground',
  rental: 'Vacation Rental',
  resort: 'Resort',
  hostel: 'Hostel',
  friends_family: 'Friends / Family',
  other: 'Other',
};

export function LodgingTab(props: LodgingTabProps) {
  const [error, setError] = createSignal<string | null>(null);
  const [busy, setBusy] = createSignal(false);

  const [showLodgingForm, setShowLodgingForm] = createSignal(false);
  const [editingLodgingId, setEditingLodgingId] = createSignal<string | null>(null);
  const [lName, setLName] = createSignal('');
  const [lSpot, setLSpot] = createSignal('');
  const [lDest, setLDest] = createSignal('');
  const [lKind, setLKind] = createSignal<LodgingKind>('hotel');
  const [lStatus, setLStatus] = createSignal<LodgingStatus>('planned');
  const [lCheckIn, setLCheckIn] = createSignal('');
  const [lCheckOut, setLCheckOut] = createSignal('');
  const [lCheckInTime, setLCheckInTime] = createSignal('');
  const [lCheckOutTime, setLCheckOutTime] = createSignal('');
  const [lAddress, setLAddress] = createSignal('');
  const [lConf, setLConf] = createSignal('');
  const [lUrl, setLUrl] = createSignal('');
  const [lCoords, setLCoords] = createSignal('');
  const [lCost, setLCost] = createSignal('');
  const [lCurrency, setLCurrency] = createSignal(props.trip.home_currency || 'USD');
  const [lAttrs, setLAttrs] = createSignal<Array<{ key: string; value: string }>>([]);
  const [lNotes, setLNotes] = createSignal('');
  const [lRequiresRes, setLRequiresRes] = createSignal(false);
  const [lLeadVal, setLLeadVal] = createSignal('');
  const [lLeadUnit, setLLeadUnit] = createSignal<BookingLeadUnit>('months');
  const [lOpenTime, setLOpenTime] = createSignal('');
  const [lBookBy, setLBookBy] = createSignal('');
  const [showLodgingCoords, setShowLodgingCoords] = createSignal(false);
  let lodgingNameInput: HTMLInputElement | undefined;

  const suggestedAttrKeys = createMemo(() =>
    suggestLodgingAttributeKeys(props.lodgings, props.spots, lKind()),
  );

  const sortedLodgings = createMemo(() => sortLodgings(props.lodgings));
  const spotsById = createMemo(() => new Map(props.spots.map((s) => [s.id, s])));
  const destsById = createMemo(() => new Map(props.destinations.map((d) => [d.id, d])));
  const homeCurrency = createMemo(() => normalizeCurrency(props.trip.home_currency));

  const selectedSpotInheritedAttrs = createMemo(() => {
    const spotId = lSpot();
    if (!spotId) return [] as Array<[string, string]>;
    const s = spotsById().get(spotId);
    return Object.entries(s?.attributes ?? {});
  });

  const selectedSpotBookingHint = createMemo(() => {
    const spotId = lSpot();
    if (!spotId) return null;
    const s = spotsById().get(spotId);
    if (!s?.requires_reservation) return null;
    return formatLeadTimeSummary(s.booking_lead_value, s.booking_lead_unit, s.booking_open_time)
      ?? 'Reservation required (from Spot)';
  });

  const lodgingBookingSuggestions = createMemo(() =>
    computeBookingReminderSuggestions(
      props.trip,
      props.lodgings,
      [],
      [],
      spotsById(),
      props.entries ?? [],
    ),
  );

  // Split deposit state
  const [splittingLodgingId, setSplittingLodgingId] = createSignal<string | null>(null);
  const [splitDepositAmt, setSplitDepositAmt] = createSignal('');
  const [splitDepositStatus, setSplitDepositStatus] = createSignal<ExpenseStatus>('spent');
  const [splitDepositDate, setSplitDepositDate] = createSignal('');

  const currencyChoices = createMemo(() => {
    const ordered: string[] = [];
    const seen = new Set<string>();
    const add = (code: string) => {
      const norm = normalizeCurrency(code, '');
      if (norm && !seen.has(norm)) {
        seen.add(norm);
        ordered.push(norm);
      }
    };
    add(homeCurrency());
    for (const code of Object.keys(props.trip.exchange_rates ?? {})) add(code);
    for (const code of COMMON_CURRENCIES) add(code);
    return ordered;
  });

  const linkedDestSpots = createMemo(() => {
    const destSet = new Set(props.trip.destinations);
    const list =
      destSet.size > 0
        ? props.spots.filter((s) => destSet.has(s.destination))
        : props.spots;
    return [...list].sort((a, b) => a.name.localeCompare(b.name));
  });

  const coverage = createMemo(() =>
    computeTripLogisticsCoverage(props.trip, props.lodgings, []),
  );

  const lodgingBudgetById = createMemo(() => {
    const map = new Map<string, { count: number; total: number }>();
    for (const e of props.expenses) {
      if (!e.lodging) continue;
      const cur = map.get(e.lodging) ?? { count: 0, total: 0 };
      map.set(e.lodging, {
        count: cur.count + 1,
        total: roundCents(cur.total + e.amount),
      });
    }
    return map;
  });

  const lodgingDirty = createFormDirtyTracker(() => ({
    name: lName(),
    spot: lSpot(),
    dest: lDest(),
    kind: lKind(),
    status: lStatus(),
    checkIn: lCheckIn(),
    checkOut: lCheckOut(),
    checkInTime: lCheckInTime(),
    checkOutTime: lCheckOutTime(),
    address: lAddress(),
    conf: lConf(),
    url: lUrl(),
    coords: lCoords(),
    cost: lCost(),
    currency: lCurrency(),
    attrs: lAttrs(),
    notes: lNotes(),
    requiresRes: lRequiresRes(),
    leadVal: lLeadVal(),
    leadUnit: lLeadUnit(),
    openTime: lOpenTime(),
    bookBy: lBookBy(),
  }));

  const closeLodgingForm = () => {
    setShowLodgingForm(false);
    setEditingLodgingId(null);
    lodgingDirty.clearBaseline();
  };

  const openNewLodging = (prefill?: LodgingPrefill) => {
    guardNavigation(() => {
      setEditingLodgingId(null);
      setLName('');
      setLSpot('');
      setLDest(props.trip.destinations[0] ?? '');
      setLKind('hotel');
      setLStatus('planned');
      setLCheckIn(prefill?.check_in ?? props.trip.start ?? '');
      setLCheckOut(prefill?.check_out ?? props.trip.end ?? '');
      setLCheckInTime('');
      setLCheckOutTime('');
      setLAddress('');
      setLConf('');
      setLUrl('');
      setLCoords('');
      setLCost('');
      setLCurrency(homeCurrency());
      setLAttrs([]);
      setLNotes('');
      setLRequiresRes(false);
      setLLeadVal('');
      setLLeadUnit('months');
      setLOpenTime('');
      setLBookBy('');
      setShowLodgingCoords(false);
      setError(null);
      setShowLodgingForm(true);
      lodgingDirty.captureBaseline();
      focusField(lodgingNameInput);
    });
  };

  createEffect(() => {
    const pf = props.prefill;
    if (pf) {
      openNewLodging(pf);
      props.onPrefillConsumed?.();
    }
  });

  const openEditLodging = (l: Lodging) => {
    guardNavigation(() => {
      setEditingLodgingId(l.id);
      setLName(l.name);
      setLSpot(l.spot ?? '');
      setLDest(l.destination ?? '');
      setLKind(l.kind);
      setLStatus(l.status);
      setLCheckIn(l.check_in);
      setLCheckOut(l.check_out);
      setLCheckInTime(l.check_in_time ?? '');
      setLCheckOutTime(l.check_out_time ?? '');
      setLAddress(l.address);
      setLConf(l.confirmation_number);
      setLUrl(l.url);
      setLCoords(
        l.latitude !== null && l.longitude !== null
          ? `${l.latitude.toFixed(5)}, ${l.longitude.toFixed(5)}`
          : '',
      );
      setLCost(l.estimated_cost !== null ? l.estimated_cost.toFixed(2) : '');
      setLCurrency(normalizeCurrency(l.currency, homeCurrency()));
      setLAttrs(Object.entries(l.attributes ?? {}).map(([key, value]) => ({ key, value })));
      setLNotes(l.notes);
      setLRequiresRes(Boolean(l.requires_reservation));
      setLLeadVal(l.booking_lead_value ? String(l.booking_lead_value) : '');
      setLLeadUnit(l.booking_lead_unit ?? 'months');
      setLOpenTime(l.booking_open_time ?? '');
      setLBookBy(l.book_by ?? '');
      setShowLodgingCoords(l.latitude !== null && l.longitude !== null);
      setError(null);
      setShowLodgingForm(true);
      lodgingDirty.captureBaseline();
      focusField(lodgingNameInput);
    });
  };

  const handleSpotSelectForLodging = (spotId: string) => {
    setLSpot(spotId);
    if (!spotId) return;
    const s = spotsById().get(spotId);
    if (!s) return;
    if (!lName().trim()) setLName(s.name);
    if (!lDest()) setLDest(s.destination);
    if (!lAddress().trim() && s.address) setLAddress(s.address);
    if (!lUrl().trim() && s.url) setLUrl(s.url);
    if (!lCoords().trim() && s.latitude !== null && s.longitude !== null) {
      setLCoords(`${s.latitude.toFixed(5)}, ${s.longitude.toFixed(5)}`);
    }
    if (s.name.toLowerCase().includes('camp') || s.name.toLowerCase().includes('site ')) {
      setLKind('campground');
    } else if (s.name.toLowerCase().includes('resort')) {
      setLKind('resort');
    }
  };

  const saveLodging = async (): Promise<boolean> => {
    setError(null);
    if (!lName().trim()) {
      setError('Lodging name is required.');
      return false;
    }
    let latitude: number | null = null;
    let longitude: number | null = null;
    if (lCoords().trim()) {
      const parsed = parseCoordinatePair(lCoords());
      if (!parsed) {
        setError('Lodging coordinates must be a valid "lat, lng" pair.');
        return false;
      }
      latitude = parsed.latitude;
      longitude = parsed.longitude;
    }

    const rawCost = lCost().trim();
    const estimatedCost = rawCost ? parseMoneyInput(rawCost) : null;
    if (estimatedCost !== null && (!Number.isFinite(estimatedCost) || estimatedCost < 0)) {
      setError('Estimated cost must be a valid non-negative number.');
      return false;
    }

    setBusy(true);
    try {
      const attributes: Record<string, string> = {};
      for (const pair of lAttrs()) {
        const k = pair.key.trim();
        const v = pair.value.trim();
        if (k && v) attributes[k] = v;
      }

      const parsedLead = lLeadVal().trim() === '' ? null : Math.trunc(Number(lLeadVal()));
      const validLead =
        parsedLead !== null && Number.isFinite(parsedLead) && parsedLead > 0 ? parsedLead : null;

      const id = editingLodgingId();
      const payload = {
        spot: lSpot() || null,
        destination: lDest() || null,
        name: lName().trim(),
        kind: lKind(),
        status: lStatus(),
        check_in: lCheckIn(),
        check_out: lCheckOut(),
        check_in_time: lCheckInTime().trim() || null,
        check_out_time: lCheckOutTime().trim() || null,
        address: lAddress().trim(),
        url: lUrl().trim(),
        confirmation_number: lConf().trim(),
        latitude,
        longitude,
        estimated_cost: estimatedCost,
        currency: lCurrency().trim().toUpperCase() || homeCurrency(),
        attributes,
        notes: lNotes().trim(),
        requires_reservation: lRequiresRes(),
        booking_lead_value: validLead,
        booking_lead_unit: validLead ? lLeadUnit() : null,
        booking_open_time: lOpenTime().trim() || null,
        book_by: lBookBy().trim() || null,
      };
      if (id) {
        const updated = await updateLodging(id, payload);
        const linkedSpot = updated.spot ? spotsById().get(updated.spot) ?? null : null;
        await syncBookingReminderForEntity(
          props.trip,
          'lodging',
          updated,
          linkedSpot,
          props.entries,
        ).catch(() => {});
      } else {
        await createLodging({ trip: props.trip.id, ...payload });
      }
      closeLodgingForm();
      await props.onRefresh();
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save lodging.');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const handleSaveLodging = async (e: SubmitEvent) => {
    e.preventDefault();
    await saveLodging();
  };

  registerUnsavedForm({
    label: () => (editingLodgingId() ? 'Edit Lodging' : 'New Lodging Stay'),
    isDirty: () => showLodgingForm() && lodgingDirty.isDirty(),
    save: saveLodging,
    discard: closeLodgingForm,
  });

  const handleDeleteLodging = async () => {
    const id = editingLodgingId();
    if (!id) return;
    if (
      !(await confirmDialog({
        title: 'Delete Lodging',
        message: `Delete lodging "${lName() || 'this stay'}"?`,
        confirmLabel: 'Delete',
      }))
    ) {
      return;
    }
    setError(null);
    setBusy(true);
    try {
      await deleteLodging(id);
      closeLodgingForm();
      await props.onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete lodging.');
    } finally {
      setBusy(false);
    }
  };

  const handlePromoteLodging = async (l: Lodging) => {
    setError(null);
    setBusy(true);
    try {
      await props.onPromoteLodgingToBudget(l);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add lodging to budget.');
    } finally {
      setBusy(false);
    }
  };

  const openSplitDeposit = (l: Lodging) => {
    const nights = computeLodgingNights(l);
    const oneNight =
      l.estimated_cost !== null && nights > 1 ? roundCents(l.estimated_cost / nights) : null;
    setSplittingLodgingId(l.id);
    setSplitDepositAmt(oneNight !== null ? oneNight.toFixed(2) : '');
    setSplitDepositStatus('spent');
    setSplitDepositDate(new Date().toISOString().slice(0, 10));
    setError(null);
  };

  const handleSubmitSplitDeposit = async (l: Lodging, e: SubmitEvent) => {
    e.preventDefault();
    const dep = parseMoneyInput(splitDepositAmt());
    if (!Number.isFinite(dep) || dep <= 0 || l.estimated_cost === null || dep >= l.estimated_cost) {
      setError(
        `Enter a deposit greater than 0 and less than ${formatCurrency(l.estimated_cost ?? 0, l.currency)}.`,
      );
      return;
    }
    setError(null);
    setBusy(true);
    try {
      await props.onSplitLodgingToBudget(
        l,
        dep,
        splitDepositStatus(),
        splitDepositDate() || null,
      );
      setSplittingLodgingId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to split lodging into budget.');
    } finally {
      setBusy(false);
    }
  };

  const handleAddLodgingBalance = async (l: Lodging, alreadyBudgeted: number) => {
    setError(null);
    setBusy(true);
    try {
      await props.onAddLodgingBalanceToBudget(l, alreadyBudgeted);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add lodging balance to budget.');
    } finally {
      setBusy(false);
    }
  };

  const renderLodgingForm = (inline: boolean) => (
<form class={inline ? "inline-edit-form" : "spot-picker-drawer"} onSubmit={handleSaveLodging}>
            <div class="section-label">
              {editingLodgingId() ? 'Edit Lodging' : 'New Lodging Stay'}
            </div>

            <div class="field">
              <label for="l-name">Lodging Name</label>
              <input
                ref={(el) => {
                  lodgingNameInput = el;
                  focusField(el);
                }}
                id="l-name"
                type="text"
                required
                placeholder="e.g. Caloosa Cove Resort, Burt Lake Site 64W, Airport Fairfield Inn"
                value={lName()}
                onInput={(e) => setLName(e.currentTarget.value)}
              />
            </div>

            <div class="editor-grid">
              <div class="field">
                <label for="l-kind">Type</label>
                <select
                  id="l-kind"
                  class="select-input"
                  value={lKind()}
                  onChange={(e) => setLKind(e.currentTarget.value as LodgingKind)}
                >
                  <For each={Object.entries(LODGING_KIND_LABELS) as Array<[LodgingKind, string]>}>
                    {([val, label]) => <option value={val}>{label}</option>}
                  </For>
                </select>
              </div>
              <div class="field">
                <label for="l-status">Status</label>
                <select
                  id="l-status"
                  class="select-input"
                  value={lStatus()}
                  onChange={(e) => setLStatus(e.currentTarget.value as LodgingStatus)}
                >
                  <option value="planned">Planned</option>
                  <option value="booked">Booked</option>
                  <option value="stayed">Stayed</option>
                  <option value="cancelled">Cancelled</option>
                </select>
              </div>
              <div class="field">
                <label for="l-spot">Link Saved Spot (optional)</label>
                <select
                  id="l-spot"
                  class="select-input"
                  value={lSpot()}
                  onChange={(e) => handleSpotSelectForLodging(e.currentTarget.value)}
                >
                  <option value="">Standalone (one-off stay)</option>
                  <For each={linkedDestSpots()}>
                    {(s) => (
                      <option value={s.id}>
                        {s.name}
                        {destsById().get(s.destination)
                          ? ` (${destsById().get(s.destination)!.name})`
                          : ''}
                      </option>
                    )}
                  </For>
                </select>
              </div>
            </div>

            <div class="editor-grid">
              <div class="field">
                <label for="l-in">Check-in Date</label>
                <input
                  id="l-in"
                  type="date"
                  required
                  value={lCheckIn()}
                  onInput={(e) => setLCheckIn(e.currentTarget.value)}
                />
              </div>
              <div class="field">
                <label for="l-out">Check-out Date</label>
                <input
                  id="l-out"
                  type="date"
                  required
                  value={lCheckOut()}
                  onInput={(e) => setLCheckOut(e.currentTarget.value)}
                />
              </div>
              <div class="field">
                <label for="l-in-time">Check-in Time (optional)</label>
                <input
                  id="l-in-time"
                  type="text"
                  placeholder="e.g. 15:00"
                  value={lCheckInTime()}
                  onInput={(e) => setLCheckInTime(e.currentTarget.value)}
                />
              </div>
              <div class="field">
                <label for="l-out-time">Check-out Time (optional)</label>
                <input
                  id="l-out-time"
                  type="text"
                  placeholder="e.g. 11:00"
                  value={lCheckOutTime()}
                  onInput={(e) => setLCheckOutTime(e.currentTarget.value)}
                />
              </div>
            </div>

            <div class="editor-grid">
              <div class="field">
                <label for="l-conf">Confirmation # (optional)</label>
                <input
                  id="l-conf"
                  type="text"
                  placeholder="e.g. CC-9821"
                  value={lConf()}
                  onInput={(e) => setLConf(e.currentTarget.value)}
                />
              </div>
              <div class="field">
                <label for="l-cost">Total Cost (optional)</label>
                <div class="currency-input-group">
                  <select
                    class="currency-prefix-select"
                    aria-label="Lodging currency"
                    value={normalizeCurrency(lCurrency(), homeCurrency())}
                    onChange={(e) => setLCurrency(e.currentTarget.value)}
                  >
                    <For each={currencyChoices()}>
                      {(code) => (
                        <option value={code}>
                          {getCurrencySymbol(code)} {code}
                        </option>
                      )}
                    </For>
                  </select>
                  <input
                    id="l-cost"
                    type="text"
                    inputMode="decimal"
                    placeholder="0.00"
                    value={lCost()}
                    onInput={(e) => setLCost(e.currentTarget.value)}
                    onBlur={() => setLCost(formatMoneyInput(lCost()))}
                  />
                </div>
              </div>
            </div>

            <div class="editor-grid">
              <div class="field">
                <label for="l-addr">Address (optional)</label>
                <input
                  id="l-addr"
                  type="text"
                  placeholder="Street address or campsite loop"
                  value={lAddress()}
                  onInput={(e) => setLAddress(e.currentTarget.value)}
                />
              </div>
              <div class="field">
                <label for="l-url">Booking URL (optional)</label>
                <input
                  id="l-url"
                  type="url"
                  placeholder="https://…"
                  value={lUrl()}
                  onInput={(e) => setLUrl(e.currentTarget.value)}
                />
              </div>
            </div>

            <div>
              <button
                type="button"
                class="btn btn-sm"
                onClick={() => setShowLodgingCoords((v) => !v)}
              >
                {showLodgingCoords() ? 'Hide Map Pin Picker' : 'Set Map Pin / Coordinates'}
              </button>
              <Show when={showLodgingCoords()}>
                <div style={{ 'margin-top': '10px' }}>
                  <CoordinatePicker
                    id="l-coords"
                    label='Lodging Coordinates (optional "lat, lng" — inherits from Spot/Destination if blank)'
                    coordsText={lCoords()}
                    onChangeText={setLCoords}
                  />
                </div>
              </Show>
            </div>

            <div class="editor-section">
              <div class="toolbar">
                <div class="section-label" style={{ margin: 0 }}>
                  Stay Attributes (optional)
                </div>
                <button
                  type="button"
                  class="btn btn-sm"
                  onClick={() => setLAttrs((prev) => [...prev, { key: '', value: '' }])}
                >
                  <Plus size={14} />
                  Add Attribute
                </button>
              </div>
              <Show when={selectedSpotInheritedAttrs().length > 0}>
                <div class="chip-list" style={{ 'margin-top': '4px' }}>
                  <span class="list-row-sub">Inherited from linked Spot:</span>
                  <For each={selectedSpotInheritedAttrs()}>
                    {([k, v]) => (
                      <span class="pill">
                        {k}: {v}
                      </span>
                    )}
                  </For>
                </div>
              </Show>
              <datalist id="lodging-attr-key-suggestions">
                <For each={suggestedAttrKeys()}>
                  {(k) => <option value={k} />}
                </For>
              </datalist>
              <Show when={lAttrs().length > 0}>
                <div class="condition-rows" style={{ 'margin-top': '8px' }}>
                  <Index each={lAttrs()}>
                    {(pair, idx) => {
                      const valListId = `lodging-attr-val-${idx}`;
                      const suggestedVals = () =>
                        suggestAttributeValues(pair().key, props.lodgings, props.spots);
                      return (
                        <div class="attr-row">
                          <input
                            type="text"
                            class="text-input"
                            list="lodging-attr-key-suggestions"
                            placeholder="Key (e.g. Laundry, Kitchen, Pool)"
                            value={pair().key}
                            onInput={(e) => {
                              const val = e.currentTarget.value;
                              setLAttrs((prev) =>
                                prev.map((item, i) => (i === idx ? { ...item, key: val } : item)),
                              );
                            }}
                          />
                          <input
                            type="text"
                            class="text-input"
                            list={valListId}
                            placeholder="Value (e.g. In-unit, On-site, Full)"
                            value={pair().value}
                            onInput={(e) => {
                              const val = e.currentTarget.value;
                              setLAttrs((prev) =>
                                prev.map((item, i) => (i === idx ? { ...item, value: val } : item)),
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
                            title="Remove attribute"
                            aria-label="Remove attribute"
                            onClick={() => setLAttrs((prev) => prev.filter((_, i) => i !== idx))}
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      );
                    }}
                  </Index>
                </div>
              </Show>
            </div>

            <div class="booking-window-section">
              <div class="booking-window-header">
                <label class="checkbox-label">
                  <input
                    type="checkbox"
                    checked={lRequiresRes()}
                    onChange={(e) => setLRequiresRes(e.currentTarget.checked)}
                  />
                  <span>Requires Advance Reservation / Booking Reminder</span>
                </label>
                <Show when={selectedSpotBookingHint()}>
                  {(hint) => (
                    <span class="pill pill-warm" title="Inherited from linked Spot">
                      Spot default: {hint()}
                    </span>
                  )}
                </Show>
              </div>
              <Show when={lRequiresRes() || Boolean(selectedSpotBookingHint()) || Boolean(lBookBy())}>
                <div class="editor-grid" style={{ 'margin-top': '10px' }}>
                  <div class="field">
                    <label for="l-lead-val">Lead Time Override (optional)</label>
                    <div class="inline-form">
                      <input
                        id="l-lead-val"
                        type="number"
                        min="1"
                        max="3650"
                        step="1"
                        class="text-input compact-input"
                        placeholder="e.g. 6"
                        value={lLeadVal()}
                        onInput={(e) => setLLeadVal(e.currentTarget.value)}
                      />
                      <select
                        class="select-input compact-select"
                        aria-label="Lodging booking lead unit"
                        value={lLeadUnit()}
                        onChange={(e) => setLLeadUnit(e.currentTarget.value as BookingLeadUnit)}
                      >
                        <option value="months" selected={lLeadUnit() === 'months'}>
                          months prior
                        </option>
                        <option value="days" selected={lLeadUnit() === 'days'}>
                          days prior
                        </option>
                      </select>
                    </div>
                  </div>
                  <div class="field">
                    <label for="l-open-time">Opening Time (optional)</label>
                    <input
                      id="l-open-time"
                      type="time"
                      value={lOpenTime()}
                      onInput={(e) => setLOpenTime(e.currentTarget.value)}
                    />
                  </div>
                  <div class="field">
                    <label for="l-book-by">Explicit Book-By Date (overrides lead time)</label>
                    <input
                      id="l-book-by"
                      type="date"
                      value={lBookBy()}
                      onInput={(e) => setLBookBy(e.currentTarget.value)}
                    />
                  </div>
                </div>
              </Show>
            </div>

            <div class="field">
              <label for="l-notes">Notes (Markdown supported)</label>
              <textarea
                id="l-notes"
                class="textarea-input"
                rows={5}
                placeholder="Check-in code, parking instructions, site shade, Wi-Fi…"
                value={lNotes()}
                onInput={(e) => setLNotes(e.currentTarget.value)}
              />
            </div>

            <div class="editor-actions" style={{ 'justify-content': 'space-between' }}>
              <div>
                <Show when={editingLodgingId()}>
                  <button
                    type="button"
                    class="btn btn-sm btn-danger"
                    disabled={busy()}
                    onClick={() => void handleDeleteLodging()}
                  >
                    <Trash2 size={14} />
                    Delete Lodging
                  </button>
                </Show>
              </div>
              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  type="button"
                  class="btn btn-sm"
                  onClick={() => {
                    closeLodgingForm();
                  }}
                >
                  Cancel
                </button>
                <button type="submit" class="btn btn-primary btn-sm" disabled={busy()}>
                  {editingLodgingId() ? 'Save Lodging' : 'Add Lodging'}
                </button>
              </div>
            </div>
          </form>
  );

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
          suggestions={lodgingBookingSuggestions()}
          canEdit={props.canEdit}
          onAcceptSuggestion={(s) => props.onAcceptBookingReminder!(s)}
          onDismissSuggestion={(s) => props.onDismissBookingReminder!(s)}
        />
      </Show>

      <Show when={coverage().totalNights > 0}>
        <div class="readiness-list">
          <Show
            when={
              coverage().uncoveredNights.length === 0 &&
              coverage().overlappingNights.length === 0
            }
            fallback={
              <>
                <For each={coverage().uncoveredRanges}>
                  {(range) => (
                    <div class="readiness-item readiness-warn">
                      <div class="readiness-text">
                        <AlertTriangle size={15} aria-hidden="true" />
                        <span>
                          <strong>
                            {range.nights} night{range.nights === 1 ? '' : 's'}
                          </strong>{' '}
                          without lodging ({range.start} → {range.end})
                        </span>
                      </div>
                      <button
                        type="button"
                        class="btn btn-sm"
                        onClick={() =>
                          openNewLodging({ check_in: range.start, check_out: range.end })
                        }
                      >
                        <Plus size={13} />
                        Add Lodging
                      </button>
                    </div>
                  )}
                </For>
                <For each={coverage().overlappingNights}>
                  {(ov) => (
                    <div class="readiness-item readiness-danger">
                      <div class="readiness-text">
                        <AlertTriangle size={15} aria-hidden="true" />
                        <span>
                          Overlapping lodging on <strong>{ov.date}</strong>:{' '}
                          {ov.lodgings.map((l) => l.name).join(' & ')}
                        </span>
                      </div>
                    </div>
                  )}
                </For>
              </>
            }
          >
            <div class="readiness-item readiness-ok">
              <div class="readiness-text">
                <CheckCircle2 size={15} aria-hidden="true" />
                <span>
                  All <strong>{coverage().totalNights}</strong> trip nights covered by lodging
                </span>
              </div>
            </div>
          </Show>
        </div>
      </Show>

      <div class="card editor-card">
        <div class="toolbar">
          <h3 class="card-title" style={{ margin: 0 }}>
            Lodging ({sortedLodgings().length})
          </h3>
          <div class="header-actions">
            <Show when={props.onOpenAiImport && props.canEdit !== false}>
              <button
                type="button"
                class="btn btn-sm"
                onClick={() => props.onOpenAiImport?.()}
              >
                <Sparkles size={14} />
                Import Confirmation (AI)
              </button>
            </Show>
            <button
              type="button"
              class="btn btn-primary btn-sm"
              onClick={() =>
                showLodgingForm() && !editingLodgingId()
                  ? closeLodgingForm()
                  : openNewLodging()
              }
            >
              <Plus size={14} />
              Add Lodging
            </button>
          </div>
        </div>

        <Show when={showLodgingForm() && !editingLodgingId()}>{renderLodgingForm(false)}</Show>

        <Show
          when={sortedLodgings().length > 0}
          fallback={
            <p class="card-body">
              No lodging added yet. Add hotels, campgrounds, or rentals to anchor your home-base map
              and verify every night is covered.
            </p>
          }
        >
          <div class="list-stack">
            <For each={sortedLodgings()}>
              {(l) => {
                const nights = () => computeLodgingNights(l);
                const linkedSpot = () => (l.spot ? spotsById().get(l.spot) : undefined);
                const effectiveAttrEntries = () =>
                  Object.entries(resolveLodgingAttributes(l, linkedSpot()));
                const budgetInfo = () => lodgingBudgetById().get(l.id) ?? { count: 0, total: 0 };
                const remainingCost = () =>
                  l.estimated_cost !== null && l.estimated_cost > 0
                    ? roundCents(l.estimated_cost - budgetInfo().total)
                    : 0;
                const oneNightCost = () =>
                  l.estimated_cost !== null && nights() > 1
                    ? roundCents(l.estimated_cost / nights())
                    : null;
                const splitBalancePreview = () => {
                  const dep = parseMoneyInput(splitDepositAmt());
                  if (
                    l.estimated_cost === null ||
                    !Number.isFinite(dep) ||
                    dep <= 0 ||
                    dep >= l.estimated_cost
                  ) {
                    return null;
                  }
                  return roundCents(l.estimated_cost - dep);
                };
                return (
                  <Show when={showLodgingForm() && editingLodgingId() === l.id} fallback={
                  <div class="visit-row">
                    <div class="visit-row-header">
                      <div class="list-row-main" style={{ flex: 1 }}>
                        <div class="list-row-title-line">
                          <BedDouble size={15} class="kind-icon" aria-hidden="true" />
                          <Show
                            when={linkedSpot()}
                            fallback={<span class="list-row-title">{l.name}</span>}
                          >
                            {(s) => (
                              <A
                                href={spotHref(s().destination, s().id)}
                                class="list-row-title inline-place-link"
                                title={`Open ${s().name} in Places`}
                              >
                                {l.name}
                              </A>
                            )}
                          </Show>
                          <span class="pill">{LODGING_KIND_LABELS[l.kind]}</span>
                          <span
                            class="pill"
                            classList={{
                              'pill-accent': l.status === 'booked' || l.status === 'stayed',
                              'pill-danger': l.status === 'cancelled',
                            }}
                          >
                            {l.status}
                          </span>
                          <span class="pill pill-warm">
                            {l.check_in} → {l.check_out}
                            {nights() > 0 ? ` · ${nights()}n` : ''}
                          </span>
                          <TimeAgoBadge date={l.check_in} endDate={l.check_out} />
                          <Show when={l.confirmation_number}>
                            <span class="pill">Conf: {l.confirmation_number}</span>
                          </Show>
                          <Show when={l.estimated_cost !== null && l.estimated_cost > 0}>
                            <span class="pill">
                              {formatCurrency(l.estimated_cost!, l.currency)}
                            </span>
                          </Show>
                          <Show when={budgetInfo().count > 0}>
                            <button
                              type="button"
                              class="pill budget-pill-spent"
                              style={{ cursor: 'pointer', border: 'none' }}
                              onClick={() => props.onOpenBudget()}
                              title="View linked expenses in Budget tab"
                            >
                              {l.estimated_cost !== null && remainingCost() > 0.005
                                ? `In Budget: ${formatCurrency(budgetInfo().total, l.currency)} / ${formatCurrency(l.estimated_cost, l.currency)}`
                                : `In Budget: ${formatCurrency(budgetInfo().total, l.currency)}${budgetInfo().count > 1 ? ` (${budgetInfo().count})` : ''}`}
                            </button>
                          </Show>
                        </div>

                        <Show when={l.address || l.url || l.check_in_time || l.check_out_time}>
                          <div class="list-row-sub" style={{ display: 'flex', gap: '10px', 'flex-wrap': 'wrap' }}>
                            <Show when={l.check_in_time}>
                              <span>Check-in {l.check_in_time}</span>
                            </Show>
                            <Show when={l.check_out_time}>
                              <span>Check-out {l.check_out_time}</span>
                            </Show>
                            <Show when={l.address}>
                              <span>{l.address}</span>
                            </Show>
                            <Show when={l.url}>
                              <a
                                href={l.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                class="inline-place-link"
                                style={{ display: 'inline-flex', 'align-items': 'center', gap: '3px' }}
                              >
                                Booking <ExternalLink size={12} />
                              </a>
                            </Show>
                          </div>
                        </Show>
                        <Show when={effectiveAttrEntries().length > 0}>
                          <div class="chip-list" style={{ 'margin-top': '4px' }}>
                            <For each={effectiveAttrEntries()}>
                              {([k, v]) => (
                                <span class="pill">
                                  {k}: {v}
                                </span>
                              )}
                            </For>
                          </div>
                        </Show>
                      </div>

                      <div class="review-controls">
                        <Show
                          when={
                            l.estimated_cost !== null &&
                            l.estimated_cost > 0 &&
                            budgetInfo().count === 0
                          }
                        >
                          <button
                            type="button"
                            class="btn btn-sm"
                            disabled={busy()}
                            onClick={() => void handlePromoteLodging(l)}
                          >
                            <DollarSign size={13} />
                            Add to Budget
                          </button>
                          <button
                            type="button"
                            class="btn btn-sm"
                            disabled={busy()}
                            onClick={() =>
                              splittingLodgingId() === l.id
                                ? setSplittingLodgingId(null)
                                : openSplitDeposit(l)
                            }
                          >
                            Split Deposit
                          </button>
                        </Show>
                        <Show when={budgetInfo().count > 0 && remainingCost() > 0.005}>
                          <button
                            type="button"
                            class="btn btn-sm"
                            disabled={busy()}
                            onClick={() => void handleAddLodgingBalance(l, budgetInfo().total)}
                          >
                            <Plus size={13} />
                            Add Balance ({formatCurrency(remainingCost(), l.currency)})
                          </button>
                        </Show>
                        <button
                          type="button"
                          class="btn btn-sm"
                          onClick={() => openEditLodging(l)}
                        >
                          <Pencil size={13} />
                          Edit
                        </button>
                      </div>
                    </div>

                    <Show when={splittingLodgingId() === l.id}>
                      <form
                        class="spot-picker-drawer"
                        onSubmit={(e) => void handleSubmitSplitDeposit(l, e)}
                      >
                        <div class="toolbar">
                          <div class="section-label" style={{ margin: 0 }}>
                            Split Deposit &amp; Balance (
                            {formatCurrency(l.estimated_cost ?? 0, l.currency)} total)
                          </div>
                          <Show when={oneNightCost() !== null}>
                            <button
                              type="button"
                              class="chip"
                              onClick={() => setSplitDepositAmt(oneNightCost()!.toFixed(2))}
                            >
                              1 night ({formatCurrency(oneNightCost()!, l.currency)})
                            </button>
                          </Show>
                        </div>
                        <div class="editor-grid">
                          <div class="field">
                            <label>Deposit Amount</label>
                            <div class="currency-input-group">
                              <span class="currency-prefix">
                                {getCurrencySymbol(normalizeCurrency(l.currency, homeCurrency()))}
                              </span>
                              <input
                                type="text"
                                inputMode="decimal"
                                required
                                placeholder="0.00"
                                value={splitDepositAmt()}
                                onInput={(e) => setSplitDepositAmt(e.currentTarget.value)}
                                onBlur={() =>
                                  setSplitDepositAmt(formatMoneyInput(splitDepositAmt()))
                                }
                              />
                            </div>
                          </div>
                          <div class="field">
                            <label>Deposit Status</label>
                            <select
                              class="select-input"
                              value={splitDepositStatus()}
                              onChange={(e) =>
                                setSplitDepositStatus(e.currentTarget.value as ExpenseStatus)
                              }
                            >
                              <option value="spent">Spent (Paid)</option>
                              <option value="booked">Booked</option>
                              <option value="estimated">Estimated</option>
                            </select>
                          </div>
                          <div class="field">
                            <label>Deposit Date</label>
                            <input
                              type="date"
                              value={splitDepositDate()}
                              onInput={(e) => setSplitDepositDate(e.currentTarget.value)}
                            />
                          </div>
                        </div>
                        <Show when={splitBalancePreview() !== null}>
                          <div class="list-row-sub">
                            Creates <strong>{l.name} – Deposit</strong> (
                            {formatCurrency(parseMoneyInput(splitDepositAmt()), l.currency)}) and{' '}
                            <strong>{l.name} – Balance</strong> (
                            {formatCurrency(splitBalancePreview()!, l.currency)}, due on{' '}
                            {l.check_in}).
                          </div>
                        </Show>
                        <div class="editor-actions">
                          <button
                            type="button"
                            class="btn btn-sm"
                            onClick={() => setSplittingLodgingId(null)}
                          >
                            Cancel
                          </button>
                          <button type="submit" class="btn btn-primary btn-sm" disabled={busy()}>
                            Create Deposit &amp; Balance
                          </button>
                        </div>
                      </form>
                    </Show>

                    <DocumentQuickBadges
                      documents={(props.documents ?? []).filter((d) => d.lodgings.includes(l.id))}
                      fileToken={props.fileToken ?? ''}
                    />

                    <Show when={l.notes.trim()}>
                      <MarkdownContent content={l.notes} class="visit-row-notes" />
                    </Show>
                  </div>
                  }>{renderLodgingForm(true)}</Show>
                );
              }}
            </For>
          </div>
        </Show>
      </div>
    </div>
  );
}
