/**
 * Focuses an input element on the next animation frame (after DOM mount and click-event focus)
 * and scrolls it into view if needed.
 */
export function focusField(el: HTMLInputElement | HTMLTextAreaElement | undefined): void {
  if (!el) return;
  const run = () => {
    if (!el.isConnected) return;
    el.focus();
    el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  };

  if (typeof requestAnimationFrame === 'function') {
    requestAnimationFrame(run);
  } else {
    setTimeout(run, 0);
  }
}
