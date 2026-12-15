import { AlertTriangle } from 'lucide-solid';
import { Show, onCleanup, onMount } from 'solid-js';
import { pendingConfirmDialog, resolveConfirmDialog } from '@/lib/confirm-dialog';

export function ConfirmDialog() {
  onMount(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && pendingConfirmDialog()) {
        e.preventDefault();
        resolveConfirmDialog(false);
      }
    };
    window.addEventListener('keydown', handleKey);
    onCleanup(() => window.removeEventListener('keydown', handleKey));
  });

  return (
    <Show when={pendingConfirmDialog()}>
      {(dialog) => (
        <div
          class="lightbox-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-dialog-title"
          onClick={() => resolveConfirmDialog(false)}
        >
          <div class="card unsaved-dialog" onClick={(e) => e.stopPropagation()}>
            <div class="unsaved-dialog-header">
              <div
                class="unsaved-dialog-icon"
                classList={{ 'is-danger': dialog().tone === 'danger' }}
                aria-hidden="true"
              >
                <AlertTriangle size={20} />
              </div>
              <div>
                <h2 id="confirm-dialog-title" class="card-title" style={{ margin: 0 }}>
                  {dialog().title}
                </h2>
                <p class="unsaved-dialog-body">{dialog().message}</p>
              </div>
            </div>

            <div class="unsaved-dialog-actions">
              <div />
              <div class="unsaved-dialog-right">
                <button
                  type="button"
                  class="btn btn-sm"
                  onClick={() => resolveConfirmDialog(false)}
                >
                  {dialog().cancelLabel}
                </button>
                <button
                  type="button"
                  class={dialog().tone === 'danger' ? 'btn btn-sm btn-danger' : 'btn btn-sm btn-primary'}
                  onClick={() => resolveConfirmDialog(true)}
                >
                  {dialog().confirmLabel}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </Show>
  );
}
