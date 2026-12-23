import { useNavigate } from '@solidjs/router';
import { Calendar, Copy, Loader2, SlidersHorizontal, X } from 'lucide-solid';
import { Show, createEffect, createMemo, createSignal } from 'solid-js';
import { TripDatePicker } from '@/components/TripDatePicker';
import {
  buildTripClonePlan,
  suggestClonedTripName,
  suggestNextYearStartDate,
  type TripCloneOptions,
} from '@/engine';
import { focusField } from '@/lib/focus';
import {
  executeTripClone,
  loadCloneSourceSummary,
  type CloneTripSourceSummary,
} from '@/lib/pb-clone';
import type { TripRecord } from '@/lib/pb-trips';
import {
  createFormDirtyTracker,
  guardNavigation,
  registerUnsavedForm,
} from '@/lib/unsaved-guard';
import './CloneTripModal.css';

export interface CloneTripModalProps {
  open: boolean;
  /** Pre-loaded source data (instant open from TripDetailPage). */
  source?: CloneTripSourceSummary | null;
  /** Lazy source trip ID (used from TripsPage when full summary isn't loaded yet). */
  tripId?: string | null;
  onClose: () => void;
  onCloned?: (created: TripRecord, openOrderForm: boolean) => void;
}

export function CloneTripModal(props: CloneTripModalProps) {
  const navigate = useNavigate();

  const [loadedSource, setLoadedSource] = createSignal<CloneTripSourceSummary | null>(null);
  const [loadingSource, setLoadingSource] = createSignal(false);
  const [loadError, setLoadError] = createSignal<string | null>(null);

  const [name, setName] = createSignal('');
  const [nameEditedManually, setNameEditedManually] = createSignal(false);
  const [newStart, setNewStart] = createSignal('');
  const [includeVisits, setIncludeVisits] = createSignal(true);
  const [excludeSkipNextTime, setExcludeSkipNextTime] = createSignal(true);
  const [includeLodgings, setIncludeLodgings] = createSignal(true);
  const [includeTransits, setIncludeTransits] = createSignal(true);
  const [includeWaypoints, setIncludeWaypoints] = createSignal(true);
  const [includeOrderForm, setIncludeOrderForm] = createSignal(true);
  const [includeBudgetCategories, setIncludeBudgetCategories] = createSignal(true);

  const [submitting, setSubmitting] = createSignal(false);
  const [submitMode, setSubmitMode] = createSignal<'default' | 'order'>('default');
  const [error, setError] = createSignal<string | null>(null);

  let nameInput: HTMLInputElement | undefined;

  const dirtyTracker = createFormDirtyTracker(() => ({
    name: name(),
    newStart: newStart(),
    includeVisits: includeVisits(),
    excludeSkipNextTime: excludeSkipNextTime(),
    includeLodgings: includeLodgings(),
    includeTransits: includeTransits(),
    includeWaypoints: includeWaypoints(),
    includeOrderForm: includeOrderForm(),
    includeBudgetCategories: includeBudgetCategories(),
  }));

  const initializeFormFromSource = (src: CloneTripSourceSummary) => {
    const suggestedStart = suggestNextYearStartDate(src.trip.start) ?? '';
    setNewStart(suggestedStart);
    setName(suggestClonedTripName(src.trip.name, suggestedStart || null));
    setNameEditedManually(false);
    setIncludeVisits(true);
    setExcludeSkipNextTime(true);
    setIncludeLodgings(Boolean(suggestedStart));
    setIncludeTransits(true);
    setIncludeWaypoints(true);
    setIncludeOrderForm(true);
    setIncludeBudgetCategories(true);
    setError(null);
    dirtyTracker.captureBaseline();
    focusField(nameInput);
  };

  createEffect(() => {
    if (!props.open) {
      dirtyTracker.clearBaseline();
      setError(null);
      setLoadError(null);
      return;
    }

    if (props.source) {
      setLoadedSource(props.source);
      setLoadingSource(false);
      initializeFormFromSource(props.source);
      return;
    }

    const id = props.tripId;
    if (!id) return;

    let cancelled = false;
    setLoadingSource(true);
    setLoadError(null);
    setLoadedSource(null);
    void loadCloneSourceSummary(id)
      .then((src) => {
        if (cancelled) return;
        setLoadedSource(src);
        initializeFormFromSource(src);
      })
      .catch((err) => {
        if (cancelled) return;
        setLoadError(err instanceof Error ? err.message : 'Failed to load trip details.');
      })
      .finally(() => {
        if (!cancelled) setLoadingSource(false);
      });

    return () => {
      cancelled = true;
    };
  });

  const handleStartDateChange = (nextDate: string) => {
    setNewStart(nextDate);
    const src = loadedSource();
    if (src && !nameEditedManually()) {
      setName(suggestClonedTripName(src.trip.name, nextDate || null));
    }
    if (nextDate && src && src.lodgings.length > 0 && !includeLodgings()) {
      setIncludeLodgings(true);
    }
  };

  const skipNextTimeCount = createMemo(() => {
    const src = loadedSource();
    if (!src) return 0;
    return src.visits.filter((v) => v.verdict === 'skip_next_time').length;
  });

  const waypointCount = createMemo(() => loadedSource()?.trip.waypoints?.length ?? 0);

  const hasOrderFormData = createMemo(() => {
    const src = loadedSource();
    if (!src) return false;
    return Object.keys(src.trip.answers ?? {}).length > 0 || Boolean(src.trip.setup);
  });

  const cloneOptions = createMemo<TripCloneOptions>(() => ({
    name: name(),
    newStart: newStart().trim() || null,
    includeVisits: includeVisits(),
    excludeSkipNextTime: excludeSkipNextTime(),
    includeLodgings: Boolean(newStart().trim()) && includeLodgings(),
    includeTransits: includeTransits(),
    includeWaypoints: includeWaypoints(),
    includeOrderForm: includeOrderForm(),
    includeBudgetCategories: includeBudgetCategories(),
  }));

  const previewPlan = createMemo(() => {
    const src = loadedSource();
    if (!src) return null;
    return buildTripClonePlan(src, cloneOptions());
  });

  const performClose = () => {
    dirtyTracker.clearBaseline();
    props.onClose();
  };

  const requestClose = () => {
    if (submitting()) return;
    guardNavigation(() => performClose());
  };

  const runClone = async (openOrderForm: boolean): Promise<boolean> => {
    const src = loadedSource();
    if (!src) return false;
    if (!name().trim()) {
      setError('New trip name is required.');
      return false;
    }

    setError(null);
    setSubmitMode(openOrderForm ? 'order' : 'default');
    setSubmitting(true);
    try {
      const created = await executeTripClone(src, cloneOptions());
      performClose();
      if (props.onCloned) {
        props.onCloned(created, openOrderForm);
      } else if (openOrderForm) {
        navigate(`/trips/${created.id}?tab=lists&section=order`);
      } else {
        navigate(`/trips/${created.id}`);
      }
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to clone trip.');
      return false;
    } finally {
      setSubmitting(false);
    }
  };

  registerUnsavedForm({
    label: () => 'Clone Trip',
    isDirty: () => props.open && dirtyTracker.isDirty(),
    save: () => runClone(false),
    discard: performClose,
  });

  return (
    <Show when={props.open}>
      <div
        class="modal-backdrop"
        role="dialog"
        aria-modal="true"
        aria-label="Clone Trip"
      >
        <div
          class="card editor-card modal-card clone-modal-card"
          onClick={(e) => e.stopPropagation()}
        >
          <div class="row-between">
            <h2 class="card-title" style={{ display: 'flex', 'align-items': 'center', gap: '8px' }}>
              <Copy size={18} aria-hidden="true" />
              Clone Trip
            </h2>
            <button
              type="button"
              class="icon-btn"
              aria-label="Close Clone Trip modal"
              disabled={submitting()}
              onClick={requestClose}
            >
              <X size={18} />
            </button>
          </div>

          <Show when={loadingSource()}>
            <div class="empty-state" style={{ padding: '24px 0' }}>
              <Loader2 size={18} class="spin" aria-hidden="true" /> Loading trip details…
            </div>
          </Show>

          <Show when={loadError()}>
            {(msg) => (
              <div class="form-error" role="alert">
                {msg()}
              </div>
            )}
          </Show>

          <Show when={loadedSource()}>
            {(src) => {
              const isDated = () => Boolean(newStart().trim());
              const plan = () => previewPlan();

              return (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void runClone(false);
                  }}
                >
                  <p class="clone-modal-subtitle">
                    Cloning <strong>{src().trip.name}</strong>
                    {src().trip.start
                      ? ` (${src().trip.start}${src().trip.end ? ` → ${src().trip.end}` : ''})`
                      : ' (undated)'}
                  </p>

                  <Show when={error()}>
                    {(msg) => (
                      <div class="form-error" role="alert" style={{ 'margin-bottom': '12px' }}>
                        {msg()}
                      </div>
                    )}
                  </Show>

                  <div class="field">
                    <label for="clone-trip-name">New Trip Name</label>
                    <input
                      ref={(el) => {
                        nameInput = el;
                      }}
                      id="clone-trip-name"
                      type="text"
                      required
                      value={name()}
                      onInput={(e) => {
                        setName(e.currentTarget.value);
                        setNameEditedManually(true);
                      }}
                    />
                  </div>

                  <div class="field">
                    <label for="clone-trip-start">
                      New Start Date{' '}
                      <span style={{ color: 'var(--text-secondary)', 'font-weight': 'normal' }}>
                        (optional — leave blank for undated idea)
                      </span>
                    </label>
                    <TripDatePicker
                      id="clone-trip-start"
                      value={newStart()}
                      onChange={handleStartDateChange}
                      fallbackMonthDate={suggestNextYearStartDate(src().trip.start) ?? src().trip.start}
                      placeholder="YYYY-MM-DD (blank = undated idea)"
                    />
                    <Show when={plan()}>
                      {(p) => (
                        <div
                          class="clone-preview-pill"
                          classList={{ 'is-dated': isDated() }}
                        >
                          <Calendar size={13} aria-hidden="true" />
                          <Show
                            when={isDated()}
                            fallback={
                              <span>
                                Creates an undated <strong>Idea</strong> trip (scheduled dates
                                cleared)
                              </span>
                            }
                          >
                            <span>
                              <Show
                                when={p().deltaDays !== null}
                                fallback={
                                  <>
                                    Starts <strong>{p().trip.start}</strong> (status:{' '}
                                    <strong>planning</strong>)
                                  </>
                                }
                              >
                                Shifting{' '}
                                <strong>
                                  {p().deltaDays! >= 0 ? `+${p().deltaDays}` : p().deltaDays} days
                                </strong>{' '}
                                → <strong>{p().trip.start}</strong>
                                {p().trip.end ? ` → ${p().trip.end}` : ''} (status:{' '}
                                <strong>planning</strong>)
                              </Show>
                            </span>
                          </Show>
                        </div>
                      )}
                    </Show>
                  </div>

                  <div class="section-label" style={{ 'margin-top': '14px' }}>
                    What to Include
                  </div>

                  <div class="clone-options-list">
                    <label class="clone-option-row">
                      <input
                        type="checkbox"
                        checked={includeVisits()}
                        onChange={(e) => setIncludeVisits(e.currentTarget.checked)}
                      />
                      <div class="clone-option-body">
                        <span class="clone-option-title">
                          Destinations &amp; Visits ({src().visits.length})
                        </span>
                        <span class="clone-option-hint">
                          Status reset to planned, verdict cleared; unscheduled visits stay undated.
                        </span>
                        <Show when={includeVisits() && skipNextTimeCount() > 0}>
                          <label
                            class="clone-suboption"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <input
                              type="checkbox"
                              checked={excludeSkipNextTime()}
                              onChange={(e) => setExcludeSkipNextTime(e.currentTarget.checked)}
                            />
                            <span>
                              Exclude visits marked &ldquo;Skip next time&rdquo; (
                              {skipNextTimeCount()})
                            </span>
                          </label>
                        </Show>
                      </div>
                    </label>

                    <label
                      class="clone-option-row"
                      classList={{ 'is-disabled': !isDated() }}
                    >
                      <input
                        type="checkbox"
                        checked={isDated() && includeLodgings()}
                        disabled={!isDated()}
                        onChange={(e) => setIncludeLodgings(e.currentTarget.checked)}
                      />
                      <div class="clone-option-body">
                        <span class="clone-option-title">
                          Lodging stays ({src().lodgings.length})
                        </span>
                        <span class="clone-option-hint">
                          <Show
                            when={isDated()}
                            fallback="Set a new start date to include dated lodging stays."
                          >
                            Dates shifted, status reset to planned, confirmation # cleared.
                          </Show>
                        </span>
                      </div>
                    </label>

                    <label class="clone-option-row">
                      <input
                        type="checkbox"
                        checked={includeTransits()}
                        onChange={(e) => setIncludeTransits(e.currentTarget.checked)}
                      />
                      <div class="clone-option-body">
                        <span class="clone-option-title">
                          Transit legs ({src().transits.length})
                        </span>
                        <span class="clone-option-hint">
                          Dates shifted (or cleared if undated), status reset to planned, reference
                          # cleared, lodging links remapped.
                        </span>
                      </div>
                    </label>

                    <Show when={waypointCount() > 0}>
                      <label class="clone-option-row">
                        <input
                          type="checkbox"
                          checked={includeWaypoints()}
                          onChange={(e) => setIncludeWaypoints(e.currentTarget.checked)}
                        />
                        <div class="clone-option-body">
                          <span class="clone-option-title">
                            Route sketch waypoints ({waypointCount()})
                          </span>
                          <span class="clone-option-hint">
                            Copies rough route anchor stops and approximate nights.
                          </span>
                        </div>
                      </label>
                    </Show>

                    <label class="clone-option-row">
                      <input
                        type="checkbox"
                        checked={includeOrderForm()}
                        onChange={(e) => setIncludeOrderForm(e.currentTarget.checked)}
                      />
                      <div class="clone-option-body">
                        <span class="clone-option-title">
                          Order Form answers &amp; setup
                          {hasOrderFormData() ? '' : ' (none set)'}
                        </span>
                        <span class="clone-option-hint">
                          Pre-fills Order Form inputs so you can generate fresh Packing &amp; Punch
                          Lists against current rules.
                        </span>
                      </div>
                    </label>

                    <label class="clone-option-row">
                      <input
                        type="checkbox"
                        checked={includeBudgetCategories()}
                        onChange={(e) => setIncludeBudgetCategories(e.currentTarget.checked)}
                      />
                      <div class="clone-option-body">
                        <span class="clone-option-title">
                          Budget category targets ({src().budgetCategories.length})
                        </span>
                        <span class="clone-option-hint">
                          Copies planned category allowances only; actual expenses &amp; receipts
                          are never copied.
                        </span>
                      </div>
                    </label>
                  </div>

                  <p class="clone-clean-slate-note">
                    Journal entries, photos, trip documents, visit votes, and actual expenses are
                    never copied. The original trip remains untouched.
                  </p>

                  <div class="editor-actions">
                    <button
                      type="button"
                      class="btn btn-sm"
                      disabled={submitting()}
                      onClick={requestClose}
                    >
                      Cancel
                    </button>
                    <Show when={includeOrderForm()}>
                      <button
                        type="button"
                        class="btn btn-sm"
                        disabled={submitting()}
                        onClick={() => void runClone(true)}
                      >
                        <SlidersHorizontal size={14} aria-hidden="true" />
                        {submitting() && submitMode() === 'order'
                          ? 'Cloning…'
                          : 'Clone & Open Order Form'}
                      </button>
                    </Show>
                    <button
                      type="submit"
                      class="btn btn-primary btn-sm"
                      disabled={submitting()}
                    >
                      <Copy size={14} aria-hidden="true" />
                      {submitting() && submitMode() === 'default' ? 'Cloning…' : 'Create Clone'}
                    </button>
                  </div>
                </form>
              );
            }}
          </Show>
        </div>
      </div>
    </Show>
  );
}
