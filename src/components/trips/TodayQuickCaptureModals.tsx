import { Camera, DollarSign, MapPin, NotebookPen, Plus, X } from 'lucide-solid';
import { For, Show, createMemo, createSignal } from 'solid-js';
import { ImpromptuSpotModal } from '@/components/media/ImpromptuSpotModal';
import { PhotoLocationPickerModal } from '@/components/media/PhotoLocationPickerModal';
import {
  extractExifDateAndTime,
  formatExifTimestamp,
  matchPhotoToTripEntities,
  type BudgetCategory,
  type Destination,
  type Lodging,
  type PhotoTripMatchResult,
  type PlaceCategory,
  type TodayVisitItem,
  type Visit,
} from '@/engine';
import { extractPhotoExif } from '@/lib/exif';
import { focusField } from '@/lib/focus';
import { enqueueExpense, enqueueJournalEntry, enqueueTripPhoto } from '@/lib/offline-sync';
import {
  createExpense,
  seedDefaultBudgetCategories,
  uploadExpenseReceipts,
} from '@/lib/pb-budget';
import { createJournalEntry, uploadTripPhoto } from '@/lib/pb-journal';
import { createDestination, createVisit } from '@/lib/pb-places';
import type { TripRecord } from '@/lib/pb-trips';

function currentLocalTimeHHMM(): string {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}

export interface QuickExpenseModalProps {
  trip: TripRecord;
  categories: BudgetCategory[];
  targetDate: string;
  isOnline: boolean;
  onClose: () => void;
  onSaved: () => Promise<void>;
}

export function QuickExpenseModal(props: QuickExpenseModalProps) {
  const [title, setTitle] = createSignal('');
  const [amount, setAmount] = createSignal('');
  const [categoryId, setCategoryId] = createSignal(props.categories[0]?.id ?? '');
  const [notes, setNotes] = createSignal('');
  const [receiptFile, setReceiptFile] = createSignal<File | null>(null);
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);

  const handleSubmit = async (e: SubmitEvent) => {
    e.preventDefault();
    setError(null);
    const trimmed = title().trim();
    const num = Number(amount());
    if (!trimmed) {
      setError('Enter a short description for the expense.');
      return;
    }
    if (!Number.isFinite(num) || num <= 0) {
      setError('Enter a valid amount greater than 0.');
      return;
    }

    setBusy(true);
    try {
      let resolvedCatId = categoryId() || props.categories[0]?.id || '';
      if (!resolvedCatId && props.isOnline) {
        const seeded = await seedDefaultBudgetCategories(props.trip.id);
        resolvedCatId = seeded[0]?.id ?? '';
      }
      if (!resolvedCatId) {
        setError('No budget categories exist yet. Open Budget once while online to initialize.');
        setBusy(false);
        return;
      }

      const currency = props.trip.home_currency || 'USD';
      const payload = {
        trip: props.trip.id,
        category: resolvedCatId,
        visit: null,
        lodging: null,
        transit: null,
        title: trimmed,
        status: 'spent' as const,
        amount: num,
        currency,
        home_amount: null,
        date: props.targetDate,
        notes: notes().trim(),
      };

      const file = receiptFile();
      if (props.isOnline) {
        const created = await createExpense(payload);
        if (file) {
          await uploadExpenseReceipts(created.id, [file]);
        }
      } else {
        await enqueueExpense(props.trip.id, payload, file ? [file] : []);
      }
      await props.onSaved();
      props.onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to log expense.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      class="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Quick Expense"
      onClick={props.onClose}
    >
      <form
        class="card editor-card modal-card"
        style={{ 'max-width': '480px', width: '100%' }}
        onClick={(e) => e.stopPropagation()}
        onSubmit={handleSubmit}
      >
        <div class="row-between">
          <h2 class="card-title" style={{ display: 'flex', 'align-items': 'center', gap: '8px', margin: 0 }}>
            <DollarSign size={18} aria-hidden="true" />
            Quick Expense
          </h2>
          <button type="button" class="icon-btn" aria-label="Close" onClick={props.onClose}>
            <X size={18} />
          </button>
        </div>

        <Show when={!props.isOnline}>
          <div class="field-hint">Offline mode: expense &amp; receipt will queue in your Outbox.</div>
        </Show>

        <Show when={error()}>
          {(msg) => <div class="form-error" role="alert">{msg()}</div>}
        </Show>

        <div class="editor-grid">
          <div class="field">
            <label for="qe-title">What did you spend on?</label>
            <input
              ref={(el) => focusField(el)}
              id="qe-title"
              type="text"
              required
              placeholder="e.g. Fuel, Lunch, Park Pass"
              value={title()}
              onInput={(e) => setTitle(e.currentTarget.value)}
            />
          </div>

          <div class="field">
            <label for="qe-amount">Amount ({props.trip.home_currency || 'USD'})</label>
            <input
              id="qe-amount"
              type="number"
              step="0.01"
              min="0.01"
              inputMode="decimal"
              required
              placeholder="0.00"
              value={amount()}
              onInput={(e) => setAmount(e.currentTarget.value)}
            />
          </div>
        </div>

        <Show when={props.categories.length > 0}>
          <div class="field">
            <label for="qe-cat">Category</label>
            <select
              id="qe-cat"
              class="select-input"
              value={categoryId()}
              onChange={(e) => setCategoryId(e.currentTarget.value)}
            >
              <For each={props.categories}>
                {(cat) => (
                  <option value={cat.id} selected={cat.id === categoryId()}>
                    {cat.name}
                  </option>
                )}
              </For>
            </select>
          </div>
        </Show>

        <div class="field">
          <label for="qe-receipt">Receipt photo (optional)</label>
          <input
            id="qe-receipt"
            type="file"
            accept="image/*"
            capture="environment"
            onChange={(e) => setReceiptFile(e.currentTarget.files?.[0] ?? null)}
          />
        </div>

        <div class="field">
          <label for="qe-notes">Notes (optional)</label>
          <input
            id="qe-notes"
            type="text"
            placeholder="Any quick details…"
            value={notes()}
            onInput={(e) => setNotes(e.currentTarget.value)}
          />
        </div>

        <div class="editor-actions">
          <button type="button" class="btn btn-sm" onClick={props.onClose} disabled={busy()}>
            Cancel
          </button>
          <button type="submit" class="btn btn-primary btn-sm" disabled={busy()}>
            {busy() ? 'Saving…' : props.isOnline ? 'Save Expense' : 'Queue Offline'}
          </button>
        </div>
      </form>
    </div>
  );
}

export interface QuickNoteModalProps {
  tripId: string;
  targetDate: string;
  isOnline: boolean;
  onClose: () => void;
  onSaved: () => Promise<void>;
}

export function QuickNoteModal(props: QuickNoteModalProps) {
  const [title, setTitle] = createSignal('');
  const [body, setBody] = createSignal('');
  const [time, setTime] = createSignal(currentLocalTimeHHMM());
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);

  const handleSubmit = async (e: SubmitEvent) => {
    e.preventDefault();
    setError(null);
    if (!body().trim()) {
      setError('Write a quick note before saving.');
      return;
    }

    setBusy(true);
    try {
      const payload = {
        date: props.targetDate,
        time: time().trim() || null,
        sort_order: 0,
        title: title().trim(),
        body: body().trim(),
      };
      if (props.isOnline) {
        await createJournalEntry({ trip: props.tripId, ...payload });
      } else {
        await enqueueJournalEntry(props.tripId, payload);
      }
      await props.onSaved();
      props.onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save note.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      class="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Quick Journal Note"
      onClick={props.onClose}
    >
      <form
        class="card editor-card modal-card"
        style={{ 'max-width': '480px', width: '100%' }}
        onClick={(e) => e.stopPropagation()}
        onSubmit={handleSubmit}
      >
        <div class="row-between">
          <h2 class="card-title" style={{ display: 'flex', 'align-items': 'center', gap: '8px', margin: 0 }}>
            <NotebookPen size={18} aria-hidden="true" />
            Quick Note · {props.targetDate}
          </h2>
          <button type="button" class="icon-btn" aria-label="Close" onClick={props.onClose}>
            <X size={18} />
          </button>
        </div>

        <Show when={!props.isOnline}>
          <div class="field-hint">Offline mode: note will queue in your Outbox and sync later.</div>
        </Show>

        <Show when={error()}>
          {(msg) => <div class="form-error" role="alert">{msg()}</div>}
        </Show>

        <div class="editor-grid">
          <div class="field">
            <label for="qn-title">Headline (optional)</label>
            <input
              id="qn-title"
              type="text"
              placeholder="e.g. Sunset at the marina"
              value={title()}
              onInput={(e) => setTitle(e.currentTarget.value)}
            />
          </div>
          <div class="field">
            <label for="qn-time">Time</label>
            <input
              id="qn-time"
              type="time"
              value={time()}
              onInput={(e) => setTime(e.currentTarget.value)}
            />
          </div>
        </div>

        <div class="field">
          <label for="qn-body">Note</label>
          <textarea
            ref={(el) => focusField(el)}
            id="qn-body"
            class="textarea-input"
            rows={4}
            required
            placeholder="Capture a highlight, tip, or memory…"
            value={body()}
            onInput={(e) => setBody(e.currentTarget.value)}
          />
        </div>

        <div class="editor-actions">
          <button type="button" class="btn btn-sm" onClick={props.onClose} disabled={busy()}>
            Cancel
          </button>
          <button type="submit" class="btn btn-primary btn-sm" disabled={busy()}>
            {busy() ? 'Saving…' : props.isOnline ? 'Save Note' : 'Queue Offline'}
          </button>
        </div>
      </form>
    </div>
  );
}

export interface QuickPhotoModalProps {
  trip: TripRecord;
  targetDate: string;
  todayVisits: TodayVisitItem[];
  allVisits: Visit[];
  destinations: Destination[];
  lodgings: Lodging[];
  isOnline: boolean;
  onClose: () => void;
  onSaved: () => Promise<void>;
}

export function QuickPhotoModal(props: QuickPhotoModalProps) {
  const defaultVisitId =
    props.todayVisits.find((v) => v.visit.status === 'visited')?.visit.id ??
    props.todayVisits[0]?.visit.id ??
    '';
  const [file, setFile] = createSignal<File | null>(null);
  const [visitId, setVisitId] = createSignal(defaultVisitId);
  const [caption, setCaption] = createSignal('');
  const [latitude, setLatitude] = createSignal<number | null>(null);
  const [longitude, setLongitude] = createSignal<number | null>(null);
  const [takenAt, setTakenAt] = createSignal<string | null>(null);
  const [matchResult, setMatchResult] = createSignal<PhotoTripMatchResult | null>(null);
  const [customVisit, setCustomVisit] = createSignal<{ id: string; label: string } | null>(null);
  const [showPinPicker, setShowPinPicker] = createSignal(false);
  const [showImpromptu, setShowImpromptu] = createSignal(false);
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);

  const runMatch = (lat: number | null, lng: number | null, ts: string | null) => {
    if (lat === null || lng === null) {
      setMatchResult(null);
      return null;
    }
    const res = matchPhotoToTripEntities({
      latitude: lat,
      longitude: lng,
      takenAt: ts,
      selectedDate: props.targetDate,
      visits: props.allVisits,
      lodgings: props.lodgings,
      destinations: props.destinations,
    });
    setMatchResult(res);
    return res;
  };

  const handleFileChange = (chosen: File | null) => {
    setFile(chosen);
    setLatitude(null);
    setLongitude(null);
    setTakenAt(null);
    setMatchResult(null);
    if (!chosen) return;
    void extractPhotoExif(chosen).then((exif) => {
      setLatitude(exif.latitude);
      setLongitude(exif.longitude);
      setTakenAt(exif.takenAt);
      const res = runMatch(exif.latitude, exif.longitude, exif.takenAt);
      if (res?.bestMatch?.kind === 'visit' && res.bestMatch.visitId) {
        setVisitId(res.bestMatch.visitId);
        if (!props.todayVisits.some((v) => v.visit.id === res.bestMatch!.visitId)) {
          setCustomVisit({ id: res.bestMatch.visitId, label: res.bestMatch.label });
        }
      }
    });
  };

  const handleSubmit = async (e: SubmitEvent) => {
    e.preventDefault();
    setError(null);
    const chosen = file();
    if (!chosen) {
      setError('Select or capture a photo first.');
      return;
    }

    setBusy(true);
    try {
      const payload = {
        trip: props.trip.id,
        visit: visitId() || null,
        journal_entry: null,
        file: chosen,
        caption: caption().trim(),
        latitude: latitude(),
        longitude: longitude(),
        taken_at: takenAt(),
      };
      if (props.isOnline) {
        await uploadTripPhoto(payload);
      } else {
        await enqueueTripPhoto(payload);
      }
      await props.onSaved();
      props.onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to upload photo.');
    } finally {
      setBusy(false);
    }
  };

  const formattedTime = () => formatExifTimestamp(takenAt());
  const bestMatch = () => matchResult()?.bestMatch ?? null;

  return (
    <div
      class="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Quick Photo"
      onClick={props.onClose}
    >
      <form
        class="card editor-card modal-card"
        style={{ 'max-width': '480px', width: '100%' }}
        onClick={(e) => e.stopPropagation()}
        onSubmit={handleSubmit}
      >
        <div class="row-between">
          <h2 class="card-title" style={{ display: 'flex', 'align-items': 'center', gap: '8px', margin: 0 }}>
            <Camera size={18} aria-hidden="true" />
            Quick Photo
          </h2>
          <button type="button" class="icon-btn" aria-label="Close" onClick={props.onClose}>
            <X size={18} />
          </button>
        </div>

        <Show when={!props.isOnline}>
          <div class="field-hint">Offline mode: photo will be compressed &amp; queued in your Outbox.</div>
        </Show>

        <Show when={error()}>
          {(msg) => <div class="form-error" role="alert">{msg()}</div>}
        </Show>

        <div class="field">
          <label for="qp-file">Photo</label>
          <input
            id="qp-file"
            type="file"
            accept="image/*,.heic,.heif"
            required
            onChange={(e) => handleFileChange(e.currentTarget.files?.[0] ?? null)}
          />
        </div>

        <Show when={file()}>
          <div class="row-between" style={{ gap: '8px', 'flex-wrap': 'wrap' }}>
            <Show
              when={bestMatch() || formattedTime()}
              fallback={
                <span class="field-hint">
                  {latitude() !== null ? 'EXIF GPS detected' : 'No EXIF GPS found'}
                </span>
              }
            >
              <div class="exif-match-chip">
                <MapPin size={12} aria-hidden="true" />
                <span>
                  {bestMatch() ? `Matched: ${bestMatch()!.label}` : 'EXIF'}
                  {formattedTime() ? ` · ${formattedTime()}` : ''}
                </span>
              </div>
            </Show>
            <div style={{ display: 'flex', gap: '6px', 'flex-wrap': 'wrap' }}>
              <button
                type="button"
                class="btn btn-sm"
                onClick={() => setShowPinPicker(true)}
              >
                <MapPin size={13} aria-hidden="true" />
                {latitude() !== null ? 'Edit Pin' : 'Set Pin'}
              </button>
              <Show
                when={
                  props.isOnline &&
                  latitude() !== null &&
                  longitude() !== null &&
                  matchResult()?.outsideAllPlaces
                }
              >
                <button
                  type="button"
                  class="btn btn-sm"
                  onClick={() => setShowImpromptu(true)}
                >
                  <Plus size={13} aria-hidden="true" />
                  Create Place Here
                </button>
              </Show>
            </div>
          </div>
        </Show>

        <Show when={props.todayVisits.length > 0 || customVisit()}>
          <div class="field">
            <label for="qp-visit">Link to Stop (optional)</label>
            <select
              id="qp-visit"
              class="select-input"
              value={visitId()}
              onChange={(e) => setVisitId(e.currentTarget.value)}
            >
              <option value="" selected={visitId() === ''}>
                General trip photo
              </option>
              <For each={props.todayVisits}>
                {(item) => (
                  <option value={item.visit.id} selected={item.visit.id === visitId()}>
                    {item.destination?.name ?? 'Scheduled Stop'}
                  </option>
                )}
              </For>
              <Show
                when={
                  customVisit() &&
                  !props.todayVisits.some((v) => v.visit.id === customVisit()!.id)
                    ? customVisit()
                    : null
                }
              >
                {(cv) => (
                  <option value={cv().id} selected={cv().id === visitId()}>
                    {cv().label}
                  </option>
                )}
              </Show>
            </select>
          </div>
        </Show>

        <div class="field">
          <label for="qp-caption">Caption (optional)</label>
          <input
            id="qp-caption"
            type="text"
            placeholder="Add a caption…"
            value={caption()}
            onInput={(e) => setCaption(e.currentTarget.value)}
          />
        </div>

        <div class="editor-actions">
          <button type="button" class="btn btn-sm" onClick={props.onClose} disabled={busy()}>
            Cancel
          </button>
          <button type="submit" class="btn btn-primary btn-sm" disabled={busy()}>
            {busy() ? 'Saving…' : props.isOnline ? 'Upload Photo' : 'Queue Offline'}
          </button>
        </div>
      </form>

      <Show when={showPinPicker()}>
        <PhotoLocationPickerModal
          caption={caption() || file()?.name || 'Photo'}
          latitude={latitude()}
          longitude={longitude()}
          onClose={() => setShowPinPicker(false)}
          onSave={(coords) => {
            setLatitude(coords.latitude);
            setLongitude(coords.longitude);
            runMatch(coords.latitude, coords.longitude, takenAt());
          }}
        />
      </Show>

      <Show when={showImpromptu() && latitude() !== null && longitude() !== null}>
        {(() => {
          const { date: exifDate, time: exifTime } = extractExifDateAndTime(takenAt());
          return (
            <ImpromptuSpotModal
              tripId={props.trip.id}
              latitude={latitude()!}
              longitude={longitude()!}
              defaultDate={exifDate ?? props.targetDate}
              defaultTime={exifTime}
              onClose={() => setShowImpromptu(false)}
              onCreated={async ({ destination, visit }) => {
                setCustomVisit({ id: visit.id, label: destination.name });
                setVisitId(visit.id);
                setMatchResult({
                  bestMatch: {
                    kind: 'visit',
                    visitId: visit.id,
                    lodgingId: null,
                    destinationId: destination.id,
                    label: destination.name,
                    distanceM: 0,
                    effectiveRadiusM: 300,
                    dateMatches: true,
                  },
                  allMatches: [],
                  nearestDestinationId: destination.id,
                  outsideAllPlaces: false,
                });
                await props.onSaved();
              }}
            />
          );
        })()}
      </Show>
    </div>
  );
}

export interface QuickAddStopModalProps {
  trip: TripRecord;
  destinations: Destination[];
  targetDate: string;
  onClose: () => void;
  onSaved: () => Promise<void>;
}

const PLACE_CATEGORIES: readonly PlaceCategory[] = [
  'activity',
  'restaurant',
  'park',
  'shop',
  'lodging',
  'area',
  'tip',
  'other',
];

export function QuickAddStopModal(props: QuickAddStopModalProps) {
  const sortedPlaces = createMemo(() =>
    [...props.destinations].sort((a, b) => a.name.localeCompare(b.name)),
  );

  const [mode, setMode] = createSignal<'existing' | 'new'>(
    sortedPlaces().length > 0 ? 'existing' : 'new',
  );
  const [placeId, setPlaceId] = createSignal(sortedPlaces()[0]?.id ?? '');
  const [newName, setNewName] = createSignal('');
  const [newCategory, setNewCategory] = createSignal<PlaceCategory>('activity');
  const [time, setTime] = createSignal('');
  const [notes, setNotes] = createSignal('');
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);

  const handleSubmit = async (e: SubmitEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      let resolvedPlaceId = placeId();
      if (mode() === 'new') {
        if (!newName().trim()) {
          setError('Place name is required.');
          setBusy(false);
          return;
        }
        const createdPlace = await createDestination({
          name: newName().trim(),
          category: newCategory(),
          stance: 'recommended',
          tags: [],
          recommended_by: '',
          url: '',
          address: '',
          latitude: null,
          longitude: null,
          estimated_cost: null,
          estimated_cost_currency: 'USD',
          estimated_cost_unit: null,
          attributes: {},
          notes: '',
        });
        resolvedPlaceId = createdPlace.id;
      } else if (!resolvedPlaceId) {
        setError('Pick an existing place or switch to New Place.');
        setBusy(false);
        return;
      }

      await createVisit({
        trip: props.trip.id,
        destination: resolvedPlaceId,
        status: 'planned',
        date: props.targetDate,
        time: time().trim() || null,
        sort_order: 0,
        verdict: null,
        notes: notes().trim(),
      });
      await props.onSaved();
      props.onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add stop.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      class="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Add Stop Today"
      onClick={props.onClose}
    >
      <form
        class="card editor-card modal-card"
        style={{ 'max-width': '480px', width: '100%' }}
        onClick={(e) => e.stopPropagation()}
        onSubmit={handleSubmit}
      >
        <div class="row-between">
          <h2 class="card-title" style={{ display: 'flex', 'align-items': 'center', gap: '8px', margin: 0 }}>
            <MapPin size={18} aria-hidden="true" />
            Add Stop · {props.targetDate}
          </h2>
          <button type="button" class="icon-btn" aria-label="Close" onClick={props.onClose}>
            <X size={18} />
          </button>
        </div>

        <Show when={error()}>
          {(msg) => <div class="form-error" role="alert">{msg()}</div>}
        </Show>

        <div class="filter-group">
          <button
            type="button"
            class="chip"
            classList={{ active: mode() === 'existing' }}
            disabled={sortedPlaces().length === 0}
            onClick={() => setMode('existing')}
          >
            Saved Place ({sortedPlaces().length})
          </button>
          <button
            type="button"
            class="chip"
            classList={{ active: mode() === 'new' }}
            onClick={() => setMode('new')}
          >
            New Impromptu Place
          </button>
        </div>

        <Show
          when={mode() === 'existing'}
          fallback={
            <div class="editor-grid">
              <div class="field">
                <label for="qs-name">Place Name</label>
                <input
                  ref={(el) => focusField(el)}
                  id="qs-name"
                  type="text"
                  required
                  placeholder="e.g. Roadside Taco Stand, Scenic Overlook"
                  value={newName()}
                  onInput={(e) => setNewName(e.currentTarget.value)}
                />
              </div>
              <div class="field">
                <label for="qs-cat">Category</label>
                <select
                  id="qs-cat"
                  class="select-input"
                  value={newCategory()}
                  onChange={(e) => setNewCategory(e.currentTarget.value as PlaceCategory)}
                >
                  <For each={PLACE_CATEGORIES}>
                    {(c) => (
                      <option value={c} selected={c === newCategory()}>
                        {c}
                      </option>
                    )}
                  </For>
                </select>
              </div>
            </div>
          }
        >
          <div class="field">
            <label for="qs-existing">Place</label>
            <select
              id="qs-existing"
              class="select-input"
              value={placeId()}
              onChange={(e) => setPlaceId(e.currentTarget.value)}
            >
              <For each={sortedPlaces()}>
                {(d) => (
                  <option value={d.id} selected={d.id === placeId()}>
                    {d.name} ({d.category})
                  </option>
                )}
              </For>
            </select>
          </div>
        </Show>

        <div class="editor-grid">
          <div class="field">
            <label for="qs-time">Time (optional)</label>
            <input
              id="qs-time"
              type="time"
              value={time()}
              onInput={(e) => setTime(e.currentTarget.value)}
            />
          </div>
          <div class="field">
            <label for="qs-notes">Quick Note (optional)</label>
            <input
              id="qs-notes"
              type="text"
              placeholder="Parking, reservation, etc."
              value={notes()}
              onInput={(e) => setNotes(e.currentTarget.value)}
            />
          </div>
        </div>

        <div class="editor-actions">
          <button type="button" class="btn btn-sm" onClick={props.onClose} disabled={busy()}>
            Cancel
          </button>
          <button type="submit" class="btn btn-primary btn-sm" disabled={busy()}>
            {busy() ? 'Adding…' : 'Add to Today'}
          </button>
        </div>
      </form>
    </div>
  );
}
