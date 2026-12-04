export function CatalogPage() {
  return (
    <section>
      <header class="page-header">
        <div>
          <h1 class="page-title">Catalog</h1>
          <p class="page-subtitle">
            Manage packing items, punch-list tasks, containers, storage setups, and hierarchical
            locations shared across all trips.
          </p>
        </div>
      </header>

      <div class="card">
        <span class="badge">Scaffold</span>
        <h2 class="card-title">Items, Setups &amp; Locations</h2>
        <p class="card-body">
          Connect PocketBase collections to edit items, mark containers, and map setup-aware storage
          locations.
        </p>
      </div>
    </section>
  );
}
