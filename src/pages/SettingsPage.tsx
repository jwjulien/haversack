import { CheckCircle2, ExternalLink, FolderOpen, Upload } from 'lucide-solid';
import { For, Show, createEffect, createMemo, createResource, createSignal } from 'solid-js';
import { EmergencyProfilesCard } from '@/components/EmergencyProfilesCard';
import { HouseholdSettingsCard } from '@/components/HouseholdSettingsCard';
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
  const [photoFiles, setPhotoFiles] = createSignal<Map<string, File>>(new Map());
  const [photoFolderLabel, setPhotoFolderLabel] = createSignal<string | null>(null);

  const [skipMigrated, setSkipMigrated] = createSignal(true);
  const [groupAuSableSites, setGroupAuSableSites] = createSignal(true);
  const [importStandaloneVisits, setImportStandaloneVisits] = createSignal(true);
  const [attachOrphansToTrips, setAttachOrphansToTrips] = createSignal(true);
  const [clusterStandaloneVisits, setClusterStandaloneVisits] = createSignal(true);
  const [clusterGapDays, setClusterGapDays] = createSignal<number>(1);
  const [resizePhotos, setResizePhotos] = createSignal(true);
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
      attachOrphansToTrips: attachOrphansToTrips(),
      clusterStandaloneVisits: clusterStandaloneVisits(),
      clusterGapDays: clusterGapDays(),
    });
  });

  const clusteredTrips = createMemo(() => (plan()?.trips ?? []).filter((t) => t.isClustered));

  const photoMatchSummary = createMemo(() => {
    const p = plan();
    const files = photoFiles();
    if (!p) return { matched: 0, missing: [] as string[] };
    if (files.size === 0) return { matched: 0, missing: [] as string[] };

    let matched = 0;
    const missing: string[] = [];
    for (const photo of p.photos) {
      if (files.has(photo.filename.toLowerCase())) {
        matched++;
      } else {
        missing.push(photo.filename);
      }
    }
    return { matched, missing };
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

  const handlePhotoFolderChange = (event: Event) => {
    const input = event.currentTarget as HTMLInputElement;
    const list = input.files;
    if (!list || list.length === 0) return;

    const map = new Map<string, File>();
    for (let i = 0; i < list.length; i++) {
      const f = list[i];
      if (!f) continue;
      map.set(f.name.toLowerCase(), f);
    }
    const firstRel = (list[0] as File & { webkitRelativePath?: string }).webkitRelativePath ?? '';
    const rootFolder = firstRel.includes('/') ? firstRel.split('/')[0] : `${map.size} files`;
    setPhotoFiles(map);
    setPhotoFolderLabel(`${rootFolder} (${map.size} files indexed)`);
    setResult(null);
  };

  const clearPhotoFolder = () => {
    setPhotoFiles(new Map());
    setPhotoFolderLabel(null);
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
        {
          photoFiles: photoFiles().size > 0 ? photoFiles() : undefined,
          resizePhotos: resizePhotos(),
        },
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
        <HouseholdSettingsCard />
        <EmergencyProfilesCard />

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
              One-time idempotent importer for phpMyAdmin JSON exports (`tools_places.json`) and
              optional local photo folders. Re-running skips already-imported records and photos.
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
            <label for="legacy-json-file">1. Select phpMyAdmin JSON Export</label>
            <input
              id="legacy-json-file"
              type="file"
              accept=".json,application/json"
              disabled={busy()}
              onChange={(e) => void handleFileChange(e)}
            />
          </div>

          <div class="field">
            <label for="legacy-photos-folder">
              2. Select Legacy Photos Folder <span class="muted">(optional)</span>
            </label>
            <div class="chip-list" style={{ 'align-items': 'center' }}>
              <input
                id="legacy-photos-folder"
                type="file"
                multiple
                disabled={busy()}
                ref={(el) => {
                  (el as HTMLInputElement & { webkitdirectory: boolean }).webkitdirectory = true;
                }}
                onChange={handlePhotoFolderChange}
              />
              <Show when={photoFolderLabel()}>
                {(lbl) => (
                  <>
                    <span class="pill">
                      <FolderOpen size={13} /> {lbl()}
                    </span>
                    <button
                      type="button"
                      class="btn btn-ghost btn-sm"
                      disabled={busy()}
                      onClick={clearPhotoFolder}
                    >
                      Clear
                    </button>
                  </>
                )}
              </Show>
            </div>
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
                        checked={attachOrphansToTrips()}
                        disabled={busy()}
                        onChange={(e) => setAttachOrphansToTrips(e.currentTarget.checked)}
                      />
                      <span>
                        Attach unassigned visits (<code>idTrip = null</code>) to overlapping legacy
                        trips ({p().attachedOrphanVisitsCount} matched)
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
                        Import remaining standalone visits as historical <code>done</code> Trips
                      </span>
                    </label>

                    <Show when={importStandaloneVisits()}>
                      <div style={{ 'padding-left': '24px', display: 'grid', gap: '8px' }}>
                        <label class="checkbox-row">
                          <input
                            type="checkbox"
                            checked={clusterStandaloneVisits()}
                            disabled={busy()}
                            onChange={(e) => setClusterStandaloneVisits(e.currentTarget.checked)}
                          />
                          <span>
                            Cluster nearby standalone visits into multi-stop Trips (
                            {clusteredTrips().length} clustered)
                          </span>
                        </label>

                        <Show when={clusterStandaloneVisits() || attachOrphansToTrips()}>
                          <div class="chip-list" style={{ 'align-items': 'center' }}>
                            <span class="list-row-sub">Max day gap:</span>
                            <For
                              each={[
                                { days: 0, label: 'Same / overlapping (0d)' },
                                { days: 1, label: '±1 day (recommended)' },
                                { days: 2, label: '±2 days' },
                              ]}
                            >
                              {(opt) => (
                                <button
                                  type="button"
                                  class="chip"
                                  classList={{ active: clusterGapDays() === opt.days }}
                                  disabled={busy()}
                                  onClick={() => setClusterGapDays(opt.days)}
                                >
                                  {opt.label}
                                </button>
                              )}
                            </For>
                          </div>
                        </Show>
                      </div>
                    </Show>

                    <Show when={photoFiles().size > 0}>
                      <label class="checkbox-row">
                        <input
                          type="checkbox"
                          checked={resizePhotos()}
                          disabled={busy()}
                          onChange={(e) => setResizePhotos(e.currentTarget.checked)}
                        />
                        <span>
                          Resize &amp; auto-orient photos to max 2048px JPEG before upload
                          (recommended)
                        </span>
                      </label>
                    </Show>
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
                    <Show
                      when={photoFiles().size > 0}
                      fallback={
                        <Show when={p().photos.length > 0}>
                          <span class="pill">
                            {p().photos.length} photos in JSON (select folder to import)
                          </span>
                        </Show>
                      }
                    >
                      <span class="pill pill-warm">
                        {photoMatchSummary().matched} / {p().photos.length} photos matched
                      </span>
                    </Show>
                  </div>

                  <Show when={clusteredTrips().length > 0}>
                    <details style={{ 'margin-top': '10px' }}>
                      <summary class="list-row-sub" style={{ cursor: 'pointer' }}>
                        Preview {clusteredTrips().length} clustered multi-stop trip(s)
                      </summary>
                      <div class="list-stack" style={{ 'margin-top': '8px' }}>
                        <For each={clusteredTrips()}>
                          {(ct) => (
                            <div class="list-row" style={{ padding: '6px 10px' }}>
                              <div class="list-row-main">
                                <span class="list-row-title">{ct.name}</span>
                                <span class="list-row-sub">
                                  {ct.start}
                                  {ct.end && ct.end !== ct.start ? ` → ${ct.end}` : ''} ·{' '}
                                  {ct.visitCount} stops
                                </span>
                              </div>
                            </div>
                          )}
                        </For>
                      </div>
                    </details>
                  </Show>

                  <Show when={photoMatchSummary().missing.length > 0}>
                    <details style={{ 'margin-top': '8px' }}>
                      <summary class="list-row-sub" style={{ cursor: 'pointer' }}>
                        {photoMatchSummary().missing.length} photo file(s) not found in selected
                        folder
                      </summary>
                      <div class="list-row-sub" style={{ 'margin-top': '6px' }}>
                        {photoMatchSummary().missing.slice(0, 20).join(', ')}
                        {photoMatchSummary().missing.length > 20 ? ' …' : ''}
                      </div>
                    </details>
                  </Show>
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
                        <Show
                          when={
                            res().created.photos > 0 ||
                            res().skippedExisting.photos > 0 ||
                            res().missingPhotoFiles > 0 ||
                            res().failedPhotos.length > 0
                          }
                        >
                          <span class="pill pill-warm">
                            +{res().created.photos} photos ({res().skippedExisting.photos} existed)
                          </span>
                        </Show>
                      </div>
                      <Show when={res().missingPhotoFiles > 0 || res().failedPhotos.length > 0}>
                        <div class="list-row-sub" style={{ 'margin-top': '8px' }}>
                          {res().missingPhotoFiles > 0
                            ? `${res().missingPhotoFiles} photo file(s) missing from folder. `
                            : ''}
                          {res().failedPhotos.length > 0
                            ? `${res().failedPhotos.length} photo(s) failed to upload: ${res()
                                .failedPhotos.slice(0, 5)
                                .map((f) => `${f.filename} (${f.error})`)
                                .join(', ')}`
                            : ''}
                        </div>
                      </Show>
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
