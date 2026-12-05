import { Navigate, useNavigate } from '@solidjs/router';
import { Show, createSignal } from 'solid-js';
import { isAuthenticated, pb } from '@/lib/pocketbase';

export function LoginPage() {
  const navigate = useNavigate();
  const [email, setEmail] = createSignal('');
  const [password, setPassword] = createSignal('');
  const [error, setError] = createSignal<string | null>(null);
  const [submitting, setSubmitting] = createSignal(false);

  const handleSubmit = async (event: SubmitEvent) => {
    event.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await pb.collection('users').authWithPassword(email().trim(), password());
      navigate('/trips', { replace: true });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to sign in. Check your credentials and PocketBase connection.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Show when={!isAuthenticated()} fallback={<Navigate href="/trips" />}>
      <section>
      <header class="page-header">
        <div>
          <h1 class="page-title">Sign in</h1>
          <p class="page-subtitle">
            Sign in with your Haversack account provisioned in PocketBase.
          </p>
        </div>
      </header>

      <div class="card" style={{ 'max-width': '440px' }}>
        <form class="form-stack" onSubmit={handleSubmit}>
          <Show when={error()}>
            {(msg) => (
              <div class="form-error" role="alert">
                {msg()}
              </div>
            )}
          </Show>

          <div class="field">
            <label for="email">Email</label>
            <input
              id="email"
              type="email"
              autocomplete="email"
              required
              value={email()}
              onInput={(e) => setEmail(e.currentTarget.value)}
            />
          </div>

          <div class="field">
            <label for="password">Password</label>
            <input
              id="password"
              type="password"
              autocomplete="current-password"
              required
              value={password()}
              onInput={(e) => setPassword(e.currentTarget.value)}
            />
          </div>

          <button type="submit" class="btn btn-primary" disabled={submitting()}>
            {submitting() ? 'Signing in…' : 'Sign in'}
          </button>
        </form>
      </div>
    </section>
    </Show>
  );
}
