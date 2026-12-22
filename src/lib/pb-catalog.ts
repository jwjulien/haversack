import type { RecordModel } from 'pocketbase';
import type {
  CatalogGateway,
  CatalogSnapshot,
  DestinationCreatePayload,
  ItemCreatePayload,
  ItemLocationSetPayload,
  ItemUpdatePayload,
  LocationCreatePayload,
  LocationUpdatePayload,
  LodgingCreateCommandPayload,
  LodgingUpdateCommandPayload,
  ModuleCreatePayload,
  ModuleUpdatePayload,
  QuestionCreatePayload,
  QuestionUpdatePayload,
  RuleCreatePayload,
  RuleUpdatePayload,
  SetupCreatePayload,
  SetupUpdatePayload,
  TransitCreateCommandPayload,
  TransitUpdateCommandPayload,
  TripCreatePayload,
  TripDocumentUpdateCommandPayload,
} from '@/commands';
import {
  DEFAULT_HOME_CURRENCY,
  generateTripEntries,
  type Destination,
  type DueAnchor,
  type Item,
  type ItemKind,
  type ItemLocation,
  type Location,
  type LocationRef,
  type Lodging,
  type Module,
  type Question,
  type QuestionOption,
  type QuestionSuggestionRule,
  type QuestionType,
  type Rule,
  type Setup,
  type Transit,
  type TripDocument,
} from '@/engine';
import { deleteTripDocument, updateTripDocument } from './pb-documents';
import {
  createLodging,
  createTransit,
  deleteLodging,
  deleteTransit,
  updateLodging,
  updateTransit,
} from './pb-logistics';
import { currentUser, pb } from './pocketbase';
import { activeHouseholdId, requireActiveHouseholdId } from './pb-households';

export interface HouseholdUser {
  id: string;
  name: string;
  email: string;
}

function toLocationRef(locationId: unknown, containerId: unknown): LocationRef | null {
  if (typeof containerId === 'string' && containerId) {
    return { kind: 'item', id: containerId };
  }
  if (typeof locationId === 'string' && locationId) {
    return { kind: 'location', id: locationId };
  }
  return null;
}

function mapSetup(rec: RecordModel): Setup {
  return {
    id: rec.id,
    name: String(rec.name ?? ''),
    description: typeof rec.description === 'string' ? rec.description : '',
  };
}

function mapLocation(rec: RecordModel): Location {
  return {
    id: rec.id,
    name: String(rec.name ?? ''),
    parent: typeof rec.parent === 'string' && rec.parent ? rec.parent : null,
    sort_order: typeof rec.sort_order === 'number' ? rec.sort_order : 0,
  };
}

function mapItem(rec: RecordModel): Item {
  return {
    id: rec.id,
    name: String(rec.name ?? ''),
    kind: (rec.kind === 'task' ? 'task' : 'pack') as ItemKind,
    default_location: toLocationRef(rec.default_location, rec.default_container),
    is_container: Boolean(rec.is_container),
    qty_expr: typeof rec.qty_expr === 'string' && rec.qty_expr.trim() ? rec.qty_expr : null,
    notes: typeof rec.notes === 'string' ? rec.notes : '',
    tags: Array.isArray(rec.tags) ? rec.tags.map(String) : [],
    due_offset_days:
      typeof rec.due_offset_days === 'number' && Number.isFinite(rec.due_offset_days)
        ? rec.due_offset_days
        : null,
    due_anchor:
      rec.due_anchor === 'departure' || rec.due_anchor === 'return'
        ? (rec.due_anchor as DueAnchor)
        : null,
    default_assignee:
      typeof rec.default_assignee === 'string' && rec.default_assignee
        ? rec.default_assignee
        : null,
  };
}

function mapItemLocation(rec: RecordModel): ItemLocation | null {
  const target = toLocationRef(rec.target_location, rec.target_container);
  if (!target) return null;
  return {
    id: rec.id,
    item: String(rec.item ?? ''),
    setup: String(rec.setup ?? ''),
    target,
  };
}

function mapModule(rec: RecordModel): Module {
  return {
    id: rec.id,
    name: String(rec.name ?? ''),
    description: typeof rec.description === 'string' ? rec.description : '',
    items: Array.isArray(rec.items) ? rec.items.map(String) : [],
  };
}

function mapQuestion(rec: RecordModel): Question {
  const rawOptions = Array.isArray(rec.options) ? rec.options : [];
  const options: QuestionOption[] = rawOptions
    .filter((o): o is Record<string, unknown> => Boolean(o) && typeof o === 'object')
    .map((o) => ({
      value: String(o.value ?? ''),
      label: String(o.label ?? o.value ?? ''),
    }))
    .filter((o) => o.value !== '');

  const rawSuggest = Array.isArray(rec.suggest_from) ? rec.suggest_from : [];
  const suggest_from: QuestionSuggestionRule[] = rawSuggest.filter(
    (r): r is QuestionSuggestionRule =>
      Boolean(r) &&
      typeof r === 'object' &&
      ('source' in r) &&
      (r.source === 'attribute' || r.source === 'lodging_kind' || r.source === 'transit_mode'),
  );

  return {
    id: rec.id,
    key: String(rec.key ?? ''),
    label: String(rec.label ?? ''),
    type: (['bool', 'single', 'multi', 'number'].includes(String(rec.type))
      ? rec.type
      : 'bool') as QuestionType,
    options,
    default_value: rec.default_value ?? undefined,
    order: typeof rec.order === 'number' ? rec.order : 0,
    show_when: rec.show_when ?? null,
    suggest_from: suggest_from.length > 0 ? suggest_from : null,
  };
}

function mapRule(rec: RecordModel): Rule {
  return {
    id: rec.id,
    name: typeof rec.name === 'string' ? rec.name : '',
    when: rec.when ?? null,
    include_module:
      typeof rec.include_module === 'string' && rec.include_module ? rec.include_module : null,
    include_item:
      typeof rec.include_item === 'string' && rec.include_item ? rec.include_item : null,
    set_setup: typeof rec.set_setup === 'string' && rec.set_setup ? rec.set_setup : null,
    qty_override:
      typeof rec.qty_override === 'string' && rec.qty_override.trim() ? rec.qty_override : null,
    enabled: Boolean(rec.enabled),
  };
}

function serializeItemPayload(payload: ItemCreatePayload) {
  const isPack = payload.kind === 'pack';
  return {
    name: payload.name.trim(),
    kind: payload.kind,
    default_location:
      isPack && payload.default_location?.kind === 'location' ? payload.default_location.id : '',
    default_container:
      isPack && payload.default_location?.kind === 'item' ? payload.default_location.id : '',
    is_container: isPack ? payload.is_container : false,
    qty_expr: payload.qty_expr?.trim() ?? '',
    notes: payload.notes?.trim() ?? '',
    tags: payload.tags ?? [],
    due_offset_days: !isPack ? payload.due_offset_days : null,
    due_anchor: !isPack ? (payload.due_anchor ?? '') : '',
    default_assignee: !isPack ? (payload.default_assignee ?? '') : '',
  };
}

const CATALOG_COLLECTIONS = [
  'setups',
  'locations',
  'items',
  'item_locations',
  'modules',
  'questions',
  'rules',
] as const;

/**
 * Subscribes to PocketBase SSE realtime events across all shared catalog collections
 * and invokes `onChange` (debounced) whenever any collection changes.
 * Returns a cleanup function that unsubscribes cleanly without leaks.
 */
export function subscribeToCatalog(onChange: () => void): () => void {
  let disposed = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const unsubscribers: Array<() => Promise<void>> = [];

  const scheduleChange = () => {
    if (disposed) return;
    if (timer !== null) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      if (!disposed) onChange();
    }, 150);
  };

  for (const name of CATALOG_COLLECTIONS) {
    void pb
      .collection(name)
      .subscribe('*', () => {
        scheduleChange();
      })
      .then((unsub) => {
        if (disposed) {
          void unsub();
        } else {
          unsubscribers.push(unsub);
        }
      })
      .catch((err) => {
        console.warn(`Realtime subscription failed for "${name}":`, err);
      });
  }

  return () => {
    disposed = true;
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
    for (const unsub of unsubscribers) {
      void unsub().catch(() => {});
    }
  };
}

export async function fetchCatalogData(): Promise<{
  snapshot: CatalogSnapshot;
  users: HouseholdUser[];
}> {
  const hhId = activeHouseholdId();
  const hhFilter = hhId ? { filter: `household = "${hhId}"` } : {};

  const [setups, locations, items, itemLocations, modules, questions, rules, users, destinations] =
    await Promise.all([
      pb.collection('setups').getFullList({ sort: 'name', ...hhFilter }),
      pb.collection('locations').getFullList({ sort: 'sort_order,name', ...hhFilter }),
      pb.collection('items').getFullList({ sort: 'name', ...hhFilter }),
      pb.collection('item_locations').getFullList({ ...hhFilter }),
      pb.collection('modules').getFullList({ sort: 'name', ...hhFilter }),
      pb.collection('questions').getFullList({ sort: 'order,key', ...hhFilter }),
      pb.collection('rules').getFullList({ sort: 'sort_order,created', ...hhFilter }),
      pb.collection('users').getFullList({ sort: 'name,email' }),
      pb
        .collection('destinations')
        .getFullList({ sort: 'name' })
        .catch(() => [] as RecordModel[]),
    ]);

  return {
    snapshot: {
      setups: setups.map(mapSetup),
      locations: locations.map(mapLocation),
      items: items.map(mapItem),
      item_locations: itemLocations
        .map(mapItemLocation)
        .filter((x): x is ItemLocation => x !== null),
      modules: modules.map(mapModule),
      questions: questions.map(mapQuestion),
      rules: rules.map(mapRule),
      destinations: destinations.map((d) => ({
        id: d.id,
        name: String(d.name ?? ''),
        category: (typeof d.category === 'string' && d.category ? d.category : 'area') as Destination['category'],
        stance: (typeof d.stance === 'string' && d.stance ? d.stance : 'recommended') as Destination['stance'],
        tags: Array.isArray(d.tags) ? d.tags.map(String) : [],
        recommended_by: typeof d.recommended_by === 'string' ? d.recommended_by : '',
        url: typeof d.url === 'string' ? d.url : '',
        address: typeof d.address === 'string' ? d.address : '',
        latitude: typeof d.latitude === 'number' ? d.latitude : null,
        longitude: typeof d.longitude === 'number' ? d.longitude : null,
        radius_m: typeof d.radius_m === 'number' && d.radius_m > 0 ? d.radius_m : null,
        estimated_cost: typeof d.estimated_cost === 'number' && d.estimated_cost > 0 ? d.estimated_cost : null,
        estimated_cost_currency: typeof d.estimated_cost_currency === 'string' ? d.estimated_cost_currency : 'USD',
        estimated_cost_unit: (d.estimated_cost_unit || null) as Destination['estimated_cost_unit'],
        attributes:
          d.attributes && typeof d.attributes === 'object' && !Array.isArray(d.attributes)
            ? (d.attributes as Record<string, string>)
            : {},
        notes: typeof d.notes === 'string' ? d.notes : '',
      })),
    },
    users: users.map((u) => ({
      id: u.id,
      name: typeof u.name === 'string' && u.name.trim() ? u.name : String(u.email ?? u.id),
      email: String(u.email ?? ''),
    })),
  };
}

async function upsertItemLocation(payload: ItemLocationSetPayload): Promise<ItemLocation | null> {
  const existing = await pb
    .collection('item_locations')
    .getFullList({
      filter: `item = "${payload.item}" && setup = "${payload.setup}"`,
    });

  if (!payload.target) {
    for (const rec of existing) {
      await pb.collection('item_locations').delete(rec.id);
    }
    return null;
  }

  const body = {
    household: requireActiveHouseholdId(),
    item: payload.item,
    setup: payload.setup,
    target_location: payload.target.kind === 'location' ? payload.target.id : '',
    target_container: payload.target.kind === 'item' ? payload.target.id : '',
  };

  if (existing.length > 0) {
    const updated = await pb.collection('item_locations').update(existing[0].id, body);
    return mapItemLocation(updated);
  }

  const created = await pb.collection('item_locations').create(body);
  return mapItemLocation(created);
}

export const pbCatalogGateway: CatalogGateway = {
  async createSetup(payload: SetupCreatePayload): Promise<Setup> {
    const rec = await pb.collection('setups').create({
      household: requireActiveHouseholdId(),
      name: payload.name.trim(),
      description: payload.description?.trim() ?? '',
    });
    return mapSetup(rec);
  },

  async updateSetup(payload: SetupUpdatePayload): Promise<Setup> {
    const rec = await pb.collection('setups').update(payload.id, {
      name: payload.name.trim(),
      description: payload.description?.trim() ?? '',
    });
    return mapSetup(rec);
  },

  async deleteSetup(id: string): Promise<void> {
    await pb.collection('setups').delete(id);
  },

  async createLocation(payload: LocationCreatePayload): Promise<Location> {
    const rec = await pb.collection('locations').create({
      household: requireActiveHouseholdId(),
      name: payload.name.trim(),
      parent: payload.parent ?? '',
      sort_order: payload.sort_order ?? 0,
    });
    return mapLocation(rec);
  },

  async updateLocation(payload: LocationUpdatePayload): Promise<Location> {
    const rec = await pb.collection('locations').update(payload.id, {
      name: payload.name.trim(),
      parent: payload.parent ?? '',
      sort_order: payload.sort_order,
    });
    return mapLocation(rec);
  },

  async deleteLocation(id: string): Promise<void> {
    await pb.collection('locations').delete(id);
  },

  async createItem(payload: ItemCreatePayload): Promise<Item> {
    const rec = await pb.collection('items').create({
      household: requireActiveHouseholdId(),
      ...serializeItemPayload(payload),
    });
    if (payload.kind === 'pack' && payload.setup_locations) {
      for (const [setupId, target] of Object.entries(payload.setup_locations)) {
        if (target) {
          await upsertItemLocation({ item: rec.id, setup: setupId, target });
        }
      }
    }
    return mapItem(rec);
  },

  async updateItem(payload: ItemUpdatePayload): Promise<Item> {
    const rec = await pb.collection('items').update(payload.id, serializeItemPayload(payload));
    if (payload.kind === 'pack' && payload.setup_locations) {
      for (const [setupId, target] of Object.entries(payload.setup_locations)) {
        await upsertItemLocation({ item: payload.id, setup: setupId, target });
      }
    }
    return mapItem(rec);
  },

  async deleteItem(id: string): Promise<void> {
    await pb.collection('items').delete(id);
  },

  setItemLocation: upsertItemLocation,

  async createModule(payload: ModuleCreatePayload): Promise<Module> {
    const rec = await pb.collection('modules').create({
      household: requireActiveHouseholdId(),
      name: payload.name.trim(),
      description: payload.description?.trim() ?? '',
      items: payload.items ?? [],
    });
    return mapModule(rec);
  },

  async updateModule(payload: ModuleUpdatePayload): Promise<Module> {
    const rec = await pb.collection('modules').update(payload.id, {
      name: payload.name.trim(),
      description: payload.description?.trim() ?? '',
      items: payload.items,
    });
    return mapModule(rec);
  },

  async deleteModule(id: string): Promise<void> {
    await pb.collection('modules').delete(id);
  },

  async createQuestion(payload: QuestionCreatePayload): Promise<Question> {
    const rec = await pb.collection('questions').create({
      household: requireActiveHouseholdId(),
      key: payload.key.trim(),
      label: payload.label.trim(),
      type: payload.type,
      options: payload.options ?? [],
      default_value: payload.default_value ?? null,
      order: payload.order,
      show_when: payload.show_when ?? null,
      suggest_from:
        payload.suggest_from && payload.suggest_from.length > 0 ? payload.suggest_from : null,
    });
    return mapQuestion(rec);
  },

  async updateQuestion(payload: QuestionUpdatePayload): Promise<Question> {
    const rec = await pb.collection('questions').update(payload.id, {
      key: payload.key.trim(),
      label: payload.label.trim(),
      type: payload.type,
      options: payload.options ?? [],
      default_value: payload.default_value ?? null,
      order: payload.order,
      show_when: payload.show_when ?? null,
      suggest_from:
        payload.suggest_from && payload.suggest_from.length > 0 ? payload.suggest_from : null,
    });
    return mapQuestion(rec);
  },

  async deleteQuestion(id: string): Promise<void> {
    await pb.collection('questions').delete(id);
  },

  async createRule(payload: RuleCreatePayload): Promise<Rule> {
    const rec = await pb.collection('rules').create({
      household: requireActiveHouseholdId(),
      name: payload.name?.trim() ?? '',
      when: payload.when ?? null,
      include_module: payload.include_module ?? '',
      include_item: payload.include_item ?? '',
      set_setup: payload.set_setup ?? '',
      qty_override: payload.qty_override?.trim() ?? '',
      enabled: payload.enabled,
      sort_order: payload.sort_order ?? 0,
    });
    return mapRule(rec);
  },

  async updateRule(payload: RuleUpdatePayload): Promise<Rule> {
    const rec = await pb.collection('rules').update(payload.id, {
      name: payload.name?.trim() ?? '',
      when: payload.when ?? null,
      include_module: payload.include_module ?? '',
      include_item: payload.include_item ?? '',
      set_setup: payload.set_setup ?? '',
      qty_override: payload.qty_override?.trim() ?? '',
      enabled: payload.enabled,
      sort_order: payload.sort_order ?? 0,
    });
    return mapRule(rec);
  },

  async deleteRule(id: string): Promise<void> {
    await pb.collection('rules').delete(id);
  },

  async createDestination(payload: DestinationCreatePayload): Promise<Destination> {
    const household = requireActiveHouseholdId();
    const rec = await pb.collection('destinations').create({
      household,
      name: payload.name.trim(),
      category: payload.category ?? 'activity',
      stance: payload.stance ?? 'recommended',
      tags: payload.tags ?? [],
      recommended_by: payload.recommended_by?.trim() ?? '',
      url: payload.url?.trim() ?? '',
      address: payload.address?.trim() ?? '',
      latitude: payload.latitude ?? null,
      longitude: payload.longitude ?? null,
      radius_m: payload.radius_m ?? 0,
      estimated_cost: payload.estimated_cost ?? null,
      estimated_cost_currency: payload.estimated_cost_currency?.trim() || 'USD',
      estimated_cost_unit: payload.estimated_cost_unit ?? '',
      attributes: payload.attributes ?? {},
      notes: payload.notes?.trim() ?? '',
    });
    return {
      id: rec.id,
      household: String(rec.household ?? household),
      name: String(rec.name ?? ''),
      category: (rec.category || 'activity') as Destination['category'],
      stance: (rec.stance || 'recommended') as Destination['stance'],
      tags: Array.isArray(rec.tags) ? rec.tags.map(String) : [],
      recommended_by: typeof rec.recommended_by === 'string' ? rec.recommended_by : '',
      url: typeof rec.url === 'string' ? rec.url : '',
      address: typeof rec.address === 'string' ? rec.address : '',
      latitude: typeof rec.latitude === 'number' ? rec.latitude : null,
      longitude: typeof rec.longitude === 'number' ? rec.longitude : null,
      radius_m: typeof rec.radius_m === 'number' && rec.radius_m > 0 ? rec.radius_m : null,
      estimated_cost: typeof rec.estimated_cost === 'number' ? rec.estimated_cost : null,
      estimated_cost_currency:
        typeof rec.estimated_cost_currency === 'string' ? rec.estimated_cost_currency : 'USD',
      estimated_cost_unit: (rec.estimated_cost_unit || null) as Destination['estimated_cost_unit'],
      attributes:
        rec.attributes && typeof rec.attributes === 'object'
          ? (rec.attributes as Record<string, string>)
          : {},
      notes: typeof rec.notes === 'string' ? rec.notes : '',
    };
  },

  async deleteDestination(id: string): Promise<void> {
    await pb.collection('destinations').delete(id, { requestKey: null });
  },

  async createTrip(
    payload: TripCreatePayload,
    snapshot: CatalogSnapshot,
  ): Promise<{ id: string; name: string }> {
    const me = currentUser()?.id;
    const members =
      payload.members && payload.members.length > 0 ? payload.members : me ? [me] : [];
    const answers = payload.answers ?? {};
    const start = payload.start?.trim() || null;
    const end = payload.end?.trim() || null;

    const generated =
      payload.generate_list === false
        ? null
        : generateTripEntries(
            {
              name: payload.name.trim(),
              start,
              end,
              members,
              answers,
              setup_override: payload.setup ?? undefined,
            },
            snapshot,
          );

    const household = requireActiveHouseholdId();
    const tripRec = await pb.collection('trips').create(
      {
        household,
        owners: me ? [me] : members,
        name: payload.name.trim(),
        start: start ?? '',
        end: end ?? '',
        members,
        answers,
        setup: generated?.setupId ?? payload.setup ?? '',
        status: payload.status ?? 'planning',
        home_currency: 'USD',
        exchange_rates: {},
        notes: payload.notes?.trim() ?? '',
      },
      { requestKey: null },
    );

    await pb
      .collection('trip_list_configs')
      .create(
        {
          trip: tripRec.id,
          household,
          answers,
          setup: generated?.setupId ?? payload.setup ?? '',
        },
        { requestKey: null },
      )
      .catch(() => {});

    if (generated && generated.entries.length > 0) {
      try {
        for (const entry of generated.entries) {
          await pb.collection('trip_entries').create(
            {
              trip: tripRec.id,
              household,
              item: entry.item ?? '',
              name: entry.name,
              kind: entry.kind,
              qty: entry.qty,
              location_path: entry.location_path,
              sources: entry.sources,
              state: 'pending',
              added_late: false,
              skip_reason: '',
              assignee: entry.assignee ?? '',
              due: entry.due ?? '',
            },
            { requestKey: null },
          );
        }
      } catch (err) {
        // Roll back the newly created trip (cascade-deletes any partial entries)
        await pb.collection('trips').delete(tripRec.id, { requestKey: null }).catch(() => {});
        throw err;
      }
    }

    return { id: tripRec.id, name: String(tripRec.name ?? payload.name) };
  },

  async deleteTrip(id: string): Promise<void> {
    await pb.collection('trips').delete(id, { requestKey: null });
  },

  async createLodging(payload: LodgingCreateCommandPayload): Promise<Lodging> {
    return createLodging({
      trip: payload.trip,
      destination: payload.destination ?? null,
      name: payload.name.trim(),
      kind: payload.kind,
      status: payload.status ?? 'booked',
      check_in: payload.check_in,
      check_out: payload.check_out,
      check_in_time: payload.check_in_time ?? null,
      check_out_time: payload.check_out_time ?? null,
      address: payload.address?.trim() ?? '',
      url: payload.url?.trim() ?? '',
      confirmation_number: payload.confirmation_number?.trim() ?? '',
      latitude: payload.latitude ?? null,
      longitude: payload.longitude ?? null,
      estimated_cost: payload.estimated_cost ?? null,
      currency: payload.currency?.trim().toUpperCase() || DEFAULT_HOME_CURRENCY,
      attributes: payload.attributes ?? {},
      notes: payload.notes?.trim() ?? '',
    });
  },

  async updateLodging(payload: LodgingUpdateCommandPayload): Promise<Lodging> {
    const { id, _meta: _ignored, trip: _trip, ...patch } = payload;
    return updateLodging(id, patch);
  },

  async deleteLodging(id: string): Promise<void> {
    await deleteLodging(id);
  },

  async createTransit(payload: TransitCreateCommandPayload): Promise<Transit> {
    return createTransit({
      trip: payload.trip,
      mode: payload.mode,
      title: payload.title.trim(),
      status: payload.status ?? 'booked',
      departure_date: payload.departure_date ?? null,
      departure_time: payload.departure_time ?? null,
      arrival_date: payload.arrival_date ?? null,
      arrival_time: payload.arrival_time ?? null,
      sort_order: payload.sort_order ?? 0,
      from_lodging: payload.from_lodging ?? null,
      to_lodging: payload.to_lodging ?? null,
      origin_name: payload.origin_name?.trim() ?? '',
      origin_lat: payload.origin_lat ?? null,
      origin_lng: payload.origin_lng ?? null,
      destination_name: payload.destination_name?.trim() ?? '',
      destination_lat: payload.destination_lat ?? null,
      destination_lng: payload.destination_lng ?? null,
      carrier: payload.carrier?.trim() ?? '',
      reference_number: payload.reference_number?.trim() ?? '',
      url: payload.url?.trim() ?? '',
      estimated_cost: payload.estimated_cost ?? null,
      currency: payload.currency?.trim().toUpperCase() || DEFAULT_HOME_CURRENCY,
      notes: payload.notes?.trim() ?? '',
    });
  },

  async updateTransit(payload: TransitUpdateCommandPayload): Promise<Transit> {
    const { id, _meta: _ignored, trip: _trip, ...patch } = payload;
    return updateTransit(id, patch);
  },

  async deleteTransit(id: string): Promise<void> {
    await deleteTransit(id);
  },

  async updateTripDocument(payload: TripDocumentUpdateCommandPayload): Promise<TripDocument> {
    const { id, trip: _trip, ...patch } = payload;
    return updateTripDocument(id, patch);
  },

  async deleteTripDocument(id: string): Promise<void> {
    await deleteTripDocument(id);
  },
};
