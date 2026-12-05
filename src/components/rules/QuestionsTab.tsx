import { Pencil, Plus, Trash2 } from 'lucide-solid';
import { For, Show, createSignal } from 'solid-js';
import type { CatalogCommand } from '@/commands';
import {
  formatConditionSummary,
  type Condition,
  type Question,
  type QuestionOption,
  type QuestionType,
} from '@/engine';
import { focusField } from '@/lib/focus';
import { ConditionBuilder } from './ConditionBuilder';

export interface QuestionsTabProps {
  questions: Question[];
  onCommand: (cmd: CatalogCommand) => Promise<void>;
}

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
  const [error, setError] = createSignal<string | null>(null);
  const [busy, setBusy] = createSignal(false);
  let labelInput: HTMLInputElement | undefined;

  const openCreate = () => {
    setEditingId(null);
    setKey('');
    setLabel('');
    setType('single');
    setOptionsText('');
    setOrder((props.questions.length + 1) * 10);
    setShowWhen(null);
    setError(null);
    setShowForm(true);
    focusField(labelInput);
  };

  const openEdit = (q: Question) => {
    setEditingId(q.id);
    setKey(q.key);
    setLabel(q.label);
    setType(q.type);
    setOptionsText(formatOptionsText(q.options));
    setOrder(q.order);
    setShowWhen(q.show_when);
    setError(null);
    setShowForm(true);
    focusField(labelInput);
  };

  const handleSubmit = async (e: SubmitEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);

    const payload = {
      key: key().trim(),
      label: label().trim(),
      type: type(),
      options:
        type() === 'single' || type() === 'multi' ? parseOptionsText(optionsText()) : [],
      order: order(),
      show_when: showWhen(),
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
      setShowForm(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save question.');
    } finally {
      setBusy(false);
    }
  };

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

      <Show when={showForm()}>
        <form class="card editor-card" onSubmit={handleSubmit}>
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

          <div class="editor-actions">
            <button type="button" class="btn btn-sm" onClick={() => setShowForm(false)}>
              Cancel
            </button>
            <button type="submit" class="btn btn-primary btn-sm" disabled={busy()}>
              {busy() ? 'Saving…' : 'Save Question'}
            </button>
          </div>
        </form>
      </Show>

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
            )}
          </For>
        </div>
      </Show>
    </div>
  );
}
