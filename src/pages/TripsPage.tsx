export function TripsPage() {
  return (
    <section>
      <header class="page-header">
        <div>
          <h1 class="page-title">Trips</h1>
          <p class="page-subtitle">
            Create trips from your dynamic Order Form, check off packing lists and punch lists in
            real time, and promote forgotten items back to templates after each trip.
          </p>
        </div>
      </header>

      <div class="card-grid">
        <article class="card">
          <span class="badge">Core · Ready to build</span>
          <h2 class="card-title">Trip Creation &amp; List Generation</h2>
          <p class="card-body">
            Pure TypeScript rules engine evaluates answers and derived variables into frozen,
            deduplicated packing and task snapshots.
          </p>
        </article>
        <article class="card">
          <span class="badge">Core · Ready to build</span>
          <h2 class="card-title">Packing List Views</h2>
          <p class="card-body">
            Switch between Location Tree, Module, and A–Z views with live progress counts and
            setup-aware storage paths.
          </p>
        </article>
        <article class="card">
          <span class="badge">Core · Ready to build</span>
          <h2 class="card-title">Punch List &amp; Post-Trip Review</h2>
          <p class="card-body">
            Track pre- and post-trip tasks with relative due dates, then feed late additions back
            into your catalog and modules.
          </p>
        </article>
      </div>
    </section>
  );
}
