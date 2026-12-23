import { createMemo, createSignal, Show, type Accessor, type Setter } from 'solid-js';
import { History, Tag, WifiOff } from 'lucide-solid';
import { createOnlineStatus } from '@/lib/network';
import { resolveEffectiveTileStyle, type MapTileStyle } from './leaflet-helpers';
import './MapBasemapControl.css';

export interface BasemapState {
  style: Accessor<MapTileStyle>;
  setStyle: Setter<MapTileStyle>;
  showLabels: Accessor<boolean>;
  setShowLabels: Setter<boolean>;
  isOnline: Accessor<boolean>;
  effectiveStyle: Accessor<MapTileStyle>;
}

export function createBasemapState(initialStyle: MapTileStyle = 'themed'): BasemapState {
  const [style, setStyle] = createSignal<MapTileStyle>(initialStyle);
  const [showLabels, setShowLabels] = createSignal<boolean>(true);
  const isOnline = createOnlineStatus();
  const effectiveStyle = createMemo(() => resolveEffectiveTileStyle(style(), isOnline()));

  return {
    style,
    setStyle,
    showLabels,
    setShowLabels,
    isOnline,
    effectiveStyle,
  };
}

export interface MapBasemapControlProps {
  style: MapTileStyle;
  effectiveStyle: MapTileStyle;
  onChangeStyle: (style: MapTileStyle) => void;
  showLabels: boolean;
  onToggleLabels: (next: boolean) => void;
  isOnline: boolean;
  compact?: boolean;
  showHistoryToggle?: boolean;
  historyActive?: boolean;
  onToggleHistory?: () => void;
}

export function MapBasemapControl(props: MapBasemapControlProps) {
  return (
    <div
      class="hs-basemap-control"
      classList={{ 'is-compact': Boolean(props.compact) }}
      role="group"
      aria-label="Map basemap style"
    >
      <div class="hs-basemap-segmented">
        <button
          type="button"
          class="hs-basemap-btn"
          classList={{ active: props.effectiveStyle === 'themed' }}
          aria-pressed={props.effectiveStyle === 'themed'}
          onClick={() => props.onChangeStyle('themed')}
          title="Theme-matched OpenStreetMap"
        >
          Themed
        </button>
        <button
          type="button"
          class="hs-basemap-btn"
          classList={{ active: props.effectiveStyle === 'osm' }}
          aria-pressed={props.effectiveStyle === 'osm'}
          onClick={() => props.onChangeStyle('osm')}
          title="Standard OpenStreetMap street and trail map"
        >
          Map
        </button>
        <button
          type="button"
          class="hs-basemap-btn"
          classList={{
            active: props.effectiveStyle === 'satellite',
            'is-offline': !props.isOnline,
          }}
          aria-pressed={props.effectiveStyle === 'satellite'}
          disabled={!props.isOnline}
          onClick={() => props.onChangeStyle('satellite')}
          title={
            props.isOnline
              ? 'Satellite imagery (Esri World Imagery, online-only)'
              : 'Satellite imagery is online-only'
          }
        >
          <Show when={!props.isOnline}>
            <WifiOff size={11} aria-hidden="true" />
          </Show>
          <span>Satellite</span>
        </button>
      </div>

      <Show when={props.effectiveStyle === 'satellite' && props.isOnline}>
        <button
          type="button"
          class="hs-basemap-labels-btn"
          classList={{ active: props.showLabels }}
          aria-pressed={props.showLabels}
          onClick={() => props.onToggleLabels(!props.showLabels)}
          title={
            props.showLabels
              ? 'Hide place and boundary labels overlay'
              : 'Show place and boundary labels overlay (Hybrid)'
          }
        >
          <Tag size={11} aria-hidden="true" />
          <span>Labels</span>
        </button>
      </Show>

      <Show when={props.showHistoryToggle}>
        <button
          type="button"
          class="hs-basemap-labels-btn"
          classList={{
            active: Boolean(props.historyActive && props.isOnline),
            'is-offline': !props.isOnline,
          }}
          aria-pressed={Boolean(props.historyActive && props.isOnline)}
          disabled={!props.isOnline}
          onClick={() => props.onToggleHistory?.()}
          title={
            props.isOnline
              ? 'Compare historical satellite imagery (Esri Wayback 2014–present)'
              : 'Historical imagery is online-only'
          }
        >
          <History size={12} aria-hidden="true" />
          <span>History</span>
        </button>
      </Show>
    </div>
  );
}
