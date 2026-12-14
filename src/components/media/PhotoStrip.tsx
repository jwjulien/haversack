import { Camera, ChevronLeft, ChevronRight, Clock, MapPin, Trash2, X } from 'lucide-solid';
import { For, Show, createEffect, createSignal, onCleanup } from 'solid-js';
import { PhotoLocationPickerModal } from '@/components/media/PhotoLocationPickerModal';
import { formatExifTimestamp, type TripPhoto } from '@/engine';
import { getOfflineBlobUrl, photoThumbBlobKey } from '@/lib/offline-packs';
import { enqueueTripPhoto } from '@/lib/offline-sync';
import {
  deleteTripPhoto,
  getPhotoUrl,
  updatePhotoCaption,
  updatePhotoLocation,
  uploadTripPhoto,
} from '@/lib/pb-journal';

export interface PhotoStripProps {
  photos: TripPhoto[];
  fileToken: string;
  /** Provide uploadTarget to enable uploading, captioning, and deleting photos. Omit for read-only strips (e.g. Spot history). */
  uploadTarget?: {
    tripId: string;
    visitId?: string | null;
    journalEntryId?: string | null;
  };
  onChanged?: () => Promise<void>;
}

export function PhotoStrip(props: PhotoStripProps) {
  const [uploading, setUploading] = createSignal(false);
  const [uploadError, setUploadError] = createSignal<string | null>(null);
  const [lightboxIdx, setLightboxIdx] = createSignal<number | null>(null);
  const [editingCaption, setEditingCaption] = createSignal('');
  const [savingCaption, setSavingCaption] = createSignal(false);
  const [showLocationPicker, setShowLocationPicker] = createSignal(false);
  const [localUrls, setLocalUrls] = createSignal<Record<string, string>>({});

  let fileInput: HTMLInputElement | undefined;

  createEffect(() => {
    const photos = props.photos;
    const hasToken = Boolean(props.fileToken);
    for (const p of photos) {
      const isOutbox = p.collectionId === 'offline_outbox';
      if (!isOutbox && hasToken) continue;
      if (localUrls()[p.id]) continue;
      const blobKey = isOutbox ? p.file : photoThumbBlobKey(p.id);
      void getOfflineBlobUrl(blobKey).then((url) => {
        if (url) {
          setLocalUrls((prev) => (prev[p.id] ? prev : { ...prev, [p.id]: url }));
        }
      });
    }
  });

  const photoSrc = (photo: TripPhoto, thumb: '300x300' | '1200x0'): string => {
    const local = localUrls()[photo.id];
    if (local) return local;
    if (photo.collectionId === 'offline_outbox' || !props.fileToken) return '';
    return getPhotoUrl(photo, props.fileToken, thumb);
  };

  const activePhoto = () => {
    const idx = lightboxIdx();
    if (idx === null) return null;
    return props.photos[idx] ?? null;
  };

  const openLightbox = (idx: number) => {
    setLightboxIdx(idx);
    setEditingCaption(props.photos[idx]?.caption ?? '');
  };

  const closeLightbox = () => setLightboxIdx(null);

  const stepLightbox = (delta: -1 | 1) => {
    const idx = lightboxIdx();
    if (idx === null || props.photos.length === 0) return;
    const next = (idx + delta + props.photos.length) % props.photos.length;
    openLightbox(next);
  };

  const handleKeyDown = (e: KeyboardEvent) => {
    if (lightboxIdx() === null) return;
    if (e.key === 'Escape') closeLightbox();
    if (e.key === 'ArrowLeft') stepLightbox(-1);
    if (e.key === 'ArrowRight') stepLightbox(1);
  };

  if (typeof window !== 'undefined') {
    window.addEventListener('keydown', handleKeyDown);
    onCleanup(() => window.removeEventListener('keydown', handleKeyDown));
  }

  const handleFilesSelected = async (event: Event) => {
    const target = props.uploadTarget;
    const input = event.currentTarget as HTMLInputElement;
    const files = Array.from(input.files ?? []);
    if (!target || files.length === 0) return;

    setUploadError(null);
    setUploading(true);
    const offline = typeof navigator !== 'undefined' && !navigator.onLine;
    try {
      for (const file of files) {
        if (offline || target.journalEntryId?.startsWith('local:')) {
          await enqueueTripPhoto({
            trip: target.tripId,
            visit: target.visitId ?? null,
            journal_entry: target.journalEntryId ?? null,
            file,
          });
        } else {
          await uploadTripPhoto({
            trip: target.tripId,
            visit: target.visitId ?? null,
            journal_entry: target.journalEntryId ?? null,
            file,
          });
        }
      }
      input.value = '';
      if (!offline) {
        await props.onChanged?.();
      }
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Photo upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const handleSaveCaption = async (e: SubmitEvent) => {
    e.preventDefault();
    const photo = activePhoto();
    if (!photo) return;
    setSavingCaption(true);
    try {
      await updatePhotoCaption(photo.id, editingCaption());
      await props.onChanged?.();
    } finally {
      setSavingCaption(false);
    }
  };

  const handleDeletePhoto = async (photo: TripPhoto) => {
    setSavingCaption(true);
    try {
      await deleteTripPhoto(photo.id);
      closeLightbox();
      await props.onChanged?.();
    } finally {
      setSavingCaption(false);
    }
  };

  return (
    <div class="photo-strip-wrap">
      <Show when={uploadError()}>
        {(msg) => (
          <div class="form-error" role="alert">
            {msg()}
          </div>
        )}
      </Show>

      <div class="photo-strip">
        <For each={props.photos}>
          {(photo, idx) => (
            <button
              type="button"
              class="photo-thumb-btn"
              title={
                photo.collectionId === 'offline_outbox'
                  ? 'Pending sync — will upload when online'
                  : photo.caption || 'View photo'
              }
              onClick={() => openLightbox(idx())}
            >
              <Show when={photoSrc(photo, '300x300')}>
                {(src) => (
                  <img
                    src={src()}
                    alt={photo.caption || 'Trip photo'}
                    loading="lazy"
                    class="photo-thumb-img"
                  />
                )}
              </Show>
              <Show when={photo.collectionId === 'offline_outbox'}>
                <span class="photo-pending-pill">Pending</span>
              </Show>
            </button>
          )}
        </For>

        <Show when={props.uploadTarget}>
          <input
            ref={fileInput}
            type="file"
            accept="image/*,.heic,.heif"
            multiple
            style={{ display: 'none' }}
            onChange={(e) => void handleFilesSelected(e)}
          />
          <button
            type="button"
            class="photo-add-btn"
            disabled={uploading()}
            onClick={() => fileInput?.click()}
          >
            <Camera size={16} />
            <span>{uploading() ? 'Uploading…' : 'Add Photos'}</span>
          </button>
        </Show>
      </div>

      <Show when={activePhoto()}>
        {(photo) => (
          <div class="lightbox-backdrop" role="dialog" aria-modal="true" onClick={closeLightbox}>
            <div class="lightbox-panel" onClick={(e) => e.stopPropagation()}>
              <div class="lightbox-topbar">
                <div class="chip-list" style={{ 'align-items': 'center' }}>
                  <span class="list-row-sub">
                    {(lightboxIdx() ?? 0) + 1} / {props.photos.length}
                  </span>
                  <Show when={formatExifTimestamp(photo().taken_at)}>
                    {(ts) => (
                      <span class="pill">
                        <Clock size={12} aria-hidden="true" />
                        {ts()}
                      </span>
                    )}
                  </Show>
                  <Show when={photo().latitude !== null && photo().latitude !== undefined}>
                    <span class="pill pill-accent">
                      <MapPin size={12} aria-hidden="true" />
                      Pinned
                    </span>
                  </Show>
                </div>
                <div class="header-actions">
                  <Show when={props.uploadTarget && photo().collectionId !== 'offline_outbox'}>
                    <button
                      type="button"
                      class="btn btn-sm"
                      title="Set or override photo location on map"
                      onClick={() => setShowLocationPicker(true)}
                    >
                      <MapPin size={14} aria-hidden="true" />
                      {photo().latitude !== null && photo().latitude !== undefined
                        ? 'Edit Pin'
                        : 'Set Location'}
                    </button>
                  </Show>
                  <Show when={props.uploadTarget}>
                    <button
                      type="button"
                      class="icon-btn"
                      title="Delete photo"
                      aria-label="Delete photo"
                      disabled={savingCaption()}
                      onClick={() => void handleDeletePhoto(photo())}
                    >
                      <Trash2 size={16} />
                    </button>
                  </Show>
                  <button
                    type="button"
                    class="icon-btn"
                    title="Close"
                    aria-label="Close lightbox"
                    onClick={closeLightbox}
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
                    onClick={() => stepLightbox(-1)}
                  >
                    <ChevronLeft size={22} />
                  </button>
                </Show>

                <Show when={photoSrc(photo(), '1200x0')}>
                  {(src) => (
                    <img
                      src={src()}
                      alt={photo().caption || 'Trip photo'}
                      class="lightbox-img"
                    />
                  )}
                </Show>

                <Show when={props.photos.length > 1}>
                  <button
                    type="button"
                    class="icon-btn lightbox-nav"
                    aria-label="Next photo"
                    onClick={() => stepLightbox(1)}
                  >
                    <ChevronRight size={22} />
                  </button>
                </Show>
              </div>

              <Show
                when={props.uploadTarget}
                fallback={
                  <Show when={photo().caption}>
                    <p class="card-body" style={{ 'text-align': 'center' }}>
                      {photo().caption}
                    </p>
                  </Show>
                }
              >
                <form class="inline-form" onSubmit={handleSaveCaption}>
                  <input
                    type="text"
                    class="text-input compact-input"
                    placeholder="Add a caption…"
                    value={editingCaption()}
                    onInput={(e) => setEditingCaption(e.currentTarget.value)}
                  />
                  <button type="submit" class="btn btn-primary btn-sm" disabled={savingCaption()}>
                    {savingCaption() ? 'Saving…' : 'Save Caption'}
                  </button>
                </form>
              </Show>
            </div>
          </div>
        )}
      </Show>

      <Show when={showLocationPicker() && activePhoto()}>
        {(photo) => (
          <PhotoLocationPickerModal
            previewUrl={photoSrc(photo(), '300x300')}
            caption={photo().caption || 'Trip photo'}
            latitude={photo().latitude ?? null}
            longitude={photo().longitude ?? null}
            onClose={() => setShowLocationPicker(false)}
            onSave={async (coords) => {
              await updatePhotoLocation(photo().id, coords);
              await props.onChanged?.();
            }}
          />
        )}
      </Show>
    </div>
  );
}
