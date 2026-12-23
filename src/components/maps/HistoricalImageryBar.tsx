import {
  createEffect,
  createMemo,
  createSignal,
  For,
  Show,
  type Accessor,
  type Setter,
} from 'solid-js';
import { ChevronLeft, ChevronRight, History, RefreshCw, X } from 'lucide-solid';
import {
  filterWaybackReleases,
  stepWaybackRelease,
  type WaybackRelease,
} from '@/engine';
import { fetchWaybackLocalChanges, fetchWaybackReleases } from '@/lib/pb-wayback';
import type { BasemapState } from './MapBasemapControl';
import './HistoricalImageryBar.css';

export interface HistoricalImageryState {
  active: Accessor<boolean>;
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
  markViewportDirty: () => void;
  toggle: (lat: number, lng: number, zoom: number) => void;
  refreshLocalChanges: (lat: number, lng: number, zoom: number) => Promise<void>;
  step: (direction: 'older' | 'newer') => void;
  close: () => void;
}

export function createHistoricalImageryState(basemap: BasemapState): HistoricalImageryState {
  const [active, setActive] = createSignal(false);
  const [loading, setLoading] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);
  const [allReleases, setAllReleases] = createSignal<WaybackRelease[]>([]);
  const [localReleaseNums, setLocalReleaseNums] = createSignal<number[] | null>(null);
  const [localOnly, setLocalOnly] = createSignal(true);
  const [selectedReleaseNum, setSelectedReleaseNum] = createSignal<number | null>(null);
  const [opacity, setOpacity] = createSignal(1);
  const [viewportDirty, setViewportDirty] = createSignal(false);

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
        // Default to the oldest available snapshot so users immediately see historical change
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
    setActive(true);
    void refreshLocalChanges(lat, lng, zoom);
  };

  const step = (direction: 'older' | 'newer') => {
    const next = stepWaybackRelease(visibleReleases(), selectedRelease()?.releaseNum ?? null, direction);
    if (next) {
      setSelectedReleaseNum(next.releaseNum);
    }
  };

  const close = () => {
    setActive(false);
    setViewportDirty(false);
  };

  const markViewportDirty = () => {
    if (active() && !loading()) {
      setViewportDirty(true);
    }
  };

  return {
    active,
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
    markViewportDirty,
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

  return (
    <div class="hs-history-bar" role="region" aria-label="Historical satellite imagery timeline">
      <div class="hs-history-group">
        <span class="hs-history-title">
          <History size={13} aria-hidden="true" />
          <span>Wayback</span>
        </span>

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
      </div>

      <div class="hs-history-group">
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

      <Show when={props.state.error()}>
        {(msg) => <div class="hs-history-error">{msg()}</div>}
      </Show>
    </div>
  );
}
