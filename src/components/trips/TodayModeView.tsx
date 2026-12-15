import {
  BedDouble,
  Camera,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Cloud,
  CloudDrizzle,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSnow,
  CloudSun,
  Copy,
  DollarSign,
  ExternalLink,
  HeartPulse,
  LayoutGrid,
  ListChecks,
  MapPin,
  MessageSquare,
  Navigation,
  NotebookPen,
  Plus,
  RefreshCw,
  Sparkles,
  Sun,
  TrainFront,
  X,
} from 'lucide-solid';
import { For, Show, createEffect, createMemo, createSignal } from 'solid-js';
import {
  DailyRecapDrawer,
  buildCatchupFingerprint,
  dismissRecapCatchup,
  isRecapCatchupDismissed,
} from '@/components/trips/DailyRecapDrawer';
import { DocumentQuickBadges } from '@/components/trips/DocumentQuickBadges';
import {
  QuickAddStopModal,
  QuickExpenseModal,
  QuickNoteModal,
  QuickPhotoModal,
} from '@/components/trips/TodayQuickCaptureModals';
import {
  addDaysIso,
  buildExternalMapsUrl,
  buildRecapDays,
  buildTodaySnapshot,
  describeWmoWeatherCode,
  formatShortDayLabel,
  getEarlierUnrecappedDays,
  getLocalTodayIso,
  type BudgetCategory,
  type CachedTripForecast,
  type Destination,
  type JournalEntry,
  type Lodging,
  type Spot,
  type Transit,
  type TripDocument,
  type TripEntry,
  type TripPhoto,
  type Visit,
  type VisitVerdict,
  type WeatherIconKind,
} from '@/engine';
import { enqueueVisitUpdate } from '@/lib/offline-sync';
import { updateVisit } from '@/lib/pb-places';
import type { TripRecord } from '@/lib/pb-trips';
import { fetchTripShortForecast, readCachedTripForecast } from '@/lib/weather';

export interface TodayModeViewProps {
  trip: TripRecord;
  lodgings: Lodging[];
  transits: Transit[];
  visits: Visit[];
  spots: Spot[];
  destinations: Destination[];
  documents: TripDocument[];
  entries: TripEntry[];
  journalEntries: JournalEntry[];
  photos: TripPhoto[];
  budgetCategories: BudgetCategory[];
  fileToken: string;
  isOnline: boolean;
  canEdit: boolean;
  pendingIds: Set<string>;
  onToggleDone: (entry: TripEntry) => void;
  onOpenFullWorkspace: () => void;
  onOpenEmergency: () => void;
  onRefresh: () => Promise<void>;
}

function WeatherGlyph(props: { kind: WeatherIconKind; size?: number }) {
  const size = () => props.size ?? 16;
  switch (props.kind) {
    case 'clear':
      return <Sun size={size()} aria-hidden="true" />;
    case 'partly_cloudy':
      return <CloudSun size={size()} aria-hidden="true" />;
    case 'cloudy':
      return <Cloud size={size()} aria-hidden="true" />;
    case 'fog':
      return <CloudFog size={size()} aria-hidden="true" />;
    case 'drizzle':
      return <CloudDrizzle size={size()} aria-hidden="true" />;
    case 'rain':
      return <CloudRain size={size()} aria-hidden="true" />;
    case 'snow':
      return <CloudSnow size={size()} aria-hidden="true" />;
    case 'storm':
      return <CloudLightning size={size()} aria-hidden="true" />;
  }
}

const VERDICT_OPTIONS: Array<{ value: VisitVerdict; label: string }> = [
  { value: 'repeat', label: 'Repeat' },
  { value: 'once', label: 'Good Once' },
  { value: 'skip_next_time', label: 'Skip Next Time' },
];

export function TodayModeView(props: TodayModeViewProps) {
  const todayIso = getLocalTodayIso();
  const [targetDate, setTargetDate] = createSignal(todayIso);
  const [copiedKey, setCopiedKey] = createSignal<string | null>(null);
  const [forecast, setForecast] = createSignal<CachedTripForecast | null>(
    readCachedTripForecast(props.trip.id),
  );
  const [loadingForecast, setLoadingForecast] = createSignal(false);

  // Inline visit note/verdict editor state
  const [editingVisitId, setEditingVisitId] = createSignal<string | null>(null);
  const [draftVerdict, setDraftVerdict] = createSignal<VisitVerdict | null>(null);
  const [draftNotes, setDraftNotes] = createSignal('');
  const [savingVisitId, setSavingVisitId] = createSignal<string | null>(null);
  const [actionError, setActionError] = createSignal<string | null>(null);

  // Quick capture modals & Daily Recap drawer
  const [activeModal, setActiveModal] = createSignal<
    'expense' | 'note' | 'photo' | 'stop' | null
  >(null);
  const [recapDate, setRecapDate] = createSignal<string | null>(null);
  const [dismissVersion, setDismissVersion] = createSignal(0);

  const recapDays = createMemo(() =>
    buildRecapDays({
      trip: props.trip,
      visits: props.visits,
      spots: props.spots,
      journalEntries: props.journalEntries,
      photos: props.photos,
      todayIso,
    }),
  );

  const earlierUnrecapped = createMemo(() =>
    getEarlierUnrecappedDays(recapDays(), todayIso),
  );

  const catchupFingerprint = createMemo(() =>
    buildCatchupFingerprint(earlierUnrecapped().map((d) => d.date)),
  );

  const showCatchupPill = createMemo(() => {
    void dismissVersion();
    if (!props.canEdit) return false;
    if (earlierUnrecapped().length === 0) return false;
    return !isRecapCatchupDismissed(props.trip.id, catchupFingerprint());
  });

  const handleDismissCatchup = () => {
    dismissRecapCatchup(props.trip.id, catchupFingerprint());
    setDismissVersion((v) => v + 1);
  };

  const snapshot = createMemo(() =>
    buildTodaySnapshot({
      trip: props.trip,
      targetDate: targetDate(),
      todayIso,
      lodgings: props.lodgings,
      transits: props.transits,
      visits: props.visits,
      spots: props.spots,
      destinations: props.destinations,
      documents: props.documents,
      entries: props.entries,
      journalEntries: props.journalEntries,
      photos: props.photos,
    }),
  );

  // Fetch or hydrate cached 3-day Open-Meteo forecast for the active Base / Destination
  const loadForecast = async (force = false) => {
    const coords = snapshot().primaryBaseCoords;
    if (!coords) return;
    setLoadingForecast(true);
    try {
      const result = await fetchTripShortForecast(
        props.trip.id,
        { latitude: coords.latitude, longitude: coords.longitude },
        coords.label,
        { force },
      );
      if (result) setForecast(result);
    } finally {
      setLoadingForecast(false);
    }
  };

  createEffect(() => {
    const coords = snapshot().primaryBaseCoords;
    const online = props.isOnline;
    if (!coords) return;
    if (online) {
      void loadForecast(false);
    } else {
      const cached = readCachedTripForecast(props.trip.id);
      if (cached) setForecast(cached);
    }
  });

  const stepDay = (delta: number) => {
    const next = addDaysIso(targetDate(), delta);
    if (next) setTargetDate(next);
  };

  const copyCode = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((curr) => (curr === key ? null : curr)), 1800);
    } catch {
      setActionError('Unable to copy to clipboard.');
    }
  };

  const docsForLodging = (lodgingId: string) =>
    props.documents.filter((d) => d.lodgings.includes(lodgingId));
  const docsForTransit = (transitId: string) =>
    props.documents.filter((d) => d.transits.includes(transitId));

  const handleToggleVisitVisited = async (visit: Visit) => {
    setActionError(null);
    setSavingVisitId(visit.id);
    const nextStatus = visit.status === 'visited' ? 'planned' : 'visited';
    try {
      if (props.isOnline) {
        await updateVisit(visit.id, { status: nextStatus });
        await props.onRefresh();
      } else {
        await enqueueVisitUpdate(props.trip.id, visit.id, { status: nextStatus });
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to update stop.');
    } finally {
      setSavingVisitId(null);
    }
  };

  const openVisitEditor = (visit: Visit) => {
    if (editingVisitId() === visit.id) {
      setEditingVisitId(null);
      return;
    }
    setEditingVisitId(visit.id);
    setDraftVerdict(visit.verdict);
    setDraftNotes(visit.notes);
  };

  const saveVisitEditor = async (visit: Visit) => {
    setActionError(null);
    setSavingVisitId(visit.id);
    try {
      const patch = {
        verdict: draftVerdict(),
        notes: draftNotes().trim(),
      };
      if (props.isOnline) {
        await updateVisit(visit.id, patch);
        await props.onRefresh();
      } else {
        await enqueueVisitUpdate(props.trip.id, visit.id, patch);
      }
      setEditingVisitId(null);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to save stop notes.');
    } finally {
      setSavingVisitId(null);
    }
  };

  const renderLodgingBlock = (lodging: Lodging, badgeLabel?: string) => {
    const mapsUrl = buildExternalMapsUrl({
      latitude: lodging.latitude,
      longitude: lodging.longitude,
      address: lodging.address,
      name: lodging.name,
    });
    const docs = docsForLodging(lodging.id);
    const siteNumber = lodging.attributes?.site_number || lodging.attributes?.site || '';
    const wifi = lodging.attributes?.wifi || lodging.attributes?.wifi_password || '';
    const gateCode = lodging.attributes?.gate_code || lodging.attributes?.door_code || '';

    return (
      <div class="today-base-block">
        <div class="row-between" style={{ gap: '8px', 'flex-wrap': 'wrap' }}>
          <div class="list-row-title-line">
            <BedDouble size={16} aria-hidden="true" style={{ color: 'var(--accent-primary)' }} />
            <strong style={{ 'font-size': '1rem' }}>{lodging.name}</strong>
            <Show when={badgeLabel}>
              {(label) => <span class="pill pill-accent">{label()}</span>}
            </Show>
            <Show when={siteNumber}>
              <span class="pill pill-warm">Site {siteNumber}</span>
            </Show>
          </div>
          <Show when={mapsUrl}>
            {(url) => (
              <a
                href={url()}
                target="_blank"
                rel="noopener noreferrer"
                class="btn btn-sm"
                title="Open in Maps"
              >
                <Navigation size={13} aria-hidden="true" />
                Maps
              </a>
            )}
          </Show>
        </div>

        <div class="today-base-meta">
          <Show when={lodging.address}>
            <span>{lodging.address}</span>
          </Show>
          <span>
            Check-in {lodging.check_in}
            {lodging.check_in_time ? ` · ${lodging.check_in_time}` : ''} — Check-out{' '}
            {lodging.check_out}
            {lodging.check_out_time ? ` · ${lodging.check_out_time}` : ''}
          </span>
        </div>

        <div class="today-base-chips">
          <Show when={lodging.confirmation_number.trim()}>
            <button
              type="button"
              class="doc-badge-btn"
              onClick={() => void copyCode(`lodging:${lodging.id}`, lodging.confirmation_number.trim())}
              title="Copy confirmation code"
            >
              <Show
                when={copiedKey() === `lodging:${lodging.id}`}
                fallback={<Copy size={12} aria-hidden="true" />}
              >
                <Check size={12} aria-hidden="true" />
              </Show>
              <span>
                {copiedKey() === `lodging:${lodging.id}`
                  ? 'Copied!'
                  : `Conf: ${lodging.confirmation_number.trim()}`}
              </span>
            </button>
          </Show>
          <Show when={wifi}>
            <span class="pill">Wi-Fi: {wifi}</span>
          </Show>
          <Show when={gateCode}>
            <span class="pill">Gate/Door: {gateCode}</span>
          </Show>
        </div>

        <Show when={lodging.notes.trim()}>
          <p class="field-hint" style={{ margin: '6px 0 0' }}>
            {lodging.notes}
          </p>
        </Show>

        <Show when={docs.length > 0}>
          <div style={{ 'margin-top': '8px' }}>
            <DocumentQuickBadges documents={docs} fileToken={props.fileToken} />
          </div>
        </Show>
      </div>
    );
  };

  const lodgingsToDisplay = createMemo(() => {
    const snap = snapshot();
    const out: Array<{ lodging: Lodging; badge?: string }> = [];
    const seen = new Set<string>();
    for (const l of snap.checkingOutLodgings) {
      seen.add(l.id);
      out.push({ lodging: l, badge: 'Check-out Today' });
    }
    for (const l of snap.checkingInLodgings) {
      if (seen.has(l.id)) continue;
      seen.add(l.id);
      out.push({ lodging: l, badge: 'Check-in Today' });
    }
    for (const l of snap.tonightLodgings) {
      if (seen.has(l.id)) continue;
      seen.add(l.id);
      out.push({ lodging: l, badge: 'Tonight' });
    }
    return out;
  });

  const forecastUpdatedLabel = createMemo(() => {
    const f = forecast();
    if (!f) return null;
    const ms = Date.parse(f.fetchedAt);
    if (!Number.isFinite(ms)) return null;
    return new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  });

  return (
    <div class="today-mode-shell">
      {/* Top Bar + Day Stepper */}
      <div class="card today-day-bar">
        <div class="row-between" style={{ gap: '12px', 'flex-wrap': 'wrap' }}>
          <div class="list-row-title-line">
            <h1 class="page-title" style={{ 'font-size': '1.35rem', margin: 0 }}>
              {props.trip.name}
            </h1>
            <Show when={snapshot().dayNumber}>
              {(day) => (
                <span class="pill pill-accent">
                  Day {day()}
                  <Show when={snapshot().totalDays}>{(total) => ` of ${total()}`}</Show>
                </span>
              )}
            </Show>
          </div>
          <div style={{ display: 'flex', gap: '8px', 'flex-wrap': 'wrap' }}>
            <Show when={props.canEdit}>
              <button
                type="button"
                class="btn btn-primary btn-sm"
                onClick={() => setRecapDate(targetDate())}
              >
                <Sparkles size={14} aria-hidden="true" />
                Daily Recap
              </button>
            </Show>
            <button type="button" class="btn btn-sm" onClick={props.onOpenFullWorkspace}>
              <LayoutGrid size={14} aria-hidden="true" />
              Full Workspace
            </button>
          </div>
        </div>

        <div class="today-stepper-row">
          <button
            type="button"
            class="btn btn-sm"
            aria-label="Previous day"
            onClick={() => stepDay(-1)}
          >
            <ChevronLeft size={15} aria-hidden="true" />
            Prev
          </button>

          <div class="today-stepper-center">
            <strong>{snapshot().relativeLabel}</strong>
            <span class="field-hint">{formatShortDayLabel(snapshot().date)}</span>
            <Show when={targetDate() !== todayIso}>
              <button
                type="button"
                class="chip active"
                onClick={() => setTargetDate(todayIso)}
              >
                Back to Today
              </button>
            </Show>
          </div>

          <button
            type="button"
            class="btn btn-sm"
            aria-label="Next day"
            onClick={() => stepDay(1)}
          >
            Next
            <ChevronRight size={15} aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Subtle dismissible catch-up pill for earlier un-recapped trip days */}
      <Show when={showCatchupPill()}>
        <div class="recap-catchup-pill" role="region" aria-label="Earlier un-recapped days">
          <button
            type="button"
            class="recap-catchup-action"
            onClick={() => setRecapDate(earlierUnrecapped()[0].date)}
          >
            <Sparkles size={14} aria-hidden="true" />
            <span>
              {earlierUnrecapped().length} earlier day
              {earlierUnrecapped().length === 1 ? '' : 's'} un-recapped — catch up
            </span>
          </button>
          <button
            type="button"
            class="icon-btn"
            aria-label="Dismiss catch-up reminder"
            title="Dismiss"
            onClick={handleDismissCatchup}
          >
            <X size={14} />
          </button>
        </div>
      </Show>

      <Show when={actionError()}>
        {(msg) => (
          <div class="form-error" role="alert">
            {msg()}
          </div>
        )}
      </Show>

      {/* Active Base, Forecast & Transit Card */}
      <section class="card today-section-card" aria-label="Active base and travel">
        <div class="section-label">Active Base &amp; Travel</div>

        <Show
          when={lodgingsToDisplay().length > 0}
          fallback={
            <p class="field-hint" style={{ margin: '4px 0 0' }}>
              No Lodging booked for {snapshot().relativeLabel.toLowerCase()}.
            </p>
          }
        >
          <div class="today-stack">
            <For each={lodgingsToDisplay()}>
              {(item) => renderLodgingBlock(item.lodging, item.badge)}
            </For>
          </div>
        </Show>

        {/* Compact 3-Day Local Forecast Strip */}
        <Show when={snapshot().primaryBaseCoords}>
          <div class="today-forecast-wrap">
            <div class="row-between" style={{ 'margin-bottom': '6px' }}>
              <span class="field-hint">
                Local Forecast · {forecast()?.locationLabel ?? snapshot().primaryBaseCoords?.label}
                <Show when={forecastUpdatedLabel()}>
                  {(t) => ` · Updated ${t()}`}
                </Show>
                <Show when={!props.isOnline && forecast()}> · Cached</Show>
              </span>
              <Show when={props.isOnline}>
                <button
                  type="button"
                  class="icon-btn"
                  title="Refresh forecast"
                  aria-label="Refresh forecast"
                  disabled={loadingForecast()}
                  onClick={() => void loadForecast(true)}
                >
                  <RefreshCw size={13} class={loadingForecast() ? 'spin' : undefined} />
                </button>
              </Show>
            </div>

            <Show
              when={forecast() && forecast()!.days.length > 0}
              fallback={
                <div class="field-hint">
                  {props.isOnline
                    ? loadingForecast()
                      ? 'Loading 3-day forecast…'
                      : 'Forecast unavailable right now.'
                    : 'Forecast unavailable offline (open once online to cache).'}
                </div>
              }
            >
              <div class="today-forecast-strip">
                <For each={forecast()!.days.slice(0, 3)}>
                  {(day) => {
                    const info = describeWmoWeatherCode(day.weatherCode);
                    return (
                      <div
                        class="today-forecast-day"
                        classList={{ active: day.date === targetDate() }}
                      >
                        <div class="today-forecast-date">
                          {day.date === todayIso ? 'Today' : formatShortDayLabel(day.date)}
                        </div>
                        <div class="today-forecast-icon-row">
                          <WeatherGlyph kind={info.icon} size={17} />
                          <strong>
                            {day.tempMaxF}° / {day.tempMinF}°
                          </strong>
                        </div>
                        <div class="today-forecast-sub">
                          {info.label}
                          <Show when={day.precipChance !== null && day.precipChance! > 0}>
                            {` · ${day.precipChance}%`}
                          </Show>
                        </div>
                      </div>
                    );
                  }}
                </For>
              </div>
            </Show>
          </div>
        </Show>

        {/* Today's Transit Legs */}
        <Show when={snapshot().transits.length > 0}>
          <div class="today-subsection">
            <div class="section-label">Transit Legs</div>
            <div class="today-stack">
              <For each={snapshot().transits}>
                {(tr) => {
                  const docs = docsForTransit(tr.id);
                  return (
                    <div class="today-transit-row">
                      <div class="list-row-title-line">
                        <TrainFront size={15} aria-hidden="true" style={{ color: 'var(--accent-primary)' }} />
                        <strong>{tr.title}</strong>
                        <span class="pill">{tr.mode}</span>
                        <Show when={tr.carrier}>
                          <span class="pill pill-warm">{tr.carrier}</span>
                        </Show>
                      </div>
                      <div class="today-base-meta">
                        <Show when={tr.departure_time || tr.arrival_time}>
                          <span>
                            {tr.departure_time ? `Dep ${tr.departure_time}` : ''}
                            {tr.departure_time && tr.arrival_time ? ' → ' : ''}
                            {tr.arrival_time ? `Arr ${tr.arrival_time}` : ''}
                          </span>
                        </Show>
                        <Show when={tr.origin_name || tr.destination_name}>
                          <span>
                            {tr.origin_name}
                            {tr.origin_name && tr.destination_name ? ' → ' : ''}
                            {tr.destination_name}
                          </span>
                        </Show>
                      </div>
                      <div class="today-base-chips">
                        <Show when={tr.reference_number.trim()}>
                          <button
                            type="button"
                            class="doc-badge-btn"
                            onClick={() =>
                              void copyCode(`transit:${tr.id}`, tr.reference_number.trim())
                            }
                          >
                            <Show
                              when={copiedKey() === `transit:${tr.id}`}
                              fallback={<Copy size={12} aria-hidden="true" />}
                            >
                              <Check size={12} aria-hidden="true" />
                            </Show>
                            <span>
                              {copiedKey() === `transit:${tr.id}`
                                ? 'Copied!'
                                : `Ref: ${tr.reference_number.trim()}`}
                            </span>
                          </button>
                        </Show>
                        <DocumentQuickBadges documents={docs} fileToken={props.fileToken} />
                      </div>
                    </div>
                  );
                }}
              </For>
            </div>
          </div>
        </Show>
      </section>

      {/* Departure / Return Day Checklist Card */}
      <Show when={snapshot().dayOfChecklist}>
        {(checklist) => (
          <section class="card today-section-card" aria-label={checklist().label}>
            <div class="row-between" style={{ 'margin-bottom': '8px' }}>
              <div class="list-row-title-line">
                <ListChecks size={16} aria-hidden="true" style={{ color: 'var(--accent-primary)' }} />
                <span class="section-label" style={{ margin: 0 }}>
                  {checklist().label} ({checklist().tasks.length} remaining)
                </span>
              </div>
              <Show when={!props.isOnline}>
                <span class="pill">Read-only offline</span>
              </Show>
            </div>
            <div class="list-stack">
              <For each={checklist().tasks}>
                {(task) => (
                  <div class="list-row row-between">
                    <div class="list-row-main">
                      <span class="list-row-title">{task.name}</span>
                      <Show when={task.due && task.due < snapshot().date}>
                        <span class="field-hint">Overdue · due {task.due}</span>
                      </Show>
                    </div>
                    <button
                      type="button"
                      class="btn btn-sm"
                      disabled={!props.isOnline || !props.canEdit}
                      onClick={() => props.onToggleDone(task)}
                    >
                      <Check size={14} aria-hidden="true" />
                      Done
                    </button>
                  </div>
                )}
              </For>
            </div>
          </section>
        )}
      </Show>

      {/* Today's Stops Card */}
      <section class="card today-section-card" aria-label="Today's stops">
        <div class="row-between" style={{ 'margin-bottom': '10px' }}>
          <div class="section-label" style={{ margin: 0 }}>
            {snapshot().relativeLabel}&apos;s Stops ({snapshot().visits.length})
          </div>
          <Show when={props.canEdit}>
            <button
              type="button"
              class="btn btn-sm"
              disabled={!props.isOnline}
              title={props.isOnline ? 'Add an impromptu stop for this day' : 'Adding new stops requires a connection'}
              onClick={() => setActiveModal('stop')}
            >
              <Plus size={14} aria-hidden="true" />
              Add Stop Today
            </button>
          </Show>
        </div>

        <Show
          when={snapshot().visits.length > 0}
          fallback={
            <div class="empty-state" style={{ padding: '16px 8px' }}>
              No stops scheduled for {snapshot().relativeLabel.toLowerCase()}.
            </div>
          }
        >
          <div class="today-stack">
            <For each={snapshot().visits}>
              {(item) => {
                const isVisited = () => item.visit.status === 'visited';
                const isPendingSync = () => props.pendingIds.has(item.visit.id);
                const isEditing = () => editingVisitId() === item.visit.id;
                return (
                  <div class="today-stop-card" classList={{ visited: isVisited() }}>
                    <div class="row-between" style={{ gap: '8px', 'align-items': 'flex-start' }}>
                      <div class="list-row-main">
                        <div class="list-row-title-line">
                          <Show when={item.visit.time}>
                            {(t) => (
                              <span class="pill">
                                <Clock size={11} aria-hidden="true" />
                                {t()}
                              </span>
                            )}
                          </Show>
                          <strong class="list-row-title">
                            {item.spot?.name ?? 'Scheduled Stop'}
                          </strong>
                          <Show when={item.spot?.category}>
                            {(cat) => <span class="pill pill-warm">{cat()}</span>}
                          </Show>
                          <Show when={isVisited()}>
                            <span class="pill pill-accent">Visited</span>
                          </Show>
                          <Show when={isPendingSync()}>
                            <span class="pill">Pending sync</span>
                          </Show>
                        </div>
                        <Show when={item.spot?.address}>
                          {(addr) => <div class="list-row-sub">{addr()}</div>}
                        </Show>
                        <Show when={item.visit.notes.trim()}>
                          <p class="field-hint" style={{ margin: '4px 0 0' }}>
                            {item.visit.notes}
                          </p>
                        </Show>
                      </div>
                    </div>

                    <Show when={item.documents.length > 0}>
                      <div style={{ 'margin-top': '8px' }}>
                        <DocumentQuickBadges
                          documents={item.documents}
                          fileToken={props.fileToken}
                        />
                      </div>
                    </Show>

                    <div class="today-stop-actions">
                      <Show when={props.canEdit}>
                        <button
                          type="button"
                          class="btn btn-sm"
                          classList={{ 'btn-primary': !isVisited() }}
                          disabled={savingVisitId() === item.visit.id}
                          onClick={() => void handleToggleVisitVisited(item.visit)}
                        >
                          <CheckCircle2 size={14} aria-hidden="true" />
                          {isVisited() ? 'Visited' : 'Mark Visited'}
                        </button>
                        <button
                          type="button"
                          class="btn btn-sm"
                          onClick={() => openVisitEditor(item.visit)}
                        >
                          <MessageSquare size={14} aria-hidden="true" />
                          Note / Verdict
                        </button>
                      </Show>
                      <Show when={item.mapsUrl}>
                        {(url) => (
                          <a
                            href={url()}
                            target="_blank"
                            rel="noopener noreferrer"
                            class="btn btn-sm"
                          >
                            <ExternalLink size={14} aria-hidden="true" />
                            Maps
                          </a>
                        )}
                      </Show>
                    </div>

                    <Show when={isEditing()}>
                      <div class="today-visit-editor">
                        <div class="chip-list">
                          <For each={VERDICT_OPTIONS}>
                            {(opt) => (
                              <button
                                type="button"
                                class="chip"
                                classList={{ active: draftVerdict() === opt.value }}
                                onClick={() =>
                                  setDraftVerdict((curr) =>
                                    curr === opt.value ? null : opt.value,
                                  )
                                }
                              >
                                {opt.label}
                              </button>
                            )}
                          </For>
                        </div>
                        <textarea
                          class="textarea-input"
                          rows={2}
                          placeholder="Quick note about this stop…"
                          value={draftNotes()}
                          onInput={(e) => setDraftNotes(e.currentTarget.value)}
                        />
                        <div class="editor-actions">
                          <button
                            type="button"
                            class="btn btn-sm"
                            onClick={() => setEditingVisitId(null)}
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            class="btn btn-primary btn-sm"
                            disabled={savingVisitId() === item.visit.id}
                            onClick={() => void saveVisitEditor(item.visit)}
                          >
                            {savingVisitId() === item.visit.id ? 'Saving…' : 'Save'}
                          </button>
                        </div>
                      </div>
                    </Show>
                  </div>
                );
              }}
            </For>
          </div>
        </Show>
      </section>

      {/* Today's Logged Notes & Photos Summary */}
      <Show when={snapshot().journalEntries.length > 0 || snapshot().photos.length > 0}>
        <section class="card today-section-card" aria-label="Today's notes and photos">
          <div class="row-between" style={{ 'margin-bottom': '8px' }}>
            <div class="section-label" style={{ margin: 0 }}>
              Notes &amp; Captures
            </div>
            <Show when={snapshot().photos.length > 0}>
              <span class="pill">
                <Camera size={11} aria-hidden="true" />
                {snapshot().photos.length} photo{snapshot().photos.length === 1 ? '' : 's'}
              </span>
            </Show>
          </div>
          <div class="today-stack">
            <For each={snapshot().journalEntries}>
              {(entry) => (
                <div class="today-note-item">
                  <div class="list-row-title-line">
                    <Show when={entry.time}>
                      {(t) => <span class="pill">{t()}</span>}
                    </Show>
                    <Show when={entry.title}>
                      <strong>{entry.title}</strong>
                    </Show>
                    <Show when={props.pendingIds.has(entry.id)}>
                      <span class="pill">Pending sync</span>
                    </Show>
                  </div>
                  <p style={{ margin: '4px 0 0', 'white-space': 'pre-wrap' }}>{entry.body}</p>
                </div>
              )}
            </For>
          </div>
        </section>
      </Show>

      {/* Persistent Sticky Quick Capture Bar */}
      <nav class="today-quick-bar" aria-label="Quick capture">
        <Show when={props.canEdit}>
          <button
            type="button"
            class="today-quick-btn"
            onClick={() => setActiveModal('expense')}
          >
            <DollarSign size={18} aria-hidden="true" />
            <span>+ Expense</span>
          </button>
          <button
            type="button"
            class="today-quick-btn"
            onClick={() => setActiveModal('note')}
          >
            <NotebookPen size={18} aria-hidden="true" />
            <span>+ Note</span>
          </button>
          <button
            type="button"
            class="today-quick-btn"
            onClick={() => setActiveModal('photo')}
          >
            <Camera size={18} aria-hidden="true" />
            <span>+ Photo</span>
          </button>
        </Show>
        <button
          type="button"
          class="today-quick-btn today-quick-emergency"
          onClick={props.onOpenEmergency}
        >
          <HeartPulse size={18} aria-hidden="true" />
          <span>Emergency</span>
        </button>
      </nav>

      {/* Quick Capture Modals */}
      <Show when={activeModal() === 'expense'}>
        <QuickExpenseModal
          trip={props.trip}
          categories={props.budgetCategories}
          targetDate={targetDate()}
          isOnline={props.isOnline}
          onClose={() => setActiveModal(null)}
          onSaved={props.onRefresh}
        />
      </Show>

      <Show when={activeModal() === 'note'}>
        <QuickNoteModal
          tripId={props.trip.id}
          targetDate={targetDate()}
          isOnline={props.isOnline}
          onClose={() => setActiveModal(null)}
          onSaved={props.onRefresh}
        />
      </Show>

      <Show when={activeModal() === 'photo'}>
        <QuickPhotoModal
          trip={props.trip}
          targetDate={targetDate()}
          todayVisits={snapshot().visits}
          allVisits={props.visits}
          spots={props.spots}
          destinations={props.destinations}
          lodgings={props.lodgings}
          isOnline={props.isOnline}
          onClose={() => setActiveModal(null)}
          onSaved={props.onRefresh}
        />
      </Show>

      <Show when={activeModal() === 'stop'}>
        <QuickAddStopModal
          trip={props.trip}
          destinations={props.destinations}
          spots={props.spots}
          targetDate={targetDate()}
          onClose={() => setActiveModal(null)}
          onSaved={props.onRefresh}
        />
      </Show>

      <Show when={recapDate()}>
        {(date) => (
          <DailyRecapDrawer
            trip={props.trip}
            initialDate={date()}
            todayIso={todayIso}
            visits={props.visits}
            spots={props.spots}
            destinations={props.destinations}
            lodgings={props.lodgings}
            journalEntries={props.journalEntries}
            photos={props.photos}
            isOnline={props.isOnline}
            onClose={() => setRecapDate(null)}
            onSaved={props.onRefresh}
          />
        )}
      </Show>
    </div>
  );
}
