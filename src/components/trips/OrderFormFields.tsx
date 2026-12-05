import { For, Show, createMemo } from 'solid-js';
import type { AnswersMap, AnswerValue, Question } from '@/engine';

export interface OrderFormFieldsProps {
  questions: Question[];
  visibleKeys: string[];
  answers: AnswersMap;
  onChange: (next: AnswersMap) => void;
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
            </div>
          )}
        </For>
      </div>
    </Show>
  );
}
