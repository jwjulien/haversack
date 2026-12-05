import { CheckSquare, Package } from 'lucide-solid';
import { For, Show, createMemo, createSignal } from 'solid-js';
import {
  generateTripEntries,
  type AnswersMap,
  type AnswerValue,
  type GenerationCatalog,
} from '@/engine';

export interface SimulatorTabProps {
  catalog: GenerationCatalog;
}

export function SimulatorTab(props: SimulatorTabProps) {
  const [start, setStart] = createSignal('2026-07-24');
  const [end, setEnd] = createSignal('2026-07-28');
  const [peopleCount, setPeopleCount] = createSignal(2);
  const [answers, setAnswers] = createSignal<AnswersMap>({});

  const setAnswer = (key: string, value: AnswerValue) => {
    setAnswers((prev) => ({ ...prev, [key]: value }));
  };

  const toggleMultiOption = (key: string, optValue: string) => {
    setAnswers((prev) => {
      const current = Array.isArray(prev[key]) ? (prev[key] as string[]) : [];
      const next = current.includes(optValue)
        ? current.filter((v) => v !== optValue)
        : [...current, optValue];
      return { ...prev, [key]: next };
    });
  };

  const result = createMemo(() => {
    const members = Array.from({ length: Math.max(1, peopleCount()) }, (_, i) => `sim_user_${i}`);
    return generateTripEntries(
      {
        name: 'Simulated Trip',
        start: start() || null,
        end: end() || null,
        members,
        answers: answers(),
      },
      props.catalog,
    );
  });

  const visibleQuestions = createMemo(() => {
    const vis = new Set(result().visibleQuestionKeys);
    return props.catalog.questions
      .filter((q) => vis.has(q.key))
      .sort((a, b) => a.order - b.order);
  });

  const resolvedSetupName = createMemo(() => {
    const id = result().setupId;
    if (!id) return 'None (Default Locations)';
    return props.catalog.setups.find((s) => s.id === id)?.name ?? id;
  });

  const packEntries = createMemo(() => result().entries.filter((e) => e.kind === 'pack'));
  const taskEntries = createMemo(() => result().entries.filter((e) => e.kind === 'task'));

  return (
    <div class="split-layout">
      <div class="card detail-panel">
        <h3 class="card-title">Test Inputs</h3>
        <div class="editor-grid">
          <div class="field">
            <label for="sim-start">Departure</label>
            <input
              id="sim-start"
              type="date"
              value={start()}
              onInput={(e) => setStart(e.currentTarget.value)}
            />
          </div>
          <div class="field">
            <label for="sim-end">Return</label>
            <input
              id="sim-end"
              type="date"
              value={end()}
              onInput={(e) => setEnd(e.currentTarget.value)}
            />
          </div>
          <div class="field">
            <label for="sim-people">People</label>
            <input
              id="sim-people"
              type="number"
              min={1}
              value={peopleCount()}
              onInput={(e) => setPeopleCount(Math.max(1, Number(e.currentTarget.value) || 1))}
            />
          </div>
        </div>

        <div class="editor-section">
          <div class="section-label">Order Form Answers</div>
          <Show
            when={visibleQuestions().length > 0}
            fallback={<p class="card-body">Add questions in the Questions tab to test them here.</p>}
          >
            <div class="form-stack" style={{ 'max-width': 'none' }}>
              <For each={visibleQuestions()}>
                {(q) => (
                  <div class="field">
                    <label>{q.label}</label>

                    <Show when={q.type === 'bool'}>
                      <label class="checkbox-row">
                        <input
                          type="checkbox"
                          checked={answers()[q.key] === true}
                          onChange={(e) => setAnswer(q.key, e.currentTarget.checked)}
                        />
                        <span>Yes</span>
                      </label>
                    </Show>

                    <Show when={q.type === 'single'}>
                      <select
                        class="select-input"
                        value={String(answers()[q.key] ?? '')}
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
                            const selected = () =>
                              Array.isArray(answers()[q.key]) &&
                              (answers()[q.key] as string[]).includes(opt.value);
                            return (
                              <button
                                type="button"
                                class="chip"
                                classList={{ active: selected() }}
                                onClick={() => toggleMultiOption(q.key, opt.value)}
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
                        value={answers()[q.key] !== undefined ? String(answers()[q.key]) : ''}
                        onInput={(e) =>
                          setAnswer(
                            q.key,
                            e.currentTarget.value === ''
                              ? undefined
                              : Number(e.currentTarget.value),
                          )
                        }
                      />
                    </Show>
                  </div>
                )}
              </For>
            </div>
          </Show>
        </div>
      </div>

      <div class="card detail-panel">
        <div>
          <h3 class="card-title">Live Generation Preview</h3>
          <div class="chip-list" style={{ 'margin-top': '8px' }}>
            <span class="pill pill-warm">Setup: {resolvedSetupName()}</span>
            <span class="pill">
              {result().derived.duration_days ?? '—'} days / {result().derived.nights ?? '—'} nights
            </span>
            <span class="pill">{result().matchedRuleIds.length} rule(s) matched</span>
            <span class="pill">{packEntries().length} pack items</span>
            <span class="pill">{taskEntries().length} tasks</span>
          </div>
        </div>

        <div class="editor-section">
          <div class="section-label">Packing List ({packEntries().length})</div>
          <Show
            when={packEntries().length > 0}
            fallback={<p class="card-body">No packing items matched these inputs.</p>}
          >
            <div class="list-stack">
              <For each={packEntries()}>
                {(entry) => (
                  <div class="list-row">
                    <div class="list-row-main">
                      <div class="list-row-title-line">
                        <span class="kind-icon" aria-hidden="true">
                          <Package size={15} />
                        </span>
                        <span class="list-row-title">{entry.name}</span>
                        <Show when={entry.qty > 1}>
                          <span class="pill">×{entry.qty}</span>
                        </Show>
                      </div>
                      <div class="list-row-sub">
                        {entry.location_path.length > 0
                          ? entry.location_path.join(' › ')
                          : 'Unassigned'}{' '}
                        · {entry.sources.join(', ')}
                      </div>
                    </div>
                  </div>
                )}
              </For>
            </div>
          </Show>
        </div>

        <div class="editor-section">
          <div class="section-label">Punch List ({taskEntries().length})</div>
          <Show
            when={taskEntries().length > 0}
            fallback={<p class="card-body">No punch-list tasks matched these inputs.</p>}
          >
            <div class="list-stack">
              <For each={taskEntries()}>
                {(entry) => (
                  <div class="list-row">
                    <div class="list-row-main">
                      <div class="list-row-title-line">
                        <span class="kind-icon" aria-hidden="true">
                          <CheckSquare size={15} />
                        </span>
                        <span class="list-row-title">{entry.name}</span>
                        <Show when={entry.due}>
                          <span class="pill pill-warm">Due {entry.due}</span>
                        </Show>
                      </div>
                      <div class="list-row-sub">{entry.sources.join(', ')}</div>
                    </div>
                  </div>
                )}
              </For>
            </div>
          </Show>
        </div>
      </div>
    </div>
  );
}
