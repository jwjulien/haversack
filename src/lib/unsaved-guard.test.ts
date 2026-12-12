import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  _resetUnsavedGuardForTests,
  createFormDirtyTracker,
  guardNavigation,
  pendingNavigationPrompt,
  registerUnsavedForm,
  resolvePromptDiscard,
  resolvePromptSave,
  resolvePromptStay,
} from './unsaved-guard';

describe('unsaved-changes navigation guard', () => {
  beforeEach(() => {
    _resetUnsavedGuardForTests();
  });

  it('proceeds immediately when no form is dirty', () => {
    const proceed = vi.fn();
    registerUnsavedForm({
      label: () => 'Edit Lodging',
      isDirty: () => false,
      save: async () => true,
      discard: vi.fn(),
    });

    guardNavigation(proceed);
    expect(proceed).toHaveBeenCalledTimes(1);
    expect(pendingNavigationPrompt()).toBeNull();
  });

  it('pauses navigation when a form is dirty and supports Stay', () => {
    const proceed = vi.fn();
    registerUnsavedForm({
      label: () => 'Edit Spot',
      isDirty: () => true,
      save: async () => true,
      discard: vi.fn(),
    });

    guardNavigation(proceed);
    expect(proceed).not.toHaveBeenCalled();
    expect(pendingNavigationPrompt()?.label).toBe('Edit Spot');

    resolvePromptStay();
    expect(pendingNavigationPrompt()).toBeNull();
    expect(proceed).not.toHaveBeenCalled();
  });

  it('discards changes and proceeds on Discard', () => {
    const proceed = vi.fn();
    const discard = vi.fn();
    registerUnsavedForm({
      label: () => 'Edit Expense',
      isDirty: () => true,
      save: async () => true,
      discard,
    });

    guardNavigation(proceed);
    resolvePromptDiscard();
    expect(discard).toHaveBeenCalledTimes(1);
    expect(proceed).toHaveBeenCalledTimes(1);
    expect(pendingNavigationPrompt()).toBeNull();
  });

  it('saves and proceeds when save succeeds, and stays when save fails', async () => {
    const proceedOk = vi.fn();
    const saveOk = vi.fn(async () => true);
    const unreg = registerUnsavedForm({
      label: () => 'Edit Transit',
      isDirty: () => true,
      save: saveOk,
      discard: vi.fn(),
    });

    guardNavigation(proceedOk);
    await resolvePromptSave();
    expect(saveOk).toHaveBeenCalledTimes(1);
    expect(proceedOk).toHaveBeenCalledTimes(1);
    unreg();

    const proceedFail = vi.fn();
    const saveFail = vi.fn(async () => false);
    registerUnsavedForm({
      label: () => 'Edit Document',
      isDirty: () => true,
      save: saveFail,
      discard: vi.fn(),
    });

    guardNavigation(proceedFail);
    await resolvePromptSave();
    expect(saveFail).toHaveBeenCalledTimes(1);
    expect(proceedFail).not.toHaveBeenCalled();
    expect(pendingNavigationPrompt()).toBeNull();
  });

  it('tracks snapshot dirty state accurately', () => {
    let title = 'Initial';
    const tracker = createFormDirtyTracker(() => ({ title }));
    expect(tracker.isDirty()).toBe(false);

    tracker.captureBaseline();
    expect(tracker.isDirty()).toBe(false);

    title = 'Changed';
    expect(tracker.isDirty()).toBe(true);

    title = 'Initial';
    expect(tracker.isDirty()).toBe(false);

    title = 'Changed again';
    tracker.clearBaseline();
    expect(tracker.isDirty()).toBe(false);
  });
});
