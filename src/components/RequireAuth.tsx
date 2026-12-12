import { Navigate } from '@solidjs/router';
import { type JSX, Match, Switch, onMount } from 'solid-js';
import { createOnlineStatus } from '@/lib/network';
import { hasAnyOfflinePacks, offlinePackIndexReady } from '@/lib/offline-packs';
import { initOfflineRuntime } from '@/lib/offline-sync';
import { isAuthenticated } from '@/lib/pocketbase';

export function RequireAuth(props: { children: JSX.Element }) {
  const isOnline = createOnlineStatus();

  onMount(() => {
    initOfflineRuntime();
  });

  const canUseOffline = () => !isOnline() && hasAnyOfflinePacks();

  return (
    <Switch fallback={<Navigate href="/login" />}>
      <Match when={isAuthenticated() || canUseOffline()}>{props.children}</Match>
      <Match when={!isOnline() && !offlinePackIndexReady()}>
        <div class="empty-state">Loading offline trips…</div>
      </Match>
    </Switch>
  );
}
