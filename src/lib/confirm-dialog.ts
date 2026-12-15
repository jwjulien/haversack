import { createSignal } from 'solid-js';

export interface ConfirmDialogOptions {
  title?: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'danger' | 'default';
}

export interface PendingConfirmDialog {
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel: string;
  tone: 'danger' | 'default';
  resolve: (confirmed: boolean) => void;
}

const [pendingConfirm, setPendingConfirm] = createSignal<PendingConfirmDialog | null>(null);

export function pendingConfirmDialog(): PendingConfirmDialog | null {
  return pendingConfirm();
}

/**
 * Opens Haversack's themed confirmation dialog and resolves to `true` if confirmed
 * or `false` if cancelled/dismissed. Replaces native `window.confirm`.
 */
export function confirmDialog(options: string | ConfirmDialogOptions): Promise<boolean> {
  const opts: ConfirmDialogOptions =
    typeof options === 'string' ? { message: options } : options;

  // If another confirm dialog is somehow still open, cancel it cleanly first
  const prev = pendingConfirm();
  if (prev) {
    prev.resolve(false);
  }

  return new Promise<boolean>((resolve) => {
    setPendingConfirm({
      title: opts.title ?? 'Confirm Action',
      message: opts.message,
      confirmLabel: opts.confirmLabel ?? (opts.tone === 'default' ? 'Confirm' : 'Delete'),
      cancelLabel: opts.cancelLabel ?? 'Cancel',
      tone: opts.tone ?? 'danger',
      resolve,
    });
  });
}

export function resolveConfirmDialog(confirmed: boolean): void {
  const current = pendingConfirm();
  if (!current) return;
  setPendingConfirm(null);
  current.resolve(confirmed);
}
