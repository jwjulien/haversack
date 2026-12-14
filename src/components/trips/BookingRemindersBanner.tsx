import { AlertTriangle, CalendarClock, Check, ExternalLink, Plus, X } from 'lucide-solid';
import { For, Show, createSignal } from 'solid-js';
import {
  formatBookingOpenTime,
  type BookingReminderSuggestion,
  type TripEntry,
  type UrgentBookingReminder,
} from '@/engine';

export interface BookingRemindersBannerProps {
  suggestions: BookingReminderSuggestion[];
  urgentReminders?: UrgentBookingReminder[];
  canEdit?: boolean;
  onAcceptSuggestion: (suggestion: BookingReminderSuggestion) => Promise<void>;
  onDismissSuggestion: (suggestion: BookingReminderSuggestion) => Promise<void>;
  onMarkUrgentDone?: (entry: TripEntry) => void;
  onOpenPunchList?: () => void;
}

function formatDueBadge(daysUntilDue: number, due: string | null): string {
  if (daysUntilDue < 0) {
    const overdueDays = Math.abs(daysUntilDue);
    return overdueDays === 1 ? `Overdue by 1 day (${due})` : `Overdue by ${overdueDays} days (${due})`;
  }
  if (daysUntilDue === 0) return `Opens today (${due})`;
  if (daysUntilDue === 1) return `Opens tomorrow (${due})`;
  return `In ${daysUntilDue} days (${due})`;
}

export function BookingRemindersBanner(props: BookingRemindersBannerProps) {
  const [busyKey, setBusyKey] = createSignal<string | null>(null);
  const [error, setError] = createSignal<string | null>(null);

  const canEdit = () => props.canEdit !== false;

  const handleAccept = async (suggestion: BookingReminderSuggestion) => {
    setError(null);
    setBusyKey(suggestion.key);
    try {
      await props.onAcceptSuggestion(suggestion);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add booking reminder.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleDismiss = async (suggestion: BookingReminderSuggestion) => {
    setError(null);
    setBusyKey(suggestion.key);
    try {
      await props.onDismissSuggestion(suggestion);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to dismiss booking reminder.');
    } finally {
      setBusyKey(null);
    }
  };

  const urgentList = () => props.urgentReminders ?? [];

  return (
    <Show when={urgentList().length > 0 || props.suggestions.length > 0}>
      <div class="booking-banner-stack">
        <Show when={error()}>
          <div class="error-banner">{error()}</div>
        </Show>

        {/* Urgent Booking Windows (overdue or due within 14 days) */}
        <Show when={urgentList().length > 0}>
          <div class="card booking-urgent-card">
            <div class="booking-urgent-header">
              <div class="booking-urgent-title">
                <AlertTriangle size={16} aria-hidden="true" />
                <span>
                  Urgent Booking {urgentList().length === 1 ? 'Window' : 'Windows'} ({urgentList().length})
                </span>
              </div>
              <Show when={props.onOpenPunchList}>
                <button
                  type="button"
                  class="btn btn-sm"
                  onClick={() => props.onOpenPunchList?.()}
                >
                  Open Punch List
                </button>
              </Show>
            </div>
            <div class="booking-urgent-list">
              <For each={urgentList()}>
                {(item) => {
                  const openTimeLabel = () => formatBookingOpenTime(item.entry.booking_open_time);
                  return (
                    <div class="booking-urgent-row">
                      <div class="booking-urgent-main">
                        <span class="booking-urgent-name">{item.entry.name}</span>
                        <div class="chip-list">
                          <span
                            class="pill"
                            classList={{
                              'pill-danger': item.urgency === 'overdue',
                              'pill-warm': item.urgency === 'upcoming',
                            }}
                          >
                            {formatDueBadge(item.daysUntilDue, item.entry.due)}
                          </span>
                          <Show when={openTimeLabel()}>
                            {(t) => <span class="pill">Opens {t()}</span>}
                          </Show>
                        </div>
                      </div>
                      <div class="booking-banner-actions">
                        <Show when={item.entry.booking_url}>
                          {(url) => (
                            <a
                              href={url()}
                              target="_blank"
                              rel="noopener noreferrer"
                              class="btn btn-sm"
                              title="Open booking page"
                            >
                              <ExternalLink size={13} aria-hidden="true" />
                              Book
                            </a>
                          )}
                        </Show>
                        <Show when={canEdit() && props.onMarkUrgentDone}>
                          <button
                            type="button"
                            class="btn btn-primary btn-sm"
                            onClick={() => props.onMarkUrgentDone?.(item.entry)}
                          >
                            <Check size={13} aria-hidden="true" />
                            Done
                          </button>
                        </Show>
                      </div>
                    </div>
                  );
                }}
              </For>
            </div>
          </div>
        </Show>

        {/* Reviewable Suggestion Banners */}
        <Show when={canEdit() && props.suggestions.length > 0}>
          <For each={props.suggestions}>
            {(s) => {
              const isBusy = () => busyKey() === s.key;
              const openTimeLabel = () => formatBookingOpenTime(s.openTime);
              return (
                <div class="card booking-suggestion-card">
                  <div class="booking-suggestion-main">
                    <div class="booking-suggestion-title">
                      <CalendarClock size={16} aria-hidden="true" />
                      <span>Booking reminder: <strong>{s.entityName}</strong></span>
                      <span class="pill">{s.kind}</span>
                      <Show when={s.dueDate}>
                        {(due) => <span class="pill pill-warm">Due {due()}</span>}
                      </Show>
                      <Show when={openTimeLabel()}>
                        {(t) => <span class="pill">Opens {t()}</span>}
                      </Show>
                    </div>
                    <div class="booking-suggestion-sub">
                      <span>{s.reasonLabel}</span>
                      <Show when={s.bookingNotes}>
                        <span> · {s.bookingNotes}</span>
                      </Show>
                      <Show when={s.bookingUrl}>
                        {(url) => (
                          <>
                            {' · '}
                            <a
                              href={url()}
                              target="_blank"
                              rel="noopener noreferrer"
                              class="inline-place-link"
                            >
                              Booking site <ExternalLink size={11} aria-hidden="true" />
                            </a>
                          </>
                        )}
                      </Show>
                    </div>
                  </div>
                  <div class="booking-banner-actions">
                    <button
                      type="button"
                      class="btn btn-primary btn-sm"
                      disabled={isBusy()}
                      onClick={() => void handleAccept(s)}
                    >
                      <Plus size={14} aria-hidden="true" />
                      {isBusy() ? 'Adding…' : 'Add to Punch List'}
                    </button>
                    <button
                      type="button"
                      class="btn btn-sm"
                      disabled={isBusy()}
                      onClick={() => void handleDismiss(s)}
                      title="Dismiss this booking reminder suggestion"
                    >
                      <X size={14} aria-hidden="true" />
                      Dismiss
                    </button>
                  </div>
                </div>
              );
            }}
          </For>
        </Show>
      </div>
    </Show>
  );
}
