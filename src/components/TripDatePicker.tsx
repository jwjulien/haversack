import { Calendar, ChevronLeft, ChevronRight, X } from 'lucide-solid';
import { For, Show, createEffect, createMemo, createSignal, onCleanup } from 'solid-js';
import { Portal } from 'solid-js/web';
import './TripDatePicker.css';
import {
  CALENDAR_MONTH_NAMES,
  CALENDAR_WEEKDAY_LABELS,
  buildCalendarMonthGrid,
  formatTripSpanLabel,
  getLocalTodayIso,
  parseIsoParts,
  resolveInitialCalendarMonth,
  shiftCalendarMonth,
} from '@/engine';

export interface TripDatePickerProps {
  id?: string;
  value: string;
  onChange: (iso: string) => void;
  tripStart?: string | null;
  tripEnd?: string | null;
  fallbackMonthDate?: string | null;
  placeholder?: string;
  required?: boolean;
  disabled?: boolean;
  ariaLabel?: string;
  class?: string;
}

/**
 * Lightweight, theme-aware date picker that softly highlights `[tripStart, tripEnd]`
 * inside its calendar popover without restricting out-of-range selections.
 */
export function TripDatePicker(props: TripDatePickerProps) {
  const [open, setOpen] = createSignal(false);
  const [draftText, setDraftText] = createSignal(props.value ?? '');
  const [viewYear, setViewYear] = createSignal(new Date().getFullYear());
  const [viewMonth, setViewMonth] = createSignal(new Date().getMonth() + 1);
  const [popoverPos, setPopoverPos] = createSignal<{ top: number; left: number }>({
    top: 0,
    left: 0,
  });

  let triggerRef: HTMLDivElement | undefined;
  let popoverRef: HTMLDivElement | undefined;

  createEffect(() => {
    setDraftText(props.value ?? '');
  });

  const tripSpanLabel = createMemo(() =>
    formatTripSpanLabel(props.tripStart ?? null, props.tripEnd ?? null),
  );

  const cells = createMemo(() =>
    buildCalendarMonthGrid(viewYear(), viewMonth(), {
      selected: props.value || null,
      tripStart: props.tripStart ?? null,
      tripEnd: props.tripEnd ?? null,
      todayIso: getLocalTodayIso(),
    }),
  );

  const computePopoverPosition = () => {
    if (!triggerRef) return;
    const rect = triggerRef.getBoundingClientRect();
    const popWidth = 288;
    const popHeight = 330;
    const margin = 8;

    let left = rect.left;
    if (left + popWidth > window.innerWidth - margin) {
      left = Math.max(margin, window.innerWidth - popWidth - margin);
    }

    let top = rect.bottom + 4;
    if (top + popHeight > window.innerHeight - margin && rect.top - popHeight - 4 > margin) {
      top = rect.top - popHeight - 4;
    }

    setPopoverPos({ top, left });
  };

  const openPopover = () => {
    if (props.disabled) return;
    const initial = resolveInitialCalendarMonth({
      value: props.value,
      fallbackDate: props.fallbackMonthDate,
      tripStart: props.tripStart,
    });
    setViewYear(initial.year);
    setViewMonth(initial.month);
    computePopoverPosition();
    setOpen(true);
  };

  const closePopover = () => setOpen(false);

  const handleSelectIso = (iso: string) => {
    setDraftText(iso);
    props.onChange(iso);
    closePopover();
  };

  const handleClear = () => {
    setDraftText('');
    props.onChange('');
    closePopover();
  };

  const handleJumpToTripStart = () => {
    const parts = parseIsoParts(props.tripStart);
    if (!parts) return;
    setViewYear(parts.year);
    setViewMonth(parts.month);
  };

  const handleSelectToday = () => {
    handleSelectIso(getLocalTodayIso());
  };

  const commitManualInput = () => {
    const trimmed = draftText().trim();
    if (!trimmed) {
      if (!props.required && props.value !== '') {
        props.onChange('');
      } else {
        setDraftText(props.value ?? '');
      }
      return;
    }
    const parsed = parseIsoParts(trimmed);
    if (parsed) {
      if (trimmed !== props.value) {
        props.onChange(trimmed);
      }
      setViewYear(parsed.year);
      setViewMonth(parsed.month);
    } else {
      // Revert invalid manual text to last valid value
      setDraftText(props.value ?? '');
    }
  };

  createEffect(() => {
    if (!open()) return;

    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (triggerRef?.contains(target) || popoverRef?.contains(target)) return;
      closePopover();
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        closePopover();
      }
    };

    const handleReposition = () => computePopoverPosition();

    document.addEventListener('mousedown', handlePointerDown, true);
    document.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('resize', handleReposition);
    window.addEventListener('scroll', handleReposition, true);

    onCleanup(() => {
      document.removeEventListener('mousedown', handlePointerDown, true);
      document.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('resize', handleReposition);
      window.removeEventListener('scroll', handleReposition, true);
    });
  });

  return (
    <div ref={triggerRef} class={`trip-date-trigger ${props.class ?? ''}`.trim()}>
      <input
        id={props.id}
        type="text"
        inputmode="numeric"
        class="input trip-date-input"
        placeholder={props.placeholder ?? 'YYYY-MM-DD'}
        aria-label={props.ariaLabel}
        required={props.required}
        disabled={props.disabled}
        value={draftText()}
        onFocus={() => {
          if (!open()) openPopover();
        }}
        onInput={(e) => {
          const val = e.currentTarget.value;
          setDraftText(val);
          const parsed = parseIsoParts(val);
          if (parsed) {
            props.onChange(val.trim());
            setViewYear(parsed.year);
            setViewMonth(parsed.month);
          } else if (val.trim() === '' && !props.required) {
            props.onChange('');
          }
        }}
        onBlur={commitManualInput}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            commitManualInput();
            closePopover();
          }
        }}
      />

      <Show when={!props.required && props.value && !props.disabled}>
        <button
          type="button"
          class="trip-date-icon-btn trip-date-clear-btn"
          title="Clear date"
          aria-label="Clear date"
          onClick={handleClear}
        >
          <X size={13} />
        </button>
      </Show>

      <button
        type="button"
        class="trip-date-icon-btn"
        title="Open calendar"
        aria-label="Open calendar"
        disabled={props.disabled}
        onClick={() => (open() ? closePopover() : openPopover())}
      >
        <Calendar size={14} />
      </button>

      <Show when={open()}>
        <Portal>
          <div
            ref={popoverRef}
            class="trip-date-popover"
            role="dialog"
            aria-label="Choose date"
            style={{
              top: `${popoverPos().top}px`,
              left: `${popoverPos().left}px`,
            }}
          >
            <div class="trip-date-header">
              <button
                type="button"
                class="icon-btn"
                aria-label="Previous month"
                onClick={() => {
                  const prev = shiftCalendarMonth(viewYear(), viewMonth(), -1);
                  setViewYear(prev.year);
                  setViewMonth(prev.month);
                }}
              >
                <ChevronLeft size={15} />
              </button>

              <span class="trip-date-month-title">
                {CALENDAR_MONTH_NAMES[viewMonth() - 1]} {viewYear()}
              </span>

              <button
                type="button"
                class="icon-btn"
                aria-label="Next month"
                onClick={() => {
                  const next = shiftCalendarMonth(viewYear(), viewMonth(), 1);
                  setViewYear(next.year);
                  setViewMonth(next.month);
                }}
              >
                <ChevronRight size={15} />
              </button>
            </div>

            <Show when={tripSpanLabel()}>
              {(span) => (
                <button
                  type="button"
                  class="trip-date-span-pill"
                  title="Jump calendar to trip start"
                  onClick={handleJumpToTripStart}
                >
                  <span class="trip-date-span-swatch" aria-hidden="true" />
                  <span>Trip: {span()}</span>
                </button>
              )}
            </Show>

            <div class="trip-date-weekdays" aria-hidden="true">
              <For each={CALENDAR_WEEKDAY_LABELS}>
                {(wd) => <span class="trip-date-weekday">{wd}</span>}
              </For>
            </div>

            <div class="trip-date-grid">
              <For each={cells()}>
                {(cell) => (
                  <button
                    type="button"
                    class="trip-date-cell"
                    classList={{
                      'is-outside': !cell.inCurrentMonth,
                      'is-today': cell.isToday,
                      'is-selected': cell.isSelected,
                      'in-trip-range': cell.inTripRange,
                      'is-trip-start': cell.isTripStart,
                      'is-trip-end': cell.isTripEnd,
                    }}
                    aria-label={cell.iso}
                    aria-pressed={cell.isSelected}
                    onClick={() => handleSelectIso(cell.iso)}
                  >
                    {cell.day}
                  </button>
                )}
              </For>
            </div>

            <div class="trip-date-footer">
              <button type="button" class="btn btn-sm" onClick={handleSelectToday}>
                Today
              </button>
              <Show when={!props.required && props.value}>
                <button type="button" class="btn btn-sm" onClick={handleClear}>
                  Clear
                </button>
              </Show>
            </div>
          </div>
        </Portal>
      </Show>
    </div>
  );
}
