import { FolderPlus, Pencil, Plus, Trash2 } from 'lucide-solid';
import { For, Show, createMemo, createSignal } from 'solid-js';
import type { CatalogCommand } from '@/commands';
import type { Location } from '@/engine';
import { focusField } from '@/lib/focus';
import { formatLocationPath } from './LocationSelect';

export interface LocationsTabProps {
  locations: Location[];
  onCommand: (cmd: CatalogCommand) => Promise<void>;
}

interface FlattenedLocation {
  location: Location;
  depth: number;
}

export function LocationsTab(props: LocationsTabProps) {
  const [editingId, setEditingId] = createSignal<string | null>(null);
  const [showForm, setShowForm] = createSignal(false);
  const [name, setName] = createSignal('');
  const [parent, setParent] = createSignal<string | null>(null);
  const [sortOrder, setSortOrder] = createSignal(0);
  const [error, setError] = createSignal<string | null>(null);
  const [busy, setBusy] = createSignal(false);
  let nameInput: HTMLInputElement | undefined;

  const byId = createMemo(() => new Map(props.locations.map((l) => [l.id, l])));

  const flattened = createMemo<FlattenedLocation[]>(() => {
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

    const result: FlattenedLocation[] = [];
    const visited = new Set<string>();

    const walk = (parentId: string | null, depth: number) => {
      for (const loc of childrenMap.get(parentId) ?? []) {
        if (visited.has(loc.id)) continue;
        visited.add(loc.id);
        result.push({ location: loc, depth });
        walk(loc.id, depth + 1);
      }
    };

    walk(null, 0);
    return result;
  });

  const openCreate = (parentId: string | null = null) => {
    setEditingId(null);
    setName('');
    setParent(parentId);
    setSortOrder(0);
    setError(null);
    setShowForm(true);
    focusField(nameInput);
  };

  const openEdit = (loc: Location) => {
    setEditingId(loc.id);
    setName(loc.name);
    setParent(loc.parent);
    setSortOrder(loc.sort_order);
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
      setShowForm(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save location.');
    } finally {
      setBusy(false);
    }
  };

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

  return (
    <div class="tab-panel">
      <div class="toolbar">
        <p class="toolbar-hint">
          Organize physical storage areas as a tree (e.g. Truck › Back Seat, Trailer › Basement).
        </p>
        <button type="button" class="btn btn-primary btn-sm" onClick={() => openCreate(null)}>
          <Plus size={16} />
          New Location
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
                  {(loc) => (
                    <option value={loc.id}>{formatLocationPath(loc.id, byId())}</option>
                  )}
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
            <button type="button" class="btn btn-sm" onClick={() => setShowForm(false)}>
              Cancel
            </button>
            <button type="submit" class="btn btn-primary btn-sm" disabled={busy()}>
              {busy() ? 'Saving…' : 'Save Location'}
            </button>
          </div>
        </form>
      </Show>

      <Show
        when={flattened().length > 0}
        fallback={
          <div class="card empty-state">
            No locations yet. Add a root location like Truck or Trailer.
          </div>
        }
      >
        <div class="list-stack">
          <For each={flattened()}>
            {({ location, depth }) => (
              <div class="list-row" style={{ 'padding-left': `${16 + depth * 24}px` }}>
                <div class="list-row-main">
                  <div class="list-row-title">{location.name}</div>
                  <div class="list-row-sub">
                    {depth > 0 ? formatLocationPath(location.id, byId()) : 'Root'} · Order{' '}
                    {location.sort_order}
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
            )}
          </For>
        </div>
      </Show>
    </div>
  );
}
