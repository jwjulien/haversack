import { Show } from 'solid-js';
import { WifiOff } from 'lucide-solid';

export interface OfflineBannerProps {
  isOnline: () => boolean;
}

export function OfflineBanner(props: OfflineBannerProps) {
  return (
    <Show when={!props.isOnline()}>
      <div class="offline-banner" role="status" aria-live="polite">
        <WifiOff size={18} aria-hidden="true" />
        <span>
          You&apos;re offline. Haversack is online-first in V1—reconnect to sync trips and catalog
          changes.
        </span>
      </div>
    </Show>
  );
}
