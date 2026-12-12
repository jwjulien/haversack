import { Sparkles } from 'lucide-solid';
import { For, Show, createMemo } from 'solid-js';
import {
  isSuggestionApplied,
  type AnswersMap,
  type AnswerValue,
  type ItinerarySuggestion,
  type Question,
} from '@/engine';

export interface OrderFormFieldsProps {
  questions: Question[];
  visibleKeys: string[];
  answers: AnswersMap;
  suggestionsByKey?: Map<string, ItinerarySuggestion>;
  onApplySuggestion?: (suggestion: ItinerarySuggestion) => void;
  onChange: (next: AnswersMap) => void;
}

function formatSuggestedValue(q: Question, value: AnswerValue): string {
  if (q.type === 'bool') return value === true ? 'Yes' : 'No';
  if (q.type === 'single') {
    const opt = (q.options ?? []).find((o) => o.value === value);
    return opt ? opt.label : String(value ?? '');
  }
  if (q.type === 'multi' && Array.isArray(value)) {
    return value
      .map((v) => (q.options ?? []).find((o) => o.value === v)?.label ?? v)
      .join(', ');
  }
  return String(value ?? '');
}

export function OrderFormFields(props: OrderFormFieldsProps) {
  const visibleQuestions = createMemo(() => {
    const set = new Set(props.visibleKeys);
    return props.questions
      .filter((q) => set.has(q.key))
      .sort((a, b) => a.order - b.order);
  });

  const setAnswer = (key: string, value: AnswerValue) => {
    props.onChange({ ...props.answers, [key]: value });
  };

  const toggleMulti = (key: string, value: string) => {
    const current = Array.isArray(props.answers[key]) ? (props.answers[key] as string[]) : [];
    const next = current.includes(value)
      ? current.filter((v) => v !== value)
      : [...current, value];
    props.onChange({ ...props.answers, [key]: next });
  };

  return (
    <Show
      when={visibleQuestions().length > 0}
      fallback={
        <p class="card-body">
          No order-form questions configured yet. You can add them under{' '}
          <strong>Rules → Order Form Questions</strong>.
        </p>
      }
    >
      <div class="editor-grid">
        <For each={visibleQuestions()}>
          {(q) => (
            <div class="field">
              <label>{q.label}</label>

              <Show when={q.type === 'bool'}>
                <label class="checkbox-row">
                  <input
                    type="checkbox"
                    checked={props.answers[q.key] === true}
                    onChange={(e) => setAnswer(q.key, e.currentTarget.checked)}
                  />
                  <span>Yes</span>
                </label>
              </Show>

              <Show when={q.type === 'single'}>
                <select
                  class="select-input"
                  value={String(props.answers[q.key] ?? '')}
                  onChange={(e) => setAnswer(q.key, e.currentTarget.value || undefined)}
                >
                  <option value="">Select…</option>
                  <For each={q.options ?? []}>
                    {(opt) => <option value={opt.value}>{opt.label}</option>}
                  </For>
                </select>
              </Show>

              <Show when={q.type === 'multi'}>
                <div class="chip-list">
                  <For each={q.options ?? []}>
                    {(opt) => {
                      const active = () =>
                        Array.isArray(props.answers[q.key]) &&
                        (props.answers[q.key] as string[]).includes(opt.value);
                      return (
                        <button
                          type="button"
                          class="chip"
                          classList={{ active: active() }}
                          onClick={() => toggleMulti(q.key, opt.value)}
                        >
                          {opt.label}
                        </button>
                      );
                    }}
                  </For>
                </div>
              </Show>

              <Show when={q.type === 'number'}>
                <input
                  type="number"
                  value={props.answers[q.key] !== undefined ? String(props.answers[q.key]) : ''}
                  onInput={(e) =>
                    setAnswer(
                      q.key,
                      e.currentTarget.value === '' ? undefined : Number(e.currentTarget.value),
                    )
                  }
                />
              </Show>

              <Show when={props.suggestionsByKey?.get(q.key)}>
                {(sug) => {
                  const applied = () => isSuggestionApplied(q, props.answers, sug());
                  return (
                    <div
                      class="field-suggestion"
                      classList={{ 'field-suggestion-applied': applied() }}
                    >
                      <Sparkles size={12} aria-hidden="true" />
                      <span class="field-suggestion-text">
                        {applied() ? (
                          <>Matches itinerary: {sug().reasons.join('; ')}</>
                        ) : (
                          <>
                            Suggested:{' '}
                            <strong>{formatSuggestedValue(q, sug().suggestedValue)}</strong> — from{' '}
                            {sug().reasons.join('; ')}
                          </>
                        )}
                      </span>
                      <Show when={!applied() && props.onApplySuggestion}>
                        <button
                          type="button"
                          class="btn btn-sm"
                          style={{ padding: '2px 8px', 'font-size': '12px' }}
                          onClick={() => props.onApplySuggestion?.(sug())}
                        >
                          Apply
                        </button>
                      </Show>
                    </div>
                  );
                }}
              </Show>
            </div>
          )}
        </For>
      </div>
    </Show>
  );
}
