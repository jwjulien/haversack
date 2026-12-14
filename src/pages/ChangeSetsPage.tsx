import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  GitPullRequest,
  Trash2,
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
  dryRunValidateChangeSet,
  formatCommandDetails,
  type ChangeSetStatus,
} from '@/commands';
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
  applyChangeSetRecord,
  discardChangeSetRecord,
  formatChangeSetError,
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
  const [selectedBySet, setSelectedBySet] = createSignal<Record<string, Set<number>>>({});
  const [expandedDetails, setExpandedDetails] = createSignal<Set<string>>(new Set());
  const [expandedHistory, setExpandedHistory] = createSignal<Set<string>>(new Set());
  const [busyId, setBusyId] = createSignal<string | null>(null);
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

  const getSelectedSet = (cs: ChangeSetRecord): Set<number> => {
    const existing = selectedBySet()[cs.id];
    if (existing) return existing;
    return new Set(cs.commands.map((_, i) => i));
  };

  const toggleCommand = (cs: ChangeSetRecord, idx: number) => {
    const current = getSelectedSet(cs);
    const next = new Set(current);
    if (next.has(idx)) next.delete(idx);
    else next.add(idx);
    setSelectedBySet((prev) => ({ ...prev, [cs.id]: next }));
  };

  const selectAllCommands = (cs: ChangeSetRecord, selectAll: boolean) => {
    const next = selectAll ? new Set(cs.commands.map((_, i) => i)) : new Set<number>();
    setSelectedBySet((prev) => ({ ...prev, [cs.id]: next }));
  };

  const toggleDetailKey = (key: string) => {
    setExpandedDetails((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const toggleHistorySet = (id: string) => {
    setExpandedHistory((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleApply = async (cs: ChangeSetRecord) => {
    const catalog = workspace()?.catalog;
    if (!catalog) return;

    setErrorMessage(null);
    setStatusMessage(null);
    setBusyId(cs.id);
    try {
      const selected = getSelectedSet(cs);
      const { appliedCommands } = await applyChangeSetRecord(cs.id, catalog, selected);
      setStatusMessage(
        `Applied "${cs.title}" (${appliedCommands.length} command${appliedCommands.length === 1 ? '' : 's'}).`,
      );
      await refetch();
    } catch (err) {
      setErrorMessage(formatChangeSetError(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleDiscard = async (cs: ChangeSetRecord) => {
    if (!window.confirm(`Discard proposed change set "${cs.title}"? This cannot be undone.`)) {
      return;
    }
    setErrorMessage(null);
    setStatusMessage(null);
    setBusyId(cs.id);
    try {
      await discardChangeSetRecord(cs.id);
      setStatusMessage(`Discarded "${cs.title}".`);
      await refetch();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to discard change set.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div class="page">
      <header class="page-header">
        <div>
          <h1 class="page-title">Change Sets</h1>
          <p class="page-subtitle">
            Review, validate, and approve proposed template changes from Post-Trip Review, the AI
            Planning Assistant, or MCP tools before they modify your catalog.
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
              ? 'When Post-Trip Review, the AI Planning Assistant, or an MCP client proposes template updates, they will appear here for your approval.'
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
                const selected = () => getSelectedSet(cs);
                const dryRun = createMemo(() =>
                  isProposed()
                    ? dryRunValidateChangeSet(cs, loaded().catalog, selected())
                    : null,
                );
                const isBusy = () => busyId() === cs.id;
                const historyOpen = () => expandedHistory().has(cs.id);

                return (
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
                          <Show when={cs.status !== 'proposed' && cs.applied_by}>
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

                      <Show when={isProposed()}>
                        <div class="changeset-select-controls">
                          <button
                            type="button"
                            class="btn btn-sm"
                            onClick={() =>
                              selectAllCommands(cs, selected().size < cs.commands.length)
                            }
                          >
                            {selected().size < cs.commands.length ? 'Select All' : 'Deselect All'}
                          </button>
                        </div>
                      </Show>
                    </div>

                    <Show when={isProposed()}>
                      <Show when={dryRun()?.bundleError}>
                        {(err) => (
                          <div class="error-banner" role="alert">
                            <AlertTriangle size={15} aria-hidden="true" />
                            <span>{err()}</span>
                          </div>
                        )}
                      </Show>

                      <div class="changeset-commands">
                        <For each={cs.commands}>
                          {(cmd, idx) => {
                            const detailKey = () => `${cs.id}:${idx()}`;
                            const isChecked = () => selected().has(idx());
                            const cmdError = () => dryRun()?.commandErrors.get(idx()) ?? null;
                            const detailsOpen = () => expandedDetails().has(detailKey());
                            const details = createMemo(() =>
                              formatCommandDetails(cmd, loaded().catalog),
                            );

                            return (
                              <div
                                class="changeset-command-row"
                                classList={{
                                  'is-deselected': !isChecked(),
                                  'has-error': Boolean(cmdError()),
                                }}
                              >
                                <div class="changeset-command-main">
                                  <label class="checkbox-row">
                                    <input
                                      type="checkbox"
                                      checked={isChecked()}
                                      onChange={() => toggleCommand(cs, idx())}
                                    />
                                    <span class="changeset-command-summary">{cmd.summary}</span>
                                  </label>
                                  <div class="changeset-command-right">
                                    <span class="pill">{describeCommandType(cmd.type)}</span>
                                    <button
                                      type="button"
                                      class="icon-btn"
                                      aria-label={
                                        detailsOpen()
                                          ? 'Hide command details'
                                          : 'Show command details'
                                      }
                                      onClick={() => toggleDetailKey(detailKey())}
                                    >
                                      <Show
                                        when={detailsOpen()}
                                        fallback={<ChevronRight size={16} />}
                                      >
                                        <ChevronDown size={16} />
                                      </Show>
                                    </button>
                                  </div>
                                </div>

                                <Show when={cmdError()}>
                                  {(err) => (
                                    <div class="changeset-command-error">
                                      <AlertTriangle size={14} aria-hidden="true" />
                                      <span>{err()}</span>
                                    </div>
                                  )}
                                </Show>

                                <Show when={detailsOpen()}>
                                  <ul class="changeset-command-details">
                                    <For each={details()}>{(line) => <li>{line}</li>}</For>
                                  </ul>
                                </Show>
                              </div>
                            );
                          }}
                        </For>
                      </div>

                      <div class="editor-actions changeset-actions">
                        <button
                          type="button"
                          class="btn btn-danger btn-sm"
                          disabled={isBusy() || !isOnline()}
                          onClick={() => void handleDiscard(cs)}
                        >
                          <Trash2 size={14} aria-hidden="true" />
                          <span>Discard</span>
                        </button>
                        <button
                          type="button"
                          class="btn btn-primary btn-sm"
                          disabled={isBusy() || !isOnline() || !dryRun()?.valid}
                          onClick={() => void handleApply(cs)}
                        >
                          <CheckCircle2 size={14} aria-hidden="true" />
                          <span>
                            {isBusy()
                              ? 'Applying…'
                              : `Apply Selected (${selected().size} / ${cs.commands.length})`}
                          </span>
                        </button>
                      </div>
                    </Show>

                    <Show when={!isProposed()}>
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
                    </Show>
                  </article>
                );
              }}
            </For>
          </div>
        )}
      </Show>
    </div>
  );
}
