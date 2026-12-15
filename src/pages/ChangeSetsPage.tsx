import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  GitPullRequest,
} from 'lucide-solid';
import {
  For,
  Show,
  createMemo,
  createResource,
  createSignal,
  onCleanup,
  onMount,
} from 'solid-js';
import {
  describeChangeSetSource,
  describeCommandType,
  type ChangeSetStatus,
} from '@/commands';
import { ChangeSetReviewCard } from '@/components/changes/ChangeSetReviewCard';
import { TimeAgoBadge } from '@/components/TimeAgoBadge';
import type { GenerationCatalog } from '@/engine';
import { createOnlineStatus } from '@/lib/network';
import { activeHouseholdId } from '@/lib/pb-households';
import {
  fetchCatalogData,
  subscribeToCatalog,
  type HouseholdUser,
} from '@/lib/pb-catalog';
import {
  listChangeSets,
  subscribeChangeSets,
  type ChangeSetRecord,
} from '@/lib/pb-change-sets';

type FilterTab = ChangeSetStatus | 'all';

interface ChangeSetsWorkspace {
  changeSets: ChangeSetRecord[];
  catalog: GenerationCatalog;
  users: HouseholdUser[];
}

async function fetchWorkspace(): Promise<ChangeSetsWorkspace> {
  const [changeSets, catalogData] = await Promise.all([
    listChangeSets(),
    fetchCatalogData(),
  ]);
  return {
    changeSets,
    catalog: catalogData.snapshot,
    users: catalogData.users,
  };
}

export function ChangeSetsPage() {
  const isOnline = createOnlineStatus();
  const [workspace, { refetch }] = createResource(activeHouseholdId, () => fetchWorkspace());
  const [filter, setFilter] = createSignal<FilterTab>('proposed');
  const [expandedHistory, setExpandedHistory] = createSignal<Set<string>>(new Set());
  const [statusMessage, setStatusMessage] = createSignal<string | null>(null);
  const [errorMessage, setErrorMessage] = createSignal<string | null>(null);

  onMount(() => {
    const unsubChanges = subscribeChangeSets(() => void refetch());
    const unsubCatalog = subscribeToCatalog(() => void refetch());
    onCleanup(() => {
      unsubChanges();
      unsubCatalog();
    });
  });

  const usersById = createMemo(() => {
    const map = new Map<string, HouseholdUser>();
    for (const u of workspace()?.users ?? []) {
      map.set(u.id, u);
    }
    return map;
  });

  const userName = (id: string | null | undefined): string => {
    if (!id) return 'Unknown';
    const u = usersById().get(id);
    return u ? u.name || u.email : id;
  };

  const counts = createMemo(() => {
    const all = workspace()?.changeSets ?? [];
    return {
      proposed: all.filter((c) => c.status === 'proposed').length,
      applied: all.filter((c) => c.status === 'applied').length,
      discarded: all.filter((c) => c.status === 'discarded').length,
      all: all.length,
    };
  });

  const visibleChangeSets = createMemo(() => {
    const all = workspace()?.changeSets ?? [];
    const tab = filter();
    if (tab === 'all') return all;
    return all.filter((c) => c.status === tab);
  });

  const toggleHistorySet = (id: string) => {
    setExpandedHistory((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <div class="page">
      <header class="page-header">
        <div>
          <h1 class="page-title">Change Sets</h1>
          <p class="page-subtitle">
            Review, edit, validate, and approve proposed changes from Travel Document Intake,
            Post-Trip Review, the AI Planning Assistant, or MCP tools before they modify your data.
          </p>
        </div>
      </header>

      <Show when={statusMessage()}>
        <div class="info-banner" role="status">
          <CheckCircle2 size={16} aria-hidden="true" />
          <span>{statusMessage()}</span>
        </div>
      </Show>

      <Show when={errorMessage()}>
        <div class="error-banner" role="alert">
          <AlertTriangle size={16} aria-hidden="true" />
          <span>{errorMessage()}</span>
        </div>
      </Show>

      <div class="subtab-bar" role="tablist" aria-label="Change set status filter">
        {(
          [
            ['proposed', `Pending (${counts().proposed})`],
            ['applied', `Applied (${counts().applied})`],
            ['discarded', `Discarded (${counts().discarded})`],
            ['all', `All (${counts().all})`],
          ] as Array<[FilterTab, string]>
        ).map(([tabKey, label]) => (
          <button
            type="button"
            role="tab"
            class="subtab-btn"
            classList={{ active: filter() === tabKey }}
            aria-selected={filter() === tabKey}
            onClick={() => setFilter(tabKey)}
          >
            {label}
          </button>
        ))}
      </div>

      <Show when={workspace.loading && !workspace()}>
        <div class="card">
          <p class="card-body">Loading change sets…</p>
        </div>
      </Show>

      <Show when={!workspace.loading && visibleChangeSets().length === 0}>
        <div class="card empty-state">
          <GitPullRequest size={28} aria-hidden="true" />
          <h2 class="card-title">
            {filter() === 'proposed'
              ? 'No pending change sets'
              : `No ${filter() === 'all' ? '' : `${filter()} `}change sets`}
          </h2>
          <p class="card-body">
            {filter() === 'proposed'
              ? 'When Travel Document Intake, Post-Trip Review, the AI Planning Assistant, or an MCP client proposes updates, they will appear here for your approval.'
              : 'No change sets match this filter yet.'}
          </p>
        </div>
      </Show>

      <Show when={workspace()}>
        {(loaded) => (
          <div class="list-stack">
            <For each={visibleChangeSets()}>
              {(cs) => {
                const isProposed = () => cs.status === 'proposed';
                const historyOpen = () => expandedHistory().has(cs.id);

                return (
                  <Show
                    when={isProposed()}
                    fallback={
                      <article class="card changeset-card">
                        <div class="changeset-header">
                          <div class="changeset-title-block">
                            <div class="changeset-title-row">
                              <h2 class="card-title">{cs.title}</h2>
                              <span class={`pill changeset-status-${cs.status}`}>{cs.status}</span>
                              <span class="pill">{describeChangeSetSource(cs.source)}</span>
                            </div>
                            <div class="changeset-meta">
                              <span>
                                Proposed by {userName(cs.created_by)}
                                <Show when={cs.created}>
                                  {' '}
                                  <TimeAgoBadge date={cs.created} />
                                </Show>
                              </span>
                              <Show when={cs.applied_by}>
                                <span>
                                  · {cs.status === 'applied' ? 'Applied' : 'Discarded'} by{' '}
                                  {userName(cs.applied_by)}
                                  <Show when={cs.updated}>
                                    {' '}
                                    <TimeAgoBadge date={cs.updated} />
                                  </Show>
                                </span>
                              </Show>
                            </div>
                          </div>
                        </div>

                        <div class="changeset-history-toggle">
                          <button
                            type="button"
                            class="btn btn-sm"
                            onClick={() => toggleHistorySet(cs.id)}
                          >
                            <Show when={historyOpen()} fallback={<ChevronRight size={14} />}>
                              <ChevronDown size={14} />
                            </Show>
                            <span>
                              {cs.commands.length} command{cs.commands.length === 1 ? '' : 's'}
                            </span>
                          </button>
                        </div>

                        <Show when={historyOpen()}>
                          <div class="changeset-commands">
                            <For each={cs.commands}>
                              {(cmd) => (
                                <div class="changeset-command-row">
                                  <div class="changeset-command-main">
                                    <span class="changeset-command-summary">{cmd.summary}</span>
                                    <span class="pill">{describeCommandType(cmd.type)}</span>
                                  </div>
                                </div>
                              )}
                            </For>
                          </div>
                        </Show>
                      </article>
                    }
                  >
                    <ChangeSetReviewCard
                      changeSet={cs}
                      catalog={loaded().catalog}
                      isOnline={isOnline()}
                      userName={userName}
                      onApplied={async (appliedCount, title) => {
                        setErrorMessage(null);
                        setStatusMessage(
                          `Applied "${title}" (${appliedCount} command${appliedCount === 1 ? '' : 's'}).`,
                        );
                        await refetch();
                      }}
                      onDiscarded={async (title) => {
                        setErrorMessage(null);
                        setStatusMessage(`Discarded "${title}".`);
                        await refetch();
                      }}
                    />
                  </Show>
                );
              }}
            </For>
          </div>
        )}
      </Show>
    </div>
  );
}
