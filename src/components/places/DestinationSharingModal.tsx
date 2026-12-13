import { Share2, Trash2, Users, X } from 'lucide-solid';
import { For, Show, createMemo, createResource, createSignal } from 'solid-js';
import type { Destination } from '@/engine';
import { fetchSharingDirectory } from '@/lib/pb-households';
import { updateDestinationSharing } from '@/lib/pb-places';

export interface DestinationSharingModalProps {
  destination: Destination;
  onClose: () => void;
  onSaved: () => Promise<void>;
}

export function DestinationSharingModal(props: DestinationSharingModalProps) {
  const [directory] = createResource(fetchSharingDirectory);

  const [editorHouseholds, setEditorHouseholds] = createSignal<string[]>([
    ...(props.destination.shared_editor_households ?? []),
  ]);
  const [viewerHouseholds, setViewerHouseholds] = createSignal<string[]>([
    ...(props.destination.shared_viewer_households ?? []),
  ]);
  const [sharedEditors, setSharedEditors] = createSignal<string[]>([
    ...(props.destination.shared_editors ?? []),
  ]);
  const [sharedViewers, setSharedViewers] = createSignal<string[]>([
    ...(props.destination.shared_viewers ?? []),
  ]);

  const [selectedHhId, setSelectedHhId] = createSignal('');
  const [selectedHhRole, setSelectedHhRole] = createSignal<'editor' | 'viewer'>('viewer');
  const [selectedUserId, setSelectedUserId] = createSignal('');
  const [selectedUserRole, setSelectedUserRole] = createSignal<'editor' | 'viewer'>('viewer');

  const [saving, setSaving] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);

  const availableHouseholds = createMemo(() => {
    const hhs = directory()?.households ?? [];
    const used = new Set([
      ...(props.destination.household ? [props.destination.household] : []),
      ...editorHouseholds(),
      ...viewerHouseholds(),
    ]);
    return hhs.filter((h) => !used.has(h.id));
  });

  const availableUsers = createMemo(() => {
    const users = directory()?.users ?? [];
    const used = new Set([...sharedEditors(), ...sharedViewers()]);
    return users.filter((u) => !used.has(u.id));
  });

  const hhNameById = (id: string) =>
    directory()?.households.find((h) => h.id === id)?.name ?? id;

  const userNameById = (id: string) =>
    directory()?.users.find((u) => u.id === id)?.name ?? id;

  const addHouseholdShare = () => {
    const id = selectedHhId();
    if (!id) return;
    setEditorHouseholds((prev) => prev.filter((x) => x !== id));
    setViewerHouseholds((prev) => prev.filter((x) => x !== id));
    if (selectedHhRole() === 'editor') setEditorHouseholds((prev) => [...prev, id]);
    else setViewerHouseholds((prev) => [...prev, id]);
    setSelectedHhId('');
  };

  const setHouseholdRole = (id: string, role: 'editor' | 'viewer') => {
    setEditorHouseholds((prev) => prev.filter((x) => x !== id));
    setViewerHouseholds((prev) => prev.filter((x) => x !== id));
    if (role === 'editor') setEditorHouseholds((prev) => [...prev, id]);
    else setViewerHouseholds((prev) => [...prev, id]);
  };

  const removeHouseholdShare = (id: string) => {
    setEditorHouseholds((prev) => prev.filter((x) => x !== id));
    setViewerHouseholds((prev) => prev.filter((x) => x !== id));
  };

  const addUserShare = () => {
    const id = selectedUserId();
    if (!id) return;
    setSharedEditors((prev) => prev.filter((x) => x !== id));
    setSharedViewers((prev) => prev.filter((x) => x !== id));
    if (selectedUserRole() === 'editor') setSharedEditors((prev) => [...prev, id]);
    else setSharedViewers((prev) => [...prev, id]);
    setSelectedUserId('');
  };

  const setUserRole = (id: string, role: 'editor' | 'viewer') => {
    setSharedEditors((prev) => prev.filter((x) => x !== id));
    setSharedViewers((prev) => prev.filter((x) => x !== id));
    if (role === 'editor') setSharedEditors((prev) => [...prev, id]);
    else setSharedViewers((prev) => [...prev, id]);
  };

  const removeUserShare = (id: string) => {
    setSharedEditors((prev) => prev.filter((x) => x !== id));
    setSharedViewers((prev) => prev.filter((x) => x !== id));
  };

  const handleSave = async () => {
    setError(null);
    setSaving(true);
    try {
      await updateDestinationSharing(props.destination.id, {
        shared_editor_households: editorHouseholds(),
        shared_viewer_households: viewerHouseholds(),
        shared_editors: sharedEditors(),
        shared_viewers: sharedViewers(),
      });
      await props.onSaved();
      props.onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update destination sharing.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div class="modal-backdrop" role="dialog" aria-modal="true" aria-label="Share Destination">
      <div class="card editor-card modal-card" style={{ 'max-width': '540px', width: '100%' }}>
        <div class="row-between">
          <h2 class="card-title" style={{ display: 'flex', 'align-items': 'center', gap: '8px' }}>
            <Share2 size={18} aria-hidden="true" />
            Share Destination: {props.destination.name}
          </h2>
          <button type="button" class="icon-btn" aria-label="Close" onClick={props.onClose}>
            <X size={18} />
          </button>
        </div>

        <p class="card-body">
          Share this Destination and all of its Spots live without creating copies.{' '}
          <strong>Viewers</strong> receive live read-only updates; <strong>Editors</strong> can
          collaboratively add and update Spots and notes.
        </p>

        <Show when={error()}>
          {(msg) => (
            <div class="form-error" role="alert">
              {msg()}
            </div>
          )}
        </Show>

        <div class="field">
          <label style={{ display: 'flex', 'align-items': 'center', gap: '6px' }}>
            <Users size={14} aria-hidden="true" />
            Shared Households
          </label>
          <Show
            when={editorHouseholds().length > 0 || viewerHouseholds().length > 0}
            fallback={<p class="muted" style={{ margin: '4px 0' }}>Not shared with any other household yet.</p>}
          >
            <div style={{ display: 'flex', 'flex-direction': 'column', gap: '6px' }}>
              <For
                each={[
                  ...editorHouseholds().map((id) => ({ id, role: 'editor' as const })),
                  ...viewerHouseholds().map((id) => ({ id, role: 'viewer' as const })),
                ]}
              >
                {(entry) => (
                  <div class="row-between" style={{ gap: '8px' }}>
                    <span>{hhNameById(entry.id)}</span>
                    <div style={{ display: 'flex', gap: '6px', 'align-items': 'center' }}>
                      <select
                        class="select-input"
                        value={entry.role}
                        onChange={(e) =>
                          setHouseholdRole(entry.id, e.currentTarget.value as 'editor' | 'viewer')
                        }
                      >
                        <option value="editor">Editor</option>
                        <option value="viewer">Viewer</option>
                      </select>
                      <button
                        type="button"
                        class="icon-btn"
                        aria-label={`Remove ${hhNameById(entry.id)}`}
                        onClick={() => removeHouseholdShare(entry.id)}
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>
                )}
              </For>
            </div>
          </Show>

          <Show when={availableHouseholds().length > 0}>
            <div style={{ display: 'flex', gap: '8px', 'margin-top': '8px' }}>
              <select
                class="select-input"
                style={{ flex: 1 }}
                value={selectedHhId()}
                onChange={(e) => setSelectedHhId(e.currentTarget.value)}
              >
                <option value="">Select a household…</option>
                <For each={availableHouseholds()}>
                  {(h) => <option value={h.id}>{h.name}</option>}
                </For>
              </select>
              <select
                class="select-input"
                value={selectedHhRole()}
                onChange={(e) => setSelectedHhRole(e.currentTarget.value as 'editor' | 'viewer')}
              >
                <option value="viewer">Viewer</option>
                <option value="editor">Editor</option>
              </select>
              <button
                type="button"
                class="btn btn-sm"
                disabled={!selectedHhId()}
                onClick={addHouseholdShare}
              >
                Add
              </button>
            </div>
          </Show>
        </div>

        <div class="field">
          <label>Individual User Access</label>
          <Show
            when={sharedEditors().length > 0 || sharedViewers().length > 0}
            fallback={<p class="muted" style={{ margin: '4px 0' }}>No individual user shares.</p>}
          >
            <div style={{ display: 'flex', 'flex-direction': 'column', gap: '6px' }}>
              <For
                each={[
                  ...sharedEditors().map((id) => ({ id, role: 'editor' as const })),
                  ...sharedViewers().map((id) => ({ id, role: 'viewer' as const })),
                ]}
              >
                {(entry) => (
                  <div class="row-between" style={{ gap: '8px' }}>
                    <span>{userNameById(entry.id)}</span>
                    <div style={{ display: 'flex', gap: '6px', 'align-items': 'center' }}>
                      <select
                        class="select-input"
                        value={entry.role}
                        onChange={(e) =>
                          setUserRole(entry.id, e.currentTarget.value as 'editor' | 'viewer')
                        }
                      >
                        <option value="editor">Editor</option>
                        <option value="viewer">Viewer</option>
                      </select>
                      <button
                        type="button"
                        class="icon-btn"
                        aria-label={`Remove ${userNameById(entry.id)}`}
                        onClick={() => removeUserShare(entry.id)}
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>
                )}
              </For>
            </div>
          </Show>

          <Show when={availableUsers().length > 0}>
            <div style={{ display: 'flex', gap: '8px', 'margin-top': '8px' }}>
              <select
                class="select-input"
                style={{ flex: 1 }}
                value={selectedUserId()}
                onChange={(e) => setSelectedUserId(e.currentTarget.value)}
              >
                <option value="">Select a user…</option>
                <For each={availableUsers()}>
                  {(u) => <option value={u.id}>{u.name}</option>}
                </For>
              </select>
              <select
                class="select-input"
                value={selectedUserRole()}
                onChange={(e) => setSelectedUserRole(e.currentTarget.value as 'editor' | 'viewer')}
              >
                <option value="viewer">Viewer</option>
                <option value="editor">Editor</option>
              </select>
              <button
                type="button"
                class="btn btn-sm"
                disabled={!selectedUserId()}
                onClick={addUserShare}
              >
                Add
              </button>
            </div>
          </Show>
        </div>

        <div class="editor-actions">
          <button type="button" class="btn btn-sm" onClick={props.onClose} disabled={saving()}>
            Cancel
          </button>
          <button type="button" class="btn btn-primary btn-sm" onClick={handleSave} disabled={saving()}>
            {saving() ? 'Saving…' : 'Save Sharing'}
          </button>
        </div>
      </div>
    </div>
  );
}
