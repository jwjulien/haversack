import { CalendarClock, Check, ExternalLink, RotateCcw, Slash } from 'lucide-solid';
import { For, Show, createSignal } from 'solid-js';
import { formatBookingOpenTime, type TripEntry } from '@/engine';
import { focusField } from '@/lib/focus';
import type { HouseholdUser } from '@/lib/pb-catalog';

export interface TripEntryRowProps {
  entry: TripEntry;
  usersById: Map<string, HouseholdUser>;
  members?: HouseholdUser[];
  showLocationBreadcrumb?: boolean;
  showSources?: boolean;
  onToggleDone: (entry: TripEntry) => void;
  onSkip: (entry: TripEntry, reason: string) => void;
  onRestore: (entry: TripEntry) => void;
  onReassign?: (entry: TripEntry, assigneeId: string | null) => void;
}

export function TripEntryRow(props: TripEntryRowProps) {
  const [skipping, setSkipping] = createSignal(false);
  const [reason, setReason] = createSignal(props.entry.skip_reason ?? '');

  const updatedByName = () => {
    const id = props.entry.updated_by;
    if (!id) return null;
    return props.usersById.get(id)?.name ?? null;
  };

  const confirmSkip = (e: SubmitEvent) => {
    e.preventDefault();
    props.onSkip(props.entry, reason().trim());
    setSkipping(false);
  };

  return (
    <div
      class="entry-row"
      classList={{
        'entry-done': props.entry.state === 'done',
        'entry-skipped': props.entry.state === 'skipped',
      }}
    >
      <button
        type="button"
        class="check-btn"
        classList={{ checked: props.entry.state === 'done' }}
        aria-label={
          props.entry.state === 'done'
            ? `Mark ${props.entry.name} pending`
            : `Mark ${props.entry.name} done`
        }
        onClick={() => props.onToggleDone(props.entry)}
      >
        <Show when={props.entry.state === 'done'}>
          <Check size={16} />
        </Show>
      </button>

      <div class="entry-main">
        <div class="list-row-title-line">
          <span class="entry-name">{props.entry.name}</span>
          <Show when={props.entry.qty > 1}>
            <span class="pill">×{props.entry.qty}</span>
          </Show>
          <Show when={props.entry.booking_source_id}>
            <span class="pill pill-accent">
              <CalendarClock size={11} style={{ 'margin-right': '4px' }} aria-hidden="true" />
              Booking
            </span>
          </Show>
          <Show when={props.entry.added_late && !props.entry.booking_source_id}>
            <span class="pill pill-warm">Added late</span>
          </Show>
          <Show when={props.entry.kind === 'task' && props.entry.due}>
            <span class="pill">{props.entry.due}</span>
          </Show>
          <Show when={props.entry.booking_open_time}>
            {(t) => <span class="pill">Opens {formatBookingOpenTime(t())}</span>}
          </Show>
          <Show when={props.entry.booking_url}>
            {(url) => (
              <a
                href={url()}
                target="_blank"
                rel="noopener noreferrer"
                class="pill pill-link"
                title="Open booking page"
                onClick={(e) => e.stopPropagation()}
              >
                Book <ExternalLink size={10} style={{ 'margin-left': '3px' }} aria-hidden="true" />
              </a>
            )}
          </Show>
          <Show when={props.entry.state === 'skipped'}>
            <span class="pill">
              Skipped{props.entry.skip_reason ? `: ${props.entry.skip_reason}` : ''}
            </span>
          </Show>
        </div>

        <div class="list-row-sub">
          <Show when={props.showLocationBreadcrumb && props.entry.location_path.length > 0}>
            <span>{props.entry.location_path.join(' › ')}</span>
          </Show>
          <Show when={props.showSources && props.entry.sources.length > 0}>
            <span>
              {props.showLocationBreadcrumb && props.entry.location_path.length > 0 ? ' · ' : ''}
              {props.entry.sources.join(', ')}
            </span>
          </Show>
          <Show when={updatedByName() && props.entry.state !== 'pending'}>
            <span> · {updatedByName()}</span>
          </Show>
        </div>

        <Show when={skipping()}>
          <form class="inline-form" style={{ 'margin-top': '8px' }} onSubmit={confirmSkip}>
            <input
              ref={(el) => focusField(el)}
              type="text"
              class="text-input compact-input"
              placeholder="Optional skip reason (e.g. Forecast is dry)"
              value={reason()}
              onInput={(e) => setReason(e.currentTarget.value)}
            />
            <button type="submit" class="btn btn-sm">
              Skip
            </button>
            <button type="button" class="btn btn-sm" onClick={() => setSkipping(false)}>
              Cancel
            </button>
          </form>
        </Show>
      </div>

      <div class="entry-actions">
        <Show when={props.onReassign && props.members && props.members.length > 0}>
          <select
            class="select-input compact-select"
            aria-label={`Assignee for ${props.entry.name}`}
            value={props.entry.assignee ?? ''}
            onChange={(e) => props.onReassign?.(props.entry, e.currentTarget.value || null)}
          >
            <option value="" selected={!props.entry.assignee}>
              Unassigned
            </option>
            <For each={props.members}>
              {(m) => (
                <option value={m.id} selected={m.id === props.entry.assignee}>
                  {m.name}
                </option>
              )}
            </For>
          </select>
        </Show>

        <Show
          when={props.entry.state === 'skipped'}
          fallback={
            <button
              type="button"
              class="icon-btn"
              title="Skip item"
              aria-label={`Skip ${props.entry.name}`}
              onClick={() => setSkipping((v) => !v)}
            >
              <Slash size={15} />
            </button>
          }
        >
          <button
            type="button"
            class="icon-btn"
            title="Restore to pending"
            aria-label={`Restore ${props.entry.name}`}
            onClick={() => props.onRestore(props.entry)}
          >
            <RotateCcw size={15} />
          </button>
        </Show>
      </div>
    </div>
  );
}
