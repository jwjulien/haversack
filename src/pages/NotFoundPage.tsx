import { A } from '@solidjs/router';

export function NotFoundPage() {
  return (
    <section>
      <header class="page-header">
        <div>
          <h1 class="page-title">Page not found</h1>
          <p class="page-subtitle">The route you requested doesn&apos;t exist in Haversack.</p>
        </div>
      </header>

      <A href="/trips" class="btn btn-primary">
        Back to Trips
      </A>
    </section>
  );
}
