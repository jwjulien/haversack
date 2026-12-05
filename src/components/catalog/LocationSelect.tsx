import { For, createMemo } from 'solid-js';
import type { Item, Location, LocationRef } from '@/engine';

export interface LocationSelectProps {
  id?: string;
  value: LocationRef | null;
  locations: Location[];
  items: Item[];
  excludeItemId?: string;
  placeholder?: string;
  onChange: (next: LocationRef | null) => void;
}

export function formatLocationPath(locationId: string, byId: Map<string, Location>): string {
  const parts: string[] = [];
  const seen = new Set<string>();
  let cur: string | null = locationId;
  while (cur && !seen.has(cur)) {
    seen.add(cur);
    const loc = byId.get(cur);
    if (!loc) break;
    parts.push(loc.name);
    cur = loc.parent;
  }
  return parts.reverse().join(' › ');
}

function encodeRef(ref: LocationRef | null): string {
  return ref ? `${ref.kind}:${ref.id}` : '';
}

function decodeRef(raw: string): LocationRef | null {
  if (!raw) return null;
  const idx = raw.indexOf(':');
  if (idx <= 0) return null;
  const kind = raw.slice(0, idx);
  const id = raw.slice(idx + 1);
  if ((kind === 'location' || kind === 'item') && id) {
    return { kind, id };
  }
  return null;
}

export function LocationSelect(props: LocationSelectProps) {
  const locationOptions = createMemo(() => {
    const byId = new Map(props.locations.map((l) => [l.id, l]));
    return props.locations
      .map((loc) => ({
        id: loc.id,
        label: formatLocationPath(loc.id, byId),
      }))
      .sort((a, b) => a.label.localeCompare(b.label));
  });

  const containerOptions = createMemo(() =>
    props.items
      .filter((i) => i.kind === 'pack' && i.is_container && i.id !== props.excludeItemId)
      .sort((a, b) => a.name.localeCompare(b.name)),
  );

  return (
    <select
      id={props.id}
      class="select-input"
      value={encodeRef(props.value)}
      onChange={(e) => props.onChange(decodeRef(e.currentTarget.value))}
    >
      <option value="">{props.placeholder ?? 'None (Unassigned)'}</option>
      {locationOptions().length > 0 && (
        <optgroup label="Locations">
          <For each={locationOptions()}>
            {(loc) => <option value={`location:${loc.id}`}>{loc.label}</option>}
          </For>
        </optgroup>
      )}
      {containerOptions().length > 0 && (
        <optgroup label="Containers">
          <For each={containerOptions()}>
            {(c) => <option value={`item:${c.id}`}>{c.name} (Container)</option>}
          </For>
        </optgroup>
      )}
    </select>
  );
}
