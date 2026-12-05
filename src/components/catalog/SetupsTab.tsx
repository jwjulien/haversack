import { Pencil, Plus, Trash2 } from 'lucide-solid';
import { For, Show, createSignal } from 'solid-js';
import type { CatalogCommand } from '@/commands';
import type { Setup } from '@/engine';
import { focusField } from '@/lib/focus';

export interface SetupsTabProps {
  setups: Setup[];
  onCommand: (cmd: CatalogCommand) => Promise<void>;
}

export function SetupsTab(props: SetupsTabProps) {
  const [editingId, setEditingId] = createSignal<string | null>(null);
  const [showForm, setShowForm] = createSignal(false);
  const [name, setName] = createSignal('');
  const [description, setDescription] = createSignal('');
  const [error, setError] = createSignal<string | null>(null);
  const [busy, setBusy] = createSignal(false);
  let nameInput: HTMLInputElement | undefined;

  const openCreate = () => {
    setEditingId(null);
    setName('');
    setDescription('');
    setError(null);
    setShowForm(true);
    focusField(nameInput);
  };

  const openEdit = (setup: Setup) => {
    setEditingId(setup.id);
    setName(setup.name);
    setDescription(setup.description ?? '');
    setError(null);
    setShowForm(true);
    focusField(nameInput);
  };

  const handleSubmit = async (e: SubmitEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const id = editingId();
      if (id) {
        await props.onCommand({
          type: 'setup.update',
          payload: { id, name: name().trim(), description: description().trim() },
          summary: `Update setup "${name().trim()}"`,
        });
      } else {
        await props.onCommand({
          type: 'setup.create',
          payload: { name: name().trim(), description: description().trim() },
          summary: `Create setup "${name().trim()}"`,
        });
      }
      setShowForm(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save setup.');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (setup: Setup) => {
    setError(null);
    setBusy(true);
    try {
      await props.onCommand({
        type: 'setup.delete',
        payload: { id: setup.id },
        summary: `Delete setup "${setup.name}"`,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete setup.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div class="tab-panel">
      <div class="toolbar">
        <p class="toolbar-hint">
          Setups represent travel configurations (e.g. Trailer, Tent, Fly) that control where items
          are stored.
        </p>
        <button type="button" class="btn btn-primary btn-sm" onClick={openCreate}>
          <Plus size={16} />
          New Setup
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
          <h3 class="card-title">{editingId() ? 'Edit Setup' : 'New Setup'}</h3>
          <div class="editor-grid">
            <div class="field">
              <label for="setup-name">Name</label>
              <input
                ref={(el) => {
                  nameInput = el;
                  focusField(el);
                }}
                id="setup-name"
                type="text"
                required
                placeholder="e.g. Trailer, Tent, Fly"
                value={name()}
                onInput={(e) => setName(e.currentTarget.value)}
              />
            </div>
            <div class="field">
              <label for="setup-desc">Description</label>
              <input
                id="setup-desc"
                type="text"
                placeholder="When this setup applies"
                value={description()}
                onInput={(e) => setDescription(e.currentTarget.value)}
              />
            </div>
          </div>
          <div class="editor-actions">
            <button type="button" class="btn btn-sm" onClick={() => setShowForm(false)}>
              Cancel
            </button>
            <button type="submit" class="btn btn-primary btn-sm" disabled={busy()}>
              {busy() ? 'Saving…' : 'Save Setup'}
            </button>
          </div>
        </form>
      </Show>

      <Show
        when={props.setups.length > 0}
        fallback={
          <div class="card empty-state">
            No setups yet. Create your first setup (like Trailer, Tent, or Fly).
          </div>
        }
      >
        <div class="list-stack">
          <For each={props.setups}>
            {(setup) => (
              <div class="list-row">
                <div class="list-row-main">
                  <div class="list-row-title">{setup.name}</div>
                  <Show when={setup.description}>
                    <div class="list-row-sub">{setup.description}</div>
                  </Show>
                </div>
                <div class="list-row-actions">
                  <button
                    type="button"
                    class="icon-btn"
                    title="Edit setup"
                    aria-label={`Edit ${setup.name}`}
                    onClick={() => openEdit(setup)}
                  >
                    <Pencil size={16} />
                  </button>
                  <button
                    type="button"
                    class="icon-btn"
                    title="Delete setup"
                    aria-label={`Delete ${setup.name}`}
                    disabled={busy()}
                    onClick={() => handleDelete(setup)}
                  >
                    <Trash2 size={16} />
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
