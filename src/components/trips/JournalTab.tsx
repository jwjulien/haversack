import { A } from '@solidjs/router';
import { BedDouble, BookOpen, MapPin, Pencil, Plus, Sparkles, Trash2, X } from 'lucide-solid';
import { For, Match, Show, Switch, createMemo, createSignal } from 'solid-js';
import { MarkdownContent } from '@/components/MarkdownContent';
import { TimeAgoBadge } from '@/components/TimeAgoBadge';
import { TripDatePicker } from '@/components/TripDatePicker';
import { PhotoStrip } from '@/components/media/PhotoStrip';
import {
  DailyRecapDrawer,
  buildCatchupFingerprint,
  dismissRecapCatchup,
  isRecapCatchupDismissed,
} from '@/components/trips/DailyRecapDrawer';
import { TransitModeIcon } from '@/components/trips/TransitTab';
import {
  buildRecapDays,
  buildTripTimeline,
  destinationHref,
  getEarlierUnrecappedDays,
  getLocalTodayIso,
  type Destination,
  type JournalEntry,
  type Lodging,
  type Transit,
  type TripPhoto,
  type Visit,
} from '@/engine';
import { focusField } from '@/lib/focus';
import { enqueueJournalEntry, enqueueVisitUpdate } from '@/lib/offline-sync';
import type { HouseholdUser } from '@/lib/pb-catalog';
import {
  createJournalEntry,
  deleteJournalEntry,
  updateJournalEntry,
} from '@/lib/pb-journal';
import { updateVisit } from '@/lib/pb-places';
import { updateTrip, type TripRecord } from '@/lib/pb-trips';
import {
  createFormDirtyTracker,
  guardNavigation,
  registerUnsavedForm,
} from '@/lib/unsaved-guard';

export interface JournalTabProps {
  trip: TripRecord;
  visits: Visit[];
  lodgings: Lodging[];
  transits: Transit[];
  destinations: Destination[];
  journalEntries: JournalEntry[];
  photos: TripPhoto[];
  fileToken: string;
  usersById: Map<string, HouseholdUser>;
  pendingIds?: Set<string>;
  isOnline?: boolean;
  canEdit?: boolean;
  onRefresh: () => Promise<void>;
}

export function JournalTab(props: JournalTabProps) {
  const [editingTripNotes, setEditingTripNotes] = createSignal(false);
  const [tripNotesDraft, setTripNotesDraft] = createSignal(props.trip.notes);

  const [showNoteForm, setShowNoteForm] = createSignal(false);
  const [editingEntryId, setEditingEntryId] = createSignal<string | null>(null);
  const [noteDate, setNoteDate] = createSignal('');
  const [noteTime, setNoteTime] = createSignal('');
  const [noteTitle, setNoteTitle] = createSignal('');
  const [noteBody, setNoteBody] = createSignal('');
  let titleInput: HTMLInputElement | undefined;

  const [editingVisitId, setEditingVisitId] = createSignal<string | null>(null);
  const [visitNotesDraft, setVisitNotesDraft] = createSignal('');

  const [error, setError] = createSignal<string | null>(null);
  const [busy, setBusy] = createSignal(false);
  const [recapDate, setRecapDate] = createSignal<string | null>(null);
  const [dismissVersion, setDismissVersion] = createSignal(0);

  const todayIso = getLocalTodayIso();
  const canEdit = () => props.canEdit ?? true;
  const isOnline = () =>
    props.isOnline ?? (typeof navigator === 'undefined' ? true : navigator.onLine);

  const destinationsById = createMemo(() => new Map(props.destinations.map((d) => [d.id, d])));

  const recapDays = createMemo(() =>
    buildRecapDays({
      trip: props.trip,
      visits: props.visits,
      destinations: props.destinations,
      journalEntries: props.journalEntries,
      photos: props.photos,
      todayIso,
    }),
  );

  const earlierUnrecapped = createMemo(() =>
    getEarlierUnrecappedDays(recapDays(), todayIso),
  );

  const catchupFingerprint = createMemo(() =>
    buildCatchupFingerprint(earlierUnrecapped().map((d) => d.date)),
  );

  const showCatchupPill = createMemo(() => {
    void dismissVersion();
    if (!canEdit()) return false;
    if (earlierUnrecapped().length === 0) return false;
    return !isRecapCatchupDismissed(props.trip.id, catchupFingerprint());
  });

  const handleDismissCatchup = () => {
    dismissRecapCatchup(props.trip.id, catchupFingerprint());
    setDismissVersion((v) => v + 1);
  };

  const defaultRecapDate = () => {
    const unrecapped = earlierUnrecapped();
    if (unrecapped.length > 0) return unrecapped[0].date;
    const days = recapDays();
    const todayMatch = days.find((d) => d.date === todayIso);
    if (todayMatch) return todayMatch.date;
    return days[days.length - 1]?.date ?? props.trip.start ?? todayIso;
  };

  const timelineDays = createMemo(() =>
    buildTripTimeline(
      props.trip,
      props.visits,
      destinationsById(),
      props.journalEntries,
      props.lodgings,
      props.transits,
    ),
  );

  const photosByVisit = createMemo(() => {
    const map = new Map<string, TripPhoto[]>();
    for (const p of props.photos) {
      if (!p.visit) continue;
      const arr = map.get(p.visit) ?? [];
      arr.push(p);
      map.set(p.visit, arr);
    }
    return map;
  });

  const photosByJournal = createMemo(() => {
    const map = new Map<string, TripPhoto[]>();
    for (const p of props.photos) {
      if (!p.journal_entry) continue;
      const arr = map.get(p.journal_entry) ?? [];
      arr.push(p);
      map.set(p.journal_entry, arr);
    }
    return map;
  });

  const tripLevelPhotos = createMemo(() =>
    props.photos.filter((p) => !p.visit && !p.journal_entry),
  );

  const noteDirty = createFormDirtyTracker(() => ({
    date: noteDate(),
    time: noteTime(),
    title: noteTitle(),
    body: noteBody(),
  }));

  const closeNoteForm = () => {
    setShowNoteForm(false);
    setEditingEntryId(null);
    noteDirty.clearBaseline();
  };

  const openNewNote = (defaultDate?: string | null) => {
    guardNavigation(() => {
      setEditingEntryId(null);
      setNoteDate(defaultDate || props.trip.start || new Date().toISOString().slice(0, 10));
      setNoteTime('');
      setNoteTitle('');
      setNoteBody('');
      setError(null);
      setShowNoteForm(true);
      noteDirty.captureBaseline();
      focusField(titleInput);
    });
  };

  const openEditNote = (entry: JournalEntry) => {
    guardNavigation(() => {
      setEditingEntryId(entry.id);
      setNoteDate(entry.date);
      setNoteTime(entry.time ?? '');
      setNoteTitle(entry.title);
      setNoteBody(entry.body);
      setError(null);
      setShowNoteForm(true);
      noteDirty.captureBaseline();
      focusField(titleInput);
    });
  };

  const saveNote = async (): Promise<boolean> => {
    setError(null);
    setBusy(true);
    const offline = typeof navigator !== 'undefined' && !navigator.onLine;
    try {
      const id = editingEntryId();
      if (id) {
        if (offline || id.startsWith('local:')) {
          throw new Error(
            'Editing existing journal entries requires a connection. You can add new notes while offline.',
          );
        }
        await updateJournalEntry(id, {
          date: noteDate(),
          time: noteTime().trim() || null,
          title: noteTitle().trim(),
          body: noteBody().trim(),
        });
      } else if (offline) {
        await enqueueJournalEntry(props.trip.id, {
          date: noteDate(),
          time: noteTime().trim() || null,
          sort_order: props.journalEntries.length + 1,
          title: noteTitle().trim(),
          body: noteBody().trim(),
        });
      } else {
        await createJournalEntry({
          trip: props.trip.id,
          date: noteDate(),
          time: noteTime().trim() || null,
          sort_order: props.journalEntries.length + 1,
          title: noteTitle().trim(),
          body: noteBody().trim(),
        });
      }
      closeNoteForm();
      if (!offline) {
        await props.onRefresh();
      }
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save journal entry.');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const handleSaveNote = async (e: SubmitEvent) => {
    e.preventDefault();
    await saveNote();
  };

  registerUnsavedForm({
    label: () => (editingEntryId() ? 'Edit Journal Note' : 'New Journal Note'),
    isDirty: () => showNoteForm() && noteDirty.isDirty(),
    save: saveNote,
    discard: closeNoteForm,
  });

  const handleDeleteNote = async (entry: JournalEntry) => {
    setError(null);
    setBusy(true);
    try {
      await deleteJournalEntry(entry.id);
      await props.onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete journal entry.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveTripNotes = async (e: SubmitEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await updateTrip(props.trip.id, { notes: tripNotesDraft().trim() });
      setEditingTripNotes(false);
      await props.onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save trip notes.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveVisitNotes = async (visit: Visit, e: SubmitEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    const offline = typeof navigator !== 'undefined' && !navigator.onLine;
    try {
      if (offline) {
        await enqueueVisitUpdate(props.trip.id, visit.id, { notes: visitNotesDraft().trim() });
      } else {
        await updateVisit(visit.id, { notes: visitNotesDraft().trim() });
      }
      setEditingVisitId(null);
      if (!offline) {
        await props.onRefresh();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save visit notes.');
    } finally {
      setBusy(false);
    }
  };

  const renderNoteForm = (inline: boolean) => (
    <form
      class={inline ? 'inline-edit-form' : 'card editor-card'}
      onSubmit={handleSaveNote}
    >
      <h3 class="card-title">{editingEntryId() ? 'Edit Journal Note' : 'New Journal Note'}</h3>
      <div class="editor-grid">
        <div class="field">
          <label for="je-title">Headline (optional)</label>
          <input
            ref={(el) => {
              titleInput = el;
              focusField(el);
            }}
            id="je-title"
            type="text"
            placeholder="e.g. Driving through Glen Coe, Flat tire"
            value={noteTitle()}
            onInput={(e) => setNoteTitle(e.currentTarget.value)}
          />
        </div>
        <div class="field">
          <label for="je-date">Date</label>
          <TripDatePicker
            id="je-date"
            required
            value={noteDate()}
            onChange={setNoteDate}
            tripStart={props.trip.start}
            tripEnd={props.trip.end}
          />
        </div>
        <div class="field">
          <label for="je-time">Time (optional)</label>
          <input
            id="je-time"
            type="text"
            placeholder="e.g. 14:15"
            value={noteTime()}
            onInput={(e) => setNoteTime(e.currentTarget.value)}
          />
        </div>
      </div>
      <div class="field">
        <label for="je-body">Journal Entry</label>
        <textarea
          id="je-body"
          class="textarea-input"
          rows={4}
          required
          placeholder="Write what happened, weather, road stories, or reflections…"
          value={noteBody()}
          onInput={(e) => setNoteBody(e.currentTarget.value)}
        />
      </div>
      <div class="editor-actions">
        <button type="button" class="btn btn-sm" onClick={closeNoteForm}>
          Cancel
        </button>
        <button type="submit" class="btn btn-primary btn-sm" disabled={busy()}>
          {busy() ? 'Saving…' : 'Save Note'}
        </button>
      </div>
    </form>
  );

  return (
    <div class="tab-panel">
      <div class="toolbar">
        <p class="toolbar-hint">
          Chronological trip story stitching together Visits, Journal notes, and private photos.
        </p>
        <div style={{ display: 'flex', gap: '8px', 'flex-wrap': 'wrap' }}>
          <Show when={canEdit()}>
            <button
              type="button"
              class="btn btn-sm"
              onClick={() => setRecapDate(defaultRecapDate())}
            >
              <Sparkles size={14} aria-hidden="true" />
              Daily Recap
            </button>
          </Show>
          <button type="button" class="btn btn-primary btn-sm" onClick={() => openNewNote()}>
            <Plus size={15} />
            Add Journal Note
          </button>
        </div>
      </div>

      <Show when={showCatchupPill()}>
        <div class="recap-catchup-pill" role="region" aria-label="Earlier un-recapped days">
          <button
            type="button"
            class="recap-catchup-action"
            onClick={() => setRecapDate(earlierUnrecapped()[0].date)}
          >
            <Sparkles size={14} aria-hidden="true" />
            <span>
              {earlierUnrecapped().length} earlier day
              {earlierUnrecapped().length === 1 ? '' : 's'} un-recapped — catch up
            </span>
          </button>
          <button
            type="button"
            class="icon-btn"
            aria-label="Dismiss catch-up reminder"
            title="Dismiss"
            onClick={handleDismissCatchup}
          >
            <X size={14} />
          </button>
        </div>
      </Show>

      <Show when={error()}>
        {(msg) => (
          <div class="form-error" role="alert">
            {msg()}
          </div>
        )}
      </Show>

      {/* Trip Overview Notes + Trip-Level Photos */}
      <div class="card editor-card">
        <div class="toolbar">
          <h3 class="card-title" style={{ margin: 0 }}>
            Trip Overview &amp; Highlights
          </h3>
          <button
            type="button"
            class="btn btn-sm"
            onClick={() => {
              setTripNotesDraft(props.trip.notes);
              setEditingTripNotes((v) => !v);
            }}
          >
            <Pencil size={14} />
            {editingTripNotes() ? 'Close' : 'Edit Notes'}
          </button>
        </div>

        <Show
          when={editingTripNotes()}
          fallback={
            <Show
              when={props.trip.notes.trim()}
              fallback={
                <p class="card-body">No trip overview notes yet. Click Edit Notes to add a recap.</p>
              }
            >
              <MarkdownContent content={props.trip.notes} />
            </Show>
          }
        >
          <form class="editor-card" onSubmit={handleSaveTripNotes}>
            <textarea
              class="textarea-input"
              rows={4}
              value={tripNotesDraft()}
              onInput={(e) => setTripNotesDraft(e.currentTarget.value)}
            />
            <div class="editor-actions">
              <button
                type="button"
                class="btn btn-sm"
                onClick={() => setEditingTripNotes(false)}
              >
                Cancel
              </button>
              <button type="submit" class="btn btn-primary btn-sm" disabled={busy()}>
                Save Notes
              </button>
            </div>
          </form>
        </Show>

        <div class="editor-section">
          <div class="section-label">Trip Photos ({tripLevelPhotos().length})</div>
          <PhotoStrip
            photos={tripLevelPhotos()}
            fileToken={props.fileToken}
            uploadTarget={{ tripId: props.trip.id }}
            onChanged={props.onRefresh}
          />
        </div>
      </div>

      {/* Add New Journal Entry Form (Edit renders inline on the card) */}
      <Show when={showNoteForm() && !editingEntryId()}>{renderNoteForm(false)}</Show>

      {/* Day-by-day Timeline */}
      <Show
        when={timelineDays().length > 0}
        fallback={
          <div class="card empty-state">
            No timeline entries yet. Set trip dates, add Visits in Places &amp; Visits, or click{' '}
            <strong>Add Journal Note</strong>.
          </div>
        }
      >
        <div class="tree-stack">
          <For each={timelineDays()}>
            {(day) => (
              <div class="card detail-panel">
                <div class="toolbar">
                  <div class="list-row-title-line">
                    <h3 class="card-title" style={{ margin: 0 }}>
                      {day.date
                        ? `${day.dayNumber ? `Day ${day.dayNumber} · ` : ''}${day.date}`
                        : 'Undated Visits'}
                    </h3>
                    <TimeAgoBadge date={day.date} />
                  </div>
                  <Show when={day.date}>
                    {(dayDate) => (
                      <div style={{ display: 'flex', gap: '6px', 'flex-wrap': 'wrap' }}>
                        <Show when={canEdit()}>
                          <button
                            type="button"
                            class="btn btn-sm"
                            onClick={() => setRecapDate(dayDate())}
                          >
                            <Sparkles size={13} aria-hidden="true" />
                            Recap
                          </button>
                        </Show>
                        <button
                          type="button"
                          class="btn btn-sm"
                          onClick={() => openNewNote(dayDate())}
                        >
                          <Plus size={14} />
                          Add Note
                        </button>
                      </div>
                    )}
                  </Show>
                </div>

                <Show when={day.stayingAt.length > 0}>
                  <div class="chip-list">
                    <For each={day.stayingAt}>
                      {(stay) => (
                        <Show
                          when={stay.destination}
                          fallback={
                            <span class="pill pill-warm">
                              <BedDouble size={13} style={{ 'margin-right': '4px' }} />
                              Staying at {stay.lodging.name}
                            </span>
                          }
                        >
                          {(d) => (
                            <A
                              href={destinationHref(d().id)}
                              class="pill pill-warm pill-link"
                              title={`Open ${d().name} in Places`}
                            >
                              <BedDouble size={13} style={{ 'margin-right': '4px' }} />
                              Staying at {stay.lodging.name}
                            </A>
                          )}
                        </Show>
                      )}
                    </For>
                  </div>
                </Show>

                <Show
                  when={day.items.length > 0}
                  fallback={<p class="card-body">No visits or notes logged for this day.</p>}
                >
                  <div class="timeline-list">
                    <For each={day.items}>
                      {(item) => (
                        <Switch>
                          <Match when={item.kind === 'visit'}>
                            {(() => {
                              const vItem = item as Extract<typeof item, { kind: 'visit' }>;
                              const visit = vItem.visit;
                              const visitPhotos = () => photosByVisit().get(visit.id) ?? [];
                              return (
                                <article class="timeline-card">
                                  <div class="toolbar">
                                    <div class="list-row-title-line">
                                      <MapPin size={15} class="kind-icon" aria-hidden="true" />
                                      <Show
                                        when={vItem.destination}
                                        fallback={<strong>Place Visit</strong>}
                                      >
                                        {(d) => (
                                          <A
                                            href={destinationHref(d().id)}
                                            class="inline-place-link"
                                            style={{ 'font-weight': 700 }}
                                            title={`Open ${d().name} in Places`}
                                          >
                                            {d().name}
                                          </A>
                                        )}
                                      </Show>
                                      <Show when={visit.time}>
                                        <span class="pill">{visit.time}</span>
                                      </Show>
                                      <span class="pill">{visit.status}</span>
                                      <Show when={visit.verdict}>
                                        <span class="pill pill-warm">{visit.verdict}</span>
                                      </Show>
                                      <Show when={props.pendingIds?.has(visit.id)}>
                                        <span class="pending-sync-badge">Pending sync</span>
                                      </Show>
                                    </div>
                                    <button
                                      type="button"
                                      class="icon-btn"
                                      title="Edit visit notes"
                                      onClick={() => {
                                        if (editingVisitId() === visit.id) {
                                          setEditingVisitId(null);
                                        } else {
                                          setEditingVisitId(visit.id);
                                          setVisitNotesDraft(visit.notes);
                                        }
                                      }}
                                    >
                                      <Pencil size={14} />
                                    </button>
                                  </div>

                                  <Show
                                    when={editingVisitId() === visit.id}
                                    fallback={
                                      <Show when={visit.notes.trim()}>
                                        <MarkdownContent content={visit.notes} />
                                      </Show>
                                    }
                                  >
                                    <form
                                      class="editor-card"
                                      onSubmit={(e) => void handleSaveVisitNotes(visit, e)}
                                    >
                                      <textarea
                                        class="textarea-input"
                                        rows={3}
                                        value={visitNotesDraft()}
                                        onInput={(e) => setVisitNotesDraft(e.currentTarget.value)}
                                      />
                                      <div class="editor-actions">
                                        <button
                                          type="button"
                                          class="btn btn-sm"
                                          onClick={() => setEditingVisitId(null)}
                                        >
                                          Cancel
                                        </button>
                                        <button
                                          type="submit"
                                          class="btn btn-primary btn-sm"
                                          disabled={busy()}
                                        >
                                          Save Visit Note
                                        </button>
                                      </div>
                                    </form>
                                  </Show>

                                  <PhotoStrip
                                    photos={visitPhotos()}
                                    fileToken={props.fileToken}
                                    uploadTarget={{ tripId: props.trip.id, visitId: visit.id }}
                                    onChanged={props.onRefresh}
                                  />
                                </article>
                              );
                            })()}
                          </Match>

                          <Match when={item.kind === 'lodging'}>
                            {(() => {
                              const lItem = item as Extract<typeof item, { kind: 'lodging' }>;
                              const l = lItem.lodging;
                              return (
                                <article class="timeline-card">
                                  <div class="toolbar">
                                    <div class="list-row-title-line">
                                      <BedDouble size={15} class="kind-icon" aria-hidden="true" />
                                      <Show
                                        when={lItem.destination}
                                        fallback={<strong>Check-in: {l.name}</strong>}
                                      >
                                        {(d) => (
                                          <A
                                            href={destinationHref(d().id)}
                                            class="inline-place-link"
                                            style={{ 'font-weight': 700 }}
                                            title={`Open ${d().name} in Places`}
                                          >
                                            Check-in: {l.name}
                                          </A>
                                        )}
                                      </Show>
                                      <Show when={l.check_in_time}>
                                        <span class="pill">{l.check_in_time}</span>
                                      </Show>
                                      <span class="pill pill-warm">
                                        {l.check_in} → {l.check_out}
                                      </span>
                                      <span class="pill">{l.status}</span>
                                    </div>
                                  </div>
                                  <Show when={l.notes.trim()}>
                                    <MarkdownContent content={l.notes} />
                                  </Show>
                                </article>
                              );
                            })()}
                          </Match>

                          <Match when={item.kind === 'transit'}>
                            {(() => {
                              const tItem = item as Extract<typeof item, { kind: 'transit' }>;
                              const t = tItem.transit;
                              return (
                                <article class="timeline-card">
                                  <div class="toolbar">
                                    <div class="list-row-title-line">
                                      <TransitModeIcon mode={t.mode} />
                                      <strong>{t.title}</strong>
                                      <Show when={t.departure_time}>
                                        <span class="pill">{t.departure_time}</span>
                                      </Show>
                                      <span class="pill">{t.mode}</span>
                                      <span class="pill">{t.status}</span>
                                      <Show when={t.origin_name || t.destination_name}>
                                        <span class="pill pill-warm">
                                          {t.origin_name || 'Origin'} → {t.destination_name || 'Destination'}
                                        </span>
                                      </Show>
                                    </div>
                                  </div>
                                  <Show when={t.notes.trim()}>
                                    <MarkdownContent content={t.notes} />
                                  </Show>
                                </article>
                              );
                            })()}
                          </Match>

                          <Match when={item.kind === 'journal'}>
                            {(() => {
                              const jItem = item as Extract<typeof item, { kind: 'journal' }>;
                              const entry = jItem.entry;
                              const entryPhotos = () => photosByJournal().get(entry.id) ?? [];
                              const authorName = () =>
                                entry.author ? props.usersById.get(entry.author)?.name : null;
                              return (
                                <Show
                                  when={showNoteForm() && editingEntryId() === entry.id}
                                  fallback={
                                    <article class="timeline-card timeline-journal">
                                      <div class="toolbar">
                                        <div class="list-row-title-line">
                                          <BookOpen size={15} class="kind-icon" aria-hidden="true" />
                                          <strong>{entry.title || 'Journal Note'}</strong>
                                          <Show when={entry.time}>
                                            <span class="pill">{entry.time}</span>
                                          </Show>
                                          <Show when={authorName()}>
                                            {(name) => <span class="pill">{name()}</span>}
                                          </Show>
                                          <Show when={props.pendingIds?.has(entry.id)}>
                                            <span class="pending-sync-badge">Pending sync</span>
                                          </Show>
                                        </div>
                                        <div class="list-row-actions">
                                          <button
                                            type="button"
                                            class="icon-btn"
                                            title="Edit note"
                                            onClick={() => openEditNote(entry)}
                                          >
                                            <Pencil size={14} />
                                          </button>
                                          <button
                                            type="button"
                                            class="icon-btn"
                                            title="Delete note"
                                            disabled={busy()}
                                            onClick={() => void handleDeleteNote(entry)}
                                          >
                                            <Trash2 size={14} />
                                          </button>
                                        </div>
                                      </div>

                                      <MarkdownContent content={entry.body} />

                                      <PhotoStrip
                                        photos={entryPhotos()}
                                        fileToken={props.fileToken}
                                        uploadTarget={{
                                          tripId: props.trip.id,
                                          journalEntryId: entry.id,
                                        }}
                                        onChanged={props.onRefresh}
                                      />
                                    </article>
                                  }
                                >
                                  {renderNoteForm(true)}
                                </Show>
                              );
                            })()}
                          </Match>
                        </Switch>
                      )}
                    </For>
                  </div>
                </Show>
              </div>
            )}
          </For>
        </div>
      </Show>

      <Show when={recapDate()}>
        {(date) => (
          <DailyRecapDrawer
            trip={props.trip}
            initialDate={date()}
            todayIso={todayIso}
            visits={props.visits}
            destinations={props.destinations}
            lodgings={props.lodgings}
            journalEntries={props.journalEntries}
            photos={props.photos}
            isOnline={isOnline()}
            onClose={() => setRecapDate(null)}
            onSaved={props.onRefresh}
          />
        )}
      </Show>
    </div>
  );
}
