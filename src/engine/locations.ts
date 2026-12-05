import type { Item, ItemLocation, Location, LocationRef } from './types';

export interface ResolvedLocationChain {
  /** Human-readable path segments from root to immediate parent (e.g. ["Truck", "Back Seat", "Dog Bag"]). */
  path: string[];
  /** Container item IDs encountered along the chain, ordered from immediate parent up to root. */
  containerIds: string[];
}

export interface LocationLookupIndex {
  itemsById: Map<string, Item>;
  locationsById: Map<string, Location>;
  itemLocationsByItemAndSetup: Map<string, LocationRef>;
}

export function buildLocationIndex(
  items: Item[],
  locations: Location[],
  itemLocations: ItemLocation[],
): LocationLookupIndex {
  const itemsById = new Map<string, Item>();
  for (const item of items) {
    itemsById.set(item.id, item);
  }

  const locationsById = new Map<string, Location>();
  for (const loc of locations) {
    locationsById.set(loc.id, loc);
  }

  const itemLocationsByItemAndSetup = new Map<string, LocationRef>();
  for (const mapping of itemLocations) {
    itemLocationsByItemAndSetup.set(`${mapping.item}::${mapping.setup}`, mapping.target);
  }

  return { itemsById, locationsById, itemLocationsByItemAndSetup };
}

function getImmediateParentRef(
  item: Item,
  setupId: string | null,
  index: LocationLookupIndex,
): LocationRef | null {
  if (setupId) {
    const override = index.itemLocationsByItemAndSetup.get(`${item.id}::${setupId}`);
    if (override) return override;
  }
  return item.default_location ?? null;
}

/**
 * Resolves the setup-aware location chain for a `pack` item.
 * Walks container items (`LocationRef.kind === 'item'`) and Location parent trees (`kind === 'location'`),
 * guarding against cycles.
 */
export function resolveLocationChain(
  item: Item,
  setupId: string | null,
  index: LocationLookupIndex,
): ResolvedLocationChain {
  const reversedPath: string[] = [];
  const containerIds: string[] = [];
  const visited = new Set<string>([`item:${item.id}`]);

  let currentRef = getImmediateParentRef(item, setupId, index);

  while (currentRef) {
    const visitKey = `${currentRef.kind}:${currentRef.id}`;
    if (visited.has(visitKey)) {
      break; // Guard against accidental cycles in catalog data
    }
    visited.add(visitKey);

    if (currentRef.kind === 'item') {
      const containerItem = index.itemsById.get(currentRef.id);
      if (!containerItem) break;
      reversedPath.push(containerItem.name);
      if (containerItem.is_container) {
        containerIds.push(containerItem.id);
      }
      currentRef = getImmediateParentRef(containerItem, setupId, index);
    } else {
      const loc = index.locationsById.get(currentRef.id);
      if (!loc) break;
      reversedPath.push(loc.name);
      currentRef = loc.parent ? { kind: 'location', id: loc.parent } : null;
    }
  }

  return {
    path: reversedPath.reverse(),
    containerIds,
  };
}

/**
 * Returns true if placing `itemId` inside `proposedParent` for `setupId` would introduce a cycle.
 */
export function wouldCreateLocationCycle(
  itemId: string,
  proposedParent: LocationRef,
  setupId: string | null,
  index: LocationLookupIndex,
): boolean {
  if (proposedParent.kind === 'item' && proposedParent.id === itemId) {
    return true;
  }

  const visited = new Set<string>([`item:${itemId}`]);
  let current: LocationRef | null = proposedParent;

  while (current) {
    const key = `${current.kind}:${current.id}`;
    if (visited.has(key)) return true;
    visited.add(key);

    if (current.kind === 'item') {
      const nextItem = index.itemsById.get(current.id);
      if (!nextItem) return false;
      current = getImmediateParentRef(nextItem, setupId, index);
    } else {
      const loc = index.locationsById.get(current.id);
      if (!loc) return false;
      current = loc.parent ? { kind: 'location', id: loc.parent } : null;
    }
  }

  return false;
}
