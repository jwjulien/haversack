import { CheckSquare, Pencil, Plus, Search, Trash2 } from 'lucide-solid';
import { For, Show, createMemo, createSignal } from 'solid-js';
import type { CatalogCommand } from '@/commands';
import type { DueAnchor, Item } from '@/engine';
import { focusField } from '@/lib/focus';
import type { HouseholdUser } from '@/lib/pb-catalog';
import {
  createFormDirtyTracker,
  guardNavigation,
  registerUnsavedForm,
} from '@/lib/unsaved-guard';

export interface TasksTabProps {
  items: Item[];
  users: HouseholdUser[];
  onCommand: (cmd: CatalogCommand) => Promise<void>;
}

export function TasksTab(props: TasksTabProps) {
  const [search, setSearch] = createSignal('');
  const [showForm, setShowForm] = createSignal(false);
  const [editingId, setEditingId] = createSignal<string | null>(null);
  const [name, setName] = createSignal('');
  const [dueAnchor, setDueAnchor] = createSignal<DueAnchor | ''>('departure');
  const [dueOffsetDays, setDueOffsetDays] = createSignal('');
  const [defaultAssignee, setDefaultAssignee] = createSignal('');
  const [tagsText, setTagsText] = createSignal('');
  const [notes, setNotes] = createSignal('');
  const [error, setError] = createSignal<string | null>(null);
  const [busy, setBusy] = createSignal(false);
  let nameInput: HTMLInputElement | undefined;

  const usersById = createMemo(() => new Map(props.users.map((u) => [u.id, u.name])));

  const tasks = createMemo(() => props.items.filter((i) => i.kind === 'task'));

  const filteredTasks = createMemo(() => {
    const q = search().trim().toLowerCase();
    return tasks()
      .filter((task) => {
        if (!q) return true;
        if (task.name.toLowerCase().includes(q)) return true;
        if (task.tags?.some((t) => t.toLowerCase().includes(q))) return true;
        if (task.notes?.toLowerCase().includes(q)) return true;
        return false;
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  });

  const dirty = createFormDirtyTracker(() => ({
    name: name(),
    dueAnchor: dueAnchor(),
    dueOffsetDays: dueOffsetDays(),
    defaultAssignee: defaultAssignee(),
    tagsText: tagsText(),
    notes: notes(),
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
      setDueAnchor('departure');
      setDueOffsetDays('');
      setDefaultAssignee('');
      setTagsText('');
      setNotes('');
      setError(null);
      setShowForm(true);
      dirty.captureBaseline();
      focusField(nameInput);
    });
  };

  const openEdit = (task: Item) => {
    guardNavigation(() => {
      setEditingId(task.id);
      setName(task.name);
      setDueAnchor(task.due_anchor ?? '');
      setDueOffsetDays(task.due_offset_days !== null ? String(task.due_offset_days) : '');
      setDefaultAssignee(task.default_assignee ?? '');
      setTagsText((task.tags ?? []).join(', '));
      setNotes(task.notes ?? '');
      setError(null);
      setShowForm(true);
      dirty.captureBaseline();
      focusField(nameInput);
    });
  };

  const saveTask = async (): Promise<boolean> => {
    setError(null);
    if (!name().trim()) {
      setError('Task name is required.');
      return false;
    }
    setBusy(true);

    const parsedTags = tagsText()
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);

    const offsetRaw = dueOffsetDays().trim();
    const parsedOffset = offsetRaw === '' ? null : Number(offsetRaw);

    const payload = {
      name: name().trim(),
      kind: 'task' as const,
      default_location: null,
      is_container: false,
      qty_expr: null,
      notes: notes().trim(),
      tags: parsedTags,
      due_anchor: dueAnchor() ? (dueAnchor() as DueAnchor) : null,
      due_offset_days:
        parsedOffset !== null && Number.isFinite(parsedOffset) ? Math.trunc(parsedOffset) : null,
      default_assignee: defaultAssignee() || null,
    };

    try {
      const id = editingId();
      if (id) {
        await props.onCommand({
          type: 'item.update',
          payload: { id, ...payload },
          summary: `Update task "${payload.name}"`,
        });
      } else {
        await props.onCommand({
          type: 'item.create',
          payload,
          summary: `Create task "${payload.name}"`,
        });
      }
      closeForm();
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save task.');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const handleSubmit = async (e: SubmitEvent) => {
    e.preventDefault();
    await saveTask();
  };

  registerUnsavedForm({
    label: () => (editingId() ? 'Edit Task' : 'New Reusable Task'),
    isDirty: () => showForm() && dirty.isDirty(),
    save: saveTask,
    discard: closeForm,
  });

  const handleDelete = async (task: Item) => {
    setError(null);
    setBusy(true);
    try {
      await props.onCommand({
        type: 'item.delete',
        payload: { id: task.id },
        summary: `Delete task "${task.name}"`,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete task.');
    } finally {
      setBusy(false);
    }
  };

  const describeSchedule = (task: Item): string => {
    if (!task.due_anchor) return 'Unscheduled';
    const offset = task.due_offset_days ?? 0;
    const anchorLabel = task.due_anchor === 'departure' ? 'departure' : 'return';
    if (offset === 0) return `Day of ${anchorLabel}`;
    if (offset < 0) return `${Math.abs(offset)}d before ${anchorLabel}`;
    return `${offset}d after ${anchorLabel}`;
  };

  const renderForm = (inline: boolean) => (
    <form class={inline ? 'inline-edit-form' : 'card editor-card'} onSubmit={handleSubmit}>
      <h3 class="card-title">{editingId() ? 'Edit Task' : 'New Reusable Task'}</h3>

      <div class="editor-grid">
        <div class="field">
          <label for="task-name">Task Name</label>
          <input
            ref={(el) => {
              nameInput = el;
              focusField(el);
            }}
            id="task-name"
            type="text"
            required
            placeholder="e.g. Schedule Mail Hold, Dump Holding Tanks"
            value={name()}
            onInput={(e) => setName(e.currentTarget.value)}
          />
        </div>

        <div class="field">
          <label for="task-anchor">Due Anchor</label>
          <select
            id="task-anchor"
            class="select-input"
            value={dueAnchor()}
            onChange={(e) => setDueAnchor(e.currentTarget.value as DueAnchor | '')}
          >
            <option value="">No due date</option>
            <option value="departure">Relative to Departure</option>
            <option value="return">Relative to Return</option>
          </select>
        </div>

        <div class="field">
          <label for="task-offset">Offset (days)</label>
          <input
            id="task-offset"
            type="number"
            placeholder="-7 = 7 days before, 0 = day of"
            value={dueOffsetDays()}
            onInput={(e) => setDueOffsetDays(e.currentTarget.value)}
          />
        </div>

        <div class="field">
          <label for="task-assignee">Default Assignee</label>
          <select
            id="task-assignee"
            class="select-input"
            value={defaultAssignee()}
            onChange={(e) => setDefaultAssignee(e.currentTarget.value)}
          >
            <option value="">Unassigned</option>
            <For each={props.users}>
              {(user) => <option value={user.id}>{user.name}</option>}
            </For>
          </select>
        </div>

        <div class="field">
          <label for="task-tags">Tags (comma-separated)</label>
          <input
            id="task-tags"
            type="text"
            placeholder="e.g. house, trailer, pre-flight"
            value={tagsText()}
            onInput={(e) => setTagsText(e.currentTarget.value)}
          />
        </div>

        <div class="field">
          <label for="task-notes">Notes</label>
          <input
            id="task-notes"
            type="text"
            placeholder="Optional execution notes"
            value={notes()}
            onInput={(e) => setNotes(e.currentTarget.value)}
          />
        </div>
      </div>

      <div class="editor-actions">
        <button type="button" class="btn btn-sm" onClick={closeForm}>
          Cancel
        </button>
        <button type="submit" class="btn btn-primary btn-sm" disabled={busy()}>
          {busy() ? 'Saving…' : 'Save Task'}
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
            placeholder="Search reusable tasks by name, tag, or notes…"
            value={search()}
            onInput={(e) => setSearch(e.currentTarget.value)}
          />
        </div>

        <button type="button" class="btn btn-primary btn-sm" onClick={openCreate}>
          <Plus size={16} />
          New Task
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
        when={filteredTasks().length > 0}
        fallback={
          <div class="card empty-state">
            {tasks().length === 0
              ? 'No reusable tasks yet. Add recurring pre- or post-trip chores here (one-off trip tasks can be added directly on a trip’s Punch List).'
              : 'No tasks match the current search.'}
          </div>
        }
      >
        <div class="list-stack">
          <For each={filteredTasks()}>
            {(task) => (
              <Show
                when={showForm() && editingId() === task.id}
                fallback={
                  <div class="list-row">
                    <div class="list-row-main">
                      <div class="list-row-title-line">
                        <span class="kind-icon" aria-hidden="true">
                          <CheckSquare size={16} />
                        </span>
                        <span class="list-row-title">{task.name}</span>
                        <span class="pill pill-warm">{describeSchedule(task)}</span>
                        <Show when={task.default_assignee}>
                          {(uid) => (
                            <span class="pill">{usersById().get(uid()) ?? 'Assigned'}</span>
                          )}
                        </Show>
                      </div>
                      <Show when={(task.tags?.length ?? 0) > 0 || task.notes}>
                        <div class="list-row-sub">
                          {task.tags && task.tags.length > 0 ? task.tags.join(', ') : ''}
                          {task.tags && task.tags.length > 0 && task.notes ? ' · ' : ''}
                          {task.notes ?? ''}
                        </div>
                      </Show>
                    </div>
                    <div class="list-row-actions">
                      <button
                        type="button"
                        class="icon-btn"
                        title="Edit task"
                        aria-label={`Edit ${task.name}`}
                        onClick={() => openEdit(task)}
                      >
                        <Pencil size={16} />
                      </button>
                      <button
                        type="button"
                        class="icon-btn"
                        title="Delete task"
                        aria-label={`Delete ${task.name}`}
                        disabled={busy()}
                        onClick={() => void handleDelete(task)}
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </div>
                }
              >
                {renderForm(true)}
              </Show>
            )}
          </For>
        </div>
      </Show>
    </div>
  );
}
