import { Check, Copy, FileText, Image as ImageIcon, X } from 'lucide-solid';
import { For, Show, createSignal } from 'solid-js';
import { isPdfDocumentFile, type TripDocument } from '@/engine';
import { documentBlobKey, getOfflineBlobUrl } from '@/lib/offline-packs';
import { getDocumentFileUrl } from '@/lib/pb-documents';

export async function resolveDocumentUrl(
  doc: TripDocument,
  fileToken: string,
  thumb?: '300x300' | '1200x0',
): Promise<string | null> {
  if (!doc.file) return null;
  const offline = typeof navigator !== 'undefined' && !navigator.onLine;
  if (!offline && fileToken) {
    return getDocumentFileUrl(doc, fileToken, thumb);
  }
  return getOfflineBlobUrl(documentBlobKey(doc.id));
}

export interface DocumentQuickBadgesProps {
  documents: TripDocument[];
  fileToken: string;
}

export function DocumentQuickBadges(props: DocumentQuickBadgesProps) {
  const [preview, setPreview] = createSignal<{ url: string; title: string } | null>(null);
  const [copiedId, setCopiedId] = createSignal<string | null>(null);
  const [error, setError] = createSignal<string | null>(null);

  const handleOpen = async (doc: TripDocument) => {
    setError(null);
    if (!doc.file) {
      if (doc.confirmation_code) {
        try {
          await navigator.clipboard.writeText(doc.confirmation_code);
          setCopiedId(doc.id);
          setTimeout(() => setCopiedId((curr) => (curr === doc.id ? null : curr)), 1800);
        } catch {
          setError('Could not copy confirmation code.');
        }
      }
      return;
    }

    const isPdf = isPdfDocumentFile(doc.file);
    const url = await resolveDocumentUrl(doc, props.fileToken, isPdf ? undefined : '1200x0');
    if (!url) {
      setError('Document file is not cached for offline viewing.');
      return;
    }

    if (isPdf) {
      window.open(url, '_blank', 'noopener,noreferrer');
    } else {
      setPreview({ url, title: doc.title });
    }
  };

  return (
    <Show when={props.documents.length > 0}>
      <div class="doc-quick-badges">
        <For each={props.documents}>
          {(doc) => (
            <button
              type="button"
              class="doc-badge-btn"
              title={
                doc.file
                  ? `Open ${doc.title}`
                  : doc.confirmation_code
                    ? `Copy confirmation ${doc.confirmation_code}`
                    : doc.title
              }
              onClick={() => void handleOpen(doc)}
            >
              <Show
                when={doc.file}
                fallback={
                  copiedId() === doc.id ? (
                    <Check size={12} aria-hidden="true" />
                  ) : (
                    <Copy size={12} aria-hidden="true" />
                  )
                }
              >
                <Show
                  when={isPdfDocumentFile(doc.file)}
                  fallback={<ImageIcon size={12} aria-hidden="true" />}
                >
                  <FileText size={12} aria-hidden="true" />
                </Show>
              </Show>
              <span>
                {doc.title}
                <Show when={!doc.file && doc.confirmation_code}>
                  {' · '}
                  {copiedId() === doc.id ? 'Copied!' : doc.confirmation_code}
                </Show>
              </span>
            </button>
          )}
        </For>

        <Show when={error()}>
          {(msg) => <span class="doc-badge-err">{msg()}</span>}
        </Show>

        <Show when={preview()}>
          {(item) => (
            <div
              class="lightbox-backdrop"
              role="dialog"
              aria-modal="true"
              onClick={() => setPreview(null)}
            >
              <div class="lightbox-panel" onClick={(e) => e.stopPropagation()}>
                <div class="lightbox-topbar">
                  <strong>{item().title}</strong>
                  <button
                    type="button"
                    class="icon-btn"
                    aria-label="Close document preview"
                    onClick={() => setPreview(null)}
                  >
                    <X size={18} />
                  </button>
                </div>
                <div class="lightbox-stage">
                  <img src={item().url} alt={item().title} class="lightbox-img" />
                </div>
              </div>
            </div>
          )}
        </Show>
      </div>
    </Show>
  );
}
