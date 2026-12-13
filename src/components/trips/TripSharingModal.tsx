import { Share2, Trash2, Users, X } from 'lucide-solid';
import { For, Show, createMemo, createResource, createSignal } from 'solid-js';
import { fetchSharingDirectory } from '@/lib/pb-households';
import { updateTripSharing, type TripRecord } from '@/lib/pb-trips';

export interface TripSharingModalProps {
  trip: TripRecord;
  onClose: () => void;
  onSaved: () => Promise<void>;
}

export function TripSharingModal(props: TripSharingModalProps) {
  const [directory] = createResource(fetchSharingDirectory);

  const [owners, setOwners] = createSignal<string[]>([...(props.trip.owners ?? [])]);
  const [editors, setEditors] = createSignal<string[]>([...(props.trip.editors ?? [])]);
  const [viewers, setViewers] = createSignal<string[]>([...(props.trip.viewers ?? [])]);
  const [editorHouseholds, setEditorHouseholds] = createSignal<string[]>([
    ...(props.trip.shared_editor_households ?? []),
  ]);
  const [viewerHouseholds, setViewerHouseholds] = createSignal<string[]>([
    ...(props.trip.shared_viewer_households ?? []),
  ]);

  const [selectedHhId, setSelectedHhId] = createSignal('');
  const [selectedHhRole, setSelectedHhRole] = createSignal<'editor' | 'viewer'>('editor');
  const [selectedUserId, setSelectedUserId] = createSignal('');
  const [selectedUserRole, setSelectedUserRole] = createSignal<'owner' | 'editor' | 'viewer'>(
    'editor',
  );

  const [saving, setSaving] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);

  const availableHouseholds = createMemo(() => {
    const hhs = directory()?.households ?? [];
    const used = new Set([
      ...(props.trip.household ? [props.trip.household] : []),
      ...editorHouseholds(),
      ...viewerHouseholds(),
    ]);
    return hhs.filter((h) => !used.has(h.id));
  });

  const availableUsers = createMemo(() => {
    const users = directory()?.users ?? [];
    const used = new Set([...owners(), ...editors(), ...viewers()]);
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
    if (selectedHhRole() === 'editor') {
      setEditorHouseholds((prev) => [...prev, id]);
    } else {
      setViewerHouseholds((prev) => [...prev, id]);
    }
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
    setOwners((prev) => prev.filter((x) => x !== id));
    setEditors((prev) => prev.filter((x) => x !== id));
    setViewers((prev) => prev.filter((x) => x !== id));
    if (selectedUserRole() === 'owner') setOwners((prev) => [...prev, id]);
    else if (selectedUserRole() === 'editor') setEditors((prev) => [...prev, id]);
    else setViewers((prev) => [...prev, id]);
    setSelectedUserId('');
  };

  const setUserRole = (id: string, role: 'owner' | 'editor' | 'viewer') => {
    setOwners((prev) => prev.filter((x) => x !== id));
    setEditors((prev) => prev.filter((x) => x !== id));
    setViewers((prev) => prev.filter((x) => x !== id));
    if (role === 'owner') setOwners((prev) => [...prev, id]);
    else if (role === 'editor') setEditors((prev) => [...prev, id]);
    else setViewers((prev) => [...prev, id]);
  };

  const removeUserShare = (id: string) => {
    setOwners((prev) => prev.filter((x) => x !== id));
    setEditors((prev) => prev.filter((x) => x !== id));
    setViewers((prev) => prev.filter((x) => x !== id));
  };

  const handleSave = async () => {
    setError(null);
    setSaving(true);
    try {
      await updateTripSharing(props.trip.id, {
        owners: owners(),
        editors: editors(),
        viewers: viewers(),
        shared_editor_households: editorHouseholds(),
        shared_viewer_households: viewerHouseholds(),
      });
      await props.onSaved();
      props.onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update trip sharing.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div class="modal-backdrop" role="dialog" aria-modal="true" aria-label="Share Trip">
      <div class="card editor-card modal-card" style={{ 'max-width': '560px', width: '100%' }}>
        <div class="row-between">
          <h2 class="card-title" style={{ display: 'flex', 'align-items': 'center', gap: '8px' }}>
            <Share2 size={18} aria-hidden="true" />
            Share Trip: {props.trip.name}
          </h2>
          <button type="button" class="icon-btn" aria-label="Close" onClick={props.onClose}>
            <X size={18} />
          </button>
        </div>

        <p class="card-body">
          Invite other households or individual users. <strong>Editors</strong> can modify the
          itinerary, lodging, transit, journal, photos, and budget. <strong>Viewers</strong> have
          read-only access (and can cast Spot votes). Every household keeps its own private Packing
          &amp; Punch List.
        </p>

        <Show when={error()}>
          {(msg) => (
            <div class="form-error" role="alert">
              {msg()}
            </div>
          )}
        </Show>

        <div class="field">
          <label>Owning Household</label>
          <div class="pill pill-warm">
            {props.trip.household ? hhNameById(props.trip.household) : 'Current Household'} (Owner)
          </div>
        </div>

        {/* Share with Households */}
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
                <option value="editor">Editor</option>
                <option value="viewer">Viewer</option>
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

        {/* Share with Individual Users */}
        <div class="field">
          <label>Individual User Access</label>
          <Show
            when={owners().length > 0 || editors().length > 0 || viewers().length > 0}
            fallback={<p class="muted" style={{ margin: '4px 0' }}>No individual user overrides.</p>}
          >
            <div style={{ display: 'flex', 'flex-direction': 'column', gap: '6px' }}>
              <For
                each={[
                  ...owners().map((id) => ({ id, role: 'owner' as const })),
                  ...editors().map((id) => ({ id, role: 'editor' as const })),
                  ...viewers().map((id) => ({ id, role: 'viewer' as const })),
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
                          setUserRole(
                            entry.id,
                            e.currentTarget.value as 'owner' | 'editor' | 'viewer',
                          )
                        }
                      >
                        <option value="owner">Owner</option>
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
                onChange={(e) =>
                  setSelectedUserRole(e.currentTarget.value as 'owner' | 'editor' | 'viewer')
                }
              >
                <option value="editor">Editor</option>
                <option value="viewer">Viewer</option>
                <option value="owner">Owner</option>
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
