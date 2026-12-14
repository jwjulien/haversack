import { A } from '@solidjs/router';
import { ArrowRight, BedDouble, Calendar, Compass, MapPin } from 'lucide-solid';
import { For, Show, createMemo, createResource } from 'solid-js';
import {
  buildTodaySnapshot,
  getLocalTodayIso,
  pickActiveTodayTrips,
  type Destination,
  type Spot,
} from '@/engine';
import { getOfflineTripPack } from '@/lib/offline-packs';
import { listLodgings, listTransits } from '@/lib/pb-logistics';
import { listSpots, listVisits } from '@/lib/pb-places';
import type { TripRecord } from '@/lib/pb-trips';

export interface ActiveTripHeroCardProps {
  trips: TripRecord[];
  destinations: Destination[];
}

interface HeroSummary {
  dayNumber: number | null;
  totalDays: number | null;
  baseName: string | null;
  nextStopName: string | null;
  nextStopTime: string | null;
  stopsCount: number;
}

async function loadHeroSummary(
  trip: TripRecord,
  destinations: Destination[],
): Promise<HeroSummary | null> {
  const todayIso = getLocalTodayIso();
  const isOffline = typeof navigator !== 'undefined' && !navigator.onLine;

  try {
    if (isOffline) {
      const pack = await getOfflineTripPack(trip.id);
      if (!pack) return null;
      const snap = buildTodaySnapshot({
        trip,
        targetDate: todayIso,
        todayIso,
        lodgings: pack.lodgings,
        transits: pack.transits,
        visits: pack.visits,
        spots: pack.spots,
        destinations: pack.destinations,
        documents: pack.documents ?? [],
        entries: pack.entries,
        journalEntries: pack.journalEntries,
        photos: pack.tripPhotos,
      });
      const nextStop = snap.visits.find((v) => v.visit.status === 'planned') ?? snap.visits[0];
      return {
        dayNumber: snap.dayNumber,
        totalDays: snap.totalDays,
        baseName: snap.primaryBase?.name ?? null,
        nextStopName: nextStop?.spot?.name ?? null,
        nextStopTime: nextStop?.visit.time ?? null,
        stopsCount: snap.visits.length,
      };
    }

    const [lodgings, transits, allVisits, spots] = await Promise.all([
      listLodgings(trip.id).catch(() => []),
      listTransits(trip.id).catch(() => []),
      listVisits().catch(() => []),
      listSpots().catch(() => [] as Spot[]),
    ]);

    const snap = buildTodaySnapshot({
      trip,
      targetDate: todayIso,
      todayIso,
      lodgings,
      transits,
      visits: allVisits.filter((v) => v.trip === trip.id),
      spots,
      destinations,
      documents: [],
      entries: [],
      journalEntries: [],
      photos: [],
    });
    const nextStop = snap.visits.find((v) => v.visit.status === 'planned') ?? snap.visits[0];
    return {
      dayNumber: snap.dayNumber,
      totalDays: snap.totalDays,
      baseName: snap.primaryBase?.name ?? null,
      nextStopName: nextStop?.spot?.name ?? null,
      nextStopTime: nextStop?.visit.time ?? null,
      stopsCount: snap.visits.length,
    };
  } catch {
    return null;
  }
}

export function ActiveTripHeroCard(props: ActiveTripHeroCardProps) {
  const activeTrips = createMemo(() => pickActiveTodayTrips(props.trips));
  const primary = createMemo(() => activeTrips()[0] ?? null);
  const others = createMemo(() => activeTrips().slice(1));

  const [summary] = createResource(
    () => primary(),
    (trip) => loadHeroSummary(trip, props.destinations),
  );

  return (
    <Show when={primary()}>
      {(trip) => (
        <div class="card today-hero-card" role="region" aria-label="Active trip today">
          <div class="today-hero-main">
            <div class="today-hero-eyebrow">
              <span class="pill pill-accent">
                <Compass size={12} aria-hidden="true" />
                On-Trip Today
              </span>
              <Show when={summary()?.dayNumber}>
                {(day) => (
                  <span class="pill">
                    Day {day()}
                    <Show when={summary()?.totalDays}>{(total) => ` of ${total()}`}</Show>
                  </span>
                )}
              </Show>
            </div>

            <h2 class="today-hero-title">{trip().name}</h2>

            <div class="today-hero-meta">
              <Show when={trip().start}>
                <span class="trip-meta-item">
                  <Calendar size={13} aria-hidden="true" />
                  {trip().start}
                  {trip().end ? ` → ${trip().end}` : ''}
                </span>
              </Show>
              <Show when={summary()?.baseName}>
                {(base) => (
                  <span class="trip-meta-item">
                    <BedDouble size={13} aria-hidden="true" />
                    Base: <strong>{base()}</strong>
                  </span>
                )}
              </Show>
              <Show when={summary()?.nextStopName}>
                {(stop) => (
                  <span class="trip-meta-item">
                    <MapPin size={13} aria-hidden="true" />
                    Next: <strong>{stop()}</strong>
                    <Show when={summary()?.nextStopTime}>
                      {(t) => ` · ${t()}`}
                    </Show>
                  </span>
                )}
              </Show>
            </div>
          </div>

          <div class="today-hero-actions">
            <A href={`/trips/${trip().id}?view=today`} class="btn btn-primary">
              Jump to Today
              <ArrowRight size={15} aria-hidden="true" />
            </A>
            <A href={`/trips/${trip().id}`} class="btn btn-sm">
              Full Workspace
            </A>
          </div>

          <Show when={others().length > 0}>
            <div class="today-hero-others">
              <span class="field-hint">Also active:</span>
              <For each={others()}>
                {(other) => (
                  <A href={`/trips/${other.id}?view=today`} class="chip">
                    {other.name}
                  </A>
                )}
              </For>
            </div>
          </Show>
        </div>
      )}
    </Show>
  );
}
