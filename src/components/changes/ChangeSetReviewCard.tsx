import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  FileText,
  Hotel,
  Plane,
  Trash2,
} from 'lucide-solid';
import { For, Index, Show, createEffect, createMemo, createSignal } from 'solid-js';
import {
  describeChangeSetSource,
  describeCommandType,
  dryRunValidateChangeSet,
  formatCommandDetails,
  type CatalogCommand,
  type CommandFieldConflict,
  type LodgingCreateCommandPayload,
  type LodgingUpdateCommandPayload,
  type TransitCreateCommandPayload,
  type TransitUpdateCommandPayload,
  type TripDocumentUpdateCommandPayload,
} from '@/commands';
import { TimeAgoBadge } from '@/components/TimeAgoBadge';
import {
  DOCUMENT_CATEGORIES,
  type GenerationCatalog,
  type LodgingKind,
  type LodgingStatus,
  type TransitMode,
  type TransitStatus,
  type TripDocumentCategory,
} from '@/engine';
import {
  applyChangeSetRecord,
  discardChangeSetRecord,
  formatChangeSetError,
  updateChangeSetCommands,
  type ChangeSetRecord,
} from '@/lib/pb-change-sets';
import { registerUnsavedForm } from '@/lib/unsaved-guard';

const LODGING_KINDS: readonly LodgingKind[] = [
  'hotel',
  'campground',
  'rental',
  'resort',
  'hostel',
  'friends_family',
  'other',
];
const LODGING_STATUSES: readonly LodgingStatus[] = ['planned', 'booked', 'stayed', 'cancelled'];
const TRANSIT_MODES: readonly TransitMode[] = [
  'flight',
  'rental_car',
  'drive',
  'ferry',
  'train',
  'bus',
  'shuttle',
  'parking',
  'other',
];
const TRANSIT_STATUSES: readonly TransitStatus[] = ['planned', 'booked', 'completed', 'cancelled'];

function isRichLogisticsCommand(cmd: CatalogCommand): boolean {
  return (
    cmd.type === 'lodging.create' ||
    cmd.type === 'lodging.update' ||
    cmd.type === 'transit.create' ||
    cmd.type === 'transit.update' ||
    cmd.type === 'tripDocument.update'
  );
}

function formatDisplayVal(val: unknown): string {
  if (val === null || val === undefined || val === '') return '—';
  if (Array.isArray(val)) return val.length > 0 ? val.join(', ') : '—';
  return String(val);
}

function collectReferencedDocumentIds(commands: CatalogCommand[]): string[] {
  const ids: string[] = [];
  for (const cmd of commands) {
    if (cmd.type === 'tripDocument.update' && cmd.payload.id && !ids.includes(cmd.payload.id)) {
      ids.push(cmd.payload.id);
    }
  }
  return ids;
}

export interface ChangeSetReviewCardProps {
  changeSet: ChangeSetRecord;
  catalog: GenerationCatalog;
  isOnline: boolean;
  userName?: (id: string | null | undefined) => string;
  /** Optional headerless/compact mode when rendered inside a drawer. */
  inDrawer?: boolean;
  onApplied?: (appliedCount: number, title: string) => void | Promise<void>;
  onDiscarded?: (title: string) => void | Promise<void>;
}

export function ChangeSetReviewCard(props: ChangeSetReviewCardProps) {
  const [commands, setCommands] = createSignal<CatalogCommand[]>(
    structuredClone(props.changeSet.commands),
  );
  const [dirty, setDirty] = createSignal(false);
  const [selected, setSelected] = createSignal<Set<number>>(
    new Set(props.changeSet.commands.map((_, i) => i)),
  );
  const [expandedDetails, setExpandedDetails] = createSignal<Set<number>>(
    new Set(
      props.changeSet.commands
        .map((c, i) => (isRichLogisticsCommand(c) ? i : -1))
        .filter((i) => i >= 0),
    ),
  );
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);
  const [showDiscardConfirm, setShowDiscardConfirm] = createSignal(false);
  const [deleteDocsOnDiscard, setDeleteDocsOnDiscard] = createSignal(true);

  registerUnsavedForm({
    label: () => `Change set "${props.changeSet.title}"`,
    isDirty: () => dirty(),
    save: async () => {
      setError(null);
      setBusy(true);
      try {
        await updateChangeSetCommands(props.changeSet.id, commands());
        setDirty(false);
        return true;
      } catch (err) {
        setError(formatChangeSetError(err));
        return false;
      } finally {
        setBusy(false);
      }
    },
    discard: () => {
      setCommands(structuredClone(props.changeSet.commands));
      setDirty(false);
    },
  });

  createEffect(() => {
    const cs = props.changeSet;
    setCommands(structuredClone(cs.commands));
    setSelected(new Set(cs.commands.map((_, i) => i)));
    setExpandedDetails(
      new Set(
        cs.commands
          .map((c, i) => (isRichLogisticsCommand(c) ? i : -1))
          .filter((i) => i >= 0),
      ),
    );
    setDirty(false);
    setError(null);
    setShowDiscardConfirm(false);
  });

  const liveChangeSet = createMemo<ChangeSetRecord>(() => ({
    ...props.changeSet,
    commands: commands(),
  }));

  const dryRun = createMemo(() =>
    dryRunValidateChangeSet(liveChangeSet(), props.catalog, selected()),
  );

  const referencedDocIds = createMemo(() =>
    props.changeSet.source === 'document_intake'
      ? collectReferencedDocumentIds(commands())
      : [],
  );

  const toggleCommand = (idx: number) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(idx)) next.delete(idx);
      else next.add(idx);
      return next;
    });
  };

  const toggleAll = () => {
    const all = commands();
    if (selected().size < all.length) {
      setSelected(new Set(all.map((_, i) => i)));
    } else {
      setSelected(new Set<number>());
    }
  };

  const toggleDetails = (idx: number) => {
    setExpandedDetails((prev) => {
      const next = new Set(prev);
      if (next.has(idx)) next.delete(idx);
      else next.add(idx);
      return next;
    });
  };

  const patchCommandPayload = (idx: number, field: string, value: unknown) => {
    setCommands((prev) =>
      prev.map((cmd, i) => {
        if (i !== idx) return cmd;
        return {
          ...cmd,
          payload: {
            ...(cmd.payload as unknown as Record<string, unknown>),
            [field]: value,
          },
        } as unknown as CatalogCommand;
      }),
    );
    setDirty(true);
  };

  const resolveConflictChoice = (
    idx: number,
    field: string,
    choice: 'existing' | 'proposed',
    conflict: CommandFieldConflict,
  ) => {
    setCommands((prev) =>
      prev.map((cmd, i) => {
        if (i !== idx) return cmd;
        const payload = { ...(cmd.payload as unknown as Record<string, unknown>) };
        if (choice === 'existing') {
          // Keep existing value by removing field from update patch
          delete payload[field];
        } else {
          payload[field] = conflict.proposed;
        }
        return {
          ...cmd,
          payload,
        } as unknown as CatalogCommand;
      }),
    );
    setDirty(true);
  };

  const handleApply = async () => {
    setError(null);
    setBusy(true);
    try {
      if (dirty()) {
        await updateChangeSetCommands(props.changeSet.id, commands());
      }
      const { appliedCommands } = await applyChangeSetRecord(
        props.changeSet.id,
        props.catalog,
        selected(),
      );
      setDirty(false);
      await props.onApplied?.(appliedCommands.length, props.changeSet.title);
    } catch (err) {
      setError(formatChangeSetError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDiscard = async () => {
    setError(null);
    setBusy(true);
    try {
      const deleteDocumentIds =
        referencedDocIds().length > 0 && deleteDocsOnDiscard() ? referencedDocIds() : [];
      await discardChangeSetRecord(props.changeSet.id, { deleteDocumentIds });
      setDirty(false);
      setShowDiscardConfirm(false);
      await props.onDiscarded?.(props.changeSet.title);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to discard change set.');
    } finally {
      setBusy(false);
    }
  };

  const renderConflictControl = (
    idx: number,
    field: string,
    payload: Record<string, unknown>,
    conflicts?: Record<string, CommandFieldConflict>,
  ) => {
    const conflict = conflicts?.[field];
    if (!conflict) return null;
    const usingExisting = !(field in payload);
    return (
      <div class="cs-conflict-bar">
        <span class="pill cs-badge-conflict">Conflict</span>
        <span class="cs-conflict-existing">
          Current: <strong>{formatDisplayVal(conflict.existing)}</strong>
        </span>
        <div class="cs-conflict-toggle" role="group" aria-label={`Resolve ${field} conflict`}>
          <button
            type="button"
            class="btn btn-sm"
            classList={{ 'btn-primary': !usingExisting }}
            onClick={() => resolveConflictChoice(idx, field, 'proposed', conflict)}
          >
            Use extracted
          </button>
          <button
            type="button"
            class="btn btn-sm"
            classList={{ 'btn-primary': usingExisting }}
            onClick={() => resolveConflictChoice(idx, field, 'existing', conflict)}
          >
            Keep existing
          </button>
        </div>
      </div>
    );
  };

  const renderLodgingEditor = (
    idx: number,
    getCmd: () =>
      | { type: 'lodging.create'; payload: LodgingCreateCommandPayload; summary: string }
      | { type: 'lodging.update'; payload: LodgingUpdateCommandPayload; summary: string },
  ) => {
    const isUpdate = () => getCmd().type === 'lodging.update';
    const p = () => getCmd().payload as unknown as Record<string, unknown>;
    const meta = () => {
      const c = getCmd();
      return c.type === 'lodging.update' ? c.payload._meta : undefined;
    };
    const before = () => meta()?.before ?? {};
    const conflicts = () => meta()?.conflicts;

    const showField = (key: string) =>
      !isUpdate() || key in p() || Boolean(conflicts()?.[key]);

    return (
      <div class="cs-rich-editor">
        <div class="cs-rich-grid">
          <Show when={showField('name')}>
            <label class="cs-field">
              <span class="cs-field-label">
                Name
                <Show when={!isUpdate()}>
                  <span class="pill cs-badge-new">New</span>
                </Show>
              </span>
              <input
                class="input"
                type="text"
                value={String(p().name ?? '')}
                onInput={(e) => patchCommandPayload(idx, 'name', e.currentTarget.value)}
              />
            </label>
          </Show>

          <Show when={showField('kind')}>
            <label class="cs-field">
              <span class="cs-field-label">Kind</span>
              <select
                class="input"
                value={String(p().kind ?? 'hotel')}
                onChange={(e) => patchCommandPayload(idx, 'kind', e.currentTarget.value)}
              >
                <For each={LODGING_KINDS}>
                  {(k) => (
                    <option value={k} selected={k === String(p().kind ?? 'hotel')}>
                      {k.replace('_', ' ')}
                    </option>
                  )}
                </For>
              </select>
            </label>
          </Show>

          <Show when={showField('status')}>
            <label class="cs-field">
              <span class="cs-field-label">
                Status
                <Show when={isUpdate() && before().status === 'planned' && p().status === 'booked'}>
                  <span class="pill cs-badge-upgrade">planned → booked</span>
                </Show>
              </span>
              <select
                class="input"
                value={String(p().status ?? 'booked')}
                onChange={(e) => patchCommandPayload(idx, 'status', e.currentTarget.value)}
              >
                <For each={LODGING_STATUSES}>
                  {(s) => (
                    <option value={s} selected={s === String(p().status ?? 'booked')}>
                      {s}
                    </option>
                  )}
                </For>
              </select>
            </label>
          </Show>

          <Show when={showField('confirmation_number')}>
            <label class="cs-field">
              <span class="cs-field-label">
                Confirmation #
                <Show when={isUpdate() && !before().confirmation_number && p().confirmation_number}>
                  <span class="pill cs-badge-filled">Filled</span>
                </Show>
              </span>
              <input
                class="input"
                type="text"
                value={String(p().confirmation_number ?? '')}
                disabled={Boolean(
                  conflicts()?.confirmation_number && !('confirmation_number' in p()),
                )}
                onInput={(e) =>
                  patchCommandPayload(idx, 'confirmation_number', e.currentTarget.value)
                }
              />
              {renderConflictControl(idx, 'confirmation_number', p(), conflicts())}
            </label>
          </Show>

          <Show when={showField('check_in')}>
            <label class="cs-field">
              <span class="cs-field-label">Check-in Date</span>
              <input
                class="input"
                type="date"
                value={String(p().check_in ?? '')}
                disabled={Boolean(conflicts()?.check_in && !('check_in' in p()))}
                onInput={(e) => patchCommandPayload(idx, 'check_in', e.currentTarget.value)}
              />
              {renderConflictControl(idx, 'check_in', p(), conflicts())}
            </label>
          </Show>

          <Show when={showField('check_out')}>
            <label class="cs-field">
              <span class="cs-field-label">Check-out Date</span>
              <input
                class="input"
                type="date"
                value={String(p().check_out ?? '')}
                disabled={Boolean(conflicts()?.check_out && !('check_out' in p()))}
                onInput={(e) => patchCommandPayload(idx, 'check_out', e.currentTarget.value)}
              />
              {renderConflictControl(idx, 'check_out', p(), conflicts())}
            </label>
          </Show>

          <Show when={showField('check_in_time')}>
            <label class="cs-field">
              <span class="cs-field-label">
                Check-in Time
                <Show when={isUpdate() && !before().check_in_time && p().check_in_time}>
                  <span class="pill cs-badge-filled">Filled</span>
                </Show>
              </span>
              <input
                class="input"
                type="time"
                value={String(p().check_in_time ?? '')}
                disabled={Boolean(conflicts()?.check_in_time && !('check_in_time' in p()))}
                onInput={(e) =>
                  patchCommandPayload(idx, 'check_in_time', e.currentTarget.value || null)
                }
              />
              {renderConflictControl(idx, 'check_in_time', p(), conflicts())}
            </label>
          </Show>

          <Show when={showField('check_out_time')}>
            <label class="cs-field">
              <span class="cs-field-label">
                Check-out Time
                <Show when={isUpdate() && !before().check_out_time && p().check_out_time}>
                  <span class="pill cs-badge-filled">Filled</span>
                </Show>
              </span>
              <input
                class="input"
                type="time"
                value={String(p().check_out_time ?? '')}
                disabled={Boolean(conflicts()?.check_out_time && !('check_out_time' in p()))}
                onInput={(e) =>
                  patchCommandPayload(idx, 'check_out_time', e.currentTarget.value || null)
                }
              />
              {renderConflictControl(idx, 'check_out_time', p(), conflicts())}
            </label>
          </Show>

          <Show when={showField('estimated_cost')}>
            <label class="cs-field">
              <span class="cs-field-label">
                Total Est. Cost ({String(p().currency ?? 'USD')})
                <Show when={isUpdate() && !before().estimated_cost && p().estimated_cost}>
                  <span class="pill cs-badge-filled">Filled</span>
                </Show>
              </span>
              <input
                class="input"
                type="number"
                step="0.01"
                min="0"
                value={
                  p().estimated_cost !== null && p().estimated_cost !== undefined
                    ? String(p().estimated_cost)
                    : ''
                }
                disabled={Boolean(conflicts()?.estimated_cost && !('estimated_cost' in p()))}
                onInput={(e) => {
                  const val = e.currentTarget.value.trim();
                  patchCommandPayload(idx, 'estimated_cost', val ? Number(val) : null);
                }}
              />
              {renderConflictControl(idx, 'estimated_cost', p(), conflicts())}
            </label>
          </Show>

          <Show when={showField('address')}>
            <label class="cs-field cs-field-wide">
              <span class="cs-field-label">Address / Location</span>
              <input
                class="input"
                type="text"
                value={String(p().address ?? '')}
                disabled={Boolean(conflicts()?.address && !('address' in p()))}
                onInput={(e) => patchCommandPayload(idx, 'address', e.currentTarget.value)}
              />
              {renderConflictControl(idx, 'address', p(), conflicts())}
            </label>
          </Show>

          <Show when={showField('notes')}>
            <label class="cs-field cs-field-wide">
              <span class="cs-field-label">Operational Notes</span>
              <textarea
                class="input"
                rows={3}
                value={String(p().notes ?? '')}
                onInput={(e) => patchCommandPayload(idx, 'notes', e.currentTarget.value)}
              />
            </label>
          </Show>
        </div>
      </div>
    );
  };

  const renderTransitEditor = (
    idx: number,
    getCmd: () =>
      | { type: 'transit.create'; payload: TransitCreateCommandPayload; summary: string }
      | { type: 'transit.update'; payload: TransitUpdateCommandPayload; summary: string },
  ) => {
    const isUpdate = () => getCmd().type === 'transit.update';
    const p = () => getCmd().payload as unknown as Record<string, unknown>;
    const meta = () => {
      const c = getCmd();
      return c.type === 'transit.update' ? c.payload._meta : undefined;
    };
    const before = () => meta()?.before ?? {};
    const conflicts = () => meta()?.conflicts;

    const showField = (key: string) =>
      !isUpdate() || key in p() || Boolean(conflicts()?.[key]);

    return (
      <div class="cs-rich-editor">
        <div class="cs-rich-grid">
          <Show when={showField('title')}>
            <label class="cs-field cs-field-wide">
              <span class="cs-field-label">
                Title
                <Show when={!isUpdate()}>
                  <span class="pill cs-badge-new">New</span>
                </Show>
              </span>
              <input
                class="input"
                type="text"
                value={String(p().title ?? '')}
                onInput={(e) => patchCommandPayload(idx, 'title', e.currentTarget.value)}
              />
            </label>
          </Show>

          <Show when={showField('mode')}>
            <label class="cs-field">
              <span class="cs-field-label">Mode</span>
              <select
                class="input"
                value={String(p().mode ?? 'flight')}
                onChange={(e) => patchCommandPayload(idx, 'mode', e.currentTarget.value)}
              >
                <For each={TRANSIT_MODES}>
                  {(m) => (
                    <option value={m} selected={m === String(p().mode ?? 'flight')}>
                      {m.replace('_', ' ')}
                    </option>
                  )}
                </For>
              </select>
            </label>
          </Show>

          <Show when={showField('status')}>
            <label class="cs-field">
              <span class="cs-field-label">
                Status
                <Show when={isUpdate() && before().status === 'planned' && p().status === 'booked'}>
                  <span class="pill cs-badge-upgrade">planned → booked</span>
                </Show>
              </span>
              <select
                class="input"
                value={String(p().status ?? 'booked')}
                onChange={(e) => patchCommandPayload(idx, 'status', e.currentTarget.value)}
              >
                <For each={TRANSIT_STATUSES}>
                  {(s) => (
                    <option value={s} selected={s === String(p().status ?? 'booked')}>
                      {s}
                    </option>
                  )}
                </For>
              </select>
            </label>
          </Show>

          <Show when={showField('carrier')}>
            <label class="cs-field">
              <span class="cs-field-label">Carrier / Agency</span>
              <input
                class="input"
                type="text"
                value={String(p().carrier ?? '')}
                disabled={Boolean(conflicts()?.carrier && !('carrier' in p()))}
                onInput={(e) => patchCommandPayload(idx, 'carrier', e.currentTarget.value)}
              />
              {renderConflictControl(idx, 'carrier', p(), conflicts())}
            </label>
          </Show>

          <Show when={showField('reference_number')}>
            <label class="cs-field">
              <span class="cs-field-label">
                Confirmation / Ref #
                <Show when={isUpdate() && !before().reference_number && p().reference_number}>
                  <span class="pill cs-badge-filled">Filled</span>
                </Show>
              </span>
              <input
                class="input"
                type="text"
                value={String(p().reference_number ?? '')}
                disabled={Boolean(conflicts()?.reference_number && !('reference_number' in p()))}
                onInput={(e) =>
                  patchCommandPayload(idx, 'reference_number', e.currentTarget.value)
                }
              />
              {renderConflictControl(idx, 'reference_number', p(), conflicts())}
            </label>
          </Show>

          <Show when={showField('origin_name')}>
            <label class="cs-field">
              <span class="cs-field-label">Origin / Pickup</span>
              <input
                class="input"
                type="text"
                value={String(p().origin_name ?? '')}
                disabled={Boolean(conflicts()?.origin_name && !('origin_name' in p()))}
                onInput={(e) => patchCommandPayload(idx, 'origin_name', e.currentTarget.value)}
              />
              {renderConflictControl(idx, 'origin_name', p(), conflicts())}
            </label>
          </Show>

          <Show when={showField('destination_name')}>
            <label class="cs-field">
              <span class="cs-field-label">Destination / Drop-off</span>
              <input
                class="input"
                type="text"
                value={String(p().destination_name ?? '')}
                disabled={Boolean(conflicts()?.destination_name && !('destination_name' in p()))}
                onInput={(e) =>
                  patchCommandPayload(idx, 'destination_name', e.currentTarget.value)
                }
              />
              {renderConflictControl(idx, 'destination_name', p(), conflicts())}
            </label>
          </Show>

          <Show when={showField('departure_date')}>
            <label class="cs-field">
              <span class="cs-field-label">Departure / Pickup Date</span>
              <input
                class="input"
                type="date"
                value={String(p().departure_date ?? '')}
                disabled={Boolean(conflicts()?.departure_date && !('departure_date' in p()))}
                onInput={(e) =>
                  patchCommandPayload(idx, 'departure_date', e.currentTarget.value || null)
                }
              />
              {renderConflictControl(idx, 'departure_date', p(), conflicts())}
            </label>
          </Show>

          <Show when={showField('departure_time')}>
            <label class="cs-field">
              <span class="cs-field-label">
                Departure / Pickup Time
                <Show when={isUpdate() && !before().departure_time && p().departure_time}>
                  <span class="pill cs-badge-filled">Filled</span>
                </Show>
              </span>
              <input
                class="input"
                type="time"
                value={String(p().departure_time ?? '')}
                disabled={Boolean(conflicts()?.departure_time && !('departure_time' in p()))}
                onInput={(e) =>
                  patchCommandPayload(idx, 'departure_time', e.currentTarget.value || null)
                }
              />
              {renderConflictControl(idx, 'departure_time', p(), conflicts())}
            </label>
          </Show>

          <Show when={showField('arrival_date')}>
            <label class="cs-field">
              <span class="cs-field-label">Arrival / Drop-off Date</span>
              <input
                class="input"
                type="date"
                value={String(p().arrival_date ?? '')}
                disabled={Boolean(conflicts()?.arrival_date && !('arrival_date' in p()))}
                onInput={(e) =>
                  patchCommandPayload(idx, 'arrival_date', e.currentTarget.value || null)
                }
              />
              {renderConflictControl(idx, 'arrival_date', p(), conflicts())}
            </label>
          </Show>

          <Show when={showField('arrival_time')}>
            <label class="cs-field">
              <span class="cs-field-label">
                Arrival / Drop-off Time
                <Show when={isUpdate() && !before().arrival_time && p().arrival_time}>
                  <span class="pill cs-badge-filled">Filled</span>
                </Show>
              </span>
              <input
                class="input"
                type="time"
                value={String(p().arrival_time ?? '')}
                disabled={Boolean(conflicts()?.arrival_time && !('arrival_time' in p()))}
                onInput={(e) =>
                  patchCommandPayload(idx, 'arrival_time', e.currentTarget.value || null)
                }
              />
              {renderConflictControl(idx, 'arrival_time', p(), conflicts())}
            </label>
          </Show>

          <Show when={showField('estimated_cost')}>
            <label class="cs-field">
              <span class="cs-field-label">
                Est. Cost ({String(p().currency ?? 'USD')})
                <Show when={isUpdate() && !before().estimated_cost && p().estimated_cost}>
                  <span class="pill cs-badge-filled">Filled</span>
                </Show>
              </span>
              <input
                class="input"
                type="number"
                step="0.01"
                min="0"
                value={
                  p().estimated_cost !== null && p().estimated_cost !== undefined
                    ? String(p().estimated_cost)
                    : ''
                }
                disabled={Boolean(conflicts()?.estimated_cost && !('estimated_cost' in p()))}
                onInput={(e) => {
                  const val = e.currentTarget.value.trim();
                  patchCommandPayload(idx, 'estimated_cost', val ? Number(val) : null);
                }}
              />
              {renderConflictControl(idx, 'estimated_cost', p(), conflicts())}
            </label>
          </Show>

          <Show when={showField('notes')}>
            <label class="cs-field cs-field-wide">
              <span class="cs-field-label">Operational Notes</span>
              <textarea
                class="input"
                rows={2}
                value={String(p().notes ?? '')}
                onInput={(e) => patchCommandPayload(idx, 'notes', e.currentTarget.value)}
              />
            </label>
          </Show>
        </div>
      </div>
    );
  };

  const renderDocumentEditor = (
    idx: number,
    getCmd: () => {
      type: 'tripDocument.update';
      payload: TripDocumentUpdateCommandPayload;
      summary: string;
    },
  ) => {
    const p = () => getCmd().payload;
    const linkCount = () =>
      (p().lodgings?.length ?? 0) + (p().transits?.length ?? 0) + (p().visits?.length ?? 0);
    return (
      <div class="cs-rich-editor">
        <div class="cs-rich-grid">
          <label class="cs-field cs-field-wide">
            <span class="cs-field-label">Document Title</span>
            <input
              class="input"
              type="text"
              value={p().title ?? ''}
              onInput={(e) => patchCommandPayload(idx, 'title', e.currentTarget.value)}
            />
          </label>
          <label class="cs-field">
            <span class="cs-field-label">Category</span>
            <select
              class="input"
              value={p().category ?? 'other'}
              onChange={(e) =>
                patchCommandPayload(idx, 'category', e.currentTarget.value as TripDocumentCategory)
              }
            >
              <For each={DOCUMENT_CATEGORIES}>
                {(c) => (
                  <option value={c} selected={c === (p().category ?? 'other')}>
                    {c.replace('_', ' ')}
                  </option>
                )}
              </For>
            </select>
          </label>
          <label class="cs-field">
            <span class="cs-field-label">Quick-Copy Confirmation #</span>
            <input
              class="input"
              type="text"
              value={p().confirmation_code ?? ''}
              onInput={(e) => patchCommandPayload(idx, 'confirmation_code', e.currentTarget.value)}
            />
          </label>
        </div>
        <p class="field-hint" style={{ 'margin-top': '0.5rem' }}>
          Links this uploaded file to {linkCount()} itinerary record{linkCount() === 1 ? '' : 's'}{' '}
          on Apply.
        </p>
      </div>
    );
  };

  return (
    <article class={props.inDrawer ? 'changeset-card-inner' : 'card changeset-card'}>
      <div class="changeset-header">
        <div class="changeset-title-block">
          <div class="changeset-title-row">
            <h2 class="card-title">{props.changeSet.title}</h2>
            <span class={`pill changeset-status-${props.changeSet.status}`}>
              {props.changeSet.status}
            </span>
            <span class="pill">{describeChangeSetSource(props.changeSet.source)}</span>
          </div>
          <div class="changeset-meta">
            <span>
              Proposed by {props.userName ? props.userName(props.changeSet.created_by) : 'You'}
              <Show when={props.changeSet.created}>
                {' '}
                <TimeAgoBadge date={props.changeSet.created} />
              </Show>
            </span>
          </div>
        </div>

        <div class="changeset-select-controls">
          <button type="button" class="btn btn-sm" onClick={toggleAll}>
            {selected().size < commands().length ? 'Select All' : 'Deselect All'}
          </button>
        </div>
      </div>

      <Show when={error()}>
        {(msg) => (
          <div class="error-banner" role="alert">
            <AlertTriangle size={15} aria-hidden="true" />
            <span>{msg()}</span>
          </div>
        )}
      </Show>

      <Show when={dryRun().bundleError}>
        {(err) => (
          <div class="error-banner" role="alert">
            <AlertTriangle size={15} aria-hidden="true" />
            <span>{err()}</span>
          </div>
        )}
      </Show>

      <div class="changeset-commands">
        <Index each={commands()}>
          {(cmd, idx) => {
            const isChecked = () => selected().has(idx);
            const cmdError = () => dryRun().commandErrors.get(idx) ?? null;
            const detailsOpen = () => expandedDetails().has(idx);
            const details = createMemo(() => formatCommandDetails(cmd(), props.catalog));
            const conflictCount = () => {
              const c = cmd();
              if (c.type === 'lodging.update' || c.type === 'transit.update') {
                return Object.keys(c.payload._meta?.conflicts ?? {}).length;
              }
              return 0;
            };
            const cmdType = () => cmd().type;

            return (
              <div
                class="changeset-command-row"
                classList={{
                  'is-deselected': !isChecked(),
                  'has-error': Boolean(cmdError()),
                }}
              >
                <div class="changeset-command-main">
                  <label class="checkbox-row">
                    <input
                      type="checkbox"
                      checked={isChecked()}
                      disabled={busy()}
                      onChange={() => toggleCommand(idx)}
                    />
                    <span class="pill cs-cmd-pill">
                      <Show when={cmdType() === 'lodging.create' || cmdType() === 'lodging.update'}>
                        <Hotel size={12} aria-hidden="true" />
                      </Show>
                      <Show when={cmdType() === 'transit.create' || cmdType() === 'transit.update'}>
                        <Plane size={12} aria-hidden="true" />
                      </Show>
                      <Show when={cmdType() === 'tripDocument.update'}>
                        <FileText size={12} aria-hidden="true" />
                      </Show>
                      {describeCommandType(cmdType())}
                    </span>
                    <span class="changeset-command-summary">{cmd().summary}</span>
                    <Show when={conflictCount() > 0}>
                      <span class="pill cs-badge-conflict">
                        {conflictCount()} conflict{conflictCount() === 1 ? '' : 's'}
                      </span>
                    </Show>
                  </label>

                  <button
                    type="button"
                    class="btn btn-sm"
                    aria-expanded={detailsOpen()}
                    onClick={() => toggleDetails(idx)}
                  >
                    <Show
                      when={detailsOpen()}
                      fallback={<ChevronRight size={14} aria-hidden="true" />}
                    >
                      <ChevronDown size={14} aria-hidden="true" />
                    </Show>
                    {isRichLogisticsCommand(cmd()) ? 'Edit / Diff' : 'Details'}
                  </button>
                </div>

                <Show when={cmdError()}>
                  {(msg) => (
                    <div class="changeset-command-error" role="alert">
                      <AlertTriangle size={13} aria-hidden="true" />
                      <span>{msg()}</span>
                    </div>
                  )}
                </Show>

                <Show when={detailsOpen()}>
                  {cmdType() === 'lodging.create' || cmdType() === 'lodging.update' ? (
                    renderLodgingEditor(
                      idx,
                      cmd as () =>
                        | {
                            type: 'lodging.create';
                            payload: LodgingCreateCommandPayload;
                            summary: string;
                          }
                        | {
                            type: 'lodging.update';
                            payload: LodgingUpdateCommandPayload;
                            summary: string;
                          },
                    )
                  ) : cmdType() === 'transit.create' || cmdType() === 'transit.update' ? (
                    renderTransitEditor(
                      idx,
                      cmd as () =>
                        | {
                            type: 'transit.create';
                            payload: TransitCreateCommandPayload;
                            summary: string;
                          }
                        | {
                            type: 'transit.update';
                            payload: TransitUpdateCommandPayload;
                            summary: string;
                          },
                    )
                  ) : cmdType() === 'tripDocument.update' ? (
                    renderDocumentEditor(
                      idx,
                      cmd as () => {
                        type: 'tripDocument.update';
                        payload: TripDocumentUpdateCommandPayload;
                        summary: string;
                      },
                    )
                  ) : (
                    <ul class="changeset-detail-list">
                      <For each={details()}>{(line) => <li>{line}</li>}</For>
                    </ul>
                  )}
                </Show>
              </div>
            );
          }}
        </Index>
      </div>

      <Show when={showDiscardConfirm()}>
        <div class="cs-discard-confirm" role="region" aria-label="Confirm discard">
          <p>
            Discard proposed change set <strong>"{props.changeSet.title}"</strong>? This cannot be
            undone.
          </p>
          <Show when={referencedDocIds().length > 0}>
            <label class="checkbox-row">
              <input
                type="checkbox"
                checked={deleteDocsOnDiscard()}
                onChange={(e) => setDeleteDocsOnDiscard(e.currentTarget.checked)}
              />
              <span>Also delete the unlinked uploaded document file</span>
            </label>
          </Show>
          <div class="form-actions">
            <button
              type="button"
              class="btn btn-sm"
              disabled={busy()}
              onClick={() => setShowDiscardConfirm(false)}
            >
              Cancel
            </button>
            <button
              type="button"
              class="btn btn-danger btn-sm"
              disabled={busy()}
              onClick={() => void handleConfirmDiscard()}
            >
              <Trash2 size={14} aria-hidden="true" />
              {busy() ? 'Discarding…' : 'Confirm Discard'}
            </button>
          </div>
        </div>
      </Show>

      <div class="changeset-actions">
        <button
          type="button"
          class="btn btn-primary"
          disabled={!props.isOnline || busy() || !dryRun().valid}
          onClick={() => void handleApply()}
        >
          <CheckCircle2 size={15} aria-hidden="true" />
          {busy()
            ? 'Applying…'
            : `Apply ${selected().size} Command${selected().size === 1 ? '' : 's'}`}
        </button>

        <Show when={!showDiscardConfirm()}>
          <button
            type="button"
            class="btn btn-danger"
            disabled={!props.isOnline || busy()}
            onClick={() => setShowDiscardConfirm(true)}
          >
            <Trash2 size={15} aria-hidden="true" />
            Discard
          </button>
        </Show>
      </div>
    </article>
  );
}
