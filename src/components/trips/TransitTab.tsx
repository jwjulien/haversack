import {
  AlertTriangle,
  ArrowRight,
  Bus,
  Car,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  DollarSign,
  ExternalLink,
  Home,
  Info,
  MapPin,
  Navigation,
  ParkingSquare,
  Pencil,
  Plane,
  Plus,
  Ship,
  Sparkles,
  TrainFront,
  Trash2,
} from 'lucide-solid';
import { For, Show, createEffect, createMemo, createSignal } from 'solid-js';
import { MarkdownContent } from '@/components/MarkdownContent';
import { TimeAgoBadge } from '@/components/TimeAgoBadge';
import { TripDatePicker } from '@/components/TripDatePicker';
import { BookingRemindersBanner } from '@/components/trips/BookingRemindersBanner';
import { DocumentQuickBadges } from '@/components/trips/DocumentQuickBadges';
import {
  computeBookingReminderSuggestions,
  computeTripLogisticsCoverage,
  formatCurrency,
  formatMoneyInput,
  getCurrencySymbol,
  normalizeCurrency,
  parseCoordinatePair,
  parseMoneyInput,
  sortLodgings,
  sortTransits,
  type BookingLeadUnit,
  type BookingReminderSuggestion,
  type Expense,
  type Lodging,
  type Transit,
  type TransitMode,
  type TransitStatus,
  type TripDocument,
  type TripEntry,
} from '@/engine';
import { syncBookingReminderForEntity } from '@/lib/booking-sync';
import { confirmDialog } from '@/lib/confirm-dialog';
import { focusField } from '@/lib/focus';
import { createTransit, deleteTransit, updateTransit } from '@/lib/pb-logistics';
import { activeHousehold, activeHouseholdId } from '@/lib/pb-households';
import type { TripRecord } from '@/lib/pb-trips';
import {
  createFormDirtyTracker,
  guardNavigation,
  registerUnsavedForm,
} from '@/lib/unsaved-guard';

export interface TransitPrefill {
  mode?: TransitMode;
  title?: string;
  departure_date?: string | null;
  arrival_date?: string | null;
  from_lodging?: string | null;
  to_lodging?: string | null;
  origin_name?: string;
  destination_name?: string;
}

export interface TransitTabProps {
  trip: TripRecord;
  lodgings: Lodging[];
  transits: Transit[];
  expenses: Expense[];
  entries?: TripEntry[];
  canEdit?: boolean;
  documents?: TripDocument[];
  fileToken?: string;
  prefill?: TransitPrefill | null;
  onPrefillConsumed?: () => void;
  onAcceptBookingReminder?: (suggestion: BookingReminderSuggestion) => Promise<void>;
  onDismissBookingReminder?: (suggestion: BookingReminderSuggestion) => Promise<void>;
  onPromoteTransitToBudget: (transit: Transit) => Promise<void>;
  onOpenBudget: () => void;
  onOpenAiImport?: () => void;
  onRefresh: () => Promise<void>;
}

const COMMON_CURRENCIES = ['USD', 'GBP', 'EUR', 'CAD', 'MXN', 'JPY', 'AUD', 'CHF', 'NZD', 'ISK'];

export const TRANSIT_MODE_LABELS: Record<TransitMode, string> = {
  flight: 'Flight',
  drive: 'Drive',
  rental_car: 'Rental Car',
  ferry: 'Ferry',
  train: 'Train',
  bus: 'Bus',
  shuttle: 'Shuttle / Taxi',
  parking: 'Parking',
  other: 'Other',
};

export function TransitModeIcon(props: { mode: TransitMode; size?: number }) {
  const s = () => props.size ?? 15;
  switch (props.mode) {
    case 'flight':
      return <Plane size={s()} class="kind-icon" aria-hidden="true" />;
    case 'ferry':
      return <Ship size={s()} class="kind-icon" aria-hidden="true" />;
    case 'train':
      return <TrainFront size={s()} class="kind-icon" aria-hidden="true" />;
    case 'bus':
      return <Bus size={s()} class="kind-icon" aria-hidden="true" />;
    case 'parking':
      return <ParkingSquare size={s()} class="kind-icon" aria-hidden="true" />;
    case 'drive':
    case 'rental_car':
    case 'shuttle':
      return <Car size={s()} class="kind-icon" aria-hidden="true" />;
    default:
      return <Navigation size={s()} class="kind-icon" aria-hidden="true" />;
  }
}

export function TransitTab(props: TransitTabProps) {
  const [error, setError] = createSignal<string | null>(null);
  const [busy, setBusy] = createSignal(false);

  const [showTransitForm, setShowTransitForm] = createSignal(false);
  const [editingTransitId, setEditingTransitId] = createSignal<string | null>(null);
  const [tMode, setTMode] = createSignal<TransitMode>('flight');
  const [tHousehold, setTHousehold] = createSignal<string>('');
  const [tTitle, setTTitle] = createSignal('');
  const [tStatus, setTStatus] = createSignal<TransitStatus>('planned');
  const [tDepDate, setTDepDate] = createSignal('');
  const [tDepTime, setTDepTime] = createSignal('');
  const [tArrDate, setTArrDate] = createSignal('');
  const [tArrTime, setTArrTime] = createSignal('');
  const [tOrder, setTOrder] = createSignal('1');
  const [tFromLodging, setTFromLodging] = createSignal('');
  const [tToLodging, setTToLodging] = createSignal('');
  const [tOriginName, setTOriginName] = createSignal('');
  const [tOriginCoords, setTOriginCoords] = createSignal('');
  const [tDestName, setTDestName] = createSignal('');
  const [tDestCoords, setTDestCoords] = createSignal('');
  const [tCarrier, setTCarrier] = createSignal('');
  const [tRef, setTRef] = createSignal('');
  const [tUrl, setTUrl] = createSignal('');
  const [tCost, setTCost] = createSignal('');
  const [tCurrency, setTCurrency] = createSignal(props.trip.home_currency || 'USD');
  const [tNotes, setTNotes] = createSignal('');
  const [tRequiresRes, setTRequiresRes] = createSignal(false);
  const [tLeadVal, setTLeadVal] = createSignal('');
  const [tLeadUnit, setTLeadUnit] = createSignal<BookingLeadUnit>('days');
  const [tOpenTime, setTOpenTime] = createSignal('');
  const [tBookBy, setTBookBy] = createSignal('');
  const [showCoords, setShowCoords] = createSignal(false);
  let transitTitleInput: HTMLInputElement | undefined;

  const hasHomeCoords = createMemo(() => {
    const hh = activeHousehold();
    return (
      hh?.home_latitude !== null &&
      hh?.home_latitude !== undefined &&
      hh?.home_longitude !== null &&
      hh?.home_longitude !== undefined
    );
  });

  const sortedLodgings = createMemo(() => sortLodgings(props.lodgings));
  const sortedTransits = createMemo(() => sortTransits(props.transits));
  const lodgingsById = createMemo(() => new Map(props.lodgings.map((l) => [l.id, l])));
  const homeCurrency = createMemo(() => normalizeCurrency(props.trip.home_currency));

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

  const coverage = createMemo(() =>
    computeTripLogisticsCoverage(props.trip, props.lodgings, props.transits),
  );

  const budgetedTransitIds = createMemo(
    () => new Set(props.expenses.map((e) => e.transit).filter((v): v is string => Boolean(v))),
  );

  const transitDirty = createFormDirtyTracker(() => ({
    mode: tMode(),
    title: tTitle(),
    status: tStatus(),
    depDate: tDepDate(),
    depTime: tDepTime(),
    arrDate: tArrDate(),
    arrTime: tArrTime(),
    order: tOrder(),
    fromLodging: tFromLodging(),
    toLodging: tToLodging(),
    originName: tOriginName(),
    originCoords: tOriginCoords(),
    destName: tDestName(),
    destCoords: tDestCoords(),
    carrier: tCarrier(),
    ref: tRef(),
    url: tUrl(),
    cost: tCost(),
    currency: tCurrency(),
    notes: tNotes(),
    requiresRes: tRequiresRes(),
    leadVal: tLeadVal(),
    leadUnit: tLeadUnit(),
    openTime: tOpenTime(),
    bookBy: tBookBy(),
  }));

  const transitBookingSuggestions = createMemo(() =>
    computeBookingReminderSuggestions(
      props.trip,
      [],
      props.transits,
      [],
      new Map(),
      props.entries ?? [],
    ),
  );

  const closeTransitForm = () => {
    setShowTransitForm(false);
    setEditingTransitId(null);
    transitDirty.clearBaseline();
  };

  const openNewTransit = (prefill?: TransitPrefill) => {
    guardNavigation(() => {
      setEditingTransitId(null);
      setTMode(prefill?.mode ?? 'flight');
      setTHousehold('');
      setTTitle(prefill?.title ?? '');
      setTStatus('planned');
      setTDepDate(prefill?.departure_date ?? props.trip.start ?? '');
      setTDepTime('');
      setTArrDate(prefill?.arrival_date ?? prefill?.departure_date ?? props.trip.start ?? '');
      setTArrTime('');
      setTOrder(String(props.transits.length + 1));
      setTFromLodging(prefill?.from_lodging ?? '');
      setTToLodging(prefill?.to_lodging ?? '');
      setTOriginName(prefill?.origin_name ?? '');
      setTOriginCoords('');
      setTDestName(prefill?.destination_name ?? '');
      setTDestCoords('');
      setTCarrier('');
      setTRef('');
      setTUrl('');
      setTCost('');
      setTCurrency(homeCurrency());
      setTNotes('');
      setTRequiresRes(false);
      setTLeadVal('');
      setTLeadUnit('days');
      setTOpenTime('');
      setTBookBy('');
      setShowCoords(false);
      setError(null);
      setShowTransitForm(true);
      transitDirty.captureBaseline();
      focusField(transitTitleInput);
    });
  };

  createEffect(() => {
    const pf = props.prefill;
    if (pf) {
      openNewTransit(pf);
      props.onPrefillConsumed?.();
    }
  });

  const openEditTransit = (t: Transit) => {
    guardNavigation(() => {
      setEditingTransitId(t.id);
      setTMode(t.mode);
      setTHousehold(t.household ?? '');
      setTTitle(t.title);
      setTStatus(t.status);
      setTDepDate(t.departure_date ?? '');
      setTDepTime(t.departure_time ?? '');
      setTArrDate(t.arrival_date ?? '');
      setTArrTime(t.arrival_time ?? '');
      setTOrder(String(t.sort_order));
      setTFromLodging(t.from_lodging ?? '');
      setTToLodging(t.to_lodging ?? '');
      setTOriginName(t.origin_name);
      setTOriginCoords(
        t.origin_lat !== null && t.origin_lng !== null
          ? `${t.origin_lat.toFixed(5)}, ${t.origin_lng.toFixed(5)}`
          : '',
      );
      setTDestName(t.destination_name);
      setTDestCoords(
        t.destination_lat !== null && t.destination_lng !== null
          ? `${t.destination_lat.toFixed(5)}, ${t.destination_lng.toFixed(5)}`
          : '',
      );
      setTCarrier(t.carrier);
      setTRef(t.reference_number);
      setTUrl(t.url);
      setTCost(t.estimated_cost !== null ? t.estimated_cost.toFixed(2) : '');
      setTCurrency(normalizeCurrency(t.currency, homeCurrency()));
      setTNotes(t.notes);
      setTRequiresRes(Boolean(t.requires_reservation));
      setTLeadVal(t.booking_lead_value ? String(t.booking_lead_value) : '');
      setTLeadUnit(t.booking_lead_unit ?? 'days');
      setTOpenTime(t.booking_open_time ?? '');
      setTBookBy(t.book_by ?? '');
      setShowCoords(
        t.origin_lat !== null ||
          t.origin_lng !== null ||
          t.destination_lat !== null ||
          t.destination_lng !== null,
      );
      setError(null);
      setShowTransitForm(true);
      transitDirty.captureBaseline();
      focusField(transitTitleInput);
    });
  };

  const saveTransit = async (): Promise<boolean> => {
    setError(null);
    if (!tTitle().trim()) {
      setError('Transit title is required.');
      return false;
    }

    let originLat: number | null = null;
    let originLng: number | null = null;
    if (tOriginCoords().trim()) {
      const parsed = parseCoordinatePair(tOriginCoords());
      if (!parsed) {
        setError('Origin coordinates must be a valid "lat, lng" pair.');
        return false;
      }
      originLat = parsed.latitude;
      originLng = parsed.longitude;
    }

    let destLat: number | null = null;
    let destLng: number | null = null;
    if (tDestCoords().trim()) {
      const parsed = parseCoordinatePair(tDestCoords());
      if (!parsed) {
        setError('Destination coordinates must be a valid "lat, lng" pair.');
        return false;
      }
      destLat = parsed.latitude;
      destLng = parsed.longitude;
    }

    const rawCost = tCost().trim();
    const estimatedCost = rawCost ? parseMoneyInput(rawCost) : null;
    if (estimatedCost !== null && (!Number.isFinite(estimatedCost) || estimatedCost < 0)) {
      setError('Estimated cost must be a valid non-negative number.');
      return false;
    }

    const sortOrder = Number(tOrder());

    setBusy(true);
    try {
      const parsedLead = tLeadVal().trim() === '' ? null : Math.trunc(Number(tLeadVal()));
      const validLead =
        parsedLead !== null && Number.isFinite(parsedLead) && parsedLead > 0 ? parsedLead : null;

      const id = editingTransitId();
      const payload = {
        household: tHousehold() || null,
        mode: tMode(),
        title: tTitle().trim(),
        status: tStatus(),
        departure_date: tDepDate() || null,
        departure_time: tDepTime().trim() || null,
        arrival_date: tArrDate() || null,
        arrival_time: tArrTime().trim() || null,
        sort_order: Number.isFinite(sortOrder) ? sortOrder : 1,
        from_lodging: tFromLodging() || null,
        to_lodging: tToLodging() || null,
        origin_name: tOriginName().trim(),
        origin_lat: originLat,
        origin_lng: originLng,
        destination_name: tDestName().trim(),
        destination_lat: destLat,
        destination_lng: destLng,
        carrier: tCarrier().trim(),
        reference_number: tRef().trim(),
        url: tUrl().trim(),
        estimated_cost: estimatedCost,
        currency: tCurrency().trim().toUpperCase() || homeCurrency(),
        notes: tNotes().trim(),
        requires_reservation: tRequiresRes(),
        booking_lead_value: validLead,
        booking_lead_unit: validLead ? tLeadUnit() : null,
        booking_open_time: tOpenTime().trim() || null,
        book_by: tBookBy().trim() || null,
      };
      if (id) {
        const updated = await updateTransit(id, payload);
        await syncBookingReminderForEntity(
          props.trip,
          'transit',
          updated,
          null,
          props.entries,
        ).catch(() => {});
      } else {
        await createTransit({ trip: props.trip.id, ...payload });
      }
      closeTransitForm();
      await props.onRefresh();
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save transit.');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const handleSaveTransit = async (e: SubmitEvent) => {
    e.preventDefault();
    await saveTransit();
  };

  registerUnsavedForm({
    label: () => (editingTransitId() ? 'Edit Transit Leg' : 'New Transit Leg'),
    isDirty: () => showTransitForm() && transitDirty.isDirty(),
    save: saveTransit,
    discard: closeTransitForm,
  });

  const handleDeleteTransit = async () => {
    const id = editingTransitId();
    if (!id) return;
    if (
      !(await confirmDialog({
        title: 'Delete Transit Leg',
        message: `Delete transit leg "${tTitle() || 'this leg'}"?`,
        confirmLabel: 'Delete',
      }))
    ) {
      return;
    }
    setError(null);
    setBusy(true);
    try {
      await deleteTransit(id);
      closeTransitForm();
      await props.onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete transit.');
    } finally {
      setBusy(false);
    }
  };

  const handlePromoteTransit = async (t: Transit) => {
    setError(null);
    setBusy(true);
    try {
      await props.onPromoteTransitToBudget(t);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add transit to budget.');
    } finally {
      setBusy(false);
    }
  };

  const renderTransitForm = (inline: boolean) => (
<form class={inline ? "inline-edit-form" : "spot-picker-drawer"} onSubmit={handleSaveTransit}>
            <div class="section-label">
              {editingTransitId() ? 'Edit Transit Leg' : 'New Transit Leg'}
            </div>

            <div class="field">
              <label for="t-title">Title</label>
              <input
                ref={(el) => {
                  transitTitleInput = el;
                  focusField(el);
                }}
                id="t-title"
                type="text"
                required
                placeholder="e.g. Delta MBS → FLL, Hertz Rental Car, MBS Airport Parking"
                value={tTitle()}
                onInput={(e) => setTTitle(e.currentTarget.value)}
              />
            </div>

            <div class="transit-meta-grid">
              <div class="field">
                <label for="t-mode">Mode</label>
                <select
                  id="t-mode"
                  class="select-input"
                  value={tMode()}
                  onChange={(e) => setTMode(e.currentTarget.value as TransitMode)}
                >
                  <For each={Object.entries(TRANSIT_MODE_LABELS) as Array<[TransitMode, string]>}>
                    {([val, label]) => <option value={val}>{label}</option>}
                  </For>
                </select>
              </div>
              <div class="field">
                <label for="t-status">Status</label>
                <select
                  id="t-status"
                  class="select-input"
                  value={tStatus()}
                  onChange={(e) => setTStatus(e.currentTarget.value as TransitStatus)}
                >
                  <option value="planned">Planned</option>
                  <option value="booked">Booked</option>
                  <option value="completed">Completed</option>
                  <option value="cancelled">Cancelled</option>
                </select>
              </div>
              <div class="field">
                <label for="t-household">Applies To</label>
                <select
                  id="t-household"
                  class="select-input"
                  value={tHousehold()}
                  onChange={(e) => setTHousehold(e.currentTarget.value)}
                >
                  <option value="">All Trip Members (Shared)</option>
                  <Show when={activeHouseholdId()}>
                    {(hhId) => (
                      <option value={hhId()}>
                        {activeHousehold()?.name ?? 'My Household'} only
                      </option>
                    )}
                  </Show>
                </select>
              </div>
              <div class="field">
                <label for="t-order">Leg Order</label>
                <input
                  id="t-order"
                  type="number"
                  min="1"
                  value={tOrder()}
                  onInput={(e) => setTOrder(e.currentTarget.value)}
                />
              </div>
            </div>

            <div class="transit-route-split">
              <div class="transit-endpoint-card">
                <div class="transit-endpoint-header">
                  <span class="transit-endpoint-title">Departure</span>
                  <Show when={hasHomeCoords()}>
                    <button
                      type="button"
                      class="btn btn-sm transit-home-btn"
                      onClick={() => {
                        const hh = activeHousehold();
                        if (hh && hh.home_latitude !== null && hh.home_longitude !== null) {
                          if (!tOriginName().trim()) setTOriginName(hh.home_label || 'Home');
                          setTOriginCoords(
                            `${hh.home_latitude.toFixed(5)}, ${hh.home_longitude.toFixed(5)}`,
                          );
                          setShowCoords(true);
                        }
                      }}
                    >
                      <Home size={12} aria-hidden="true" />
                      Use Home
                    </button>
                  </Show>
                </div>

                <div class="transit-datetime-row">
                  <div class="field">
                    <label for="t-dep-date">Date</label>
                    <TripDatePicker
                      id="t-dep-date"
                      value={tDepDate()}
                      onChange={setTDepDate}
                      tripStart={props.trip.start}
                      tripEnd={props.trip.end}
                    />
                  </div>
                  <div class="field">
                    <label for="t-dep-time">Time</label>
                    <input
                      id="t-dep-time"
                      type="text"
                      placeholder="e.g. 08:15"
                      value={tDepTime()}
                      onInput={(e) => setTDepTime(e.currentTarget.value)}
                    />
                  </div>
                </div>

                <div class="field">
                  <label for="t-orig">Origin (e.g. MBS, Home)</label>
                  <input
                    id="t-orig"
                    type="text"
                    placeholder="Airport, station, or town"
                    value={tOriginName()}
                    onInput={(e) => setTOriginName(e.currentTarget.value)}
                  />
                </div>

                <Show when={sortedLodgings().length > 0}>
                  <div class="field">
                    <label for="t-from-l">From Lodging (optional)</label>
                    <select
                      id="t-from-l"
                      class="select-input"
                      value={tFromLodging()}
                      onChange={(e) => setTFromLodging(e.currentTarget.value)}
                    >
                      <option value="">None</option>
                      <For each={sortedLodgings()}>
                        {(l) => (
                          <option value={l.id}>
                            {l.name} ({l.check_in})
                          </option>
                        )}
                      </For>
                    </select>
                  </div>
                </Show>

                <Show when={showCoords()}>
                  <div class="field">
                    <label for="t-orig-coords">Origin Coordinates ("lat, lng")</label>
                    <input
                      id="t-orig-coords"
                      type="text"
                      placeholder="e.g. 43.5329, -84.0796"
                      value={tOriginCoords()}
                      onInput={(e) => setTOriginCoords(e.currentTarget.value)}
                    />
                  </div>
                </Show>
              </div>

              <div class="transit-route-arrow" aria-hidden="true">
                <ArrowRight size={18} />
              </div>

              <div class="transit-endpoint-card">
                <div class="transit-endpoint-header">
                  <span class="transit-endpoint-title">Arrival</span>
                  <Show when={hasHomeCoords()}>
                    <button
                      type="button"
                      class="btn btn-sm transit-home-btn"
                      onClick={() => {
                        const hh = activeHousehold();
                        if (hh && hh.home_latitude !== null && hh.home_longitude !== null) {
                          if (!tDestName().trim()) setTDestName(hh.home_label || 'Home');
                          setTDestCoords(
                            `${hh.home_latitude.toFixed(5)}, ${hh.home_longitude.toFixed(5)}`,
                          );
                          setShowCoords(true);
                        }
                      }}
                    >
                      <Home size={12} aria-hidden="true" />
                      Use Home
                    </button>
                  </Show>
                </div>

                <div class="transit-datetime-row">
                  <div class="field">
                    <label for="t-arr-date">Date</label>
                    <TripDatePicker
                      id="t-arr-date"
                      value={tArrDate()}
                      onChange={setTArrDate}
                      tripStart={props.trip.start}
                      tripEnd={props.trip.end}
                      fallbackMonthDate={tDepDate()}
                    />
                  </div>
                  <div class="field">
                    <label for="t-arr-time">Time</label>
                    <input
                      id="t-arr-time"
                      type="text"
                      placeholder="e.g. 11:45"
                      value={tArrTime()}
                      onInput={(e) => setTArrTime(e.currentTarget.value)}
                    />
                  </div>
                </div>

                <div class="field">
                  <label for="t-dest">Destination (e.g. FLL, Islamorada)</label>
                  <input
                    id="t-dest"
                    type="text"
                    placeholder="Airport, station, or lodging"
                    value={tDestName()}
                    onInput={(e) => setTDestName(e.currentTarget.value)}
                  />
                </div>

                <Show when={sortedLodgings().length > 0}>
                  <div class="field">
                    <label for="t-to-l">To Lodging (optional)</label>
                    <select
                      id="t-to-l"
                      class="select-input"
                      value={tToLodging()}
                      onChange={(e) => setTToLodging(e.currentTarget.value)}
                    >
                      <option value="">None</option>
                      <For each={sortedLodgings()}>
                        {(l) => (
                          <option value={l.id}>
                            {l.name} ({l.check_in})
                          </option>
                        )}
                      </For>
                    </select>
                  </div>
                </Show>

                <Show when={showCoords()}>
                  <div class="field">
                    <label for="t-dest-coords">Destination Coordinates ("lat, lng")</label>
                    <input
                      id="t-dest-coords"
                      type="text"
                      placeholder="e.g. 26.0726, -80.1527"
                      value={tDestCoords()}
                      onInput={(e) => setTDestCoords(e.currentTarget.value)}
                    />
                  </div>
                </Show>
              </div>
            </div>

            <div class="transit-coords-toggle-row">
              <button
                type="button"
                class="transit-coords-toggle"
                aria-expanded={showCoords()}
                onClick={() => setShowCoords((v) => !v)}
              >
                <Show when={showCoords()} fallback={<ChevronRight size={14} aria-hidden="true" />}>
                  <ChevronDown size={14} aria-hidden="true" />
                </Show>
                <MapPin size={13} aria-hidden="true" />
                <span>
                  {showCoords()
                    ? 'Hide custom coordinates'
                    : tOriginCoords().trim() || tDestCoords().trim()
                      ? 'Show custom coordinates (set)'
                      : 'Custom coordinates (optional)'}
                </span>
              </button>
            </div>

            <div class="transit-booking-grid">
              <div class="field">
                <label for="t-carrier">Carrier / Agency (optional)</label>
                <input
                  id="t-carrier"
                  type="text"
                  placeholder="e.g. Delta, Hertz, CalMac"
                  value={tCarrier()}
                  onInput={(e) => setTCarrier(e.currentTarget.value)}
                />
              </div>
              <div class="field">
                <label for="t-ref">Flight / Confirmation # (optional)</label>
                <input
                  id="t-ref"
                  type="text"
                  placeholder="e.g. DL 412 · ABC123"
                  value={tRef()}
                  onInput={(e) => setTRef(e.currentTarget.value)}
                />
              </div>
              <div class="field">
                <label for="t-cost">Estimated Cost (optional)</label>
                <div class="currency-input-group">
                  <select
                    class="currency-prefix-select"
                    aria-label="Transit currency"
                    value={normalizeCurrency(tCurrency(), homeCurrency())}
                    onChange={(e) => setTCurrency(e.currentTarget.value)}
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
                    id="t-cost"
                    type="text"
                    inputMode="decimal"
                    placeholder="0.00"
                    value={tCost()}
                    onInput={(e) => setTCost(e.currentTarget.value)}
                    onBlur={() => setTCost(formatMoneyInput(tCost()))}
                  />
                </div>
              </div>
              <div class="field">
                <label for="t-url">Booking URL (optional)</label>
                <input
                  id="t-url"
                  type="url"
                  placeholder="https://…"
                  value={tUrl()}
                  onInput={(e) => setTUrl(e.currentTarget.value)}
                />
              </div>
            </div>

            <div class="booking-window-section">
              <label class="checkbox-label">
                <input
                  type="checkbox"
                  checked={tRequiresRes()}
                  onChange={(e) => setTRequiresRes(e.currentTarget.checked)}
                />
                <span>Requires Advance Reservation / Booking Reminder</span>
              </label>
              <Show when={tRequiresRes() || Boolean(tBookBy())}>
                <div class="editor-grid" style={{ 'margin-top': '10px' }}>
                  <div class="field">
                    <label for="t-lead-val">Booking Lead Time</label>
                    <div class="inline-form">
                      <input
                        id="t-lead-val"
                        type="number"
                        min="1"
                        max="3650"
                        step="1"
                        class="text-input compact-input"
                        placeholder="e.g. 90"
                        value={tLeadVal()}
                        onInput={(e) => setTLeadVal(e.currentTarget.value)}
                      />
                      <select
                        class="select-input compact-select"
                        aria-label="Transit booking lead unit"
                        value={tLeadUnit()}
                        onChange={(e) => setTLeadUnit(e.currentTarget.value as BookingLeadUnit)}
                      >
                        <option value="days" selected={tLeadUnit() === 'days'}>
                          days prior
                        </option>
                        <option value="months" selected={tLeadUnit() === 'months'}>
                          months prior
                        </option>
                      </select>
                    </div>
                  </div>
                  <div class="field">
                    <label for="t-open-time">Opening Time (optional)</label>
                    <input
                      id="t-open-time"
                      type="time"
                      value={tOpenTime()}
                      onInput={(e) => setTOpenTime(e.currentTarget.value)}
                    />
                  </div>
                  <div class="field">
                    <label for="t-book-by">Explicit Book-By Date (overrides lead time)</label>
                    <TripDatePicker
                      id="t-book-by"
                      value={tBookBy()}
                      onChange={setTBookBy}
                      tripStart={props.trip.start}
                      tripEnd={props.trip.end}
                    />
                  </div>
                </div>
              </Show>
            </div>

            <div class="field">
              <label for="t-notes">Notes (Markdown supported)</label>
              <textarea
                id="t-notes"
                class="textarea-input"
                rows={4}
                placeholder="Terminal, baggage allowance, rental pickup counter, parking lot…"
                value={tNotes()}
                onInput={(e) => setTNotes(e.currentTarget.value)}
              />
            </div>

            <div class="editor-actions" style={{ 'justify-content': 'space-between' }}>
              <div>
                <Show when={editingTransitId()}>
                  <button
                    type="button"
                    class="btn btn-sm btn-danger"
                    disabled={busy()}
                    onClick={() => void handleDeleteTransit()}
                  >
                    <Trash2 size={14} />
                    Delete Transit
                  </button>
                </Show>
              </div>
              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  type="button"
                  class="btn btn-sm"
                  onClick={() => {
                    closeTransitForm();
                  }}
                >
                  Cancel
                </button>
                <button type="submit" class="btn btn-primary btn-sm" disabled={busy()}>
                  {editingTransitId() ? 'Save Transit' : 'Add Transit'}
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
          suggestions={transitBookingSuggestions()}
          canEdit={props.canEdit}
          onAcceptSuggestion={(s) => props.onAcceptBookingReminder!(s)}
          onDismissSuggestion={(s) => props.onDismissBookingReminder!(s)}
        />
      </Show>

      <Show when={coverage().totalNights > 0 || sortedLodgings().length > 0}>
        <div class="readiness-list">
          <For each={coverage().interStayGaps}>
            {(gap) => (
              <div class="readiness-item readiness-warn">
                <div class="readiness-text">
                  <AlertTriangle size={15} aria-hidden="true" />
                  <span>
                    No transit planned between <strong>{gap.from.name}</strong> →{' '}
                    <strong>{gap.to.name}</strong> ({gap.date})
                  </span>
                </div>
                <button
                  type="button"
                  class="btn btn-sm"
                  onClick={() =>
                    openNewTransit({
                      mode: 'drive',
                      title: `${gap.from.name} → ${gap.to.name}`,
                      departure_date: gap.date,
                      arrival_date: gap.to.check_in,
                      from_lodging: gap.from.id,
                      to_lodging: gap.to.id,
                      origin_name: gap.from.name,
                      destination_name: gap.to.name,
                    })
                  }
                >
                  <Plus size={13} />
                  Add Transit
                </button>
              </div>
            )}
          </For>

          <Show when={coverage().missingArrivalTransit}>
            <div class="readiness-item readiness-hint">
              <div class="readiness-text">
                <Info size={15} aria-hidden="true" />
                <span>
                  No arrival transit logged for{' '}
                  <strong>{coverage().firstLodging?.check_in ?? props.trip.start}</strong>
                  {coverage().firstLodging ? ` (to ${coverage().firstLodging!.name})` : ''}
                </span>
              </div>
              <button
                type="button"
                class="btn btn-sm"
                onClick={() =>
                  openNewTransit({
                    mode: 'flight',
                    departure_date: coverage().firstLodging?.check_in ?? props.trip.start,
                    arrival_date: coverage().firstLodging?.check_in ?? props.trip.start,
                    to_lodging: coverage().firstLodging?.id ?? null,
                    destination_name: coverage().firstLodging?.name ?? '',
                  })
                }
              >
                <Plus size={13} />
                Add Arrival
              </button>
            </div>
          </Show>

          <Show when={coverage().missingReturnTransit}>
            <div class="readiness-item readiness-hint">
              <div class="readiness-text">
                <Info size={15} aria-hidden="true" />
                <span>
                  No return transit logged for{' '}
                  <strong>{coverage().lastLodging?.check_out ?? props.trip.end}</strong>
                  {coverage().lastLodging ? ` (from ${coverage().lastLodging!.name})` : ''}
                </span>
              </div>
              <button
                type="button"
                class="btn btn-sm"
                onClick={() =>
                  openNewTransit({
                    mode: 'flight',
                    departure_date: coverage().lastLodging?.check_out ?? props.trip.end,
                    arrival_date: coverage().lastLodging?.check_out ?? props.trip.end,
                    from_lodging: coverage().lastLodging?.id ?? null,
                    origin_name: coverage().lastLodging?.name ?? '',
                  })
                }
              >
                <Plus size={13} />
                Add Return
              </button>
            </div>
          </Show>

          <Show
            when={
              coverage().interStayGaps.length === 0 &&
              !coverage().missingArrivalTransit &&
              !coverage().missingReturnTransit &&
              sortedLodgings().length > 0
            }
          >
            <div class="readiness-item readiness-ok">
              <div class="readiness-text">
                <CheckCircle2 size={15} aria-hidden="true" />
                <span>Arrival, transfers, and return transit all accounted for</span>
              </div>
            </div>
          </Show>
        </div>
      </Show>

      <div class="card editor-card">
        <div class="toolbar">
          <h3 class="card-title" style={{ margin: 0 }}>
            Transit ({sortedTransits().length})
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
                showTransitForm() && !editingTransitId()
                  ? closeTransitForm()
                  : openNewTransit()
              }
            >
              <Plus size={14} />
              Add Transit
            </button>
          </div>
        </div>

        <Show when={showTransitForm() && !editingTransitId()}>{renderTransitForm(false)}</Show>

        <Show
          when={sortedTransits().length > 0}
          fallback={
            <p class="card-body">
              No transit legs added yet. Track flights, drives, rental cars, ferries, or airport
              parking here—multi-leg journeys can be added as separate legs in sequence.
            </p>
          }
        >
          <div class="list-stack">
            <For each={sortedTransits()}>
              {(t) => {
                const fromLabel = () =>
                  t.origin_name || (t.from_lodging ? lodgingsById().get(t.from_lodging)?.name : '');
                const toLabel = () =>
                  t.destination_name ||
                  (t.to_lodging ? lodgingsById().get(t.to_lodging)?.name : '');
                return (
                  <Show when={showTransitForm() && editingTransitId() === t.id} fallback={
                  <div class="visit-row">
                    <div class="visit-row-header">
                      <div class="list-row-main" style={{ flex: 1 }}>
                        <div class="list-row-title-line">
                          <TransitModeIcon mode={t.mode} />
                          <span class="list-row-title">{t.title}</span>
                          <span class="pill">{TRANSIT_MODE_LABELS[t.mode]}</span>
                          <span
                            class="pill"
                            classList={{
                              'pill-accent': t.status === 'booked' || t.status === 'completed',
                              'pill-danger': t.status === 'cancelled',
                            }}
                          >
                            {t.status}
                          </span>
                          <Show when={t.departure_date}>
                            <span class="pill pill-warm">
                              {t.departure_date}
                              {t.departure_time ? ` · ${t.departure_time}` : ''}
                              {t.arrival_date && t.arrival_date !== t.departure_date
                                ? ` → ${t.arrival_date}`
                                : ''}
                              {t.arrival_time ? ` (${t.arrival_time})` : ''}
                            </span>
                            <TimeAgoBadge date={t.departure_date} endDate={t.arrival_date} />
                          </Show>
                          <Show when={t.carrier || t.reference_number}>
                            <span class="pill">
                              {[t.carrier, t.reference_number].filter(Boolean).join(' · ')}
                            </span>
                          </Show>
                          <Show when={t.estimated_cost !== null && t.estimated_cost > 0}>
                            <span class="pill">
                              {formatCurrency(t.estimated_cost!, t.currency)}
                            </span>
                          </Show>
                          <Show when={budgetedTransitIds().has(t.id)}>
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

                        <Show when={fromLabel() || toLabel() || t.url}>
                          <div class="list-row-sub" style={{ display: 'flex', gap: '10px', 'flex-wrap': 'wrap' }}>
                            <Show when={fromLabel() || toLabel()}>
                              <span>
                                {fromLabel() || 'Origin'} → {toLabel() || 'Destination'}
                              </span>
                            </Show>
                            <Show when={t.url}>
                              <a
                                href={t.url}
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
                      </div>

                      <div class="review-controls">
                        <Show
                          when={
                            t.estimated_cost !== null &&
                            t.estimated_cost > 0 &&
                            !budgetedTransitIds().has(t.id)
                          }
                        >
                          <button
                            type="button"
                            class="btn btn-sm"
                            disabled={busy()}
                            onClick={() => void handlePromoteTransit(t)}
                          >
                            <DollarSign size={13} />
                            Add to Budget
                          </button>
                        </Show>
                        <button
                          type="button"
                          class="btn btn-sm"
                          onClick={() => openEditTransit(t)}
                        >
                          <Pencil size={13} />
                          Edit
                        </button>
                      </div>
                    </div>

                    <DocumentQuickBadges
                      documents={(props.documents ?? []).filter((d) => d.transits.includes(t.id))}
                      fileToken={props.fileToken ?? ''}
                    />

                    <Show when={t.notes.trim()}>
                      <MarkdownContent content={t.notes} class="visit-row-notes" />
                    </Show>
                  </div>
                  }>{renderTransitForm(true)}</Show>
                );
              }}
            </For>
          </div>
        </Show>
      </div>
    </div>
  );
}
