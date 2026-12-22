import { Pencil, Plus, Sparkles, Trash2 } from 'lucide-solid';
import { For, Index, Show, createMemo, createSignal } from 'solid-js';
import type { CatalogCommand } from '@/commands';
import {
  formatConditionSummary,
  formatSuggestionRuleSummary,
  type AttributeMatchOp,
  type AttributeSuggestionScope,
  type ClimateCompareOp,
  type ClimateMetric,
  type Condition,
  type LodgingKind,
  type Question,
  type QuestionOption,
  type QuestionSuggestionRule,
  type QuestionType,
  type TransitMode,
} from '@/engine';
import { focusField } from '@/lib/focus';
import {
  createFormDirtyTracker,
  guardNavigation,
  registerUnsavedForm,
} from '@/lib/unsaved-guard';
import { ConditionBuilder } from './ConditionBuilder';

export interface QuestionsTabProps {
  questions: Question[];
  suggestedAttributeKeys?: string[];
  suggestAttributeValuesForKey?: (key: string) => string[];
  onCommand: (cmd: CatalogCommand) => Promise<void>;
}

const LODGING_KIND_OPTIONS: Array<{ value: LodgingKind; label: string }> = [
  { value: 'hotel', label: 'Hotel / Motel' },
  { value: 'campground', label: 'Campground' },
  { value: 'rental', label: 'Vacation Rental' },
  { value: 'resort', label: 'Resort' },
  { value: 'hostel', label: 'Hostel' },
  { value: 'friends_family', label: 'Friends / Family' },
  { value: 'other', label: 'Other' },
];

const TRANSIT_MODE_OPTIONS: Array<{ value: TransitMode; label: string }> = [
  { value: 'flight', label: 'Flight' },
  { value: 'drive', label: 'Drive' },
  { value: 'rental_car', label: 'Rental Car' },
  { value: 'ferry', label: 'Ferry' },
  { value: 'train', label: 'Train' },
  { value: 'bus', label: 'Bus' },
  { value: 'shuttle', label: 'Shuttle / Rideshare' },
  { value: 'parking', label: 'Parking' },
  { value: 'other', label: 'Other' },
];

function parseOptionsText(raw: string): QuestionOption[] {
  return raw
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const idx = line.indexOf(':');
      if (idx > 0) {
        return { value: line.slice(0, idx).trim(), label: line.slice(idx + 1).trim() };
      }
      const slug = line
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_|_$/g, '');
      return { value: slug || line, label: line };
    });
}

function formatOptionsText(options?: QuestionOption[]): string {
  return (options ?? []).map((o) => `${o.value}: ${o.label}`).join('\n');
}

export function QuestionsTab(props: QuestionsTabProps) {
  const [showForm, setShowForm] = createSignal(false);
  const [editingId, setEditingId] = createSignal<string | null>(null);
  const [key, setKey] = createSignal('');
  const [label, setLabel] = createSignal('');
  const [type, setType] = createSignal<QuestionType>('single');
  const [optionsText, setOptionsText] = createSignal('');
  const [order, setOrder] = createSignal(10);
  const [showWhen, setShowWhen] = createSignal<Condition | null>(null);
  const [suggestRules, setSuggestRules] = createSignal<QuestionSuggestionRule[]>([]);
  const [error, setError] = createSignal<string | null>(null);
  const [busy, setBusy] = createSignal(false);
  let labelInput: HTMLInputElement | undefined;

  const parsedOptions = createMemo(() =>
    type() === 'single' || type() === 'multi' ? parseOptionsText(optionsText()) : [],
  );

  const defaultSuggestTarget = (): boolean | string => {
    if (type() === 'bool') return true;
    return parsedOptions()[0]?.value ?? '';
  };

  const addSuggestRule = () => {
    setSuggestRules((prev) => [
      ...prev,
      {
        source: 'attribute',
        scope: 'any',
        key: '',
        op: 'truthy',
        suggest: defaultSuggestTarget(),
      },
    ]);
  };

  const updateSuggestRule = (index: number, nextRule: QuestionSuggestionRule) => {
    setSuggestRules((prev) => prev.map((r, i) => (i === index ? nextRule : r)));
  };

  const removeSuggestRule = (index: number) => {
    setSuggestRules((prev) => prev.filter((_, i) => i !== index));
  };

  const dirty = createFormDirtyTracker(() => ({
    key: key(),
    label: label(),
    type: type(),
    optionsText: optionsText(),
    order: order(),
    showWhen: showWhen(),
    suggestRules: suggestRules(),
  }));

  const closeForm = () => {
    setShowForm(false);
    setEditingId(null);
    dirty.clearBaseline();
  };

  const openCreate = () => {
    guardNavigation(() => {
      setEditingId(null);
      setKey('');
      setLabel('');
      setType('single');
      setOptionsText('');
      setOrder((props.questions.length + 1) * 10);
      setShowWhen(null);
      setSuggestRules([]);
      setError(null);
      setShowForm(true);
      dirty.captureBaseline();
      focusField(labelInput);
    });
  };

  const openEdit = (q: Question) => {
    guardNavigation(() => {
      setEditingId(q.id);
      setKey(q.key);
      setLabel(q.label);
      setType(q.type);
      setOptionsText(formatOptionsText(q.options));
      setOrder(q.order);
      setShowWhen(q.show_when);
      setSuggestRules(q.suggest_from ? q.suggest_from.map((r) => ({ ...r })) : []);
      setError(null);
      setShowForm(true);
      dirty.captureBaseline();
      focusField(labelInput);
    });
  };

  const saveQuestion = async (): Promise<boolean> => {
    setError(null);
    if (!key().trim() || !label().trim()) {
      setError('Question key and label are required.');
      return false;
    }
    setBusy(true);

    const cleanedSuggestRules: QuestionSuggestionRule[] =
      type() === 'number'
        ? []
        : suggestRules().map((r) => {
            const suggest =
              type() === 'bool'
                ? typeof r.suggest === 'boolean'
                  ? r.suggest
                  : true
                : String(r.suggest ?? '');
            if (r.source === 'attribute') {
              return {
                source: 'attribute',
                scope: r.scope,
                key: r.key.trim(),
                op: r.op,
                ...(r.op === 'equals' || r.op === 'contains'
                  ? { match: (r.match ?? '').trim() }
                  : {}),
                suggest,
              };
            }
            if (r.source === 'lodging_kind') {
              return { source: 'lodging_kind', kind: r.kind, suggest };
            }
            if (r.source === 'transit_mode') {
              return { source: 'transit_mode', mode: r.mode, suggest };
            }
            return {
              source: 'climate',
              metric: r.metric,
              op: r.op,
              threshold: Number.isFinite(r.threshold) ? r.threshold : 50,
              suggest,
            };
          });

    const payload = {
      key: key().trim(),
      label: label().trim(),
      type: type(),
      options:
        type() === 'single' || type() === 'multi' ? parseOptionsText(optionsText()) : [],
      order: order(),
      show_when: showWhen(),
      suggest_from: cleanedSuggestRules.length > 0 ? cleanedSuggestRules : null,
    };

    try {
      const id = editingId();
      if (id) {
        await props.onCommand({
          type: 'question.update',
          payload: { id, ...payload },
          summary: `Update question "${payload.key}"`,
        });
      } else {
        await props.onCommand({
          type: 'question.create',
          payload,
          summary: `Create question "${payload.key}"`,
        });
      }
      closeForm();
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save question.');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const handleSubmit = async (e: SubmitEvent) => {
    e.preventDefault();
    await saveQuestion();
  };

  registerUnsavedForm({
    label: () => (editingId() ? 'Edit Question' : 'New Question'),
    isDirty: () => showForm() && dirty.isDirty(),
    save: saveQuestion,
    discard: closeForm,
  });

  const handleDelete = async (q: Question) => {
    setError(null);
    setBusy(true);
    try {
      await props.onCommand({
        type: 'question.delete',
        payload: { id: q.id },
        summary: `Delete question "${q.key}"`,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete question.');
    } finally {
      setBusy(false);
    }
  };

  const otherQuestions = () => props.questions.filter((q) => q.id !== editingId());

  const renderForm = (inline: boolean) => (
<form class={inline ? "inline-edit-form" : "card editor-card"} onSubmit={handleSubmit}>
          <h3 class="card-title">{editingId() ? 'Edit Question' : 'New Question'}</h3>
          <div class="editor-grid">
            <div class="field">
              <label for="q-label">Prompt Label</label>
              <input
                ref={(el) => {
                  labelInput = el;
                  focusField(el);
                }}
                id="q-label"
                type="text"
                required
                placeholder="e.g. Where are we staying?"
                value={label()}
                onInput={(e) => setLabel(e.currentTarget.value)}
              />
            </div>

            <div class="field">
              <label for="q-key">Key (machine name)</label>
              <input
                id="q-key"
                type="text"
                required
                placeholder="e.g. lodging, dog, camp_access"
                value={key()}
                onInput={(e) => setKey(e.currentTarget.value)}
              />
            </div>

            <div class="field">
              <label for="q-type">Type</label>
              <select
                id="q-type"
                class="select-input"
                value={type()}
                onChange={(e) => setType(e.currentTarget.value as QuestionType)}
              >
                <option value="single">Single Choice</option>
                <option value="multi">Multi Choice</option>
                <option value="bool">Yes / No (Boolean)</option>
                <option value="number">Number</option>
              </select>
            </div>

            <div class="field">
              <label for="q-order">Display Order</label>
              <input
                id="q-order"
                type="number"
                value={order()}
                onInput={(e) => setOrder(Number(e.currentTarget.value) || 0)}
              />
            </div>
          </div>

          <Show when={type() === 'single' || type() === 'multi'}>
            <div class="field">
              <label for="q-options">Options (one per line as value: Label)</label>
              <textarea
                id="q-options"
                class="textarea-input"
                rows={4}
                placeholder={'trailer: Travel Trailer\ntent: Tent Camping\nhotel: Hotel'}
                value={optionsText()}
                onInput={(e) => setOptionsText(e.currentTarget.value)}
              />
            </div>
          </Show>

          <div class="editor-section">
            <div class="section-label">Visibility Condition (show_when)</div>
            <ConditionBuilder
              value={showWhen()}
              questions={otherQuestions()}
              alwaysLabel="Always visible on order form"
              onChange={setShowWhen}
            />
          </div>

          <Show when={type() !== 'number'}>
            <div class="editor-section">
              <div class="toolbar">
                <div>
                  <div class="section-label" style={{ margin: 0 }}>
                    Itinerary Auto-Suggestions (optional)
                  </div>
                  <p class="list-row-sub" style={{ margin: '2px 0 0' }}>
                    Suggest an answer on the Trip Order Form from Lodging/Spot attributes, Lodging
                    kind, or Transit mode.
                  </p>
                </div>
                <button type="button" class="btn btn-sm" onClick={addSuggestRule}>
                  <Plus size={14} />
                  Add Suggestion
                </button>
              </div>

              <datalist id="question-suggest-attr-keys">
                <For each={props.suggestedAttributeKeys ?? []}>
                  {(k) => <option value={k} />}
                </For>
              </datalist>

              <Show when={suggestRules().length > 0}>
                <div class="condition-rows" style={{ 'margin-top': '8px' }}>
                  <Index each={suggestRules()}>
                    {(rule, idx) => {
                      const attrRule = () =>
                        rule().source === 'attribute'
                          ? (rule() as Extract<QuestionSuggestionRule, { source: 'attribute' }>)
                          : null;
                      return (
                        <div class="suggest-rule-row">
                          <select
                            class="select-input"
                            aria-label="Suggestion source"
                            value={rule().source}
                            onChange={(e) => {
                              const nextSource = e.currentTarget.value as QuestionSuggestionRule['source'];
                              if (nextSource === 'attribute') {
                                updateSuggestRule(idx, {
                                  source: 'attribute',
                                  scope: 'any',
                                  key: '',
                                  op: 'truthy',
                                  suggest: defaultSuggestTarget(),
                                });
                              } else if (nextSource === 'lodging_kind') {
                                updateSuggestRule(idx, {
                                  source: 'lodging_kind',
                                  kind: 'campground',
                                  suggest: defaultSuggestTarget(),
                                });
                              } else if (nextSource === 'transit_mode') {
                                updateSuggestRule(idx, {
                                  source: 'transit_mode',
                                  mode: 'flight',
                                  suggest: defaultSuggestTarget(),
                                });
                              } else {
                                updateSuggestRule(idx, {
                                  source: 'climate',
                                  metric: 'expected_low_f',
                                  op: 'lt',
                                  threshold: 50,
                                  suggest: defaultSuggestTarget(),
                                });
                              }
                            }}
                          >
                            <option value="attribute" selected={rule().source === 'attribute'}>
                              Place / Lodging Attribute
                            </option>
                            <option value="lodging_kind" selected={rule().source === 'lodging_kind'}>
                              Lodging Kind
                            </option>
                            <option value="transit_mode" selected={rule().source === 'transit_mode'}>
                              Transit Mode
                            </option>
                            <option value="climate" selected={rule().source === 'climate'}>
                              Historical Climate
                            </option>
                          </select>

                          <Show when={rule().source === 'attribute'}>
                            <select
                              class="select-input"
                              aria-label="Attribute scope"
                              value={attrRule()?.scope ?? 'any'}
                              onChange={(e) => {
                                const cur = attrRule();
                                if (!cur) return;
                                updateSuggestRule(idx, {
                                  ...cur,
                                  scope: e.currentTarget.value as AttributeSuggestionScope,
                                });
                              }}
                            >
                              <option value="any">Any Place or Lodging</option>
                              <option value="lodging">Lodging only</option>
                              <option value="visit">Planned Visits only</option>
                            </select>

                            <input
                              type="text"
                              class="text-input"
                              list="question-suggest-attr-keys"
                              placeholder="Attribute key (e.g. Laundry)"
                              value={attrRule()?.key ?? ''}
                              onInput={(e) => {
                                const cur = attrRule();
                                if (!cur) return;
                                updateSuggestRule(idx, {
                                  ...cur,
                                  key: e.currentTarget.value,
                                });
                              }}
                            />

                            <select
                              class="select-input"
                              aria-label="Attribute match operator"
                              value={attrRule()?.op ?? 'truthy'}
                              onChange={(e) => {
                                const cur = attrRule();
                                if (!cur) return;
                                updateSuggestRule(idx, {
                                  ...cur,
                                  op: e.currentTarget.value as AttributeMatchOp,
                                });
                              }}
                            >
                              <option value="truthy">is available / yes</option>
                              <option value="contains">contains</option>
                              <option value="equals">equals</option>
                            </select>

                            <Show when={attrRule()?.op === 'equals' || attrRule()?.op === 'contains'}>
                              <input
                                type="text"
                                class="text-input"
                                list={`question-suggest-val-${idx}`}
                                placeholder="Match text (e.g. kayak)"
                                value={attrRule()?.match ?? ''}
                                onInput={(e) => {
                                  const cur = attrRule();
                                  if (!cur) return;
                                  updateSuggestRule(idx, {
                                    ...cur,
                                    match: e.currentTarget.value,
                                  });
                                }}
                              />
                              <datalist id={`question-suggest-val-${idx}`}>
                                <For
                                  each={
                                    props.suggestAttributeValuesForKey?.(attrRule()?.key ?? '') ?? []
                                  }
                                >
                                  {(v) => <option value={v} />}
                                </For>
                              </datalist>
                            </Show>
                          </Show>

                          <Show when={rule().source === 'lodging_kind'}>
                            <select
                              class="select-input"
                              aria-label="Lodging kind"
                              value={
                                rule().source === 'lodging_kind'
                                  ? (rule() as Extract<QuestionSuggestionRule, { source: 'lodging_kind' }>).kind
                                  : 'campground'
                              }
                              onChange={(e) =>
                                updateSuggestRule(idx, {
                                  source: 'lodging_kind',
                                  kind: e.currentTarget.value,
                                  suggest: rule().suggest,
                                })
                              }
                            >
                              <For each={LODGING_KIND_OPTIONS}>
                                {(opt) => <option value={opt.value}>{opt.label}</option>}
                              </For>
                            </select>
                          </Show>

                          <Show when={rule().source === 'transit_mode'}>
                            <select
                              class="select-input"
                              aria-label="Transit mode"
                              value={
                                rule().source === 'transit_mode'
                                  ? (rule() as Extract<QuestionSuggestionRule, { source: 'transit_mode' }>).mode
                                  : 'flight'
                              }
                              onChange={(e) =>
                                updateSuggestRule(idx, {
                                  source: 'transit_mode',
                                  mode: e.currentTarget.value,
                                  suggest: rule().suggest,
                                })
                              }
                            >
                              <For each={TRANSIT_MODE_OPTIONS}>
                                {(opt) => <option value={opt.value}>{opt.label}</option>}
                              </For>
                            </select>
                          </Show>

                          <Show when={rule().source === 'climate'}>
                            {(() => {
                              const climateRule = () =>
                                rule().source === 'climate'
                                  ? (rule() as Extract<QuestionSuggestionRule, { source: 'climate' }>)
                                  : null;
                              return (
                                <>
                                  <select
                                    class="select-input"
                                    aria-label="Climate metric"
                                    value={climateRule()?.metric ?? 'expected_low_f'}
                                    onChange={(e) => {
                                      const cur = climateRule();
                                      if (!cur) return;
                                      const nextMetric = e.currentTarget.value as ClimateMetric;
                                      const defaultThreshold =
                                        nextMetric === 'expected_low_f'
                                          ? 50
                                          : nextMetric === 'expected_high_f'
                                            ? 80
                                            : 40;
                                      const defaultOp: ClimateCompareOp =
                                        nextMetric === 'expected_low_f' ? 'lt' : 'gte';
                                      updateSuggestRule(idx, {
                                        ...cur,
                                        metric: nextMetric,
                                        op: defaultOp,
                                        threshold: defaultThreshold,
                                      });
                                    }}
                                  >
                                    <option
                                      value="expected_low_f"
                                      selected={climateRule()?.metric === 'expected_low_f'}
                                    >
                                      Expected Low (°F)
                                    </option>
                                    <option
                                      value="expected_high_f"
                                      selected={climateRule()?.metric === 'expected_high_f'}
                                    >
                                      Expected High (°F)
                                    </option>
                                    <option
                                      value="rain_chance_pct"
                                      selected={climateRule()?.metric === 'rain_chance_pct'}
                                    >
                                      Rainy Days (%)
                                    </option>
                                  </select>

                                  <select
                                    class="select-input"
                                    aria-label="Climate comparison"
                                    value={climateRule()?.op ?? 'lt'}
                                    onChange={(e) => {
                                      const cur = climateRule();
                                      if (!cur) return;
                                      updateSuggestRule(idx, {
                                        ...cur,
                                        op: e.currentTarget.value as ClimateCompareOp,
                                      });
                                    }}
                                  >
                                    <option value="lt" selected={climateRule()?.op === 'lt'}>
                                      &lt;
                                    </option>
                                    <option value="lte" selected={climateRule()?.op === 'lte'}>
                                      ≤
                                    </option>
                                    <option value="gt" selected={climateRule()?.op === 'gt'}>
                                      &gt;
                                    </option>
                                    <option value="gte" selected={climateRule()?.op === 'gte'}>
                                      ≥
                                    </option>
                                  </select>

                                  <input
                                    type="number"
                                    class="text-input compact-input"
                                    aria-label="Climate threshold"
                                    placeholder={
                                      climateRule()?.metric === 'rain_chance_pct' ? '40' : '50'
                                    }
                                    value={String(climateRule()?.threshold ?? 50)}
                                    onInput={(e) => {
                                      const cur = climateRule();
                                      if (!cur) return;
                                      const num = Number(e.currentTarget.value);
                                      updateSuggestRule(idx, {
                                        ...cur,
                                        threshold: Number.isFinite(num) ? num : 0,
                                      });
                                    }}
                                  />
                                </>
                              );
                            })()}
                          </Show>

                          <Show
                            when={type() === 'bool'}
                            fallback={
                              <select
                                class="select-input"
                                aria-label="Suggested option"
                                value={String(rule().suggest ?? '')}
                                onChange={(e) =>
                                  updateSuggestRule(idx, {
                                    ...rule(),
                                    suggest: e.currentTarget.value,
                                  })
                                }
                              >
                                <option value="">Suggest option…</option>
                                <For each={parsedOptions()}>
                                  {(opt) => <option value={opt.value}>→ {opt.label}</option>}
                                </For>
                              </select>
                            }
                          >
                            <select
                              class="select-input"
                              aria-label="Suggested boolean value"
                              value={rule().suggest === false ? 'false' : 'true'}
                              onChange={(e) =>
                                updateSuggestRule(idx, {
                                  ...rule(),
                                  suggest: e.currentTarget.value === 'true',
                                })
                              }
                            >
                              <option value="true">→ Yes</option>
                              <option value="false">→ No</option>
                            </select>
                          </Show>

                          <button
                            type="button"
                            class="icon-btn"
                            title="Remove suggestion rule"
                            aria-label="Remove suggestion rule"
                            onClick={() => removeSuggestRule(idx)}
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      );
                    }}
                  </Index>
                </div>
              </Show>
            </div>
          </Show>

          <div class="editor-actions">
            <button type="button" class="btn btn-sm" onClick={closeForm}>
              Cancel
            </button>
            <button type="submit" class="btn btn-primary btn-sm" disabled={busy()}>
              {busy() ? 'Saving…' : 'Save Question'}
            </button>
          </div>
        </form>
  );

  return (
    <div class="tab-panel">
      <div class="toolbar">
        <p class="toolbar-hint">
          Configure the dynamic prompts shown on the Trip Order Form (e.g. lodging, dog, activities).
        </p>
        <button type="button" class="btn btn-primary btn-sm" onClick={openCreate}>
          <Plus size={16} />
          New Question
        </button>
      </div>

      <Show when={error()}>
        {(msg) => (
          <div class="form-error" role="alert">
            {msg()}
          </div>
        )}
      </Show>

      <Show when={showForm() && !editingId()}>{renderForm(false)}</Show>

      <Show
        when={props.questions.length > 0}
        fallback={
          <div class="card empty-state">
            No order-form questions yet. Add questions like Lodging, Dog, or Activities.
          </div>
        }
      >
        <div class="list-stack">
          <For each={props.questions}>
            {(q) => (
              <Show when={showForm() && editingId() === q.id} fallback={
              <div class="list-row">
                <div class="list-row-main">
                  <div class="list-row-title-line">
                    <span class="list-row-title">{q.label}</span>
                    <span class="pill">{q.key}</span>
                    <span class="pill">{q.type}</span>
                    <Show when={q.show_when}>
                      <span class="pill pill-warm">
                        Shown when: {formatConditionSummary(q.show_when, props.questions)}
                      </span>
                    </Show>
                  </div>
                  <Show when={(q.options?.length ?? 0) > 0}>
                    <div class="list-row-sub">
                      Options: {q.options!.map((o) => o.label).join(', ')}
                    </div>
                  </Show>
                  <Show when={(q.suggest_from?.length ?? 0) > 0}>
                    <div class="chip-list" style={{ 'margin-top': '4px' }}>
                      <For each={q.suggest_from ?? []}>
                        {(r) => (
                          <span class="pill pill-accent">
                            <Sparkles size={11} style={{ 'margin-right': '4px' }} />
                            {formatSuggestionRuleSummary(r, q)}
                          </span>
                        )}
                      </For>
                    </div>
                  </Show>
                </div>
                <div class="list-row-actions">
                  <button
                    type="button"
                    class="icon-btn"
                    title="Edit question"
                    aria-label={`Edit ${q.label}`}
                    onClick={() => openEdit(q)}
                  >
                    <Pencil size={15} />
                  </button>
                  <button
                    type="button"
                    class="icon-btn"
                    title="Delete question"
                    aria-label={`Delete ${q.label}`}
                    disabled={busy()}
                    onClick={() => void handleDelete(q)}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>
              }>{renderForm(true)}</Show>
            )}
          </For>
        </div>
      </Show>
    </div>
  );
}
