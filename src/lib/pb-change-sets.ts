import {
  applyChangeSet,
  CommandValidationError,
  type CatalogCommand,
  type ChangeSet,
  type ChangeSetSource,
  type ChangeSetStatus,
} from '@/commands';
import type { GenerationCatalog } from '@/engine';
import { pbCatalogGateway } from './pb-catalog';
import { deleteTripDocument } from './pb-documents';
import { activeHouseholdId, requireActiveHouseholdId } from './pb-households';
import { currentUser, pb } from './pocketbase';

const CHANGE_SETS_CHANGED_EVENT = 'haversack:change-sets-changed';

export function notifyChangeSetsChanged(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(CHANGE_SETS_CHANGED_EVENT));
  }
}

export interface ChangeSetRecord extends ChangeSet {
  id: string;
  created: string;
  updated: string;
}

function mapChangeSet(rec: Record<string, unknown>): ChangeSetRecord {
  const rawCommands = rec.commands;
  const commands = Array.isArray(rawCommands) ? (rawCommands as CatalogCommand[]) : [];
  return {
    id: String(rec.id),
    title: String(rec.title ?? ''),
    source: (rec.source as ChangeSetSource) || 'user',
    commands,
    status: (rec.status as ChangeSetStatus) || 'proposed',
    created_by: rec.created_by ? String(rec.created_by) : null,
    applied_by: rec.applied_by ? String(rec.applied_by) : null,
    created: String(rec.created ?? ''),
    updated: String(rec.updated ?? ''),
  };
}

export async function listChangeSets(status?: ChangeSetStatus): Promise<ChangeSetRecord[]> {
  try {
    const hhId = activeHouseholdId();
    const filters: string[] = [];
    if (hhId) filters.push(`household = "${hhId}"`);
    if (status) filters.push(`status = "${status}"`);
    const records = await pb.collection('change_sets').getFullList({
      sort: '-created',
      filter: filters.length > 0 ? filters.join(' && ') : undefined,
      requestKey: null,
    });
    return records.map((r) => mapChangeSet(r as Record<string, unknown>));
  } catch {
    // Gracefully return empty if migration hasn't been applied yet or offline
    return [];
  }
}

export async function countProposedChangeSets(): Promise<number> {
  try {
    const hhId = activeHouseholdId();
    const filter = hhId
      ? `household = "${hhId}" && status = "proposed"`
      : 'status = "proposed"';
    const page = await pb.collection('change_sets').getList(1, 1, {
      filter,
      requestKey: null,
    });
    return page.totalItems;
  } catch {
    return 0;
  }
}

export async function createChangeSetRecord(input: {
  title: string;
  source: ChangeSetSource;
  commands: CatalogCommand[];
  status?: ChangeSetStatus;
  applied_by?: string | null;
}): Promise<ChangeSetRecord> {
  const userId = currentUser()?.id ?? '';
  const status = input.status ?? 'proposed';
  const rec = await pb.collection('change_sets').create(
    {
      household: requireActiveHouseholdId(),
      title: input.title.trim(),
      source: input.source,
      commands: input.commands,
      status,
      created_by: userId || null,
      applied_by: status === 'applied' ? (input.applied_by ?? (userId || null)) : null,
    },
    { requestKey: null },
  );
  notifyChangeSetsChanged();
  return mapChangeSet(rec as Record<string, unknown>);
}

/**
 * Re-fetches the Change Set from PocketBase to guarantee idempotency, validates
 * and executes all selected commands via `applyChangeSet`, then marks the record
 * `applied` with `applied_by`.
 */
export function formatChangeSetError(err: unknown): string {
  if (!err) return 'Unknown error while applying change set.';
  const e = err as {
    message?: string;
    status?: number;
    response?: {
      message?: string;
      data?: Record<string, { code?: string; message?: string }>;
    };
  };
  const base = e.response?.message || e.message || String(err);
  const fieldData = e.response?.data;
  if (fieldData && typeof fieldData === 'object') {
    const details = Object.entries(fieldData)
      .map(([field, info]) => {
        const msg = info && typeof info === 'object' ? info.message || info.code : String(info);
        return msg ? `${field}: ${msg}` : field;
      })
      .filter(Boolean);
    if (details.length > 0) {
      return `${base} (${details.join('; ')})`;
    }
  }
  return base;
}

export async function applyChangeSetRecord(
  id: string,
  catalog: GenerationCatalog,
  selectedIndices?: Set<number>,
): Promise<{ record: ChangeSetRecord; appliedCommands: CatalogCommand[] }> {
  const freshRaw = await pb.collection('change_sets').getOne(id, { requestKey: null });
  const fresh = mapChangeSet(freshRaw as Record<string, unknown>);

  if (fresh.status !== 'proposed') {
    throw new CommandValidationError(
      `Change set "${fresh.title}" is already ${fresh.status} and cannot be applied.`,
    );
  }

  const appliedCommands = await applyChangeSet(fresh, catalog, pbCatalogGateway, selectedIndices);
  const userId = currentUser()?.id ?? '';
  const updatedRaw = await pb.collection('change_sets').update(
    id,
    {
      status: 'applied',
      applied_by: userId || null,
      commands: appliedCommands,
    },
    { requestKey: null },
  );

  notifyChangeSetsChanged();
  return {
    record: mapChangeSet(updatedRaw as Record<string, unknown>),
    appliedCommands,
  };
}

export async function updateChangeSetCommands(
  id: string,
  commands: CatalogCommand[],
): Promise<ChangeSetRecord> {
  const updatedRaw = await pb.collection('change_sets').update(
    id,
    { commands },
    { requestKey: null },
  );
  notifyChangeSetsChanged();
  return mapChangeSet(updatedRaw as Record<string, unknown>);
}

export async function discardChangeSetRecord(
  id: string,
  options?: { deleteDocumentIds?: string[] },
): Promise<ChangeSetRecord> {
  const freshRaw = await pb.collection('change_sets').getOne(id, { requestKey: null });
  const fresh = mapChangeSet(freshRaw as Record<string, unknown>);

  if (fresh.status !== 'proposed') {
    throw new CommandValidationError(
      `Change set "${fresh.title}" is already ${fresh.status} and cannot be discarded.`,
    );
  }

  const userId = currentUser()?.id ?? '';
  const updatedRaw = await pb.collection('change_sets').update(
    id,
    {
      status: 'discarded',
      applied_by: userId || null,
    },
    { requestKey: null },
  );

  if (options?.deleteDocumentIds && options.deleteDocumentIds.length > 0) {
    for (const docId of options.deleteDocumentIds) {
      try {
        await deleteTripDocument(docId);
      } catch {
        // Best-effort cleanup if the document was already deleted
      }
    }
  }

  notifyChangeSetsChanged();
  return mapChangeSet(updatedRaw as Record<string, unknown>);
}

export function subscribeChangeSets(onChange: () => void): () => void {
  let disposed = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let unsub: (() => Promise<void>) | null = null;

  const schedule = () => {
    if (disposed) return;
    if (timer !== null) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      if (!disposed) onChange();
    }, 150);
  };

  void pb
    .collection('change_sets')
    .subscribe('*', () => schedule())
    .then((fn) => {
      if (disposed) void fn();
      else unsub = fn;
    })
    .catch(() => {
      // Ignore if offline or collection missing
    });

  const onOnline = () => schedule();
  const onLocalChange = () => schedule();
  window.addEventListener('online', onOnline);
  window.addEventListener(CHANGE_SETS_CHANGED_EVENT, onLocalChange);

  return () => {
    disposed = true;
    window.removeEventListener('online', onOnline);
    window.removeEventListener(CHANGE_SETS_CHANGED_EVENT, onLocalChange);
    if (timer !== null) clearTimeout(timer);
    if (unsub) void unsub().catch(() => {});
  };
}
