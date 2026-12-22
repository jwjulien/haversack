import { Sparkles } from 'lucide-solid';
import { For, Show, createMemo, createSignal } from 'solid-js';
import {
  applySuggestionToAnswers,
  computeItinerarySuggestions,
  diffRegenerate,
  generateTripEntries,
  isSuggestionApplied,
  type AnswersMap,
  type Destination,
  type GenerationCatalog,
  type ItinerarySuggestion,
  type Lodging,
  type RegenerateDiff,
  type Transit,
  type TripClimateCache,
  type TripEntry,
  type Visit,
} from '@/engine';
import { applyRegenerateDiff, upsertTripListConfig, type TripRecord } from '@/lib/pb-trips';
import { OrderFormFields } from './OrderFormFields';
import { TripClimateCard } from './TripClimateCard';

export interface RegenerateTabProps {
  trip: TripRecord;
  entries: TripEntry[];
  catalog: GenerationCatalog;
  lodgings?: Lodging[];
  transits?: Transit[];
  visits?: Visit[];
  destinations?: Destination[];
  climate?: TripClimateCache | null;
  climateHasCoords?: boolean;
  climateLoading?: boolean;
  climateError?: string | null;
  isOnline?: boolean;
  onRefreshClimate?: () => void;
  onApplied: () => Promise<void>;
}

export function RegenerateTab(props: RegenerateTabProps) {
  const [answers, setAnswers] = createSignal<AnswersMap>({ ...props.trip.answers });

  const [previewDiff, setPreviewDiff] = createSignal<RegenerateDiff | null>(null);
  const [selectedAddIds, setSelectedAddIds] = createSignal<Set<string>>(new Set());
  const [selectedUpdateIds, setSelectedUpdateIds] = createSignal<Set<string>>(new Set());
  const [selectedRemoveIds, setSelectedRemoveIds] = createSignal<Set<string>>(new Set());

  const [error, setError] = createSignal<string | null>(null);
  const [busy, setBusy] = createSignal(false);

  const hasExistingEntries = () => props.entries.length > 0;

  const generation = createMemo(() =>
    generateTripEntries(
      {
        name: props.trip.name,
        start: props.trip.start,
        end: props.trip.end,
        members: props.trip.members,
        answers: answers(),
      },
      props.catalog,
    ),
  );

  const resolvedSetupName = createMemo(() => {
    const id = generation().setupId;
    if (!id) return 'Default Locations';
    return props.catalog.setups.find((s) => s.id === id)?.name ?? id;
  });

  const packCount = createMemo(
    () => generation().entries.filter((e) => e.kind === 'pack').length,
  );
  const taskCount = createMemo(
    () => generation().entries.filter((e) => e.kind === 'task').length,
  );

  const questionsByKey = createMemo(
    () => new Map(props.catalog.questions.map((q) => [q.key, q])),
  );

  const itinerarySuggestions = createMemo(() =>
    computeItinerarySuggestions(props.catalog.questions, {
      lodgings: props.lodgings ?? [],
      transits: props.transits ?? [],
      visits: props.visits ?? [],
      destinations: props.destinations ?? [],
      climate: props.climate ?? null,
    }),
  );

  const suggestionsByKey = createMemo(() => {
    const map = new Map<string, ItinerarySuggestion>();
    for (const s of itinerarySuggestions()) {
      map.set(s.questionKey, s);
    }
    return map;
  });

  const pendingSuggestions = createMemo(() =>
    itinerarySuggestions().filter((s) => {
      const q = questionsByKey().get(s.questionKey);
      return q ? !isSuggestionApplied(q, answers(), s) : false;
    }),
  );

  const handleApplySuggestion = (suggestion: ItinerarySuggestion) => {
    const q = questionsByKey().get(suggestion.questionKey);
    if (!q) return;
    setAnswers((prev) => applySuggestionToAnswers(q, prev, suggestion));
  };

  const handleApplyAllSuggestions = () => {
    setAnswers((prev) => {
      let next = prev;
      for (const s of pendingSuggestions()) {
        const q = questionsByKey().get(s.questionKey);
        if (q) {
          next = applySuggestionToAnswers(q, next, s);
        }
      }
      return next;
    });
  };

  const toggleSet = (setter: (fn: (prev: Set<string>) => Set<string>) => void, id: string) => {
    setter((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handlePreviewDiff = () => {
    setError(null);
    const diff = diffRegenerate(props.entries, generation().entries);
    setSelectedAddIds(new Set(diff.toAdd.map((e) => e.item)));
    setSelectedUpdateIds(new Set(diff.toUpdate.map((u) => u.existing.id)));
    setSelectedRemoveIds(new Set(diff.toRemove.map((e) => e.id)));
    setPreviewDiff(diff);
  };

  const handleFirstGenerate = async () => {
    setError(null);
    setBusy(true);
    try {
      const gen = generation();
      await upsertTripListConfig(props.trip.id, {
        answers: gen.activeAnswers,
        setup: gen.setupId,
      });
      const diff = diffRegenerate(props.entries, gen.entries);
      await applyRegenerateDiff(props.trip.id, diff);
      await props.onApplied();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate lists.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveAnswersOnly = async () => {
    setError(null);
    setBusy(true);
    try {
      await upsertTripListConfig(props.trip.id, {
        answers: generation().activeAnswers,
        setup: generation().setupId,
      });
      await props.onApplied();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save order form answers.');
    } finally {
      setBusy(false);
    }
  };

  const handleApplySelectedDiff = async () => {
    const diff = previewDiff();
    if (!diff) return;
    setError(null);
    setBusy(true);

    const filteredDiff: RegenerateDiff = {
      toAdd: diff.toAdd.filter((e) => selectedAddIds().has(e.item)),
      toUpdate: diff.toUpdate.filter((u) => selectedUpdateIds().has(u.existing.id)),
      toRemove: diff.toRemove.filter((e) => selectedRemoveIds().has(e.id)),
      preserved: diff.preserved,
    };

    try {
      await upsertTripListConfig(props.trip.id, {
        answers: generation().activeAnswers,
        setup: generation().setupId,
      });
      await applyRegenerateDiff(props.trip.id, filteredDiff);
      setPreviewDiff(null);
      await props.onApplied();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to apply reconciled changes.');
    } finally {
      setBusy(false);
    }
  };

  const selectedMutationCount = () =>
    selectedAddIds().size + selectedUpdateIds().size + selectedRemoveIds().size;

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
        <div class="toolbar">
          <div>
            <h3 class="card-title" style={{ margin: 0 }}>
              Order Form
            </h3>
            <p class="list-row-sub" style={{ margin: '4px 0 0' }}>
              Generates and reconciles both Packing and Punch lists. Dates and trip members come
              from <strong>Edit</strong> in the trip header above.
            </p>
          </div>
          <div class="chip-list">
            <span class="pill pill-warm">Setup: {resolvedSetupName()}</span>
            <span class="pill">{packCount()} pack items</span>
            <span class="pill">{taskCount()} tasks</span>
          </div>
        </div>

        <Show when={pendingSuggestions().length > 0}>
          <div class="suggestion-banner">
            <div class="suggestion-banner-text">
              <Sparkles size={15} aria-hidden="true" />
              <span>
                <strong>
                  {pendingSuggestions().length} itinerary suggestion
                  {pendingSuggestions().length === 1 ? '' : 's'}
                </strong>{' '}
                detected from your Lodging, Visits, Transit, and Historical Climate.
              </span>
            </div>
            <button
              type="button"
              class="btn btn-sm btn-primary"
              onClick={handleApplyAllSuggestions}
            >
              Apply All Suggestions
            </button>
          </div>
        </Show>

        <Show when={props.climate || props.climateLoading}>
          <div style={{ 'margin-bottom': '14px' }}>
            <TripClimateCard
              climate={props.climate ?? null}
              hasCoordinates={Boolean(props.climateHasCoords)}
              isDated={Boolean(props.trip.start)}
              loading={Boolean(props.climateLoading)}
              error={props.climateError ?? null}
              isOnline={props.isOnline !== false}
              compact
              onRefresh={() => props.onRefreshClimate?.()}
            />
          </div>
        </Show>

        <div class="editor-section">
          <div class="section-label">Order Form Answers</div>
          <OrderFormFields
            questions={props.catalog.questions}
            visibleKeys={generation().visibleQuestionKeys}
            answers={answers()}
            suggestionsByKey={suggestionsByKey()}
            onApplySuggestion={handleApplySuggestion}
            onChange={setAnswers}
          />
        </div>

        <div class="editor-actions">
          <button
            type="button"
            class="btn btn-sm"
            disabled={busy()}
            onClick={() => void handleSaveAnswersOnly()}
          >
            Save Answers Only
          </button>
          <Show
            when={hasExistingEntries()}
            fallback={
              <button
                type="button"
                class="btn btn-primary btn-sm"
                disabled={busy() || generation().entries.length === 0}
                onClick={() => void handleFirstGenerate()}
              >
                {busy()
                  ? 'Generating…'
                  : `Generate Lists (${generation().entries.length})`}
              </button>
            }
          >
            <button
              type="button"
              class="btn btn-primary btn-sm"
              disabled={busy()}
              onClick={handlePreviewDiff}
            >
              Preview &amp; Reconcile Diff
            </button>
          </Show>
        </div>
      </div>

      <Show when={previewDiff()}>
        {(diff) => (
          <div class="card editor-card">
            <h3 class="card-title">Reconcile Generated Lists</h3>
            <p class="card-body">
              Done, skipped, and late-added entries are always preserved. Uncheck any individual
              addition, update, or removal you want to skip before applying.
            </p>

            <div class="chip-list">
              <span class="pill">
                +{selectedAddIds().size} / {diff().toAdd.length} to add
              </span>
              <span class="pill pill-warm">
                {selectedUpdateIds().size} / {diff().toUpdate.length} to update
              </span>
              <span class="pill">
                -{selectedRemoveIds().size} / {diff().toRemove.length} to remove
              </span>
              <span class="pill">{diff().preserved.length} preserved</span>
            </div>

            <Show when={diff().toAdd.length > 0}>
              <div class="editor-section">
                <div class="section-label">To Add ({diff().toAdd.length})</div>
                <div class="list-stack">
                  <For each={diff().toAdd}>
                    {(e) => (
                      <label class="list-row selectable-row">
                        <span class="checkbox-row">
                          <input
                            type="checkbox"
                            checked={selectedAddIds().has(e.item)}
                            onChange={() => toggleSet(setSelectedAddIds, e.item)}
                          />
                          <span>
                            <strong>{e.name}</strong>
                            {e.qty > 1 ? ` (×${e.qty})` : ''}
                            {e.location_path.length > 0
                              ? ` · ${e.location_path.join(' › ')}`
                              : ''}
                          </span>
                        </span>
                        <span class="pill">{e.kind}</span>
                      </label>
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
                      <label class="list-row selectable-row">
                        <span class="checkbox-row">
                          <input
                            type="checkbox"
                            checked={selectedUpdateIds().has(u.existing.id)}
                            onChange={() => toggleSet(setSelectedUpdateIds, u.existing.id)}
                          />
                          <span>
                            <strong>{u.next.name}</strong> · changed: {u.changedFields.join(', ')}
                          </span>
                        </span>
                      </label>
                    )}
                  </For>
                </div>
              </div>
            </Show>

            <Show when={diff().toRemove.length > 0}>
              <div class="editor-section">
                <div class="section-label">To Remove ({diff().toRemove.length})</div>
                <div class="list-stack">
                  <For each={diff().toRemove}>
                    {(e) => (
                      <label class="list-row selectable-row">
                        <span class="checkbox-row">
                          <input
                            type="checkbox"
                            checked={selectedRemoveIds().has(e.id)}
                            onChange={() => toggleSet(setSelectedRemoveIds, e.id)}
                          />
                          <span>{e.name}</span>
                        </span>
                        <span class="pill">pending</span>
                      </label>
                    )}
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
                onClick={() => void handleApplySelectedDiff()}
              >
                {busy()
                  ? 'Applying…'
                  : `Apply Selected Changes (${selectedMutationCount()})`}
              </button>
            </div>
          </div>
        )}
      </Show>
    </div>
  );
}
