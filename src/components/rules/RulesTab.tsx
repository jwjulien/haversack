import { Pencil, Plus, Trash2 } from 'lucide-solid';
import { For, Show, createMemo, createSignal } from 'solid-js';
import type { CatalogCommand } from '@/commands';
import {
  formatConditionSummary,
  type Condition,
  type Item,
  type Module,
  type Question,
  type Rule,
  type Setup,
} from '@/engine';
import { focusField } from '@/lib/focus';
import {
  createFormDirtyTracker,
  guardNavigation,
  registerUnsavedForm,
} from '@/lib/unsaved-guard';
import { ConditionBuilder } from './ConditionBuilder';

export interface RulesTabProps {
  rules: Rule[];
  questions: Question[];
  modules: Module[];
  items: Item[];
  setups: Setup[];
  onCommand: (cmd: CatalogCommand) => Promise<void>;
}

export function RulesTab(props: RulesTabProps) {
  const [showForm, setShowForm] = createSignal(false);
  const [editingId, setEditingId] = createSignal<string | null>(null);
  const [name, setName] = createSignal('');
  const [when, setWhen] = createSignal<Condition | null>(null);
  const [includeModule, setIncludeModule] = createSignal<string | null>(null);
  const [includeItem, setIncludeItem] = createSignal<string | null>(null);
  const [setSetup, setSetSetup] = createSignal<string | null>(null);
  const [qtyOverride, setQtyOverride] = createSignal('');
  const [enabled, setEnabled] = createSignal(true);
  const [error, setError] = createSignal<string | null>(null);
  const [busy, setBusy] = createSignal(false);
  let nameInput: HTMLInputElement | undefined;

  const modulesById = createMemo(() => new Map(props.modules.map((m) => [m.id, m.name])));
  const itemsById = createMemo(() => new Map(props.items.map((i) => [i.id, i.name])));
  const setupsById = createMemo(() => new Map(props.setups.map((s) => [s.id, s.name])));

  const dirty = createFormDirtyTracker(() => ({
    name: name(),
    when: when(),
    includeModule: includeModule(),
    includeItem: includeItem(),
    setSetup: setSetup(),
    qtyOverride: qtyOverride(),
    enabled: enabled(),
  }));

  const closeForm = () => {
    setShowForm(false);
    setEditingId(null);
    dirty.clearBaseline();
  };

  const openCreate = () => {
    guardNavigation(() => {
      setEditingId(null);
      setName('');
      setWhen(null);
      setIncludeModule(null);
      setIncludeItem(null);
      setSetSetup(null);
      setQtyOverride('');
      setEnabled(true);
      setError(null);
      setShowForm(true);
      dirty.captureBaseline();
      focusField(nameInput);
    });
  };

  const openEdit = (rule: Rule) => {
    guardNavigation(() => {
      setEditingId(rule.id);
      setName(rule.name ?? '');
      setWhen(rule.when);
      setIncludeModule(rule.include_module);
      setIncludeItem(rule.include_item);
      setSetSetup(rule.set_setup);
      setQtyOverride(rule.qty_override ?? '');
      setEnabled(rule.enabled);
      setError(null);
      setShowForm(true);
      dirty.captureBaseline();
      focusField(nameInput);
    });
  };

  const saveRule = async (): Promise<boolean> => {
    setError(null);
    setBusy(true);

    const payload = {
      name: name().trim(),
      when: when(),
      include_module: includeModule(),
      include_item: includeItem(),
      set_setup: setSetup(),
      qty_override: qtyOverride().trim() || null,
      enabled: enabled(),
    };

    try {
      const id = editingId();
      if (id) {
        await props.onCommand({
          type: 'rule.update',
          payload: { id, ...payload },
          summary: `Update rule "${payload.name || 'Rule'}"`,
        });
      } else {
        await props.onCommand({
          type: 'rule.create',
          payload,
          summary: `Create rule "${payload.name || 'Rule'}"`,
        });
      }
      closeForm();
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save rule.');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const handleSubmit = async (e: SubmitEvent) => {
    e.preventDefault();
    await saveRule();
  };

  registerUnsavedForm({
    label: () => (editingId() ? 'Edit Rule' : 'New Rule'),
    isDirty: () => showForm() && dirty.isDirty(),
    save: saveRule,
    discard: closeForm,
  });

  const handleToggleEnabled = async (rule: Rule) => {
    setError(null);
    setBusy(true);
    try {
      await props.onCommand({
        type: 'rule.update',
        payload: {
          id: rule.id,
          name: rule.name ?? '',
          when: rule.when,
          include_module: rule.include_module,
          include_item: rule.include_item,
          set_setup: rule.set_setup,
          qty_override: rule.qty_override,
          enabled: !rule.enabled,
        },
        summary: `${!rule.enabled ? 'Enable' : 'Disable'} rule "${rule.name || rule.id}"`,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to toggle rule.');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (rule: Rule) => {
    setError(null);
    setBusy(true);
    try {
      await props.onCommand({
        type: 'rule.delete',
        payload: { id: rule.id },
        summary: `Delete rule "${rule.name || rule.id}"`,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete rule.');
    } finally {
      setBusy(false);
    }
  };

  const describeOutcome = (rule: Rule): string => {
    const parts: string[] = [];
    if (rule.set_setup) {
      parts.push(`Set setup "${setupsById().get(rule.set_setup) ?? rule.set_setup}"`);
    }
    if (rule.include_module) {
      parts.push(`Include module "${modulesById().get(rule.include_module) ?? rule.include_module}"`);
    }
    if (rule.include_item) {
      parts.push(`Include item "${itemsById().get(rule.include_item) ?? rule.include_item}"`);
    }
    if (rule.qty_override) {
      parts.push(`qty: ${rule.qty_override}`);
    }
    return parts.join(' + ');
  };

  const renderForm = (inline: boolean) => (
<form class={inline ? "inline-edit-form" : "card editor-card"} onSubmit={handleSubmit}>
          <h3 class="card-title">{editingId() ? 'Edit Rule' : 'New Rule'}</h3>

          <div class="editor-grid">
            <div class="field">
              <label for="rule-name">Rule Label (optional)</label>
              <input
                ref={(el) => {
                  nameInput = el;
                  focusField(el);
                }}
                id="rule-name"
                type="text"
                placeholder="e.g. Long Trip Mail Hold"
                value={name()}
                onInput={(e) => setName(e.currentTarget.value)}
              />
            </div>

            <div class="field">
              <label for="rule-qty">Quantity Override (optional)</label>
              <input
                id="rule-qty"
                type="text"
                placeholder="e.g. nights + 2"
                value={qtyOverride()}
                onInput={(e) => setQtyOverride(e.currentTarget.value)}
              />
            </div>
          </div>

          <div class="editor-section">
            <div class="section-label">When</div>
            <ConditionBuilder value={when()} questions={props.questions} onChange={setWhen} />
          </div>

          <div class="editor-section">
            <div class="section-label">Then (pick at least one outcome)</div>
            <div class="editor-grid">
              <div class="field">
                <label for="rule-module">Include Module</label>
                <select
                  id="rule-module"
                  class="select-input"
                  value={includeModule() ?? ''}
                  onChange={(e) => setIncludeModule(e.currentTarget.value || null)}
                >
                  <option value="">None</option>
                  <For each={props.modules}>
                    {(m) => <option value={m.id}>{m.name}</option>}
                  </For>
                </select>
              </div>

              <div class="field">
                <label for="rule-item">Include Single Item</label>
                <select
                  id="rule-item"
                  class="select-input"
                  value={includeItem() ?? ''}
                  onChange={(e) => setIncludeItem(e.currentTarget.value || null)}
                >
                  <option value="">None</option>
                  <For each={props.items}>
                    {(i) => <option value={i.id}>{i.name}</option>}
                  </For>
                </select>
              </div>

              <div class="field">
                <label for="rule-setup">Set Active Setup</label>
                <select
                  id="rule-setup"
                  class="select-input"
                  value={setSetup() ?? ''}
                  onChange={(e) => setSetSetup(e.currentTarget.value || null)}
                >
                  <option value="">None</option>
                  <For each={props.setups}>
                    {(s) => <option value={s.id}>{s.name}</option>}
                  </For>
                </select>
              </div>
            </div>
          </div>

          <label class="checkbox-row">
            <input
              type="checkbox"
              checked={enabled()}
              onChange={(e) => setEnabled(e.currentTarget.checked)}
            />
            <span>Rule enabled</span>
          </label>

          <div class="editor-actions">
            <button type="button" class="btn btn-sm" onClick={closeForm}>
              Cancel
            </button>
            <button type="submit" class="btn btn-primary btn-sm" disabled={busy()}>
              {busy() ? 'Saving…' : 'Save Rule'}
            </button>
          </div>
        </form>
  );

  return (
    <div class="tab-panel">
      <div class="toolbar">
        <p class="toolbar-hint">
          Connect order-form answers and derived trip variables to modules, items, and active setups.
        </p>
        <button type="button" class="btn btn-primary btn-sm" onClick={openCreate}>
          <Plus size={16} />
          New Rule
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
        when={props.rules.length > 0}
        fallback={
          <div class="card empty-state">
            No rules yet. Create a rule to always include Personal Essentials or react to answers.
          </div>
        }
      >
        <div class="list-stack">
          <For each={props.rules}>
            {(rule) => (
              <Show when={showForm() && editingId() === rule.id} fallback={
              <div class="list-row" style={{ opacity: rule.enabled ? 1 : 0.55 }}>
                <div class="list-row-main">
                  <div class="list-row-title-line">
                    <span class="list-row-title">
                      {rule.name?.trim() || formatConditionSummary(rule.when, props.questions)}
                    </span>
                    <Show when={!rule.enabled}>
                      <span class="pill">Disabled</span>
                    </Show>
                  </div>
                  <div class="list-row-sub">
                    When <strong>{formatConditionSummary(rule.when, props.questions)}</strong> →{' '}
                    {describeOutcome(rule)}
                  </div>
                </div>
                <div class="list-row-actions">
                  <button
                    type="button"
                    class="chip"
                    classList={{ active: rule.enabled }}
                    disabled={busy()}
                    onClick={() => void handleToggleEnabled(rule)}
                  >
                    {rule.enabled ? 'On' : 'Off'}
                  </button>
                  <button
                    type="button"
                    class="icon-btn"
                    title="Edit rule"
                    aria-label={`Edit rule ${rule.name || rule.id}`}
                    onClick={() => openEdit(rule)}
                  >
                    <Pencil size={15} />
                  </button>
                  <button
                    type="button"
                    class="icon-btn"
                    title="Delete rule"
                    aria-label={`Delete rule ${rule.name || rule.id}`}
                    disabled={busy()}
                    onClick={() => void handleDelete(rule)}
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
