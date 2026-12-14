import { MapPin, Plus, X } from 'lucide-solid';
import { For, Show, createMemo, createSignal, onCleanup } from 'solid-js';
import { Portal } from 'solid-js/web';
import type { Destination, Spot, SpotCategory, Visit } from '@/engine';
import { focusField } from '@/lib/focus';
import { createSpot, createVisit } from '@/lib/pb-places';

export interface ImpromptuSpotModalProps {
  tripId: string;
  tripDestinationIds: string[];
  destinations: Destination[];
  latitude: number;
  longitude: number;
  defaultDestinationId?: string | null;
  defaultDate?: string | null;
  defaultTime?: string | null;
  onClose: () => void;
  onCreated: (created: { spot: Spot; visit: Visit }) => Promise<void> | void;
}

const SPOT_CATEGORIES: readonly SpotCategory[] = [
  'activity',
  'restaurant',
  'park',
  'shop',
  'lodging',
  'tip',
  'other',
];

export function ImpromptuSpotModal(props: ImpromptuSpotModalProps) {
  const candidateDestinations = createMemo(() => {
    const tripSet = new Set(props.tripDestinationIds);
    const linked = props.destinations.filter((d) => tripSet.has(d.id));
    return linked.length > 0 ? linked : props.destinations;
  });

  const [name, setName] = createSignal('');
  const [category, setCategory] = createSignal<SpotCategory>('activity');
  const [destinationId, setDestinationId] = createSignal(
    props.defaultDestinationId || candidateDestinations()[0]?.id || '',
  );
  const [date, setDate] = createSignal(props.defaultDate ?? '');
  const [time, setTime] = createSignal(props.defaultTime ?? '');
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);

  if (typeof window !== 'undefined') {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy()) {
        e.stopPropagation();
        props.onClose();
      }
    };
    window.addEventListener('keydown', handleKey, true);
    onCleanup(() => window.removeEventListener('keydown', handleKey, true));
  }

  const handleSubmit = async (e: SubmitEvent) => {
    e.preventDefault();
    setError(null);
    const trimmedName = name().trim();
    if (!trimmedName) {
      setError('Enter a name for this spot.');
      return;
    }
    const destId = destinationId();
    if (!destId) {
      setError('Select a Destination for this spot.');
      return;
    }

    setBusy(true);
    try {
      const spot = await createSpot({
        destination: destId,
        name: trimmedName,
        category: category(),
        stance: 'recommended',
        recommended_by: '',
        url: '',
        address: '',
        latitude: props.latitude,
        longitude: props.longitude,
        estimated_cost: null,
        estimated_cost_currency: 'USD',
        estimated_cost_unit: null,
        attributes: {},
        notes: '',
      });

      const visit = await createVisit({
        trip: props.tripId,
        spot: spot.id,
        status: 'visited',
        date: date().trim() || null,
        time: time().trim() || null,
        sort_order: 0,
        verdict: null,
        notes: '',
      });

      await props.onCreated({ spot, visit });
      props.onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create spot.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Portal>
      <div
        class="modal-backdrop photo-picker-backdrop"
        role="dialog"
        aria-modal="true"
        aria-label="Create Impromptu Spot"
        onClick={() => {
          if (!busy()) props.onClose();
        }}
      >
        <form
          class="card editor-card modal-card"
          style={{ 'max-width': '480px', width: '100%' }}
          onClick={(e) => e.stopPropagation()}
          onSubmit={(e) => void handleSubmit(e)}
        >
          <div class="row-between">
            <h2
              class="card-title"
              style={{ display: 'flex', 'align-items': 'center', gap: '8px', margin: 0 }}
            >
              <Plus size={18} aria-hidden="true" style={{ color: 'var(--accent-primary)' }} />
              Create Impromptu Spot Here
            </h2>
            <button
              type="button"
              class="icon-btn"
              aria-label="Close"
              disabled={busy()}
              onClick={props.onClose}
            >
              <X size={18} />
            </button>
          </div>

          <div class="exif-coords-pill">
            <MapPin size={13} aria-hidden="true" />
            <span>
              GPS: {props.latitude.toFixed(5)}, {props.longitude.toFixed(5)}
            </span>
          </div>

          <Show when={error()}>
            {(msg) => (
              <div class="form-error" role="alert">
                {msg()}
              </div>
            )}
          </Show>

          <div class="field">
            <label for="imp-spot-name">Spot Name</label>
            <input
              ref={(el) => focusField(el)}
              id="imp-spot-name"
              type="text"
              required
              placeholder="e.g. Scenic Overlook, Roadside Taco Stand"
              value={name()}
              onInput={(e) => setName(e.currentTarget.value)}
            />
          </div>

          <div class="editor-grid">
            <div class="field">
              <label for="imp-spot-dest">Destination</label>
              <select
                id="imp-spot-dest"
                class="select-input"
                value={destinationId()}
                onChange={(e) => setDestinationId(e.currentTarget.value)}
              >
                <For each={candidateDestinations()}>
                  {(d) => (
                    <option value={d.id} selected={d.id === destinationId()}>
                      {d.name}
                    </option>
                  )}
                </For>
              </select>
            </div>

            <div class="field">
              <label for="imp-spot-cat">Category</label>
              <select
                id="imp-spot-cat"
                class="select-input"
                value={category()}
                onChange={(e) => setCategory(e.currentTarget.value as SpotCategory)}
              >
                <For each={SPOT_CATEGORIES}>
                  {(cat) => (
                    <option value={cat} selected={cat === category()}>
                      {cat}
                    </option>
                  )}
                </For>
              </select>
            </div>
          </div>

          <div class="editor-grid">
            <div class="field">
              <label for="imp-visit-date">Visit Date</label>
              <input
                id="imp-visit-date"
                type="date"
                value={date()}
                onInput={(e) => setDate(e.currentTarget.value)}
              />
            </div>

            <div class="field">
              <label for="imp-visit-time">Time (optional)</label>
              <input
                id="imp-visit-time"
                type="time"
                value={time()}
                onInput={(e) => setTime(e.currentTarget.value)}
              />
            </div>
          </div>

          <div class="editor-actions">
            <button type="button" class="btn btn-sm" disabled={busy()} onClick={props.onClose}>
              Cancel
            </button>
            <button type="submit" class="btn btn-primary btn-sm" disabled={busy()}>
              {busy() ? 'Creating…' : 'Create & Link Photo'}
            </button>
          </div>
        </form>
      </div>
    </Portal>
  );
}
