import { CheckCircle2 } from 'lucide-solid';
import { For, Show, createEffect, createMemo, createSignal } from 'solid-js';
import {
  applyChangeSet,
  buildPostTripReviewCommands,
  type ChangeSet,
  type LateItemDecision,
  type SkippedItemDecision,
} from '@/commands';
import { ConditionBuilder } from '@/components/rules/ConditionBuilder';
import type { Condition, GenerationCatalog, TripEntry } from '@/engine';
import { pbCatalogGateway } from '@/lib/pb-catalog';
import { createChangeSetRecord } from '@/lib/pb-change-sets';
import { updateTrip, type TripRecord } from '@/lib/pb-trips';
import { currentUser } from '@/lib/pocketbase';

export interface ReviewTabProps {
  trip: TripRecord;
  entries: TripEntry[];
  catalog: GenerationCatalog;
  onCompleted: () => Promise<void>;
}

export function ReviewTab(props: ReviewTabProps) {
  const [lateDecisions, setLateDecisions] = createSignal<Record<string, LateItemDecision>>({});
  const [skippedDecisions, setSkippedDecisions] = createSignal<
    Record<string, SkippedItemDecision>
  >({});
  const [selectedCmdIndices, setSelectedCmdIndices] = createSignal<Set<number>>(new Set());
  const [recapNote, setRecapNote] = createSignal('');
  const [statusMessage, setStatusMessage] = createSignal<string | null>(null);
  const [error, setError] = createSignal<string | null>(null);
  const [busy, setBusy] = createSignal(false);

  const lateEntries = createMemo(() => props.entries.filter((e) => e.added_late));
  const skippedEntries = createMemo(() => props.entries.filter((e) => e.state === 'skipped'));

  const modulesContainingItem = (itemId: string | null) => {
    if (!itemId) return [];
    return props.catalog.modules.filter((m) => m.items.includes(itemId));
  };

  const setLateDecision = (entryId: string, decision: LateItemDecision) => {
    setLateDecisions((prev) => ({ ...prev, [entryId]: decision }));
  };

  const setSkippedDecision = (entryId: string, decision: SkippedItemDecision) => {
    setSkippedDecisions((prev) => ({ ...prev, [entryId]: decision }));
  };

  const proposedCommands = createMemo(() =>
    buildPostTripReviewCommands(
      props.entries,
      lateDecisions(),
      skippedDecisions(),
      props.catalog,
    ),
  );

  // Keep all commands selected by default whenever the proposed list changes.
  createEffect(() => {
    const count = proposedCommands().length;
    setSelectedCmdIndices(new Set(Array.from({ length: count }, (_, i) => i)));
  });

  const toggleCommandIndex = (idx: number) => {
    setSelectedCmdIndices((prev) => {
      const next = new Set(prev);
      if (next.has(idx)) next.delete(idx);
      else next.add(idx);
      return next;
    });
  };

  const runApply = async (markTripDone: boolean) => {
    setError(null);
    setStatusMessage(null);
    setBusy(true);

    try {
      const commands = proposedCommands();
      const selected = selectedCmdIndices();
      const changeSet: ChangeSet = {
        title: `Post-Trip Review: ${props.trip.name}`,
        source: 'post_trip_review',
        commands,
        status: 'proposed',
        created_by: currentUser()?.id ?? null,
      };

      const applied =
        commands.length > 0 && selected.size > 0
          ? await applyChangeSet(changeSet, props.catalog, pbCatalogGateway, selected)
          : [];

      // Best-effort audit record in `change_sets` collection
      if (applied.length > 0) {
        void createChangeSetRecord({
          title: changeSet.title,
          source: 'post_trip_review',
          commands: applied,
          status: 'applied',
        }).catch(() => {
          // Ignore if change_sets migration hasn't been applied to the container yet
        });
      }

      const trimmedRecap = recapNote().trim();
      const tripPatch: Partial<Pick<TripRecord, 'status' | 'notes'>> = {};
      if (markTripDone && props.trip.status !== 'done') {
        tripPatch.status = 'done';
      }
      if (trimmedRecap) {
        const existingNotes = props.trip.notes.trim();
        tripPatch.notes = existingNotes
          ? `${existingNotes}\n\n## Post-Trip Review\n${trimmedRecap}`
          : `## Post-Trip Review\n${trimmedRecap}`;
      }

      if (Object.keys(tripPatch).length > 0) {
        await updateTrip(props.trip.id, tripPatch);
      }

      setLateDecisions({});
      setSkippedDecisions({});
      setRecapNote('');
      setStatusMessage(
        applied.length > 0
          ? `Applied ${applied.length} template update(s)${markTripDone ? ' and marked trip done' : ''}.`
          : markTripDone
            ? 'Trip marked done.'
            : 'Saved review notes.',
      );
      await props.onCompleted();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to apply post-trip review.');
    } finally {
      setBusy(false);
    }
  };

  const runSaveProposal = async () => {
    const selected = selectedCmdIndices();
    const chosen = proposedCommands().filter((_, idx) => selected.has(idx));
    if (chosen.length === 0) return;

    setError(null);
    setStatusMessage(null);
    setBusy(true);
    try {
      await createChangeSetRecord({
        title: `Post-Trip Review: ${props.trip.name}`,
        source: 'post_trip_review',
        commands: chosen,
        status: 'proposed',
      });
      setLateDecisions({});
      setSkippedDecisions({});
      setStatusMessage(
        `Saved ${chosen.length} command${chosen.length === 1 ? '' : 's'} as a pending Change Set for review under Changes.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save proposed change set.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div class="tab-panel">
      <Show when={error()}>
        {(msg) => (
          <div class="form-error" role="alert">
            {msg()}
          </div>
        )}
      </Show>

      <Show when={statusMessage()}>
        {(msg) => (
          <div class="card" style={{ 'border-color': 'var(--accent-primary)' }} role="status">
            <span class="checkbox-row">
              <CheckCircle2 size={18} style={{ color: 'var(--accent-primary)' }} />
              <span>{msg()}</span>
            </span>
          </div>
        )}
      </Show>

      <div class="card editor-card">
        <h3 class="card-title">Added Late / Forgotten ({lateEntries().length})</h3>
        <Show
          when={lateEntries().length > 0}
          fallback={
            <p class="card-body">
              No late additions recorded on this trip—nothing was forgotten!
            </p>
          }
        >
          <div class="list-stack">
            <For each={lateEntries()}>
              {(entry) => {
                const decision = () => lateDecisions()[entry.id] ?? { action: 'ignore' as const };
                return (
                  <div class="review-row">
                    <div class="list-row-main">
                      <div class="list-row-title-line">
                        <span class="list-row-title">{entry.name}</span>
                        <span class="pill">{entry.kind}</span>
                        <Show when={!entry.item}>
                          <span class="pill pill-warm">New catalog item</span>
                        </Show>
                        <Show when={entry.qty > 1}>
                          <span class="pill">×{entry.qty}</span>
                        </Show>
                      </div>
                      <Show when={entry.location_path.length > 0}>
                        <div class="list-row-sub">{entry.location_path.join(' › ')}</div>
                      </Show>
                    </div>

                    <div class="review-controls">
                      <select
                        class="select-input compact-select"
                        aria-label={`Review action for ${entry.name}`}
                        value={decision().action}
                        onChange={(e) => {
                          const action = e.currentTarget.value;
                          if (action === 'add_to_module') {
                            setLateDecision(entry.id, {
                              action: 'add_to_module',
                              moduleId: props.catalog.modules[0]?.id ?? '',
                            });
                          } else if (action === 'add_via_rule') {
                            setLateDecision(entry.id, {
                              action: 'add_via_rule',
                              when: null,
                              ruleName: `Include ${entry.name}`,
                            });
                          } else {
                            setLateDecision(entry.id, { action: 'ignore' });
                          }
                        }}
                      >
                        <option value="ignore">One-off (Ignore)</option>
                        <Show when={props.catalog.modules.length > 0}>
                          <option value="add_to_module">Add to module…</option>
                        </Show>
                        <option value="add_via_rule">Add via rule…</option>
                      </select>

                      <Show when={decision().action === 'add_to_module'}>
                        <select
                          class="select-input compact-select"
                          value={
                            decision().action === 'add_to_module'
                              ? (decision() as { moduleId: string }).moduleId
                              : ''
                          }
                          onChange={(e) =>
                            setLateDecision(entry.id, {
                              action: 'add_to_module',
                              moduleId: e.currentTarget.value,
                            })
                          }
                        >
                          <For each={props.catalog.modules}>
                            {(m) => <option value={m.id}>{m.name}</option>}
                          </For>
                        </select>
                      </Show>
                    </div>

                    <Show when={decision().action === 'add_via_rule'}>
                      <div style={{ width: '100%', 'margin-top': '8px' }}>
                        <ConditionBuilder
                          value={
                            decision().action === 'add_via_rule'
                              ? (decision() as { when: Condition | null }).when
                              : null
                          }
                          questions={props.catalog.questions}
                          onChange={(nextWhen) =>
                            setLateDecision(entry.id, {
                              action: 'add_via_rule',
                              when: nextWhen,
                              ruleName: `Include ${entry.name}`,
                            })
                          }
                        />
                      </div>
                    </Show>
                  </div>
                );
              }}
            </For>
          </div>
        </Show>
      </div>

      <div class="card editor-card">
        <h3 class="card-title">Skipped Items ({skippedEntries().length})</h3>
        <Show
          when={skippedEntries().length > 0}
          fallback={<p class="card-body">No items were skipped on this trip.</p>}
        >
          <div class="list-stack">
            <For each={skippedEntries()}>
              {(entry) => {
                const containingModules = () => modulesContainingItem(entry.item);
                const decision = () => skippedDecisions()[entry.id] ?? { action: 'keep' as const };
                return (
                  <div class="review-row">
                    <div class="list-row-main">
                      <div class="list-row-title-line">
                        <span class="list-row-title">{entry.name}</span>
                        <Show when={entry.skip_reason}>
                          <span class="pill">Reason: {entry.skip_reason}</span>
                        </Show>
                      </div>
                      <div class="list-row-sub">
                        Sources: {entry.sources.join(', ') || '—'}
                      </div>
                    </div>

                    <div class="review-controls">
                      <select
                        class="select-input compact-select"
                        aria-label={`Review action for skipped ${entry.name}`}
                        value={decision().action}
                        onChange={(e) => {
                          const action = e.currentTarget.value;
                          if (action === 'remove_from_module' && containingModules().length > 0) {
                            setSkippedDecision(entry.id, {
                              action: 'remove_from_module',
                              moduleId: containingModules()[0].id,
                            });
                          } else {
                            setSkippedDecision(entry.id, { action: 'keep' });
                          }
                        }}
                      >
                        <option value="keep">Keep as-is</option>
                        <Show when={containingModules().length > 0}>
                          <option value="remove_from_module">Remove from module…</option>
                        </Show>
                      </select>

                      <Show when={decision().action === 'remove_from_module'}>
                        <select
                          class="select-input compact-select"
                          value={
                            decision().action === 'remove_from_module'
                              ? (decision() as { moduleId: string }).moduleId
                              : ''
                          }
                          onChange={(e) =>
                            setSkippedDecision(entry.id, {
                              action: 'remove_from_module',
                              moduleId: e.currentTarget.value,
                            })
                          }
                        >
                          <For each={containingModules()}>
                            {(m) => <option value={m.id}>{m.name}</option>}
                          </For>
                        </select>
                      </Show>
                    </div>
                  </div>
                );
              }}
            </For>
          </div>
        </Show>
      </div>

      <div class="card editor-card">
        <h3 class="card-title">
          Proposed Change Set ({selectedCmdIndices().size} / {proposedCommands().length} command
          {proposedCommands().length === 1 ? '' : 's'})
        </h3>
        <p class="card-body">
          Applying these template updates affects future trips only—this trip&apos;s historical
          snapshot is never modified.
        </p>

        <Show when={proposedCommands().length > 0}>
          <div class="list-stack">
            <For each={proposedCommands()}>
              {(cmd, idx) => (
                <label class="list-row selectable-row">
                  <span class="checkbox-row">
                    <input
                      type="checkbox"
                      checked={selectedCmdIndices().has(idx())}
                      onChange={() => toggleCommandIndex(idx())}
                    />
                    <span>{cmd.summary}</span>
                  </span>
                  <span class="pill">{cmd.type}</span>
                </label>
              )}
            </For>
          </div>
        </Show>

        <div class="field">
          <label for="review-recap">Post-Trip Summary Note (optional)</label>
          <textarea
            id="review-recap"
            class="textarea-input"
            rows={3}
            placeholder="Quick lessons learned or recap to append to trip notes…"
            value={recapNote()}
            onInput={(e) => setRecapNote(e.currentTarget.value)}
          />
        </div>

        <div class="editor-actions">
          <Show when={selectedCmdIndices().size > 0}>
            <button
              type="button"
              class="btn btn-sm"
              disabled={busy()}
              onClick={() => void runSaveProposal()}
            >
              Save as Pending Proposal
            </button>
            <button
              type="button"
              class="btn btn-sm"
              disabled={busy()}
              onClick={() => void runApply(false)}
            >
              Apply Change Set Only
            </button>
          </Show>
          <button
            type="button"
            class="btn btn-primary btn-sm"
            disabled={busy()}
            onClick={() => void runApply(true)}
          >
            {busy()
              ? 'Applying…'
              : selectedCmdIndices().size > 0
                ? 'Apply & Mark Trip Done'
                : 'Mark Trip Done'}
          </button>
        </div>
      </div>
    </div>
  );
}
