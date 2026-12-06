import { Camera, ChevronLeft, ChevronRight, Trash2, X } from 'lucide-solid';
import { For, Show, createSignal, onCleanup } from 'solid-js';
import type { TripPhoto } from '@/engine';
import {
  deleteTripPhoto,
  getPhotoUrl,
  updatePhotoCaption,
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

  let fileInput: HTMLInputElement | undefined;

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
    try {
      for (const file of files) {
        await uploadTripPhoto({
          trip: target.tripId,
          visit: target.visitId ?? null,
          journal_entry: target.journalEntryId ?? null,
          file,
        });
      }
      input.value = '';
      await props.onChanged?.();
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
              title={photo.caption || 'View photo'}
              onClick={() => openLightbox(idx())}
            >
              <Show when={props.fileToken}>
                <img
                  src={getPhotoUrl(photo, props.fileToken, '300x300')}
                  alt={photo.caption || 'Trip photo'}
                  loading="lazy"
                  class="photo-thumb-img"
                />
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
                <span class="list-row-sub">
                  {(lightboxIdx() ?? 0) + 1} / {props.photos.length}
                </span>
                <div class="header-actions">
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

                <img
                  src={getPhotoUrl(photo(), props.fileToken, '1200x0')}
                  alt={photo().caption || 'Trip photo'}
                  class="lightbox-img"
                />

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
    </div>
  );
}
