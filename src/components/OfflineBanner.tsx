import { A } from '@solidjs/router';
import { confirmDialog } from '@/lib/confirm-dialog';
import { AlertTriangle, CloudUpload, RefreshCw, Trash2, WifiOff } from 'lucide-solid';
import { For, Show, createSignal } from 'solid-js';
import type { OutboxItem } from '@/engine';
import {
  discardOutboxItem,
  failedOutboxCount,
  lastSyncError,
  outboxItems,
  pendingOutboxCount,
  syncOutbox,
  syncingOutbox,
} from '@/lib/offline-sync';
import { isAuthenticated } from '@/lib/pocketbase';

export interface OfflineBannerProps {
  isOnline: () => boolean;
}

function describeOutboxItem(item: OutboxItem): string {
  switch (item.kind) {
    case 'journal.create':
      return `Journal entry: ${item.payload.title || item.payload.date}`;
    case 'photo.upload':
      return `Photo: ${item.payload.caption || item.payload.fileName}`;
    case 'visit.update':
      return 'Visit update (status / notes)';
    case 'expense.create':
      return `Expense: ${item.payload.title} (${item.payload.currency} ${item.payload.amount.toFixed(2)})`;
  }
}

export function OfflineBanner(props: OfflineBannerProps) {
  const [showQueue, setShowQueue] = createSignal(false);

  const visible = () => !props.isOnline() || pendingOutboxCount() > 0;

  return (
    <Show when={visible()}>
      <div
        class="offline-banner-wrap"
        classList={{
          'is-sync': props.isOnline() && failedOutboxCount() === 0,
          'is-error': props.isOnline() && failedOutboxCount() > 0,
        }}
        role="status"
        aria-live="polite"
      >
        <div class="offline-banner">
          <Show
            when={!props.isOnline()}
            fallback={
              <Show
                when={failedOutboxCount() > 0}
                fallback={<CloudUpload size={18} aria-hidden="true" />}
              >
                <AlertTriangle size={18} aria-hidden="true" />
              </Show>
            }
          >
            <WifiOff size={18} aria-hidden="true" />
          </Show>

          <div class="offline-banner-text">
            <Show
              when={!props.isOnline()}
              fallback={
                <Show
                  when={isAuthenticated()}
                  fallback={
                    <span>
                      Sign in to sync {pendingOutboxCount()} pending offline{' '}
                      {pendingOutboxCount() === 1 ? 'change' : 'changes'}.
                    </span>
                  }
                >
                  <Show
                    when={syncingOutbox()}
                    fallback={
                      <Show
                        when={failedOutboxCount() > 0}
                        fallback={
                          <span>
                            {pendingOutboxCount()} offline{' '}
                            {pendingOutboxCount() === 1 ? 'change' : 'changes'} ready to sync.
                          </span>
                        }
                      >
                        <span>
                          {failedOutboxCount()} offline{' '}
                          {failedOutboxCount() === 1 ? 'change' : 'changes'} failed to sync
                          {lastSyncError() ? `: ${lastSyncError()}` : '.'}
                        </span>
                      </Show>
                    }
                  >
                    <span>
                      Syncing {pendingOutboxCount()} offline{' '}
                      {pendingOutboxCount() === 1 ? 'change' : 'changes'}…
                    </span>
                  </Show>
                </Show>
              }
            >
              <span>
                Offline mode — browsing saved trips.
                <Show when={pendingOutboxCount() > 0}>
                  {' '}
                  <strong>
                    {pendingOutboxCount()} pending{' '}
                    {pendingOutboxCount() === 1 ? 'change' : 'changes'}
                  </strong>{' '}
                  will sync when you reconnect.
                </Show>
              </span>
            </Show>
          </div>

          <div class="offline-banner-actions">
            <Show when={props.isOnline() && !isAuthenticated() && pendingOutboxCount() > 0}>
              <A href="/login" class="btn btn-sm">
                Sign in
              </A>
            </Show>

            <Show when={props.isOnline() && isAuthenticated() && pendingOutboxCount() > 0}>
              <button
                type="button"
                class="btn btn-sm"
                disabled={syncingOutbox()}
                onClick={() => void syncOutbox()}
              >
                <RefreshCw size={14} class={syncingOutbox() ? 'spin' : ''} aria-hidden="true" />
                {failedOutboxCount() > 0 ? 'Retry Sync' : 'Sync Now'}
              </button>
            </Show>

            <Show when={pendingOutboxCount() > 0}>
              <button
                type="button"
                class="btn btn-sm btn-ghost"
                onClick={() => setShowQueue((v) => !v)}
              >
                {showQueue() ? 'Hide Queue' : `Queue (${pendingOutboxCount()})`}
              </button>
            </Show>
          </div>
        </div>

        <Show when={showQueue() && pendingOutboxCount() > 0}>
          <div class="offline-queue-drawer">
            <For each={outboxItems()}>
              {(item) => (
                <div class="offline-queue-row">
                  <div class="offline-queue-info">
                    <span class="offline-queue-label">{describeOutboxItem(item)}</span>
                    <Show when={item.error}>
                      <span class="offline-queue-err">{item.error}</span>
                    </Show>
                  </div>
                  <div class="offline-queue-meta">
                    <span
                      class="pill"
                      classList={{
                        'pill-danger': item.status === 'failed',
                        'pill-warn': item.status === 'pending',
                      }}
                    >
                      {item.status}
                    </span>
                    <button
                      type="button"
                      class="icon-btn danger"
                      title="Discard queued change"
                      aria-label="Discard queued change"
                      onClick={() => {
                        void confirmDialog({
                          title: 'Discard Offline Change',
                          message: 'Discard this unsynced offline change permanently?',
                          confirmLabel: 'Discard',
                        }).then((ok) => {
                          if (ok) void discardOutboxItem(item.id);
                        });
                      }}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              )}
            </For>
          </div>
        </Show>
      </div>
    </Show>
  );
}
