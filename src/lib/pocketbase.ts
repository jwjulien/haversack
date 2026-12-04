import PocketBase, { type AuthRecord } from 'pocketbase';
import { createSignal } from 'solid-js';

export function resolvePocketBaseUrl(
  envUrl: string | undefined,
  origin?: string,
): string {
  const trimmed = envUrl?.trim();
  if (trimmed) {
    return trimmed.replace(/\/+$/, '');
  }
  return origin ?? 'http://127.0.0.1:8090';
}

const baseUrl = resolvePocketBaseUrl(
  import.meta.env.VITE_PB_URL,
  typeof window !== 'undefined' ? window.location.origin : undefined,
);

export const pb = new PocketBase(baseUrl);

const [authRecord, setAuthRecord] = createSignal<AuthRecord>(pb.authStore.record);
const [isValidAuth, setIsValidAuth] = createSignal<boolean>(pb.authStore.isValid);

pb.authStore.onChange((_token, record) => {
  setAuthRecord(record);
  setIsValidAuth(pb.authStore.isValid);
});

export function currentUser(): AuthRecord {
  return authRecord();
}

export function isAuthenticated(): boolean {
  return isValidAuth();
}

export function signOut(): void {
  pb.authStore.clear();
}
