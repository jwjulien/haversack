import { CheckCircle2, ExternalLink, Upload } from 'lucide-solid';
import { For, Show, createEffect, createMemo, createResource, createSignal } from 'solid-js';
import {
  buildLegacyImportPlan,
  parsePhpMyAdminPlacesJson,
  type LegacyPlacesDataset,
} from '@/engine';
import { fetchCatalogData } from '@/lib/pb-catalog';
import {
  executeLegacyImport,
  type ImportProgress,
  type LegacyImportResult,
} from '@/lib/pb-legacy-import';
import { currentUser } from '@/lib/pocketbase';

export function SettingsPage() {
  const [catalogData] = createResource(fetchCatalogData);

  const [fileName, setFileName] = createSignal<string | null>(null);
  const [dataset, setDataset] = createSignal<LegacyPlacesDataset | null>(null);
  const [skipMigrated, setSkipMigrated] = createSignal(true);
  const [groupAuSableSites, setGroupAuSableSites] = createSignal(true);
  const [importStandaloneVisits, setImportStandaloneVisits] = createSignal(true);
  const [selectedMembers, setSelectedMembers] = createSignal<string[]>([]);

  const [progress, setProgress] = createSignal<ImportProgress | null>(null);
  const [result, setResult] = createSignal<LegacyImportResult | null>(null);
  const [error, setError] = createSignal<string | null>(null);
  const [busy, setBusy] = createSignal(false);

  // Default selectedMembers to all household users once loaded
  createEffect(() => {
    const users = catalogData()?.users ?? [];
    if (users.length > 0 && selectedMembers().length === 0) {
      setSelectedMembers(users.map((u) => u.id));
    }
  });

  const plan = createMemo(() => {
    const ds = dataset();
    if (!ds) return null;
    return buildLegacyImportPlan(ds, {
      skipMigrated: skipMigrated(),
      groupAuSableSites: groupAuSableSites(),
      importStandaloneVisits: importStandaloneVisits(),
    });
  });

  const toggleMember = (userId: string) => {
    const me = currentUser()?.id;
    setSelectedMembers((prev) => {
      if (prev.includes(userId)) {
        if (userId === me) return prev; // creator must remain a member per PocketBase createRule
        return prev.filter((id) => id !== userId);
      }
      return [...prev, userId];
    });
  };

  const handleFileChange = async (event: Event) => {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;

    setError(null);
    setResult(null);
    setProgress(null);

    try {
      const text = await file.text();
      const parsed = parsePhpMyAdminPlacesJson(text);
      setFileName(file.name);
      setDataset(parsed);
    } catch (err) {
      setDataset(null);
      setFileName(null);
      setError(err instanceof Error ? err.message : 'Unable to parse selected JSON file.');
    }
  };

  const handleRunImport = async () => {
    const currentPlan = plan();
    if (!currentPlan) return;

    setError(null);
    setResult(null);
    setBusy(true);
    try {
      const summary = await executeLegacyImport(
        currentPlan,
        selectedMembers(),
        (p) => setProgress(p),
      );
      setResult(summary);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Import failed.');
    } finally {
      setBusy(false);
    }
  };

  const progressPct = () => {
    const p = progress();
    if (!p || p.total <= 0) return 0;
    return Math.min(100, Math.round((p.done / p.total) * 100));
  };

  return (
    <section>
      <header class="page-header">
        <div>
          <h1 class="page-title">Settings &amp; Admin</h1>
          <p class="page-subtitle">
            Account details, PocketBase administration, and one-time data migration tools.
          </p>
        </div>
      </header>

      <div class="tab-panel">
        <div class="card editor-card">
          <h2 class="card-title">Account &amp; Backend</h2>
          <p class="card-body">
            Signed in as <strong>{String(currentUser()?.email ?? 'Unknown')}</strong>.
          </p>
          <div>
            <a href="/_/" target="_blank" rel="noreferrer" class="btn btn-sm">
              <ExternalLink size={15} />
              Open PocketBase Admin UI
            </a>
          </div>
        </div>

        <div class="card editor-card">
          <div>
            <h2 class="card-title">Import Legacy Places (`places.exsystems.net`)</h2>
            <p class="card-body">
              One-time idempotent importer for phpMyAdmin JSON exports (`tools_places.json`).
              Re-running skips already-imported records.
            </p>
          </div>

          <Show when={error()}>
            {(msg) => (
              <div class="form-error" role="alert">
                {msg()}
              </div>
            )}
          </Show>

          <div class="field">
            <label for="legacy-json-file">Select phpMyAdmin JSON Export</label>
            <input
              id="legacy-json-file"
              type="file"
              accept=".json,application/json"
              disabled={busy()}
              onChange={(e) => void handleFileChange(e)}
            />
          </div>

          <Show when={plan()}>
            {(p) => (
              <>
                <div class="editor-section">
                  <div class="section-label">Import Options ({fileName()})</div>
                  <div class="form-stack" style={{ 'max-width': 'none', gap: '10px' }}>
                    <label class="checkbox-row">
                      <input
                        type="checkbox"
                        checked={skipMigrated()}
                        disabled={busy()}
                        onChange={(e) => setSkipMigrated(e.currentTarget.checked)}
                      />
                      <span>
                        Skip legacy <code>*Migrated*</code> rows ({p().skippedMigratedPlaces}{' '}
                        place(s), {p().skippedMigratedActivities} activity(ies))
                      </span>
                    </label>

                    <label class="checkbox-row">
                      <input
                        type="checkbox"
                        checked={groupAuSableSites()}
                        disabled={busy()}
                        onChange={(e) => setGroupAuSableSites(e.currentTarget.checked)}
                      />
                      <span>
                        Group <code>Au Sable Camping - &lt;site&gt;</code> places as Spots under one{' '}
                        <strong>Au Sable Camping</strong> Destination (extracting campsite
                        attributes)
                      </span>
                    </label>

                    <label class="checkbox-row">
                      <input
                        type="checkbox"
                        checked={importStandaloneVisits()}
                        disabled={busy()}
                        onChange={(e) => setImportStandaloneVisits(e.currentTarget.checked)}
                      />
                      <span>
                        Import standalone visits (<code>idTrip = null</code>) as lightweight
                        historical <code>done</code> Trips
                      </span>
                    </label>
                  </div>
                </div>

                <div class="editor-section">
                  <div class="section-label">Members for Imported Historical Trips</div>
                  <div class="chip-list">
                    <For each={catalogData()?.users ?? []}>
                      {(u) => (
                        <button
                          type="button"
                          class="chip"
                          classList={{ active: selectedMembers().includes(u.id) }}
                          disabled={busy()}
                          onClick={() => toggleMember(u.id)}
                        >
                          {u.name}
                        </button>
                      )}
                    </For>
                  </div>
                </div>

                <div class="editor-section">
                  <div class="section-label">Dry-Run Preview</div>
                  <div class="chip-list">
                    <span class="pill pill-warm">{p().destinations.length} Destinations</span>
                    <span class="pill">{p().spots.length} Spots</span>
                    <span class="pill">{p().trips.length} Trips (done)</span>
                    <span class="pill">{p().visits.length} Visits</span>
                    <Show when={p().deferredImagesCount > 0}>
                      <span class="pill">
                        {p().deferredImagesCount} photo metadata rows (deferred)
                      </span>
                    </Show>
                  </div>
                </div>

                <Show when={busy() && progress()}>
                  {(prog) => (
                    <div class="editor-section">
                      <div class="list-row-sub" style={{ 'margin-bottom': '6px' }}>
                        {prog().step} ({prog().done} / {prog().total} · {progressPct()}%)
                      </div>
                      <div class="progress-track">
                        <div class="progress-fill" style={{ width: `${progressPct()}%` }} />
                      </div>
                    </div>
                  )}
                </Show>

                <Show when={result()}>
                  {(res) => (
                    <div
                      class="card"
                      style={{ 'border-color': 'var(--accent-primary)' }}
                      role="status"
                    >
                      <div class="checkbox-row" style={{ 'margin-bottom': '8px' }}>
                        <CheckCircle2 size={18} style={{ color: 'var(--accent-primary)' }} />
                        <strong>Import complete!</strong>
                      </div>
                      <div class="chip-list">
                        <span class="pill pill-warm">
                          +{res().created.destinations} destinations (
                          {res().skippedExisting.destinations} existed)
                        </span>
                        <span class="pill">
                          +{res().created.spots} spots ({res().skippedExisting.spots} existed)
                        </span>
                        <span class="pill">
                          +{res().created.trips} trips ({res().skippedExisting.trips} existed)
                        </span>
                        <span class="pill">
                          +{res().created.visits} visits ({res().skippedExisting.visits} existed)
                        </span>
                      </div>
                    </div>
                  )}
                </Show>

                <div class="editor-actions">
                  <button
                    type="button"
                    class="btn btn-primary btn-sm"
                    disabled={busy() || selectedMembers().length === 0}
                    onClick={() => void handleRunImport()}
                  >
                    <Upload size={15} />
                    {busy() ? 'Importing…' : 'Run Import'}
                  </button>
                </div>
              </>
            )}
          </Show>
        </div>
      </div>
    </section>
  );
}
