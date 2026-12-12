import { CheckSquare, Package, Pencil, Plus, RefreshCw, Search, Trash2, X } from 'lucide-solid';
import { For, Show, createMemo, createResource, createSignal, onCleanup, onMount } from 'solid-js';
import { dispatchCatalogCommand, type CatalogCommand } from '@/commands';
import { formatConditionSummary, type Item, type ItemKind, type Module } from '@/engine';
import { focusField } from '@/lib/focus';
import { fetchCatalogData, pbCatalogGateway, subscribeToCatalog } from '@/lib/pb-catalog';
import {
  createFormDirtyTracker,
  guardNavigation,
  registerUnsavedForm,
} from '@/lib/unsaved-guard';

export function ModulesPage() {
  const [data, { refetch }] = createResource(fetchCatalogData);
  const [selectedId, setSelectedId] = createSignal<string | null>(null);

  onMount(() => {
    const unsubscribe = subscribeToCatalog(() => void refetch());
    onCleanup(unsubscribe);
  });

  const [showForm, setShowForm] = createSignal(false);
  const [editingId, setEditingId] = createSignal<string | null>(null);
  const [name, setName] = createSignal('');
  const [description, setDescription] = createSignal('');

  const [itemSearch, setItemSearch] = createSignal('');
  const [inlineItemName, setInlineItemName] = createSignal('');
  const [inlineItemKind, setInlineItemKind] = createSignal<ItemKind>('pack');

  const [error, setError] = createSignal<string | null>(null);
  const [busy, setBusy] = createSignal(false);
  let nameInput: HTMLInputElement | undefined;

  const snapshot = () => data()?.snapshot;

  const selectedModule = createMemo<Module | null>(() => {
    const mods = snapshot()?.modules ?? [];
    if (mods.length === 0) return null;
    const id = selectedId();
    return mods.find((m) => m.id === id) ?? mods[0];
  });

  const itemsById = createMemo(() => {
    const map = new Map<string, Item>();
    for (const item of snapshot()?.items ?? []) {
      map.set(item.id, item);
    }
    return map;
  });

  const moduleItems = createMemo(() => {
    const mod = selectedModule();
    if (!mod) return [];
    return mod.items
      .map((id) => itemsById().get(id))
      .filter((i): i is Item => Boolean(i))
      .sort((a, b) => a.name.localeCompare(b.name));
  });

  const referencingRules = createMemo(() => {
    const mod = selectedModule();
    if (!mod) return [];
    return (snapshot()?.rules ?? []).filter((r) => r.include_module === mod.id);
  });

  const availableItems = createMemo(() => {
    const mod = selectedModule();
    const memberSet = new Set(mod?.items ?? []);
    const q = itemSearch().trim().toLowerCase();
    return (snapshot()?.items ?? [])
      .filter((i) => !memberSet.has(i.id))
      .filter((i) => !q || i.name.toLowerCase().includes(q))
      .slice(0, 12);
  });

  const runCommand = async (cmd: CatalogCommand) => {
    const snap = snapshot();
    if (!snap) return null;
    setError(null);
    setBusy(true);
    try {
      const result = await dispatchCatalogCommand(cmd, snap, pbCatalogGateway);
      await refetch();
      return result;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Operation failed.');
      return null;
    } finally {
      setBusy(false);
    }
  };

  const dirty = createFormDirtyTracker(() => ({
    name: name(),
    description: description(),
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
      setDescription('');
      setError(null);
      setShowForm(true);
      dirty.captureBaseline();
      focusField(nameInput);
    });
  };

  const openEdit = (mod: Module) => {
    guardNavigation(() => {
      setEditingId(mod.id);
      setName(mod.name);
      setDescription(mod.description ?? '');
      setError(null);
      setShowForm(true);
      dirty.captureBaseline();
      focusField(nameInput);
    });
  };

  const saveModule = async (): Promise<boolean> => {
    if (!name().trim()) {
      setError('Module name is required.');
      return false;
    }
    const id = editingId();
    if (id) {
      const existing = snapshot()?.modules.find((m) => m.id === id);
      if (!existing) return true;
      const res = await runCommand({
        type: 'module.update',
        payload: {
          id,
          name: name().trim(),
          description: description().trim(),
          items: existing.items,
        },
        summary: `Update module "${name().trim()}"`,
      });
      if (res) {
        closeForm();
        return true;
      }
      return false;
    }
    const created = (await runCommand({
      type: 'module.create',
      payload: {
        name: name().trim(),
        description: description().trim(),
        items: [],
      },
      summary: `Create module "${name().trim()}"`,
    })) as Module | null;
    if (created) {
      setSelectedId(created.id);
      closeForm();
      return true;
    }
    return false;
  };

  const handleSaveModule = async (e: SubmitEvent) => {
    e.preventDefault();
    await saveModule();
  };

  registerUnsavedForm({
    label: () => (editingId() ? 'Edit Module' : 'New Module'),
    isDirty: () => showForm() && dirty.isDirty(),
    save: saveModule,
    discard: closeForm,
  });

  const handleDeleteModule = async (mod: Module) => {
    const res = await runCommand({
      type: 'module.delete',
      payload: { id: mod.id },
      summary: `Delete module "${mod.name}"`,
    });
    if (res !== null && selectedId() === mod.id) {
      setSelectedId(null);
    }
  };

  const handleAddItem = async (item: Item) => {
    const mod = selectedModule();
    if (!mod) return;
    await runCommand({
      type: 'module.addItem',
      payload: { moduleId: mod.id, itemId: item.id },
      summary: `Add "${item.name}" to "${mod.name}"`,
    });
  };

  const handleRemoveItem = async (item: Item) => {
    const mod = selectedModule();
    if (!mod) return;
    await runCommand({
      type: 'module.removeItem',
      payload: { moduleId: mod.id, itemId: item.id },
      summary: `Remove "${item.name}" from "${mod.name}"`,
    });
  };

  const handleCreateAndAddInline = async (e: SubmitEvent) => {
    e.preventDefault();
    const mod = selectedModule();
    const trimmed = inlineItemName().trim();
    if (!mod || !trimmed) return;

    const snap = snapshot();
    if (!snap) return;

    setError(null);
    setBusy(true);
    try {
      const created = (await dispatchCatalogCommand(
        {
          type: 'item.create',
          payload: {
            name: trimmed,
            kind: inlineItemKind(),
            default_location: null,
            is_container: false,
            qty_expr: null,
            due_offset_days: null,
            due_anchor: null,
            default_assignee: null,
          },
          summary: `Create item "${trimmed}"`,
        },
        snap,
        pbCatalogGateway,
      )) as Item;

      const updatedSnap = { ...snap, items: [...snap.items, created] };
      await dispatchCatalogCommand(
        {
          type: 'module.addItem',
          payload: { moduleId: mod.id, itemId: created.id },
          summary: `Add "${created.name}" to "${mod.name}"`,
        },
        updatedSnap,
        pbCatalogGateway,
      );

      setInlineItemName('');
      await refetch();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create and attach item.');
    } finally {
      setBusy(false);
    }
  };

  const renderForm = (inline: boolean) => (
<form
          class={inline ? "inline-edit-form" : "card editor-card"}
          onSubmit={handleSaveModule}
        >
          <h3 class="card-title">{editingId() ? 'Edit Module' : 'New Module'}</h3>
          <div class="editor-grid">
            <div class="field">
              <label for="mod-name">Name</label>
              <input
                ref={(el) => {
                  nameInput = el;
                  focusField(el);
                }}
                id="mod-name"
                type="text"
                required
                placeholder="e.g. Personal Essentials, Dog – Traveling"
                value={name()}
                onInput={(e) => setName(e.currentTarget.value)}
              />
            </div>
            <div class="field">
              <label for="mod-desc">Description</label>
              <input
                id="mod-desc"
                type="text"
                placeholder="Optional summary of what this module covers"
                value={description()}
                onInput={(e) => setDescription(e.currentTarget.value)}
              />
            </div>
          </div>
          <div class="editor-actions">
            <button type="button" class="btn btn-sm" onClick={closeForm}>
              Cancel
            </button>
            <button type="submit" class="btn btn-primary btn-sm" disabled={busy()}>
              {busy() ? 'Saving…' : 'Save Module'}
            </button>
          </div>
        </form>
  );

  return (
    <section>
      <header class="page-header">
        <div>
          <h1 class="page-title">Modules</h1>
          <p class="page-subtitle">
            Bundle packing items and punch-list tasks into reusable kits triggered by rules.
          </p>
        </div>
        <div class="header-actions">
          <button
            type="button"
            class="btn btn-sm"
            disabled={data.loading}
            onClick={() => void refetch()}
          >
            <RefreshCw size={15} />
            Refresh
          </button>
          <button type="button" class="btn btn-primary btn-sm" onClick={openCreate}>
            <Plus size={16} />
            New Module
          </button>
        </div>
      </header>

      <Show when={error()}>
        {(msg) => (
          <div class="form-error" role="alert" style={{ 'margin-bottom': '16px' }}>
            {msg()}
          </div>
        )}
      </Show>

      <Show when={data.error}>
        <div class="form-error" role="alert" style={{ 'margin-bottom': '16px' }}>
          Unable to load modules:{' '}
          {data.error instanceof Error ? data.error.message : String(data.error)}
        </div>
      </Show>

      <Show when={showForm() && !editingId()}>{renderForm(false)}</Show>

      <Show when={data.loading && !data()}>
        <div class="card empty-state">Loading modules…</div>
      </Show>

      <Show when={snapshot()}>
        {(snap) => (
          <Show
            when={snap().modules.length > 0}
            fallback={
              <div class="card empty-state">
                No modules yet. Create your first module (like Personal Essentials or Trailer Core).
              </div>
            }
          >
            <div class="split-layout">
              <div class="list-stack">
                <For each={snap().modules}>
                  {(mod) => {
                    const isSelected = () => selectedModule()?.id === mod.id;
                    return (
                      <Show when={showForm() && editingId() === mod.id} fallback={
                      <div
                        class="list-row selectable-row"
                        classList={{ selected: isSelected() }}
                        onClick={() => setSelectedId(mod.id)}
                      >
                        <div class="list-row-main">
                          <div class="list-row-title">{mod.name}</div>
                          <div class="list-row-sub">
                            {mod.items.length} item{mod.items.length === 1 ? '' : 's'}
                            {mod.description ? ` · ${mod.description}` : ''}
                          </div>
                        </div>
                        <div class="list-row-actions">
                          <button
                            type="button"
                            class="icon-btn"
                            title="Edit module"
                            aria-label={`Edit ${mod.name}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              openEdit(mod);
                            }}
                          >
                            <Pencil size={15} />
                          </button>
                          <button
                            type="button"
                            class="icon-btn"
                            title="Delete module"
                            aria-label={`Delete ${mod.name}`}
                            disabled={busy()}
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleDeleteModule(mod);
                            }}
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </div>
                      }>{renderForm(true)}</Show>
                    );
                  }}
                </For>
              </div>

              <Show when={selectedModule()}>
                {(mod) => (
                  <div class="card detail-panel">
                    <div>
                      <h2 class="card-title">{mod().name}</h2>
                      <Show when={mod().description}>
                        <p class="card-body">{mod().description}</p>
                      </Show>
                    </div>

                    <div class="editor-section">
                      <div class="section-label">Triggered By Rules ({referencingRules().length})</div>
                      <Show
                        when={referencingRules().length > 0}
                        fallback={
                          <p class="card-body">
                            Not referenced by any rule yet. Add a rule in <strong>Rules</strong> to
                            include this module on trips.
                          </p>
                        }
                      >
                        <div class="chip-list">
                          <For each={referencingRules()}>
                            {(rule) => (
                              <span class="pill">
                                {!rule.enabled ? '[Disabled] ' : ''}
                                {formatConditionSummary(rule.when, snap().questions)}
                              </span>
                            )}
                          </For>
                        </div>
                      </Show>
                    </div>

                    <div class="editor-section">
                      <div class="section-label">Items in Module ({moduleItems().length})</div>
                      <Show
                        when={moduleItems().length > 0}
                        fallback={
                          <p class="card-body">No items attached yet. Add from the catalog below.</p>
                        }
                      >
                        <div class="list-stack">
                          <For each={moduleItems()}>
                            {(item) => (
                              <div class="list-row">
                                <div class="list-row-main">
                                  <div class="list-row-title-line">
                                    <span class="kind-icon" aria-hidden="true">
                                      <Show
                                        when={item.kind === 'pack'}
                                        fallback={<CheckSquare size={15} />}
                                      >
                                        <Package size={15} />
                                      </Show>
                                    </span>
                                    <span class="list-row-title">{item.name}</span>
                                    <Show when={item.qty_expr}>
                                      <span class="pill">qty: {item.qty_expr}</span>
                                    </Show>
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  class="icon-btn"
                                  title="Remove from module"
                                  aria-label={`Remove ${item.name} from ${mod().name}`}
                                  disabled={busy()}
                                  onClick={() => void handleRemoveItem(item)}
                                >
                                  <X size={15} />
                                </button>
                              </div>
                            )}
                          </For>
                        </div>
                      </Show>
                    </div>

                    <div class="editor-section">
                      <div class="section-label">Add Existing Catalog Item</div>
                      <div class="search-wrap" style={{ 'margin-bottom': '10px' }}>
                        <Search size={15} aria-hidden="true" />
                        <input
                          type="search"
                          class="search-input"
                          placeholder="Search catalog items to attach…"
                          value={itemSearch()}
                          onInput={(e) => setItemSearch(e.currentTarget.value)}
                        />
                      </div>
                      <Show
                        when={availableItems().length > 0}
                        fallback={
                          <p class="card-body">No matching unattached catalog items found.</p>
                        }
                      >
                        <div class="chip-list">
                          <For each={availableItems()}>
                            {(item) => (
                              <button
                                type="button"
                                class="chip"
                                disabled={busy()}
                                onClick={() => void handleAddItem(item)}
                              >
                                + {item.name}
                              </button>
                            )}
                          </For>
                        </div>
                      </Show>
                    </div>

                    <div class="editor-section">
                      <div class="section-label">Quick Create &amp; Attach New Item</div>
                      <form class="inline-form" onSubmit={handleCreateAndAddInline}>
                        <input
                          type="text"
                          class="text-input"
                          placeholder="New item name…"
                          value={inlineItemName()}
                          onInput={(e) => setInlineItemName(e.currentTarget.value)}
                        />
                        <select
                          class="select-input compact-select"
                          value={inlineItemKind()}
                          onChange={(e) => setInlineItemKind(e.currentTarget.value as ItemKind)}
                        >
                          <option value="pack">Pack</option>
                          <option value="task">Task</option>
                        </select>
                        <button type="submit" class="btn btn-primary btn-sm" disabled={busy()}>
                          Create &amp; Add
                        </button>
                      </form>
                    </div>
                  </div>
                )}
              </Show>
            </div>
          </Show>
        )}
      </Show>
    </section>
  );
}
