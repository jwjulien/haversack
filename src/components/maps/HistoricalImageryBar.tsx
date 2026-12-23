import {
  createEffect,
  createMemo,
  createSignal,
  For,
  Show,
  type Accessor,
  type Setter,
} from 'solid-js';
import { ChevronLeft, ChevronRight, RefreshCw, X } from 'lucide-solid';
import {
  filterWaybackReleases,
  isWithinUsCoverage,
  stepWaybackRelease,
  USGS_TOPO_ERAS,
  type HistoricalSourceMode,
  type UsgsTopoEraId,
  type WaybackRelease,
} from '@/engine';
import { fetchWaybackLocalChanges, fetchWaybackReleases } from '@/lib/pb-wayback';
import type { BasemapState } from './MapBasemapControl';
import './HistoricalImageryBar.css';

export interface HistoricalImageryState {
  active: Accessor<boolean>;
  sourceMode: Accessor<HistoricalSourceMode>;
  setSourceMode: Setter<HistoricalSourceMode>;
  topoEra: Accessor<UsgsTopoEraId>;
  setTopoEra: Setter<UsgsTopoEraId>;
  loading: Accessor<boolean>;
  error: Accessor<string | null>;
  allReleases: Accessor<WaybackRelease[]>;
  localReleaseNums: Accessor<number[] | null>;
  localOnly: Accessor<boolean>;
  setLocalOnly: Setter<boolean>;
  visibleReleases: Accessor<WaybackRelease[]>;
  selectedReleaseNum: Accessor<number | null>;
  setSelectedReleaseNum: Setter<number | null>;
  selectedRelease: Accessor<WaybackRelease | null>;
  opacity: Accessor<number>;
  setOpacity: Setter<number>;
  viewportDirty: Accessor<boolean>;
  viewportCenter: Accessor<{ lat: number; lng: number } | null>;
  viewportZoom: Accessor<number | null>;
  updateViewport: (lat: number, lng: number, zoom: number) => void;
  toggle: (lat: number, lng: number, zoom: number) => void;
  refreshLocalChanges: (lat: number, lng: number, zoom: number) => Promise<void>;
  step: (direction: 'older' | 'newer') => void;
  close: () => void;
}

export function createHistoricalImageryState(basemap: BasemapState): HistoricalImageryState {
  const [active, setActive] = createSignal(false);
  const [sourceMode, setSourceMode] = createSignal<HistoricalSourceMode>('wayback');
  const [topoEra, setTopoEra] = createSignal<UsgsTopoEraId>('all');
  const [loading, setLoading] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);
  const [allReleases, setAllReleases] = createSignal<WaybackRelease[]>([]);
  const [localReleaseNums, setLocalReleaseNums] = createSignal<number[] | null>(null);
  const [localOnly, setLocalOnly] = createSignal(true);
  const [selectedReleaseNum, setSelectedReleaseNum] = createSignal<number | null>(null);
  const [opacity, setOpacity] = createSignal(1);
  const [viewportDirty, setViewportDirty] = createSignal(false);
  const [viewportCenter, setViewportCenter] = createSignal<{ lat: number; lng: number } | null>(
    null,
  );
  const [viewportZoom, setViewportZoom] = createSignal<number | null>(null);

  let requestSeq = 0;

  const visibleReleases = createMemo(() =>
    filterWaybackReleases(allReleases(), localReleaseNums(), localOnly()),
  );

  const selectedRelease = createMemo(() => {
    const num = selectedReleaseNum();
    const list = visibleReleases();
    if (list.length === 0) return null;
    if (num !== null) {
      const exact = list.find((r) => r.releaseNum === num);
      if (exact) return exact;
    }
    return list[list.length - 1] ?? list[0] ?? null;
  });

  // Automatically close Historical mode when going offline or switching away from Satellite
  createEffect(() => {
    if (!active()) return;
    if (!basemap.isOnline() || basemap.effectiveStyle() !== 'satellite') {
      setActive(false);
      setViewportDirty(false);
    }
  });

  // Keep selectedReleaseNum aligned if filter toggles hide the currently selected item
  createEffect(() => {
    const list = visibleReleases();
    if (list.length === 0) return;
    const current = selectedReleaseNum();
    if (current === null || !list.some((r) => r.releaseNum === current)) {
      setSelectedReleaseNum(list[list.length - 1].releaseNum);
    }
  });

  const refreshLocalChanges = async (lat: number, lng: number, zoom: number) => {
    if (!basemap.isOnline()) return;
    const seq = ++requestSeq;
    setLoading(true);
    setError(null);
    setViewportDirty(false);
    setViewportCenter({ lat, lng });
    setViewportZoom(zoom);

    try {
      const [catalog, localNums] = await Promise.all([
        fetchWaybackReleases(),
        fetchWaybackLocalChanges(lat, lng, zoom).catch(() => [] as number[]),
      ]);
      if (seq !== requestSeq) return;
      setAllReleases(catalog);
      setLocalReleaseNums(localNums.length > 0 ? localNums : null);

      const effectiveList = filterWaybackReleases(
        catalog,
        localNums.length > 0 ? localNums : null,
        localOnly(),
      );
      if (effectiveList.length > 0) {
        const current = selectedReleaseNum();
        if (current === null || !effectiveList.some((r) => r.releaseNum === current)) {
          setSelectedReleaseNum(effectiveList[effectiveList.length - 1].releaseNum);
        }
      }
    } catch (err) {
      if (seq !== requestSeq) return;
      setError(err instanceof Error ? err.message : 'Unable to load historical imagery dates.');
    } finally {
      if (seq === requestSeq) {
        setLoading(false);
      }
    }
  };

  const toggle = (lat: number, lng: number, zoom: number) => {
    if (!basemap.isOnline()) return;
    if (active()) {
      setActive(false);
      setViewportDirty(false);
      return;
    }
    basemap.setStyle('satellite');
    setViewportCenter({ lat, lng });
    setViewportZoom(zoom);
    setActive(true);
    if (sourceMode() === 'wayback' || allReleases().length === 0) {
      void refreshLocalChanges(lat, lng, zoom);
    }
  };

  const step = (direction: 'older' | 'newer') => {
    const next = stepWaybackRelease(
      visibleReleases(),
      selectedRelease()?.releaseNum ?? null,
      direction,
    );
    if (next) {
      setSelectedReleaseNum(next.releaseNum);
    }
  };

  const close = () => {
    setActive(false);
    setViewportDirty(false);
  };

  const updateViewport = (lat: number, lng: number, zoom: number) => {
    if (!active()) return;
    setViewportCenter({ lat, lng });
    setViewportZoom(zoom);
    if (sourceMode() === 'wayback' && !loading()) {
      setViewportDirty(true);
    }
  };

  return {
    active,
    sourceMode,
    setSourceMode,
    topoEra,
    setTopoEra,
    loading,
    error,
    allReleases,
    localReleaseNums,
    localOnly,
    setLocalOnly,
    visibleReleases,
    selectedReleaseNum,
    setSelectedReleaseNum,
    selectedRelease,
    opacity,
    setOpacity,
    viewportDirty,
    viewportCenter,
    viewportZoom,
    updateViewport,
    toggle,
    refreshLocalChanges,
    step,
    close,
  };
}

export interface HistoricalImageryBarProps {
  state: HistoricalImageryState;
  onRefreshHere: () => void;
}

export function HistoricalImageryBar(props: HistoricalImageryBarProps) {
  const canStepOlder = createMemo(
    () =>
      stepWaybackRelease(
        props.state.visibleReleases(),
        props.state.selectedRelease()?.releaseNum ?? null,
        'older',
      ) !== null,
  );
  const canStepNewer = createMemo(
    () =>
      stepWaybackRelease(
        props.state.visibleReleases(),
        props.state.selectedRelease()?.releaseNum ?? null,
        'newer',
      ) !== null,
  );

  const countLabel = createMemo(() => {
    const total = props.state.visibleReleases().length;
    if (props.state.loading()) return 'Finding dates…';
    if (total === 0) return 'No snapshots';
    const isFiltered =
      props.state.localOnly() &&
      props.state.localReleaseNums() !== null &&
      (props.state.localReleaseNums()?.length ?? 0) > 0;
    return isFiltered ? `${total} local dates` : `${total} global dates`;
  });

  const outsideUsHint = createMemo(() => {
    if (props.state.sourceMode() !== 'usgs_topo') return false;
    const c = props.state.viewportCenter();
    if (!c) return false;
    return !isWithinUsCoverage(c.lat, c.lng);
  });

  const overZoomedTopoHint = createMemo(() => {
    if (props.state.sourceMode() !== 'usgs_topo') return false;
    const z = props.state.viewportZoom();
    return z !== null && z > 16;
  });

  return (
    <div class="hs-history-bar" role="region" aria-label="Historical map imagery timeline">
      <div class="hs-history-group">
        <div class="hs-history-mode-toggle" role="group" aria-label="Historical imagery source">
          <button
            type="button"
            class="hs-history-mode-btn"
            classList={{ active: props.state.sourceMode() === 'wayback' }}
            aria-pressed={props.state.sourceMode() === 'wayback'}
            onClick={() => props.state.setSourceMode('wayback')}
            title="Esri World Imagery Wayback (Global satellite, 2014–present)"
          >
            Wayback (2014+)
          </button>
          <button
            type="button"
            class="hs-history-mode-btn"
            classList={{ active: props.state.sourceMode() === 'usgs_topo' }}
            aria-pressed={props.state.sourceMode() === 'usgs_topo'}
            onClick={() => props.state.setSourceMode('usgs_topo')}
            title="USGS Historical Topographic Maps (US vintage quads, 1879–2006)"
          >
            US Topo (1879–2006)
          </button>
        </div>

        <Show
          when={props.state.sourceMode() === 'wayback'}
          fallback={
            <div class="hs-history-group">
              <select
                class="select-input hs-history-select"
                aria-label="USGS historical topographic map era"
                value={props.state.topoEra()}
                onChange={(e) => props.state.setTopoEra(e.currentTarget.value as UsgsTopoEraId)}
              >
                <For each={USGS_TOPO_ERAS}>
                  {(era) => (
                    <option value={era.id} selected={era.id === props.state.topoEra()}>
                      {era.label}
                    </option>
                  )}
                </For>
              </select>

              <Show when={outsideUsHint()}>
                <span
                  class="hs-history-hint hs-history-hint-warn"
                  title="USGS Historical Topographic Maps cover the United States only"
                >
                  US coverage only
                </span>
              </Show>
              <Show when={!outsideUsHint() && overZoomedTopoHint()}>
                <span
                  class="hs-history-hint"
                  title="Native quad detail ends at zoom 16; map is smoothly over-zoomed"
                >
                  Over-zoomed (native ≤ z16)
                </span>
              </Show>
            </div>
          }
        >
          <div class="hs-history-stepper">
            <button
              type="button"
              class="hs-history-icon-btn"
              disabled={props.state.loading() || !canStepOlder()}
              onClick={() => props.state.step('older')}
              title="Older snapshot"
              aria-label="Older historical snapshot"
            >
              <ChevronLeft size={14} aria-hidden="true" />
            </button>

            <select
              class="select-input hs-history-select"
              aria-label="Historical imagery release date"
              disabled={props.state.loading() || props.state.visibleReleases().length === 0}
              value={String(props.state.selectedRelease()?.releaseNum ?? '')}
              onChange={(e) => {
                const num = Number(e.currentTarget.value);
                if (Number.isFinite(num)) {
                  props.state.setSelectedReleaseNum(num);
                }
              }}
            >
              <For each={props.state.visibleReleases()}>
                {(rel) => (
                  <option
                    value={String(rel.releaseNum)}
                    selected={rel.releaseNum === props.state.selectedRelease()?.releaseNum}
                  >
                    {rel.releaseDateLabel || rel.itemTitle}
                  </option>
                )}
              </For>
            </select>

            <button
              type="button"
              class="hs-history-icon-btn"
              disabled={props.state.loading() || !canStepNewer()}
              onClick={() => props.state.step('newer')}
              title="Newer snapshot"
              aria-label="Newer historical snapshot"
            >
              <ChevronRight size={14} aria-hidden="true" />
            </button>
          </div>

          <span class="hs-history-count">{countLabel()}</span>
        </Show>
      </div>

      <div class="hs-history-group">
        <Show when={props.state.sourceMode() === 'wayback'}>
          <label class="hs-history-checkbox">
            <input
              type="checkbox"
              checked={props.state.localOnly()}
              onChange={(e) => props.state.setLocalOnly(e.currentTarget.checked)}
            />
            <span>Local changes only</span>
          </label>

          <Show when={props.state.viewportDirty()}>
            <button
              type="button"
              class="hs-history-refresh-btn"
              disabled={props.state.loading()}
              onClick={() => props.onRefreshHere()}
              title="Find imagery change dates for the current map view"
            >
              <RefreshCw size={12} aria-hidden="true" />
              <span>Refresh dates here</span>
            </button>
          </Show>
        </Show>

        <label
          class="hs-history-opacity"
          title="Slide left for historical imagery (Then), right for today's satellite (Now)"
        >
          <span class="hs-history-opacity-label">
            Then ({Math.round(props.state.opacity() * 100)}%)
          </span>
          <input
            type="range"
            min="0"
            max="100"
            step="5"
            value={Math.round((1 - props.state.opacity()) * 100)}
            onInput={(e) => props.state.setOpacity(1 - Number(e.currentTarget.value) / 100)}
            aria-label="Compare historical (Then) on left to current (Now) on right"
          />
          <span class="hs-history-opacity-label">Now</span>
        </label>

        <button
          type="button"
          class="hs-history-icon-btn"
          onClick={() => props.state.close()}
          title="Exit historical imagery"
          aria-label="Exit historical imagery"
        >
          <X size={14} aria-hidden="true" />
        </button>
      </div>

      <Show when={props.state.sourceMode() === 'wayback' && props.state.error()}>
        {(msg) => <div class="hs-history-error">{msg()}</div>}
      </Show>
    </div>
  );
}
