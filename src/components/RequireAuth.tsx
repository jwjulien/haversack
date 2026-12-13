import { Navigate } from '@solidjs/router';
import { type JSX, Match, Show, Switch, createEffect, createSignal, onMount } from 'solid-js';
import { createOnlineStatus } from '@/lib/network';
import { hasAnyOfflinePacks, offlinePackIndexReady } from '@/lib/offline-packs';
import { initOfflineRuntime } from '@/lib/offline-sync';
import {
  createHousehold,
  householdsReady,
  loadMyHouseholds,
  myHouseholds,
} from '@/lib/pb-households';
import { isAuthenticated } from '@/lib/pocketbase';

export function RequireAuth(props: { children: JSX.Element }) {
  const isOnline = createOnlineStatus();
  const [newName, setNewName] = createSignal('');
  const [creating, setCreating] = createSignal(false);
  const [createErr, setCreateErr] = createSignal<string | null>(null);

  onMount(() => {
    initOfflineRuntime();
  });

  createEffect(() => {
    if (isAuthenticated() && isOnline()) {
      void loadMyHouseholds().catch(() => {});
    }
  });

  const canUseOffline = () => !isOnline() && hasAnyOfflinePacks();
  const needsHouseholdOnboarding = () =>
    isAuthenticated() && isOnline() && householdsReady() && myHouseholds().length === 0;

  const handleCreateFirstHousehold = async (e: Event) => {
    e.preventDefault();
    setCreateErr(null);
    setCreating(true);
    try {
      await createHousehold({ name: newName() });
    } catch (err) {
      setCreateErr(err instanceof Error ? err.message : 'Unable to create household.');
    } finally {
      setCreating(false);
    }
  };

  return (
    <Switch fallback={<Navigate href="/login" />}>
      <Match when={needsHouseholdOnboarding()}>
        <section style={{ 'max-width': '480px', margin: '48px auto', padding: '0 16px' }}>
          <div class="card editor-card">
            <h1 class="card-title">Welcome to Haversack — Create Your Household</h1>
            <p class="card-body">
              Households keep your Trips, Places library, and Packing Catalog private from other
              families on this server. You can add household members or set your Home Base in
              Settings anytime.
            </p>
            <Show when={createErr()}>
              {(msg) => (
                <div class="form-error" role="alert">
                  {msg()}
                </div>
              )}
            </Show>
            <form
              onSubmit={handleCreateFirstHousehold}
              style={{ display: 'flex', 'flex-direction': 'column', gap: '12px' }}
            >
              <div class="field">
                <label for="onboarding-hh-name">Household Name</label>
                <input
                  id="onboarding-hh-name"
                  type="text"
                  required
                  placeholder="e.g. Jared & Lani"
                  value={newName()}
                  onInput={(e) => setNewName(e.currentTarget.value)}
                />
              </div>
              <button type="submit" class="btn btn-primary" disabled={creating()}>
                {creating() ? 'Creating…' : 'Create Household & Continue'}
              </button>
            </form>
          </div>
        </section>
      </Match>
      <Match when={isAuthenticated() || canUseOffline()}>{props.children}</Match>
      <Match when={!isOnline() && !offlinePackIndexReady()}>
        <div class="empty-state">Loading offline trips…</div>
      </Match>
    </Switch>
  );
}
