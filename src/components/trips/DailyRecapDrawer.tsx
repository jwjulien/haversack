import {
  Camera,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  MapPin,
  NotebookPen,
  Sparkles,
  Trash2,
  X,
  XCircle,
} from 'lucide-solid';
import {
  For,
  Index,
  Show,
  createEffect,
  createMemo,
  createSignal,
  onCleanup,
} from 'solid-js';
import { Portal } from 'solid-js/web';
import {
  buildRecapDays,
  buildRecapSavePlan,
  findNextRecapDay,
  formatShortDayLabel,
  getLocalTodayIso,
  type JournalEntry,
  type RecapPhotoDraft,
  type Spot,
  type TripPhoto,
  type Visit,
  type VisitRecapDraft,
  type VisitStatus,
  type VisitVerdict,
} from '@/engine';
import {
  enqueueJournalEntry,
  enqueueTripPhoto,
  enqueueVisitUpdate,
} from '@/lib/offline-sync';
import { createJournalEntry, uploadTripPhoto } from '@/lib/pb-journal';
import { updateVisit } from '@/lib/pb-places';
import type { TripRecord } from '@/lib/pb-trips';

const CATCHUP_DISMISS_PREFIX = 'haversack:recap-catchup-dismissed:';

/**
 * Computes a fingerprint for the currently un-recapped earlier dates so dismissing the pill
 * stays dismissed unless new earlier days become un-recapped.
 */
export function buildCatchupFingerprint(dates: readonly string[]): string {
  return dates.join(',');
}

export function isRecapCatchupDismissed(tripId: string, fingerprint: string): boolean {
  if (!fingerprint || typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(`${CATCHUP_DISMISS_PREFIX}${tripId}`) === fingerprint;
  } catch {
    return false;
  }
}

export function dismissRecapCatchup(tripId: string, fingerprint: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(`${CATCHUP_DISMISS_PREFIX}${tripId}`, fingerprint);
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export interface DailyRecapDrawerProps {
  trip: TripRecord;
  initialDate: string;
  todayIso?: string;
  visits: Visit[];
  spots: Spot[];
  journalEntries: JournalEntry[];
  photos: TripPhoto[];
  isOnline: boolean;
  onClose: () => void;
  onSaved: () => Promise<void>;
}

interface QueuedPhotoItem extends RecapPhotoDraft {
  previewUrl: string;
}

const VERDICT_OPTIONS: Array<{ value: VisitVerdict; label: string }> = [
  { value: 'repeat', label: 'Repeat' },
  { value: 'once', label: 'Good Once' },
  { value: 'skip_next_time', label: 'Skip Next Time' },
];

function currentLocalTimeHHMM(): string {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}

export function DailyRecapDrawer(props: DailyRecapDrawerProps) {
  const todayIso = () => props.todayIso ?? getLocalTodayIso();
  const [selectedDate, setSelectedDate] = createSignal(props.initialDate);

  // Per-day form state
  const [visitDrafts, setVisitDrafts] = createSignal<Record<string, VisitRecapDraft>>({});
  const [highlightTitle, setHighlightTitle] = createSignal('');
  const [highlightBody, setHighlightBody] = createSignal('');
  const [queuedPhotos, setQueuedPhotos] = createSignal<QueuedPhotoItem[]>([]);
  const [saving, setSaving] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);
  const [savedToast, setSavedToast] = createSignal<string | null>(null);

  let photoInputRef: HTMLInputElement | undefined;

  const recapDays = createMemo(() =>
    buildRecapDays({
      trip: props.trip,
      visits: props.visits,
      spots: props.spots,
      journalEntries: props.journalEntries,
      photos: props.photos,
      todayIso: todayIso(),
      includeDate: selectedDate(),
    }),
  );

  const currentDay = createMemo(
    () => recapDays().find((d) => d.date === selectedDate()) ?? recapDays()[0] ?? null,
  );

  const nextDay = createMemo(() => findNextRecapDay(recapDays(), selectedDate()));

  const revokeAllQueuedPreviews = (items: readonly QueuedPhotoItem[]) => {
    for (const item of items) {
      URL.revokeObjectURL(item.previewUrl);
    }
  };

  // Re-initialize visit drafts and clear highlight/photo queues whenever selectedDate changes
  const initDraftsForDate = (date: string) => {
    const dayVisits = props.visits.filter((v) => v.date === date);
    const nextDrafts: Record<string, VisitRecapDraft> = {};
    for (const v of dayVisits) {
      nextDrafts[v.id] = {
        status: v.status,
        verdict: v.verdict,
        notes: v.notes,
      };
    }
    setVisitDrafts(nextDrafts);
    setHighlightTitle('');
    setHighlightBody('');
    revokeAllQueuedPreviews(queuedPhotos());
    setQueuedPhotos([]);
    setError(null);
  };

  let initializedDate: string | null = null;
  createEffect(() => {
    const date = selectedDate();
    if (initializedDate !== date) {
      initializedDate = date;
      initDraftsForDate(date);
    }
  });

  // Clean up object URLs on unmount and support Escape key
  onCleanup(() => {
    revokeAllQueuedPreviews(queuedPhotos());
  });

  if (typeof window !== 'undefined') {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving()) {
        props.onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    onCleanup(() => window.removeEventListener('keydown', handleKeyDown));
  }

  const currentDayVisits = createMemo(() => currentDay()?.visits ?? []);

  const currentSavePlan = createMemo(() => {
    const day = currentDay();
    if (!day) return null;
    return buildRecapSavePlan({
      date: day.date,
      originalVisits: day.visits.map((v) => v.visit),
      visitDrafts: visitDrafts(),
      highlightTitle: highlightTitle(),
      highlightBody: highlightBody(),
      highlightTime: day.date === todayIso() ? currentLocalTimeHHMM() : null,
      photos: queuedPhotos(),
    });
  });

  const getDraft = (visit: Visit): VisitRecapDraft =>
    visitDrafts()[visit.id] ?? {
      status: visit.status,
      verdict: visit.verdict,
      notes: visit.notes,
    };

  const patchDraft = (visit: Visit, patch: Partial<VisitRecapDraft>) => {
    setVisitDrafts((prev) => ({
      ...prev,
      [visit.id]: {
        ...(prev[visit.id] ?? {
          status: visit.status,
          verdict: visit.verdict,
          notes: visit.notes,
        }),
        ...patch,
      },
    }));
  };

  const toggleStatus = (visit: Visit, target: 'visited' | 'skipped') => {
    const curr = getDraft(visit);
    const nextStatus: VisitStatus = curr.status === target ? 'planned' : target;
    patchDraft(visit, { status: nextStatus });
  };

  const toggleVerdict = (visit: Visit, verdict: VisitVerdict) => {
    const curr = getDraft(visit);
    const nextVerdict: VisitVerdict | null = curr.verdict === verdict ? null : verdict;
    // Selecting a verdict implies the stop was visited if still planned
    const nextStatus: VisitStatus =
      nextVerdict !== null && curr.status === 'planned' ? 'visited' : curr.status;
    patchDraft(visit, { verdict: nextVerdict, status: nextStatus });
  };

  const handleFilesSelected = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const additions: QueuedPhotoItem[] = [];
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      if (!file.type.startsWith('image/')) continue;
      additions.push({
        id: `${Date.now()}_${i}_${Math.random().toString(36).slice(2, 8)}`,
        file,
        caption: '',
        target: 'highlight',
        previewUrl: URL.createObjectURL(file),
      });
    }
    if (additions.length > 0) {
      setQueuedPhotos((prev) => [...prev, ...additions]);
    }
    if (photoInputRef) photoInputRef.value = '';
  };

  const updateQueuedPhoto = (
    index: number,
    patch: Partial<Pick<QueuedPhotoItem, 'caption' | 'target'>>,
  ) => {
    setQueuedPhotos((prev) =>
      prev.map((item, i) => (i === index ? { ...item, ...patch } : item)),
    );
  };

  const removeQueuedPhoto = (index: number) => {
    setQueuedPhotos((prev) => {
      const target = prev[index];
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((_, i) => i !== index);
    });
  };

  const handleSwitchDay = (nextDate: string) => {
    if (nextDate === selectedDate() || saving()) return;
    const plan = currentSavePlan();
    if (plan?.hasChanges) {
      const ok = window.confirm(
        'You have unsaved recap edits on this day. Switch days and discard them?',
      );
      if (!ok) return;
    }
    setSavedToast(null);
    setSelectedDate(nextDate);
  };

  const persistCurrentDay = async (): Promise<boolean> => {
    const plan = currentSavePlan();
    if (!plan || !plan.hasChanges) {
      return true;
    }

    setError(null);
    setSaving(true);
    try {
      if (props.isOnline) {
        // 1. Update changed visits
        for (const vp of plan.visitPatches) {
          await updateVisit(vp.visitId, vp.patch);
        }

        // 2. Create optional highlight journal entry
        let createdJournalId: string | null = null;
        if (plan.journalEntry) {
          const created = await createJournalEntry({
            trip: props.trip.id,
            date: plan.journalEntry.date,
            time: plan.journalEntry.time,
            sort_order: props.journalEntries.length + 1,
            title: plan.journalEntry.title,
            body: plan.journalEntry.body,
          });
          createdJournalId = created.id;
        }

        // 3. Upload batch photos
        for (const photo of plan.photos) {
          await uploadTripPhoto({
            trip: props.trip.id,
            visit: photo.visitId,
            journal_entry: photo.attachToHighlight ? createdJournalId : null,
            file: photo.file,
            caption: photo.caption,
          });
        }

        await props.onSaved();
      } else {
        // Offline parity via Outbox (coalesced visits + local:journal:* photo linking)
        for (const vp of plan.visitPatches) {
          await enqueueVisitUpdate(props.trip.id, vp.visitId, vp.patch);
        }

        let queuedJournalTempId: string | null = null;
        if (plan.journalEntry) {
          const queued = await enqueueJournalEntry(props.trip.id, {
            date: plan.journalEntry.date,
            time: plan.journalEntry.time,
            sort_order: props.journalEntries.length + 1,
            title: plan.journalEntry.title,
            body: plan.journalEntry.body,
          });
          queuedJournalTempId = queued.tempId;
        }

        for (const photo of plan.photos) {
          await enqueueTripPhoto({
            trip: props.trip.id,
            visit: photo.visitId,
            journal_entry: photo.attachToHighlight ? queuedJournalTempId : null,
            file: photo.file,
            caption: photo.caption,
          });
        }

        await props.onSaved();
      }
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save daily recap.');
      return false;
    } finally {
      setSaving(false);
    }
  };

  const handleSaveAndClose = async () => {
    const ok = await persistCurrentDay();
    if (ok) {
      props.onClose();
    }
  };

  const handleSaveAndNext = async () => {
    const targetNext = nextDay();
    const hadChanges = currentSavePlan()?.hasChanges ?? false;
    const ok = await persistCurrentDay();
    if (!ok) return;

    if (targetNext) {
      if (hadChanges) {
        setSavedToast(
          props.isOnline
            ? `Saved ${formatShortDayLabel(selectedDate())}.`
            : `Queued ${formatShortDayLabel(selectedDate())} offline.`,
        );
      } else {
        setSavedToast(null);
      }
      // Force re-init even if switching
      initializedDate = null;
      setSelectedDate(targetNext.date);
    } else {
      props.onClose();
    }
  };

  return (
    <Portal>
      <div
        class="recap-drawer-backdrop"
        role="dialog"
        aria-modal="true"
        aria-label="Daily Recap"
        onClick={() => {
          if (!saving()) props.onClose();
        }}
      >
      <div class="recap-drawer" onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <header class="recap-drawer-header">
          <div>
            <div class="list-row-title-line">
              <Sparkles size={17} aria-hidden="true" style={{ color: 'var(--accent-primary)' }} />
              <h2 class="card-title" style={{ margin: 0 }}>
                Daily Recap
              </h2>
              <Show when={!props.isOnline}>
                <span class="pill">Offline Outbox</span>
              </Show>
            </div>
            <Show when={currentDay()}>
              {(day) => (
                <p class="field-hint" style={{ margin: '2px 0 0' }}>
                  {day().dayNumber ? `Day ${day().dayNumber} · ` : ''}
                  {formatShortDayLabel(day().date)} ({day().date})
                </p>
              )}
            </Show>
          </div>
          <button
            type="button"
            class="icon-btn"
            aria-label="Close Daily Recap"
            disabled={saving()}
            onClick={props.onClose}
          >
            <X size={18} />
          </button>
        </header>

        {/* Day Switcher */}
        <Show when={recapDays().length > 1}>
          <nav class="recap-day-strip" aria-label="Switch recap day">
            <For each={recapDays()}>
              {(day) => (
                <button
                  type="button"
                  class="recap-day-pill"
                  classList={{
                    active: day.date === selectedDate(),
                    'needs-recap': day.needsRecap,
                  }}
                  onClick={() => handleSwitchDay(day.date)}
                >
                  <span>
                    {day.dayNumber ? `Day ${day.dayNumber}` : formatShortDayLabel(day.date)}
                  </span>
                  <Show when={day.isToday}>
                    <span class="recap-day-sub">Today</span>
                  </Show>
                  <Show when={day.needsRecap}>
                    <span
                      class="recap-needs-dot"
                      title={`${day.needsRecapCount} stop${day.needsRecapCount === 1 ? '' : 's'} to recap`}
                    />
                  </Show>
                </button>
              )}
            </For>
          </nav>
        </Show>

        {/* Scrollable Body */}
        <div class="recap-drawer-body">
          <Show when={savedToast()}>
            {(msg) => (
              <div class="recap-toast" role="status">
                <Check size={14} aria-hidden="true" />
                <span>{msg()}</span>
              </div>
            )}
          </Show>

          <Show when={error()}>
            {(msg) => (
              <div class="form-error" role="alert">
                {msg()}
              </div>
            )}
          </Show>

          {/* Section 1: Day's Stops */}
          <section class="recap-section" aria-label="Day's stops">
            <div class="section-label">
              Stops ({currentDayVisits().length})
            </div>

            <Show
              when={currentDayVisits().length > 0}
              fallback={
                <p class="field-hint" style={{ margin: '4px 0 0' }}>
                  No stops scheduled for this day. You can still jot a highlight or drop photos
                  below.
                </p>
              }
            >
              <div class="recap-stop-list">
                <For each={currentDayVisits()}>
                  {(item) => {
                    const draft = () => getDraft(item.visit);
                    return (
                      <div class="recap-stop-row">
                        <div class="row-between" style={{ gap: '8px', 'flex-wrap': 'wrap' }}>
                          <div class="list-row-title-line">
                            <MapPin
                              size={14}
                              aria-hidden="true"
                              style={{ color: 'var(--accent-primary)' }}
                            />
                            <strong>{item.spot?.name ?? 'Scheduled Stop'}</strong>
                            <Show when={item.visit.time}>
                              {(t) => (
                                <span class="pill">
                                  <Clock size={11} aria-hidden="true" />
                                  {t()}
                                </span>
                              )}
                            </Show>
                          </div>

                          <div class="recap-status-toggles">
                            <button
                              type="button"
                              class="chip"
                              classList={{ active: draft().status === 'visited' }}
                              onClick={() => toggleStatus(item.visit, 'visited')}
                            >
                              <CheckCircle2 size={13} aria-hidden="true" />
                              Visited
                            </button>
                            <button
                              type="button"
                              class="chip"
                              classList={{ active: draft().status === 'skipped' }}
                              onClick={() => toggleStatus(item.visit, 'skipped')}
                            >
                              <XCircle size={13} aria-hidden="true" />
                              Skipped
                            </button>
                          </div>
                        </div>

                        <div class="chip-list" style={{ 'margin-top': '8px' }}>
                          <For each={VERDICT_OPTIONS}>
                            {(opt) => (
                              <button
                                type="button"
                                class="chip"
                                classList={{ active: draft().verdict === opt.value }}
                                onClick={() => toggleVerdict(item.visit, opt.value)}
                              >
                                {opt.label}
                              </button>
                            )}
                          </For>
                        </div>

                        <input
                          type="text"
                          class="recap-note-input"
                          placeholder="One-line note about this stop (optional)…"
                          value={draft().notes}
                          onInput={(e) =>
                            patchDraft(item.visit, { notes: e.currentTarget.value })
                          }
                        />
                      </div>
                    );
                  }}
                </For>
              </div>
            </Show>
          </section>

          {/* Section 2: Highlight of the Day */}
          <section class="recap-section" aria-label="Highlight of the day">
            <div class="row-between" style={{ 'margin-bottom': '6px' }}>
              <div class="section-label" style={{ margin: 0 }}>
                <NotebookPen
                  size={13}
                  aria-hidden="true"
                  style={{ 'margin-right': '5px', 'vertical-align': '-2px' }}
                />
                Highlight of the Day
              </div>
              <Show when={(currentDay()?.journalCount ?? 0) > 0}>
                <span class="field-hint">
                  {currentDay()!.journalCount} note
                  {currentDay()!.journalCount === 1 ? '' : 's'} already logged
                </span>
              </Show>
            </div>

            <div class="field" style={{ 'margin-bottom': '8px' }}>
              <input
                type="text"
                placeholder="Headline (optional, e.g. Sunset at the cove)"
                value={highlightTitle()}
                onInput={(e) => setHighlightTitle(e.currentTarget.value)}
              />
            </div>

            <div class="field">
              <textarea
                class="textarea-input"
                rows={3}
                placeholder="What stood out today? Leave blank to skip creating a journal entry."
                value={highlightBody()}
                onInput={(e) => setHighlightBody(e.currentTarget.value)}
              />
            </div>
          </section>

          {/* Section 3: Drop Day's Photos */}
          <section class="recap-section" aria-label="Drop day's photos">
            <div class="row-between" style={{ 'margin-bottom': '8px' }}>
              <div class="section-label" style={{ margin: 0 }}>
                <Camera
                  size={13}
                  aria-hidden="true"
                  style={{ 'margin-right': '5px', 'vertical-align': '-2px' }}
                />
                Drop Day&apos;s Photos
              </div>
              <Show when={queuedPhotos().length > 0}>
                <span class="pill pill-accent">{queuedPhotos().length} selected</span>
              </Show>
            </div>

            <label class="recap-photo-dropzone">
              <Camera size={18} aria-hidden="true" />
              <span>Select photos from camera roll</span>
              <input
                ref={photoInputRef}
                type="file"
                accept="image/*"
                multiple
                style={{ display: 'none' }}
                onChange={(e) => handleFilesSelected(e.currentTarget.files)}
              />
            </label>

            <Show when={queuedPhotos().length > 0}>
              <div class="recap-photo-grid">
                <Index each={queuedPhotos()}>
                  {(photo, idx) => (
                    <div class="recap-photo-card">
                      <div class="recap-photo-thumb-wrap">
                        <img
                          src={photo().previewUrl}
                          alt={photo().file.name}
                          class="recap-photo-thumb"
                        />
                        <button
                          type="button"
                          class="icon-btn recap-photo-remove"
                          title="Remove photo"
                          aria-label="Remove photo"
                          onClick={() => removeQueuedPhoto(idx)}
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                      <select
                        class="select-input recap-photo-select"
                        aria-label="Attach photo to"
                        value={photo().target}
                        onChange={(e) =>
                          updateQueuedPhoto(idx, { target: e.currentTarget.value })
                        }
                      >
                        <option value="highlight" selected={photo().target === 'highlight'}>
                          {highlightBody().trim()
                            ? "Attach to Day's Highlight"
                            : 'Trip-level photo'}
                        </option>
                        <For each={currentDayVisits()}>
                          {(v) => (
                            <option
                              value={v.visit.id}
                              selected={photo().target === v.visit.id}
                            >
                              Stop: {v.spot?.name ?? 'Scheduled Stop'}
                            </option>
                          )}
                        </For>
                      </select>
                      <input
                        type="text"
                        class="recap-photo-caption"
                        placeholder="Caption (optional)…"
                        value={photo().caption}
                        onInput={(e) =>
                          updateQueuedPhoto(idx, { caption: e.currentTarget.value })
                        }
                      />
                    </div>
                  )}
                </Index>
              </div>
            </Show>
          </section>
        </div>

        {/* Footer */}
        <footer class="recap-drawer-footer">
          <button
            type="button"
            class="btn btn-sm"
            disabled={saving()}
            onClick={props.onClose}
          >
            Cancel
          </button>
          <div style={{ display: 'flex', gap: '8px', 'flex-wrap': 'wrap' }}>
            <button
              type="button"
              class="btn btn-sm"
              classList={{ 'btn-primary': !nextDay() }}
              disabled={saving()}
              onClick={() => void handleSaveAndClose()}
            >
              {saving()
                ? 'Saving…'
                : props.isOnline
                  ? 'Save Recap'
                  : 'Queue Offline'}
            </button>
            <Show when={nextDay()}>
              {(next) => (
                <button
                  type="button"
                  class="btn btn-primary btn-sm"
                  disabled={saving()}
                  onClick={() => void handleSaveAndNext()}
                >
                  <span>
                    {saving()
                      ? 'Saving…'
                      : `Save & ${next().dayNumber ? `Day ${next().dayNumber}` : 'Next Day'}`}
                  </span>
                  <ChevronRight size={14} aria-hidden="true" />
                </button>
              )}
            </Show>
          </div>
        </footer>
      </div>
    </div>
    </Portal>
  );
}
