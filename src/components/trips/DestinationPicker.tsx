import { A } from '@solidjs/router';
import { MapPin, Plus, Search, X } from 'lucide-solid';
import { For, Show, createMemo, createSignal } from 'solid-js';
import { destinationHref, type Destination } from '@/engine';

export interface DestinationPickerProps {
  allDestinations: Destination[];
  selectedIds: string[];
  disabled?: boolean;
  linkDestinations?: boolean;
  onAdd: (destId: string) => void | Promise<void>;
  onRemove: (destId: string) => void | Promise<void>;
  onQuickCreate?: (name: string) => void | Promise<void>;
}

export function DestinationPicker(props: DestinationPickerProps) {
  const [query, setQuery] = createSignal('');
  const [open, setOpen] = createSignal(false);

  const selectedSet = createMemo(() => new Set(props.selectedIds));
  const byId = createMemo(() => new Map(props.allDestinations.map((d) => [d.id, d])));

  const selectedDestinations = createMemo(() =>
    props.selectedIds
      .map((id) => byId().get(id))
      .filter((d): d is Destination => Boolean(d))
      .sort((a, b) => a.name.localeCompare(b.name)),
  );

  const matches = createMemo(() => {
    const q = query().trim().toLowerCase();
    return props.allDestinations
      .filter((d) => !selectedSet().has(d.id))
      .filter((d) => !q || d.name.toLowerCase().includes(q))
      .sort((a, b) => a.name.localeCompare(b.name))
      .slice(0, 10);
  });

  const exactMatchExists = createMemo(() => {
    const q = query().trim().toLowerCase();
    if (!q) return true;
    return props.allDestinations.some((d) => d.name.trim().toLowerCase() === q);
  });

  const handleSelect = async (destId: string) => {
    setQuery('');
    setOpen(false);
    await props.onAdd(destId);
  };

  const handleCreate = async () => {
    const trimmed = query().trim();
    if (!trimmed || !props.onQuickCreate) return;
    setQuery('');
    setOpen(false);
    await props.onQuickCreate(trimmed);
  };

  return (
    <div class="dest-picker">
      <Show
        when={selectedDestinations().length > 0}
        fallback={<p class="card-body">No destinations linked yet.</p>}
      >
        <div class="chip-list">
          <For each={selectedDestinations()}>
            {(dest) => (
              <span class="chip active dest-tag">
                <Show
                  when={props.linkDestinations}
                  fallback={
                    <>
                      <MapPin size={13} aria-hidden="true" />
                      <span>{dest.name}</span>
                    </>
                  }
                >
                  <A
                    href={destinationHref(dest.id)}
                    class="dest-tag-link"
                    title={`Open ${dest.name} in Places`}
                  >
                    <MapPin size={13} aria-hidden="true" />
                    <span>{dest.name}</span>
                  </A>
                </Show>
                <button
                  type="button"
                  class="dest-tag-remove"
                  aria-label={`Remove ${dest.name}`}
                  disabled={props.disabled}
                  onClick={() => void props.onRemove(dest.id)}
                >
                  <X size={13} />
                </button>
              </span>
            )}
          </For>
        </div>
      </Show>

      <div class="dest-search-container">
        <div class="search-wrap" style={{ 'min-height': '38px' }}>
          <Search size={15} aria-hidden="true" />
          <input
            type="text"
            class="search-input"
            placeholder={
              props.onQuickCreate
                ? 'Search destinations to link, or type a new name…'
                : 'Search destinations to link…'
            }
            disabled={props.disabled}
            value={query()}
            onFocus={() => setOpen(true)}
            onBlur={() => setTimeout(() => setOpen(false), 150)}
            onInput={(e) => {
              setQuery(e.currentTarget.value);
              setOpen(true);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                if (matches().length > 0) {
                  void handleSelect(matches()[0].id);
                } else if (props.onQuickCreate && query().trim() && !exactMatchExists()) {
                  void handleCreate();
                }
              } else if (e.key === 'Escape') {
                setOpen(false);
              }
            }}
          />
        </div>

        <Show when={open() && (matches().length > 0 || (props.onQuickCreate && query().trim() && !exactMatchExists()))}>
          <div class="dest-dropdown" role="listbox">
            <For each={matches()}>
              {(dest) => (
                <button
                  type="button"
                  role="option"
                  class="dest-dropdown-item"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    void handleSelect(dest.id);
                  }}
                >
                  <MapPin size={14} class="kind-icon" aria-hidden="true" />
                  <span>{dest.name}</span>
                </button>
              )}
            </For>

            <Show when={props.onQuickCreate && query().trim() && !exactMatchExists()}>
              <button
                type="button"
                class="dest-dropdown-item dest-dropdown-create"
                onMouseDown={(e) => {
                  e.preventDefault();
                  void handleCreate();
                }}
              >
                <Plus size={14} aria-hidden="true" />
                <span>Create &amp; link &ldquo;{query().trim()}&rdquo;</span>
              </button>
            </Show>
          </div>
        </Show>
      </div>
    </div>
  );
}
