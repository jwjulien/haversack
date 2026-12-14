import { MapPin, RotateCcw, X } from 'lucide-solid';
import { Show, createSignal, onCleanup } from 'solid-js';
import { Portal } from 'solid-js/web';
import { CoordinatePicker } from '@/components/maps/CoordinatePicker';
import { parseCoordinatePair } from '@/engine';

export interface PhotoLocationPickerModalProps {
  title?: string;
  previewUrl?: string | null;
  caption?: string;
  /** Current explicit photo coordinates (from EXIF or previous manual override). */
  latitude: number | null;
  longitude: number | null;
  /** Optional fallback coordinates (attached Spot or Destination) used to center the map or explain inheritance. */
  fallbackCoords?: { latitude: number; longitude: number; label: string } | null;
  onClose: () => void;
  onSave: (coords: { latitude: number | null; longitude: number | null }) => Promise<void> | void;
}

function formatCoords(lat: number | null, lng: number | null): string {
  if (lat === null || lng === null) return '';
  return `${lat.toFixed(6)}, ${lng.toFixed(6)}`;
}

export function PhotoLocationPickerModal(props: PhotoLocationPickerModalProps) {
  const [coordsText, setCoordsText] = createSignal(formatCoords(props.latitude, props.longitude));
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

  const initialCenter = () => {
    if (props.latitude !== null && props.longitude !== null) {
      return { latitude: props.latitude, longitude: props.longitude };
    }
    if (props.fallbackCoords) {
      return {
        latitude: props.fallbackCoords.latitude,
        longitude: props.fallbackCoords.longitude,
      };
    }
    return null;
  };

  const handleUseFallback = () => {
    const fb = props.fallbackCoords;
    if (!fb) return;
    setCoordsText(formatCoords(fb.latitude, fb.longitude));
    setError(null);
  };

  const handleSubmit = async (e: SubmitEvent) => {
    e.preventDefault();
    setError(null);

    const raw = coordsText().trim();
    let nextLat: number | null = null;
    let nextLng: number | null = null;

    if (raw) {
      const parsed = parseCoordinatePair(raw);
      if (!parsed) {
        setError('Enter valid coordinates (e.g. 45.4744, -84.6669) or click on the map.');
        return;
      }
      nextLat = parsed.latitude;
      nextLng = parsed.longitude;
    }

    setBusy(true);
    try {
      await props.onSave({ latitude: nextLat, longitude: nextLng });
      props.onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save photo location.');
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
        aria-label={props.title ?? 'Photo Location Picker'}
        onClick={() => {
          if (!busy()) props.onClose();
        }}
      >
        <form
          class="card editor-card modal-card"
          style={{ 'max-width': '560px', width: '100%' }}
          onClick={(e) => e.stopPropagation()}
          onSubmit={(e) => void handleSubmit(e)}
        >
          <div class="row-between">
            <h2
              class="card-title"
              style={{ display: 'flex', 'align-items': 'center', gap: '8px', margin: 0 }}
            >
              <MapPin size={18} aria-hidden="true" style={{ color: 'var(--accent-primary)' }} />
              {props.title ?? 'Photo Location Picker'}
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

          <Show when={props.previewUrl || props.caption}>
            <div class="photo-picker-preview-row">
              <Show when={props.previewUrl}>
                {(url) => (
                  <img
                    src={url()}
                    alt={props.caption || 'Photo preview'}
                    class="photo-picker-thumb"
                  />
                )}
              </Show>
              <div class="photo-picker-meta">
                <Show when={props.caption}>
                  <strong>{props.caption}</strong>
                </Show>
                <span class="field-hint">
                  {props.latitude !== null && props.longitude !== null
                    ? 'Using exact photo pin (EXIF or manual override).'
                    : props.fallbackCoords
                      ? `Currently inheriting coordinates from ${props.fallbackCoords.label}.`
                      : 'No location set yet — click the map or paste coordinates.'}
                </span>
              </div>
            </div>
          </Show>

          <Show when={error()}>
            {(msg) => (
              <div class="form-error" role="alert">
                {msg()}
              </div>
            )}
          </Show>

          <CoordinatePicker
            id="photo-loc-coords"
            label="Photo Pin Coordinates"
            coordsText={coordsText()}
            initialCenter={initialCenter()}
            onChangeText={setCoordsText}
          />

          <Show when={props.fallbackCoords}>
            {(fb) => (
              <div class="row-between" style={{ gap: '8px', 'flex-wrap': 'wrap' }}>
                <span class="field-hint">
                  Default: {fb().label} ({fb().latitude.toFixed(4)}, {fb().longitude.toFixed(4)})
                </span>
                <button
                  type="button"
                  class="btn btn-sm"
                  onClick={handleUseFallback}
                >
                  <RotateCcw size={13} aria-hidden="true" />
                  Pin to {fb().label}
                </button>
              </div>
            )}
          </Show>

          <div class="editor-actions" style={{ 'justify-content': 'space-between' }}>
            <Show when={coordsText().trim()} fallback={<span />}>
              <button
                type="button"
                class="btn btn-sm"
                disabled={busy()}
                onClick={() => setCoordsText('')}
              >
                Clear Pin
              </button>
            </Show>
            <div style={{ display: 'flex', gap: '8px' }}>
              <button type="button" class="btn btn-sm" disabled={busy()} onClick={props.onClose}>
                Cancel
              </button>
              <button type="submit" class="btn btn-primary btn-sm" disabled={busy()}>
                {busy() ? 'Saving…' : 'Save Location'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </Portal>
  );
}
