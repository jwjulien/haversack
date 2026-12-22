import { z } from 'zod';
import {
  dryRunValidateChangeSet,
  type CatalogCommand,
  type ChangeSet,
  type ChangeSetSource,
} from '@/commands';
import {
  annotateDiscoveredPlaces,
  buildHouseholdTasteProfile,
  buildLocationIndex,
  computeBudgetSummary,
  computeDerivedVariables,
  evaluateCondition,
  findSavedPlacesNearby,
  generateTripEntries,
  milesToMeters,
  rankAnnotatedPlacesByTaste,
  resolveLocationChain,
  resolveTripDiscoveryAnchors,
  resolveVisibleQuestions,
  type AnswerValue,
  type DiscoveryLens,
} from '@/engine';
import type { HaversackDataSource } from './data';

export interface McpToolResult {
  [x: string]: unknown;
  content: Array<{ type: 'text'; text: string }>;
  isError?: boolean;
}

export interface HaversackMcpTool<TInput = Record<string, unknown>> {
  name: string;
  description: string;
  inputSchema: Record<string, z.ZodTypeAny>;
  handler: (args: TInput) => Promise<McpToolResult>;
}

function okJson(data: unknown): McpToolResult {
  return {
    content: [{ type: 'text', text: JSON.stringify(data, null, 2) }],
  };
}

function errText(message: string, details?: unknown): McpToolResult {
  return {
    isError: true,
    content: [
      {
        type: 'text',
        text: details ? `${message}\n\n${JSON.stringify(details, null, 2)}` : message,
      },
    ],
  };
}

const commandSchema = z.object({
  type: z.string().min(1),
  payload: z.record(z.string(), z.unknown()),
  summary: z.string().min(1),
});

export function createHaversackMcpTools(
  ds: HaversackDataSource,
  options?: { defaultSource?: ChangeSetSource; activeProposedChangeSetId?: string | null },
): HaversackMcpTool<any>[] {
  const defaultSource: ChangeSetSource = options?.defaultSource ?? 'mcp';
  let currentProposedChangeSetId: string | null = options?.activeProposedChangeSetId ?? null;
  return [
    // 1. search_catalog
    {
      name: 'search_catalog',
      description:
        'Search Haversack catalog items, punch-list tasks, storage locations, and setups by query, kind, or tag.',
      inputSchema: {
        query: z.string().optional().describe('Case-insensitive substring match against name, notes, or tags.'),
        kind: z.enum(['pack', 'task']).optional().describe('Filter items by kind (pack or task).'),
        tag: z.string().optional().describe('Filter items containing this tag.'),
        include_locations_and_setups: z
          .boolean()
          .optional()
          .describe('Include full setups and locations lists (default true).'),
      },
      handler: async (args: {
        query?: string;
        kind?: 'pack' | 'task';
        tag?: string;
        include_locations_and_setups?: boolean;
      }) => {
        const snap = await ds.getCatalogSnapshot();
        const q = args.query?.trim().toLowerCase() ?? '';
        const tag = args.tag?.trim().toLowerCase() ?? '';
        const locIndex = buildLocationIndex(snap.items, snap.locations, snap.item_locations);

        const items = snap.items
          .filter((item) => {
            if (args.kind && item.kind !== args.kind) return false;
            if (tag && !(item.tags ?? []).some((t) => t.toLowerCase() === tag)) return false;
            if (!q) return true;
            return (
              item.name.toLowerCase().includes(q) ||
              (item.notes ?? '').toLowerCase().includes(q) ||
              (item.tags ?? []).some((t) => t.toLowerCase().includes(q))
            );
          })
          .map((item) => ({
            id: item.id,
            name: item.name,
            kind: item.kind,
            qty_expr: item.qty_expr,
            is_container: item.is_container,
            default_location_path: resolveLocationChain(item, null, locIndex).path,
            tags: item.tags ?? [],
            due_offset_days: item.due_offset_days,
            due_anchor: item.due_anchor,
            notes: item.notes ?? '',
          }));

        const payload: Record<string, unknown> = {
          total_catalog_items: snap.items.length,
          matched_count: items.length,
          items,
        };
        if (args.include_locations_and_setups !== false) {
          payload.setups = snap.setups;
          payload.locations = snap.locations;
        }
        return okJson(payload);
      },
    },

    // 2. list_modules
    {
      name: 'list_modules',
      description: 'List Haversack packing/task modules with resolved item names and IDs.',
      inputSchema: {
        query: z.string().optional().describe('Optional substring filter on module name or item names.'),
      },
      handler: async (args: { query?: string }) => {
        const snap = await ds.getCatalogSnapshot();
        const itemById = new Map(snap.items.map((i) => [i.id, i]));
        const q = args.query?.trim().toLowerCase() ?? '';

        const modules = snap.modules
          .map((m) => ({
            id: m.id,
            name: m.name,
            description: m.description ?? '',
            item_count: m.items.length,
            items: m.items.map((id) => ({
              id,
              name: itemById.get(id)?.name ?? id,
              kind: itemById.get(id)?.kind ?? 'pack',
            })),
          }))
          .filter((m) => {
            if (!q) return true;
            return (
              m.name.toLowerCase().includes(q) ||
              m.description.toLowerCase().includes(q) ||
              m.items.some((i) => i.name.toLowerCase().includes(q))
            );
          });

        return okJson({ count: modules.length, modules });
      },
    },

    // 3. list_rules_and_questions
    {
      name: 'list_rules_and_questions',
      description:
        'List order-form questions (with options and itinerary attribute suggestion rules) and conditional packing/setup rules.',
      inputSchema: {
        enabled_only: z.boolean().optional().describe('If true, only return enabled rules.'),
      },
      handler: async (args: { enabled_only?: boolean }) => {
        const snap = await ds.getCatalogSnapshot();
        const itemById = new Map(snap.items.map((i) => [i.id, i.name]));
        const modById = new Map(snap.modules.map((m) => [m.id, m.name]));
        const setupById = new Map(snap.setups.map((s) => [s.id, s.name]));

        const rules = snap.rules
          .filter((r) => (!args.enabled_only ? true : r.enabled))
          .map((r) => ({
            id: r.id,
            name: r.name ?? '',
            enabled: r.enabled,
            when: r.when,
            include_module: r.include_module
              ? { id: r.include_module, name: modById.get(r.include_module) ?? r.include_module }
              : null,
            include_item: r.include_item
              ? { id: r.include_item, name: itemById.get(r.include_item) ?? r.include_item }
              : null,
            set_setup: r.set_setup
              ? { id: r.set_setup, name: setupById.get(r.set_setup) ?? r.set_setup }
              : null,
            qty_override: r.qty_override,
          }));

        return okJson({
          questions: snap.questions,
          rules,
        });
      },
    },

    // 4. list_destinations_and_spots (unified Places list)
    {
      name: 'list_destinations_and_spots',
      description:
        'Browse or search saved Places (areas, campgrounds, activities, restaurants, notes, tags, attributes, and visit counts).',
      inputSchema: {
        query: z.string().optional().describe('Optional substring filter against place name, tags, notes, or attributes.'),
        category: z
          .enum(['area', 'activity', 'restaurant', 'lodging', 'park', 'shop', 'tip', 'other'])
          .optional()
          .describe('Optional place category filter.'),
      },
      handler: async (args: { query?: string; category?: string }) => {
        const [destinations, visits] = await Promise.all([
          ds.listDestinations(),
          ds.listAllVisits(),
        ]);

        const q = args.query?.trim().toLowerCase() ?? '';
        const visitCountByDest = new Map<string, number>();
        for (const v of visits) {
          if (v.status === 'visited') {
            visitCountByDest.set(v.destination, (visitCountByDest.get(v.destination) ?? 0) + 1);
          }
        }

        const results = destinations
          .filter((d) => {
            if (args.category && d.category !== args.category) return false;
            if (!q) return true;
            return (
              d.name.toLowerCase().includes(q) ||
              d.notes.toLowerCase().includes(q) ||
              (d.tags ?? []).some((t) => t.toLowerCase().includes(q)) ||
              Object.entries(d.attributes ?? {}).some(
                ([k, v]) => k.toLowerCase().includes(q) || v.toLowerCase().includes(q),
              )
            );
          })
          .map((d) => ({
            id: d.id,
            name: d.name,
            category: d.category,
            stance: d.stance,
            tags: d.tags ?? [],
            address: d.address,
            url: d.url,
            latitude: d.latitude,
            longitude: d.longitude,
            estimated_cost: d.estimated_cost,
            estimated_cost_currency: d.estimated_cost_currency,
            estimated_cost_unit: d.estimated_cost_unit,
            attributes: d.attributes,
            notes: d.notes,
            visited_count: visitCountByDest.get(d.id) ?? 0,
          }));

        return okJson({ count: results.length, destinations: results });
      },
    },

    // 5. list_trips
    {
      name: 'list_trips',
      description: 'List trips with dates, status, visited place names, and order-form answers.',
      inputSchema: {
        status: z.enum(['idea', 'planning', 'active', 'done']).optional(),
        query: z.string().optional().describe('Optional substring filter on trip name or notes.'),
      },
      handler: async (args: { status?: string; query?: string }) => {
        const [trips, destinations, visits, users] = await Promise.all([
          ds.listTrips(),
          ds.listDestinations(),
          ds.listAllVisits(),
          ds.listUsers(),
        ]);
        const destById = new Map(destinations.map((d) => [d.id, d.name]));
        const userById = new Map(users.map((u) => [u.id, u.name]));
        const destIdsByTrip = new Map<string, string[]>();
        for (const v of visits) {
          const arr = destIdsByTrip.get(v.trip) ?? [];
          if (!arr.includes(v.destination)) arr.push(v.destination);
          destIdsByTrip.set(v.trip, arr);
        }
        const q = args.query?.trim().toLowerCase() ?? '';

        const filtered = trips
          .filter((t) => {
            if (args.status && t.status !== args.status) return false;
            if (!q) return true;
            const tripDestIds = destIdsByTrip.get(t.id) ?? [];
            return (
              t.name.toLowerCase().includes(q) ||
              t.notes.toLowerCase().includes(q) ||
              tripDestIds.some((id) => (destById.get(id) ?? '').toLowerCase().includes(q))
            );
          })
          .map((t) => {
            const tripDestIds = destIdsByTrip.get(t.id) ?? [];
            return {
              id: t.id,
              name: t.name,
              status: t.status,
              start: t.start,
              end: t.end,
              destinations: tripDestIds.map((id) => ({ id, name: destById.get(id) ?? id })),
              members: t.members.map((id) => ({ id, name: userById.get(id) ?? id })),
              answers: t.answers,
              setup: t.setup,
            };
          });

        return okJson({ count: filtered.length, trips: filtered });
      },
    },

    // 6. get_trip_detail
    {
      name: 'get_trip_detail',
      description:
        'Inspect a single trip in detail: metadata, order-form answers, lodgings, transits, visits, packing/punch list summary, budget summary, journal entries, and documents.',
      inputSchema: {
        trip_id: z.string().min(1).describe('PocketBase ID of the trip.'),
      },
      handler: async (args: { trip_id: string }) => {
        const [detail, destinations] = await Promise.all([
          ds.getTripDetail(args.trip_id),
          ds.listDestinations(),
        ]);
        if (!detail) {
          return errText(`Trip "${args.trip_id}" not found.`);
        }

        const destById = new Map(destinations.map((d) => [d.id, d.name]));

        const packEntries = detail.entries.filter((e) => e.kind === 'pack');
        const taskEntries = detail.entries.filter((e) => e.kind === 'task');
        const derived = computeDerivedVariables({
          start: detail.trip.start,
          end: detail.trip.end,
          members: detail.trip.members,
        });
        const budgetSummary = computeBudgetSummary(
          detail.budgetCategories,
          detail.expenses,
          { start: detail.trip.start },
          derived,
        );

        const uniqueDestIds = Array.from(new Set(detail.visits.map((v) => v.destination)));

        return okJson({
          trip: {
            ...detail.trip,
            destination_names: uniqueDestIds.map((id) => destById.get(id) ?? id),
          },
          packing_summary: {
            total: packEntries.length,
            done: packEntries.filter((e) => e.state === 'done').length,
            skipped: packEntries.filter((e) => e.state === 'skipped').length,
            added_late: packEntries.filter((e) => e.added_late).length,
          },
          punch_list_summary: {
            total: taskEntries.length,
            done: taskEntries.filter((e) => e.state === 'done').length,
            skipped: taskEntries.filter((e) => e.state === 'skipped').length,
          },
          entries: detail.entries,
          lodgings: detail.lodgings,
          transits: detail.transits,
          visits: detail.visits.map((v) => ({
            ...v,
            destination_name: destById.get(v.destination)?.toString() ?? v.destination,
          })),
          budget: {
            projected_total: budgetSummary.projectedTotal,
            booked_total: budgetSummary.bookedTotal,
            spent_total: budgetSummary.spentTotal,
            expense_count: detail.expenses.length,
            categories: budgetSummary.categories,
          },
          journal_entries: detail.journalEntries,
          documents: detail.documents.map((d) => ({
            id: d.id,
            title: d.title,
            category: d.category,
            confirmation_code: d.confirmation_code,
            lodgings: d.lodgings,
            transits: d.transits,
            visits: d.visits,
            notes: d.notes,
          })),
        });
      },
    },

    // 7. explain_trip_entry
    {
      name: 'explain_trip_entry',
      description:
        'Explain why a specific packing item or punch-list task appeared on a trip (matching rules, modules, order-form answers, quantity expression, and location).',
      inputSchema: {
        trip_id: z.string().min(1).describe('PocketBase ID of the trip.'),
        entry_name: z.string().min(1).describe('Item or task name (exact or substring match).'),
      },
      handler: async (args: { trip_id: string; entry_name: string }) => {
        const [detail, snap] = await Promise.all([
          ds.getTripDetail(args.trip_id),
          ds.getCatalogSnapshot(),
        ]);
        if (!detail) return errText(`Trip "${args.trip_id}" not found.`);

        const needle = args.entry_name.trim().toLowerCase();
        const matches = detail.entries.filter((e) => e.name.toLowerCase().includes(needle));
        if (matches.length === 0) {
          return errText(
            `No entry matching "${args.entry_name}" found on trip "${detail.trip.name}".`,
          );
        }

        const baseDerived = computeDerivedVariables({
          start: detail.trip.start,
          end: detail.trip.end,
          members: detail.trip.members,
        });
        const { activeAnswers } = resolveVisibleQuestions(
          snap.questions,
          detail.trip.answers,
          baseDerived,
        );
        const derived = computeDerivedVariables({
          start: detail.trip.start,
          end: detail.trip.end,
          members: detail.trip.members,
        });

        const itemById = new Map(snap.items.map((i) => [i.id, i]));
        const modById = new Map(snap.modules.map((m) => [m.id, m]));

        const explanations = matches.map((entry) => {
          const catalogItem = entry.item ? itemById.get(entry.item) ?? null : null;
          const matchingModules = catalogItem
            ? snap.modules.filter((m) => m.items.includes(catalogItem.id))
            : [];
          const matchingModIds = new Set(matchingModules.map((m) => m.id));

          const firingRules = catalogItem
            ? snap.rules
                .filter((r) => {
                  if (!r.enabled) return false;
                  const targetsItem = r.include_item === catalogItem.id;
                  const targetsMod = r.include_module !== null && matchingModIds.has(r.include_module);
                  if (!targetsItem && !targetsMod) return false;
                  return evaluateCondition(r.when, activeAnswers, derived);
                })
                .map((r) => ({
                  id: r.id,
                  name: r.name || '(unnamed rule)',
                  when: r.when,
                  via: r.include_item === catalogItem.id
                    ? 'direct_item'
                    : `module:${modById.get(r.include_module!)?.name ?? r.include_module}`,
                  qty_override: r.qty_override,
                }))
            : [];

          return {
            entry,
            added_late: entry.added_late,
            catalog_item: catalogItem
              ? {
                  id: catalogItem.id,
                  name: catalogItem.name,
                  qty_expr: catalogItem.qty_expr,
                  is_container: catalogItem.is_container,
                }
              : null,
            recorded_sources: entry.sources,
            matching_rules_under_current_catalog: firingRules,
            trip_answers: activeAnswers,
            derived_variables: derived,
          };
        });

        return okJson({
          trip: { id: detail.trip.id, name: detail.trip.name },
          explanations,
        });
      },
    },

    // 8. list_past_review_findings
    {
      name: 'list_past_review_findings',
      description:
        'Aggregate added_late items and skipped entries (with skip reasons) across past trips to spot recurring packing template gaps.',
      inputSchema: {
        limit_trips: z.number().int().min(1).max(50).optional().describe('Optional cap on recent trips inspected.'),
      },
      handler: async (args: { limit_trips?: number }) => {
        const [trips, allEntries] = await Promise.all([
          ds.listTrips(),
          ds.listAllTripEntries(),
        ]);

        const scopedTrips = args.limit_trips ? trips.slice(0, args.limit_trips) : trips;
        const tripById = new Map(scopedTrips.map((t) => [t.id, t]));

        const lateCounts = new Map<
          string,
          { name: string; item_id: string | null; count: number; trips: string[] }
        >();
        const skippedCounts = new Map<
          string,
          { name: string; item_id: string | null; count: number; reasons: string[]; trips: string[] }
        >();

        for (const e of allEntries) {
          const trip = tripById.get(e.trip);
          if (!trip) continue;
          const key = e.item ?? `freeform:${e.name.trim().toLowerCase()}`;

          if (e.added_late) {
            const cur = lateCounts.get(key) ?? {
              name: e.name,
              item_id: e.item,
              count: 0,
              trips: [],
            };
            cur.count++;
            if (!cur.trips.includes(trip.name)) cur.trips.push(trip.name);
            lateCounts.set(key, cur);
          }

          if (e.state === 'skipped') {
            const cur = skippedCounts.get(key) ?? {
              name: e.name,
              item_id: e.item,
              count: 0,
              reasons: [],
              trips: [],
            };
            cur.count++;
            if (e.skip_reason && !cur.reasons.includes(e.skip_reason)) {
              cur.reasons.push(e.skip_reason);
            }
            if (!cur.trips.includes(trip.name)) cur.trips.push(trip.name);
            skippedCounts.set(key, cur);
          }
        }

        return okJson({
          trips_analyzed: scopedTrips.length,
          frequently_added_late: [...lateCounts.values()].sort((a, b) => b.count - a.count),
          frequently_skipped: [...skippedCounts.values()].sort((a, b) => b.count - a.count),
        });
      },
    },

    // 9. preview_trip_generation
    {
      name: 'preview_trip_generation',
      description:
        'Dry-run the Haversack packing and punch-list generator for a hypothetical trip (dates, order-form answers, setup) without saving anything.',
      inputSchema: {
        start: z.string().nullable().optional().describe('Trip start date (YYYY-MM-DD).'),
        end: z.string().nullable().optional().describe('Trip end date (YYYY-MM-DD).'),
        answers: z.record(z.string(), z.unknown()).optional().describe('Order-form answers map.'),
        setup: z.string().nullable().optional().describe('Optional explicit setup ID.'),
        member_count: z.number().int().min(1).max(20).optional().describe('Simulated household member count (default 2).'),
      },
      handler: async (args: {
        start?: string | null;
        end?: string | null;
        answers?: Record<string, AnswerValue>;
        setup?: string | null;
        member_count?: number;
      }) => {
        const snap = await ds.getCatalogSnapshot();
        const count = args.member_count ?? 2;
        const syntheticMembers = Array.from({ length: count }, (_, i) => `member_${i + 1}`);

        const result = generateTripEntries(
          {
            name: 'Preview Trip',
            start: args.start ?? null,
            end: args.end ?? null,
            members: syntheticMembers,
            answers: (args.answers ?? {}) as Record<string, AnswerValue>,
            setup_override: args.setup ?? undefined,
          },
          snap,
        );

        return okJson({
          derived: result.derived,
          resolved_setup: result.setupId,
          active_answers: result.activeAnswers,
          entry_count: result.entries.length,
          pack_count: result.entries.filter((e) => e.kind === 'pack').length,
          task_count: result.entries.filter((e) => e.kind === 'task').length,
          entries: result.entries,
        });
      },
    },

    // 10. list_change_sets
    {
      name: 'list_change_sets',
      description: 'List Change Sets (proposed, applied, or discarded) currently in Haversack.',
      inputSchema: {
        status: z.enum(['proposed', 'applied', 'discarded']).optional(),
      },
      handler: async (args: { status?: 'proposed' | 'applied' | 'discarded' }) => {
        const sets = await ds.listChangeSets(args.status);
        return okJson({ count: sets.length, change_sets: sets });
      },
    },

    // 11. propose_change_set (Proposal-Only Write Tool)
    {
      name: 'propose_change_set',
      description:
        'Validate and create or update a PROPOSED Change Set for user review in Haversack (/changes). Supports catalog/module/rule/question commands as well as destination.create, spot.create, trip.create, lodging.create/update, transit.create/update, and tripDocument.update (with $tempId chaining). Pass change_set_id (or rely on the open conversation plan) to modify an existing proposed Change Set in-place instead of creating a duplicate. Never mutates live data directly.',
      inputSchema: {
        change_set_id: z
          .string()
          .optional()
          .describe(
            'Optional ID of an existing proposed Change Set to update in-place with the revised title and full command list.',
          ),
        title: z.string().min(1).max(200).describe('Short human-readable title for the proposal.'),
        commands: z
          .array(commandSchema)
          .min(1)
          .describe('Ordered list of typed Haversack commands with { type, payload, summary }.'),
      },
      handler: async (args: {
        change_set_id?: string;
        title: string;
        commands: Array<{ type: string; payload: Record<string, unknown>; summary: string }>;
      }) => {
        const snap = await ds.getCatalogSnapshot();
        const commands = args.commands as unknown as CatalogCommand[];
        const candidate: ChangeSet = {
          title: args.title.trim(),
          source: defaultSource,
          status: 'proposed',
          commands,
        };

        const dryRun = dryRunValidateChangeSet(candidate, snap);
        if (!dryRun.valid) {
          const errors = [...dryRun.commandErrors.entries()].map(([index, message]) => ({
            command_index: index,
            command_type: commands[index]?.type,
            message,
          }));
          return errText(
            dryRun.bundleError ?? 'Change set failed validation and was NOT saved.',
            { errors },
          );
        }

        const targetId = args.change_set_id?.trim() || currentProposedChangeSetId || null;
        if (targetId && ds.updateChangeSet) {
          try {
            const updated = await ds.updateChangeSet(targetId, {
              title: candidate.title,
              commands,
            });
            currentProposedChangeSetId = updated.id;
            return okJson({
              id: updated.id,
              title: updated.title,
              status: updated.status,
              source: updated.source,
              command_count: updated.commands.length,
              updated: true,
              message:
                'Updated the existing open Proposed Change Set in-place. Ask the user to review and approve it on the Changes page (/changes) in Haversack.',
            });
          } catch {
            // If the previous change set was already applied/discarded/deleted, fall through to create a fresh one.
            currentProposedChangeSetId = null;
          }
        }

        const created = await ds.proposeChangeSet({
          title: candidate.title,
          commands,
          source: defaultSource,
        });
        currentProposedChangeSetId = created.id;

        return okJson({
          id: created.id,
          title: created.title,
          status: created.status,
          source: created.source,
          command_count: created.commands.length,
          updated: false,
          message:
            'Proposed Change Set created. Ask the user to review and approve it on the Changes page (/changes) in Haversack.',
        });
      },
    },

    // get_household_taste_profile
    {
      name: 'get_household_taste_profile',
      description:
        'Summarize the household’s travel taste profile based on saved Places and past Visit verdicts (favorite categories, top tags, repeat favorites, and avoided/skipped places).',
      inputSchema: {},
      handler: async () => {
        const [destinations, visits] = await Promise.all([
          ds.listDestinations(),
          ds.listAllVisits(),
        ]);
        const profile = buildHouseholdTasteProfile(destinations, visits);
        return okJson({
          has_signal: profile.hasSignal,
          repeat_verdict_count: profile.repeatCount,
          skip_verdict_count: profile.skipCount,
          visited_count: profile.visitedCount,
          top_categories: profile.topCategories,
          top_tags: profile.topTags,
          avoided_tags: profile.avoidedTags,
          favorite_places: profile.favoritePlaceNames,
          avoided_places: profile.avoidedPlaceNames,
        });
      },
    },

    // discover_places_nearby
    {
      name: 'discover_places_nearby',
      description:
        'Discover saved and external (Wikipedia, OpenStreetMap, Wikivoyage) places near coordinates, a saved Place, or a Trip’s lodging/visit anchor, ranked by the household’s taste profile.',
      inputSchema: {
        lat: z.number().optional().describe('Latitude to search around (optional if trip_id or destination_id is given).'),
        lng: z.number().optional().describe('Longitude to search around (optional if trip_id or destination_id is given).'),
        trip_id: z.string().optional().describe('Optional trip ID to anchor discovery to the trip’s primary lodging/visit and exclude places already on the trip.'),
        destination_id: z.string().optional().describe('Optional saved Place ID to anchor discovery around.'),
        region_query: z.string().optional().describe('Optional town/region name to also fetch curated Wikivoyage See/Do/Eat/Drink listings.'),
        radius_miles: z.number().optional().describe('Search radius in miles (default 15, max 30).'),
        lens: z
          .enum(['all', 'notable', 'outdoors', 'culture'])
          .optional()
          .describe('Optional discovery lens filter (default all).'),
        only_unvisited: z
          .boolean()
          .optional()
          .describe('If true (default), exclude previously visited or avoided places.'),
      },
      handler: async (args: {
        lat?: number;
        lng?: number;
        trip_id?: string;
        destination_id?: string;
        region_query?: string;
        radius_miles?: number;
        lens?: DiscoveryLens | 'all';
        only_unvisited?: boolean;
      }) => {
        const [destinations, allVisits, tripDetail] = await Promise.all([
          ds.listDestinations(),
          ds.listAllVisits(),
          args.trip_id ? ds.getTripDetail(args.trip_id) : Promise.resolve(null),
        ]);

        const profile = buildHouseholdTasteProfile(destinations, allVisits);
        const onlyUnvisited = args.only_unvisited !== false;
        const radiusMi = Math.min(30, Math.max(1, args.radius_miles ?? 15));
        const radiusM = milesToMeters(radiusMi);

        let anchorLat = typeof args.lat === 'number' ? args.lat : null;
        let anchorLng = typeof args.lng === 'number' ? args.lng : null;
        let anchorLabel = 'Custom coordinates';
        const excludeIds = new Set<string>();

        if (tripDetail) {
          for (const v of tripDetail.visits) excludeIds.add(v.destination);
          if (anchorLat === null || anchorLng === null) {
            const anchors = resolveTripDiscoveryAnchors(
              tripDetail.lodgings,
              tripDetail.visits,
              destinations,
            );
            if (anchors.length > 0) {
              anchorLat = anchors[0].latitude;
              anchorLng = anchors[0].longitude;
              anchorLabel = anchors[0].label;
            }
          }
        } else if (args.destination_id) {
          excludeIds.add(args.destination_id);
          const dest = destinations.find((d) => d.id === args.destination_id);
          if (dest && dest.latitude !== null && dest.longitude !== null) {
            anchorLat = dest.latitude;
            anchorLng = dest.longitude;
            anchorLabel = dest.name;
          }
        }

        const savedNearby =
          anchorLat !== null && anchorLng !== null
            ? findSavedPlacesNearby(
                { latitude: anchorLat, longitude: anchorLng },
                destinations,
                allVisits,
                {
                  radiusM,
                  excludeDestinationIds: excludeIds,
                  onlyUnvisited,
                  limit: 12,
                },
              ).map((s) => ({
                id: s.destination.id,
                name: s.destination.name,
                category: s.destination.category,
                tags: s.destination.tags,
                distance_m: Math.round(s.distanceM),
                is_visited: s.isVisited,
                latest_verdict: s.latestVerdict,
              }))
            : [];

        let externalRanked: Array<Record<string, unknown>> = [];
        let warnings: string[] = [];
        if (anchorLat !== null && anchorLng !== null && ds.discoverNearby) {
          const ext = await ds.discoverNearby({
            lat: anchorLat,
            lng: anchorLng,
            radiusM,
            lens: args.lens ?? 'all',
          });
          warnings = ext.warnings;
          const annotated = annotateDiscoveredPlaces(ext.items, destinations, allVisits, excludeIds);
          const filtered = annotated.filter((item) => {
            if (item.alreadyOnTrip) return false;
            if (onlyUnvisited && (item.isVisited || item.isAvoided)) return false;
            return true;
          });
          externalRanked = rankAnnotatedPlacesByTaste(filtered, profile)
            .slice(0, 20)
            .map((r) => ({
              name: r.place.name,
              category: r.place.category,
              lens: r.place.lens,
              source: r.place.source,
              latitude: r.place.latitude,
              longitude: r.place.longitude,
              distance_m: r.place.distanceM !== null ? Math.round(r.place.distanceM) : null,
              summary: r.place.summary,
              url: r.place.url || r.place.wikipediaUrl,
              already_in_places: Boolean(r.existingDestination),
              taste_score: r.tasteScore,
              taste_reasons: r.tasteReasons,
            }));
        }

        let regionGuide: Record<string, unknown> | null = null;
        if (args.region_query && ds.discoverRegion) {
          const rg = await ds.discoverRegion(args.region_query);
          if (rg.guide) {
            regionGuide = {
              title: rg.guide.title,
              url: rg.guide.url,
              summary: rg.guide.summary,
              listing_count: rg.guide.listings.length,
              listings: rg.guide.listings.slice(0, 25).map((l) => ({
                name: l.name,
                section: l.section,
                category: l.category,
                latitude: l.latitude,
                longitude: l.longitude,
                summary: l.summary,
                url: l.url,
              })),
            };
          }
        }

        return okJson({
          anchor: anchorLat !== null && anchorLng !== null ? { label: anchorLabel, lat: anchorLat, lng: anchorLng, radius_miles: radiusMi } : null,
          taste_profile_summary: {
            top_categories: profile.topCategories,
            top_tags: profile.topTags,
            repeat_verdict_count: profile.repeatCount,
          },
          saved_nearby: savedNearby,
          discovered_ranked: externalRanked,
          region_guide: regionGuide,
          warnings,
        });
      },
    },
  ];
}
