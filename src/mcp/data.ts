import type PocketBase from 'pocketbase';
import type { RecordModel } from 'pocketbase';
import type {
  CatalogCommand,
  CatalogSnapshot,
  ChangeSetSource,
  ChangeSetStatus,
} from '@/commands';
import type {
  AnswerValue,
  BudgetCategory,
  Destination,
  DiscoveredPlace,
  DiscoveryLens,
  DueAnchor,
  Expense,
  Item,
  ItemKind,
  ItemLocation,
  JournalEntry,
  Location,
  LocationRef,
  Lodging,
  Module,
  Question,
  QuestionOption,
  QuestionSuggestionRule,
  QuestionType,
  RegionGuide,
  Rule,
  Setup,
  Transit,
  TripDocument,
  TripEntry,
  TripStatus,
  Visit,
} from '@/engine';

export interface McpTripRecord {
  id: string;
  name: string;
  start: string | null;
  end: string | null;
  members: string[];
  answers: Record<string, AnswerValue>;
  setup: string | null;
  status: TripStatus;
  notes: string;
  created: string;
  updated: string;
}

export interface McpChangeSetRecord {
  id: string;
  title: string;
  source: ChangeSetSource;
  commands: CatalogCommand[];
  status: ChangeSetStatus;
  created_by: string | null;
  applied_by: string | null;
  created: string;
  updated: string;
}

export interface McpUser {
  id: string;
  name: string;
  email: string;
}

export interface McpTripDetail {
  trip: McpTripRecord;
  entries: TripEntry[];
  visits: Visit[];
  lodgings: Lodging[];
  transits: Transit[];
  expenses: Expense[];
  budgetCategories: BudgetCategory[];
  journalEntries: JournalEntry[];
  documents: TripDocument[];
}

export interface HaversackDataSource {
  getCatalogSnapshot(): Promise<CatalogSnapshot>;
  listUsers(): Promise<McpUser[]>;
  listDestinations(): Promise<Destination[]>;
  listTrips(): Promise<McpTripRecord[]>;
  listAllTripEntries(): Promise<TripEntry[]>;
  listAllVisits(): Promise<Visit[]>;
  getTripDetail(tripId: string): Promise<McpTripDetail | null>;
  listChangeSets(status?: ChangeSetStatus): Promise<McpChangeSetRecord[]>;
  proposeChangeSet(input: {
    title: string;
    commands: CatalogCommand[];
    source?: ChangeSetSource;
  }): Promise<McpChangeSetRecord>;
  updateChangeSet?(
    id: string,
    input: {
      title: string;
      commands: CatalogCommand[];
    },
  ): Promise<McpChangeSetRecord>;
  discoverNearby?(params: {
    lat: number;
    lng: number;
    radiusM?: number;
    lens?: DiscoveryLens | 'all';
  }): Promise<{ items: DiscoveredPlace[]; warnings: string[] }>;
  discoverRegion?(query: string): Promise<{ guide: RegionGuide | null }>;
}

function asString(v: unknown, fallback = ''): string {
  return typeof v === 'string' ? v : fallback;
}

function asNullableString(v: unknown): string | null {
  return typeof v === 'string' && v.trim() ? v : null;
}

function asNullableNumber(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

function asStringArray(v: unknown): string[] {
  return Array.isArray(v) ? v.map((x) => String(x)) : [];
}

function asRecord(v: unknown): Record<string, unknown> {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
}

function mapSetup(r: RecordModel): Setup {
  return { id: r.id, name: asString(r.name), description: asString(r.description) };
}

function mapLocation(r: RecordModel): Location {
  return {
    id: r.id,
    name: asString(r.name),
    parent: asNullableString(r.parent),
    sort_order: typeof r.sort_order === 'number' ? r.sort_order : 0,
  };
}

function mapItem(r: RecordModel): Item {
  let default_location: LocationRef | null = null;
  if (asNullableString(r.default_container)) {
    default_location = { kind: 'item', id: String(r.default_container) };
  } else if (asNullableString(r.default_location)) {
    default_location = { kind: 'location', id: String(r.default_location) };
  }
  return {
    id: r.id,
    name: asString(r.name),
    kind: (r.kind as ItemKind) || 'pack',
    default_location,
    is_container: Boolean(r.is_container),
    qty_expr: asNullableString(r.qty_expr),
    notes: asString(r.notes),
    tags: asStringArray(r.tags),
    due_offset_days: asNullableNumber(r.due_offset_days),
    due_anchor: (asNullableString(r.due_anchor) as DueAnchor | null) ?? null,
    default_assignee: asNullableString(r.default_assignee),
  };
}

function mapItemLocation(r: RecordModel): ItemLocation | null {
  let target: LocationRef | null = null;
  if (asNullableString(r.target_container)) {
    target = { kind: 'item', id: String(r.target_container) };
  } else if (asNullableString(r.target_location)) {
    target = { kind: 'location', id: String(r.target_location) };
  }
  if (!target) return null;
  return {
    id: r.id,
    item: asString(r.item),
    setup: asString(r.setup),
    target,
  };
}

function mapModule(r: RecordModel): Module {
  return {
    id: r.id,
    name: asString(r.name),
    description: asString(r.description),
    items: asStringArray(r.items),
  };
}

function mapQuestion(r: RecordModel): Question {
  return {
    id: r.id,
    key: asString(r.key),
    label: asString(r.label),
    type: (r.type as QuestionType) || 'single',
    options: Array.isArray(r.options) ? (r.options as QuestionOption[]) : [],
    default_value: (r.default_value as AnswerValue) ?? undefined,
    order: typeof r.order === 'number' ? r.order : 0,
    show_when: r.show_when ?? null,
    suggest_from: Array.isArray(r.suggest_from)
      ? (r.suggest_from as QuestionSuggestionRule[])
      : null,
  };
}

function mapRule(r: RecordModel): Rule {
  return {
    id: r.id,
    name: asString(r.name),
    when: r.when ?? null,
    include_module: asNullableString(r.include_module),
    include_item: asNullableString(r.include_item),
    set_setup: asNullableString(r.set_setup),
    qty_override: asNullableString(r.qty_override),
    enabled: Boolean(r.enabled),
  };
}

function mapDestination(r: RecordModel): Destination {
  return {
    id: r.id,
    name: asString(r.name),
    category: (r.category as Destination['category']) || 'area',
    stance: (r.stance as Destination['stance']) || 'recommended',
    tags: asStringArray(r.tags),
    recommended_by: asString(r.recommended_by),
    url: asString(r.url),
    address: asString(r.address),
    latitude: asNullableNumber(r.latitude),
    longitude: asNullableNumber(r.longitude),
    radius_m: asNullableNumber(r.radius_m),
    estimated_cost: asNullableNumber(r.estimated_cost),
    estimated_cost_currency: asString(r.estimated_cost_currency, 'USD'),
    estimated_cost_unit:
      (asNullableString(r.estimated_cost_unit) as Destination['estimated_cost_unit']) ?? null,
    attributes: asRecord(r.attributes) as Record<string, string>,
    notes: asString(r.notes),
  };
}

function mapTrip(r: RecordModel): McpTripRecord {
  return {
    id: r.id,
    name: asString(r.name),
    start: asNullableString(r.start),
    end: asNullableString(r.end),
    members: asStringArray(r.members),
    answers: asRecord(r.answers) as Record<string, AnswerValue>,
    setup: asNullableString(r.setup),
    status: (r.status as TripStatus) || 'planning',
    notes: asString(r.notes),
    created: asString(r.created),
    updated: asString(r.updated),
  };
}

function mapTripEntry(r: RecordModel): TripEntry {
  return {
    id: r.id,
    trip: asString(r.trip),
    item: asNullableString(r.item),
    name: asString(r.name),
    kind: (r.kind as ItemKind) || 'pack',
    qty: typeof r.qty === 'number' ? r.qty : 1,
    location_path: asStringArray(r.location_path),
    sources: asStringArray(r.sources),
    state: (r.state as TripEntry['state']) || 'pending',
    skip_reason: asNullableString(r.skip_reason) ?? undefined,
    added_late: Boolean(r.added_late),
    assignee: asNullableString(r.assignee),
    due: asNullableString(r.due),
  };
}

function mapVisit(r: RecordModel): Visit {
  return {
    id: r.id,
    trip: asString(r.trip),
    destination: asString(r.destination),
    status: (r.status as Visit['status']) || 'planned',
    date: asNullableString(r.date),
    time: asNullableString(r.time),
    sort_order: typeof r.sort_order === 'number' ? r.sort_order : 0,
    verdict: (asNullableString(r.verdict) as Visit['verdict']) ?? null,
    latitude: asNullableNumber(r.latitude),
    longitude: asNullableNumber(r.longitude),
    radius_m: asNullableNumber(r.radius_m),
    notes: asString(r.notes),
  };
}

function mapLodging(r: RecordModel): Lodging {
  return {
    id: r.id,
    trip: asString(r.trip),
    destination: asNullableString(r.destination),
    name: asString(r.name),
    kind: (r.kind as Lodging['kind']) || 'other',
    status: (r.status as Lodging['status']) || 'planned',
    check_in: asString(r.check_in),
    check_out: asString(r.check_out),
    check_in_time: asString(r.check_in_time),
    check_out_time: asString(r.check_out_time),
    address: asString(r.address),
    url: asString(r.url),
    confirmation_number: asString(r.confirmation_number),
    latitude: asNullableNumber(r.latitude),
    longitude: asNullableNumber(r.longitude),
    estimated_cost: asNullableNumber(r.estimated_cost),
    currency: asString(r.currency, 'USD'),
    attributes: asRecord(r.attributes) as Record<string, string>,
    notes: asString(r.notes),
  };
}

function mapTransit(r: RecordModel): Transit {
  return {
    id: r.id,
    trip: asString(r.trip),
    mode: (r.mode as Transit['mode']) || 'other',
    title: asString(r.title),
    status: (r.status as Transit['status']) || 'planned',
    carrier: asString(r.carrier),
    reference_number: asString(r.reference_number),
    url: asString(r.url),
    origin_name: asString(r.origin_name),
    origin_lat: asNullableNumber(r.origin_lat),
    origin_lng: asNullableNumber(r.origin_lng),
    destination_name: asString(r.destination_name),
    destination_lat: asNullableNumber(r.destination_lat),
    destination_lng: asNullableNumber(r.destination_lng),
    departure_date: asNullableString(r.departure_date),
    departure_time: asNullableString(r.departure_time),
    arrival_date: asNullableString(r.arrival_date),
    arrival_time: asNullableString(r.arrival_time),
    from_lodging: asNullableString(r.from_lodging),
    to_lodging: asNullableString(r.to_lodging),
    sort_order: typeof r.sort_order === 'number' ? r.sort_order : 0,
    estimated_cost: asNullableNumber(r.estimated_cost),
    currency: asString(r.currency, 'USD'),
    attributes: asRecord(r.attributes) as Record<string, string>,
    notes: asString(r.notes),
  };
}

function mapExpense(r: RecordModel): Expense {
  return {
    id: r.id,
    collectionId: r.collectionId,
    collectionName: r.collectionName,
    trip: asString(r.trip),
    category: asString(r.category),
    visit: asNullableString(r.visit),
    lodging: asNullableString(r.lodging),
    transit: asNullableString(r.transit),
    title: asString(r.title),
    status: (r.status as Expense['status']) || 'spent',
    amount: typeof r.amount === 'number' ? r.amount : 0,
    currency: asString(r.currency, 'USD'),
    home_amount: asNullableNumber(r.home_amount),
    date: asNullableString(r.date),
    receipts: asStringArray(r.receipts),
    notes: asString(r.notes),
  };
}

function mapBudgetCategory(r: RecordModel): BudgetCategory {
  return {
    id: r.id,
    trip: asString(r.trip),
    name: asString(r.name),
    allowance_mode: (r.allowance_mode as BudgetCategory['allowance_mode']) || 'none',
    allowance_amount: asNullableNumber(r.allowance_amount),
    sort_order: typeof r.sort_order === 'number' ? r.sort_order : 0,
  };
}

function mapJournalEntry(r: RecordModel): JournalEntry {
  return {
    id: r.id,
    trip: asString(r.trip),
    date: asString(r.date),
    time: asNullableString(r.time),
    sort_order: typeof r.sort_order === 'number' ? r.sort_order : 0,
    title: asString(r.title),
    body: asString(r.body),
    author: asNullableString(r.author),
  };
}

function mapDocument(r: RecordModel): TripDocument {
  return {
    id: r.id,
    collectionId: asString(r.collectionId),
    collectionName: asString(r.collectionName),
    trip: asString(r.trip),
    title: asString(r.title),
    category: (r.category as TripDocument['category']) || 'other',
    file: asNullableString(r.file),
    file_hash: asNullableString(r.file_hash),
    confirmation_code: asString(r.confirmation_code),
    notes: asString(r.notes),
    lodgings: Array.isArray(r.lodging)
      ? (r.lodging as unknown[]).map((v) => String(v)).filter(Boolean)
      : asNullableString(r.lodging)
        ? [asNullableString(r.lodging)!]
        : [],
    transits: Array.isArray(r.transit)
      ? (r.transit as unknown[]).map((v) => String(v)).filter(Boolean)
      : asNullableString(r.transit)
        ? [asNullableString(r.transit)!]
        : [],
    visits: Array.isArray(r.visit)
      ? (r.visit as unknown[]).map((v) => String(v)).filter(Boolean)
      : asNullableString(r.visit)
        ? [asNullableString(r.visit)!]
        : [],
    created: asString(r.created),
  };
}

function mapChangeSet(r: RecordModel): McpChangeSetRecord {
  return {
    id: r.id,
    title: asString(r.title),
    source: (r.source as ChangeSetSource) || 'user',
    commands: Array.isArray(r.commands) ? (r.commands as CatalogCommand[]) : [],
    status: (r.status as ChangeSetStatus) || 'proposed',
    created_by: asNullableString(r.created_by),
    applied_by: asNullableString(r.applied_by),
    created: asString(r.created),
    updated: asString(r.updated),
  };
}

async function safeList(
  pb: PocketBase,
  collection: string,
  options?: { sort?: string; filter?: string },
): Promise<RecordModel[]> {
  try {
    return await pb.collection(collection).getFullList({
      ...options,
      requestKey: null,
    });
  } catch {
    return [];
  }
}

export function createPocketBaseDataSource(
  pb: PocketBase,
  options?: { householdId?: string | null },
): HaversackDataSource {
  return {
    async getCatalogSnapshot(): Promise<CatalogSnapshot> {
      const [setups, locations, items, itemLocations, modules, questions, rules, destinations] =
        await Promise.all([
          safeList(pb, 'setups', { sort: 'name' }),
          safeList(pb, 'locations', { sort: 'sort_order,name' }),
          safeList(pb, 'items', { sort: 'name' }),
          safeList(pb, 'item_locations'),
          safeList(pb, 'modules', { sort: 'name' }),
          safeList(pb, 'questions', { sort: 'order,key' }),
          safeList(pb, 'rules', { sort: 'sort_order,created' }),
          safeList(pb, 'destinations', { sort: 'name' }),
        ]);

      return {
        setups: setups.map(mapSetup),
        locations: locations.map(mapLocation),
        items: items.map(mapItem),
        item_locations: itemLocations
          .map(mapItemLocation)
          .filter((x): x is ItemLocation => x !== null),
        modules: modules.map(mapModule),
        questions: questions.map(mapQuestion),
        rules: rules.map(mapRule),
        destinations: destinations.map(mapDestination),
      };
    },

    async listUsers(): Promise<McpUser[]> {
      const rows = await safeList(pb, 'users', { sort: 'name,email' });
      return rows.map((u) => ({
        id: u.id,
        name: asString(u.name) || asString(u.email) || u.id,
        email: asString(u.email),
      }));
    },

    async listDestinations(): Promise<Destination[]> {
      const rows = await safeList(pb, 'destinations', { sort: 'name' });
      return rows.map(mapDestination);
    },

    async listTrips(): Promise<McpTripRecord[]> {
      const rows = await safeList(pb, 'trips', { sort: '-start,-created' });
      return rows.map(mapTrip);
    },

    async listAllTripEntries(): Promise<TripEntry[]> {
      const rows = await safeList(pb, 'trip_entries');
      return rows.map(mapTripEntry);
    },

    async listAllVisits(): Promise<Visit[]> {
      const rows = await safeList(pb, 'visits', { sort: 'date,sort_order' });
      return rows.map(mapVisit);
    },

    async getTripDetail(tripId: string): Promise<McpTripDetail | null> {
      let tripRec: RecordModel;
      try {
        tripRec = await pb.collection('trips').getOne(tripId, { requestKey: null });
      } catch {
        return null;
      }
      const filter = `trip = "${tripId.replace(/"/g, '\\"')}"`;
      const [
        entries,
        visits,
        lodgings,
        transits,
        expenses,
        budgetCategories,
        journalEntries,
        documents,
      ] = await Promise.all([
        safeList(pb, 'trip_entries', { filter }),
        safeList(pb, 'visits', { filter, sort: 'date,sort_order' }),
        safeList(pb, 'lodgings', { filter, sort: 'check_in' }),
        safeList(pb, 'transits', { filter, sort: 'departure_date,sort_order' }),
        safeList(pb, 'expenses', { filter, sort: '-date' }),
        safeList(pb, 'budget_categories', { filter, sort: 'sort_order,name' }),
        safeList(pb, 'journal_entries', { filter, sort: '-date,-created' }),
        safeList(pb, 'trip_documents', { filter, sort: 'category,title' }),
      ]);

      return {
        trip: mapTrip(tripRec),
        entries: entries.map(mapTripEntry),
        visits: visits.map(mapVisit),
        lodgings: lodgings.map(mapLodging),
        transits: transits.map(mapTransit),
        expenses: expenses.map(mapExpense),
        budgetCategories: budgetCategories.map(mapBudgetCategory),
        journalEntries: journalEntries.map(mapJournalEntry),
        documents: documents.map(mapDocument),
      };
    },

    async listChangeSets(status?: ChangeSetStatus): Promise<McpChangeSetRecord[]> {
      const filters: string[] = [];
      if (options?.householdId) {
        filters.push(`household = "${options.householdId.replace(/"/g, '\\"')}"`);
      }
      if (status) {
        filters.push(`status = "${status}"`);
      }
      const rows = await safeList(pb, 'change_sets', {
        sort: '-created',
        filter: filters.length > 0 ? filters.join(' && ') : undefined,
      });
      return rows.map(mapChangeSet);
    },

    async proposeChangeSet(input): Promise<McpChangeSetRecord> {
      const authId = pb.authStore.record?.id ?? null;
      let householdId = options?.householdId?.trim() ?? '';
      if (!householdId) {
        try {
          const hhs = await pb.collection('households').getFullList({
            sort: 'created',
            requestKey: null,
          });
          householdId = hhs[0]?.id ?? '';
        } catch {
          householdId = '';
        }
      }
      const rec = await pb.collection('change_sets').create(
        {
          ...(householdId ? { household: householdId } : {}),
          title: input.title.trim(),
          source: input.source ?? 'mcp',
          commands: input.commands,
          status: 'proposed',
          created_by: authId,
          applied_by: null,
        },
        { requestKey: null },
      );
      return mapChangeSet(rec);
    },

    async updateChangeSet(id, input): Promise<McpChangeSetRecord> {
      const existing = await pb.collection('change_sets').getOne(id, { requestKey: null });
      if (String(existing.status ?? '') !== 'proposed') {
        throw new Error(
          `Change set "${id}" is already ${String(existing.status ?? 'closed')} and cannot be modified.`,
        );
      }
      const rec = await pb.collection('change_sets').update(
        id,
        {
          title: input.title.trim(),
          commands: input.commands,
        },
        { requestKey: null },
      );
      return mapChangeSet(rec);
    },

    async discoverNearby(params) {
      const q = new URLSearchParams({
        lat: String(params.lat),
        lng: String(params.lng),
        radius: String(Math.round(params.radiusM ?? 24000)),
        lens: params.lens ?? 'all',
      });
      const res = await pb.send<{ items?: DiscoveredPlace[]; warnings?: string[] }>(
        `/api/haversack/discover/nearby?${q.toString()}`,
        { method: 'GET', requestKey: null },
      );
      return {
        items: Array.isArray(res?.items) ? res.items : [],
        warnings: Array.isArray(res?.warnings) ? res.warnings : [],
      };
    },

    async discoverRegion(query) {
      const trimmed = query.trim();
      if (trimmed.length < 2) return { guide: null };
      const q = new URLSearchParams({ q: trimmed });
      const res = await pb.send<{ guide?: RegionGuide | null }>(
        `/api/haversack/discover/region?${q.toString()}`,
        { method: 'GET', requestKey: null },
      );
      return { guide: res?.guide ?? null };
    },
  };
}
