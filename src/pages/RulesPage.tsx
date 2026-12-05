import { RefreshCw } from 'lucide-solid';
import { Match, Show, Switch, createResource, createSignal, onCleanup, onMount } from 'solid-js';
import { dispatchCatalogCommand, type CatalogCommand } from '@/commands';
import { QuestionsTab } from '@/components/rules/QuestionsTab';
import { RulesTab } from '@/components/rules/RulesTab';
import { SimulatorTab } from '@/components/rules/SimulatorTab';
import { fetchCatalogData, pbCatalogGateway, subscribeToCatalog } from '@/lib/pb-catalog';

type RulesViewTab = 'rules' | 'questions' | 'simulator';

export function RulesPage() {
  const [activeTab, setActiveTab] = createSignal<RulesViewTab>('rules');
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
          <h1 class="page-title">Order Form &amp; Rules</h1>
          <p class="page-subtitle">
            Author dynamic trip questions, build rules visually, and simulate list generation before
            creating a trip.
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

      <div class="tabs" role="tablist" aria-label="Rules and order form sections">
        <button
          type="button"
          role="tab"
          class="tab-btn"
          aria-selected={activeTab() === 'rules'}
          classList={{ active: activeTab() === 'rules' }}
          onClick={() => setActiveTab('rules')}
        >
          Rules
          <Show when={data()}>
            {(d) => <span class="tab-count">{d().snapshot.rules.length}</span>}
          </Show>
        </button>
        <button
          type="button"
          role="tab"
          class="tab-btn"
          aria-selected={activeTab() === 'questions'}
          classList={{ active: activeTab() === 'questions' }}
          onClick={() => setActiveTab('questions')}
        >
          Order Form Questions
          <Show when={data()}>
            {(d) => <span class="tab-count">{d().snapshot.questions.length}</span>}
          </Show>
        </button>
        <button
          type="button"
          role="tab"
          class="tab-btn"
          aria-selected={activeTab() === 'simulator'}
          classList={{ active: activeTab() === 'simulator' }}
          onClick={() => setActiveTab('simulator')}
        >
          Simulator
        </button>
      </div>

      <Show when={data.error}>
        <div class="form-error" role="alert">
          Unable to load rules and questions:{' '}
          {data.error instanceof Error ? data.error.message : String(data.error)}
        </div>
      </Show>

      <Show when={data.loading && !data()}>
        <div class="card empty-state">Loading order form &amp; rules…</div>
      </Show>

      <Show when={data()}>
        {(loaded) => (
          <Switch>
            <Match when={activeTab() === 'rules'}>
              <RulesTab
                rules={loaded().snapshot.rules}
                questions={loaded().snapshot.questions}
                modules={loaded().snapshot.modules}
                items={loaded().snapshot.items}
                setups={loaded().snapshot.setups}
                onCommand={handleCommand}
              />
            </Match>
            <Match when={activeTab() === 'questions'}>
              <QuestionsTab
                questions={loaded().snapshot.questions}
                onCommand={handleCommand}
              />
            </Match>
            <Match when={activeTab() === 'simulator'}>
              <SimulatorTab catalog={loaded().snapshot} />
            </Match>
          </Switch>
        )}
      </Show>
    </section>
  );
}
