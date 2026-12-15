import { A, useBeforeLeave, useLocation, type RouteSectionProps } from '@solidjs/router';
import {
  ClipboardList,
  Compass,
  GitPullRequest,
  Home,
  Images,
  LogIn,
  LogOut,
  MapPin,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
} from 'lucide-solid';
import { For, Show, createEffect, createSignal, onCleanup, onMount } from 'solid-js';
import { createOnlineStatus } from '@/lib/network';
import { initOfflineRuntime } from '@/lib/offline-sync';
import { countProposedChangeSets, subscribeChangeSets } from '@/lib/pb-change-sets';
import {
  activeHousehold,
  activeHouseholdId,
  loadMyHouseholds,
  myHouseholds,
  setActiveHouseholdId,
} from '@/lib/pb-households';
import { currentUser, isAuthenticated, signOut } from '@/lib/pocketbase';
import {
  guardNavigation,
  hasDirtyForm,
  isBypassingUnsavedGuard,
} from '@/lib/unsaved-guard';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { OfflineBanner } from '@/components/OfflineBanner';
import { PwaUpdatePrompt } from '@/components/PwaUpdatePrompt';
import { UnsavedChangesDialog } from '@/components/UnsavedChangesDialog';
import { AssistantWidget } from '@/components/ai/AssistantWidget';

const NAV_ITEMS = [
  { href: '/trips', label: 'Trips', icon: Compass },
  { href: '/destinations', label: 'Places', icon: MapPin },
  { href: '/gallery', label: 'Gallery', icon: Images },
  { href: '/lists', label: 'Lists', icon: ClipboardList },
] as const;

export function AppShell(props: RouteSectionProps) {
  const location = useLocation();
  const [sidebarCollapsed, setSidebarCollapsed] = createSignal(false);
  const [pendingChangesCount, setPendingChangesCount] = createSignal(0);
  const isOnline = createOnlineStatus();
  const isStandalonePublic = () => location.pathname.startsWith('/emergency-share/');

  createEffect(() => {
    if (!isAuthenticated()) {
      setPendingChangesCount(0);
      return;
    }
    void loadMyHouseholds().catch(() => {});
    const refreshCount = () => {
      void countProposedChangeSets().then((n) => setPendingChangesCount(n));
    };
    refreshCount();
    const unsub = subscribeChangeSets(refreshCount);
    onCleanup(unsub);
  });

  createEffect(() => {
    const hhId = activeHouseholdId();
    if (!isAuthenticated() || !hhId) return;
    void countProposedChangeSets().then((n) => setPendingChangesCount(n));
  });

  onMount(() => {
    initOfflineRuntime();
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (hasDirtyForm()) {
        e.preventDefault();
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    onCleanup(() => window.removeEventListener('beforeunload', handleBeforeUnload));
  });

  useBeforeLeave((e) => {
    if (e.defaultPrevented || isBypassingUnsavedGuard()) return;
    if (hasDirtyForm()) {
      e.preventDefault();
      guardNavigation(() => e.retry(true));
    }
  });

  return (
    <Show when={!isStandalonePublic()} fallback={<>{props.children}</>}>
    <div class="app-shell">
      <aside class="sidebar" classList={{ collapsed: sidebarCollapsed() }} aria-label="Main">
        <div class="sidebar-header">
          <A href="/trips" class="brand">
            <img src="/favicon.svg" alt="" class="brand-mark" />
            <span class="brand-name">Haversack</span>
          </A>
          <button
            type="button"
            class="icon-btn"
            aria-label={sidebarCollapsed() ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-expanded={!sidebarCollapsed()}
            onClick={() => setSidebarCollapsed((c) => !c)}
          >
            <Show when={sidebarCollapsed()} fallback={<PanelLeftClose size={18} />}>
              <PanelLeftOpen size={18} />
            </Show>
          </button>
        </div>

        <nav class="sidebar-nav">
          <For each={NAV_ITEMS}>
            {(item) => {
              const Icon = item.icon;
              return (
                <A href={item.href} class="nav-link" activeClass="active" title={item.label}>
                  <Icon size={20} aria-hidden="true" />
                  <span class="nav-label">{item.label}</span>
                </A>
              );
            }}
          </For>
          <Show when={isAuthenticated()}>
            <A
              href="/changes"
              class="nav-link"
              activeClass="active"
              title={
                pendingChangesCount() > 0
                  ? `Changes (${pendingChangesCount()} pending)`
                  : 'Changes'
              }
            >
              <GitPullRequest size={20} aria-hidden="true" />
              <span class="nav-label">Changes</span>
              <Show when={pendingChangesCount() > 0}>
                <span class="nav-badge" aria-label={`${pendingChangesCount()} pending change sets`}>
                  {pendingChangesCount()}
                </span>
              </Show>
            </A>
          </Show>
        </nav>

        <div class="sidebar-footer">
          <Show when={isAuthenticated() && myHouseholds().length > 1 && !sidebarCollapsed()}>
            <div class="sidebar-household-switcher">
              <Home size={16} aria-hidden="true" class="sidebar-household-icon" />
              <select
                aria-label="Active Household"
                class="sidebar-household-select"
                value={activeHouseholdId() ?? ''}
                onChange={(e) => {
                  const nextId = e.currentTarget.value;
                  if (nextId && nextId !== activeHouseholdId()) {
                    setActiveHouseholdId(nextId);
                    window.location.reload();
                  }
                }}
              >
                <For each={myHouseholds()}>
                  {(hh) => (
                    <option value={hh.id} selected={hh.id === activeHouseholdId()}>
                      {hh.name}
                    </option>
                  )}
                </For>
              </select>
            </div>
          </Show>
          <Show when={isAuthenticated() && myHouseholds().length === 1 && !sidebarCollapsed()}>
            <div class="nav-link" title={activeHousehold()?.name ?? 'Household'}>
              <Home size={16} aria-hidden="true" />
              <span class="sidebar-footer-text muted" style={{ 'font-size': '0.82rem' }}>
                {activeHousehold()?.name}
              </span>
            </div>
          </Show>
          <div class="nav-link" title={isOnline() ? 'Online' : 'Offline'}>
            <span class="status-dot" classList={{ offline: !isOnline() }} aria-hidden="true" />
            <span class="sidebar-footer-text">{isOnline() ? 'Online' : 'Offline'}</span>
          </div>

          <Show
            when={isAuthenticated()}
            fallback={
              <A href="/login" class="nav-link" activeClass="active" title="Sign in">
                <LogIn size={18} aria-hidden="true" />
                <span class="sidebar-footer-text">Sign in</span>
              </A>
            }
          >
            <A href="/settings" class="nav-link" activeClass="active" title="Settings">
              <Settings size={18} aria-hidden="true" />
              <span class="sidebar-footer-text">Settings</span>
            </A>
            <button
              type="button"
              class="nav-link"
              style={{ border: 'none', background: 'transparent', cursor: 'pointer', width: '100%' }}
              onClick={signOut}
              title={`Sign out (${String(currentUser()?.email ?? 'Account')})`}
            >
              <LogOut size={18} aria-hidden="true" />
              <span class="sidebar-footer-text">Sign out</span>
            </button>
          </Show>
        </div>
      </aside>

      <div class="app-main-col">
        <header class="mobile-topbar">
          <A href="/trips" class="brand">
            <img src="/favicon.svg" alt="" class="brand-mark" />
            <span class="brand-name">Haversack</span>
          </A>
          <div class="header-actions">
            <div class="status-pill" aria-label={isOnline() ? 'Online' : 'Offline'}>
              <span class="status-dot" classList={{ offline: !isOnline() }} aria-hidden="true" />
              <span>{isOnline() ? 'Online' : 'Offline'}</span>
            </div>
            <Show when={isAuthenticated()}>
              <A
                href="/changes"
                class="icon-btn nav-icon-badged"
                title={
                  pendingChangesCount() > 0
                    ? `Changes (${pendingChangesCount()} pending)`
                    : 'Changes'
                }
                aria-label={
                  pendingChangesCount() > 0
                    ? `Changes (${pendingChangesCount()} pending)`
                    : 'Changes'
                }
              >
                <GitPullRequest size={18} />
                <Show when={pendingChangesCount() > 0}>
                  <span class="nav-badge-dot">{pendingChangesCount()}</span>
                </Show>
              </A>
              <A href="/settings" class="icon-btn" title="Settings" aria-label="Settings">
                <Settings size={18} />
              </A>
            </Show>
          </div>
        </header>

        <OfflineBanner isOnline={isOnline} />

        <main class="app-content">{props.children}</main>

        <nav class="mobile-tabbar" aria-label="Primary">
          <For each={NAV_ITEMS}>
            {(item) => {
              const Icon = item.icon;
              return (
                <A href={item.href} class="tab-link" activeClass="active">
                  <Icon size={20} aria-hidden="true" />
                  <span>{item.label}</span>
                </A>
              );
            }}
          </For>
        </nav>
      </div>

      <PwaUpdatePrompt />
      <UnsavedChangesDialog />
      <ConfirmDialog />
      <Show when={isAuthenticated()}>
        <AssistantWidget />
      </Show>
    </div>
    </Show>
  );
}
