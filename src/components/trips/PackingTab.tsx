import { ChevronDown, ChevronRight, Plus, Search } from 'lucide-solid';
import { For, Match, Show, Switch, createMemo, createSignal } from 'solid-js';
import {
  buildLocationTree,
  computeProgress,
  groupByModule,
  type Item,
  type LocationTreeNode,
  type TripEntry,
} from '@/engine';
import { focusField } from '@/lib/focus';
import type { HouseholdUser } from '@/lib/pb-catalog';
import { TripEntryRow } from './TripEntryRow';

export type PackingViewMode = 'location' | 'module' | 'az';

export interface PackingTabProps {
  entries: TripEntry[];
  catalogItems: Item[];
  usersById: Map<string, HouseholdUser>;
  onToggleDone: (entry: TripEntry) => void;
  onSkip: (entry: TripEntry, reason: string) => void;
  onRestore: (entry: TripEntry) => void;
  onAddLate: (payload: {
    item: string | null;
    name: string;
    qty: number;
    location_path: string[];
  }) => Promise<void>;
  onOpenOrderForm?: () => void;
}

export function PackingTab(props: PackingTabProps) {
  const [viewMode, setViewMode] = createSignal<PackingViewMode>('location');
  const [search, setSearch] = createSignal('');
  const [showDone, setShowDone] = createSignal(true);
  const [showSkipped, setShowSkipped] = createSignal(false);
  const [collapsedKeys, setCollapsedKeys] = createSignal<Set<string>>(new Set());

  const [showAddLate, setShowAddLate] = createSignal(false);
  const [lateCatalogId, setLateCatalogId] = createSignal('');
  const [lateName, setLateName] = createSignal('');
  const [lateQty, setLateQty] = createSignal(1);
  const [lateLocationText, setLateLocationText] = createSignal('');
  const [busy, setBusy] = createSignal(false);

  const packEntries = createMemo(() => props.entries.filter((e) => e.kind === 'pack'));
  const overallProgress = createMemo(() => computeProgress(packEntries()));

  const filteredEntries = createMemo(() => {
    const q = search().trim().toLowerCase();
    return packEntries().filter((e) => {
      if (!showDone() && e.state === 'done') return false;
      if (!showSkipped() && e.state === 'skipped') return false;
      if (!q) return true;
      if (e.name.toLowerCase().includes(q)) return true;
      if (e.location_path.some((seg) => seg.toLowerCase().includes(q))) return true;
      if (e.sources.some((s) => s.toLowerCase().includes(q))) return true;
      return false;
    });
  });

  const locationTree = createMemo(() => buildLocationTree(filteredEntries()));
  const moduleGroups = createMemo(() => groupByModule(filteredEntries()));
  const azEntries = createMemo(() =>
    [...filteredEntries()].sort((a, b) => a.name.localeCompare(b.name)),
  );

  const toggleCollapse = (key: string) => {
    setCollapsedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const handleCatalogPick = (itemId: string) => {
    setLateCatalogId(itemId);
    const found = props.catalogItems.find((i) => i.id === itemId);
    if (found) {
      setLateName(found.name);
    }
  };

  const handleAddLateSubmit = async (e: SubmitEvent) => {
    e.preventDefault();
    const trimmed = lateName().trim();
    if (!trimmed) return;
    setBusy(true);
    try {
      const path = lateLocationText()
        .split('>')
        .map((s) => s.trim())
        .filter(Boolean);
      await props.onAddLate({
        item: lateCatalogId() || null,
        name: trimmed,
        qty: Math.max(1, lateQty()),
        location_path: path,
      });
      setLateCatalogId('');
      setLateName('');
      setLateQty(1);
      setLateLocationText('');
      setShowAddLate(false);
    } finally {
      setBusy(false);
    }
  };

  const renderTreeNode = (node: LocationTreeNode) => {
    const isCollapsed = () => collapsedKeys().has(node.key);
    return (
      <div class="tree-group" style={{ 'margin-left': `${node.depth * 14}px` }}>
        <button
          type="button"
          class="group-header"
          onClick={() => toggleCollapse(node.key)}
          aria-expanded={!isCollapsed()}
        >
          <span class="group-header-left">
            <Show when={isCollapsed()} fallback={<ChevronDown size={16} />}>
              <ChevronRight size={16} />
            </Show>
            <span>{node.name}</span>
          </span>
          <span class="pill">
            {node.progress.done} / {node.progress.total} packed
          </span>
        </button>

        <Show when={!isCollapsed()}>
          <Show when={node.entries.length > 0}>
            <div class="list-stack" style={{ 'margin-bottom': '8px' }}>
              <For each={node.entries}>
                {(entry) => (
                  <TripEntryRow
                    entry={entry}
                    usersById={props.usersById}
                    showSources
                    onToggleDone={props.onToggleDone}
                    onSkip={props.onSkip}
                    onRestore={props.onRestore}
                  />
                )}
              </For>
            </div>
          </Show>
          <For each={node.children}>{(child) => renderTreeNode(child)}</For>
        </Show>
      </div>
    );
  };

  return (
    <div class="tab-panel">
      <div class="toolbar">
        <div class="filter-group" role="group" aria-label="Packing view mode">
          <button
            type="button"
            class="chip"
            classList={{ active: viewMode() === 'location' }}
            onClick={() => setViewMode('location')}
          >
            By Location
          </button>
          <button
            type="button"
            class="chip"
            classList={{ active: viewMode() === 'module' }}
            onClick={() => setViewMode('module')}
          >
            By Module
          </button>
          <button
            type="button"
            class="chip"
            classList={{ active: viewMode() === 'az' }}
            onClick={() => setViewMode('az')}
          >
            A–Z
          </button>
        </div>

        <span class="pill pill-warm">
          {overallProgress().done} / {overallProgress().total} packed
          {overallProgress().skipped > 0 ? ` · ${overallProgress().skipped} skipped` : ''}
        </span>

        <button
          type="button"
          class="btn btn-primary btn-sm"
          onClick={() => setShowAddLate((v) => !v)}
        >
          <Plus size={15} />
          Add Late Item
        </button>
      </div>

      <div class="toolbar">
        <div class="search-wrap">
          <Search size={15} aria-hidden="true" />
          <input
            type="search"
            class="search-input"
            placeholder="Filter packing items by name, location, or module…"
            value={search()}
            onInput={(e) => setSearch(e.currentTarget.value)}
          />
        </div>

        <div class="filter-group">
          <button
            type="button"
            class="chip"
            classList={{ active: showDone() }}
            onClick={() => setShowDone((v) => !v)}
          >
            Show Packed
          </button>
          <button
            type="button"
            class="chip"
            classList={{ active: showSkipped() }}
            onClick={() => setShowSkipped((v) => !v)}
          >
            Show Skipped ({overallProgress().skipped})
          </button>
        </div>
      </div>

      <Show when={showAddLate()}>
        <form class="card editor-card" onSubmit={handleAddLateSubmit}>
          <h3 class="card-title">Add Late Packing Item</h3>
          <div class="editor-grid">
            <div class="field">
              <label for="late-catalog">From Catalog (optional)</label>
              <select
                id="late-catalog"
                class="select-input"
                value={lateCatalogId()}
                onChange={(e) => handleCatalogPick(e.currentTarget.value)}
              >
                <option value="">Freeform / ad-hoc item</option>
                <For each={props.catalogItems.filter((i) => i.kind === 'pack')}>
                  {(i) => <option value={i.id}>{i.name}</option>}
                </For>
              </select>
            </div>
            <div class="field">
              <label for="late-name">Item Name</label>
              <input
                ref={(el) => focusField(el)}
                id="late-name"
                type="text"
                required
                placeholder="e.g. Extra Bug Spray"
                value={lateName()}
                onInput={(e) => setLateName(e.currentTarget.value)}
              />
            </div>
            <div class="field">
              <label for="late-qty">Qty</label>
              <input
                id="late-qty"
                type="number"
                min={1}
                value={lateQty()}
                onInput={(e) => setLateQty(Math.max(1, Number(e.currentTarget.value) || 1))}
              />
            </div>
            <div class="field">
              <label for="late-loc">Location Path (optional, &gt; separated)</label>
              <input
                id="late-loc"
                type="text"
                placeholder="e.g. Truck > Back Seat"
                value={lateLocationText()}
                onInput={(e) => setLateLocationText(e.currentTarget.value)}
              />
            </div>
          </div>
          <div class="editor-actions">
            <button type="button" class="btn btn-sm" onClick={() => setShowAddLate(false)}>
              Cancel
            </button>
            <button type="submit" class="btn btn-primary btn-sm" disabled={busy()}>
              {busy() ? 'Adding…' : 'Add to Trip'}
            </button>
          </div>
        </form>
      </Show>

      <Show
        when={filteredEntries().length > 0}
        fallback={
          <div class="card empty-state">
            <Show
              when={packEntries().length === 0}
              fallback="No packing items match your current search/filter."
            >
              <div>
                <p style={{ margin: '0 0 12px' }}>
                  No packing items on this trip yet. Fill out the Order Form to generate a list, or
                  add items manually.
                </p>
                <Show when={props.onOpenOrderForm}>
                  <button
                    type="button"
                    class="btn btn-primary btn-sm"
                    onClick={props.onOpenOrderForm}
                  >
                    Open Order Form &amp; Generate
                  </button>
                </Show>
              </div>
            </Show>
          </div>
        }
      >
        <Switch>
          <Match when={viewMode() === 'location'}>
            <div class="tree-stack">
              <For each={locationTree()}>{(node) => renderTreeNode(node)}</For>
            </div>
          </Match>

          <Match when={viewMode() === 'module'}>
            <div class="tree-stack">
              <For each={moduleGroups()}>
                {(group) => (
                  <div class="tree-group">
                    <div class="group-header static-header">
                      <span>{group.name}</span>
                      <span class="pill">
                        {group.progress.done} / {group.progress.total} packed
                      </span>
                    </div>
                    <div class="list-stack">
                      <For each={group.entries}>
                        {(entry) => (
                          <TripEntryRow
                            entry={entry}
                            usersById={props.usersById}
                            showLocationBreadcrumb
                            onToggleDone={props.onToggleDone}
                            onSkip={props.onSkip}
                            onRestore={props.onRestore}
                          />
                        )}
                      </For>
                    </div>
                  </div>
                )}
              </For>
            </div>
          </Match>

          <Match when={viewMode() === 'az'}>
            <div class="list-stack">
              <For each={azEntries()}>
                {(entry) => (
                  <TripEntryRow
                    entry={entry}
                    usersById={props.usersById}
                    showLocationBreadcrumb
                    showSources
                    onToggleDone={props.onToggleDone}
                    onSkip={props.onSkip}
                    onRestore={props.onRestore}
                  />
                )}
              </For>
            </div>
          </Match>
        </Switch>
      </Show>
    </div>
  );
}
