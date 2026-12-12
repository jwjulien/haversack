import { createSignal, getOwner, onCleanup } from 'solid-js';

export interface UnsavedFormEntry {
  label: () => string;
  isDirty: () => boolean;
  save: () => Promise<boolean>;
  discard: () => void;
}

interface RegisteredForm extends UnsavedFormEntry {
  id: number;
}

export interface PendingNavigationPrompt {
  label: string;
  form: RegisteredForm;
  proceed: () => void;
}

let nextId = 1;
const registry: RegisteredForm[] = [];
let bypassing = false;

const [pendingPrompt, setPendingPrompt] = createSignal<PendingNavigationPrompt | null>(null);
const [savingPrompt, setSavingPrompt] = createSignal(false);

export function pendingNavigationPrompt(): PendingNavigationPrompt | null {
  return pendingPrompt();
}

export function isSavingNavigationPrompt(): boolean {
  return savingPrompt();
}

export function isBypassingUnsavedGuard(): boolean {
  return bypassing;
}

/**
 * Registers an editable form with the global unsaved-changes navigation guard.
 * Automatically unregisters on component cleanup when called inside a SolidJS owner.
 */
export function registerUnsavedForm(entry: UnsavedFormEntry): () => void {
  const registered: RegisteredForm = { ...entry, id: nextId++ };
  registry.push(registered);

  const unregister = () => {
    const idx = registry.findIndex((r) => r.id === registered.id);
    if (idx !== -1) registry.splice(idx, 1);
  };

  if (getOwner()) {
    onCleanup(unregister);
  }
  return unregister;
}

export function getFirstDirtyForm(): RegisteredForm | null {
  for (const entry of registry) {
    try {
      if (entry.isDirty()) return entry;
    } catch {
      // Ignore disposed signal errors
    }
  }
  return null;
}

export function hasDirtyForm(): boolean {
  return getFirstDirtyForm() !== null;
}

/**
 * Runs `proceed` immediately if no registered form has unsaved changes;
 * otherwise opens the themed UnsavedChangesDialog.
 */
export function guardNavigation(proceed: () => void): void {
  if (bypassing) {
    proceed();
    return;
  }
  const dirty = getFirstDirtyForm();
  if (!dirty) {
    proceed();
    return;
  }
  setPendingPrompt({
    label: dirty.label(),
    form: dirty,
    proceed,
  });
}

export function resolvePromptStay(): void {
  if (savingPrompt()) return;
  setPendingPrompt(null);
}

export function resolvePromptDiscard(): void {
  const current = pendingPrompt();
  if (!current || savingPrompt()) return;
  setPendingPrompt(null);
  current.form.discard();
  bypassing = true;
  try {
    current.proceed();
  } finally {
    bypassing = false;
  }
}

export async function resolvePromptSave(): Promise<void> {
  const current = pendingPrompt();
  if (!current || savingPrompt()) return;
  setSavingPrompt(true);
  let ok = false;
  try {
    ok = await current.form.save();
  } catch {
    ok = false;
  } finally {
    setSavingPrompt(false);
    setPendingPrompt(null);
  }

  if (ok) {
    bypassing = true;
    try {
      current.proceed();
    } finally {
      bypassing = false;
    }
  }
}

/**
 * Lightweight snapshot-based dirty state tracker for any form.
 * Call `captureBaseline()` when opening a form, and `clearBaseline()` when closing it.
 */
export function createFormDirtyTracker(getSnapshot: () => unknown) {
  const [baseline, setBaseline] = createSignal<string | null>(null);

  const serialize = () => {
    try {
      return JSON.stringify(getSnapshot());
    } catch {
      return '';
    }
  };

  return {
    captureBaseline: () => setBaseline(serialize()),
    clearBaseline: () => setBaseline(null),
    isDirty: () => {
      const base = baseline();
      return base !== null && serialize() !== base;
    },
  };
}

/** Test-only helper to reset global state between tests. */
export function _resetUnsavedGuardForTests(): void {
  registry.length = 0;
  bypassing = false;
  setPendingPrompt(null);
  setSavingPrompt(false);
}
