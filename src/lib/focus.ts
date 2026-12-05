/**
 * Focuses an input element on the next microtask and scrolls it into view if needed.
 */
export function focusField(el: HTMLInputElement | HTMLTextAreaElement | undefined): void {
  if (!el) return;
  queueMicrotask(() => {
    el.focus();
    el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  });
}
