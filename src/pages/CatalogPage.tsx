import { RefreshCw } from 'lucide-solid';
import { Match, Show, Switch, createResource, createSignal, onCleanup, onMount } from 'solid-js';
import { dispatchCatalogCommand, type CatalogCommand } from '@/commands';
import { ItemsTab } from '@/components/catalog/ItemsTab';
import { LocationsTab } from '@/components/catalog/LocationsTab';
import { SetupsTab } from '@/components/catalog/SetupsTab';
import { TasksTab } from '@/components/catalog/TasksTab';
import { fetchCatalogData, pbCatalogGateway, subscribeToCatalog } from '@/lib/pb-catalog';
import { guardNavigation } from '@/lib/unsaved-guard';

type CatalogTab = 'items' | 'tasks' | 'locations' | 'setups';

export function CatalogPage() {
  const [activeTab, setActiveTabRaw] = createSignal<CatalogTab>('items');
  const setActiveTab = (next: CatalogTab) => {
    if (next === activeTab()) return;
    guardNavigation(() => setActiveTabRaw(next));
  };
  const [data, { refetch }] = createResource(fetchCatalogData);

  onMount(() => {
    const unsubscribe = subscribeToCatalog(() => void refetch());
    onCleanup(unsubscribe);
  });

  const handleCommand = async (cmd: CatalogCommand) => {
    const current = data();
    if (!current) return;
    await dispatchCatalogCommand(cmd, current.snapshot, pbCatalogGateway);
    await refetch();
  };

  return (
    <section>
      <header class="page-header">
        <div>
          <h1 class="page-title">Catalog</h1>
          <p class="page-subtitle">
            Manage canonical packing items, reusable punch-list tasks, storage locations, and
            travel setups.
          </p>
        </div>
        <button
          type="button"
          class="btn btn-sm"
          disabled={data.loading}
          onClick={() => void refetch()}
        >
          <RefreshCw size={15} />
          Refresh
        </button>
      </header>

      <div class="tabs" role="tablist" aria-label="Catalog sections">
        <button
          type="button"
          role="tab"
          class="tab-btn"
          aria-selected={activeTab() === 'items'}
          classList={{ active: activeTab() === 'items' }}
          onClick={() => setActiveTab('items')}
        >
          Items
          <Show when={data()}>
            {(d) => (
              <span class="tab-count">
                {d().snapshot.items.filter((i) => i.kind === 'pack').length}
              </span>
            )}
          </Show>
        </button>
        <button
          type="button"
          role="tab"
          class="tab-btn"
          aria-selected={activeTab() === 'tasks'}
          classList={{ active: activeTab() === 'tasks' }}
          onClick={() => setActiveTab('tasks')}
        >
          Tasks
          <Show when={data()}>
            {(d) => (
              <span class="tab-count">
                {d().snapshot.items.filter((i) => i.kind === 'task').length}
              </span>
            )}
          </Show>
        </button>
        <button
          type="button"
          role="tab"
          class="tab-btn"
          aria-selected={activeTab() === 'locations'}
          classList={{ active: activeTab() === 'locations' }}
          onClick={() => setActiveTab('locations')}
        >
          Locations
          <Show when={data()}>
            {(d) => <span class="tab-count">{d().snapshot.locations.length}</span>}
          </Show>
        </button>
        <button
          type="button"
          role="tab"
          class="tab-btn"
          aria-selected={activeTab() === 'setups'}
          classList={{ active: activeTab() === 'setups' }}
          onClick={() => setActiveTab('setups')}
        >
          Setups
          <Show when={data()}>
            {(d) => <span class="tab-count">{d().snapshot.setups.length}</span>}
          </Show>
        </button>
      </div>

      <Show when={data.error}>
        <div class="form-error" role="alert">
          Unable to load catalog from PocketBase:{' '}
          {data.error instanceof Error ? data.error.message : String(data.error)}
        </div>
      </Show>

      <Show when={data.loading && !data()}>
        <div class="card empty-state">Loading catalog…</div>
      </Show>

      <Show when={data()}>
        {(loaded) => (
          <Switch>
            <Match when={activeTab() === 'items'}>
              <ItemsTab
                items={loaded().snapshot.items}
                locations={loaded().snapshot.locations}
                setups={loaded().snapshot.setups}
                itemLocations={loaded().snapshot.item_locations}
                users={loaded().users}
                onCommand={handleCommand}
              />
            </Match>
            <Match when={activeTab() === 'tasks'}>
              <TasksTab
                items={loaded().snapshot.items}
                users={loaded().users}
                onCommand={handleCommand}
              />
            </Match>
            <Match when={activeTab() === 'locations'}>
              <LocationsTab
                locations={loaded().snapshot.locations}
                onCommand={handleCommand}
              />
            </Match>
            <Match when={activeTab() === 'setups'}>
              <SetupsTab setups={loaded().snapshot.setups} onCommand={handleCommand} />
            </Match>
          </Switch>
        )}
      </Show>
    </section>
  );
}
