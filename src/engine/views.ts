import type { TripEntry } from './types';

export interface ProgressCount {
  done: number;
  /** Count of non-skipped entries (`pending` + `done`). */
  total: number;
  skipped: number;
}

export interface AssigneeFilterState {
  mine: boolean;
  unassigned: boolean;
  others: boolean;
  /** Optional specific member ID when narrowing the `others` bucket. */
  otherMemberId?: string | null;
}

export interface AssigneeBucketCounts {
  mine: number;
  unassigned: number;
  others: number;
}

export function matchesAssigneeFilter(
  entry: Pick<TripEntry, 'assignee'>,
  filter: AssigneeFilterState,
  currentUserId: string | null,
): boolean {
  const assignee = entry.assignee ?? null;
  if (!assignee) {
    return filter.unassigned;
  }
  if (currentUserId && assignee === currentUserId) {
    return filter.mine;
  }
  if (!filter.others) {
    return false;
  }
  if (filter.otherMemberId) {
    return assignee === filter.otherMemberId;
  }
  return true;
}

export function filterEntriesByAssignee(
  entries: TripEntry[],
  filter: AssigneeFilterState,
  currentUserId: string | null,
): TripEntry[] {
  return entries.filter((e) => matchesAssigneeFilter(e, filter, currentUserId));
}

export function countAssigneeBuckets(
  entries: TripEntry[],
  currentUserId: string | null,
): AssigneeBucketCounts {
  let mine = 0;
  let unassigned = 0;
  let others = 0;
  for (const e of entries) {
    const assignee = e.assignee ?? null;
    if (!assignee) {
      unassigned++;
    } else if (currentUserId && assignee === currentUserId) {
      mine++;
    } else {
      others++;
    }
  }
  return { mine, unassigned, others };
}

export interface LocationTreeNode {
  key: string;
  name: string;
  depth: number;
  entries: TripEntry[];
  children: LocationTreeNode[];
  progress: ProgressCount;
}

export interface ModuleGroup {
  name: string;
  entries: TripEntry[];
  progress: ProgressCount;
}

export type PunchBucketKey = 'overdue' | 'before_departure' | 'after_return' | 'unscheduled';

export interface PunchBucket {
  key: PunchBucketKey;
  label: string;
  entries: TripEntry[];
  progress: ProgressCount;
}

export function computeProgress(entries: TripEntry[]): ProgressCount {
  let done = 0;
  let total = 0;
  let skipped = 0;

  for (const e of entries) {
    if (e.state === 'skipped') {
      skipped++;
    } else {
      total++;
      if (e.state === 'done') done++;
    }
  }

  return { done, total, skipped };
}

/**
 * Builds an indented location tree from snapshotted `location_path` arrays.
 * Entries without a location path are placed under an "Unassigned" root node.
 */
export function buildLocationTree(entries: TripEntry[]): LocationTreeNode[] {
  interface MutableNode {
    key: string;
    name: string;
    depth: number;
    entries: TripEntry[];
    childMap: Map<string, MutableNode>;
  }

  const rootMap = new Map<string, MutableNode>();

  const getOrCreate = (
    map: Map<string, MutableNode>,
    parentKey: string,
    name: string,
    depth: number,
  ): MutableNode => {
    let node = map.get(name);
    if (!node) {
      node = {
        key: parentKey ? `${parentKey}::${name}` : name,
        name,
        depth,
        entries: [],
        childMap: new Map(),
      };
      map.set(name, node);
    }
    return node;
  };

  for (const entry of entries) {
    const path = entry.location_path.length > 0 ? entry.location_path : ['Unassigned'];
    let currentMap = rootMap;
    let currentNode: MutableNode | null = null;
    let parentKey = '';

    for (let i = 0; i < path.length; i++) {
      currentNode = getOrCreate(currentMap, parentKey, path[i], i);
      parentKey = currentNode.key;
      currentMap = currentNode.childMap;
    }

    if (currentNode) {
      currentNode.entries.push(entry);
    }
  }

  const finalize = (node: MutableNode): LocationTreeNode => {
    const children = Array.from(node.childMap.values())
      .map(finalize)
      .sort((a, b) => a.name.localeCompare(b.name));

    const sortedEntries = [...node.entries].sort((a, b) => a.name.localeCompare(b.name));

    const own = computeProgress(sortedEntries);
    const progress: ProgressCount = {
      done: own.done + children.reduce((sum, c) => sum + c.progress.done, 0),
      total: own.total + children.reduce((sum, c) => sum + c.progress.total, 0),
      skipped: own.skipped + children.reduce((sum, c) => sum + c.progress.skipped, 0),
    };

    return {
      key: node.key,
      name: node.name,
      depth: node.depth,
      entries: sortedEntries,
      children,
      progress,
    };
  };

  return Array.from(rootMap.values())
    .map(finalize)
    .sort((a, b) => {
      if (a.name === 'Unassigned') return 1;
      if (b.name === 'Unassigned') return -1;
      return a.name.localeCompare(b.name);
    });
}

/**
 * Groups packing entries by their primary contributing source/module.
 */
export function groupByModule(entries: TripEntry[]): ModuleGroup[] {
  const map = new Map<string, TripEntry[]>();

  for (const entry of entries) {
    const primary = entry.sources[0] || 'Other';
    const arr = map.get(primary) ?? [];
    arr.push(entry);
    map.set(primary, arr);
  }

  return Array.from(map.entries())
    .map(([name, list]) => {
      const sorted = [...list].sort((a, b) => a.name.localeCompare(b.name));
      return {
        name,
        entries: sorted,
        progress: computeProgress(sorted),
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Groups punch-list tasks chronologically into timeline buckets:
 * Overdue (pending tasks with due < today), Before Departure, After Return, and Unscheduled.
 */
export function groupPunchList(
  entries: TripEntry[],
  trip: { start: string | null; end: string | null },
  todayIso: string,
): PunchBucket[] {
  const overdue: TripEntry[] = [];
  const beforeDeparture: TripEntry[] = [];
  const afterReturn: TripEntry[] = [];
  const unscheduled: TripEntry[] = [];

  const sorted = [...entries].sort((a, b) => {
    if (a.due && b.due) {
      const cmp = a.due.localeCompare(b.due);
      if (cmp !== 0) return cmp;
    } else if (a.due) {
      return -1;
    } else if (b.due) {
      return 1;
    }
    return a.name.localeCompare(b.name);
  });

  for (const entry of sorted) {
    if (!entry.due) {
      unscheduled.push(entry);
    } else if (entry.state === 'pending' && entry.due < todayIso) {
      overdue.push(entry);
    } else if (trip.end && entry.due >= trip.end && (!trip.start || entry.due > trip.start)) {
      afterReturn.push(entry);
    } else {
      beforeDeparture.push(entry);
    }
  }

  const buckets: PunchBucket[] = [
    {
      key: 'overdue',
      label: 'Overdue',
      entries: overdue,
      progress: computeProgress(overdue),
    },
    {
      key: 'before_departure',
      label: 'Before Departure',
      entries: beforeDeparture,
      progress: computeProgress(beforeDeparture),
    },
    {
      key: 'after_return',
      label: 'After Return',
      entries: afterReturn,
      progress: computeProgress(afterReturn),
    },
    {
      key: 'unscheduled',
      label: 'Unscheduled',
      entries: unscheduled,
      progress: computeProgress(unscheduled),
    },
  ];

  return buckets.filter((b) => b.entries.length > 0);
}
