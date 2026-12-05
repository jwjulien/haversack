import { For, Show, createMemo, createSignal } from 'solid-js';
import {
  diffRegenerate,
  generateTripEntries,
  type AnswersMap,
  type GenerationCatalog,
  type RegenerateDiff,
  type TripEntry,
  type TripStatus,
} from '@/engine';
import type { HouseholdUser } from '@/lib/pb-catalog';
import { applyRegenerateDiff, updateTrip, type TripRecord } from '@/lib/pb-trips';
import { currentUser } from '@/lib/pocketbase';
import { OrderFormFields } from './OrderFormFields';

export interface RegenerateTabProps {
  trip: TripRecord;
  entries: TripEntry[];
  catalog: GenerationCatalog;
  users: HouseholdUser[];
  onApplied: () => Promise<void>;
}

export function RegenerateTab(props: RegenerateTabProps) {
  const [name, setName] = createSignal(props.trip.name);
  const [status, setStatus] = createSignal<TripStatus>(props.trip.status);
  const [start, setStart] = createSignal(props.trip.start ?? '');
  const [end, setEnd] = createSignal(props.trip.end ?? '');
  const [members, setMembers] = createSignal<string[]>([...props.trip.members]);
  const [answers, setAnswers] = createSignal<AnswersMap>({ ...props.trip.answers });
  const [notes, setNotes] = createSignal(props.trip.notes);

  const [previewDiff, setPreviewDiff] = createSignal<RegenerateDiff | null>(null);
  const [error, setError] = createSignal<string | null>(null);
  const [busy, setBusy] = createSignal(false);

  const generation = createMemo(() =>
    generateTripEntries(
      {
        name: name() || props.trip.name,
        start: start() || null,
        end: end() || null,
        members: members(),
        answers: answers(),
      },
      props.catalog,
    ),
  );

  const toggleMember = (userId: string) => {
    const me = currentUser()?.id;
    setMembers((prev) => {
      if (prev.includes(userId)) {
        if (userId === me) return prev;
        return prev.filter((id) => id !== userId);
      }
      return [...prev, userId];
    });
  };

  const handlePreviewDiff = () => {
    setError(null);
    if (start() && end() && end() < start()) {
      setError('Return date must be on or after departure date.');
      return;
    }
    const diff = diffRegenerate(props.entries, generation().entries);
    setPreviewDiff(diff);
  };

  const handleSaveDetailsOnly = async () => {
    setError(null);
    if (start() && end() && end() < start()) {
      setError('Return date must be on or after departure date.');
      return;
    }
    setBusy(true);
    try {
      await updateTrip(props.trip.id, {
        name: name().trim() || props.trip.name,
        status: status(),
        start: start() || null,
        end: end() || null,
        members: members(),
        answers: generation().activeAnswers,
        setup: generation().setupId,
        notes: notes(),
      });
      await props.onApplied();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save trip details.');
    } finally {
      setBusy(false);
    }
  };

  const handleApplyDiff = async () => {
    const diff = previewDiff();
    if (!diff) return;
    setError(null);
    setBusy(true);
    try {
      await updateTrip(props.trip.id, {
        name: name().trim() || props.trip.name,
        status: status(),
        start: start() || null,
        end: end() || null,
        members: members(),
        answers: generation().activeAnswers,
        setup: generation().setupId,
        notes: notes(),
      });
      await applyRegenerateDiff(props.trip.id, diff);
      setPreviewDiff(null);
      await props.onApplied();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to apply regenerate diff.');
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

      <div class="card editor-card">
        <h3 class="card-title">Trip Details &amp; Order Form</h3>
        <div class="editor-grid">
          <div class="field">
            <label for="edit-trip-name">Trip Name</label>
            <input
              id="edit-trip-name"
              type="text"
              value={name()}
              onInput={(e) => setName(e.currentTarget.value)}
            />
          </div>
          <div class="field">
            <label for="edit-trip-status">Status</label>
            <select
              id="edit-trip-status"
              class="select-input"
              value={status()}
              onChange={(e) => setStatus(e.currentTarget.value as TripStatus)}
            >
              <option value="idea">Idea</option>
              <option value="planning">Planning</option>
              <option value="active">Active</option>
              <option value="done">Done</option>
            </select>
          </div>
          <div class="field">
            <label for="edit-trip-start">Departure</label>
            <input
              id="edit-trip-start"
              type="date"
              value={start()}
              onInput={(e) => setStart(e.currentTarget.value)}
            />
          </div>
          <div class="field">
            <label for="edit-trip-end">Return</label>
            <input
              id="edit-trip-end"
              type="date"
              value={end()}
              onInput={(e) => setEnd(e.currentTarget.value)}
            />
          </div>
        </div>

        <div class="editor-section">
          <div class="section-label">Trip Members</div>
          <div class="chip-list">
            <For each={props.users}>
              {(u) => (
                <button
                  type="button"
                  class="chip"
                  classList={{ active: members().includes(u.id) }}
                  onClick={() => toggleMember(u.id)}
                >
                  {u.name}
                </button>
              )}
            </For>
          </div>
        </div>

        <div class="editor-section">
          <div class="section-label">Order Form Answers</div>
          <OrderFormFields
            questions={props.catalog.questions}
            visibleKeys={generation().visibleQuestionKeys}
            answers={answers()}
            onChange={setAnswers}
          />
        </div>

        <div class="editor-section">
          <div class="field">
            <label for="edit-trip-notes">Trip Notes (Markdown)</label>
            <textarea
              id="edit-trip-notes"
              class="textarea-input"
              rows={4}
              placeholder="Brainstorming, logistics, campsite notes, or post-trip recap…"
              value={notes()}
              onInput={(e) => setNotes(e.currentTarget.value)}
            />
          </div>
        </div>

        <div class="editor-actions">
          <button
            type="button"
            class="btn btn-sm"
            disabled={busy()}
            onClick={() => void handleSaveDetailsOnly()}
          >
            Save Details Only
          </button>
          <button
            type="button"
            class="btn btn-primary btn-sm"
            disabled={busy()}
            onClick={handlePreviewDiff}
          >
            Preview Regenerate Diff
          </button>
        </div>
      </div>

      <Show when={previewDiff()}>
        {(diff) => (
          <div class="card editor-card">
            <h3 class="card-title">Regenerate Diff Preview</h3>
            <p class="card-body">
              Done, skipped, and late-added entries are always preserved. Review the changes below
              before applying.
            </p>

            <div class="chip-list">
              <span class="pill">+{diff().toAdd.length} to add</span>
              <span class="pill pill-warm">{diff().toUpdate.length} to update</span>
              <span class="pill">-{diff().toRemove.length} to remove</span>
              <span class="pill">{diff().preserved.length} preserved</span>
            </div>

            <Show when={diff().toAdd.length > 0}>
              <div class="editor-section">
                <div class="section-label">To Add ({diff().toAdd.length})</div>
                <div class="chip-list">
                  <For each={diff().toAdd}>
                    {(e) => (
                      <span class="pill">
                        + {e.name}
                        {e.qty > 1 ? ` (×${e.qty})` : ''}
                      </span>
                    )}
                  </For>
                </div>
              </div>
            </Show>

            <Show when={diff().toUpdate.length > 0}>
              <div class="editor-section">
                <div class="section-label">To Update ({diff().toUpdate.length})</div>
                <div class="list-stack">
                  <For each={diff().toUpdate}>
                    {(u) => (
                      <div class="list-row">
                        <div class="list-row-main">
                          <div class="list-row-title">{u.next.name}</div>
                          <div class="list-row-sub">
                            Changed: {u.changedFields.join(', ')}
                          </div>
                        </div>
                      </div>
                    )}
                  </For>
                </div>
              </div>
            </Show>

            <Show when={diff().toRemove.length > 0}>
              <div class="editor-section">
                <div class="section-label">To Remove ({diff().toRemove.length})</div>
                <div class="chip-list">
                  <For each={diff().toRemove}>
                    {(e) => <span class="pill">- {e.name}</span>}
                  </For>
                </div>
              </div>
            </Show>

            <Show when={diff().preserved.length > 0}>
              <div class="editor-section">
                <div class="section-label">Preserved ({diff().preserved.length})</div>
                <div class="chip-list">
                  <For each={diff().preserved}>
                    {(p) => (
                      <span class="pill pill-warm">
                        {p.existing.name} ({p.reason}
                        {p.expectedQty ? ` · expected qty now ${p.expectedQty}` : ''})
                      </span>
                    )}
                  </For>
                </div>
              </div>
            </Show>

            <div class="editor-actions">
              <button
                type="button"
                class="btn btn-sm"
                disabled={busy()}
                onClick={() => setPreviewDiff(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                class="btn btn-primary btn-sm"
                disabled={busy()}
                onClick={() => void handleApplyDiff()}
              >
                {busy() ? 'Applying…' : 'Apply Changes'}
              </button>
            </div>
          </div>
        )}
      </Show>
    </div>
  );
}
