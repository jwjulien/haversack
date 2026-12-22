import { A, useNavigate } from '@solidjs/router';
import {
  AlertTriangle,
  BedDouble,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Info,
  Layers,
  MapPin,
  Plus,
} from 'lucide-solid';
import { For, Match, Show, Switch, createMemo, createSignal } from 'solid-js';
import { TimeAgoBadge } from '@/components/TimeAgoBadge';
import { TripRouteMap } from '@/components/maps/TripRouteMap';
import { BookingRemindersBanner } from '@/components/trips/BookingRemindersBanner';
import { TripClimateCard } from '@/components/trips/TripClimateCard';
import { LODGING_KIND_LABELS, type LodgingPrefill } from '@/components/trips/LodgingTab';
import {
  TRANSIT_MODE_LABELS,
  TransitModeIcon,
  type TransitPrefill,
} from '@/components/trips/TransitTab';
import {
  buildItineraryByBase,
  buildItineraryByDay,
  buildTripDayRoutes,
  computeBookingReminderSuggestions,
  destinationHref,
  getUrgentBookingReminders,
  spotHref,
  type BookingReminderSuggestion,
  type Destination,
  type Lodging,
  type Spot,
  type Transit,
  type TripClimateCache,
  type TripEntry,
  type Visit,
} from '@/engine';
import type { TripRecord } from '@/lib/pb-trips';

export interface ItineraryOverviewTabProps {
  trip: TripRecord;
  destinations: Destination[];
  spots: Spot[];
  visits: Visit[];
  lodgings: Lodging[];
  transits: Transit[];
  entries?: TripEntry[];
  climate?: TripClimateCache | null;
  climateHasCoords?: boolean;
  climateLoading?: boolean;
  climateError?: string | null;
  isOnline?: boolean;
  canEdit?: boolean;
  onRefreshClimate?: () => void;
  onAcceptBookingReminder?: (suggestion: BookingReminderSuggestion) => Promise<void>;
  onDismissBookingReminder?: (suggestion: BookingReminderSuggestion) => Promise<void>;
  onMarkBookingDone?: (entry: TripEntry) => void;
  onOpenPunchList?: () => void;
  onAddLodging: (prefill: LodgingPrefill) => void;
  onAddTransit: (prefill: TransitPrefill) => void;
  onOpenSection: (section: 'places' | 'lodging' | 'transit' | 'journal') => void;
}

type OverviewGrouping = 'base' | 'day';

export function ItineraryOverviewTab(props: ItineraryOverviewTabProps) {
  const navigate = useNavigate();
  const [userGrouping, setUserGrouping] = createSignal<OverviewGrouping | null>(null);
  const [showMap, setShowMap] = createSignal(true);

  const spotsById = createMemo(() => new Map(props.spots.map((s) => [s.id, s])));
  const destsById = createMemo(() => new Map(props.destinations.map((d) => [d.id, d])));

  const todayIso = () => {
    const now = new Date();
    const y = String(now.getFullYear()).padStart(4, '0');
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  };

  const bookingSuggestions = createMemo(() =>
    computeBookingReminderSuggestions(
      props.trip,
      props.lodgings,
      props.transits,
      props.visits,
      spotsById(),
      props.entries ?? [],
    ),
  );

  const urgentBookings = createMemo(() =>
    getUrgentBookingReminders(props.entries ?? [], todayIso(), 14),
  );

  const activeLodgingCount = createMemo(
    () => props.lodgings.filter((l) => l.status !== 'cancelled').length,
  );

  // Default to By Home Base when lodgings exist, otherwise By Day
  const grouping = createMemo<OverviewGrouping>(
    () => userGrouping() ?? (activeLodgingCount() > 0 ? 'base' : 'day'),
  );

  const byBase = createMemo(() =>
    buildItineraryByBase(
      props.trip,
      props.lodgings,
      props.transits,
      props.visits,
      spotsById(),
      destsById(),
    ),
  );

  const byDay = createMemo(() =>
    buildItineraryByDay(
      props.trip,
      props.lodgings,
      props.transits,
      props.visits,
      spotsById(),
      destsById(),
    ),
  );

  const coverage = createMemo(() => byDay().coverage);

  const dayRoutesProjection = createMemo(() =>
    buildTripDayRoutes(
      props.visits,
      spotsById(),
      destsById(),
      props.lodgings,
      props.transits,
    ),
  );

  const hasMapData = createMemo(
    () =>
      props.visits.length > 0 || props.lodgings.length > 0 || props.transits.length > 0,
  );

  const renderTransitRow = (t: Transit) => (
    <div class="itinerary-item-row">
      <TransitModeIcon mode={t.mode} size={14} />
      <span class="itinerary-item-title">{t.title}</span>
      <span class="pill">{TRANSIT_MODE_LABELS[t.mode]}</span>
      <Show when={t.departure_date || t.departure_time}>
        <span class="pill pill-warm">
          {t.arrival_date && t.departure_date && t.arrival_date !== t.departure_date
            ? `${[t.departure_date, t.departure_time].filter(Boolean).join(' ')} → ${[t.arrival_date, t.arrival_time].filter(Boolean).join(' ')}`
            : [t.departure_date, t.departure_time].filter(Boolean).join(' · ')}
        </span>
      </Show>
      <Show when={t.origin_name || t.destination_name}>
        <span class="list-row-sub">
          {t.origin_name || 'Origin'} → {t.destination_name || 'Destination'}
        </span>
      </Show>
      <Show when={t.reference_number}>
        <span class="pill">Ref: {t.reference_number}</span>
      </Show>
      <span
        class="pill"
        classList={{ 'pill-accent': t.status === 'booked' || t.status === 'completed' }}
      >
        {t.status}
      </span>
    </div>
  );

  const renderVisitRow = (v: Visit, spot: Spot | null, dest: Destination | null) => (
    <div class="itinerary-item-row">
      <MapPin size={14} class="kind-icon" aria-hidden="true" />
      <Show
        when={spot}
        fallback={<span class="itinerary-item-title">Spot Visit</span>}
      >
        {(s) => (
          <A
            href={spotHref(s().destination, s().id)}
            class="itinerary-item-title inline-place-link"
            title={`Open ${s().name} in Places`}
          >
            {s().name}
          </A>
        )}
      </Show>
      <Show when={dest}>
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
      <Show when={v.time}>
        <span class="pill">{v.time}</span>
      </Show>
      <span class="pill" classList={{ 'pill-accent': v.status === 'visited' }}>
        {v.status}
      </span>
      <Show when={v.verdict}>
        <span class="pill pill-warm">{v.verdict}</span>
      </Show>
    </div>
  );

  return (
    <div class="tab-panel">
      <Show when={props.onAcceptBookingReminder && props.onDismissBookingReminder}>
        <BookingRemindersBanner
          suggestions={bookingSuggestions()}
          urgentReminders={urgentBookings()}
          canEdit={props.canEdit}
          onAcceptSuggestion={(s) => props.onAcceptBookingReminder!(s)}
          onDismissSuggestion={(s) => props.onDismissBookingReminder!(s)}
          onMarkUrgentDone={props.onMarkBookingDone}
          onOpenPunchList={props.onOpenPunchList}
        />
      </Show>

      <TripClimateCard
        climate={props.climate ?? null}
        hasCoordinates={Boolean(props.climateHasCoords)}
        isDated={Boolean(props.trip.start)}
        loading={Boolean(props.climateLoading)}
        error={props.climateError ?? null}
        isOnline={props.isOnline !== false}
        onRefresh={() => props.onRefreshClimate?.()}
        onOpenPlaces={() => props.onOpenSection('places')}
      />

      {/* Summary & Grouping Controls */}
      <div class="card editor-card">
        <div class="toolbar">
          <div class="chip-list">
            <Show when={coverage().totalNights > 0}>
              <Show
                when={
                  coverage().uncoveredNights.length === 0 &&
                  coverage().overlappingNights.length === 0
                }
                fallback={
                  <span class="pill pill-warm">
                    <AlertTriangle size={12} style={{ 'margin-right': '4px' }} />
                    {coverage().coveredNights}/{coverage().totalNights} nights covered
                  </span>
                }
              >
                <span class="pill pill-accent">
                  <CheckCircle2 size={12} style={{ 'margin-right': '4px' }} />
                  {coverage().totalNights}/{coverage().totalNights} nights covered
                </span>
              </Show>
            </Show>
            <Show when={coverage().interStayGaps.length > 0}>
              <span class="pill pill-warm">
                <AlertTriangle size={12} style={{ 'margin-right': '4px' }} />
                {coverage().interStayGaps.length} transit gap
                {coverage().interStayGaps.length === 1 ? '' : 's'}
              </span>
            </Show>
            <Show when={coverage().overlappingNights.length > 0}>
              <span class="pill pill-danger">
                <AlertTriangle size={12} style={{ 'margin-right': '4px' }} />
                {coverage().overlappingNights.length} overlapping night
                {coverage().overlappingNights.length === 1 ? '' : 's'}
              </span>
            </Show>
            <span class="pill">
              {props.lodgings.length} stay{props.lodgings.length === 1 ? '' : 's'} ·{' '}
              {props.transits.length} transit · {props.visits.length} visit
              {props.visits.length === 1 ? '' : 's'}
            </span>
          </div>

          <div class="filter-group" role="group" aria-label="Group itinerary by">
            <button
              type="button"
              class="chip"
              classList={{ active: grouping() === 'base' }}
              onClick={() => setUserGrouping('base')}
            >
              <Layers size={13} style={{ 'margin-right': '4px' }} />
              By Home Base
            </button>
            <button
              type="button"
              class="chip"
              classList={{ active: grouping() === 'day' }}
              onClick={() => setUserGrouping('day')}
            >
              <Calendar size={13} style={{ 'margin-right': '4px' }} />
              By Day
            </button>
          </div>
        </div>
      </div>

      {/* Collapsible Route Map */}
      <Show when={hasMapData()}>
        <div class="card editor-card">
          <button
            type="button"
            class="toolbar budget-collapse-btn"
            aria-expanded={showMap()}
            onClick={() => setShowMap((v) => !v)}
          >
            <span
              class="card-title"
              style={{ margin: 0, display: 'inline-flex', 'align-items': 'center', gap: '6px' }}
            >
              <Show when={showMap()} fallback={<ChevronRight size={16} />}>
                <ChevronDown size={16} />
              </Show>
              Itinerary &amp; Route Map
            </span>
          </button>
          <Show when={showMap()}>
            <TripRouteMap
              routes={dayRoutesProjection()}
              spotsById={spotsById()}
              onOpenSpot={(destId, spotId) => navigate(spotHref(destId, spotId))}
            />
          </Show>
        </div>
      </Show>

      {/* Main Itinerary View */}
      <Switch>
        <Match when={grouping() === 'base'}>
          <Show
            when={byBase().chapters.length > 0}
            fallback={
              <div class="card empty-state">
                Nothing scheduled yet. Add{' '}
                <button
                  type="button"
                  class="btn btn-sm"
                  style={{ margin: '0 4px' }}
                  onClick={() => props.onOpenSection('lodging')}
                >
                  Lodging
                </button>
                ,{' '}
                <button
                  type="button"
                  class="btn btn-sm"
                  style={{ margin: '0 4px' }}
                  onClick={() => props.onOpenSection('transit')}
                >
                  Transit
                </button>
                , or{' '}
                <button
                  type="button"
                  class="btn btn-sm"
                  style={{ margin: '0 4px' }}
                  onClick={() => props.onOpenSection('places')}
                >
                  Places &amp; Visits
                </button>{' '}
                to build your itinerary.
              </div>
            }
          >
            <div class="tree-stack">
              <For each={byBase().chapters}>
                {(chapter) => (
                  <Switch>
                    <Match when={chapter.kind === 'spanning'}>
                      {(() => {
                        const c = chapter as Extract<typeof chapter, { kind: 'spanning' }>;
                        return (
                          <div class="card editor-card itinerary-chapter">
                            <div class="toolbar">
                              <div class="list-row-title-line">
                                <h3 class="card-title" style={{ margin: 0 }}>
                                  Multi-Day Mobility
                                </h3>
                                <span class="pill">Covers multiple days / stays</span>
                              </div>
                            </div>
                            <div class="itinerary-item-list">
                              <For each={c.transits}>{(t) => renderTransitRow(t)}</For>
                            </div>
                          </div>
                        );
                      })()}
                    </Match>

                    <Match when={chapter.kind === 'arrival'}>
                      {(() => {
                        const c = chapter as Extract<typeof chapter, { kind: 'arrival' }>;
                        return (
                          <div class="card editor-card itinerary-chapter">
                            <div class="toolbar">
                              <div class="list-row-title-line">
                                <h3 class="card-title" style={{ margin: 0 }}>
                                  Getting There
                                </h3>
                                <Show when={c.date}>
                                  <span class="pill pill-warm">{c.date}</span>
                                  <TimeAgoBadge date={c.date} />
                                </Show>
                              </div>
                              <button
                                type="button"
                                class="btn btn-sm"
                                onClick={() =>
                                  props.onAddTransit({
                                    mode: 'flight',
                                    departure_date: c.date,
                                    arrival_date: c.date,
                                    to_lodging: c.targetLodging?.id ?? null,
                                    destination_name: c.targetLodging?.name ?? '',
                                  })
                                }
                              >
                                <Plus size={13} />
                                Add Transit
                              </button>
                            </div>
                            <Show
                              when={c.transits.length > 0}
                              fallback={
                                <div class="readiness-item readiness-hint">
                                  <div class="readiness-text">
                                    <Info size={14} aria-hidden="true" />
                                    <span>
                                      No arrival transit logged yet
                                      {c.targetLodging ? ` to ${c.targetLodging.name}` : ''}.
                                    </span>
                                  </div>
                                </div>
                              }
                            >
                              <div class="itinerary-item-list">
                                <For each={c.transits}>{(t) => renderTransitRow(t)}</For>
                              </div>
                            </Show>
                          </div>
                        );
                      })()}
                    </Match>

                    <Match when={chapter.kind === 'uncovered_gap'}>
                      {(() => {
                        const c = chapter as Extract<typeof chapter, { kind: 'uncovered_gap' }>;
                        return (
                          <div class="readiness-item readiness-warn">
                            <div class="readiness-text">
                              <AlertTriangle size={15} aria-hidden="true" />
                              <span>
                                <strong>
                                  {c.nights} night{c.nights === 1 ? '' : 's'}
                                </strong>{' '}
                                without lodging ({c.start} → {c.end})
                              </span>
                            </div>
                            <button
                              type="button"
                              class="btn btn-sm"
                              onClick={() =>
                                props.onAddLodging({ check_in: c.start, check_out: c.end })
                              }
                            >
                              <Plus size={13} />
                              Add Lodging
                            </button>
                          </div>
                        );
                      })()}
                    </Match>

                    <Match when={chapter.kind === 'stay'}>
                      {(() => {
                        const c = chapter as Extract<typeof chapter, { kind: 'stay' }>;
                        const l = c.lodging;
                        return (
                          <div class="card editor-card itinerary-chapter itinerary-stay-chapter">
                            <div class="toolbar">
                              <div class="list-row-title-line">
                                <BedDouble size={16} class="kind-icon" aria-hidden="true" />
                                <Show
                                  when={c.spot}
                                  fallback={
                                    <h3 class="card-title" style={{ margin: 0 }}>
                                      {l.name}
                                    </h3>
                                  }
                                >
                                  {(s) => (
                                    <A
                                      href={spotHref(s().destination, s().id)}
                                      class="card-title inline-place-link"
                                      style={{ margin: 0 }}
                                    >
                                      {l.name}
                                    </A>
                                  )}
                                </Show>
                                <span class="pill">{LODGING_KIND_LABELS[l.kind]}</span>
                                <span class="pill pill-warm">
                                  {l.check_in} → {l.check_out}
                                  {c.nights > 0 ? ` · ${c.nights}n` : ''}
                                </span>
                                <TimeAgoBadge date={l.check_in} endDate={l.check_out} />
                                <span
                                  class="pill"
                                  classList={{
                                    'pill-accent': l.status === 'booked' || l.status === 'stayed',
                                  }}
                                >
                                  {l.status}
                                </span>
                              </div>
                              <button
                                type="button"
                                class="btn btn-sm"
                                onClick={() => props.onOpenSection('places')}
                              >
                                <Plus size={13} />
                                Add Visits
                              </button>
                            </div>

                            <Show
                              when={c.days.length > 0}
                              fallback={
                                <p class="card-body" style={{ margin: 0 }}>
                                  No visits scheduled during this stay yet.
                                </p>
                              }
                            >
                              <div class="itinerary-day-stack">
                                <For each={c.days}>
                                  {(day) => (
                                    <div class="itinerary-day-block">
                                      <div class="section-label">
                                        {day.dayNumber ? `Day ${day.dayNumber} · ` : ''}
                                        {day.date}
                                      </div>
                                      <div class="itinerary-item-list">
                                        <For each={day.visits}>
                                          {(item) =>
                                            renderVisitRow(item.visit, item.spot, item.destination)
                                          }
                                        </For>
                                      </div>
                                    </div>
                                  )}
                                </For>
                              </div>
                            </Show>
                          </div>
                        );
                      })()}
                    </Match>

                    <Match when={chapter.kind === 'transfer'}>
                      {(() => {
                        const c = chapter as Extract<typeof chapter, { kind: 'transfer' }>;
                        return (
                          <Show
                            when={!c.missing}
                            fallback={
                              <div class="readiness-item readiness-warn">
                                <div class="readiness-text">
                                  <AlertTriangle size={15} aria-hidden="true" />
                                  <span>
                                    No transit planned: <strong>{c.from.name}</strong> →{' '}
                                    <strong>{c.to.name}</strong> ({c.date})
                                  </span>
                                </div>
                                <button
                                  type="button"
                                  class="btn btn-sm"
                                  onClick={() =>
                                    props.onAddTransit({
                                      mode: 'drive',
                                      title: `${c.from.name} → ${c.to.name}`,
                                      departure_date: c.date,
                                      arrival_date: c.to.check_in,
                                      from_lodging: c.from.id,
                                      to_lodging: c.to.id,
                                      origin_name: c.from.name,
                                      destination_name: c.to.name,
                                    })
                                  }
                                >
                                  <Plus size={13} />
                                  Add Transit
                                </button>
                              </div>
                            }
                          >
                            <div class="itinerary-transfer-bar">
                              <div class="section-label" style={{ margin: 0 }}>
                                Transfer · {c.from.name} → {c.to.name} ({c.date})
                              </div>
                              <div class="itinerary-item-list">
                                <For each={c.transits}>{(t) => renderTransitRow(t)}</For>
                              </div>
                            </div>
                          </Show>
                        );
                      })()}
                    </Match>

                    <Match when={chapter.kind === 'return'}>
                      {(() => {
                        const c = chapter as Extract<typeof chapter, { kind: 'return' }>;
                        return (
                          <div class="card editor-card itinerary-chapter">
                            <div class="toolbar">
                              <div class="list-row-title-line">
                                <h3 class="card-title" style={{ margin: 0 }}>
                                  Heading Home
                                </h3>
                                <Show when={c.date}>
                                  <span class="pill pill-warm">{c.date}</span>
                                  <TimeAgoBadge date={c.date} />
                                </Show>
                              </div>
                              <button
                                type="button"
                                class="btn btn-sm"
                                onClick={() =>
                                  props.onAddTransit({
                                    mode: 'flight',
                                    departure_date: c.date,
                                    arrival_date: c.date,
                                    from_lodging: c.fromLodging?.id ?? null,
                                    origin_name: c.fromLodging?.name ?? '',
                                  })
                                }
                              >
                                <Plus size={13} />
                                Add Return
                              </button>
                            </div>
                            <Show
                              when={c.transits.length > 0}
                              fallback={
                                <div class="readiness-item readiness-hint">
                                  <div class="readiness-text">
                                    <Info size={14} aria-hidden="true" />
                                    <span>
                                      No return transit logged yet
                                      {c.fromLodging ? ` from ${c.fromLodging.name}` : ''}.
                                    </span>
                                  </div>
                                </div>
                              }
                            >
                              <div class="itinerary-item-list">
                                <For each={c.transits}>{(t) => renderTransitRow(t)}</For>
                              </div>
                            </Show>
                          </div>
                        );
                      })()}
                    </Match>

                    <Match when={chapter.kind === 'unassigned'}>
                      {(() => {
                        const c = chapter as Extract<typeof chapter, { kind: 'unassigned' }>;
                        return (
                          <div class="card editor-card itinerary-chapter">
                            <h3 class="card-title" style={{ margin: 0 }}>
                              Unscheduled / Other Items
                            </h3>
                            <div class="itinerary-item-list">
                              <For each={c.unassignedTransits}>
                                {(t) => renderTransitRow(t)}
                              </For>
                              <For each={c.datedVisits}>
                                {(item) => (
                                  <div class="itinerary-item-row">
                                    <Show when={item.visit.date}>
                                      <span class="pill pill-warm">{item.visit.date}</span>
                                    </Show>
                                    {renderVisitRow(item.visit, item.spot, item.destination)}
                                  </div>
                                )}
                              </For>
                              <For each={c.unscheduledVisits}>
                                {(item) =>
                                  renderVisitRow(item.visit, item.spot, item.destination)
                                }
                              </For>
                            </div>
                          </div>
                        );
                      })()}
                    </Match>
                  </Switch>
                )}
              </For>
            </div>
          </Show>
        </Match>

        <Match when={grouping() === 'day'}>
          <Show
            when={
              byDay().days.length > 0 ||
              byDay().unscheduledVisits.length > 0 ||
              byDay().unscheduledTransits.length > 0
            }
            fallback={
              <div class="card empty-state">
                Set trip dates or add Lodging, Transit, or Visits to view your day-by-day itinerary.
              </div>
            }
          >
            <div class="tree-stack">
              <For each={byDay().days}>
                {(day) => (
                  <div class="card editor-card itinerary-chapter">
                    <div class="toolbar">
                      <div class="list-row-title-line">
                        <h3 class="card-title" style={{ margin: 0 }}>
                          {day.dayNumber ? `Day ${day.dayNumber} · ` : ''}
                          {day.date}
                        </h3>
                        <TimeAgoBadge date={day.date} />
                        <For each={day.nightLodgings}>
                          {(l) => (
                            <span class="pill pill-warm">
                              <BedDouble size={12} style={{ 'margin-right': '4px' }} />
                              {l.name}
                            </span>
                          )}
                        </For>
                      </div>
                    </div>

                    <Show when={day.missingLodging}>
                      <div class="readiness-item readiness-warn">
                        <div class="readiness-text">
                          <AlertTriangle size={14} aria-hidden="true" />
                          <span>No lodging planned for the night of {day.date}</span>
                        </div>
                        <button
                          type="button"
                          class="btn btn-sm"
                          onClick={() => props.onAddLodging({ check_in: day.date })}
                        >
                          <Plus size={13} />
                          Add Lodging
                        </button>
                      </div>
                    </Show>

                    <Show when={day.overlappingLodging}>
                      <div class="readiness-item readiness-danger">
                        <div class="readiness-text">
                          <AlertTriangle size={14} aria-hidden="true" />
                          <span>
                            Overlapping lodging:{' '}
                            {day.nightLodgings.map((l) => l.name).join(' & ')}
                          </span>
                        </div>
                      </div>
                    </Show>

                    <For each={day.interStayGaps}>
                      {(gap) => (
                        <div class="readiness-item readiness-warn">
                          <div class="readiness-text">
                            <AlertTriangle size={14} aria-hidden="true" />
                            <span>
                              No transit planned: <strong>{gap.from.name}</strong> →{' '}
                              <strong>{gap.to.name}</strong>
                            </span>
                          </div>
                          <button
                            type="button"
                            class="btn btn-sm"
                            onClick={() =>
                              props.onAddTransit({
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

                    <Show
                      when={day.entries.length > 0}
                      fallback={
                        <p class="card-body" style={{ margin: 0 }}>
                          Open day — no visits or transit scheduled yet.
                        </p>
                      }
                    >
                      <div class="itinerary-item-list">
                        <For each={day.entries}>
                          {(entry) => (
                            <Switch>
                              <Match when={entry.kind === 'transit'}>
                                {renderTransitRow(
                                  (entry as Extract<typeof entry, { kind: 'transit' }>).transit,
                                )}
                              </Match>
                              <Match when={entry.kind === 'lodging_checkin'}>
                                {(() => {
                                  const e = entry as Extract<
                                    typeof entry,
                                    { kind: 'lodging_checkin' }
                                  >;
                                  return (
                                    <div class="itinerary-item-row">
                                      <BedDouble size={14} class="kind-icon" aria-hidden="true" />
                                      <span class="itinerary-item-title">
                                        Check-in: {e.lodging.name}
                                      </span>
                                      <Show when={e.lodging.check_in_time}>
                                        <span class="pill">{e.lodging.check_in_time}</span>
                                      </Show>
                                      <span class="pill">{e.lodging.status}</span>
                                    </div>
                                  );
                                })()}
                              </Match>
                              <Match when={entry.kind === 'lodging_checkout'}>
                                {(() => {
                                  const e = entry as Extract<
                                    typeof entry,
                                    { kind: 'lodging_checkout' }
                                  >;
                                  return (
                                    <div class="itinerary-item-row">
                                      <BedDouble size={14} class="kind-icon" aria-hidden="true" />
                                      <span class="itinerary-item-title">
                                        Check-out: {e.lodging.name}
                                      </span>
                                      <Show when={e.lodging.check_out_time}>
                                        <span class="pill">{e.lodging.check_out_time}</span>
                                      </Show>
                                    </div>
                                  );
                                })()}
                              </Match>
                              <Match when={entry.kind === 'visit'}>
                                {(() => {
                                  const e = entry as Extract<typeof entry, { kind: 'visit' }>;
                                  return renderVisitRow(e.visit, e.spot, e.destination);
                                })()}
                              </Match>
                            </Switch>
                          )}
                        </For>
                      </div>
                    </Show>
                  </div>
                )}
              </For>

              <Show
                when={
                  byDay().unscheduledVisits.length > 0 ||
                  byDay().unscheduledTransits.length > 0
                }
              >
                <div class="card editor-card itinerary-chapter">
                  <h3 class="card-title" style={{ margin: 0 }}>
                    Unscheduled
                  </h3>
                  <div class="itinerary-item-list">
                    <For each={byDay().unscheduledTransits}>{(t) => renderTransitRow(t)}</For>
                    <For each={byDay().unscheduledVisits}>
                      {(item) => renderVisitRow(item.visit, item.spot, item.destination)}
                    </For>
                  </div>
                </div>
              </Show>
            </div>
          </Show>
        </Match>
      </Switch>
    </div>
  );
}
