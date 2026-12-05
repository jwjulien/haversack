import { Navigate } from '@solidjs/router';
import { type JSX, Show } from 'solid-js';
import { isAuthenticated } from '@/lib/pocketbase';

export function RequireAuth(props: { children: JSX.Element }) {
  return (
    <Show when={isAuthenticated()} fallback={<Navigate href="/login" />}>
      {props.children}
    </Show>
  );
}
