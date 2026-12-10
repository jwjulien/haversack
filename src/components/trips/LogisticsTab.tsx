import { A } from '@solidjs/router';
import {
  AlertTriangle,
  BedDouble,
  Bus,
  Car,
  CheckCircle2,
  DollarSign,
  ExternalLink,
  Info,
  Navigation,
  ParkingSquare,
  Pencil,
  Plane,
  Plus,
  Ship,
  TrainFront,
  Trash2,
} from 'lucide-solid';
import { For, Show, createMemo, createSignal } from 'solid-js';
import { MarkdownContent } from '@/components/MarkdownContent';
import { TimeAgoBadge } from '@/components/TimeAgoBadge';
import { CoordinatePicker } from '@/components/maps/CoordinatePicker';
import {
  computeLodgingNights,
  computeTripLogisticsCoverage,
  formatCurrency,
  formatMoneyInput,
  getCurrencySymbol,
  normalizeCurrency,
  parseCoordinatePair,
  parseMoneyInput,
  roundCents,
  sortLodgings,
  sortTransits,
  spotHref,
  type Destination,
  type Expense,
  type ExpenseStatus,
  type Lodging,
  type LodgingKind,
  type LodgingStatus,
  type Spot,
  type Transit,
  type TransitMode,
  type TransitStatus,
} from '@/engine';
import { focusField } from '@/lib/focus';
import {
  createLodging,
  createTransit,
  deleteLodging,
  deleteTransit,
  updateLodging,
  updateTransit,
} from '@/lib/pb-logistics';
import type { TripRecord } from '@/lib/pb-trips';

export interface LogisticsTabProps {
  trip: TripRecord;
  destinations: Destination[];
  spots: Spot[];
  lodgings: Lodging[];
  transits: Transit[];
  expenses: Expense[];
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
  onPromoteTransitToBudget: (transit: Transit) => Promise<void>;
  onOpenBudget: () => void;
  onRefresh: () => Promise<void>;
}

const COMMON_CURRENCIES = ['USD', 'GBP', 'EUR', 'CAD', 'MXN', 'JPY', 'AUD', 'CHF', 'NZD', 'ISK'];

const LODGING_KIND_LABELS: Record<LodgingKind, string> = {
  hotel: 'Hotel / Motel',
  campground: 'Campground',
  rental: 'Vacation Rental',
  resort: 'Resort',
  hostel: 'Hostel',
  friends_family: 'Friends / Family',
  other: 'Other',
};

const TRANSIT_MODE_LABELS: Record<TransitMode, string> = {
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

export function LogisticsTab(props: LogisticsTabProps) {
  const [error, setError] = createSignal<string | null>(null);
  const [busy, setBusy] = createSignal(false);

  // Lodging form state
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
  const [lNotes, setLNotes] = createSignal('');
  const [showLodgingCoords, setShowLodgingCoords] = createSignal(false);
  let lodgingNameInput: HTMLInputElement | undefined;

  // Transit form state
  const [showTransitForm, setShowTransitForm] = createSignal(false);
  const [editingTransitId, setEditingTransitId] = createSignal<string | null>(null);
  const [tMode, setTMode] = createSignal<TransitMode>('flight');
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
  let transitTitleInput: HTMLInputElement | undefined;

  // Split deposit state
  const [splittingLodgingId, setSplittingLodgingId] = createSignal<string | null>(null);
  const [splitDepositAmt, setSplitDepositAmt] = createSignal('');
  const [splitDepositStatus, setSplitDepositStatus] = createSignal<ExpenseStatus>('spent');
  const [splitDepositDate, setSplitDepositDate] = createSignal('');

  const sortedLodgings = createMemo(() => sortLodgings(props.lodgings));
  const sortedTransits = createMemo(() => sortTransits(props.transits));
  const lodgingsById = createMemo(() => new Map(props.lodgings.map((l) => [l.id, l])));
  const spotsById = createMemo(() => new Map(props.spots.map((s) => [s.id, s])));
  const destsById = createMemo(() => new Map(props.destinations.map((d) => [d.id, d])));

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

  const linkedDestSpots = createMemo(() => {
    const destSet = new Set(props.trip.destinations);
    const list =
      destSet.size > 0
        ? props.spots.filter((s) => destSet.has(s.destination))
        : props.spots;
    return [...list].sort((a, b) => a.name.localeCompare(b.name));
  });

  const coverage = createMemo(() =>
    computeTripLogisticsCoverage(props.trip, props.lodgings, props.transits),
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
  const budgetedTransitIds = createMemo(
    () => new Set(props.expenses.map((e) => e.transit).filter((v): v is string => Boolean(v))),
  );

  const openNewLodging = (prefill?: { check_in?: string; check_out?: string }) => {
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
    setLCurrency(props.trip.home_currency || 'USD');
    setLNotes('');
    setShowLodgingCoords(false);
    setError(null);
    setShowLodgingForm(true);
    focusField(lodgingNameInput);
  };

  const openEditLodging = (l: Lodging) => {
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
    setLNotes(l.notes);
    setShowLodgingCoords(l.latitude !== null && l.longitude !== null);
    setError(null);
    setShowLodgingForm(true);
    focusField(lodgingNameInput);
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

  const handleSaveLodging = async (e: SubmitEvent) => {
    e.preventDefault();
    setError(null);
    let latitude: number | null = null;
    let longitude: number | null = null;
    if (lCoords().trim()) {
      const parsed = parseCoordinatePair(lCoords());
      if (!parsed) {
        setError('Lodging coordinates must be a valid "lat, lng" pair.');
        return;
      }
      latitude = parsed.latitude;
      longitude = parsed.longitude;
    }

    const rawCost = lCost().trim();
    const estimatedCost = rawCost ? parseMoneyInput(rawCost) : null;
    if (estimatedCost !== null && (!Number.isFinite(estimatedCost) || estimatedCost < 0)) {
      setError('Estimated cost must be a valid non-negative number.');
      return;
    }

    setBusy(true);
    try {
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
        currency: lCurrency().trim().toUpperCase() || props.trip.home_currency || 'USD',
        notes: lNotes().trim(),
      };
      if (id) {
        await updateLodging(id, payload);
      } else {
        await createLodging({ trip: props.trip.id, ...payload });
      }
      setShowLodgingForm(false);
      setEditingLodgingId(null);
      await props.onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save lodging.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteLodging = async () => {
    const id = editingLodgingId();
    if (!id) return;
    if (!window.confirm(`Delete lodging "${lName() || 'this stay'}"?`)) return;
    setError(null);
    setBusy(true);
    try {
      await deleteLodging(id);
      setShowLodgingForm(false);
      setEditingLodgingId(null);
      await props.onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete lodging.');
    } finally {
      setBusy(false);
    }
  };

  const openNewTransit = (prefill?: {
    mode?: TransitMode;
    title?: string;
    departure_date?: string | null;
    arrival_date?: string | null;
    from_lodging?: string | null;
    to_lodging?: string | null;
    origin_name?: string;
    destination_name?: string;
  }) => {
    setEditingTransitId(null);
    setTMode(prefill?.mode ?? 'flight');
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
    setTCurrency(props.trip.home_currency || 'USD');
    setTNotes('');
    setError(null);
    setShowTransitForm(true);
    focusField(transitTitleInput);
  };

  const openEditTransit = (t: Transit) => {
    setEditingTransitId(t.id);
    setTMode(t.mode);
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
    setError(null);
    setShowTransitForm(true);
    focusField(transitTitleInput);
  };

  const handleSaveTransit = async (e: SubmitEvent) => {
    e.preventDefault();
    setError(null);

    let originLat: number | null = null;
    let originLng: number | null = null;
    if (tOriginCoords().trim()) {
      const parsed = parseCoordinatePair(tOriginCoords());
      if (!parsed) {
        setError('Origin coordinates must be a valid "lat, lng" pair.');
        return;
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
        return;
      }
      destLat = parsed.latitude;
      destLng = parsed.longitude;
    }

    const rawCost = tCost().trim();
    const estimatedCost = rawCost ? parseMoneyInput(rawCost) : null;
    if (estimatedCost !== null && (!Number.isFinite(estimatedCost) || estimatedCost < 0)) {
      setError('Estimated cost must be a valid non-negative number.');
      return;
    }

    const sortOrder = Number(tOrder());

    setBusy(true);
    try {
      const id = editingTransitId();
      const payload = {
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
        currency: tCurrency().trim().toUpperCase() || props.trip.home_currency || 'USD',
        notes: tNotes().trim(),
      };
      if (id) {
        await updateTransit(id, payload);
      } else {
        await createTransit({ trip: props.trip.id, ...payload });
      }
      setShowTransitForm(false);
      setEditingTransitId(null);
      await props.onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save transit.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteTransit = async () => {
    const id = editingTransitId();
    if (!id) return;
    if (!window.confirm(`Delete transit leg "${tTitle() || 'this leg'}"?`)) return;
    setError(null);
    setBusy(true);
    try {
      await deleteTransit(id);
      setShowTransitForm(false);
      setEditingTransitId(null);
      await props.onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete transit.');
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

  const hasReadinessItems = createMemo(() => {
    const c = coverage();
    return c.totalNights > 0 || sortedLodgings().length > 0;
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

      {/* Planning Readiness Summary */}
      <Show when={hasReadinessItems()}>
        <div class="card editor-card">
          <h3 class="card-title" style={{ margin: 0 }}>
            Planning Readiness
          </h3>
          <div class="readiness-list">
            <Show when={coverage().totalNights > 0}>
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
            </Show>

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
        </div>
      </Show>

      {/* Lodging Card */}
      <div class="card editor-card">
        <div class="toolbar">
          <h3 class="card-title" style={{ margin: 0 }}>
            Lodging ({sortedLodgings().length})
          </h3>
          <button
            type="button"
            class="btn btn-primary btn-sm"
            onClick={() =>
              showLodgingForm() && !editingLodgingId()
                ? setShowLodgingForm(false)
                : openNewLodging()
            }
          >
            <Plus size={14} />
            Add Lodging
          </button>
        </div>

        <Show when={showLodgingForm()}>
          <form class="spot-picker-drawer" onSubmit={handleSaveLodging}>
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
                    setShowLodgingForm(false);
                    setEditingLodgingId(null);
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
        </Show>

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
                            Split Deposit &amp; Balance ({formatCurrency(l.estimated_cost ?? 0, l.currency)} total)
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

                    <Show when={l.notes.trim()}>
                      <MarkdownContent content={l.notes} class="visit-row-notes" />
                    </Show>
                  </div>
                );
              }}
            </For>
          </div>
        </Show>
      </div>

      {/* Transit Card */}
      <div class="card editor-card">
        <div class="toolbar">
          <h3 class="card-title" style={{ margin: 0 }}>
            Transit ({sortedTransits().length})
          </h3>
          <button
            type="button"
            class="btn btn-primary btn-sm"
            onClick={() =>
              showTransitForm() && !editingTransitId()
                ? setShowTransitForm(false)
                : openNewTransit()
            }
          >
            <Plus size={14} />
            Add Transit
          </button>
        </div>

        <Show when={showTransitForm()}>
          <form class="spot-picker-drawer" onSubmit={handleSaveTransit}>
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

            <div class="editor-grid">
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

            <div class="editor-grid">
              <div class="field">
                <label for="t-dep-date">Departure / Start Date</label>
                <input
                  id="t-dep-date"
                  type="date"
                  value={tDepDate()}
                  onInput={(e) => setTDepDate(e.currentTarget.value)}
                />
              </div>
              <div class="field">
                <label for="t-dep-time">Departure Time</label>
                <input
                  id="t-dep-time"
                  type="text"
                  placeholder="e.g. 08:15"
                  value={tDepTime()}
                  onInput={(e) => setTDepTime(e.currentTarget.value)}
                />
              </div>
              <div class="field">
                <label for="t-arr-date">Arrival / Return Date</label>
                <input
                  id="t-arr-date"
                  type="date"
                  value={tArrDate()}
                  onInput={(e) => setTArrDate(e.currentTarget.value)}
                />
              </div>
              <div class="field">
                <label for="t-arr-time">Arrival Time</label>
                <input
                  id="t-arr-time"
                  type="text"
                  placeholder="e.g. 11:45"
                  value={tArrTime()}
                  onInput={(e) => setTArrTime(e.currentTarget.value)}
                />
              </div>
            </div>

            <div class="editor-grid">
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
            </div>

            <div class="editor-grid">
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
            </div>

            <div class="editor-grid">
              <div class="field">
                <label for="t-orig-coords">Origin Coords (optional "lat, lng")</label>
                <input
                  id="t-orig-coords"
                  type="text"
                  placeholder="e.g. 43.5329, -84.0796"
                  value={tOriginCoords()}
                  onInput={(e) => setTOriginCoords(e.currentTarget.value)}
                />
              </div>
              <div class="field">
                <label for="t-dest-coords">Destination Coords (optional "lat, lng")</label>
                <input
                  id="t-dest-coords"
                  type="text"
                  placeholder="e.g. 26.0726, -80.1527"
                  value={tDestCoords()}
                  onInput={(e) => setTDestCoords(e.currentTarget.value)}
                />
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
                    setShowTransitForm(false);
                    setEditingTransitId(null);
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
        </Show>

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

                    <Show when={t.notes.trim()}>
                      <MarkdownContent content={t.notes} class="visit-row-notes" />
                    </Show>
                  </div>
                );
              }}
            </For>
          </div>
        </Show>
      </div>
    </div>
  );
}
