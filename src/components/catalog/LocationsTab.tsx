import { ChevronDown, ChevronRight, FolderPlus, Pencil, Plus, Trash2 } from 'lucide-solid';
import { For, Show, createMemo, createSignal } from 'solid-js';
import type { CatalogCommand } from '@/commands';
import type { Location } from '@/engine';
import { focusField } from '@/lib/focus';
import {
  createFormDirtyTracker,
  guardNavigation,
  registerUnsavedForm,
} from '@/lib/unsaved-guard';
import { formatLocationPath } from './LocationSelect';

export interface LocationsTabProps {
  locations: Location[];
  onCommand: (cmd: CatalogCommand) => Promise<void>;
}

interface FlattenedLocation {
  location: Location;
  depth: number;
  childCount: number;
  descendantCount: number;
}

export function LocationsTab(props: LocationsTabProps) {
  const [editingId, setEditingId] = createSignal<string | null>(null);
  const [showForm, setShowForm] = createSignal(false);
  const [name, setName] = createSignal('');
  const [parent, setParent] = createSignal<string | null>(null);
  const [sortOrder, setSortOrder] = createSignal(0);
  const [collapsedIds, setCollapsedIds] = createSignal<Set<string>>(new Set());
  const [error, setError] = createSignal<string | null>(null);
  const [busy, setBusy] = createSignal(false);
  let nameInput: HTMLInputElement | undefined;

  const byId = createMemo(() => new Map(props.locations.map((l) => [l.id, l])));

  const treeData = createMemo(() => {
    const childrenMap = new Map<string | null, Location[]>();
    for (const loc of props.locations) {
      const key = loc.parent && byId().has(loc.parent) ? loc.parent : null;
      const list = childrenMap.get(key) ?? [];
      list.push(loc);
      childrenMap.set(key, list);
    }

    for (const list of childrenMap.values()) {
      list.sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name));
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
    const result: FlattenedLocation[] = [];
    const visited = new Set<string>();
    const collapsed = collapsedIds();

    const walk = (parentId: string | null, depth: number) => {
      for (const loc of childrenMap.get(parentId) ?? []) {
        if (visited.has(loc.id)) continue;
        visited.add(loc.id);
        const directChildren = childrenMap.get(loc.id) ?? [];
        if (directChildren.length > 0) {
          parentIds.add(loc.id);
        }
        result.push({
          location: loc,
          depth,
          childCount: directChildren.length,
          descendantCount: countDescendants(loc.id, new Set([loc.id])),
        });
        if (!collapsed.has(loc.id)) {
          walk(loc.id, depth + 1);
        }
      }
    };

    walk(null, 0);
    return { rows: result, parentIds };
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

  const dirty = createFormDirtyTracker(() => ({
    name: name(),
    parent: parent(),
    sortOrder: sortOrder(),
  }));

  const closeForm = () => {
    setShowForm(false);
    setEditingId(null);
    dirty.clearBaseline();
  };

  const openCreate = (parentId: string | null = null) => {
    guardNavigation(() => {
      if (parentId && collapsedIds().has(parentId)) {
        setCollapsedIds((prev) => {
          const next = new Set(prev);
          next.delete(parentId);
          return next;
        });
      }
      setEditingId(null);
      setName('');
      setParent(parentId);
      setSortOrder(0);
      setError(null);
      setShowForm(true);
      dirty.captureBaseline();
      focusField(nameInput);
    });
  };

  const openEdit = (loc: Location) => {
    guardNavigation(() => {
      setEditingId(loc.id);
      setName(loc.name);
      setParent(loc.parent);
      setSortOrder(loc.sort_order);
      setError(null);
      setShowForm(true);
      dirty.captureBaseline();
      focusField(nameInput);
    });
  };

  const saveLocation = async (): Promise<boolean> => {
    setError(null);
    if (!name().trim()) {
      setError('Location name is required.');
      return false;
    }
    setBusy(true);
    try {
      const id = editingId();
      if (id) {
        await props.onCommand({
          type: 'location.update',
          payload: {
            id,
            name: name().trim(),
            parent: parent(),
            sort_order: sortOrder(),
          },
          summary: `Update location "${name().trim()}"`,
        });
      } else {
        await props.onCommand({
          type: 'location.create',
          payload: {
            name: name().trim(),
            parent: parent(),
            sort_order: sortOrder(),
          },
          summary: `Create location "${name().trim()}"`,
        });
      }
      closeForm();
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save location.');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const handleSubmit = async (e: SubmitEvent) => {
    e.preventDefault();
    await saveLocation();
  };

  registerUnsavedForm({
    label: () => (editingId() ? 'Edit Location' : 'New Location'),
    isDirty: () => showForm() && dirty.isDirty(),
    save: saveLocation,
    discard: closeForm,
  });

  const handleDelete = async (loc: Location) => {
    setError(null);
    setBusy(true);
    try {
      await props.onCommand({
        type: 'location.delete',
        payload: { id: loc.id },
        summary: `Delete location "${loc.name}"`,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete location.');
    } finally {
      setBusy(false);
    }
  };

  const renderForm = (inline: boolean) => (
    <form class={inline ? 'inline-edit-form' : 'card editor-card'} onSubmit={handleSubmit}>
      <h3 class="card-title">{editingId() ? 'Edit Location' : 'New Location'}</h3>
      <div class="editor-grid">
        <div class="field">
          <label for="loc-name">Name</label>
          <input
            ref={(el) => {
              nameInput = el;
              focusField(el);
            }}
            id="loc-name"
            type="text"
            required
            placeholder="e.g. Truck, Back Seat, Bathroom Cabinet"
            value={name()}
            onInput={(e) => setName(e.currentTarget.value)}
          />
        </div>

        <div class="field">
          <label for="loc-parent">Parent Location</label>
          <select
            id="loc-parent"
            class="select-input"
            value={parent() ?? ''}
            onChange={(e) => setParent(e.currentTarget.value || null)}
          >
            <option value="">None (Root location)</option>
            <For each={props.locations}>
              {(loc) => <option value={loc.id}>{formatLocationPath(loc.id, byId())}</option>}
            </For>
          </select>
        </div>

        <div class="field">
          <label for="loc-order">Sort Order</label>
          <input
            id="loc-order"
            type="number"
            value={sortOrder()}
            onInput={(e) => setSortOrder(Number(e.currentTarget.value) || 0)}
          />
        </div>
      </div>

      <div class="editor-actions">
        <button type="button" class="btn btn-sm" onClick={closeForm}>
          Cancel
        </button>
        <button type="submit" class="btn btn-primary btn-sm" disabled={busy()}>
          {busy() ? 'Saving…' : 'Save Location'}
        </button>
      </div>
    </form>
  );

  return (
    <div class="tab-panel">
      <div class="toolbar">
        <p class="toolbar-hint">
          Organize physical storage areas as a tree (e.g. Truck › Back Seat, Trailer › Basement).
        </p>
        <div class="header-actions">
          <Show when={treeData().parentIds.size > 0}>
            <button type="button" class="btn btn-sm" onClick={expandAll}>
              Expand All
            </button>
            <button type="button" class="btn btn-sm" onClick={collapseAll}>
              Collapse All
            </button>
          </Show>
          <button type="button" class="btn btn-primary btn-sm" onClick={() => openCreate(null)}>
            <Plus size={16} />
            New Location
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
            No locations yet. Add a root location like Truck or Trailer.
          </div>
        }
      >
        <div class="list-stack">
          <For each={treeData().rows}>
            {({ location, depth, childCount, descendantCount }) => {
              const isCollapsed = () => collapsedIds().has(location.id);
              return (
                <Show
                  when={showForm() && editingId() === location.id}
                  fallback={
                    <div class="list-row" style={{ 'padding-left': `${12 + depth * 24}px` }}>
                      <div class="list-row-title-line" style={{ 'min-width': 0, flex: 1 }}>
                        <Show
                          when={childCount > 0}
                          fallback={<span style={{ width: '36px', 'flex-shrink': 0 }} />}
                        >
                          <button
                            type="button"
                            class="icon-btn"
                            aria-label={
                              isCollapsed()
                                ? `Expand ${location.name}`
                                : `Collapse ${location.name}`
                            }
                            aria-expanded={!isCollapsed()}
                            onClick={() => toggleCollapse(location.id)}
                          >
                            <Show when={isCollapsed()} fallback={<ChevronDown size={16} />}>
                              <ChevronRight size={16} />
                            </Show>
                          </button>
                        </Show>

                        <div class="list-row-main">
                          <div class="list-row-title-line">
                            <span class="list-row-title">{location.name}</span>
                            <Show when={childCount > 0 && isCollapsed()}>
                              <span class="pill">{descendantCount} nested</span>
                            </Show>
                          </div>
                          <div class="list-row-sub">
                            {depth > 0 ? formatLocationPath(location.id, byId()) : 'Root'} · Order{' '}
                            {location.sort_order}
                          </div>
                        </div>
                      </div>
                      <div class="list-row-actions">
                        <button
                          type="button"
                          class="icon-btn"
                          title="Add child location"
                          aria-label={`Add child under ${location.name}`}
                          onClick={() => openCreate(location.id)}
                        >
                          <FolderPlus size={16} />
                        </button>
                        <button
                          type="button"
                          class="icon-btn"
                          title="Edit location"
                          aria-label={`Edit ${location.name}`}
                          onClick={() => openEdit(location)}
                        >
                          <Pencil size={16} />
                        </button>
                        <button
                          type="button"
                          class="icon-btn"
                          title="Delete location"
                          aria-label={`Delete ${location.name}`}
                          disabled={busy()}
                          onClick={() => handleDelete(location)}
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                    </div>
                  }
                >
                  {renderForm(true)}
                </Show>
              );
            }}
          </For>
        </div>
      </Show>
    </div>
  );
}
