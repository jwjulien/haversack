import { A } from '@solidjs/router';
import { confirmDialog } from '@/lib/confirm-dialog';
import { Calendar, ChevronLeft, ChevronRight, Clock, Compass, MapPin, Trash2, X } from 'lucide-solid';
import { Show, createEffect, createSignal, onCleanup } from 'solid-js';
import { TimeAgoBadge } from '@/components/TimeAgoBadge';
import { PhotoLocationPickerModal } from '@/components/media/PhotoLocationPickerModal';
import { formatExifTimestamp, type EnrichedGalleryPhoto } from '@/engine';
import {
  deleteTripPhoto,
  getPhotoUrl,
  updatePhotoCaption,
  updatePhotoLocation,
} from '@/lib/pb-journal';

export interface GalleryLightboxProps {
  photos: EnrichedGalleryPhoto[];
  activeIndex: number | null;
  fileToken: string;
  onIndexChange: (index: number | null) => void;
  onChanged?: () => Promise<void>;
}

export function GalleryLightbox(props: GalleryLightboxProps) {
  const [editingCaption, setEditingCaption] = createSignal('');
  const [saving, setSaving] = createSignal(false);
  const [showLocationPicker, setShowLocationPicker] = createSignal(false);

  const activeItem = () => {
    const idx = props.activeIndex;
    if (idx === null) return null;
    return props.photos[idx] ?? null;
  };

  createEffect(() => {
    const item = activeItem();
    setEditingCaption(item?.photo.caption ?? '');
  });

  const close = () => props.onIndexChange(null);

  const step = (delta: -1 | 1) => {
    const idx = props.activeIndex;
    if (idx === null || props.photos.length === 0) return;
    const next = (idx + delta + props.photos.length) % props.photos.length;
    props.onIndexChange(next);
  };

  const handleKeyDown = (e: KeyboardEvent) => {
    if (props.activeIndex === null) return;
    // Ignore arrow keys while typing in the caption input
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') {
      if (e.key === 'Escape') close();
      return;
    }
    if (e.key === 'Escape') close();
    if (e.key === 'ArrowLeft') step(-1);
    if (e.key === 'ArrowRight') step(1);
  };

  if (typeof window !== 'undefined') {
    window.addEventListener('keydown', handleKeyDown);
    onCleanup(() => window.removeEventListener('keydown', handleKeyDown));
  }

  const handleSaveCaption = async (e: SubmitEvent) => {
    e.preventDefault();
    const item = activeItem();
    if (!item) return;
    setSaving(true);
    try {
      await updatePhotoCaption(item.photo.id, editingCaption());
      await props.onChanged?.();
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    const item = activeItem();
    if (!item) return;
    if (
      !(await confirmDialog({
        title: 'Delete Photo',
        message: 'Delete this photo permanently?',
        confirmLabel: 'Delete',
      }))
    ) {
      return;
    }
    setSaving(true);
    try {
      await deleteTripPhoto(item.photo.id);
      close();
      await props.onChanged?.();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Show when={activeItem()}>
      {(item) => {
        const placeHref = () => {
          const destId = item().destinationId;
          return destId ? `/destinations/${destId}` : null;
        };

        const placeLabel = () => item().destinationName ?? null;

        return (
          <div class="lightbox-backdrop" role="dialog" aria-modal="true" onClick={close}>
            <div class="lightbox-panel" onClick={(e) => e.stopPropagation()}>
              <div class="lightbox-topbar">
                <div class="chip-list" style={{ 'align-items': 'center' }}>
                  <span class="list-row-sub">
                    {(props.activeIndex ?? 0) + 1} / {props.photos.length}
                  </span>
                  <A
                    href={`/trips/${item().tripId}`}
                    class="pill"
                    style={{ 'text-decoration': 'none' }}
                    onClick={close}
                  >
                    <Compass size={13} />
                    {item().tripName}
                  </A>
                  <Show when={placeHref() && placeLabel()}>
                    <A
                      href={placeHref()!}
                      class="pill"
                      style={{ 'text-decoration': 'none' }}
                      onClick={close}
                    >
                      <MapPin size={13} />
                      {placeLabel()}
                    </A>
                  </Show>
                  <Show when={item().date}>
                    {(d) => (
                      <>
                        <span class="pill">
                          <Calendar size={13} />
                          {d()}
                        </span>
                        <TimeAgoBadge date={d()} />
                      </>
                    )}
                  </Show>
                  <Show when={formatExifTimestamp(item().photo.taken_at)}>
                    {(ts) => (
                      <span class="pill">
                        <Clock size={12} aria-hidden="true" />
                        {ts()}
                      </span>
                    )}
                  </Show>
                </div>

                <div class="header-actions">
                  <Show when={item().latitude !== null && item().longitude !== null}>
                    <A
                      href={`/destinations?view=discover&lat=${item().latitude}&lng=${item().longitude}&radius=3000`}
                      class="btn btn-sm"
                      title="Discover landmarks and places near where this photo was taken"
                      onClick={close}
                    >
                      <Compass size={14} aria-hidden="true" />
                      What&apos;s Nearby?
                    </A>
                  </Show>
                  <button
                    type="button"
                    class="btn btn-sm"
                    title="Set or override photo pin on the Photo Map"
                    disabled={saving()}
                    onClick={() => setShowLocationPicker(true)}
                  >
                    <MapPin size={14} aria-hidden="true" />
                    {item().coordSource === 'photo' ? 'Edit Pin' : 'Set Location'}
                  </button>
                  <button
                    type="button"
                    class="icon-btn"
                    title="Delete photo"
                    aria-label="Delete photo"
                    disabled={saving()}
                    onClick={() => void handleDelete()}
                  >
                    <Trash2 size={16} />
                  </button>
                  <button
                    type="button"
                    class="icon-btn"
                    title="Close"
                    aria-label="Close lightbox"
                    onClick={close}
                  >
                    <X size={18} />
                  </button>
                </div>
              </div>

              <div class="lightbox-stage">
                <Show when={props.photos.length > 1}>
                  <button
                    type="button"
                    class="icon-btn lightbox-nav"
                    aria-label="Previous photo"
                    onClick={() => step(-1)}
                  >
                    <ChevronLeft size={22} />
                  </button>
                </Show>

                <img
                  src={getPhotoUrl(item().photo, props.fileToken, '1200x0')}
                  alt={item().photo.caption || item().destinationName || item().tripName}
                  class="lightbox-img"
                />

                <Show when={props.photos.length > 1}>
                  <button
                    type="button"
                    class="icon-btn lightbox-nav"
                    aria-label="Next photo"
                    onClick={() => step(1)}
                  >
                    <ChevronRight size={22} />
                  </button>
                </Show>
              </div>

              <form class="inline-form" onSubmit={handleSaveCaption}>
                <input
                  type="text"
                  class="text-input compact-input"
                  placeholder="Add a caption…"
                  value={editingCaption()}
                  onInput={(e) => setEditingCaption(e.currentTarget.value)}
                />
                <button type="submit" class="btn btn-primary btn-sm" disabled={saving()}>
                  {saving() ? 'Saving…' : 'Save Caption'}
                </button>
              </form>
            </div>

            <Show when={showLocationPicker()}>
              <PhotoLocationPickerModal
                previewUrl={getPhotoUrl(item().photo, props.fileToken, '300x300')}
                caption={item().photo.caption || item().destinationName || item().tripName}
                latitude={item().photo.latitude ?? null}
                longitude={item().photo.longitude ?? null}
                fallbackCoords={
                  item().coordSource !== 'photo' &&
                  item().latitude !== null &&
                  item().longitude !== null
                    ? {
                        latitude: item().latitude!,
                        longitude: item().longitude!,
                        label: placeLabel() ?? item().tripName,
                      }
                    : null
                }
                onClose={() => setShowLocationPicker(false)}
                onSave={async (coords) => {
                  await updatePhotoLocation(item().photo.id, coords);
                  await props.onChanged?.();
                }}
              />
            </Show>
          </div>
        );
      }}
    </Show>
  );
}
