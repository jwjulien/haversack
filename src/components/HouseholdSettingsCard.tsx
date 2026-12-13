import { Check, Home, Plus, Users } from 'lucide-solid';
import { For, Show, createEffect, createResource, createSignal } from 'solid-js';
import { CoordinatePicker } from '@/components/maps/CoordinatePicker';
import { parseCoordinatePair } from '@/engine';
import {
  activeHousehold,
  activeHouseholdId,
  createHousehold,
  fetchSharingDirectory,
  loadMyHouseholds,
  myHouseholds,
  setActiveHouseholdId,
  updateHousehold,
} from '@/lib/pb-households';
import { currentUser } from '@/lib/pocketbase';

export function HouseholdSettingsCard() {
  const [directory] = createResource(fetchSharingDirectory);

  const [name, setName] = createSignal('');
  const [members, setMembers] = createSignal<string[]>([]);
  const [homeLabel, setHomeLabel] = createSignal('');
  const [homeCoordsText, setHomeCoordsText] = createSignal('');
  const [saving, setSaving] = createSignal(false);
  const [savedNotice, setSavedNotice] = createSignal<string | null>(null);
  const [error, setError] = createSignal<string | null>(null);

  // Create new household state
  const [creating, setCreating] = createSignal(false);
  const [newHhName, setNewHhName] = createSignal('');
  const [newHhHomeLabel, setNewHhHomeLabel] = createSignal('');
  const [newHhCoordsText, setNewHhCoordsText] = createSignal('');

  createEffect(() => {
    const hh = activeHousehold();
    if (!hh) return;
    setName(hh.name);
    setMembers(hh.members);
    setHomeLabel(hh.home_label);
    setHomeCoordsText(
      hh.home_latitude !== null && hh.home_longitude !== null
        ? `${hh.home_latitude}, ${hh.home_longitude}`
        : '',
    );
  });

  const toggleMember = (userId: string) => {
    const me = currentUser()?.id;
    setMembers((prev) => {
      if (prev.includes(userId)) {
        if (userId === me) return prev;
        return prev.filter((id) => id !== userId);
      }
      return [...prev, userId];
    });
  };

  const handleSave = async (e: Event) => {
    e.preventDefault();
    const hh = activeHousehold();
    if (!hh) return;
    setError(null);
    setSavedNotice(null);

    let lat: number | null = null;
    let lng: number | null = null;
    if (homeCoordsText().trim()) {
      const parsed = parseCoordinatePair(homeCoordsText());
      if (!parsed) {
        setError('Home coordinates must be a valid "lat, lng" pair.');
        return;
      }
      lat = parsed.latitude;
      lng = parsed.longitude;
    }

    setSaving(true);
    try {
      await updateHousehold(hh.id, {
        name: name(),
        members: members(),
        home_label: homeLabel(),
        home_latitude: lat,
        home_longitude: lng,
      });
      setSavedNotice('Household settings saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update household.');
    } finally {
      setSaving(false);
    }
  };

  const handleCreate = async (e: Event) => {
    e.preventDefault();
    setError(null);
    setSavedNotice(null);

    let lat: number | null = null;
    let lng: number | null = null;
    if (newHhCoordsText().trim()) {
      const parsed = parseCoordinatePair(newHhCoordsText());
      if (!parsed) {
        setError('Home coordinates must be a valid "lat, lng" pair.');
        return;
      }
      lat = parsed.latitude;
      lng = parsed.longitude;
    }

    setSaving(true);
    try {
      await createHousehold({
        name: newHhName(),
        home_label: newHhHomeLabel(),
        home_latitude: lat,
        home_longitude: lng,
      });
      setNewHhName('');
      setNewHhHomeLabel('');
      setNewHhCoordsText('');
      setCreating(false);
      setSavedNotice('New household created and activated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create household.');
    } finally {
      setSaving(false);
    }
  };

  const handleSwitch = (id: string) => {
    if (!id || id === activeHouseholdId()) return;
    setActiveHouseholdId(id);
    setSavedNotice(null);
    setError(null);
    window.location.reload();
  };

  return (
    <div class="card editor-card">
      <div class="row-between">
        <div>
          <h2 class="card-title" style={{ display: 'flex', 'align-items': 'center', gap: '8px' }}>
            <Home size={18} aria-hidden="true" />
            Household &amp; Home Base
          </h2>
          <p class="card-body">
            Your Household keeps your Trips, Places library, Packing Catalog, and Home coordinates
            private from other households on this server.
          </p>
        </div>
        <button
          type="button"
          class="btn btn-sm"
          style={{ 'white-space': 'nowrap', 'flex-shrink': 0 }}
          onClick={() => {
            setCreating((v) => !v);
            setError(null);
            setSavedNotice(null);
          }}
        >
          <Plus size={14} />
          {creating() ? 'Cancel' : 'New Household'}
        </button>
      </div>

      <Show when={error()}>
        {(msg) => (
          <div class="form-error" role="alert">
            {msg()}
          </div>
        )}
      </Show>

      <Show when={savedNotice()}>
        {(msg) => (
          <div class="callout-success" role="status">
            <Check size={15} aria-hidden="true" /> {msg()}
          </div>
        )}
      </Show>

      <Show when={myHouseholds().length > 1}>
        <div class="field">
          <label for="active-household-select">Active Household</label>
          <select
            id="active-household-select"
            class="select-input"
            value={activeHouseholdId() ?? ''}
            onChange={(e) => handleSwitch(e.currentTarget.value)}
          >
            <For each={myHouseholds()}>
              {(hh) => (
                <option value={hh.id} selected={hh.id === activeHouseholdId()}>
                  {hh.name}
                </option>
              )}
            </For>
          </select>
        </div>
      </Show>

      <Show when={creating()}>
        <form onSubmit={handleCreate} class="editor-card" style={{ padding: '12px 0' }}>
          <div class="field">
            <label for="new-hh-name">New Household Name</label>
            <input
              id="new-hh-name"
              type="text"
              required
              placeholder="e.g. Jared & Lani, Mom & Dad"
              value={newHhName()}
              onInput={(e) => setNewHhName(e.currentTarget.value)}
            />
          </div>
          <div class="field">
            <label for="new-hh-home-label">
              Home Base Label <span class="muted">(optional, private to household)</span>
            </label>
            <input
              id="new-hh-home-label"
              type="text"
              placeholder="e.g. Home, Bay City, MI"
              value={newHhHomeLabel()}
              onInput={(e) => setNewHhHomeLabel(e.currentTarget.value)}
            />
          </div>
          <CoordinatePicker
            id="new-hh-home"
            label="Home Base Coordinates (optional, private)"
            coordsText={newHhCoordsText()}
            onChangeText={setNewHhCoordsText}
          />
          <div>
            <button type="submit" class="btn btn-primary btn-sm" disabled={saving()}>
              {saving() ? 'Creating…' : 'Create Household'}
            </button>
          </div>
        </form>
      </Show>

      <Show
        when={activeHousehold() && !creating()}
        fallback={
          <Show when={!creating()}>
            <div class="empty-state">
              <p>No Household loaded yet.</p>
              <button
                type="button"
                class="btn btn-sm"
                onClick={() => void loadMyHouseholds().catch(() => {})}
              >
                Retry Loading Households
              </button>
            </div>
          </Show>
        }
      >
        <form onSubmit={handleSave} style={{ display: 'flex', 'flex-direction': 'column', gap: '12px' }}>
          <div class="field">
            <label for="hh-name">Household Name</label>
            <input
              id="hh-name"
              type="text"
              required
              value={name()}
              onInput={(e) => setName(e.currentTarget.value)}
            />
          </div>

          <Show when={(directory()?.users ?? []).length > 0}>
            <div class="field">
              <label style={{ display: 'flex', 'align-items': 'center', gap: '6px' }}>
                <Users size={14} aria-hidden="true" />
                Household Members
              </label>
              <div class="chip-list">
                <For each={directory()?.users ?? []}>
                  {(u) => {
                    const selected = () => members().includes(u.id);
                    const isSelf = () => u.id === currentUser()?.id;
                    return (
                      <button
                        type="button"
                        class="chip"
                        classList={{ active: selected() }}
                        aria-pressed={selected()}
                        disabled={isSelf()}
                        onClick={() => toggleMember(u.id)}
                      >
                        <Show when={selected()}>
                          <Check size={13} aria-hidden="true" />
                        </Show>
                        <span>
                          {u.name}
                          {isSelf() ? ' (you)' : ''}
                        </span>
                      </button>
                    );
                  }}
                </For>
              </div>
              <small class="muted">
                Household members share full access to this household's Trips, Places, Catalog, and
                Home coordinates.
              </small>
            </div>
          </Show>

          <div class="field">
            <label for="hh-home-label">
              Home Base Label <span class="muted">(optional, private to household)</span>
            </label>
            <input
              id="hh-home-label"
              type="text"
              placeholder="e.g. Home, Bay City, MI"
              value={homeLabel()}
              onInput={(e) => setHomeLabel(e.currentTarget.value)}
            />
          </div>

          <CoordinatePicker
            id="hh-home"
            label="Home Base Coordinates (optional, private to your household)"
            coordsText={homeCoordsText()}
            onChangeText={setHomeCoordsText}
          />
          <small class="muted">
            Used as an overridable default origin/destination for outbound and return Transit legs.
            Never exposed to other households on shared trips.
          </small>

          <div>
            <button type="submit" class="btn btn-primary btn-sm" disabled={saving()}>
              {saving() ? 'Saving…' : 'Save Household Settings'}
            </button>
          </div>
        </form>
      </Show>
    </div>
  );
}
