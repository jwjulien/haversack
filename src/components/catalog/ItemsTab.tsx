import {
  Box,
  ChevronDown,
  ChevronRight,
  Package,
  PackagePlus,
  Pencil,
  Plus,
  Search,
  Trash2,
} from 'lucide-solid';
import { For, Show, createMemo, createSignal } from 'solid-js';
import type { CatalogCommand } from '@/commands';
import {
  evaluateQuantityExpr,
  type Item,
  type ItemLocation,
  type Location,
  type LocationRef,
  type Setup,
} from '@/engine';
import { focusField } from '@/lib/focus';
import type { HouseholdUser } from '@/lib/pb-catalog';
import {
  createFormDirtyTracker,
  guardNavigation,
  registerUnsavedForm,
} from '@/lib/unsaved-guard';
import { LocationSelect, formatLocationPath } from './LocationSelect';

export interface ItemsTabProps {
  items: Item[];
  locations: Location[];
  setups: Setup[];
  itemLocations: ItemLocation[];
  users: HouseholdUser[];
  onCommand: (cmd: CatalogCommand) => Promise<void>;
}

const SAMPLE_DERIVED = {
  duration_days: 5,
  nights: 4,
  people: 2,
  month: 7,
  departure_weekday: 5,
};

export function ItemsTab(props: ItemsTabProps) {
  const [search, setSearch] = createSignal('');
  const [containersOnly, setContainersOnly] = createSignal(false);
  const [collapsedIds, setCollapsedIds] = createSignal<Set<string>>(new Set());

  const [showForm, setShowForm] = createSignal(false);
  const [editingId, setEditingId] = createSignal<string | null>(null);
  const [name, setName] = createSignal('');
  const [isContainer, setIsContainer] = createSignal(false);
  const [qtyExpr, setQtyExpr] = createSignal('');
  const [tagsText, setTagsText] = createSignal('');
  const [notes, setNotes] = createSignal('');
  const [defaultLocation, setDefaultLocation] = createSignal<LocationRef | null>(null);
  const [defaultAssignee, setDefaultAssignee] = createSignal<string>('');
  const [setupLocations, setSetupLocations] = createSignal<Record<string, LocationRef | null>>({});

  const [error, setError] = createSignal<string | null>(null);
  const [busy, setBusy] = createSignal(false);
  let nameInput: HTMLInputElement | undefined;

  const locationsById = createMemo(() => new Map(props.locations.map((l) => [l.id, l])));
  const usersById = createMemo(() => new Map(props.users.map((u) => [u.id, u.name])));
  const packItems = createMemo(() => props.items.filter((i) => i.kind === 'pack'));
  const itemsById = createMemo(() => new Map(packItems().map((i) => [i.id, i])));

  const overridesByItem = createMemo(() => {
    const map = new Map<string, ItemLocation[]>();
    for (const il of props.itemLocations) {
      const arr = map.get(il.item) ?? [];
      arr.push(il);
      map.set(il.item, arr);
    }
    return map;
  });

  const filteredItems = createMemo(() => {
    const q = search().trim().toLowerCase();
    return packItems().filter((item) => {
      if (containersOnly() && !item.is_container) return false;
      if (!q) return true;
      if (item.name.toLowerCase().includes(q)) return true;
      if (item.tags?.some((t) => t.toLowerCase().includes(q))) return true;
      if (item.notes?.toLowerCase().includes(q)) return true;
      return false;
    });
  });

  const treeData = createMemo(() => {
    const items = filteredItems();
    const useHierarchy = search().trim() === '' && !containersOnly();

    if (!useHierarchy) {
      return {
        rows: items
          .slice()
          .sort((a, b) => a.name.localeCompare(b.name))
          .map((item) => ({ item, depth: 0, childCount: 0, descendantCount: 0 })),
        parentIds: new Set<string>(),
      };
    }

    const visibleById = new Map(items.map((i) => [i.id, i]));
    const childrenMap = new Map<string | null, Item[]>();

    for (const item of items) {
      const parentId =
        item.default_location?.kind === 'item' && visibleById.has(item.default_location.id)
          ? item.default_location.id
          : null;
      const list = childrenMap.get(parentId) ?? [];
      list.push(item);
      childrenMap.set(parentId, list);
    }

    for (const list of childrenMap.values()) {
      list.sort((a, b) => a.name.localeCompare(b.name));
    }

    const countDescendants = (id: string, seen: Set<string>): number => {
      let total = 0;
      for (const child of childrenMap.get(id) ?? []) {
        if (seen.has(child.id)) continue;
        seen.add(child.id);
        total += 1 + countDescendants(child.id, seen);
      }
      return total;
    };

    const parentIds = new Set<string>();
    const rows: Array<{
      item: Item;
      depth: number;
      childCount: number;
      descendantCount: number;
    }> = [];
    const visited = new Set<string>();
    const collapsed = collapsedIds();

    const walk = (parentId: string | null, depth: number) => {
      for (const item of childrenMap.get(parentId) ?? []) {
        if (visited.has(item.id)) continue;
        visited.add(item.id);
        const directChildren = childrenMap.get(item.id) ?? [];
        if (directChildren.length > 0) {
          parentIds.add(item.id);
        }
        rows.push({
          item,
          depth,
          childCount: directChildren.length,
          descendantCount: countDescendants(item.id, new Set([item.id])),
        });
        if (!collapsed.has(item.id)) {
          walk(item.id, depth + 1);
        }
      }
    };

    walk(null, 0);
    return { rows, parentIds };
  });

  const toggleCollapse = (id: string) => {
    setCollapsedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const expandAll = () => setCollapsedIds(new Set<string>());
  const collapseAll = () => setCollapsedIds(new Set(treeData().parentIds));

  const qtyPreview = createMemo(() => {
    const expr = qtyExpr().trim();
    if (!expr) return null;
    const val = evaluateQuantityExpr(expr, {}, SAMPLE_DERIVED);
    return `Sample (2 people, 4 nights) → ${val}`;
  });

  const describeRef = (ref: LocationRef | null): string => {
    if (!ref) return 'Unassigned';
    if (ref.kind === 'location') {
      return formatLocationPath(ref.id, locationsById()) || 'Location';
    }
    return itemsById().get(ref.id)?.name ?? 'Container';
  };

  const dirty = createFormDirtyTracker(() => ({
    name: name(),
    isContainer: isContainer(),
    qtyExpr: qtyExpr(),
    tagsText: tagsText(),
    notes: notes(),
    defaultLocation: defaultLocation(),
    defaultAssignee: defaultAssignee(),
    setupLocations: setupLocations(),
  }));

  const closeForm = () => {
    setShowForm(false);
    setEditingId(null);
    dirty.clearBaseline();
  };

  const openCreate = (initialDefaultLocation: LocationRef | null = null) => {
    guardNavigation(() => {
      if (
        initialDefaultLocation?.kind === 'item' &&
        collapsedIds().has(initialDefaultLocation.id)
      ) {
        setCollapsedIds((prev) => {
          const next = new Set(prev);
          next.delete(initialDefaultLocation.id);
          return next;
        });
      }
      setEditingId(null);
      setName('');
      setIsContainer(false);
      setQtyExpr('');
      setTagsText('');
      setNotes('');
      setDefaultLocation(initialDefaultLocation);
      setDefaultAssignee('');
      setSetupLocations({});
      setError(null);
      setShowForm(true);
      dirty.captureBaseline();
      focusField(nameInput);
    });
  };

  const openEdit = (item: Item) => {
    guardNavigation(() => {
      setEditingId(item.id);
      setName(item.name);
      setIsContainer(item.is_container);
      setQtyExpr(item.qty_expr ?? '');
      setTagsText((item.tags ?? []).join(', '));
      setNotes(item.notes ?? '');
      setDefaultLocation(item.default_location);
      setDefaultAssignee(item.default_assignee ?? '');

      const overrides: Record<string, LocationRef | null> = {};
      for (const il of overridesByItem().get(item.id) ?? []) {
        overrides[il.setup] = il.target;
      }
      setSetupLocations(overrides);

      setError(null);
      setShowForm(true);
      dirty.captureBaseline();
      focusField(nameInput);
    });
  };

  const setSetupOverride = (setupId: string, target: LocationRef | null) => {
    setSetupLocations((prev) => ({ ...prev, [setupId]: target }));
  };

  const saveItem = async (): Promise<boolean> => {
    setError(null);
    if (!name().trim()) {
      setError('Item name is required.');
      return false;
    }
    setBusy(true);

    const parsedTags = tagsText()
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);

    const basePayload = {
      name: name().trim(),
      kind: 'pack' as const,
      default_location: defaultLocation(),
      is_container: isContainer(),
      qty_expr: qtyExpr().trim() || null,
      notes: notes().trim(),
      tags: parsedTags,
      due_anchor: null,
      due_offset_days: null,
      default_assignee: defaultAssignee() || null,
      setup_locations: setupLocations(),
    };

    try {
      const id = editingId();
      if (id) {
        await props.onCommand({
          type: 'item.update',
          payload: { id, ...basePayload },
          summary: `Update item "${basePayload.name}"`,
        });
      } else {
        await props.onCommand({
          type: 'item.create',
          payload: basePayload,
          summary: `Create item "${basePayload.name}"`,
        });
      }
      closeForm();
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save item.');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const handleSubmit = async (e: SubmitEvent) => {
    e.preventDefault();
    await saveItem();
  };

  registerUnsavedForm({
    label: () => (editingId() ? 'Edit Item' : 'New Packing Item'),
    isDirty: () => showForm() && dirty.isDirty(),
    save: saveItem,
    discard: closeForm,
  });

  const handleDelete = async (item: Item) => {
    setError(null);
    setBusy(true);
    try {
      await props.onCommand({
        type: 'item.delete',
        payload: { id: item.id },
        summary: `Delete item "${item.name}"`,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete item.');
    } finally {
      setBusy(false);
    }
  };

  const renderForm = (inline: boolean) => (
<form class={inline ? "inline-edit-form" : "card editor-card"} onSubmit={handleSubmit}>
          <h3 class="card-title">{editingId() ? 'Edit Packing Item' : 'New Packing Item'}</h3>

          <div class="editor-grid">
            <div class="field">
              <label for="item-name">Name</label>
              <input
                ref={(el) => {
                  nameInput = el;
                  focusField(el);
                }}
                id="item-name"
                type="text"
                required
                placeholder="e.g. Toothbrush, Shave Kit, Dog Bag"
                value={name()}
                onInput={(e) => setName(e.currentTarget.value)}
              />
            </div>

            <div class="field">
              <label for="item-qty">Quantity Expression</label>
              <input
                id="item-qty"
                type="text"
                placeholder="Default: 1 (e.g. people, nights + 1)"
                value={qtyExpr()}
                onInput={(e) => setQtyExpr(e.currentTarget.value)}
              />
              <Show when={qtyPreview()}>
                {(preview) => <span class="field-hint">{preview()}</span>}
              </Show>
            </div>

            <div class="field">
              <label for="item-tags">Tags (comma-separated)</label>
              <input
                id="item-tags"
                type="text"
                placeholder="e.g. toiletries, dog, kitchen"
                value={tagsText()}
                onInput={(e) => setTagsText(e.currentTarget.value)}
              />
            </div>

            <div class="field">
              <label for="item-notes">Notes</label>
              <input
                id="item-notes"
                type="text"
                placeholder="Optional packing notes"
                value={notes()}
                onInput={(e) => setNotes(e.currentTarget.value)}
              />
            </div>
          </div>

          <div class="editor-section">
            <label class="checkbox-row">
              <input
                type="checkbox"
                checked={isContainer()}
                onChange={(e) => setIsContainer(e.currentTarget.checked)}
              />
              <span>
                <strong>Container item</strong> — other items can be packed inside this item
              </span>
            </label>

            <div class="editor-grid" style={{ 'margin-top': '12px' }}>
              <div class="field">
                <label for="item-default-loc">Default Location</label>
                <LocationSelect
                  id="item-default-loc"
                  value={defaultLocation()}
                  locations={props.locations}
                  items={props.items}
                  excludeItemId={editingId() ?? undefined}
                  onChange={setDefaultLocation}
                />
              </div>

              <div class="field">
                <label for="item-default-assignee">Default Assignee (optional)</label>
                <select
                  id="item-default-assignee"
                  class="select-input"
                  value={defaultAssignee()}
                  onChange={(e) => setDefaultAssignee(e.currentTarget.value)}
                >
                  <option value="" selected={defaultAssignee() === ''}>
                    Unassigned (Shared)
                  </option>
                  <For each={props.users}>
                    {(u) => (
                      <option value={u.id} selected={u.id === defaultAssignee()}>
                        {u.name}
                      </option>
                    )}
                  </For>
                </select>
              </div>
            </div>

            <Show when={props.setups.length > 0}>
              <div class="setup-overrides">
                <div class="section-label">Per-Setup Location Overrides</div>
                <div class="editor-grid">
                  <For each={props.setups}>
                    {(setup) => (
                      <div class="field">
                        <label for={`setup-loc-${setup.id}`}>{setup.name}</label>
                        <LocationSelect
                          id={`setup-loc-${setup.id}`}
                          value={setupLocations()[setup.id] ?? null}
                          locations={props.locations}
                          items={props.items}
                          excludeItemId={editingId() ?? undefined}
                          placeholder="Use Default Location"
                          onChange={(target) => setSetupOverride(setup.id, target)}
                        />
                      </div>
                    )}
                  </For>
                </div>
              </div>
            </Show>
          </div>

          <div class="editor-actions">
            <button type="button" class="btn btn-sm" onClick={closeForm}>
              Cancel
            </button>
            <button type="submit" class="btn btn-primary btn-sm" disabled={busy()}>
              {busy() ? 'Saving…' : 'Save Item'}
            </button>
          </div>
        </form>
  );

  return (
    <div class="tab-panel">
      <div class="toolbar">
        <div class="search-wrap">
          <Search size={16} aria-hidden="true" />
          <input
            type="search"
            class="search-input"
            placeholder="Search packing items by name, tag, or notes…"
            value={search()}
            onInput={(e) => setSearch(e.currentTarget.value)}
          />
        </div>

        <button
          type="button"
          class="chip"
          classList={{ active: containersOnly() }}
          onClick={() => setContainersOnly((v) => !v)}
        >
          Containers Only
        </button>

        <div class="header-actions">
          <Show when={treeData().parentIds.size > 0}>
            <button type="button" class="btn btn-sm" onClick={expandAll}>
              Expand All
            </button>
            <button type="button" class="btn btn-sm" onClick={collapseAll}>
              Collapse All
            </button>
          </Show>
          <button type="button" class="btn btn-primary btn-sm" onClick={() => openCreate()}>
            <Plus size={16} />
            New Item
          </button>
        </div>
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
        when={treeData().rows.length > 0}
        fallback={
          <div class="card empty-state">
            {packItems().length === 0
              ? 'No packing items in the catalog yet. Add your first item or container.'
              : 'No packing items match the current search or filter.'}
          </div>
        }
      >
        <div class="list-stack">
          <For each={treeData().rows}>
            {({ item, depth, childCount, descendantCount }) => {
              const overrideCount = () => overridesByItem().get(item.id)?.length ?? 0;
              const isCollapsed = () => collapsedIds().has(item.id);
              const hasAnyNesting = () => treeData().parentIds.size > 0;
              return (
                <Show when={showForm() && editingId() === item.id} fallback={
                <div
                  class="list-row"
                  style={{
                    'padding-left': hasAnyNesting() ? `${12 + depth * 24}px` : undefined,
                  }}
                >
                  <div class="list-row-title-line" style={{ 'min-width': 0, flex: 1 }}>
                    <Show when={hasAnyNesting()}>
                      <Show
                        when={childCount > 0}
                        fallback={<span style={{ width: '36px', 'flex-shrink': 0 }} />}
                      >
                        <button
                          type="button"
                          class="icon-btn"
                          aria-label={
                            isCollapsed() ? `Expand ${item.name}` : `Collapse ${item.name}`
                          }
                          aria-expanded={!isCollapsed()}
                          onClick={() => toggleCollapse(item.id)}
                        >
                          <Show when={isCollapsed()} fallback={<ChevronDown size={16} />}>
                            <ChevronRight size={16} />
                          </Show>
                        </button>
                      </Show>
                    </Show>

                    <div class="list-row-main">
                      <div class="list-row-title-line">
                        <span class="kind-icon" aria-hidden="true">
                          <Show when={item.is_container} fallback={<Package size={16} />}>
                            <Box size={16} />
                          </Show>
                        </span>
                        <span class="list-row-title">{item.name}</span>
                        <Show when={item.is_container}>
                          <span class="pill pill-warm">Container</span>
                        </Show>
                        <Show when={childCount > 0 && isCollapsed()}>
                          <span class="pill">{descendantCount} nested</span>
                        </Show>
                        <Show when={item.qty_expr}>
                          <span class="pill">qty: {item.qty_expr}</span>
                        </Show>
                        <Show when={item.default_assignee}>
                          {(uid) => (
                            <span class="pill">{usersById().get(uid()) ?? 'Assigned'}</span>
                          )}
                        </Show>
                      </div>
                      <div class="list-row-sub">
                        <span>
                          Default: {describeRef(item.default_location)}
                          {overrideCount() > 0 ? ` · ${overrideCount()} setup override(s)` : ''}
                        </span>
                        <Show when={(item.tags?.length ?? 0) > 0}>
                          <span> · {item.tags!.join(', ')}</span>
                        </Show>
                      </div>
                    </div>
                  </div>
                  <div class="list-row-actions">
                    <Show when={item.is_container}>
                      <button
                        type="button"
                        class="icon-btn"
                        title={`Add item to ${item.name}`}
                        aria-label={`Add item to ${item.name}`}
                        onClick={() => openCreate({ kind: 'item', id: item.id })}
                      >
                        <PackagePlus size={16} />
                      </button>
                    </Show>
                    <button
                      type="button"
                      class="icon-btn"
                      title="Edit item"
                      aria-label={`Edit ${item.name}`}
                      onClick={() => openEdit(item)}
                    >
                      <Pencil size={16} />
                    </button>
                    <button
                      type="button"
                      class="icon-btn"
                      title="Delete item"
                      aria-label={`Delete ${item.name}`}
                      disabled={busy()}
                      onClick={() => handleDelete(item)}
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                </div>
                }>{renderForm(true)}</Show>
              );
            }}
          </For>
        </div>
      </Show>
    </div>
  );
}
