import { Show } from 'solid-js';
import { useRegisterSW } from 'virtual:pwa-register/solid';

export function PwaUpdatePrompt() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisterError(error) {
      console.error('Service worker registration failed:', error);
    },
  });

  const handleReload = () => {
    void updateServiceWorker(true);
  };

  const handleDismiss = () => {
    setNeedRefresh(false);
  };

  return (
    <Show when={needRefresh()}>
      <aside class="pwa-toast" role="alert" aria-live="assertive">
        <p class="pwa-toast-title">Update available</p>
        <p class="pwa-toast-body">
          A new version of Haversack has been deployed. Reload to switch to the latest build.
        </p>
        <div class="pwa-toast-actions">
          <button type="button" class="btn btn-sm" onClick={handleDismiss}>
            Later
          </button>
          <button type="button" class="btn btn-primary btn-sm" onClick={handleReload}>
            Reload
          </button>
        </div>
      </aside>
    </Show>
  );
}
