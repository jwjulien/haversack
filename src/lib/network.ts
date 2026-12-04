import { type Accessor, createSignal, onCleanup, onMount } from 'solid-js';

export function createOnlineStatus(): Accessor<boolean> {
  const initial = typeof navigator !== 'undefined' ? navigator.onLine : true;
  const [isOnline, setIsOnline] = createSignal<boolean>(initial);

  onMount(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    onCleanup(() => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    });
  });

  return isOnline;
}
