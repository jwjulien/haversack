import { CheckCircle2, Plus } from 'lucide-solid';
import { For, Show, createMemo, createSignal } from 'solid-js';
import { TripDatePicker } from '@/components/TripDatePicker';
import {
  computeBookingReminderSuggestions,
  computeProgress,
  getUrgentBookingReminders,
  groupPunchList,
  type BookingReminderSuggestion,
  type Destination,
  type Lodging,
  type Transit,
  type TripEntry,
  type Visit,
} from '@/engine';
import { focusField } from '@/lib/focus';
import type { HouseholdUser } from '@/lib/pb-catalog';
import { currentUser } from '@/lib/pocketbase';
import { BookingRemindersBanner } from './BookingRemindersBanner';
import { TripEntryRow } from './TripEntryRow';

export interface PunchListTabProps {
  trip: { start: string | null; end: string | null };
  entries: TripEntry[];
  lodgings?: Lodging[];
  transits?: Transit[];
  visits?: Visit[];
  destinations?: Destination[];
  canEdit?: boolean;
  members: HouseholdUser[];
  usersById: Map<string, HouseholdUser>;
  onToggleDone: (entry: TripEntry) => void;
  onSkip: (entry: TripEntry, reason: string) => void;
  onRestore: (entry: TripEntry) => void;
  onReassign: (entry: TripEntry, assigneeId: string | null) => void;
  onAcceptBookingReminder?: (suggestion: BookingReminderSuggestion) => Promise<void>;
  onDismissBookingReminder?: (suggestion: BookingReminderSuggestion) => Promise<void>;
  onMarkBookingEntityBooked?: (
    kind: 'lodging' | 'transit',
    entityId: string,
    confirmationNumber: string,
  ) => Promise<void>;
  onAddLateTask: (payload: {
    name: string;
    due: string | null;
    assignee: string | null;
  }) => Promise<void>;
}

function todayIsoDate(): string {
  const now = new Date();
  const y = String(now.getFullYear()).padStart(4, '0');
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function PunchListTab(props: PunchListTabProps) {
  const [assigneeFilter, setAssigneeFilter] = createSignal<string>('all');
  const [showDone, setShowDone] = createSignal(true);
  const [showSkipped, setShowSkipped] = createSignal(false);

  const [showAddTask, setShowAddTask] = createSignal(false);
  const [taskName, setTaskName] = createSignal('');
  const [taskDue, setTaskDue] = createSignal('');
  const [taskAssignee, setTaskAssignee] = createSignal('');
  const [busy, setBusy] = createSignal(false);

  const [bookedPrompt, setBookedPrompt] = createSignal<{
    kind: 'lodging' | 'transit';
    entityId: string;
    entityName: string;
  } | null>(null);
  const [bookedConf, setBookedConf] = createSignal('');
  const [bookedBusy, setBookedBusy] = createSignal(false);

  const destsById = createMemo(() => new Map((props.destinations ?? []).map((d) => [d.id, d])));

  const bookingSuggestions = createMemo(() =>
    computeBookingReminderSuggestions(
      props.trip,
      props.lodgings ?? [],
      props.transits ?? [],
      props.visits ?? [],
      destsById(),
      props.entries,
    ),
  );

  const urgentBookings = createMemo(() =>
    getUrgentBookingReminders(props.entries, todayIsoDate(), 14),
  );

  const handleToggleDoneWithPrompt = (entry: TripEntry) => {
    const becomingDone = entry.state !== 'done';
    props.onToggleDone(entry);
    if (
      becomingDone &&
      props.onMarkBookingEntityBooked &&
      entry.booking_source_id &&
      (entry.booking_source_kind === 'lodging' || entry.booking_source_kind === 'transit')
    ) {
      if (entry.booking_source_kind === 'lodging') {
        const l = (props.lodgings ?? []).find((item) => item.id === entry.booking_source_id);
        if (l && l.status === 'planned') {
          setBookedPrompt({ kind: 'lodging', entityId: l.id, entityName: l.name });
          setBookedConf(l.confirmation_number || '');
        }
      } else {
        const t = (props.transits ?? []).find((item) => item.id === entry.booking_source_id);
        if (t && t.status === 'planned') {
          setBookedPrompt({ kind: 'transit', entityId: t.id, entityName: t.title });
          setBookedConf(t.reference_number || '');
        }
      }
    }
  };

  const handleConfirmMarkBooked = async (e: SubmitEvent) => {
    e.preventDefault();
    const prompt = bookedPrompt();
    if (!prompt || !props.onMarkBookingEntityBooked) return;
    setBookedBusy(true);
    try {
      await props.onMarkBookingEntityBooked(prompt.kind, prompt.entityId, bookedConf().trim());
      setBookedPrompt(null);
      setBookedConf('');
    } finally {
      setBookedBusy(false);
    }
  };

  const taskEntries = createMemo(() => props.entries.filter((e) => e.kind === 'task'));
  const overallProgress = createMemo(() => computeProgress(taskEntries()));

  const filteredTasks = createMemo(() => {
    const me = currentUser()?.id;
    const f = assigneeFilter();
    return taskEntries().filter((e) => {
      if (!showDone() && e.state === 'done') return false;
      if (!showSkipped() && e.state === 'skipped') return false;
      if (f === 'mine') return e.assignee === me;
      if (f === 'unassigned') return !e.assignee;
      if (f !== 'all') return e.assignee === f;
      return true;
    });
  });

  const buckets = createMemo(() => groupPunchList(filteredTasks(), props.trip, todayIsoDate()));

  const handleAddTask = async (e: SubmitEvent) => {
    e.preventDefault();
    const trimmed = taskName().trim();
    if (!trimmed) return;
    setBusy(true);
    try {
      await props.onAddLateTask({
        name: trimmed,
        due: taskDue() || null,
        assignee: taskAssignee() || null,
      });
      setTaskName('');
      setTaskDue('');
      setTaskAssignee('');
      setShowAddTask(false);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div class="tab-panel">
      <Show when={props.onAcceptBookingReminder && props.onDismissBookingReminder}>
        <BookingRemindersBanner
          suggestions={bookingSuggestions()}
          urgentReminders={urgentBookings()}
          canEdit={props.canEdit}
          onAcceptSuggestion={(s) => props.onAcceptBookingReminder!(s)}
          onDismissSuggestion={(s) => props.onDismissBookingReminder!(s)}
          onMarkUrgentDone={handleToggleDoneWithPrompt}
        />
      </Show>

      <Show when={bookedPrompt()}>
        {(prompt) => (
          <form class="card booking-booked-prompt" onSubmit={(e) => void handleConfirmMarkBooked(e)}>
            <div class="booking-booked-prompt-title">
              <CheckCircle2 size={16} aria-hidden="true" />
              <span>
                Mark <strong>{prompt().entityName}</strong> as <strong>Booked</strong>?
              </span>
            </div>
            <div class="inline-form">
              <input
                type="text"
                class="text-input compact-input"
                placeholder={
                  prompt().kind === 'lodging'
                    ? 'Optional confirmation # (e.g. DNR-99182)'
                    : 'Optional reference / PNR #'
                }
                value={bookedConf()}
                onInput={(e) => setBookedConf(e.currentTarget.value)}
              />
              <button type="submit" class="btn btn-primary btn-sm" disabled={bookedBusy()}>
                {bookedBusy() ? 'Updating…' : 'Mark Booked'}
              </button>
              <button
                type="button"
                class="btn btn-sm"
                onClick={() => setBookedPrompt(null)}
              >
                Not now
              </button>
            </div>
          </form>
        )}
      </Show>

      <div class="toolbar">
        <div class="filter-group" role="group" aria-label="Filter tasks by assignee">
          <button
            type="button"
            class="chip"
            classList={{ active: assigneeFilter() === 'all' }}
            onClick={() => setAssigneeFilter('all')}
          >
            All
          </button>
          <button
            type="button"
            class="chip"
            classList={{ active: assigneeFilter() === 'mine' }}
            onClick={() => setAssigneeFilter('mine')}
          >
            Mine
          </button>
          <button
            type="button"
            class="chip"
            classList={{ active: assigneeFilter() === 'unassigned' }}
            onClick={() => setAssigneeFilter('unassigned')}
          >
            Unassigned
          </button>
          <For each={props.members}>
            {(m) => (
              <button
                type="button"
                class="chip"
                classList={{ active: assigneeFilter() === m.id }}
                onClick={() => setAssigneeFilter(m.id)}
              >
                {m.name}
              </button>
            )}
          </For>
        </div>

        <span class="pill pill-warm">
          {overallProgress().done} / {overallProgress().total} done
        </span>

        <button
          type="button"
          class="btn btn-primary btn-sm"
          onClick={() => setShowAddTask((v) => !v)}
        >
          <Plus size={15} />
          Add Task
        </button>
      </div>

      <div class="filter-group">
        <button
          type="button"
          class="chip"
          classList={{ active: showDone() }}
          onClick={() => setShowDone((v) => !v)}
        >
          Show Completed
        </button>
        <button
          type="button"
          class="chip"
          classList={{ active: showSkipped() }}
          onClick={() => setShowSkipped((v) => !v)}
        >
          Show Skipped ({overallProgress().skipped})
        </button>
      </div>

      <Show when={showAddTask()}>
        <form class="card editor-card" onSubmit={handleAddTask}>
          <h3 class="card-title">Add Ad-Hoc Task</h3>
          <div class="editor-grid">
            <div class="field">
              <label for="late-task-name">Task</label>
              <input
                ref={(el) => focusField(el)}
                id="late-task-name"
                type="text"
                required
                placeholder="e.g. Confirm campsite check-in time"
                value={taskName()}
                onInput={(e) => setTaskName(e.currentTarget.value)}
              />
            </div>
            <div class="field">
              <label for="late-task-due">Due Date (optional)</label>
              <TripDatePicker
                id="late-task-due"
                value={taskDue()}
                onChange={setTaskDue}
                tripStart={props.trip.start}
                tripEnd={props.trip.end}
              />
            </div>
            <div class="field">
              <label for="late-task-assignee">Assignee</label>
              <select
                id="late-task-assignee"
                class="select-input"
                value={taskAssignee()}
                onChange={(e) => setTaskAssignee(e.currentTarget.value)}
              >
                <option value="">Unassigned</option>
                <For each={props.members}>
                  {(m) => <option value={m.id}>{m.name}</option>}
                </For>
              </select>
            </div>
          </div>
          <div class="editor-actions">
            <button type="button" class="btn btn-sm" onClick={() => setShowAddTask(false)}>
              Cancel
            </button>
            <button type="submit" class="btn btn-primary btn-sm" disabled={busy()}>
              {busy() ? 'Adding…' : 'Add Task'}
            </button>
          </div>
        </form>
      </Show>

      <Show
        when={buckets().length > 0}
        fallback={
          <div class="card empty-state">
            {taskEntries().length === 0
              ? 'No punch-list tasks on this trip yet.'
              : 'No tasks match your current filters.'}
          </div>
        }
      >
        <div class="tree-stack">
          <For each={buckets()}>
            {(bucket) => (
              <div class="tree-group">
                <div
                  class="group-header static-header"
                  classList={{ 'bucket-overdue': bucket.key === 'overdue' }}
                >
                  <span>{bucket.label}</span>
                  <span class="pill">
                    {bucket.progress.done} / {bucket.progress.total} done
                  </span>
                </div>
                <div class="list-stack">
                  <For each={bucket.entries}>
                    {(entry) => (
                      <TripEntryRow
                        entry={entry}
                        usersById={props.usersById}
                        members={props.members}
                        showSources
                        onToggleDone={handleToggleDoneWithPrompt}
                        onSkip={props.onSkip}
                        onRestore={props.onRestore}
                        onReassign={props.onReassign}
                      />
                    )}
                  </For>
                </div>
              </div>
            )}
          </For>
        </div>
      </Show>
    </div>
  );
}
