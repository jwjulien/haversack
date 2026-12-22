import { CheckCircle2, CloudDownload, RefreshCw, Trash2, X } from 'lucide-solid';
import { confirmDialog } from '@/lib/confirm-dialog';
import { Show, createMemo, createSignal } from 'solid-js';
import {
  collectTripGeoPoints,
  computeTripTilePlan,
  formatByteSize,
  type Destination,
  type Lodging,
  type Transit,
  type Visit,
} from '@/engine';
import {
  getOfflinePackSummary,
  removeTripOffline,
  saveTripOffline,
  type SaveTripOfflineProgress,
} from '@/lib/offline-packs';
import { outboxItems } from '@/lib/offline-sync';
import { TimeAgoBadge } from '@/components/TimeAgoBadge';

export interface OfflineTripControlProps {
  tripId: string;
  isOnline: () => boolean;
  destinations: Destination[];
  visits?: Visit[];
  lodgings: Lodging[];
  transits: Transit[];
  photoCount: number;
  documentCount: number;
}

export function OfflineTripControl(props: OfflineTripControlProps) {
  const summary = () => getOfflinePackSummary(props.tripId);
  const tripPendingCount = () => outboxItems().filter((i) => i.tripId === props.tripId).length;

  const [panelOpen, setPanelOpen] = createSignal(false);
  const [includeDocuments, setIncludeDocuments] = createSignal(true);
  const [includePhotos, setIncludePhotos] = createSignal(true);
  const [includeMaps, setIncludeMaps] = createSignal(true);
  const [includeZoom15, setIncludeZoom15] = createSignal(false);
  const [downloading, setDownloading] = createSignal(false);
  const [progress, setProgress] = createSignal<SaveTripOfflineProgress | null>(null);
  const [error, setError] = createSignal<string | null>(null);

  let abortController: AbortController | null = null;

  const geoPoints = createMemo(() =>
    collectTripGeoPoints({
      destinations: props.destinations,
      visits: props.visits,
      lodgings: props.lodgings,
      transits: props.transits,
    }),
  );

  const tilePlan = createMemo(() =>
    computeTripTilePlan(geoPoints(), {
      minZoom: 10,
      maxZoom: includeZoom15() ? 15 : 14,
      bufferKm: 8,
      maxTiles: 600,
    }),
  );

  const openPanel = () => {
    const existing = summary();
    if (existing) {
      setIncludeDocuments(existing.includesDocuments ?? true);
      setIncludePhotos(existing.includesPhotos);
      setIncludeMaps(existing.includesMaps);
      setIncludeZoom15(existing.includesZoom15);
    }
    setError(null);
    setPanelOpen((v) => !v);
  };

  const handleDownload = async () => {
    setError(null);
    setDownloading(true);
    setProgress({ stage: 'data', message: 'Starting offline download…' });
    abortController = new AbortController();

    try {
      await saveTripOffline(
        props.tripId,
        {
          includeDocuments: includeDocuments(),
          includePhotos: includePhotos(),
          includeMaps: includeMaps(),
          includeZoom15: includeZoom15(),
        },
        (p) => setProgress(p),
        abortController.signal,
      );
      setProgress(null);
      setPanelOpen(false);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setError('Offline download cancelled.');
      } else {
        setError(err instanceof Error ? err.message : 'Offline download failed.');
      }
    } finally {
      abortController = null;
      setDownloading(false);
    }
  };

  const handleCancel = () => {
    abortController?.abort();
  };

  const handleRemove = async () => {
    const pending = tripPendingCount();
    const msg =
      pending > 0
        ? `This trip has ${pending} unsynced offline change${pending === 1 ? '' : 's'}. Removing the offline copy keeps your pending outbox items, but you won't be able to view this trip offline until you reconnect. Continue?`
        : 'Remove the cached offline copy of this trip (and unshared map tiles) from this device?';
    if (
      !(await confirmDialog({
        title: 'Remove Offline Copy',
        message: msg,
        confirmLabel: 'Remove',
      }))
    ) {
      return;
    }
    await removeTripOffline(props.tripId);
    setPanelOpen(false);
  };

  const progressPercent = () => {
    const p = progress();
    if (!p || !p.total || p.total <= 0) return 0;
    return Math.min(100, Math.round(((p.completed ?? 0) / p.total) * 100));
  };

  return (
    <div class="offline-trip-control">
      <Show
        when={summary()}
        fallback={
          <button
            type="button"
            class="btn btn-sm"
            disabled={!props.isOnline() && !panelOpen()}
            title={
              props.isOnline()
                ? 'Save this trip for offline use'
                : 'Reconnect to download this trip for offline use'
            }
            onClick={openPanel}
          >
            <CloudDownload size={15} aria-hidden="true" />
            Save Offline
          </button>
        }
      >
        {(pack) => (
          <button
            type="button"
            class="offline-ready-pill"
            onClick={openPanel}
            title="Manage offline copy for this trip"
          >
            <CheckCircle2 size={14} aria-hidden="true" />
            <span>Offline Ready · {formatByteSize(pack().approxBytes)}</span>
          </button>
        )}
      </Show>

      <Show when={panelOpen()}>
        <div class="offline-pack-panel card">
          <div class="offline-pack-panel-header">
            <strong>Offline Trip Pack</strong>
            <button
              type="button"
              class="icon-btn"
              aria-label="Close offline options"
              onClick={() => setPanelOpen(false)}
            >
              <X size={16} />
            </button>
          </div>

          <Show when={summary()}>
            {(pack) => (
              <div class="offline-pack-meta">
                <span>
                  Cached {formatByteSize(pack().approxBytes)}
                  <Show when={pack().tileCount > 0}> · {pack().tileCount} map tiles</Show>
                </span>
                <TimeAgoBadge date={pack().savedAt.slice(0, 10)} />
              </div>
            )}
          </Show>

          <Show when={error()}>
            <div class="error-banner">{error()}</div>
          </Show>

          <Show when={downloading() && progress()}>
            {(p) => (
              <div class="offline-progress">
                <div class="offline-progress-label">{p().message}</div>
                <Show when={p().total && p().total! > 0}>
                  <div class="offline-progress-track">
                    <div
                      class="offline-progress-fill"
                      style={{ width: `${progressPercent()}%` }}
                    />
                  </div>
                </Show>
                <div class="form-actions">
                  <button type="button" class="btn btn-sm" onClick={handleCancel}>
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </Show>

          <Show when={!downloading()}>
            <div class="offline-options">
              <label class="checkbox-row">
                <input type="checkbox" checked disabled />
                <span>Trip itinerary, lodging, transit, places &amp; spots (always included)</span>
              </label>

              <label class="checkbox-row">
                <input
                  type="checkbox"
                  checked={includeDocuments()}
                  onChange={(e) => setIncludeDocuments(e.currentTarget.checked)}
                />
                <span>
                  Trip documents &amp; passes ({props.documentCount}{' '}
                  {props.documentCount === 1 ? 'document' : 'documents'})
                </span>
              </label>

              <label class="checkbox-row">
                <input
                  type="checkbox"
                  checked={includePhotos()}
                  onChange={(e) => setIncludePhotos(e.currentTarget.checked)}
                />
                <span>
                  Photo thumbnails ({props.photoCount}{' '}
                  {props.photoCount === 1 ? 'photo' : 'photos'})
                </span>
              </label>

              <label class="checkbox-row">
                <input
                  type="checkbox"
                  checked={includeMaps()}
                  disabled={geoPoints().length === 0}
                  onChange={(e) => setIncludeMaps(e.currentTarget.checked)}
                />
                <span>
                  Offline map tiles (zoom 10–{includeZoom15() ? '15' : '14'})
                  <Show
                    when={geoPoints().length > 0}
                    fallback={<span class="muted"> — no coordinates on this trip yet</span>}
                  >
                    <span class="muted">
                      {' '}
                      — ~{tilePlan().tiles.length} tiles (~{formatByteSize(tilePlan().estimatedBytes)}
                      {tilePlan().clusterCount > 1 ? `, ${tilePlan().clusterCount} areas` : ''})
                    </span>
                  </Show>
                </span>
              </label>

              <Show when={includeMaps() && geoPoints().length > 0}>
                <label class="checkbox-row" style={{ 'margin-left': '1.4rem' }}>
                  <input
                    type="checkbox"
                    checked={includeZoom15()}
                    onChange={(e) => setIncludeZoom15(e.currentTarget.checked)}
                  />
                  <span>
                    Include street &amp; trail detail (zoom 15)
                    <Show when={tilePlan().truncated}>
                      <span class="muted"> (capped at 600 tiles)</span>
                    </Show>
                  </span>
                </label>
              </Show>
            </div>

            <div class="offline-pack-actions">
              <Show when={props.isOnline()}>
                <button
                  type="button"
                  class="btn btn-primary btn-sm"
                  onClick={() => void handleDownload()}
                >
                  <Show
                    when={summary()}
                    fallback={
                      <>
                        <CloudDownload size={14} /> Download for Offline
                      </>
                    }
                  >
                    <RefreshCw size={14} /> Refresh Offline Copy
                  </Show>
                </button>
              </Show>

              <Show when={summary()}>
                <button
                  type="button"
                  class="btn btn-sm btn-danger"
                  onClick={() => void handleRemove()}
                >
                  <Trash2 size={14} /> Remove Offline Copy
                </button>
              </Show>
            </div>
          </Show>
        </div>
      </Show>
    </div>
  );
}
