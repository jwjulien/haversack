import {
  buildTripClonePlan,
  type BudgetCategory,
  type Lodging,
  type Transit,
  type TripCloneOptions,
  type Visit,
} from '@/engine';
import { createBudgetCategory, listBudgetCategories } from './pb-budget';
import { activeHouseholdId } from './pb-households';
import { createLodging, createTransit, listLodgings, listTransits } from './pb-logistics';
import { createVisit, listVisits } from './pb-places';
import {
  createTripWithEntries,
  getTrip,
  getTripListConfig,
  type TripRecord,
} from './pb-trips';
import { currentUser } from './pocketbase';

export interface CloneTripSourceSummary {
  trip: TripRecord;
  visits: Visit[];
  lodgings: Lodging[];
  transits: Transit[];
  budgetCategories: BudgetCategory[];
}

/**
 * Loads all source Trip records needed for cloning (merging the active household's
 * Order Form config onto `trip.answers` and `trip.setup`).
 */
export async function loadCloneSourceSummary(tripId: string): Promise<CloneTripSourceSummary> {
  const [rawTrip, listConfig, allVisits, lodgings, transits, budgetCategories] = await Promise.all([
    getTrip(tripId),
    getTripListConfig(tripId).catch(() => null),
    listVisits().catch(() => [] as Visit[]),
    listLodgings(tripId).catch(() => [] as Lodging[]),
    listTransits(tripId).catch(() => [] as Transit[]),
    listBudgetCategories(tripId).catch(() => [] as BudgetCategory[]),
  ]);

  const trip: TripRecord = listConfig
    ? { ...rawTrip, answers: listConfig.answers, setup: listConfig.setup }
    : rawTrip.household && activeHouseholdId() && rawTrip.household !== activeHouseholdId()
      ? { ...rawTrip, answers: {}, setup: null }
      : rawTrip;

  return {
    trip,
    visits: allVisits.filter((v) => v.trip === tripId),
    lodgings,
    transits,
    budgetCategories,
  };
}

/**
 * Executes a Trip clone in PocketBase using pure drafts from `buildTripClonePlan`:
 * 1. Creates the new Trip (and its `trip_list_configs` record) without touching the source Trip.
 * 2. Clones Lodging stays and records `oldLodgingId -> newLodgingId`.
 * 3. Clones Transit legs, remapping `from_lodging` / `to_lodging` to the newly created Lodging IDs.
 * 4. Clones Visits (filtered & date-shifted).
 * 5. Clones Budget Categories (planned targets only; never expenses or receipts).
 *
 * Historical Journals, Photos, Documents, Votes, Expenses, and Trip Entries are never copied.
 */
export async function executeTripClone(
  source: CloneTripSourceSummary,
  options: TripCloneOptions,
): Promise<TripRecord> {
  const me = currentUser()?.id;
  const members =
    options.members && options.members.length > 0
      ? options.members
      : me
        ? Array.from(new Set([me, ...source.trip.members]))
        : source.trip.members;

  const plan = buildTripClonePlan(source, { ...options, members });

  const createdTrip = await createTripWithEntries(
    {
      name: plan.trip.name,
      start: plan.trip.start,
      end: plan.trip.end,
      members: plan.trip.members,
      answers: plan.trip.answers,
      setup: plan.trip.setup,
      status: plan.trip.status,
      home_currency: plan.trip.home_currency,
      exchange_rates: plan.trip.exchange_rates,
      notes: plan.trip.notes,
      waypoints: plan.trip.waypoints,
    },
    [],
  );

  // 1. Clone Lodging stays and map sourceId -> newId
  const lodgingIdMap = new Map<string, string>();
  for (const l of plan.lodgings) {
    const created = await createLodging({
      ...l.payload,
      trip: createdTrip.id,
    });
    lodgingIdMap.set(l.sourceId, created.id);
  }

  // 2. Clone Transit legs with remapped lodging links
  const activeHh = activeHouseholdId();
  for (const t of plan.transits) {
    await createTransit({
      ...t.payload,
      trip: createdTrip.id,
      household: t.payload.household ? activeHh ?? t.payload.household : null,
      from_lodging: t.sourceFromLodging ? lodgingIdMap.get(t.sourceFromLodging) ?? null : null,
      to_lodging: t.sourceToLodging ? lodgingIdMap.get(t.sourceToLodging) ?? null : null,
    });
  }

  // 3. Clone Visits
  for (const v of plan.visits) {
    await createVisit({
      ...v.payload,
      trip: createdTrip.id,
    });
  }

  // 4. Clone Budget Categories (allowances only, never actual expenses)
  for (const cat of plan.budgetCategories) {
    await createBudgetCategory({
      ...cat.payload,
      trip: createdTrip.id,
    });
  }

  return createdTrip;
}
