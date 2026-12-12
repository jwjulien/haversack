import { AlertTriangle } from 'lucide-solid';
import { Show, onCleanup, onMount } from 'solid-js';
import {
  isSavingNavigationPrompt,
  pendingNavigationPrompt,
  resolvePromptDiscard,
  resolvePromptSave,
  resolvePromptStay,
} from '@/lib/unsaved-guard';

export function UnsavedChangesDialog() {
  onMount(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && pendingNavigationPrompt()) {
        e.preventDefault();
        resolvePromptStay();
      }
    };
    window.addEventListener('keydown', handleKey);
    onCleanup(() => window.removeEventListener('keydown', handleKey));
  });

  return (
    <Show when={pendingNavigationPrompt()}>
      {(prompt) => (
        <div
          class="lightbox-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="unsaved-dialog-title"
          onClick={resolvePromptStay}
        >
          <div class="card unsaved-dialog" onClick={(e) => e.stopPropagation()}>
            <div class="unsaved-dialog-header">
              <div class="unsaved-dialog-icon" aria-hidden="true">
                <AlertTriangle size={20} />
              </div>
              <div>
                <h2 id="unsaved-dialog-title" class="card-title" style={{ margin: 0 }}>
                  Unsaved Changes
                </h2>
                <p class="unsaved-dialog-body">
                  You have unsaved changes in <strong>{prompt().label}</strong>. Would you like to
                  save them before leaving?
                </p>
              </div>
            </div>

            <div class="unsaved-dialog-actions">
              <button
                type="button"
                class="btn btn-sm btn-danger"
                disabled={isSavingNavigationPrompt()}
                onClick={resolvePromptDiscard}
              >
                Discard Changes
              </button>
              <div class="unsaved-dialog-right">
                <button
                  type="button"
                  class="btn btn-sm"
                  disabled={isSavingNavigationPrompt()}
                  onClick={resolvePromptStay}
                >
                  Stay
                </button>
                <button
                  type="button"
                  class="btn btn-primary btn-sm"
                  disabled={isSavingNavigationPrompt()}
                  onClick={() => void resolvePromptSave()}
                >
                  {isSavingNavigationPrompt() ? 'Saving…' : 'Save & Continue'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </Show>
  );
}
