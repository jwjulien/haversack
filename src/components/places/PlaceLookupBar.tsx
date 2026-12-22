import { Globe, Loader2, MapPin, Search, X } from 'lucide-solid';
import { For, Show, createMemo, createSignal, onCleanup } from 'solid-js';
import {
  discoveredPlaceToDraft,
  type Destination,
  type DiscoveredPlace,
  type DiscoveredPlaceDraft,
} from '@/engine';
import { fetchDiscoverSearch } from '@/lib/pb-discovery';

export interface PlaceLookupBarProps {
  existingDestinations: Destination[];
  /** Optional geographic bias (e.g. active trip base coordinates). */
  biasCoords?: { latitude: number; longitude: number } | null;
  placeholder?: string;
  /** Called when the user selects an online result to pre-fill the form below. */
  onPrefill: (draft: DiscoveredPlaceDraft) => void;
  /** Optional callback when the user clicks an already-saved Place match. */
  onSelectExisting?: (destination: Destination) => void;
}

/**
 * Supplemental keyless online lookup bar placed at the top of an Add Place form.
 * Never blocks or hides manual entry—clicking a result pre-fills the form fields below.
 */
export function PlaceLookupBar(props: PlaceLookupBarProps) {
  const [query, setQuery] = createSignal('');
  const [results, setResults] = createSignal<DiscoveredPlace[]>([]);
  const [loading, setLoading] = createSignal(false);
  const [warning, setWarning] = createSignal<string | null>(null);
  const [open, setOpen] = createSignal(false);
  const [prefilledLabel, setPrefilledLabel] = createSignal<string | null>(null);

  const isOnline = () => (typeof navigator === 'undefined' ? true : navigator.onLine);

  let timer: ReturnType<typeof setTimeout> | undefined;
  let seq = 0;

  onCleanup(() => {
    if (timer) clearTimeout(timer);
  });

  const existingMatches = createMemo(() => {
    const q = query().trim().toLowerCase();
    if (q.length < 2) return [];
    return props.existingDestinations
      .filter((d) => d.name.toLowerCase().includes(q))
      .slice(0, 3);
  });

  const handleInput = (value: string) => {
    setQuery(value);
    setPrefilledLabel(null);
    setWarning(null);
    if (timer) clearTimeout(timer);

    const trimmed = value.trim();
    if (trimmed.length < 2) {
      setResults([]);
      setOpen(false);
      setLoading(false);
      return;
    }

    setOpen(true);
    if (!isOnline()) {
      setResults([]);
      setWarning('Offline — fill in the fields below manually.');
      return;
    }

    const mySeq = ++seq;
    setLoading(true);
    timer = setTimeout(() => {
      void fetchDiscoverSearch({
        query: trimmed,
        lat: props.biasCoords?.latitude ?? null,
        lng: props.biasCoords?.longitude ?? null,
      })
        .then((res) => {
          if (mySeq !== seq) return;
          setResults(res.items);
          setWarning(res.warning ?? null);
        })
        .catch(() => {
          if (mySeq !== seq) return;
          setResults([]);
          setWarning('Online lookup unavailable — you can still enter details manually below.');
        })
        .finally(() => {
          if (mySeq === seq) setLoading(false);
        });
    }, 380);
  };

  const handlePickOnline = (place: DiscoveredPlace) => {
    const draft = discoveredPlaceToDraft(place);
    props.onPrefill(draft);
    setPrefilledLabel(place.name);
    setOpen(false);
  };

  const clear = () => {
    setQuery('');
    setResults([]);
    setWarning(null);
    setPrefilledLabel(null);
    setOpen(false);
  };

  return (
    <div class="place-lookup-box">
      <div class="place-lookup-header">
        <span class="place-lookup-label">
          <Globe size={13} aria-hidden="true" />
          Optional: Look up online to pre-fill fields
        </span>
        <Show when={prefilledLabel()}>
          {(name) => (
            <span class="pill pill-accent" style={{ 'font-size': '0.74rem' }}>
              Pre-filled from {name()}
            </span>
          )}
        </Show>
      </div>

      <div class="place-lookup-input-wrap">
        <Search size={14} class="place-lookup-icon" aria-hidden="true" />
        <input
          type="text"
          class="text-input place-lookup-input"
          placeholder={
            props.placeholder ??
            'Search a landmark, park, restaurant, or town (or skip and type below)…'
          }
          value={query()}
          onInput={(e) => handleInput(e.currentTarget.value)}
          onFocus={() => {
            if (query().trim().length >= 2) setOpen(true);
          }}
        />
        <Show when={loading()}>
          <Loader2 size={14} class="spin place-lookup-spinner" aria-hidden="true" />
        </Show>
        <Show when={query().length > 0 && !loading()}>
          <button
            type="button"
            class="icon-btn place-lookup-clear"
            title="Clear lookup"
            aria-label="Clear lookup"
            onClick={clear}
          >
            <X size={13} />
          </button>
        </Show>
      </div>

      <Show when={open() && (existingMatches().length > 0 || results().length > 0 || warning() || loading())}>
        <div class="place-lookup-dropdown">
          <Show when={existingMatches().length > 0}>
            <div class="place-lookup-section-label">Already in Your Places</div>
            <For each={existingMatches()}>
              {(d) => (
                <div class="place-lookup-row is-existing">
                  <div class="place-lookup-row-main">
                    <strong>{d.name}</strong>
                    <span class="pill">{d.category}</span>
                  </div>
                  <Show when={props.onSelectExisting}>
                    <button
                      type="button"
                      class="btn btn-sm"
                      onClick={() => {
                        setOpen(false);
                        props.onSelectExisting?.(d);
                      }}
                    >
                      Use Existing
                    </button>
                  </Show>
                </div>
              )}
            </For>
          </Show>

          <Show when={results().length > 0}>
            <div class="place-lookup-section-label">Online Matches (click to pre-fill)</div>
            <For each={results()}>
              {(item) => (
                <button
                  type="button"
                  class="place-lookup-row"
                  onClick={() => handlePickOnline(item)}
                >
                  <div class="place-lookup-row-main">
                    <MapPin size={13} aria-hidden="true" />
                    <div>
                      <div class="place-lookup-row-title">
                        <strong>{item.name}</strong>
                        <span class="pill">{item.category}</span>
                      </div>
                      <Show when={item.address}>
                        <div class="place-lookup-row-sub">{item.address}</div>
                      </Show>
                    </div>
                  </div>
                </button>
              )}
            </For>
          </Show>

          <Show when={!loading() && results().length === 0 && !warning() && query().trim().length >= 2}>
            <div class="place-lookup-empty">
              No online matches found — continue entering details manually below.
            </div>
          </Show>

          <Show when={warning()}>
            {(msg) => <div class="place-lookup-empty">{msg()}</div>}
          </Show>
        </div>
      </Show>
    </div>
  );
}
